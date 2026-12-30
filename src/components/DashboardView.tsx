import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownUp,
  Boxes,
  CheckCircle2,
  Clock,
  Layers,
  Maximize2,
  Minimize2,
  PackageCheck,
  RefreshCw,
  Trash2,
  Truck,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { DashboardData } from '../types';
import { formatDateTime, formatDurationSince } from '../utils/formatters';

interface DashboardViewProps {
  onOpenEquipment: (equipmentId: number) => void;
  onOpenWorkbench: (workbenchId: number) => void;
  onOpenInventory?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onOpenEquipment,
  onOpenWorkbench,
  onOpenInventory,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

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

  const kpis = data
    ? [
        {
          label: 'Total Cadastrados',
          value: data.counts.total_cadastrados || 0,
          icon: Layers,
          accent: 'text-slate-900',
        },
        {
          label: 'Nas Bancadas',
          value: data.counts.nas_bancadas || 0,
          icon: Wrench,
          accent: 'text-[#0F4C5C]',
        },
        {
          label: 'Em Manutenção',
          value: data.counts.em_manutencao || 0,
          icon: Clock,
          accent: 'text-[#0E7490]',
        },
        {
          label: 'Aguardando Conclusão',
          value: data.counts.aguardando_conclusao || 0,
          icon: CheckCircle2,
          accent: 'text-amber-700',
        },
        {
          label: 'Liberados p/ Entrega',
          value: data.counts.liberados_entrega || 0,
          icon: Truck,
          accent: 'text-emerald-700',
        },
        {
          label: 'Entregues na Unidade',
          value: data.counts.entregues_unidade || 0,
          icon: PackageCheck,
          accent: 'text-emerald-700',
        },
        {
          label: 'Enviados p/ Sucata',
          value: data.counts.enviados_sucata || 0,
          icon: Trash2,
          accent: 'text-red-700',
        },
        {
          label: 'Aguardando Troca',
          value: data.counts.aguardando_troca || 0,
          icon: ArrowDownUp,
          accent: 'text-amber-700',
        },
      ]
    : [];

  const maxBench = Math.max(1, ...(data?.charts.byWorkbench.map((b) => b.quantidade) || [1]));
  const maxTech = Math.max(1, ...(data?.charts.byTechnician.map((t) => t.total) || [1]));
  const totalDest = Math.max(
    1,
    (data?.charts.byDestination || []).reduce((acc, d) => acc + d.quantidade, 0)
  );
  const maxPeriod = Math.max(
    1,
    ...(data?.charts.periodRows.flatMap((p) => [p.entradas, p.saidas]) || [1])
  );

