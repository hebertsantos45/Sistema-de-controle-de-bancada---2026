import React, { useState } from 'react';
import { KeyRound, Lock, Mail, MonitorCog, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch, setApiToken } from '../api';
import type { User } from '../types';
import { GradientBackground } from './ui/dark-gradient-background';

interface LoginViewProps {
  needsSetup: boolean;
  onAuthenticated: (user: User, token: string) => void;
  onSetupCompleted: (user: User, token: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  needsSetup,
  onAuthenticated,
  onSetupCompleted,
}) => {
  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Change password modal on login screen
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [cpIdentifier, setCpIdentifier] = useState('');
  const [cpCurrent, setCpCurrent] = useState('');
  const [cpNew, setCpNew] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');
  const [cpMsg, setCpMsg] = useState('');
  const [cpError, setCpError] = useState('');
  const [cpLoading, setCpLoading] = useState(false);

  // First-run setup state
  const [setupNome, setSetupNome] = useState('');
  const [setupMatricula, setSetupMatricula] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupLogin, setSetupLogin] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupSeedDemo, setSetupSeedDemo] = useState(true);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setApiToken(data.token);
      onAuthenticated(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          nome_completo: setupNome,
          matricula: setupMatricula,
          email: setupEmail,
          login: setupLogin,
          password: setupPassword,
          seedDemo: setupSeedDemo,
        }),
      });
      setApiToken(data.token);
      onSetupCompleted(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao configurar administrador.');
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setCpError('');
    setCpMsg('');
    if (cpNew.length < 6) {
      setCpError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (cpNew !== cpConfirm) {
      setCpError('A confirmação da nova senha não confere.');
      return;
    }
    setCpLoading(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          identifier: cpIdentifier,
          currentPassword: cpCurrent,
          newPassword: cpNew,
        }),
      });
      setCpMsg('Senha alterada com sucesso. Você já pode entrar com a nova senha.');
      setCpCurrent('');
      setCpNew('');
      setCpConfirm('');
    } catch (err) {
      setCpError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setCpLoading(false);
    }
  }

  return (
    <GradientBackground className="flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-white/20 rounded-xl overflow-hidden shadow-2xl">
        {/* Left institutional panel */}
        <div className="lg:col-span-5 bg-[#0F4C5C] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
                <MonitorCog className="w-5 h-5 text-white" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight">BancadaTech</span>
            </div>

            <h1 className="font-display text-2xl font-bold mt-8 leading-snug text-balance">
              Controle Colaborativo de Bancadas Técnicas
            </h1>
            <p className="mt-3 text-sm text-cyan-100 leading-relaxed">
              Gerencie a entrada de equipamentos, acompanhe evoluções por turno e mantenha o histórico técnico
              vinculado à bancada até a liberação final.
            </p>
          </div>

          <div className="mt-10 pt-6 border-t border-white/15 space-y-3 text-xs text-cyan-100">
            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 shrink-0 mt-0.5 text-cyan-200" />
              <span>Continuidade entre turnos sem perda de histórico entre técnicos.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-cyan-200" />
              <span>Auditoria imutável de serviços e controle obrigatório de destino na saída.</span>
            </div>
          </div>
        </div>

        {/* Right auth or setup form */}
        <div className="lg:col-span-7 p-8 sm:p-10">
          {needsSetup ? (
            <div>
              <p className="text-xs font-medium text-[#0E7490] mb-1">Primeiro Acesso · Configuração Inicial</p>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Cadastrar Administrador do Sistema
              </h2>
              <p className="text-sm text-slate-600 mt-1 mb-6">
                Defina as credenciais do primeiro usuário Administrador. Após este passo, o acesso será protegido por
                sessão e perfis.
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSetup} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo</label>
                    <input
                      type="text"
                      required
                      value={setupNome}
                      onChange={(e) => setSetupNome(e.target.value)}
                      placeholder="Ex: João Silva"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                    <input
                      type="text"
                      required
                      value={setupMatricula}
                      onChange={(e) => setSetupMatricula(e.target.value)}
                      placeholder="Ex: ADM-001"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
                    <input
                      type="email"
                      required
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="admin@instituicao.gov.br"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Login de acesso</label>
                    <input
                      type="text"
                      required
                      value={setupLogin}
                      onChange={(e) => setSetupLogin(e.target.value)}
                      placeholder="Ex: admin"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Senha (mínimo 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Defina uma senha forte"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupSeedDemo}
                    onChange={(e) => setSetupSeedDemo(e.target.checked)}
                    className="mt-1 rounded border-slate-300 text-[#0F4C5C] focus:ring-[#0E7490]"
                  />
                  <span>
                    Incluir equipamentos de exemplo nas Bancadas 01 a 03 para visualização imediata do painel e
                    histórico.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0F4C5C] hover:bg-[#155E75] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Configurando sistema...' : 'Concluir Configuração e Entrar'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Acessar o Sistema</h2>
              <p className="text-sm text-slate-600 mt-1 mb-6">
                Entre com seu usuário ou e-mail institucional para assumir bancadas e registrar serviços.
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Usuário ou E-mail</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="login ou email@dominio.com"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Senha</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490] focus:border-[#0E7490]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePassword(true);
                      setCpError('');
                      setCpMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F4C5C] hover:text-[#0E7490] cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    Alterar senha
                  </button>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full sm:w-auto px-6 py-2.5 bg-[#0F4C5C] hover:bg-[#155E75] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {loading ? 'Entrando...' : 'Entrar'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Modal Alterar Senha na tela de login */}
      {showChangePassword && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-lg">
            <h3 className="font-display text-lg font-bold text-slate-900">Alterar Senha</h3>
            <p className="text-xs text-slate-600 mt-1 mb-4">
              Informe seu usuário/e-mail, a senha atual e defina a nova senha.
            </p>

            {cpError && (
              <div className="mb-3 p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {cpError}
              </div>
            )}
            {cpMsg && (
              <div className="mb-3 p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-700">
                {cpMsg}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Usuário ou E-mail</label>
                <input
                  type="text"
                  required
                  value={cpIdentifier}
                  onChange={(e) => setCpIdentifier(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Senha atual</label>
                <input
                  type="password"
                  required
                  value={cpCurrent}
                  onChange={(e) => setCpCurrent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nova senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={cpNew}
                  onChange={(e) => setCpNew(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Confirmar nova senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={cpConfirm}
                  onChange={(e) => setCpConfirm(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={cpLoading}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {cpLoading ? 'Salvando...' : 'Atualizar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </GradientBackground>
  );
};
