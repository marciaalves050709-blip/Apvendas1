import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useApp, getTenantKey } from '../../context/AppContext';
import { CompanyAccount, PaymentSettings, Product, SellerProfile } from '../../types';
import { formatCurrency } from '../../utils/pixHelper';
import {
  areSameCompanyStoreRecords,
  buildStoreCleanUrl,
  buildStoreShareMessage,
  buildStoreShareUrl,
  classifyStorePaymentStatus,
  collectCompanyPhones,
  copyTextToClipboard,
  foldSearchText,
  formatPhoneQuick,
  getPeerAIStudioOrigin,
  isStaticPublicHost,
  isSyntheticStoreIdShared,
  mergeStoreRecordsPreferRichProducts,
  normalizePhoneDigits,
  phoneContainsQuery,
  phonesMatch,
  shortenUrl,
  StorePaymentClassification,
  StoreSubscriptionSnapshot,
  stripForeignSeedProducts,
  syncStoreToServer,
  toWhatsappDigits
} from '../../utils/shareHelper';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  CreditCard,
  ExternalLink,
  FlaskConical,
  Link2,
  LogIn,
  LogOut,
  MessageCircle,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  Share2,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Wrench,
  X
} from 'lucide-react';
import {
  fetchAllFirestoreStoresOnce,
  fetchFirestoreStoreById,
  fetchFirestoreStoresByPhone,
  fetchPublicCatalogFromFirestore
} from '../../services/firestoreStores';

interface CatalogRecord {
  recordKey: string;
  id: string;
  slug: string;
  company: CompanyAccount;
  paymentSettings: PaymentSettings;
  activeSeller: SellerProfile | null;
  products: Product[];
  registeredPhones: string[];
  hasPassword?: boolean;
  subscriptionStatus?: StoreSubscriptionSnapshot | null;
  updatedAt: string | null;
  source: 'local' | 'server' | 'cloud' | 'verified' | 'merged';
}

interface ServerVerificationResult {
  recordKey: string;
  sourceRecordKey?: string;
  loading: boolean;
  error?: string;
  checkedAt?: string;
  serverUpdatedAt?: string | null;
  serverProducts: Product[];
  serverSubscriptionStatus?: StoreSubscriptionSnapshot | null;
  isSyncedMatch?: boolean;
  diffs?: string[];
}

const DEFAULT_COMPANY_ID = 'empresa_principal';

const PLACEHOLDER_TOKENS = new Set([
  '',
  'loja',
  'store',
  'default',
  'minha-loja',
  'minhaloja',
  'minha loja',
  'minha-empresa',
  'minhaempresa',
  'minha empresa',
  'empresa-principal',
  'empresaprincipal',
  'empresa principal',
  'appvendas',
  'app-vendas'
]);

