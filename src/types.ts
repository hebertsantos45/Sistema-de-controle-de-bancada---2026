export type UserProfile = 'Administrador' | 'Gerente' | 'Técnico';
export type UserStatus = 'ativo' | 'inativo';

export interface User {
  id: number;
  nome_completo: string;
  matricula: string;
  email: string;
  login: string;
  perfil: UserProfile;
  status: UserStatus;
  created_at?: string;
  updated_at?: string;
}

export interface UserDirectoryItem {
  id: number;
  nome_completo: string;
  matricula: string;
  perfil: UserProfile;
  status: UserStatus;
}

export type EquipmentSituation =
  | 'Em análise'
  | 'Em manutenção'
  | 'Aguardando peça'
  | 'Em testes'
  | 'Aguardando conclusão'
  | 'Pronto para liberação'
  | 'Liberado';

export type EquipmentDestination =
  | 'Saída para entrega'
  | 'Sucata'
  | 'Entregue na Unidade'
  | 'Aguardando troca';

export interface EquipmentSummary {
  id: number;
  codigo: string;
  bancada_id: number | null;
  tipo_item: string;
  categoria: string;
  descricao: string;
  marca: string;
  modelo: string;
  patrimonio: string;
  numero_serie: string;
  unidade_origem: string;
  data_entrada: string;
  situacao_atual: EquipmentSituation;
  tecnico_atual_nome?: string | null;
}

export interface Equipment extends EquipmentSummary {
  bancada_ultima_id: number | null;
  bancada_ultima_nome: string;
  bancada_nome?: string | null;
  problema_apresentado: string;
  tecnico_cadastro_id: number;
  tecnico_atual_id: number | null;
  tecnico_liberacao_id: number | null;
  tecnico_cadastro_nome?: string | null;
  tecnico_liberacao_nome?: string | null;
  observacoes: string;
  status_geral: 'ativo' | 'liberado';
  destino: EquipmentDestination | null;
  data_saida: string | null;
  observacao_liberacao: string;
  evolucoes_count?: number;
  permanencia_horas?: number;
  created_at: string;
  updated_at: string;
}

export interface Workbench {
  id: number;
  nome: string;
  descricao: string;
  status: 'ativa' | 'inativa';
  tecnico_atual_id: number | null;
  tecnico_atual_nome?: string | null;
  tecnico_atual_matricula?: string | null;
  turno_iniciado_em: string | null;
  equipamentos_count: number;
  equipamentos: EquipmentSummary[];
  created_at?: string;
  updated_at?: string;
}

export type EvolutionType = 'entrada' | 'evolucao' | 'auditoria' | 'transferencia' | 'liberacao';

export interface EquipmentEvolution {
  id: number;
  equipment_id: number;
  bancada_id: number | null;
  bancada_nome: string;
  user_id: number;
  tecnico_nome: string;
  tecnico_matricula?: string | null;
  tipo_registro: EvolutionType;
  referencia_evolucao_id: number | null;
  descricao_servico: string;
  situacao_atual: string;
  o_que_foi_realizado: string;
  o_que_falta_fazer: string;
  observacoes: string;
  created_at: string;
  equipamento_codigo?: string;
  equipamento_descricao?: string;
  equipamento_tipo?: string;
  equipamento_patrimonio?: string;
  equipamento_status?: string;
}

export interface DashboardData {
  counts: {
    total_cadastrados: number;
    nas_bancadas: number;
    em_manutencao: number;
    aguardando_conclusao: number;
    liberados_entrega: number;
    entregues_unidade: number;
    enviados_sucata: number;
    aguardando_troca: number;
  };
  charts: {
    byWorkbench: Array<{ id: number; nome: string; status: string; quantidade: number }>;
    byTechnician: Array<{ id: number; nome: string; ativos: number; liberados: number; total: number }>;
    byDestination: Array<{ destino: string; quantidade: number }>;
    periodRows: Array<{ dia: string; label: string; entradas: number; saidas: number }>;
  };
  monitoring: Array<{
    id: number;
    nome: string;
    descricao: string;
    status: string;
    turno_iniciado_em: string | null;
    tecnico_nome: string | null;
    tecnico_matricula: string | null;
    equipamentos: EquipmentSummary[];
  }>;
}

export type NavTab =
  | 'dashboard'
  | 'bancadas'
  | 'equipamentos'
  | 'historico'
  | 'relatorios'
  | 'usuarios'
  | 'configuracoes';
