import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthenticatedAdmin,
  OperationType
} from '../firebase';
import {
  CompanyAccount,
  ExtendedTrialClient,
  PaymentSettings,
  Product,
  SellerProfile
} from '../types';
import {
  areSameCompanyStoreRecords,
  collectCompanyPhones,
  isForeignSeedProductItem,
  isPlaceholderStoreTokenShared,
  isRootMaquiagemTopSlug,
  mergeStoreRecordsPreferRichProducts,
  normalizePhoneDigits,
  normalizeStoreSlugShared,
  phonesMatch,
  StoreSubscriptionSnapshot,
  stripForeignSeedProducts
} from '../utils/shareHelper';

const DEVICE_OWNER_TOKEN_KEY = 'appvendas_device_owner_token_v1';

export function getOrCreateDeviceOwnerToken(): string {
  try {
    const existing = localStorage.getItem(DEVICE_OWNER_TOKEN_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,128}$/.test(existing)) {
      return existing;
    }
    const rand =
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64);
    const token = rand.length >= 16 ? rand : `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    localStorage.setItem(DEVICE_OWNER_TOKEN_KEY, token);
    return token;
  } catch {
    return `tok_fallback_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function sanitizeId(raw: string, fallback: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return clean || fallback;
}

function sanitizeSlug(raw: string): string {
  const clean = normalizeStoreSlugShared(raw)
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return clean || 'loja';
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof (val as any)?.toDate === 'function') {
    try {
      return (val as any).toDate().toISOString();
    } catch {
      return null;
    }
  }
  if (typeof val === 'string') return val;
  return null;
}

function sanitizeSellerForFirestore(s: SellerProfile): Record<string, any> {
  return {
    id: String(s.id || 'vendedor_principal').slice(0, 80),
    name: String(s.name || 'Atendente').slice(0, 100),
    whatsapp: String(s.whatsapp || '').slice(0, 30),
    pixKey: String(s.pixKey || '').slice(0, 120),
    pixKeyType: String(s.pixKeyType || 'PHONE').slice(0, 20),
    merchantName: String(s.merchantName || '').slice(0, 120),
    merchantCity: String(s.merchantCity || 'Barcarena PA').slice(0, 60),
    receivingBank: String(s.receivingBank || 'NUBANK').slice(0, 40),
    isDefault: Boolean(s.isDefault)
  };
}

function sanitizeProductsForFirestore(products: Product[], maxImageLen = 4096): Record<string, any>[] {
  const sliced = (Array.isArray(products) ? products : []).slice(0, 300);
  const mapped = sliced.map((p) => {
    const rawImg = typeof p.imageUrl === 'string' ? p.imageUrl : '';
    const safeImg =
      rawImg && (rawImg.startsWith('http') || rawImg.length <= maxImageLen)
        ? rawImg.slice(0, maxImageLen)
        : '';
    return {
      id: String(p.id || '').slice(0, 80),
      name: String(p.name || 'Produto').slice(0, 140),
      sku: String(p.sku || '').slice(0, 60),
      barcode: String(p.barcode || '').slice(0, 60),
      category: String(p.category || 'Outros').slice(0, 60),
      unit: String(p.unit || 'UN').slice(0, 20),
      itemsPerUnit: Number(p.itemsPerUnit) || 1,
      costPrice: Number(p.costPrice) || 0,
      salePrice: Number(p.salePrice) || 0,
      ...(p.wholesalePrice !== undefined ? { wholesalePrice: Number(p.wholesalePrice) || 0 } : {}),
      ...(p.wholesaleMinQty !== undefined ? { wholesaleMinQty: Number(p.wholesaleMinQty) || 5 } : {}),
      currentStock: Number(p.currentStock) || 0,
      minStock: Number(p.minStock) || 0,
      maxStock: Number(p.maxStock) || 300,
      location: String(p.location || '').slice(0, 80),
      ...(p.supplierName ? { supplierName: String(p.supplierName).slice(0, 100) } : {}),
      ...(p.description ? { description: String(p.description).slice(0, 300) } : {}),
      ...(safeImg ? { imageUrl: safeImg } : {}),
      updatedAt: String(p.updatedAt || new Date().toISOString()).slice(0, 40)
    };
  });

  // Guard Firestore 1MB document ceiling: strip inline base64 images if total payload approaches 750KB
  try {
    if (JSON.stringify(mapped).length > 750_000) {
      return mapped.map(({ imageUrl, ...rest }) => ({
        ...rest,
        ...(typeof imageUrl === 'string' && imageUrl.startsWith('http') ? { imageUrl } : {})
      }));
    }
  } catch {}
  return mapped;
}

