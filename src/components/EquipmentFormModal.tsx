import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Equipment, User, Workbench } from '../types';
import { EQUIPMENT_CATEGORIES, EQUIPMENT_TYPES } from '../utils/formatters';

interface EquipmentFormModalProps {
  workbenches: Workbench[];
  currentUser: User;
  defaultBancadaId?: number;
  editingEquipment?: Equipment | null;
  onClose: () => void;
  onSaved: (createdCount: number) => void;
  onOpenExisting?: (equipmentId: number) => void;
}

export const EquipmentFormModal: React.FC<EquipmentFormModalProps> = ({
  workbenches,
  currentUser,
  defaultBancadaId,
  editingEquipment,
  onClose,
  onSaved,
  onOpenExisting,
}) => {
  const activeWorkbenches = workbenches.filter((w) => w.status === 'ativa');
  const initialBenchId =
    editingEquipment?.bancada_id ||
    defaultBancadaId ||
    activeWorkbenches[0]?.id ||
    '';

  const [bancadaId, setBancadaId] = useState<string>(String(initialBenchId));
  const [tipoItem, setTipoItem] = useState(editingEquipment?.tipo_item || 'Desktop');
  const [categoria, setCategoria] = useState(editingEquipment?.categoria || 'Hardware');
  const [descricao, setDescricao] = useState(editingEquipment?.descricao || '');
  const [marca, setMarca] = useState(editingEquipment?.marca || '');
  const [modelo, setModelo] = useState(editingEquipment?.modelo || '');
  const [patrimonio, setPatrimonio] = useState(editingEquipment?.patrimonio || '');
  const [numeroSerie, setNumeroSerie] = useState(editingEquipment?.numero_serie || '');
  const [unidadeOrigem, setUnidadeOrigem] = useState(editingEquipment?.unidade_origem || '');
  const [problemaApresentado, setProblemaApresentado] = useState(
    editingEquipment?.problema_apresentado || ''
  );
  const [dataEntrada, setDataEntrada] = useState(() => {
    if (editingEquipment?.data_entrada) {
      return editingEquipment.data_entrada.slice(0, 16);
    }
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 16);
  });
  const [observacoes, setObservacoes] = useState(editingEquipment?.observacoes || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [existingId, setExistingId] = useState<number | null>(null);
  const [addedCount, setAddedCount] = useState(0);
  const [successBanner, setSuccessBanner] = useState('');

  async function submitForm(addAnother: boolean) {
    setError('');
    setExistingId(null);
    setSuccessBanner('');

    if (!editingEquipment && !bancadaId) {
      setError('Selecione uma bancada ativa para vincular o equipamento.');
      return;
    }

    setSaving(true);
    try {
      if (editingEquipment) {
        await apiFetch(`/api/equipments/${editingEquipment.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            tipo_item: tipoItem,
            categoria,
            descricao,
            marca,
            modelo,
            patrimonio,
            numero_serie: numeroSerie,
            unidade_origem: unidadeOrigem,
            problema_apresentado: problemaApresentado,
            observacoes,
          }),
        });
        onSaved(1);
        onClose();
      } else {
        const res = await apiFetch<{ id: number; codigo: string }>('/api/equipments', {
          method: 'POST',
          body: JSON.stringify({
            bancada_id: Number(bancadaId),
            tipo_item: tipoItem,
            categoria,
            descricao,
            marca,
            modelo,
            patrimonio,
            numero_serie: numeroSerie,
            unidade_origem: unidadeOrigem,
            problema_apresentado: problemaApresentado,
            data_entrada: dataEntrada ? new Date(dataEntrada).toISOString() : undefined,
            observacoes,
          }),
        });
        const newCount = addedCount + 1;
        setAddedCount(newCount);

        if (addAnother) {
          setSuccessBanner(`Equipamento ${res.codigo} vinculado à bancada. Pronto para o próximo item.`);
          setDescricao('');
          setMarca('');
          setModelo('');
          setPatrimonio('');
          setNumeroSerie('');
          setProblemaApresentado('');
          setObservacoes('');
        } else {
          onSaved(newCount);
          onClose();
        }
      }
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'data' in err) {
        const apiData = (err as { data?: { existingEquipmentId?: number } }).data;
        if (apiData?.existingEquipmentId) {
          setExistingId(apiData.existingEquipmentId);
        }
      }
      setError(err instanceof Error ? err.message : 'Erro ao salvar equipamento.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl shadow-xl my-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {editingEquipment
                ? `Editar Equipamento · ${editingEquipment.codigo}`
                : 'Cadastrar Equipamento na Bancada'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Técnico responsável pelo cadastro: <span className="font-medium text-slate-700">{currentUser.nome_completo}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (addedCount > 0) onSaved(addedCount);
              onClose();
            }}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitForm(false);
          }}
          className="p-6 space-y-4 max-h-[78vh] overflow-y-auto"
        >
          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {existingId && onOpenExisting && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExisting(existingId);
                  }}
                  className="text-xs font-semibold underline text-red-800 cursor-pointer"
                >
                  Abrir ficha existente
                </button>
              )}
            </div>
          )}

          {successBanner && (
            <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
              {successBanner}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {!editingEquipment && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bancada de destino *</label>
                <select
                  required
                  value={bancadaId}
                  onChange={(e) => setBancadaId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                >
                  <option value="">Selecione...</option>
                  {activeWorkbenches.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.nome} ({w.equipamentos_count} itens)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipo de item *</label>
              <select
                required
                value={tipoItem}
                onChange={(e) => setTipoItem(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                {EQUIPMENT_TYPES.map((t) => (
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
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              >
                {EQUIPMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Descrição do equipamento *</label>
              <input
                type="text"
                required
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Desktop Corporativo i5 16GB SSD"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unidade ou setor de origem *</label>
              <input
                type="text"
                required
                value={unidadeOrigem}
                onChange={(e) => setUnidadeOrigem(e.target.value)}
                placeholder="Ex: Secretaria de Saúde / Protocolo"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Marca</label>
              <input
                type="text"
                value={marca}
                onChange={(e) => setMarca(e.target.value)}
                placeholder="Ex: Dell, HP, Lenovo"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Modelo</label>
              <input
                type="text"
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                placeholder="Ex: OptiPlex 7090"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nº de Patrimônio</label>
              <input
                type="text"
                value={patrimonio}
                onChange={(e) => setPatrimonio(e.target.value)}
                placeholder="Ex: 12345"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nº de Série</label>
              <input
                type="text"
                value={numeroSerie}
                onChange={(e) => setNumeroSerie(e.target.value)}
                placeholder="Ex: SN-882910"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
            </div>
          </div>

          {!editingEquipment && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data e hora de entrada</label>
                <input
                  type="datetime-local"
                  value={dataEntrada}
                  onChange={(e) => setDataEntrada(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Identificação automática</label>
                <div className="px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-500">
                  Gerado automaticamente ao salvar (ex: EQ-2026-XXXX)
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Problema apresentado *</label>
            <textarea
              required
              rows={2}
              value={problemaApresentado}
              onChange={(e) => setProblemaApresentado(e.target.value)}
              placeholder="Descreva o defeito ou solicitação relatada pela unidade de origem..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Observações adicionais</label>
            <textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Acessórios que acompanham, estado físico, urgência..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (addedCount > 0) onSaved(addedCount);
                onClose();
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            {!editingEquipment && (
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0F4C5C] bg-[#ECFEFF] hover:bg-cyan-100 border border-cyan-200 rounded-lg cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                Salvar e adicionar outro
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F4C5C] hover:bg-[#155E75] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : editingEquipment ? 'Salvar Alterações' : 'Cadastrar na Bancada'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
