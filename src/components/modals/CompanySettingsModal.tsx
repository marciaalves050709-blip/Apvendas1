import React, { useState, useMemo } from 'react';
import { useApp, checkIsMasterPassword } from '../../context/AppContext';
import { 
  Building2, 
  Store, 
  User, 
  Phone, 
  QrCode, 
  MapPin, 
  Check, 
  Plus, 
  Copy, 
  Trash2, 
  ArrowRight, 
  X, 
  Sparkles, 
  CheckCircle2, 
  ShieldCheck, 
  ExternalLink,
  Users,
  Smartphone,
  Share2,
  Lock,
  Crown,
  KeyRound
} from 'lucide-react';
import { formatCurrency } from '../../utils/pixHelper';
import { formatPhoneQuick } from '../../utils/shareHelper';

const PRESET_EMOJIS = ['🏪', '🛒', '📦', '🏬', '🍕', '🍔', '☕', '🧴', '👕', '💊', '🥩', '🥖', '🛍️', '🚚', '💎', '⭐'];

export const CompanySettingsModal: React.FC = () => {
  const { 
    currentCompany, 
    companies, 
    updateCurrentCompany, 
    createCompany, 
    switchCompany, 
    deleteCompany, 
    paymentSettings, 
    updatePaymentSettings, 
    isCompanyModalOpen, 
    setIsCompanyModalOpen, 
    setIsSellerWhatsappModalOpen,
    showToast,
    products,
    blockUnpaidUser,
    subscription,
    isSubscribed,
    isMasterAdmin,
    isAdmin,
    isBlockedDueToDay5,
    isTrialExpired,
    activateSubscription,
    checkAndApplyAdminCredentials,
    openAdminPasswordModal,
    setClientTestMode,
    verifyCompanyPasswordAsync,
    resetCompanyPasswordByPhone,
    hasCustomCompanyPassword,
    setCompanyPassword,
    openShareModal
  } = useApp();

  // Active Tab inside modal: 'edit' | 'list' | 'create' | 'password'
  const [tab, setTab] = useState<'edit' | 'list' | 'create' | 'password'>('edit');

  // Form State for editing current company
  const [name, setName] = useState(currentCompany?.name || paymentSettings.merchantName || 'Minha Loja');
  const [ownerName, setOwnerName] = useState(currentCompany?.ownerName && currentCompany?.ownerName !== 'Meu Usuário' && currentCompany?.ownerName !== 'Administrador' ? currentCompany.ownerName : 'Lojista');
  const [phone, setPhone] = useState(paymentSettings.merchantWhatsapp || '');
  const [city, setCity] = useState(paymentSettings.merchantCity || 'Barcarena PA');
  const [pixKey, setPixKey] = useState(paymentSettings.pixKey || '');
  const [pixKeyType, setPixKeyType] = useState(paymentSettings.pixKeyType || 'CNPJ');
  const [selectedEmoji, setSelectedEmoji] = useState(currentCompany?.logoEmoji || '🏪');

  // Form State for creating a new company workspace
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCreatePassword, setNewCreatePassword] = useState('');
  const [newCategory, setNewCategory] = useState('Comércio & Varejo');
  const [newEmoji, setNewEmoji] = useState('🏪');

  // Form State for changing company password
  const [currentCompanyPass, setCurrentCompanyPass] = useState('');
  const [newCompanyPass, setNewCompanyPass] = useState('');
  const [confirmCompanyPass, setConfirmCompanyPass] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isForgotPasswordMode, setIsForgotPasswordMode] = useState(false);
  const [forgotPasswordPhone, setForgotPasswordPhone] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  React.useEffect(() => {
    if (isCompanyModalOpen) {
      setName(currentCompany?.name || paymentSettings.merchantName || 'Minha Loja');
      setOwnerName(
        currentCompany?.ownerName &&
        currentCompany?.ownerName !== 'Meu Usuário' &&
        currentCompany?.ownerName !== 'Administrador'
          ? currentCompany.ownerName
          : 'Lojista'
      );
      setPhone(paymentSettings.merchantWhatsapp || currentCompany?.phone || '');
      setCity(paymentSettings.merchantCity || 'Barcarena PA');
      setPixKey(paymentSettings.pixKey || '');
      setPixKeyType(paymentSettings.pixKeyType || 'CNPJ');
      setSelectedEmoji(currentCompany?.logoEmoji || '🏪');
    }
  }, [isCompanyModalOpen, currentCompany?.id]);

  const isMarciaCredentials = useMemo(() => {
    const cleanName = (ownerName || '').toLowerCase().replace(/[\s\.]+/g, '');
    const cleanPhone = (phone || '').replace(/\D/g, '');
    return (
      cleanName.includes('marcia') || 
      cleanName.includes('marciaalves') || 
      cleanPhone.includes('993192405') ||
      cleanPhone === '91993192405'
    );
  }, [ownerName, phone]);

  if (!isCompanyModalOpen) return null;

  // Handle Save Current Company
  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showToast('error', 'Nome Obrigatório', 'Digite o nome da sua empresa.');
      return;
    }

    const cleanPhone = phone.trim();
    const cleanPix = pixKey.trim();
    const cleanCity = city.trim() || 'Barcarena PA';
    const updatedSellers = Array.isArray(paymentSettings.sellers)
      ? paymentSettings.sellers.map((s, idx) => ({
          ...s,
          merchantName: trimmed,
          merchantCity: cleanCity,
          ...((s.id === paymentSettings.activeSellerId || idx === 0) && cleanPhone ? { whatsapp: cleanPhone } : {}),
          ...((s.id === paymentSettings.activeSellerId || idx === 0) && cleanPix ? { pixKey: cleanPix, pixKeyType } : {}),
        }))
      : paymentSettings.sellers;

    // Update Company metadata
    updateCurrentCompany({
      name: trimmed,
      ownerName: ownerName.trim() || 'Lojista',
      phone: cleanPhone,
      logoEmoji: selectedEmoji
    });

    // Update payment settings which drive receipts, WhatsApp and catalog headers
    updatePaymentSettings({
      merchantName: trimmed,
      merchantWhatsapp: cleanPhone,
      merchantCity: cleanCity,
      pixKey: cleanPix,
      pixKeyType,
      sellers: updatedSellers
    });

    showToast('success', 'Empresa Atualizada!', `O nome "${trimmed}" agora aparece em todo o aplicativo.`);
    setIsCompanyModalOpen(false);

    // If Márcia's credentials entered without master password, trigger prompt
    if (isMarciaCredentials && !isAdmin && !isMasterAdmin) {
      setTimeout(() => {
        openAdminPasswordModal();
      }, 350);
    }
  };

  // Handle Create New Company
  const handleCreateCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCompanyName.trim();
    if (!trimmed) {
      showToast('error', 'Nome Obrigatório', 'Digite o nome da nova empresa.');
      return;
    }

    const cleanCreatePass = newCreatePassword.trim();
    if (cleanCreatePass.length < 4) {
      showToast('error', 'Senha Obrigatória', 'Defina uma senha exclusiva de pelo menos 4 dígitos para a nova empresa.');
      return;
    }

    const created = createCompany({
      name: trimmed,
      ownerName: newOwnerName.trim() || 'Lojista',
      phone: newPhone.trim(),
      category: newCategory,
      logoEmoji: newEmoji,
      password: cleanCreatePass
    });

    // Reset create fields
    setNewCompanyName('');
    setNewOwnerName('');
    setNewPhone('');
    setNewCreatePassword('');

    // Switch to edit tab with new company data
    setName(created.name);
    setOwnerName(created.ownerName);
    setPhone(created.phone || '');
    setSelectedEmoji(created.logoEmoji || '🏪');
    setTab('edit');
    showToast('success', 'Nova Empresa Criada!', `Você agora está gerenciando "${created.name}". Todos os dados e senha são 100% isolados.`);
  };

  // Copy Store Link for specific company
  const handleCopyStoreLink = (companyId: string, companyName: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('empresa', companyId);
    url.searchParams.set('tab', 'client-store');
    navigator.clipboard.writeText(url.toString());
    showToast('info', 'Link Copiado!', `Link exclusivo da loja de "${companyName}" copiado.`);
  };

  // Handle Save Company Password
  const handleSaveCompanyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');

    const cleanNew = newCompanyPass.trim();
    if (!cleanNew) {
      setPasswordError('Digite a nova senha.');
      return;
    }

    if (cleanNew.length < 4) {
      setPasswordError('A nova senha deve ter no mínimo 4 caracteres.');
      return;
    }

    if (cleanNew !== confirmCompanyPass.trim()) {
      setPasswordError('A confirmação da nova senha não confere.');
      return;
    }

    if (isForgotPasswordMode) {
      const phoneDigits = forgotPasswordPhone.replace(/\D/g, '');
      if (phoneDigits.length < 8) {
        setPasswordError('Digite o número do celular cadastrado com DDD.');
        return;
      }
      setIsResettingPassword(true);
      try {
        const result = await resetCompanyPasswordByPhone(phoneDigits, cleanNew, { unlock: false });
        if (!result.ok) {
          setPasswordError(result.error || 'Não foi possível validar o número de celular.');
          return;
        }
        showToast('success', 'Nova Senha Cadastrada!', 'Sua senha foi redefinida usando o celular cadastrado.');
        setForgotPasswordPhone('');
        setCurrentCompanyPass('');
        setNewCompanyPass('');
        setConfirmCompanyPass('');
        setIsForgotPasswordMode(false);
        setPasswordError('');
        setTab('edit');
      } finally {
        setIsResettingPassword(false);
      }
      return;
    }

    const currTrimmed = currentCompanyPass.trim();
    const isMaster = checkIsMasterPassword(currTrimmed);
    const isValidCurrent = isMaster || await verifyCompanyPasswordAsync(currTrimmed, { unlock: false });

    if (!isValidCurrent) {
      setPasswordError(
        hasCustomCompanyPassword
          ? 'Senha atual incorreta! Se esqueceu, clique em "Esqueci minha senha".'
          : 'Senha atual incorreta! Digite a senha atual (padrão inicial 1234) ou clique em "Esqueci minha senha".'
      );
      return;
    }

    setCompanyPassword(cleanNew);
    showToast('success', 'Senha da Empresa Atualizada!', 'A nova senha foi gravada com sucesso. Preços de custo e fornecedores protegidos.');
    setCurrentCompanyPass('');
    setNewCompanyPass('');
    setConfirmCompanyPass('');
    setPasswordError('');
    setTab('edit');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] max-w-2xl sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-6 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center text-xl shrink-0">
              {currentCompany?.logoEmoji || '🏪'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-black text-base sm:text-lg text-white truncate">
                  {tab === 'edit' ? 'Nome da Empresa & Dados' : tab === 'password' ? 'Senha da Empresa' : tab === 'list' ? 'Empresas & Usuários' : 'Criar Nova Empresa'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  Infinitos Usuários
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Substitua "appvendas" pelo nome da sua empresa e alterne entre usuários
              </p>
            </div>
          </div>

          <button
            onClick={() => setIsCompanyModalOpen(false)}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer shrink-0 ml-2"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="shrink-0 bg-slate-100 border-b border-slate-200 px-3 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setTab('edit');
              setPasswordError('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'edit'
                ? 'bg-white text-indigo-700 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>Nome da Minha Empresa</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('password');
              setPasswordError('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'password'
                ? 'bg-white text-amber-800 shadow-xs border border-slate-200 font-black'
                : 'text-amber-800 bg-amber-50/70 hover:bg-amber-100 border border-amber-200/60'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
            <span>Trocar Senha da Empresa</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('list')}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'list'
                ? 'bg-white text-indigo-700 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            <span>Trocar Empresa / Usuário ({companies.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('create')}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'create'
                ? 'bg-white text-emerald-700 shadow-xs border border-slate-200'
                : 'text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100'
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-emerald-600" />
            <span>+ Criar Nova Empresa</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5 pb-24 sm:pb-6">
          {tab === 'edit' && (
            <form onSubmit={handleSaveCompany} className="space-y-4">
              {/* Info Card */}
              <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div className="text-xs text-indigo-950 leading-relaxed">
                  <strong>Personalização Total:</strong> Ao mudar o nome aqui, ele substitui <strong>"appvendas"</strong> no topo da tela, na barra lateral, nos comprovantes impressos, na loja virtual do cliente e nas mensagens automáticas do WhatsApp!
                </div>
              </div>

              {/* Empresa & Emoji */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Nome da Sua Empresa / Loja (Substitui "appvendas")</span>
                </label>
                <div className="flex gap-2">
                  <div className="relative">
                    <span className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center text-2xl shadow-inner cursor-pointer" title="Ícone">
                      {selectedEmoji}
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Mercadinho Central, Padaria Estrela, Distribuidora Silva..."
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="flex-1 px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
                  />
                </div>
                
                {/* Emoji Selector */}
                <div className="flex items-center gap-1.5 overflow-x-auto pt-2 no-scrollbar">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Ícone:</span>
                  {PRESET_EMOJIS.map(em => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setSelectedEmoji(em)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-transform cursor-pointer ${
                        selectedEmoji === em ? 'bg-indigo-100 border-2 border-indigo-600 scale-110' : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              {/* Responsável & WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-500" />
                    <span>Nome do Dono / Responsável</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Márcia Alves"
                    value={ownerName}
                    onChange={e => setOwnerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp para Pedidos (com DDD)</span>
                    </span>
                    {phone.replace(/\D/g, '').length >= 8 && (
                      <span className="text-[10px] font-bold text-emerald-700 font-mono">
                        ✓ {formatPhoneQuick(phone)}
                      </span>
                    )}
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-emerald-600 tracking-wide"
                  />
                </div>
              </div>

              {/* Administradora Detection & Master Password Trigger */}
              {isMarciaCredentials && (
                <div className="p-3.5 bg-gradient-to-r from-amber-50 to-yellow-50 border-2 border-amber-400 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs animate-scale-up">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-xs shrink-0">
                      👑
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-900">
                        Dados de Administradora Detectados!
                      </p>
                      <p className="text-[11px] text-amber-900 leading-tight">
                        {isAdmin || isMasterAdmin
                          ? 'Sua conta de administradora está ativa com Acesso Vitalício gratuito.'
                          : 'Para liberar o Acesso Vitalício de administradora, confirme a sua Senha Mestra.'}
                      </p>
                    </div>
                  </div>

                  {!isAdmin && !isMasterAdmin ? (
                    <button
                      type="button"
                      onClick={() => openAdminPasswordModal()}
                      className="w-full sm:w-auto px-4 py-2 bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-600 hover:to-indigo-700 active:scale-95 text-white text-xs font-black rounded-xl shadow-md cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Digitar Senha Mestra</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-black bg-emerald-600 text-white px-2.5 py-1 rounded-lg">
                        Vitalício Ativo
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setClientTestMode();
                          showToast('info', 'Modo Cliente Ativado', 'Você saiu do modo administradora para testar.');
                        }}
                        className="text-[10px] text-slate-500 hover:text-slate-800 underline cursor-pointer font-bold"
                      >
                        Sair / Testar Bloqueio
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Cidade / UF */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span>Cidade / UF</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Barcarena PA"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-indigo-600"
                />
              </div>

              {/* Chave Pix para Receber o Dinheiro das Vendas (Oculta por Segurança, com campo para Editar/Trocar) */}
              <div className="p-3.5 bg-slate-50 border border-slate-300 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Chave Pix para Receber o Dinheiro das Vendas</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-bold bg-slate-200/80 px-2 py-0.5 rounded-md">
                    Protegida
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">Tipo da Chave</label>
                    <select
                      value={pixKeyType}
                      onChange={e => setPixKeyType(e.target.value as any)}
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-800 outline-none focus:border-indigo-600"
                    >
                      <option value="PHONE">Telefone / Celular</option>
                      <option value="CNPJ">CNPJ da Empresa</option>
                      <option value="CPF">CPF do Titular</option>
                      <option value="EMAIL">E-mail</option>
                      <option value="RANDOM">Chave Aleatória (EVP)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">
                      Chave Pix (Invisível • Digite para trocar a chave)
                    </label>
                    <input
                      type="password"
                      placeholder="****************"
                      value={pixKey}
                      onChange={e => setPixKey(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-600 tracking-widest"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-tight">
                  🔒 A chave não fica visível em texto puro para proteger seus dados no balcão. Você pode alterá-la ou trocar a chave sempre que desejar.
                </p>
              </div>

              {/* Divulgar & Compartilhar Minha Loja (WhatsApp, Redes, Link & QR Code) */}
              <div className="p-4 bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-300 rounded-2xl flex items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                    <Share2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-emerald-950 truncate flex items-center gap-1.5">
                      <span>Divulgar Catálogo desta Empresa</span>
                      <span className="px-1.5 py-0.2 bg-emerald-200 text-emerald-900 rounded text-[9px] font-bold">WhatsApp</span>
                    </p>
                    <p className="text-[11px] text-emerald-800 truncate mt-0.5">
                      Envie o link e o catálogo para seus clientes comprarem online
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openShareModal(currentCompany)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-black uppercase tracking-wider rounded-xl shrink-0 cursor-pointer transition-all shadow-md flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Divulgar Loja</span>
                </button>
              </div>

              {/* Senha de Acesso da Empresa (Protege custos e fornecedores) */}
              <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-2xs font-bold">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 truncate">
                      Senha da Empresa: Custos & Fornecedores
                    </p>
                    <p className="text-[11px] text-amber-900 truncate">
                      O cliente da loja não tem acesso aos seus custos de venda
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('password');
                    setPasswordError('');
                  }}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 text-xs font-black rounded-xl shrink-0 cursor-pointer transition-all shadow-xs flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Trocar Senha</span>
                </button>
              </div>

              {/* Vendedores & WhatsApp */}
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      Atendimento & WhatsApp dos Vendedores
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      Cadastre os vendedores para enviar pedidos no WhatsApp do cliente
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCompanyModalOpen(false);
                    setIsSellerWhatsappModalOpen(true);
                  }}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shrink-0 cursor-pointer transition-colors shadow-xs"
                >
                  Configurar Vendedores
                </button>
              </div>

              {/* Live Preview Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Pré-visualização em Tempo Real:
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Na Barra Lateral:</span>
                    <span className="text-sm font-black text-slate-900 uppercase flex items-center gap-1 mt-0.5">
                      <span>{selectedEmoji}</span>
                      <span>{name || 'Nome da Empresa'}</span>
                    </span>
                  </div>
                  <div className="flex-1 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase">No WhatsApp:</span>
                    <span className="text-xs font-mono font-bold text-emerald-800 block mt-0.5">
                      🛒 NOVO PEDIDO - {(name || 'SUA EMPRESA').toUpperCase()}
                    </span>
                    <span className="text-[11px] font-mono text-slate-600 block mt-1">
                      Número cadastrado: <strong>{formatPhoneQuick(phone) || 'Não informado'}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Status de Pagamento & Bloqueio da Conta */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-700" />
                    <span className="text-xs font-bold text-slate-900">Assinatura & Bloqueio por Pagamento</span>
                  </div>
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                    isBlockedDueToDay5 || isTrialExpired
                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                      : isSubscribed || isMasterAdmin || isAdmin
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                  }`}>
                    {isBlockedDueToDay5 || isTrialExpired ? '⛔ Bloqueado (Não Pagou)' : (isSubscribed || isMasterAdmin || isAdmin) ? '✅ Em Dia (Liberado)' : '⏳ Teste Grátis Ativo'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Cobrança de {formatCurrency(subscription.planPrice || 94.98)}/mês todo dia 05. Usuários que não pagarem têm o acesso suspenso imediatamente.
                </p>
                {isAdmin && (
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        blockUnpaidUser();
                        setIsCompanyModalOpen(false);
                      }}
                      className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Bloquear Esta Empresa (Não Pagou)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        activateSubscription();
                        showToast('success', 'Acesso Confirmado', 'Empresa liberada com sucesso.');
                      }}
                      className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Confirmar Pagamento Realizado</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Salvar Nome & Informações da Minha Empresa</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'list' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 leading-relaxed">
                  <strong>Isolamento Completo:</strong> O sistema suporta <strong>infinitos usuários e empresas</strong>. Cada empresa possui seu próprio estoque, histórico de vendas, clientes e configurações. As alterações de uma empresa <strong>nunca afetam as outras</strong>!
                </div>
              </div>

              <div className="space-y-2.5">
                {companies.map(comp => {
                  const isActive = comp.id === currentCompany?.id;
                  return (
                    <div
                      key={comp.id}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-indigo-50/70 border-indigo-300 ring-2 ring-indigo-500/10 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center text-2xl shrink-0">
                          {comp.logoEmoji || '🏪'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="font-black text-sm text-slate-900 truncate">
                              {comp.name}
                            </h4>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                                Ativa Agora
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            Dono: <strong>{comp.ownerName || 'Lojista'}</strong> {comp.phone ? `• WhatsApp: ${formatPhoneQuick(comp.phone)}` : ''}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                            ID: {comp.id} • Criada em: {new Date(comp.createdAt).toLocaleDateString('pt-BR')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        <button
                          type="button"
                          onClick={() => openShareModal(comp)}
                          title="Divulgar e compartilhar o catálogo desta empresa no WhatsApp e redes sociais"
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Divulgar Loja</span>
                        </button>

                        {!isActive ? (
                          <button
                            type="button"
                            onClick={() => {
                              switchCompany(comp.id);
                              showToast('success', 'Empresa Alternada', `Você agora está gerenciando "${comp.name}".`);
                              setIsCompanyModalOpen(false);
                            }}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                          >
                            <span>Entrar</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTab('edit')}
                            className="px-3 py-2 bg-white text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold hover:bg-indigo-50"
                          >
                            Editar Dados
                          </button>
                        )}

                        {companies.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Tem certeza que deseja excluir a empresa "${comp.name}"? Todos os seus produtos e vendas isolados serão apagados.`)) {
                                deleteCompany(comp.id);
                              }
                            }}
                            title="Excluir Empresa"
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setTab('create')}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Cadastrar Mais uma Empresa / Usuário</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'create' && (
            <form onSubmit={handleCreateCompany} className="space-y-4">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 leading-relaxed">
                  <strong>Novo Banco de Dados Isolado:</strong> A nova empresa terá seu catálogo, clientes, vendas e caixa completamente separados. Você pode cadastrar infinitas lojas e clientes neste app!
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Nome da Nova Empresa / Loja *
                </label>
                <div className="flex gap-2">
                  <span className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-center text-2xl shadow-inner">
                    {newEmoji}
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Mercadinho da Vila, Loja da Ana..."
                    value={newCompanyName}
                    onChange={e => setNewCompanyName(e.target.value)}
                    className="flex-1 px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                  />
                </div>
                
                <div className="flex items-center gap-1.5 overflow-x-auto pt-2 no-scrollbar">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Ícone:</span>
                  {PRESET_EMOJIS.map(em => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewEmoji(em)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-base transition-transform cursor-pointer ${
                        newEmoji === em ? 'bg-emerald-100 border-2 border-emerald-600 scale-110' : 'bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Nome do Dono / Responsável
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: João Silva"
                    value={newOwnerName}
                    onChange={e => setNewOwnerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                    <span>WhatsApp para Pedidos</span>
                    {newPhone.replace(/\D/g, '').length >= 8 && (
                      <span className="text-[10px] font-bold text-emerald-700 font-mono">
                        ✓ {formatPhoneQuick(newPhone)}
                      </span>
                    )}
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={newPhone}
                    onChange={e => setNewPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-emerald-600 tracking-wide"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Ramo / Segmento
                </label>
                <select
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-emerald-600"
                >
                  <option value="Comércio & Varejo">Comércio & Varejo</option>
                  <option value="Descartáveis & Embalagens">Descartáveis & Embalagens</option>
                  <option value="Alimentação & Restaurante">Alimentação & Restaurante</option>
                  <option value="Bebidas & Distribuidora">Bebidas & Distribuidora</option>
                  <option value="Hortifruti & Mercearia">Hortifruti & Mercearia</option>
                  <option value="Moda & Acessórios">Moda & Acessórios</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Senha Exclusiva da Nova Empresa *</span>
                  <span className="text-[10px] text-emerald-700 font-bold">Mínimo 4 dígitos</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  placeholder="****************"
                  value={newCreatePassword}
                  onChange={e => setNewCreatePassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-emerald-600 tracking-widest"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  🔒 Garante que nenhuma outra empresa acesse os produtos, vendas ou custos desta loja.
                </p>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>Criar Empresa com Dados Isolados e Entrar Agora</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'password' && (
            <form onSubmit={handleSaveCompanyPassword} className="space-y-4 max-w-lg mx-auto">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                <KeyRound className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 leading-relaxed">
                  {isForgotPasswordMode ? (
                    <>
                      <strong>Recuperar Senha:</strong> Informe o número do celular cadastrado nesta empresa e cadastre sua nova senha. Não é necessário informar a senha atual.
                    </>
                  ) : (
                    <>
                      <strong>Área da Empresa (Custos & Fornecedores):</strong> Esta senha protege as informações financeiras da sua empresa. Os clientes que abrem a loja só veem os preços de venda e o carrinho.
                    </>
                  )}
                </div>
              </div>

              {isForgotPasswordMode ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Número do Celular Cadastrado *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPasswordMode(false);
                        setPasswordError('');
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                    >
                      Lembrei a senha atual
                    </button>
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    autoFocus
                    placeholder="(91) 99999-9999"
                    value={forgotPasswordPhone}
                    onChange={e => {
                      setForgotPasswordPhone(formatPhoneQuick(e.target.value));
                      setPasswordError('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:bg-white focus:border-indigo-600"
                  />
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Senha Atual da Empresa *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPasswordMode(true);
                        setPasswordError('');
                      }}
                      className="text-[11px] font-bold text-amber-700 hover:text-amber-900 underline cursor-pointer"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    autoFocus
                    placeholder="****************"
                    value={currentCompanyPass}
                    onChange={e => {
                      setCurrentCompanyPass(e.target.value);
                      setPasswordError('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-indigo-600 tracking-widest"
                  />
                  {!hasCustomCompanyPassword && (
                    <p className="text-[10px] text-slate-400 font-mono mt-1">Padrão inicial: 1234</p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Nova Senha da Empresa *
                </label>
                <input
                  type="password"
                  required
                  placeholder="****************"
                  value={newCompanyPass}
                  onChange={e => {
                    setNewCompanyPass(e.target.value);
                    setPasswordError('');
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-indigo-600 tracking-widest"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Confirmar Nova Senha *
                </label>
                <input
                  type="password"
                  required
                  placeholder="****************"
                  value={confirmCompanyPass}
                  onChange={e => {
                    setConfirmCompanyPass(e.target.value);
                    setPasswordError('');
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:bg-white focus:border-indigo-600 tracking-widest"
                />
              </div>

              {passwordError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700">
                  {passwordError}
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTab('edit');
                    setIsForgotPasswordMode(false);
                    setPasswordError('');
                  }}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isResettingPassword}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-md shadow-emerald-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isResettingPassword ? 'Validando...' : isForgotPasswordMode ? 'Redefinir Senha' : 'Gravar Nova Senha'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
