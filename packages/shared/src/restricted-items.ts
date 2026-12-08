export const RESTRICTED_CATEGORIES = [
  'tobacco',
  'cigarettes',
  'vapes',
  'nicotine',
  'alcohol',
  'liquor',
  'medicines',
  'pharmacy',
  'rx-drugs',
  'otc-drugs',
  'lottery',
  'gambling',
] as const;

const RESTRICTED_KEYWORDS: readonly string[] = [
  // Tobacco / Cigarettes / Nicotine / Vapes
  'cigarette',
  'cigarettes',
  'tobacco',
  'bidi',
  'beedi',
  'gutka',
  'gutkha',
  'khaini',
  'pan masala',
  'paan masala',
  'zarda',
  'snuff',
  'vape',
  'e-cigarette',
  'nicotine',
  'hookah',
  'gold flake',
  'marlboro',
  'classic milds',
  'wills navy cut',
  'vimal',
  'rajnigandha',
  'manikchand',
  // Alcohol
  'alcohol',
  'beer',
  'whisky',
  'whiskey',
  'vodka',
  'rum',
  'gin',
  'brandy',
  'wine',
  'liquor',
  'kingfisher beer',
  'old monk',
  'royal stag',
  'toddy',
  // Prescription & OTC medicines
  'paracetamol',
  'dolo 650',
  'crocin',
  'ibuprofen',
  'aspirin',
  'antibiotic',
  'amoxicillin',
  'azithromycin',
  'cetirizine',
  'disprin',
  'combiflam',
  'cough syrup',
  'tablet',
  'capsule',
  'prescription drug',
  'schedule h',
  // Lottery / Gambling
  'lottery ticket',
  'matka',
];

export interface RestrictedItemCheckInput {
  name: string;
  categorySlug?: string | null;
  tags?: readonly string[];
}

export interface RestrictedItemCheckResult {
  restricted: boolean;
  reason?: string;
}

export function checkRestrictedItem(
  input: RestrictedItemCheckInput,
): RestrictedItemCheckResult {
  const normalizedCategory = (input.categorySlug ?? '').trim().toLowerCase();
  if (
    normalizedCategory.length > 0 &&
    (RESTRICTED_CATEGORIES as readonly string[]).includes(normalizedCategory)
  ) {
    return {
      restricted: true,
      reason: `Category '${normalizedCategory}' is blocked by platform policy.`,
    };
  }

  const haystack = [input.name, ...(input.tags ?? [])]
    .join(' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ');

  for (const keyword of RESTRICTED_KEYWORDS) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i');
    if (regex.test(haystack)) {
      return {
        restricted: true,
        reason: `Item matches restricted product policy ('${keyword}').`,
      };
    }
  }

  return { restricted: false };
}

export class RestrictedItemError extends Error {
  public readonly code = 'RESTRICTED_ITEM_BLOCKED';

  constructor(reason: string) {
    super(reason);
    this.name = 'RestrictedItemError';
  }
}

export function assertNotRestrictedItem(input: RestrictedItemCheckInput): void {
  const result = checkRestrictedItem(input);
  if (result.restricted) {
    throw new RestrictedItemError(result.reason ?? 'Item is restricted.');
  }
}
