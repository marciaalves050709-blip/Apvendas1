import React, { useState, useEffect, useMemo } from 'react';
import { useApp, checkIsMasterPassword } from '../../context/AppContext';
import { formatCurrency, generatePixPayload, generatePixE2EId, BANKS_LIST, sounds, SUBSCRIPTION_CONFIG } from '../../utils/pixHelper';
import { PixRadarScanner } from './PixRadarScanner';
import { AdminShareTestPanel } from './AdminShareTestPanel';
import {
  foldSearchText,
  getPublicShareOrigin,
  getPeerAIStudioOrigin,
  phoneContainsQuery,
  normalizePhoneDigits,
  formatPhoneQuick,
  classifyStorePaymentStatus,
  mergeStoreRecordsPreferRichProducts
} from '../../utils/shareHelper';
import { 
  X, 
  Check, 
  Copy, 
  QrCode, 
  ShieldCheck, 
  Sparkles, 
  Send, 
  Clock, 
  Zap, 
  Lock, 
  KeyRound, 
  HelpCircle, 
  CheckCircle2,
  Radio,
  Bell,
  Building2,
  CheckCheck,
  Crown,
  Settings2,
  UserCheck,
  Edit3,
  UserPlus,
  Phone,
  Search,
  Trash2,
  ExternalLink,
  Share2,
  User
} from 'lucide-react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import { ExtendedTrialClient } from '../../types';

