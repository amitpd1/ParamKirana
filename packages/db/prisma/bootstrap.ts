import { PrismaClient, UnitType } from '@prisma/client';
import { IndianPhoneSchema, maskPhone } from '@paramkirana/shared';
import { pino } from 'pino';

const logger = pino({ name: 'paramkirana-bootstrap' });

const DEFAULT_CATEGORIES = [
  { slug: 'staples-grains', nameEn: 'Atta, Rice & Dal', nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ', sortOrder: 1 },
  { slug: 'oils-ghee', nameEn: 'Cooking Oil & Ghee', nameKn: 'ಅಡುಗೆ ಎಣ್ಣೆ ಮತ್ತು ತುಪ್ಪ', sortOrder: 2 },
  { slug: 'dairy-bakery', nameEn: 'Milk, Curd & Bakery', nameKn: 'ಹಾಲು, ಮೊಸರು ಮತ್ತು ಬೇಕರಿ', sortOrder: 3 },
  { slug: 'spices-masala', nameEn: 'Spices & Masala', nameKn: 'ಮಸಾಲೆ ಪದಾರ್ಥಗಳು', sortOrder: 4 },
  { slug: 'salt-sugar', nameEn: 'Salt, Sugar & Jaggery', nameKn: 'ಉಪ್ಪು, ಸಕ್ಕರೆ ಮತ್ತು ಬೆಲ್ಲ', sortOrder: 5 },
  { slug: 'tea-coffee', nameEn: 'Tea, Coffee & Beverages', nameKn: 'ಚಹಾ, ಕಾಫಿ ಮತ್ತು ಪಾನೀಯಗಳು', sortOrder: 6 },
  { slug: 'snacks-biscuits', nameEn: 'Biscuits & Snacks', nameKn: 'ಬಿಸ್ಕತ್ತು ಮತ್ತು ತಿಂಡಿಗಳು', sortOrder: 7 },
  { slug: 'noodles-instant', nameEn: 'Noodles & Instant Food', nameKn: 'ನೂಡಲ್ಸ್ ಮತ್ತು ತ್ವರಿತ ಆಹಾರ', sortOrder: 8 },
  { slug: 'personal-care', nameEn: 'Bath & Personal Care', nameKn: 'ಸಾಬೂನು ಮತ್ತು ವೈಯಕ್ತಿಕ ಆರೈಕೆ', sortOrder: 9 },
  { slug: 'home-cleaning', nameEn: 'Home & Laundry Care', nameKn: 'ಮನೆ ಮತ್ತು ಬಟ್ಟೆ ಸ್ವಚ್ಛತೆ', sortOrder: 10 },
] as const;

const DEFAULT_FLAGS = [
  {
    key: 'ai_assistant_enabled',
    description: 'Global kill switch for on-device AI owner assistant (OFF in MVP)',
    defaultValue: false,
    killSwitch: false,
  },
  {
    key: 'ads_enabled',
    description: 'Global switch for storefront ads (OFF in MVP; house-only later)',
    defaultValue: false,
    killSwitch: false,
  },
  {
    key: 'whatsapp_updates_enabled',
    description: 'Optional WhatsApp customer order updates',
    defaultValue: false,
    killSwitch: false,
  },
  {
    key: 'order_escalation_config',
    description: 'Alert escalation timings in seconds (0s, 60s, 2m, 3m, 5m)',
    defaultValue: { stepsSec: [0, 60, 120, 180, 300] },
    killSwitch: false,
  },
] as const;

const DEFAULT_AD_SLOTS = [
  { slotKey: 'STORE_HOME_TOP', pageType: 'STORE_HOME' as const, maxPerPage: 1 },
  { slotKey: 'SEARCH_SPONSORED_ROW', pageType: 'SEARCH' as const, maxPerPage: 1 },
  { slotKey: 'ORDER_CONFIRMED_STRIP', pageType: 'ORDER_CONFIRMED' as const, maxPerPage: 1 },
] as const;

interface StarterProductSpec {
  categorySlug: string;
  brand: string;
  nameEn: string;
  nameKn: string;
  synonyms: string[];
  unitType: UnitType;
  packSizeLabel: string;
  mrpPaise: number;
  barcode: string;
  manufacturer: string;
  netQuantityLabel: string;
}

const MINIMAL_STARTER_PRODUCTS: readonly StarterProductSpec[] = [
  {
    categorySlug: 'staples-grains',
    brand: 'Param Select',
    nameEn: 'Param Select Toor Dal 1 kg',
    nameKn: 'ತೊಗರಿ ಬೇಳೆ 1 kg',
    synonyms: ['togari bele', 'toor dal', 'arhar dal', 'tur dal'],
    unitType: 'LOOSE_WEIGHT',
    packSizeLabel: '1 kg',
    mrpPaise: 18500,
    barcode: '8901000200001',
    manufacturer: 'Karnataka Pulses Millers',
    netQuantityLabel: '1 kg',
  },
  {
    categorySlug: 'staples-grains',
    brand: 'Royal Karnataka',
    nameEn: 'Royal Karnataka Sona Masoori Raw Rice 5 kg',
    nameKn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ 5 kg',
    synonyms: ['akki', 'sona masoori', 'rice', 'bhatta'],
    unitType: 'LOOSE_WEIGHT',
    packSizeLabel: '5 kg',
    mrpPaise: 33000,
    barcode: '8901000200002',
    manufacturer: 'Gangavathi Rice Mills',
    netQuantityLabel: '5 kg',
  },
  {
    categorySlug: 'staples-grains',
    brand: 'Aashirvaad',
    nameEn: 'Aashirvaad Shudh Chakki Atta 5 kg',
    nameKn: 'ಗೋಧಿ ಹಿಟ್ಟು 5 kg',
    synonyms: ['godhi hittu', 'atta', 'wheat flour'],
    unitType: 'PACKED',
    packSizeLabel: '5 kg',
    mrpPaise: 27500,
    barcode: '8901000200003',
    manufacturer: 'ITC Limited',
    netQuantityLabel: '5 kg',
  },
  {
    categorySlug: 'oils-ghee',
    brand: 'Sunpure',
    nameEn: 'Sunpure Refined Sunflower Oil 1 L',
    nameKn: 'ಸೂರ್ಯಕಾಂತಿ ಅಡುಗೆ ಎಣ್ಣೆ 1 L',
    synonyms: ['aduge enne', 'sunflower oil', 'cooking oil'],
    unitType: 'PACKED',
    packSizeLabel: '1 L',
    mrpPaise: 15500,
    barcode: '8901000200004',
    manufacturer: 'MK Agrotech Pvt Ltd',
    netQuantityLabel: '1 L',
  },
  {
    categorySlug: 'dairy-bakery',
    brand: 'Nandini',
    nameEn: 'Nandini GoodLife Toned Milk 500 ml',
    nameKn: 'ನಂದಿನಿ ಹಾಲು 500 ml',
    synonyms: ['haalu', 'milk', 'nandini milk'],
    unitType: 'PACKED',
    packSizeLabel: '500 ml',
    mrpPaise: 3000,
    barcode: '8901000200005',
    manufacturer: 'Karnataka Milk Federation (KMF)',
    netQuantityLabel: '500 ml',
  },
  {
    categorySlug: 'salt-sugar',
    brand: 'Tata',
    nameEn: 'Tata Iodised Salt 1 kg',
    nameKn: 'ಟಾಟಾ ಉಪ್ಪು 1 kg',
    synonyms: ['uppu', 'salt', 'tata salt'],
    unitType: 'PACKED',
    packSizeLabel: '1 kg',
    mrpPaise: 3000,
    barcode: '8901000200006',
    manufacturer: 'Tata Consumer Products',
    netQuantityLabel: '1 kg',
  },
  {
    categorySlug: 'salt-sugar',
    brand: 'Madhur',
    nameEn: 'Madhur Refined Sugar 1 kg',
    nameKn: 'ಸಕ್ಕರೆ 1 kg',
    synonyms: ['sakkare', 'sugar', 'cheeni'],
    unitType: 'LOOSE_WEIGHT',
    packSizeLabel: '1 kg',
    mrpPaise: 5200,
    barcode: '8901000200007',
    manufacturer: 'Shree Renuka Sugars',
    netQuantityLabel: '1 kg',
  },
  {
    categorySlug: 'spices-masala',
    brand: 'MTR',
    nameEn: 'MTR Sambar Powder 200 g',
    nameKn: 'ಸಾಂಬಾರ್ ಪುಡಿ 200 g',
    synonyms: ['saaru pudi', 'huli pudi', 'sambar masala'],
    unitType: 'PACKED',
    packSizeLabel: '200 g',
    mrpPaise: 11500,
    barcode: '8901000200008',
    manufacturer: 'Orkla India (MTR Foods)',
    netQuantityLabel: '200 g',
  },
  {
    categorySlug: 'tea-coffee',
    brand: 'Bru',
    nameEn: 'Bru Green Label Filter Coffee 200 g',
    nameKn: 'ಫಿಲ್ಟರ್ ಕಾಫಿ ಪುಡಿ 200 g',
    synonyms: ['coffee pudi', 'filter coffee', 'kaapi'],
    unitType: 'PACKED',
    packSizeLabel: '200 g',
    mrpPaise: 12000,
    barcode: '8901000200009',
    manufacturer: 'Hindustan Unilever Limited',
    netQuantityLabel: '200 g',
  },
  {
    categorySlug: 'personal-care',
    brand: 'Mysore Sandal',
    nameEn: 'Mysore Sandal Sandalwood Bath Soap 125 g',
    nameKn: 'ಮೈಸೂರು ಸ್ಯಾಂಡಲ್ ಸಾಬೂನು 125 g',
    synonyms: ['sabunu', 'soap', 'mysore sandal'],
    unitType: 'PACKED',
    packSizeLabel: '125 g',
    mrpPaise: 7000,
    barcode: '8901000200010',
    manufacturer: 'Karnataka Soaps & Detergents Ltd (KSDL)',
    netQuantityLabel: '125 g',
  },
];

/**
 * Idempotent staging & production database bootstrap.
 * Creates ONLY platform baseline records (FeatureFlags OFF, AdSlots OFF, MasterCategories,
 * optional starter catalog when empty, and optional initial ADMIN user from BOOTSTRAP_ADMIN_PHONE).
 * Never creates fake demo stores, customers, or orders.
 */
async function main(): Promise<void> {
  const migrationUrl = process.env['DATABASE_MIGRATION_URL'] ?? process.env['DATABASE_URL'];
  if (!migrationUrl) {
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL is required for db:bootstrap.');
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: migrationUrl } },
  });

  try {
    logger.info('Bootstrapping platform feature flags (all MVP switches default OFF)...');
    for (const flag of DEFAULT_FLAGS) {
      await prisma.featureFlag.upsert({
        where: { key: flag.key },
        update: { description: flag.description },
        create: {
          key: flag.key,
          description: flag.description,
          defaultValue: flag.defaultValue,
          killSwitch: flag.killSwitch,
        },
      });
    }

    logger.info('Bootstrapping ad slot registry (disabled, houseOnly)...');
    for (const slot of DEFAULT_AD_SLOTS) {
      await prisma.adSlot.upsert({
        where: { slotKey: slot.slotKey },
        update: {},
        create: {
          slotKey: slot.slotKey,
          pageType: slot.pageType,
          maxPerPage: slot.maxPerPage,
          houseOnly: true,
          enabled: false,
        },
      });
    }

    logger.info('Bootstrapping master categories...');
    const categoryMap = new Map<string, string>();
    for (const cat of DEFAULT_CATEGORIES) {
      const saved = await prisma.masterCategory.upsert({
        where: { slug: cat.slug },
        update: { nameEn: cat.nameEn, nameKn: cat.nameKn, sortOrder: cat.sortOrder },
        create: {
          slug: cat.slug,
          nameEn: cat.nameEn,
          nameKn: cat.nameKn,
          sortOrder: cat.sortOrder,
          vertical: 'GROCERY',
        },
      });
      categoryMap.set(cat.slug, saved.id);
    }

    const seedStarter = process.env['BOOTSTRAP_STARTER_CATALOG'] === 'true';
    const existingMasterCount = await prisma.masterProduct.count();
    if (seedStarter && existingMasterCount === 0) {
      logger.info('Bootstrapping starter master products (catalog is empty)...');
      await prisma.masterProduct.createMany({
        data: MINIMAL_STARTER_PRODUCTS.flatMap((item) => {
          const categoryId = categoryMap.get(item.categorySlug);
          if (!categoryId) return [];
          return [
            {
              categoryId,
              brand: item.brand,
              nameEn: item.nameEn,
              nameKn: item.nameKn,
              synonyms: item.synonyms,
              unitType: item.unitType,
              packSizeLabel: item.packSizeLabel,
              mrpPaise: item.mrpPaise,
              barcodes: [item.barcode],
              manufacturer: item.manufacturer,
              countryOfOrigin: 'India',
              netQuantityLabel: item.netQuantityLabel,
            },
          ];
        }),
        skipDuplicates: true,
      });
    }

    const rawAdminPhone = process.env['BOOTSTRAP_ADMIN_PHONE']?.trim();
    if (rawAdminPhone) {
      const parsedPhone = IndianPhoneSchema.safeParse(rawAdminPhone);
      if (!parsedPhone.success) {
        throw new Error('BOOTSTRAP_ADMIN_PHONE must be a valid Indian E.164 phone (+91XXXXXXXXXX).');
      }
      const adminName = process.env['BOOTSTRAP_ADMIN_NAME']?.trim() || 'ParamKirana Admin';
      const adminUser = await prisma.user.upsert({
        where: { phone: parsedPhone.data },
        update: { role: 'ADMIN', isAgeVerified18: true },
        create: {
          phone: parsedPhone.data,
          name: adminName,
          role: 'ADMIN',
          isAgeVerified18: true,
        },
      });
      logger.info(
        { adminUserId: adminUser.id, phoneMasked: maskPhone(parsedPhone.data) },
        'Bootstrapped initial ADMIN user',
      );
    }

    logger.info(
      {
        masterCategories: categoryMap.size,
        masterProducts: await prisma.masterProduct.count(),
        featureFlags: await prisma.featureFlag.count(),
      },
      'Database bootstrap completed successfully',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, 'Database bootstrap failed');
  process.exit(1);
});
