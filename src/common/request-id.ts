import { randomUUID } from 'crypto';
import { trace } from '@opentelemetry/api';
import type { NextFunction, Request, Response } from 'express';
import { redactPath } from '../telemetry/redact';
import { contextLogger } from './logger';

const log = contextLogger('Http');
const HEALTH_PATH = '/v1/healthz';

/**
 * Assigns a request id (also set on the request's trace span) and writes one
 * structured access-log line per request. Never logs bodies, query strings,
 * phones, names or tokens; invite tokens in the path are redacted.
 */
export function requestLogger(enabled = process.env.NODE_ENV !== 'test') {
  return (req: Request & { id?: string }, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    req.id = typeof incoming === 'string' && incoming.length <= 64 ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.id);
    trace.getActiveSpan()?.setAttribute('http.request.id', req.id);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (!enabled) return;
      const ms = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
      const path = redactPath(req.originalUrl ?? req.url);
      // Health checks arrive every few seconds: debug only
      const level = path === HEALTH_PATH ? 'debug' : res.statusCode >= 500 ? 'error' : 'info';
      log.log(level, `${req.method} ${path} ${res.statusCode} ${ms}ms`, {
        requestId: req.id,
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: ms,
      });
    });
    next();
  };
}
