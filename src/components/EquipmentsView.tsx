import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiFetch } from '../api';
import type { Equipment, User, UserDirectoryItem, Workbench } from '../types';
import {
  EQUIPMENT_DESTINATIONS,
  EQUIPMENT_SITUATIONS,
  EQUIPMENT_TYPES,
  formatDateTime,
  formatDurationSince,
} from '../utils/formatters';
import { EquipmentFormModal } from './EquipmentFormModal';

interface EquipmentsViewProps {
  currentUser: User;
  workbenches: Workbench[];
  onOpenEquipment: (equipmentId: number) => void;
  refreshTrigger: number;
  onChanged: () => void;
}

export const EquipmentsView: React.FC<EquipmentsViewProps> = ({
  currentUser,
  workbenches,
  onOpenEquipment,
  refreshTrigger,
  onChanged,
}) => {
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [technicians, setTechnicians] = useState<UserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [statusTab, setStatusTab] = useState<'ativo' | 'liberado' | 'todos'>('ativo');
  const [searchQ, setSearchQ] = useState('');
  const [bancadaFilter, setBancadaFilter] = useState('');
  const [tecnicoFilter, setTecnicoFilter] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [situacaoFilter, setSituacaoFilter] = useState('');
  const [destinoFilter, setDestinoFilter] = useState('');

  const [showNewModal, setShowNewModal] = useState(false);

  useEffect(() => {
    apiFetch<{ users: UserDirectoryItem[] }>('/api/users/directory')
      .then((res) => setTechnicians(res.users))
      .catch(() => {});
  }, []);

  const loadEquipments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusTab !== 'todos') params.set('status_geral', statusTab);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      if (bancadaFilter) params.set('bancada_id', bancadaFilter);
      if (tecnicoFilter) params.set('tecnico_id', tecnicoFilter);
      if (tipoFilter) params.set('tipo_item', tipoFilter);
      if (situacaoFilter) params.set('situacao_atual', situacaoFilter);
      if (destinoFilter) params.set('destino', destinoFilter);

      const res = await apiFetch<{ equipments: Equipment[] }>(
        `/api/equipments?${params.toString()}`
      );
      setEquipments(res.equipments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao listar equipamentos.');
    } finally {
      setLoading(false);
    }
  }, [statusTab, searchQ, bancadaFilter, tecnicoFilter, tipoFilter, situacaoFilter, destinoFilter]);

  useEffect(() => {
    loadEquipments();
  }, [loadEquipments, refreshTrigger]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Equipamentos</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Consulte equipamentos ativos nas bancadas e todo o histórico de itens já liberados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Equipamento
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'ativo' as const, label: 'Nas Bancadas' },
              { id: 'liberado' as const, label: 'Liberados' },
              { id: 'todos' as const, label: 'Todos' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Buscar patrimônio, série, código, descrição, unidade..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <select
            value={bancadaFilter}
            onChange={(e) => setBancadaFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          >
            <option value="">Todas as bancadas</option>
            {workbenches.map((w) => (
              <option key={w.id} value={w.id}>
                {w.nome}
              </option>
            ))}
          </select>

          <select
            value={tecnicoFilter}
            onChange={(e) => setTecnicoFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          >
            <option value="">Todos os técnicos</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome_completo}
              </option>
            ))}
          </select>

          <select
            value={tipoFilter}
            onChange={(e) => setTipoFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          >
            <option value="">Todos os tipos</option>
            {EQUIPMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={situacaoFilter}
            onChange={(e) => setSituacaoFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          >
            <option value="">Todas as situações</option>
            {EQUIPMENT_SITUATIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value="Liberado">Liberado</option>
          </select>

          <select
            value={destinoFilter}
            onChange={(e) => setDestinoFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          >
            <option value="">Todos os destinos</option>
            {EQUIPMENT_DESTINATIONS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Carregando equipamentos...</div>
        ) : equipments.length === 0 ? (
          <div className="py-14 text-center px-4">
            <p className="text-sm font-medium text-slate-700">Nenhum equipamento encontrado com estes filtros.</p>
            <p className="text-xs text-slate-500 mt-1">
              Altere os filtros acima ou cadastre um novo equipamento em uma bancada ativa.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Equipamento</th>
                  <th className="py-3 px-4">Patrimônio / Série</th>
                  <th className="py-3 px-4">Bancada</th>
                  <th className="py-3 px-4">Unidade Origem</th>
                  <th className="py-3 px-4">Situação / Destino</th>
                  <th className="py-3 px-4">Entrada</th>
                  <th className="py-3 px-4 text-right">Permanência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {equipments.map((eq) => (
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
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="font-medium text-slate-900">{eq.bancada_nome || '—'}</div>
                      <div className="text-slate-500">
                        {eq.status_geral === 'ativo' ? 'Ativo na bancada' : 'Histórico anterior'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{eq.unidade_origem}</td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div
                        className={`font-semibold ${
                          eq.status_geral === 'liberado' ? 'text-emerald-700' : 'text-[#0F4C5C]'
                        }`}
                      >
                        {eq.situacao_atual}
                      </div>
                      {eq.destino && <div className="text-slate-600">{eq.destino}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateTime(eq.data_entrada)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                      {formatDurationSince(eq.data_entrada, eq.data_saida)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNewModal && (
        <EquipmentFormModal
          workbenches={workbenches}
          currentUser={currentUser}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            loadEquipments();
            onChanged();
          }}
          onOpenExisting={onOpenEquipment}
        />
      )}
    </div>
  );
};
