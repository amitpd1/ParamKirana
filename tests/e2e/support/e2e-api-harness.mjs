import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Server: SocketIOServer } = require('../../../apps/api/node_modules/socket.io');

const PORT = Number(process.env.PORT ?? 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:3000';

const EMERALD_THEME = {
  key: 'emerald',
  name: 'Emerald Kirana',
  primaryHex: '#047857',
  primaryForegroundHex: '#FFFFFF',
  surfaceHex: '#ECFDF5',
  accentHex: '#065F46',
};

function maskPhone(phone) {
  const digits = String(phone).replace(/\D/g, '');
  const last10 = digits.slice(-10);
  if (last10.length < 10) return 'XXXXXX0000';
  return `${last10.slice(0, 2)}XXXX${last10.slice(-4)}`;
}

function buildUpiIntentUri({ upiId, payeeName, amountPaise, orderNumber }) {
  if (!upiId || amountPaise <= 0) return null;
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: (amountPaise / 100).toFixed(2),
    tn: `Order ${orderNumber}`,
    cu: 'INR',
  });
  return `upi://pay?${params.toString()}`;
}

function createInitialState() {
  const storeRaviId = '11111111-1111-4111-8111-111111111101';
  const storeLakshmiId = '11111111-1111-4111-8111-111111111102';
  const storePendingId = '11111111-1111-4111-8111-111111111103';

  const catStaplesId = '22222222-2222-4222-8222-222222222201';
  const catDairyId = '22222222-2222-4222-8222-222222222202';

  const usersByPhone = new Map([
    [
      '+919000000000',
      { id: '33333333-3333-4333-8333-333333333300', role: 'ADMIN', name: 'ParamKirana Admin', phone: '+919000000000', storeId: null },
    ],
    [
      '+919000000001',
      { id: '33333333-3333-4333-8333-333333333301', role: 'OWNER', name: 'Ravi Kumar', phone: '+919000000001', storeId: storeRaviId },
    ],
    [
      '+919000000010',
      { id: '33333333-3333-4333-8333-333333333310', role: 'CUSTOMER', name: 'Ananya Rao', phone: '+919000000010', storeId: null },
    ],
  ]);

  const stores = [
    {
      id: storeRaviId,
      slug: 'ravi-stores',
      vertical: 'GROCERY',
      name: 'Ravi Provision Stores',
      tagline: 'Fresh daily groceries for Malleshwaram & MG Road',
      logoUrl: null,
      bannerUrl: null,
      themePaletteKey: 'emerald',
      theme: EMERALD_THEME,
      addressLine: '14, 8th Cross, Malleshwaram',
      landmark: 'Near Sai Baba Temple',
      city: 'Bengaluru',
      pincode: '560001',
      lat: 12.9716,
      lng: 77.5946,
      fssaiNumber: '21226001000111',
      status: 'LIVE',
      isOpenNow: true,
      hours: null,
      deliveryRules: {
        supportsPickup: true,
        supportsDelivery: true,
        deliveryPincodes: ['560001', '560002', '560003'],
        minOrderPaise: 10_000,
        deliveryFeePaise: 2_000,
        freeDeliveryAbovePaise: 50_000,
      },
      upi: {
        upiId: 'ravistores@okicici',
        upiPayeeName: 'Ravi Provision Stores',
      },
      contact: {
        phone: '+919000000001',
        whatsappOptIn: true,
        whatsappNumber: '+919000000001',
      },
      defaultLanguage: 'en',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: storeLakshmiId,
      slug: 'sri-lakshmi-stores',
      vertical: 'GROCERY',
      name: 'Sri Lakshmi Kirana & General',
      tagline: 'Trusted neighbourhood staples since 1998',
      logoUrl: null,
      bannerUrl: null,
      themePaletteKey: 'saffron',
      theme: EMERALD_THEME,
      addressLine: '42, Avenue Road',
      landmark: 'Opposite Canara Bank',
      city: 'Bengaluru',
      pincode: '560002',
      lat: 12.9698,
      lng: 77.5801,
      fssaiNumber: '21226001000222',
      status: 'LIVE',
      isOpenNow: true,
      hours: null,
      deliveryRules: {
        supportsPickup: true,
        supportsDelivery: true,
        deliveryPincodes: ['560001', '560002'],
        minOrderPaise: 15_000,
        deliveryFeePaise: 1_500,
        freeDeliveryAbovePaise: 40_000,
      },
      upi: {
        upiId: 'srilakshmi@okaxis',
        upiPayeeName: 'Sri Lakshmi Kirana',
      },
      contact: {
        phone: '+919000000002',
        whatsappOptIn: false,
        whatsappNumber: null,
      },
      defaultLanguage: 'en',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: storePendingId,
      slug: 'kaveri-provisions',
      vertical: 'GROCERY',
      name: 'Kaveri Provisions',
      tagline: 'Neighbourhood essentials',
      logoUrl: null,
      bannerUrl: null,
      themePaletteKey: 'indigo',
      theme: EMERALD_THEME,
      addressLine: '88, 3rd Block, Jayanagar',
      landmark: 'Near Metro Station',
      city: 'Bengaluru',
      pincode: '560011',
      lat: 12.9279,
      lng: 77.5831,
      fssaiNumber: '21226001000333',
      status: 'PENDING_VERIFICATION',
      isOpenNow: true,
      hours: null,
      deliveryRules: {
        supportsPickup: true,
        supportsDelivery: true,
        deliveryPincodes: ['560011'],
        minOrderPaise: 10_000,
        deliveryFeePaise: 2_000,
        freeDeliveryAbovePaise: 50_000,
      },
      upi: {
        upiId: 'kaveriprovisions@upi',
        upiPayeeName: 'Kaveri Provisions',
      },
      contact: {
        phone: '+919000000003',
        whatsappOptIn: false,
        whatsappNumber: null,
      },
      defaultLanguage: 'en',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const categories = [
    { id: catStaplesId, slug: 'staples-grains', nameEn: 'Atta, Rice & Dal', nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ', iconUrl: null, sortOrder: 1, itemCount: 2 },
    { id: catDairyId, slug: 'dairy-bakery', nameEn: 'Milk, Curd & Bakery', nameKn: 'ಹಾಲು, ಮೊಸರು ಮತ್ತು ಬೇಕರಿ', iconUrl: null, sortOrder: 2, itemCount: 1 },
  ];

  const storeProducts = [
    {
      id: '44444444-4444-4444-8444-444444444401',
      storeId: storeRaviId,
      masterProductId: '55555555-5555-4555-8555-555555555501',
      categoryId: catStaplesId,
      category: { id: catStaplesId, slug: 'staples-grains', nameEn: 'Atta, Rice & Dal', nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ' },
      brand: 'Param Select',
      nameEn: 'Param Select Toor Dal 1 kg',
      nameKn: 'ತೊಗರಿ ಬೇಳೆ 1 kg',
      synonyms: ['togari bele', 'toor dal', 'arhar dal', 'tur dal', 'ತೊಗರಿ ಬೇಳೆ'],
      imageUrl: null,
      unitType: 'LOOSE_WEIGHT',
      packSizeLabel: '1 kg',
      netQuantityLabel: '1 kg',
      variantLabel: '1 kg',
      countryOfOrigin: 'India',
      manufacturer: 'Karnataka Pulses Millers',
      pricePaise: 18_000,
      mrpPaise: 19_000,
      weightStepsGrams: [250, 500, 1000],
      attributesJson: null,
      inStock: true,
      isFeatured: true,
    },
    {
      id: '44444444-4444-4444-8444-444444444402',
      storeId: storeRaviId,
      masterProductId: '55555555-5555-4555-8555-555555555502',
      categoryId: catStaplesId,
      category: { id: catStaplesId, slug: 'staples-grains', nameEn: 'Atta, Rice & Dal', nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ' },
      brand: 'Aashirvaad',
      nameEn: 'Aashirvaad Shudh Chakki Atta 5 kg',
      nameKn: 'ಗೋಧಿ ಹಿಟ್ಟು 5 kg',
      synonyms: ['godhi hittu', 'atta', 'wheat flour', 'chapati flour'],
      imageUrl: null,
      unitType: 'PACKED',
      packSizeLabel: '5 kg',
      netQuantityLabel: '5 kg',
      variantLabel: '5 kg',
      countryOfOrigin: 'India',
      manufacturer: 'ITC Limited',
      pricePaise: 26_000,
      mrpPaise: 27_500,
      weightStepsGrams: [],
      attributesJson: null,
      inStock: true,
      isFeatured: true,
    },
    {
      id: '44444444-4444-4444-8444-444444444403',
      storeId: storeRaviId,
      masterProductId: '55555555-5555-4555-8555-555555555503',
      categoryId: catDairyId,
      category: { id: catDairyId, slug: 'dairy-bakery', nameEn: 'Milk, Curd & Bakery', nameKn: 'ಹಾಲು, ಮೊಸರು ಮತ್ತು ಬೇಕರಿ' },
      brand: 'Nandini',
      nameEn: 'Nandini GoodLife Toned Milk 500 ml',
      nameKn: 'ನಂದಿನಿ ಹಾಲು 500 ml',
      synonyms: ['haalu', 'milk', 'nandini milk'],
      imageUrl: null,
      unitType: 'PACKED',
      packSizeLabel: '500 ml',
      netQuantityLabel: '500 ml',
      variantLabel: '500 ml',
      countryOfOrigin: 'India',
      manufacturer: 'KMF',
      pricePaise: 3_000,
      mrpPaise: 3_000,
      weightStepsGrams: [],
      attributesJson: null,
      inStock: true,
      isFeatured: false,
    },
  ];

  const featureFlags = [
    {
      id: '66666666-6666-4666-8666-666666666601',
      key: 'ai_assistant_enabled',
      description: 'Global kill switch for on-device AI owner assistant (OFF in MVP)',
      defaultValue: false,
      killSwitch: false,
      updatedAt: new Date().toISOString(),
      overrides: [],
    },
    {
      id: '66666666-6666-4666-8666-666666666602',
      key: 'ads_enabled',
      description: 'Global switch for storefront ads (OFF in MVP; house-only later)',
      defaultValue: false,
      killSwitch: false,
      updatedAt: new Date().toISOString(),
      overrides: [],
    },
    {
      id: '66666666-6666-4666-8666-666666666603',
      key: 'whatsapp_updates_enabled',
      description: 'Optional WhatsApp customer order updates',
      defaultValue: false,
      killSwitch: false,
      updatedAt: new Date().toISOString(),
      overrides: [],
    },
    {
      id: '66666666-6666-4666-8666-666666666604',
      key: 'order_escalation_config',
      description: 'Alert escalation timings in seconds (0s, 60s, 2m, 3m, 5m)',
      defaultValue: { stepsSec: [0, 60, 120, 180, 300] },
      killSwitch: false,
      updatedAt: new Date().toISOString(),
      overrides: [],
    },
  ];

  return {
    usersByPhone,
    tokens: new Map(), // accessToken -> user
    refreshTokens: new Map(), // refreshToken -> user
    otps: new Map(), // phone -> code
    consentsByUserId: new Map(),
    addressesByUserId: new Map(),
    stores,
    categories,
    storeProducts,
    orders: [],
    deliveryLinks: new Map(), // token -> { orderId, expiresAt }
    featureFlags,
    auditLogs: [],
  };
}

const state = createInitialState();

function getEffectiveFlags() {
  const out = {};
  for (const flag of state.featureFlags) {
    out[flag.key] = flag.killSwitch ? false : flag.defaultValue;
  }
  return out;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-cart-session',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function getAuthUser(req) {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return state.tokens.get(token) ?? null;
}

function buildOrderDetail(order) {
  const store = state.stores.find((s) => s.id === order.storeId);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    storeId: order.storeId,
    status: order.status,
    fulfillmentType: order.fulfillmentType,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    subtotalPaise: order.subtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    totalPaise: order.totalPaise,
    addressSnapshotJson: order.addressSnapshotJson,
    pickupCode: order.pickupCode,
    estimatedReadyMinutes: order.estimatedReadyMinutes,
    customerNote: order.customerNote,
    placedAt: order.placedAt,
    acceptedAt: order.acceptedAt,
    completedAt: order.completedAt,
    upiIntentUri:
      order.status === 'CANCELLED' || order.paymentStatus === 'RECEIVED'
        ? null
        : buildUpiIntentUri({
            upiId: store.upi.upiId,
            payeeName: store.upi.upiPayeeName ?? store.name,
            amountPaise: order.totalPaise,
            orderNumber: order.orderNumber,
          }),
    store: {
      id: store.id,
      slug: store.slug,
      name: store.name,
      logoUrl: store.logoUrl,
      phone: store.contact.phone,
      whatsappOptIn: store.contact.whatsappOptIn,
      whatsappNumber: store.contact.whatsappNumber,
      addressLine: store.addressLine,
      landmark: store.landmark,
      city: store.city,
      pincode: store.pincode,
      upiId: store.upi.upiId,
      upiPayeeName: store.upi.upiPayeeName,
    },
    items: order.items,
    events: order.events,
  };
}

function computeTotals(store, items, fulfillmentType) {
  const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const rules = store.deliveryRules;
  let deliveryFeePaise = 0;
  let amountForFreeDeliveryPaise = 0;
  if (fulfillmentType === 'DELIVERY' && subtotalPaise > 0) {
    const free = rules.freeDeliveryAbovePaise !== null && subtotalPaise >= rules.freeDeliveryAbovePaise;
    deliveryFeePaise = free ? 0 : rules.deliveryFeePaise;
    if (rules.freeDeliveryAbovePaise !== null && !free) {
      amountForFreeDeliveryPaise = rules.freeDeliveryAbovePaise - subtotalPaise;
    }
  }
  const minOrder = fulfillmentType === 'DELIVERY' ? rules.minOrderPaise : 0;
  const shortfallForMinOrderPaise = minOrder > subtotalPaise ? minOrder - subtotalPaise : 0;
  return {
    subtotalPaise,
    deliveryFeePaise,
    totalPaise: subtotalPaise + deliveryFeePaise,
    minOrderPaise: rules.minOrderPaise,
    meetsMinOrder: shortfallForMinOrderPaise === 0,
    shortfallForMinOrderPaise,
    freeDeliveryAbovePaise: rules.freeDeliveryAbovePaise,
    amountForFreeDeliveryPaise,
  };
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': CORS_ORIGIN,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-cart-session',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';

  try {
    if (method === 'GET' && path === '/health') {
      return sendJson(res, 200, { status: 'ok', harness: true });
    }

    // Stores by pincode
    if (method === 'GET' && path === '/api/v1/stores/by-pincode') {
      const pincode = url.searchParams.get('pincode') ?? '';
      const matched = state.stores
        .filter(
          (s) =>
            s.status === 'LIVE' &&
            (s.pincode === pincode || s.deliveryRules.deliveryPincodes.includes(pincode)),
        )
        .map((s) => ({
          id: s.id,
          slug: s.slug,
          vertical: s.vertical,
          name: s.name,
          tagline: s.tagline,
          logoUrl: s.logoUrl,
          themePaletteKey: s.themePaletteKey,
          theme: s.theme,
          addressLine: s.addressLine,
          landmark: s.landmark,
          city: s.city,
          pincode: s.pincode,
          isOpenNow: s.isOpenNow,
          supportsPickup: s.deliveryRules.supportsPickup,
          supportsDelivery: s.deliveryRules.supportsDelivery,
          minOrderPaise: s.deliveryRules.minOrderPaise,
          deliveryFeePaise: s.deliveryRules.deliveryFeePaise,
          freeDeliveryAbovePaise: s.deliveryRules.freeDeliveryAbovePaise,
          fssaiNumber: s.fssaiNumber,
          defaultLanguage: s.defaultLanguage,
        }));
      return sendJson(res, 200, { pincode, stores: matched });
    }

    // Storefront profile / catalog / manifest / cart / orders
    const sfMatch = path.match(/^\/api\/v1\/storefront\/([^/]+)(\/(.+))?$/);
    if (sfMatch) {
      const slug = decodeURIComponent(sfMatch[1]);
      const sub = sfMatch[3] ?? '';
      const store = state.stores.find((s) => s.slug === slug && s.status === 'LIVE');
      if (!store) {
        return sendJson(res, 404, { code: 'STORE_NOT_FOUND', message: 'Store not found' });
      }

      if (method === 'GET' && sub === '') {
        return sendJson(res, 200, {
          ...store,
          featureFlags: getEffectiveFlags(),
          adSlots: [],
          categories: state.categories,
        });
      }

      if (method === 'GET' && sub === 'catalog') {
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const categoryId = url.searchParams.get('categoryId');
        let items = state.storeProducts.filter((p) => p.storeId === store.id);
        if (categoryId) {
          items = items.filter((p) => p.categoryId === categoryId);
        }
        if (q) {
          items = items.filter(
            (p) =>
              p.nameEn.toLowerCase().includes(q) ||
              (p.nameKn && p.nameKn.toLowerCase().includes(q)) ||
              (p.brand && p.brand.toLowerCase().includes(q)) ||
              p.synonyms.some((syn) => syn.toLowerCase().includes(q) || q.includes(syn.toLowerCase())),
          );
        }
        return sendJson(res, 200, {
          storeId: store.id,
          storeSlug: store.slug,
          items,
          nextCursor: null,
          hasMore: false,
          query: q || null,
        });
      }

      if (method === 'GET' && sub === 'manifest') {
        return sendJson(res, 200, {
          name: store.name,
          short_name: store.name.slice(0, 12),
          description: store.tagline ?? store.name,
          start_url: `/${store.slug}`,
          scope: `/${store.slug}`,
          display: 'standalone',
          background_color: store.theme.surfaceHex,
          theme_color: store.theme.primaryHex,
          lang: store.defaultLanguage,
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }

      if (method === 'PUT' && sub === 'cart') {
        const body = await readJsonBody(req);
        const fulfillmentType = body.fulfillmentType ?? 'PICKUP';
        const lines = [];
        for (const reqItem of body.items ?? []) {
          const prod = state.storeProducts.find(
            (p) => p.id === reqItem.storeProductId && p.storeId === store.id,
          );
          if (!prod) {
            return sendJson(res, 400, { code: 'ITEM_NOT_FOUND', message: 'Product not found in store' });
          }
          const isLoose = prod.unitType === 'LOOSE_WEIGHT' || prod.unitType === 'LOOSE_VOLUME';
          const unitPricePaise = isLoose
            ? Math.max(1, Math.round((prod.pricePaise * reqItem.selectedWeightGrams) / 1000))
            : prod.pricePaise;
          lines.push({
            storeProductId: prod.id,
            nameEn: prod.nameEn,
            nameKn: prod.nameKn,
            imageUrl: prod.imageUrl,
            unitType: prod.unitType,
            packSizeLabel: prod.packSizeLabel,
            netQuantityLabel: prod.netQuantityLabel,
            unitPricePaise,
            mrpPaise: prod.mrpPaise,
            quantity: reqItem.quantity,
            selectedWeightGrams: isLoose ? reqItem.selectedWeightGrams : null,
            lineTotalPaise: unitPricePaise * reqItem.quantity,
          });
        }
        return sendJson(res, 200, {
          storeId: store.id,
          storeSlug: store.slug,
          fulfillmentType,
          items: lines,
          ...computeTotals(store, lines, fulfillmentType),
        });
      }

      if (method === 'POST' && sub === 'orders') {
        const user = getAuthUser(req);
        if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Auth required' });
        const body = await readJsonBody(req);
        const fulfillmentType = body.fulfillmentType ?? 'PICKUP';
        const orderItems = [];
        for (const reqItem of body.items ?? []) {
          const prod = state.storeProducts.find(
            (p) => p.id === reqItem.storeProductId && p.storeId === store.id,
          );
          if (!prod) {
            return sendJson(res, 400, { code: 'ITEM_NOT_FOUND', message: 'Invalid store product' });
          }
          const isLoose = prod.unitType === 'LOOSE_WEIGHT' || prod.unitType === 'LOOSE_VOLUME';
          const unitPricePaise = isLoose
            ? Math.max(1, Math.round((prod.pricePaise * reqItem.selectedWeightGrams) / 1000))
            : prod.pricePaise;
          orderItems.push({
            id: randomUUID(),
            storeProductId: prod.id,
            nameSnapshotEn: prod.nameEn,
            nameSnapshotKn: prod.nameKn,
            unitPricePaise,
            quantity: reqItem.quantity,
            weightGrams: isLoose ? reqItem.selectedWeightGrams : null,
            lineTotalPaise: unitPricePaise * reqItem.quantity,
            status: 'ACTIVE',
          });
        }
        const totals = computeTotals(store, orderItems, fulfillmentType);
        if (fulfillmentType === 'DELIVERY' && !totals.meetsMinOrder) {
          return sendJson(res, 400, {
            code: 'MIN_ORDER_NOT_MET',
            message: 'Minimum order amount for delivery not met.',
            minOrderPaise: totals.minOrderPaise,
          });
        }
        const now = new Date().toISOString();
        const orderId = randomUUID();
        const orderNumber = `PK-E2E-${String(100000 + state.orders.length + 1)}`;
        const order = {
          id: orderId,
          orderNumber,
          storeId: store.id,
          customerUserId: user.id,
          status: 'PLACED',
          fulfillmentType,
          paymentMethod: body.paymentMethod ?? 'CASH',
          paymentStatus: 'PENDING',
          subtotalPaise: totals.subtotalPaise,
          deliveryFeePaise: totals.deliveryFeePaise,
          totalPaise: totals.totalPaise,
          addressSnapshotJson: body.deliveryAddress ?? null,
          pickupCode: fulfillmentType === 'PICKUP' ? '4829' : null,
          estimatedReadyMinutes: null,
          customerNote: body.customerNote ?? null,
          placedAt: now,
          acceptedAt: null,
          completedAt: null,
          items: orderItems,
          events: [
            {
              id: randomUUID(),
              fromStatus: null,
              toStatus: 'PLACED',
              actorType: 'CUSTOMER',
              reason: null,
              createdAt: now,
            },
          ],
        };
        state.orders.unshift(order);
        return sendJson(res, 201, { order: buildOrderDetail(order) });
      }
    }

    // Auth endpoints
    if (method === 'POST' && path === '/api/v1/auth/otp/request') {
      const body = await readJsonBody(req);
      const code = '123456';
      state.otps.set(body.phone, code);
      return sendJson(res, 201, { sent: true, expiresInSeconds: 300 });
    }

    if (method === 'GET' && path === '/api/v1/dev/last-otp') {
      const phone = url.searchParams.get('phone') ?? '';
      const code = state.otps.get(phone);
      if (!code) return sendJson(res, 404, { code: 'OTP_NOT_FOUND', message: 'No recent dev OTP' });
      return sendJson(res, 200, { code });
    }

    if (method === 'POST' && path === '/api/v1/auth/otp/verify') {
      const body = await readJsonBody(req);
      const expected = state.otps.get(body.phone);
      if (!expected || body.code !== expected) {
        return sendJson(res, 401, { code: 'INVALID_OTP', message: 'Invalid OTP code' });
      }
      state.otps.delete(body.phone);

      let user = state.usersByPhone.get(body.phone);
      if (!user) {
        user = {
          id: randomUUID(),
          role: 'CUSTOMER',
          name: body.name ?? null,
          phone: body.phone,
          storeId: null,
        };
        state.usersByPhone.set(body.phone, user);
      } else if (body.name) {
        user.name = body.name;
      }

      const consents = state.consentsByUserId.get(user.id) ?? [];
      consents.push({
        id: randomUUID(),
        purpose: 'PRIVACY_POLICY',
        version: body.consentVersion ?? '1.0',
        language: body.language ?? 'en',
        granted: true,
        recordedAt: new Date().toISOString(),
      });
      state.consentsByUserId.set(user.id, consents);

      const accessToken = `e2e-jwt-${randomUUID()}`;
      const refreshToken = `e2e-ref-${randomUUID()}`;
      state.tokens.set(accessToken, user);
      state.refreshTokens.set(refreshToken, user);

      return sendJson(res, 201, {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          role: user.role,
          name: user.name,
          phoneMasked: maskPhone(user.phone),
          storeId: user.storeId,
        },
      });
    }

    if (method === 'POST' && path === '/api/v1/auth/logout') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const body = await readJsonBody(req);
      if (body.refreshToken) state.refreshTokens.delete(body.refreshToken);
      return sendJson(res, 201, { loggedOut: true });
    }

    // Customer addresses
    if (path === '/api/v1/customer/addresses') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const list = state.addressesByUserId.get(user.id) ?? [];
      if (method === 'GET') {
        return sendJson(res, 200, { addresses: list });
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const addr = {
          id: randomUUID(),
          label: body.label ?? 'Home',
          addressLine: body.addressLine,
          landmark: body.landmark,
          pincode: body.pincode,
          lat: body.lat ?? null,
          lng: body.lng ?? null,
          isDefault: Boolean(body.isDefault),
          createdAt: new Date().toISOString(),
        };
        list.unshift(addr);
        state.addressesByUserId.set(user.id, list);
        return sendJson(res, 201, { address: addr });
      }
    }

    const addrDelMatch = path.match(/^\/api\/v1\/customer\/addresses\/([^/]+)$/);
    if (addrDelMatch && method === 'DELETE') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const addressId = addrDelMatch[1];
      const list = (state.addressesByUserId.get(user.id) ?? []).filter((a) => a.id !== addressId);
      state.addressesByUserId.set(user.id, list);
      return sendJson(res, 200, { deleted: true, addressId });
    }

    // Customer orders list / detail / cancel / reorder
    if (method === 'GET' && path === '/api/v1/customer/orders') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const storeSlug = url.searchParams.get('storeSlug');
      const filtered = state.orders
        .filter((o) => o.customerUserId === user.id)
        .filter((o) => {
          if (!storeSlug) return true;
          const st = state.stores.find((s) => s.id === o.storeId);
          return st?.slug === storeSlug;
        })
        .map((o) => {
          const st = state.stores.find((s) => s.id === o.storeId);
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            storeId: o.storeId,
            status: o.status,
            fulfillmentType: o.fulfillmentType,
            paymentMethod: o.paymentMethod,
            paymentStatus: o.paymentStatus,
            subtotalPaise: o.subtotalPaise,
            deliveryFeePaise: o.deliveryFeePaise,
            totalPaise: o.totalPaise,
            itemCount: o.items.filter((i) => i.status !== 'UNAVAILABLE_REMOVED').length,
            placedAt: o.placedAt,
            completedAt: o.completedAt,
            store: { id: st.id, slug: st.slug, name: st.name, logoUrl: st.logoUrl, pincode: st.pincode },
            items: o.items,
          };
        });
      return sendJson(res, 200, { orders: filtered, nextCursor: null, hasMore: false });
    }

    const custOrderMatch = path.match(/^\/api\/v1\/customer\/orders\/([^/]+)(\/(cancel|reorder))?$/);
    if (custOrderMatch) {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const orderId = custOrderMatch[1];
      const action = custOrderMatch[3] ?? '';
      const order = state.orders.find((o) => o.id === orderId && o.customerUserId === user.id);
      if (!order) return sendJson(res, 404, { code: 'ORDER_NOT_FOUND', message: 'Order not found' });

      if (method === 'GET' && action === '') {
        return sendJson(res, 200, { order: buildOrderDetail(order) });
      }

      if (method === 'POST' && action === 'cancel') {
        if (order.status !== 'PLACED') {
          return sendJson(res, 409, { code: 'ORDER_ALREADY_HANDLED', message: 'Order already handled' });
        }
        order.status = 'CANCELLED';
        const now = new Date().toISOString();
        order.completedAt = now;
        return sendJson(res, 200, { orderId: order.id, status: 'CANCELLED', cancelledAt: now });
      }

      if (method === 'POST' && action === 'reorder') {
        const store = state.stores.find((s) => s.id === order.storeId);
        const availableItems = [];
        for (const item of order.items) {
          if (item.status === 'UNAVAILABLE_REMOVED') continue;
          const prod = state.storeProducts.find((p) => p.id === item.storeProductId && p.inStock);
          if (!prod) continue;
          availableItems.push({
            storeProductId: prod.id,
            nameEn: prod.nameEn,
            nameKn: prod.nameKn,
            quantity: item.quantity,
            selectedWeightGrams: item.weightGrams,
            previousUnitPricePaise: item.unitPricePaise,
            currentUnitPricePaise: item.unitPricePaise,
            lineTotalPaise: item.unitPricePaise * item.quantity,
            priceChanged: false,
            priceDeltaPaise: 0,
          });
        }
        return sendJson(res, 200, {
          storeId: store.id,
          storeSlug: store.slug,
          fulfillmentType: order.fulfillmentType,
          availableItems,
          unavailableItems: [],
          priceChangedItems: [],
          totals: computeTotals(store, availableItems, order.fulfillmentType),
        });
      }
    }

    // DPDP Export / Delete
    if (method === 'GET' && path === '/api/v1/me/data-export') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      return sendJson(res, 200, {
        exportedAtUtc: new Date().toISOString(),
        user: {
          id: user.id,
          role: user.role,
          name: user.name,
          phoneMasked: maskPhone(user.phone),
          isAgeVerified18: true,
          createdAt: new Date().toISOString(),
        },
        consents: state.consentsByUserId.get(user.id) ?? [],
        addresses: state.addressesByUserId.get(user.id) ?? [],
        ownedStores: [],
        customerOrders: state.orders
          .filter((o) => o.customerUserId === user.id)
          .map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            status: o.status,
            totalPaise: o.totalPaise,
            fulfillmentType: o.fulfillmentType,
            placedAt: o.placedAt,
          })),
      });
    }

    // Dev simulator: POST /api/v1/dev/simulate-owner-action
    if (method === 'POST' && path === '/api/v1/dev/simulate-owner-action') {
      const body = await readJsonBody(req);
      const order = state.orders.find((o) => o.id === body.orderId);
      if (!order) return sendJson(res, 404, { code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      const prev = order.status;
      order.status = body.toStatus;
      const now = new Date().toISOString();
      if (body.toStatus === 'ACCEPTED') {
        order.acceptedAt = now;
        order.estimatedReadyMinutes = body.estimatedReadyMinutes ?? 20;
      }
      if (body.toStatus === 'DELIVERED') {
        order.completedAt = now;
      }
      order.events.push({
        id: randomUUID(),
        fromStatus: prev,
        toStatus: body.toStatus,
        actorType: 'OWNER',
        reason: body.reason ?? 'Simulated owner action',
        createdAt: now,
      });

      realtimeNs.to(`order:${order.id}`).emit('order.status_changed', {
        orderId: order.id,
        storeId: order.storeId,
        previousStatus: prev,
        status: order.status,
        totalPaise: order.totalPaise,
        estimatedReadyMinutes: order.estimatedReadyMinutes ?? undefined,
        updatedAt: now,
      });

      return sendJson(res, 201, { simulated: true, status: order.status });
    }

    // Owner edit items & status transition (for item removal + delivery link generation)
    const ownerOrderMatch = path.match(/^\/api\/v1\/owner\/orders\/([^/]+)\/(items|status)$/);
    if (ownerOrderMatch) {
      const user = getAuthUser(req);
      if (!user || !['OWNER', 'STAFF', 'ADMIN'].includes(user.role)) {
        return sendJson(res, 403, { code: 'FORBIDDEN', message: 'Owner role required' });
      }
      const orderId = ownerOrderMatch[1];
      const action = ownerOrderMatch[2];
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) return sendJson(res, 404, { code: 'ORDER_NOT_FOUND', message: 'Order not found' });

      const body = await readJsonBody(req);
      const now = new Date().toISOString();

      if (method === 'PATCH' && action === 'items') {
        const removedItems = [];
        for (const upd of body.updates ?? []) {
          const item = order.items.find((i) => i.id === upd.orderItemId);
          if (!item) continue;
          item.status = upd.status;
          if (upd.status === 'UNAVAILABLE_REMOVED') {
            item.lineTotalPaise = 0;
            removedItems.push({
              orderItemId: item.id,
              nameEn: item.nameSnapshotEn,
              quantity: item.quantity,
              lineTotalPaise: 0,
            });
          }
        }
        const store = state.stores.find((s) => s.id === order.storeId);
        const activeItems = order.items.filter((i) => i.status !== 'UNAVAILABLE_REMOVED');
        const totals = computeTotals(store, activeItems, order.fulfillmentType);
        order.subtotalPaise = totals.subtotalPaise;
        order.deliveryFeePaise = totals.deliveryFeePaise;
        order.totalPaise = totals.totalPaise;

        realtimeNs.to(`order:${order.id}`).emit('order.items_updated', {
          orderId: order.id,
          storeId: order.storeId,
          removedItems,
          adjustedItems: [],
          newTotalPaise: order.totalPaise,
          updatedAt: now,
        });

        return sendJson(res, 200, { order: buildOrderDetail(order) });
      }

      if (method === 'POST' && action === 'status') {
        const prev = order.status;
        order.status = body.toStatus;
        let deliveryLink;
        if (body.toStatus === 'OUT_FOR_DELIVERY') {
          const token = `deliv-${randomUUID()}`;
          const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
          state.deliveryLinks.set(token, { orderId: order.id, expiresAt });
          deliveryLink = { token, path: `/d/${token}`, expiresAt };
        }
        realtimeNs.to(`order:${order.id}`).emit('order.status_changed', {
          orderId: order.id,
          storeId: order.storeId,
          previousStatus: prev,
          status: order.status,
          totalPaise: order.totalPaise,
          updatedAt: now,
        });
        return sendJson(res, 200, { order: buildOrderDetail(order), ...(deliveryLink ? { deliveryLink } : {}) });
      }
    }

    // Delivery helper link endpoints (public token-scoped)
    const deliveryMatch = path.match(/^\/api\/v1\/delivery-link\/([^/]+)(\/delivered)?$/);
    if (deliveryMatch) {
      const token = decodeURIComponent(deliveryMatch[1]);
      const isComplete = Boolean(deliveryMatch[2]);
      const entry = state.deliveryLinks.get(token);
      if (!entry) return sendJson(res, 404, { code: 'DELIVERY_LINK_INVALID', message: 'Invalid link' });
      const order = state.orders.find((o) => o.id === entry.orderId);
      if (!order || order.status !== 'OUT_FOR_DELIVERY') {
        return sendJson(res, 410, { code: 'DELIVERY_LINK_INVALIDATED', message: 'Link no longer active' });
      }

      if (method === 'GET' && !isComplete) {
        const store = state.stores.find((s) => s.id === order.storeId);
        const customer = Array.from(state.usersByPhone.values()).find((u) => u.id === order.customerUserId);
        return sendJson(res, 200, {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          storeName: store.name,
          storePhoneMasked: maskPhone(store.contact.phone),
          customerName: customer?.name ?? 'Customer',
          customerPhoneMasked: maskPhone(customer?.phone ?? '+919000000010'),
          addressSnapshot: order.addressSnapshotJson,
          customerNote: order.customerNote,
          items: order.items
            .filter((i) => i.status !== 'UNAVAILABLE_REMOVED')
            .map((i) => ({
              id: i.id,
              nameEn: i.nameSnapshotEn,
              nameKn: i.nameSnapshotKn,
              quantity: i.quantity,
              weightGrams: i.weightGrams,
              lineTotalPaise: i.lineTotalPaise,
            })),
          subtotalPaise: order.subtotalPaise,
          deliveryFeePaise: order.deliveryFeePaise,
          totalPaise: order.totalPaise,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          amountToCollectPaise: order.paymentStatus === 'RECEIVED' ? 0 : order.totalPaise,
          expiresAt: entry.expiresAt,
        });
      }

      if (method === 'POST' && isComplete) {
        const body = await readJsonBody(req);
        const now = new Date().toISOString();
        order.status = 'DELIVERED';
        order.completedAt = now;
        if (body.paymentReceived) {
          order.paymentStatus = 'RECEIVED';
        }
        realtimeNs.to(`order:${order.id}`).emit('order.status_changed', {
          orderId: order.id,
          storeId: order.storeId,
          previousStatus: 'OUT_FOR_DELIVERY',
          status: 'DELIVERED',
          totalPaise: order.totalPaise,
          updatedAt: now,
        });
        return sendJson(res, 200, {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: 'DELIVERED',
          paymentStatus: order.paymentStatus,
          completedAt: now,
        });
      }
    }

    // Admin routes (strict ADMIN role guard)
    if (path.startsWith('/api/v1/admin/')) {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      if (user.role !== 'ADMIN') return sendJson(res, 403, { code: 'FORBIDDEN', message: 'Admin role required' });

      if (method === 'GET' && path === '/api/v1/admin/stores') {
        const statusFilter = url.searchParams.get('status');
        const rows = state.stores
          .filter((s) => (!statusFilter ? true : s.status === statusFilter))
          .map((s) => ({
            id: s.id,
            slug: s.slug,
            vertical: s.vertical,
            name: s.name,
            city: s.city,
            pincode: s.pincode,
            addressLine: s.addressLine,
            fssaiNumber: s.fssaiNumber,
            upiId: s.upi.upiId,
            upiPayeeName: s.upi.upiPayeeName,
            logoUrl: s.logoUrl,
            status: s.status,
            isOpenNow: s.isOpenNow,
            phoneMasked: maskPhone(s.contact.phone),
            productCount: state.storeProducts.filter((p) => p.storeId === s.id).length,
            orderCount: state.orders.filter((o) => o.storeId === s.id).length,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          }));
        return sendJson(res, 200, { stores: rows, nextCursor: null, hasMore: false });
      }

      const storeStatusMatch = path.match(/^\/api\/v1\/admin\/stores\/([^/]+)\/status$/);
      if (storeStatusMatch && method === 'PATCH') {
        const storeId = storeStatusMatch[1];
        const store = state.stores.find((s) => s.id === storeId);
        if (!store) return sendJson(res, 404, { code: 'STORE_NOT_FOUND', message: 'Store not found' });
        const body = await readJsonBody(req);
        const before = { status: store.status, isOpenNow: store.isOpenNow };
        store.status = body.status;
        if (body.status === 'SUSPENDED') store.isOpenNow = false;
        store.updatedAt = new Date().toISOString();
        state.auditLogs.unshift({
          id: randomUUID(),
          storeId: store.id,
          actorUserId: user.id,
          actorType: 'ADMIN',
          action: 'ADMIN_UPDATE_STORE_STATUS',
          toolName: null,
          agentActionId: null,
          entityType: 'Store',
          entityId: store.id,
          beforeJson: before,
          afterJson: { status: store.status, isOpenNow: store.isOpenNow },
          createdAt: store.updatedAt,
        });
        return sendJson(res, 200, { store: { id: store.id, status: store.status, isOpenNow: store.isOpenNow } });
      }

      if (method === 'GET' && path === '/api/v1/admin/feature-flags') {
        return sendJson(res, 200, { flags: state.featureFlags });
      }

      const flagMatch = path.match(/^\/api\/v1\/admin\/feature-flags\/([^/]+)$/);
      if (flagMatch && method === 'PUT') {
        const key = decodeURIComponent(flagMatch[1]);
        const flag = state.featureFlags.find((f) => f.key === key);
        if (!flag) return sendJson(res, 404, { code: 'FEATURE_FLAG_NOT_FOUND', message: 'Not found' });
        const body = await readJsonBody(req);
        const before = { defaultValue: flag.defaultValue, killSwitch: flag.killSwitch };
        if (body.defaultValue !== undefined) flag.defaultValue = body.defaultValue;
        if (body.killSwitch !== undefined) flag.killSwitch = body.killSwitch;
        flag.updatedAt = new Date().toISOString();
        state.auditLogs.unshift({
          id: randomUUID(),
          storeId: null,
          actorUserId: user.id,
          actorType: 'ADMIN',
          action: 'ADMIN_UPDATE_FEATURE_FLAG',
          toolName: null,
          agentActionId: null,
          entityType: 'FeatureFlag',
          entityId: flag.id,
          beforeJson: before,
          afterJson: { defaultValue: flag.defaultValue, killSwitch: flag.killSwitch },
          createdAt: flag.updatedAt,
        });
        realtimeNs.emit('store.flags_updated', { flags: getEffectiveFlags() });
        return sendJson(res, 200, { flag });
      }

      if (method === 'GET' && path === '/api/v1/admin/orders/monitor') {
        const now = Date.now();
        const rows = state.orders.map((o) => {
          const st = state.stores.find((s) => s.id === o.storeId);
          const cust = Array.from(state.usersByPhone.values()).find((u) => u.id === o.customerUserId);
          const placedAgeSeconds = Math.floor((now - new Date(o.placedAt).getTime()) / 1000);
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            storeId: o.storeId,
            store: { id: st.id, slug: st.slug, name: st.name, city: st.city },
            status: o.status,
            fulfillmentType: o.fulfillmentType,
            paymentMethod: o.paymentMethod,
            paymentStatus: o.paymentStatus,
            totalPaise: o.totalPaise,
            itemCount: o.items.length,
            placedAt: o.placedAt,
            acceptedAt: o.acceptedAt,
            completedAt: o.completedAt,
            placedAgeSeconds,
            isStuckPlaced: o.status === 'PLACED' && placedAgeSeconds > 120,
            customer: { id: o.customerUserId, name: cust?.name ?? null, phoneMasked: maskPhone(cust?.phone ?? '+919000000010') },
          };
        });
        return sendJson(res, 200, {
          orders: rows,
          stuckPlacedCount: rows.filter((r) => r.isStuckPlaced).length,
          totalCount: rows.length,
        });
      }

      if (method === 'GET' && path === '/api/v1/admin/audit-logs') {
        const actorType = url.searchParams.get('actorType');
        const logs = state.auditLogs.filter((l) => (!actorType ? true : l.actorType === actorType));
        return sendJson(res, 200, { logs, nextCursor: null, hasMore: false });
      }
    }

    return sendJson(res, 404, { code: 'NOT_FOUND', message: `Unhandled route ${method} ${path}` });
  } catch (error) {
    return sendJson(res, 500, {
      code: 'HARNESS_ERROR',
      message: error instanceof Error ? error.message : 'Internal error',
    });
  }
});

const io = new SocketIOServer(server, {
  cors: {
    origin: CORS_ORIGIN,
    credentials: true,
  },
});

const realtimeNs = io.of('/realtime');
realtimeNs.on('connection', (socket) => {
  const token = socket.handshake.auth?.token;
  if (!token || !state.tokens.has(token)) {
    socket.disconnect(true);
    return;
  }
  socket.on('join.order', (payload, ack) => {
    if (payload && typeof payload.orderId === 'string') {
      socket.join(`order:${payload.orderId}`);
      if (typeof ack === 'function') ack({ joined: true });
    } else if (typeof ack === 'function') {
      ack({ joined: false });
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`ParamKirana E2E API harness listening on http://localhost:${PORT}\n`);
});
