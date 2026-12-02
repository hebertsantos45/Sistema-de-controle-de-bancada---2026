import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { apiFetch } from '../api';
import type { User, UserProfile, UserStatus } from '../types';

interface UsersViewProps {
  currentUser: User;
}

export const UsersView: React.FC<UsersViewProps> = ({ currentUser }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [matricula, setMatricula] = useState('');
  const [email, setEmail] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [perfil, setPerfil] = useState<UserProfile>('Técnico');
  const [status, setStatus] = useState<UserStatus>('ativo');
  const [saving, setSaving] = useState(false);

  // Confirm delete modal
  const [confirmDelete, setConfirmDelete] = useState<User | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ users: User[] }>('/api/users');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar usuários.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function openCreate() {
    setEditingUser(null);
    setNomeCompleto('');
    setMatricula('');
    setEmail('');
    setLogin('');
    setPassword('');
    setPerfil('Técnico');
    setStatus('ativo');
    setError('');
    setShowModal(true);
  }

  function openEdit(u: User) {
    setEditingUser(u);
    setNomeCompleto(u.nome_completo);
    setMatricula(u.matricula);
    setEmail(u.email);
    setLogin(u.login);
    setPassword('');
    setPerfil(u.perfil);
    setStatus(u.status);
    setError('');
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      if (editingUser) {
        await apiFetch(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nome_completo: nomeCompleto,
            matricula,
            email,
            login,
            perfil,
            status,
            ...(password ? { password } : {}),
          }),
        });
        setNotice(`Usuário ${nomeCompleto} atualizado com sucesso.`);
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            nome_completo: nomeCompleto,
            matricula,
            email,
            login,
            password,
            perfil,
            status,
          }),
        });
        setNotice(`Usuário ${nomeCompleto} cadastrado com sucesso.`);
      }
      setShowModal(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBlock(u: User) {
    setError('');
    setNotice('');
    const nextStatus = u.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await apiFetch(`/api/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(
        nextStatus === 'inativo'
          ? `Usuário ${u.nome_completo} bloqueado.`
          : `Usuário ${u.nome_completo} reativado.`
      );
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  }

  async function handleDelete(u: User) {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      setNotice(`Usuário ${u.nome_completo} excluído.`);
      await loadUsers();
    } catch (err) {
      setConfirmDelete(null);
      setError(err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Usuários e Permissões</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Cadastre técnicos, gerentes e administradores, controle perfis e bloqueie acessos quando necessário.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Usuário
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}
      {notice && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Carregando usuários...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nome Completo</th>
                  <th className="py-3 px-4">Matrícula</th>
                  <th className="py-3 px-4">Login / E-mail</th>
                  <th className="py-3 px-4">Perfil</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {u.nome_completo}{' '}
                        {isSelf && <span className="text-xs text-[#0F4C5C]">(Você)</span>}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">{u.matricula}</td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-mono text-slate-900">{u.login}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800">{u.perfil}</td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={`font-semibold ${
                            u.status === 'ativo' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.status === 'ativo' ? 'Ativo' : 'Bloqueado / Inativo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="p-1.5 text-slate-500 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Editar usuário"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleBlock(u)}
                                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-md cursor-pointer"
                                title={u.status === 'ativo' ? 'Bloquear usuário' : 'Desbloquear usuário'}
                              >
                                {u.status === 'ativo' ? (
                                  <Lock className="w-4 h-4" />
                                ) : (
                                  <Unlock className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(u)}
                                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                title="Excluir usuário"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              {editingUser ? `Editar Usuário · ${editingUser.nome_completo}` : 'Cadastrar Novo Usuário'}
            </h3>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo *</label>
                  <input
                    type="text"
                    required
                    value={nomeCompleto}
                    onChange={(e) => setNomeCompleto(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula *</label>
                  <input
                    type="text"
                    required
                    value={matricula}
                    onChange={(e) => setMatricula(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">E-mail *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Login *</label>
                  <input
                    type="text"
                    required
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Perfil *</label>
                  <select
                    value={perfil}
                    onChange={(e) => setPerfil(e.target.value as UserProfile)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    <option value="Técnico">Técnico</option>
                    <option value="Gerente">Gerente</option>
                    <option value="Administrador">Administrador</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status *</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UserStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo / Bloqueado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editingUser ? 'Nova senha (deixe em branco para manter a atual)' : 'Senha inicial (mín. 6 caracteres) *'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? undefined : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : 'Salvar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">Excluir Usuário</h3>
            <p className="text-sm text-slate-600 mt-2">
              Tem certeza que deseja excluir o usuário <strong>{confirmDelete.nome_completo}</strong>? Caso ele já
              possua histórico técnico vinculado, a exclusão será bloqueada para manter a auditoria íntegra (use a
              opção Bloquear).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDelete)}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
