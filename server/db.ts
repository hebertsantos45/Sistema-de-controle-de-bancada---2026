import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// DATA_DIR allows hosting the SQLite file outside the app directory (e.g. a mounted
// volume in Docker/Coolify). DB_PATH optionally points to a specific file.
const dataDirEnv = process.env.DATA_DIR?.trim();
const dbPathEnv = process.env.DB_PATH?.trim();

export const DATA_DIR = dataDirEnv ? path.resolve(dataDirEnv) : path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = dbPathEnv ? path.resolve(dbPathEnv) : path.resolve(DATA_DIR, 'bancadas.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}
const DB_DIR = path.dirname(DB_PATH);
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome_completo TEXT NOT NULL,
      matricula TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      login TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      perfil TEXT NOT NULL CHECK(perfil IN ('Administrador', 'Gerente', 'Técnico')),
      status TEXT NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo', 'inativo')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workbenches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      descricao TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativa' CHECK(status IN ('ativa', 'inativa')),
      tecnico_atual_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      turno_iniciado_em TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS equipments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      bancada_id INTEGER REFERENCES workbenches(id) ON DELETE RESTRICT,
      bancada_ultima_id INTEGER REFERENCES workbenches(id) ON DELETE SET NULL,
      bancada_ultima_nome TEXT NOT NULL DEFAULT '',
      tipo_item TEXT NOT NULL,
      categoria TEXT NOT NULL,
      descricao TEXT NOT NULL,
      marca TEXT NOT NULL DEFAULT '',
      modelo TEXT NOT NULL DEFAULT '',
      patrimonio TEXT NOT NULL DEFAULT '',
      numero_serie TEXT NOT NULL DEFAULT '',
      unidade_origem TEXT NOT NULL,
      problema_apresentado TEXT NOT NULL,
      data_entrada TEXT NOT NULL,
      tecnico_cadastro_id INTEGER NOT NULL REFERENCES users(id),
      tecnico_atual_id INTEGER REFERENCES users(id),
      observacoes TEXT NOT NULL DEFAULT '',
      situacao_atual TEXT NOT NULL DEFAULT 'Em análise',
      status_geral TEXT NOT NULL DEFAULT 'ativo' CHECK(status_geral IN ('ativo', 'liberado')),
      destino TEXT CHECK(destino IN ('Saída para entrega', 'Sucata', 'Entregue na Unidade', 'Aguardando troca', 'Estoque')),
      data_saida TEXT,
      tecnico_liberacao_id INTEGER REFERENCES users(id),
      observacao_liberacao TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS equipment_evolutions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id INTEGER NOT NULL REFERENCES equipments(id) ON DELETE CASCADE,
      bancada_id INTEGER REFERENCES workbenches(id) ON DELETE SET NULL,
      bancada_nome TEXT NOT NULL DEFAULT '',
      user_id INTEGER NOT NULL REFERENCES users(id),
      tecnico_nome TEXT NOT NULL,
      tipo_registro TEXT NOT NULL DEFAULT 'evolucao' CHECK(tipo_registro IN ('entrada', 'evolucao', 'auditoria', 'transferencia', 'liberacao')),
      referencia_evolucao_id INTEGER REFERENCES equipment_evolutions(id),
      descricao_servico TEXT NOT NULL,
      situacao_atual TEXT NOT NULL,
      o_que_foi_realizado TEXT NOT NULL DEFAULT '',
      o_que_falta_fazer TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backup_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      tipo TEXT NOT NULL,
      tamanho_bytes INTEGER NOT NULL,
      criado_por_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      criado_por_nome TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      origem TEXT NOT NULL DEFAULT 'cadastro_manual' CHECK(origem IN ('cadastro_manual', 'bancada')),
      equipment_id INTEGER REFERENCES equipments(id) ON DELETE SET NULL,
      nome TEXT NOT NULL,
      tipo_item TEXT NOT NULL,
      categoria TEXT NOT NULL,
      marca TEXT NOT NULL DEFAULT '',
      modelo TEXT NOT NULL DEFAULT '',
      patrimonio TEXT NOT NULL DEFAULT '',
      numero_serie TEXT NOT NULL DEFAULT '',
      quantidade INTEGER NOT NULL DEFAULT 1,
      quantidade_minima INTEGER NOT NULL DEFAULT 0,
      localizacao TEXT NOT NULL DEFAULT 'Almoxarifado TI',
      condicao TEXT NOT NULL DEFAULT 'Novo' CHECK(condicao IN ('Novo', 'Usado - Bom', 'Revisado / Reparado', 'Defeito / Peças')),
      status TEXT NOT NULL DEFAULT 'disponivel' CHECK(status IN ('disponivel', 'reservado', 'em_uso', 'baixado')),
      ultima_conferencia_em TEXT,
      conferido_por_nome TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      criado_por_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL CHECK(tipo IN ('entrada_manual', 'entrada_bancada', 'saida', 'ajuste_inventario', 'conferencia')),
      quantidade_delta INTEGER NOT NULL,
      quantidade_anterior INTEGER NOT NULL,
      quantidade_nova INTEGER NOT NULL,
      motivo TEXT NOT NULL DEFAULT '',
      usuario_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      usuario_nome TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_equipments_bancada ON equipments(bancada_id);
    CREATE INDEX IF NOT EXISTS idx_equipments_status ON equipments(status_geral);
    CREATE INDEX IF NOT EXISTS idx_equipments_patrimonio ON equipments(patrimonio);
    CREATE INDEX IF NOT EXISTS idx_evolutions_equipment ON equipment_evolutions(equipment_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_tipo ON inventory_items(tipo_item);
    CREATE INDEX IF NOT EXISTS idx_inventory_status ON inventory_items(status);
    CREATE INDEX IF NOT EXISTS idx_inventory_origem ON inventory_items(origem);
    CREATE INDEX IF NOT EXISTS idx_inventory_patrimonio ON inventory_items(patrimonio);
    CREATE INDEX IF NOT EXISTS idx_inv_movements_item ON inventory_movements(inventory_item_id);
  `);

  // Safe migration for existing databases where equipments.destino CHECK lacked 'Estoque'
  const eqTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'equipments'")
    .get() as { sql: string } | undefined;

  if (eqTableMeta?.sql && !eqTableMeta.sql.includes("'Estoque'")) {
    db.pragma('foreign_keys = OFF');
    try {
      const migrateTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE equipments_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            codigo TEXT NOT NULL UNIQUE,
            bancada_id INTEGER REFERENCES workbenches(id) ON DELETE RESTRICT,
            bancada_ultima_id INTEGER REFERENCES workbenches(id) ON DELETE SET NULL,
            bancada_ultima_nome TEXT NOT NULL DEFAULT '',
            tipo_item TEXT NOT NULL,
            categoria TEXT NOT NULL,
            descricao TEXT NOT NULL,
            marca TEXT NOT NULL DEFAULT '',
            modelo TEXT NOT NULL DEFAULT '',
            patrimonio TEXT NOT NULL DEFAULT '',
            numero_serie TEXT NOT NULL DEFAULT '',
            unidade_origem TEXT NOT NULL,
            problema_apresentado TEXT NOT NULL,
            data_entrada TEXT NOT NULL,
            tecnico_cadastro_id INTEGER NOT NULL REFERENCES users(id),
            tecnico_atual_id INTEGER REFERENCES users(id),
            observacoes TEXT NOT NULL DEFAULT '',
            situacao_atual TEXT NOT NULL DEFAULT 'Em análise',
            status_geral TEXT NOT NULL DEFAULT 'ativo' CHECK(status_geral IN ('ativo', 'liberado')),
            destino TEXT CHECK(destino IN ('Saída para entrega', 'Sucata', 'Entregue na Unidade', 'Aguardando troca', 'Estoque')),
            data_saida TEXT,
            tecnico_liberacao_id INTEGER REFERENCES users(id),
            observacao_liberacao TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          INSERT INTO equipments_new (
            id, codigo, bancada_id, bancada_ultima_id, bancada_ultima_nome,
            tipo_item, categoria, descricao, marca, modelo, patrimonio, numero_serie,
            unidade_origem, problema_apresentado, data_entrada,
            tecnico_cadastro_id, tecnico_atual_id, observacoes,
            situacao_atual, status_geral, destino, data_saida, tecnico_liberacao_id, observacao_liberacao,
            created_at, updated_at
          )
          SELECT
            id, codigo, bancada_id, bancada_ultima_id, bancada_ultima_nome,
            tipo_item, categoria, descricao, marca, modelo, patrimonio, numero_serie,
            unidade_origem, problema_apresentado, data_entrada,
            tecnico_cadastro_id, tecnico_atual_id, observacoes,
            situacao_atual, status_geral, destino, data_saida, tecnico_liberacao_id, observacao_liberacao,
            created_at, updated_at
          FROM equipments;

          DROP TABLE equipments;
          ALTER TABLE equipments_new RENAME TO equipments;

          CREATE INDEX IF NOT EXISTS idx_equipments_bancada ON equipments(bancada_id);
          CREATE INDEX IF NOT EXISTS idx_equipments_status ON equipments(status_geral);
          CREATE INDEX IF NOT EXISTS idx_equipments_patrimonio ON equipments(patrimonio);
        `);
      });
      migrateTx();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }

  const now = new Date().toISOString();

  // Seed default workbenches (Bancada 01 to Bancada 05) if empty
  const workbenchCount = db.prepare('SELECT COUNT(*) as cnt FROM workbenches').get() as { cnt: number };
  if (workbenchCount.cnt === 0) {
    const insertWb = db.prepare(
      'INSERT INTO workbenches (nome, descricao, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    const defaultBenches = [
      ['Bancada 01', 'Manutenção de Desktops e Estações de Trabalho', 'ativa'],
      ['Bancada 02', 'Manutenção de Notebooks e Ultrabooks', 'ativa'],
      ['Bancada 03', 'Impressoras, Scanners e Periféricos', 'ativa'],
      ['Bancada 04', 'Redes, Switches, Roteadores e Nobreaks', 'ativa'],
      ['Bancada 05', 'Diagnóstico Avançado e Testes de Estresse', 'ativa'],
    ];
    const insertMany = db.transaction(() => {
      for (const [nome, desc, status] of defaultBenches) {
        insertWb.run(nome, desc, status, now, now);
      }
    });
    insertMany();
  }

  // Default system settings
  const defaultSettings: Array<[string, string]> = [
    ['nome_organizacao', 'Núcleo de Manutenção de TI'],
    ['prefixo_codigo', 'EQ'],
    ['alerta_permanencia_horas', '48'],
  ];
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, val] of defaultSettings) {
    insertSetting.run(key, val, now);
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateEquipmentCode(): string {
  const setting = db
    .prepare("SELECT value FROM system_settings WHERE key = 'prefixo_codigo'")
    .get() as { value: string } | undefined;
  const prefix = (setting?.value || 'EQ').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'EQ';
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) as maxId FROM equipments').get() as { maxId: number | null };
  let nextNum = (row?.maxId ?? 0) + 1;
  let candidate = `${prefix}-${year}-${String(nextNum).padStart(4, '0')}`;
  while (db.prepare('SELECT 1 FROM equipments WHERE codigo = ?').get(candidate)) {
    nextNum += 1;
    candidate = `${prefix}-${year}-${String(nextNum).padStart(4, '0')}`;
  }
  return candidate;
}

