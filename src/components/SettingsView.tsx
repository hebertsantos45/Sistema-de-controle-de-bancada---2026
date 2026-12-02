import React, { useCallback, useEffect, useState } from 'react';
import { Database, Download, FileJson, KeyRound, Save } from 'lucide-react';
import { apiDownloadFile, apiFetch } from '../api';
import type { User } from '../types';
import { formatBytes, formatDateTime } from '../utils/formatters';

interface SettingsViewProps {
  currentUser: User;
}

interface BackupLog {
  id: number;
  filename: string;
  tipo: string;
  tamanho_bytes: number;
  criado_por_nome: string;
  created_at: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser }) => {
  const isAdmin = currentUser.perfil === 'Administrador';

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  // Admin system settings
  const [nomeOrg, setNomeOrg] = useState('');
  const [prefixoCodigo, setPrefixoCodigo] = useState('EQ');
  const [alertaHoras, setAlertaHoras] = useState('48');
  const [settingsMsg, setSettingsMsg] = useState('');
  const [settingsError, setSettingsError] = useState('');

  // Backups
  const [backupLogs, setBackupLogs] = useState<BackupLog[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');

  const loadSettingsAndLogs = useCallback(async () => {
    try {
      const sRes = await apiFetch<{ settings: Record<string, string> }>('/api/settings');
      setNomeOrg(sRes.settings.nome_organizacao || '');
      setPrefixoCodigo(sRes.settings.prefixo_codigo || 'EQ');
      setAlertaHoras(sRes.settings.alerta_permanencia_horas || '48');
    } catch {
      // ignore
    }

    if (isAdmin) {
      try {
        const bRes = await apiFetch<{ logs: BackupLog[] }>('/api/backup/logs');
        setBackupLogs(bRes.logs);
      } catch {
        // ignore
      }
    }
  }, [isAdmin]);

  useEffect(() => {
    loadSettingsAndLogs();
  }, [loadSettingsAndLogs]);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError('');
    setPwMsg('');
    if (newPassword.length < 6) {
      setPwError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('A confirmação da nova senha não confere.');
      return;
    }
    setPwLoading(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPwMsg('Sua senha foi alterada com sucesso.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setPwLoading(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsError('');
    setSettingsMsg('');
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          nome_organizacao: nomeOrg,
          prefixo_codigo: prefixoCodigo,
          alerta_permanencia_horas: alertaHoras,
        }),
      });
      setSettingsMsg('Configurações salvas no banco de dados.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    }
  }

  async function handleDownloadBackup(kind: 'db' | 'json') {
    setBackupError('');
    setBackupBusy(true);
    try {
      if (kind === 'db') {
        await apiDownloadFile('/api/backup/download', 'bancadatech-backup.db');
      } else {
        await apiDownloadFile('/api/backup/json', 'bancadatech-snapshot.json');
      }
      await loadSettingsAndLogs();
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Erro ao gerar backup.');
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Configurações e Segurança</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Gerencie sua senha de acesso, parâmetros do sistema e backups do banco de dados SQLite.
        </p>
      </div>

      {/* Password Change (Available to all users) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <KeyRound className="w-4 h-4 text-[#0F4C5C]" />
          <h2 className="font-display text-base font-bold text-slate-900">Alterar Minha Senha</h2>
        </div>

        {pwError && (
          <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{pwError}</div>
        )}
        {pwMsg && (
          <div className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
            {pwMsg}
          </div>
        )}

        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Senha atual</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nova senha (mín. 6)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Confirmar nova senha</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={pwLoading}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {pwLoading ? 'Atualizando...' : 'Atualizar Senha'}
            </button>
          </div>
        </form>
      </div>

      {/* System Parameters & Database Backup (Admin only) */}
      {isAdmin && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-4">
              Parâmetros Gerais do Laboratório
            </h2>

            {settingsError && (
              <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
                {settingsError}
              </div>
            )}
            {settingsMsg && (
              <div className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
                {settingsMsg}
              </div>
            )}

            <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome da unidade / setor</label>
                <input
                  type="text"
                  value={nomeOrg}
                  onChange={(e) => setNomeOrg(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Prefixo do código automático
                </label>
                <input
                  type="text"
                  value={prefixoCodigo}
                  onChange={(e) => setPrefixoCodigo(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alerta de permanência (horas)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={alertaHoras}
                  onChange={(e) => setAlertaHoras(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Salvar Parâmetros
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0F4C5C]" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Backup do Banco de Dados (SQLite)
                  </h2>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Gere uma cópia consistente do banco de dados SQLite (.db) ou exporte todos os registros em JSON.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => handleDownloadBackup('db')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar Backup SQLite (.db)
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => handleDownloadBackup('json')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <FileJson className="w-3.5 h-3.5 text-[#0F4C5C]" />
                  Exportar Snapshot JSON
                </button>
              </div>
            </div>

            {backupError && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
                {backupError}
              </div>
            )}

            {backupLogs.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2.5 px-3">Arquivo</th>
                      <th className="py-2.5 px-3">Formato</th>
                      <th className="py-2.5 px-3 text-right">Tamanho</th>
                      <th className="py-2.5 px-3">Gerado por</th>
                      <th className="py-2.5 px-3">Data / Hora</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {backupLogs.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 px-3 font-mono text-slate-900">{b.filename}</td>
                        <td className="py-2 px-3 text-slate-700">{b.tipo}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatBytes(b.tamanho_bytes)}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{b.criado_por_nome}</td>
                        <td className="py-2 px-3 font-mono text-slate-600 tabular-nums">
                          {formatDateTime(b.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
