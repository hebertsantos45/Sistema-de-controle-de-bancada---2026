import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  BACKUPS_DIR,
  db,
  generateEquipmentCode,
  generateInventoryCode,
  generateSessionToken,
  hashPassword,
  initDatabase,
  seedDemoEquipments,
  verifyPassword,
} from './server/db.ts';

initDatabase();

interface AuthUser {
  id: number;
  nome_completo: string;
  matricula: string;
  email: string;
  login: string;
  perfil: 'Administrador' | 'Gerente' | 'Técnico';
  status: 'ativo' | 'inativo';
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

const VALID_PROFILES = ['Administrador', 'Gerente', 'Técnico'] as const;
const VALID_DESTINATIONS = [
  'Saída para entrega',
  'Sucata',
  'Entregue na Unidade',
  'Aguardando troca',
  'Estoque',
] as const;
const VALID_INVENTORY_CONDITIONS = [
  'Novo',
  'Usado - Bom',
  'Revisado / Reparado',
  'Defeito / Peças',
] as const;
const VALID_INVENTORY_STATUSES = [
  'disponivel',
  'reservado',
  'em_uso',
  'baixado',
] as const;
const VALID_SITUATIONS = [
  'Em análise',
  'Em manutenção',
  'Aguardando peça',
  'Em testes',
  'Aguardando conclusão',
  'Pronto para liberação',
] as const;

function sanitizeString(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sessão não autenticada. Faça login para continuar.' });
    return;
  }

  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT u.id, u.nome_completo, u.matricula, u.email, u.login, u.perfil, u.status, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (AuthUser & { expires_at: string }) | undefined;

  if (!row || row.expires_at < now) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
    return;
  }

  if (row.status !== 'ativo') {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    res.status(403).json({ error: 'Usuário bloqueado ou inativo.' });
    return;
  }

  req.user = {
    id: row.id,
    nome_completo: row.nome_completo,
    matricula: row.matricula,
    email: row.email,
    login: row.login,
    perfil: row.perfil,
    status: row.status,
  };
  req.authToken = token;
  next();
}

function requireRoles(roles: Array<AuthUser['perfil']>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    if (!roles.includes(req.user.perfil)) {
      res.status(403).json({ error: 'Sem permissão para acessar este recurso.' });
      return;
    }
    next();
  };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// ==================== AUTH & SETUP ====================

