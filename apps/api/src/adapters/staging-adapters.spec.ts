import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { FcmHttpV1Provider, loadFirebaseServiceAccountFromEnv } from './fcm-v1.provider';
import {
  DisabledFcmProvider,
  DisabledSmsProvider,
  DisabledVoiceCallProvider,
  DisabledWhatsAppProvider,
  WebhookSmsProvider,
  resolveSmsWebhookConfig,
} from './staging-providers';

const { privateKey: TEST_RSA_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const TEST_SERVICE_ACCOUNT = {
  project_id: 'paramkirana-staging',
  client_email: 'fcm-sender@paramkirana-staging.iam.gserviceaccount.com',
  private_key: TEST_RSA_PRIVATE_KEY,
};

describe('FcmHttpV1Provider', () => {
  it('parses inline JSON and base64-encoded service accounts and rejects incomplete config', () => {
    const raw = JSON.stringify(TEST_SERVICE_ACCOUNT);
    expect(loadFirebaseServiceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: raw })).toEqual(
      TEST_SERVICE_ACCOUNT,
    );

    const b64 = Buffer.from(raw, 'utf-8').toString('base64');
    expect(loadFirebaseServiceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: b64 })).toEqual(
      TEST_SERVICE_ACCOUNT,
    );

    expect(() => loadFirebaseServiceAccountFromEnv({})).toThrow(/FIREBASE_SERVICE_ACCOUNT_JSON/);
    expect(() =>
      loadFirebaseServiceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"only"}' }),
    ).toThrow(/client_email/);
    expect(() =>
      loadFirebaseServiceAccountFromEnv({
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
          project_id: 'p',
          client_email: 'a@b.iam.gserviceaccount.com',
          private_key: 'not-a-valid-pem-key',
        }),
      }),
    ).toThrow(/valid PEM private key/);
  });

  it('mints an OAuth2 token, caches it across sends, and dispatches HIGH-priority data-only payloads', async () => {
    let now = 1_700_000_000_000;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        expect(init?.method).toBe('POST');
        return new Response(JSON.stringify({ access_token: 'oauth-token-1', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      expect(url).toBe(
        'https://fcm.googleapis.com/v1/projects/paramkirana-staging/messages:send',
      );
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
        message: {
          token: string;
          data: Record<string, string>;
          notification?: unknown;
          android: { priority: string; ttl: string };
        };
      };
      expect(parsedBody.message.notification).toBeUndefined();
      expect(parsedBody.message.android.priority).toBe('HIGH');
      expect(parsedBody.message.data['type']).toBe('NEW_ORDER');

      return new Response(
        JSON.stringify({ name: 'projects/paramkirana-staging/messages/0:12345' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const provider = new FcmHttpV1Provider(
      TEST_SERVICE_ACCOUNT,
      fetchMock as unknown as typeof fetch,
      () => now,
    );

    const res1 = await provider.sendHighPriorityData({
      tokens: ['tok-a', 'tok-a', 'tok-b'],
      data: { type: 'NEW_ORDER', orderId: 'order-1' },
    });

    expect(res1.delivered).toBe(true);
    expect(res1.providerMessageId).toBe('projects/paramkirana-staging/messages/0:12345');
    // 1 token exchange + 2 deduplicated device sends
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Second send within cache window reuses OAuth token
    now += 60_000;
    const res2 = await provider.sendHighPriorityData({
      tokens: ['tok-c'],
      data: { type: 'NEW_ORDER', orderId: 'order-2' },
    });
    expect(res2.delivered).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('returns delivered=false when token list is empty or all FCM deliveries fail', async () => {
    const failingFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ error: { status: 'UNREGISTERED' } }), { status: 404 });
    });

    const provider = new FcmHttpV1Provider(
      TEST_SERVICE_ACCOUNT,
      failingFetch as unknown as typeof fetch,
    );

    const emptyRes = await provider.sendHighPriorityData({ tokens: [], data: { type: 'NEW_ORDER' } });
    expect(emptyRes.delivered).toBe(false);
    expect(failingFetch).not.toHaveBeenCalled();

    const failRes = await provider.sendHighPriorityData({
      tokens: ['stale-token'],
      data: { type: 'NEW_ORDER' },
    });
    expect(failRes.delivered).toBe(false);
  });

  it('invalidates cached OAuth2 token and retries once on 401 Unauthorized', async () => {
    let tokenCounter = 0;
    let sendCalls = 0;
    const retryFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      expect(init?.redirect).toBe('error');
      if (url === 'https://oauth2.googleapis.com/token') {
        tokenCounter += 1;
        return new Response(
          JSON.stringify({ access_token: `oauth-tok-${tokenCounter}`, expires_in: 3600 }),
          { status: 200 },
        );
      }
      sendCalls += 1;
      const authHeader = (init?.headers as Record<string, string>)['Authorization'];
      if (sendCalls === 1) {
        expect(authHeader).toBe('Bearer oauth-tok-1');
        return new Response(JSON.stringify({ error: { status: 'UNAUTHENTICATED' } }), {
          status: 401,
        });
      }
      expect(authHeader).toBe('Bearer oauth-tok-2');
      return new Response(JSON.stringify({ name: 'projects/p/messages/retry-ok' }), {
        status: 200,
      });
    });

    const provider = new FcmHttpV1Provider(
      TEST_SERVICE_ACCOUNT,
      retryFetch as unknown as typeof fetch,
    );
    const result = await provider.sendHighPriorityData({
      tokens: ['device-1'],
      data: { type: 'NEW_ORDER' },
    });
    expect(result.delivered).toBe(true);
    expect(result.providerMessageId).toBe('projects/p/messages/retry-ok');
    expect(tokenCounter).toBe(2);
    expect(sendCalls).toBe(2);
  });
});

