import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardEdit,
  Clock,
  FileWarning,
  History,
  LogOut,
  PlusCircle,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  Equipment,
  EquipmentDestination,
  EquipmentEvolution,
  User,
  Workbench,
} from '../types';
import {
  EQUIPMENT_DESTINATIONS,
  EQUIPMENT_SITUATIONS,
  INVENTORY_CONDITIONS,
  formatDateTime,
  formatDurationSince,
} from '../utils/formatters';
import { EquipmentFormModal } from './EquipmentFormModal';

interface EquipmentDetailModalProps {
  equipmentId: number;
  currentUser: User;
  workbenches: Workbench[];
  onClose: () => void;
  onUpdated: () => void;
  onOpenInventory?: () => void;
}

export const EquipmentDetailModal: React.FC<EquipmentDetailModalProps> = ({
  equipmentId,
  currentUser,
  workbenches,
  onClose,
  onUpdated,
  onOpenInventory,
}) => {
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [evolutions, setEvolutions] = useState<EquipmentEvolution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Evolution form state
  const [showEvoForm, setShowEvoForm] = useState(false);
  const [auditTargetId, setAuditTargetId] = useState<number | null>(null);
  const [descricaoServico, setDescricaoServico] = useState('');
  const [situacaoAtual, setSituacaoAtual] = useState<string>('Em manutenção');
  const [oQueFoiRealizado, setOQueFoiRealizado] = useState('');
  const [oQueFaltaFazer, setOQueFaltaFazer] = useState('');
  const [observacoesEvo, setObservacoesEvo] = useState('');
  const [submittingEvo, setSubmittingEvo] = useState(false);

  // Release modal state
  const [showReleaseBox, setShowReleaseBox] = useState(false);
  const [selectedDestino, setSelectedDestino] = useState<EquipmentDestination | ''>('');
  const [observacaoLiberacao, setObservacaoLiberacao] = useState('');
  const [localizacaoEstoque, setLocalizacaoEstoque] = useState('Almoxarifado TI');
  const [condicaoEstoque, setCondicaoEstoque] = useState<string>('Revisado / Reparado');
  const [stockCreatedCode, setStockCreatedCode] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);

  // Transfer modal state
  const [showTransferBox, setShowTransferBox] = useState(false);
  const [targetBancadaId, setTargetBancadaId] = useState('');
  const [motivoTransferencia, setMotivoTransferencia] = useState('');
  const [transferring, setTransferring] = useState(false);

  // Edit metadata modal
  const [showEditModal, setShowEditModal] = useState(false);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ equipment: Equipment; evolutions: EquipmentEvolution[] }>(
        `/api/equipments/${equipmentId}`
      );
      setEquipment(data.equipment);
      setEvolutions(data.evolutions);
      if (data.equipment.status_geral === 'ativo') {
        setSituacaoAtual(data.equipment.situacao_atual);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar ficha do equipamento.');
    } finally {
      setLoading(false);
    }
  }, [equipmentId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  async function handleSaveEvolution(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmittingEvo(true);
    try {
      await apiFetch(`/api/equipments/${equipmentId}/evolutions`, {
        method: 'POST',
        body: JSON.stringify({
          tipo_registro: auditTargetId ? 'auditoria' : 'evolucao',
          referencia_evolucao_id: auditTargetId,
          descricao_servico: descricaoServico,
          situacao_atual: situacaoAtual,
          o_que_foi_realizado: oQueFoiRealizado,
          o_que_falta_fazer: oQueFaltaFazer,
          observacoes: observacoesEvo,
        }),
      });
      setDescricaoServico('');
      setOQueFoiRealizado('');
      setOQueFaltaFazer('');
      setObservacoesEvo('');
      setShowEvoForm(false);
      setAuditTargetId(null);
      await loadDetails();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar evolução.');
    } finally {
      setSubmittingEvo(false);
    }
  }

  async function handleConfirmRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDestino) {
      setError('Selecione obrigatoriamente um destino para liberar o equipamento.');
      return;
    }
    setError('');
    setStockCreatedCode(null);
    setReleasing(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        inventoryCodigo?: string | null;
      }>(`/api/equipments/${equipmentId}/release`, {
        method: 'POST',
        body: JSON.stringify({
          destino: selectedDestino,
          observacao_liberacao: observacaoLiberacao,
          ...(selectedDestino === 'Estoque'
            ? {
                localizacao_estoque: localizacaoEstoque,
                condicao_estoque: condicaoEstoque,
              }
            : {}),
        }),
      });
      if (res.inventoryCodigo) {
        setStockCreatedCode(res.inventoryCodigo);
      }
      setShowReleaseBox(false);
      await loadDetails();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao liberar equipamento.');
    } finally {
      setReleasing(false);
    }
  }

  async function handleConfirmTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!targetBancadaId) {
      setError('Selecione a bancada de destino.');
      return;
    }
    setError('');
    setTransferring(true);
    try {
      await apiFetch(`/api/equipments/${equipmentId}/transfer`, {
        method: 'POST',
        body: JSON.stringify({
          bancada_id: Number(targetBancadaId),
          motivo: motivoTransferencia,
        }),
      });
      setShowTransferBox(false);
      setMotivoTransferencia('');
      await loadDetails();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao transferir equipamento.');
    } finally {
      setTransferring(false);
    }
  }

  const otherActiveBenches = workbenches.filter(
    (w) => w.status === 'ativa' && w.id !== equipment?.bancada_id
  );

  function getRegistroLabel(tipo: EquipmentEvolution['tipo_registro']) {
    switch (tipo) {
      case 'entrada':
        return 'Entrada na Bancada';
      case 'evolucao':
        return 'Evolução Técnica';
      case 'auditoria':
        return 'Auditoria / Correção';
      case 'transferencia':
        return 'Transferência';
      case 'liberacao':
        return 'Liberação Final';
      default:
        return tipo;
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl shadow-2xl my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div>
            {equipment ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-[#0F4C5C]">{equipment.codigo}</span>
                  <span aria-hidden="true">·</span>
                  <span>{equipment.tipo_item}</span>
                  <span aria-hidden="true">·</span>
                  <span>{equipment.categoria}</span>
                  {equipment.patrimonio && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-700">Patrimônio: {equipment.patrimonio}</span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                  {equipment.descricao}
                </h2>
              </>
            ) : (
              <h2 className="font-display text-lg font-bold text-slate-900">Ficha do Equipamento</h2>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Fechar ficha"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
              {error}
            </div>
          )}

          {stockCreatedCode && (
            <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800 flex flex-wrap items-center justify-between gap-2">
              <span>
                Equipamento enviado para o estoque com o código{' '}
                <strong className="font-mono">{stockCreatedCode}</strong>.
              </span>
              {onOpenInventory && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInventory();
                  }}
                  className="text-xs font-semibold underline text-emerald-900 cursor-pointer"
                >
                  Abrir Estoque
                </button>
              )}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Carregando histórico e detalhes...</div>
          ) : equipment ? (
            <>
              {/* Action toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-medium text-slate-700">
                    Localização:{' '}
                    <strong className="text-slate-900">
                      {equipment.status_geral === 'ativo'
                        ? equipment.bancada_nome || 'Bancada'
                        : `Liberado (${equipment.bancada_ultima_nome})`}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">|</span>
                  <span className="font-medium text-slate-700">
                    Situação:{' '}
                    <strong className={equipment.status_geral === 'liberado' ? 'text-emerald-700' : 'text-[#0F4C5C]'}>
                      {equipment.situacao_atual}
                    </strong>
                  </span>
                  {equipment.destino && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">|</span>
                      <span className="font-medium text-slate-700">
                        Destino: <strong className="text-slate-900">{equipment.destino}</strong>
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <ClipboardEdit className="w-3.5 h-3.5" />
                    Editar Cadastro
                  </button>

                  {equipment.status_geral === 'ativo' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowTransferBox((v) => !v);
                          setShowReleaseBox(false);
                        }}
                        disabled={otherActiveBenches.length === 0}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        Trocar Bancada
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAuditTargetId(null);
                          setShowEvoForm(true);
                          setShowReleaseBox(false);
                          setShowTransferBox(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 border border-cyan-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        Registrar Evolução
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowReleaseBox(true);
                          setShowEvoForm(false);
                          setShowTransferBox(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Liberar Equipamento
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Mandatory Release Panel */}
              {showReleaseBox && equipment.status_geral === 'ativo' && (
                <form
                  onSubmit={handleConfirmRelease}
                  className="p-5 rounded-xl border border-[#0E7490] bg-[#ECFEFF]/50 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Liberação Obrigatória com Destino
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Escolha o destino final deste equipamento. Ao confirmar, ele será retirado da{' '}
                        {equipment.bancada_nome} e todo o histórico será preservado.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowReleaseBox(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {EQUIPMENT_DESTINATIONS.map((dest) => {
                      const active = selectedDestino === dest.value;
                      return (
                        <label
                          key={dest.value}
                          className={`p-3.5 rounded-lg border cursor-pointer transition-colors flex items-start gap-3 ${
                            active
                              ? 'border-[#0F4C5C] bg-white ring-2 ring-[#0E7490]/25'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="destino"
                            value={dest.value}
                            checked={active}
                            onChange={() => setSelectedDestino(dest.value)}
                            className="mt-1 text-[#0F4C5C] focus:ring-[#0E7490]"
                          />
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{dest.label}</div>
                            <div className="text-xs text-slate-600 mt-0.5">{dest.desc}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {selectedDestino === 'Estoque' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg border border-cyan-200 bg-white">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Localização no Estoque *
                        </label>
                        <input
                          type="text"
                          required
                          value={localizacaoEstoque}
                          onChange={(e) => setLocalizacaoEstoque(e.target.value)}
                          placeholder="Ex: Almoxarifado TI - Prateleira B1"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Condição ao entrar no Estoque *
                        </label>
                        <select
                          value={condicaoEstoque}
                          onChange={(e) => setCondicaoEstoque(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                        >
                          {INVENTORY_CONDITIONS.map((cond) => (
                            <option key={cond} value={cond}>
                              {cond}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Observação final da liberação (opcional)
                    </label>
                    <input
                      type="text"
                      value={observacaoLiberacao}
                      onChange={(e) => setObservacaoLiberacao(e.target.value)}
                      placeholder="Ex: Retirado pelo servidor João da unidade de origem / Guardado na prateleira..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={releasing || !selectedDestino}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {releasing ? 'Liberando...' : 'Confirmar Liberação e Retirar da Bancada'}
                    </button>
                  </div>
                </form>
              )}

              {/* Transfer Workbench Panel */}
              {showTransferBox && equipment.status_geral === 'ativo' && (
                <form
                  onSubmit={handleConfirmTransfer}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Transferir Equipamento para Outra Bancada
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowTransferBox(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Nova Bancada *</label>
                      <select
                        required
                        value={targetBancadaId}
                        onChange={(e) => setTargetBancadaId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                      >
                        <option value="">Selecione...</option>
                        {otherActiveBenches.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.nome} ({w.equipamentos_count} itens)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Motivo da transferência</label>
                      <input
                        type="text"
                        value={motivoTransferencia}
                        onChange={(e) => setMotivoTransferencia(e.target.value)}
                        placeholder="Ex: Encaminhado para bancada de testes avançados"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={transferring}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {transferring ? 'Transferindo...' : 'Confirmar Transferência'}
                    </button>
                  </div>
                </form>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Marca / Modelo</span>
                  <span className="font-medium text-slate-900 mt-0.5 block">
                    {[equipment.marca, equipment.modelo].filter(Boolean).join(' · ') || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Patrimônio / Série</span>
                  <span className="font-mono font-medium text-slate-900 mt-0.5 block">
                    {equipment.patrimonio || '—'} / {equipment.numero_serie || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Unidade de Origem</span>
                  <span className="font-medium text-slate-900 mt-0.5 block">{equipment.unidade_origem}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Tempo de Permanência</span>
                  <span className="font-mono font-medium text-slate-900 mt-0.5 inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {formatDurationSince(equipment.data_entrada, equipment.data_saida)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Data de Entrada</span>
                  <span className="font-mono text-slate-900 mt-0.5 block tabular-nums">
                    {formatDateTime(equipment.data_entrada)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Cadastrado por</span>
                  <span className="font-medium text-slate-900 mt-0.5 block">
                    {equipment.tecnico_cadastro_nome || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Data de Saída</span>
                  <span className="font-mono text-slate-900 mt-0.5 block tabular-nums">
                    {formatDateTime(equipment.data_saida)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Técnico da Liberação</span>
                  <span className="font-medium text-slate-900 mt-0.5 block">
                    {equipment.tecnico_liberacao_nome || '—'}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200">
                  <span className="text-slate-500 block">Problema Apresentado</span>
                  <p className="text-slate-900 text-sm mt-0.5">{equipment.problema_apresentado}</p>
                  {equipment.observacoes && (
                    <p className="text-slate-600 text-xs mt-1">Obs.: {equipment.observacoes}</p>
                  )}
                </div>
              </div>

              {/* Register Evolution / Audit Form */}
              {showEvoForm && (
                <form
                  onSubmit={handleSaveEvolution}
                  className="p-5 rounded-xl border border-slate-300 bg-white space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {auditTargetId
                          ? `Registrar Auditoria / Correção (Ref. Registro #${auditTargetId})`
                          : 'Registrar Nova Evolução de Serviço'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Responsável: <strong className="text-slate-700">{currentUser.nome_completo}</strong> · Data e
                        hora gravadas automaticamente.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowEvoForm(false);
                        setAuditTargetId(null);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Descrição resumida do serviço executado *
                      </label>
                      <input
                        type="text"
                        required
                        value={descricaoServico}
                        onChange={(e) => setDescricaoServico(e.target.value)}
                        placeholder="Ex: Formatação e instalação de drivers / Substituição de fonte"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                      />
                    </div>

                    {equipment.status_geral === 'ativo' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Situação atual *</label>
                        <select
                          value={situacaoAtual}
                          onChange={(e) => setSituacaoAtual(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                        >
                          {EQUIPMENT_SITUATIONS.map((sit) => (
                            <option key={sit} value={sit}>
                              {sit}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">O que foi realizado *</label>
                      <textarea
                        required
                        rows={3}
                        value={oQueFoiRealizado}
                        onChange={(e) => setOQueFoiRealizado(e.target.value)}
                        placeholder="Detalhe os testes, peças trocadas ou configurações aplicadas..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        O que ainda precisa ser feito
                      </label>
                      <textarea
                        rows={3}
                        value={oQueFaltaFazer}
                        onChange={(e) => setOQueFaltaFazer(e.target.value)}
                        placeholder="Orientações para o próximo técnico ou próximas etapas..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                    <input
                      type="text"
                      value={observacoesEvo}
                      onChange={(e) => setObservacoesEvo(e.target.value)}
                      placeholder="Anotações adicionais para auditoria ou próximo turno..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={submittingEvo}
                      className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {submittingEvo ? 'Registrando...' : 'Gravar no Histórico'}
                    </button>
                  </div>
                </form>
              )}

              {/* Timeline */}
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#0F4C5C]" />
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Linha do Tempo e Histórico Técnico ({evolutions.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">
                    Registros imutáveis · Correções geram apontamento de auditoria
                  </span>
                </div>

                <div className="space-y-4">
                  {evolutions.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900">{ev.tecnico_nome}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {formatDateTime(ev.created_at)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-[#0F4C5C] font-medium">{getRegistroLabel(ev.tipo_registro)}</span>
                          {ev.bancada_nome && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-600">{ev.bancada_nome}</span>
                            </>
                          )}
                          {ev.referencia_evolucao_id && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-amber-700 font-medium">
                                Ref. Registro #{ev.referencia_evolucao_id}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-medium text-slate-700">
                            Situação: {ev.situacao_atual}
                          </span>
                          {ev.tipo_registro !== 'auditoria' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAuditTargetId(ev.id);
                                setDescricaoServico(`Auditoria/Correção sobre registro #${ev.id}: `);
                                setShowEvoForm(true);
                                setShowReleaseBox(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#0F4C5C] cursor-pointer"
                              title="Gerar registro de auditoria/correção sem apagar o original"
                            >
                              <FileWarning className="w-3.5 h-3.5" />
                              Auditoria
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 space-y-1.5 text-sm">
                        <div className="font-medium text-slate-900 flex items-center gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{ev.descricao_servico}</span>
                        </div>
                        {ev.o_que_foi_realizado && (
                          <p className="text-slate-700 text-xs leading-relaxed">
                            <strong className="text-slate-800">Realizado:</strong> {ev.o_que_foi_realizado}
                          </p>
                        )}
                        {ev.o_que_falta_fazer && (
                          <p className="text-amber-800 text-xs leading-relaxed">
                            <strong>Pendente:</strong> {ev.o_que_falta_fazer}
                          </p>
                        )}
                        {ev.observacoes && (
                          <p className="text-slate-500 text-xs">
                            <strong>Obs.:</strong> {ev.observacoes}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {showEditModal && equipment && (
        <EquipmentFormModal
          workbenches={workbenches}
          currentUser={currentUser}
          editingEquipment={equipment}
          onClose={() => setShowEditModal(false)}
          onSaved={() => {
            loadDetails();
            onUpdated();
          }}
        />
      )}
    </div>
  );
};
