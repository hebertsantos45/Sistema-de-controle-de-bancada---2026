import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { apiFetch } from '../api';
import type { Equipment, EquipmentEvolution, UserDirectoryItem, Workbench } from '../types';
import {
  EQUIPMENT_DESTINATIONS,
  EQUIPMENT_SITUATIONS,
  EQUIPMENT_TYPES,
  formatDateTime,
} from '../utils/formatters';

interface ReportsViewProps {
  workbenches: Workbench[];
  onOpenEquipment: (equipmentId: number) => void;
}

const REPORT_TYPES = [
  { id: 'recebidos', label: '1. Equipamentos recebidos' },
  { id: 'em_manutencao', label: '2. Equipamentos em manutenção' },
  { id: 'liberados', label: '3. Equipamentos liberados' },
  { id: 'sucata', label: '4. Equipamentos enviados para sucata' },
  { id: 'entregues_unidade', label: '5. Equipamentos entregues nas unidades' },
  { id: 'aguardando_troca', label: '6. Equipamentos aguardando troca' },
  { id: 'por_tecnico', label: '7. Equipamentos por técnico' },
  { id: 'historico_equipamento', label: '8. Histórico completo de um equipamento' },
  { id: 'tempo_medio', label: '9. Tempo médio de permanência nas bancadas' },
  { id: 'reparados_periodo', label: '10. Quantidade de equipamentos reparados por período' },
  { id: 'estoque', label: '11. Equipamentos enviados para estoque' },
];