describe('WebhookSmsProvider & Disabled staging adapters', () => {
  it('enforces https://, rejects embedded creds and CRLF tokens, and sends non-redirecting Bearer JSON', async () => {
    expect(() =>
      resolveSmsWebhookConfig({
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SMS_WEBHOOK_URL: 'http://insecure.example.com/sms',
      }),
    ).toThrow(/https:\/\//);

    expect(() =>
      resolveSmsWebhookConfig({
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SMS_WEBHOOK_URL: 'https://user:pass@relay.paramkirana.in/sms',
      }),
    ).toThrow(/embedded credentials/);

    expect(() =>
      resolveSmsWebhookConfig({
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SMS_WEBHOOK_URL: 'https://relay.paramkirana.in/sms',
        SMS_WEBHOOK_TOKEN: 'bad\r\nheader',
      }),
    ).toThrow(/newline/);

    expect(
      resolveSmsWebhookConfig({
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        SMS_WEBHOOK_URL: 'https://relay.paramkirana.in/sms',
        SMS_WEBHOOK_TOKEN: 'secret-token',
      }),
    ).toEqual({
      url: 'https://relay.paramkirana.in/sms',
      bearerToken: 'secret-token',
    });

    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.redirect).toBe('error');
      const headers = init?.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer secret-token');
      const body = JSON.parse(String(init?.body ?? '{}')) as { event: string; code: string };
      expect(body.event).toBe('sms.otp');
      expect(body.code).toBe('654321');
      return new Response(JSON.stringify({ id: 'relay-msg-1' }), { status: 200 });
    });

    const sms = new WebhookSmsProvider(
      'https://relay.paramkirana.in/sms',
      'secret-token',
      fetchMock as unknown as typeof fetch,
    );
    const result = await sms.sendOtp('+919876543210', '654321');
    expect(result).toEqual({ providerMessageId: 'relay-msg-1', delivered: true });
  });

  it('disabled adapters always report delivered=false honestly', async () => {
    expect((await new DisabledSmsProvider().sendOtp('+919876543210', '123456')).delivered).toBe(
      false,
    );
    expect(
      (await new DisabledFcmProvider().sendHighPriorityData({ tokens: ['t'], data: {} })).delivered,
    ).toBe(false);
    expect(
      (await new DisabledWhatsAppProvider().sendTemplate('+919876543210', 'nudge', {})).delivered,
    ).toBe(false);
    expect(
      (await new DisabledVoiceCallProvider().triggerAutomatedOrderCall('+919876543210', 'PK-1'))
        .delivered,
    ).toBe(false);
  });
});
