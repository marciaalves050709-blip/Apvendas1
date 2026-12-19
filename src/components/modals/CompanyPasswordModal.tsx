import React, { useState, useEffect } from 'react';
import { useApp, checkIsMasterPassword } from '../../context/AppContext';
import { Lock, ShieldCheck, X, KeyRound, Check, Smartphone, ArrowLeft } from 'lucide-react';
import { formatPhoneQuick } from '../../utils/shareHelper';

export const CompanyPasswordModal: React.FC = () => {
  const {
    isCompanyPasswordModalOpen,
    setIsCompanyPasswordModalOpen,
    companyPasswordModalMode,
    setCompanyPasswordModalMode,
    verifyCompanyPasswordAsync,
    resetCompanyPasswordByPhone,
    hasCustomCompanyPassword,
    setCompanyPassword,
    showToast
  } = useApp();

  const modalMode = companyPasswordModalMode;
  const setModalMode = setCompanyPasswordModalMode;

  // Unlock mode state
  const [inputPassword, setInputPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Change password mode state
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [changeError, setChangeError] = useState('');

  // Forgot password mode state
  const [forgotPhoneInput, setForgotPhoneInput] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotConfirmPass, setForgotConfirmPass] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    if (!isCompanyPasswordModalOpen) {
      setErrorMessage('');
      setChangeError('');
      setForgotError('');
      setIsResetting(false);
    }
  }, [isCompanyPasswordModalOpen]);

  if (!isCompanyPasswordModalOpen) return null;

  const resetAllForms = () => {
    setInputPassword('');
    setErrorMessage('');
    setCurrentPassInput('');
    setNewPassInput('');
    setConfirmPassInput('');
    setChangeError('');
    setForgotPhoneInput('');
    setForgotNewPass('');
    setForgotConfirmPass('');
    setForgotError('');
    setIsResetting(false);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const trimmed = inputPassword.trim();
    if (!trimmed) {
      setErrorMessage('Digite a senha da empresa.');
      return;
    }

    const success = await verifyCompanyPasswordAsync(trimmed, { unlock: true });
    if (success) {
      resetAllForms();
      setModalMode('unlock');
    } else {
      setErrorMessage(
        hasCustomCompanyPassword
          ? 'Senha incorreta! Digite a senha exclusiva cadastrada para esta empresa.'
          : 'Senha incorreta! Dica: a senha inicial é 1234 (ou sua Senha Mestra).'
      );
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeError('');

    const currTrimmed = currentPassInput.trim();
    const isMaster = checkIsMasterPassword(currTrimmed);
    const isValidCurrent = isMaster || await verifyCompanyPasswordAsync(currTrimmed, { unlock: false });

    if (!isValidCurrent) {
      setChangeError(
        hasCustomCompanyPassword
          ? 'Senha atual incorreta! Se esqueceu, clique em "Esqueci minha senha".'
          : 'Senha atual incorreta! Digite a senha atual (padrão inicial: 1234) ou clique em "Esqueci minha senha".'
      );
      return;
    }

    const cleanNew = newPassInput.trim();
    if (!cleanNew) {
      setChangeError('Digite a nova senha.');
      return;
    }

    if (cleanNew.length < 4) {
      setChangeError('A nova senha deve ter no mínimo 4 dígitos.');
      return;
    }

    if (cleanNew !== confirmPassInput.trim()) {
      setChangeError('A confirmação da nova senha não confere.');
      return;
    }

    setCompanyPassword(cleanNew);
    showToast('success', 'Senha da Empresa Alterada!', 'Nova senha gravada com sucesso.');

    await verifyCompanyPasswordAsync(cleanNew, { unlock: true });

    resetAllForms();
    setModalMode('unlock');
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');

    const phoneDigits = forgotPhoneInput.replace(/\D/g, '');
    if (phoneDigits.length < 8) {
      setForgotError('Digite o número do celular cadastrado com DDD.');
      return;
    }

    const cleanNew = forgotNewPass.trim();
    if (!cleanNew) {
      setForgotError('Digite a nova senha.');
      return;
    }

    if (cleanNew.length < 4) {
      setForgotError('A nova senha deve ter no mínimo 4 dígitos.');
      return;
    }

    if (cleanNew !== forgotConfirmPass.trim()) {
      setForgotError('A confirmação da nova senha não confere.');
      return;
    }

    setIsResetting(true);
    try {
      const result = await resetCompanyPasswordByPhone(phoneDigits, cleanNew, { unlock: true });
      if (result.ok) {
        showToast('success', 'Nova Senha Cadastrada!', 'Sua senha foi redefinida e a área restrita foi liberada.');
        resetAllForms();
        setModalMode('unlock');
      } else {
        setForgotError(result.error || 'Não foi possível validar o número de celular.');
      }
    } finally {
      setIsResetting(false);
    }
  };

  const handleClose = () => {
    setIsCompanyPasswordModalOpen(false);
    resetAllForms();
    setModalMode('unlock');
  };

  const openForgotMode = () => {
    setErrorMessage('');
    setChangeError('');
    setForgotError('');
    setModalMode('forgot');
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              {modalMode === 'unlock' ? (
                <Lock className="w-5 h-5 text-amber-400" />
              ) : modalMode === 'forgot' ? (
                <Smartphone className="w-5 h-5 text-amber-400" />
              ) : (
                <KeyRound className="w-5 h-5 text-amber-400" />
              )}
            </div>
            <div>
              <h3 className="font-black text-sm text-white">
                {modalMode === 'unlock'
                  ? 'Área Restrita da Empresa'
                  : modalMode === 'forgot'
                  ? 'Recuperar Senha'
                  : 'Trocar Senha da Empresa'}
              </h3>
              <p className="text-[11px] text-amber-300 font-bold">
                {modalMode === 'unlock'
                  ? 'Frente de Caixa, Vendas, Custos & Empresa'
                  : modalMode === 'forgot'
                  ? 'Confirme seu celular cadastrado'
                  : 'Definir Nova Senha de Segurança'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switch between Unlock & Change Password */}
        {modalMode !== 'forgot' && (
          <div className="bg-slate-100 p-1 flex border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setModalMode('unlock');
                setErrorMessage('');
                setChangeError('');
              }}
              className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                modalMode === 'unlock'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Digitar Senha</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModalMode('change');
                setErrorMessage('');
                setChangeError('');
              }}
              className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                modalMode === 'change'
                  ? 'bg-white text-amber-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Trocar Senha</span>
            </button>
          </div>
        )}

        {/* Informative Security Notice */}
        <div className="p-3.5 bg-amber-50 border-b border-amber-100 flex items-start gap-2.5 text-xs text-amber-950">
          <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="text-[11px] leading-relaxed">
            {modalMode === 'unlock'
              ? 'Área exclusiva da empresa. Frente de Caixa (PDV), Histórico de Vendas, Fechamento de Caixa, Custos e Fornecedores são protegidos contra visualização de clientes.'
              : modalMode === 'forgot'
              ? 'Informe o número de celular cadastrado nesta empresa e cadastre sua nova senha. Não é necessário informar a senha atual.'
              : 'Altere a senha de acesso à gestão interna da empresa. Somente quem tiver a senha poderá acessar Frente de Caixa, Vendas e Custos.'}
          </p>
        </div>

        {/* MODE 1: UNLOCK FORM */}
        {modalMode === 'unlock' && (
          <form onSubmit={handleUnlockSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>Senha da Empresa</span>
                {!hasCustomCompanyPassword && (
                  <span className="text-[10px] text-slate-500 font-mono">Padrão: 1234</span>
                )}
              </label>
              <input
                type="password"
                autoFocus
                required
                placeholder="****************"
                value={inputPassword}
                onChange={e => {
                  setInputPassword(e.target.value);
                  setErrorMessage('');
                }}
                className="w-full px-3.5 py-3 text-sm font-mono font-bold border-2 border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white transition-all shadow-inner"
              />
            </div>

            {errorMessage && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold">
                {errorMessage}
              </div>
            )}

            <div className="pt-1 flex gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Voltar à Loja
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-indigo-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Desbloquear</span>
              </button>
            </div>

            {/* Forgot Password & Change Password links */}
            <div className="pt-2.5 text-center border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={openForgotMode}
                className="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs text-amber-800 font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Esqueci minha senha</span>
              </button>
              <button
                type="button"
                onClick={() => setModalMode('change')}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-bold underline cursor-pointer inline-flex items-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Deseja trocar a senha da empresa? Clique aqui</span>
              </button>
            </div>
          </form>
        )}

        {/* MODE 2: CHANGE PASSWORD FORM */}
        {modalMode === 'change' && (
          <form onSubmit={handleChangePasswordSubmit} className="p-5 space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Senha Atual *
                </label>
                <button
                  type="button"
                  onClick={openForgotMode}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-900 underline cursor-pointer"
                >
                  Esqueci minha senha
                </button>
              </div>
              <input
                type="password"
                required
                placeholder="****************"
                value={currentPassInput}
                onChange={e => {
                  setCurrentPassInput(e.target.value);
                  setChangeError('');
                }}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white"
              />
              {!hasCustomCompanyPassword && (
                <p className="text-[10px] text-slate-400 mt-1">Padrão inicial: 1234</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Nova Senha da Empresa *
              </label>
              <input
                type="password"
                required
                placeholder="****************"
                value={newPassInput}
                onChange={e => {
                  setNewPassInput(e.target.value);
                  setChangeError('');
                }}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Confirmar Nova Senha *
              </label>
              <input
                type="password"
                required
                placeholder="****************"
                value={confirmPassInput}
                onChange={e => {
                  setConfirmPassInput(e.target.value);
                  setChangeError('');
                }}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white"
              />
            </div>

            {changeError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold">
                {changeError}
              </div>
            )}

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setModalMode('unlock')}
                className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Salvar Senha</span>
              </button>
            </div>
          </form>
        )}

        {/* MODE 3: FORGOT PASSWORD FORM (NO CURRENT PASSWORD REQUIRED) */}
        {modalMode === 'forgot' && (
          <form onSubmit={handleForgotPasswordSubmit} className="p-5 space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Número do Celular Cadastrado *
              </label>
              <input
                type="tel"
                inputMode="tel"
                autoFocus
                required
                placeholder="(91) 99999-9999"
                value={forgotPhoneInput}
                onChange={e => {
                  setForgotPhoneInput(formatPhoneQuick(e.target.value));
                  setForgotError('');
                }}
                className="w-full px-3 py-2.5 text-sm font-bold border-2 border-slate-300 focus:border-indigo-600 rounded-xl outline-none text-slate-900 bg-slate-50 focus:bg-white transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Nova Senha da Empresa *
              </label>
              <input
                type="password"
                required
                placeholder="Mínimo 4 dígitos"
                value={forgotNewPass}
                onChange={e => {
                  setForgotNewPass(e.target.value);
                  setForgotError('');
                }}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Confirmar Nova Senha *
              </label>
              <input
                type="password"
                required
                placeholder="Repita a nova senha"
                value={forgotConfirmPass}
                onChange={e => {
                  setForgotConfirmPass(e.target.value);
                  setForgotError('');
                }}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 focus:border-indigo-600 rounded-xl outline-none tracking-widest text-slate-900 bg-slate-50 focus:bg-white"
              />
            </div>

            {forgotError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold">
                {forgotError}
              </div>
            )}

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => {
                  setForgotError('');
                  setModalMode('unlock');
                }}
                className="flex-1 py-2.5 border border-slate-300 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer inline-flex items-center justify-center gap-1 disabled:opacity-60"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar</span>
              </button>
              <button
                type="submit"
                disabled={isResetting}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isResetting ? 'Validando...' : 'Redefinir Senha'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
