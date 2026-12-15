/** Small fetch wrapper for the live providers: timeout, status, body as text and (when JSON) parsed. */
export interface HttpResult {
  status: number;
  text: string;
  /** Parsed JSON body, or undefined when the body is not JSON */
  json?: any;
}

export async function request(
  method: 'GET' | 'POST',
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<HttpResult> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, text, json };
}

export function post(url: string, body: unknown, headers: Record<string, string>, timeoutMs: number) {
  return request('POST', url, body, headers, timeoutMs);
}

/** Digits only, no "+": what Gupshup and the WhatsApp Cloud API expect. */
export const e164Digits = (phoneE164: string) => phoneE164.replace(/^\+/, '');

export const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