app.get('/api/auth/status', (_req: Request, res: Response) => {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  res.json({
    needsSetup: row.cnt === 0,
    adminPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  const existingCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingCount.cnt > 0) {
    res.status(409).json({ error: 'O administrador inicial já foi configurado.' });
    return;
  }

  const nome_completo = sanitizeString(req.body?.nome_completo, 120);
  const matricula = sanitizeString(req.body?.matricula, 40);
  const email = sanitizeString(req.body?.email, 120).toLowerCase();
  const login = sanitizeString(req.body?.login, 60).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const seedDemo = Boolean(req.body?.seedDemo);

  if (!nome_completo || !matricula || !email || !login || password.length < 6) {
    res.status(400).json({
      error: 'Preencha todos os campos obrigatórios. A senha deve ter pelo menos 6 caracteres.',
    });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    const createAdmin = db.transaction(() => {
      const checkAgain = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
      if (checkAgain.cnt > 0) {
        throw new Error('ALREADY_SETUP');
      }

      const info = db
        .prepare(
          `INSERT INTO users (nome_completo, matricula, email, login, password_hash, perfil, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'Administrador', 'ativo', ?, ?)`
        )
        .run(nome_completo, matricula, email, login, passwordHash, now, now);

      const userId = Number(info.lastInsertRowid);
      if (seedDemo) {
        seedDemoEquipments(userId, nome_completo);
      }

      const token = generateSessionToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
        token,
        userId,
        now,
        expiresAt
      );

      return {
        token,
        user: {
          id: userId,
          nome_completo,
          matricula,
          email,
          login,
          perfil: 'Administrador' as const,
          status: 'ativo' as const,
        },
      };
    });

    const result = createAdmin();
    res.status(201).json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'ALREADY_SETUP') {
      res.status(409).json({ error: 'O administrador inicial já foi configurado.' });
      return;
    }
    res.status(400).json({ error: 'Não foi possível concluir a configuração inicial.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const identifier = sanitizeString(req.body?.identifier, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identifier || !password) {
    res.status(400).json({ error: 'Informe usuário ou e-mail e senha.' });
    return;
  }

  const user = db
    .prepare(
      `SELECT id, nome_completo, matricula, email, login, password_hash, perfil, status
       FROM users
       WHERE LOWER(login) = ? OR LOWER(email) = ?`
    )
    .get(identifier, identifier) as (AuthUser & { password_hash: string }) | undefined;

  if (!user) {
    res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    return;
  }

  if (user.status !== 'ativo') {
    res.status(403).json({ error: 'Usuário bloqueado ou inativo. Procure um administrador.' });
    return;
  }

  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim();
  const matchesStored = verifyPassword(password, user.password_hash);
  const matchesEnvOverride =
    Boolean(envAdminPasscode) && user.perfil === 'Administrador' && password === envAdminPasscode;

  if (!matchesStored && !matchesEnvOverride) {
    res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    return;
  }

  const now = new Date().toISOString();
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token,
    user.id,
    now,
    expiresAt
  );

  res.json({
    token,
    user: {
      id: user.id,
      nome_completo: user.nome_completo,
      matricula: user.matricula,
      email: user.email,
      login: user.login,
      perfil: user.perfil,
      status: user.status,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  if (req.authToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.post('/api/auth/change-password', (req: Request, res: Response) => {
  const token = getBearerToken(req);
  const identifier = sanitizeString(req.body?.identifier, 120).toLowerCase();
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!currentPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Informe a senha atual e uma nova senha com no mínimo 6 caracteres.' });
    return;
  }

  let userRow: (AuthUser & { password_hash: string }) | undefined;

  if (token) {
    const now = new Date().toISOString();
    userRow = db
      .prepare(
        `SELECT u.id, u.nome_completo, u.matricula, u.email, u.login, u.password_hash, u.perfil, u.status
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at >= ?`
      )
      .get(token, now) as (AuthUser & { password_hash: string }) | undefined;
  } else if (identifier) {
    userRow = db
      .prepare(
        `SELECT id, nome_completo, matricula, email, login, password_hash, perfil, status
         FROM users WHERE LOWER(login) = ? OR LOWER(email) = ?`
      )
      .get(identifier, identifier) as (AuthUser & { password_hash: string }) | undefined;
  }

  if (!userRow) {
    res.status(401).json({ error: 'Usuário não encontrado ou sessão inválida.' });
    return;
  }

  if (userRow.status !== 'ativo') {
    res.status(403).json({ error: 'Usuário bloqueado ou inativo.' });
    return;
  }

  if (!verifyPassword(currentPassword, userRow.password_hash)) {
    res.status(401).json({ error: 'A senha atual informada está incorreta.' });
    return;
  }

  const now = new Date().toISOString();
  const newHash = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, now, userRow.id);
  res.json({ ok: true, message: 'Senha alterada com sucesso.' });
});

// ==================== USERS ====================

app.get('/api/users/directory', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT id, nome_completo, matricula, perfil, status
       FROM users
       ORDER BY nome_completo ASC`
    )
    .all();
  res.json({ users: rows });
});

app.get('/api/users', requireAuth, requireRoles(['Administrador']), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT id, nome_completo, matricula, email, login, perfil, status, created_at, updated_at
       FROM users
       ORDER BY created_at DESC`
    )
    .all();
  res.json({ users: rows });
});

app.post('/api/users', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const nome_completo = sanitizeString(req.body?.nome_completo, 120);
  const matricula = sanitizeString(req.body?.matricula, 40);
  const email = sanitizeString(req.body?.email, 120).toLowerCase();
  const login = sanitizeString(req.body?.login, 60).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const perfil = req.body?.perfil as AuthUser['perfil'];
  const status = req.body?.status === 'inativo' ? 'inativo' : 'ativo';

  if (!nome_completo || !matricula || !email || !login || password.length < 6) {
    res.status(400).json({ error: 'Todos os campos são obrigatórios (senha mínima de 6 caracteres).' });
    return;
  }

  if (!VALID_PROFILES.includes(perfil)) {
    res.status(400).json({ error: 'Perfil inválido.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM users WHERE LOWER(login) = ? OR LOWER(email) = ? OR LOWER(matricula) = ?')
    .get(login, email, matricula.toLowerCase());
  if (dup) {
    res.status(409).json({ error: 'Já existe um usuário com esta matrícula, e-mail ou login.' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  const info = db
    .prepare(
      `INSERT INTO users (nome_completo, matricula, email, login, password_hash, perfil, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(nome_completo, matricula, email, login, passwordHash, perfil, status, now, now);

  res.status(201).json({
    id: Number(info.lastInsertRowid),
    nome_completo,
    matricula,
    email,
    login,
    perfil,
    status,
    created_at: now,
    updated_at: now,
  });
});

app.put('/api/users/:id', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | (AuthUser & { password_hash: string })
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const nome_completo = sanitizeString(req.body?.nome_completo, 120) || existing.nome_completo;
  const matricula = sanitizeString(req.body?.matricula, 40) || existing.matricula;
  const email = (sanitizeString(req.body?.email, 120) || existing.email).toLowerCase();
  const login = (sanitizeString(req.body?.login, 60) || existing.login).toLowerCase();
  const perfil = VALID_PROFILES.includes(req.body?.perfil) ? req.body.perfil : existing.perfil;
  const status = req.body?.status === 'inativo' ? 'inativo' : req.body?.status === 'ativo' ? 'ativo' : existing.status;
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (id === req.user!.id && status === 'inativo') {
    res.status(400).json({ error: 'Você não pode bloquear sua própria conta.' });
    return;
  }

  if (existing.perfil === 'Administrador' && (perfil !== 'Administrador' || status === 'inativo')) {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE perfil = 'Administrador' AND status = 'ativo' AND id != ?")
      .get(id) as { cnt: number };
    if (activeAdmins.cnt === 0) {
      res.status(400).json({ error: 'Deve existir pelo menos um administrador ativo no sistema.' });
      return;
    }
  }

  const dup = db
    .prepare(
      'SELECT id FROM users WHERE (LOWER(login) = ? OR LOWER(email) = ? OR LOWER(matricula) = ?) AND id != ?'
    )
    .get(login, email, matricula.toLowerCase(), id);
  if (dup) {
    res.status(409).json({ error: 'Matrícula, e-mail ou login já utilizado por outro usuário.' });
    return;
  }

  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;

  db.prepare(
    `UPDATE users SET nome_completo = ?, matricula = ?, email = ?, login = ?, password_hash = ?, perfil = ?, status = ?, updated_at = ?
     WHERE id = ?`
  ).run(nome_completo, matricula, email, login, passwordHash, perfil, status, now, id);

  if (status === 'inativo') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  res.json({
    id,
    nome_completo,
    matricula,
    email,
    login,
    perfil,
    status,
    updated_at: now,
  });
});

app.patch('/api/users/:id/status', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'inativo' ? 'inativo' : 'ativo';

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  if (id === req.user!.id && status === 'inativo') {
    res.status(400).json({ error: 'Você não pode bloquear sua própria conta.' });
    return;
  }

  const existing = db.prepare('SELECT id, perfil FROM users WHERE id = ?').get(id) as
    | { id: number; perfil: AuthUser['perfil'] }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  if (existing.perfil === 'Administrador' && status === 'inativo') {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) as cnt FROM users WHERE perfil = 'Administrador' AND status = 'ativo' AND id != ?")
      .get(id) as { cnt: number };
    if (activeAdmins.cnt === 0) {
      res.status(400).json({ error: 'Não é possível bloquear o único administrador ativo.' });
      return;
    }
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
  if (status === 'inativo') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  res.json({ ok: true, status });
});

app.delete('/api/users/:id', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  if (id === req.user!.id) {
    res.status(400).json({ error: 'Você não pode excluir seu próprio usuário.' });
    return;
  }

  const existing = db.prepare('SELECT id, perfil FROM users WHERE id = ?').get(id) as
    | { id: number; perfil: AuthUser['perfil'] }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const refs = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM equipments WHERE tecnico_cadastro_id = ? OR tecnico_atual_id = ? OR tecnico_liberacao_id = ?) +
         (SELECT COUNT(*) FROM equipment_evolutions WHERE user_id = ?) as total`
    )
    .get(id, id, id, id) as { total: number };

  if (refs.total > 0) {
    res.status(409).json({
      error:
        'Este usuário possui histórico de equipamentos ou evoluções registradas. Para preservar a integridade dos registros, bloqueie o usuário em vez de excluí-lo.',
    });
    return;
  }

  db.prepare('UPDATE workbenches SET tecnico_atual_id = NULL, turno_iniciado_em = NULL WHERE tecnico_atual_id = ?').run(
    id
  );
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ==================== WORKBENCHES (BANCADAS) ====================

app.get('/api/workbenches', requireAuth, (_req: AuthedRequest, res: Response) => {
  const benches = db
    .prepare(
      `SELECT w.*, u.nome_completo as tecnico_atual_nome, u.matricula as tecnico_atual_matricula
       FROM workbenches w
       LEFT JOIN users u ON u.id = w.tecnico_atual_id
       ORDER BY w.nome ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const activeEquipments = db
    .prepare(
      `SELECT e.id, e.codigo, e.bancada_id, e.tipo_item, e.categoria, e.descricao, e.marca, e.modelo,
              e.patrimonio, e.numero_serie, e.unidade_origem, e.data_entrada, e.situacao_atual,
              u.nome_completo as tecnico_atual_nome
       FROM equipments e
       LEFT JOIN users u ON u.id = e.tecnico_atual_id
       WHERE e.status_geral = 'ativo' AND e.bancada_id IS NOT NULL
       ORDER BY e.data_entrada ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const eqByBench = new Map<number, Array<Record<string, unknown>>>();
  for (const eq of activeEquipments) {
    const bid = Number(eq.bancada_id);
    const list = eqByBench.get(bid) || [];
    list.push(eq);
    eqByBench.set(bid, list);
  }

  const enriched = benches.map((b) => {
    const items = eqByBench.get(Number(b.id)) || [];
    return {
      ...b,
      equipamentos_count: items.length,
      equipamentos: items,
    };
  });

  res.json({ workbenches: enriched });
});

app.get('/api/workbenches/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID de bancada inválido.' });
    return;
  }

  const bench = db
    .prepare(
      `SELECT w.*, u.nome_completo as tecnico_atual_nome, u.matricula as tecnico_atual_matricula
       FROM workbenches w
       LEFT JOIN users u ON u.id = w.tecnico_atual_id
       WHERE w.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!bench) {
    res.status(404).json({ error: 'Bancada não encontrada.' });
    return;
  }

  const equipments = db
    .prepare(
      `SELECT e.*, uc.nome_completo as tecnico_cadastro_nome, ua.nome_completo as tecnico_atual_nome
       FROM equipments e
       LEFT JOIN users uc ON uc.id = e.tecnico_cadastro_id
       LEFT JOIN users ua ON ua.id = e.tecnico_atual_id
       WHERE e.bancada_id = ? AND e.status_geral = 'ativo'
       ORDER BY e.data_entrada ASC`
    )
    .all(id);

  res.json({ workbench: bench, equipments });
});

app.post(
  '/api/workbenches',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (req: AuthedRequest, res: Response) => {
    const nome = sanitizeString(req.body?.nome, 80);
    const descricao = sanitizeString(req.body?.descricao, 300);
    const status = req.body?.status === 'inativa' ? 'inativa' : 'ativa';

    if (!nome) {
      res.status(400).json({ error: 'Informe o nome da bancada.' });
      return;
    }

    const dup = db.prepare('SELECT id FROM workbenches WHERE LOWER(nome) = ?').get(nome.toLowerCase());
    if (dup) {
      res.status(409).json({ error: 'Já existe uma bancada com este nome.' });
      return;
    }

    const now = new Date().toISOString();
    const info = db
      .prepare('INSERT INTO workbenches (nome, descricao, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(nome, descricao, status, now, now);

    res.status(201).json({
      id: Number(info.lastInsertRowid),
      nome,
      descricao,
      status,
      tecnico_atual_id: null,
      equipamentos_count: 0,
      equipamentos: [],
    });
  }
);

app.put(
  '/api/workbenches/:id',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM workbenches WHERE id = ?').get(id) as
      | { id: number; nome: string; descricao: string; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Bancada não encontrada.' });
      return;
    }

    const nome = sanitizeString(req.body?.nome, 80) || existing.nome;
    const descricao = typeof req.body?.descricao === 'string' ? sanitizeString(req.body.descricao, 300) : existing.descricao;
    const status = req.body?.status === 'inativa' ? 'inativa' : req.body?.status === 'ativa' ? 'ativa' : existing.status;

    if (status === 'inativa') {
      const activeCount = db
        .prepare("SELECT COUNT(*) as cnt FROM equipments WHERE bancada_id = ? AND status_geral = 'ativo'")
        .get(id) as { cnt: number };
      if (activeCount.cnt > 0) {
        res.status(409).json({
          error: 'Não é possível desativar a bancada enquanto houver equipamentos vinculados a ela.',
        });
        return;
      }
    }

    const dup = db
      .prepare('SELECT id FROM workbenches WHERE LOWER(nome) = ? AND id != ?')
      .get(nome.toLowerCase(), id);
    if (dup) {
      res.status(409).json({ error: 'Já existe outra bancada com este nome.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE workbenches SET nome = ?, descricao = ?, status = ?, updated_at = ? WHERE id = ?').run(
      nome,
      descricao,
      status,
      now,
      id
    );
    if (status === 'inativa') {
      db.prepare('UPDATE workbenches SET tecnico_atual_id = NULL, turno_iniciado_em = NULL WHERE id = ?').run(id);
    }

    res.json({ id, nome, descricao, status, updated_at: now });
  }
);

app.delete(
  '/api/workbenches/:id',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM workbenches WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Bancada não encontrada.' });
      return;
    }

    const activeCount = db
      .prepare("SELECT COUNT(*) as cnt FROM equipments WHERE bancada_id = ? AND status_geral = 'ativo'")
      .get(id) as { cnt: number };
    if (activeCount.cnt > 0) {
      res.status(409).json({
        error: 'A bancada não está vazia. Libere ou transfira os equipamentos antes de excluí-la.',
      });
      return;
    }

    const deleteTx = db.transaction(() => {
      db.prepare('UPDATE equipment_evolutions SET bancada_id = NULL WHERE bancada_id = ?').run(id);
      db.prepare('UPDATE equipments SET bancada_ultima_id = NULL WHERE bancada_ultima_id = ?').run(id);
      db.prepare('DELETE FROM workbenches WHERE id = ?').run(id);
    });
    deleteTx();

    res.json({ ok: true });
  }
);

app.post('/api/workbenches/:id/assume', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const bench = db.prepare('SELECT id, nome, status FROM workbenches WHERE id = ?').get(id) as
    | { id: number; nome: string; status: string }
    | undefined;
  if (!bench) {
    res.status(404).json({ error: 'Bancada não encontrada.' });
    return;
  }
  if (bench.status !== 'ativa') {
    res.status(400).json({ error: 'Esta bancada está desativada.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE workbenches SET tecnico_atual_id = ?, turno_iniciado_em = ?, updated_at = ? WHERE id = ?'
  ).run(req.user!.id, now, now, id);

  db.prepare(
    "UPDATE equipments SET tecnico_atual_id = ?, updated_at = ? WHERE bancada_id = ? AND status_geral = 'ativo'"
  ).run(req.user!.id, now, id);

  res.json({
    ok: true,
    message: `Você assumiu a ${bench.nome}. Todos os equipamentos vinculados foram mantidos.`,
  });
});

app.post('/api/workbenches/:id/leave', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const bench = db.prepare('SELECT id, tecnico_atual_id FROM workbenches WHERE id = ?').get(id) as
    | { id: number; tecnico_atual_id: number | null }
    | undefined;
  if (!bench) {
    res.status(404).json({ error: 'Bancada não encontrada.' });
    return;
  }

  if (
    bench.tecnico_atual_id !== req.user!.id &&
    req.user!.perfil !== 'Administrador' &&
    req.user!.perfil !== 'Gerente'
  ) {
    res.status(403).json({ error: 'Apenas o técnico atual ou gestor pode encerrar este turno.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE workbenches SET tecnico_atual_id = NULL, turno_iniciado_em = NULL, updated_at = ? WHERE id = ?').run(
    now,
    id
  );
  res.json({ ok: true, message: 'Turno encerrado. Os equipamentos permanecem vinculados à bancada.' });
});

// ==================== EQUIPMENTS ====================

app.get('/api/equipments', requireAuth, (req: AuthedRequest, res: Response) => {
  const q = sanitizeString(req.query.q, 120).toLowerCase();
  const statusGeral = sanitizeString(req.query.status_geral, 30);
  const bancadaId = Number(req.query.bancada_id || 0);
  const tecnicoId = Number(req.query.tecnico_id || 0);
  const tipoItem = sanitizeString(req.query.tipo_item, 60);
  const destino = sanitizeString(req.query.destino, 60);
  const situacao = sanitizeString(req.query.situacao_atual, 60);

  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (statusGeral === 'ativo' || statusGeral === 'liberado') {
    where.push('e.status_geral = ?');
    params.push(statusGeral);
  }
  if (bancadaId > 0) {
    where.push('(e.bancada_id = ? OR e.bancada_ultima_id = ?)');
    params.push(bancadaId, bancadaId);
  }
  if (tecnicoId > 0) {
    where.push('(e.tecnico_atual_id = ? OR e.tecnico_cadastro_id = ? OR e.tecnico_liberacao_id = ?)');
    params.push(tecnicoId, tecnicoId, tecnicoId);
  }
  if (tipoItem) {
    where.push('e.tipo_item = ?');
    params.push(tipoItem);
  }
  if (destino) {
    where.push('e.destino = ?');
    params.push(destino);
  }
  if (situacao) {
    where.push('e.situacao_atual = ?');
    params.push(situacao);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(`(
      LOWER(e.codigo) LIKE ? OR
      LOWER(e.patrimonio) LIKE ? OR
      LOWER(e.numero_serie) LIKE ? OR
      LOWER(e.descricao) LIKE ? OR
      LOWER(e.tipo_item) LIKE ? OR
      LOWER(e.marca) LIKE ? OR
      LOWER(e.modelo) LIKE ? OR
      LOWER(e.unidade_origem) LIKE ? OR
      LOWER(COALESCE(w.nome, e.bancada_ultima_nome)) LIKE ? OR
      LOWER(COALESCE(ua.nome_completo, uc.nome_completo)) LIKE ?
    )`);
    for (let i = 0; i < 10; i++) params.push(like);
  }

  const sql = `
    SELECT e.*,
           COALESCE(w.nome, e.bancada_ultima_nome) as bancada_nome,
           uc.nome_completo as tecnico_cadastro_nome,
           ua.nome_completo as tecnico_atual_nome,
           ul.nome_completo as tecnico_liberacao_nome,
           (SELECT COUNT(*) FROM equipment_evolutions ev WHERE ev.equipment_id = e.id) as evolucoes_count
    FROM equipments e
    LEFT JOIN workbenches w ON w.id = e.bancada_id
    LEFT JOIN users uc ON uc.id = e.tecnico_cadastro_id
    LEFT JOIN users ua ON ua.id = e.tecnico_atual_id
    LEFT JOIN users ul ON ul.id = e.tecnico_liberacao_id
    WHERE ${where.join(' AND ')}
    ORDER BY CASE WHEN e.status_geral = 'ativo' THEN 0 ELSE 1 END, e.updated_at DESC
    LIMIT 300
  `;

  const equipments = db.prepare(sql).all(...params);
  res.json({ equipments });
});

app.get('/api/equipments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const equipment = db
    .prepare(
      `SELECT e.*,
              COALESCE(w.nome, e.bancada_ultima_nome) as bancada_nome,
              uc.nome_completo as tecnico_cadastro_nome,
              ua.nome_completo as tecnico_atual_nome,
              ul.nome_completo as tecnico_liberacao_nome
       FROM equipments e
       LEFT JOIN workbenches w ON w.id = e.bancada_id
       LEFT JOIN users uc ON uc.id = e.tecnico_cadastro_id
       LEFT JOIN users ua ON ua.id = e.tecnico_atual_id
       LEFT JOIN users ul ON ul.id = e.tecnico_liberacao_id
       WHERE e.id = ?`
    )
    .get(id);

  if (!equipment) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }

  const evolutions = db
    .prepare(
      `SELECT ev.*, u.matricula as tecnico_matricula
       FROM equipment_evolutions ev
       LEFT JOIN users u ON u.id = ev.user_id
       WHERE ev.equipment_id = ?
       ORDER BY ev.created_at ASC, ev.id ASC`
    )
    .all(id);

  res.json({ equipment, evolutions });
});

app.post('/api/equipments', requireAuth, (req: AuthedRequest, res: Response) => {
  const bancada_id = Number(req.body?.bancada_id);
  const tipo_item = sanitizeString(req.body?.tipo_item, 60);
  const categoria = sanitizeString(req.body?.categoria, 60);
  const descricao = sanitizeString(req.body?.descricao, 240);
  const marca = sanitizeString(req.body?.marca, 80);
  const modelo = sanitizeString(req.body?.modelo, 80);
  const patrimonio = sanitizeString(req.body?.patrimonio, 60);
  const numero_serie = sanitizeString(req.body?.numero_serie, 80);
  const unidade_origem = sanitizeString(req.body?.unidade_origem, 120);
  const problema_apresentado = sanitizeString(req.body?.problema_apresentado, 1000);
  const observacoes = sanitizeString(req.body?.observacoes, 1000);
  const data_entrada_raw = sanitizeString(req.body?.data_entrada, 40);

  if (!Number.isInteger(bancada_id) || bancada_id <= 0) {
    res.status(400).json({ error: 'Selecione uma bancada válida para vincular o equipamento.' });
    return;
  }

  if (!tipo_item || !categoria || !descricao || !unidade_origem || !problema_apresentado) {
    res.status(400).json({
      error: 'Preencha os campos obrigatórios: Tipo de item, Categoria, Descrição, Unidade de origem e Problema.',
    });
    return;
  }

  const bench = db.prepare('SELECT id, nome, status, tecnico_atual_id FROM workbenches WHERE id = ?').get(bancada_id) as
    | { id: number; nome: string; status: string; tecnico_atual_id: number | null }
    | undefined;
  if (!bench) {
    res.status(404).json({ error: 'Bancada não encontrada.' });
    return;
  }
  if (bench.status !== 'ativa') {
    res.status(400).json({ error: 'Não é possível cadastrar equipamentos em uma bancada desativada.' });
    return;
  }

  if (patrimonio) {
    const dupPatrimonio = db
      .prepare('SELECT id, codigo, status_geral FROM equipments WHERE LOWER(TRIM(patrimonio)) = LOWER(TRIM(?))')
      .get(patrimonio) as { id: number; codigo: string; status_geral: string } | undefined;
    if (dupPatrimonio) {
      res.status(409).json({
        error: `Já existe um equipamento cadastrado com o patrimônio "${patrimonio}" (Código ${dupPatrimonio.codigo}).`,
        existingEquipmentId: dupPatrimonio.id,
      });
      return;
    }
  }

  const now = new Date().toISOString();
  let data_entrada = now;
  if (data_entrada_raw) {
    const parsed = new Date(data_entrada_raw);
    if (!Number.isNaN(parsed.getTime())) {
      data_entrada = parsed.toISOString();
    }
  }

  const createTx = db.transaction(() => {
    const codigo = generateEquipmentCode();
    const tecnicoAtualId = bench.tecnico_atual_id ?? req.user!.id;

    const info = db
      .prepare(
        `INSERT INTO equipments (
          codigo, bancada_id, bancada_ultima_id, bancada_ultima_nome,
          tipo_item, categoria, descricao, marca, modelo, patrimonio, numero_serie,
          unidade_origem, problema_apresentado, data_entrada,
          tecnico_cadastro_id, tecnico_atual_id, observacoes,
          situacao_atual, status_geral, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Em análise', 'ativo', ?, ?)`
      )
      .run(
        codigo,
        bench.id,
        bench.id,
        bench.nome,
        tipo_item,
        categoria,
        descricao,
        marca,
        modelo,
        patrimonio,
        numero_serie,
        unidade_origem,
        problema_apresentado,
        data_entrada,
        req.user!.id,
        tecnicoAtualId,
        observacoes,
        now,
        now
      );

    const eqId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO equipment_evolutions (
        equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
        tipo_registro, descricao_servico, situacao_atual,
        o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'entrada', ?, 'Em análise', ?, ?, ?, ?)`
    ).run(
      eqId,
      bench.id,
      bench.nome,
      req.user!.id,
      req.user!.nome_completo,
      `Entrada registrada na ${bench.nome}.`,
      'Equipamento recebido e vinculado à bancada para diagnóstico inicial.',
      'Realizar análise técnica do problema relatado.',
      observacoes || `Problema relatado: ${problema_apresentado}`,
      now
    );

    if (!bench.tecnico_atual_id) {
      db.prepare('UPDATE workbenches SET tecnico_atual_id = ?, turno_iniciado_em = ?, updated_at = ? WHERE id = ?').run(
        req.user!.id,
        now,
        now,
        bench.id
      );
    }

    return { id: eqId, codigo };
  });

  const created = createTx();
  res.status(201).json(created);
});

app.put('/api/equipments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM equipments WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }

  const tipo_item = sanitizeString(req.body?.tipo_item, 60) || String(existing.tipo_item);
  const categoria = sanitizeString(req.body?.categoria, 60) || String(existing.categoria);
  const descricao = sanitizeString(req.body?.descricao, 240) || String(existing.descricao);
  const marca = typeof req.body?.marca === 'string' ? sanitizeString(req.body.marca, 80) : String(existing.marca);
  const modelo = typeof req.body?.modelo === 'string' ? sanitizeString(req.body.modelo, 80) : String(existing.modelo);
  const patrimonio =
    typeof req.body?.patrimonio === 'string' ? sanitizeString(req.body.patrimonio, 60) : String(existing.patrimonio);
  const numero_serie =
    typeof req.body?.numero_serie === 'string'
      ? sanitizeString(req.body.numero_serie, 80)
      : String(existing.numero_serie);
  const unidade_origem = sanitizeString(req.body?.unidade_origem, 120) || String(existing.unidade_origem);
  const problema_apresentado =
    sanitizeString(req.body?.problema_apresentado, 1000) || String(existing.problema_apresentado);
  const observacoes =
    typeof req.body?.observacoes === 'string'
      ? sanitizeString(req.body.observacoes, 1000)
      : String(existing.observacoes);

  if (patrimonio) {
    const dup = db
      .prepare('SELECT id, codigo FROM equipments WHERE LOWER(TRIM(patrimonio)) = LOWER(TRIM(?)) AND id != ?')
      .get(patrimonio, id) as { id: number; codigo: string } | undefined;
    if (dup) {
      res.status(409).json({
        error: `Já existe outro equipamento com o patrimônio "${patrimonio}" (${dup.codigo}).`,
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE equipments SET
        tipo_item = ?, categoria = ?, descricao = ?, marca = ?, modelo = ?,
        patrimonio = ?, numero_serie = ?, unidade_origem = ?, problema_apresentado = ?,
        observacoes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      tipo_item,
      categoria,
      descricao,
      marca,
      modelo,
      patrimonio,
      numero_serie,
      unidade_origem,
      problema_apresentado,
      observacoes,
      now,
      id
    );

    db.prepare(
      `INSERT INTO equipment_evolutions (
        equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
        tipo_registro, descricao_servico, situacao_atual,
        o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'auditoria', ?, ?, ?, '', ?, ?)`
    ).run(
      id,
      existing.bancada_id ?? existing.bancada_ultima_id ?? null,
      String(existing.bancada_ultima_nome || ''),
      req.user!.id,
      req.user!.nome_completo,
      'Atualização cadastral dos dados do equipamento.',
      String(existing.situacao_atual),
      'Dados cadastrais revisados no sistema.',
      `Alterado por ${req.user!.nome_completo}.`,
      now
    );
  });
  updateTx();

  res.json({ ok: true });
});

app.post('/api/equipments/:id/evolutions', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const equipment = db
    .prepare(
      `SELECT e.*, w.nome as bancada_nome
       FROM equipments e
       LEFT JOIN workbenches w ON w.id = e.bancada_id
       WHERE e.id = ?`
    )
    .get(id) as
    | {
        id: number;
        status_geral: string;
        bancada_id: number | null;
        bancada_nome: string | null;
        bancada_ultima_nome: string;
        situacao_atual: string;
      }
    | undefined;

  if (!equipment) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }

  const tipo_registro = req.body?.tipo_registro === 'auditoria' ? 'auditoria' : 'evolucao';
  const referencia_evolucao_id = req.body?.referencia_evolucao_id ? Number(req.body.referencia_evolucao_id) : null;
  const descricao_servico = sanitizeString(req.body?.descricao_servico, 1000);
  const situacao_atual = sanitizeString(req.body?.situacao_atual, 60);
  const o_que_foi_realizado = sanitizeString(req.body?.o_que_foi_realizado, 1000);
  const o_que_falta_fazer = sanitizeString(req.body?.o_que_falta_fazer, 1000);
  const observacoes = sanitizeString(req.body?.observacoes, 1000);

  if (equipment.status_geral === 'liberado' && tipo_registro !== 'auditoria') {
    res.status(400).json({
      error: 'Equipamento já foi liberado. Apenas registros de auditoria/correção podem ser adicionados ao histórico.',
    });
    return;
  }

  if (!descricao_servico || !o_que_foi_realizado) {
    res.status(400).json({
      error: 'Informe a descrição do serviço executado e o que foi realizado.',
    });
    return;
  }

  const finalSituation =
    equipment.status_geral === 'liberado'
      ? 'Liberado'
      : VALID_SITUATIONS.includes(situacao_atual as (typeof VALID_SITUATIONS)[number])
      ? situacao_atual
      : equipment.situacao_atual;

  const now = new Date().toISOString();
  const bancadaNome = equipment.bancada_nome || equipment.bancada_ultima_nome || 'Histórico';

  const insertTx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO equipment_evolutions (
          equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
          tipo_registro, referencia_evolucao_id, descricao_servico, situacao_atual,
          o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        equipment.bancada_id,
        bancadaNome,
        req.user!.id,
        req.user!.nome_completo,
        tipo_registro,
        referencia_evolucao_id,
        descricao_servico,
        finalSituation,
        o_que_foi_realizado,
        o_que_falta_fazer,
        observacoes,
        now
      );

    if (equipment.status_geral === 'ativo') {
      db.prepare('UPDATE equipments SET situacao_atual = ?, tecnico_atual_id = ?, updated_at = ? WHERE id = ?').run(
        finalSituation,
        req.user!.id,
        now,
        id
      );
      if (equipment.bancada_id) {
        db.prepare('UPDATE workbenches SET tecnico_atual_id = COALESCE(tecnico_atual_id, ?), updated_at = ? WHERE id = ?').run(
          req.user!.id,
          now,
          equipment.bancada_id
        );
      }
    }

    return Number(info.lastInsertRowid);
  });

  const evolutionId = insertTx();
  res.status(201).json({ id: evolutionId, created_at: now });
});

app.post('/api/equipments/:id/transfer', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const novaBancadaId = Number(req.body?.bancada_id);
  const motivo = sanitizeString(req.body?.motivo, 400);

  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(novaBancadaId) || novaBancadaId <= 0) {
    res.status(400).json({ error: 'Informe equipamento e bancada de destino válidos.' });
    return;
  }

  const equipment = db
    .prepare(
      `SELECT e.id, e.status_geral, e.bancada_id, e.situacao_atual, w.nome as bancada_atual_nome
       FROM equipments e
       LEFT JOIN workbenches w ON w.id = e.bancada_id
       WHERE e.id = ?`
    )
    .get(id) as
    | {
        id: number;
        status_geral: string;
        bancada_id: number | null;
        situacao_atual: string;
        bancada_atual_nome: string | null;
      }
    | undefined;

  if (!equipment) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }
  if (equipment.status_geral !== 'ativo') {
    res.status(400).json({ error: 'Equipamento liberado não pode ser transferido entre bancadas.' });
    return;
  }
  if (equipment.bancada_id === novaBancadaId) {
    res.status(400).json({ error: 'O equipamento já está nesta bancada.' });
    return;
  }

  const targetBench = db.prepare('SELECT id, nome, status FROM workbenches WHERE id = ?').get(novaBancadaId) as
    | { id: number; nome: string; status: string }
    | undefined;
  if (!targetBench || targetBench.status !== 'ativa') {
    res.status(400).json({ error: 'Bancada de destino inválida ou desativada.' });
    return;
  }

  const now = new Date().toISOString();
  const transferTx = db.transaction(() => {
    db.prepare(
      `UPDATE equipments SET
        bancada_id = ?, bancada_ultima_id = ?, bancada_ultima_nome = ?,
        tecnico_atual_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(targetBench.id, targetBench.id, targetBench.nome, req.user!.id, now, id);

    db.prepare(
      `INSERT INTO equipment_evolutions (
        equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
        tipo_registro, descricao_servico, situacao_atual,
        o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'transferencia', ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      targetBench.id,
      targetBench.nome,
      req.user!.id,
      req.user!.nome_completo,
      `Transferência de bancada: ${equipment.bancada_atual_nome || 'Origem'} → ${targetBench.nome}.`,
      equipment.situacao_atual,
      `Equipamento movido para ${targetBench.nome} preservando histórico anterior.`,
      'Dar continuidade ao atendimento na nova bancada.',
      motivo || 'Reorganização de bancada.',
      now
    );
  });
  transferTx();

  res.json({ ok: true, message: `Equipamento transferido para ${targetBench.nome}.` });
});

app.post('/api/equipments/:id/release', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const destino = sanitizeString(req.body?.destino, 60) as (typeof VALID_DESTINATIONS)[number];
  const observacao_liberacao = sanitizeString(req.body?.observacao_liberacao, 1000);
  const localizacao_estoque = sanitizeString(req.body?.localizacao_estoque, 120) || 'Almoxarifado TI';
  const condicaoRaw = sanitizeString(req.body?.condicao_estoque, 40);
  const condicao_estoque = VALID_INVENTORY_CONDITIONS.includes(
    condicaoRaw as (typeof VALID_INVENTORY_CONDITIONS)[number]
  )
    ? condicaoRaw
    : 'Revisado / Reparado';

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  if (!VALID_DESTINATIONS.includes(destino)) {
    res.status(400).json({
      error: 'É obrigatório escolher um destino válido para liberar o equipamento.',
    });
    return;
  }

  const equipment = db
    .prepare(
      `SELECT e.id, e.codigo, e.status_geral, e.bancada_id, e.bancada_ultima_nome,
              e.tipo_item, e.categoria, e.descricao, e.marca, e.modelo,
              e.patrimonio, e.numero_serie, e.observacoes,
              w.nome as bancada_nome
       FROM equipments e
       LEFT JOIN workbenches w ON w.id = e.bancada_id
       WHERE e.id = ?`
    )
    .get(id) as
    | {
        id: number;
        codigo: string;
        status_geral: string;
        bancada_id: number | null;
        bancada_ultima_nome: string;
        tipo_item: string;
        categoria: string;
        descricao: string;
        marca: string;
        modelo: string;
        patrimonio: string;
        numero_serie: string;
        observacoes: string;
        bancada_nome: string | null;
      }
    | undefined;

  if (!equipment) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }
  if (equipment.status_geral === 'liberado') {
    res.status(400).json({ error: 'Este equipamento já foi liberado anteriormente.' });
    return;
  }

  const now = new Date().toISOString();
  const bancadaNome = equipment.bancada_nome || equipment.bancada_ultima_nome || '';

  const releaseTx = db.transaction(() => {
    let inventoryItemId: number | null = null;
    let inventoryCodigo: string | null = null;

    db.prepare(
      `UPDATE equipments SET
        bancada_id = NULL,
        bancada_ultima_nome = ?,
        situacao_atual = 'Liberado',
        status_geral = 'liberado',
        destino = ?,
        data_saida = ?,
        tecnico_liberacao_id = ?,
        observacao_liberacao = ?,
        updated_at = ?
       WHERE id = ?`
    ).run(bancadaNome, destino, now, req.user!.id, observacao_liberacao, now, id);

    if (destino === 'Estoque') {
      inventoryCodigo = generateInventoryCode();
      const obsItem = [
        `Originado da ${bancadaNome || 'bancada'} (${equipment.codigo}).`,
        observacao_liberacao || equipment.observacoes,
      ]
        .filter(Boolean)
        .join(' ');

      const invInfo = db
        .prepare(
          `INSERT INTO inventory_items (
            codigo, origem, equipment_id, nome, tipo_item, categoria, marca, modelo,
            patrimonio, numero_serie, quantidade, quantidade_minima, localizacao,
            condicao, status, ultima_conferencia_em, conferido_por_nome, observacoes,
            criado_por_id, created_at, updated_at
          ) VALUES (?, 'bancada', ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, 'disponivel', ?, ?, ?, ?, ?, ?)`
        )
        .run(
          inventoryCodigo,
          equipment.id,
          equipment.descricao,
          equipment.tipo_item,
          equipment.categoria,
          equipment.marca || '',
          equipment.modelo || '',
          equipment.patrimonio || '',
          equipment.numero_serie || '',
          localizacao_estoque,
          condicao_estoque,
          now,
          req.user!.nome_completo,
          obsItem,
          req.user!.id,
          now,
          now
        );

      inventoryItemId = Number(invInfo.lastInsertRowid);

      db.prepare(
        `INSERT INTO inventory_movements (
          inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
          motivo, usuario_id, usuario_nome, created_at
        ) VALUES (?, 'entrada_bancada', 1, 0, 1, ?, ?, ?, ?)`
      ).run(
        inventoryItemId,
        `Recebido da ${bancadaNome || 'bancada'} (${equipment.codigo}) — Condição: ${condicao_estoque}`,
        req.user!.id,
        req.user!.nome_completo,
        now
      );
    }

    const evoDescricao =
      destino === 'Estoque' && inventoryCodigo
        ? `Equipamento liberado da ${bancadaNome || 'bancada'} e enviado para o Estoque (${inventoryCodigo} · ${localizacao_estoque}).`
        : `Equipamento liberado da ${bancadaNome || 'bancada'} com destino: ${destino}.`;

    db.prepare(
      `INSERT INTO equipment_evolutions (
        equipment_id, bancada_id, bancada_nome, user_id, tecnico_nome,
        tipo_registro, descricao_servico, situacao_atual,
        o_que_foi_realizado, o_que_falta_fazer, observacoes, created_at
      ) VALUES (?, ?, ?, ?, ?, 'liberacao', ?, 'Liberado', ?, '', ?, ?)`
    ).run(
      id,
      equipment.bancada_id,
      bancadaNome,
      req.user!.id,
      req.user!.nome_completo,
      evoDescricao,
      `Saída registrada por ${req.user!.nome_completo}.`,
      observacao_liberacao || (destino === 'Estoque' ? `Alocado em ${localizacao_estoque}.` : 'Liberação concluída.'),
      now
    );

    return { inventoryItemId, inventoryCodigo };
  });

  const result = releaseTx();
  res.json({ ok: true, data_saida: now, destino, ...result });
});

app.delete('/api/equipments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const equipment = db
    .prepare('SELECT id, bancada_id, status_geral FROM equipments WHERE id = ?')
    .get(id) as { id: number; bancada_id: number | null; status_geral: string } | undefined;

  if (!equipment) {
    res.status(404).json({ error: 'Equipamento não encontrado.' });
    return;
  }

  if (equipment.status_geral === 'ativo' || equipment.bancada_id !== null) {
    res.status(409).json({
      error:
        'Equipamento vinculado a uma bancada não pode ser excluído diretamente. Para retirá-lo, utilize Liberar Equipamento escolhendo um destino.',
    });
    return;
  }

  if (req.user!.perfil !== 'Administrador') {
    res.status(403).json({ error: 'Apenas administradores podem excluir registros históricos.' });
    return;
  }

  db.prepare('DELETE FROM equipments WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ==================== GLOBAL TIMELINE / HISTORY ====================

app.get('/api/evolutions', requireAuth, (req: AuthedRequest, res: Response) => {
  const q = sanitizeString(req.query.q, 120).toLowerCase();
  const tipo = sanitizeString(req.query.tipo_registro, 30);
  const tecnicoId = Number(req.query.tecnico_id || 0);

  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (tipo) {
    where.push('ev.tipo_registro = ?');
    params.push(tipo);
  }
  if (tecnicoId > 0) {
    where.push('ev.user_id = ?');
    params.push(tecnicoId);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(`(
      LOWER(e.codigo) LIKE ? OR
      LOWER(e.patrimonio) LIKE ? OR
      LOWER(e.descricao) LIKE ? OR
      LOWER(ev.tecnico_nome) LIKE ? OR
      LOWER(ev.descricao_servico) LIKE ? OR
      LOWER(ev.o_que_foi_realizado) LIKE ?
    )`);
    for (let i = 0; i < 6; i++) params.push(like);
  }

  const rows = db
    .prepare(
      `SELECT ev.*, e.codigo as equipamento_codigo, e.descricao as equipamento_descricao,
              e.tipo_item as equipamento_tipo, e.patrimonio as equipamento_patrimonio,
              e.status_geral as equipamento_status
       FROM equipment_evolutions ev
       JOIN equipments e ON e.id = ev.equipment_id
       WHERE ${where.join(' AND ')}
       ORDER BY ev.created_at DESC, ev.id DESC
       LIMIT 200`
    )
    .all(...params);

  res.json({ evolutions: rows });
});

// ==================== INVENTORY (ESTOQUE & INVENTÁRIO) ====================

app.get('/api/inventory', requireAuth, (req: AuthedRequest, res: Response) => {
  const q = sanitizeString(req.query.q, 120).toLowerCase();
  const tipoItem = sanitizeString(req.query.tipo_item, 60);
  const categoria = sanitizeString(req.query.categoria, 60);
  const origem = sanitizeString(req.query.origem, 30);
  const condicao = sanitizeString(req.query.condicao, 40);
  const status = sanitizeString(req.query.status, 30);
  const localizacao = sanitizeString(req.query.localizacao, 120);
  const estoqueBaixo = req.query.estoque_baixo === '1';
  const conferencia = sanitizeString(req.query.conferencia, 20);

  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (tipoItem) {
    where.push('i.tipo_item = ?');
    params.push(tipoItem);
  }
  if (categoria) {
    where.push('i.categoria = ?');
    params.push(categoria);
  }
  if (origem === 'cadastro_manual' || origem === 'bancada') {
    where.push('i.origem = ?');
    params.push(origem);
  }
  if (condicao) {
    where.push('i.condicao = ?');
    params.push(condicao);
  }
  if (status) {
    where.push('i.status = ?');
    params.push(status);
  }
  if (localizacao) {
    where.push('i.localizacao = ?');
    params.push(localizacao);
  }
  if (estoqueBaixo) {
    where.push('i.quantidade_minima > 0 AND i.quantidade <= i.quantidade_minima');
  }
  const thresholdIso = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  if (conferencia === 'pendente') {
    where.push('(i.ultima_conferencia_em IS NULL OR i.ultima_conferencia_em < ?)');
    params.push(thresholdIso);
  } else if (conferencia === 'conferido') {
    where.push('(i.ultima_conferencia_em IS NOT NULL AND i.ultima_conferencia_em >= ?)');
    params.push(thresholdIso);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(`(
      LOWER(i.codigo) LIKE ? OR
      LOWER(i.nome) LIKE ? OR
      LOWER(i.tipo_item) LIKE ? OR
      LOWER(i.categoria) LIKE ? OR
      LOWER(i.marca) LIKE ? OR
      LOWER(i.modelo) LIKE ? OR
      LOWER(i.patrimonio) LIKE ? OR
      LOWER(i.numero_serie) LIKE ? OR
      LOWER(i.localizacao) LIKE ? OR
      LOWER(COALESCE(e.codigo, '')) LIKE ?
    )`);
    for (let k = 0; k < 10; k++) params.push(like);
  }

  const items = db
    .prepare(
      `SELECT i.*,
              e.codigo as equipment_codigo,
              u.nome_completo as criado_por_nome
       FROM inventory_items i
       LEFT JOIN equipments e ON e.id = i.equipment_id
       LEFT JOIN users u ON u.id = i.criado_por_id
       WHERE ${where.join(' AND ')}
       ORDER BY i.updated_at DESC, i.id DESC
       LIMIT 500`
    )
    .all(...params);

  const summary = db
    .prepare(
      `SELECT
        COUNT(*) as total_registros,
        COALESCE(SUM(quantidade), 0) as total_unidades,
        COALESCE(SUM(CASE WHEN status = 'disponivel' THEN quantidade ELSE 0 END), 0) as disponiveis_unidades,
        SUM(CASE WHEN quantidade_minima > 0 AND quantidade <= quantidade_minima THEN 1 ELSE 0 END) as estoque_baixo_count,
        SUM(CASE WHEN origem = 'bancada' THEN 1 ELSE 0 END) as vindos_bancada,
        SUM(CASE WHEN ultima_conferencia_em IS NULL OR ultima_conferencia_em < ? THEN 1 ELSE 0 END) as pendentes_conferencia
       FROM inventory_items`
    )
    .get(thresholdIso);

  const localizacoes = (
    db
      .prepare(
        "SELECT DISTINCT localizacao FROM inventory_items WHERE TRIM(localizacao) != '' ORDER BY localizacao ASC"
      )
      .all() as Array<{ localizacao: string }>
  ).map((r) => r.localizacao);

  res.json({ items, summary, localizacoes });
});

app.get('/api/inventory-movements/all', requireAuth, (req: AuthedRequest, res: Response) => {
  const q = sanitizeString(req.query.q, 120).toLowerCase();
  const tipo = sanitizeString(req.query.tipo, 30);

  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (tipo) {
    where.push('m.tipo = ?');
    params.push(tipo);
  }
  if (q) {
    const like = `%${q}%`;
    where.push(`(
      LOWER(i.codigo) LIKE ? OR
      LOWER(i.nome) LIKE ? OR
      LOWER(m.motivo) LIKE ? OR
      LOWER(m.usuario_nome) LIKE ?
    )`);
    for (let k = 0; k < 4; k++) params.push(like);
  }

  const movements = db
    .prepare(
      `SELECT m.*, i.codigo as item_codigo, i.nome as item_nome, i.tipo_item as item_tipo
       FROM inventory_movements m
       JOIN inventory_items i ON i.id = m.inventory_item_id
       WHERE ${where.join(' AND ')}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 200`
    )
    .all(...params);

  res.json({ movements });
});

app.get('/api/inventory/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const item = db
    .prepare(
      `SELECT i.*, e.codigo as equipment_codigo, u.nome_completo as criado_por_nome
       FROM inventory_items i
       LEFT JOIN equipments e ON e.id = i.equipment_id
       LEFT JOIN users u ON u.id = i.criado_por_id
       WHERE i.id = ?`
    )
    .get(id);

  if (!item) {
    res.status(404).json({ error: 'Item de estoque não encontrado.' });
    return;
  }

  const movements = db
    .prepare(
      `SELECT * FROM inventory_movements
       WHERE inventory_item_id = ?
       ORDER BY created_at DESC, id DESC`
    )
    .all(id);

  res.json({ item, movements });
});

app.post('/api/inventory', requireAuth, (req: AuthedRequest, res: Response) => {
  const nome = sanitizeString(req.body?.nome, 200);
  const tipo_item = sanitizeString(req.body?.tipo_item, 60);
  const categoria = sanitizeString(req.body?.categoria, 60);
  const marca = sanitizeString(req.body?.marca, 80);
  const modelo = sanitizeString(req.body?.modelo, 80);
  const patrimonio = sanitizeString(req.body?.patrimonio, 60);
  const numero_serie = sanitizeString(req.body?.numero_serie, 80);
  const quantidade = Math.max(0, Math.floor(Number(req.body?.quantidade ?? 1)));
  const quantidade_minima = Math.max(0, Math.floor(Number(req.body?.quantidade_minima ?? 0)));
  const localizacao = sanitizeString(req.body?.localizacao, 120) || 'Almoxarifado TI';
  const condicaoRaw = sanitizeString(req.body?.condicao, 40);
  const condicao = VALID_INVENTORY_CONDITIONS.includes(
    condicaoRaw as (typeof VALID_INVENTORY_CONDITIONS)[number]
  )
    ? condicaoRaw
    : 'Novo';
  const statusRaw = sanitizeString(req.body?.status, 30);
  const status = VALID_INVENTORY_STATUSES.includes(
    statusRaw as (typeof VALID_INVENTORY_STATUSES)[number]
  )
    ? statusRaw
    : 'disponivel';
  const observacoes = sanitizeString(req.body?.observacoes, 1000);

  if (!nome || !tipo_item || !categoria) {
    res.status(400).json({ error: 'Preencha Nome, Tipo do item e Categoria.' });
    return;
  }
  if (!Number.isFinite(quantidade) || !Number.isFinite(quantidade_minima)) {
    res.status(400).json({ error: 'Quantidades inválidas.' });
    return;
  }

  if (patrimonio) {
    const dupInv = db
      .prepare('SELECT id, codigo FROM inventory_items WHERE LOWER(TRIM(patrimonio)) = LOWER(TRIM(?))')
      .get(patrimonio) as { id: number; codigo: string } | undefined;
    if (dupInv) {
      res.status(409).json({
        error: `Já existe um item no estoque com o patrimônio "${patrimonio}" (${dupInv.codigo}).`,
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const createTx = db.transaction(() => {
    const codigo = generateInventoryCode();
    const info = db
      .prepare(
        `INSERT INTO inventory_items (
          codigo, origem, equipment_id, nome, tipo_item, categoria, marca, modelo,
          patrimonio, numero_serie, quantidade, quantidade_minima, localizacao,
          condicao, status, ultima_conferencia_em, conferido_por_nome, observacoes,
          criado_por_id, created_at, updated_at
        ) VALUES (?, 'cadastro_manual', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        codigo,
        nome,
        tipo_item,
        categoria,
        marca,
        modelo,
        patrimonio,
        numero_serie,
        quantidade,
        quantidade_minima,
        localizacao,
        condicao,
        status,
        now,
        req.user!.nome_completo,
        observacoes,
        req.user!.id,
        now,
        now
      );

    const newId = Number(info.lastInsertRowid);
    if (quantidade > 0) {
      db.prepare(
        `INSERT INTO inventory_movements (
          inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
          motivo, usuario_id, usuario_nome, created_at
        ) VALUES (?, 'entrada_manual', ?, 0, ?, ?, ?, ?, ?)`
      ).run(
        newId,
        quantidade,
        quantidade,
        observacoes || 'Cadastro inicial no estoque',
        req.user!.id,
        req.user!.nome_completo,
        now
      );
    }

    return { id: newId, codigo };
  });

  const created = createTx();
  res.status(201).json(created);
});

app.put('/api/inventory/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Item não encontrado.' });
    return;
  }

  const nome = sanitizeString(req.body?.nome, 200) || String(existing.nome);
  const tipo_item = sanitizeString(req.body?.tipo_item, 60) || String(existing.tipo_item);
  const categoria = sanitizeString(req.body?.categoria, 60) || String(existing.categoria);
  const marca = typeof req.body?.marca === 'string' ? sanitizeString(req.body.marca, 80) : String(existing.marca);
  const modelo = typeof req.body?.modelo === 'string' ? sanitizeString(req.body.modelo, 80) : String(existing.modelo);
  const patrimonio =
    typeof req.body?.patrimonio === 'string'
      ? sanitizeString(req.body.patrimonio, 60)
      : String(existing.patrimonio);
  const numero_serie =
    typeof req.body?.numero_serie === 'string'
      ? sanitizeString(req.body.numero_serie, 80)
      : String(existing.numero_serie);
  const localizacao = sanitizeString(req.body?.localizacao, 120) || String(existing.localizacao);
  const prevQty = Number(existing.quantidade);
  const quantidade =
    req.body?.quantidade !== undefined
      ? Math.max(0, Math.floor(Number(req.body.quantidade)))
      : prevQty;
  const quantidade_minima =
    req.body?.quantidade_minima !== undefined
      ? Math.max(0, Math.floor(Number(req.body.quantidade_minima)))
      : Number(existing.quantidade_minima);
  const condicao = VALID_INVENTORY_CONDITIONS.includes(req.body?.condicao)
    ? req.body.condicao
    : String(existing.condicao);
  const status = VALID_INVENTORY_STATUSES.includes(req.body?.status)
    ? req.body.status
    : String(existing.status);
  const observacoes =
    typeof req.body?.observacoes === 'string'
      ? sanitizeString(req.body.observacoes, 1000)
      : String(existing.observacoes);

  if (patrimonio) {
    const dupInv = db
      .prepare('SELECT id, codigo FROM inventory_items WHERE LOWER(TRIM(patrimonio)) = LOWER(TRIM(?)) AND id != ?')
      .get(patrimonio, id) as { id: number; codigo: string } | undefined;
    if (dupInv) {
      res.status(409).json({
        error: `Outro item do estoque já possui o patrimônio "${patrimonio}" (${dupInv.codigo}).`,
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE inventory_items SET
        nome = ?, tipo_item = ?, categoria = ?, marca = ?, modelo = ?,
        patrimonio = ?, numero_serie = ?, quantidade = ?, quantidade_minima = ?,
        localizacao = ?, condicao = ?, status = ?, observacoes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nome,
      tipo_item,
      categoria,
      marca,
      modelo,
      patrimonio,
      numero_serie,
      quantidade,
      quantidade_minima,
      localizacao,
      condicao,
      status,
      observacoes,
      now,
      id
    );

    if (quantidade !== prevQty) {
      db.prepare(
        `INSERT INTO inventory_movements (
          inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
          motivo, usuario_id, usuario_nome, created_at
        ) VALUES (?, 'ajuste_inventario', ?, ?, ?, 'Ajuste via edição cadastral', ?, ?, ?)`
      ).run(id, quantidade - prevQty, prevQty, quantidade, req.user!.id, req.user!.nome_completo, now);
    }
  });
  updateTx();

  res.json({ ok: true });
});

app.post('/api/inventory/:id/movement', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const tipo = sanitizeString(req.body?.tipo, 30);
  const quantidade = Math.floor(Number(req.body?.quantidade ?? 0));
  const motivo = sanitizeString(req.body?.motivo, 400);

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  if (!['entrada_manual', 'saida', 'ajuste_inventario'].includes(tipo)) {
    res.status(400).json({ error: 'Tipo de movimentação inválido.' });
    return;
  }
  if (!Number.isFinite(quantidade) || (tipo !== 'ajuste_inventario' && quantidade <= 0) || quantidade < 0) {
    res.status(400).json({ error: 'Informe uma quantidade válida.' });
    return;
  }

  const existing = db.prepare('SELECT id, quantidade, status FROM inventory_items WHERE id = ?').get(id) as
    | { id: number; quantidade: number; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Item não encontrado.' });
    return;
  }

  let newQty = existing.quantidade;
  let delta = 0;

  if (tipo === 'entrada_manual') {
    newQty = existing.quantidade + quantidade;
    delta = quantidade;
  } else if (tipo === 'saida') {
    if (quantidade > existing.quantidade) {
      res.status(400).json({ error: `Quantidade insuficiente em estoque (disponível: ${existing.quantidade}).` });
      return;
    }
    newQty = existing.quantidade - quantidade;
    delta = -quantidade;
  } else {
    newQty = quantidade;
    delta = quantidade - existing.quantidade;
  }

  const now = new Date().toISOString();
  const nextStatus = newQty === 0 && tipo === 'saida' ? 'baixado' : existing.status === 'baixado' && newQty > 0 ? 'disponivel' : existing.status;

  const movTx = db.transaction(() => {
    db.prepare('UPDATE inventory_items SET quantidade = ?, status = ?, updated_at = ? WHERE id = ?').run(
      newQty,
      nextStatus,
      now,
      id
    );
    db.prepare(
      `INSERT INTO inventory_movements (
        inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
        motivo, usuario_id, usuario_nome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      tipo,
      delta,
      existing.quantidade,
      newQty,
      motivo || (tipo === 'entrada_manual' ? 'Reposição de estoque' : tipo === 'saida' ? 'Saída de material' : 'Ajuste de contagem'),
      req.user!.id,
      req.user!.nome_completo,
      now
    );
  });
  movTx();

  res.json({ ok: true, quantidade: newQty, status: nextStatus });
});

app.post('/api/inventory/:id/audit', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const quantidadeContada = Math.max(0, Math.floor(Number(req.body?.quantidade_contada ?? -1)));
  const motivo = sanitizeString(req.body?.motivo, 400);

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  if (!Number.isFinite(quantidadeContada) || quantidadeContada < 0) {
    res.status(400).json({ error: 'Informe a quantidade física contada.' });
    return;
  }

  const existing = db.prepare('SELECT id, quantidade FROM inventory_items WHERE id = ?').get(id) as
    | { id: number; quantidade: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Item não encontrado.' });
    return;
  }

  const now = new Date().toISOString();
  const delta = quantidadeContada - existing.quantidade;
  const movType = delta === 0 ? 'conferencia' : 'ajuste_inventario';

  const auditTx = db.transaction(() => {
    db.prepare(
      `UPDATE inventory_items
       SET quantidade = ?, ultima_conferencia_em = ?, conferido_por_nome = ?, updated_at = ?
       WHERE id = ?`
    ).run(quantidadeContada, now, req.user!.nome_completo, now, id);

    db.prepare(
      `INSERT INTO inventory_movements (
        inventory_item_id, tipo, quantidade_delta, quantidade_anterior, quantidade_nova,
        motivo, usuario_id, usuario_nome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      movType,
      delta,
      existing.quantidade,
      quantidadeContada,
      motivo || (delta === 0 ? 'Inventário físico conferido sem divergência' : 'Divergência ajustada durante inventário físico'),
      req.user!.id,
      req.user!.nome_completo,
      now
    );
  });
  auditTx();

  res.json({ ok: true, quantidade: quantidadeContada, ultima_conferencia_em: now });
});

app.delete(
  '/api/inventory/:id',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM inventory_items WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Item não encontrado.' });
      return;
    }

    db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
    res.json({ ok: true });
  }
);

