import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Laptop,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  Power,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { Equipment, User, Workbench } from '../types';
import { formatDateTime, formatDurationSince } from '../utils/formatters';
import { EquipmentFormModal } from './EquipmentFormModal';

interface WorkbenchesViewProps {
  currentUser: User;
  selectedWorkbenchId: number | null;
  onSelectWorkbench: (id: number | null) => void;
  onOpenEquipment: (equipmentId: number) => void;
  workbenchesVersion: number;
  onWorkbenchesChanged: () => void;
}

export const WorkbenchesView: React.FC<WorkbenchesViewProps> = ({
  currentUser,
  selectedWorkbenchId,
  onSelectWorkbench,
  onOpenEquipment,
  workbenchesVersion,
  onWorkbenchesChanged,
}) => {
  const [workbenches, setWorkbenches] = useState<Workbench[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Detailed view state
  const [detailBench, setDetailBench] = useState<Workbench | null>(null);
  const [detailEquipments, setDetailEquipments] = useState<Equipment[]>([]);

  // Workbench CRUD modal
  const [showBenchModal, setShowBenchModal] = useState(false);
  const [editingBench, setEditingBench] = useState<Workbench | null>(null);
  const [benchNome, setBenchNome] = useState('');
  const [benchDesc, setBenchDesc] = useState('');
  const [benchStatus, setBenchStatus] = useState<'ativa' | 'inativa'>('ativa');
  const [savingBench, setSavingBench] = useState(false);

  // Confirm delete bench
  const [confirmDeleteBench, setConfirmDeleteBench] = useState<Workbench | null>(null);

  // Add equipment modal
  const [showAddEqModal, setShowAddEqModal] = useState(false);

  const canManageBenches = currentUser.perfil === 'Administrador' || currentUser.perfil === 'Gerente';

  const loadWorkbenches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ workbenches: Workbench[] }>('/api/workbenches');
      setWorkbenches(data.workbenches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar bancadas.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorkbenchDetail = useCallback(async (id: number) => {
    setError('');
    try {
      const data = await apiFetch<{ workbench: Workbench; equipments: Equipment[] }>(
        `/api/workbenches/${id}`
      );
      setDetailBench(data.workbench);
      setDetailEquipments(data.equipments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar detalhes da bancada.');
    }
  }, []);

  useEffect(() => {
    loadWorkbenches();
  }, [loadWorkbenches, workbenchesVersion]);

  useEffect(() => {
    if (selectedWorkbenchId) {
      loadWorkbenchDetail(selectedWorkbenchId);
    } else {
      setDetailBench(null);
      setDetailEquipments([]);
    }
  }, [selectedWorkbenchId, loadWorkbenchDetail, workbenchesVersion]);

  function toggleFullscreen() {
    if (!isFullscreen) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      setIsFullscreen(false);
    }
  }

  async function handleAssumeBench(id: number) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/workbenches/${id}/assume`, {
        method: 'POST',
      });
      setNotice(res.message);
      await loadWorkbenches();
      if (selectedWorkbenchId === id) await loadWorkbenchDetail(id);
      onWorkbenchesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assumir bancada.');
    }
  }

  async function handleLeaveBench(id: number) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ message: string }>(`/api/workbenches/${id}/leave`, {
        method: 'POST',
      });
      setNotice(res.message);
      await loadWorkbenches();
      if (selectedWorkbenchId === id) await loadWorkbenchDetail(id);
      onWorkbenchesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao encerrar turno na bancada.');
    }
  }

  async function handleSaveBench(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSavingBench(true);
    try {
      if (editingBench) {
        await apiFetch(`/api/workbenches/${editingBench.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nome: benchNome, descricao: benchDesc, status: benchStatus }),
        });
      } else {
        await apiFetch('/api/workbenches', {
          method: 'POST',
          body: JSON.stringify({ nome: benchNome, descricao: benchDesc, status: benchStatus }),
        });
      }
      setShowBenchModal(false);
      await loadWorkbenches();
      if (selectedWorkbenchId) await loadWorkbenchDetail(selectedWorkbenchId);
      onWorkbenchesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar bancada.');
    } finally {
      setSavingBench(false);
    }
  }

  async function handleToggleStatus(bench: Workbench) {
    setError('');
    const nextStatus = bench.status === 'ativa' ? 'inativa' : 'ativa';
    try {
      await apiFetch(`/api/workbenches/${bench.id}`, {
        method: 'PUT',
        body: JSON.stringify({ nome: bench.nome, descricao: bench.descricao, status: nextStatus }),
      });
      await loadWorkbenches();
      if (selectedWorkbenchId === bench.id) await loadWorkbenchDetail(bench.id);
      onWorkbenchesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status da bancada.');
    }
  }

  async function handleDeleteBench(bench: Workbench) {
    setError('');
    try {
      await apiFetch(`/api/workbenches/${bench.id}`, { method: 'DELETE' });
      setConfirmDeleteBench(null);
      if (selectedWorkbenchId === bench.id) onSelectWorkbench(null);
      await loadWorkbenches();
      onWorkbenchesChanged();
    } catch (err) {
      setConfirmDeleteBench(null);
      setError(err instanceof Error ? err.message : 'Erro ao excluir bancada.');
    }
  }

  // Detailed Workbench View
  if (selectedWorkbenchId && detailBench) {
    const isCurrentTech = detailBench.tecnico_atual_id === currentUser.id;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectWorkbench(null)}
              className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              aria-label="Voltar para todas as bancadas"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Bancadas</span>
                <span>/</span>
                <span className={detailBench.status === 'ativa' ? 'text-emerald-700 font-medium' : 'text-red-700'}>
                  {detailBench.status === 'ativa' ? 'Ativa' : 'Desativada'}
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900">{detailBench.nome}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {detailBench.status === 'ativa' && !isCurrentTech && (
              <button
                type="button"
                onClick={() => handleAssumeBench(detailBench.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 border border-cyan-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <UserCheck className="w-4 h-4" />
                Assumir Bancada
              </button>
            )}
            {isCurrentTech && (
              <button
                type="button"
                onClick={() => handleLeaveBench(detailBench.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                Encerrar Meu Turno (Manter Equipamentos)
              </button>
            )}
            {detailBench.status === 'ativa' && (
              <button
                type="button"
                onClick={() => setShowAddEqModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Adicionar Equipamento
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
        )}
        {notice && (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {/* Bench Summary Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <span className="text-xs text-slate-500 block">Descrição da Bancada</span>
            <p className="text-sm font-medium text-slate-900 mt-1">
              {detailBench.descricao || 'Sem descrição cadastrada.'}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Técnico Responsável Atual</span>
            <p className="text-sm font-semibold text-slate-900 mt-1">
              {detailBench.tecnico_atual_nome || 'Disponível (nenhum técnico alocado)'}
            </p>
            {detailBench.turno_iniciado_em && (
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Turno desde {formatDateTime(detailBench.turno_iniciado_em)}
              </span>
            )}
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Equipamentos na Bancada</span>
            <p className="font-display text-2xl font-bold text-[#0F4C5C] mt-0.5 tabular-nums">
              {detailEquipments.length}
            </p>
          </div>
        </div>

        {/* Linked Equipments List */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Equipamentos Vinculados à {detailBench.nome}
            </h2>
            <span className="text-xs text-slate-500">
              Clique em um equipamento para registrar evoluções ou realizar liberação com destino
            </span>
          </div>

          {detailEquipments.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <Wrench className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">Esta bancada está vazia no momento.</p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre um ou mais equipamentos para iniciar a manutenção nesta bancada.
              </p>
              {detailBench.status === 'ativa' && (
                <button
                  type="button"
                  onClick={() => setShowAddEqModal(true)}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Cadastrar Primeiro Equipamento
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Equipamento</th>
                    <th className="py-3 px-4">Patrimônio / Série</th>
                    <th className="py-3 px-4">Unidade Origem</th>
                    <th className="py-3 px-4">Situação Atual</th>
                    <th className="py-3 px-4">Entrada</th>
                    <th className="py-3 px-4 text-right">Permanência</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {detailEquipments.map((eq) => (
                    <tr
                      key={eq.id}
                      onClick={() => onOpenEquipment(eq.id)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0F4C5C] whitespace-nowrap">
                        {eq.codigo}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{eq.descricao}</div>
                        <div className="text-xs text-slate-500">
                          {eq.tipo_item} · {[eq.marca, eq.modelo].filter(Boolean).join(' ') || eq.categoria}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {eq.patrimonio || '—'}
                        {eq.numero_serie ? ` / ${eq.numero_serie}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{eq.unidade_origem}</td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-900 whitespace-nowrap">
                        {eq.situacao_atual}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateTime(eq.data_entrada)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                        {formatDurationSince(eq.data_entrada)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEquipment(eq.id);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 rounded-md cursor-pointer"
                        >
                          Abrir Ficha
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {showAddEqModal && (
          <EquipmentFormModal
            workbenches={workbenches}
            currentUser={currentUser}
            defaultBancadaId={detailBench.id}
            onClose={() => setShowAddEqModal(false)}
            onSaved={() => {
              loadWorkbenches();
              loadWorkbenchDetail(detailBench.id);
              onWorkbenchesChanged();
            }}
            onOpenExisting={onOpenEquipment}
          />
        )}
      </div>
    );
  }

  // Visual Overview of All Workbenches
  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F4F6F8] overflow-y-auto p-6 space-y-6'
          : 'space-y-6'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Bancadas Técnicas</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Visualize todas as bancadas simultaneamente, assuma turnos e acompanhe os equipamentos vinculados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {isFullscreen ? 'Sair da Tela Cheia' : 'Tela Cheia'}
          </button>

          <button
            type="button"
            onClick={() => setShowAddEqModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 border border-cyan-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Novo Equipamento
          </button>

          {canManageBenches && (
            <button
              type="button"
              onClick={() => {
                setEditingBench(null);
                setBenchNome('');
                setBenchDesc('');
                setBenchStatus('ativa');
                setShowBenchModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Bancada
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}
      {notice && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loading && workbenches.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {workbenches.map((wb) => {
            const isMine = wb.tecnico_atual_id === currentUser.id;
            const inactive = wb.status === 'inativa';
            return (
              <div
                key={wb.id}
                className={`bg-white border rounded-xl flex flex-col justify-between transition-colors ${
                  inactive
                    ? 'border-slate-200 opacity-75'
                    : isMine
                    ? 'border-[#0E7490]'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectWorkbench(wb.id)}
                      className="text-left group cursor-pointer"
                    >
                      <div className="text-xs text-slate-500">
                        {wb.status === 'ativa' ? 'Bancada Ativa' : 'Bancada Desativada'}
                        {isMine && ' · Seu turno atual'}
                      </div>
                      <h2 className="font-display text-lg font-bold text-slate-900 group-hover:text-[#0F4C5C] mt-0.5">
                        {wb.nome}
                      </h2>
                    </button>

                    <div className="flex items-center gap-1">
                      <span className="font-mono text-sm font-bold text-[#0F4C5C] tabular-nums mr-1">
                        {wb.equipamentos_count} {wb.equipamentos_count === 1 ? 'item' : 'itens'}
                      </span>
                      {canManageBenches && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBench(wb);
                              setBenchNome(wb.nome);
                              setBenchDesc(wb.descricao);
                              setBenchStatus(wb.status);
                              setShowBenchModal(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Editar bancada"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(wb)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                            title={wb.status === 'ativa' ? 'Desativar bancada' : 'Ativar bancada'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBench(wb)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                            title="Excluir bancada (somente vazia)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {wb.descricao || 'Sem descrição'}
                  </p>

                  <div className="mt-3 pt-3 border-t border-slate-100 text-xs flex items-center justify-between">
                    <span className="text-slate-500">Técnico responsável:</span>
                    <span className="font-semibold text-slate-900">
                      {wb.tecnico_atual_nome || 'Disponível'}
                    </span>
                  </div>

                  {/* Equipment preview list */}
                  <div className="mt-3 space-y-2">
                    {wb.equipamentos.length === 0 ? (
                      <div className="py-5 text-center rounded-lg bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                        Nenhum equipamento vinculado
                      </div>
                    ) : (
                      wb.equipamentos.slice(0, 4).map((eq) => (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => onOpenEquipment(eq.id)}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-[#ECFEFF]/60 border border-slate-200/80 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#0F4C5C] flex items-center gap-1">
                              <Laptop className="w-3 h-3" />
                              {eq.codigo}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatDateTime(eq.data_entrada)}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-900 truncate mt-0.5">
                            {eq.tipo_item} · {eq.descricao}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between">
                            <span>Patrimônio: {eq.patrimonio || '—'}</span>
                            <span className="font-medium text-slate-700">{eq.situacao_atual}</span>
                          </div>
                        </button>
                      ))
                    )}
                    {wb.equipamentos.length > 4 && (
                      <div className="text-xs text-center text-[#0F4C5C] font-medium">
                        + {wb.equipamentos.length - 4} equipamento(s) nesta bancada
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 rounded-b-xl flex items-center justify-between gap-2">
                  {wb.status === 'ativa' && !isMine ? (
                    <button
                      type="button"
                      onClick={() => handleAssumeBench(wb.id)}
                      className="text-xs font-semibold text-[#0F4C5C] hover:text-[#0E7490] cursor-pointer"
                    >
                      Assumir bancada
                    </button>
                  ) : isMine ? (
                    <button
                      type="button"
                      onClick={() => handleLeaveBench(wb.id)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Encerrar turno
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Indisponível</span>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectWorkbench(wb.id)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer"
                  >
                    Abrir Bancada
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Workbench Modal */}
      {showBenchModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              {editingBench ? `Editar ${editingBench.nome}` : 'Cadastrar Nova Bancada'}
            </h3>
            <form onSubmit={handleSaveBench} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome da bancada *</label>
                <input
                  type="text"
                  required
                  value={benchNome}
                  onChange={(e) => setBenchNome(e.target.value)}
                  placeholder="Ex: Bancada 06"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={benchDesc}
                  onChange={(e) => setBenchDesc(e.target.value)}
                  placeholder="Finalidade, tipos de equipamento ou localização..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={benchStatus}
                  onChange={(e) => setBenchStatus(e.target.value as 'ativa' | 'inativa')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                >
                  <option value="ativa">Ativa</option>
                  <option value="inativa">Desativada</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBenchModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBench}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingBench ? 'Salvando...' : 'Salvar Bancada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Workbench Modal */}
      {confirmDeleteBench && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">Excluir Bancada</h3>
            <p className="text-sm text-slate-600 mt-2">
              Confirma a exclusão da <strong>{confirmDeleteBench.nome}</strong>? Só é possível excluir bancadas
              completamente vazias; históricos anteriores serão preservados.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBench(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBench(confirmDeleteBench)}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Excluir Bancada
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddEqModal && (
        <EquipmentFormModal
          workbenches={workbenches}
          currentUser={currentUser}
          onClose={() => setShowAddEqModal(false)}
          onSaved={() => {
            loadWorkbenches();
            onWorkbenchesChanged();
          }}
          onOpenExisting={onOpenEquipment}
        />
      )}
    </div>
  );
};
