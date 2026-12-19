import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';

const isProduction = process.env.NODE_ENV === 'production';
const PORT = 3000;
const SERVER_APP_VERSION = '92';

const app = express();
app.use(express.json({ limit: '15mb' }));

const DB_PATH = path.join(process.cwd(), 'stores_db.json');

// Strict No-Cache & CORS middleware for Service Worker, Web Manifest, HTML entry points, and API calls
// Prevents Android Chrome and installed PWAs from serving stale service workers or cached stores
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p.startsWith('/api/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
  }
  if (
    p === '/sw.js' ||
    p === '/manifest.webmanifest' ||
    p === '/manifest.json' ||
    p === '/' ||
    p.startsWith('/loja/') ||
    p.startsWith('/l/') ||
    p.startsWith('/api/') ||
    p.endsWith('.html')
  ) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }
  next();
});

// Real-Time Live Push Synchronization Clients (Server-Sent Events)
const liveSyncClients = new Set<express.Response>();

// Heartbeat ping every 15 seconds (real JSON event + comment) to keep mobile 4G/WiFi & PWA SSE streams verifiable
setInterval(() => {
  const pingPayload = `data: ${JSON.stringify({ type: 'PING', version: SERVER_APP_VERSION, timestamp: Date.now() })}\n\n`;
  for (const client of liveSyncClients) {
    try {
      client.write(pingPayload);
    } catch {
      liveSyncClients.delete(client);
    }
  }
}, 15000);

// API: Live Sync SSE Stream (Instant real-time push to all installed apps & browsers)
app.get('/api/live-sync', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform, no-store');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  liveSyncClients.add(res);

  // Send initial connection packet with current server version for installed PWA auto-update detection
  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', version: SERVER_APP_VERSION, timestamp: Date.now(), clientsCount: liveSyncClients.size })}\n\n`);

  req.on('close', () => {
    liveSyncClients.delete(res);
  });
});

const readDbRaw = (): Record<string, any> => {
  try {
    if (fs.existsSync(DB_PATH)) {
      const content = fs.readFileSync(DB_PATH, 'utf-8');
      return JSON.parse(content);
    }
  } catch (e) {
    console.error('[StoreDB] Error reading:', e);
  }
  return {};
};

const writeDb = (data: Record<string, any>) => {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('[StoreDB] Error writing:', e);
  }
};

const normalizeSlug = (str: string): string => {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim();
};

const cleanSlugAlphanumeric = (str: string): string => {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
};

const PLACEHOLDER_SLUGS = new Set([
  'latest',
  'default',
  'current',
  '_latest',
  'loja',
  'store',
  'principal',
  'empresa_principal',
  'empresa-principal',
  'empresaprincipal',
  'minha-loja',
  'minhaloja',
  'minha-empresa',
  'minhaempresa',
  'appvendas',
  'app-vendas'
]);

const isPlaceholderSlug = (val?: string): boolean => {
  if (!val) return true;
  const raw = String(val).trim().toLowerCase();
  if (!raw || raw.startsWith('_')) return true;
  const norm = normalizeSlug(raw);
  const clean = cleanSlugAlphanumeric(raw);
  return (
    PLACEHOLDER_SLUGS.has(raw) ||
    PLACEHOLDER_SLUGS.has(norm) ||
    PLACEHOLDER_SLUGS.has(clean)
  );
};

const foldTextServer = (val?: string): string =>
  String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const DEFAULT_SEED_IDS_SERVER = new Set([
  'prod-gloss-01',
  'prod-colher-sopa-01',
  'prod-colher-sopa-02',
  'prod-colher-sopa-03',
  'prod-colher-01',
  'prod-colher-02',
  'prod-prato-01'
]);

const DEFAULT_SEED_SKUS_SERVER = new Set([
  'PROD-GLOSS',
  'PROD-COLHER-SOPA-1',
  'PROD-COLHER-SOPA-2',
  'PROD-COLHER-SOPA-3',
  'PROD-COLHER-1',
  'PROD-COLHER-2',
  'PROD-PRATO-1'
]);

const DEFAULT_SEED_BARCODES_SERVER = new Set([
  '789100000001',
  '789100000002',
  '789100000003',
  '789100000004',
  '789100000005',
  '789100000006',
  '789100000007'
]);

const DEMO_SEED_IDS_SERVER = new Set([
  'demo-1',
  'demo-2',
  'demo-3',
  'demo-4',
  'demo-5'
]);

const DEMO_SEED_SKUS_SERVER = new Set([
  'CD-200-W',
  'PR-210-B',
  'GD-300-D',
  'MTX-AL-08',
  'SAC-4050-B'
]);

const DEMO_SEED_BARCODES_SERVER = new Set([
  '7891234560012',
  '7891234560029',
  '7891234560036',
  '7891234560043',
  '7891234560067'
]);

const DEFAULT_SEED_NAMES_FOLDED_SERVER = new Set([
  'glosss',
  'colher de sopa',
  'colher 1',
  'colher 2',
  'prato 15 cm'
]);

const isForeignSeedProductItemServer = (p: any, storeSlug?: string): boolean => {
  if (!p || typeof p !== 'object') return false;
  if (normalizeSlug(storeSlug || '') === 'maquiagemtop') return false;
  const id = String(p.id || '').trim();
  const sku = String(p.sku || '').trim().toUpperCase();
  const barcode = String(p.barcode || '').trim();
  const updatedAt = String(p.updatedAt || '').trim();
  const foldedName = foldTextServer(p.name || '');

  if (id && (DEFAULT_SEED_IDS_SERVER.has(id) || DEMO_SEED_IDS_SERVER.has(id))) return true;
  if (id && (/^p_share_\d+$/i.test(id) || /^shared_\d+$/i.test(id))) return true;
  if (sku && barcode && DEFAULT_SEED_SKUS_SERVER.has(sku) && DEFAULT_SEED_BARCODES_SERVER.has(barcode)) return true;
  if (sku && barcode && DEMO_SEED_SKUS_SERVER.has(sku) && DEMO_SEED_BARCODES_SERVER.has(barcode)) return true;
  if (updatedAt === '2026-11-10T12:00:00.000Z' && foldedName && DEFAULT_SEED_NAMES_FOLDED_SERVER.has(foldedName)) return true;
  return false;
};

const stripForeignSeedProductsServer = (products: any[], storeSlug?: string): any[] => {
  if (!Array.isArray(products) || products.length === 0) return [];
  if (normalizeSlug(storeSlug || '') === 'maquiagemtop') return products;
  return products.filter((p) => !isForeignSeedProductItemServer(p, storeSlug));
};

const readDb = (): Record<string, any> => {
  const db = readDbRaw();
  let modified = false;
  for (const [k, rec] of Object.entries(db)) {
    if (k.startsWith('_') || !rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const recSlug = normalizeSlug(rec.slug || rec.company?.slug || rec.company?.name || k);
    if (Array.isArray(rec.products) && recSlug !== 'maquiagemtop') {
      const cleaned = stripForeignSeedProductsServer(rec.products, recSlug);
      if (cleaned.length !== rec.products.length) {
        rec.products = cleaned;
        rec.productsCount = cleaned.length;
        modified = true;
      }
    }
  }
  if (db['_latest'] && typeof db['_latest'] === 'object') {
    const lSlug = normalizeSlug(db['_latest'].slug || db['_latest'].company?.slug || db['_latest'].company?.name || '');
    if (Array.isArray(db['_latest'].products) && lSlug !== 'maquiagemtop') {
      const cleaned = stripForeignSeedProductsServer(db['_latest'].products, lSlug);
      if (cleaned.length !== db['_latest'].products.length) {
        db['_latest'].products = cleaned;
        modified = true;
      }
    }
  }
  if (db['_shortLinks'] && typeof db['_shortLinks'] === 'object') {
    for (const sl of Object.values(db['_shortLinks'] as Record<string, any>)) {
      if (!sl || typeof sl !== 'object') continue;
      const slSlug = normalizeSlug(sl.slug || sl.storeName || sl.company?.slug || sl.company?.name || '');
      if (Array.isArray(sl.products) && slSlug !== 'maquiagemtop') {
        const cleaned = stripForeignSeedProductsServer(sl.products, slSlug);
        if (cleaned.length !== sl.products.length) {
          sl.products = cleaned;
          modified = true;
        }
      }
    }
  }
  if (modified) {
    writeDb(db);
  }
  return db;
};

const normalizeCanonPhoneServer = (phone?: string): string => {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('0') && d.length >= 11) d = d.slice(1);
  return d;
};

const normalizePhoneVariants = (phone?: string): string[] => {
  const raw = String(phone || '').replace(/\D/g, '');
  if (raw.length < 8) return [];
  const canon = normalizeCanonPhoneServer(raw);
  const variants = new Set<string>();
  variants.add(raw);
  if (canon) {
    variants.add(canon);
    if (canon.length === 10 || canon.length === 11) {
      variants.add('55' + canon);
    }
  }
  return Array.from(variants);
};

const collectStorePhones = (storeData: any): string[] => {
  const raw = new Set<string>();
  if (!storeData) return [];
  if (storeData.company?.phone) raw.add(String(storeData.company.phone));
  if (storeData.paymentSettings?.merchantWhatsapp) raw.add(String(storeData.paymentSettings.merchantWhatsapp));
  if (storeData.activeSeller?.whatsapp) raw.add(String(storeData.activeSeller.whatsapp));
  if (storeData.paymentSettings?.pixKeyType === 'PHONE' && storeData.paymentSettings?.pixKey) {
    raw.add(String(storeData.paymentSettings.pixKey));
  }
  if (Array.isArray(storeData.paymentSettings?.sellers)) {
    for (const s of storeData.paymentSettings.sellers) {
      if (s?.whatsapp) raw.add(String(s.whatsapp));
    }
  }
  if (Array.isArray(storeData.registeredPhones)) {
    for (const p of storeData.registeredPhones) {
      if (p) raw.add(String(p));
    }
  }
  const canonical = new Set<string>();
  for (const r of raw) {
    const canon = normalizeCanonPhoneServer(r);
    if (canon.length >= 8) {
      canonical.add(canon);
    }
  }
  return Array.from(canonical);
};

const phoneMatchesQueryServer = (storedPhone: string, queryRaw: string): number => {
  const spDigits = String(storedPhone || '').replace(/\D/g, '');
  const qDigits = String(queryRaw || '').replace(/\D/g, '');
  if (!spDigits || qDigits.length < 3) return 0;

  const spCanon = normalizeCanonPhoneServer(spDigits);
  const qCanon = normalizeCanonPhoneServer(qDigits);
  if (!spCanon || !qCanon) return 0;

  if (spCanon === qCanon || spDigits === qDigits) return 100;
  if (qCanon.length >= 8 && (spCanon.endsWith(qCanon) || qCanon.endsWith(spCanon))) return 90;
  if (
    qCanon.length >= 10 &&
    spCanon.length >= 10 &&
    qCanon.slice(0, 2) === spCanon.slice(0, 2) &&
    qCanon.slice(-8) === spCanon.slice(-8)
  ) {
    return 85;
  }
  if (qCanon.length >= 8 && spCanon.endsWith(qCanon.slice(-8))) return 75;
  if (qCanon.length >= 3 && (spCanon.includes(qCanon) || spDigits.includes(qDigits))) return 60;
  return 0;
};

const isSyntheticStoreIdServer = (id?: string, slug?: string): boolean => {
  const cleanId = String(id || '').trim();
  if (!cleanId || isPlaceholderSlug(cleanId)) return true;
  const slugNorm = normalizeSlug(slug || '');
  const slugAlnum = cleanSlugAlphanumeric(slug || '');
  const slugUnderscore = slugNorm.replace(/-/g, '_');
  const idLower = cleanId.toLowerCase();
  if (slugNorm && (idLower === slugNorm || idLower === slugAlnum)) return true;
  if (
    slugAlnum &&
    (idLower === `empresa_${slugAlnum}` ||
      idLower === `empresa_${slugUnderscore}` ||
      idLower === `empresa_${slugNorm}`)
  ) {
    return true;
  }
  return false;
};

const phonesMatchExactServer = (a?: string, b?: string): boolean => {
  const ca = normalizeCanonPhoneServer(a);
  const cb = normalizeCanonPhoneServer(b);
  if (ca.length < 8 || cb.length < 8) return false;
  if (ca === cb) return true;
  if (ca.length >= 10 && cb.length >= 10 && ca.slice(0, 2) === cb.slice(0, 2) && ca.slice(-8) === cb.slice(-8)) {
    return true;
  }
  if ((ca.length <= 9 || cb.length <= 9) && ca.slice(-8) === cb.slice(-8)) {
    return true;
  }
  return false;
};

const phonesOverlapServer = (listA: string[], listB: string[]): boolean => {
  if (!Array.isArray(listA) || !Array.isArray(listB) || listA.length === 0 || listB.length === 0) return false;
  return listA.some((a) => listB.some((b) => phonesMatchExactServer(a, b)));
};

