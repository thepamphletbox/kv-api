/** Small fetch wrapper for the live provider adapters: timeout, status check, body as text. */
export interface HttpResult {
  status: number;
  text: string;
}

export async function post(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<HttpResult> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: res.status, text: await res.text() };
}

/** Digits only, no "+": what Gupshup and the WhatsApp Cloud API expect. */
export const e164Digits = (phoneE164: string) => phoneE164.replace(/^\+/, '');

export const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
