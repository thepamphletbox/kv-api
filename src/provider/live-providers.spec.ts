import { LiveOtpSender, DEFAULT_OTP_TEMPLATE } from './otp/live';
import { ExpoPushSender } from './push/expo';
import { GupshupClient, GupshupSmsSender } from './sms/gupshup';
import { MetaWhatsAppSender } from './whatsapp/meta';

/** Live providers (ported from pb-api), with fetch mocked: nothing leaves the process. */
type Call = { url: string; body: any; headers: Record<string, string> };

function mockFetch(responses: { status: number; body: string }[]) {
  const calls: Call[] = [];
  const spy = jest.spyOn(global, 'fetch').mockImplementation(async (url: any, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers });
    const r = responses.shift() ?? { status: 200, body: '' };
    return new Response(r.body, { status: r.status });
  });
  return { calls, spy };
}

const saved = { ...process.env };
afterEach(() => {
  jest.restoreAllMocks();
  process.env = { ...saved };
});

describe('Gupshup (SMS and OTP)', () => {
  beforeEach(() => {
    process.env.GUPSHUP_USERNAME = 'whistleup';
    process.env.GUPSHUP_PASSWORD = 'pw';
    process.env.GUPSHUP_BASE_URL = 'https://gupshup.test/GatewayAPI';
  });

  it('sends to the number without "+", and returns the message id', async () => {
    const { calls } = mockFetch([{ status: 200, body: 'success | 919876543210 | 4711' }]);
    expect(await new GupshupClient().send('+919876543210', 'hello')).toBe('4711');
    expect(calls[0].url).toBe('https://gupshup.test/GatewayAPI/rest');
    expect(calls[0].body).toMatchObject({
      method: 'SendMessage',
      send_to: 919876543210,
      userid: 'whistleup',
      msg: 'hello',
    });
  });

  it('OTP uses the DLT template and fails with 503 when Gupshup refuses', async () => {
    const { calls } = mockFetch([
      { status: 200, body: 'success | x | 1' },
      { status: 200, body: 'error | 105 | Invalid password' },
    ]);
    const otp = new LiveOtpSender();
    await otp.send('+919876543210', '123456');
    expect(calls[0].body.msg).toBe(DEFAULT_OTP_TEMPLATE.replace('{code}', '123456'));
    await expect(otp.send('+919876543210', '654321')).rejects.toMatchObject({ status: 503 });
    expect(otp.generate()).toMatch(/^\d{6}$/);
  });

  it('transactional SMS never throws into the caller', async () => {
    mockFetch([{ status: 500, body: 'oops' }]);
    await expect(
      new GupshupSmsSender().send({ phoneE164: '+919876543210', templateId: 'WHISTLEUP_GENERIC', text: 'x' }),
    ).resolves.toBeUndefined();
    delete process.env.GUPSHUP_PASSWORD;
    expect(GupshupClient.configured()).toBe(false);
  });
});

describe('Meta WhatsApp', () => {
  it('skips sending when not configured', async () => {
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const { spy } = mockFetch([]);
    await new MetaWhatsAppSender().send({ phoneE164: '+919876543210', templateName: 'whistleup_generic', text: 'Hi' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('sends an approved template with the text as {{1}}, and swallows Graph errors', async () => {
    process.env.WHATSAPP_ACCESS_TOKEN = 'tok';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123';
    const { calls } = mockFetch([
      { status: 200, body: '{"messages":[{"id":"wamid.1"}]}' },
      { status: 400, body: '{"error":{"code":132001,"message":"Template name does not exist"}}' },
    ]);
    const wa = new MetaWhatsAppSender();
    await wa.send({ phoneE164: '+919876543210', templateName: 'whistleup_generic', text: 'Session\nat  6 pm' });
    expect(calls[0].url).toBe('https://graph.facebook.com/v23.0/123/messages');
    expect(calls[0].headers.Authorization).toBe('Bearer tok');
    expect(calls[0].body).toMatchObject({
      to: '919876543210',
      type: 'template',
      template: {
        name: 'whistleup_generic',
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Session at 6 pm' }] }],
      },
    });
    await expect(wa.send({ phoneE164: '+919876543210', templateName: 'missing', text: 'x' })).resolves.toBeUndefined();
  });
});

describe('Expo push', () => {
  it('batches by 100 with the deep link as data, and never throws', async () => {
    const tokens = Array.from({ length: 150 }, (_, i) => `ExponentPushToken[${i}]`);
    const ok = (n: number) => JSON.stringify({ data: Array.from({ length: n }, () => ({ status: 'ok', id: 't' })) });
    const { calls } = mockFetch([
      { status: 200, body: ok(100) },
      { status: 200, body: JSON.stringify({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }) },
    ]);
    await new ExpoPushSender().send(tokens, {
      title: 'Session today',
      body: '6 pm',
      deepLink: 'whistleup://sessions/1',
    });
    expect(calls.map((c) => c.body.length)).toEqual([100, 50]);
    expect(calls[0].body[0]).toMatchObject({
      title: 'Session today',
      data: { deepLink: 'whistleup://sessions/1' },
      channelId: 'default',
    });
  });

  it('sends nothing when disabled or without tokens', async () => {
    const { spy } = mockFetch([]);
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'false';
    await new ExpoPushSender().send(['t'], { title: 'a', body: 'b' });
    delete process.env.PUSH_NOTIFICATIONS_ENABLED;
    await new ExpoPushSender().send([], { title: 'a', body: 'b' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('a failed request is logged, not thrown', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNRESET'));
    await expect(new ExpoPushSender().send(['t'], { title: 'a', body: 'b' })).resolves.toBeUndefined();
  });
});