const sameTenantRecordServer = (
  candidate: any,
  incomingCompId: string,
  incomingSlug: string,
  incomingPhones: string[]
): boolean => {
  if (!candidate || typeof candidate !== 'object') return false;
  const candId = String(candidate.company?.id || candidate.companyId || '').trim();
  const candSlug = normalizeSlug(candidate.slug || candidate.company?.slug || candidate.company?.name || candidate.storeName || '');
  const normInSlug = normalizeSlug(incomingSlug || '');
  const candPhones = collectStorePhones(candidate);
  const inPhones = Array.isArray(incomingPhones) ? incomingPhones : [];

  const candHasSpecificId = !isSyntheticStoreIdServer(candId, candSlug);
  const inHasSpecificId = !isSyntheticStoreIdServer(incomingCompId, normInSlug);

  if (candHasSpecificId && inHasSpecificId) {
    const isAutoPromoPair =
      ((/^store_/i.test(candId) && /^empresa_/i.test(incomingCompId) && incomingCompId !== 'empresa_principal') ||
       (/^store_/i.test(incomingCompId) && /^empresa_/i.test(candId) && candId !== 'empresa_principal')) &&
      normInSlug &&
      candSlug &&
      !isPlaceholderSlug(normInSlug) &&
      normInSlug === candSlug &&
      phonesOverlapServer(candPhones, inPhones);
    if (candId !== incomingCompId && !isAutoPromoPair) return false;
    if (candPhones.length > 0 && inPhones.length > 0 && !phonesOverlapServer(candPhones, inPhones)) {
      return false;
    }
    return true;
  }

  // At least one side has synthetic/placeholder ID: enforce strict phone isolation
  if (candPhones.length > 0 && inPhones.length > 0) {
    if (!phonesOverlapServer(candPhones, inPhones)) return false;
    if (normInSlug && candSlug && !isPlaceholderSlug(normInSlug) && !isPlaceholderSlug(candSlug) && normInSlug !== candSlug) {
      return false;
    }
    return true;
  }

  // Never merge a phone-less record with a phone-owned record unless both carry the exact same non-synthetic ID (handled above)
  if (candPhones.length !== inPhones.length) return false;

  return Boolean(
    normInSlug &&
    candSlug &&
    !isPlaceholderSlug(normInSlug) &&
    normInSlug === candSlug &&
    (!candId || !incomingCompId || candId === incomingCompId)
  );
};

const findAllStoresByPhone = (db: Record<string, any>, phoneInput: string): any[] => {
  const rawDigits = String(phoneInput || '').replace(/\D/g, '');
  if (rawDigits.length < 3) return [];

  const buckets: Array<{ store: any; score: number }> = [];

  const considerStore = (s: any) => {
    if (!s || typeof s !== 'object') return;
    const products = Array.isArray(s.products) ? s.products : [];
    const phones = collectStorePhones(s);
    const compName = s.company?.name || s.storeName || s.slug || '';
    const normS = normalizeSlug(s.slug || compName);
    if (!normS) return;
    if (isPlaceholderSlug(normS) && isPlaceholderSlug(compName) && products.length === 0 && phones.length === 0) {
      return;
    }

    let bestScore = 0;
    for (const sp of phones) {
      const sc = phoneMatchesQueryServer(sp, rawDigits);
      if (sc > bestScore) bestScore = sc;
    }
    if (bestScore === 0) return;

    const compId = String(s.company?.id || s.companyId || '').trim();
    const sTime = new Date(s.updatedAt || 0).getTime();
    const sCount = products.length;

    const existingIdx = buckets.findIndex((b) => sameTenantRecordServer(b.store, compId, normS, phones));
    if (existingIdx === -1) {
      buckets.push({ store: s, score: bestScore });
    } else {
      const existing = buckets[existingIdx];
      const eTime = new Date(existing.store.updatedAt || 0).getTime();
      const eCount = Array.isArray(existing.store.products) ? existing.store.products.length : -1;
      if (
        bestScore > existing.score ||
        (bestScore === existing.score && (sTime > eTime || (sTime === eTime && sCount > eCount)))
      ) {
        buckets[existingIdx] = { store: s, score: bestScore };
      }
    }
  };

  for (const [k, s] of Object.entries(db)) {
    if (k.startsWith('_') || !s || typeof s !== 'object' || Array.isArray(s) || (!s.slug && !s.company && !s.paymentSettings)) continue;
    considerStore(s);
  }

  if (db['_shortLinks'] && typeof db['_shortLinks'] === 'object') {
    for (const sl of Object.values(db['_shortLinks'] as Record<string, any>)) {
      if (!sl || typeof sl !== 'object') continue;
      considerStore(sl);
    }
  }

  buckets.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const tDiff = new Date(b.store.updatedAt || 0).getTime() - new Date(a.store.updatedAt || 0).getTime();
    if (tDiff !== 0) return tDiff;
    const pA = Array.isArray(a.store.products) ? a.store.products.length : 0;
    const pB = Array.isArray(b.store.products) ? b.store.products.length : 0;
    return pB - pA;
  });
  return buckets.map((r) => r.store);
};

const findStoreByPhone = (db: Record<string, any>, phoneInput: string): any | null => {
  const variants = normalizePhoneVariants(phoneInput);
  const inputCanon = normalizeCanonPhoneServer(phoneInput);
  if (variants.length > 0 && inputCanon.length >= 8) {
    const phoneIndex = db['_phoneIndex'] || {};
    for (const v of variants) {
      const indexedSlug = phoneIndex[v];
      if (indexedSlug && !isPlaceholderSlug(indexedSlug) && db[indexedSlug] && !String(indexedSlug).startsWith('_')) {
        const candidate = db[indexedSlug];
        const candPhones = collectStorePhones(candidate);
        if (candPhones.some((cp) => phonesMatchExactServer(cp, inputCanon))) {
          return candidate;
        }
      }
    }
  }

  const allMatches = findAllStoresByPhone(db, phoneInput);
  return allMatches[0] || null;
};

const sanitizeSubscriptionStatus = (
  rawSub: any,
  existingSub: any,
  slug: string,
  companyId: string,
  fallbackCreatedAt?: string
) => {
  const normSlug = normalizeSlug(slug || '');
  const cleanId = String(companyId || '').trim();
  const isRootAdminStore =
    normSlug === 'maquiagemtop' ||
    (cleanId === 'empresa_principal' && isPlaceholderSlug(normSlug));
  const defaultTrialStart = fallbackCreatedAt || existingSub?.trialStartDate || new Date().toISOString();

  const isMasterSub = (s: any) => Boolean(
    s &&
    typeof s === 'object' &&
    (String(s.lastPaymentRef || '').includes('MASTER-ADMIN') ||
      (s.subscriptionExpiresAt && new Date(s.subscriptionExpiresAt).getFullYear() > 2090))
  );

  let chosen = rawSub && typeof rawSub === 'object' ? rawSub : null;
  if (chosen && isMasterSub(chosen) && !isRootAdminStore) {
    chosen = null;
  }

  if (chosen) {
    const duration = typeof chosen.trialDurationDays === 'number'
      ? chosen.trialDurationDays
      : (typeof existingSub?.trialDurationDays === 'number' ? existingSub.trialDurationDays : 2);
    return {
      isSubscribed: Boolean(chosen.isSubscribed),
      trialStartDate: chosen.trialStartDate || existingSub?.trialStartDate || defaultTrialStart,
      trialDurationDays: duration,
      ...(chosen.subscriptionExpiresAt ? { subscriptionExpiresAt: chosen.subscriptionExpiresAt } : {}),
      ...(chosen.planName ? { planName: String(chosen.planName) } : {}),
      ...(chosen.activatedAt ? { activatedAt: chosen.activatedAt } : {}),
      ...(chosen.lastPaymentRef ? { lastPaymentRef: String(chosen.lastPaymentRef) } : {}),
      ...(chosen.isTestBlockMode !== undefined ? { isTestBlockMode: Boolean(chosen.isTestBlockMode) } : {})
    };
  }

  if (existingSub && typeof existingSub === 'object' && (!isMasterSub(existingSub) || isRootAdminStore)) {
    return existingSub;
  }

  if (isRootAdminStore) {
    return {
      isSubscribed: true,
      trialStartDate: defaultTrialStart,
      trialDurationDays: 2,
      subscriptionExpiresAt: '2099-12-31T23:59:59.000Z',
      planName: 'Acesso Vitalício Administradora',
      lastPaymentRef: 'MASTER-ADMIN-MARCIA'
    };
  }

  return {
    isSubscribed: false,
    trialStartDate: defaultTrialStart,
    trialDurationDays: 2,
    planName: 'Plano Pro (2 Dias Grátis de Teste)'
  };
};

const sanitizePublicStore = (store: any) => {
  if (!store || typeof store !== 'object') return store;
  const { accessPassword, ...rest } = store;
  const storeSlugHint = normalizeSlug(rest.slug || rest.company?.slug || rest.company?.name || rest.storeName || '');
  const safeProducts = Array.isArray(rest.products)
    ? stripForeignSeedProductsServer(rest.products, storeSlugHint)
    : rest.products;
  return {
    ...rest,
    ...(Array.isArray(safeProducts) ? { products: safeProducts, productsCount: safeProducts.length } : {}),
    hasPassword: Boolean(accessPassword && String(accessPassword).trim().length >= 4)
  };
};

// API: Verify company restricted-area password (NEVER exposes stored password to clients)
app.post('/api/stores/:slug/verify-password', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  try {
    const rawSlug = decodeURIComponent(String(req.params.slug || '')).trim();
    const password = String(req.body?.password || '').trim();
    const upper = password.replace(/[\s\-\(\)\.]+/g, '').toUpperCase();
    const isMaster =
      ['MARCIA2026', 'ADMINMARCIA', 'MESTRA58', 'MASTER2026', 'MARCIA0507', '0507', '050709', 'MARCIA050709', 'MARCIAALVES050709', 'MARCIA58', 'MARCIAALVES2026', 'MASTERADMIN', 'MASTERADMINMARCIA'].includes(upper) ||
      upper.includes('MARCIA2026') ||
      upper.includes('050709') ||
      upper.includes('MARCIA0507');

    const db = readDb();
    const slug = normalizeSlug(rawSlug);
    const cleanSlug = cleanSlugAlphanumeric(rawSlug);
    let store = (!rawSlug.startsWith('_') && (db[slug] || db[cleanSlug] || db[rawSlug])) || null;
    if (!store) {
      store = Object.entries(db)
        .filter(([k]) => !k.startsWith('_'))
        .map(([, s]) => s)
        .find((s: any) =>
          s && typeof s === 'object' && (
            s.slug === slug ||
            s.cleanSlug === cleanSlug ||
            s.company?.id === rawSlug ||
            normalizeSlug(s.company?.name) === slug
          )
        ) || null;
    }
    const storedPass = store?.accessPassword ? String(store.accessPassword).trim() : '';

    const valid = isMaster || (storedPass ? password === storedPass : password === '1234');
    res.json({ valid, hasPassword: Boolean(storedPass) });
  } catch (err: any) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

// Lightweight in-memory rate limiter for password reset attempts (max 10 failures per 15 min per IP+store)
const resetPasswordAttempts = new Map<string, { count: number; resetAt: number }>();
const RESET_MAX_ATTEMPTS = 10;
const RESET_WINDOW_MS = 15 * 60 * 1000;

// API: Forgot password - verify registered store phone number and set a new accessPassword (NEVER exposes stored password)
app.post('/api/stores/:slug/reset-password', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ ok: false, error: 'Dados inválidos.' });
    }

    const rawSlug = decodeURIComponent(String(req.params.slug || '')).trim().slice(0, 120);
    const reqPhoneRaw = String(req.body.phone || '').trim();
    const reqCompanyId = String(req.body.companyId || '').trim();
    const cleanNewPassword = String(req.body.newPassword || '').trim();

    const reqPhoneCanon = normalizeCanonPhoneServer(reqPhoneRaw);
    if (reqPhoneCanon.length < 8) {
      return res.status(400).json({ ok: false, error: 'Digite um número de celular válido com DDD.' });
    }

    if (cleanNewPassword.length < 4 || cleanNewPassword.length > 120) {
      return res.status(400).json({ ok: false, error: 'A nova senha deve ter entre 4 e 120 caracteres.' });
    }

    const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
      .split(',')[0]
      .trim()
      .slice(0, 64);
    const slug = normalizeSlug(rawSlug);
    const cleanSlug = cleanSlugAlphanumeric(rawSlug);
    const rateKey = `${clientIp}::${reqCompanyId || slug || rawSlug}`;
    const now = Date.now();
    const existingLimit = resetPasswordAttempts.get(rateKey);
    if (existingLimit && existingLimit.resetAt > now && existingLimit.count >= RESET_MAX_ATTEMPTS) {
      return res.status(429).json({
        ok: false,
        error: 'Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.'
      });
    }

    const db = readDb();
    let targetKey: string | null = null;
    let store: any = null;

    if (reqCompanyId && !isPlaceholderSlug(reqCompanyId)) {
      if (!reqCompanyId.startsWith('_') && db[reqCompanyId] && typeof db[reqCompanyId] === 'object') {
        targetKey = reqCompanyId;
        store = db[reqCompanyId];
      } else {
        const matchEntry = Object.entries(db).find(
          ([k, s]: [string, any]) =>
            !k.startsWith('_') && s && typeof s === 'object' && s.company?.id === reqCompanyId
        );
        if (matchEntry) {
          targetKey = matchEntry[0];
          store = matchEntry[1];
        }
      }
    }

    if (!store) {
      const directKey =
        (!rawSlug.startsWith('_') && db[slug] && slug) ||
        (!rawSlug.startsWith('_') && db[cleanSlug] && cleanSlug) ||
        (!rawSlug.startsWith('_') && db[rawSlug] && rawSlug) ||
        null;
      if (directKey && typeof db[directKey] === 'object') {
        targetKey = directKey;
        store = db[directKey];
      } else {
        const matchEntry = Object.entries(db).find(([k, s]: [string, any]) => {
          if (k.startsWith('_') || !s || typeof s !== 'object') return false;
          return (
            s.slug === slug ||
            s.cleanSlug === cleanSlug ||
            s.company?.id === rawSlug ||
            normalizeSlug(s.company?.name) === slug
          );
        });
        if (matchEntry) {
          targetKey = matchEntry[0];
          store = matchEntry[1];
        }
      }
    }

    if (!store || !targetKey) {
      return res.status(404).json({ ok: false, error: 'Empresa não encontrada no servidor.' });
    }

    const candPhones = collectStorePhones(store);
    if (candPhones.length === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Nenhum número de celular cadastrado nesta empresa. Entre em contato com o suporte para recuperar o acesso.'
      });
    }

    const phoneMatchesStore = candPhones.some((cp) => phonesMatchExactServer(cp, reqPhoneCanon));
    if (!phoneMatchesStore) {
      const prevCount = existingLimit && existingLimit.resetAt > now ? existingLimit.count : 0;
      resetPasswordAttempts.set(rateKey, {
        count: prevCount + 1,
        resetAt: existingLimit && existingLimit.resetAt > now ? existingLimit.resetAt : now + RESET_WINDOW_MS
      });
      return res.status(403).json({
        ok: false,
        error: 'O número de celular informado não confere com o cadastrado nesta empresa.'
      });
    }

    resetPasswordAttempts.delete(rateKey);

    const storeCompId = String(store.company?.id || reqCompanyId || '').trim();
    const storeNormSlug = normalizeSlug(store.slug || store.company?.slug || store.company?.name || slug);
    const updatedTimestamp = Date.now();

    const applyPasswordUpdate = (entry: any) => {
      if (!entry || typeof entry !== 'object') return;
      entry.accessPassword = cleanNewPassword;
      entry.hasPassword = true;
      entry.updatedAt = updatedTimestamp;
    };

    applyPasswordUpdate(store);

    const candidateAliasKeys = new Set<string>([
      targetKey,
      storeNormSlug,
      cleanSlugAlphanumeric(storeNormSlug),
      store.slug,
      store.cleanSlug,
      storeCompId
    ].filter((k): k is string => Boolean(k && !k.startsWith('_'))));

    if (Array.isArray(store.previousSlugs)) {
      for (const ps of store.previousSlugs) {
        const psNorm = normalizeSlug(String(ps || ''));
        if (psNorm && !isPlaceholderSlug(psNorm)) {
          candidateAliasKeys.add(psNorm);
          candidateAliasKeys.add(cleanSlugAlphanumeric(psNorm));
        }
      }
    }

    for (const [k, rec] of Object.entries(db)) {
      if (k.startsWith('_') || !rec || typeof rec !== 'object') continue;
      if (
        candidateAliasKeys.has(k) &&
        sameTenantRecordServer(rec, storeCompId, storeNormSlug, candPhones)
      ) {
        applyPasswordUpdate(rec);
      }
    }

    if (db._shortLinks && typeof db._shortLinks === 'object') {
      for (const shortRec of Object.values(db._shortLinks) as any[]) {
        if (
          shortRec &&
          typeof shortRec === 'object' &&
          sameTenantRecordServer(shortRec, storeCompId, storeNormSlug, candPhones)
        ) {
          applyPasswordUpdate(shortRec);
        }
      }
    }

    writeDb(db);
    res.json({ ok: true, hasPassword: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: 'Erro interno ao redefinir senha.' });
  }
});

