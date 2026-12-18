import { type Response, expect, test } from '@playwright/test';
import {
  E2E_API_URL,
  SEED_PHONES,
  attachConsoleErrorGuard,
  completePhoneOtpInUi,
  formatInrFromPaise,
  loginViaApi,
  readBrowserAccessToken,
} from './support/e2e-helpers';

test.describe('Flow 1 & 2: Storefront Kanglish search, loose item checkout, and live order tracking', () => {
  test('browses /ravi-stores, searches "togari bele", checks out packed + 500 g loose item, and tracks live owner updates to DELIVERED', async ({
    page,
    request,
  }) => {
    const consoleGuard = attachConsoleErrorGuard(page);

    // Performance budget tracking: collect and await JS chunk body reads on initial /ravi-stores load.
    let initialJsBytes = 0;
    const pendingReads: Array<Promise<void>> = [];
    const jsListener = (res: Response) => {
      const url = res.url();
      if (url.includes('/_next/static/chunks/') && url.endsWith('.js')) {
        const readPromise = res
          .body()
          .then((buf) => {
            initialJsBytes += buf.byteLength;
          })
          .catch(() => undefined);
        pendingReads.push(readPromise);
      }
    };
    page.on('response', jsListener);

    await page.goto('/ravi-stores');
    await expect(page.getByRole('heading', { name: 'Ravi Provision Stores' })).toBeVisible();
    await expect(page.getByText('Open now')).toBeVisible();
    await expect(page.getByText(/FSSAI 21226001000111/)).toBeVisible();

    // Verify ad slot renders zero DOM while ads_enabled = false.
    await expect(page.locator('[data-testid^="ad-slot-"]')).toHaveCount(0);

    // Performance check: initial JS payload stays lean (< 1.5 MB uncompressed across chunks).
    page.off('response', jsListener);
    await Promise.all(pendingReads);
    expect(initialJsBytes).toBeGreaterThan(0);
    expect(initialJsBytes).toBeLessThan(1_500_000);

    // Step 1: Kanglish search "togari bele" matches Toor Dal (LOOSE_WEIGHT)
    const searchInput = page.getByRole('searchbox', { name: 'Search store catalog' });
    const [searchResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/storefront/ravi-stores/catalog') &&
          res.url().includes('togari'),
      ),
      searchInput.fill('togari bele'),
    ]);
    expect(searchResponse.ok()).toBe(true);

    const toorDalHeading = page.getByRole('heading', { name: /Toor Dal/i }).first();
    await expect(toorDalHeading).toBeVisible();

    // Open loose-weight modal, pick 500 g, and add to cart
    await page.getByRole('button', { name: /Choose weight/i }).first().click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: /500 g/i }).click();
    await modal.getByRole('button', { name: /Add 500 g/i }).click();
    await expect(modal).toBeHidden();

    // Search explicitly for a packed item so test is 100% deterministic regardless of UUID ordering
    const [packedSearchResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/storefront/ravi-stores/catalog') &&
          res.url().includes('Aashirvaad'),
      ),
      searchInput.fill('Aashirvaad Shudh Chakki Atta 5 kg'),
    ]);
    expect(packedSearchResponse.ok()).toBe(true);
    const addPackedButton = page.getByRole('button', { name: '+ Add' }).first();
    await expect(addPackedButton).toBeVisible();
    await addPackedButton.click();

    // Proceed to checkout
    await page.getByRole('link', { name: 'Checkout' }).click();
    await expect(page).toHaveURL(/\/ravi-stores\/checkout$/);
    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();

    // Choose Store Pickup + UPI Direct to Store
    await page.getByRole('button', { name: /Store pickup/i }).click();
    await page.getByRole('button', { name: /UPI Direct to Store/i }).click();

    // Trigger Phone OTP modal & complete DPDP 18+ consent + dev OTP
    await page.getByRole('button', { name: /Verify phone & place order/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await completePhoneOtpInUi(page, request, SEED_PHONES.CUSTOMER_FLOW_1);

    // Lands immediately on /ravi-stores/orders/:orderId in PLACED
    await expect(page).toHaveURL(/\/ravi-stores\/orders\/[0-9a-f-]+$/);
    const orderIdMatch = page.url().match(/\/ravi-stores\/orders\/([0-9a-f-]+)$/);
    expect(orderIdMatch).not.toBeNull();
    const orderId = orderIdMatch![1]!;

    await expect(page.getByText('Waiting for store').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel order' })).toBeVisible();

    // Wait for Socket.IO live updates connection
    await expect(page.getByText('Live updates active')).toBeVisible();

    // Flow 2: Simulate owner ACCEPTED via POST /api/v1/dev/simulate-owner-action
    const acceptRes = await request.post(`${E2E_API_URL}/api/v1/dev/simulate-owner-action`, {
      data: { orderId, toStatus: 'ACCEPTED', estimatedReadyMinutes: 15 },
    });
    expect(acceptRes.ok()).toBe(true);

    await expect(page.getByText('Accepted by store').first()).toBeVisible();
    await expect(page.getByText(/Estimated ready in ~15 min/)).toBeVisible();
    // Cancel button must disappear once ACCEPTED
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);

    // Owner marks 1 item unavailable -> assert live item-edit diff banner & recalculated total
    const ownerAuth = await loginViaApi(request, SEED_PHONES.OWNER_RAVI, 'OWNER');
    const customerAccessToken = await readBrowserAccessToken(page);
    const detailRes = await request.get(`${E2E_API_URL}/api/v1/customer/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${customerAccessToken}` },
    });
    expect(detailRes.ok()).toBe(true);
    const detailBody = (await detailRes.json()) as {
      order: { items: Array<{ id: string }>; totalPaise: number };
    };
    expect(detailBody.order.items.length).toBeGreaterThanOrEqual(2);
    const removedItemId = detailBody.order.items[1]!.id;

    const editRes = await request.patch(`${E2E_API_URL}/api/v1/owner/orders/${orderId}/items`, {
      headers: { Authorization: `Bearer ${ownerAuth.accessToken}` },
      data: {
        updates: [{ orderItemId: removedItemId, status: 'UNAVAILABLE_REMOVED' }],
      },
    });
    expect(editRes.ok()).toBe(true);
    const editBody = (await editRes.json()) as { order: { totalPaise: number } };
    expect(editBody.order.totalPaise).toBeLessThan(detailBody.order.totalPaise);

    const formattedUpdatedTotal = formatInrFromPaise(editBody.order.totalPaise);
    await expect(page.getByTestId('order-items-edited-banner')).toBeVisible();
    await expect(page.getByTestId('order-items-edited-banner')).toContainText(
      formattedUpdatedTotal,
    );
    await expect(page.getByText('Unavailable — removed')).toBeVisible();

    // Simulate owner READY -> assert 4-digit pickup code & client-side UPI QR + intent link
    const readyRes = await request.post(`${E2E_API_URL}/api/v1/dev/simulate-owner-action`, {
      data: { orderId, toStatus: 'READY' },
    });
    expect(readyRes.ok()).toBe(true);

    await expect(page.getByTestId('pickup-code-card')).toBeVisible();
    await expect(page.getByTestId('pickup-code-card')).toContainText(/\d{4}/);
    await expect(page.getByAltText(/UPI QR code/i)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pay via UPI App' })).toHaveAttribute(
      'href',
      /^upi:\/\/pay\?/,
    );

    // Simulate owner DELIVERED -> assert terminal Delivered state
    const deliveredRes = await request.post(`${E2E_API_URL}/api/v1/dev/simulate-owner-action`, {
      data: { orderId, toStatus: 'DELIVERED' },
    });
    expect(deliveredRes.ok()).toBe(true);

    await expect(page.getByText('Delivered').first()).toBeVisible();

    consoleGuard.assertZeroErrors();
  });
});
