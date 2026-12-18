import { describe, expect, it } from 'vitest';
import {
  extractCatalogImportErrors,
  extractEscalationSteps,
  formatJsonForDiff,
  isAdminRole,
  parseEscalationStepsInput,
} from './admin-api';
import { ApiError } from './api-client';

describe('admin Control Center helpers', () => {
  it('validates and parses 5-step order_escalation_config timings', () => {
    expect(parseEscalationStepsInput(['0', '60', '120', '180', '300'])).toEqual({
      stepsSec: [0, 60, 120, 180, 300],
    });
    expect(parseEscalationStepsInput(['0', '0', '120', '180', '300'])).toBeNull();
    expect(parseEscalationStepsInput(['', '60', '120', '180', '300'])).toBeNull();
    expect(parseEscalationStepsInput(['0', '60', '120'])).toBeNull();
    expect(extractEscalationSteps({ stepsSec: [0, 45, 90, 150, 240] })).toEqual([
      0, 45, 90, 150, 240,
    ]);
    expect(extractEscalationSteps(null)).toEqual([0, 60, 120, 180, 300]);
  });

  it('extracts row-level CSV import errors from 422 ApiError details', () => {
    const err = new ApiError(422, 'CATALOG_IMPORT_VALIDATION_FAILED', 'Rejected', {
      code: 'CATALOG_IMPORT_VALIDATION_FAILED',
      errors: [
        {
          row: 2,
          code: 'RESTRICTED_ITEM_BLOCKED',
          field: 'nameEn',
          message: 'Tobacco is not allowed',
        },
        { row: 4, code: 'VALIDATION_ERROR', field: 'mrpPaise', message: 'MRP required' },
      ],
    });
    expect(extractCatalogImportErrors(err)).toHaveLength(2);
    expect(extractCatalogImportErrors(err)[0]?.row).toBe(2);
    expect(extractCatalogImportErrors(new Error('other'))).toEqual([]);
  });

  it('checks strict ADMIN role gate and formats audit JSON diffs safely', () => {
    expect(isAdminRole('ADMIN')).toBe(true);
    expect(isAdminRole('OWNER')).toBe(false);
    expect(isAdminRole('CUSTOMER')).toBe(false);
    expect(isAdminRole(null)).toBe(false);

    expect(formatJsonForDiff({ status: 'LIVE' })).toContain('"status": "LIVE"');
    expect(formatJsonForDiff(null)).toBe('');
  });
});
