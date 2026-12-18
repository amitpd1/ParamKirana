import { type APIRequestContext, type Page, expect } from '@playwright/test';

export const E2E_API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

export const SEED_PHONES = {
  ADMIN: '+919000000000',
  OWNER_RAVI: '+919000000001',
  CUSTOMER_FLOW_1: '+919000000010',
  CUSTOMER_FLOW_3: '+919000000011',
  CUSTOMER_NON_ADMIN: '+919000000012',
} as const;

export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  const hasFraction = paise % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(rupees);
  return `₹${formatted}`;
}

export async function readBrowserAccessToken(page: Page): Promise<string> {
  const token = await page.evaluate(() => {
    const raw = window.localStorage.getItem('pk:session:v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: unknown };
    return typeof parsed.accessToken === 'string' ? parsed.accessToken : null;
  });
  expect(token, 'Expected accessToken in pk:session:v1 localStorage').toBeTruthy();
  return token!;
}

export interface ConsoleErrorCollector {
  assertZeroErrors: () => void;
}

/**
 * Attaches listeners to capture any browser console.error or uncaught pageerror.
 */
export function attachConsoleErrorGuard(page: Page): ConsoleErrorCollector {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  return {
    assertZeroErrors: () => {
      expect(errors, `Expected zero browser console/page errors, got:\n${errors.join('\n')}`).toEqual(
        [],
      );
    },
  };
}

export async function fetchDevLastOtp(
  request: APIRequestContext,
  phone: string,
): Promise<string> {
  const res = await request.get(
    `${E2E_API_URL}/api/v1/dev/last-otp?phone=${encodeURIComponent(phone)}`,
  );
  expect(res.ok(), `Expected dev last-otp 200 for masked phone, got ${res.status()}`).toBe(true);
  const body = (await res.json()) as { code: string };
  expect(body.code).toMatch(/^\d{6}$/);
  return body.code;
}

export async function loginViaApi(
  request: APIRequestContext,
  phone: string,
  roleHint: 'CUSTOMER' | 'OWNER' | 'ADMIN',
): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
  const reqRes = await request.post(`${E2E_API_URL}/api/v1/auth/otp/request`, {
    data: { phone, purpose: 'LOGIN', roleHint },
  });
  expect(reqRes.ok()).toBe(true);

  const code = await fetchDevLastOtp(request, phone);

  const verifyRes = await request.post(`${E2E_API_URL}/api/v1/auth/otp/verify`, {
    data: {
      phone,
      code,
      purpose: 'LOGIN',
      deviceId: `e2e-api-${roleHint.toLowerCase()}`,
      platform: 'WEB',
      consentVersion: '1.0',
      language: 'en',
      isAge18Plus: true,
    },
  });
  expect(verifyRes.ok()).toBe(true);
  const verified = (await verifyRes.json()) as {
    accessToken: string;
    refreshToken: string;
    user: { id: string };
  };
  return {
    accessToken: verified.accessToken,
    refreshToken: verified.refreshToken,
    userId: verified.user.id,
  };
}

/**
 * Completes the Phone OTP modal/inline form inside the browser UI using the dev-only OTP endpoint.
 */
export async function completePhoneOtpInUi(
  page: Page,
  request: APIRequestContext,
  phone: string,
): Promise<void> {
  const tenDigits = phone.replace(/\D/g, '').slice(-10);

  await page.locator('#otp-phone-input').fill(tenDigits);
  await page.getByLabel('I confirm that I am 18 years or older.').check();
  await page.getByLabel(/ParamKirana Privacy Notice/i).check();

  const [otpReqResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/otp/request') && res.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Send 6-digit OTP' }).click(),
  ]);
  expect(otpReqResponse.ok()).toBe(true);

  const code = await fetchDevLastOtp(request, phone);
  await page.locator('#otp-code-input').fill(code);

  const [verifyResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/otp/verify') && res.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Verify & continue' }).click(),
  ]);
  expect(verifyResponse.ok()).toBe(true);
}
