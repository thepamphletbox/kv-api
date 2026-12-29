import { context, metrics, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import type { Job } from 'bullmq';
import { REDACTED, RedactingSpanProcessor, redactPath, redactUrl, redisStatement } from './redact';

describe('redaction', () => {
  it('removes invite tokens from paths and drops the query string', () => {
    expect(redactPath('/v1/parents/invites/abc123/approve?x=1')).toBe(`/v1/parents/invites/${REDACTED}/approve`);
    expect(redactPath('/v1/match-invites/tok_9')).toBe(`/v1/match-invites/${REDACTED}`);
    expect(redactPath('/v1/batches/123')).toBe('/v1/batches/123');
  });

  it('redacts sensitive query values and keeps the rest', () => {
    const out = redactUrl('/v1/files/invoices/i.pdf?exp=123&sig=deadbeef');
    expect(out).toContain('exp=123');
    expect(out).not.toContain('deadbeef');
    expect(redactUrl('/v1/admin/users?phone=9876543210&limit=5')).not.toContain('9876543210');
    expect(redactUrl('/v1/search/coaches?Q=Ravi')).not.toContain('Ravi');
    expect(redactUrl('/v1/match-invites/t1?limit=5')).toBe(`/v1/match-invites/${REDACTED}?limit=5`);
  });

  it('keeps only the Redis command name', () => {
    expect(redisStatement('hset')).toBe('hset');
  });
});

describe('RedactingSpanProcessor', () => {
  it('cleans URL attributes any instrumentation set, before export', () => {
    const attrs: Record<string, unknown> = {
      'url.full': 'http://localhost:3200/v1/parents/invites/TOK123?phone=9876543210',
      'url.query': 'exp=1&sig=SIG',
      'http.route': '/v1/parents/invites/:token',
    };
    const span = {
      attributes: attrs,
      setAttribute: (k: string, v: unknown) => {
        attrs[k] = v;
      },
    };
    new RedactingSpanProcessor().onEnding(span as never);
    expect(JSON.stringify(attrs)).not.toMatch(/TOK123|9876543210|SIG"/);
    expect(attrs['url.full']).toMatch(/^http:\/\/localhost:3200\/v1\/parents\/invites\//);
    expect(attrs['url.query']).toContain('exp=1');
    expect(attrs['http.route']).toBe('/v1/parents/invites/:token');
  });
});

describe('telemetry is off by default', () => {
  it('starts nothing without an endpoint or exporter', async () => {
    const saved = { ...process.env };
    for (const k of Object.keys(process.env)) if (k.startsWith('OTEL_')) delete process.env[k];
    const { telemetryEnabled, startTelemetry } = await import('./instrumentation');
    expect(telemetryEnabled()).toBe(false);
    expect(startTelemetry('whistleup-test')).toBeUndefined();
    process.env.OTEL_TRACES_EXPORTER = 'console';
    expect(telemetryEnabled()).toBe(true);
    process.env.OTEL_SDK_DISABLED = 'true';
    expect(telemetryEnabled()).toBe(false);
    process.env = saved;
  });
});

describe('job instrumentation', () => {
  const spans = new InMemorySpanExporter();
  const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  const reader = new PeriodicExportingMetricReader({ exporter: metricExporter, exportIntervalMillis: 60_000 });
  let instrumentProcessor: typeof import('./jobs').instrumentProcessor;
  let observeQueues: typeof import('./jobs').observeQueues;

  beforeAll(async () => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    trace.setGlobalTracerProvider(
      new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] }),
    );
    metrics.setGlobalMeterProvider(new MeterProvider({ readers: [reader] }));
    // jobs.ts takes its tracer and meter at import, so import after the providers exist
    ({ instrumentProcessor, observeQueues } = await import('./jobs'));
  });
  afterAll(() => {
    trace.disable();
    metrics.disable();
    context.disable();
    propagation.disable();
  });

  const job = (name: string) => ({ id: '7', name, attemptsMade: 0, data: { userId: 'secret-user' } }) as unknown as Job;

  it('wraps a job in a consumer span and records its duration', async () => {
    const run = instrumentProcessor('scheduled', async () => trace.getActiveSpan()?.spanContext().traceId);
    const traceId = await run(job('renewals'));
    const span = spans.getFinishedSpans().find((s) => s.name === 'job scheduled/renewals')!;
    expect(span).toBeDefined();
    expect(span.spanContext().traceId).toBe(traceId); // the handler ran inside the span
    expect(span.attributes['messaging.destination.name']).toBe('scheduled');
    expect(JSON.stringify(span.attributes)).not.toContain('secret-user'); // job data never recorded

    await reader.forceFlush();
    const points = metricExporter
      .getMetrics()
      .flatMap((m) => m.scopeMetrics)
      .flatMap((s) => s.metrics)
      .filter((m) => m.descriptor.name === 'whistleup.job.duration')
      .flatMap((m) => m.dataPoints as { attributes: Record<string, unknown> }[]);
    expect(points.some((p) => p.attributes.outcome === 'ok' && p.attributes['whistleup.job.name'] === 'renewals')).toBe(
      true,
    );
  });

  it('reports jobs per queue and state, and skips a queue Redis cannot answer for', async () => {
    const ok = { name: 'scheduled', getJobCounts: async () => ({ waiting: 3, active: 1, delayed: 2, failed: 0 }) };
    const down = {
      name: 'notifications',
      getJobCounts: async () => {
        throw new Error('ECONNREFUSED');
      },
    };
    observeQueues([ok, down] as never);
    await reader.forceFlush();
    const points = metricExporter
      .getMetrics()
      .flatMap((m) => m.scopeMetrics)
      .flatMap((s) => s.metrics)
      .filter((m) => m.descriptor.name === 'whistleup.queue.jobs')
      .flatMap((m) => m.dataPoints as { attributes: Record<string, unknown>; value: unknown }[]);
    expect(points.find((p) => p.attributes.queue === 'scheduled' && p.attributes.state === 'waiting')?.value).toBe(3);
    expect(points.some((p) => p.attributes.queue === 'notifications')).toBe(false);
  });

  it('marks a failed job and rethrows', async () => {
    const run = instrumentProcessor('scheduled', async () => {
      throw new Error('boom');
    });
    await expect(run(job('payouts'))).rejects.toThrow('boom');
    const span = spans.getFinishedSpans().find((s) => s.name === 'job scheduled/payouts')!;
    expect(span.status.code).toBe(2); // ERROR
    expect(span.events.some((e) => e.name === 'exception')).toBe(true);
  });
});