function sanitizeSubscriptionForFirestore(
  sub?: StoreSubscriptionSnapshot | null,
  fallbackStart?: string
): Record<string, any> {
  const durationRaw =
    typeof sub?.trialDurationDays === 'number' && Number.isFinite(sub.trialDurationDays)
      ? Math.round(sub.trialDurationDays)
      : 2;
  const trialDurationDays = Math.max(0, Math.min(3650, durationRaw));
  return {
    isSubscribed: Boolean(sub?.isSubscribed),
    trialStartDate: String(sub?.trialStartDate || fallbackStart || new Date().toISOString()).slice(0, 50),
    trialDurationDays,
    ...(sub?.subscriptionExpiresAt
      ? { subscriptionExpiresAt: String(sub.subscriptionExpiresAt).slice(0, 50) }
      : {}),
    ...(sub?.planName ? { planName: String(sub.planName).slice(0, 120) } : {}),
    ...(sub?.activatedAt ? { activatedAt: String(sub.activatedAt).slice(0, 50) } : {}),
    ...(sub?.lastPaymentRef ? { lastPaymentRef: String(sub.lastPaymentRef).slice(0, 120) } : {}),
    ...(sub?.isTestBlockMode !== undefined ? { isTestBlockMode: Boolean(sub.isTestBlockMode) } : {})
  };
}

function isFirestoreCode(err: unknown, targetCode: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as any).code;
  if (code === targetCode) return true;
  const msg = String((err as any).message || '');
  return msg.includes(targetCode) || (targetCode === 'not-found' && msg.includes('No document to update'));
}

export interface SyncFirestoreOptions {
  subscriptionStatus?: StoreSubscriptionSnapshot;
  hasPassword?: boolean;
  forceClear?: boolean;
  isNewRegistration?: boolean;
  onlyIfMissing?: boolean;
}

const CREATED_STORES_MARKER_KEY = 'appvendas_fs_created_stores_v1';

function hasMarkedStoreCreated(storeId: string): boolean {
  try {
    const raw = localStorage.getItem(CREATED_STORES_MARKER_KEY);
    if (!raw) return false;
    const arr = JSON.parse(raw);
    return Array.isArray(arr) && arr.includes(storeId);
  } catch {
    return false;
  }
}