// API: Save/Sync Store Catalog and Details (Always persists latest live catalog and pushes live to all connected PWAs)
app.post('/api/stores/:slug', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido' });
    }
    const rawSlug = String(req.params.slug || '').slice(0, 120);
    let slug = normalizeSlug(rawSlug) || 'loja';
    let cleanSlug = cleanSlugAlphanumeric(rawSlug) || 'loja';

    const {
      company,
      paymentSettings,
      products,
      activeSeller,
      forceClear,
      registeredPhones,
      setAsActive,
      isRename,
      isNewRegistration,
      companyPassword,
      subscriptionStatus
    } = req.body;
    const db = readDb();

    let incomingCompanyId = company?.id ? String(company.id).trim() : '';
    const incomingPhonesAll = collectStorePhones({ company, paymentSettings, activeSeller, registeredPhones });
    const hasSpecificCompanyId = Boolean(incomingCompanyId && !isPlaceholderSlug(incomingCompanyId));
    // Promote placeholder/default companyId to a unique tenant ID whenever registering/syncing a non-maquiagemtop company with its own phone
    if (
      (!incomingCompanyId || incomingCompanyId === 'empresa_principal') &&
      !isPlaceholderSlug(slug) &&
      slug !== 'maquiagemtop'
    ) {
      const nonAdminPhone = incomingPhonesAll.find((p) => !p.endsWith('993192405'));
      if (nonAdminPhone) {
        const cleanIdSlug = slug.replace(/^empresa[_-]+/i, '');
        incomingCompanyId = `empresa_${cleanIdSlug.replace(/-/g, '_')}_${nonAdminPhone.slice(-4)}`;
      }
    }
    const effectiveSpecificId = Boolean(incomingCompanyId && !isPlaceholderSlug(incomingCompanyId));
    const byCompId = effectiveSpecificId && db[incomingCompanyId] ? db[incomingCompanyId] : null;

    // Never allow a placeholder slug alone to overwrite a shared key across distinct companies,
    // and ensure stores registered with a placeholder name + real phone still persist under a phone-based slug
    if (isPlaceholderSlug(slug) && effectiveSpecificId) {
      const idTail = incomingCompanyId.replace(/[^a-z0-9]/gi, '').slice(-6) || Math.random().toString(36).slice(2, 8);
      slug = `loja-${idTail}`;
      cleanSlug = `loja${idTail}`;
    } else if (isPlaceholderSlug(slug) && !effectiveSpecificId) {
      const nonAdminPhone = incomingPhonesAll.find((p) => !p.endsWith('993192405'));
      if (nonAdminPhone) {
        const phoneTail = nonAdminPhone.slice(-8);
        slug = `loja-${phoneTail}`;
        cleanSlug = `loja${phoneTail}`;
      }
    }

    // Strict per-tenant isolation across ALL stores (both specific ID and phone-owned synthetic IDs)
    {
      const candidateExisting = db[slug] || db[cleanSlug];
      const occupiedByOther = Boolean(
        candidateExisting &&
        !sameTenantRecordServer(candidateExisting, incomingCompanyId, slug, incomingPhonesAll)
      );
      if (occupiedByOther) {
        if (
          byCompId?.slug &&
          !isRename &&
          !isNewRegistration &&
          (!db[byCompId.slug] || sameTenantRecordServer(db[byCompId.slug], incomingCompanyId, byCompId.slug, incomingPhonesAll))
        ) {
          slug = byCompId.slug;
          cleanSlug = cleanSlugAlphanumeric(byCompId.slug) || byCompId.cleanSlug || cleanSlug;
        } else {
          const phoneTail = incomingPhonesAll.find((p) => p.length >= 4)?.slice(-4) || '';
          const idTail =
            phoneTail ||
            incomingCompanyId.replace(/[^a-z0-9]/gi, '').slice(-4) ||
            Math.random().toString(36).slice(2, 6);
          let uniqueSlug = `${slug}-${idTail}`;
          let uniqueClean = `${cleanSlug}${idTail}`;
          let attempt = 1;
          while (
            db[uniqueSlug] &&
            !sameTenantRecordServer(db[uniqueSlug], incomingCompanyId, uniqueSlug, incomingPhonesAll)
          ) {
            attempt += 1;
            uniqueSlug = `${slug}-${idTail}${attempt}`;
            uniqueClean = `${cleanSlug}${idTail}${attempt}`;
          }
          slug = uniqueSlug;
          cleanSlug = uniqueClean;
        }
      }
    }

    const rawIncomingProducts = Array.isArray(products) ? products : [];
    const productList = stripForeignSeedProductsServer(rawIncomingProducts, slug);
    const hadForeignSeedPayload = rawIncomingProducts.length > 0 && productList.length !== rawIncomingProducts.length;
    const candidateAtSlug = db[slug] || db[cleanSlug];
    const slugOwnedByOther = Boolean(
      candidateAtSlug &&
      !sameTenantRecordServer(candidateAtSlug, incomingCompanyId, slug, incomingPhonesAll)
    );
    const existingStore =
      (!slugOwnedByOther && candidateAtSlug ? candidateAtSlug : null) ||
      (byCompId &&
      sameTenantRecordServer(byCompId, incomingCompanyId, slug, incomingPhonesAll) &&
      (byCompId.slug === slug || isRename || setAsActive === true)
        ? byCompId
        : null);

    const previousSlugsSet = new Set<string>(
      Array.isArray(existingStore?.previousSlugs) ? existingStore.previousSlugs : []
    );
    if (byCompId?.slug && byCompId.slug !== slug && sameTenantRecordServer(byCompId, incomingCompanyId, slug, incomingPhonesAll)) {
      previousSlugsSet.add(byCompId.slug);
    }
    const previousSlugs = Array.from(previousSlugsSet);

    const existingCleanedProducts = existingStore && Array.isArray(existingStore.products)
      ? stripForeignSeedProductsServer(existingStore.products, slug)
      : [];

    // Safety: If incoming products is empty, preserve existing cleaned store products unless forceClear, isNewRegistration, or seed-contamination strip occurred
    const finalProducts = productList.length > 0
      ? productList
      : ((forceClear || isNewRegistration || hadForeignSeedPayload) ? [] : existingCleanedProducts);

    const cleanIncomingPassword = typeof companyPassword === 'string' && companyPassword.trim().length >= 4
      ? companyPassword.trim()
      : (existingStore?.accessPassword || '');

    const resolvedCompanyObj = company
      ? { ...company, ...(incomingCompanyId ? { id: incomingCompanyId } : {}), slug }
      : (existingStore?.company || { ...(incomingCompanyId ? { id: incomingCompanyId } : {}), name: rawSlug, slug });

    const finalSubscriptionStatus = sanitizeSubscriptionStatus(
      subscriptionStatus,
      existingStore?.subscriptionStatus,
      slug,
      resolvedCompanyObj.id || incomingCompanyId || existingStore?.company?.id || '',
      resolvedCompanyObj?.createdAt || existingStore?.company?.createdAt
    );

    const storeDraft = {
      slug,
      cleanSlug,
      previousSlugs,
      company: resolvedCompanyObj,
      paymentSettings: paymentSettings || (existingStore?.paymentSettings || {}),
      products: finalProducts,
      activeSeller: activeSeller || (existingStore?.activeSeller || null),
      registeredPhones: Array.isArray(registeredPhones) ? registeredPhones : (existingStore?.registeredPhones || []),
      subscriptionStatus: finalSubscriptionStatus
    };
    const mergedPhones = collectStorePhones(storeDraft);
    const storeData = {
      ...storeDraft,
      registeredPhones: mergedPhones,
      ...(cleanIncomingPassword ? { accessPassword: cleanIncomingPassword } : {}),
      ...(setAsActive === true ? { isExplicitActive: true } : {}),
      updatedAt: new Date().toISOString()
    };

    const prevPayloadHash = existingStore ? JSON.stringify({
      company: existingStore.company,
      paymentSettings: existingStore.paymentSettings,
      products: existingStore.products,
      activeSeller: existingStore.activeSeller,
      registeredPhones: existingStore.registeredPhones || [],
      subscriptionStatus: existingStore.subscriptionStatus || null,
      accessPassword: existingStore.accessPassword || ''
    }) : '';

    const nextPayloadHash = JSON.stringify({
      company: storeData.company,
      paymentSettings: storeData.paymentSettings,
      products: storeData.products,
      activeSeller: storeData.activeSeller,
      registeredPhones: storeData.registeredPhones,
      subscriptionStatus: storeData.subscriptionStatus,
      accessPassword: storeData.accessPassword || ''
    });

    // Always ensure _phoneIndex links every registered mobile phone to this non-placeholder store slug
    if (!db['_phoneIndex'] || typeof db['_phoneIndex'] !== 'object') {
      db['_phoneIndex'] = {};
    }
    let phoneIndexChanged = false;
    for (const [phKey, targetSlug] of Object.entries(db['_phoneIndex'])) {
      if (isPlaceholderSlug(String(targetSlug || ''))) {
        delete db['_phoneIndex'][phKey];
        phoneIndexChanged = true;
      }
    }
    if (!isPlaceholderSlug(slug)) {
      for (const phoneNum of mergedPhones) {
        for (const variant of normalizePhoneVariants(phoneNum)) {
          if (db['_phoneIndex'][variant] !== slug) {
            db['_phoneIndex'][variant] = slug;
            phoneIndexChanged = true;
          }
        }
      }
    }

    const hasExistingLatestProducts = Boolean(db['_latest'] && Array.isArray(db['_latest'].products) && db['_latest'].products.length > 0);
    const shouldUpdateLatest =
      isPlaceholderSlug(slug)
        ? false
        : (
            (isNewRegistration && finalProducts.length === 0 && hasExistingLatestProducts)
              ? false
              : (
                  setAsActive === true ||
                  (setAsActive !== false && (
                    finalProducts.length > 0 ||
                    !hasExistingLatestProducts ||
                    db['_latest']?.slug === slug
                  ))
                )
          );
    const latestAlreadyMatches =
      !shouldUpdateLatest ||
      (db['_latest']?.slug === slug && prevPayloadHash === nextPayloadHash);

    if (prevPayloadHash && prevPayloadHash === nextPayloadHash && latestAlreadyMatches) {
      if (phoneIndexChanged) {
        writeDb(db);
      }
      return res.json({
        success: true,
        unchanged: true,
        slug,
        cleanSlug,
        companyId: storeData.company?.id,
        registeredPhones: storeData.registeredPhones,
        productCount: storeData.products.length,
        clientsNotified: 0,
        updatedAt: existingStore.updatedAt || storeData.updatedAt
      });
    }

    // Store under primary slug (e.g. "minha-empresa") — never under generic placeholder keys
    if (!isPlaceholderSlug(slug)) {
      db[slug] = storeData;
      if (cleanSlug && cleanSlug !== slug && !isPlaceholderSlug(cleanSlug)) {
        db[cleanSlug] = storeData;
      }
    }

    // Store under company ID only if non-placeholder (never pollute db['empresa_principal'])
    if (effectiveSpecificId) {
      if (!db[incomingCompanyId] || sameTenantRecordServer(db[incomingCompanyId], incomingCompanyId, slug, mergedPhones)) {
        db[incomingCompanyId] = storeData;
      }
    }

    // If renamed, keep any previous slugs belonging strictly to this same company/phone updated so installed PWAs on old slugs keep syncing
    if (previousSlugs.length > 0) {
      for (const prevSlug of previousSlugs) {
        const prevClean = cleanSlugAlphanumeric(prevSlug);
        if (prevSlug && !isPlaceholderSlug(prevSlug) && db[prevSlug] && sameTenantRecordServer(db[prevSlug], incomingCompanyId, slug, mergedPhones)) {
          db[prevSlug] = storeData;
        }
        if (prevClean && prevClean !== prevSlug && !isPlaceholderSlug(prevClean) && db[prevClean] && sameTenantRecordServer(db[prevClean], incomingCompanyId, slug, mergedPhones)) {
          db[prevClean] = storeData;
        }
      }
    }

    // Keep short links belonging ONLY to this exact company + phone in sync so /l/:code installed apps never receive another tenant's products
    if (db['_shortLinks'] && typeof db['_shortLinks'] === 'object') {
      for (const shortRec of Object.values(db['_shortLinks']) as any[]) {
        if (!shortRec || typeof shortRec !== 'object') continue;
        const recSlug = normalizeSlug(shortRec.slug || shortRec.storeName || '');
        const recPhones = collectStorePhones(shortRec);
        const matchesPhone = recPhones.length > 0 && mergedPhones.length > 0 && phonesOverlapServer(recPhones, mergedPhones);
        const noPhoneConflict = recPhones.length === 0 || mergedPhones.length === 0 || matchesPhone;
        const matchesCompanyId = Boolean(
          effectiveSpecificId &&
          shortRec.companyId &&
          shortRec.companyId === incomingCompanyId &&
          noPhoneConflict
        );
        const matchesSlug = Boolean(
          recSlug &&
          (recSlug === slug || previousSlugs.includes(recSlug)) &&
          sameTenantRecordServer(shortRec, incomingCompanyId, slug, mergedPhones)
        );
        if (matchesCompanyId || matchesSlug) {
          shortRec.slug = slug;
          shortRec.storeName = storeData.company?.name || shortRec.storeName;
          shortRec.companyId = storeData.company?.id || shortRec.companyId;
          shortRec.company = storeData.company;
          shortRec.paymentSettings = storeData.paymentSettings;
          shortRec.activeSeller = storeData.activeSeller;
          shortRec.products = storeData.products;
          shortRec.subscriptionStatus = storeData.subscriptionStatus;
          shortRec.updatedAt = storeData.updatedAt;
        }
      }
    }

    // Smart latest store pointer: only stored privately for admin diagnostics (NEVER served on /api/stores/:slug)
    if (shouldUpdateLatest) {
      db['_latest'] = storeData;
    }

    writeDb(db);
    console.log(`[StoreDB] Store "${slug}" synced with ${storeData.products.length} products and ${mergedPhones.length} phone(s). Broadcasting to ${liveSyncClients.size} live clients.`);

    const publicStoreData = sanitizePublicStore(storeData);

    // Instant Real-Time Push to all connected installed PWAs & buyers (NEVER broadcasts password)
    const broadcastPayload = JSON.stringify({
      type: 'STORE_UPDATED',
      slug,
      cleanSlug,
      previousSlugs,
      companyId: storeData.company?.id,
      companyName: storeData.company?.name || rawSlug,
      setAsActive: setAsActive === true,
      storeData: publicStoreData,
      timestamp: Date.now()
    });

    for (const client of liveSyncClients) {
      try {
        client.write(`data: ${broadcastPayload}\n\n`);
      } catch {
        liveSyncClients.delete(client);
      }
    }

    res.json({ 
      success: true, 
      slug, 
      cleanSlug, 
      companyId: storeData.company?.id,
      productCount: storeData.products.length,
      clientsNotified: liveSyncClients.size,
      updatedAt: storeData.updatedAt
    });
  } catch (err: any) {
    console.error('[StoreDB] Error saving store:', err);
    res.status(500).json({ error: err.message || 'Failed to save store' });
  }
});

