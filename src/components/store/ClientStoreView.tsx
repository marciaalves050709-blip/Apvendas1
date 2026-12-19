import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Product, Category, PaymentMethod, CartItem } from '../../types';
import { formatCurrency, generatePixPayload, generatePixE2EId, BANKS_LIST, BankConfig, sounds } from '../../utils/pixHelper';
import { 
  formatPhoneToWhatsApp, 
  buildWhatsAppOrderMessage, 
  generateWhatsAppLink,
  generateWhatsAppPaymentProofLink,
  getPaymentMethodName,
  CustomerOrderData 
} from '../../utils/whatsappHelper';
import { getProductImage, CATEGORY_EMOJIS } from '../../utils/productImages';
import { 
  ShoppingCart, 
  Search, 
  Plus, 
  Minus, 
  Trash2, 
  Edit3,
  Package,
  Send, 
  Smartphone, 
  User, 
  MapPin, 
  CheckCircle2, 
  Copy, 
  Check, 
  ArrowRight, 
  ArrowLeft, 
  Phone, 
  Store, 
  Truck, 
  CreditCard, 
  QrCode, 
  Banknote, 
  MessageSquare, 
  Clock, 
  Sparkles, 
  X,
  AlertCircle,
  AlertTriangle,
  Ban,
  ShieldAlert,
  HelpCircle,
  ExternalLink,
  Info,
  Radio,
  Bell,
  ShieldCheck,
  Zap,
  Volume2,
  Lock,
  Unlock,
  Share2,
  Link2,
  RefreshCw,
  Building2,
  KeyRound
} from 'lucide-react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { syncStoreToServer, formatPhoneQuick } from '../../utils/shareHelper';

const ALL_CATEGORIES: Category[] = [
  'Salão de Beleza',
  'Padaria',
  'Pizzaria',
  'Restaurante',
  'Hambúrguer',
  'Mercadinho',
  'Maquiagem',
  'Descartáveis',
  'Distribuidora',
  'Copos & Taças',
  'Pratos & Potes',
  'Marmitex & Alumínio',
  'Talheres & Canudos',
  'Guardanapos & Papéis',
  'Sacolas & Bobinas',
  'Filmes & Embalagens',
  'Higiene & Proteção',
  'Outros',
];

interface ClientUser {
  name: string;
  phone: string;
  address: string;
  deliveryType: 'ENTREGA' | 'RETIRADA';
}

const STORAGE_KEY_CLIENT_USER = 'descart_client_user_v1';

