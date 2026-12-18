export function normalizeSearchTerm(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function escapeSqlLikePattern(term: string): string {
  return term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function normalizeStoreSlug(raw: string): string {
  return raw.trim().toLowerCase();
}
