export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDurationSince(startIso: string | null | undefined, endIso?: string | null): string {
  if (!startIso) return '—';
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end)) return '—';
  const diffMin = Math.max(0, Math.floor((end - start) / 60000));
  const days = Math.floor(diffMin / 1440);
  const hours = Math.floor((diffMin % 1440) / 60);
  const mins = diffMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getSituationDotColor(situacao: string): string {
  switch (situacao) {
    case 'Pronto para liberação':
    case 'Liberado':
      return 'text-emerald-700';
    case 'Aguardando peça':
    case 'Aguardando conclusão':
      return 'text-amber-700';
    case 'Em testes':
    case 'Em manutenção':
      return 'text-[#0E7490]';
    default:
      return 'text-slate-700';
  }
}

export const EQUIPMENT_TYPES = [
  'Desktop',
  'Notebook',
  'Impressora',
  'Monitor',
  'Nobreak',
  'Switch / Roteador',
  'Servidor',
  'Scanner',
  'Periférico',
  'Outro',
];

export const EQUIPMENT_CATEGORIES = [
  'Hardware',
  'Rede',
  'Impressão',
  'Energia',
  'Periféricos',
  'Infraestrutura',
  'Software / SO',
  'Outro',
];

export const EQUIPMENT_SITUATIONS = [
  'Em análise',
  'Em manutenção',
  'Aguardando peça',
  'Em testes',
  'Aguardando conclusão',
  'Pronto para liberação',
] as const;

export const EQUIPMENT_DESTINATIONS = [
  {
    value: 'Saída para entrega' as const,
    label: 'Saída para entrega',
    desc: 'Equipamento reparado e aguardando retirada ou transporte.',
  },
  {
    value: 'Entregue na Unidade' as const,
    label: 'Entregue na Unidade',
    desc: 'Equipamento devolvido diretamente à unidade de origem.',
  },
  {
    value: 'Aguardando troca' as const,
    label: 'Aguardando troca',
    desc: 'Equipamento encaminhado para substituição ou troca.',
  },
  {
    value: 'Sucata' as const,
    label: 'Sucata',
    desc: 'Equipamento considerado sem condições de recuperação.',
  },
];
