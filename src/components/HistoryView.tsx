import React, { useCallback, useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import { apiFetch } from '../api';
import type { EquipmentEvolution, UserDirectoryItem } from '../types';
import { formatDateTime } from '../utils/formatters';

interface HistoryViewProps {
  onOpenEquipment: (equipmentId: number) => void;
  refreshTrigger: number;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  onOpenEquipment,
  refreshTrigger,
}) => {
  const [evolutions, setEvolutions] = useState<EquipmentEvolution[]>([]);
  const [technicians, setTechnicians] = useState<UserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [tecnicoId, setTecnicoId] = useState('');

  useEffect(() => {
    apiFetch<{ users: UserDirectoryItem[] }>('/api/users/directory')
      .then((res) => setTechnicians(res.users))
      .catch(() => {});
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (tipo) params.set('tipo_registro', tipo);
      if (tecnicoId) params.set('tecnico_id', tecnicoId);

      const res = await apiFetch<{ evolutions: EquipmentEvolution[] }>(
        `/api/evolutions?${params.toString()}`
      );
      setEvolutions(res.evolutions);
    } finally {
      setLoading(false);
    }
  }, [q, tipo, tecnicoId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshTrigger]);

  function getTipoLabel(t: string) {
    switch (t) {
      case 'entrada':
        return 'Entrada';
      case 'evolucao':
        return 'Evolução';
      case 'auditoria':
        return 'Auditoria';
      case 'transferencia':
        return 'Transferência';
      case 'liberacao':
        return 'Liberação';
      default:
        return t;
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Histórico Geral de Atividades</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Registro cronológico imutável de entradas, evoluções técnicas, transferências, auditorias e liberações.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Pesquisar código, patrimônio, técnico ou serviço..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
          />
        </div>

        <select
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
        >
          <option value="">Todos os tipos de registro</option>
          <option value="entrada">Entrada na Bancada</option>
          <option value="evolucao">Evolução Técnica</option>
          <option value="transferencia">Transferência</option>
          <option value="auditoria">Auditoria / Correção</option>
          <option value="liberacao">Liberação Final</option>
        </select>

        <select
          value={tecnicoId}
          onChange={(e) => setTecnicoId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
        >
          <option value="">Todos os técnicos</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome_completo}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Carregando linha do tempo...</div>
        ) : evolutions.length === 0 ? (
          <div className="py-14 text-center">
            <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-600">Nenhum registro encontrado.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {evolutions.map((ev) => (
              <div key={ev.id} className="p-4 hover:bg-slate-50 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEquipment(ev.equipment_id)}
                      className="font-mono font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                    >
                      {ev.equipamento_codigo}
                    </button>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-900">
                      {ev.equipamento_tipo} — {ev.equipamento_descricao}
                    </span>
                    {ev.equipamento_patrimonio && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600">Pat. {ev.equipamento_patrimonio}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-slate-500">
                    <span className="font-medium text-slate-800">{getTipoLabel(ev.tipo_registro)}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(ev.created_at)}</span>
                  </div>
                </div>

                <div className="mt-2 text-sm text-slate-900 font-medium">{ev.descricao_servico}</div>
                {ev.o_que_foi_realizado && (
                  <p className="text-xs text-slate-700 mt-1">
                    <strong>Realizado:</strong> {ev.o_que_foi_realizado}
                  </p>
                )}
                {ev.o_que_falta_fazer && (
                  <p className="text-xs text-amber-800 mt-0.5">
                    <strong>Pendente:</strong> {ev.o_que_falta_fazer}
                  </p>
                )}

                <div className="mt-2 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                  <span>Técnico: <strong className="text-slate-700">{ev.tecnico_nome}</strong></span>
                  {ev.bancada_nome && (
                    <>
                      <span>·</span>
                      <span>Bancada: {ev.bancada_nome}</span>
                    </>
                  )}
                  <span>·</span>
                  <span>Situação: {ev.situacao_atual}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
