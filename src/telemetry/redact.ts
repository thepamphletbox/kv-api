import type { Context } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace';

/**
 * What must never leave the server in logs or traces: OTP codes, phone
 * numbers, tokens and signed-link signatures (CLAUDE.md, "Personal data").
 * kv-api never logs request bodies, so only URLs need cleaning.
 */

export const REDACTED = '[REDACTED]';

/** Query parameters whose values are secret or personal (matched case-insensitively). */
export const SENSITIVE_QUERY_PARAMS: readonly string[] = [
  'sig', // signed invoice / statement links
  'token',
  'otp',
  'code',
  'phone', // admin user lookup
  'q', // free-text search can hold a name or number
];

/** Path segments that are bearer secrets: the segment after these prefixes is replaced. */
const SECRET_PATH_SEGMENTS: readonly RegExp[] = [
  /(\/parents\/invites\/)[^/?#]+/g,
  /(\/match-invites\/)[^/?#]+/g,
];

const sensitive = new Set(SENSITIVE_QUERY_PARAMS.map((k) => k.toLowerCase()));

/** Path with invite tokens replaced; no query string. */
export function redactPath(path: string): string {
  let out = path.split('?')[0];
  for (const re of SECRET_PATH_SEGMENTS) out = out.replace(re, `$1${REDACTED}`);
  return out;
}

/** Full URL (path and query) with secret path segments and sensitive query values replaced. */
export function redactUrl(url: string): string {
  const i = url.indexOf('?');
  const path = redactPath(i === -1 ? url : url.slice(0, i));
  if (i === -1) return path;
  const params = new URLSearchParams(url.slice(i + 1));
  for (const key of new Set(params.keys())) if (sensitive.has(key.toLowerCase())) params.set(key, REDACTED);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Redis command for a span: the command name only. kv-api keys carry phone
 * numbers (`otp:<phone>`, `rl:otp-send:<phone>`) and values carry OTP hashes.
 */
export function redisStatement(command: string): string {
  return command;
}

/** Span attributes that can hold a raw URL or path, whichever instrumentation set them. */
const URL_ATTRIBUTES = ['url.full', 'url.path', 'url.query', 'http.target', 'http.url'] as const;

/**
 * Safety net in front of every trace exporter: cleans URL attributes on each
 * span just before it ends (onEnding, while the span is still writable). The
 * HTTP instrumentation is configured to redact too; this catches the rest
 * (e.g. the NestJS instrumentation's url.full).
 */
export class RedactingSpanProcessor implements SpanProcessor {
  onStart(_span: Span, _ctx: Context): void {}
  onEnding(span: Span): void {
    for (const key of URL_ATTRIBUTES) {
      const v = span.attributes[key];
      if (typeof v !== 'string') continue;
      const clean = key === 'url.query' ? redactUrl(`?${v}`).slice(1) : redactUrlish(v);
      if (clean !== v) span.setAttribute(key, clean);
    }
  }
  onEnd(_span: ReadableSpan): void {}
  async forceFlush(): Promise<void> {}
  async shutdown(): Promise<void> {}
}

/** redactUrl for a value that may be absolute (http://host/path?q) or a path. */
function redactUrlish(v: string): string {
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/]+)(.*)$/i.exec(v);
  return m ? m[1] + redactUrl(m[2] || '/') : redactUrl(v);
}
