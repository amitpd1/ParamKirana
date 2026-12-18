import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  E2E_API_URL,
  SEED_PHONES,
  attachConsoleErrorGuard,
  completePhoneOtpInUi,
  loginViaApi,
} from './support/e2e-helpers';

test.describe('Flow 3: Reorder, Pincode Store Chooser, Delivery Helper Link & DPDP Export', () => {
  test('verifies pincode chooser, 1-tap reorder, no-login delivery helper /d/:token, and DPDP data export', async ({
    browser,
    page,
    request,
  }) => {
    const consoleGuard = attachConsoleErrorGuard(page);

    // 1. Pincode Store Chooser (/stores)
    await page.goto('/stores');
    await page.locator('#stores-pincode-input').fill('560001');
    await page.getByRole('button', { name: 'Find stores' }).click();

    await expect(page.getByRole('heading', { name: 'Ravi Provision Stores' })).toBeVisible();
    await page.locator('a[href="/ravi-stores"]').click();
    await expect(page).toHaveURL(/\/ravi-stores$/);

    // 2. Search specifically for Aashirvaad Atta 5 kg (> ₹100 minOrderPaise) and place DELIVERY order
    const searchInput = page.getByRole('searchbox', { name: 'Search store catalog' });
    const [searchRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/storefront/ravi-stores/catalog') &&
          res.url().includes('Aashirvaad'),
      ),
      searchInput.fill('Aashirvaad Shudh Chakki Atta 5 kg'),
    ]);
    expect(searchRes.ok()).toBe(true);

    const addPacked = page.getByRole('button', { name: '+ Add' }).first();
    await expect(addPacked).toBeVisible();
    await addPacked.click();

    await page.getByRole('link', { name: 'Checkout' }).click();
    await expect(page).toHaveURL(/\/ravi-stores\/checkout$/);

    // Switch to Home delivery & enter delivery address with landmark
    await page.getByRole('button', { name: /Home delivery/i }).click();
    await page.locator('#checkout-pincode').fill('560001');
    await page.locator('#checkout-address-line').fill('42, 4th Cross, Malleshwaram');
    await page.locator('#checkout-landmark').fill('Near CTR Bakery');

    await page.getByRole('button', { name: /Verify phone & place order/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await completePhoneOtpInUi(page, request, SEED_PHONES.CUSTOMER_FLOW_3);

    await expect(page).toHaveURL(/\/ravi-stores\/orders\/([0-9a-f-]+)$/);
    const deliveryOrderId = page.url().match(/\/orders\/([0-9a-f-]+)$/)![1]!;

    // 3. Reorder last order on /ravi-stores as returning customer and verify drawer contents
    await page.goto('/ravi-stores');
    const reorderBtn = page.getByRole('button', { name: 'Reorder last order' });
    await expect(reorderBtn).toBeVisible();
    await reorderBtn.click();

    const cartDialog = page.getByRole('dialog');
    await expect(cartDialog).toBeVisible();
    await expect(cartDialog.getByRole('heading', { name: 'Your cart' })).toBeVisible();
    await expect(cartDialog).toContainText(/Aashirvaad Shudh Chakki Atta/i);
    await expect(cartDialog.getByRole('link', { name: /Checkout/i })).toBeVisible();

    // 4. Delivery Helper Link (/d/:token) — transition order to OUT_FOR_DELIVERY & open in incognito context
    const ownerAuth = await loginViaApi(request, SEED_PHONES.OWNER_RAVI, 'OWNER');

    const acc = await request.post(`${E2E_API_URL}/api/v1/dev/simulate-owner-action`, {
      data: { orderId: deliveryOrderId, toStatus: 'ACCEPTED', estimatedReadyMinutes: 15 },
    });
    expect(acc.ok()).toBe(true);

    const rdy = await request.post(`${E2E_API_URL}/api/v1/dev/simulate-owner-action`, {
      data: { orderId: deliveryOrderId, toStatus: 'READY' },
    });
    expect(rdy.ok()).toBe(true);

    const ofdRes = await request.post(
      `${E2E_API_URL}/api/v1/owner/orders/${deliveryOrderId}/status`,
      {
        headers: { Authorization: `Bearer ${ownerAuth.accessToken}` },
        data: { toStatus: 'OUT_FOR_DELIVERY' },
      },
    );
    expect(ofdRes.ok()).toBe(true);
    const ofdBody = (await ofdRes.json()) as { deliveryLink?: { token: string; path: string } };
    expect(ofdBody.deliveryLink?.token).toBeTruthy();

    // Open /d/:token in a completely unauthenticated incognito browser context
    const helperContext = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const helperPage = await helperContext.newPage();
    const helperConsoleGuard = attachConsoleErrorGuard(helperPage);

    await helperPage.goto(`/d/${encodeURIComponent(ofdBody.deliveryLink!.token)}`);
    await expect(helperPage.getByText('42, 4th Cross, Malleshwaram')).toBeVisible();
    await expect(helperPage.getByText(/Near CTR Bakery/)).toBeVisible();
    await expect(helperPage.getByRole('button', { name: 'Mark Delivered' })).toBeVisible();

    await helperPage.getByRole('button', { name: 'Mark Delivered' }).click();
    await expect(helperPage.getByText('Order marked as Delivered')).toBeVisible();
    helperConsoleGuard.assertZeroErrors();
    await helperContext.close();

    // 5. DPDP Data Export on /account
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'My Account & Orders' })).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download my data (JSON)' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^paramkirana-data-export-.*\.json$/);

    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exportedJson = JSON.parse(await readFile(filePath!, 'utf8')) as {
      exportedAtUtc: string;
      user: { phoneMasked: string };
      consents: unknown[];
      customerOrders: unknown[];
    };
    expect(exportedJson.exportedAtUtc).toBeTruthy();
    expect(exportedJson.user.phoneMasked).toMatch(/^\d{2}XXXX\d{4}$/);
    expect(Array.isArray(exportedJson.consents)).toBe(true);
    expect(Array.isArray(exportedJson.customerOrders)).toBe(true);
    expect(exportedJson.customerOrders.length).toBeGreaterThanOrEqual(1);

    consoleGuard.assertZeroErrors();
  });
});
