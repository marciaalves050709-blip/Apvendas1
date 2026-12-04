import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, generatePixPayload, generatePixE2EId, BANKS_LIST, sounds, SUBSCRIPTION_CONFIG } from '../../utils/pixHelper';
import { PixRadarScanner } from './PixRadarScanner';
import { 
  Lock, 
  ShieldAlert, 
  QrCode, 
  Copy, 
  Check, 
  Zap, 
  Send, 
  KeyRound, 
  Sparkles, 
  CheckCircle2, 
  RotateCcw, 
  Radio,
  Bell,
  ShieldCheck,
  Building2,
  CheckCheck,
  AlertCircle,
  Calendar,
  User,
  Phone,
  Crown,
  UserCheck,
  Search
} from 'lucide-react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import { Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallModal } from '../pwa/PWAInstallModal';

export const AccessPaywall: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    subscription,
    isTrialExpired,
    isBlockedDueToDay5,
    isSubscribed,
    isMasterAdmin,
    isAdmin,
    adminConfig,
    activateSubscription,
    resetTrial,
    nextDueDateFormatted,
    paymentSettings,
    isAccessAllowed,
    isTestBlockMode,
    openAdminPasswordModal,
    checkAndApplyClientTrialExtensionAsync,
    showToast
  } = useApp();

  // Self-service validation for clients liberated by Admin Márcia
  const [clientLookupInput, setClientLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [isValidatingClaim, setIsValidatingClaim] = useState(false);
  const [showClientValidation, setShowClientValidation] = useState(false);

  const handleValidateClientLiberation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLookupError('');
    const query = clientLookupInput.trim();
    if (!query) {
      setLookupError('Digite seu nome ou número de celular/WhatsApp.');
      return;
    }

    setIsValidatingClaim(true);
    try {
      const success = await checkAndApplyClientTrialExtensionAsync(query);
      if (success) {
        setClientLookupInput('');
        setShowClientValidation(false);
      } else {
        setLookupError('Nome ou celular não localizado nas liberações ativas. Solicite a liberação com a Administradora Márcia Alves pelo WhatsApp.');
      }
    } finally {
      setIsValidatingClaim(false);
    }
  };

  const isBlocked = Boolean(isTestBlockMode || (!isAdmin && !isMasterAdmin && !isAccessAllowed));

  const { isInstalled, isIOS } = usePWAInstall();
  const [showInstallModal, setShowInstallModal] = useState(false);

  const [radarPulseCount, setRadarPulseCount] = useState(0);
  const [selectedBankId, setSelectedBankId] = useState<string>(paymentSettings.receivingBank || 'NUBANK');

  const planPrice = subscription.planPrice || 94.98;

  const currentBank = useMemo(() => {
    return BANKS_LIST.find(b => b.id === selectedBankId) || BANKS_LIST[0];
  }, [selectedBankId]);

  // Live Radar Pulse Animation
  useEffect(() => {
    if (!isBlocked || activeTab === 'client-store') return;
    const interval = setInterval(() => {
      setRadarPulseCount(c => c + 1);
    }, 1400);
    return () => clearInterval(interval);
  }, [isBlocked, activeTab]);

  // A área de vendas do cliente é SEMPRE liberada para compras!
  // O cliente NUNCA deve ser bloqueado de visualizar os produtos e fazer pedidos.
  if (activeTab === 'client-store') {
    return null;
  }

  // Only render if access is blocked (either test block, trial expired or Day 5 passed without payment)
  if (!isBlocked) {
    return null;
  }

  const handleSendWhatsAppProof = () => {
    const cleanPhone = '5591993192405';
    const message = encodeURIComponent(
      `Olá Márcia! Realizei o pagamento via Pix da assinatura do App de Vendas no valor de ${formatCurrency(planPrice)}. Segue meu comprovante para confirmação!`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-center p-0 sm:p-6 overflow-y-auto">
      {/* Test Block Mode Banner for Admin */}
      {isTestBlockMode && (
        <div className="w-full max-w-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-slate-950 px-4 py-2.5 sm:rounded-t-2xl text-xs font-black flex flex-col sm:flex-row items-center justify-between gap-2 shadow-lg shrink-0 border-b-2 border-amber-300">
          <div className="flex items-center gap-2">
            <span className="p-1 bg-black/20 rounded text-sm">🧪</span>
            <span>
              MODO TESTE DE BLOQUEIO (ADMINISTRADORA): Este é o bloqueio total que o usuário não pago vê.
            </span>
          </div>
          <button
            type="button"
            onClick={() => openAdminPasswordModal()}
            className="px-3.5 py-1.5 bg-slate-950 hover:bg-slate-900 active:scale-95 text-amber-300 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shadow-md shrink-0 border border-amber-400/40"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span>← Desbloquear Administrador com Senha Mestra</span>
          </button>
        </div>
      )}

      <div className={`w-full max-w-2xl bg-white h-[100dvh] sm:h-auto sm:max-h-[94dvh] ${isTestBlockMode ? 'sm:rounded-b-3xl' : 'sm:rounded-3xl'} shadow-2xl border-0 sm:border-2 border-rose-400 overflow-hidden my-auto animate-scale-up flex flex-col`}>
        {/* Paywall Header */}
        <div className="bg-gradient-to-r from-rose-900 via-rose-950 to-slate-900 text-white p-5 sm:p-6 text-center relative shrink-0">
          <div className="w-12 h-12 bg-rose-600/30 border-2 border-rose-400/50 rounded-2xl flex items-center justify-center mx-auto mb-2.5 shadow-lg backdrop-blur-md">
            <Lock className="w-6 h-6 text-rose-300" />
          </div>

          <div className="inline-block px-3 py-1 bg-rose-500/20 border border-rose-400/40 text-rose-300 font-black text-[10px] uppercase rounded-full tracking-wider mb-1.5">
            {isBlockedDueToDay5 
              ? '🚨 Vencimento do Dia 05 Ultrapassado' 
              : isTrialExpired 
              ? '⏳ Período de Teste de 2 Dias Concluído' 
              : '⛔ Acesso Bloqueado: Pagamento Pendente'}
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            {isBlockedDueToDay5 
              ? 'Acesso Bloqueado: Dia 05 Vencido' 
              : isTrialExpired 
              ? 'Acesso Bloqueado: Teste Expirado' 
              : 'Acesso Bloqueado por Não Pagamento'}
          </h2>

          <p className="text-xs sm:text-sm text-rose-200 mt-1 max-w-lg mx-auto leading-relaxed">
            {isBlockedDueToDay5 ? (
              <>
                A sua mensalidade venceu no <strong>dia 05</strong> e o acesso foi suspenso automaticamente por falta de pagamento. Realize o Pix de <strong>{formatCurrency(planPrice)}</strong> para restabelecer seu acesso imediatamente.
              </>
            ) : isTrialExpired ? (
              <>
                Seus 2 dias de teste grátis terminaram. Efetue o pagamento de <strong>{formatCurrency(planPrice)}</strong> via Pix para liberar o acesso imediato com vencimento todo dia 05.
              </>
            ) : (
              <>
                O acesso a esta conta está suspenso por falta de pagamento. Realize o Pix de <strong>{formatCurrency(planPrice)}</strong> ou insira o código de ativação para restabelecer o acesso.
              </>
            )}
          </p>

          {/* Direct Install Button for iPhone / Mobile Users */}
          {!isInstalled && (
            <div className="pt-3 flex items-center justify-center">
              <button
                type="button"
                onClick={() => setShowInstallModal(true)}
                className="px-4 py-2 bg-white/20 hover:bg-white/30 active:scale-95 text-white border border-white/30 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition-all cursor-pointer backdrop-blur-xs"
                title={isIOS ? "Instalar aplicativo diretamente no iPhone" : "Instalar aplicativo no celular"}
              >
                <Smartphone className={`w-4 h-4 ${isIOS ? 'text-blue-300' : 'text-emerald-300'}`} />
                <span>{isIOS ? '📲 Instalar no iPhone (Adicionar à Tela de Início)' : '📲 Instalar Aplicativo no Celular'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Paywall Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          
          {/* BOTÃO PARA LIBERAR 2 DIAS GRÁTIS PARA NOVO USUÁRIO */}
          <div className="bg-gradient-to-r from-emerald-500/15 via-teal-500/20 to-emerald-500/15 border-2 border-emerald-400 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black text-2xl shadow-sm shrink-0">
                🎁
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-md">
                    Novo Usuário
                  </span>
                  <span className="text-xs sm:text-sm font-black text-slate-900">
                    Teste Grátis de 2 Dias (48 Horas)
                  </span>
                </div>
                <p className="text-[11px] text-emerald-950 mt-0.5">
                  É novo por aqui? Clique no botão ao lado para liberar seus 2 dias de teste gratuito com acesso completo a todas as funções!
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => resetTrial()}
              className="w-full sm:w-auto px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Sparkles className="w-4 h-4 text-emerald-200" />
              <span>Liberar Teste de 2 Dias Grátis</span>
            </button>
          </div>

          {/* VALIDAÇÃO DE CLIENTE LIBERADO PELA ADMINISTRADORA MÁRCIA */}
          <div className="bg-gradient-to-r from-indigo-50 via-slate-50 to-indigo-50 border-2 border-indigo-300 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black text-xl shadow-sm shrink-0">
                  ✨
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-200 text-indigo-900 px-2 py-0.5 rounded-md">
                      Extensão Autorizada
                    </span>
                    <span className="text-xs sm:text-sm font-black text-slate-900">
                      Foi Liberado(a) pela Administradora Márcia?
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Se a Márcia estendeu seu teste por mais 2 dias, digite seu nome ou celular para desbloquear imediatamente.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowClientValidation(!showClientValidation)}
                className="w-full sm:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <UserCheck className="w-4 h-4 text-indigo-200" />
                <span>{showClientValidation ? 'Fechar Validação' : 'Validar Nome ou Celular'}</span>
              </button>
            </div>

            {showClientValidation && (
              <form onSubmit={handleValidateClientLiberation} className="pt-2 border-t border-indigo-200/80 space-y-2 animate-scale-up">
                <label className="text-[11px] font-bold text-slate-700 block">
                  Digite seu Nome ou Celular cadastrado na liberação:
                </label>
                <div className="flex items-center gap-2 flex-col sm:flex-row">
                  <div className="relative flex-1 w-full">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clientLookupInput}
                      onChange={(e) => {
                        setClientLookupInput(e.target.value);
                        setLookupError('');
                      }}
                      placeholder="Ex: seu nome ou telefone cadastrado"
                      className="w-full pl-9 pr-3 py-2 bg-white border border-indigo-300 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-600 shadow-2xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isValidatingClaim}
                    className="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition-all flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                    <span>{isValidatingClaim ? 'Verificando...' : 'Ativar Meus +2 Dias'}</span>
                  </button>
                </div>

                {lookupError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start justify-between gap-2">
                    <span>{lookupError}</span>
                    <a
                      href="https://wa.me/5591993192405?text=Ol%C3%A1%20M%C3%A1rcia!%20Gostaria%20de%20solicitar%20a%20libera%C3%A7%C3%A3o%20de%20mais%202%20dias%20de%20teste%20gr%C3%A1tis%20para%20o%20meu%20aplicativo."
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-bold text-emerald-700 hover:underline shrink-0"
                    >
                      Falar no WhatsApp
                    </a>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* BOTÃO ADMINISTRADOR DE ACESSO VITALÍCIO */}
          <div className="bg-gradient-to-r from-amber-500/15 via-amber-400/25 to-yellow-500/15 border-2 border-amber-400 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-2xl shadow-sm shrink-0">
                👑
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                  Botão Administradora (Acesso Vitalício)
                </h3>
                <p className="text-[11px] text-amber-950 mt-0.5">
                  Conta de Márcia Alves isenta de cobrança. O aplicativo solicita a Senha Mestra antes de liberar o acesso.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openAdminPasswordModal()}
              className="w-full sm:w-auto px-5 py-3 bg-gradient-to-r from-amber-500 via-amber-600 to-indigo-600 hover:from-amber-600 hover:to-indigo-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <KeyRound className="w-4 h-4 text-amber-200" />
              <span>Digitar Senha Mestra & Entrar</span>
            </button>
          </div>

          {/* Price Offer Card */}
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                  Plano Mensal App vendas Pro
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-indigo-600" />
                  Vencimento Todo Dia 05
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-1">
                <span className="text-3xl sm:text-4xl font-black text-slate-900">
                  {formatCurrency(planPrice)}
                </span>
                <span className="text-xs text-slate-500 font-bold">/mês</span>
              </div>
              <p className="text-[11px] text-emerald-900 font-semibold mt-0.5">
                📅 Vence todo dia 05 de cada mês • Liberação imediata pelo Banco
              </p>
            </div>

            <div className="space-y-1 text-xs text-slate-700 w-full sm:w-auto">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Estoque Ilimitado & Alertas</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>PDV Caixa com Cupom de Venda</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Bloqueio Automático se não renovar dia 05</span>
              </div>
            </div>
          </div>

          {/* Real-Time Bank Webhook Radar Card */}
          <div className="p-3.5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/90 to-slate-50 text-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className={`w-3 h-3 rounded-full ${
                  radarPulseCount % 2 === 0 ? 'bg-indigo-600 scale-125' : 'bg-amber-500 scale-95'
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
              O sistema monitora a entrada de <strong>{formatCurrency(planPrice)}</strong> na conta do <strong>{currentBank.shortName}</strong>. Assim que o Pix for transferido, o alarme toca e o acesso é liberado no mesmo segundo!
            </p>
          </div>

          {/* Validated Pix Payment Box with Real-time Radar */}
          <PixRadarScanner 
            onPaymentConfirmed={(e2e) => {
              activateSubscription(undefined, `PIX-RADAR-${e2e}`);
            }}
            planPrice={planPrice}
          />

        </div>

        {/* Paywall Footer */}
        <div className="p-3.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>appvendas • Licença Oficial</span>
          
          {/* Discrete Administrator Access Link */}
          <button
            type="button"
            onClick={() => openAdminPasswordModal()}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer transition-colors"
            title="Acesso da Administradora"
          >
            <Lock className="w-3 h-3 text-slate-400" />
            <span>Acesso da Administradora</span>
          </button>
        </div>

      </div>

      {/* In-App Direct Installation Modal for iPhone / Mobile */}
      <PWAInstallModal isOpen={showInstallModal} onClose={() => setShowInstallModal(false)} />
    </div>
  );
};