// ==================== DASHBOARD & REPORTS ====================

app.get(
  '/api/dashboard',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (_req: AuthedRequest, res: Response) => {
    const counts = db
      .prepare(
        `SELECT
          COUNT(*) as total_cadastrados,
          SUM(CASE WHEN status_geral = 'ativo' THEN 1 ELSE 0 END) as nas_bancadas,
          SUM(CASE WHEN status_geral = 'ativo' AND situacao_atual IN ('Em análise', 'Em manutenção', 'Em testes', 'Aguardando peça') THEN 1 ELSE 0 END) as em_manutencao,
          SUM(CASE WHEN status_geral = 'ativo' AND situacao_atual IN ('Aguardando conclusão', 'Pronto para liberação') THEN 1 ELSE 0 END) as aguardando_conclusao,
          SUM(CASE WHEN status_geral = 'liberado' AND destino = 'Saída para entrega' THEN 1 ELSE 0 END) as liberados_entrega,
          SUM(CASE WHEN status_geral = 'liberado' AND destino = 'Entregue na Unidade' THEN 1 ELSE 0 END) as entregues_unidade,
          SUM(CASE WHEN status_geral = 'liberado' AND destino = 'Sucata' THEN 1 ELSE 0 END) as enviados_sucata,
          SUM(CASE WHEN status_geral = 'liberado' AND destino = 'Aguardando troca' THEN 1 ELSE 0 END) as aguardando_troca,
          SUM(CASE WHEN status_geral = 'liberado' AND destino = 'Estoque' THEN 1 ELSE 0 END) as enviados_estoque
        FROM equipments`
      )
      .get();

    const thresholdIso = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
    const inventorySummary = db
      .prepare(
        `SELECT
          COUNT(*) as total_registros,
          COALESCE(SUM(quantidade), 0) as total_unidades,
          COALESCE(SUM(CASE WHEN status = 'disponivel' THEN quantidade ELSE 0 END), 0) as disponiveis_unidades,
          SUM(CASE WHEN quantidade_minima > 0 AND quantidade <= quantidade_minima THEN 1 ELSE 0 END) as estoque_baixo_count,
          SUM(CASE WHEN origem = 'bancada' THEN 1 ELSE 0 END) as vindos_bancada,
          SUM(CASE WHEN ultima_conferencia_em IS NULL OR ultima_conferencia_em < ? THEN 1 ELSE 0 END) as pendentes_conferencia
         FROM inventory_items`
      )
      .get(thresholdIso);

    const byWorkbench = db
      .prepare(
        `SELECT w.id, w.nome, w.status,
                COUNT(e.id) as quantidade
         FROM workbenches w
         LEFT JOIN equipments e ON e.bancada_id = w.id AND e.status_geral = 'ativo'
         GROUP BY w.id
         ORDER BY w.nome ASC`
      )
      .all();

    const byTechnician = db
      .prepare(
        `SELECT u.id, u.nome_completo as nome,
                COUNT(CASE WHEN e.status_geral = 'ativo' THEN 1 END) as ativos,
                COUNT(CASE WHEN e.status_geral = 'liberado' THEN 1 END) as liberados,
                COUNT(e.id) as total
         FROM users u
         LEFT JOIN equipments e ON (e.tecnico_atual_id = u.id OR e.tecnico_liberacao_id = u.id)
         WHERE u.status = 'ativo'
         GROUP BY u.id
         HAVING total > 0 OR u.perfil = 'Técnico'
         ORDER BY total DESC, u.nome_completo ASC`
      )
      .all();

    const byDestination = db
      .prepare(
        `SELECT destino, COUNT(*) as quantidade
         FROM equipments
         WHERE status_geral = 'liberado' AND destino IS NOT NULL
         GROUP BY destino`
      )
      .all();

    // Last 14 days entries vs exits
    const periodRows: Array<{ dia: string; label: string; entradas: number; saidas: number }> = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const isoPrefix = d.toISOString().slice(0, 10);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const ent = db
        .prepare("SELECT COUNT(*) as cnt FROM equipments WHERE substr(data_entrada, 1, 10) = ?")
        .get(isoPrefix) as { cnt: number };
      const sai = db
        .prepare("SELECT COUNT(*) as cnt FROM equipments WHERE data_saida IS NOT NULL AND substr(data_saida, 1, 10) = ?")
        .get(isoPrefix) as { cnt: number };
      periodRows.push({
        dia: isoPrefix,
        label,
        entradas: ent.cnt,
        saidas: sai.cnt,
      });
    }

    // Live workbenches monitoring
    const workbenches = db
      .prepare(
        `SELECT w.id, w.nome, w.descricao, w.status, w.turno_iniciado_em,
                u.nome_completo as tecnico_nome, u.matricula as tecnico_matricula
         FROM workbenches w
         LEFT JOIN users u ON u.id = w.tecnico_atual_id
         ORDER BY w.nome ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const activeEqs = db
      .prepare(
        `SELECT e.id, e.codigo, e.bancada_id, e.tipo_item, e.descricao, e.patrimonio,
                e.data_entrada, e.situacao_atual, e.unidade_origem,
                ua.nome_completo as tecnico_atual_nome
         FROM equipments e
         LEFT JOIN users ua ON ua.id = e.tecnico_atual_id
         WHERE e.status_geral = 'ativo' AND e.bancada_id IS NOT NULL
         ORDER BY e.data_entrada ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const eqMap = new Map<number, Array<Record<string, unknown>>>();
    for (const eq of activeEqs) {
      const bid = Number(eq.bancada_id);
      const list = eqMap.get(bid) || [];
      list.push(eq);
      eqMap.set(bid, list);
    }

    const monitoring = workbenches.map((w) => ({
      ...w,
      equipamentos: eqMap.get(Number(w.id)) || [],
    }));

    res.json({
      counts,
      inventorySummary,
      charts: {
        byWorkbench,
        byTechnician,
        byDestination,
        periodRows,
      },
      monitoring,
    });
  }
);

