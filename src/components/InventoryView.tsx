import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Package,
  Plus,
  Printer,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { apiFetch } from '../api';
import type {
  InventoryCondition,
  InventoryItem,
  InventoryMovement,
  InventoryStatus,
  InventorySummary,
  User,
} from '../types';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  INVENTORY_STATUSES,
  INVENTORY_TYPES,
  formatDateTime,
  getInventoryMovementLabel,
  getInventoryStatusLabel,
  isAuditPending,
} from '../utils/formatters';

interface InventoryViewProps {
  currentUser: User;
  refreshTrigger: number;
  onChanged: () => void;
  onOpenEquipment: (equipmentId: number) => void;
}

const DEFAULT_SUMMARY: InventorySummary = {
  total_registros: 0,
  total_unidades: 0,
  disponiveis_unidades: 0,
  estoque_baixo_count: 0,
  vindos_bancada: 0,
  pendentes_conferencia: 0,
};

export const InventoryView: React.FC<InventoryViewProps> = ({
  currentUser,
  refreshTrigger,
  onChanged,
  onOpenEquipment,
}) => {
  const canDelete = currentUser.perfil === 'Administrador' || currentUser.perfil === 'Gerente';

  const [activeSubTab, setActiveSubTab] = useState<'itens' | 'movimentacoes'>('itens');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [summary, setSummary] = useState<InventorySummary>(DEFAULT_SUMMARY);
  const [localizacoes, setLocalizacoes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState('');
  const [origemFilter, setOrigemFilter] = useState('');
  const [condicaoFilter, setCondicaoFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [localizacaoFilter, setLocalizacaoFilter] = useState('');
  const [estoqueBaixoOnly, setEstoqueBaixoOnly] = useState(false);
  const [conferenciaFilter, setConferenciaFilter] = useState('');

  // Movements tab state
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [movSearchQ, setMovSearchQ] = useState('');
  const [movTipoFilter, setMovTipoFilter] = useState('');
  const [loadingMovs, setLoadingMovs] = useState(false);

  // Modals
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [movementItem, setMovementItem] = useState<InventoryItem | null>(null);
  const [auditItem, setAuditItem] = useState<InventoryItem | null>(null);
  const [detailItemId, setDetailItemId] = useState<number | null>(null);
  const [detailItem, setDetailItem] = useState<InventoryItem | null>(null);
  const [detailMovements, setDetailMovements] = useState<InventoryMovement[]>([]);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<InventoryItem | null>(null);

  // Item form fields
  const [fNome, setFNome] = useState('');
  const [fTipo, setFTipo] = useState('Mouse');
  const [fCategoria, setFCategoria] = useState('Periféricos');
  const [fMarca, setFMarca] = useState('');
  const [fModelo, setFModelo] = useState('');
  const [fPatrimonio, setFPatrimonio] = useState('');
  const [fSerie, setFSerie] = useState('');
  const [fQuantidade, setFQuantidade] = useState('1');
  const [fMinimo, setFMinimo] = useState('0');
  const [fLocalizacao, setFLocalizacao] = useState('Almoxarifado TI');
  const [fCondicao, setFCondicao] = useState<InventoryCondition>('Novo');
  const [fStatus, setFStatus] = useState<InventoryStatus>('disponivel');
  const [fObs, setFObs] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [formError, setFormError] = useState('');

  // Movement form fields
  const [mTipo, setMTipo] = useState<'entrada_manual' | 'saida' | 'ajuste_inventario'>('saida');
  const [mQtd, setMQtd] = useState('1');
  const [mMotivo, setMMotivo] = useState('');
  const [savingMov, setSavingMov] = useState(false);
  const [movError, setMovError] = useState('');

  // Audit form fields
  const [aContada, setAContada] = useState('0');
  const [aMotivo, setAMotivo] = useState('');
  const [savingAudit, setSavingAudit] = useState(false);
  const [auditError, setAuditError] = useState('');

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (searchQ.trim()) params.set('q', searchQ.trim());
      if (tipoFilter) params.set('tipo_item', tipoFilter);
      if (categoriaFilter) params.set('categoria', categoriaFilter);
      if (origemFilter) params.set('origem', origemFilter);
      if (condicaoFilter) params.set('condicao', condicaoFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (localizacaoFilter) params.set('localizacao', localizacaoFilter);
      if (estoqueBaixoOnly) params.set('estoque_baixo', '1');
      if (conferenciaFilter) params.set('conferencia', conferenciaFilter);

      const res = await apiFetch<{
        items: InventoryItem[];
        summary: InventorySummary;
        localizacoes: string[];
      }>(`/api/inventory?${params.toString()}`);

      setItems(res.items);
      setSummary(res.summary || DEFAULT_SUMMARY);
      setLocalizacoes(res.localizacoes || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar estoque.');
    } finally {
      setLoading(false);
    }
  }, [
    searchQ,
    tipoFilter,
    categoriaFilter,
    origemFilter,
    condicaoFilter,
    statusFilter,
    localizacaoFilter,
    estoqueBaixoOnly,
    conferenciaFilter,
  ]);

  const loadMovements = useCallback(async () => {
    setLoadingMovs(true);
    try {
      const params = new URLSearchParams();
      if (movSearchQ.trim()) params.set('q', movSearchQ.trim());
      if (movTipoFilter) params.set('tipo', movTipoFilter);
      const res = await apiFetch<{ movements: InventoryMovement[] }>(
        `/api/inventory-movements/all?${params.toString()}`
      );
      setMovements(res.movements);
    } catch {
      // ignore
    } finally {
      setLoadingMovs(false);
    }
  }, [movSearchQ, movTipoFilter]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory, refreshTrigger]);

  useEffect(() => {
    if (activeSubTab === 'movimentacoes') {
      loadMovements();
    }
  }, [activeSubTab, loadMovements, refreshTrigger]);

  useEffect(() => {
    if (detailItemId === null) {
      setDetailItem(null);
      setDetailMovements([]);
      return;
    }
    apiFetch<{ item: InventoryItem; movements: InventoryMovement[] }>(
      `/api/inventory/${detailItemId}`
    )
      .then((res) => {
        setDetailItem(res.item);
        setDetailMovements(res.movements);
      })
      .catch(() => {
        setDetailItemId(null);
      });
  }, [detailItemId]);

  function openCreateItem() {
    setEditingItem(null);
    setFNome('');
    setFTipo('Mouse');
    setFCategoria('Periféricos');
    setFMarca('');
    setFModelo('');
    setFPatrimonio('');
    setFSerie('');
    setFQuantidade('1');
    setFMinimo('2');
    setFLocalizacao('Almoxarifado TI');
    setFCondicao('Novo');
    setFStatus('disponivel');
    setFObs('');
    setFormError('');
    setShowItemModal(true);
  }

  function openEditItem(item: InventoryItem) {
    setEditingItem(item);
    setFNome(item.nome);
    setFTipo(item.tipo_item);
    setFCategoria(item.categoria);
    setFMarca(item.marca);
    setFModelo(item.modelo);
    setFPatrimonio(item.patrimonio);
    setFSerie(item.numero_serie);
    setFQuantidade(String(item.quantidade));
    setFMinimo(String(item.quantidade_minima));
    setFLocalizacao(item.localizacao);
    setFCondicao(item.condicao);
    setFStatus(item.status);
    setFObs(item.observacoes);
    setFormError('');
    setShowItemModal(true);
  }

  function openMovementModal(item: InventoryItem) {
    setMovementItem(item);
    setMTipo(item.quantidade > 0 ? 'saida' : 'entrada_manual');
    setMQtd('1');
    setMMotivo('');
    setMovError('');
  }

  function openAuditModal(item: InventoryItem) {
    setAuditItem(item);
    setAContada(String(item.quantidade));
    setAMotivo('');
    setAuditError('');
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setSavingItem(true);
    try {
      const payload = {
        nome: fNome,
        tipo_item: fTipo,
        categoria: fCategoria,
        marca: fMarca,
        modelo: fModelo,
        patrimonio: fPatrimonio,
        numero_serie: fSerie,
        quantidade: Number(fQuantidade),
        quantidade_minima: Number(fMinimo),
        localizacao: fLocalizacao,
        condicao: fCondicao,
        status: fStatus,
        observacoes: fObs,
      };
      if (editingItem) {
        await apiFetch(`/api/inventory/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Item ${editingItem.codigo} atualizado com sucesso.`);
      } else {
        const res = await apiFetch<{ codigo: string }>('/api/inventory', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`Item ${res.codigo} cadastrado no estoque.`);
      }
      setShowItemModal(false);
      await loadInventory();
      if (activeSubTab === 'movimentacoes') await loadMovements();
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar item.');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!movementItem) return;
    setMovError('');
    setSavingMov(true);
    try {
      await apiFetch(`/api/inventory/${movementItem.id}/movement`, {
        method: 'POST',
        body: JSON.stringify({
          tipo: mTipo,
          quantidade: Number(mQtd),
          motivo: mMotivo,
        }),
      });
      setNotice(`Movimentação registrada para ${movementItem.codigo}.`);
      setMovementItem(null);
      await loadInventory();
      if (activeSubTab === 'movimentacoes') await loadMovements();
      onChanged();
    } catch (err) {
      setMovError(err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSavingMov(false);
    }
  }

  async function handleSaveAudit(e: React.FormEvent) {
    e.preventDefault();
    if (!auditItem) return;
    setAuditError('');
    setSavingAudit(true);
    try {
      await apiFetch(`/api/inventory/${auditItem.id}/audit`, {
        method: 'POST',
        body: JSON.stringify({
          quantidade_contada: Number(aContada),
          motivo: aMotivo,
        }),
      });
      setNotice(`Inventário físico conferido para ${auditItem.codigo}.`);
      setAuditItem(null);
      await loadInventory();
      if (activeSubTab === 'movimentacoes') await loadMovements();
      onChanged();
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Erro ao registrar conferência.');
    } finally {
      setSavingAudit(false);
    }
  }

  async function handleDeleteItem(item: InventoryItem) {
    setError('');
    try {
      await apiFetch(`/api/inventory/${item.id}`, { method: 'DELETE' });
      setConfirmDeleteItem(null);
      setNotice(`Item ${item.codigo} removido do estoque.`);
      await loadInventory();
      onChanged();
    } catch (err) {
      setConfirmDeleteItem(null);
      setError(err instanceof Error ? err.message : 'Erro ao excluir item.');
    }
  }

  function clearFilters() {
    setSearchQ('');
    setTipoFilter('');
    setCategoriaFilter('');
    setOrigemFilter('');
    setCondicaoFilter('');
    setStatusFilter('');
    setLocalizacaoFilter('');
    setEstoqueBaixoOnly(false);
    setConferenciaFilter('');
  }

  function handleExportPDF() {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('BancadaTech — Inventário e Estoque de TI', 14, 15);
    doc.setFontSize(9);
    doc.text(
      `Gerado em ${formatDateTime(new Date().toISOString())} | Registros exibidos: ${items.length} | Unidades totais no filtro: ${items.reduce((acc, i) => acc + i.quantidade, 0)}`,
      14,
      22
    );
    autoTable(doc, {
      startY: 28,
      head: [
        [
          'Código',
          'Nome',
          'Tipo',
          'Categoria',
          'Patrimônio / Série',
          'Origem',
          'Localização',
          'Condição',
          'Status',
          'Qtd / Mín.',
          'Últ. Conferência',
        ],
      ],
      body: items.map((item) => [
        item.codigo,
        item.nome,
        item.tipo_item,
        item.categoria,
        [item.patrimonio, item.numero_serie].filter(Boolean).join(' / ') || '—',
        item.origem === 'bancada' ? `Bancada (${item.equipment_codigo || ''})` : 'Manual',
        item.localizacao,
        item.condicao,
        getInventoryStatusLabel(item.status),
        `${item.quantidade} / ${item.quantidade_minima}`,
        item.ultima_conferencia_em ? formatDateTime(item.ultima_conferencia_em) : 'Pendente',
      ]),
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [15, 76, 92] },
    });
    doc.save('inventario-estoque-ti.pdf');
  }

  function handleExportExcel() {
    const wb = XLSX.utils.book_new();
    const sheetData = items.map((i) => ({
      Codigo: i.codigo,
      Nome: i.nome,
      Tipo: i.tipo_item,
      Categoria: i.categoria,
      Marca: i.marca,
      Modelo: i.modelo,
      Patrimonio: i.patrimonio,
      NumeroSerie: i.numero_serie,
      Origem: i.origem === 'bancada' ? `Bancada (${i.equipment_codigo || ''})` : 'Cadastro Manual',
      Localizacao: i.localizacao,
      Condicao: i.condicao,
      Status: getInventoryStatusLabel(i.status),
      Quantidade: i.quantidade,
      QuantidadeMinima: i.quantidade_minima,
      UltimaConferencia: i.ultima_conferencia_em ? formatDateTime(i.ultima_conferencia_em) : 'Pendente',
      ConferidoPor: i.conferido_por_nome || '',
      Observacoes: i.observacoes,
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Inventario');
    XLSX.writeFile(wb, 'inventario-estoque-ti.xlsx');
  }

  return (
    <div className="space-y-6 print-container">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Estoque e Inventário</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Controle periféricos (mouse, teclado, mochila, cabos) e equipamentos enviados das bancadas com conferência física.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
          <button
            type="button"
            onClick={openCreateItem}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Cadastrar Item
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Itens Cadastrados</span>
            <Boxes className="w-4 h-4 text-slate-500" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.total_registros || 0}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Total de Unidades</span>
            <Package className="w-4 h-4 text-[#0F4C5C]" />
          </div>
          <div className="font-display text-2xl font-bold text-[#0F4C5C] mt-1.5 tabular-nums">
            {summary.total_unidades || 0}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Vindos da Bancada</span>
            <Wrench className="w-4 h-4 text-[#0E7490]" />
          </div>
          <div className="font-display text-2xl font-bold text-[#0E7490] mt-1.5 tabular-nums">
            {summary.vindos_bancada || 0}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('itens');
            setEstoqueBaixoOnly((v) => !v);
          }}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            estoqueBaixoOnly ? 'border-amber-500 bg-amber-50/40' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Abaixo do Mínimo</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {summary.estoque_baixo_count || 0}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('itens');
            setConferenciaFilter((cur) => (cur === 'pendente' ? '' : 'pendente'));
          }}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer col-span-2 sm:col-span-1 ${
            conferenciaFilter === 'pendente'
              ? 'border-[#0E7490] bg-[#ECFEFF]/50'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Pend. Conferência</span>
            <ClipboardCheck className="w-4 h-4 text-slate-600" />
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.pendentes_conferencia || 0}
          </div>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">{error}</div>
      )}
      {notice && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800 flex items-center justify-between gap-2 no-print">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Segmented Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveSubTab('itens')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'itens'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Itens e Inventário
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('movimentacoes')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'movimentacoes'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Movimentações
          </button>
        </div>

        <div className="text-xs text-slate-500">
          {activeSubTab === 'itens'
            ? `Exibindo ${items.length} registro(s) · ${items.reduce((a, i) => a + i.quantidade, 0)} unidade(s) no filtro`
            : `${movements.length} movimentação(ões) recente(s)`}
        </div>
      </div>

      {activeSubTab === 'itens' ? (
        <>
          {/* Inventory Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Buscar por nome, código, marca, modelo, patrimônio, série ou localização..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={estoqueBaixoOnly}
                  onChange={(e) => setEstoqueBaixoOnly(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F4C5C] focus:ring-[#0E7490]"
                />
                Somente estoque baixo
              </label>

              <button
                type="button"
                onClick={clearFilters}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Limpar Filtros
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              <select
                value={tipoFilter}
                onChange={(e) => setTipoFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todos os tipos</option>
                {INVENTORY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={categoriaFilter}
                onChange={(e) => setCategoriaFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todas categorias</option>
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={origemFilter}
                onChange={(e) => setOrigemFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todas origens</option>
                <option value="cadastro_manual">Cadastro Manual</option>
                <option value="bancada">Vindo da Bancada</option>
              </select>

              <select
                value={condicaoFilter}
                onChange={(e) => setCondicaoFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todas condições</option>
                {INVENTORY_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todos status</option>
                {INVENTORY_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>

              <select
                value={localizacaoFilter}
                onChange={(e) => setLocalizacaoFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Todas localizações</option>
                {localizacoes.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                value={conferenciaFilter}
                onChange={(e) => setConferenciaFilter(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                <option value="">Inventário (todos)</option>
                <option value="pendente">Pend. conferência (&gt;30d)</option>
                <option value="conferido">Conferido (≤30d)</option>
              </select>
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-500">Carregando itens de estoque...</div>
            ) : items.length === 0 ? (
              <div className="py-14 px-6 text-center">
                <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700">
                  Nenhum item de estoque encontrado.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Cadastre periféricos como mouse, teclado ou mochila, ou envie um equipamento da bancada para o estoque.
                </p>
                <button
                  type="button"
                  onClick={openCreateItem}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Cadastrar Primeiro Item
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Item / Especificação</th>
                      <th className="py-3 px-4">Origem / Localização</th>
                      <th className="py-3 px-4">Condição / Status</th>
                      <th className="py-3 px-4 text-right">Qtd.</th>
                      <th className="py-3 px-4">Conferência</th>
                      <th className="py-3 px-4 text-right no-print">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {items.map((item) => {
                      const lowStock =
                        item.quantidade_minima > 0 && item.quantidade <= item.quantidade_minima;
                      const pendingAudit = isAuditPending(item.ultima_conferencia_em);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50 align-top">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailItemId(item.id)}
                              className="font-mono font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                            >
                              {item.codigo}
                            </button>
                            {item.patrimonio && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                Pat. {item.patrimonio}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 text-sm">{item.nome}</div>
                            <div className="text-slate-500 mt-0.5">
                              {item.tipo_item} · {item.categoria}
                              {(item.marca || item.modelo) && (
                                <> · {[item.marca, item.modelo].filter(Boolean).join(' ')}</>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">{item.localizacao}</div>
                            <div className="text-slate-500 mt-0.5">
                              {item.origem === 'bancada' ? (
                                item.equipment_id ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenEquipment(item.equipment_id!)}
                                    className="text-[#0E7490] hover:underline font-medium cursor-pointer"
                                  >
                                    Vindo da bancada ({item.equipment_codigo || `#${item.equipment_id}`})
                                  </button>
                                ) : (
                                  'Vindo da bancada'
                                )
                              ) : (
                                'Cadastro manual'
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="text-slate-800 font-medium">{item.condicao}</div>
                            <div
                              className={`mt-0.5 font-semibold ${
                                item.status === 'disponivel'
                                  ? 'text-emerald-700'
                                  : item.status === 'baixado'
                                  ? 'text-slate-500'
                                  : 'text-amber-700'
                              }`}
                            >
                              {getInventoryStatusLabel(item.status)}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                            <div
                              className={`font-mono text-sm font-bold ${
                                lowStock ? 'text-amber-700' : 'text-slate-900'
                              }`}
                            >
                              {item.quantidade}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {lowStock
                                ? `Abaixo do mín. (${item.quantidade_minima})`
                                : item.quantidade_minima > 0
                                ? `Mín. ${item.quantidade_minima}`
                                : 'Sem mínimo'}
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div
                              className={`font-medium ${
                                pendingAudit ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {pendingAudit ? 'Pendente' : 'Conferido'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {item.ultima_conferencia_em
                                ? formatDateTime(item.ultima_conferencia_em)
                                : 'Nunca conferido'}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openMovementModal(item)}
                                className="p-1.5 text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-md cursor-pointer"
                                title="Registrar entrada ou saída"
                              >
                                <ArrowDownUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openAuditModal(item)}
                                className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                                title="Conferir no inventário físico"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDetailItemId(item.id)}
                                className="p-1.5 text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-md cursor-pointer"
                                title="Ver detalhes e histórico"
                              >
                                <History className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                className="p-1.5 text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-md cursor-pointer"
                                title="Editar item"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteItem(item)}
                                  className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                  title="Excluir item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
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
        </>
      ) : (
        /* Movements Sub-tab */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={movSearchQ}
                onChange={(e) => setMovSearchQ(e.target.value)}
                placeholder="Buscar movimentação por item, código, motivo ou usuário..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
            <select
              value={movTipoFilter}
              onChange={(e) => setMovTipoFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            >
              <option value="">Todos os tipos</option>
              <option value="entrada_manual">Entrada Manual</option>
              <option value="entrada_bancada">Vindo da Bancada</option>
              <option value="saida">Saída</option>
              <option value="ajuste_inventario">Ajuste de Inventário</option>
              <option value="conferencia">Conferência OK</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loadingMovs ? (
              <div className="py-12 text-center text-sm text-slate-500">Carregando movimentações...</div>
            ) : movements.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Nenhuma movimentação registrada ainda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-4">Item</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4 text-right">Variação</th>
                      <th className="py-3 px-4 text-right">Saldo</th>
                      <th className="py-3 px-4">Motivo</th>
                      <th className="py-3 px-4">Responsável</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateTime(m.created_at)}
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => setDetailItemId(m.inventory_item_id)}
                            className="font-mono font-semibold text-[#0F4C5C] hover:underline mr-1.5 cursor-pointer"
                          >
                            {m.item_codigo}
                          </button>
                          <span className="text-slate-800">{m.item_nome}</span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap font-medium text-slate-800">
                          {getInventoryMovementLabel(m.tipo)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                            m.quantidade_delta > 0
                              ? 'text-emerald-700'
                              : m.quantidade_delta < 0
                              ? 'text-red-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {m.quantidade_delta > 0 ? `+${m.quantidade_delta}` : m.quantidade_delta}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {m.quantidade_anterior} → <strong>{m.quantidade_nova}</strong>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{m.motivo || '—'}</td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{m.usuario_nome}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Item Modal */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-6">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? `Editar Item · ${editingItem.codigo}` : 'Cadastrar Item no Estoque'}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome / Descrição do item *</label>
                <input
                  type="text"
                  required
                  value={fNome}
                  onChange={(e) => setFNome(e.target.value)}
                  placeholder="Ex: Mouse Óptico USB, Mochila para Notebook 15.6, Teclado ABNT2..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo *</label>
                  <select
                    required
                    value={fTipo}
                    onChange={(e) => setFTipo(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    {INVENTORY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria *</label>
                  <select
                    required
                    value={fCategoria}
                    onChange={(e) => setFCategoria(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    value={fMarca}
                    onChange={(e) => setFMarca(e.target.value)}
                    placeholder="Ex: Logitech"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    value={fModelo}
                    onChange={(e) => setFModelo(e.target.value)}
                    placeholder="Ex: M90"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Patrimônio</label>
                  <input
                    type="text"
                    value={fPatrimonio}
                    onChange={(e) => setFPatrimonio(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nº de Série</label>
                  <input
                    type="text"
                    value={fSerie}
                    onChange={(e) => setFSerie(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={fQuantidade}
                    onChange={(e) => setFQuantidade(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estoque Mínimo</label>
                  <input
                    type="number"
                    min={0}
                    value={fMinimo}
                    onChange={(e) => setFMinimo(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Condição</label>
                  <select
                    value={fCondicao}
                    onChange={(e) => setFCondicao(e.target.value as InventoryCondition)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    {INVENTORY_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as InventoryStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                  >
                    {INVENTORY_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Localização física *</label>
                <input
                  type="text"
                  required
                  value={fLocalizacao}
                  onChange={(e) => setFLocalizacao(e.target.value)}
                  placeholder="Ex: Almoxarifado TI - Armário A - Prateleira 2"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={fObs}
                  onChange={(e) => setFObs(e.target.value)}
                  placeholder="Detalhes de compatibilidade, cor, lote, fornecedor..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingItem ? 'Salvando...' : editingItem ? 'Salvar Alterações' : 'Cadastrar Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Movement Modal */}
      {movementItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Movimentar Estoque · {movementItem.codigo}
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              {movementItem.nome} · Saldo atual: <strong className="font-mono">{movementItem.quantidade}</strong>
            </p>

            {movError && (
              <div className="mt-3 p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {movError}
              </div>
            )}

            <form onSubmit={handleSaveMovement} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tipo de movimentação</label>
                <select
                  value={mTipo}
                  onChange={(e) =>
                    setMTipo(e.target.value as 'entrada_manual' | 'saida' | 'ajuste_inventario')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                >
                  <option value="entrada_manual">Entrada (somar ao saldo)</option>
                  <option value="saida">Saída / Entrega (subtrair do saldo)</option>
                  <option value="ajuste_inventario">Ajuste exato de saldo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {mTipo === 'ajuste_inventario' ? 'Novo saldo total *' : 'Quantidade *'}
                </label>
                <input
                  type="number"
                  min={mTipo === 'ajuste_inventario' ? 0 : 1}
                  required
                  value={mQtd}
                  onChange={(e) => setMQtd(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Motivo / Destino</label>
                <input
                  type="text"
                  value={mMotivo}
                  onChange={(e) => setMMotivo(e.target.value)}
                  placeholder="Ex: Entregue para Maria (RH) / Compra lote 10..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMovementItem(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMov}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingMov ? 'Registrando...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Physical Inventory Audit Modal */}
      {auditItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Conferência de Inventário
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              {auditItem.codigo} · {auditItem.nome} · Local: <strong>{auditItem.localizacao}</strong>
            </p>
            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between">
              <span className="text-slate-600">Quantidade registrada no sistema:</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">{auditItem.quantidade}</span>
            </div>

            {auditError && (
              <div className="mt-3 p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {auditError}
              </div>
            )}

            <form onSubmit={handleSaveAudit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantidade física contada *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={aContada}
                  onChange={(e) => setAContada(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
                {Number(aContada) !== auditItem.quantidade && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Divergência de{' '}
                    <span className="font-mono font-semibold">
                      {Number(aContada) - auditItem.quantidade > 0
                        ? `+${Number(aContada) - auditItem.quantidade}`
                        : Number(aContada) - auditItem.quantidade}
                    </span>{' '}
                    será ajustada e registrada automaticamente.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Observação da conferência</label>
                <input
                  type="text"
                  value={aMotivo}
                  onChange={(e) => setAMotivo(e.target.value)}
                  placeholder="Ex: Contagem mensal realizada no almoxarifado"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAuditItem(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAudit}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingAudit ? 'Salvando...' : 'Confirmar Conferência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Item Detail & History Modal */}
      {detailItemId !== null && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-6">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                {detailItem ? (
                  <>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono font-semibold text-[#0F4C5C]">{detailItem.codigo}</span>
                      {' · '}
                      <span>{detailItem.tipo_item}</span>
                      {' · '}
                      <span>{detailItem.categoria}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                      {detailItem.nome}
                    </h3>
                  </>
                ) : (
                  <h3 className="font-display text-lg font-bold text-slate-900">Detalhes do Item</h3>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailItemId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailItem && (
              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Saldo / Mínimo</span>
                    <span className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                      {detailItem.quantidade} / {detailItem.quantidade_minima}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Localização</span>
                    <span className="font-medium text-slate-900">{detailItem.localizacao}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Condição / Status</span>
                    <span className="font-medium text-slate-900">
                      {detailItem.condicao} · {getInventoryStatusLabel(detailItem.status)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Marca / Modelo</span>
                    <span className="text-slate-900">
                      {[detailItem.marca, detailItem.modelo].filter(Boolean).join(' ') || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Patrimônio / Série</span>
                    <span className="font-mono text-slate-900">
                      {detailItem.patrimonio || '—'} / {detailItem.numero_serie || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Última Conferência</span>
                    <span className="font-mono text-slate-900 tabular-nums">
                      {detailItem.ultima_conferencia_em
                        ? formatDateTime(detailItem.ultima_conferencia_em)
                        : 'Pendente'}
                    </span>
                    {detailItem.conferido_por_nome && (
                      <div className="text-[11px] text-slate-500">{detailItem.conferido_por_nome}</div>
                    )}
                  </div>
                  {detailItem.equipment_id && (
                    <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-slate-600">
                        Origem: Equipamento da bancada{' '}
                        <strong className="font-mono text-slate-900">
                          {detailItem.equipment_codigo || `#${detailItem.equipment_id}`}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailItemId(null);
                          onOpenEquipment(detailItem.equipment_id!);
                        }}
                        className="text-xs font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                      >
                        Ver Ficha Técnica e Histórico da Bancada
                      </button>
                    </div>
                  )}
                  {detailItem.observacoes && (
                    <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200 text-slate-700">
                      <strong>Obs.:</strong> {detailItem.observacoes}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900 mb-3">
                    Histórico de Movimentações ({detailMovements.length})
                  </h4>
                  {detailMovements.length === 0 ? (
                    <div className="text-xs text-slate-500">Sem movimentações registradas.</div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden text-xs">
                      {detailMovements.map((m) => (
                        <div key={m.id} className="p-3 bg-white flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-medium text-slate-900">
                              {getInventoryMovementLabel(m.tipo)} ·{' '}
                              <span
                                className={`font-mono ${
                                  m.quantidade_delta > 0
                                    ? 'text-emerald-700'
                                    : m.quantidade_delta < 0
                                    ? 'text-red-700'
                                    : 'text-slate-600'
                                }`}
                              >
                                {m.quantidade_delta > 0 ? `+${m.quantidade_delta}` : m.quantidade_delta}
                              </span>{' '}
                              <span className="text-slate-500 font-mono">
                                ({m.quantidade_anterior} → {m.quantidade_nova})
                              </span>
                            </div>
                            <div className="text-slate-600 mt-0.5">{m.motivo || '—'}</div>
                          </div>
                          <div className="text-right text-slate-500">
                            <div>{m.usuario_nome}</div>
                            <div className="font-mono tabular-nums">{formatDateTime(m.created_at)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">Excluir Item do Estoque</h3>
            <p className="text-sm text-slate-600 mt-2">
              Confirma a exclusão de <strong>{confirmDeleteItem.nome}</strong> ({confirmDeleteItem.codigo}) e
              seu histórico de movimentações?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteItem(confirmDeleteItem)}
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