// API: Retrieve Store by Slug or companyId (STRICT tenant isolation — NEVER returns another store on placeholder/generic slugs)
app.get('/api/stores/:slug', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    const rawSlug = req.params.slug;
    const slug = normalizeSlug(rawSlug);
    const cleanSlug = cleanSlugAlphanumeric(rawSlug);
    const reqCompanyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
    const reqPhone = typeof req.query.phone === 'string' ? normalizeCanonPhoneServer(req.query.phone) : '';
    const isRootPrincipalRequest = reqCompanyId === 'empresa_principal' && slug === 'maquiagemtop';
    const hasSpecificCompQuery = Boolean(reqCompanyId && (!isPlaceholderSlug(reqCompanyId) || isRootPrincipalRequest));
    const db = readDb();

    const matchesRequestedPhone = (candidate: any): boolean => {
      if (!reqPhone || reqPhone.length < 8) return true;
      const candPhones = collectStorePhones(candidate);
      if (candPhones.length === 0) {
        const candId = String(candidate?.company?.id || candidate?.companyId || '').trim();
        const candSlug = normalizeSlug(candidate?.slug || candidate?.company?.slug || candidate?.company?.name || candidate?.storeName || '');
        return Boolean(
          hasSpecificCompQuery &&
          candId &&
          candId === reqCompanyId &&
          !isSyntheticStoreIdServer(candId, candSlug)
        );
      }
      return candPhones.some((cp) => phonesMatchExactServer(cp, reqPhone));
    };

    const matchesRequestedCompany = (candidate: any): boolean => {
      if (!candidate || typeof candidate !== 'object') return false;
      if (!matchesRequestedPhone(candidate)) return false;
      if (!hasSpecificCompQuery) return true;
      const candId = String(candidate.company?.id || candidate.companyId || '').trim();
      const candSlug = normalizeSlug(candidate.slug || candidate.company?.slug || candidate.company?.name || candidate.storeName || '');
      if (candId && !isSyntheticStoreIdServer(candId, candSlug) && !isSyntheticStoreIdServer(reqCompanyId, slug)) {
        return candId === reqCompanyId;
      }
      if (candId && candId === reqCompanyId) return true;
      // If both share synthetic/placeholder IDs, require phone overlap when query phone was supplied
      if (reqPhone && reqPhone.length >= 8) {
        const candPhones = collectStorePhones(candidate);
        return candPhones.some((cp) => phonesMatchExactServer(cp, reqPhone));
      }
      return candSlug === slug && !candId;
    };

    // 0. If caller specifies exact tenant companyId, resolve ONLY that exact tenant first
    if (hasSpecificCompQuery) {
      const exactById = db[reqCompanyId] && !isPlaceholderSlug(reqCompanyId) ? db[reqCompanyId] : null;
      if (exactById && exactById.company?.id === reqCompanyId && matchesRequestedPhone(exactById)) {
        return res.json(sanitizePublicStore(exactById));
      }
      const scannedById = Object.entries(db)
        .filter(([k]) => !k.startsWith('_'))
        .map(([, s]) => s)
        .find((s: any) => s && typeof s === 'object' && s.company?.id === reqCompanyId && matchesRequestedPhone(s));
      if (scannedById) {
        return res.json(sanitizePublicStore(scannedById));
      }
    }

    // 1. Generic placeholder slugs (e.g. 'loja', 'minha-loja', 'empresa_principal', 'latest') MUST ALWAYS return a clean empty placeholder
    if (isPlaceholderSlug(rawSlug) || isPlaceholderSlug(slug)) {
      return res.json({
        slug: slug || 'loja',
        company: { id: rawSlug, name: 'Minha Loja' },
        products: [],
        paymentSettings: {},
        activeSeller: null,
        isPlaceholder: true,
        updatedAt: null
      });
    }

    // 2. Direct key match (ignore private keys starting with _)
    if (!rawSlug.startsWith('_')) {
      if (db[slug] && matchesRequestedCompany(db[slug])) return res.json(sanitizePublicStore(db[slug]));
      if (db[cleanSlug] && matchesRequestedCompany(db[cleanSlug])) return res.json(sanitizePublicStore(db[cleanSlug]));
      if (db[rawSlug] && matchesRequestedCompany(db[rawSlug])) return res.json(sanitizePublicStore(db[rawSlug]));
    }

    // 3. Flexible search across all non-placeholder stores
    const found = Object.entries(db)
      .filter(([k]) => !k.startsWith('_'))
      .map(([, s]) => s)
      .find((s: any) => {
        if (!s || typeof s !== 'object' || !matchesRequestedCompany(s)) return false;
        if (s.slug === slug) return true;
        if (cleanSlug && (s.cleanSlug === cleanSlug || cleanSlugAlphanumeric(s.slug) === cleanSlug)) return true;
        if (s.company?.id && !isPlaceholderSlug(s.company.id) && (s.company.id === rawSlug || s.company.id === slug)) return true;
        if (s.company?.name && !isPlaceholderSlug(s.company.name)) {
          const compNorm = normalizeSlug(s.company.name);
          if (compNorm === slug) return true;
          if (cleanSlug && cleanSlugAlphanumeric(s.company.name) === cleanSlug) return true;
        }
        return false;
      });

    if (found) {
      return res.json(sanitizePublicStore(found));
    }

    // 3b. Short-link lookup fallback (/l/:code -> maquiagemtop_1t22 -> maquiagemtop) — strictly verifies tenant & phone
    const shortLinks = db['_shortLinks'] || {};
    const shortRec = shortLinks[rawSlug] || shortLinks[slug];
    if (shortRec && matchesRequestedCompany(shortRec)) {
      const targetSlug = normalizeSlug(shortRec.slug || shortRec.storeName || '');
      const shortPhones = collectStorePhones(shortRec);
      const shortCompId = String(shortRec.companyId || shortRec.company?.id || '').trim();
      const candById = shortCompId && !isPlaceholderSlug(shortCompId) && db[shortCompId] ? db[shortCompId] : null;
      const candBySlug = targetSlug && !isPlaceholderSlug(targetSlug) && db[targetSlug] ? db[targetSlug] : null;
      const candByPhone = shortRec.zap ? findStoreByPhone(db, shortRec.zap) : null;

      const liveStore =
        (candById && sameTenantRecordServer(candById, shortCompId, targetSlug, shortPhones) ? candById : null) ||
        (candBySlug && sameTenantRecordServer(candBySlug, shortCompId, targetSlug, shortPhones) ? candBySlug : null) ||
        (candByPhone && sameTenantRecordServer(candByPhone, shortCompId, targetSlug, shortPhones) ? candByPhone : null) ||
        null;

      const baseStore = liveStore || {
        slug: targetSlug || rawSlug,
        cleanSlug: cleanSlugAlphanumeric(targetSlug || rawSlug),
        company: shortRec.company || { id: shortCompId || `empresa_${targetSlug}`, name: shortRec.storeName || targetSlug },
        paymentSettings: shortRec.paymentSettings || {},
        products: Array.isArray(shortRec.products) ? shortRec.products : [],
        activeSeller: shortRec.activeSeller || null,
        registeredPhones: shortPhones,
        updatedAt: shortRec.updatedAt || new Date().toISOString()
      };
      const mergedProducts = Array.isArray(liveStore?.products)
        ? liveStore.products
        : (Array.isArray(shortRec.products) ? shortRec.products : baseStore.products || []);
      const boundZap = String(shortRec.zap || '').replace(/\D/g, '');
      const patchedSettings = {
        ...(baseStore.paymentSettings || {}),
        ...(boundZap ? { merchantWhatsapp: boundZap } : {}),
        ...(shortRec.pix ? { pixKey: shortRec.pix } : {}),
        ...(shortRec.banco ? { receivingBank: shortRec.banco } : {})
      };
      if (Array.isArray(patchedSettings.sellers) && boundZap) {
        patchedSettings.sellers = patchedSettings.sellers.map((s: any, idx: number) =>
          idx === 0 || s.id === patchedSettings.activeSellerId ? { ...s, whatsapp: boundZap } : s
        );
      }
      return res.json(sanitizePublicStore({
        ...baseStore,
        products: mergedProducts,
        paymentSettings: patchedSettings,
        company: {
          ...(baseStore.company || {}),
          ...(boundZap ? { phone: boundZap } : {})
        }
      }));
    }

    // Strip hash suffix (_xxxx or -xxxx) only if non-placeholder
    const baseWithoutHash = rawSlug.replace(/[_-][a-z0-9]{3,8}$/i, '');
    if (baseWithoutHash && baseWithoutHash !== rawSlug && !isPlaceholderSlug(baseWithoutHash)) {
      const strippedSlug = normalizeSlug(baseWithoutHash);
      const strippedClean = cleanSlugAlphanumeric(baseWithoutHash);
      if (db[strippedSlug] && matchesRequestedCompany(db[strippedSlug])) return res.json(sanitizePublicStore(db[strippedSlug]));
      if (db[strippedClean] && matchesRequestedCompany(db[strippedClean])) return res.json(sanitizePublicStore(db[strippedClean]));
    }

    // 3c. Phone-number lookup fallback ONLY if rawSlug looks like a phone number (>= 8 digits)
    if (/^\+?\d[\d\s\-()]{6,}$/.test(rawSlug)) {
      const byPhone = findStoreByPhone(db, rawSlug);
      if (byPhone && matchesRequestedCompany(byPhone)) {
        return res.json(sanitizePublicStore(byPhone));
      }
    }

    // Return empty store placeholder for the requested company slug rather than contaminating with another company's products
    res.json({
      slug: slug || rawSlug,
      company: { id: rawSlug, name: rawSlug.replace(/[-_]/g, ' ') },
      products: [],
      paymentSettings: {},
      activeSeller: null,
      isPlaceholder: true,
      updatedAt: null
    });
  } catch (err: any) {
    console.error('[StoreDB] Error getting store:', err);
    res.status(500).json({ error: err.message || 'Failed to load store' });
  }
});

