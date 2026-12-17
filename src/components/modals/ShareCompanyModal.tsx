import React, { useState, useEffect, useMemo } from 'react';
import { CompanyAccount, PaymentSettings, Product, SellerProfile } from '../../types';
import { useApp } from '../../context/AppContext';
import {
  copyTextToClipboard, 
  buildStoreShareUrl, 
  buildStoreCleanUrl, 
  buildStoreShareMessage, 
  shortenUrl,
  syncStoreToServer,
  collectCompanyPhones,
  normalizePhoneDigits,
  phonesMatch
} from '../../utils/shareHelper';
import { 
  X, 
  Share2, 
  Copy, 
  Check, 
  Send, 
  QrCode, 
  ExternalLink, 
  Smartphone, 
  Store,
  Sparkles,
  MessageCircle,
  Link as LinkIcon,
  RefreshCw,
  Zap,
  Scissors,
  Edit3,
  Layers
} from 'lucide-react';
import QRCode from 'qrcode';

interface ShareCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: CompanyAccount;
  paymentSettings?: PaymentSettings;
  activeSeller?: SellerProfile;
  products?: Product[];
  onShowToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message: string) => void;
}

export const ShareCompanyModal: React.FC<ShareCompanyModalProps> = ({
  isOpen,
  onClose,
  company,
  paymentSettings,
  activeSeller,
  products = [],
  onShowToast
}) => {
  const {
    companies,
    currentCompany,
    switchCompany,
    updateCurrentCompany,
    paymentSettings: globalSettings,
    updatePaymentSettings
  } = useApp();

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [urlMode, setUrlMode] = useState<'short' | 'store_name'>('short');
  const [shortUrl, setShortUrl] = useState<string>('');
  const [isShortening, setIsShortening] = useState<boolean>(false);
  const [serverStoreCache, setServerStoreCache] = useState<Record<string, { products: Product[]; paymentSettings?: Partial<PaymentSettings> }>>({});

  // Selected company state inside modal so user can switch between companies
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(() => {
    return company?.id || currentCompany?.id || 'empresa_principal';
  });

  useEffect(() => {
    if (isOpen && company?.id) {
      setSelectedCompanyId(company.id);
    }
  }, [isOpen, company?.id]);

  // Always resolve the freshest company data from AppContext
  const effectiveCompany = useMemo(() => {
    const targetId = selectedCompanyId || company?.id || currentCompany?.id;
    const found = companies.find(c => c.id === targetId);
    return found || company || currentCompany;
  }, [selectedCompanyId, company, currentCompany, companies]);

  // Inline Store Name Editor state
  const [editingStoreName, setEditingStoreName] = useState(effectiveCompany?.name || 'Minha Loja');
  const [isEditingName, setIsEditingName] = useState(false);

  useEffect(() => {
    if (effectiveCompany?.name) {
      setEditingStoreName(effectiveCompany.name);
    }
  }, [effectiveCompany?.name]);

  const handleSaveStoreName = () => {
    const clean = editingStoreName.trim();
    if (!clean) {
      onShowToast('error', 'Nome Inválido', 'Digite o nome da sua empresa.');
      return;
    }
    if (effectiveCompany?.id && effectiveCompany.id !== currentCompany?.id) {
      switchCompany(effectiveCompany.id);
    }
    updateCurrentCompany({ name: clean });
    updatePaymentSettings({ merchantName: clean });
    setShortUrl('');
    setIsEditingName(false);
    onShowToast('success', 'Nome da Loja Atualizado!', `O link agora está configurado com "${clean}"`);
  };

  // Fetch latest server catalog & registered phone numbers whenever ShareCompanyModal opens or target company switches
  useEffect(() => {
    if (!isOpen || !effectiveCompany?.id) return;
    const rawSlug = (effectiveCompany.name || effectiveCompany.slug || effectiveCompany.id || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .trim();
    if (!rawSlug) return;

    const phoneCand = normalizePhoneDigits(
      effectiveCompany.phone ||
      paymentSettings?.merchantWhatsapp ||
      globalSettings?.merchantWhatsapp ||
      activeSeller?.whatsapp
    );
    const effectiveSlugNorm = (effectiveCompany.slug || effectiveCompany.name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .trim();

    const applyServerData = (data: any) => {
      if (!data || data.isPlaceholder || !Array.isArray(data.products) || data.products.length === 0) {
        return false;
      }
      const dataCompId = String(data.company?.id || data.companyId || '').trim();
      const dataSlugNorm = String(data.slug || data.company?.slug || data.company?.name || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .trim();
      const dataPhones: string[] = [
        ...(Array.isArray(data.registeredPhones) ? data.registeredPhones : []),
        data.company?.phone || '',
        data.paymentSettings?.merchantWhatsapp || '',
        data.activeSeller?.whatsapp || ''
      ]
        .map((p) => normalizePhoneDigits(p))
        .filter((d) => d.length >= 8);

      if (phoneCand.length >= 8 && dataPhones.length > 0 && !dataPhones.some((dp) => phonesMatch(dp, phoneCand))) {
        return false;
      }
      if (effectiveCompany.id === 'empresa_principal' && effectiveSlugNorm && dataSlugNorm && dataSlugNorm !== effectiveSlugNorm) {
        return false;
      }
      if (effectiveCompany.id && effectiveCompany.id !== 'empresa_principal' && dataCompId && dataCompId !== effectiveCompany.id) {
        // Allow synthetic IDs only if phones overlap cleanly
        if (!(phoneCand.length >= 8 && dataPhones.some((dp) => phonesMatch(dp, phoneCand)))) {
          return false;
        }
      }

      setServerStoreCache(prev => ({
        ...prev,
        [effectiveCompany.id]: {
          products: data.products,
          paymentSettings: data.paymentSettings
        }
      }));
      return true;
    };

    const queryParts = [`companyId=${encodeURIComponent(effectiveCompany.id)}`, `t=${Date.now()}`];
    if (phoneCand.length >= 8) {
      queryParts.push(`phone=${encodeURIComponent(phoneCand)}`);
    }

    fetch(`/api/stores/${encodeURIComponent(rawSlug)}?${queryParts.join('&')}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (applyServerData(data)) return;
        if (phoneCand.length >= 8) {
          try {
            const pRes = await fetch(`/api/stores/by-phone/${encodeURIComponent(phoneCand)}?t=${Date.now()}`, { cache: 'no-store' });
            if (pRes.ok) {
              const pData = await pRes.json();
              if (Array.isArray(pData?.matchingStores) && pData.matchingStores.length > 0) {
                for (const ms of pData.matchingStores) {
                  if (applyServerData(ms)) break;
                }
              } else {
                applyServerData(pData);
              }
            }
          } catch {}
        }
      })
      .catch(() => {});
  }, [isOpen, effectiveCompany?.id, effectiveCompany?.slug, effectiveCompany?.name, effectiveCompany?.phone]);

  // Dynamically resolve products and payment settings for the target company
  const effectiveProducts = useMemo(() => {
    const normSlug = (effectiveCompany?.slug || effectiveCompany?.name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .trim();
    try {
      if (effectiveCompany?.id) {
        // 1. If effectiveCompany is the current active company and memory has products, return freshest memory state
        if (effectiveCompany.id === currentCompany?.id && Array.isArray(products) && products.length > 0) {
          return products;
        }

        // 2. Check the primary tenant products key from AppContext
        const tenantKey = `tenant_${effectiveCompany.id}_products`;
        const saved = localStorage.getItem(tenantKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }

        // 3. If root maquiagemtop default company, check root products storage
        if (effectiveCompany.id === 'empresa_principal' && normSlug === 'maquiagemtop') {
          const rootSaved = localStorage.getItem('descart_clean_products_v1');
          if (rootSaved) {
            const parsed = JSON.parse(rootSaved);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          }
        }

        // 4. Check legacy appvendas_tenant prefix
        const legacyKey = `appvendas_tenant_${effectiveCompany.id}_products`;
        const legacySaved = localStorage.getItem(legacyKey);
        if (legacySaved) {
          const parsed = JSON.parse(legacySaved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {}

    // 5. Fallback to backend server cache fetched for this company/phone
    if (effectiveCompany?.id && serverStoreCache[effectiveCompany.id]?.products?.length) {
      return serverStoreCache[effectiveCompany.id].products;
    }

    if (effectiveCompany?.id === currentCompany?.id) {
      return products || [];
    }

    return [];
  }, [isOpen, products, effectiveCompany?.id, effectiveCompany?.slug, effectiveCompany?.name, currentCompany?.id, serverStoreCache]);

  const effectiveSettings = useMemo(() => {
    const serverPatch = effectiveCompany?.id ? serverStoreCache[effectiveCompany.id]?.paymentSettings : undefined;
    try {
      if (effectiveCompany?.id) {
        if (effectiveCompany.id === currentCompany?.id && (paymentSettings || globalSettings)) {
          return paymentSettings || globalSettings;
        }
        const tenantKey = `tenant_${effectiveCompany.id}_payment_settings`;
        const saved = localStorage.getItem(tenantKey);
        if (saved) {
          return { ...globalSettings, ...paymentSettings, ...serverPatch, ...JSON.parse(saved) };
        }
        const legacyKey = `appvendas_tenant_${effectiveCompany.id}_payment_settings`;
        const legacySaved = localStorage.getItem(legacyKey);
        if (legacySaved) {
          return { ...globalSettings, ...paymentSettings, ...serverPatch, ...JSON.parse(legacySaved) };
        }
      }
    } catch {}
    return { ...(paymentSettings || globalSettings), ...(serverPatch || {}) };
  }, [paymentSettings, globalSettings, effectiveCompany?.id, currentCompany?.id, serverStoreCache]);

  const effectiveSeller = useMemo(() => {
    if (effectiveSettings?.sellers && effectiveSettings.sellers.length > 0) {
      const active = effectiveSettings.sellers.find((s: any) => s.id === effectiveSettings.activeSellerId);
      return active || effectiveSettings.sellers[0];
    }
    return effectiveCompany?.id === currentCompany?.id ? activeSeller : undefined;
  }, [effectiveSettings, activeSeller, effectiveCompany?.id, currentCompany?.id]);

  // All mobile phone numbers registered specifically on this company
  const registeredPhones = useMemo(() => {
    return collectCompanyPhones(effectiveCompany, effectiveSettings, effectiveSeller);
  }, [effectiveCompany, effectiveSettings, effectiveSeller]);

  const [selectedSharePhone, setSelectedSharePhone] = useState<string>('');

  // Keep selectedSharePhone locked to a valid registered phone number belonging to effectiveCompany
  useEffect(() => {
    const activeEntry = registeredPhones.find(p => p.isActive) || registeredPhones[0];
    setSelectedSharePhone(prev => {
      if (prev && registeredPhones.some(p => normalizePhoneDigits(p.phone) === normalizePhoneDigits(prev))) {
        return prev;
      }
      return activeEntry?.phone || '';
    });
  }, [registeredPhones, effectiveCompany?.id]);

  // Full Store Share URL containing the company, registered phone number, AND all updated products
  const shareUrl = useMemo(() => {
    return buildStoreShareUrl(effectiveCompany, effectiveSettings, effectiveSeller, effectiveProducts, selectedSharePhone);
  }, [effectiveCompany, effectiveSettings, effectiveSeller, effectiveProducts, selectedSharePhone]);

  // Clean short store URL containing ONLY the company name (no extra parameters)
  const cleanUrl = useMemo(() => {
    return buildStoreCleanUrl(effectiveCompany, effectiveSettings);
  }, [effectiveCompany, effectiveSettings]);

  // Sync company catalog, registered mobile numbers, and settings to backend whenever modal opens or data changes
  useEffect(() => {
    if (isOpen && effectiveCompany && effectiveProducts && effectiveProducts.length > 0) {
      const sellerForSync = selectedSharePhone
        ? { ...(effectiveSeller || { id: 'vendedor_principal', name: effectiveCompany.ownerName || 'Atendente', pixKey: effectiveSettings?.pixKey || '', pixKeyType: 'PHONE' as const }), whatsapp: selectedSharePhone }
        : effectiveSeller;
      syncStoreToServer(effectiveCompany, effectiveSettings, sellerForSync, effectiveProducts, {
        setAsActive: effectiveCompany.id === currentCompany?.id
      }).catch(() => {});
    }
  }, [isOpen, effectiveCompany, effectiveSettings, effectiveSeller, effectiveProducts, selectedSharePhone, currentCompany?.id]);

  const catalogShareUrl = useMemo(() => {
    return effectiveProducts && effectiveProducts.length > 0 ? shareUrl : cleanUrl;
  }, [effectiveProducts, shareUrl, cleanUrl]);

  const sellerForSelectedPhone = useMemo(() => {
    if (!selectedSharePhone) return effectiveSeller;
    return {
      ...(effectiveSeller || {
        id: 'vendedor_principal',
        name: effectiveCompany?.ownerName || 'Atendente',
        pixKey: effectiveSettings?.pixKey || '',
        pixKeyType: 'PHONE' as const
      }),
      whatsapp: selectedSharePhone
    };
  }, [selectedSharePhone, effectiveSeller, effectiveCompany?.ownerName, effectiveSettings?.pixKey]);

  // Automatic Link Shortening in the background with company name, registered phone AND latest products
  const triggerShorten = async (targetUrl: string, storeName: string): Promise<string> => {
    setIsShortening(true);
    const payloadUrl = targetUrl || catalogShareUrl;
    try {
      const res = await shortenUrl(payloadUrl, storeName, {
        company: effectiveCompany,
        paymentSettings: effectiveSettings,
        activeSeller: sellerForSelectedPhone,
        products: effectiveProducts,
        zap: selectedSharePhone || sellerForSelectedPhone?.whatsapp
      });
      if (res && res.startsWith('http') && !res.includes('da.gd') && !res.includes('ais-pre-') && !res.includes('ais-dev-') && !res.includes('?p=') && !res.includes('&p=')) {
        setShortUrl(res);
        return res;
      } else {
        setShortUrl(cleanUrl);
        return cleanUrl;
      }
    } catch {
      setShortUrl(cleanUrl);
      return cleanUrl;
    } finally {
      setIsShortening(false);
    }
  };

  // Pre-generate shortened URL with company name and updated catalog whenever modal opens, products change, phone changes, or company changes
  useEffect(() => {
    if (isOpen) {
      setShortUrl('');
      triggerShorten(catalogShareUrl, effectiveCompany?.name || 'loja');
    }
  }, [isOpen, catalogShareUrl, effectiveCompany?.name, selectedSharePhone]);

  // Active URL to share: Strictly clean (ONLY company name / short code — NEVER exposes ?loja=...&pix=...&p=...)
  const activeUrl = useMemo(() => {
    if (urlMode === 'short') {
      if (
        shortUrl &&
        !shortUrl.includes('da.gd') &&
        !shortUrl.includes('ais-pre-') &&
        !shortUrl.includes('ais-dev-') &&
        !shortUrl.includes('?p=') &&
        !shortUrl.includes('&p=') &&
        shortUrl.startsWith('http')
      ) {
        return shortUrl;
      }
      return cleanUrl;
    }
    return cleanUrl;
  }, [urlMode, shortUrl, cleanUrl]);

  const shareMessage = useMemo(() => {
    return buildStoreShareMessage(effectiveCompany, activeUrl, sellerForSelectedPhone, effectiveSettings, effectiveProducts);
  }, [effectiveCompany, activeUrl, sellerForSelectedPhone, effectiveSettings, effectiveProducts]);

  // Generate QR Code based on active URL
  useEffect(() => {
    if (isOpen && activeUrl) {
      QRCode.toDataURL(activeUrl, {
        width: 240,
        margin: 1.5,
        color: {
          dark: '#0f172a',
          light: '#ffffff'
        }
      })
      .then(url => setQrCodeDataUrl(url))
      .catch(() => setQrCodeDataUrl(''));
    }
  }, [isOpen, activeUrl]);

  if (!isOpen) return null;

  // Helper to sync live store catalog and resolve freshest clean URL before launching WhatsApp or social network
  const resolveFreshShareUrl = async (): Promise<string> => {
    if (effectiveCompany) {
      await Promise.race([
        syncStoreToServer(effectiveCompany, effectiveSettings, sellerForSelectedPhone, effectiveProducts, {
          setAsActive: effectiveCompany.id === currentCompany?.id
        }).catch(() => false),
        new Promise(resolve => setTimeout(resolve, 1500))
      ]);
    }
    let finalUrl = activeUrl;
    if (urlMode === 'short' && (!shortUrl || isShortening || shortUrl.includes('da.gd') || shortUrl.includes('ais-pre-') || shortUrl.includes('ais-dev-') || shortUrl.includes('?p='))) {
      finalUrl = await triggerShorten(catalogShareUrl, effectiveCompany?.name || 'loja');
    }
    if (!finalUrl || finalUrl.includes('da.gd') || finalUrl.includes('ais-pre-') || finalUrl.includes('ais-dev-') || finalUrl.includes('?p=') || finalUrl.includes('&p=')) {
      finalUrl = cleanUrl;
    }
    return finalUrl;
  };

  // 1. Direct WhatsApp Share
  const handleShareToWhatsApp = async () => {
    const finalUrl = await resolveFreshShareUrl();
    const finalMsg = buildStoreShareMessage(effectiveCompany, finalUrl, sellerForSelectedPhone, effectiveSettings, effectiveProducts);
    const encoded = encodeURIComponent(finalMsg);
    const waUrl = `https://api.whatsapp.com/send?text=${encoded}`;
    try {
      const win = window.open(waUrl, '_blank');
      if (!win) {
        window.location.href = waUrl;
      }
    } catch {
      window.location.href = waUrl;
    }
    onShowToast('success', 'WhatsApp Aberto!', `Catálogo encurtado da loja ${effectiveCompany.name} com ${effectiveProducts.length} produtos pronto para envio.`);
  };

  // 2. Native Mobile Web Share API (Instagram, Facebook, Telegram, Messenger, WhatsApp)
  const handleNativeShare = async () => {
    if (effectiveCompany) {
      void syncStoreToServer(effectiveCompany, effectiveSettings, sellerForSelectedPhone, effectiveProducts, {
        setAsActive: effectiveCompany.id === currentCompany?.id
      }).catch(() => false);
    }

    const unsafeActive = !activeUrl || activeUrl.includes('da.gd') || activeUrl.includes('ais-pre-') || activeUrl.includes('ais-dev-') || activeUrl.includes('?p=') || activeUrl.includes('&p=');
    const finalUrl = unsafeActive ? cleanUrl : activeUrl;
    const emoji = effectiveCompany?.logoEmoji || '🏪';
    const compName = effectiveCompany?.name || 'Loja Virtual';

    const shareData = {
      title: `${compName} - Catálogo Oficial`,
      text: `${emoji} *${compName.toUpperCase()}*\nConfira nosso catálogo atualizado e faça seu pedido pelo WhatsApp:`,
      url: finalUrl,
    };

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
        onShowToast('success', 'Compartilhado!', `Catálogo de ${compName} enviado com sucesso.`);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    // Fallback: Copy Link
    handleCopyLink();
  };

  const handleShareTelegram = async () => {
    const finalUrl = await resolveFreshShareUrl();
    const compName = effectiveCompany?.name || 'Loja Virtual';
    const summary = `${effectiveCompany?.logoEmoji || '🏪'} Catálogo Oficial - ${compName}`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(finalUrl)}&text=${encodeURIComponent(summary)}`;
    try {
      const win = window.open(tgUrl, '_blank');
      if (!win) window.location.href = tgUrl;
    } catch {
      window.location.href = tgUrl;
    }
  };

  const handleShareFacebook = async () => {
    const finalUrl = await resolveFreshShareUrl();
    const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(finalUrl)}`;
    try {
      const win = window.open(fbUrl, '_blank');
      if (!win) window.location.href = fbUrl;
    } catch {
      window.location.href = fbUrl;
    }
  };

  // 3. Copy Link with robust clipboard fallback
  const handleCopyLink = async () => {
    const finalUrl = await resolveFreshShareUrl();
    const success = await copyTextToClipboard(finalUrl);
    if (success) {
      setCopiedLink(true);
      onShowToast(
        'success', 
        'Link Encurtado Copiado!', 
        `Link da loja (${effectiveCompany.name}) com todos os ${effectiveProducts.length} produtos copiado!`
      );
      setTimeout(() => setCopiedLink(false), 2500);
    } else {
      onShowToast('info', 'Link do Catálogo:', finalUrl);
    }
  };

  // 4. Copy Full Promotional Message
  const handleCopyMessage = async () => {
    const finalUrl = await resolveFreshShareUrl();
    const finalMsg = buildStoreShareMessage(effectiveCompany, finalUrl, sellerForSelectedPhone, effectiveSettings, effectiveProducts);
    const success = await copyTextToClipboard(finalMsg);
    if (success) {
      setCopiedMessage(true);
      onShowToast('success', 'Mensagem Copiada!', 'Texto pronto com link encurtado e todos os produtos para colar no WhatsApp ou redes sociais!');
      setTimeout(() => setCopiedMessage(false), 2500);
    } else {
      onShowToast('info', 'Mensagem Pronta', 'Copie o texto acima.');
    }
  };

  return (
    <div className="fixed inset-0 z-60 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-xl max-h-[92dvh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-scale-up">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-800 to-teal-900 text-white flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-2xl shadow-inner shrink-0">
              {effectiveCompany.logoEmoji || '🏪'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-base sm:text-lg text-white truncate">
                  {effectiveCompany.name || 'Minha Loja'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-400 text-slate-950 uppercase">
                  Catálogo Oficial
                </span>
              </div>
              <p className="text-xs text-emerald-100 truncate mt-0.5">
                Link direto e atualizado com o nome da sua empresa
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-white/70 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer shrink-0 ml-2"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-slate-800">

          {/* Quick Primary Actions: WhatsApp & Social Networks */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* 1. Botão Enviar no WhatsApp */}
              <button
                type="button"
                onClick={handleShareToWhatsApp}
                className="py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>Divulgar no WhatsApp</span>
              </button>

              {/* 2. Botão Compartilhar Geral (Celular / Redes Sociais) */}
              <button
                type="button"
                onClick={handleNativeShare}
                className="py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Redes Sociais / Celular</span>
              </button>
            </div>

            {/* Secondary quick social buttons */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleShareTelegram}
                className="py-2 px-2.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Send className="w-3 h-3 text-sky-600" />
                <span>Telegram</span>
              </button>
              <button
                type="button"
                onClick={handleShareFacebook}
                className="py-2 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Share2 className="w-3 h-3 text-blue-600" />
                <span>Facebook</span>
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="py-2 px-2.5 bg-pink-50 hover:bg-pink-100 text-pink-800 border border-pink-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Copy className="w-3 h-3 text-pink-600" />
                <span>Instagram / Bio</span>
              </button>
            </div>
          </div>

          {/* Seletor de Empresa para Compartilhar (Multi-empresa) */}
          {companies.length > 1 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-indigo-600" />
                <span>Escolha qual empresa divulgar:</span>
              </label>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {companies.map(c => {
                  const isSel = c.id === effectiveCompany.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCompanyId(c.id);
                        setShortUrl('');
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                        isSel
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{c.logoEmoji || '🏪'}</span>
                      <span className="truncate max-w-[140px]">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* INLINE STORE NAME EDITOR: O lojista pode editar e atualizar o nome da empresa aqui mesmo */}
          <div className="p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-indigo-600" />
                <span>Nome da Empresa que sai no Link</span>
              </span>
              {!isEditingName ? (
                <button
                  type="button"
                  onClick={() => setIsEditingName(true)}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer bg-white px-2 py-0.5 rounded-lg border border-indigo-200"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Alterar Nome da Loja</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingName(false)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>

            {isEditingName ? (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={editingStoreName}
                  onChange={e => setEditingStoreName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveStoreName();
                    }
                  }}
                  placeholder="Digite o nome da empresa..."
                  className="flex-1 px-3 py-2 bg-white border-2 border-indigo-500 rounded-xl text-xs font-bold text-slate-900 outline-none shadow-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSaveStoreName}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-black rounded-xl cursor-pointer shadow-xs flex items-center gap-1 shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Atualizar Link</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-indigo-100 shadow-2xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base">{effectiveCompany.logoEmoji || '🏪'}</span>
                  <span className="text-xs font-black text-slate-900 truncate">
                    {effectiveCompany.name || 'Minha Loja'}
                  </span>
                </div>
                <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md uppercase shrink-0">
                  Nome Ativo no Link
                </span>
              </div>
            )}
          </div>

          {/* CELULARES REGISTRADOS DESTA EMPRESA: Vincula cada celular aos produtos da empresa no link */}
          {registeredPhones.length > 0 && (
            <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-sky-950 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-sky-600" />
                  <span>Celular da Empresa no Link ({registeredPhones.length})</span>
                </span>
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Atualizado com {effectiveProducts.length} produtos
                </span>
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {registeredPhones.map((entry, idx) => {
                  const isSel = normalizePhoneDigits(selectedSharePhone) === normalizePhoneDigits(entry.phone);
                  return (
                    <button
                      key={entry.phone}
                      type="button"
                      onClick={() => {
                        setSelectedSharePhone(entry.phone);
                        setShortUrl('');
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        isSel
                          ? 'bg-sky-700 text-white shadow-xs'
                          : 'bg-white border border-sky-200 text-slate-700 hover:bg-sky-100'
                      }`}
                    >
                      <span>Canal {idx + 1}: {entry.label}</span>
                      <span className={`text-[10px] ${isSel ? 'text-sky-100' : 'text-slate-500'}`}>• Protegido</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PRODUTOS SINCRONIZADOS NO LINK: Mostra em tempo real os produtos da empresa que estão no link */}
          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-1.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span>Produtos Sincronizados no Link ({effectiveProducts.length})</span>
              </span>
              <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full uppercase">
                {effectiveProducts.length > 0 ? 'Catálogo Pronto' : 'Sem Produtos'}
              </span>
            </div>

            {effectiveProducts.length > 0 ? (
              <div className="text-[11px] text-emerald-900 leading-relaxed font-medium bg-white/70 p-2 rounded-xl border border-emerald-100 truncate">
                {effectiveProducts.slice(0, 6).map(p => `${p.name} (R$ ${Number(p.salePrice).toFixed(2).replace('.', ',')})`).join(' • ')}
                {effectiveProducts.length > 6 && ` e mais +${effectiveProducts.length - 6} produto(s)`}
              </div>
            ) : (
              <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200">
                Esta empresa ainda não possui produtos cadastrados. Adicione produtos na área de gestão para que saiam no link.
              </div>
            )}
          </div>

          {/* Link Box with Store Name Highlight & One-Click Copy */}
          <div className="p-3.5 bg-slate-50 border-2 border-emerald-200/80 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-emerald-600" />
                <span>Link Oficial do Catálogo da Loja</span>
              </span>

              {/* Mode Toggle: Link Super Encurtado Oficial vs Link Direto */}
              <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-xl text-[10px] font-bold flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setUrlMode('short');
                    if (!shortUrl || shortUrl.includes('da.gd')) {
                      triggerShorten(catalogShareUrl, effectiveCompany?.name || 'loja');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                    urlMode === 'short'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Link super encurtado com o nome da empresa e todos os produtos cadastrados"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Link Encurtado (Com Nome da Loja)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUrlMode('store_name')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                    urlMode !== 'short'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Link direto com o endereço da plataforma e nome da empresa"
                >
                  <Store className="w-3 h-3" />
                  <span>Link Direto da Loja</span>
                </button>
              </div>
            </div>

            {/* URL Display Box with Store Name Highlight & Action Buttons */}
            <div className="flex items-center gap-2">
              <div className="flex-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 truncate select-all flex items-center justify-between gap-2 shadow-2xs">
                <span className="truncate font-bold text-slate-900">
                  {isShortening && !shortUrl ? 'Encurtando link com nome da loja e produtos...' : activeUrl}
                </span>
                <span className="shrink-0 px-2 py-0.5 bg-emerald-100 text-emerald-800 font-sans font-black text-[9px] rounded uppercase tracking-wider">
                  {effectiveProducts.length} {effectiveProducts.length === 1 ? 'Produto' : 'Produtos'}
                </span>
              </div>

              {/* Test link in new tab */}
              <button
                type="button"
                onClick={() => {
                  try {
                    window.open(activeUrl, '_blank');
                  } catch {
                    window.location.href = activeUrl;
                  }
                }}
                className="p-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs shrink-0 active:scale-95"
                title="Abrir e testar o link agora no navegador para confirmar que abre com todos os produtos"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Testar</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-xs shrink-0 active:scale-95 ${
                  copiedLink
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] text-emerald-800 font-medium pt-0.5">
              <span className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Link encurtado verificado: abre direto no catálogo com <strong>{effectiveProducts.length} {effectiveProducts.length === 1 ? 'produto disponível' : 'produtos disponíveis'}</strong> para compra.</span>
              </span>
              {urlMode === 'short' && (
                <button
                  type="button"
                  onClick={() => triggerShorten(catalogShareUrl, effectiveCompany?.name || 'loja')}
                  disabled={isShortening}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isShortening ? 'animate-spin' : ''}`} />
                  <span>{isShortening ? 'Gerando...' : 'Reencurtar'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Promotional Text Preview Box */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Mensagem Pronta para Envio / Status</span>
              </span>
              <button
                type="button"
                onClick={handleCopyMessage}
                className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedMessage ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedMessage ? 'Mensagem Copiada!' : 'Copiar Texto Completo'}</span>
              </button>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-sans leading-relaxed whitespace-pre-line max-h-36 overflow-y-auto">
              {shareMessage}
            </div>
          </div>

          {/* QR Code Section for Printing / Counter display */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row items-center gap-4">
            {qrCodeDataUrl ? (
              <div className="p-2 bg-white rounded-2xl border border-slate-200 shadow-xs shrink-0">
                <img 
                  src={qrCodeDataUrl} 
                  alt="QR Code da Loja" 
                  className="w-24 h-24 sm:w-28 sm:h-28 object-contain"
                />
              </div>
            ) : (
              <div className="w-24 h-24 rounded-2xl bg-slate-200 flex items-center justify-center shrink-0">
                <QrCode className="w-8 h-8 text-slate-400" />
              </div>
            )}

            <div className="space-y-1 text-center sm:text-left min-w-0">
              <span className="text-xs font-black text-slate-900 block flex items-center justify-center sm:justify-start gap-1.5">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <span>QR Code para Balcão & Redes Sociais</span>
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Seus clientes podem apontar a câmera do celular para este código e abrir o catálogo da <strong>{effectiveCompany.name || 'Minha Loja'}</strong> instantaneamente.
              </p>
              {qrCodeDataUrl && (
                <div className="pt-1">
                  <a
                    href={qrCodeDataUrl}
                    download={`qrcode-loja-${(effectiveCompany.name || 'empresa').toLowerCase().replace(/\s+/g, '-')}.png`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                  >
                    Baixar imagem do QR Code
                  </a>
                </div>
              )}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500 font-medium">
            Loja configurada para: <strong>{effectiveCompany.name || 'Minha Loja'}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 active:scale-95 text-slate-800 text-xs font-bold rounded-xl transition-all cursor-pointer"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