const sanitizeSlug = (name: string) =>
  (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim() || 'loja';

const isPlaceholderToken = (val?: string) => {
  const norm = sanitizeSlug(val || '');
  const compact = norm.replace(/-/g, '');
  const raw = (val || '').trim().toLowerCase();
  return PLACEHOLDER_TOKENS.has(raw) || PLACEHOLDER_TOKENS.has(norm) || PLACEHOLDER_TOKENS.has(compact);
};

const isEmptyPlaceholderRecord = (rec: { slug: string; company?: { name?: string }; products?: Product[]; registeredPhones?: string[] }) => {
  const prodsLen = Array.isArray(rec.products) ? rec.products.length : 0;
  const phonesLen = Array.isArray(rec.registeredPhones) ? rec.registeredPhones.length : 0;
  return isPlaceholderToken(rec.slug) && isPlaceholderToken(rec.company?.name) && prodsLen === 0 && phonesLen === 0;
};

const makeRecordKey = (id: string, slug: string) => `${id || DEFAULT_COMPANY_ID}::${sanitizeSlug(slug)}`;

interface AdminShareTestPanelProps {
  onStoreLoadedForTest?: () => void;
}

export const AdminShareTestPanel: React.FC<AdminShareTestPanelProps> = ({ onStoreLoadedForTest }) => {
  const {
    companies,
    currentCompany,
    products: currentProducts,
    paymentSettings: currentPaymentSettings,
    activeSeller: currentActiveSeller,
    extendedTrialClients,
    createCompany,
    loadCatalogStoreForAdminTest,
    isFirebaseAdmin,
    firebaseAdminEmail,
    signInFirebaseAdmin,
    signOutFirebaseAdmin,
    cloudStores,
    showToast
  } = useApp();

  const [serverRecords, setServerRecords] = useState<CatalogRecord[]>([]);
  const [searchServerRecords, setSearchServerRecords] = useState<CatalogRecord[]>([]);
  const [verifiedRecordsByKey, setVerifiedRecordsByKey] = useState<Record<string, CatalogRecord>>({});
  const [serverExtendedMatches, setServerExtendedMatches] = useState<any[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogLoadedOnce, setCatalogLoadedOnce] = useState(false);

  // Dedicated Search Input (starts EMPTY — zero pre-listed companies or WhatsApp numbers)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchingServer, setIsSearchingServer] = useState<boolean>(false);
  const [serverBackendReachable, setServerBackendReachable] = useState<boolean>(() => !isStaticPublicHost());

  // Selected company & editable phone override (empty until Admin searches & picks a company)
  const [selectedRecordKey, setSelectedRecordKey] = useState<string>('');
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');

  // Live Server Verification state for confirming real-time product updates even on unpaid/expired stores
  const [serverVerify, setServerVerify] = useState<ServerVerificationResult | null>(null);

  // Quick inline registration when searching an unregistered number
  const [showQuickCreate, setShowQuickCreate] = useState<boolean>(false);
  const [quickStoreName, setQuickStoreName] = useState<string>('');
  const [quickStorePhone, setQuickStorePhone] = useState<string>('');
  const [quickStorePassword, setQuickStorePassword] = useState<string>('');
  const [quickStoreStatus, setQuickStoreStatus] = useState<'TRIAL_ACTIVE' | 'TRIAL_EXPIRED_UNPAID' | 'PAID'>('TRIAL_ACTIVE');

  const [shortUrl, setShortUrl] = useState<string>('');
  const [isGeneratingLink, setIsGeneratingLink] = useState<boolean>(false);
  const [isSyncingStore, setIsSyncingStore] = useState<boolean>(false);
  const [loadingWorkspaceKey, setLoadingWorkspaceKey] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedMsg, setCopiedMsg] = useState<boolean>(false);
  const [showMessagePreview, setShowMessagePreview] = useState<boolean>(false);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncedLocalKeysRef = useRef<Set<string>>(new Set());

  const verifyProductsRef = useRef<((targetRec?: CatalogRecord | null) => Promise<CatalogRecord | null>) | null>(null);

  // 1. Build local snapshot strictly from locally OWNED companies (never scrape residual inspected client caches)
  const localRecords = useMemo<CatalogRecord[]>(() => {
    const list: CatalogRecord[] = [];
    const seenLocalIds = new Set<string>();
    let ownedSet = new Set<string>();
    try {
      const rawOwned = localStorage.getItem('appvendas_owned_company_ids_v1');
      const parsed = rawOwned ? JSON.parse(rawOwned) : [];
      if (Array.isArray(parsed)) {
        ownedSet = new Set(parsed.map((x: any) => String(x || '').trim()).filter(Boolean));
      }
    } catch {}

    const combinedCompanies: CompanyAccount[] = [];
    for (const c of companies || []) {
      if (c?.id && (ownedSet.has(c.id) || (ownedSet.size === 0 && c.id === currentCompany?.id))) {
        combinedCompanies.push(c);
      }
    }

    const readJsonLS = (k: string) => {
      try {
        const raw = localStorage.getItem(k);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    };

    for (const listKey of ['appvendas_companies_list_v1', 'appvendas_companies_v1']) {
      const parsed = readJsonLS(listKey);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.id && ownedSet.has(item.id) && !combinedCompanies.some((c) => c.id === item.id)) {
            combinedCompanies.push(item);
          }
        }
      }
    }

    if (currentCompany?.id && ownedSet.has(currentCompany.id) && !combinedCompanies.some((c) => c.id === currentCompany.id)) {
      combinedCompanies.unshift(currentCompany);
    }

    for (const comp of combinedCompanies) {
      if (!comp || !comp.id || seenLocalIds.has(comp.id)) continue;
      seenLocalIds.add(comp.id);
      const compSlugNorm = sanitizeSlug(comp.slug || comp.name);
      const isRootMaquiagemTop = comp.id === DEFAULT_COMPANY_ID && compSlugNorm === 'maquiagemtop';
      const isCurrent =
        comp.id === currentCompany?.id &&
        (comp.id !== DEFAULT_COMPANY_ID || sanitizeSlug(currentCompany.slug || currentCompany.name) === compSlugNorm);

      let compProducts: Product[] = [];
      let compSettings: PaymentSettings = {} as PaymentSettings;

      if (isCurrent) {
        compProducts = currentProducts || [];
        compSettings = currentPaymentSettings;
      } else {
        const pCandidates = [
          readJsonLS(getTenantKey('products', comp.id)),
          readJsonLS(`appvendas_tenant_${comp.id}_products`),
          readJsonLS(`appvendas_company_${comp.id}_products`),
          ...(isRootMaquiagemTop ? [readJsonLS('descart_clean_products_v1')] : [])
        ];
        compProducts = pCandidates.find((p) => Array.isArray(p) && p.length > 0) || pCandidates.find((p) => Array.isArray(p)) || [];

        const sCandidates = [
          readJsonLS(getTenantKey('payment_settings', comp.id)),
          readJsonLS(`appvendas_tenant_${comp.id}_payment_settings`),
          readJsonLS(`appvendas_company_${comp.id}_payment_settings`),
          ...(isRootMaquiagemTop ? [readJsonLS('descart_clean_payment_settings_v1')] : [])
        ];
        compSettings = sCandidates.find((s) => s && typeof s === 'object' && Object.keys(s).length > 0) || ({} as PaymentSettings);
      }

      const seller: SellerProfile | null = isCurrent
        ? currentActiveSeller || null
        : Array.isArray(compSettings?.sellers) && compSettings.sellers.length > 0
        ? compSettings.sellers.find((s) => s.id === compSettings.activeSellerId) || compSettings.sellers[0]
        : null;

      const phoneEntries = collectCompanyPhones(comp, compSettings, seller);
      const registeredPhones = phoneEntries.map((e) => e.phone);
      const slug = sanitizeSlug(comp.slug || comp.name);

      if (isEmptyPlaceholderRecord({ slug, company: comp, products: compProducts, registeredPhones })) {
        continue;
      }

      const latestProdTime = (compProducts || []).reduce((max, p) => {
        const t = p?.updatedAt ? new Date(p.updatedAt).getTime() : 0;
        return t > max ? t : max;
      }, 0);

      let localSubStatus: StoreSubscriptionSnapshot | null = null;
      const rawTenantSub =
        readJsonLS(`appvendas_company_${comp.id}_subscription`) ||
        readJsonLS(getTenantKey('subscription', comp.id));
      if (rawTenantSub && typeof rawTenantSub === 'object') {
        localSubStatus = rawTenantSub;
      } else if (comp.id !== DEFAULT_COMPANY_ID && slug !== 'maquiagemtop') {
        localSubStatus = {
          isSubscribed: false,
          trialStartDate: comp.createdAt || new Date().toISOString(),
          trialDurationDays: 2,
          planName: 'Plano Pro (2 Dias Grátis de Teste)'
        };
      }

      const cleanCompProducts = stripForeignSeedProducts(
        Array.isArray(compProducts) ? compProducts : [],
        slug
      );

      list.push({
        recordKey: makeRecordKey(comp.id, slug),
        id: comp.id,
        slug,
        company: { ...comp, slug },
        paymentSettings: compSettings || ({} as PaymentSettings),
        activeSeller: seller,
        products: cleanCompProducts,
        registeredPhones,
        subscriptionStatus: localSubStatus,
        updatedAt: latestProdTime > 0 ? new Date(latestProdTime).toISOString() : comp.createdAt || null,
        source: 'local'
      });
    }

    return list;
  }, [companies, currentCompany, currentProducts, currentPaymentSettings, currentActiveSeller]);

  const mapServerStoreToRecord = useCallback((s: any): CatalogRecord => {
    const compName = s.company?.name || s.storeName || s.slug || 'Loja';
    const slug = sanitizeSlug(s.slug || compName);
    const id = s.company?.id || (slug.startsWith('empresa_') ? slug : `empresa_${slug}`);
    const cleanServerProducts = stripForeignSeedProducts(Array.isArray(s.products) ? s.products : [], slug);
    return {
      recordKey: makeRecordKey(id, slug),
      id,
      slug,
      company: {
        id,
        name: compName,
        slug,
        ownerName: s.company?.ownerName || '',
        phone: s.company?.phone || s.paymentSettings?.merchantWhatsapp || s.registeredPhones?.[0] || '',
        category: s.company?.category || 'Comércio em Geral',
        logoEmoji: s.company?.logoEmoji || '🏪',
        createdAt: s.company?.createdAt || s.updatedAt || new Date().toISOString()
      },
      paymentSettings: s.paymentSettings || ({} as PaymentSettings),
      activeSeller: s.activeSeller || null,
      products: cleanServerProducts,
      registeredPhones: Array.isArray(s.registeredPhones) ? s.registeredPhones : [],
      hasPassword: Boolean(s.hasPassword),
      subscriptionStatus: s.subscriptionStatus || null,
      updatedAt: s.updatedAt || null,
      source: 'server'
    };
  }, []);

  // 2. Fetch live server catalog (/api/admin/stores-catalog) across current + peer AI Studio origin
  const refreshServerCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    try {
      const peerOrigin = getPeerAIStudioOrigin();
      const origins = peerOrigin ? ['', peerOrigin] : [''];
      const collected: CatalogRecord[] = [];
      const seenKey = new Set<string>();

      const responses = await Promise.allSettled(
        origins.map((orig) =>
          fetch(`${orig}/api/admin/stores-catalog?t=${Date.now()}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(2500)
          }).then((r) => (r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null))
        )
      );

      for (const r of responses) {
        if (r.status === 'fulfilled' && r.value) {
          setServerBackendReachable(true);
          if (Array.isArray(r.value.stores)) {
            for (const rawStore of r.value.stores) {
              const rec = mapServerStoreToRecord(rawStore);
              if (!isEmptyPlaceholderRecord(rec) && !seenKey.has(rec.recordKey)) {
                seenKey.add(rec.recordKey);
                collected.push(rec);
              }
            }
          }
        }
      }

      if (collected.length > 0) {
        setServerRecords(collected);
      }
    } catch {
      // keep local data if offline
    } finally {
      setIsLoadingCatalog(false);
      setCatalogLoadedOnce(true);
    }
  }, [mapServerStoreToRecord]);

  useEffect(() => {
    refreshServerCatalog();
  }, [refreshServerCatalog]);

  // Proactively sync ONLY locally-owned non-placeholder companies to server ONLY when they hold real data
  // and never push cached inspected client records back to server
  useEffect(() => {
    if (!catalogLoadedOnce) return;
    let ownedSet = new Set<string>();
    try {
      const rawOwned = localStorage.getItem('appvendas_owned_company_ids_v1');
      const parsed = rawOwned ? JSON.parse(rawOwned) : [];
      if (Array.isArray(parsed)) {
        ownedSet = new Set(parsed.map((x: any) => String(x || '').trim()).filter(Boolean));
      }
    } catch {}
    if (ownedSet.size === 0) return;

    const remoteHasRichProductsFor = (rec: CatalogRecord) =>
      [...serverRecords, ...(cloudStores || [])].some(
        (rs: any) =>
          areSameCompanyStoreRecords(rs, rec) &&
          Array.isArray(rs.products) &&
          rs.products.length > 0
      );

    const unsynced = localRecords.filter(
      (rec) =>
        ownedSet.has(rec.id) &&
        !isEmptyPlaceholderRecord(rec) &&
        !syncedLocalKeysRef.current.has(rec.recordKey) &&
        !(rec.products.length === 0 && remoteHasRichProductsFor(rec))
    );
    if (unsynced.length === 0) return;

    let cancelled = false;
    (async () => {
      let didSyncAny = false;
      for (const rec of unsynced) {
        if (cancelled) break;
        const ok = await syncStoreToServer(
          rec.company,
          rec.paymentSettings,
          rec.activeSeller || undefined,
          rec.products,
          {
            setAsActive: false,
            subscriptionStatus: rec.subscriptionStatus || undefined
          }
        ).catch(() => false);
        if (ok) {
          syncedLocalKeysRef.current.add(rec.recordKey);
          didSyncAny = true;
        }
      }
      if (!cancelled && didSyncAny) {
        await refreshServerCatalog();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [catalogLoadedOnce, localRecords, serverRecords, cloudStores, refreshServerCatalog]);

  // 3. Merge verified + cloud (Firestore) + server + owned local records with strict per-company product fidelity
  const catalogRecords = useMemo<CatalogRecord[]>(() => {
    const mappedCloud: CatalogRecord[] = (cloudStores || []).map((cs) => ({
      recordKey: makeRecordKey(cs.company?.id || cs.slug, cs.slug),
      id: cs.company?.id || (cs.slug.startsWith('empresa_') ? cs.slug : `empresa_${cs.slug}`),
      slug: cs.slug,
      company: cs.company,
      paymentSettings: (cs.paymentSettings || {}) as PaymentSettings,
      activeSeller: cs.activeSeller || null,
      products: stripForeignSeedProducts(Array.isArray(cs.products) ? cs.products : [], cs.slug),
      registeredPhones: Array.isArray(cs.registeredPhones) ? cs.registeredPhones : [],
      hasPassword: Boolean(cs.hasPassword),
      subscriptionStatus: cs.subscriptionStatus || null,
      updatedAt: cs.updatedAt || null,
      source: 'cloud'
    }));

    const verifiedList: CatalogRecord[] = Object.values(verifiedRecordsByKey).map((v) => ({
      ...v,
      source: 'verified'
    }));
    const candidates = [
      ...verifiedList,
      ...mappedCloud,
      ...searchServerRecords,
      ...serverRecords,
      ...localRecords
    ].filter((r) => !isEmptyPlaceholderRecord(r));

    const mergedList = mergeStoreRecordsPreferRichProducts<CatalogRecord>(candidates).map((rec) => {
      const cleanId = rec.company?.id || rec.id || DEFAULT_COMPANY_ID;
      const cleanSlug = sanitizeSlug(rec.slug || rec.company?.slug || rec.company?.name || 'loja');
      return {
        ...rec,
        id: cleanId,
        slug: cleanSlug,
        recordKey: makeRecordKey(cleanId, cleanSlug)
      };
    });

    return mergedList.sort((a, b) => {
      const tDiff = new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      if (tDiff !== 0) return tDiff;
      return b.products.length - a.products.length;
    });
  }, [localRecords, cloudStores, serverRecords, searchServerRecords, verifiedRecordsByKey]);

  // Payment/trial classification map for every known store
  const classificationByKey = useMemo(() => {
    const map = new Map<string, StorePaymentClassification>();
    for (const rec of catalogRecords) {
      map.set(rec.recordKey, classifyStorePaymentStatus(rec));
    }
    return map;
  }, [catalogRecords]);

  const getRecordClassification = useCallback(
    (rec: CatalogRecord): StorePaymentClassification =>
      classificationByKey.get(rec.recordKey) || classifyStorePaymentStatus(rec),
    [classificationByKey]
  );



  // Execute search on server (/api/admin/stores-search + /api/stores/by-phone) across current + peer AI Studio origin
  const runServerSearch = useCallback(
    async (rawQuery: string, selectFirstIfFound = false) => {
      const q = rawQuery.trim();
      const digits = q.replace(/\D/g, '');
      if (q.length < 2 && digits.length < 3) {
        setSearchServerRecords([]);
        return;
      }

      setIsSearchingServer(true);
      try {
        const fetched: CatalogRecord[] = [];
        const seen = new Set<string>();
        const extCollected: any[] = [];
        const peerOrigin = getPeerAIStudioOrigin();
        const origins = peerOrigin ? ['', peerOrigin] : [''];

        const pushMapped = (item: any) => {
          const rec = mapServerStoreToRecord(item);
          if (!isEmptyPlaceholderRecord(rec) && !seen.has(rec.recordKey)) {
            seen.add(rec.recordKey);
            fetched.push(rec);
          }
        };

        const searchPromises = origins.map((orig) =>
          fetch(`${orig}/api/admin/stores-search?q=${encodeURIComponent(q)}&t=${Date.now()}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(2500)
          }).then((r) => (r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null))
        );

        const searchResults = await Promise.allSettled(searchPromises);
        let anySearchJson = false;
        for (const sr of searchResults) {
          if (sr.status === 'fulfilled' && sr.value) {
            anySearchJson = true;
            if (Array.isArray(sr.value.stores)) {
              sr.value.stores.forEach(pushMapped);
            }
            if (Array.isArray(sr.value.extendedClients)) {
              extCollected.push(...sr.value.extendedClients);
            }
          }
        }
        setServerBackendReachable(anySearchJson && !isStaticPublicHost());
        setServerExtendedMatches(extCollected);

        if (digits.length >= 3) {
          const phonePromises = origins.map((orig) =>
            fetch(`${orig}/api/stores/by-phone/${encodeURIComponent(digits)}?t=${Date.now()}`, {
              cache: 'no-store',
              signal: AbortSignal.timeout(2500)
            }).then((r) => (r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null))
          );
          const phoneResults = await Promise.allSettled(phonePromises);
          for (const pr of phoneResults) {
            if (pr.status === 'fulfilled' && pr.value) {
              if (Array.isArray(pr.value.matchingStores)) {
                pr.value.matchingStores.forEach(pushMapped);
              } else if (pr.value.found && !pr.value.isPlaceholder) {
                pushMapped(pr.value);
              }
            }
          }
        }

        setSearchServerRecords(fetched);
        if (selectFirstIfFound && fetched.length === 1) {
          const first = fetched[0];
          setSelectedRecordKey(first.recordKey);
          setSelectedRecordId(first.id);
          const matchPh =
            (digits.length >= 3 && first.registeredPhones.find((p) => phoneContainsQuery(p, digits))) ||
            first.registeredPhones[0] ||
            first.company.phone ||
            '';
          setPhoneInput(matchPh ? formatPhoneQuick(matchPh) || matchPh : '');
          void verifyProductsRef.current?.(first);
        }
      } catch {
        // ignore offline errors; local results still work
      } finally {
        setIsSearchingServer(false);
      }
    },
    [mapServerStoreToRecord]
  );

  // Live Cloud & Server Product Update Verification for the selected store (works for unpaid, expired, and paid stores alike)
  const verifyProductsOnServer = useCallback(
    async (targetRec?: CatalogRecord | null): Promise<CatalogRecord | null> => {
      const rec = targetRec || null;
      if (!rec) return null;

      setServerVerify({
        recordKey: rec.recordKey,
        loading: true,
        serverProducts: []
      });

      try {
        let cloudData: any = null;
        let serverData: any = null;
        const recIsSynthetic = isSyntheticStoreIdShared(rec.id, rec.slug);
        const recPhones = Array.from(
          new Set(
            [
              ...(Array.isArray(rec.registeredPhones) ? rec.registeredPhones : []),
              rec.company?.phone || '',
              rec.paymentSettings?.merchantWhatsapp || '',
              rec.activeSeller?.whatsapp || ''
            ]
              .map((p) => normalizePhoneDigits(p))
              .filter((d) => d.length >= 8)
          )
        );
        const primaryPhoneDigits = recPhones[0] || '';

        const isExactCompanyMatch = (cand: any): boolean => {
          if (!cand || cand.isPlaceholder) return false;
          const candPhones = Array.from(
            new Set(
              [
                ...(Array.isArray(cand.registeredPhones) ? cand.registeredPhones : []),
                cand.company?.phone || '',
                cand.paymentSettings?.merchantWhatsapp || '',
                cand.activeSeller?.whatsapp || ''
              ]
                .map((p) => normalizePhoneDigits(p))
                .filter((d) => d.length >= 8)
            )
          );
          const hasPhoneOverlap =
            recPhones.length > 0 &&
            candPhones.length > 0 &&
            recPhones.some((rp) => candPhones.some((cp) => phonesMatch(rp, cp)));

          // Hard tenant isolation by registered phone number: distinct phones NEVER match each other
          if (recPhones.length > 0 && candPhones.length > 0 && !hasPhoneOverlap) {
            return false;
          }

          return areSameCompanyStoreRecords(rec, {
            id: cand.company?.id || cand.companyId || '',
            slug: cand.slug || cand.company?.slug || cand.company?.name || '',
            company: cand.company,
            paymentSettings: cand.paymentSettings,
            activeSeller: cand.activeSeller,
            registeredPhones: candPhones
          });
        };

        // 1. Check cloud Firestore when Admin is authenticated (collect BOTH byId and byPhone candidates so newer device docs aren't shadowed)
        if (isFirebaseAdmin) {
          const cloudCandidates: any[] = [];
          if (rec.id && !recIsSynthetic) {
            const byId = await fetchFirestoreStoreById(rec.id).catch(() => null);
            if (byId && isExactCompanyMatch(byId)) {
              cloudCandidates.push({ ...byId, source: 'cloud' });
            }
          }
          if (primaryPhoneDigits) {
            const byPhoneList = await fetchFirestoreStoresByPhone(primaryPhoneDigits).catch(() => []);
            for (const cs of byPhoneList) {
              if (cs && isExactCompanyMatch(cs)) {
                cloudCandidates.push({ ...cs, source: 'cloud' });
              }
            }
          }
          if (cloudCandidates.length === 0) {
            const allCloud = await fetchAllFirestoreStoresOnce().catch(() => []);
            for (const cs of allCloud) {
              if (cs && isExactCompanyMatch(cs)) {
                cloudCandidates.push({ ...cs, source: 'cloud' });
              }
            }
          }
          if (cloudCandidates.length > 0) {
            const mergedCloud = mergeStoreRecordsPreferRichProducts<any>(cloudCandidates);
            cloudData = mergedCloud[0] || cloudCandidates[0];
          }
        }

        // 2. Also query Express backend if reachable (strictly matching companyId & phone)
        if (!isStaticPublicHost()) {
          const queryParts = [`companyId=${encodeURIComponent(rec.id)}`, `t=${Date.now()}`];
          if (primaryPhoneDigits) {
            queryParts.push(`phone=${encodeURIComponent(primaryPhoneDigits)}`);
          }
          const res = await fetch(
            `/api/stores/${encodeURIComponent(rec.slug)}?${queryParts.join('&')}`,
            { cache: 'no-store' }
          ).catch(() => null);
          const ct = res?.headers.get('content-type') || '';
          if (res && res.ok && ct.includes('application/json')) {
            const apiJson = await res.json().catch(() => null);
            if (apiJson && !apiJson.isPlaceholder && isExactCompanyMatch(apiJson)) {
              serverData = apiJson;
            }
          }

          if ((!serverData || serverData.isPlaceholder) && primaryPhoneDigits) {
            const phoneRes = await fetch(
              `/api/stores/by-phone/${encodeURIComponent(primaryPhoneDigits)}?t=${Date.now()}`,
              { cache: 'no-store' }
            ).catch(() => null);
            const pct = phoneRes?.headers.get('content-type') || '';
            if (phoneRes && phoneRes.ok && pct.includes('application/json')) {
              const pJson = await phoneRes.json().catch(() => null);
              if (pJson) {
                const candidates = Array.isArray(pJson.matchingStores) ? pJson.matchingStores : [pJson];
                const exactPhoneStore = candidates.find((c: any) => !c?.isPlaceholder && isExactCompanyMatch(c));
                if (exactPhoneStore) {
                  serverData = exactPhoneStore;
                }
              }
            }
          }
        }

        // 3. PublicCatalog fallback if still missing (strictly verified against rec.id + phone)
        if ((!cloudData || cloudData.isPlaceholder) && (!serverData || serverData.isPlaceholder)) {
          const pubFallback = await fetchPublicCatalogFromFirestore(rec.slug).catch(() => null);
          if (pubFallback && isExactCompanyMatch(pubFallback)) {
            cloudData = pubFallback;
          }
        }

        // Choose exact fresher authoritative response without resurrecting old products over a newer 0-product state
        let data: any = null;
        const cloudProds = stripForeignSeedProducts(
          Array.isArray(cloudData?.products) ? cloudData.products : [],
          cloudData?.slug || rec.slug
        );
        const srvOnlyProds = stripForeignSeedProducts(
          Array.isArray(serverData?.products) ? serverData.products : [],
          serverData?.slug || rec.slug
        );
        if (cloudData && !cloudData.isPlaceholder && serverData && !serverData.isPlaceholder) {
          const cloudMs = cloudData.updatedAt ? new Date(cloudData.updatedAt).getTime() : 0;
          const apiMs = serverData.updatedAt ? new Date(serverData.updatedAt).getTime() : 0;
          const base = apiMs > cloudMs ? serverData : cloudData;
          let bestProducts: Product[];
          if (apiMs > cloudMs) {
            bestProducts = srvOnlyProds;
          } else if (cloudMs > apiMs) {
            bestProducts = cloudProds;
          } else {
            bestProducts = cloudProds.length > 0 ? cloudProds : srvOnlyProds;
          }
          data = { ...base, products: bestProducts };
        } else {
          data = (cloudData && !cloudData.isPlaceholder ? cloudData : null) ||
                 (serverData && !serverData.isPlaceholder ? serverData : null) ||
                 serverData ||
                 cloudData;
        }

        if (!data) {
          throw new Error(
            !isFirebaseAdmin
              ? 'Conecte a Nuvem Google acima para consultar os dados atualizados de qualquer celular.'
              : 'Ainda não foi possível localizar os dados sincronizados na nuvem.'
          );
        }

        const srvProducts: Product[] = stripForeignSeedProducts(
          Array.isArray(data?.products) ? data.products : [],
          data?.slug || rec.slug
        );
        const diffs: string[] = [];

        if (data?.isPlaceholder) {
          diffs.push('Loja ainda não enviada à nuvem ou aguardando primeira sincronização.');
        } else {
          if (srvProducts.length !== rec.products.length) {
            diffs.push(`Quantidade diferente: Painel tem ${rec.products.length} e Nuvem/Servidor tem ${srvProducts.length}.`);
          }
          for (const localProd of rec.products) {
            const srvMatch = srvProducts.find(
              (sp) => sp.id === localProd.id || sp.name.trim().toLowerCase() === localProd.name.trim().toLowerCase()
            );
            if (!srvMatch) {
              diffs.push(`Produto "${localProd.name}" ainda não encontrado na nuvem.`);
            } else {
              if (Number(srvMatch.salePrice) !== Number(localProd.salePrice)) {
                diffs.push(
                  `"${localProd.name}": preço local ${formatCurrency(localProd.salePrice)} ≠ nuvem ${formatCurrency(srvMatch.salePrice)}.`
                );
              }
              if (Number(srvMatch.currentStock) !== Number(localProd.currentStock)) {
                diffs.push(
                  `"${localProd.name}": estoque local ${localProd.currentStock} ≠ nuvem ${srvMatch.currentStock}.`
                );
              }
            }
          }
        }

        const resolvedKey = makeRecordKey(data?.company?.id || rec.id, data?.slug || rec.slug);
        let verifiedMapped: CatalogRecord | null = null;
        if (!data?.isPlaceholder) {
          verifiedMapped = {
            ...mapServerStoreToRecord({
              ...data,
              slug: data.slug || rec.slug,
              company: {
                ...rec.company,
                ...(data.company || {}),
                id: data.company?.id || rec.id,
                slug: data.slug || rec.slug
              },
              products: srvProducts
            }),
            source: 'verified'
          };
          setVerifiedRecordsByKey((prev) => ({
            ...prev,
            [rec.recordKey]: verifiedMapped!,
            [verifiedMapped!.recordKey]: verifiedMapped!
          }));
        }

        setServerVerify({
          recordKey: resolvedKey || rec.recordKey,
          sourceRecordKey: rec.recordKey,
          loading: false,
          checkedAt: new Date().toLocaleTimeString('pt-BR'),
          serverUpdatedAt: data?.updatedAt || null,
          serverProducts: srvProducts,
          serverSubscriptionStatus: data?.subscriptionStatus || null,
          isSyncedMatch: diffs.length === 0 && !data?.isPlaceholder,
          diffs
        });

        await refreshServerCatalog();
        return verifiedMapped;
      } catch (err: any) {
        setServerVerify({
          recordKey: rec.recordKey,
          sourceRecordKey: rec.recordKey,
          loading: false,
          serverProducts: [],
          error: err?.message || 'Falha ao consultar nuvem/servidor'
        });
        return null;
      }
    },
    [refreshServerCatalog, isFirebaseAdmin, mapServerStoreToRecord]
  );
  verifyProductsRef.current = verifyProductsOnServer;

  const handleClearSearch = useCallback(() => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    setSearchQuery('');
    setSearchServerRecords([]);
    setServerExtendedMatches([]);
    setSelectedRecordKey('');
    setSelectedRecordId('');
    setPhoneInput('');
    setServerVerify(null);
    setShowQuickCreate(false);
  }, []);

  const handleSearchInputChange = (val: string) => {
    setSearchQuery(val);
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    const clean = val.trim();
    const digits = clean.replace(/\D/g, '');
    if (!clean) {
      setSearchServerRecords([]);
      setServerExtendedMatches([]);
      setShowQuickCreate(false);
      return;
    }
    if (clean.length < 2 && digits.length < 3) {
      setSearchServerRecords([]);
      setServerExtendedMatches([]);
      setShowQuickCreate(false);
      return;
    }
    searchTimerRef.current = setTimeout(() => {
      runServerSearch(clean, false);
    }, 200);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    const clean = searchQuery.trim();
    if (!clean) {
      handleClearSearch();
      return;
    }
    if (searchMatchingRecords.length === 1) {
      const only = searchMatchingRecords[0];
      const matchPh =
        only.registeredPhones.find((rp) => phoneContainsQuery(rp, clean)) ||
        only.registeredPhones[0] ||
        only.company.phone;
      setSelectedRecordKey(only.recordKey);
      setSelectedRecordId(only.id);
      setPhoneInput(matchPh ? formatPhoneQuick(matchPh) || matchPh : '');
      void verifyProductsOnServer(only);
    }
    void runServerSearch(clean, true);
  };

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  // Live filtered companies matching searchQuery (works on partial numbers >= 3 digits, no DDD, or company name >= 2 chars)
  const isSearchActive = searchQuery.trim().length >= 2 || searchQuery.replace(/\D/g, '').length >= 3;

  const searchMatchingRecords = useMemo<CatalogRecord[]>(() => {
    if (!isSearchActive) return [];
    const q = searchQuery.trim();
    const qDigits = q.replace(/\D/g, '');
    const qFold = foldSearchText(q);
    const qNormSlug = sanitizeSlug(q);

    return catalogRecords.filter((rec) => {
      if (qDigits.length >= 3) {
        const sellerPhones = Array.isArray(rec.paymentSettings?.sellers)
          ? rec.paymentSettings.sellers.map((s) => s?.whatsapp || '')
          : [];
        const pixPhone =
          rec.paymentSettings?.pixKeyType === 'PHONE' && rec.paymentSettings?.pixKey
            ? rec.paymentSettings.pixKey
            : '';
        const allPhones = [
          ...rec.registeredPhones,
          rec.company.phone || '',
          rec.paymentSettings?.merchantWhatsapp || '',
          rec.activeSeller?.whatsapp || '',
          ...sellerPhones,
          pixPhone
        ].filter(Boolean);
        if (allPhones.some((p) => phoneContainsQuery(p, qDigits))) return true;
      }
      if (qFold.length >= 2) {
        const candidateNames = [
          rec.company.name,
          rec.paymentSettings?.merchantName,
          rec.company.ownerName,
          rec.activeSeller?.name,
          ...(Array.isArray(rec.paymentSettings?.sellers)
            ? rec.paymentSettings.sellers.map((s) => s?.name || '')
            : [])
        ]
          .map(foldSearchText)
          .filter(Boolean);

        if (
          candidateNames.some((n) => n.includes(qFold)) ||
          (qNormSlug && rec.slug.includes(qNormSlug))
        ) {
          return true;
        }
      }
      return false;
    });
  }, [isSearchActive, searchQuery, catalogRecords]);

  // Also search extendedTrialClients (localStorage + Context + server) so Admin sees EVERY registered/expired number & name in the app
  const matchingExtendedTrialClients = useMemo(() => {
    if (!isSearchActive) return [];
    let rawLocalExtended: any[] = [];
    try {
      const saved = localStorage.getItem('appvendas_extended_trial_clients_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) rawLocalExtended = parsed;
      }
    } catch {}

    const mergedMap = new Map<string, any>();
    for (const c of [...(extendedTrialClients || []), ...rawLocalExtended, ...(serverExtendedMatches || [])]) {
      if (!c) continue;
      const clientName = String(c.clientName || c.name || 'Cliente').trim();
      const clientPhone = String(c.clientPhone || c.phone || '').trim();
      const key = normalizePhoneDigits(clientPhone) || foldSearchText(clientName) || String(c.id || '');
      if (!key) continue;
      if (!mergedMap.has(key)) {
        mergedMap.set(key, { ...c, clientName, clientPhone });
      }
    }

    const q = searchQuery.trim();
    const qDigits = q.replace(/\D/g, '');
    const qFold = foldSearchText(q);
    return Array.from(mergedMap.values()).filter((c) => {
      const phoneMatch = qDigits.length >= 3 && phoneContainsQuery(c.clientPhone, qDigits);
      const nameMatch = qFold.length >= 2 && foldSearchText(c.clientName || '').includes(qFold);
      if (!phoneMatch && !nameMatch) return false;
      const alreadyHasStore = searchMatchingRecords.some((r) =>
        r.registeredPhones.some((rp) => phonesMatch(rp, c.clientPhone)) ||
        (foldSearchText(r.company?.name) && foldSearchText(r.company?.name) === foldSearchText(c.clientName))
      );
      return !alreadyHasStore;
    });
  }, [isSearchActive, searchQuery, extendedTrialClients, serverExtendedMatches, searchMatchingRecords]);

  // Active target company record (ONLY populated after Admin searches & selects a company)
  const selectedRecord = useMemo<CatalogRecord | null>(() => {
    if (!selectedRecordKey && !selectedRecordId) return null;
    return (
      catalogRecords.find((r) => r.recordKey === selectedRecordKey) ||
      (selectedRecordId && selectedRecordId !== DEFAULT_COMPANY_ID
        ? catalogRecords.find((r) => r.id === selectedRecordId)
        : null) ||
      null
    );
  }, [catalogRecords, selectedRecordKey, selectedRecordId]);

  const selectedClassification = useMemo<StorePaymentClassification | null>(() => {
    if (!selectedRecord) return null;
    return getRecordClassification(selectedRecord);
  }, [selectedRecord, getRecordClassification]);

  // Handler for selecting a searched company (automatically triggers exact cloud/server product verification)
  const handleSelectCompany = (recordKey: string, overridePhone?: string) => {
    setSelectedRecordKey(recordKey);
    const rec = catalogRecords.find((r) => r.recordKey === recordKey);
    setSelectedRecordId(rec?.id || '');
    if (rec) {
      const primaryPhone =
        overridePhone ||
        rec.registeredPhones[0] ||
        rec.activeSeller?.whatsapp ||
        rec.paymentSettings?.merchantWhatsapp ||
        rec.company?.phone ||
        '';
      setPhoneInput(primaryPhone ? formatPhoneQuick(primaryPhone) || primaryPhone : '');
      void verifyProductsOnServer(rec);
    } else {
      setPhoneInput(overridePhone ? formatPhoneQuick(overridePhone) || overridePhone : '');
    }
  };

  const handleQuickCreateFromSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickStoreName.trim();
    const cleanPhone = quickStorePhone.trim() || searchQuery.trim();
    if (!cleanName || normalizePhoneDigits(cleanPhone).length < 8) {
      showToast('error', 'Dados Obrigatórios', 'Informe o nome da empresa e um celular válido com DDD.');
      return;
    }

    let subOverride: StoreSubscriptionSnapshot;
    if (quickStoreStatus === 'TRIAL_EXPIRED_UNPAID') {
      subOverride = {
        isSubscribed: false,
        trialStartDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        trialDurationDays: 2,
        planName: 'Plano Pro (2 Dias Grátis de Teste)'
      };
    } else if (quickStoreStatus === 'PAID') {
      subOverride = {
        isSubscribed: true,
        trialStartDate: new Date().toISOString(),
        trialDurationDays: 2,
        activatedAt: new Date().toISOString(),
        subscriptionExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        planName: 'Plano Pro Mensal',
        lastPaymentRef: `PIX-ADMIN-TESTE-${Date.now()}`
      };
    } else {
      subOverride = {
        isSubscribed: false,
        trialStartDate: new Date().toISOString(),
        trialDurationDays: 2,
        planName: 'Plano Pro (2 Dias Grátis de Teste)'
      };
    }

    const created = createCompany({
      name: cleanName,
      phone: cleanPhone,
      password: quickStorePassword.trim() || '1234',
      subscriptionOverride: subOverride
    });
    setShowQuickCreate(false);
    setQuickStoreName('');
    setQuickStorePhone('');
    setQuickStorePassword('');
    const nextKey = makeRecordKey(created.id, created.slug || created.name);
    setSelectedRecordKey(nextKey);
    setSelectedRecordId(created.id);
    setPhoneInput(formatPhoneQuick(cleanPhone) || cleanPhone);
    setTimeout(() => {
      refreshServerCatalog();
    }, 350);
    showToast('success', 'Empresa Cadastrada!', `"${created.name}" foi vinculada ao celular ${formatPhoneQuick(cleanPhone)}.`);
  };

  const handleForceSyncSelectedToServer = async (rec: CatalogRecord) => {
    setIsSyncingStore(true);
    try {
      const ok = await syncStoreToServer(
        rec.company,
        rec.paymentSettings,
        rec.activeSeller || undefined,
        rec.products,
        {
          setAsActive: false,
          subscriptionStatus: rec.subscriptionStatus || undefined
        }
      );
      if (ok) {
        showToast('success', 'Sincronizado!', `"${rec.company.name}" atualizada com ${rec.products.length} produtos.`);
      }
      await verifyProductsOnServer(rec);
    } finally {
      setIsSyncingStore(false);
    }
  };

  // Effective phone to embed in share URL
  const effectivePhone = useMemo(() => {
    const cleanTyped = normalizePhoneDigits(phoneInput);
    if (cleanTyped.length >= 8) return cleanTyped;
    if (selectedRecord?.registeredPhones[0]) return selectedRecord.registeredPhones[0];
    return (
      selectedRecord?.activeSeller?.whatsapp ||
      selectedRecord?.paymentSettings?.merchantWhatsapp ||
      selectedRecord?.company?.phone ||
      ''
    );
  }, [phoneInput, selectedRecord]);

  const isPhoneLinkedToSelected = useMemo(() => {
    const cleanTyped = normalizePhoneDigits(phoneInput);
    if (cleanTyped.length < 8 || !selectedRecord) return false;
    return (
      selectedRecord.registeredPhones.some((rp) => phonesMatch(rp, cleanTyped)) ||
      phonesMatch(selectedRecord.company?.phone, cleanTyped) ||
      phonesMatch(selectedRecord.paymentSettings?.merchantWhatsapp, cleanTyped) ||
      phonesMatch(selectedRecord.activeSeller?.whatsapp, cleanTyped)
    );
  }, [phoneInput, selectedRecord]);

  const resolvedSelectedCompany = useMemo(() => {
    if (!selectedRecord) return null;
    return { ...selectedRecord.company, slug: selectedRecord.slug };
  }, [selectedRecord]);

  // Build clean company URL + full payload URL for internal server binding
  const cleanDirectUrl = useMemo(() => {
    if (!selectedRecord || !resolvedSelectedCompany) return '';
    return buildStoreCleanUrl(resolvedSelectedCompany, selectedRecord.paymentSettings);
  }, [selectedRecord, resolvedSelectedCompany]);

  const isVerifyActiveForSelected = Boolean(
    selectedRecord &&
    serverVerify &&
    (serverVerify.recordKey === selectedRecord.recordKey || serverVerify.sourceRecordKey === selectedRecord.recordKey)
  );

  const selectedExactProducts = useMemo<Product[]>(() => {
    if (!selectedRecord) return [];
    if (isVerifyActiveForSelected && serverVerify && !serverVerify.loading && !serverVerify.error) {
      return Array.isArray(serverVerify.serverProducts) ? serverVerify.serverProducts : [];
    }
    const verifiedRec = verifiedRecordsByKey[selectedRecord.recordKey] || selectedRecord;
    return Array.isArray(verifiedRec.products) ? verifiedRec.products : [];
  }, [selectedRecord, isVerifyActiveForSelected, serverVerify, verifiedRecordsByKey]);

  const directShareUrl = useMemo(() => {
    if (!selectedRecord || !resolvedSelectedCompany) return '';
    return buildStoreShareUrl(
      resolvedSelectedCompany,
      selectedRecord.paymentSettings,
      selectedRecord.activeSeller || undefined,
      selectedExactProducts,
      effectivePhone || undefined
    );
  }, [selectedRecord, resolvedSelectedCompany, selectedExactProducts, effectivePhone]);

  // Live store URL on the active origin (works immediately on preview & dev server)
  const liveOriginStoreUrl = useMemo(() => {
    if (!selectedRecord) return '';
    if (typeof window === 'undefined' || !window.location?.origin) return cleanDirectUrl;
    const base = `${window.location.origin}/loja/${encodeURIComponent(selectedRecord.slug)}`;
    return selectedRecord.id
      ? `${base}?empresa=${encodeURIComponent(selectedRecord.id)}`
      : base;
  }, [selectedRecord, cleanDirectUrl]);

  const regenerateShortLink = useCallback(
    async (forceRefresh = false) => {
      if (!selectedRecord || !resolvedSelectedCompany || !directShareUrl) return;
      if (forceRefresh) {
        setIsSyncingStore(true);
        await refreshServerCatalog();
        if (isSearchActive) {
          await runServerSearch(searchQuery, false);
        }
        await verifyProductsOnServer(selectedRecord);
        setIsSyncingStore(false);
      }

      setIsGeneratingLink(true);
      try {
        const res = await shortenUrl(directShareUrl, resolvedSelectedCompany.name, {
          company: resolvedSelectedCompany,
          paymentSettings: selectedRecord.paymentSettings,
          activeSeller: selectedRecord.activeSeller || undefined,
          products: selectedExactProducts,
          zap: effectivePhone || undefined
        });
        setShortUrl(res && !res.includes('?p=') ? res : cleanDirectUrl);
        if (forceRefresh) {
          showToast(
            'success',
            'Lista e Links Atualizados!',
            `${resolvedSelectedCompany.name} com ${selectedExactProducts.length} produtos confirmados.`
          );
        }
      } catch {
        setShortUrl(cleanDirectUrl);
      } finally {
        setIsGeneratingLink(false);
      }
    },
    [selectedRecord, resolvedSelectedCompany, directShareUrl, cleanDirectUrl, effectivePhone, selectedExactProducts, refreshServerCatalog, isSearchActive, runServerSearch, searchQuery, verifyProductsOnServer, showToast]
  );

  useEffect(() => {
    let active = true;
    if (!selectedRecord || !resolvedSelectedCompany || !directShareUrl) {
      setShortUrl('');
      return;
    }
    setIsGeneratingLink(true);
    shortenUrl(directShareUrl, resolvedSelectedCompany.name, {
      company: resolvedSelectedCompany,
      paymentSettings: selectedRecord.paymentSettings,
      activeSeller: selectedRecord.activeSeller || undefined,
      products: selectedExactProducts,
      zap: effectivePhone || undefined
    })
      .then((res) => {
        if (active) setShortUrl(res && !res.includes('?p=') ? res : cleanDirectUrl);
      })
      .catch(() => {
        if (active) setShortUrl(cleanDirectUrl);
      })
      .finally(() => {
        if (active) setIsGeneratingLink(false);
      });
    return () => {
      active = false;
    };
  }, [selectedRecord?.recordKey, resolvedSelectedCompany, directShareUrl, cleanDirectUrl, effectivePhone, selectedExactProducts]);

  const finalShareUrl = shortUrl && !shortUrl.includes('?p=') ? shortUrl : cleanDirectUrl;

  const shareMessage = useMemo(() => {
    if (!selectedRecord || !resolvedSelectedCompany || !finalShareUrl) return '';
    return buildStoreShareMessage(
      resolvedSelectedCompany,
      finalShareUrl,
      selectedRecord.activeSeller || undefined,
      selectedRecord.paymentSettings,
      selectedExactProducts
    );
  }, [selectedRecord, resolvedSelectedCompany, finalShareUrl, selectedExactProducts]);

  const whatsappShareHref = useMemo(() => {
    if (!shareMessage) return '#';
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(shareMessage)}`;
  }, [shareMessage]);

  const whatsappDirectPhoneHref = useMemo(() => {
    if (!shareMessage) return '#';
    const waDigits = toWhatsappDigits(effectivePhone);
    if (!waDigits) return whatsappShareHref;
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(shareMessage)}`;
  }, [shareMessage, effectivePhone, whatsappShareHref]);

  const telegramShareHref = useMemo(() => {
    if (!finalShareUrl) return '#';
    const caption = `Confira o catálogo da ${selectedRecord?.company?.name || 'loja'}:`;
    return `https://t.me/share/url?url=${encodeURIComponent(finalShareUrl)}&text=${encodeURIComponent(caption)}`;
  }, [finalShareUrl, selectedRecord]);

  const facebookShareHref = useMemo(() => {
    if (!finalShareUrl) return '#';
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(finalShareUrl)}`;
  }, [finalShareUrl]);

  const handleLoadRecordInWorkspace = async (rec: CatalogRecord) => {
    setLoadingWorkspaceKey(rec.recordKey);
    try {
      const cachedVerified = verifiedRecordsByKey[rec.recordKey];
      const isMatchedLiveVerify = Boolean(
        serverVerify &&
        (serverVerify.recordKey === rec.recordKey || serverVerify.sourceRecordKey === rec.recordKey) &&
        !serverVerify.loading &&
        !serverVerify.error
      );

      let targetRec: CatalogRecord = cachedVerified || rec;
      let exactProducts: Product[] = stripForeignSeedProducts(
        isMatchedLiveVerify && serverVerify
          ? (Array.isArray(serverVerify.serverProducts) ? serverVerify.serverProducts : [])
          : (Array.isArray(targetRec.products) ? targetRec.products : []),
        targetRec.slug
      );

      // Always verify live cloud/server products before loading if not just verified on this exact record
      if (!isMatchedLiveVerify) {
        const liveVerified = await verifyProductsOnServer(rec);
        if (liveVerified) {
          targetRec = liveVerified;
          exactProducts = stripForeignSeedProducts(
            Array.isArray(liveVerified.products) ? liveVerified.products : [],
            liveVerified.slug
          );
        }
      }

      loadCatalogStoreForAdminTest({
        company: { ...targetRec.company, slug: targetRec.slug },
        paymentSettings: targetRec.paymentSettings,
        activeSeller: targetRec.activeSeller,
        products: exactProducts,
        subscriptionStatus: targetRec.subscriptionStatus || undefined
      });
      showToast(
        'success',
        'Empresa Carregada na Área Restrita!',
        `"${targetRec.company.name}" (${exactProducts.length} produtos exatos) vinculada agora na Área Restrita e na Loja.`
      );
      if (onStoreLoadedForTest) {
        onStoreLoadedForTest();
      }
    } finally {
      setLoadingWorkspaceKey('');
    }
  };

  const handleCopyLink = async () => {
    if (!finalShareUrl) return;
    const ok = await copyTextToClipboard(finalShareUrl);
    if (ok) {
      setCopiedLink(true);
      showToast('success', 'Link de Teste Copiado!', 'Link atualizado com produtos e celular copiado.');
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleCopyMessage = async () => {
    if (!shareMessage) return;
    const ok = await copyTextToClipboard(shareMessage);
    if (ok) {
      setCopiedMsg(true);
      showToast('success', 'Mensagem Copiada!', 'Texto completo para WhatsApp e redes sociais copiado.');
      setTimeout(() => setCopiedMsg(false), 2500);
    }
  };

  const handleNativeSocialShare = async () => {
    if (!selectedRecord || !finalShareUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Catálogo ${selectedRecord.company.name}`,
          text: shareMessage,
          url: finalShareUrl
        });
        showToast('success', 'Compartilhado!', 'Catálogo enviado para a rede social selecionada.');
        return;
      } catch {
        // user canceled or fallback
      }
    }
    await handleCopyMessage();
  };

  const phoneCleanDigits = normalizePhoneDigits(phoneInput);

  return (
    <div
      data-testid="admin-share-test-panel"
      className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-cyan-500/40 shadow-lg space-y-4"
    >
      {/* Cabeçalho da Área de Teste (Somente Pesquisa — Sem Listagens) */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-black text-sm sm:text-base text-white">
                Pesquisa de Empresa &amp; Conferência de Produtos
              </h4>
              <span className="text-[10px] px-2 py-0.5 bg-cyan-500/20 text-cyan-300 rounded-md font-bold uppercase tracking-wider border border-cyan-400/30">
                Somente Pesquisa • Área Restrita
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Pesquise pelo número de celular ou nome da empresa (inclusive quem não pagou após os 2 dias grátis) para conferir se os produtos vinculados estão corretos.
            </p>
          </div>
        </div>

        {selectedRecord && (
          <button
            type="button"
            onClick={() => regenerateShortLink(true)}
            disabled={isLoadingCatalog || isSyncingStore}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-xl text-[11px] font-bold border border-cyan-500/30 flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCatalog || isSyncingStore ? 'animate-spin' : ''}`} />
            <span>{isSyncingStore ? 'Sincronizando...' : 'Atualizar Dados & Link'}</span>
          </button>
        )}
      </div>

      {/* Conexão Google Cloud Automática para Receber Cadastros do Instagram & Outros Celulares */}
      {isFirebaseAdmin ? (
        <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs">
            <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold text-emerald-200">
              Nuvem Google Conectada ({firebaseAdminEmail}) — Recebendo cadastros do Instagram em tempo real
            </span>
          </div>
          <button
            type="button"
            onClick={() => void signOutFirebaseAdmin()}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            <span>Desconectar Google</span>
          </button>
        </div>
      ) : (
        <div className="bg-amber-950/50 border-2 border-amber-400/60 rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Cloud className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-black text-amber-200">
                Conecte sua Conta Google para buscar cadastros do Instagram e de outros celulares
              </p>
              <p className="text-[11px] text-amber-100/80">
                Os lojistas sincronizam automático na nuvem; entre uma vez com <strong>marciaalves050709@gmail.com</strong> para liberar a busca aqui.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signInFirebaseAdmin()}
            className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-md shrink-0 transition-all"
          >
            <LogIn className="w-4 h-4" />
            <span>Conectar Nuvem Google</span>
          </button>
        </div>
      )}

      {/* BARRA DE PESQUISA DEDICADA POR CELULAR OU EMPRESA */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-slate-950/90 border-2 border-cyan-500/50 rounded-2xl p-3.5 space-y-3"
      >
        <label
          htmlFor="admin-test-phone-search"
          className="text-[11px] font-black text-cyan-300 uppercase tracking-wider flex items-center justify-between gap-2 flex-wrap"
        >
          <span className="flex items-center gap-1.5">
            <Search className="w-4 h-4" />
            Pesquisar Empresa pelo Celular ou Nome
          </span>
          {isSearchingServer && (
            <span className="text-[10px] text-amber-300 animate-pulse font-bold">
              Pesquisando no servidor...
            </span>
          )}
        </label>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="admin-test-phone-search"
              data-testid="admin-test-phone-search"
              type="search"
              inputMode="text"
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              placeholder="Digite o nome da empresa ou celular (ex: Loja da Ana ou 91993192405)..."
              className="w-full pl-9 pr-8 py-2.5 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-xl text-xs sm:text-sm font-bold text-white outline-none"
            />
            {(searchQuery || selectedRecord) && (
              <button
                type="button"
                onClick={handleClearSearch}
                title="Limpar pesquisa"
                className="p-1 text-slate-400 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            className="px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shrink-0 transition-all"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Pesquisar</span>
          </button>
        </div>

        {!isSearchActive && !selectedRecord && (
          <p className="text-[11px] text-slate-400">
            Digite ao menos 2 letras do nome da empresa ou 3 números do celular para localizar o cadastro, checar se pagou ou venceu os 2 dias grátis e conferir os produtos vinculados.
          </p>
        )}

        {/* Resultados imediatos da pesquisa */}
        {isSearchActive && (
          <div className="space-y-2 pt-1 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-slate-300">
                {searchMatchingRecords.length + matchingExtendedTrialClients.length > 0
                  ? `${searchMatchingRecords.length + matchingExtendedTrialClients.length} cadastro${searchMatchingRecords.length + matchingExtendedTrialClients.length === 1 ? '' : 's'} encontrado${searchMatchingRecords.length + matchingExtendedTrialClients.length === 1 ? '' : 's'} para "${searchQuery.trim()}":`
                  : `Nenhuma empresa encontrada para "${searchQuery.trim()}".`}
              </span>
              {searchMatchingRecords.length + matchingExtendedTrialClients.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const digits = searchQuery.replace(/\D/g, '');
                    setQuickStorePhone(digits.length >= 8 ? formatPhoneQuick(digits) || digits : '');
                    setShowQuickCreate((v) => !v);
                  }}
                  className="text-[11px] font-black text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Cadastrar Nova Empresa com este Número</span>
                </button>
              )}
            </div>

            {searchMatchingRecords.length + matchingExtendedTrialClients.length === 0 && !isSearchingServer && (
              <p className="text-[11px] text-amber-200/90 bg-amber-950/35 border border-amber-500/30 rounded-xl px-3 py-2">
                {!isFirebaseAdmin
                  ? 'A Nuvem Google ainda não está conectada nesta sessão. Clique em "Conectar Nuvem Google" acima (com marciaalves050709@gmail.com) para buscar automaticamente empresas cadastradas pelo Instagram ou em outros celulares.'
                  : serverBackendReachable
                  ? 'Nenhum cadastro com este nome ou celular foi enviado para a nuvem ainda. Peça ao lojista para atualizar a página caso o cadastro seja muito antigo, ou vincule manualmente no botão acima.'
                  : 'Nuvem conectada, mas este número ou empresa ainda não apareceu sincronizado. Se o cadastro foi feito antes desta atualização, peça para a pessoa abrir o link novamente para enviar os dados.'}
              </p>
            )}

            {searchMatchingRecords.length > 0 && (
              <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                {searchMatchingRecords.map((rec) => {
                  const isActiveRec = rec.recordKey === selectedRecord?.recordKey;
                  const cls = getRecordClassification(rec);
                  const badgeStyle =
                    cls.statusKey === 'ADMIN'
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40'
                      : cls.statusKey === 'PAID'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                      : cls.statusKey === 'TRIAL_ACTIVE'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      : 'bg-rose-500/20 text-rose-200 border border-rose-400/40';
                  const matchedPhone =
                    rec.registeredPhones.find((rp) => phoneContainsQuery(rp, searchQuery)) ||
                    rec.registeredPhones[0] ||
                    rec.company.phone;
                  return (
                    <div
                      key={`search-${rec.recordKey}`}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 flex-wrap transition-all ${
                        isActiveRec
                          ? 'bg-cyan-500/15 border-cyan-400'
                          : 'bg-slate-900 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black text-white">{rec.company.name}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${badgeStyle}`}>
                            {cls.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                            {rec.products.length} prod
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">/loja/{rec.slug}</span>
                        </div>
                        <div className="text-[11px] text-cyan-300 font-mono font-bold flex items-center gap-1.5 flex-wrap">
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>
                            {rec.registeredPhones.length > 0
                              ? rec.registeredPhones.map((p) => formatPhoneQuick(p) || p).join(' • ')
                              : formatPhoneQuick(matchedPhone) || 'Sem celular vinculado'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleSelectCompany(rec.recordKey, matchedPhone)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all ${
                            isActiveRec
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          <Server className="w-3 h-3" />
                          <span>{isActiveRec ? 'Conferindo Abaixo' : 'Conferir Produtos & Link'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={loadingWorkspaceKey === rec.recordKey}
                          onClick={() => void handleLoadRecordInWorkspace(rec)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all disabled:opacity-60"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>{loadingWorkspaceKey === rec.recordKey ? 'Abrindo...' : 'Abrir na Restrita'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Clientes encontrados na lista de Liberação +2 Dias (ativos ou vencidos) */}
            {matchingExtendedTrialClients.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider block">
                  Números / Empresas Cadastrados no Teste (+2 Dias):
                </span>
                {matchingExtendedTrialClients.map((client) => {
                  const isExpired = client.expiresAt ? new Date(client.expiresAt).getTime() <= Date.now() : false;
                  return (
                    <div
                      key={client.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 flex-wrap ${
                        isExpired ? 'bg-rose-950/35 border-rose-500/40' : 'bg-amber-950/30 border-amber-500/40'
                      }`}
                    >
                      <div className="text-xs flex items-center gap-2 flex-wrap">
                        <span className="font-black text-white">{client.clientName}</span>
                        <span className="font-mono text-amber-200">{formatPhoneQuick(client.clientPhone) || client.clientPhone}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                            isExpired
                              ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                              : 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                          }`}
                        >
                          {isExpired ? 'Teste 2d Vencido • Não Pagou' : 'Em Teste (+2d)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickStoreName(client.clientName);
                          setQuickStorePhone(formatPhoneQuick(client.clientPhone) || client.clientPhone);
                          setQuickStoreStatus(isExpired ? 'TRIAL_EXPIRED_UNPAID' : 'TRIAL_ACTIVE');
                          setShowQuickCreate(true);
                        }}
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>Abrir / Vincular Loja</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Formulário rápido para cadastrar empresa se o número pesquisado ainda não existir */}
        {showQuickCreate && (
          <div className="p-3 bg-slate-900 border border-cyan-500/40 rounded-xl space-y-2.5 mt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                Cadastrar Nova Empresa com Celular na Área de Teste
              </span>
              <button
                type="button"
                onClick={() => setShowQuickCreate(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <input
                type="text"
                value={quickStoreName}
                onChange={(e) => setQuickStoreName(e.target.value)}
                placeholder="Nome da Empresa *"
                className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-bold text-white outline-none focus:border-cyan-400"
              />
              <input
                type="tel"
                value={quickStorePhone}
                onChange={(e) => setQuickStorePhone(e.target.value)}
                placeholder="Celular com DDD *"
                className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono font-bold text-white outline-none focus:border-cyan-400"
              />
              <input
                type="text"
                value={quickStorePassword}
                onChange={(e) => setQuickStorePassword(e.target.value)}
                placeholder="Senha (padrão 1234)"
                className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono font-bold text-white outline-none focus:border-cyan-400"
              />
              <select
                value={quickStoreStatus}
                onChange={(e) => setQuickStoreStatus(e.target.value as any)}
                className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-bold text-amber-200 outline-none focus:border-cyan-400"
              >
                <option value="TRIAL_ACTIVE">Não Pagou • Teste 2 Dias Ativo</option>
                <option value="TRIAL_EXPIRED_UNPAID">Não Pagou • Teste 2 Dias Vencido</option>
                <option value="PAID">Pago • Assinatura Ativa</option>
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleQuickCreateFromSearch}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Salvar e Vincular Celular</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Status de Vínculo Celular ↔ Empresa ↔ Pagamento / Teste 2 Dias ↔ Produtos (somente após pesquisar/selecionar) */}
      {selectedRecord && (
        <div
          data-testid="admin-selected-company-card"
          className={`p-3.5 rounded-xl border flex flex-col gap-3 ${
            selectedClassification?.isTrialExpired
              ? 'bg-rose-950/35 border-rose-500/50'
              : selectedClassification?.isInTrial
              ? 'bg-amber-950/35 border-amber-500/45'
              : selectedRecord.products.length > 0 && (phoneCleanDigits.length < 8 || isPhoneLinkedToSelected)
              ? 'bg-emerald-950/50 border-emerald-500/40'
              : 'bg-amber-950/40 border-amber-500/40'
          }`}
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {selectedClassification?.isTrialExpired ? (
                <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              ) : selectedClassification?.isInTrial ? (
                <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              ) : selectedRecord.products.length > 0 && (phoneCleanDigits.length < 8 || isPhoneLinkedToSelected) ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-black text-white flex items-center gap-2 flex-wrap">
                  <span>Empresa: {selectedRecord.company.name}</span>
                  {selectedClassification && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1 ${
                        selectedClassification.statusKey === 'ADMIN'
                          ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                          : selectedClassification.statusKey === 'PAID'
                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                          : selectedClassification.statusKey === 'TRIAL_ACTIVE'
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                          : 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                      }`}
                    >
                      <CreditCard className="w-3 h-3" />
                      <span>{selectedClassification.label}</span>
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    {selectedExactProducts.length} produto{selectedExactProducts.length === 1 ? '' : 's'}
                  </span>
                  {effectivePhone && (
                    <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[10px] font-mono font-bold">
                      WhatsApp: {formatPhoneQuick(effectivePhone) || effectivePhone}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300">
                  {selectedClassification?.isUnpaid
                    ? `Empresa sem pagamento (${selectedClassification.isTrialExpired ? 'teste grátis de 2 dias vencido' : 'dentro do período de teste de 2 dias'}). Você pode abrir na Área Restrita para cadastrar/editar produtos e checar abaixo se está atualizando no servidor.`
                    : phoneCleanDigits.length >= 8 && !isPhoneLinkedToSelected
                    ? `Atenção: o número digitado ainda não está vinculado ao cadastro de "${selectedRecord.company.name}". O link abaixo usará este número para teste.`
                    : selectedExactProducts.length === 0
                    ? 'Esta empresa ainda não possui produtos cadastrados.'
                    : 'Catálogo isolado e atualizado! O link entrega apenas os produtos e o celular desta empresa.'}
                </p>
                {selectedRecord.registeredPhones.length > 0 && (
                  <p className="text-[10px] text-cyan-300 font-mono">
                    Números vinculados: {selectedRecord.registeredPhones.map((p) => formatPhoneQuick(p) || p).join(' • ')}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
                  {selectedRecord.company.createdAt && (
                    <span>Cadastro: {new Date(selectedRecord.company.createdAt).toLocaleString('pt-BR')}</span>
                  )}
                  {selectedRecord.updatedAt && (
                    <span>Última atualização: {new Date(selectedRecord.updatedAt).toLocaleString('pt-BR')}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="admin-verify-server-products-btn"
                onClick={() => verifyProductsOnServer(selectedRecord)}
                disabled={serverVerify?.loading && serverVerify.recordKey === selectedRecord.recordKey}
                className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm disabled:opacity-60"
                title="Consulta o servidor ao vivo e confirma se os produtos desta loja estão atualizando corretamente"
              >
                <Server className={`w-3.5 h-3.5 ${serverVerify?.loading && serverVerify.recordKey === selectedRecord.recordKey ? 'animate-pulse' : ''}`} />
                <span>
                  {serverVerify?.loading && serverVerify.recordKey === selectedRecord.recordKey
                    ? 'Verificando...'
                    : 'Verificar Produtos no Servidor'}
                </span>
              </button>

              <button
                type="button"
                disabled={loadingWorkspaceKey === selectedRecord.recordKey}
                onClick={() => void handleLoadRecordInWorkspace(selectedRecord)}
                className="px-3 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm disabled:opacity-60"
                title="Abrir os produtos, custos, estoque e configurações desta empresa na Área Restrita"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{loadingWorkspaceKey === selectedRecord.recordKey ? 'Abrindo...' : 'Testar / Editar na Área Restrita'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedRecordKey('');
                  setPhoneInput('');
                  setServerVerify(null);
                }}
                title="Fechar esta empresa e fazer outra pesquisa"
                className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer border border-slate-700"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpar</span>
              </button>
            </div>
          </div>

          {/* Campo editável apenas para o celular da empresa pesquisada */}
          <div className="pt-2.5 border-t border-white/10">
            <label
              htmlFor="admin-test-phone-input"
              className="text-[10px] font-bold text-cyan-300 uppercase tracking-wider mb-1 flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5" />
              Celular da Empresa para o Link de Teste
            </label>
            <input
              id="admin-test-phone-input"
              type="tel"
              inputMode="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="(00) 00000-0000"
              className="w-full sm:max-w-xs px-3 py-2 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-xl text-xs font-mono font-bold text-white outline-none tracking-wide"
            />
          </div>
        </div>
      )}

      {/* RESULTADO DA VERIFICAÇÃO AO VIVO DE PRODUTOS NO SERVIDOR */}
      {isVerifyActiveForSelected && serverVerify && (
        <div
          data-testid="admin-server-verify-box"
          className={`p-3.5 rounded-xl border space-y-2.5 ${
            serverVerify.loading
              ? 'bg-slate-950 border-cyan-500/40'
              : serverVerify.error
              ? 'bg-rose-950/40 border-rose-500/50'
              : serverVerify.isSyncedMatch
              ? 'bg-emerald-950/40 border-emerald-500/50'
              : 'bg-amber-950/40 border-amber-500/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black text-white flex items-center gap-1.5">
              <Server className="w-4 h-4 text-cyan-300" />
              Conferência Ao Vivo no Servidor ({selectedRecord.company.name})
            </span>
            {serverVerify.checkedAt && (
              <span className="text-[10px] text-slate-300 font-mono">
                Checado às {serverVerify.checkedAt}
              </span>
            )}
          </div>

          {serverVerify.loading ? (
            <p className="text-xs text-cyan-300 animate-pulse">
              Consultando catálogo salvo no servidor para "{selectedRecord.company.name}"...
            </p>
          ) : serverVerify.error ? (
            <p className="text-xs text-rose-300">Erro ao verificar no servidor: {serverVerify.error}</p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                <span className={serverVerify.isSyncedMatch ? 'text-emerald-300 font-black' : 'text-amber-200 font-bold'}>
                  {serverVerify.isSyncedMatch
                    ? `✅ Produtos atualizando corretamente no servidor (${serverVerify.serverProducts.length} produto${serverVerify.serverProducts.length === 1 ? '' : 's'} confirmados)!`
                    : `⚠️ Encontradas diferenças entre o painel e o servidor (${serverVerify.serverProducts.length} no servidor).`}
                </span>
                {serverVerify.serverUpdatedAt && (
                  <span className="text-[10px] text-slate-300 font-mono">
                    Servidor atualizado em: {new Date(serverVerify.serverUpdatedAt).toLocaleString('pt-BR')}
                  </span>
                )}
              </div>

              {Array.isArray(serverVerify.diffs) && serverVerify.diffs.length > 0 && (
                <div className="space-y-1.5">
                  <ul className="list-disc list-inside text-[11px] text-amber-200 space-y-0.5">
                    {serverVerify.diffs.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => handleForceSyncSelectedToServer(selectedRecord)}
                    disabled={isSyncingStore}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-[11px] font-black cursor-pointer"
                  >
                    Enviar Produtos do Painel para o Servidor Agora
                  </button>
                </div>
              )}

              {serverVerify.serverProducts.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pt-1">
                  {serverVerify.serverProducts.map((sp) => (
                    <div
                      key={`srv-${sp.id}`}
                      className="px-2.5 py-1.5 bg-slate-900/90 border border-slate-700 rounded-lg flex items-center justify-between gap-2"
                    >
                      <span className="text-[11px] font-semibold text-white truncate">{sp.name}</span>
                      <span className="text-[11px] font-black text-emerald-300 font-mono shrink-0">
                        {formatCurrency(sp.salePrice)} • Est: {sp.currentStock}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Lista de Produtos que serão enviados no Link */}
      {selectedRecord && (
        <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-emerald-400" />
              Produtos desta empresa ({selectedExactProducts.length})
            </span>
            <span className="text-[10px] text-emerald-300 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Slug: /loja/{selectedRecord.slug}
            </span>
          </div>

          {selectedExactProducts.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-400 border border-dashed border-slate-700 rounded-lg">
              Nenhum produto cadastrado nesta empresa.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {selectedExactProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-white truncate">{prod.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-slate-400 font-mono">
                      Est: {prod.currentStock}
                    </span>
                    <span className="text-xs font-black text-emerald-400 font-mono">
                      {formatCurrency(prod.salePrice)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Link Compartilhar (WhatsApp & Redes Sociais — exibido somente para a empresa pesquisada) */}
      {selectedRecord && (
        <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-3.5 space-y-3">
          <div className="space-y-2">
            <label className="text-[10px] font-bold text-cyan-300 uppercase tracking-wider flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                Link Público de Compartilhar (WhatsApp e Redes Sociais)
              </span>
              {isGeneratingLink && (
                <span className="text-[10px] text-amber-300 animate-pulse">Gerando link atualizado...</span>
              )}
            </label>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                data-testid="admin-test-share-link"
                value={finalShareUrl}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-emerald-300 select-all outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition-all"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
              </button>
            </div>

            <div className="text-[10px] text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Link limpo entrega {selectedExactProducts.length} produtos de "{selectedRecord.company.name}"
                {effectivePhone ? ` no WhatsApp ${formatPhoneQuick(effectivePhone) || effectivePhone}` : ''}.
              </span>
            </div>
          </div>

          {/* Ações de Teste */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <a
              href={liveOriginStoreUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all"
              title="Testa esta loja imediatamente no servidor atual de visualização"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Testar Loja Ao Vivo</span>
            </a>

            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Testar WhatsApp</span>
            </a>

            <a
              href={whatsappDirectPhoneHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Enviar p/ Celular</span>
            </a>

            <a
              href={finalShareUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Abrir Link Público</span>
            </a>

            <a
              href={telegramShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Telegram</span>
            </a>

            <a
              href={facebookShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Facebook</span>
            </a>

            <button
              type="button"
              onClick={handleNativeSocialShare}
              className="col-span-2 sm:col-span-3 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl text-[11px] font-bold border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Compartilhar em Outras Redes</span>
            </button>
          </div>

          {/* Toggle prévia da mensagem completa */}
          <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowMessagePreview((v) => !v)}
              className="text-[11px] text-cyan-300 hover:text-cyan-200 font-bold underline cursor-pointer"
            >
              {showMessagePreview ? 'Ocultar prévia da mensagem' : 'Ver prévia da mensagem completa (WhatsApp / Redes)'}
            </button>

            <button
              type="button"
              onClick={handleCopyMessage}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              {copiedMsg ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedMsg ? 'Mensagem Copiada!' : 'Copiar Mensagem'}</span>
            </button>
          </div>

          {showMessagePreview && (
            <pre className="p-3 bg-slate-900 border border-slate-700 rounded-xl text-[11px] text-slate-200 whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">
              {shareMessage}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
