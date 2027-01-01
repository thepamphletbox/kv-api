/**
 * OpenTelemetry: traces, logs and metrics over OTLP, the same setup as pb-api
 * (any OTLP backend works: Grafana Cloud, the dev container's grafana/otel-lgtm).
 *
 * Started by `start-api.ts` / `start-worker.ts`, which must be the first
 * import of `main.ts` / `worker.ts`: auto-instrumentation only patches
 * modules (http, express, ioredis, pg) loaded after it starts.
 *
 * Configured by the standard OpenTelemetry environment variables:
 * - OTEL_EXPORTER_OTLP_ENDPOINT   e.g. http://lgtm:4318 or the Grafana Cloud OTLP gateway
 * - OTEL_EXPORTER_OTLP_HEADERS    e.g. Authorization=Basic <base64(instanceId:token)>
 * - OTEL_SERVICE_NAME             default kv-api / whistleup-worker
 * - OTEL_RESOURCE_ATTRIBUTES      extra resource attributes
 * - OTEL_TRACES_SAMPLER(_ARG)     e.g. parentbased_traceidratio / 0.2
 * - OTEL_TRACES_EXPORTER, OTEL_LOGS_EXPORTER, OTEL_METRICS_EXPORTER
 *                                 otlp (default), console or none, per signal
 * - OTEL_SDK_DISABLED=true        turns it all off
 *
 * Nothing starts unless an OTLP endpoint or an exporter is set, so tests and
 * local runs without one never try to export.
 *
 * Personal data: Postgres spans carry the SQL with its values replaced by `?`
 * (Sequelize writes most values into the SQL text);
 * Redis spans carry the command name only (keys hold phone numbers); URLs on
 * HTTP spans have invite tokens, signatures and phone numbers redacted.
 */

import type { IncomingMessage } from 'http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { OTLPTraceExporter as OTLPHttpJsonTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPTraceExporter as OTLPProtoTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor,
  type SpanExporter,
  type SpanProcessor,
} from '@opentelemetry/sdk-trace';
import {
  ATTR_DB_QUERY_TEXT,
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  ATTR_URL_PATH,
  ATTR_URL_QUERY,
} from '@opentelemetry/semantic-conventions';
import { stripSqlLiterals } from '../common/sql-redact';
import { RedactingSpanProcessor, redactPath, redactUrl, redisStatement, SENSITIVE_QUERY_PARAMS } from './redact';

/** Load balancer and container health checks hit this every few seconds */
const HEALTH_PATH = '/v1/healthz';

let sdk: NodeSDK | undefined;

export function telemetryEnabled(): boolean {
  if (process.env.OTEL_SDK_DISABLED?.toLowerCase() === 'true') return false;
  const exporters = [
    process.env.OTEL_TRACES_EXPORTER,
    process.env.OTEL_LOGS_EXPORTER,
    process.env.OTEL_METRICS_EXPORTER,
  ];
  return Boolean(
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
    exporters.some((e) => e && e !== 'none'),
  );
}

function configureEnv(): void {
  // Stable HTTP semantic conventions: http.server.request.duration with http.route
  process.env.OTEL_SEMCONV_STABILITY_OPT_IN ??= 'http';
  // A traces-only endpoint has nowhere to send logs and metrics
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT && process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) {
    process.env.OTEL_LOGS_EXPORTER ??= 'none';
    process.env.OTEL_METRICS_EXPORTER ??= 'none';
  }
}

/**
 * Trace exporters from OTEL_TRACES_EXPORTER (otlp, console, none) and
 * OTEL_EXPORTER_OTLP(_TRACES)_PROTOCOL (http/protobuf, http/json), as the SDK
 * would build them, behind the RedactingSpanProcessor. Passing span processors
 * to NodeSDK replaces its own env-built ones, so they are built here.
 */
function spanProcessorsFromEnv(): SpanProcessor[] {
  const names = new Set(
    (process.env.OTEL_TRACES_EXPORTER || 'otlp')
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean),
  );
  if (names.has('none')) return [];
  const processors: SpanProcessor[] = [new RedactingSpanProcessor()];
  for (const name of names) {
    if (name === 'console') {
      processors.push(new SimpleSpanProcessor({ exporter: new ConsoleSpanExporter() }));
    } else if (name === 'otlp') {
      const protocol = (
        process.env.OTEL_EXPORTER_OTLP_TRACES_PROTOCOL ||
        process.env.OTEL_EXPORTER_OTLP_PROTOCOL ||
        'http/protobuf'
      ).trim();
      if (protocol !== 'http/protobuf' && protocol !== 'http/json') {
        console.warn('OTLP traces protocol "%s" is not supported here; using http/protobuf', protocol);
      }
      const exporter: SpanExporter =
        protocol === 'http/json' ? new OTLPHttpJsonTraceExporter() : new OTLPProtoTraceExporter();
      processors.push(new BatchSpanProcessor({ exporter }));
    } else {
      console.warn('Unsupported OTEL_TRACES_EXPORTER "%s" (use otlp, console or none)', name);
    }
  }
  return processors.length > 1 ? processors : [];
}

export function startTelemetry(defaultServiceName: string): NodeSDK | undefined {
  if (sdk || !telemetryEnabled()) return sdk;
  configureEnv();

  sdk = new NodeSDK({
    // Merged with OTEL_SERVICE_NAME / OTEL_RESOURCE_ATTRIBUTES (those win)
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: defaultServiceName,
      [ATTR_SERVICE_VERSION]: process.env.APP_VERSION || 'unknown',
      'deployment.environment.name': process.env.NODE_ENV || 'development',
    }),
    spanProcessors: spanProcessorsFromEnv(),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise: a span per file read, DNS lookup and socket
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
        '@opentelemetry/instrumentation-net': { enabled: false },
        // src/common/logger.ts adds trace ids and the OTLP transport itself
        '@opentelemetry/instrumentation-winston': { enabled: false },
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req: IncomingMessage) => (req.url ?? '').split('?')[0] === HEALTH_PATH,
          redactedQueryParamsServer: [...SENSITIVE_QUERY_PARAMS],
          redactedQueryParams: [...SENSITIVE_QUERY_PARAMS],
          // Invite tokens sit in the path, which query redaction does not cover
          requestHook: (span, req) => {
            const url = (req as IncomingMessage).url;
            if (typeof url !== 'string') return;
            const clean = redactUrl(url);
            const q = clean.indexOf('?');
            span.setAttribute(ATTR_URL_PATH, redactPath(url));
            if (q !== -1) span.setAttribute(ATTR_URL_QUERY, clean.slice(q + 1));
            span.setAttribute('http.target', clean);
          },
        },
        '@opentelemetry/instrumentation-ioredis': {
          dbStatementSerializer: redisStatement,
          // BullMQ polls Redis constantly; only trace Redis calls made inside a request or job
          requireParentSpan: true,
        },
        '@opentelemetry/instrumentation-pg': {
          // Never the query's values (the default, kept explicit)
          enhancedDatabaseReporting: false,
          requestHook: (span, { query }) => {
            if (query.text) span.setAttribute(ATTR_DB_QUERY_TEXT, stripSqlLiterals(query.text));
          },
        },
      }),
    ],
  });

  try {
    sdk.start();
  } catch (error) {
    console.error('OpenTelemetry failed to start; continuing without it', error);
    sdk = undefined;
  }
  return sdk;
}

/** Flush and stop. Called on application shutdown (TelemetryLifecycle). */
export async function shutdownTelemetry(): Promise<void> {
  const s = sdk;
  sdk = undefined;
  await s?.shutdown().catch((error) => console.warn('OpenTelemetry shutdown failed', error));
}