interface ReportSummary {
  total: number;
  avgPermanenceHours: number;
  techBreakdown: Array<{ tecnico: string; ativos: number; liberados: number; total: number }>;
  evolutions: EquipmentEvolution[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  workbenches,
  onOpenEquipment,
}) => {
  const [reportType, setReportType] = useState('recebidos');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [tecnicoId, setTecnicoId] = useState('');
  const [bancadaId, setBancadaId] = useState('');
  const [tipoItem, setTipoItem] = useState('');
  const [unidadeOrigem, setUnidadeOrigem] = useState('');
  const [patrimonio, setPatrimonio] = useState('');
  const [destino, setDestino] = useState('');
  const [situacao, setSituacao] = useState('');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('');

  const [technicians, setTechnicians] = useState<UserDirectoryItem[]>([]);
  const [allEquipments, setAllEquipments] = useState<Equipment[]>([]);
  const [rows, setRows] = useState<Equipment[]>([]);
  const [summary, setSummary] = useState<ReportSummary>({
    total: 0,
    avgPermanenceHours: 0,
    techBreakdown: [],
    evolutions: [],
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ users: UserDirectoryItem[] }>('/api/users/directory')
      .then((res) => setTechnicians(res.users))
      .catch(() => {});
    apiFetch<{ equipments: Equipment[] }>('/api/equipments')
      .then((res) => setAllEquipments(res.equipments))
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('reportType', reportType);
      if (dataInicio) params.set('data_inicio', dataInicio);
      if (dataFim) params.set('data_fim', dataFim);
      if (tecnicoId) params.set('tecnico_id', tecnicoId);
      if (bancadaId) params.set('bancada_id', bancadaId);
      if (tipoItem) params.set('tipo_item', tipoItem);
      if (unidadeOrigem.trim()) params.set('unidade_origem', unidadeOrigem.trim());
      if (patrimonio.trim()) params.set('patrimonio', patrimonio.trim());
      if (destino) params.set('destino', destino);
      if (situacao) params.set('situacao_atual', situacao);
      if (reportType === 'historico_equipamento' && selectedEquipmentId) {
        params.set('equipment_id', selectedEquipmentId);
      }

      const data = await apiFetch<{ rows: Equipment[]; summary: ReportSummary }>(
        `/api/reports?${params.toString()}`
      );
      setRows(data.rows);
      setSummary(data.summary);
    } finally {
      setLoading(false);
    }
  }, [
    reportType,
    dataInicio,
    dataFim,
    tecnicoId,
    bancadaId,
    tipoItem,
    unidadeOrigem,
    patrimonio,
    destino,
    situacao,
    selectedEquipmentId,
  ]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const currentReportLabel =
    REPORT_TYPES.find((r) => r.id === reportType)?.label || 'Relatório';

  function handleExportPDF() {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text(`BancadaTech — ${currentReportLabel}`, 14, 15);
    doc.setFontSize(9);
    doc.text(
      `Gerado em ${formatDateTime(new Date().toISOString())} | Total: ${summary.total} | Tempo médio de permanência: ${summary.avgPermanenceHours}h`,
      14,
      22
    );

    if (reportType === 'historico_equipamento' && summary.evolutions.length > 0) {
      autoTable(doc, {
        startY: 28,
        head: [['Data/Hora', 'Técnico', 'Tipo', 'Bancada', 'Situação', 'Serviço / Realizado']],
        body: summary.evolutions.map((ev) => [
          formatDateTime(ev.created_at),
          ev.tecnico_nome,
          ev.tipo_registro,
          ev.bancada_nome || '—',
          ev.situacao_atual,
          `${ev.descricao_servico}${ev.o_que_foi_realizado ? ` — ${ev.o_que_foi_realizado}` : ''}`,
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [15, 76, 92] },
      });
    } else {
      autoTable(doc, {
        startY: 28,
        head: [
          [
            'Código',
            'Tipo',
            'Descrição',
            'Patrimônio',
            'Unidade',
            'Bancada',
            'Técnico',
            'Entrada',
            'Saída',
            'Situação / Destino',
            'Permanência',
          ],
        ],
        body: rows.map((r) => [
          r.codigo,
          r.tipo_item,
          r.descricao,
          r.patrimonio || '—',
          r.unidade_origem,
          r.bancada_nome || '—',
          r.tecnico_liberacao_nome || r.tecnico_atual_nome || r.tecnico_cadastro_nome || '—',
          formatDateTime(r.data_entrada),
          formatDateTime(r.data_saida),
          r.destino ? `${r.situacao_atual} (${r.destino})` : r.situacao_atual,
          `${r.permanencia_horas ?? 0}h`,
        ]),
        styles: { fontSize: 7.5 },
        headStyles: { fillColor: [15, 76, 92] },
      });
    }

    doc.save(`relatorio-${reportType}.pdf`);
  }

  function handleExportExcel() {
    const wb = XLSX.utils.book_new();
    const sheetData = rows.map((r) => ({
      Codigo: r.codigo,
      Tipo: r.tipo_item,
      Categoria: r.categoria,
      Descricao: r.descricao,
      Marca: r.marca,
      Modelo: r.modelo,
      Patrimonio: r.patrimonio,
      NumeroSerie: r.numero_serie,
      UnidadeOrigem: r.unidade_origem,
      Bancada: r.bancada_nome || '',
      TecnicoCadastro: r.tecnico_cadastro_nome || '',
      TecnicoAtual: r.tecnico_atual_nome || '',
      TecnicoLiberacao: r.tecnico_liberacao_nome || '',
      DataEntrada: formatDateTime(r.data_entrada),
      DataSaida: formatDateTime(r.data_saida),
      SituacaoAtual: r.situacao_atual,
      Destino: r.destino || '',
      PermanenciaHoras: r.permanencia_horas ?? 0,
    }));

    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio');

    if (reportType === 'historico_equipamento' && summary.evolutions.length > 0) {
      const wsEvo = XLSX.utils.json_to_sheet(
        summary.evolutions.map((ev) => ({
          DataHora: formatDateTime(ev.created_at),
          Tecnico: ev.tecnico_nome,
          Tipo: ev.tipo_registro,
          Bancada: ev.bancada_nome,
          Situacao: ev.situacao_atual,
          DescricaoServico: ev.descricao_servico,
          Realizado: ev.o_que_foi_realizado,
          Pendente: ev.o_que_falta_fazer,
          Observacoes: ev.observacoes,
        }))
      );
      XLSX.utils.book_append_sheet(wb, wsEvo, 'Historico_Equipamento');
    }

    XLSX.writeFile(wb, `relatorio-${reportType}.xlsx`);
  }

  return (
    <div className="space-y-6 print-container">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Relatórios e Indicadores</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Gere relatórios operacionais com filtros avançados e exporte em PDF, Excel ou Impressão.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Exportar Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      {/* Report Selector + 9 Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Tipo de Relatório</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          {reportType === 'historico_equipamento' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Selecionar Equipamento</label>
              <select
                value={selectedEquipmentId}
                onChange={(e) => setSelectedEquipmentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Escolha um equipamento...</option>
                {allEquipments.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.codigo} — {eq.descricao} {eq.patrimonio ? `(Pat. ${eq.patrimonio})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Data inicial</label>
            <input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Data final</label>
            <input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Técnico</label>
            <select
              value={tecnicoId}
              onChange={(e) => setTecnicoId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Todos</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome_completo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Bancada</label>
            <select
              value={bancadaId}
              onChange={(e) => setBancadaId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Todas</option>
              {workbenches.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Tipo de equipamento</label>
            <select
              value={tipoItem}
              onChange={(e) => setTipoItem(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Todos</option>
              {EQUIPMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Unidade de origem</label>
            <input
              type="text"
              value={unidadeOrigem}
              onChange={(e) => setUnidadeOrigem(e.target.value)}
              placeholder="Filtrar unidade..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Patrimônio</label>
            <input
              type="text"
              value={patrimonio}
              onChange={(e) => setPatrimonio(e.target.value)}
              placeholder="Nº patrimônio..."
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Destino</label>
            <select
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Todos</option>
              {EQUIPMENT_DESTINATIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Situação</label>
            <select
              value={situacao}
              onChange={(e) => setSituacao(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Todas</option>
              {EQUIPMENT_SITUATIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value="Liberado">Liberado</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setDataInicio('');
                setDataFim('');
                setTecnicoId('');
                setBancadaId('');
                setTipoItem('');
                setUnidadeOrigem('');
                setPatrimonio('');
                setDestino('');
                setSituacao('');
                setSelectedEquipmentId('');
              }}
              className="w-full px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Relatório Selecionado</span>
          <div className="font-display text-sm font-bold text-slate-900 mt-1">{currentReportLabel}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Registros Encontrados</span>
          <div className="font-display text-2xl font-bold text-[#0F4C5C] mt-1 tabular-nums">
            {summary.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">Tempo Médio de Permanência</span>
          <div className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.avgPermanenceHours}h
          </div>
        </div>
      </div>

      {/* Special Breakdown for Technician Report */}
      {reportType === 'por_tecnico' && summary.techBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="font-display text-sm font-bold text-slate-900">Consolidado por Técnico</h3>
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-4">Técnico</th>
                <th className="py-2.5 px-4 text-right">Ativos em Bancada</th>
                <th className="py-2.5 px-4 text-right">Liberados</th>
                <th className="py-2.5 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summary.techBreakdown.map((t) => (
                <tr key={t.tecnico}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{t.tecnico}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{t.ativos}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{t.liberados}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">{t.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Equipment History Timeline when reportType === 'historico_equipamento' */}
      {reportType === 'historico_equipamento' && selectedEquipmentId && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Histórico Detalhado do Equipamento ({summary.evolutions.length} eventos)
            </h3>
          </div>
          <div className="divide-y divide-slate-200">
            {summary.evolutions.map((ev) => (
              <div key={ev.id} className="p-4 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {ev.tecnico_nome} · {ev.tipo_registro}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {formatDateTime(ev.created_at)}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900">{ev.descricao_servico}</div>
                {ev.o_que_foi_realizado && <div className="text-slate-700">Realizado: {ev.o_que_foi_realizado}</div>}
                {ev.o_que_falta_fazer && <div className="text-amber-800">Pendente: {ev.o_que_falta_fazer}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Report Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Processando relatório...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Nenhum registro encontrado para os filtros informados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Tipo / Descrição</th>
                  <th className="py-3 px-4">Patrimônio</th>
                  <th className="py-3 px-4">Unidade</th>
                  <th className="py-3 px-4">Bancada</th>
                  <th className="py-3 px-4">Técnico</th>
                  <th className="py-3 px-4">Entrada</th>
                  <th className="py-3 px-4">Saída</th>
                  <th className="py-3 px-4">Situação / Destino</th>
                  <th className="py-3 px-4 text-right">Perm.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onOpenEquipment(r.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#0F4C5C] whitespace-nowrap">
                      {r.codigo}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{r.descricao}</div>
                      <div className="text-slate-500">{r.tipo_item}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {r.patrimonio || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{r.unidade_origem}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{r.bancada_nome || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {r.tecnico_liberacao_nome || r.tecnico_atual_nome || r.tecnico_cadastro_nome || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateTime(r.data_entrada)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateTime(r.data_saida)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{r.situacao_atual}</span>
                      {r.destino && <div className="text-slate-500">{r.destino}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {r.permanencia_horas ?? 0}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