app.get(
  '/api/reports',
  requireAuth,
  requireRoles(['Administrador', 'Gerente']),
  (req: AuthedRequest, res: Response) => {
    const reportType = sanitizeString(req.query.reportType, 40) || 'recebidos';
    const dataInicio = sanitizeString(req.query.data_inicio, 20);
    const dataFim = sanitizeString(req.query.data_fim, 20);
    const tecnicoId = Number(req.query.tecnico_id || 0);
    const bancadaId = Number(req.query.bancada_id || 0);
    const tipoItem = sanitizeString(req.query.tipo_item, 60);
    const unidadeOrigem = sanitizeString(req.query.unidade_origem, 120);
    const patrimonio = sanitizeString(req.query.patrimonio, 60);
    const destino = sanitizeString(req.query.destino, 60);
    const situacao = sanitizeString(req.query.situacao_atual, 60);
    const equipmentId = Number(req.query.equipment_id || 0);

    const where: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (dataInicio) {
      where.push('substr(e.data_entrada, 1, 10) >= ?');
      params.push(dataInicio);
    }
    if (dataFim) {
      where.push('substr(e.data_entrada, 1, 10) <= ?');
      params.push(dataFim);
    }
    if (tecnicoId > 0) {
      where.push('(e.tecnico_atual_id = ? OR e.tecnico_cadastro_id = ? OR e.tecnico_liberacao_id = ?)');
      params.push(tecnicoId, tecnicoId, tecnicoId);
    }
    if (bancadaId > 0) {
      where.push('(e.bancada_id = ? OR e.bancada_ultima_id = ?)');
      params.push(bancadaId, bancadaId);
    }
    if (tipoItem) {
      where.push('e.tipo_item = ?');
      params.push(tipoItem);
    }
    if (unidadeOrigem) {
      where.push('LOWER(e.unidade_origem) LIKE ?');
      params.push(`%${unidadeOrigem.toLowerCase()}%`);
    }
    if (patrimonio) {
      where.push('LOWER(e.patrimonio) LIKE ?');
      params.push(`%${patrimonio.toLowerCase()}%`);
    }
    if (destino) {
      where.push('e.destino = ?');
      params.push(destino);
    }
    if (situacao) {
      where.push('e.situacao_atual = ?');
      params.push(situacao);
    }
    if (equipmentId > 0) {
      where.push('e.id = ?');
      params.push(equipmentId);
    }

    // Specific preset constraints based on reportType
    if (reportType === 'em_manutencao') {
      where.push("e.status_geral = 'ativo'");
    } else if (reportType === 'liberados') {
      where.push("e.status_geral = 'liberado'");
    } else if (reportType === 'sucata') {
      where.push("e.status_geral = 'liberado' AND e.destino = 'Sucata'");
    } else if (reportType === 'entregues_unidade') {
      where.push("e.status_geral = 'liberado' AND e.destino = 'Entregue na Unidade'");
    } else if (reportType === 'aguardando_troca') {
      where.push("e.status_geral = 'liberado' AND e.destino = 'Aguardando troca'");
    } else if (reportType === 'estoque') {
      where.push("e.status_geral = 'liberado' AND e.destino = 'Estoque'");
    } else if (reportType === 'reparados_periodo') {
      where.push("e.status_geral = 'liberado' AND e.destino IN ('Saída para entrega', 'Entregue na Unidade', 'Estoque')");
    }

    const rows = db
      .prepare(
        `SELECT e.*,
                COALESCE(w.nome, e.bancada_ultima_nome) as bancada_nome,
                uc.nome_completo as tecnico_cadastro_nome,
                ua.nome_completo as tecnico_atual_nome,
                ul.nome_completo as tecnico_liberacao_nome
         FROM equipments e
         LEFT JOIN workbenches w ON w.id = e.bancada_id
         LEFT JOIN users uc ON uc.id = e.tecnico_cadastro_id
         LEFT JOIN users ua ON ua.id = e.tecnico_atual_id
         LEFT JOIN users ul ON ul.id = e.tecnico_liberacao_id
         WHERE ${where.join(' AND ')}
         ORDER BY e.data_entrada DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const nowMs = Date.now();
    let totalHours = 0;
    const enrichedRows: Array<Record<string, unknown> & { permanencia_horas: number }> = rows.map((r) => {
      const start = new Date(String(r.data_entrada)).getTime();
      const end = r.data_saida ? new Date(String(r.data_saida)).getTime() : nowMs;
      const hours = Math.max(0, (end - start) / 3600000);
      totalHours += hours;
      return {
        ...r,
        permanencia_horas: Number(hours.toFixed(1)),
      };
    });

    // Grouping summaries for special reports
    const avgPermanenceHours = enrichedRows.length > 0 ? Number((totalHours / enrichedRows.length).toFixed(1)) : 0;

    let evolutionsForEquipment: Array<Record<string, unknown>> = [];
    if (reportType === 'historico_equipamento' && equipmentId > 0) {
      evolutionsForEquipment = db
        .prepare('SELECT * FROM equipment_evolutions WHERE equipment_id = ? ORDER BY created_at ASC, id ASC')
        .all(equipmentId) as Array<Record<string, unknown>>;
    }

    const techBreakdownMap = new Map<string, { tecnico: string; ativos: number; liberados: number; total: number }>();
    for (const r of enrichedRows) {
      const tech = String(r.tecnico_liberacao_nome || r.tecnico_atual_nome || r.tecnico_cadastro_nome || 'Não atribuído');
      const cur = techBreakdownMap.get(tech) || { tecnico: tech, ativos: 0, liberados: 0, total: 0 };
      if (r.status_geral === 'ativo') cur.ativos += 1;
      else cur.liberados += 1;
      cur.total += 1;
      techBreakdownMap.set(tech, cur);
    }

    res.json({
      rows: enrichedRows,
      summary: {
        total: enrichedRows.length,
        avgPermanenceHours,
        techBreakdown: Array.from(techBreakdownMap.values()),
        evolutions: evolutionsForEquipment,
      },
    });
  }
);

// ==================== SETTINGS & BACKUP ====================

app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT key, value FROM system_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

app.put('/api/settings', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const nome_organizacao = sanitizeString(req.body?.nome_organizacao, 120);
  const prefixo_codigo = sanitizeString(req.body?.prefixo_codigo, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const alerta_permanencia_horas = String(Math.max(1, Math.min(720, Number(req.body?.alerta_permanencia_horas || 48))));

  const now = new Date().toISOString();
  const upsert = db.prepare(
    'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  );
  if (nome_organizacao) upsert.run('nome_organizacao', nome_organizacao, now);
  if (prefixo_codigo) upsert.run('prefixo_codigo', prefixo_codigo, now);
  upsert.run('alerta_permanencia_horas', alerta_permanencia_horas, now);

  res.json({ ok: true });
});

app.get('/api/backup/logs', requireAuth, requireRoles(['Administrador']), (_req: AuthedRequest, res: Response) => {
  const logs = db.prepare('SELECT * FROM backup_logs ORDER BY created_at DESC LIMIT 30').all();
  res.json({ logs });
});

app.get(
  '/api/backup/download',
  requireAuth,
  requireRoles(['Administrador']),
  async (req: AuthedRequest, res: Response) => {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `bancadatech-backup-${stamp}.db`;
      const targetPath = path.resolve(BACKUPS_DIR, filename);

      if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
        res.status(400).json({ error: 'Caminho de backup inválido.' });
        return;
      }

      await db.backup(targetPath);
      const stat = fs.statSync(targetPath);
      const now = new Date().toISOString();

      db.prepare(
        'INSERT INTO backup_logs (filename, tipo, tamanho_bytes, criado_por_id, criado_por_nome, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(filename, 'SQLite (.db)', stat.size, req.user!.id, req.user!.nome_completo, now);

      res.download(targetPath, filename);
    } catch {
      res.status(500).json({ error: 'Erro ao gerar backup do banco SQLite.' });
    }
  }
);

app.get('/api/backup/json', requireAuth, requireRoles(['Administrador']), (req: AuthedRequest, res: Response) => {
  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: req.user!.nome_completo,
    workbenches: db.prepare('SELECT * FROM workbenches').all(),
    equipments: db.prepare('SELECT * FROM equipments').all(),
    equipment_evolutions: db.prepare('SELECT * FROM equipment_evolutions').all(),
    inventory_items: db.prepare('SELECT * FROM inventory_items').all(),
    inventory_movements: db.prepare('SELECT * FROM inventory_movements').all(),
    system_settings: db.prepare('SELECT * FROM system_settings').all(),
    users: db
      .prepare('SELECT id, nome_completo, matricula, email, login, perfil, status, created_at, updated_at FROM users')
      .all(),
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `bancadatech-snapshot-${stamp}.json`;
  const now = new Date().toISOString();

  db.prepare(
    'INSERT INTO backup_logs (filename, tipo, tamanho_bytes, criado_por_id, criado_por_nome, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(filename, 'JSON Completo', Buffer.byteLength(jsonStr, 'utf8'), req.user!.id, req.user!.nome_completo, now);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(jsonStr);
});

// ==================== VITE / STATIC SERVING ====================

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BancadaTech server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
