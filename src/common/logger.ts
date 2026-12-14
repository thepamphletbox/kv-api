import { isSpanContextValid, trace } from '@opentelemetry/api';
import { OpenTelemetryTransportV3 } from '@opentelemetry/winston-transport';
import type { LoggerService } from '@nestjs/common';
import * as winston from 'winston';

/**
 * One logger for the API and the worker (Winston, as in pb-api).
 *
 * - stdout: JSON lines in production (LOG_FORMAT=json, the default when
 *   NODE_ENV=production), a readable line elsewhere (LOG_FORMAT=pretty).
 * - Every record carries `trace_id` and `span_id` when a span is active, so a
 *   log line leads to its trace.
 * - OpenTelemetry transport: exports the same records over OTLP. A no-op until
 *   src/telemetry/instrumentation.ts starts the SDK.
 *
 * Never pass request bodies, phone numbers, names, OTPs or tokens (CLAUDE.md).
 */

const traceIds = winston.format((info) => {
  const ctx = trace.getActiveSpan()?.spanContext();
  if (ctx && isSpanContextValid(ctx)) {
    info.trace_id = ctx.traceId;
    info.span_id = ctx.spanId;
  }
  return info;
});

const pretty = winston.format.printf((info) => {
  const { timestamp, level, message, context, trace_id, stack, ...rest } = info;
  delete rest.span_id;
  const meta = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
  const trc = trace_id ? ` [${String(trace_id).slice(0, 8)}]` : '';
  return `${String(timestamp)} ${level.toUpperCase().padEnd(5)} [${String(context ?? 'App')}]${trc} ${String(message)}${meta}${stack ? `\n${String(stack)}` : ''}`;
});

function useJson(): boolean {
  const f = process.env.LOG_FORMAT?.toLowerCase();
  if (f === 'json') return true;
  if (f === 'pretty') return false;
  return process.env.NODE_ENV === 'production';
}

function defaultLevel(): string {
  if (process.env.LOG_LEVEL) return process.env.LOG_LEVEL;
  return process.env.NODE_ENV === 'test' ? 'warn' : 'info';
}

export const logger = winston.createLogger({
  level: defaultLevel(),
  format: winston.format.combine(winston.format.errors({ stack: true }), traceIds(), winston.format.timestamp()),
  transports: [
    new winston.transports.Console({ format: useJson() ? winston.format.json() : pretty }),
    new OpenTelemetryTransportV3(),
  ],
});

/** A logger bound to a context name: `const log = contextLogger('Payments')`. */
export function contextLogger(context: string) {
  return logger.child({ context });
}

/**
 * Nest's logger (`new Logger(Context)` and framework messages) routed through
 * Winston, so they get the same format, trace ids and export. Registered in
 * main.ts and worker.ts.
 */
export class WinstonNestLogger implements LoggerService {
  log(message: unknown, ...params: unknown[]) {
    this.write('info', message, params);
  }
  warn(message: unknown, ...params: unknown[]) {
    this.write('warn', message, params);
  }
  debug(message: unknown, ...params: unknown[]) {
    this.write('debug', message, params);
  }
  verbose(message: unknown, ...params: unknown[]) {
    this.write('verbose', message, params);
  }
  fatal(message: unknown, ...params: unknown[]) {
    this.write('error', message, params);
  }

  error(message: unknown, ...params: unknown[]) {
    // Nest passes (message, stack?, context?)
    const context = WinstonNestLogger.context(params);
    const stack = params.find((p, i) => typeof p === 'string' && !(i === params.length - 1 && p === context));
    logger.error(WinstonNestLogger.text(message), {
      context,
      ...(stack ? { stack } : {}),
      ...(message instanceof Error ? { stack: message.stack } : {}),
    });
  }

  private write(level: string, message: unknown, params: unknown[]) {
    logger.log(level, WinstonNestLogger.text(message), { context: WinstonNestLogger.context(params) });
  }

  /** Nest passes the context as the last string parameter */
  private static context(params: unknown[]): string | undefined {
    const last = params[params.length - 1];
    return typeof last === 'string' ? last : undefined;
  }

  private static text(message: unknown): string {
    if (typeof message === 'string') return message;
    if (message instanceof Error) return message.message;
    return JSON.stringify(message);
  }
}