  const destColors: Record<string, string> = {
    'Saída para entrega': '#0F4C5C',
    'Entregue na Unidade': '#16A34A',
    Estoque: '#0284C7',
    'Aguardando troca': '#D97706',
    Sucata: '#DC2626',
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F4F6F8] overflow-y-auto p-6 space-y-6'
          : 'space-y-6'
      }
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Dashboard Gerencial</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Visão em tempo real das bancadas, técnicos em atuação e fluxo de equipamentos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {isFullscreen ? 'Sair da Tela Cheia' : 'Modo Tela Cheia'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {loading && !data
          ? Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
            ))
          : kpis.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">{item.label}</span>
                    <Icon className={`w-4 h-4 shrink-0 ${item.accent}`} />
                  </div>
                  <div className={`font-display text-2xl font-bold mt-2 tabular-nums ${item.accent}`}>
                    {item.value}
                  </div>
                </div>
              );
            })}
      </div>

      {/* Inventory Summary Strip */}
      {data?.inventorySummary && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#ECFEFF] flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5 text-[#0F4C5C]" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-slate-900">
                Resumo do Estoque e Inventário
              </div>
              <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                <span>
                  <strong className="text-slate-900">{data.inventorySummary.total_unidades}</strong> unidades em{' '}
                  {data.inventorySummary.total_registros} item(ns)
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[#0F4C5C]">{data.counts.enviados_estoque || 0}</strong> enviados das bancadas
                </span>
                <span aria-hidden="true">·</span>
                <span className={data.inventorySummary.estoque_baixo_count > 0 ? 'text-amber-700 font-medium' : ''}>
                  {data.inventorySummary.estoque_baixo_count} abaixo do mínimo
                </span>
                <span aria-hidden="true">·</span>
                <span>{data.inventorySummary.pendentes_conferencia} pendentes de conferência</span>
              </div>
            </div>
          </div>

          {onOpenInventory && (
            <button
              type="button"
              onClick={onOpenInventory}
              className="px-4 py-2 text-xs font-semibold text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 border border-cyan-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Abrir Estoque
            </button>
          )}
        </div>
      )}

      {/* 4 Charts Grid */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart 1: Equipamentos por bancada */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-bold text-slate-900">Equipamentos Ativos por Bancada</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">Distribuição atual de carga nas bancadas</p>
            <div className="space-y-3">
              {data.charts.byWorkbench.map((b) => {
                const pct = Math.round((b.quantidade / maxBench) * 100);
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => onOpenWorkbench(b.id)}
                        className="font-medium text-slate-800 hover:text-[#0F4C5C] cursor-pointer"
                      >
                        {b.nome} {b.status === 'inativa' ? '(Inativa)' : ''}
                      </button>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">{b.quantidade}</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F4C5C] rounded-full transition-all"
                        style={{ width: `${b.quantidade > 0 ? Math.max(6, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Chart 2: Equipamentos por técnico */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-bold text-slate-900">Equipamentos por Técnico</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">Ativos em bancada vs. liberados por responsável</p>
            {data.charts.byTechnician.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">Sem registros atribuídos ainda.</div>
            ) : (
              <div className="space-y-3">
                {data.charts.byTechnician.slice(0, 6).map((t) => {
                  const pctAtivos = Math.round((t.ativos / maxTech) * 100);
                  const pctLib = Math.round((t.liberados / maxTech) * 100);
                  return (
                    <div key={t.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 truncate max-w-[200px]">{t.nome}</span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          {t.ativos} ativos · {t.liberados} lib.
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                        <div className="h-full bg-[#0E7490]" style={{ width: `${pctAtivos}%` }} />
                        <div className="h-full bg-emerald-600" style={{ width: `${pctLib}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chart 3: Equipamentos por destino */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-bold text-slate-900">Equipamentos por Destino Final</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">Proporção das liberações concluídas</p>
            {data.charts.byDestination.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">Nenhuma liberação registrada ainda.</div>
            ) : (
              <div className="space-y-3">
                {data.charts.byDestination.map((d) => {
                  const pct = Math.round((d.quantidade / totalDest) * 100);
                  const color = destColors[d.destino] || '#0F4C5C';
                  return (
                    <div key={d.destino} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{d.destino}</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {d.quantidade} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(5, pct)}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chart 4: Entradas e saídas por período */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">Entradas e Saídas (14 dias)</h2>
                <p className="text-xs text-slate-500 mt-0.5">Comparativo diário de recebimentos e liberações</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0F4C5C]" /> Entradas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Saídas
                </span>
              </div>
            </div>

            <div className="h-44 flex items-end gap-1.5 pt-4 border-b border-slate-200 pb-2">
              {data.charts.periodRows.map((p) => {
                const hIn = Math.round((p.entradas / maxPeriod) * 120);
                const hOut = Math.round((p.saidas / maxPeriod) * 120);
                return (
                  <div
                    key={p.dia}
                    className="flex-1 flex flex-col items-center justify-end gap-1 group"
                    title={`${p.label}: ${p.entradas} entradas, ${p.saidas} saídas`}
                  >
                    <div className="w-full flex items-end justify-center gap-0.5 h-32">
                      <div
                        className="w-2.5 bg-[#0F4C5C] rounded-t-sm transition-all"
                        style={{ height: `${p.entradas > 0 ? Math.max(6, hIn) : 2}px` }}
                      />
                      <div
                        className="w-2.5 bg-emerald-600 rounded-t-sm transition-all"
                        style={{ height: `${p.saidas > 0 ? Math.max(6, hOut) : 2}px` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums -rotate-45 sm:rotate-0">
                      {p.label.slice(0, 5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Live Workbench Monitoring Table */}
      {data && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Acompanhamento das Bancadas em Tempo Real
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Clique em qualquer equipamento para abrir sua ficha técnica e histórico completo.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Bancada</th>
                  <th className="py-3 px-4">Técnico Trabalhando</th>
                  <th className="py-3 px-4 text-right">Qtd.</th>
                  <th className="py-3 px-4">Equipamentos Vinculados</th>
                  <th className="py-3 px-4">Entrada Mais Antiga</th>
                  <th className="py-3 px-4 text-right">Permanência Máx.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {data.monitoring.map((b) => {
                  const oldest = b.equipamentos[0];
                  return (
                    <tr key={b.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenWorkbench(b.id)}
                          className="font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                        >
                          {b.nome}
                        </button>
                        <div className="text-xs text-slate-500">
                          {b.status === 'ativa' ? 'Ativa' : 'Desativada'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {b.tecnico_nome ? (
                          <div>
                            <div className="font-medium text-slate-900">{b.tecnico_nome}</div>
                            {b.turno_iniciado_em && (
                              <div className="text-xs text-slate-500 font-mono tabular-nums">
                                Desde {formatDateTime(b.turno_iniciado_em)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Disponível para assumir</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {b.equipamentos.length}
                      </td>
                      <td className="py-3 px-4">
                        {b.equipamentos.length === 0 ? (
                          <span className="text-xs text-slate-400">Nenhum equipamento vinculado</span>
                        ) : (
                          <div className="space-y-1.5">
                            {b.equipamentos.map((eq) => (
                              <div key={eq.id} className="flex flex-wrap items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => onOpenEquipment(eq.id)}
                                  className="font-mono font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                                >
                                  {eq.codigo}
                                </button>
                                <span className="text-slate-700 font-medium">{eq.tipo_item}</span>
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-600 truncate max-w-[240px]">{eq.descricao}</span>
                                {eq.patrimonio && (
                                  <>
                                    <span className="text-slate-400">·</span>
                                    <span className="font-mono text-slate-500">Pat. {eq.patrimonio}</span>
                                  </>
                                )}
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-700">{eq.situacao_atual}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums">
                        {oldest ? formatDateTime(oldest.data_entrada) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {oldest ? formatDurationSince(oldest.data_entrada) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