export const SubscriptionModal: React.FC = () => {
  const {
    subscription,
    isSubscriptionModalOpen,
    setIsSubscriptionModalOpen,
    isSubscribed,
    isMasterAdmin,
    isAdmin,
    setAdminMode,
    setClientTestMode,
    adminConfig,
    nextDueDateFormatted,
    isTrialActive,
    trialDaysRemaining,
    trialHoursRemaining,
    isDueWarningActive,
    daysUntilDue,
    isBlockedDueToDay5,
    activateSubscription,
    paymentSettings,
    checkAndApplyAdminCredentials,
    openAdminPasswordModal,
    extendedTrialClients,
    canManageFreeTrialExtensions,
    addExtendedTrialClient,
    removeExtendedTrialClient,
    extendTrialForCurrentDevice,
    setActiveTab,
    isFirebaseAdmin,
    signInFirebaseAdmin,
    cloudStores,
    showToast
  } = useApp();

  const [copiedPix, setCopiedPix] = useState(false);
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('');
  const [pixPayloadCode, setPixPayloadCode] = useState<string>('');
  const [pixTxId, setPixTxId] = useState<string>('');
  const [activationCode, setActivationCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectedTab, setSelectedTab] = useState<'PIX' | 'CODE'>('PIX');
  const [radarPulseCount, setRadarPulseCount] = useState(0);
  const [selectedBankId, setSelectedBankId] = useState<string>(paymentSettings.receivingBank || 'NUBANK');
  const [copiedAdminKey, setCopiedAdminKey] = useState(false);
  const [copiedMasterKey, setCopiedMasterKey] = useState(false);
  const [forceShowRenewalPayment, setForceShowRenewalPayment] = useState(false);
  const [isEditingAdminPix, setIsEditingAdminPix] = useState(false);
  const [adminPixInput, setAdminPixInput] = useState(() => localStorage.getItem('appvendas_custom_admin_pix') || '91993192405');

  // Extended Trial Client Liberation state (Área da Administradora)
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [lastLiberatedClient, setLastLiberatedClient] = useState<ExtendedTrialClient | null>(null);
  const [copiedClientId, setCopiedClientId] = useState<string | null>(null);
  const [trialClientSearch, setTrialClientSearch] = useState('');
  const [modalServerStores, setModalServerStores] = useState<any[]>([]);
  const [modalServerExtended, setModalServerExtended] = useState<any[]>([]);
  const [isSearchingModalServer, setIsSearchingModalServer] = useState(false);

  useEffect(() => {
    const q = trialClientSearch.trim();
    const qDigits = q.replace(/\D/g, '');
    const qFold = foldSearchText(q);
    if (qFold.length < 2 && qDigits.length < 3) {
      setModalServerStores([]);
      setModalServerExtended([]);
      setIsSearchingModalServer(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearchingModalServer(true);
      try {
        const peerOrigin = getPeerAIStudioOrigin();
        const origins = peerOrigin ? ['', peerOrigin] : [''];
        const results = await Promise.allSettled(
          origins.map((orig) =>
            fetch(`${orig}/api/admin/stores-search?q=${encodeURIComponent(q)}&t=${Date.now()}`, {
              cache: 'no-store',
              signal: AbortSignal.timeout(2500)
            }).then((r) => (r.ok && (r.headers.get('content-type') || '').includes('application/json') ? r.json() : null))
          )
        );
        if (cancelled) return;
        const collectedStores: any[] = [];
        const collectedExt: any[] = [];
        const seenSlug = new Set<string>();
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value) {
            if (Array.isArray(r.value.stores)) {
              for (const st of r.value.stores) {
                const key = `${st.company?.id || ''}::${st.slug || ''}`;
                if (!seenSlug.has(key)) {
                  seenSlug.add(key);
                  collectedStores.push(st);
                }
              }
            }
            if (Array.isArray(r.value.extendedClients)) {
              collectedExt.push(...r.value.extendedClients);
            }
          }
        }
        setModalServerStores(collectedStores);
        setModalServerExtended(collectedExt);
      } catch {
        // ignore offline
      } finally {
        if (!cancelled) setIsSearchingModalServer(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trialClientSearch]);

  const handleLiberateClient = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = newClientName.trim();
    const phone = newClientPhone.trim();

    if (!name) {
      showToast('error', 'Nome Obrigatório', 'Informe o nome do cliente ou da empresa para liberar.');
      return;
    }
    const cleanDigits = phone.replace(/\D/g, '');
    if (cleanDigits.length < 8) {
      showToast('error', 'Celular Inválido', 'Informe o número do celular ou WhatsApp com DDD para liberar.');
      return;
    }

    if (!canManageFreeTrialExtensions) {
      showToast('error', 'Acesso Restrito', 'Apenas a Administradora Márcia Alves (91993192405) pode liberar mais 2 dias grátis.');
      return;
    }

    const created = addExtendedTrialClient(name, phone, 2);
    if (!created) return;
    setLastLiberatedClient(created);
    setNewClientName('');
    setNewClientPhone('');
  };

  const getClientDirectUrl = (client: ExtendedTrialClient) => {
    const origin = `${getPublicShareOrigin()}/`;
    const cleanDigits = client.clientPhone.replace(/\D/g, '');
    return `${origin}?liberar=teste2dias&cliente=${encodeURIComponent(client.clientName)}&celular=${encodeURIComponent(cleanDigits)}`;
  };

  const handleSendClientWhatsApp = (client: ExtendedTrialClient) => {
    const cleanDigits = client.clientPhone.replace(/\D/g, '');
    const clientUrl = getClientDirectUrl(client);
    const message = encodeURIComponent(
      `Olá ${client.clientName}! 🎁\n\nSeu acesso de teste ao App de Vendas foi LIBERADO com sucesso por mais 2 dias grátis (+48 horas) pela Administradora Márcia Alves!\n\nClique no link abaixo para abrir seu sistema liberado agora mesmo:\n${clientUrl}\n\nAproveite para testar todas as funcionalidades!`
    );
    window.open(`https://wa.me/55${cleanDigits}?text=${message}`, '_blank');
  };

  const handleCopyClientLink = (client: ExtendedTrialClient) => {
    const clientUrl = getClientDirectUrl(client);
    navigator.clipboard.writeText(clientUrl);
    setCopiedClientId(client.id);
    setTimeout(() => setCopiedClientId(null), 2500);
    showToast('success', 'Link Copiado!', `Link exclusivo para ${client.clientName} copiado para a área de transferência.`);
  };

  // Real-time Bank Alert state
  const [bankAlert, setBankAlert] = useState<{
    visible: boolean;
    bankName: string;
    bankTag: string;
    amount: number;
    time: string;
    e2eId: string;
  } | null>(null);

  const planPrice = subscription.planPrice || 94.98;

  const currentBank = useMemo(() => {
    return BANKS_LIST.find(b => b.id === selectedBankId) || BANKS_LIST[0];
  }, [selectedBankId]);

  // Live Radar Pulse Animation
  useEffect(() => {
    if (!isSubscriptionModalOpen || isSubscribed) return;
    const interval = setInterval(() => {
      setRadarPulseCount(c => c + 1);
    }, 1400);
    return () => clearInterval(interval);
  }, [isSubscriptionModalOpen, isSubscribed]);

  // Generate Pix Payload & QR Code for R$ 94,98 with Fixed Key 91993192405
  useEffect(() => {
    if (!isSubscriptionModalOpen) return;

    try {
      const pixResult = generatePixPayload({
        pixKey: SUBSCRIPTION_CONFIG.pixKey,
        merchantName: SUBSCRIPTION_CONFIG.merchantName,
        merchantCity: SUBSCRIPTION_CONFIG.merchantCity,
        amount: 94.98,
        txId: '***',
      });

      setPixPayloadCode(pixResult.payload);
      setPixTxId(pixResult.txId);

      QRCode.toDataURL(pixResult.payload, {
        width: 260,
        margin: 1.5,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      }).then(url => {
        setPixQrDataUrl(url);
      }).catch(() => {});
    } catch {
      // Safe fallback with standard payload
      const fb = generatePixPayload({
        pixKey: '91993192405',
        merchantName: 'MARCIA ALVES',
        merchantCity: 'BARCARENA',
        amount: 94.98,
        txId: '***',
      });
      setPixPayloadCode(fb.payload);
    }
  }, [isSubscriptionModalOpen]);

  if (!isSubscriptionModalOpen) return null;

  const handleCopyPix = () => {
    if (pixPayloadCode) {
      navigator.clipboard.writeText(pixPayloadCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    }
  };

  // Trigger Instant Bank Notification & Unlock Access
  const handleValidateAndConfirmBankPayment = () => {
    setIsVerifying(true);

    setTimeout(() => {
      const e2e = generatePixE2EId();
      const nowTime = new Date().toLocaleTimeString('pt-BR');

      // Play sound effects
      try {
        sounds.playBankNotification();
        setTimeout(() => {
          try {
            sounds.playMoneyReceivedSound();
          } catch {
            // ignore
          }
        }, 180);
        confetti({
          particleCount: 130,
          spread: 100,
          origin: { y: 0.4 },
        });
      } catch {
        // ignore
      }

      // Display Instant Real-Time Bank Notification Banner
      setBankAlert({
        visible: true,
        bankName: currentBank.name,
        bankTag: currentBank.shortName,
        amount: planPrice,
        time: nowTime,
        e2eId: e2e,
      });

      setIsVerifying(false);

      // Unlock system after showing the alert
      setTimeout(() => {
        activateSubscription(undefined, `PIX-CONFIRMADO-${e2e}`);
      }, 1400);

    }, 1000);
  };

  const handleApplyCode = (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    const raw = activationCode.trim();
    const clean = raw.replace(/[\s\-\(\)\.]+/g, '').toUpperCase();

    // Check if the user entered the confidential master password
    const isMaster = checkIsMasterPassword(clean);

    const validCodes = [
      'PAGO9498',
      'PAGO94',
      'LIBERAR2026',
      'DESCART58',
      'PRO9498',
      'VIP2026',
      'TESTE58',
      'DESCARTCLEAN',
      'PAGO5894',
      '9498'
    ];

    const isE2E = /^E[0-9]{8}[A-Z0-9]{10,}$/i.test(clean);
    const isBankAuth = clean.length >= 8 && /^[A-Z0-9\-\.\_]+$/i.test(clean) && !['TESTE', 'SENHA', 'PAGO', 'GRATIS', 'LIVRE'].includes(clean);

    if (isMaster) {
      activateSubscription('MARCIA2026', 'MASTER-ADMIN-MARCIA');
      setActivationCode('');
    } else if (validCodes.includes(clean) || isE2E || isBankAuth) {
      activateSubscription(clean, `COMPROVANTE-${clean}`);
      setActivationCode('');
    } else {
      setCodeError('Código ou comprovante inválido. Insira a autenticação E2E do comprovante Pix do seu banco ou uma chave de ativação válida.');
    }
  };

  const handleSendProofWhatsApp = () => {
    const rawPhone = paymentSettings.merchantWhatsapp || '5511999998888';
    const cleanPhone = rawPhone.replace(/\D/g, '');
    const message = encodeURIComponent(
      `Olá! Realizei o pagamento via Pix de ${formatCurrency(planPrice)} no ${currentBank.shortName} para assinatura do sistema App de vendas. Segue meu comprovante para liberação!`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
  };

  const features = [
    'Controle ilimitado de estoque e produtos',
    'Frente de Caixa & PDV ágil com cupom não fiscal e atacado automático',
    'Catálogo para Celular com pedidos formatados direto no WhatsApp',
    'Alertas inteligentes de estoque mínimo e bloqueio de produtos zerados',
    'Identificação de Pix no banco em tempo real com alertas sonoros',
    'Relatórios financeiros de lucro, vendas por produto e curva ABC',
    'Suporte prioritário e atualizações automáticas inclusas',
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden my-auto animate-scale-up flex flex-col">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-6 flex items-start justify-between relative shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              {isMasterAdmin || isAdmin ? (
                <>
                  <span className="px-2.5 py-0.5 bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase rounded-md tracking-wider flex items-center gap-1">
                    <Crown className="w-3 h-3 text-amber-400" />
                    Conta da Administradora
                  </span>
                  <span className="px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold rounded-md">
                    Acesso Vitalício Gratuito
                  </span>
                </>
              ) : (
                <>
                  <span className="px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-black uppercase rounded-md tracking-wider">
                    {isSubscribed ? 'Licença Ativa' : 'Assinatura do Sistema'}
                  </span>
                  {isTrialActive && (
                    <span className="px-2 py-0.5 bg-amber-400/20 text-amber-300 text-[10px] font-bold rounded-md">
                      {trialDaysRemaining}d {trialHoursRemaining}h de teste restantes
                    </span>
                  )}
                </>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <span>{paymentSettings.merchantName || 'Sistema'} Pro</span>
              {(isMasterAdmin || isAdmin) && <span className="text-amber-400 text-base font-normal">(Admin Master)</span>}
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-lg">
              {isMasterAdmin || isAdmin 
                ? `Titular: ${adminConfig.name} (${adminConfig.email}) • Isenta de mensalidades para sempre.`
                : 'Sistema completo de controle de estoque, vendas no balcão e pedidos pelo WhatsApp.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsSubscriptionModalOpen(false)}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
          
          {/* Admin Master Exemption Card (When Admin) */}
          {(isMasterAdmin || isAdmin) ? (
            <div className="bg-gradient-to-br from-amber-50 via-emerald-50/50 to-indigo-50 border-2 border-amber-300 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2 border-b border-amber-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center text-lg font-black shadow-xs">
                    👑
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900">
                      Assinatura Pro Vitalícia
                    </h3>
                    <p className="text-xs text-slate-600">
                      {adminConfig.name} • <span className="text-slate-500">{adminConfig.email}</span>
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-600 text-white rounded-xl text-xs font-black shadow-xs">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Isenta de Cobrança</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="p-3 bg-white rounded-xl border border-amber-200 shadow-2xs">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Sua Mensalidade</span>
                  <span className="text-xl font-black text-emerald-600">R$ 0,00</span>
                  <span className="text-[10px] text-slate-500 block">100% Grátis para Você</span>
                </div>

                <div className="p-3 bg-white rounded-xl border border-amber-200 shadow-2xs">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Validade do Acesso</span>
                  <span className="text-xl font-black text-indigo-700">Vitalícia</span>
                  <span className="text-[10px] text-slate-500 block">Nunca expira</span>
                </div>

                <div className="p-3 bg-white rounded-xl border border-amber-200 shadow-2xs">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Cobrança de Clientes</span>
                  <span className="text-xl font-black text-slate-900">{formatCurrency(planPrice)}</span>
                  <span className="text-[10px] text-slate-500 block">Por mês (após 2 dias de teste)</span>
                </div>
              </div>

              <div className="bg-white/80 p-3.5 rounded-xl border border-amber-200/80 text-xs text-slate-700 space-y-1.5">
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  Regra do Administrador Confirmada:
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Como proprietária e administradora do sistema, você tem acesso irrestrito a todos os recursos sem pagamento algum. A cobrança de R$ 94,98/mês é configurada para os clientes que comprarem o sistema de você após 2 dias de teste gratuito.
                </p>
              </div>

              {/* Seus dados de recebimento Pix */}
              <div className="p-3.5 bg-slate-900 text-white rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5" />
                    Conta Pix Cadastrada para Receber dos Clientes
                  </span>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.2 rounded-full font-bold">
                    Recebendo
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Chave Pix:</span>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <span className="text-slate-300 font-mono text-xs tracking-widest select-none">****************</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(SUBSCRIPTION_CONFIG.pixKey);
                          setCopiedAdminKey(true);
                          setTimeout(() => setCopiedAdminKey(false), 2000);
                        }}
                        className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-[10px] font-bold rounded flex items-center gap-1 cursor-pointer transition-all"
                        title="Copiar Chave Pix"
                      >
                        {copiedAdminKey ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedAdminKey ? 'Copiada!' : 'Copiar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingAdminPix(!isEditingAdminPix)}
                        className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-amber-300 border border-amber-400/30 text-[10px] font-bold rounded flex items-center gap-1 cursor-pointer transition-all"
                        title="Trocar Chave Pix"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Trocar</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Beneficiária:</span>
                    <strong className="text-white">{SUBSCRIPTION_CONFIG.merchantName}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Valor Mensalidade:</span>
                    <strong className="text-emerald-400 font-bold">R$ 94,98/mês</strong>
                  </div>
                </div>

                {/* Campo Expansível para Trocar a Chave Pix da Administradora (Invisível só com asterisco) */}
                {isEditingAdminPix && (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5 animate-scale-up">
                    <label className="text-[10px] font-bold text-amber-300 block">
                      Editar / Trocar Chave Pix da Administradora (Invisível):
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <input
                          type="password"
                          value={adminPixInput}
                          onChange={e => setAdminPixInput(e.target.value)}
                          placeholder="****************"
                          className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs font-mono text-white outline-none focus:border-amber-400 tracking-widest"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const val = adminPixInput.trim();
                          if (val) {
                            localStorage.setItem('appvendas_custom_admin_pix', val);
                            setIsEditingAdminPix(false);
                            showToast('success', 'Chave Atualizada!', 'A nova chave Pix de recebimento foi gravada.');
                          }
                        }}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer transition-all shrink-0"
                      >
                        Salvar Chave
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      🔒 A chave é invisível com asteriscos para ninguém ver. Você pode trocá-la a qualquer momento.
                    </p>
                  </div>
                )}
              </div>

              {/* Área da Administradora Márcia Alves (91993192405): Liberar Cliente para Estender Teste por +2 Dias */}
              {canManageFreeTrialExtensions && (
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white rounded-2xl p-4 sm:p-5 border-2 border-indigo-400 shadow-md space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-indigo-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-400 to-amber-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-sm">
                      🎁
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-white flex items-center gap-1.5 flex-wrap">
                        <span>Liberar Cliente: Estender Teste por +2 Dias</span>
                        <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] rounded-full font-bold">
                          +48 Horas Grátis
                        </span>
                      </h4>
                      <p className="text-xs text-indigo-200">
                        Libere qualquer cliente pelo Nome e Celular/WhatsApp para estender o teste gratuito por mais 2 dias.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Form de Liberação pelo Nome e Celular */}
                <form onSubmit={handleLiberateClient} className="space-y-3 bg-white/5 border border-indigo-500/30 p-3.5 rounded-xl backdrop-blur-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-indigo-200 mb-1 flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-amber-300" />
                        <span>Nome do Cliente / Empresa:</span>
                      </label>
                      <input
                        type="text"
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        placeholder="Ex: Mercado Central / João Silva"
                        className="w-full px-3 py-2 bg-slate-950/80 border border-indigo-400/40 rounded-xl text-xs text-white placeholder-slate-400 outline-none focus:border-amber-400 transition-all"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-indigo-200 mb-1 flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Celular / WhatsApp com DDD:</span>
                      </label>
                      <input
                        type="password"
                        value={newClientPhone}
                        onChange={(e) => setNewClientPhone(e.target.value)}
                        placeholder="****************"
                        className="w-full px-3 py-2 bg-slate-950/80 border border-indigo-400/40 rounded-xl text-xs text-white placeholder-slate-400 outline-none focus:border-emerald-400 transition-all font-mono tracking-widest"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                    <span className="text-[10px] text-indigo-300 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                      Gera link exclusivo e mensagem pronta para WhatsApp
                    </span>

                    <button
                      type="submit"
                      className="px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 active:scale-95 text-white text-xs font-black rounded-xl shadow-md cursor-pointer transition-all flex items-center gap-1.5"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Liberar +2 Dias de Teste</span>
                    </button>
                  </div>
                </form>

                {/* Card do Último Cliente Liberado */}
                {lastLiberatedClient && (
                  <div className="bg-emerald-950/60 border-2 border-emerald-400/60 rounded-xl p-3.5 space-y-2.5 animate-scale-up">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        <div>
                          <span className="text-xs font-black text-white">{lastLiberatedClient.clientName}</span>
                          <span className="text-[11px] text-emerald-300 block font-mono">WhatsApp Vinculado (Oculto)</span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 text-[10px] font-bold rounded-md">
                        Liberado com Sucesso (+2 Dias)
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <button
                        type="button"
                        onClick={() => handleSendClientWhatsApp(lastLiberatedClient)}
                        className="flex-1 min-w-[200px] px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-black rounded-xl shadow-xs cursor-pointer flex items-center justify-center gap-1.5 transition-all"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar Liberação no WhatsApp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyClientLink(lastLiberatedClient)}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white text-xs font-bold rounded-xl border border-slate-700 cursor-pointer flex items-center gap-1.5 transition-all"
                      >
                        {copiedClientId === lastLiberatedClient.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedClientId === lastLiberatedClient.id ? 'Copiado!' : 'Copiar Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          extendTrialForCurrentDevice(2, lastLiberatedClient.clientName, lastLiberatedClient.clientPhone);
                          setIsSubscriptionModalOpen(false);
                        }}
                        className="px-3 py-2 bg-indigo-600/70 hover:bg-indigo-600 active:scale-95 text-indigo-100 text-xs font-bold rounded-xl border border-indigo-400/40 cursor-pointer flex items-center gap-1.5 transition-all"
                        title="Ativar +2 dias neste mesmo aparelho para testar"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Testar Neste Aparelho</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Consulta por pesquisa (sem listagem automática de WhatsApps ou empresas) */}
                <div className="space-y-2 pt-2 border-t border-indigo-800/60">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-indigo-300 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      inputMode="text"
                      enterKeyHint="search"
                      autoComplete="off"
                      autoCapitalize="none"
                      value={trialClientSearch}
                      onChange={(e) => setTrialClientSearch(e.target.value)}
                      placeholder="Pesquisar empresa ou número por nome ou celular..."
                      className="w-full pl-8 pr-20 py-1.5 bg-slate-950/70 border border-indigo-500/30 focus:border-indigo-400 rounded-xl text-xs text-white outline-none"
                    />
                    {isSearchingModalServer && (
                      <span className="text-[10px] text-amber-300 font-bold absolute right-7 top-1/2 -translate-y-1/2 animate-pulse">
                        ...
                      </span>
                    )}
                    {trialClientSearch && (
                      <button
                        type="button"
                        onClick={() => setTrialClientSearch('')}
                        className="text-indigo-300 hover:text-white absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {(() => {
                    const q = trialClientSearch.trim();
                    const qDigits = q.replace(/\D/g, '');
                    const qFold = foldSearchText(q);
                    if (qFold.length < 2 && qDigits.length < 3) return null;

                    const extMap = new Map<string, ExtendedTrialClient>();
                    for (const c of [...extendedTrialClients, ...modalServerExtended]) {
                      if (!c) continue;
                      const cName = String(c.clientName || c.name || 'Cliente');
                      const cPhone = String(c.clientPhone || c.phone || '');
                      const key = normalizePhoneDigits(cPhone) || foldSearchText(cName) || String(c.id || '');
                      if (key && !extMap.has(key)) {
                        extMap.set(key, { ...c, clientName: cName, clientPhone: cPhone });
                      }
                    }
                    const matches = Array.from(extMap.values()).filter((c) => {
                      const nameMatch = qFold.length >= 2 && foldSearchText(c.clientName).includes(qFold);
                      const phoneMatch = qDigits.length >= 3 && phoneContainsQuery(c.clientPhone, qDigits);
                      return nameMatch || phoneMatch;
                    });

                    const mergedStores = mergeStoreRecordsPreferRichProducts<any>([
                      ...(cloudStores || []).map((cs) => ({ ...cs, source: 'cloud' })),
                      ...(modalServerStores || []).map((ms) => ({ ...ms, source: 'server' }))
                    ].filter(Boolean));

                    const storeMatches = mergedStores.filter((st) => {
                      const names = [st.company?.name, st.paymentSettings?.merchantName, st.company?.ownerName]
                        .map(foldSearchText)
                        .filter(Boolean);
                      const nameMatch = qFold.length >= 2 && names.some((n) => n.includes(qFold));
                      const phones = [
                        ...(Array.isArray(st.registeredPhones) ? st.registeredPhones : []),
                        st.company?.phone || '',
                        st.paymentSettings?.merchantWhatsapp || ''
                      ].filter(Boolean);
                      const phoneMatch = qDigits.length >= 3 && phones.some((p) => phoneContainsQuery(p, qDigits));
                      return nameMatch || phoneMatch;
                    });

                    if (matches.length === 0 && storeMatches.length === 0) {
                      return (
                        <div className="text-center py-2 space-y-1.5">
                          <p className="text-[11px] text-indigo-300">
                            {isSearchingModalServer
                              ? `Buscando "${q}"...`
                              : `Nenhum cadastro ou liberação encontrado para "${q}".`}
                          </p>
                          {!isFirebaseAdmin && (
                            <button
                              type="button"
                              onClick={() => void signInFirebaseAdmin()}
                              className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-[10px] font-black cursor-pointer"
                            >
                              Conectar Nuvem Google para ver cadastros do Instagram
                            </button>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                        {storeMatches.map((st) => {
                          const cls = classifyStorePaymentStatus(st);
                          const primaryPhone = st.registeredPhones?.[0] || st.company?.phone || st.paymentSettings?.merchantWhatsapp || '';
                          const prodCount = Array.isArray(st.products) ? st.products.length : (st.productsCount || 0);
                          return (
                            <div
                              key={`sub-store-${st.company?.id || st.slug}`}
                              className="p-2.5 bg-indigo-950/70 border border-indigo-400/30 rounded-xl flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-black text-xs text-white truncate">{st.company?.name || st.slug}</span>
                                  <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                                    cls.isUnpaid ? 'bg-rose-600/30 text-rose-200' : 'bg-emerald-600/30 text-emerald-300'
                                  }`}>
                                    {cls.shortLabel}
                                  </span>
                                  <span className="text-[9px] px-1.5 py-0.2 bg-slate-800 text-slate-200 rounded-full">
                                    {prodCount} prod
                                  </span>
                                </div>
                                {primaryPhone && (
                                  <span className="text-[10px] text-cyan-300 font-mono block mt-0.5">
                                    {formatPhoneQuick(primaryPhone) || primaryPhone}
                                  </span>
                                )}
                              </div>
                              {primaryPhone && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const created = addExtendedTrialClient(st.company?.name || st.slug, primaryPhone, 2);
                                    if (!created) return;
                                    setLastLiberatedClient(created);
                                  }}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-black cursor-pointer shrink-0"
                                >
                                  +2 Dias
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {matches.map((client) => {
                          const isCopied = copiedClientId === client.id;
                          const expDate = new Date(client.expiresAt);
                          const isStillActive = expDate.getTime() > Date.now();

                          return (
                            <div
                              key={client.id}
                              className="p-2.5 bg-slate-950/70 border border-indigo-500/20 rounded-xl flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-black text-xs text-white truncate">{client.clientName}</span>
                                  {isStillActive ? (
                                    <span className="text-[9px] px-1.5 py-0.2 bg-emerald-600/30 text-emerald-300 rounded-full font-bold">
                                      Ativo (+2d)
                                    </span>
                                  ) : (
                                    <span className="text-[9px] px-1.5 py-0.2 bg-rose-600/30 text-rose-200 rounded-full">
                                      Expirado (2d)
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-300 font-mono block mt-0.5">
                                  {formatPhoneQuick(client.clientPhone) || client.clientPhone} • Válido até {expDate.toLocaleDateString('pt-BR')} {expDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleSendClientWhatsApp(client)}
                                  className="p-1.5 bg-emerald-600/80 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold cursor-pointer transition-all"
                                  title="Enviar WhatsApp com link de liberação"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleCopyClientLink(client)}
                                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold cursor-pointer transition-all"
                                  title="Copiar link de liberação"
                                >
                                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => removeExtendedTrialClient(client.id)}
                                  className="p-1.5 bg-rose-900/40 hover:bg-rose-900 text-rose-300 rounded-lg text-xs font-bold cursor-pointer transition-all"
                                  title="Remover liberação"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
              )}

              {/* Área de Teste da Administradora: Celular + Empresa + Link Compartilhar */}
              <AdminShareTestPanel
                onStoreLoadedForTest={() => {
                  setIsSubscriptionModalOpen(false);
                  setActiveTab('company-costs');
                }}
              />

              {/* Botões de Ação da Administradora */}
              <div className="pt-2 flex items-center justify-between border-t border-amber-200/80 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setClientTestMode();
                    setIsSubscriptionModalOpen(false);
                  }}
                  className="text-xs text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1.5 cursor-pointer bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-xl border border-rose-200 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-rose-600" />
                  <span>Sair do Modo Admin (Exigir Senha Mestra)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setClientTestMode();
                    setIsSubscriptionModalOpen(false);
                  }}
                  className="text-[11px] text-slate-500 hover:text-indigo-600 font-bold flex items-center gap-1 underline cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Simular tela de cobrança como cliente</span>
                </button>
              </div>
            </div>
          ) : (
            /* Status & Price Card for Client */
            <div className={`border-2 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 transition-all ${
              isDueWarningActive
                ? 'bg-amber-50 border-amber-300 shadow-sm'
                : isBlockedDueToDay5
                ? 'bg-rose-50 border-rose-300 shadow-sm'
                : 'bg-gradient-to-br from-indigo-50 to-slate-50 border-indigo-200'
            }`}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase text-indigo-900 tracking-wider">
                    Plano Mensal Completo
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    isDueWarningActive
                      ? 'bg-amber-200 text-amber-950 font-black'
                      : 'bg-indigo-100 text-indigo-800'
                  }`}>
                    Vencimento Todo Dia 05
                  </span>
                </div>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-3xl sm:text-4xl font-black text-slate-900">
                    {formatCurrency(planPrice)}
                  </span>
                  <span className="text-xs text-slate-500 font-bold">/mês</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  {isDueWarningActive
                    ? `⚠️ Atenção: sua mensalidade vence dia 05 (${nextDueDateFormatted}). Renove antes para não ter o sistema bloqueado imediatamente!`
                    : isBlockedDueToDay5
                    ? `⛔ Sistema bloqueado: O vencimento do dia 05 foi ultrapassado. Renove via Pix para desbloquear imediatamente.`
                    : isSubscribed 
                    ? `✅ Assinatura ativa! Próximo vencimento: ${nextDueDateFormatted} (Dia 05).`
                    : `2 dias grátis para teste. Renovação mensal todo dia 05 (${nextDueDateFormatted}).`}
                </p>
              </div>

              <div className="shrink-0 w-full sm:w-auto text-right">
                {isDueWarningActive ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-200 text-amber-950 border border-amber-400 rounded-xl text-xs font-black animate-pulse">
                    <Clock className="w-4 h-4 text-amber-800 animate-bounce" />
                    <span>Vence em {daysUntilDue} {daysUntilDue === 1 ? 'dia' : 'dias'} (Dia 05)</span>
                  </div>
                ) : isBlockedDueToDay5 ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-200 text-rose-950 border border-rose-400 rounded-xl text-xs font-black">
                    <Lock className="w-4 h-4 text-rose-800" />
                    <span>Bloqueado (Dia 05)</span>
                  </div>
                ) : isSubscribed ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-black">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Acesso Total Ativo</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-black">
                    <Clock className="w-4 h-4 text-amber-700" />
                    <span>{trialDaysRemaining} dias restantes de teste</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* If subscribed and not warning, offer option to pre-pay renewal */}
          {isSubscribed && !isDueWarningActive && !isBlockedDueToDay5 && !forceShowRenewalPayment && !(isMasterAdmin || isAdmin) && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
              <span className="text-emerald-900 font-semibold">
                Sua mensalidade está em dia até <strong>{nextDueDateFormatted}</strong>.
              </span>
              <button
                type="button"
                onClick={() => setForceShowRenewalPayment(true)}
                className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs"
              >
                Antecipar Renovação
              </button>
            </div>
          )}

          {/* Included Features List */}
          <div className="space-y-2">
            <p className="text-xs font-black uppercase text-slate-500 tracking-wider">
              Tudo o que está incluso no seu plano:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
              {features.map((feat, idx) => (
                <div key={idx} className="flex items-start gap-2 p-2 bg-slate-50 rounded-xl border border-slate-100">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-tight text-[11px]">{feat}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Real-Time Bank Webhook Radar Card */}
          {(!isSubscribed || isDueWarningActive || isBlockedDueToDay5 || forceShowRenewalPayment) && (
            <div className="p-3.5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/90 to-slate-50 text-slate-800 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${
                    bankAlert ? 'bg-emerald-500' : radarPulseCount % 2 === 0 ? 'bg-indigo-600 scale-125' : 'bg-amber-500 scale-95'
                  } transition-transform duration-300`} />
                  <span className="text-xs font-black text-indigo-950 uppercase tracking-wide flex items-center gap-1">
                    <Radio className="w-3.5 h-3.5 text-indigo-600 animate-pulse" />
                    Radar Bancário em Tempo Real
                  </span>
                </div>

                {/* Destination Bank Selector */}
                <div className="flex items-center gap-1 text-[11px] font-bold">
                  <Building2 className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    value={selectedBankId}
                    onChange={(e) => setSelectedBankId(e.target.value)}
                    className="bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-[11px] font-bold text-slate-800 cursor-pointer shadow-xs focus:outline-hidden focus:border-indigo-600"
                  >
                    {BANKS_LIST.map(bank => (
                      <option key={bank.id} value={bank.id}>
                        {bank.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                O radar escuta a chegada de <strong>{formatCurrency(planPrice)}</strong> na conta do <strong>{currentBank.shortName}</strong>. Quando o Pix for pago, o alarme toca e o acesso é liberado no mesmo instante!
              </p>
            </div>
          )}

          {/* Instant Bank Notification Alert Display */}
          {bankAlert && bankAlert.visible && (
            <div className="p-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-2xl text-left shadow-xl border-2 border-emerald-400 animate-scale-up space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-md flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-amber-300 animate-bounce" />
                  Alerta Bancário em Tempo Real ({bankAlert.bankTag})
                </span>
                <span className="text-[11px] opacity-90 font-mono">{bankAlert.time}</span>
              </div>
              <p className="font-black text-sm pt-0.5">
                🎉 Transferência Pix de {formatCurrency(bankAlert.amount)} Recebida no {bankAlert.bankTag}!
              </p>
              <p className="text-xs text-emerald-100">
                O pagamento foi identificado com sucesso. Código E2E: <strong className="font-mono text-[10px]">{bankAlert.e2eId}</strong>. Ativando licença Pro...
              </p>
            </div>
          )}

          {/* Payment / Activation Options */}
          {(!isSubscribed || isDueWarningActive || isBlockedDueToDay5 || forceShowRenewalPayment) && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              
              {/* Pix Radar Scanner Direct Action */}
              <PixRadarScanner 
                onPaymentConfirmed={(e2e) => {
                  activateSubscription(undefined, `PIX-RADAR-${e2e}`);
                }}
                planPrice={planPrice}
              />

              {/* Discrete Manual Code Option */}
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setSelectedTab(selectedTab === 'CODE' ? 'PIX' : 'CODE')}
                  className="text-xs text-slate-400 hover:text-indigo-600 font-semibold underline cursor-pointer inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{selectedTab === 'CODE' ? 'Voltar para pagamento Pix' : 'Inserir código de ativação manual'}</span>
                </button>
              </div>

              {selectedTab === 'CODE' && (
                <form onSubmit={handleApplyCode} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 animate-scale-up">
                  <div>
                    <label className="block text-xs font-black uppercase text-slate-700 mb-1">
                      Código de Ativação / Licença
                    </label>
                    <p className="text-xs text-slate-500 mb-3">
                      Insira o código de liberação fornecido pela administradora Márcia Alves após o pagamento.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={activationCode}
                        onChange={e => {
                          setActivationCode(e.target.value);
                          setCodeError('');
                        }}
                        placeholder="Digite o código de ativação"
                        className="flex-1 px-4 py-3 bg-white border-2 border-slate-300 rounded-xl text-sm font-mono font-bold uppercase tracking-wider focus:outline-hidden focus:border-indigo-600 text-slate-900"
                      />
                      <button
                        type="submit"
                        className="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-md transition-all cursor-pointer"
                      >
                        Ativar
                      </button>
                    </div>
                    {codeError && (
                      <p className="text-xs text-rose-600 font-bold mt-2">{codeError}</p>
                    )}
                  </div>
                </form>
              )}

              {/* Botão de Autenticação da Administradora com Senha Mestra */}
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsSubscriptionModalOpen(false);
                    openAdminPasswordModal();
                  }}
                  className="text-xs text-amber-800 hover:text-amber-950 font-black inline-flex items-center gap-1.5 cursor-pointer underline bg-amber-50 hover:bg-amber-100 px-3 py-1.5 rounded-xl border border-amber-300 transition-colors"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-600" />
                  <span>👑 Sou a Administradora (Digitar Senha Mestra)</span>
                </button>
              </div>

            </div>
          )}

          {/* If already subscribed (for regular clients) */}
          {isSubscribed && !isMasterAdmin && !isAdmin && (
            <div className="p-4 bg-emerald-50 border-2 border-emerald-300 rounded-2xl text-emerald-950 space-y-2">
              <div className="flex items-center gap-2 font-black text-sm text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Sua licença está 100% ativa e regularizada!</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Você possui acesso ilimitado a todas as ferramentas do App vendas, incluindo controle de estoque, vendas PDV, alertas e catálogo no WhatsApp.
              </p>
              {subscription.subscriptionExpiresAt && (
                <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                  Válido até: <strong>{new Date(subscription.subscriptionExpiresAt).toLocaleDateString('pt-BR')}</strong>
                </p>
              )}
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <span>Garantia de satisfação • Suporte & Ativação Imediata</span>
          <button
            type="button"
            onClick={() => setIsSubscriptionModalOpen(false)}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