export function generateInventoryCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) as maxId FROM inventory_items').get() as { maxId: number | null };
  let nextNum = (row?.maxId ?? 0) + 1;
  let candidate = `EST-${year}-${String(nextNum).padStart(4, '0')}`;
  while (db.prepare('SELECT 1 FROM inventory_items WHERE codigo = ?').get(candidate)) {
    nextNum += 1;
    candidate = `EST-${year}-${String(nextNum).padStart(4, '0')}`;
  }
  return candidate;
}

export function seedDemoEquipments(adminUserId: number, adminNome: string): void {
  const existingEq = db.prepare('SELECT COUNT(*) as cnt FROM equipments').get() as { cnt: number };
  if (existingEq.cnt > 0) return;

  const benches = db.prepare('SELECT id, nome FROM workbenches ORDER BY id ASC').all() as Array<{
    id: number;
    nome: string;
  }>;
  if (benches.length < 3) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  const insertEq = db.prepare(`
    INSERT INTO equipments (
      codigo, bancada_id, bancada_ultima_id, bancada_ultima_nome,
      tipo_item, categoria, descricao, marca, modelo, patrimonio, numero_serie,
      unidade_origem, problema_apresentado, data_entrada,
      tecnico_cadastro_id, tecnico_atual_id, observacoes,
      situacao_atual, status_geral, destino, data_saida, tecnico_liberacao_id, observacao_liberacao,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEv = db.prepare(`
    INSERT INTO equipment_evolutions (
      equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
      tipo_registro, referencia_evolucao_id, descricao_servico, situacao_atual,
      o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const runSeed = db.transaction(() => {
    // 1. Active on Bancada 01
    const r1 = insertEq.run(
      'EQ-2026-0001',
      benches[0].id,
      benches[0].id,
      benches[0].nome,
      'Desktop',
      'Hardware',
      'Desktop Administrativo Torre',
      'Dell',
      'OptiPlex 7090',
      '12345',
      'DL7090-BR8812',
      'Secretaria de Finanças',
      'Sistema operacional corrompido e lentidão extrema ao iniciar.',
      hoursAgo(28),
      adminUserId,
      adminUserId,
      'Acompanha cabo de força padrão NBR.',
      'Em testes',
      'ativo',
      null,
      null,
      null,
      '',
      hoursAgo(28),
      hoursAgo(3)
    );
    const eq1Id = Number(r1.lastInsertRowid);
    insertEv.run(
      eq1Id,
      benches[0].id,
      benches[0].nome,
      adminUserId,
      adminNome,
      'entrada',
      null,
      'Recebimento na bancada e triagem inicial.',
      'Em análise',
      'Realizada análise inicial do disco NVMe e memória RAM.',
      'Realizar backup e formatação limpa do sistema.',
      'Smart do SSD saudável (96%).',
      hoursAgo(28)
    );
    insertEv.run(
      eq1Id,
      benches[0].id,
      benches[0].nome,
      adminUserId,
      adminNome,
      'evolucao',
      null,
      'Formatação e instalação de drivers corporativos.',
      'Em testes',
      'Realizada formatação, instalação de drivers e pacote Office.',
      'Instalar sistema contábil da unidade e validar rede.',
      'Aguardando teste final de domínio.',
      hoursAgo(3)
    );

    // 2. Active on Bancada 02
    const r2 = insertEq.run(
      'EQ-2026-0002',
      benches[1].id,
      benches[1].id,
      benches[1].nome,
      'Notebook',
      'Hardware',
      'Notebook Corporativo 14"',
      'Lenovo',
      'ThinkPad T14 Gen 3',
      '12398',
      'PF39X912',
      'Diretoria Operacional',
      'Bateria não segura carga e superaquecimento sob uso.',
      hoursAgo(52),
      adminUserId,
      adminUserId,
      'Com fonte USB-C 65W original.',
      'Aguardando peça',
      'ativo',
      null,
      null,
      null,
      '',
      hoursAgo(52),
      hoursAgo(12)
    );
    const eq2Id = Number(r2.lastInsertRowid);
    insertEv.run(
      eq2Id,
      benches[1].id,
      benches[1].nome,
      adminUserId,
      adminNome,
      'entrada',
      null,
      'Entrada para manutenção preventiva e corretiva.',
      'Em manutenção',
      'Abertura do chassi, limpeza do cooler e troca de pasta térmica.',
      'Substituir bateria interna (ciclos esgotados).',
      'Solicitada bateria de reposição ao almoxarifado.',
      hoursAgo(52)
    );
    insertEv.run(
      eq2Id,
      benches[1].id,
      benches[1].nome,
      adminUserId,
      adminNome,
      'evolucao',
      null,
      'Temperatura estabilizada após limpeza térmica.',
      'Aguardando peça',
      'Testado stress de CPU por 40 min com temperatura máxima de 72°C.',
      'Instalar nova bateria assim que chegar.',
      'Peça prevista para chegada.',
      hoursAgo(12)
    );

    // 3. Active on Bancada 03 (Ready for release)
    const r3 = insertEq.run(
      'EQ-2026-0003',
      benches[2].id,
      benches[2].id,
      benches[2].nome,
      'Impressora',
      'Impressão',
      'Impressora Laser Multifuncional',
      'HP',
      'LaserJet Pro M428fdw',
      '11890',
      'VNC4K21009',
      'Protocolo Central',
      'Atolamento recorrente na bandeja 2.',
      hoursAgo(18),
      adminUserId,
      adminUserId,
      '',
      'Pronto para liberação',
      'ativo',
      null,
      null,
      null,
      '',
      hoursAgo(18),
      hoursAgo(1)
    );
    const eq3Id = Number(r3.lastInsertRowid);
    insertEv.run(
      eq3Id,
      benches[2].id,
      benches[2].nome,
      adminUserId,
      adminNome,
      'entrada',
      null,
      'Limpeza dos roletes tracionadores e calibração.',
      'Pronto para liberação',
      'Substituído rolete pick-up e realizadas 30 impressões de teste sem falhas.',
      'Equipamento pronto para liberação.',
      'Disponível para retirada pela unidade.',
      hoursAgo(1)
    );

    // 4. Released - Saída para entrega
    const r4 = insertEq.run(
      'EQ-2026-0004',
      null,
      benches[0].id,
      benches[0].nome,
      'Monitor',
      'Periféricos',
      'Monitor LED 24" Full HD',
      'LG',
      '24MP400',
      '10412',
      'LG24-99012',
      'Atendimento ao Cidadão',
      'Sem imagem na entrada HDMI.',
      hoursAgo(96),
      adminUserId,
      adminUserId,
      '',
      'Liberado',
      'liberado',
      'Saída para entrega',
      hoursAgo(72),
      adminUserId,
      'Cabo HDMI substituído e monitor testado em 1080p 75Hz.',
      hoursAgo(96),
      hoursAgo(72)
    );
    const eq4Id = Number(r4.lastInsertRowid);
    insertEv.run(
      eq4Id,
      benches[0].id,
      benches[0].nome,
      adminUserId,
      adminNome,
      'liberacao',
      null,
      'Equipamento liberado com destino: Saída para entrega.',
      'Liberado',
      'Cabo HDMI defeituoso substituído e porta testada.',
      'Nenhuma pendência.',
      'Cabo HDMI substituído e monitor testado em 1080p 75Hz.',
      hoursAgo(72)
    );

    // 5. Released - Sucata
    const r5 = insertEq.run(
      'EQ-2026-0005',
      null,
      benches[3].id,
      benches[3].nome,
      'Nobreak',
      'Energia',
      'Nobreak Senoidal 1200VA',
      'APC',
      'Back-UPS 1200',
      '09841',
      'APC-77120',
      'Arquivo Geral',
      'Curto na placa inversora após oscilação elétrica.',
      hoursAgo(120),
      adminUserId,
      adminUserId,
      'Placa com dano irreversível.',
      'Liberado',
      'liberado',
      'Sucata',
      hoursAgo(80),
      adminUserId,
      'Laudo técnico de inviabilidade de reparo emitido.',
      hoursAgo(120),
      hoursAgo(80)
    );
    const eq5Id = Number(r5.lastInsertRowid);
    insertEv.run(
      eq5Id,
      benches[3].id,
      benches[3].nome,
      adminUserId,
      adminNome,
      'liberacao',
      null,
      'Equipamento liberado com destino: Sucata.',
      'Liberado',
      'Inspeção da placa inversora e transformador principal.',
      'Encaminhado para descarte patrimonial.',
      'Laudo técnico de inviabilidade de reparo emitido.',
      hoursAgo(80)
    );

    // Assign admin as current tech on Bancada 01
    db.prepare('UPDATE workbenches SET tecnico_atual_id = ?, turno_iniciado_em = ? WHERE id = ?').run(
      adminUserId,
      hoursAgo(4),
      benches[0].id
    );

    // Seed sample inventory items for fresh installations
    const existingInv = db.prepare('SELECT COUNT(*) as cnt FROM inventory_items').get() as { cnt: number };
    if (existingInv.cnt === 0) {
      const insertInv = db.prepare(`
        INSERT INTO inventory_items (
          codigo, origem, equipment_id, nome, tipo_item, categoria, marca, modelo,
          patrimonio, numero_serie, quantidade, quantidade_minima, localizacao,
          condicao, status, ultima_conferencia_em, conferido_por_nome, observacoes,
          criado_por_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertMov = db.prepare(`
        INSERT INTO inventory_movements (
          inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
          motivo, usuario_id, usuario_nome, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const demoItems = [
        {
          codigo: 'EST-2026-0001',
          nome: 'Mouse Óptico USB Preto',
          tipo_item: 'Mouse',
          categoria: 'Periféricos',
          marca: 'Logitech',
          modelo: 'M90',
          quantidade: 12,
          quantidade_minima: 5,
          localizacao: 'Armário A - Prateleira 1',
          condicao: 'Novo',
          conferido: hoursAgo(24),
          obs: 'Reserva técnica para substituições rápidas.',
        },
        {
          codigo: 'EST-2026-0002',
          nome: 'Teclado USB ABNT2',
          tipo_item: 'Teclado',
          categoria: 'Periféricos',
          marca: 'Microsoft',
          modelo: 'Wired 600',
          quantidade: 3,
          quantidade_minima: 5,
          localizacao: 'Armário A - Prateleira 2',
          condicao: 'Novo',
          conferido: hoursAgo(24),
          obs: 'Abaixo do estoque mínimo — solicitar reposição.',
        },
        {
          codigo: 'EST-2026-0003',
          nome: 'Mochila para Notebook 15.6"',
          tipo_item: 'Mochila',
          categoria: 'Acessórios',
          marca: 'Dell',
          modelo: 'Essential Backpack',
          quantidade: 6,
          quantidade_minima: 2,
          localizacao: 'Sala de Estoque - Prateleira B2',
          condicao: 'Novo',
          conferido: null,
          obs: 'Para entrega junto com notebooks corporativos.',
        },
      ];

      for (const item of demoItems) {
        const res = insertInv.run(
          item.codigo,
          'cadastro_manual',
          null,
          item.nome,
          item.tipo_item,
          item.categoria,
          item.marca,
          item.modelo,
          '',
          '',
          item.quantidade,
          item.quantidade_minima,
          item.localizacao,
          item.condicao,
          'disponivel',
          item.conferido,
          item.conferido ? adminNome : '',
          item.obs,
          adminUserId,
          hoursAgo(48),
          hoursAgo(24)
        );
        insertMov.run(
          Number(res.lastInsertRowid),
          'entrada_manual',
          item.quantidade,
          0,
          item.quantidade,
          'Cadastro inicial de estoque',
          adminUserId,
          adminNome,
          hoursAgo(48)
        );
      }
    }
  });

  runSeed();
}