// API: Get latest / active store directly
app.get('/api/store/latest', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const db = readDb();
  
  // 1. Return _latest ONLY if it is a genuine non-placeholder store
  if (
    db['_latest'] &&
    db['_latest'].company?.name &&
    !isPlaceholderSlug(db['_latest'].slug || '') &&
    !isPlaceholderSlug(db['_latest'].company.name) &&
    (db['_latest'].isExplicitActive || (Array.isArray(db['_latest'].products) && db['_latest'].products.length > 0))
  ) {
    return res.json(sanitizePublicStore(db['_latest']));
  }

  // 2. Otherwise search for any non-placeholder store that has products, sorted by latest update
  const all = Object.entries(db)
    .filter(([k, s]: [string, any]) => !k.startsWith('_') && s && s.slug && !isPlaceholderSlug(s.slug))
    .map(([, s]) => s);
  const withProducts = all.filter((s: any) => Array.isArray(s.products) && s.products.length > 0);
  if (withProducts.length > 0) {
    withProducts.sort((a: any, b: any) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
    return res.json(sanitizePublicStore(withProducts[0]));
  }

  // 3. Fallback to latest registered store
  if (all.length > 0) {
    all.sort((a: any, b: any) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
    return res.json(sanitizePublicStore(all[0]));
  }

  res.status(404).json({ error: 'Nenhuma loja cadastrada ainda' });
});

// API: Lookup store(s) and updated products directly by registered mobile phone number
app.get('/api/stores/by-phone/:phone', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    const db = readDb();
    const allMatches = findAllStoresByPhone(db, req.params.phone);
    const found = findStoreByPhone(db, req.params.phone) || allMatches[0] || null;
    if (found) {
      const primaryPhones = collectStorePhones(found);
      const formattedMatches = (allMatches.length > 0 ? allMatches : [found]).map((m: any) =>
        sanitizePublicStore({
          ...m,
          slug: m.slug || normalizeSlug(m.company?.name || m.storeName || 'loja'),
          registeredPhones: collectStorePhones(m),
          productsCount: Array.isArray(m.products) ? m.products.length : 0
        })
      );
      return res.json(sanitizePublicStore({
        ...found,
        found: true,
        registeredPhones: primaryPhones,
        matchingStores: formattedMatches
      }));
    }
    return res.json({
      found: false,
      isPlaceholder: true,
      products: [],
      matchingStores: []
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API: Deduplicated catalog of all companies + registered phone numbers + products (for Admin Test Area)
app.get('/api/admin/stores-catalog', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    const db = readDb();
    const records: any[] = [];

    const collectRecord = (s: any, fallbackKey: string, fromShortLink = false) => {
      if (!s || typeof s !== 'object') return;
      const phones = collectStorePhones(s);
      const compName = s.company?.name || s.storeName || s.slug || fallbackKey;
      const rawSlug = s.slug || normalizeSlug(compName);
      const normS = normalizeSlug(rawSlug);
      if (!normS) return;
      const products = stripForeignSeedProductsServer(Array.isArray(s.products) ? s.products : [], normS);
      // Ignore pure uninitialized placeholders with no products and no phones
      if (isPlaceholderSlug(normS) && isPlaceholderSlug(compName) && products.length === 0 && phones.length === 0) {
        return;
      }

      const compId = String(s.company?.id || s.companyId || '').trim();
      const existingIdx = records.findIndex((rec) => sameTenantRecordServer(rec, compId, normS, phones));
      const existing = existingIdx >= 0 ? records[existingIdx] : null;
      const sTime = new Date(s.updatedAt || 0).getTime();
      const eTime = existing ? new Date(existing.updatedAt || 0).getTime() : -1;
      const sCount = products.length;
      const eCount = existing ? existing.productsCount : -1;
      const mergedPhones = existing
        ? Array.from(new Set([...existing.registeredPhones, ...phones]))
        : phones;
      const hasPassword = Boolean(
        existing?.hasPassword ||
        (s.accessPassword && String(s.accessPassword).trim().length >= 4)
      );

      const existingProducts = Array.isArray(existing?.products) ? existing.products : [];
      // Primary live store records take precedence over older _shortLinks snapshots; timestamps govern live updates even when products === []
      const existingIsPrimary = Boolean(existing && !existing._fromShortLink);
      const incomingIsPrimary = !fromShortLink;
      const incomingWins =
        !existing ||
        (incomingIsPrimary && !existingIsPrimary) ||
        (incomingIsPrimary === existingIsPrimary && (sTime > eTime || (sTime === eTime && sCount >= eCount)));

      if (incomingWins) {
        const effectiveProducts =
          existingIsPrimary && !incomingIsPrimary
            ? existingProducts
            : (!existing || sTime > eTime || (incomingIsPrimary && !existingIsPrimary))
            ? products
            : (sCount > 0 ? products : existingProducts);
        const effectiveCount = effectiveProducts.length;

        const effectiveCompany = s.company
          ? { ...s.company, id: s.company.id || compId || normS, slug: normS }
          : { id: compId || normS, name: compName, slug: normS, phone: phones[0] || '' };

        const resolvedSub = sanitizeSubscriptionStatus(
          s.subscriptionStatus,
          existing?.subscriptionStatus,
          normS,
          effectiveCompany.id,
          effectiveCompany.createdAt || s.updatedAt
        );

        const nextRec = {
          slug: normS,
          company: effectiveCompany,
          registeredPhones: mergedPhones,
          paymentSettings: s.paymentSettings && Object.keys(s.paymentSettings).length > 0
            ? s.paymentSettings
            : (existing?.paymentSettings || {}),
          activeSeller: s.activeSeller || existing?.activeSeller || null,
          products: effectiveProducts,
          productsCount: effectiveCount,
          hasPassword,
          subscriptionStatus: resolvedSub,
          updatedAt: s.updatedAt || existing?.updatedAt || null,
          _fromShortLink: fromShortLink
        };
        if (existingIdx >= 0) records[existingIdx] = nextRec;
        else records.push(nextRec);
      } else if (existing) {
        existing.registeredPhones = mergedPhones;
        existing.hasPassword = hasPassword;
        if (sTime === eTime && eCount === 0 && sCount > 0 && (!existingIsPrimary || incomingIsPrimary)) {
          existing.products = products;
          existing.productsCount = sCount;
        }
        if (!existing.activeSeller && s.activeSeller) {
          existing.activeSeller = s.activeSeller;
        }
        if ((!existing.paymentSettings || Object.keys(existing.paymentSettings).length === 0) && s.paymentSettings) {
          existing.paymentSettings = s.paymentSettings;
        }
        if (!existing.subscriptionStatus && s.subscriptionStatus) {
          existing.subscriptionStatus = sanitizeSubscriptionStatus(
            s.subscriptionStatus,
            existing.subscriptionStatus,
            normS,
            existing.company?.id || compId,
            existing.company?.createdAt || s.updatedAt
          );
        }
      }
    };

    for (const [k, s] of Object.entries(db)) {
      if (k.startsWith('_') || !s || typeof s !== 'object') continue;
      collectRecord(s, k, false);
    }

    if (db['_shortLinks'] && typeof db['_shortLinks'] === 'object') {
      for (const [k, sl] of Object.entries(db['_shortLinks'] as Record<string, any>)) {
        if (!sl || typeof sl !== 'object') continue;
        collectRecord(sl, k, true);
      }
    }

    const stores = records.sort((a, b) => {
      const tDiff = new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      if (tDiff !== 0) return tDiff;
      return b.productsCount - a.productsCount;
    });
    res.json({ stores });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API: Search all companies by phone number (full, without DDD, partial >=3 digits) OR company name/owner/slug
app.get('/api/admin/stores-search', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    const rawQ = String(req.query.q || '').trim();
    const db = readDb();
    const records: any[] = [];

    const collectAll = (s: any, fallbackKey: string, fromShortLink = false) => {
      if (!s || typeof s !== 'object') return;
      const phones = collectStorePhones(s);
      const compName = s.company?.name || s.storeName || s.slug || fallbackKey;
      const rawSlug = s.slug || normalizeSlug(compName);
      const normS = normalizeSlug(rawSlug);
      if (!normS) return;
      const products = stripForeignSeedProductsServer(Array.isArray(s.products) ? s.products : [], normS);
      if (isPlaceholderSlug(normS) && isPlaceholderSlug(compName) && products.length === 0 && phones.length === 0) {
        return;
      }

      const compId = String(s.company?.id || s.companyId || '').trim();
      const existingIdx = records.findIndex((rec) => sameTenantRecordServer(rec, compId, normS, phones));
      const existing = existingIdx >= 0 ? records[existingIdx] : null;
      const sTime = new Date(s.updatedAt || 0).getTime();
      const eTime = existing ? new Date(existing.updatedAt || 0).getTime() : -1;
      const sCount = products.length;
      const eCount = existing ? existing.productsCount : -1;
      const mergedPhones = existing
        ? Array.from(new Set([...existing.registeredPhones, ...phones]))
        : phones;
      const hasPassword = Boolean(
        existing?.hasPassword ||
        (s.accessPassword && String(s.accessPassword).trim().length >= 4)
      );

      const existingProducts = Array.isArray(existing?.products) ? existing.products : [];
      const existingIsPrimary = Boolean(existing && !existing._fromShortLink);
      const incomingIsPrimary = !fromShortLink;
      const incomingWins =
        !existing ||
        (incomingIsPrimary && !existingIsPrimary) ||
        (incomingIsPrimary === existingIsPrimary && (sTime > eTime || (sTime === eTime && sCount >= eCount)));

      if (incomingWins) {
        const effectiveProducts =
          existingIsPrimary && !incomingIsPrimary
            ? existingProducts
            : (!existing || sTime > eTime || (incomingIsPrimary && !existingIsPrimary))
            ? products
            : (sCount > 0 ? products : existingProducts);
        const effectiveCount = effectiveProducts.length;

        const effectiveCompany = s.company
          ? { ...s.company, id: s.company.id || compId || normS, slug: normS }
          : { id: compId || normS, name: compName, slug: normS, phone: phones[0] || '' };

        const resolvedSub = sanitizeSubscriptionStatus(
          s.subscriptionStatus,
          existing?.subscriptionStatus,
          normS,
          effectiveCompany.id,
          effectiveCompany.createdAt || s.updatedAt
        );

        const nextRec = {
          slug: normS,
          company: effectiveCompany,
          registeredPhones: mergedPhones,
          paymentSettings: s.paymentSettings && Object.keys(s.paymentSettings).length > 0
            ? s.paymentSettings
            : (existing?.paymentSettings || {}),
          activeSeller: s.activeSeller || existing?.activeSeller || null,
          products: effectiveProducts,
          productsCount: effectiveCount,
          hasPassword,
          subscriptionStatus: resolvedSub,
          updatedAt: s.updatedAt || existing?.updatedAt || null,
          _fromShortLink: fromShortLink
        };
        if (existingIdx >= 0) records[existingIdx] = nextRec;
        else records.push(nextRec);
      } else if (existing) {
        existing.registeredPhones = mergedPhones;
        existing.hasPassword = hasPassword;
        if (sTime === eTime && eCount === 0 && sCount > 0 && (!existingIsPrimary || incomingIsPrimary)) {
          existing.products = products;
          existing.productsCount = sCount;
        }
        if (!existing.activeSeller && s.activeSeller) {
          existing.activeSeller = s.activeSeller;
        }
        if ((!existing.paymentSettings || Object.keys(existing.paymentSettings).length === 0) && s.paymentSettings) {
          existing.paymentSettings = s.paymentSettings;
        }
        if (!existing.subscriptionStatus && s.subscriptionStatus) {
          existing.subscriptionStatus = sanitizeSubscriptionStatus(
            s.subscriptionStatus,
            existing.subscriptionStatus,
            normS,
            existing.company?.id || compId,
            existing.company?.createdAt || s.updatedAt
          );
        }
      }
    };

    for (const [k, s] of Object.entries(db)) {
      if (k.startsWith('_') || !s || typeof s !== 'object') continue;
      collectAll(s, k, false);
    }
    if (db['_shortLinks'] && typeof db['_shortLinks'] === 'object') {
      for (const [k, sl] of Object.entries(db['_shortLinks'] as Record<string, any>)) {
        if (!sl || typeof sl !== 'object') continue;
        collectAll(sl, k, true);
      }
    }

    const allStores = records;
    const serverExtendedList: any[] = Array.isArray(db['_extendedTrialClients'])
      ? db['_extendedTrialClients']
      : [];

    if (!rawQ) {
      return res.json({ stores: allStores, extendedClients: serverExtendedList });
    }

    const qDigits = rawQ.replace(/\D/g, '');
    const qFold = foldTextServer(rawQ);
    const qNormSlug = normalizeSlug(rawQ);

    const scored = allStores
      .map(st => {
        let score = 0;
        if (qDigits.length >= 3) {
          for (const ph of st.registeredPhones) {
            const pScore = phoneMatchesQueryServer(ph, qDigits);
            if (pScore > score) score = pScore;
          }
        }
        const candidateNames = [
          st.company?.name,
          st.paymentSettings?.merchantName,
          st.storeName,
          st.company?.ownerName,
          st.activeSeller?.name,
          ...(Array.isArray(st.paymentSettings?.sellers)
            ? st.paymentSettings.sellers.map((sl: any) => sl?.name)
            : [])
        ]
          .map(foldTextServer)
          .filter(Boolean);

        if (qFold.length >= 2) {
          if (candidateNames.some(n => n === qFold) || st.slug === qNormSlug) {
            score = Math.max(score, 95);
          } else if (
            candidateNames.some(n => n.includes(qFold)) ||
            (qNormSlug && st.slug.includes(qNormSlug))
          ) {
            score = Math.max(score, 70);
          }
        }
        return { st, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return new Date(b.st.updatedAt || 0).getTime() - new Date(a.st.updatedAt || 0).getTime();
      })
      .map(item => item.st);

    const matchingExtendedClients = serverExtendedList
      .map((c: any) => ({
        ...c,
        clientName: String(c?.clientName || c?.name || 'Cliente'),
        clientPhone: String(c?.clientPhone || c?.phone || '')
      }))
      .filter((c: any) => {
        if (!c.clientName && !c.clientPhone) return false;
        const phoneMatch = qDigits.length >= 3 && phoneMatchesQueryServer(c.clientPhone, qDigits) > 0;
        const nameMatch = qFold.length >= 2 && foldTextServer(c.clientName).includes(qFold);
        return phoneMatch || nameMatch;
      });

    res.json({ stores: scored, extendedClients: matchingExtendedClients });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API: Sync & retrieve extended trial clients (recognized across devices even after 2 days expire)
app.get('/api/admin/extended-trials', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  try {
    const db = readDb();
    const rawList = Array.isArray(db['_extendedTrialClients']) ? db['_extendedTrialClients'] : [];
    const list = rawList.map((c: any) => ({
      ...c,
      clientName: String(c?.clientName || c?.name || 'Cliente'),
      clientPhone: String(c?.clientPhone || c?.phone || '')
    }));
    res.json({ clients: list });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/extended-trials', (req, res) => {
  try {
    const adminPhone = String(req.body?.adminPhone || '').trim();
    if (!phonesMatchExactServer(adminPhone, '91993192405')) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas a Administradora Márcia Alves (91993192405) pode liberar mais 2 dias grátis.'
      });
    }
    const { clients } = req.body || {};
    if (!Array.isArray(clients)) {
      return res.status(400).json({ error: 'Invalid clients array' });
    }
    const normalizeExtClient = (item: any) => {
      if (!item || typeof item !== 'object') return null;
      const clientName = String(item.clientName || item.name || '').trim();
      const clientPhone = String(item.clientPhone || item.phone || '').trim();
      if (!clientName && !clientPhone) return null;
      return {
        ...item,
        id: item.id || `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        clientName: clientName || 'Cliente',
        clientPhone,
        extendedAt: item.extendedAt || new Date().toISOString(),
        expiresAt: item.expiresAt || new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        daysAdded: typeof item.daysAdded === 'number' ? item.daysAdded : 2,
        status: item.status || 'ACTIVE'
      };
    };

    const normalizedIncoming = clients.map(normalizeExtClient).filter(Boolean);
    const db = readDb();
    const existingRaw: any[] = Array.isArray(db['_extendedTrialClients']) ? db['_extendedTrialClients'] : [];
    const existing = existingRaw.map(normalizeExtClient).filter(Boolean);
    const byKey = new Map<string, any>();

    for (const item of [...normalizedIncoming, ...existing]) {
      const canon = normalizeCanonPhoneServer(item.clientPhone || '');
      const key = canon.length >= 8 ? canon : String(item.id || foldTextServer(item.clientName));
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, item);
      } else {
        const cur = byKey.get(key);
        const curTs = new Date(cur.extendedAt || 0).getTime();
        const itemTs = new Date(item.extendedAt || 0).getTime();
        if (itemTs > curTs) byKey.set(key, item);
      }
    }

    // If caller explicitly deleted an entry (mode: 'replace'), respect exact list
    const finalClients = req.body?.mode === 'replace'
      ? normalizedIncoming
      : Array.from(byKey.values());

    db['_extendedTrialClients'] = finalClients;
    writeDb(db);
    res.json({ ok: true, clients: finalClients });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// API: List all synced stores (for debugging / health check)
app.get('/api/stores', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    const db = readDb();
    const list = Object.keys(db)
      .filter(k => !k.startsWith('_'))
      .map(slug => ({
        slug,
        name: db[slug].company?.name || slug,
        phones: collectStorePhones(db[slug]),
        productsCount: Array.isArray(db[slug].products) ? db[slug].products.length : 0,
        updatedAt: db[slug].updatedAt
      }));
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// In-memory cache of generated short URLs keyed by company slug + phone + catalog signature
const shortUrlCache = new Map<string, string>();

const computeShortHash = (input: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0).toString(36) + '0000').slice(0, 4);
};

const parseCompactProductsParam = (pParam: string): any[] => {
  if (!pParam) return [];
  try {
    return pParam
      .split('*')
      .filter(Boolean)
      .map((itemStr, idx) => {
        const parts = itemStr.split('_');
        const rawName = (parts[0] || '').replace(/\+/g, ' ');
        let name = `Produto ${idx + 1}`;
        try { name = decodeURIComponent(rawName) || name; } catch { name = rawName || name; }
        const salePrice = parseFloat(parts[1]) || 0;
        const currentStock = parseInt(parts[2], 10) || 50;
        const unit = parts[3] || 'UN';
        const rawCat = (parts[4] || 'Outros').replace(/\+/g, ' ');
        let category = 'Outros';
        try { category = decodeURIComponent(rawCat) || 'Outros'; } catch { category = rawCat || 'Outros'; }
        const wholesalePrice = parts[5] ? parseFloat(parts[5]) : undefined;
        const wholesaleMinQty = parts[6] ? parseInt(parts[6], 10) : undefined;
        return {
          id: `p_share_${idx + 1}`,
          name,
          sku: `PROD-${idx + 1}`,
          barcode: '',
          salePrice,
          costPrice: 0,
          currentStock,
          minStock: 2,
          maxStock: 1000,
          unit,
          category,
          itemsPerUnit: 1,
          description: '',
          ...(wholesalePrice ? { wholesalePrice } : {}),
          ...(wholesaleMinQty ? { wholesaleMinQty } : {}),
          updatedAt: new Date().toISOString()
        };
      });
  } catch {
    return [];
  }
};

// API: Resolve clean short-link code (/l/:code) directly into live store, phone, and updated products
app.get('/api/short/:code', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    const rawCode = decodeURIComponent(String(req.params.code || '')).trim();
    const db = readDb();
    const shortLinks = db['_shortLinks'] || {};
    const rawNorm = normalizeSlug(rawCode);
    const shortRec =
      shortLinks[rawCode] ||
      shortLinks[rawCode.toLowerCase()] ||
      shortLinks[rawNorm] ||
      null;

    // Try exact code as store slug BEFORE stripping any trailing hash (protects store names like "loja_da_ana")
    const exactSlug = normalizeSlug(shortRec?.slug || shortRec?.storeName || '');
    const directStoreFromCode = !shortRec ? (db[rawNorm] || db[cleanSlugAlphanumeric(rawCode)] || null) : null;
    const fallbackBase = rawCode.replace(/[_-][a-z0-9]{3,8}$/i, '');
    const targetSlug = exactSlug || directStoreFromCode?.slug || normalizeSlug(fallbackBase || rawCode);
    const cleanTarget = cleanSlugAlphanumeric(targetSlug);

    const byCompId = shortRec?.companyId && db[shortRec.companyId] ? db[shortRec.companyId] : null;
    const liveStore =
      (targetSlug && db[targetSlug]) ||
      (cleanTarget && db[cleanTarget]) ||
      directStoreFromCode ||
      (byCompId && byCompId.slug === targetSlug ? byCompId : null) ||
      (shortRec?.zap && findStoreByPhone(db, shortRec.zap)) ||
      null;

    if (!shortRec && !liveStore) {
      return res.json({
        found: false,
        isPlaceholder: true,
        slug: targetSlug,
        company: { id: `empresa_${targetSlug}`, name: (fallbackBase || rawCode).replace(/[-_]/g, ' ') },
        products: [],
        paymentSettings: {}
      });
    }

    const baseStore = liveStore || {
      slug: targetSlug,
      cleanSlug: cleanTarget,
      company: shortRec?.company || { id: shortRec?.companyId || `empresa_${targetSlug}`, name: shortRec?.storeName || targetSlug },
      paymentSettings: shortRec?.paymentSettings || {},
      products: Array.isArray(shortRec?.products) ? shortRec.products : [],
      activeSeller: shortRec?.activeSeller || null,
      registeredPhones: collectStorePhones(shortRec),
      updatedAt: shortRec?.updatedAt || new Date().toISOString()
    };

    const mergedProducts =
      Array.isArray(liveStore?.products)
        ? liveStore.products
        : (Array.isArray(shortRec?.products) ? shortRec.products : baseStore.products || []);

    const boundZap = String(shortRec?.zap || '').replace(/\D/g, '');
    const patchedSettings = {
      ...(baseStore.paymentSettings || {}),
      ...(boundZap ? { merchantWhatsapp: boundZap } : {}),
      ...(shortRec?.pix ? { pixKey: shortRec.pix } : {}),
      ...(shortRec?.banco ? { receivingBank: shortRec.banco } : {})
    };
    if (Array.isArray(patchedSettings.sellers) && boundZap) {
      patchedSettings.sellers = patchedSettings.sellers.map((s: any, idx: number) =>
        idx === 0 || s.id === patchedSettings.activeSellerId ? { ...s, whatsapp: boundZap } : s
      );
    }

    return res.json(sanitizePublicStore({
      ...baseStore,
      found: true,
      shortCode: rawCode,
      products: mergedProducts,
      paymentSettings: patchedSettings,
      company: {
        ...(baseStore.company || {}),
        ...(boundZap ? { phone: boundZap } : {})
      }
    }));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to resolve short code' });
  }
});

// API: Clean URL shortener — ALWAYS returns a clean URL with ONLY the company name (NEVER exposes ?loja=&nome=&pix=&p= query codes)
app.post('/api/shorten', async (req, res) => {
  try {
    const { url, storeName, company, paymentSettings, activeSeller, products, zap } = req.body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'URL is required' });
    }

    let parsedUrlObj: URL | null = null;
    try {
      parsedUrlObj = new URL(url);
    } catch {}

    let resolvedStoreName = (storeName || company?.name || '').trim();
    if ((!resolvedStoreName || resolvedStoreName.toLowerCase() === 'loja') && parsedUrlObj) {
      resolvedStoreName = (parsedUrlObj.searchParams.get('nome') || parsedUrlObj.searchParams.get('loja') || resolvedStoreName).trim();
      if (!resolvedStoreName || resolvedStoreName.toLowerCase() === 'loja') {
        const parts = parsedUrlObj.pathname.split('/').filter(Boolean);
        if ((parts[0] === 'loja' || parts[0] === 'l') && parts[1]) {
          resolvedStoreName = decodeURIComponent(parts[1]).replace(/[_-][a-z0-9]{3,8}$/i, '');
        }
      }
    }

    const cleanSlug = resolvedStoreName
      ? String(resolvedStoreName)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 24)
      : 'loja';

    const urlSlug = resolvedStoreName
      ? String(resolvedStoreName)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48)
      : 'loja';

    const PUBLIC_DOMAIN_ORIGIN = 'https://www.apvendas1.com.br';
    const host = req.get('host') || 'www.apvendas1.com.br';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    let baseOrigin = `${proto}://${host}`;
    if (parsedUrlObj) {
      baseOrigin = parsedUrlObj.origin;
    }
    if (baseOrigin.includes('ais-dev-') || baseOrigin.includes('ais-pre-')) {
      baseOrigin = PUBLIC_DOMAIN_ORIGIN;
    }

    const resolvedZap = String(
      zap ||
      parsedUrlObj?.searchParams.get('zap') ||
      activeSeller?.whatsapp ||
      paymentSettings?.merchantWhatsapp ||
      company?.phone ||
      ''
    ).replace(/\D/g, '');
    const resolvedCompanyId = String(parsedUrlObj?.searchParams.get('empresa') || company?.id || '').trim();
    const resolvedPix = String(parsedUrlObj?.searchParams.get('pix') || activeSeller?.pixKey || paymentSettings?.pixKey || '').trim();
    const resolvedBanco = String(parsedUrlObj?.searchParams.get('banco') || activeSeller?.receivingBank || paymentSettings?.receivingBank || '').trim();
    const compactProducts = parsedUrlObj?.searchParams.get('p')
      ? parseCompactProductsParam(parsedUrlObj.searchParams.get('p') || '')
      : [];
    const resolvedProducts = Array.isArray(products) && products.length > 0 ? products : compactProducts;

    const hashSeed = `${baseOrigin}|${urlSlug}|${resolvedZap}|${resolvedPix}|${resolvedProducts.map((p: any) => `${p.name}:${p.salePrice}:${p.currentStock}`).join(',')}`;
    const urlHash = computeShortHash(hashSeed || url);
    const shortCode = `${cleanSlug || 'loja'}_${urlHash}`;
    const cleanSelfShortUrl = `${baseOrigin}/l/${encodeURIComponent(shortCode)}`;

    // Persist short link record + store catalog cleanly in stores_db.json so BOTH /l/:code and /loja/:slug ALWAYS hydrate live data with zero query params
    const db = readDb();
    if (!db['_shortLinks'] || typeof db['_shortLinks'] !== 'object') {
      db['_shortLinks'] = {};
    }
    const shortPhones = collectStorePhones({ company, paymentSettings, activeSeller, zap: resolvedZap });
    let effectiveUrlSlug = urlSlug;
    let effectiveCompanyId = resolvedCompanyId;
    if (
      (!effectiveCompanyId || effectiveCompanyId === 'empresa_principal') &&
      !isPlaceholderSlug(effectiveUrlSlug) &&
      effectiveUrlSlug !== 'maquiagemtop'
    ) {
      const nonAdminPhone = shortPhones.find((p) => !p.endsWith('993192405'));
      if (nonAdminPhone) {
        effectiveCompanyId = `empresa_${effectiveUrlSlug.replace(/-/g, '_')}_${nonAdminPhone.slice(-4)}`;
      }
    }
    const hasSpecificResolvedId = Boolean(effectiveCompanyId && !isPlaceholderSlug(effectiveCompanyId));
    const byCompId = hasSpecificResolvedId && db[effectiveCompanyId] ? db[effectiveCompanyId] : null;
    const candidateAtSlug = (!isPlaceholderSlug(urlSlug) && ((urlSlug && db[urlSlug]) || (cleanSlug && db[cleanSlugAlphanumeric(urlSlug)]))) || null;
    if (
      candidateAtSlug &&
      !sameTenantRecordServer(candidateAtSlug, effectiveCompanyId, urlSlug, shortPhones)
    ) {
      if (byCompId?.slug && (!db[byCompId.slug] || sameTenantRecordServer(db[byCompId.slug], effectiveCompanyId, byCompId.slug, shortPhones))) {
        effectiveUrlSlug = byCompId.slug;
      } else {
        const phoneTail = shortPhones.find((p) => p.length >= 4)?.slice(-4) || '';
        const idTail = phoneTail || effectiveCompanyId.replace(/[^a-z0-9]/gi, '').slice(-4) || urlHash;
        effectiveUrlSlug = `${urlSlug}-${idTail}`;
      }
    }

    const rawCandidateStore =
      (!isPlaceholderSlug(effectiveUrlSlug) && db[effectiveUrlSlug]) ||
      (byCompId && byCompId.slug === effectiveUrlSlug ? byCompId : null) ||
      null;
    const existingStore =
      rawCandidateStore && sameTenantRecordServer(rawCandidateStore, effectiveCompanyId, effectiveUrlSlug, shortPhones)
        ? rawCandidateStore
        : null;
    const finalRecordProducts = resolvedProducts.length > 0
      ? resolvedProducts
      : (Array.isArray(existingStore?.products) ? existingStore.products : []);

    const recordCompany = company
      ? { ...company, ...(effectiveCompanyId ? { id: effectiveCompanyId } : {}) }
      : (existingStore?.company || { id: effectiveCompanyId || `empresa_${effectiveUrlSlug}`, name: resolvedStoreName || effectiveUrlSlug, phone: resolvedZap });
    const recordSettings = paymentSettings || existingStore?.paymentSettings || { merchantWhatsapp: resolvedZap, pixKey: resolvedPix, receivingBank: resolvedBanco };
    const recordSeller = activeSeller || existingStore?.activeSeller || null;
    const nowIso = new Date().toISOString();

    const resolvedSubStatus = sanitizeSubscriptionStatus(
      req.body?.subscriptionStatus,
      existingStore?.subscriptionStatus,
      effectiveUrlSlug || 'loja',
      effectiveCompanyId || existingStore?.company?.id || '',
      recordCompany?.createdAt || existingStore?.company?.createdAt
    );

    db['_shortLinks'][shortCode] = {
      code: shortCode,
      slug: effectiveUrlSlug || 'loja',
      storeName: resolvedStoreName || effectiveUrlSlug || 'Loja',
      companyId: effectiveCompanyId || existingStore?.company?.id || '',
      zap: resolvedZap,
      pix: resolvedPix,
      banco: resolvedBanco,
      company: recordCompany,
      paymentSettings: recordSettings,
      activeSeller: recordSeller,
      products: finalRecordProducts,
      subscriptionStatus: resolvedSubStatus,
      updatedAt: nowIso
    };

    // ALSO keep db[effectiveUrlSlug] up to date without ever clobbering accessPassword, previousSlugs, or another tenant
    if (effectiveUrlSlug && !isPlaceholderSlug(effectiveUrlSlug) && (finalRecordProducts.length > 0 || !existingStore)) {
      const candidateForSlug = db[effectiveUrlSlug];
      const slugFreeOrOwned =
        !candidateForSlug ||
        sameTenantRecordServer(candidateForSlug, effectiveCompanyId, effectiveUrlSlug, shortPhones);
      if (slugFreeOrOwned) {
        const effectiveClean = cleanSlugAlphanumeric(effectiveUrlSlug);
        const storeDraft = {
          slug: effectiveUrlSlug,
          cleanSlug: effectiveClean,
          previousSlugs: Array.isArray(existingStore?.previousSlugs) ? existingStore.previousSlugs : [],
          company: { ...recordCompany, slug: effectiveUrlSlug },
          paymentSettings: recordSettings,
          products: finalRecordProducts,
          activeSeller: recordSeller,
          registeredPhones: Array.isArray(existingStore?.registeredPhones) ? existingStore.registeredPhones : [],
          subscriptionStatus: resolvedSubStatus,
          ...(existingStore?.accessPassword ? { accessPassword: existingStore.accessPassword } : {}),
          ...(existingStore?.isExplicitActive ? { isExplicitActive: true } : {}),
          updatedAt: nowIso
        };
        const mergedPhones = collectStorePhones(storeDraft);
        const upsertedStore = { ...storeDraft, registeredPhones: mergedPhones };
        db[effectiveUrlSlug] = upsertedStore;
        if (upsertedStore.cleanSlug && upsertedStore.cleanSlug !== effectiveUrlSlug && !isPlaceholderSlug(upsertedStore.cleanSlug)) {
          db[upsertedStore.cleanSlug] = upsertedStore;
        }
        if (hasSpecificResolvedId && (!db[effectiveCompanyId] || sameTenantRecordServer(db[effectiveCompanyId], effectiveCompanyId, effectiveUrlSlug, mergedPhones))) {
          db[effectiveCompanyId] = upsertedStore;
        }
        if (!db['_phoneIndex'] || typeof db['_phoneIndex'] !== 'object') {
          db['_phoneIndex'] = {};
        }
        for (const phoneNum of mergedPhones) {
          for (const variant of normalizePhoneVariants(phoneNum)) {
            if (!db['_phoneIndex'][variant] || existingStore?.slug === effectiveUrlSlug) {
              db['_phoneIndex'][variant] = effectiveUrlSlug;
            }
          }
        }
      }
    }

    // Ensure _phoneIndex knows this registered mobile number if not yet indexed
    if (resolvedZap.length >= 8 && effectiveUrlSlug && !isPlaceholderSlug(effectiveUrlSlug)) {
      if (!db['_phoneIndex'] || typeof db['_phoneIndex'] !== 'object') {
        db['_phoneIndex'] = {};
      }
      for (const variant of normalizePhoneVariants(resolvedZap)) {
        if (!db['_phoneIndex'][variant] || existingStore?.slug === effectiveUrlSlug) {
          db['_phoneIndex'][variant] = effectiveUrlSlug;
        }
      }
    }
    writeDb(db);

    const cacheKey = `${shortCode}|${cleanSelfShortUrl}`;
    const cached = shortUrlCache.get(cacheKey);
    if (cached) {
      return res.json({ shortUrl: cached, cleanSelfShortUrl, shortCode });
    }

    const isLocalOrigin = baseOrigin.includes('localhost') || baseOrigin.includes('127.0.0.1');

    // Build full snapshot target URL on public domain so external opens via is.gd never hit Cookie check AND always deliver products + phone
    const buildPublicSnapshotUrl = () => {
      const targetUrl = new URL(`/loja/${encodeURIComponent(effectiveUrlSlug || 'loja')}`, baseOrigin);
      if (parsedUrlObj && parsedUrlObj.searchParams.get('p')) {
        parsedUrlObj.searchParams.forEach((v, k) => targetUrl.searchParams.set(k, v));
        return targetUrl.toString();
      }
      targetUrl.searchParams.set('loja', effectiveUrlSlug || 'loja');
      targetUrl.searchParams.set('nome', resolvedStoreName || effectiveUrlSlug || 'Loja');
      targetUrl.searchParams.set('tab', 'client-store');
      if (resolvedCompanyId) targetUrl.searchParams.set('empresa', resolvedCompanyId);
      if (resolvedZap) targetUrl.searchParams.set('zap', resolvedZap);
      if (resolvedPix) targetUrl.searchParams.set('pix', resolvedPix);
      if (resolvedBanco) targetUrl.searchParams.set('banco', resolvedBanco);
      if (finalRecordProducts.length > 0) {
        const compactItems: string[] = [];
        for (const p of finalRecordProducts.slice(0, 60)) {
          const safeName = (p.name || 'Produto').replace(/[_*~|]/g, ' ').trim().slice(0, 32);
          const safeCat = (p.category || 'Outros').replace(/[_*~|]/g, ' ').trim().slice(0, 20);
          const price = Number(p.salePrice) || 0;
          const stock = Number(p.currentStock) || 0;
          const unit = (p.unit || 'UN').replace(/[_*~|]/g, '').trim().slice(0, 6);
          const wp = p.wholesalePrice ? Number(p.wholesalePrice) : '';
          const wq = p.wholesaleMinQty ? Number(p.wholesaleMinQty) : '';
          const entry = (wp && wq)
            ? `${safeName}_${price}_${stock}_${unit}_${safeCat}_${wp}_${wq}`
            : `${safeName}_${price}_${stock}_${unit}_${safeCat}`;
          if (encodeURIComponent([...compactItems, entry].join('*')).length > 3000) break;
          compactItems.push(entry);
        }
        if (compactItems.length > 0) {
          targetUrl.searchParams.set('p', compactItems.join('*'));
        }
      }
      return targetUrl.toString();
    };

    const isGdTargetUrl = buildPublicSnapshotUrl();

    // Create company-named is.gd link pointing to public domain snapshot URL (never ais-pre- Cookie check, zero query codes visible in shared link!)
    if (!isLocalOrigin && cleanSlug && cleanSlug !== 'loja') {
      const rand2 = Math.floor(10 + Math.random() * 89).toString();
      const rand4 = Math.random().toString(36).slice(2, 6);
      const rand5 = Math.random().toString(36).slice(2, 7);
      const basePrefix = cleanSlug.slice(0, 22) || 'loja';
      const candidateParams = [
        shortCode,
        `${basePrefix}_${urlHash}${rand2}`,
        `${basePrefix}_${rand4}`,
        `${basePrefix}_${rand5}`
      ].filter((slug, idx, arr) => slug.length >= 5 && slug.length <= 30 && arr.indexOf(slug) === idx);

      const expectedCheck = cleanSlug.slice(0, 20);
      for (const customParam of candidateParams) {
        try {
          const resp = await fetch('https://is.gd/create.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              format: 'simple',
              shorturl: customParam,
              url: isGdTargetUrl
            }).toString(),
            signal: AbortSignal.timeout(2500)
          });
          if (resp.ok) {
            const text = (await resp.text()).trim();
            if (
              (text.startsWith('http://') || text.startsWith('https://')) &&
              !text.includes('Error') &&
              text.toLowerCase().includes(expectedCheck)
            ) {
              shortUrlCache.set(cacheKey, text);
              return res.json({ shortUrl: text, cleanSelfShortUrl, shortCode });
            }
          } else if (resp.status === 406 || resp.status === 400) {
            try {
              const checkRes = await fetch(`https://is.gd/${customParam}`, {
                method: 'HEAD',
                redirect: 'manual',
                signal: AbortSignal.timeout(1500)
              });
              const loc = checkRes.headers.get('location') || '';
              if (loc === isGdTargetUrl && !loc.includes('ais-pre-') && !loc.includes('ais-dev-')) {
                const reusable = `https://is.gd/${customParam}`;
                shortUrlCache.set(cacheKey, reusable);
                return res.json({ shortUrl: reusable, cleanSelfShortUrl, shortCode });
              }
            } catch {}
          }
        } catch {}
      }
    }

    // Fallback: ALWAYS return ultra-clean URL without ais-pre- or raw query codes
    return res.json({ shortUrl: cleanSelfShortUrl, cleanSelfShortUrl, shortCode });
  } catch (err: any) {
    console.error('[ShortenAPI] Error:', err);
    res.status(500).json({ error: err.message || 'Shorten failed' });
  }
});

// API: System Version Check (Guarantees installed apps detect updates on startup)
app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({
    version: SERVER_APP_VERSION,
    versionName: `v${SERVER_APP_VERSION}.0`,
    buildDate: new Date().toISOString(),
    features: [
      'Correção de estabilidade ao entrar na Área Restrita da Empresa, impedindo recarregamentos e retornos automáticos para a loja do cliente (v88)',
      'Sincronização automática em nuvem (Firebase Firestore) para cadastros feitos via Instagram, apvendas1.com.br e todos os celulares, com busca em tempo real na Área Restrita (v87)',
      'Sincronização automática multi-empresa em segundo plano reforçada com retentativa e verificação estrita de salvamento no servidor (v86)',
      'Área Restrita corrigida para descobrir e sincronizar TODAS as empresas e números locais/servidor, inclusive clientes não pagos após 2 dias de teste (v85)'
    ]
  });
});

// Helper to escape HTML safely
const escapeHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

// Keep manifest short_name <= 12 chars without cutting awkwardly
const makeShortName12 = (raw: string): string => {
  const cleaned = String(raw || 'appvendas').trim();
  if (!cleaned) return 'appvendas';
  return cleaned.slice(0, 12).trim() || 'appvendas';
};

// Resolve seller/channel from store using opaque channelKey (sellerId or canal_N — never phone digits)
const resolveChannelFromStore = (store: any, canalParam: string) => {
  if (!canalParam) return null;
  const sellers = Array.isArray(store?.paymentSettings?.sellers) ? store.paymentSettings.sellers : [];
  const byId = sellers.find((s: any) => s?.id === canalParam);
  if (byId) return byId;
  const m = canalParam.match(/^canal_(\d+)$/i);
  if (m) {
    const idx = parseInt(m[1], 10) - 1;
    if (sellers[idx]) return sellers[idx];
  }
  return null;
};

// Dynamic Web App Manifest per company & linked channel (ZERO exposed phone digits!)
app.get(['/manifest.webmanifest', '/manifest.json'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');

  try {
    const db = readDb();
    const shortLinks = db['_shortLinks'] || {};

    let qSlug = typeof req.query.slug === 'string' ? req.query.slug.trim() : '';
    let qNome = typeof req.query.nome === 'string' ? req.query.nome.trim() : '';
    let qLoja = typeof req.query.loja === 'string' ? req.query.loja.trim() : '';
    let qCanal = typeof req.query.canal === 'string' ? req.query.canal.trim() : '';
    let qEmpresa = typeof req.query.empresa === 'string' ? req.query.empresa.trim() : '';
    let refererShortCode = '';

    // Inspect Referer when manifest is requested without explicit query params (e.g. cold open on /loja/:slug or /l/:code)
    const referer = req.get('referer');
    if (referer && !qSlug && !qLoja && !qNome) {
      try {
        const refUrl = new URL(referer);
        const parts = refUrl.pathname.split('/').filter(Boolean);
        if (parts[0] === 'loja' && parts[1]) {
          qSlug = decodeURIComponent(parts[1]);
        } else if (parts[0] === 'l' && parts[1]) {
          refererShortCode = decodeURIComponent(parts[1]);
        }
        qLoja = qLoja || (refUrl.searchParams.get('loja') || '').trim();
        qNome = qNome || (refUrl.searchParams.get('nome') || '').trim();
        qCanal = qCanal || (refUrl.searchParams.get('canal') || '').trim();
        qEmpresa = qEmpresa || (refUrl.searchParams.get('empresa') || '').trim();
      } catch {}
    }

    const shortRec = refererShortCode
      ? (shortLinks[refererShortCode] || shortLinks[refererShortCode.toLowerCase()] || shortLinks[normalizeSlug(refererShortCode)] || null)
      : null;

    const rawLookup = shortRec?.slug || shortRec?.storeName || qSlug || qLoja || qNome || '';
    const normSlug = normalizeSlug(rawLookup);
    const cleanSlug = cleanSlugAlphanumeric(rawLookup);
    const byCompId = (qEmpresa && !isPlaceholderSlug(qEmpresa) && db[qEmpresa]) ? db[qEmpresa] : (shortRec?.companyId && !isPlaceholderSlug(shortRec.companyId) && db[shortRec.companyId] ? db[shortRec.companyId] : null);
    const dbStore =
      (!isPlaceholderSlug(normSlug) && db[normSlug]) ||
      (!isPlaceholderSlug(cleanSlug) && db[cleanSlug]) ||
      (byCompId && (!normSlug || byCompId.slug === normSlug) ? byCompId : null) ||
      null;

    const isCompanySpecific = Boolean(normSlug && !isPlaceholderSlug(normSlug));

    const displayName = (
      qNome ||
      dbStore?.company?.name ||
      shortRec?.storeName ||
      (qSlug ? qSlug.replace(/[-_]+/g, ' ') : '') ||
      (qLoja ? qLoja.replace(/[-_]+/g, ' ') : '')
    ).trim();

    if (!isCompanySpecific || !displayName) {
      return res.json({
        id: '/',
        name: 'appvendas - PDV e Estoque',
        short_name: 'appvendas',
        description: 'Sistema completo de controle de estoque, vendas PDV e catálogo WhatsApp.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#4f46e5',
        background_color: '#0f172a',
        categories: ['business', 'productivity', 'shopping'],
        prefer_related_applications: false,
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      });
    }

    const storeSlug = normalizeSlug(dbStore?.slug || normSlug) || 'loja';
    const matchedSeller = resolveChannelFromStore(dbStore || shortRec, qCanal);
    const channelLabel = matchedSeller?.name && matchedSeller.name !== 'Atendente' ? String(matchedSeller.name).trim() : '';

    const baseStartPath = refererShortCode
      ? `/l/${encodeURIComponent(refererShortCode)}`
      : `/loja/${encodeURIComponent(storeSlug)}`;
    const startUrl = qCanal
      ? `${baseStartPath}?canal=${encodeURIComponent(qCanal)}`
      : baseStartPath;

    const appName = channelLabel
      ? `${displayName} • ${channelLabel}`
      : `${displayName} - Catálogo Oficial`;

    return res.json({
      id: startUrl,
      name: appName,
      short_name: makeShortName12(displayName),
      description: `Catálogo digital e pedidos da loja ${displayName}.`,
      lang: 'pt-BR',
      dir: 'ltr',
      start_url: startUrl,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      theme_color: '#059669',
      background_color: '#0f172a',
      categories: ['shopping', 'business'],
      prefer_related_applications: false,
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    });
  } catch {
    return res.json({
      id: '/',
      name: 'appvendas - PDV e Estoque',
      short_name: 'appvendas',
      description: 'Sistema completo de controle de estoque, vendas PDV e catálogo WhatsApp.',
      lang: 'pt-BR',
      dir: 'ltr',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      theme_color: '#4f46e5',
      background_color: '#0f172a',
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    });
  }
});

const injectStoreMeta = (html: string, req: express.Request): string => {
  try {
    const paramSlug = typeof req.params?.slug === 'string' ? decodeURIComponent(req.params.slug) : '';
    const isShortPath = req.path.toLowerCase().startsWith('/l/');
    const rawLoja = typeof req.query.loja === 'string' ? req.query.loja : paramSlug;
    const rawNome = typeof req.query.nome === 'string' ? req.query.nome : '';
    const rawEmpresa = typeof req.query.empresa === 'string' ? req.query.empresa.trim() : '';
    const rawCanal = typeof req.query.canal === 'string' ? req.query.canal.trim() : '';
    if (!rawLoja && !rawNome) return html;
    if (isPlaceholderSlug(rawLoja) && (!rawNome || isPlaceholderSlug(rawNome))) return html;

    const db = readDb();
    const shortLinks = db['_shortLinks'] || {};
    const shortRec = (paramSlug && (shortLinks[paramSlug] || shortLinks[paramSlug.toLowerCase()] || shortLinks[normalizeSlug(paramSlug)])) || null;

    const rawLojaNorm = normalizeSlug(rawLoja);
    const rawLojaClean = cleanSlugAlphanumeric(rawLoja);
    const exactMatchBeforeStrip = (!shortRec && rawLoja && !isPlaceholderSlug(rawLojaNorm)) ? (db[rawLojaNorm] || db[rawLojaClean] || null) : null;
    const strippedFromCode = (isShortPath && !exactMatchBeforeStrip && rawLoja) ? rawLoja.replace(/[_-][a-z0-9]{3,8}$/i, '') : rawLoja;
    const lookupKey = shortRec?.slug || shortRec?.storeName || rawNome || exactMatchBeforeStrip?.slug || strippedFromCode || rawLoja;
    const slug = normalizeSlug(lookupKey);
    const clean = cleanSlugAlphanumeric(lookupKey);
    if (isPlaceholderSlug(slug) && (!rawEmpresa || isPlaceholderSlug(rawEmpresa))) return html;
    const byCompId = (rawEmpresa && !isPlaceholderSlug(rawEmpresa) && db[rawEmpresa])
      ? db[rawEmpresa]
      : (shortRec?.companyId && !isPlaceholderSlug(shortRec.companyId) && db[shortRec.companyId] ? db[shortRec.companyId] : null);
    const dbStore =
      (!isPlaceholderSlug(slug) && db[slug]) ||
      (!isPlaceholderSlug(clean) && db[clean]) ||
      (!isPlaceholderSlug(lookupKey) && db[lookupKey]) ||
      exactMatchBeforeStrip ||
      (byCompId && byCompId.slug === slug ? byCompId : null) ||
      (shortRec?.zap && findStoreByPhone(db, shortRec.zap)) ||
      null;

    const displayName = (rawNome || dbStore?.company?.name || shortRec?.storeName || strippedFromCode || rawLoja).replace(/[-_]+/g, ' ').trim();
    if (!displayName) return html;

    const resolvedProducts =
      Array.isArray(dbStore?.products) && dbStore.products.length > 0
        ? dbStore.products
        : (Array.isArray(shortRec?.products) ? shortRec.products : []);

    const matchedSeller = resolveChannelFromStore(dbStore || shortRec, rawCanal);
    const effectiveSlug = dbStore?.slug || slug || 'loja';
    const manifestHref = `/manifest.webmanifest?slug=${encodeURIComponent(effectiveSlug)}&nome=${encodeURIComponent(displayName)}${rawCanal ? `&canal=${encodeURIComponent(rawCanal)}` : ''}`;

    const titleText = `${displayName} - Catálogo Oficial & Pedidos`;
    const descText = `Confira o catálogo digital atualizado da ${displayName} e faça seus pedidos direto pelo WhatsApp!`;

    let updatedHtml = html
      .replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeHtml(titleText)}</title>`)
      .replace(/<meta[^>]+name=["']description["'][^>]*>/i, `<meta name="description" content="${escapeHtml(descText)}" />`)
      .replace(/<meta[^>]+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${escapeHtml(titleText)}" />`)
      .replace(/<meta[^>]+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${escapeHtml(descText)}" />`)
      .replace(/<meta[^>]+name=["']apple-mobile-web-app-title["'][^>]*>/i, `<meta name="apple-mobile-web-app-title" content="${escapeHtml(makeShortName12(displayName))}" />`)
      .replace(/<link[^>]+rel=["']manifest["'][^>]*>/i, `<link rel="manifest" href="${manifestHref}" />`);

    // Inject synchronous hydration payload so cold opens on /l/:code or /loja/:slug load company + channel + products immediately
    if (shortRec || dbStore) {
      const boundZap = String(matchedSeller?.whatsapp || shortRec?.zap || '').replace(/\D/g, '');
      const baseCompany = dbStore?.company || shortRec?.company || { id: `empresa_${effectiveSlug}`, name: displayName, slug: effectiveSlug };
      const baseSettings = {
        ...(dbStore?.paymentSettings || shortRec?.paymentSettings || {}),
        ...(matchedSeller?.id ? { activeSellerId: matchedSeller.id } : {}),
        ...(boundZap ? { merchantWhatsapp: boundZap } : {}),
        ...(matchedSeller?.pixKey ? { pixKey: matchedSeller.pixKey } : (shortRec?.pix ? { pixKey: shortRec.pix } : {})),
        ...(matchedSeller?.receivingBank ? { receivingBank: matchedSeller.receivingBank } : (shortRec?.banco ? { receivingBank: shortRec.banco } : {}))
      };
      const initialPayload = {
        slug: effectiveSlug,
        company: {
          ...baseCompany,
          name: displayName,
          ...(boundZap ? { phone: boundZap } : {})
        },
        paymentSettings: baseSettings,
        products: resolvedProducts,
        hasPassword: Boolean(dbStore?.accessPassword && String(dbStore.accessPassword).trim().length >= 4),
        zap: boundZap,
        canal: rawCanal || undefined
      };
      const safeJson = JSON.stringify(initialPayload).replace(/</g, '\\u003c');
      updatedHtml = updatedHtml.replace(
        '</head>',
        `<script>window.__INITIAL_SHORT_LINK_DATA__=${safeJson};</script>\n</head>`
      );
    }

    return updatedHtml;
  } catch {
    return html;
  }
};

// Vite Middleware (Dev) or Static Assets (Prod)
// Bind HTTP port 3000 immediately so readiness checks succeed right away while Vite initializes in background.
let vitePromise: Promise<Awaited<ReturnType<typeof createViteServer>>> | null = null;

if (!isProduction) {
  app.get(['/', '/loja/:slug', '/l/:slug'], async (req, res, next) => {
    try {
      const vite = await vitePromise!;
      const indexPath = path.join(process.cwd(), 'index.html');
      const template = fs.readFileSync(indexPath, 'utf-8');
      const transformed = await vite.transformIndexHtml(req.originalUrl, template);
      const html = injectStoreMeta(transformed, req);
      res.status(200).set({
        'Content-Type': 'text/html',
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
      }).end(html);
    } catch (e) {
      next(e);
    }
  });
  app.use(async (req, res, next) => {
    try {
      const vite = await vitePromise!;
      vite.middlewares(req, res, next);
    } catch (e) {
      next(e);
    }
  });
} else {
  const distPath = path.join(process.cwd(), 'dist');
  app.use(express.static(distPath, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      }
    }
  }));
  app.get(['/', '/loja/:slug', '/l/:slug', '*'], (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    try {
      const rawHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf-8');
      res.status(200).type('text/html').send(injectStoreMeta(rawHtml, req));
    } catch {
      res.sendFile(path.join(distPath, 'index.html'));
    }
  });
}

const httpServer = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Full-Stack App] Running on http://0.0.0.0:${PORT}`);
});

httpServer.on('error', (err) => {
  console.error('[Full-Stack App] Server listen error:', err);
});

if (!isProduction) {
  vitePromise = createViteServer({
    server: {
      middlewareMode: true,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer }
    },
    appType: 'spa',
  }).catch((err) => {
    console.error('[Vite] Failed to initialize dev middleware:', err);
    throw err;
  });
}
