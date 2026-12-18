export interface ParsedCsvRow {
  rowNumber: number;
  raw: Record<string, unknown>;
}

/**
 * Minimal RFC-4180 CSV parser supporting quoted fields, escaped double-quotes (""),
 * embedded commas, and LF / CRLF line endings without external dependencies.
 */
function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i]!;
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (char === '\r' && nextChar === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (char === '\n' || char === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += char;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function splitDelimitedList(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(/[|;]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function parseOptionalInt(value: string | undefined): number | undefined {
  if (!value || value.trim().length === 0) {
    return undefined;
  }
  const num = Number(value.trim());
  return Number.isFinite(num) ? num : Number.NaN;
}

const HEADER_ALIASES: Readonly<Record<string, string>> = {
  categoryslug: 'categorySlug',
  category_slug: 'categorySlug',
  vertical: 'vertical',
  brand: 'brand',
  nameen: 'nameEn',
  name_en: 'nameEn',
  namekn: 'nameKn',
  name_kn: 'nameKn',
  synonyms: 'synonyms',
  unittype: 'unitType',
  unit_type: 'unitType',
  packsizelabel: 'packSizeLabel',
  pack_size_label: 'packSizeLabel',
  mrppaise: 'mrpPaise',
  mrp_paise: 'mrpPaise',
  netquantitylabel: 'netQuantityLabel',
  net_quantity_label: 'netQuantityLabel',
  countryoforigin: 'countryOfOrigin',
  country_of_origin: 'countryOfOrigin',
  barcodes: 'barcodes',
  imageurl: 'imageUrl',
  image_url: 'imageUrl',
  manufacturer: 'manufacturer',
  packer: 'packer',
  hsncode: 'hsnCode',
  hsn_code: 'hsnCode',
  gstratebps: 'gstRateBps',
  gst_rate_bps: 'gstRateBps',
  fssaicategory: 'fssaiCategory',
  fssai_category: 'fssaiCategory',
  variantlabel: 'variantLabel',
  variant_label: 'variantLabel',
};

export function parseMasterCatalogCsv(csvText: string): ParsedCsvRow[] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const matrix = parseCsvLines(cleanText);
  if (matrix.length < 2) {
    return [];
  }

  const headers = matrix[0]!.map((header) => {
    const normalized = header.trim().toLowerCase().replace(/\s+/g, '');
    return HEADER_ALIASES[normalized] ?? header.trim();
  });

  const parsedRows: ParsedCsvRow[] = [];
  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
    const cells = matrix[rowIndex]!;
    const rawMap: Record<string, string> = {};
    for (let colIndex = 0; colIndex < headers.length; colIndex += 1) {
      const key = headers[colIndex];
      if (!key) continue;
      rawMap[key] = (cells[colIndex] ?? '').trim();
    }

    const mrpPaise = parseOptionalInt(rawMap['mrpPaise']);
    const gstRateBps = parseOptionalInt(rawMap['gstRateBps']);

    const rowObject: Record<string, unknown> = {
      categorySlug: rawMap['categorySlug'] || undefined,
      ...(rawMap['vertical'] ? { vertical: rawMap['vertical'].toUpperCase() } : {}),
      brand: rawMap['brand'] || undefined,
      nameEn: rawMap['nameEn'] || undefined,
      nameKn: rawMap['nameKn'] || undefined,
      synonyms: splitDelimitedList(rawMap['synonyms']),
      ...(rawMap['unitType'] ? { unitType: rawMap['unitType'].toUpperCase() } : {}),
      packSizeLabel: rawMap['packSizeLabel'] || undefined,
      mrpPaise,
      netQuantityLabel: rawMap['netQuantityLabel'] || undefined,
      countryOfOrigin: rawMap['countryOfOrigin'] || undefined,
      barcodes: splitDelimitedList(rawMap['barcodes']),
      ...(rawMap['imageUrl'] ? { imageUrl: rawMap['imageUrl'] } : {}),
      ...(rawMap['manufacturer'] ? { manufacturer: rawMap['manufacturer'] } : {}),
      ...(rawMap['packer'] ? { packer: rawMap['packer'] } : {}),
      ...(rawMap['hsnCode'] ? { hsnCode: rawMap['hsnCode'] } : {}),
      ...(gstRateBps !== undefined ? { gstRateBps } : {}),
      ...(rawMap['fssaiCategory'] ? { fssaiCategory: rawMap['fssaiCategory'] } : {}),
      ...(rawMap['variantLabel'] ? { variantLabel: rawMap['variantLabel'] } : {}),
    };

    parsedRows.push({
      rowNumber: rowIndex + 1,
      raw: rowObject,
    });
  }

  return parsedRows;
}