export const ClientStoreView: React.FC = () => {
  const { 
    products, 
    paymentSettings, 
    updatePaymentSettings, 
    showToast, 
    addCustomer, 
    addStockMovement,
    setProductModalProduct,
    currentCompany,
    setActiveTab,
    activeTab,
    activeSeller,
    sellers,
    isSellerWhatsappModalOpen,
    isCompanyAreaUnlocked,
    isCompanyPasswordModalOpen,
    openCompanyAreaUnlock,
    lockCompanyArea,
    setIsSellerWhatsappModalOpen,
    checkAndApplyAdminCredentials,
    openShareModal,
    openUpdateModal,
    refreshStoreCatalog,
    triggerOneClickUpdate,
    appVersion,
    hasRegisteredCompany,
    registerMerchantWorkspace,
    ownedCompanyIds
  } = useApp();

  // Detect if current URL explicitly targets a shared store (/loja/:slug, /l/:code, ?loja=, ?zap=), ignoring placeholders
  const isSharedStoreUrl = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const isPlaceholderVal = (val: string | null) => {
      if (!val) return true;
      const clean = val.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      return !clean || ['minhaloja', 'loja', 'minhaempresa', 'empresaprincipal', 'appvendas', 'empresa', 'lojaprincipal'].includes(clean);
    };
    const p = window.location.pathname || '';
    if (p.startsWith('/loja/')) {
      const seg = decodeURIComponent(p.slice('/loja/'.length).split('/')[0] || '');
      if (!isPlaceholderVal(seg)) return true;
    }
    if (p.startsWith('/l/')) return true;
    const sp = new URLSearchParams((window.location.search || '').replace(/%26/gi, '&'));
    const z = (sp.get('zap') || sp.get('cel') || sp.get('celular') || '').replace(/\D/g, '');
    return (
      !isPlaceholderVal(sp.get('loja')) ||
      !isPlaceholderVal(sp.get('nome')) ||
      !isPlaceholderVal(sp.get('empresa')) ||
      !isPlaceholderVal(sp.get('company')) ||
      z.length >= 8
    );
  }, []);

  const isCurrentStoreOwned = useMemo(
    () => Boolean(currentCompany?.id && ownedCompanyIds.includes(currentCompany.id)),
    [ownedCompanyIds, currentCompany?.id]
  );

  const showCleanOnboarding = !hasRegisteredCompany && !isSharedStoreUrl && products.length === 0;

  // Clean Onboarding Form State (para novos celulares vindos do link oficial https://www.apvendas1.com.br/)
  const [regCompanyName, setRegCompanyName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regError, setRegError] = useState('');

  // Client Session State
  const [clientUser, setClientUser] = useState<ClientUser>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CLIENT_USER);
      return saved ? JSON.parse(saved) : { name: '', phone: '', address: '', deliveryType: 'ENTREGA' };
    } catch {
      return { name: '', phone: '', address: '', deliveryType: 'ENTREGA' };
    }
  });

  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);

  // Entry Form Inputs
  const [inputName, setInputName] = useState(clientUser.name);
  const [inputPhone, setInputPhone] = useState(clientUser.phone);
  const [inputAddress, setInputAddress] = useState(clientUser.address || '');
  const [selectedDeliveryType, setSelectedDeliveryType] = useState<'ENTREGA' | 'RETIRADA'>(clientUser.deliveryType || 'ENTREGA');

  // Search Filter
  const [search, setSearch] = useState('');

  // Local Client Cart
  const [cartItems, setCartItems] = useState<{ [productId: string]: number }>({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [cashChangeFor, setCashChangeFor] = useState<string>('');

  // Unavailable Product Alert Modal
  const [unavailableModalProduct, setUnavailableModalProduct] = useState<Product | null>(null);

  // Post-Order State
  const [completedOrder, setCompletedOrder] = useState<CustomerOrderData | null>(null);
  const [copiedPixKey, setCopiedPixKey] = useState(false);
  const [pixPayloadCode, setPixPayloadCode] = useState<string>('');
  const [copiedPayloadCode, setCopiedPayloadCode] = useState(false);
  const [copiedOrderText, setCopiedOrderText] = useState(false);
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('');
  const [pixPaymentStatus, setPixPaymentStatus] = useState<'WAITING' | 'CONFIRMED'>('WAITING');
  const [pixE2EId, setPixE2EId] = useState<string>('');
  const [bankAlert, setBankAlert] = useState<{
    visible: boolean;
    bankName: string;
    bankTag: string;
    amount: number;
    time: string;
    e2eId: string;
  } | null>(null);
  const [radarPulseCount, setRadarPulseCount] = useState(0);

  const activeBank = useMemo(() => {
    const bankId = activeSeller?.receivingBank || paymentSettings.receivingBank || 'NUBANK';
    return BANKS_LIST.find(b => b.id === bankId) || BANKS_LIST[0];
  }, [activeSeller?.receivingBank, paymentSettings.receivingBank]);

  // Live Banking Pulse Radar when waiting for Pix
  useEffect(() => {
    if (!completedOrder || completedOrder.paymentMethod !== 'PIX' || pixPaymentStatus !== 'WAITING') return;
    const interval = setInterval(() => {
      setRadarPulseCount(c => c + 1);
    }, 1500);
    return () => clearInterval(interval);
  }, [completedOrder, pixPaymentStatus]);

  // Function to confirm payment and trigger instant bank notification alert
  const handleConfirmBankPayment = (instant = false) => {
    if (pixPaymentStatus === 'CONFIRMED' || !completedOrder) return;

    const e2e = generatePixE2EId();
    const nowTime = new Date().toLocaleTimeString('pt-BR');
    setPixE2EId(e2e);
    setPixPaymentStatus('CONFIRMED');

    // Play bank notification sound and money drop
    if (paymentSettings.soundEnabled) {
      try {
        sounds.playBankNotification();
        setTimeout(() => {
          try {
            sounds.playMoneyReceivedSound();
          } catch {
            // ignore
          }
        }, 150);
      } catch {
        // ignore
      }
    }

    // Trigger visual confetti
    try {
      confetti({
        particleCount: 100,
        spread: 90,
        origin: { y: 0.5 },
      });
    } catch {
      // ignore
    }

    // Trigger instant bank alert banner
    setBankAlert({
      visible: true,
      bankName: activeBank.name,
      bankTag: activeBank.shortName,
      amount: completedOrder.cartTotal,
      time: nowTime,
      e2eId: e2e,
    });

    showToast(
      'success',
      'Pagamento no Banco Identificado!',
      `Transferência Pix de ${formatCurrency(completedOrder.cartTotal)} recebida no ${activeBank.shortName} na mesma hora!`
    );
  };
  
  // Format phone input
  const handlePhoneChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 11);
    let formatted = digits;
    if (digits.length > 2) {
      formatted = `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    if (digits.length > 7) {
      formatted = `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
    }
    setInputPhone(formatted);
  };

  // Save / Update Client Info Action
  const handleIdentifyCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    const newUser: ClientUser = {
      name: inputName.trim() || 'Cliente',
      phone: inputPhone.trim(),
      address: inputAddress.trim(),
      deliveryType: selectedDeliveryType,
    };

    setClientUser(newUser);
    setIsEditUserModalOpen(false);
    localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(newUser));

    // Register customer in central store context if not exists
    if (newUser.name && newUser.phone) {
      addCustomer({
        name: newUser.name,
        document: '',
        phone: newUser.phone,
        address: newUser.address,
        city: paymentSettings.merchantCity || 'Barcarena PA',
        notes: 'Cliente cadastrado via Catálogo Mobile',
      });
    }

    showToast('success', 'Dados Salvos!', 'Suas preferências e informações foram salvas.');
  };

  // Handle click on out-of-stock product
  const handleUnavailableClick = (product: Product) => {
    setUnavailableModalProduct(product);
    showToast('error', 'Produto Esgotado', `O item "${product.name}" não está disponível no estoque no momento.`);
  };

  // Cart operations with strict stock verification
  const updateProductQty = (productId: string, delta: number) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    // Check if product is out of stock when trying to add
    if (delta > 0 && product.currentStock <= 0) {
      handleUnavailableClick(product);
      return;
    }

    setCartItems(prev => {
      const current = prev[productId] || 0;
      const next = current + delta;

      if (delta > 0 && next > product.currentStock) {
        showToast('warning', 'Limite de Estoque', `Temos apenas ${product.currentStock} unidades de "${product.name}" disponíveis.`);
        return { ...prev, [productId]: product.currentStock };
      }

      if (next <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }

      return { ...prev, [productId]: next };
    });
  };

  const setProductExactQty = (productId: string, qty: number) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    if (qty > 0 && product.currentStock <= 0) {
      handleUnavailableClick(product);
      return;
    }

    setCartItems(prev => {
      if (qty <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }

      const clampedQty = Math.min(qty, product.currentStock);
      if (qty > product.currentStock) {
        showToast('warning', 'Limite de Estoque', `Ajustado para ${product.currentStock} unidades disponíveis.`);
      }

      return { ...prev, [productId]: clampedQty };
    });
  };

  const clearClientCart = () => {
    setCartItems({});
  };

  // Calculate Cart Items with wholesale rules and current product info
  const detailedCart: CartItem[] = useMemo(() => {
    return Object.entries(cartItems)
      .map(([productId, rawQty]) => {
        const quantity = Number(rawQty) || 0;
        const product = products.find(p => p.id === productId);
        if (!product || quantity <= 0) return null;

        const isWholesale = Boolean(
          product.wholesalePrice &&
          product.wholesaleMinQty &&
          quantity >= product.wholesaleMinQty
        );

        const unitPrice = isWholesale ? (product.wholesalePrice || product.salePrice) : product.salePrice;
        const total = unitPrice * quantity;

        return {
          product,
          quantity,
          unitPrice,
          isWholesaleApplied: isWholesale,
          total,
        };
      })
      .filter((item): item is CartItem => item !== null);
  }, [cartItems, products]);

  // Identify any stock discrepancies in the cart
  const cartStockIssues = useMemo(() => {
    return detailedCart.filter(item => item.product.currentStock <= 0 || item.quantity > item.product.currentStock);
  }, [detailedCart]);

  const hasStockError = cartStockIssues.length > 0;

  // Auto-fix cart items exceeding available stock or out of stock
  const handleAutoFixCartStock = () => {
    setCartItems(prev => {
      const updated: { [id: string]: number } = {};
      Object.entries(prev).forEach(([id, rawQty]) => {
        const qty = Number(rawQty) || 0;
        const p = products.find(prod => prod.id === id);
        if (!p || p.currentStock <= 0) {
          // completely remove unavailable item
        } else {
          updated[id] = Math.min(qty, p.currentStock);
        }
      });
      return updated;
    });
    showToast('success', 'Sacola Ajustada', 'Itens esgotados foram removidos e quantidades ajustadas ao estoque real.');
  };

  const cartTotalItems = useMemo(() => {
    return Object.values(cartItems).reduce<number>((sum, qty) => sum + (Number(qty) || 0), 0);
  }, [cartItems]);

  const cartSubtotal = useMemo(() => {
    return detailedCart.reduce((sum, item) => sum + (item.product.salePrice * item.quantity), 0);
  }, [detailedCart]);

  const cartTotal = useMemo(() => {
    return detailedCart.reduce((sum, item) => sum + item.total, 0);
  }, [detailedCart]);

  const cartDiscount = Math.max(0, cartSubtotal - cartTotal);

  // Filtered Products (Searches directly across name, description, sku)
  const filteredProducts = useMemo(() => {
    const term = search.toLowerCase().trim();
    if (!term) return products;
    return products.filter(product => {
      return (
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term) ||
        (product.description && product.description.toLowerCase().includes(term))
      );
    });
  }, [products, search]);

  // Generate QR Code for Pix when completed or viewing
  useEffect(() => {
    const rawKey = (activeSeller?.pixKey || paymentSettings.pixKey || '').trim();
    if (paymentMethod === 'PIX' && cartTotal > 0 && rawKey) {
      const pixObj = generatePixPayload({
        pixKey: rawKey,
        merchantName: (activeSeller?.merchantName || activeSeller?.name || paymentSettings.merchantName || currentCompany.name || 'LOJA').toUpperCase(),
        merchantCity: activeSeller?.merchantCity || paymentSettings.merchantCity || 'BARCARENA',
        amount: cartTotal,
        txId: '***',
        keyType: activeSeller?.pixKeyType || paymentSettings.pixKeyType,
      });

      setPixPayloadCode(pixObj.payload);
      QRCode.toDataURL(pixObj.payload, { width: 220, margin: 1 })
        .then(url => setPixQrDataUrl(url))
        .catch(() => setPixQrDataUrl(''));
    } else {
      setPixPayloadCode('');
      setPixQrDataUrl('');
    }
  }, [paymentMethod, cartTotal, activeSeller, paymentSettings, currentCompany.name]);

  // Finalize Order and Send to WhatsApp with strict stock safety
  const handleSendOrderToWhatsApp = () => {
    if (detailedCart.length === 0) {
      showToast('error', 'Sacola Vazia', 'Adicione pelo menos um item antes de finalizar.');
      return;
    }

    // Strict validation: do not allow buying unavailable or out-of-stock items
    for (const item of detailedCart) {
      if (item.product.currentStock <= 0) {
        showToast('error', 'Produto Esgotado', `O item "${item.product.name}" está sem estoque e não pode ser comprado.`);
        setUnavailableModalProduct(item.product);
        return;
      }
      if (item.quantity > item.product.currentStock) {
        showToast('error', 'Estoque Insuficiente', `O item "${item.product.name}" tem apenas ${item.product.currentStock} unidades disponíveis.`);
        return;
      }
    }

    const finalCustomerName = clientUser.name.trim() || 'Cliente';
    const finalCustomerPhone = clientUser.phone.trim();

    if (clientUser.deliveryType === 'ENTREGA' && !clientUser.address.trim()) {
      showToast('error', 'Endereço Obrigatório', 'Por favor, informe o endereço completo para entrega.');
      return;
    }

    const orderNumber = Math.floor(1000 + Math.random() * 9000).toString();
    const orderData: CustomerOrderData = {
      orderCode: orderNumber,
      customerName: finalCustomerName,
      customerPhone: finalCustomerPhone,
      deliveryType: clientUser.deliveryType,
      deliveryAddress: clientUser.address,
      paymentMethod,
      cashChangeFor: cashChangeFor ? parseFloat(cashChangeFor.replace(',', '.')) : undefined,
      cart: detailedCart,
      cartSubtotal,
      cartDiscount,
      cartTotal,
      notes: orderNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
      sellerId: activeSeller?.id,
      sellerName: activeSeller?.name,
      sellerWhatsapp: activeSeller?.whatsapp,
      sellerPixKey: activeSeller?.pixKey,
    };

    // Deduct inventory items so stock is accurately reserved/sold
    detailedCart.forEach(item => {
      addStockMovement(item.product.id, 'SAIDA_VENDA', item.quantity, {
        reason: `Pedido WhatsApp #${orderNumber} (${finalCustomerName} - Vendedor: ${activeSeller?.name || 'Geral'})`,
        documentRef: `WA-${orderNumber}`,
        user: activeSeller?.name || finalCustomerName,
      });
    });

    if (finalCustomerName && finalCustomerPhone) {
      addCustomer({
        name: finalCustomerName,
        document: '',
        phone: finalCustomerPhone,
        address: clientUser.address,
        city: paymentSettings.merchantCity || 'Barcarena PA',
        notes: 'Cliente que comprou via Catálogo Mobile',
      });
    }

    // Trigger celebratory confetti
    try {
      confetti({
        particleCount: 80,
        spread: 80,
        origin: { y: 0.6 },
      });
    } catch {
      // ignore
    }

    setCompletedOrder(orderData);
    setIsCartOpen(false);
    clearClientCart();

    // Build URL and open WhatsApp in new tab
    const waUrl = generateWhatsAppLink(orderData, paymentSettings, activeSeller);
    window.open(waUrl, '_blank');

    showToast('success', 'Pedido Gerado!', `Redirecionando para o WhatsApp do vendedor (${activeSeller?.name || 'Vendedor'}) com os detalhes da compra.`);
  };

  // Copy Pix Key
  const handleCopyPix = () => {
    const keyToCopy = activeSeller?.pixKey || paymentSettings.pixKey || '';
    if (!keyToCopy) {
      showToast('info', 'Pix não configurado', 'A loja ainda não configurou uma chave Pix.');
      return;
    }
    navigator.clipboard.writeText(keyToCopy);
    setCopiedPixKey(true);
    showToast('info', 'Chave Copiada!', 'Chave Pix copiada com sucesso para a área de transferência.');
    setTimeout(() => setCopiedPixKey(false), 2500);
  };

  // Copy Full Pix Copia e Cola BR Code Payload
  const handleCopyPayload = () => {
    if (pixPayloadCode) {
      navigator.clipboard.writeText(pixPayloadCode);
      setCopiedPayloadCode(true);
      showToast('success', 'Código Pix Copiado!', 'Cole no aplicativo do seu banco na opção Pix Copia e Cola.');
      setTimeout(() => setCopiedPayloadCode(false), 2500);
    }
  };

  // Copy Full Message
  const handleCopyOrderText = () => {
    if (!completedOrder) return;
    const msg = buildWhatsAppOrderMessage(completedOrder, paymentSettings, activeSeller);
    navigator.clipboard.writeText(msg);
    setCopiedOrderText(true);
    showToast('info', 'Texto Copiado!', 'Você pode colar diretamente no chat do WhatsApp.');
    setTimeout(() => setCopiedOrderText(false), 2500);
  };

  // Share or Promote Customer Store Link
  const handleShareStoreLink = () => {
    openShareModal(currentCompany);
  };

  const [isRefreshingCatalog, setIsRefreshingCatalog] = useState(false);

  const handleRefreshCatalog = async () => {
    setIsRefreshingCatalog(true);
    try {
      // 1. Only push local catalog if admin/company area is unlocked (prevents stale buyer cache overwriting store)
      if ((isCompanyAreaUnlocked) && products && products.length > 0 && currentCompany) {
        await syncStoreToServer(currentCompany, paymentSettings, activeSeller, products);
      }
      // 2. Refresh catalog from server
      const ok = await refreshStoreCatalog();
      if (ok || products.length > 0) {
        showToast('success', 'Catálogo Sincronizado!', `${products.length} produtos sincronizados em tempo real.`);
      } else {
        showToast('info', 'Catálogo Conectado', 'Você já está com as informações mais recentes.');
      }
    } catch {
      showToast('info', 'Catálogo Conectado', 'Informações atualizadas.');
    } finally {
      setIsRefreshingCatalog(false);
    }
  };

  // Fetch latest products and ensure company padlock is securely locked on client store
  useEffect(() => {
    // SEGURANÇA: Ao entrar na Loja do Cliente, o cadeado deve estar SEMPRE fechado
    if (isCompanyAreaUnlocked && activeTab === 'client-store' && !isCompanyPasswordModalOpen) {
      lockCompanyArea();
    }
    if (hasRegisteredCompany || isSharedStoreUrl) {
      refreshStoreCatalog().catch(() => {});
    }
    const onFocus = () => {
      refreshStoreCatalog().catch(() => {});
    };

    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const handleQuickAppUpdate = () => {
    triggerOneClickUpdate().catch(() => {
      openUpdateModal();
    });
  };


  // STEP 2: Main Customer Shopping View
  return (
    <div className="flex-1 flex flex-col h-full w-full max-w-full bg-slate-100 overflow-hidden overflow-x-hidden relative">
      {/* Top Customer Mobile Header */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 sm:py-3 shrink-0 shadow-xs flex flex-wrap items-center justify-between gap-2 z-10 w-full max-w-full">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center text-white font-black text-lg shadow-sm shrink-0">
            🛒
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-slate-900 truncate">
                {clientUser.name.trim()
                  ? `Olá, ${clientUser.name.split(' ')[0]}!`
                  : ((currentCompany?.name && currentCompany.name !== 'Minha Loja' && currentCompany.name !== 'Minha Empresa' && currentCompany.name !== 'appvendas')
                      ? currentCompany.name
                      : (paymentSettings.merchantName || currentCompany?.name || 'Catálogo de Produtos'))}
              </span>
              <button
                type="button"
                onClick={() => {
                  setInputName(clientUser.name);
                  setInputPhone(clientUser.phone);
                  setInputAddress(clientUser.address);
                  setSelectedDeliveryType(clientUser.deliveryType);
                  setIsEditUserModalOpen(true);
                }}
                title="Editar dados"
                className="text-[10px] text-emerald-600 hover:text-emerald-700 font-bold underline cursor-pointer"
              >
                {clientUser.name.trim() ? 'Editar' : 'Identificar-se'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
              {clientUser.phone ? (
                <>
                  <Smartphone className="w-3 h-3 text-slate-400" />
                  <span>WhatsApp Protegido (Oculto)</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  <span>Venda Direta ao Cliente</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end max-w-full">
          {/* Company Area Protected Button */}
          <button
            type="button"
            onClick={() => {
              try {
                if (isCompanyAreaUnlocked) {
                  setActiveTab('company-costs');
                } else {
                  openCompanyAreaUnlock('company-costs');
                }
              } catch (err) {
                console.error('[CompanyArea] Navigation error:', err);
              }
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 touch-manipulation select-none ${
              isCompanyAreaUnlocked
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-black ring-1 ring-amber-400/50'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
            title="Área da Empresa (Custos & Fornecedores protegidos com senha)"
            aria-label="Área da Empresa"
          >
            {isCompanyAreaUnlocked ? (
              <Unlock className="w-3.5 h-3.5 text-slate-950 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="hidden sm:inline">Área da Empresa</span>
            <span className="sm:hidden font-bold">Empresa</span>
          </button>


          {/* Share / Copy Updated Catalog Link Button */}
          <button
            type="button"
            onClick={handleShareStoreLink}
            className="px-2.5 py-1.5 sm:py-2 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer shadow-2xs active:scale-95 shrink-0"
            title="Compartilhar catálogo atualizado com os produtos deste celular"
          >
            <Share2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Compartilhar</span>
          </button>

          {/* Live Catalog Refresh Button */}
          <button
            type="button"
            onClick={handleRefreshCatalog}
            disabled={isRefreshingCatalog}
            className="p-1.5 sm:px-2.5 sm:py-2 text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-all cursor-pointer border border-emerald-300 shadow-2xs active:scale-95 flex items-center gap-1 font-bold text-xs disabled:opacity-50"
            title="Sincronizar produtos, preços e estoque em tempo real com a loja"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${isRefreshingCatalog ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sincronizar</span>
            <span className="sm:hidden font-bold">Sync</span>
          </button>

          {/* PWA Install Button */}
          <PWAInstallButton />

          {/* Cart Trigger Button */}
          <button
            onClick={() => setIsCartOpen(true)}
            className="relative px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-2 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="hidden xs:inline">{formatCurrency(cartTotal)}</span>
            {cartTotalItems > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-amber-400 text-slate-950 text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center shadow-xs border-2 border-white">
                {cartTotalItems}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* PAINEL VISÍVEL NA ÁREA DO CLIENTE: ENTREGA, PAGAMENTO E ENVIAR PEDIDO PRO WHATSAPP */}
      {!showCleanOnboarding && (
      <div className="bg-white border-b-2 border-emerald-200/90 p-3 sm:p-4 shrink-0 shadow-xs space-y-3 w-full max-w-full overflow-x-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          
          {/* 1. SELEÇÃO DE RECEBIMENTO: RETIRAR NO LOCAL OU ENTREGA LOCAL */}
          <div className="flex-1 space-y-1.5">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <span>Como deseja receber o pedido?</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const updated = { ...clientUser, deliveryType: 'RETIRADA' as const };
                  setClientUser(updated);
                  localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                }}
                className={`py-2 px-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs min-w-0 ${
                  clientUser.deliveryType === 'RETIRADA'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Store className="w-4 h-4 shrink-0" />
                <span className="truncate">🏪 Retirar no Local</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const updated = { ...clientUser, deliveryType: 'ENTREGA' as const };
                  setClientUser(updated);
                  localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                }}
                className={`py-2 px-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs min-w-0 ${
                  clientUser.deliveryType === 'ENTREGA'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span className="truncate">🛵 Entrega Local</span>
              </button>
            </div>
          </div>

          {/* 2. SELEÇÃO DE PAGAMENTO: PIX OU CARTÃO OU DINHEIRO */}
          <div className="flex-1 space-y-1.5 min-w-0">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <span>Forma de Pagamento:</span>
            </span>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {/* Botão Pix */}
              <button
                type="button"
                onClick={() => setPaymentMethod('PIX')}
                className={`py-2 px-1.5 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer shadow-2xs min-w-0 ${
                  paymentMethod === 'PIX'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
                <span className="truncate">⚡ Pix</span>
              </button>

              {/* Botão Cartão */}
              <button
                type="button"
                onClick={() => {
                  if (paymentMethod !== 'CARTAO_CREDITO' && paymentMethod !== 'CARTAO_DEBITO') {
                    setPaymentMethod('CARTAO_CREDITO');
                  }
                }}
                className={`py-2 px-1.5 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer shadow-2xs min-w-0 ${
                  paymentMethod === 'CARTAO_CREDITO' || paymentMethod === 'CARTAO_DEBITO'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-500/20'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-400 shrink-0" />
                <span className="truncate">💳 Cartão</span>
              </button>

              {/* Botão Dinheiro */}
              <button
                type="button"
                onClick={() => setPaymentMethod('DINHEIRO')}
                className={`py-2 px-1.5 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer shadow-2xs min-w-0 ${
                  paymentMethod === 'DINHEIRO'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-500/20'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Banknote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
                <span className="truncate">💵 Dinheiro</span>
              </button>
            </div>
          </div>

          {/* 3. BOTÃO PRA ENVIAR PAGAMENTO / PEDIDO PRO WHATSAPP */}
          <div className="shrink-0 flex flex-col justify-end">
            <button
              type="button"
              onClick={() => {
                if (detailedCart.length === 0) {
                  showToast('info', 'Sacola Vazia', 'Adicione produtos abaixo à sua sacola para enviar o pedido.');
                  return;
                }
                handleSendOrderToWhatsApp();
              }}
              className={`w-full lg:w-auto py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md active:scale-95 ${
                detailedCart.length > 0
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white animate-pulse'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
              }`}
              title="Finalizar compra e enviar detalhes e comprovante direto para o WhatsApp"
            >
              <Send className="w-4 h-4 text-emerald-200" />
              <span>
                {detailedCart.length > 0 
                  ? `Enviar Pedido WhatsApp (${formatCurrency(cartTotal)})`
                  : 'Enviar Pedido pro WhatsApp'}
              </span>
            </button>
          </div>

        </div>

        {/* CAMPO DE ENDEREÇO QUANDO ENTREGA LOCAL ESTIVER SELECIONADA */}
        {clientUser.deliveryType === 'ENTREGA' && (
          <div className="p-2.5 bg-emerald-50/90 border border-emerald-200 rounded-xl space-y-1 animate-scale-up">
            <label className="text-[11px] font-black text-emerald-950 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>Adicione seu Endereço para Entrega Local:</span>
              </span>
              <span className="text-[10px] bg-emerald-200 text-emerald-900 font-bold px-1.5 py-0.2 rounded">
                Obrigatório para entrega
              </span>
            </label>
            <input
              type="text"
              placeholder="Ex: Rua, número, bairro, complemento ou ponto de referência"
              value={clientUser.address}
              onChange={e => {
                const updated = { ...clientUser, address: e.target.value };
                setClientUser(updated);
                localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
              }}
              className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>
        )}

        {/* SUB-MODALIDADES DO CARTÃO (CRÉDITO / DÉBITO) */}
        {(paymentMethod === 'CARTAO_CREDITO' || paymentMethod === 'CARTAO_DEBITO') && (
          <div className="flex items-center gap-2 p-2 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-950 animate-scale-up">
            <CreditCard className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="font-bold text-[11px]">Tipo de Cartão na Maquininha:</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentMethod('CARTAO_CREDITO')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  paymentMethod === 'CARTAO_CREDITO' ? 'bg-blue-600 text-white' : 'bg-white border border-blue-200 text-blue-800'
                }`}
              >
                Crédito
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('CARTAO_DEBITO')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  paymentMethod === 'CARTAO_DEBITO' ? 'bg-blue-600 text-white' : 'bg-white border border-blue-200 text-blue-800'
                }`}
              >
                Débito
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Search & Category Filter Section */}
      {!showCleanOnboarding && (
      <div className="p-3 bg-white border-b border-slate-200 shrink-0 space-y-2.5">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar produtos pelo nome..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-8 py-2.5 bg-slate-100 border border-slate-200 focus:bg-white focus:border-emerald-500 rounded-xl text-xs font-medium text-slate-900 outline-none transition-all placeholder:text-slate-400"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Product Count & Clear Search */}
        <div className="flex items-center justify-between text-xs pt-0.5">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}
          </span>
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Limpar busca
            </button>
          )}
        </div>
      </div>
      )}

      {/* Main Catalog Grid */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 pb-28">
        <div className="max-w-6xl mx-auto">
          {showCleanOnboarding ? (
            <div className="max-w-lg mx-auto my-2 sm:my-6 bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
              <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white p-5 sm:p-6">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-black uppercase tracking-wider mb-3">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Área de Produtos Limpa & Isolada</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  Cadastre Sua Empresa para Começar
                </h2>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Cada número de celular tem sua loja 100% separada. Nenhuma empresa vê os produtos de outra empresa.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setRegError('');
                  const cleanName = regCompanyName.trim();
                  const phoneDigits = regPhone.replace(/\D/g, '');
                  const cleanPass = regPassword.trim();

                  if (cleanName.length < 2) {
                    setRegError('Digite o nome da sua empresa ou loja.');
                    return;
                  }
                  if (phoneDigits.length < 8) {
                    setRegError('Digite seu número de celular/WhatsApp com DDD (mínimo 8 dígitos).');
                    return;
                  }
                  if (cleanPass.length < 4) {
                    setRegError('Crie uma senha exclusiva com no mínimo 4 dígitos/caracteres.');
                    return;
                  }
                  if (cleanPass !== regConfirmPassword.trim()) {
                    setRegError('A confirmação da senha não confere.');
                    return;
                  }

                  const created = registerMerchantWorkspace({
                    companyName: cleanName,
                    phone: phoneDigits,
                    password: cleanPass
                  });
                  showToast(
                    'success',
                    'Empresa Cadastrada!',
                    `"${created.name}" criada com área limpa. Cadastre agora seus próprios produtos!`
                  );
                }}
                className="p-5 sm:p-6 space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Nome da Sua Empresa / Loja *</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Ex: Loja da Maria, Studio Beleza, Mercadinho..."
                    value={regCompanyName}
                    onChange={e => {
                      setRegCompanyName(e.target.value);
                      if (regError) setRegError('');
                    }}
                    className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 focus:bg-white focus:border-emerald-600 rounded-xl text-sm font-bold text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Seu Número de Celular / WhatsApp *</span>
                    </span>
                    {regPhone.replace(/\D/g, '').length >= 8 && (
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-mono">
                        ✓ {formatPhoneQuick(regPhone)}
                      </span>
                    )}
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder="(00) 00000-0000"
                    value={regPhone}
                    onChange={e => {
                      setRegPhone(e.target.value);
                      if (regError) setRegError('');
                    }}
                    className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 focus:bg-white focus:border-emerald-600 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none tracking-wide"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    👁️ Número visível aqui no cadastro e na área restrita para você conferir se digitou certo (nunca exibido aos clientes).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span>Sua Senha Exclusiva *</span>
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={4}
                      placeholder="Mínimo 4 dígitos"
                      value={regPassword}
                      onChange={e => {
                        setRegPassword(e.target.value);
                        if (regError) setRegError('');
                      }}
                      className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 focus:bg-white focus:border-emerald-600 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none tracking-widest"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Confirmar Senha *
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={4}
                      placeholder="Repita sua senha"
                      value={regConfirmPassword}
                      onChange={e => {
                        setRegConfirmPassword(e.target.value);
                        if (regError) setRegError('');
                      }}
                      className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 focus:bg-white focus:border-emerald-600 rounded-xl text-sm font-mono font-bold text-slate-900 outline-none tracking-widest"
                    />
                  </div>
                </div>

                {regError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700">
                    {regError}
                  </div>
                )}

                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 font-medium text-center leading-relaxed">
                  Qualquer dúvida, entrar em contato com o administrador pelo Instagram.
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Criar Minha Loja Limpa & Cadastrar Produtos</span>
                </button>

                <div className="pt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => openCompanyAreaUnlock('quick-add-product')}
                    className="text-xs font-bold text-slate-600 hover:text-indigo-700 underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Já cadastrei minha empresa neste aparelho • Entrar</span>
                  </button>
                </div>
              </form>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 p-6">
              <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                {search ? '🔍' : '📦'}
              </div>
              <h3 className="font-bold text-slate-800 text-sm">
                {search ? 'Nenhum produto encontrado' : 'Sua área de produtos está limpa'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                {search
                  ? 'Tente buscar por outro termo digitando no campo de pesquisa acima.'
                  : hasRegisteredCompany && (!isSharedStoreUrl || isCurrentStoreOwned)
                  ? 'Cadastre seus produtos agora para começar a vender e compartilhar seu link exclusivo.'
                  : 'Nenhum produto disponível nesta loja no momento.'}
              </p>
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-3 px-4 py-2 bg-emerald-50 text-emerald-700 font-bold text-xs rounded-xl hover:bg-emerald-100 cursor-pointer"
                >
                  Limpar Busca
                </button>
              ) : (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {hasRegisteredCompany && (!isSharedStoreUrl || isCurrentStoreOwned) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isCompanyAreaUnlocked) {
                          setActiveTab('quick-add-product');
                        } else {
                          openCompanyAreaUnlock('quick-add-product');
                        }
                      }}
                      className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md cursor-pointer inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Cadastrar Meus Produtos</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRefreshCatalog}
                    disabled={isRefreshingCatalog}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md cursor-pointer inline-flex items-center gap-2"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshingCatalog ? 'animate-spin' : ''}`} />
                    <span>{isRefreshingCatalog ? 'Sincronizando...' : 'Carregar Produtos da Loja'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {filteredProducts.map(product => {
                const qtyInCart = cartItems[product.id] || 0;
                const isWholesaleApplicable = Boolean(
                  product.wholesalePrice &&
                  product.wholesaleMinQty &&
                  qtyInCart >= product.wholesaleMinQty
                );
                const currentPrice = isWholesaleApplicable 
                  ? (product.wholesalePrice || product.salePrice) 
                  : product.salePrice;

                const isOutOfStock = product.currentStock <= 0;
                const isMaxReached = !isOutOfStock && qtyInCart >= product.currentStock;

                return (
                  <div
                    key={product.id}
                    className={`bg-white rounded-2xl border transition-all overflow-hidden flex flex-col shadow-xs hover:shadow-md ${
                      isOutOfStock
                        ? 'border-slate-200 opacity-90'
                        : qtyInCart > 0 
                        ? 'border-emerald-500 ring-2 ring-emerald-500/10' 
                        : 'border-slate-200'
                    }`}
                  >
                    {/* Product Image Banner */}
                    <div className="h-36 sm:h-40 bg-slate-100 relative overflow-hidden group">
                      <img
                        src={getProductImage(product.category, product.imageUrl)}
                        alt={product.name}
                        className={`w-full h-full object-cover transition-transform duration-300 ${
                          isOutOfStock ? 'grayscale-40 contrast-75' : 'group-hover:scale-105'
                        }`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>

                      {/* Out of Stock Overlay Ribbon */}
                      {isOutOfStock && (
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-2">
                          <span className="px-3 py-1 bg-rose-600/95 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg border border-rose-400/50 flex items-center gap-1.5 animate-pulse">
                            <Ban className="w-3.5 h-3.5" />
                            <span>Indisponível</span>
                          </span>
                        </div>
                      )}


                      {/* Stock Badge */}
                      <span className={`absolute top-2.5 right-2.5 px-2 py-0.5 text-[10px] font-bold rounded-md backdrop-blur-md flex items-center gap-1 ${
                        isOutOfStock 
                          ? 'bg-rose-600 text-white shadow-sm' 
                          : product.currentStock <= product.minStock
                          ? 'bg-amber-500/90 text-white'
                          : 'bg-emerald-600/90 text-white'
                      }`}>
                        {isOutOfStock ? (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            <span>Esgotado</span>
                          </>
                        ) : (
                          `${product.currentStock} em estoque`
                        )}
                      </span>

                      {/* Package/Unit Pill on image bottom */}
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-white text-[11px] font-medium">
                        <span className="bg-slate-900/80 px-2 py-0.5 rounded font-mono">
                          {product.unit} • {product.itemsPerUnit} un/pct
                        </span>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className={`font-bold text-xs sm:text-sm line-clamp-2 leading-tight ${
                          isOutOfStock ? 'text-slate-700' : 'text-slate-900'
                        }`}>
                          {product.name}
                        </h4>
                        
                        {product.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-1">
                            {product.description}
                          </p>
                        )}

                        {/* Stock Alert Warning if out of stock */}
                        {isOutOfStock && (
                          <div className="mt-2 px-2 py-1 bg-rose-50 border border-rose-200 rounded-lg text-[10px] text-rose-800 font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                            <span>Produto indisponível no estoque</span>
                          </div>
                        )}

                        {/* Wholesale Alert Tag */}
                        {!isOutOfStock && product.wholesalePrice && product.wholesaleMinQty && (
                          <div className="mt-2 px-2 py-1 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-900 font-medium flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>Atacado ({product.wholesaleMinQty}+ un): <strong>{formatCurrency(product.wholesalePrice)}</strong> cada</span>
                          </div>
                        )}
                      </div>

                      {/* Pricing, Quick Update and Action Button */}
                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div>
                            <p className="text-[10px] text-slate-400 font-semibold uppercase">Preço</p>
                            <p className={`text-base font-black leading-none ${
                              isOutOfStock ? 'text-slate-500 line-through' : 'text-slate-900'
                            }`}>
                              {formatCurrency(currentPrice)}
                            </p>
                          </div>
                        </div>

                        {/* Quantity Controls with Out of Stock Protection */}
                        {isOutOfStock ? (
                          <button
                            type="button"
                            onClick={() => handleUnavailableClick(product)}
                            className="px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-black text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                            title="Clique para ver alerta de indisponibilidade"
                          >
                            <Ban className="w-3.5 h-3.5 text-rose-600" />
                            <span>Indisponível</span>
                          </button>
                        ) : qtyInCart === 0 ? (
                          <button
                            type="button"
                            onClick={() => updateProductQty(product.id, 1)}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        ) : (
                          <div className="flex flex-col items-end gap-1">
                            <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-300 rounded-xl p-1">
                              <button
                                type="button"
                                onClick={() => updateProductQty(product.id, -1)}
                                className="w-7 h-7 bg-white hover:bg-emerald-100 text-emerald-800 rounded-lg flex items-center justify-center font-black transition-colors cursor-pointer shadow-xs"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center font-black text-xs text-emerald-950">
                                {qtyInCart}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateProductQty(product.id, 1)}
                                disabled={isMaxReached}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center font-black transition-colors shadow-xs ${
                                  isMaxReached 
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed' 
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                }`}
                                title={isMaxReached ? `Estoque máximo atingido (${product.currentStock})` : 'Adicionar mais 1'}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {isMaxReached && (
                              <span className="text-[9px] font-bold text-amber-700">
                                Máx: {product.currentStock}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer Signature */}
          <div className="mt-10 pt-6 pb-4 text-center border-t border-slate-200 space-y-1">
            <p className="text-xs font-bold text-slate-700">{currentCompany?.name || 'Loja Virtual'}</p>
            <p className="text-[11px] text-slate-400">
              Catálogo de Produtos & Pedidos Rápidos via WhatsApp
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleQuickAppUpdate}
                className="text-[10px] text-emerald-800 hover:bg-emerald-100 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                title={`Versão ${appVersion} Oficial - Toque para atualizar em tempo real`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Versão {appVersion} Oficial</span>
              </button>
              <button
                type="button"
                onClick={handleQuickAppUpdate}
                className="text-[10px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
              >
                Atualizar App
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Bottom Cart Bar for Mobile */}
      {cartTotalItems > 0 && !isCartOpen && (
        <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96 z-30 animate-slide-up">
          <div className="bg-slate-900 text-white p-3.5 rounded-2xl shadow-2xl border border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-emerald-500 text-slate-950 rounded-xl flex items-center justify-center font-black text-sm">
                {cartTotalItems}
              </div>
              <div>
                <p className="text-[10px] text-slate-400 font-bold uppercase">Total da Sacola</p>
                <p className="text-base font-black text-emerald-400">{formatCurrency(cartTotal)}</p>
              </div>
            </div>

            <button
              onClick={() => setIsCartOpen(true)}
              className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95"
            >
              <span>Ver Pedido</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cart & Checkout Modal Drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col overflow-hidden animate-slide-left">
            {/* Drawer Header */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm uppercase tracking-wide">Minha Sacola de Compras</h3>
              </div>
              <button
                onClick={() => setIsCartOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-28 sm:pb-8">
              {/* Customer Info Card */}
              {clientUser.name.trim() && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-950 flex items-center justify-between">
                  <div>
                    <p className="font-bold">{clientUser.name}</p>
                    <p className="text-[11px] text-emerald-700">WhatsApp Identificado (Oculto)</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { 
                      setInputName(clientUser.name);
                      setInputPhone(clientUser.phone);
                      setInputAddress(clientUser.address);
                      setSelectedDeliveryType(clientUser.deliveryType);
                      setIsEditUserModalOpen(true); 
                    }}
                    className="text-[11px] font-bold text-emerald-800 underline cursor-pointer"
                  >
                    Alterar
                  </button>
                </div>
              )}

              {/* OUT OF STOCK ALERT BANNER IN CART */}
              {hasStockError && (
                <div className="p-3.5 bg-rose-50 border-2 border-rose-300 rounded-2xl text-rose-950 space-y-2">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-black text-rose-950">Atenção: Itens Indisponíveis no Estoque!</p>
                      <p className="text-rose-700 mt-0.5 leading-relaxed">
                        Existem produtos esgotados ou com quantidade superior ao estoque em sua sacola. O pedido não pode ser finalizado com itens esgotados.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFixCartStock}
                    className="w-full py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ajustar Sacola Automaticamente</span>
                  </button>
                </div>
              )}

              {/* Items List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
                  <span>Itens Selecionados ({detailedCart.length})</span>
                  <button
                    onClick={clearClientCart}
                    className="text-rose-600 hover:text-rose-700 text-[11px] flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Esvaziar</span>
                  </button>
                </div>

                {detailedCart.map(item => {
                  const isItemOutOfStock = item.product.currentStock <= 0;
                  const isItemExceeding = item.quantity > item.product.currentStock;

                  return (
                    <div 
                      key={item.product.id} 
                      className={`p-3 rounded-2xl flex flex-col gap-2 border transition-all ${
                        isItemOutOfStock 
                          ? 'bg-rose-50/80 border-rose-300' 
                          : isItemExceeding
                          ? 'bg-amber-50/80 border-amber-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-xs text-slate-900 truncate">{item.product.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {item.quantity} x {formatCurrency(item.unitPrice)}
                            {item.isWholesaleApplied && <span className="text-emerald-700 font-bold ml-1">(Atacado)</span>}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg p-0.5">
                            <button
                              onClick={() => updateProductQty(item.product.id, -1)}
                              className="w-6 h-6 flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-bold text-xs text-slate-900">{item.quantity}</span>
                            <button
                              onClick={() => updateProductQty(item.product.id, 1)}
                              disabled={isItemOutOfStock || item.quantity >= item.product.currentStock}
                              className={`w-6 h-6 flex items-center justify-center rounded ${
                                isItemOutOfStock || item.quantity >= item.product.currentStock
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-slate-600 hover:bg-slate-100 cursor-pointer'
                              }`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <p className="font-black text-xs text-slate-900 w-16 text-right">
                            {formatCurrency(item.total)}
                          </p>
                        </div>
                      </div>

                      {/* Item Stock Warning Banner */}
                      {isItemOutOfStock ? (
                        <div className="flex items-center justify-between p-1.5 bg-rose-100/90 border border-rose-300 rounded-xl text-[10px] text-rose-900 font-bold">
                          <span className="flex items-center gap-1">
                            <Ban className="w-3 h-3 text-rose-600" />
                            Produto Esgotado (0 un em estoque)
                          </span>
                          <button
                            type="button"
                            onClick={() => updateProductQty(item.product.id, -item.quantity)}
                            className="text-rose-700 hover:text-rose-950 underline cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      ) : isItemExceeding ? (
                        <div className="flex items-center justify-between p-1.5 bg-amber-100/90 border border-amber-300 rounded-xl text-[10px] text-amber-900 font-bold">
                          <span className="flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-amber-700" />
                            Estoque insuficiente: máximo {item.product.currentStock} un.
                          </span>
                          <button
                            type="button"
                            onClick={() => setProductExactQty(item.product.id, item.product.currentStock)}
                            className="text-amber-800 hover:text-amber-950 underline cursor-pointer"
                          >
                            Ajustar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Identificação do Cliente */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Seus Dados para o Pedido</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">Para identificar você no WhatsApp</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Seu Nome / Empresa</label>
                    <input
                      type="text"
                      placeholder="Ex: Maria Silva"
                      value={clientUser.name}
                      onChange={e => {
                        const updated = { ...clientUser, name: e.target.value };
                        setClientUser(updated);
                        localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Seu WhatsApp (Oculto)</label>
                    <input
                      type="password"
                      placeholder="****************"
                      value={clientUser.phone}
                      onChange={e => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                        let formatted = digits;
                        if (digits.length > 2) {
                          formatted = `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
                        }
                        if (digits.length > 7) {
                          formatted = `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
                        }
                        const updated = { ...clientUser, phone: formatted };
                        setClientUser(updated);
                        localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500 outline-none tracking-widest"
                    />
                  </div>
                </div>
              </div>

              {/* 1. Como deseja receber seu pedido? Retirar no Local vs Entrega Local */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Como deseja receber?
                  </label>
                  <span className="text-[10px] text-emerald-700 font-semibold">
                    {clientUser.deliveryType === 'ENTREGA' ? '🛵 Entrega Local' : '🏪 Retirada no Local'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...clientUser, deliveryType: 'RETIRADA' as const };
                      setClientUser(updated);
                      localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                    }}
                    className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      clientUser.deliveryType === 'RETIRADA'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Store className="w-5 h-5" />
                    <span>🏪 Retirar no Local</span>
                    <span className="text-[10px] font-normal opacity-85">Retirada no balcão</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...clientUser, deliveryType: 'ENTREGA' as const };
                      setClientUser(updated);
                      localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                    }}
                    className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      clientUser.deliveryType === 'ENTREGA'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Truck className="w-5 h-5" />
                    <span>🛵 Entrega Local</span>
                    <span className="text-[10px] font-normal opacity-85">Receber no endereço</span>
                  </button>
                </div>

                {/* Campo de Endereço quando Entrega Local estiver ativa */}
                {clientUser.deliveryType === 'ENTREGA' && (
                  <div className="mt-2.5 p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl space-y-1.5">
                    <label className="block text-[11px] font-black text-emerald-950 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Endereço Completo para Entrega Local:</span>
                      </span>
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded">
                        Obrigatório
                      </span>
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Rua das Flores, nº 120, Bairro Centro, Apto 201 (Ref: Próximo à padaria)"
                      value={clientUser.address}
                      onChange={e => {
                        const updated = { ...clientUser, address: e.target.value };
                        setClientUser(updated);
                        localStorage.setItem(STORAGE_KEY_CLIENT_USER, JSON.stringify(updated));
                      }}
                      className="w-full px-3.5 py-2.5 border border-emerald-300 rounded-xl text-xs font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-300 outline-none"
                    />
                    <p className="text-[10px] text-emerald-800 leading-tight">
                      📍 O entregador levará seus produtos diretamente neste endereço.
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Forma de Pagamento */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Forma de Pagamento
                  </label>
                  <span className="text-[10px] text-slate-500 font-medium">
                    Escolha como prefere pagar
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {/* Botão Pix */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('PIX')}
                    className={`p-3 rounded-2xl border text-xs font-black flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      paymentMethod === 'PIX'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <QrCode className="w-5 h-5 text-emerald-500" />
                    <span>⚡ Pix</span>
                    <span className="text-[10px] font-normal opacity-85">Instantâneo</span>
                  </button>

                  {/* Botão Cartão */}
                  <button
                    type="button"
                    onClick={() => {
                      if (paymentMethod !== 'CARTAO_CREDITO' && paymentMethod !== 'CARTAO_DEBITO') {
                        setPaymentMethod('CARTAO_CREDITO');
                      }
                    }}
                    className={`p-3 rounded-2xl border text-xs font-black flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      paymentMethod === 'CARTAO_CREDITO' || paymentMethod === 'CARTAO_DEBITO'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-blue-500" />
                    <span>💳 Cartão</span>
                    <span className="text-[10px] font-normal opacity-85">Maquininha</span>
                  </button>

                  {/* Botão Dinheiro */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('DINHEIRO')}
                    className={`p-3 rounded-2xl border text-xs font-black flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      paymentMethod === 'DINHEIRO'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-md ring-2 ring-amber-500/20'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-5 h-5 text-amber-500" />
                    <span>💵 Dinheiro</span>
                    <span className="text-[10px] font-normal opacity-85">No local</span>
                  </button>
                </div>

                {/* Cartão de Crédito ou Débito Sub-opções */}
                {(paymentMethod === 'CARTAO_CREDITO' || paymentMethod === 'CARTAO_DEBITO') && (
                  <div className="mt-2 p-3 bg-blue-50/90 border border-blue-200 rounded-2xl space-y-2">
                    <p className="text-[11px] font-bold text-blue-950 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                        <span>Modalidade do Cartão:</span>
                      </span>
                      <span className="text-[10px] text-blue-700 font-semibold">Levar Maquininha</span>
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('CARTAO_CREDITO')}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'CARTAO_CREDITO'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-100/50'
                        }`}
                      >
                        💳 Cartão de Crédito
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('CARTAO_DEBITO')}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          paymentMethod === 'CARTAO_DEBITO'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-100/50'
                        }`}
                      >
                        💳 Cartão de Débito
                      </button>
                    </div>
                    <div className="text-[10px] text-blue-800 bg-white/70 p-2 rounded-xl border border-blue-100 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>
                        {clientUser.deliveryType === 'ENTREGA'
                          ? '🛵 O entregador levará a maquininha até seu endereço de entrega.'
                          : '🏪 A maquininha de cartão estará disponível no balcão da loja para pagamento.'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Dinheiro Troco Input */}
                {paymentMethod === 'DINHEIRO' && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                    <label className="block text-[11px] font-bold text-amber-900 mb-1">
                      Precisa de troco para quanto? (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: 50,00 ou 100,00"
                      value={cashChangeFor}
                      onChange={e => setCashChangeFor(e.target.value)}
                      className="w-full px-3 py-2 border border-amber-300 rounded-lg text-xs font-medium bg-white outline-none"
                    />
                    <p className="text-[10px] text-amber-800">
                      Deixe em branco se for pagar com o valor exato.
                    </p>
                  </div>
                )}

                {/* Pix Quick Info */}
                {paymentMethod === 'PIX' && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Chave Pix:</span>
                        <span className="font-mono text-emerald-800 tracking-widest select-none font-bold">****************</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyPix}
                        className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow-xs active:scale-95"
                      >
                        {copiedPixKey ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPixKey ? 'Copiado!' : 'Copiar Chave'}</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-emerald-800 pt-1.5 border-t border-emerald-200/60">
                      <span>Recebedor: <strong>{activeSeller?.merchantName || activeSeller?.name || currentCompany?.name}</strong></span>
                      <span className="text-[10px] bg-emerald-200/70 text-emerald-900 font-bold px-1.5 py-0.5 rounded">Banco: {activeBank.shortName}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Observações do Pedido */}
              <div className="pt-2 border-t border-slate-200">
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                  Observações do Pedido (Opcional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Pode entregar até as 17h, interfone 42..."
                  value={orderNotes}
                  onChange={e => setOrderNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 bg-slate-50 focus:bg-white outline-none resize-none"
                />
              </div>
            </div>

            {/* Drawer Footer / Submit */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
              <div className="space-y-1 text-xs">
                {cartDiscount > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal:</span>
                    <span>{formatCurrency(cartSubtotal)}</span>
                  </div>
                )}
                {cartDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>Desconto Atacado:</span>
                    <span>-{formatCurrency(cartDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black text-slate-900 pt-1 border-t border-slate-200">
                  <span>Total a Pagar:</span>
                  <span className="text-base text-emerald-600">{formatCurrency(cartTotal)}</span>
                </div>
              </div>

              {/* Stock Warning Action or WhatsApp Submit Button */}
              {hasStockError ? (
                <div className="space-y-2">
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] font-bold text-center flex items-center justify-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Ajuste os itens esgotados antes de enviar o pedido</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFixCartStock}
                    className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Ajustar Itens & Continuar</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSendOrderToWhatsApp}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4 fill-white" />
                  <span>Enviar Pedido no WhatsApp ({formatCurrency(cartTotal)})</span>
                </button>
              )}

              <p className="text-[10px] text-center text-slate-400">
                Seu pedido será enviado formatado diretamente para o WhatsApp do vendedor.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Order Completed Success Modal */}
      {completedOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-emerald-600 text-white p-6 text-center">
              <div className="w-16 h-16 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-100" />
              </div>
              <h2 className="text-xl font-black">Pedido Enviado com Sucesso!</h2>
              <p className="text-xs text-emerald-100 mt-1">
                Pedido <strong>#{completedOrder.orderCode}</strong> no valor de <strong>{formatCurrency(completedOrder.cartTotal)}</strong>
              </p>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <p className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">Resumo do Pedido & Entrega:</p>
                <div className="space-y-1 text-slate-700">
                  <p>👤 <strong>Cliente:</strong> {completedOrder.customerName}</p>
                  <p>📦 <strong>Itens:</strong> {completedOrder.cart.length} produtos ({cartTotalItems} un/pcts)</p>
                  
                  {/* Entrega Local com Endereço ou Retirada */}
                  <div className="pt-1 border-t border-slate-200/60">
                    <p className="font-bold text-emerald-950 flex items-start gap-1">
                      {completedOrder.deliveryType === 'ENTREGA' ? (
                        <>
                          <Truck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>
                            <strong>Entrega Local:</strong> {completedOrder.deliveryAddress || 'Endereço informado'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Store className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span><strong>Retirada no Local:</strong> Balcão da loja</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="pt-1 border-t border-slate-200/60">
                    <p className="text-slate-900 font-bold flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Forma de Pagamento: {getPaymentMethodName(completedOrder.paymentMethod, completedOrder.cashChangeFor)}</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Botão de Destaque: Enviar Pagamento pro WhatsApp */}
              <a
                href={generateWhatsAppPaymentProofLink(completedOrder, paymentSettings, activeSeller)}
                target="_blank"
                rel="noreferrer"
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4 fill-white" />
                <span>📲 Enviar Pagamento pro WhatsApp</span>
              </a>

              {/* Cartão de Crédito / Débito Box (Levar Maquininha) */}
              {(completedOrder.paymentMethod === 'CARTAO_CREDITO' || completedOrder.paymentMethod === 'CARTAO_DEBITO') && (
                <div className="p-4 bg-blue-50 border-2 border-blue-200 rounded-2xl space-y-3 text-blue-950 shadow-xs">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
                      💳
                    </div>
                    <div>
                      <p className="font-black text-xs">
                        Pagamento no Cartão ({completedOrder.paymentMethod === 'CARTAO_CREDITO' ? 'Crédito' : 'Débito'})
                      </p>
                      <p className="text-[10px] text-blue-700">Maquininha habilitada</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-blue-200 text-[11px] space-y-1">
                    <p className="font-semibold text-blue-900">
                      {completedOrder.deliveryType === 'ENTREGA'
                        ? '🛵 O entregador levará a maquininha de cartão até o seu endereço para você realizar o pagamento na entrega.'
                        : '🏪 A maquininha de cartão estará no balcão da loja para você pagar ao retirar seus produtos.'}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total a passar na maquininha: <strong className="text-blue-900 font-bold">{formatCurrency(completedOrder.cartTotal)}</strong>
                    </p>
                  </div>

                  <a
                    href={generateWhatsAppPaymentProofLink(completedOrder, paymentSettings, activeSeller)}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Avisar Vendedor que vai pagar no Cartão</span>
                  </a>
                </div>
              )}

              {/* Pix Info, QR Code & Instant Bank Payment Alert */}
              {completedOrder.paymentMethod === 'PIX' && (
                <div className="p-4 bg-emerald-50 border-2 border-emerald-300 rounded-2xl text-center space-y-3.5 shadow-xs">
                  {/* Status Header */}
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-emerald-950 flex items-center gap-1.5 uppercase tracking-wide">
                      <QrCode className="w-4 h-4 text-emerald-700" />
                      Pagamento via Pix
                    </span>
                    
                    {pixPaymentStatus === 'CONFIRMED' ? (
                      <span className="px-2.5 py-1 bg-emerald-600 text-white rounded-full text-[10px] font-black flex items-center gap-1 shadow-xs animate-bounce">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Pago no Banco</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-amber-500 text-white rounded-full text-[10px] font-black flex items-center gap-1 shadow-xs animate-pulse">
                        <Radio className="w-3.5 h-3.5" />
                        <span>Aguardando Banco</span>
                      </span>
                    )}
                  </div>

                  {/* Bank Webhook Radar Status */}
                  <div className={`p-2.5 rounded-xl border text-xs text-left transition-all ${
                    pixPaymentStatus === 'CONFIRMED'
                      ? 'bg-emerald-100/80 border-emerald-400 text-emerald-950'
                      : 'bg-white border-emerald-200 text-slate-700 shadow-xs'
                  }`}>
                    <div className="flex items-start gap-2">
                      <div className={`w-3 h-3 rounded-full mt-0.5 shrink-0 ${
                        pixPaymentStatus === 'CONFIRMED'
                          ? 'bg-emerald-600'
                          : radarPulseCount % 2 === 0 ? 'bg-amber-500 scale-110' : 'bg-emerald-500 scale-90'
                      } transition-transform duration-300`} />
                      <div className="flex-1">
                        <p className="font-bold text-[11px]">
                          {pixPaymentStatus === 'CONFIRMED'
                            ? `Dinheiro Recebido no ${activeBank.shortName}!`
                            : `Identificando Transferência no ${activeBank.shortName}...`}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                          {pixPaymentStatus === 'CONFIRMED'
                            ? `Autenticação E2E: ${pixE2EId || 'CONFIRMADO'}`
                            : 'O sistema avisa e toca o alerta no mesmo segundo em que o valor cai no banco.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Real-time Bank Push Notification Alert Display */}
                  {bankAlert && bankAlert.visible && (
                    <div className="p-3 bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-xl text-left shadow-lg border border-emerald-400 animate-scale-up space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Bell className="w-3 h-3 text-amber-300 animate-bounce" />
                          Alerta Bancário em Tempo Real
                        </span>
                        <span className="text-[10px] opacity-80">{bankAlert.time}</span>
                      </div>
                      <p className="font-black text-xs pt-1">
                        Transferência Pix de {formatCurrency(bankAlert.amount)} Recebida no {bankAlert.bankTag}!
                      </p>
                      <p className="text-[10px] text-emerald-100">
                        O dinheiro caiu no banco e o pagamento do pedido #{completedOrder.orderCode} foi confirmado com sucesso.
                      </p>
                    </div>
                  )}

                  {/* QR Code */}
                  {pixQrDataUrl && (
                    <div className="relative inline-block">
                      <img
                        src={pixQrDataUrl}
                        alt="QR Code Pix"
                        className={`w-36 h-36 mx-auto rounded-xl border p-1 bg-white shadow-xs transition-all ${
                          pixPaymentStatus === 'CONFIRMED' ? 'border-emerald-500 opacity-60' : 'border-emerald-300'
                        }`}
                      />
                      {pixPaymentStatus === 'CONFIRMED' && (
                        <div className="absolute inset-0 bg-emerald-950/30 rounded-xl flex items-center justify-center">
                          <span className="px-3 py-1 bg-emerald-600 text-white font-black text-xs rounded-lg shadow-md flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>PAGO</span>
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    {pixPayloadCode && (
                      <button
                        type="button"
                        onClick={handleCopyPayload}
                        className="py-3 px-3 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all"
                      >
                        {copiedPayloadCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedPayloadCode ? 'Código Copiado com Sucesso!' : 'Copiar Pix Copia e Cola'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCopyPix}
                      className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all"
                    >
                      {copiedPixKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPixKey ? 'Chave Pix Copiada com Sucesso!' : 'Copiar Chave Pix'}</span>
                    </button>

                    {/* Botão de Enviar Comprovante do Pix no WhatsApp */}
                    <a
                      href={generateWhatsAppPaymentProofLink(completedOrder, paymentSettings, activeSeller)}
                      target="_blank"
                      rel="noreferrer"
                      className="py-3 px-3 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all"
                    >
                      <Send className="w-4 h-4 fill-white" />
                      <span>📲 Enviar Comprovante do Pix no WhatsApp</span>
                    </a>

                    {/* Instant Simulation Action */}
                    {pixPaymentStatus === 'WAITING' && (
                      <button
                        type="button"
                        onClick={() => handleConfirmBankPayment(true)}
                        className="py-2 px-3 bg-emerald-100 hover:bg-emerald-200 active:scale-95 text-emerald-900 border border-emerald-300 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all"
                      >
                        <Zap className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Simular Notificação de Pagamento no Banco</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                <a
                  href={generateWhatsAppLink(completedOrder, paymentSettings, activeSeller)}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-300 transition-colors"
                >
                  <Send className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Reabrir Pedido Completo no WhatsApp ({activeSeller?.name || 'Vendedor'})</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopyOrderText}
                  className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-2xl font-semibold text-xs flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer"
                >
                  {copiedOrderText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                  <span>{copiedOrderText ? 'Mensagem Copiada!' : 'Copiar Texto do Pedido'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCompletedOrder(null);
                    clearClientCart();
                  }}
                  className="w-full py-2.5 text-slate-500 hover:text-slate-900 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Fazer Novo Pedido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alerta de Produto Indisponível */}
      {unavailableModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-rose-200 overflow-hidden animate-scale-up">
            <div className="bg-rose-600 text-white p-5 text-center">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mx-auto mb-2.5">
                <Ban className="w-7 h-7 text-rose-100" />
              </div>
              <h3 className="text-base font-black uppercase tracking-wide">Produto Indisponível</h3>
              <p className="text-xs text-rose-100 mt-0.5 font-medium">Item sem estoque no momento</p>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-600">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <p className="font-black text-slate-900 text-sm mb-1">{unavailableModalProduct.name}</p>
                <p className="text-[11px] text-slate-500">
                  Categoria: <strong className="text-slate-700">{unavailableModalProduct.category}</strong>
                </p>
                <p className="text-[11px] text-slate-500">
                  Embalagem: <strong className="text-slate-700">{unavailableModalProduct.unit} • {unavailableModalProduct.itemsPerUnit} un/pct</strong>
                </p>
                <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-[11px] text-rose-600 font-bold">Estoque atual:</span>
                  <span className="px-2 py-0.5 bg-rose-100 text-rose-800 font-black rounded-md text-[10px]">
                    0 unidades
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  Para garantir que seu pedido seja entregue sem atrasos, o sistema não permite a compra de produtos que estão fora de estoque.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setUnavailableModalProduct(null)}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                Entendi, ver outros produtos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Opcional de Identificação e Preferências do Cliente */}
      {isEditUserModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-up">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-4 sm:p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-white/20 backdrop-blur-md rounded-xl flex items-center justify-center text-lg">
                  👤
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wide">Seus Dados de Cliente</h3>
                  <p className="text-[11px] text-emerald-100">Personalize seu nome e preferências de compra</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditUserModalOpen(false)}
                className="w-8 h-8 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center text-white text-xs cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleIdentifyCustomer} className="p-4 sm:p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Seu Nome / Razão Social
                </label>
                <input
                  type="text"
                  placeholder="Ex: Seu Nome ou Empresa"
                  value={inputName}
                  onChange={e => setInputName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Seu WhatsApp (Oculto)
                </label>
                <input
                  type="password"
                  placeholder="****************"
                  value={inputPhone}
                  onChange={e => handlePhoneChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500 outline-none tracking-widest"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Endereço para Entrega Local (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Rua, número, bairro e referências..."
                  value={inputAddress}
                  onChange={e => setInputAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs sm:text-sm font-medium text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditUserModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
                >
                  Salvar Dados
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