function markStoreCreated(storeId: string): void {
  try {
    const raw = localStorage.getItem(CREATED_STORES_MARKER_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    const list: string[] = Array.isArray(arr) ? arr : [];
    if (!list.includes(storeId)) {
      const next = [storeId, ...list].slice(0, 60);
      localStorage.setItem(CREATED_STORES_MARKER_KEY, JSON.stringify(next));
    }
  } catch {}
}

export async function syncStoreToFirestore(
  company: CompanyAccount,
  paymentSettings?: Partial<PaymentSettings>,
  activeSeller?: SellerProfile,
  products?: Product[],
  opts?: SyncFirestoreOptions
): Promise<{ ok: boolean; storeId: string; publicSlug: string }> {
  const ownerToken = getOrCreateDeviceOwnerToken();
  const rawName = String(company?.name || paymentSettings?.merchantName || 'Minha Loja').trim().slice(0, 120) || 'Minha Loja';
  const baseSlug = sanitizeSlug(company?.slug || rawName);
  const rawId = String(company?.id || '').trim();
  const phoneEntries = collectCompanyPhones(company, paymentSettings, activeSeller);
  const registeredPhones = phoneEntries
    .map((p) => p.phone)
    .filter((p) => p.length >= 8 && p.length <= 30)
    .slice(0, 20);
  const primaryPhone = String(
    company?.phone || paymentSettings?.merchantWhatsapp || activeSeller?.whatsapp || registeredPhones[0] || ''
  ).slice(0, 30);
  const phoneTail = registeredPhones[0] ? registeredPhones[0].slice(-4) : '';
  const deviceOwnedStoreId = sanitizeId(
    phoneTail ? `store_${baseSlug}_${phoneTail}_${ownerToken.slice(0, 6)}` : `store_${baseSlug}_${ownerToken.slice(0, 8)}`,
    `store_${ownerToken.slice(0, 12)}`
  );
  const isDefaultNonAdmin =
    (!rawId || rawId === 'empresa_principal') && !isRootMaquiagemTopSlug(baseSlug);
  const requestedStoreId = isDefaultNonAdmin
    ? deviceOwnedStoreId
    : sanitizeId(rawId || (phoneTail ? `empresa_${baseSlug}_${phoneTail}` : `empresa_${baseSlug}`), `store_${ownerToken.slice(0, 12)}`);
  let effectiveStoreId = requestedStoreId;

  const rawProductsList = Array.isArray(products) ? products : [];
  const scrubbedProducts = stripForeignSeedProducts(rawProductsList, baseSlug);
  const hadContamination = scrubbedProducts.length !== rawProductsList.length;
  const safeProducts = sanitizeProductsForFirestore(scrubbedProducts);

  const safeSellers = Array.isArray(paymentSettings?.sellers)
    ? paymentSettings.sellers.slice(0, 20).map(sanitizeSellerForFirestore)
    : [];
  const safeActiveSeller = activeSeller ? sanitizeSellerForFirestore(activeSeller) : null;
  const safeSub = sanitizeSubscriptionForFirestore(opts?.subscriptionStatus, company?.createdAt);
  const hasPassword = Boolean(opts?.hasPassword);
  const sourceOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.slice(0, 120)
      : '';

  const shouldOmitProductsOnUpdate =
    safeProducts.length === 0 && !opts?.forceClear && !opts?.isNewRegistration && !hadContamination;

  const storeUpdateFields: Record<string, any> = {
    slug: baseSlug,
    companyName: rawName,
    ownerName: String(company?.ownerName || '').slice(0, 100),
    phone: primaryPhone,
    registeredPhones,
    logoEmoji: String(company?.logoEmoji || '🏪').slice(0, 16),
    category: String(company?.category || 'Comércio & Varejo').slice(0, 80),
    merchantWhatsapp: String(paymentSettings?.merchantWhatsapp || primaryPhone).slice(0, 30),
    pixKey: String(paymentSettings?.pixKey || '').slice(0, 120),
    pixKeyType: String(paymentSettings?.pixKeyType || 'PHONE').slice(0, 20),
    receivingBank: String(paymentSettings?.receivingBank || 'NUBANK').slice(0, 40),
    merchantCity: String(paymentSettings?.merchantCity || 'Barcarena PA').slice(0, 60),
    activeSeller: safeActiveSeller,
    sellers: safeSellers,
    ...(shouldOmitProductsOnUpdate
      ? {}
      : { products: safeProducts, productsCount: safeProducts.length }),
    subscriptionStatus: safeSub,
    hasPassword,
    sourceOrigin,
    updatedAt: serverTimestamp()
  };

  const buildCreateFields = (targetId: string): Record<string, any> => ({
    companyId: targetId,
    ownerToken,
    ...storeUpdateFields,
    products: safeProducts,
    productsCount: safeProducts.length,
    createdAt: serverTimestamp()
  });

  const storePath = `stores/${requestedStoreId}`;
  let storeRef = doc(db, 'stores', requestedStoreId);
  if (opts?.onlyIfMissing) {
    try {
      const existingCloudSnap = await getDoc(storeRef);
      if (existingCloudSnap.exists()) {
        const existingCloudSlug = sanitizeSlug(existingCloudSnap.data()?.slug || baseSlug);
        return { ok: true, storeId: requestedStoreId, publicSlug: existingCloudSlug || baseSlug };
      }
    } catch {
      // Proceed only if read fails cleanly
    }
  }
  let storeSynced = false;
  const alreadyCreated = hasMarkedStoreCreated(requestedStoreId);

  try {
    if (alreadyCreated) {
      try {
        await updateDoc(storeRef, storeUpdateFields);
        storeSynced = true;
      } catch (upErr) {
        if (isFirestoreCode(upErr, 'not-found') || isFirestoreCode(upErr, 'permission-denied')) {
          await setDoc(storeRef, buildCreateFields(requestedStoreId));
          markStoreCreated(requestedStoreId);
          storeSynced = true;
        } else {
          handleFirestoreError(upErr, OperationType.UPDATE, storePath);
        }
      }
    } else {
      try {
        await setDoc(storeRef, buildCreateFields(requestedStoreId));
        markStoreCreated(requestedStoreId);
        storeSynced = true;
      } catch (setErr) {
        if (isFirestoreCode(setErr, 'permission-denied') || isFirestoreCode(setErr, 'already-exists')) {
          await updateDoc(storeRef, storeUpdateFields);
          markStoreCreated(requestedStoreId);
          storeSynced = true;
        } else {
          handleFirestoreError(setErr, OperationType.CREATE, storePath);
        }
      }
    }
  } catch (err) {
    if (!storeSynced && !isAuthenticatedAdmin(auth.currentUser) && requestedStoreId !== deviceOwnedStoreId) {
      // If an admin-created or another device's ownerToken blocked updating stores/{requestedStoreId},
      // write to this merchant's own device-owned store doc so edits never drop silently.
      try {
        const fallbackRef = doc(db, 'stores', deviceOwnedStoreId);
        try {
          await setDoc(fallbackRef, buildCreateFields(deviceOwnedStoreId));
        } catch (fbSetErr) {
          if (isFirestoreCode(fbSetErr, 'permission-denied') || isFirestoreCode(fbSetErr, 'already-exists')) {
            await updateDoc(fallbackRef, storeUpdateFields);
          } else {
            throw fbSetErr;
          }
        }
        markStoreCreated(deviceOwnedStoreId);
        effectiveStoreId = deviceOwnedStoreId;
        storeRef = fallbackRef;
        storeSynced = true;
      } catch (fbErr) {
        try {
          handleFirestoreError(fbErr, OperationType.WRITE, `stores/${deviceOwnedStoreId}`);
        } catch {}
      }
    } else if (!storeSynced) {
      try {
        handleFirestoreError(err, OperationType.WRITE, storePath);
      } catch {
        // Error logged structurally
      }
    }
  }

  // Publish/update storefront document in publicCatalogs/{slug}
  let publicSlug = baseSlug;
  const pubUpdateFields: Record<string, any> = {
    companyName: rawName,
    logoEmoji: String(company?.logoEmoji || '🏪').slice(0, 16),
    category: String(company?.category || 'Comércio & Varejo').slice(0, 80),
    merchantWhatsapp: String(paymentSettings?.merchantWhatsapp || primaryPhone).slice(0, 30),
    pixKey: String(paymentSettings?.pixKey || '').slice(0, 120),
    pixKeyType: String(paymentSettings?.pixKeyType || 'PHONE').slice(0, 20),
    receivingBank: String(paymentSettings?.receivingBank || 'NUBANK').slice(0, 40),
    merchantCity: String(paymentSettings?.merchantCity || 'Barcarena PA').slice(0, 60),
    activeSeller: safeActiveSeller,
    sellers: safeSellers,
    ...(shouldOmitProductsOnUpdate
      ? {}
      : { products: safeProducts, productsCount: safeProducts.length }),
    hasPassword,
    updatedAt: serverTimestamp()
  };

  const tryPublishPublicSlug = async (candidateSlug: string): Promise<boolean> => {
    const safeCand = sanitizeSlug(candidateSlug);
    const pubRef = doc(db, 'publicCatalogs', safeCand);
    const pubPath = `publicCatalogs/${safeCand}`;
    try {
      const existingSnap = await getDoc(pubRef);
      if (!existingSnap.exists()) {
        await setDoc(pubRef, {
          companyId: effectiveStoreId,
          slug: safeCand,
          ownerToken,
          ...pubUpdateFields,
          products: safeProducts,
          productsCount: safeProducts.length,
          createdAt: serverTimestamp()
        });
        return true;
      }
      const existingData = existingSnap.data();
      const existingCompId = String(existingData?.companyId || '').trim();
      const existingPhone = String(existingData?.merchantWhatsapp || '').trim();
      const phoneConflict = Boolean(
        existingPhone &&
        primaryPhone &&
        !phonesMatch(existingPhone, primaryPhone)
      );
      const isSameStoreAlias =
        !phoneConflict &&
        Boolean(primaryPhone && existingPhone && phonesMatch(existingPhone, primaryPhone)) &&
        (/^empresa_/i.test(existingCompId) || /^store_/i.test(existingCompId));
      const sameCompanyOrUnbound =
        (!existingCompId || existingCompId === effectiveStoreId || existingCompId === requestedStoreId || isSameStoreAlias) &&
        !phoneConflict;
      const isAdminSession = isAuthenticatedAdmin(auth.currentUser);
      if (
        sameCompanyOrUnbound &&
        (existingData?.ownerToken === ownerToken || isAdminSession)
      ) {
        const existingPubHasForeignSeeds =
          !isRootMaquiagemTopSlug(safeCand) &&
          Array.isArray(existingData?.products) &&
          existingData.products.some((p: any) => isForeignSeedProductItem(p, safeCand));
        const finalPubPatch = existingPubHasForeignSeeds
          ? { ...pubUpdateFields, products: safeProducts, productsCount: safeProducts.length }
          : pubUpdateFields;
        await updateDoc(pubRef, finalPubPatch);
        return true;
      }
      // Owned by a different company, phone, or device -> use collision-safe suffixed slug
      return false;
    } catch (pubErr) {
      try {
        handleFirestoreError(pubErr, OperationType.WRITE, pubPath);
      } catch {}
      return false;
    }
  };

  const firstPubOk = await tryPublishPublicSlug(baseSlug);
  if (!firstPubOk) {
    const tail = effectiveStoreId.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-5) || 'loja';
    const altSlug = sanitizeSlug(`${baseSlug}-${tail}`);
    const altOk = await tryPublishPublicSlug(altSlug);
    if (altOk) {
      publicSlug = altSlug;
      if (storeSynced) {
        updateDoc(storeRef, { slug: publicSlug, updatedAt: serverTimestamp() }).catch(() => {});
      }
    }
  }

  return { ok: storeSynced, storeId: effectiveStoreId, publicSlug };
}

