import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, UnitType } from '@prisma/client';
import { pino } from 'pino';

const logger = pino({ name: 'paramkirana-seed' });

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface SeedTemplate {
  categorySlug: string;
  brand: string;
  baseNameEn: string;
  baseNameKn: string;
  synonyms: string[];
  unitType: UnitType;
  variants: Array<{ label: string; mrpPaise: number; netQty: string }>;
  manufacturer: string;
}

const CATEGORIES = [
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

const BASE_TEMPLATES: SeedTemplate[] = [
  {
    categorySlug: 'staples-grains',
    brand: 'Param Select',
    baseNameEn: 'Toor Dal',
    baseNameKn: 'ತೊಗರಿ ಬೇಳೆ',
    synonyms: ['togari bele', 'toor dal', 'arhar dal', 'tur dal'],
    unitType: 'LOOSE_WEIGHT',
    variants: [
      { label: '500 g', mrpPaise: 9500, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 18500, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 36500, netQty: '2 kg' },
      { label: '5 kg', mrpPaise: 89000, netQty: '5 kg' },
      { label: '250 g', mrpPaise: 5000, netQty: '250 g' },
    ],
    manufacturer: 'Karnataka Pulses Millers',
  },
  {
    categorySlug: 'staples-grains',
    brand: 'Royal Karnataka',
    baseNameEn: 'Sona Masoori Raw Rice',
    baseNameKn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    synonyms: ['akki', 'sona masoori', 'rice', 'bhatta'],
    unitType: 'LOOSE_WEIGHT',
    variants: [
      { label: '1 kg', mrpPaise: 6800, netQty: '1 kg' },
      { label: '5 kg', mrpPaise: 33000, netQty: '5 kg' },
      { label: '10 kg', mrpPaise: 64000, netQty: '10 kg' },
      { label: '25 kg', mrpPaise: 155000, netQty: '25 kg' },
      { label: '2 kg', mrpPaise: 13400, netQty: '2 kg' },
    ],
    manufacturer: 'Gangavathi Rice Mills',
  },
  {
    categorySlug: 'staples-grains',
    brand: 'Aashirvaad',
    baseNameEn: 'Shudh Chakki Atta',
    baseNameKn: 'ಗೋಧಿ ಹಿಟ್ಟು',
    synonyms: ['godhi hittu', 'atta', 'wheat flour', 'chapati flour'],
    unitType: 'PACKED',
    variants: [
      { label: '1 kg', mrpPaise: 6200, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 12000, netQty: '2 kg' },
      { label: '5 kg', mrpPaise: 27500, netQty: '5 kg' },
      { label: '10 kg', mrpPaise: 53000, netQty: '10 kg' },
      { label: '500 g', mrpPaise: 3400, netQty: '500 g' },
    ],
    manufacturer: 'ITC Limited',
  },
  {
    categorySlug: 'staples-grains',
    brand: 'Param Select',
    baseNameEn: 'Ragi Flour',
    baseNameKn: 'ರಾಗಿ ಹಿಟ್ಟು',
    synonyms: ['ragi hittu', 'finger millet flour', 'ragi mudde'],
    unitType: 'PACKED',
    variants: [
      { label: '500 g', mrpPaise: 3200, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 6000, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 11800, netQty: '2 kg' },
      { label: '5 kg', mrpPaise: 28500, netQty: '5 kg' },
      { label: '250 g', mrpPaise: 1800, netQty: '250 g' },
    ],
    manufacturer: 'Mandya Millet Foods',
  },
  {
    categorySlug: 'oils-ghee',
    brand: 'Sunpure',
    baseNameEn: 'Refined Sunflower Oil',
    baseNameKn: 'ಸೂರ್ಯಕಾಂತಿ ಅಡುಗೆ ಎಣ್ಣೆ',
    synonyms: ['aduge enne', 'sunflower oil', 'cooking oil', 'sunpure'],
    unitType: 'PACKED',
    variants: [
      { label: '500 ml', mrpPaise: 8000, netQty: '500 ml' },
      { label: '1 L', mrpPaise: 15500, netQty: '1 L' },
      { label: '2 L', mrpPaise: 30500, netQty: '2 L' },
      { label: '5 L', mrpPaise: 76000, netQty: '5 L' },
      { label: '15 L Tin', mrpPaise: 225000, netQty: '15 L' },
    ],
    manufacturer: 'MK Agrotech Pvt Ltd',
  },
  {
    categorySlug: 'oils-ghee',
    brand: 'Nandini',
    baseNameEn: 'Pure Cow Ghee',
    baseNameKn: 'ನಂದಿನಿ ತುಪ್ಪ',
    synonyms: ['tuppa', 'ghee', 'nandini ghee', 'cow ghee'],
    unitType: 'PACKED',
    variants: [
      { label: '100 ml', mrpPaise: 7500, netQty: '100 ml' },
      { label: '200 ml', mrpPaise: 14500, netQty: '200 ml' },
      { label: '500 ml', mrpPaise: 34500, netQty: '500 ml' },
      { label: '1 L', mrpPaise: 66000, netQty: '1 L' },
      { label: '50 ml', mrpPaise: 4000, netQty: '50 ml' },
    ],
    manufacturer: 'Karnataka Milk Federation (KMF)',
  },
  {
    categorySlug: 'dairy-bakery',
    brand: 'Nandini',
    baseNameEn: 'GoodLife Toned Milk',
    baseNameKn: 'ನಂದಿನಿ ಹಾಲು',
    synonyms: ['haalu', 'milk', 'nandini milk', 'toned milk'],
    unitType: 'PACKED',
    variants: [
      { label: '200 ml', mrpPaise: 1500, netQty: '200 ml' },
      { label: '500 ml', mrpPaise: 3000, netQty: '500 ml' },
      { label: '1 L', mrpPaise: 6200, netQty: '1 L' },
      { label: '250 ml', mrpPaise: 1800, netQty: '250 ml' },
      { label: '2 L Pack', mrpPaise: 12200, netQty: '2 L' },
    ],
    manufacturer: 'Karnataka Milk Federation (KMF)',
  },
  {
    categorySlug: 'dairy-bakery',
    brand: 'Nandini',
    baseNameEn: 'Fresh Curd',
    baseNameKn: 'ನಂದಿನಿ ಮೊಸರು',
    synonyms: ['mosaru', 'curd', 'dahi', 'yogurt'],
    unitType: 'PACKED',
    variants: [
      { label: '200 g', mrpPaise: 1600, netQty: '200 g' },
      { label: '500 g', mrpPaise: 3200, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 6200, netQty: '1 kg' },
      { label: '400 g Cup', mrpPaise: 3500, netQty: '400 g' },
      { label: '100 g Cup', mrpPaise: 1200, netQty: '100 g' },
    ],
    manufacturer: 'Karnataka Milk Federation (KMF)',
  },
  {
    categorySlug: 'spices-masala',
    brand: 'MTR',
    baseNameEn: 'Sambar Powder',
    baseNameKn: 'ಸಾಂಬಾರ್ ಪುಡಿ',
    synonyms: ['saaru pudi', 'huli pudi', 'sambar masala', 'mtr'],
    unitType: 'PACKED',
    variants: [
      { label: '50 g', mrpPaise: 3200, netQty: '50 g' },
      { label: '100 g', mrpPaise: 6000, netQty: '100 g' },
      { label: '200 g', mrpPaise: 11500, netQty: '200 g' },
      { label: '500 g', mrpPaise: 26500, netQty: '500 g' },
      { label: '20 g', mrpPaise: 1500, netQty: '20 g' },
    ],
    manufacturer: 'Orkla India (MTR Foods)',
  },
  {
    categorySlug: 'spices-masala',
    brand: 'MTR',
    baseNameEn: 'Turmeric Powder',
    baseNameKn: 'ಅರಿಶಿನ ಪುಡಿ',
    synonyms: ['arishina pudi', 'haldi', 'turmeric'],
    unitType: 'PACKED',
    variants: [
      { label: '50 g', mrpPaise: 2000, netQty: '50 g' },
      { label: '100 g', mrpPaise: 3800, netQty: '100 g' },
      { label: '200 g', mrpPaise: 7200, netQty: '200 g' },
      { label: '500 g', mrpPaise: 17500, netQty: '500 g' },
      { label: '25 g', mrpPaise: 1000, netQty: '25 g' },
    ],
    manufacturer: 'Orkla India (MTR Foods)',
  },
  {
    categorySlug: 'salt-sugar',
    brand: 'Tata',
    baseNameEn: 'Iodised Salt',
    baseNameKn: 'ಟಾಟಾ ಉಪ್ಪು',
    synonyms: ['uppu', 'salt', 'tata salt', 'namak'],
    unitType: 'PACKED',
    variants: [
      { label: '500 g', mrpPaise: 1600, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 3000, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 5800, netQty: '2 kg' },
      { label: '1 kg Lite', mrpPaise: 4800, netQty: '1 kg' },
      { label: '1 kg Rock', mrpPaise: 9500, netQty: '1 kg' },
    ],
    manufacturer: 'Tata Consumer Products',
  },
  {
    categorySlug: 'salt-sugar',
    brand: 'Madhur',
    baseNameEn: 'Refined Sugar',
    baseNameKn: 'ಸಕ್ಕರೆ',
    synonyms: ['sakkare', 'sugar', 'cheeni'],
    unitType: 'LOOSE_WEIGHT',
    variants: [
      { label: '500 g', mrpPaise: 2800, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 5200, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 10200, netQty: '2 kg' },
      { label: '5 kg', mrpPaise: 25000, netQty: '5 kg' },
      { label: '250 g', mrpPaise: 1500, netQty: '250 g' },
    ],
    manufacturer: 'Shree Renuka Sugars',
  },
  {
    categorySlug: 'tea-coffee',
    brand: 'Brooke Bond',
    baseNameEn: 'Red Label Tea',
    baseNameKn: 'ರೆಡ್ ಲೇಬಲ್ ಚಹಾ ಪುಡಿ',
    synonyms: ['chaha', 'tea', 'chai patti', 'red label'],
    unitType: 'PACKED',
    variants: [
      { label: '100 g', mrpPaise: 5500, netQty: '100 g' },
      { label: '250 g', mrpPaise: 13500, netQty: '250 g' },
      { label: '500 g', mrpPaise: 26500, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 52000, netQty: '1 kg' },
      { label: '50 g', mrpPaise: 2800, netQty: '50 g' },
    ],
    manufacturer: 'Hindustan Unilever Limited',
  },
  {
    categorySlug: 'tea-coffee',
    brand: 'Bru',
    baseNameEn: 'Green Label Filter Coffee',
    baseNameKn: 'ಫಿಲ್ಟರ್ ಕಾಫಿ ಪುಡಿ',
    synonyms: ['coffee pudi', 'filter coffee', 'kaapi', 'bru'],
    unitType: 'PACKED',
    variants: [
      { label: '100 g', mrpPaise: 6200, netQty: '100 g' },
      { label: '200 g', mrpPaise: 12000, netQty: '200 g' },
      { label: '500 g', mrpPaise: 28500, netQty: '500 g' },
      { label: '50 g', mrpPaise: 3200, netQty: '50 g' },
      { label: '250 g', mrpPaise: 14500, netQty: '250 g' },
    ],
    manufacturer: 'Hindustan Unilever Limited',
  },
  {
    categorySlug: 'snacks-biscuits',
    brand: 'Britannia',
    baseNameEn: 'Good Day Cashew Biscuits',
    baseNameKn: 'ಗುಡ್ ಡೇ ಬಿಸ್ಕತ್ತು',
    synonyms: ['biscuit', 'good day', 'britannia', 'snacks'],
    unitType: 'PACKED',
    variants: [
      { label: '60 g', mrpPaise: 1000, netQty: '60 g' },
      { label: '100 g', mrpPaise: 2000, netQty: '100 g' },
      { label: '200 g', mrpPaise: 4000, netQty: '200 g' },
      { label: '600 g Family', mrpPaise: 11000, netQty: '600 g' },
      { label: '30 g Mini', mrpPaise: 500, netQty: '30 g' },
    ],
    manufacturer: 'Britannia Industries Ltd',
  },
  {
    categorySlug: 'snacks-biscuits',
    brand: 'Parle',
    baseNameEn: 'Parle-G Glucose Biscuits',
    baseNameKn: 'ಪಾರ್ಲೆ-ಜಿ ಬಿಸ್ಕತ್ತು',
    synonyms: ['parle g', 'glucose biscuit', 'chai biscuit'],
    unitType: 'PACKED',
    variants: [
      { label: '50 g', mrpPaise: 500, netQty: '50 g' },
      { label: '100 g', mrpPaise: 1000, netQty: '100 g' },
      { label: '250 g', mrpPaise: 2500, netQty: '250 g' },
      { label: '800 g', mrpPaise: 8500, netQty: '800 g' },
      { label: '400 g', mrpPaise: 4500, netQty: '400 g' },
    ],
    manufacturer: 'Parle Products Pvt Ltd',
  },
  {
    categorySlug: 'noodles-instant',
    brand: 'Maggi',
    baseNameEn: '2-Minute Masala Noodles',
    baseNameKn: 'ಮ್ಯಾಗಿ ನೂಡಲ್ಸ್',
    synonyms: ['maggi', 'noodles', 'instant noodles'],
    unitType: 'PACKED',
    variants: [
      { label: '70 g Single', mrpPaise: 1400, netQty: '70 g' },
      { label: '140 g Twin', mrpPaise: 2800, netQty: '140 g' },
      { label: '280 g 4-Pack', mrpPaise: 5600, netQty: '280 g' },
      { label: '560 g 8-Pack', mrpPaise: 11200, netQty: '560 g' },
      { label: '840 g 12-Pack', mrpPaise: 16500, netQty: '840 g' },
    ],
    manufacturer: 'Nestle India Ltd',
  },
  {
    categorySlug: 'personal-care',
    brand: 'Mysore Sandal',
    baseNameEn: 'Sandalwood Bath Soap',
    baseNameKn: 'ಮೈಸೂರು ಸ್ಯಾಂಡಲ್ ಸಾಬೂನು',
    synonyms: ['sabunu', 'soap', 'mysore sandal', 'bath soap'],
    unitType: 'PACKED',
    variants: [
      { label: '75 g', mrpPaise: 4200, netQty: '75 g' },
      { label: '125 g', mrpPaise: 7000, netQty: '125 g' },
      { label: '150 g', mrpPaise: 8500, netQty: '150 g' },
      { label: '3x125 g Pack', mrpPaise: 20500, netQty: '375 g' },
      { label: '3x75 g Pack', mrpPaise: 12000, netQty: '225 g' },
    ],
    manufacturer: 'Karnataka Soaps & Detergents Ltd (KSDL)',
  },
  {
    categorySlug: 'personal-care',
    brand: 'Colgate',
    baseNameEn: 'Strong Teeth Toothpaste',
    baseNameKn: 'ಕೋಲ್ಗೇಟ್ ಟೂತ್‌ಪೇಸ್ಟ್',
    synonyms: ['toothpaste', 'paste', 'colgate', 'hallu paste'],
    unitType: 'PACKED',
    variants: [
      { label: '50 g', mrpPaise: 3200, netQty: '50 g' },
      { label: '100 g', mrpPaise: 6800, netQty: '100 g' },
      { label: '200 g', mrpPaise: 12800, netQty: '200 g' },
      { label: '300 g Saver', mrpPaise: 18500, netQty: '300 g' },
      { label: '500 g Family', mrpPaise: 29500, netQty: '500 g' },
    ],
    manufacturer: 'Colgate-Palmolive (India) Ltd',
  },
  {
    categorySlug: 'home-cleaning',
    brand: 'Surf Excel',
    baseNameEn: 'Easy Wash Detergent Powder',
    baseNameKn: 'ಬಟ್ಟೆ ಒಗೆಯುವ ಪುಡಿ',
    synonyms: ['detergent', 'washing powder', 'surf excel', 'batte pudi'],
    unitType: 'PACKED',
    variants: [
      { label: '100 g', mrpPaise: 1500, netQty: '100 g' },
      { label: '500 g', mrpPaise: 7200, netQty: '500 g' },
      { label: '1 kg', mrpPaise: 13800, netQty: '1 kg' },
      { label: '2 kg', mrpPaise: 27000, netQty: '2 kg' },
      { label: '4 kg', mrpPaise: 52000, netQty: '4 kg' },
    ],
    manufacturer: 'Hindustan Unilever Limited',
  },
];

// Expand 20 authentic templates x 5 regional brand/grade series x 5 variants = 500 curated Karnataka items
const SERIES_TIERS = [
  { suffixEn: '', suffixKn: '', multiplier: 1.0 },
  { suffixEn: 'Premium', suffixKn: 'ಪ್ರೀಮಿಯಂ', multiplier: 1.12 },
  { suffixEn: 'Everyday Value', suffixKn: 'ದೈನಂದಿನ', multiplier: 0.92 },
  { suffixEn: 'Gold', suffixKn: 'ಗೋಲ್ಡ್', multiplier: 1.18 },
  { suffixEn: 'Classic', suffixKn: 'ಕ್ಲಾಸಿಕ್', multiplier: 1.0 },
] as const;

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error(
      'Refusing to run dev seed.ts in NODE_ENV=production. Use `prisma migrate deploy` for schema and RLS policies.',
    );
  }

  const migrationUrl = process.env['DATABASE_MIGRATION_URL'] ?? process.env['DATABASE_URL'];
  const prisma = new PrismaClient({
    ...(migrationUrl ? { datasources: { db: { url: migrationUrl } } } : {}),
  });

  try {
    logger.info('Applying RLS policies and trigram indexes...');
    const rlsSql = readFileSync(resolve(__dirname, 'sql/rls_and_indexes.sql'), 'utf-8');
    const statements = rlsSql
      .split(/^-- @statement\s*$/m)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const stmt of statements) {
      await prisma.$executeRawUnsafe(stmt);
    }

    logger.info('Seeding platform users...');
    const adminUser = await prisma.user.upsert({
      where: { phone: '+919000000000' },
      update: { role: 'ADMIN', name: 'ParamKirana Admin', isAgeVerified18: true },
      create: {
        phone: '+919000000000',
        name: 'ParamKirana Admin',
        role: 'ADMIN',
        isAgeVerified18: true,
      },
    });

    const ownerA = await prisma.user.upsert({
      where: { phone: '+919000000001' },
      update: { role: 'OWNER', name: 'Ravi Kumar', isAgeVerified18: true },
      create: {
        phone: '+919000000001',
        name: 'Ravi Kumar',
        role: 'OWNER',
        isAgeVerified18: true,
      },
    });

    const ownerB = await prisma.user.upsert({
      where: { phone: '+919000000002' },
      update: { role: 'OWNER', name: 'Lakshmi Devi', isAgeVerified18: true },
      create: {
        phone: '+919000000002',
        name: 'Lakshmi Devi',
        role: 'OWNER',
        isAgeVerified18: true,
      },
    });

    const demoCustomer = await prisma.user.upsert({
      where: { phone: '+919000000010' },
      update: { role: 'CUSTOMER', name: 'Ananya Rao', isAgeVerified18: true },
      create: {
        phone: '+919000000010',
        name: 'Ananya Rao',
        role: 'CUSTOMER',
        isAgeVerified18: true,
      },
    });

    logger.info('Seeding demo live stores...');
    const defaultHours = {
      mon: { open: '07:00', close: '22:00', closed: false },
      tue: { open: '07:00', close: '22:00', closed: false },
      wed: { open: '07:00', close: '22:00', closed: false },
      thu: { open: '07:00', close: '22:00', closed: false },
      fri: { open: '07:00', close: '22:00', closed: false },
      sat: { open: '07:00', close: '22:00', closed: false },
      sun: { open: '08:00', close: '21:00', closed: false },
    };

    const storeA = await prisma.store.upsert({
      where: { slug: 'ravi-stores' },
      update: { status: 'LIVE', isOpenNow: true },
      create: {
        slug: 'ravi-stores',
        name: 'Ravi Provision Stores',
        tagline: 'Fresh daily groceries for Malleshwaram & MG Road',
        ownerUserId: ownerA.id,
        phone: '+919000000001',
        addressLine: '14, 8th Cross, Malleshwaram',
        landmark: 'Near Sai Baba Temple',
        city: 'Bengaluru',
        pincode: '560001',
        lat: 12.9716,
        lng: 77.5946,
        fssaiNumber: '21226001000111',
        upiId: 'ravistores@okicici',
        upiPayeeName: 'Ravi Provision Stores',
        status: 'LIVE',
        isOpenNow: true,
        hoursJson: defaultHours,
        supportsPickup: true,
        supportsDelivery: true,
        deliveryPincodes: ['560001', '560002', '560003'],
        minOrderPaise: 10000,
        deliveryFeePaise: 2000,
        freeDeliveryAbovePaise: 50000,
      },
    });

    const storeB = await prisma.store.upsert({
      where: { slug: 'sri-lakshmi-stores' },
      update: { status: 'LIVE', isOpenNow: true },
      create: {
        slug: 'sri-lakshmi-stores',
        name: 'Sri Lakshmi Kirana & General',
        tagline: 'Trusted neighbourhood staples since 1998',
        ownerUserId: ownerB.id,
        phone: '+919000000002',
        addressLine: '42, Avenue Road',
        landmark: 'Opposite Canara Bank',
        city: 'Bengaluru',
        pincode: '560002',
        lat: 12.9698,
        lng: 77.5801,
        fssaiNumber: '21226001000222',
        upiId: 'srilakshmikira@okaxis',
        upiPayeeName: 'Sri Lakshmi Kirana',
        status: 'LIVE',
        isOpenNow: true,
        hoursJson: defaultHours,
        supportsPickup: true,
        supportsDelivery: true,
        deliveryPincodes: ['560001', '560002'],
        minOrderPaise: 15000,
        deliveryFeePaise: 1500,
        freeDeliveryAbovePaise: 40000,
      },
    });

    logger.info('Seeding master categories...');
    const categoryMap = new Map<string, string>();
    for (const cat of CATEGORIES) {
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

    const existingMasterCount = await prisma.masterProduct.count();
    if (existingMasterCount < 500) {
      logger.info('Seeding 500 curated Karnataka starter products...');
      const productsToCreate: Array<{
        categoryId: string;
        brand: string;
        nameEn: string;
        nameKn: string;
        synonyms: string[];
        unitType: UnitType;
        packSizeLabel: string;
        mrpPaise: number;
        barcodes: string[];
        manufacturer: string;
        countryOfOrigin: string;
        netQuantityLabel: string;
      }> = [];

      let skuSeq = 100001;
      for (const tmpl of BASE_TEMPLATES) {
        const categoryId = categoryMap.get(tmpl.categorySlug);
        if (!categoryId) continue;

        for (const tier of SERIES_TIERS) {
          for (const variant of tmpl.variants) {
            const nameEn = [tmpl.brand, tier.suffixEn, tmpl.baseNameEn, variant.label]
              .filter(Boolean)
              .join(' ');
            const nameKn = [tmpl.baseNameKn, tier.suffixKn, variant.label]
              .filter(Boolean)
              .join(' ');
            const mrpPaise = Math.round((variant.mrpPaise * tier.multiplier) / 100) * 100;

            productsToCreate.push({
              categoryId,
              brand: tmpl.brand,
              nameEn,
              nameKn,
              synonyms: tmpl.synonyms,
              unitType: tmpl.unitType,
              packSizeLabel: variant.label,
              mrpPaise,
              barcodes: [`8901000${skuSeq++}`],
              manufacturer: tmpl.manufacturer,
              countryOfOrigin: 'India',
              netQuantityLabel: variant.netQty,
            });
          }
        }
      }

      await prisma.masterProduct.createMany({
        data: productsToCreate,
        skipDuplicates: true,
      });
    }

    const masterProducts = await prisma.masterProduct.findMany({
      take: 100,
      orderBy: { createdAt: 'asc' },
    });

    logger.info('Stocking demo stores with distinct prices for RLS & storefront testing...');
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'true', true)`;

        const storeProductRows = masterProducts.flatMap((mp) => {
          const weightSteps = mp.unitType === 'LOOSE_WEIGHT' ? [250, 500, 1000] : [];
          return [
            {
              storeId: storeA.id,
              masterProductId: mp.id,
              categoryId: mp.categoryId,
              pricePaise: Math.max(100, Math.round((mp.mrpPaise * 0.95) / 100) * 100),
              mrpPaise: mp.mrpPaise,
              unitType: mp.unitType,
              weightStepsGrams: weightSteps,
              inStock: true,
            },
            {
              storeId: storeB.id,
              masterProductId: mp.id,
              categoryId: mp.categoryId,
              pricePaise: mp.mrpPaise,
              mrpPaise: mp.mrpPaise,
              unitType: mp.unitType,
              weightStepsGrams: weightSteps,
              inStock: true,
            },
          ];
        });

        await tx.storeProduct.createMany({
          data: storeProductRows,
          skipDuplicates: true,
        });
      },
      { timeout: 30_000 },
    );

    logger.info('Seeding default feature flags & house ad slots...');
    const defaultFlags = [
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
    ];

    for (const flag of defaultFlags) {
      await prisma.featureFlag.upsert({
        where: { key: flag.key },
        update: { description: flag.description },
        create: flag,
      });
    }

    const defaultAdSlots = [
      { slotKey: 'STORE_HOME_TOP', pageType: 'STORE_HOME' as const, maxPerPage: 1 },
      { slotKey: 'SEARCH_SPONSORED_ROW', pageType: 'SEARCH' as const, maxPerPage: 1 },
      { slotKey: 'ORDER_CONFIRMED_STRIP', pageType: 'ORDER_CONFIRMED' as const, maxPerPage: 1 },
    ];

    for (const slot of defaultAdSlots) {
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

    logger.info(
      {
        adminId: adminUser.id,
        storeA: storeA.slug,
        storeB: storeB.slug,
        demoCustomerId: demoCustomer.id,
        masterProductCount: await prisma.masterProduct.count(),
      },
      'Seed completed successfully',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, 'Seed failed');
  process.exit(1);
});
