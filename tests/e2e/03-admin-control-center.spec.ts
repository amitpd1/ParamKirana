import { expect, test } from '@playwright/test';
import {
  SEED_PHONES,
  attachConsoleErrorGuard,
  completePhoneOtpInUi,
} from './support/e2e-helpers';

test.describe('Flow 4: Admin Control Center login, feature flag toggle, store approval & audit log', () => {
  test('logs in as Admin, toggles a flag, approves a store, and inspects the audit diff', async ({
    page,
    request,
  }) => {
    const consoleGuard = attachConsoleErrorGuard(page);

    // 1. Admin login gate on /admin (children blocked until ADMIN role verified)
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'ParamKirana Control Center' })).toBeVisible();

    // Sign in as Admin using Phone OTP + dev OTP endpoint -> /admin redirects to /admin/stores
    await completePhoneOtpInUi(page, request, SEED_PHONES.ADMIN);
    await expect(page).toHaveURL(/\/admin\/stores$/);
    await expect(page.getByRole('heading', { name: 'Stores Management' })).toBeVisible();

    // 2. Toggle ads_enabled on /admin/flags, verify state flips false -> true -> false
    await page.getByRole('link', { name: 'Feature Flags' }).click();
    await expect(page).toHaveURL(/\/admin\/flags$/);

    const adsFlagCard = page.getByTestId('admin-flag-ads_enabled');
    await expect(adsFlagCard).toBeVisible();
    const defaultToggleBtn = adsFlagCard.getByRole('button', { name: /Global default:/i });
    await expect(defaultToggleBtn).toHaveAttribute('aria-pressed', 'false');

    const [enableRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/admin/feature-flags/ads_enabled') &&
          res.request().method() === 'PUT',
      ),
      defaultToggleBtn.click(),
    ]);
    expect(enableRes.ok()).toBe(true);
    await expect(defaultToggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Saved feature flag ads_enabled.')).toBeVisible();

    // Restore ads_enabled back to false to preserve MVP default
    const [disableRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/admin/feature-flags/ads_enabled') &&
          res.request().method() === 'PUT',
      ),
      defaultToggleBtn.click(),
    ]);
    expect(disableRes.ok()).toBe(true);
    await expect(defaultToggleBtn).toHaveAttribute('aria-pressed', 'false');

    // 3. Approve a store on /admin/stores (wait for list render before branching)
    await page.getByRole('link', { name: 'Stores' }).click();
    await expect(page).toHaveURL(/\/admin\/stores$/);
    await expect(page.getByTestId('admin-store-row-sri-lakshmi-stores')).toBeVisible();

    const approveButton = page.getByRole('button', { name: 'Approve (LIVE)' }).first();
    if ((await approveButton.count()) > 0) {
      await approveButton.click();
      await expect(page.getByRole('status')).toContainText(/Updated .* to Live/i);
    } else {
      // Seeded DB where all stores start LIVE: verify suspend -> approve LIVE round-trip on Sri Lakshmi
      const lakshmiRow = page.getByTestId('admin-store-row-sri-lakshmi-stores');
      await lakshmiRow.getByRole('button', { name: 'Suspend' }).click();
      await lakshmiRow.getByLabel(/Suspension reason/i).fill('E2E verification check');
      await lakshmiRow.getByRole('button', { name: 'Confirm suspend' }).click();
      await expect(page.getByRole('status')).toContainText(/Suspended/i);

      await lakshmiRow.getByRole('button', { name: 'Approve (LIVE)' }).click();
      await expect(page.getByRole('status')).toContainText(/Live/i);
    }

    // 4. View Audit Log & inspect Before / After JSON diff
    await page.getByRole('link', { name: 'Audit Log' }).click();
    await expect(page).toHaveURL(/\/admin\/audit$/);

    const flagAuditRow = page.getByTestId('admin-audit-row-ADMIN_UPDATE_FEATURE_FLAG').first();
    await expect(flagAuditRow).toBeVisible();
    await flagAuditRow.getByRole('button', { name: 'Before / After Diff' }).click();
    await expect(flagAuditRow.getByText('Before')).toBeVisible();
    await expect(flagAuditRow.getByText('After')).toBeVisible();

    const storeAuditRow = page.getByTestId('admin-audit-row-ADMIN_UPDATE_STORE_STATUS').first();
    await expect(storeAuditRow).toBeVisible();

    consoleGuard.assertZeroErrors();
  });

  test('blocks and redirects non-admin CUSTOMER user attempting to open /admin/stores', async ({
    page,
    request,
  }) => {
    const consoleGuard = attachConsoleErrorGuard(page);

    await page.goto('/admin/stores');
    await completePhoneOtpInUi(page, request, SEED_PHONES.CUSTOMER_NON_ADMIN);

    await expect(page.getByRole('heading', { name: 'Admin access required' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    consoleGuard.assertZeroErrors();
  });
});