export async function fetchPublicCatalogFromFirestore(slugInput: string): Promise<any | null> {
  const safeSlug = sanitizeSlug(slugInput);
  if (!safeSlug || safeSlug === 'loja' || safeSlug === 'minha-loja') return null;
  const path = `publicCatalogs/${safeSlug}`;
  try {
    const snap = await getDoc(doc(db, 'publicCatalogs', safeSlug));
    if (!snap.exists()) return null;
    const d = snap.data();
    const resolvedSlug = sanitizeSlug(d.slug || safeSlug);
    const cleanedProducts = stripForeignSeedProducts(
      Array.isArray(d.products) ? d.products : [],
      resolvedSlug
    );
    const pubPhones = d.merchantWhatsapp ? [normalizePhoneDigits(d.merchantWhatsapp)].filter((p) => p.length >= 8) : [];
    return {
      slug: d.slug || safeSlug,
      company: {
        id: d.companyId || `empresa_${safeSlug}`,
        name: d.companyName || safeSlug,
        slug: d.slug || safeSlug,
        phone: d.merchantWhatsapp || '',
        category: d.category || 'Comércio & Varejo',
        logoEmoji: d.logoEmoji || '🏪',
        createdAt: toIsoString(d.createdAt) || undefined
      },
      registeredPhones: pubPhones,
      paymentSettings: {
        merchantName: d.companyName || safeSlug,
        merchantWhatsapp: d.merchantWhatsapp || '',
        pixKey: d.pixKey || '',
        pixKeyType: d.pixKeyType || 'PHONE',
        receivingBank: d.receivingBank || 'NUBANK',
        merchantCity: d.merchantCity || 'Barcarena PA',
        sellers: Array.isArray(d.sellers) ? d.sellers : []
      },
      activeSeller: d.activeSeller || null,
      products: cleanedProducts,
      hasPassword: Boolean(d.hasPassword),
      updatedAt: toIsoString(d.updatedAt) || new Date().toISOString()
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch {}
    return null;
  }
}

export interface FirestoreStoreRecord {
  slug: string;
  company: CompanyAccount;
  registeredPhones: string[];
  paymentSettings: Partial<PaymentSettings>;
  activeSeller: SellerProfile | null;
  products: Product[];
  productsCount: number;
  hasPassword: boolean;
  subscriptionStatus: StoreSubscriptionSnapshot | null;
  sourceOrigin?: string;
  updatedAt: string | null;
}

function mapFirestoreDocToStoreRecord(docId: string, d: any): FirestoreStoreRecord {
  const slug = sanitizeSlug(d.slug || d.companyName || docId);
  const compId = String(d.companyId || docId);
  const createdAt = toIsoString(d.createdAt) || new Date().toISOString();
  const updatedAt = toIsoString(d.updatedAt) || createdAt;
  const phones: string[] = Array.isArray(d.registeredPhones)
    ? d.registeredPhones.map((p: any) => String(p || '')).filter(Boolean)
    : [];
  if (d.phone && !phones.includes(normalizePhoneDigits(d.phone))) {
    const canon = normalizePhoneDigits(d.phone);
    if (canon.length >= 8) phones.unshift(canon);
  }
  const rawProducts: Product[] = Array.isArray(d.products) ? d.products : [];
  const products = stripForeignSeedProducts(rawProducts, slug);
  const wasScrubbed = products.length !== rawProducts.length;
  return {
    slug,
    company: {
      id: compId,
      name: String(d.companyName || slug),
      slug,
      ownerName: String(d.ownerName || ''),
      phone: String(d.phone || d.merchantWhatsapp || phones[0] || ''),
      category: String(d.category || 'Comércio & Varejo'),
      logoEmoji: String(d.logoEmoji || '🏪'),
      createdAt
    },
    registeredPhones: Array.from(new Set(phones)),
    paymentSettings: {
      merchantName: String(d.companyName || slug),
      merchantWhatsapp: String(d.merchantWhatsapp || d.phone || phones[0] || ''),
      pixKey: String(d.pixKey || ''),
      pixKeyType: (d.pixKeyType || 'PHONE') as any,
      receivingBank: (d.receivingBank || 'NUBANK') as any,
      merchantCity: String(d.merchantCity || 'Barcarena PA'),
      sellers: Array.isArray(d.sellers) ? d.sellers : []
    },
    activeSeller: d.activeSeller || null,
    products,
    productsCount: wasScrubbed
      ? products.length
      : (typeof d.productsCount === 'number' ? d.productsCount : products.length),
    hasPassword: Boolean(d.hasPassword),
    subscriptionStatus: d.subscriptionStatus || null,
    sourceOrigin: d.sourceOrigin ? String(d.sourceOrigin) : undefined,
    updatedAt
  };
}

export async function cleanupContaminatedFirestoreStores(): Promise<{ cleanedDocs: number; deletedDuplicates: number }> {
  if (!isAuthenticatedAdmin(auth.currentUser)) {
    return { cleanedDocs: 0, deletedDuplicates: 0 };
  }
  let cleanedDocs = 0;
  let deletedDuplicates = 0;
  try {
    const snap = await getDocs(collection(db, 'stores'));
    const mappedEntries: Array<{ docId: string; rawData: any; record: FirestoreStoreRecord }> = [];

    for (const docSnap of snap.docs) {
      const rawData = docSnap.data();
      const slug = sanitizeSlug(rawData?.slug || rawData?.companyName || docSnap.id);
      const rawProds: Product[] = Array.isArray(rawData?.products) ? rawData.products : [];
      const cleaned = stripForeignSeedProducts(rawProds, slug);
      const hadForeignSeeds =
        !isRootMaquiagemTopSlug(slug) &&
        (cleaned.length !== rawProds.length ||
          rawProds.some((p) => isForeignSeedProductItem(p, slug)) ||
          rawData?.productsCount !== cleaned.length);

      if (hadForeignSeeds) {
        const sanitizedCleaned = sanitizeProductsForFirestore(cleaned);
        try {
          await updateDoc(doc(db, 'stores', docSnap.id), {
            products: sanitizedCleaned,
            productsCount: sanitizedCleaned.length,
            updatedAt: serverTimestamp()
          });
          cleanedDocs += 1;
        } catch {}

        // Also clean matching publicCatalogs/{slug} if present and belongs to same company or matching phone
        if (slug && !isPlaceholderStoreTokenShared(slug) && !isRootMaquiagemTopSlug(slug)) {
          try {
            const pubRef = doc(db, 'publicCatalogs', slug);
            const pubSnap = await getDoc(pubRef);
            if (pubSnap.exists()) {
              const pubData = pubSnap.data();
              const pubCompId = String(pubData?.companyId || '').trim();
              const pubPhone = String(pubData?.merchantWhatsapp || '').trim();
              const storePhone = String(rawData?.phone || rawData?.merchantWhatsapp || '').trim();
              const matchesPub =
                pubCompId === docSnap.id ||
                pubCompId === rawData?.companyId ||
                (storePhone && pubPhone && phonesMatch(storePhone, pubPhone));
              if (matchesPub) {
                const pubRawProds: Product[] = Array.isArray(pubData?.products) ? pubData.products : [];
                const pubCleaned = stripForeignSeedProducts(pubRawProds, slug);
                if (pubCleaned.length !== pubRawProds.length || pubData?.productsCount !== pubCleaned.length) {
                  await updateDoc(pubRef, {
                    products: sanitizeProductsForFirestore(pubCleaned),
                    productsCount: pubCleaned.length,
                    updatedAt: serverTimestamp()
                  });
                }
              }
            }
          } catch {}
        }
      }

      mappedEntries.push({
        docId: docSnap.id,
        rawData,
        record: mapFirestoreDocToStoreRecord(docSnap.id, {
          ...rawData,
          products: cleaned,
          productsCount: cleaned.length
        })
      });
    }

    // Remove empty duplicate store docs sharing the exact same non-placeholder slug & overlapping phone
    const mergedRecords = mergeStoreRecordsPreferRichProducts(
      mappedEntries.map((e) => ({
        ...e.record,
        id: e.docId,
        source: 'cloud' as const
      }))
    );

    for (const keeper of mergedRecords) {
      const keeperSlug = sanitizeSlug(keeper.slug || keeper.company?.slug || '');
      if (!keeperSlug || isPlaceholderStoreTokenShared(keeperSlug) || isRootMaquiagemTopSlug(keeperSlug)) {
        continue;
      }

      // Always verify & scrub publicCatalogs/{keeperSlug} even if the primary store doc was already cleaned
      try {
        const pubRef = doc(db, 'publicCatalogs', keeperSlug);
        const pubSnap = await getDoc(pubRef);
        if (pubSnap.exists()) {
          const pubData = pubSnap.data();
          const pubCompId = String(pubData?.companyId || '').trim();
          const pubPhone = String(pubData?.merchantWhatsapp || '').trim();
          const keeperPhones = keeper.registeredPhones || [];
          const keeperDocId = String(keeper.company?.id || keeper.id || '');
          const phoneMatchesPub = Boolean(
            pubPhone &&
            keeperPhones.some((kp) => phonesMatch(kp, pubPhone))
          );
          const sameKeeper =
            pubCompId === keeperDocId ||
            phoneMatchesPub ||
            !pubCompId;
          if (sameKeeper) {
            const pubRawProds: Product[] = Array.isArray(pubData?.products) ? pubData.products : [];
            const pubCleaned = stripForeignSeedProducts(pubRawProds, keeperSlug);
            const targetProds =
              pubCleaned.length === 0 && Array.isArray(keeper.products) && keeper.products.length > 0
                ? keeper.products
                : pubCleaned;
            if (
              pubCleaned.length !== pubRawProds.length ||
              pubData?.productsCount !== targetProds.length ||
              (targetProds.length > pubCleaned.length)
            ) {
              await updateDoc(pubRef, {
                products: sanitizeProductsForFirestore(targetProds),
                productsCount: targetProds.length,
                updatedAt: serverTimestamp()
              });
            }
          }
        }
      } catch {}

      const sameGroup = mappedEntries.filter((entry) =>
        areSameCompanyStoreRecords(
          { ...keeper, id: keeper.company?.id || keeper.id },
          { ...entry.record, id: entry.docId }
        )
      );
      if (sameGroup.length <= 1) continue;

      const keeperDocId = String(keeper.company?.id || keeper.id || '');
      for (const candidate of sameGroup) {
        if (candidate.docId === keeperDocId) continue;
        // Delete redundant duplicate doc only when it holds 0 products (safe cleanup of stale ghost shells)
        if (candidate.record.products.length === 0) {
          try {
            await deleteDoc(doc(db, 'stores', candidate.docId));
            deletedDuplicates += 1;
          } catch {}
        }
      }
    }
  } catch {}
  return { cleanedDocs, deletedDuplicates };
}

export function subscribeAllFirestoreStores(
  onStores: (stores: FirestoreStoreRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!isAuthenticatedAdmin(auth.currentUser)) {
    return () => {};
  }
  const path = 'stores';
  return onSnapshot(
    collection(db, 'stores'),
    (snapshot) => {
      const list: FirestoreStoreRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(mapFirestoreDocToStoreRecord(docSnap.id, docSnap.data()));
      });
      onStores(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedErr: any) {
        if (onError) onError(wrappedErr);
      }
    }
  );
}

export async function fetchAllFirestoreStoresOnce(): Promise<FirestoreStoreRecord[]> {
  if (!isAuthenticatedAdmin(auth.currentUser)) {
    return [];
  }
  const path = 'stores';
  try {
    const snap = await getDocs(collection(db, 'stores'));
    const list: FirestoreStoreRecord[] = [];
    snap.forEach((docSnap) => {
      list.push(mapFirestoreDocToStoreRecord(docSnap.id, docSnap.data()));
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchFirestoreStoreById(storeId: string): Promise<FirestoreStoreRecord | null> {
  if (!isAuthenticatedAdmin(auth.currentUser)) {
    return null;
  }
  const safeId = sanitizeId(storeId, '');
  if (!safeId) return null;
  const path = `stores/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'stores', safeId));
    if (!snap.exists()) return null;
    return mapFirestoreDocToStoreRecord(snap.id, snap.data());
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch {}
    return null;
  }
}

export async function fetchFirestoreStoresByPhone(phoneInput: string): Promise<FirestoreStoreRecord[]> {
  const canon = normalizePhoneDigits(phoneInput);
  if (canon.length < 8 || !isAuthenticatedAdmin(auth.currentUser)) {
    return [];
  }
  try {
    const all = await fetchAllFirestoreStoresOnce();
    return all.filter((st) => {
      const phones = [
        ...(st.registeredPhones || []),
        st.company?.phone || '',
        st.paymentSettings?.merchantWhatsapp || ''
      ].filter(Boolean);
      return phones.some((p) => phonesMatch(p, canon));
    });
  } catch {
    return [];
  }
}

export async function upsertExtendedTrialToFirestore(client: ExtendedTrialClient): Promise<void> {
  if (!isAuthenticatedAdmin(auth.currentUser)) return;
  const trialId = sanitizeId(client.id, `ext_${Date.now()}`);
  const cleanName = String(client.clientName || 'Cliente').trim().slice(0, 120) || 'Cliente';
  const cleanPhone = String(client.clientPhone || '').trim().slice(0, 30);
  if (cleanPhone.length < 8) return;

  const updateFields = {
    clientName: cleanName,
    clientPhone: cleanPhone,
    extendedAt: String(client.extendedAt || new Date().toISOString()).slice(0, 40),
    expiresAt: String(client.expiresAt || new Date(Date.now() + 2 * 86400_000).toISOString()).slice(0, 40),
    daysAdded: Math.max(1, Math.min(365, Math.round(Number(client.daysAdded) || 2))),
    status: client.status === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE',
    updatedAt: serverTimestamp()
  };

  const trialRef = doc(db, 'extendedTrials', trialId);
  try {
    await updateDoc(trialRef, updateFields);
  } catch (err) {
    if (isFirestoreCode(err, 'not-found')) {
      try {
        await setDoc(trialRef, {
          id: trialId,
          ...updateFields,
          createdAt: serverTimestamp()
        });
      } catch (setErr) {
        handleFirestoreError(setErr, OperationType.CREATE, `extendedTrials/${trialId}`);
      }
    } else {
      handleFirestoreError(err, OperationType.UPDATE, `extendedTrials/${trialId}`);
    }
  }

  // Also mirror single-doc phone claim for blocked client lookup
  const canonDigits = normalizePhoneDigits(cleanPhone);
  if (canonDigits.length >= 8) {
    const claimRef = doc(db, 'trialClaims', canonDigits);
    const claimFields = {
      clientName: cleanName,
      expiresAt: updateFields.expiresAt,
      daysAdded: updateFields.daysAdded,
      status: updateFields.status,
      updatedAt: serverTimestamp()
    };
    try {
      await updateDoc(claimRef, claimFields);
    } catch (err) {
      if (isFirestoreCode(err, 'not-found')) {
        try {
          await setDoc(claimRef, {
            ...claimFields,
            createdAt: serverTimestamp()
          });
        } catch (setErr) {
          handleFirestoreError(setErr, OperationType.CREATE, `trialClaims/${canonDigits}`);
        }
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `trialClaims/${canonDigits}`);
      }
    }
  }
}

export async function deleteExtendedTrialFromFirestore(client: ExtendedTrialClient): Promise<void> {
  if (!isAuthenticatedAdmin(auth.currentUser)) return;
  const trialId = sanitizeId(client.id, '');
  if (trialId) {
    try {
      await deleteDoc(doc(db, 'extendedTrials', trialId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `extendedTrials/${trialId}`);
    }
  }
  const canonDigits = normalizePhoneDigits(client.clientPhone || '');
  if (canonDigits.length >= 8) {
    try {
      await deleteDoc(doc(db, 'trialClaims', canonDigits));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `trialClaims/${canonDigits}`);
    }
  }
}

export function subscribeExtendedTrialsFromFirestore(
  onClients: (clients: ExtendedTrialClient[]) => void
): () => void {
  if (!isAuthenticatedAdmin(auth.currentUser)) {
    return () => {};
  }
  return onSnapshot(
    collection(db, 'extendedTrials'),
    (snapshot) => {
      const list: ExtendedTrialClient[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: String(d.id || docSnap.id),
          clientName: String(d.clientName || 'Cliente'),
          clientPhone: String(d.clientPhone || ''),
          extendedAt: String(d.extendedAt || new Date().toISOString()),
          expiresAt: String(d.expiresAt || new Date().toISOString()),
          daysAdded: typeof d.daysAdded === 'number' ? d.daysAdded : 2,
          status: d.status === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE'
        });
      });
      onClients(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'extendedTrials');
      } catch {}
    }
  );
}

export async function lookupTrialClaimByPhoneFromFirestore(phoneInput: string): Promise<ExtendedTrialClient | null> {
  const canon = normalizePhoneDigits(phoneInput);
  if (canon.length < 8) return null;
  const candidates = Array.from(
    new Set([
      canon,
      ...(canon.length === 10 || canon.length === 11 ? [`55${canon}`] : [])
    ])
  );
  for (const key of candidates) {
    const safeKey = sanitizeId(key, '');
    if (!safeKey) continue;
    try {
      const snap = await getDoc(doc(db, 'trialClaims', safeKey));
      if (snap.exists()) {
        const d = snap.data();
        return {
          id: `ext_claim_${safeKey}`,
          clientName: String(d.clientName || 'Cliente'),
          clientPhone: safeKey,
          extendedAt: toIsoString(d.createdAt) || new Date().toISOString(),
          expiresAt: String(d.expiresAt || ''),
          daysAdded: typeof d.daysAdded === 'number' ? d.daysAdded : 2,
          status: d.status === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE'
        };
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, `trialClaims/${safeKey}`);
      } catch {}
    }
  }
  return null;
}
