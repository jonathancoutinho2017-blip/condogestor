import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as OTPAuth from 'otpauth';
import * as webpush from 'web-push';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { accounts, condo, condominios, seed } from '../src/data';
import { gerarPixPayload } from '../src/pix';
import { assinaturasDoPublico, planejarNotificacoesRotina, unidadeDoCadastro, type EntradaPlanejamentoNotificacoes, type NotificacaoRotina } from '../src/notificacoes';
import { TAMANHO_MAX_ANEXO, anexoVisivelPara, podeEnviarAnexo, tamanhoEmBytes, validarAnexo } from '../src/anexos';
import { ALFABETO_ID_MORADOR, TAMANHO_CODIGO_MORADOR, formatarCodigoMorador, normalizarCodigoMorador, payloadQrMorador } from '../src/idMorador';
import type { Attachment, Charge, ChargeAviso, ChargeEvento, ChargeItem, ChatMessage, Doc, Invite, Package, PixKeyType, Reservation, Role, Setting, Unit } from '../src/types';
import { encargosCobranca, fmtBRL, nowTime, todayISO, vencimentoDaCompetencia } from '../src/utils';
import { planejarAvisosCobranca } from '../src/avisos';
import { CODIGO_RECUPERACAO_TAMANHO, CODIGOS_RECUPERACAO, formatarCodigoRecuperacao, normalizarCodigoRecuperacao } from '../src/recuperacao';
import { SESSAO_DURACAO_MS, dispositivoDoUserAgent, formatarIp, sessoesAtivas, type SessaoBruta } from '../src/sessoes';

const PORT = Number(process.env.PORT || 3001);
const SECRET = process.env.JWT_SECRET || 'condogestor-desenvolvimento-troque-em-producao';
const DEMO_KEY = process.env.DEMO_KEY || '';
const DATA_DIR = process.env.DB_FILE
  ? path.dirname(path.resolve(process.env.DB_FILE))
  : path.join(process.cwd(), 'data');
const DB_FILE = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(DATA_DIR, 'condogestor.db');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_FILE);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    kind TEXT,
    unit TEXT,
    block TEXT,
    condo_id TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS records (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    condo_id TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (collection, id)
  );
  CREATE TABLE IF NOT EXISTS audit (
    id TEXT PRIMARY KEY,
    condo_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT,
    date TEXT NOT NULL,
    time TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    jti TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    ip TEXT,
    user_agent TEXT,
    last_seen TEXT
  );
  CREATE TABLE IF NOT EXISTS security_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    condo_id TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    ip TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_security_events_user ON security_events(user_id, created_at);
  CREATE TABLE IF NOT EXISTS push_keys (
    id TEXT PRIMARY KEY,
    public_key TEXT NOT NULL,
    private_key TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    user_id TEXT NOT NULL,
    condo_id TEXT NOT NULL,
    subscription TEXT NOT NULL,
    PRIMARY KEY (user_id, condo_id)
  );
  CREATE TABLE IF NOT EXISTS recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    used_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_recovery_user ON recovery_codes(user_id);
  CREATE INDEX IF NOT EXISTS idx_records_condo ON records(condo_id, collection);
`);

// Chaves VAPID persistentes no banco, para que os registros dos navegadores continuem válidos.
let vapid = db.prepare('SELECT public_key, private_key FROM push_keys WHERE id = ?').get('vapid') as { public_key: string; private_key: string } | undefined;
if (!vapid) {
  const geradas = webpush.generateVAPIDKeys();
  vapid = { public_key: geradas.publicKey, private_key: geradas.privateKey };
  db.prepare('INSERT INTO push_keys (id, public_key, private_key) VALUES (?, ?, ?)').run('vapid', vapid.public_key, vapid.private_key);
}
webpush.setVapidDetails('mailto:suporte@condogestor.com.br', vapid.public_key, vapid.private_key);
const vapidPublicKey = vapid.public_key;

// Migração simples para bancos criados antes do 2FA.
const colunasUsuario = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
if (!colunasUsuario.includes('two_factor_secret')) db.exec('ALTER TABLE users ADD COLUMN two_factor_secret TEXT');
if (!colunasUsuario.includes('two_factor_enabled')) db.exec('ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0');
if (!colunasUsuario.includes('active')) db.exec('ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
// ID pessoal do morador para retirada de encomendas (único por condomínio; nulo para os demais perfis).
if (!colunasUsuario.includes('codigo_morador')) db.exec('ALTER TABLE users ADD COLUMN codigo_morador TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_codigo_morador ON users(condo_id, codigo_morador) WHERE codigo_morador IS NOT NULL');

// Migração das sessões criadas antes do registro de IP/dispositivo (sessões ativas em Minha conta).
const colunasSessoes = (db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]).map((c) => c.name);
if (!colunasSessoes.includes('ip')) db.exec('ALTER TABLE sessions ADD COLUMN ip TEXT');
if (!colunasSessoes.includes('user_agent')) db.exec('ALTER TABLE sessions ADD COLUMN user_agent TEXT');
if (!colunasSessoes.includes('last_seen')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen TEXT');

const COLLECTIONS = Object.keys(seed).filter((k) => k !== 'session' && k !== 'audit' && k !== 'queue') as (keyof typeof seed)[];

// Migra a chave primária ANTES de semear novos condomínios, para não sobrescrever registros.
const schemaRecords = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'records'").get() as { sql: string } | undefined)?.sql ?? '';
if (schemaRecords.includes('PRIMARY KEY (collection, id)')) {
  db.exec(`
    CREATE TABLE records_new (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      condo_id TEXT NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (collection, condo_id, id)
    );
    INSERT OR REPLACE INTO records_new (collection, id, condo_id, data)
      SELECT collection, id, condo_id, data FROM records;
    DROP TABLE records;
    ALTER TABLE records_new RENAME TO records;
    CREATE INDEX idx_records_condo ON records(condo_id, collection);
  `);
  console.log('Chave primária de records migrada para (collection, condo_id, id).');
}

// Cada coleção de cada condomínio é semeada apenas se estiver vazia.
const insertRecord = db.prepare('INSERT OR REPLACE INTO records (collection, id, condo_id, data) VALUES (?, ?, ?, ?)');
const totalPorColecao = db.prepare('SELECT COUNT(*) AS n FROM records WHERE collection = ? AND condo_id = ?');
for (const condominio of condominios) {
  for (const collection of COLLECTIONS) {
    const total = (totalPorColecao.get(collection, condominio.id) as { n: number }).n;
    if (total > 0) continue;
    const items = seed[collection] as { id: string }[];
    for (const item of items) insertRecord.run(collection, item.id, condominio.id, JSON.stringify(item));
  }
}
console.log(`Coleções verificadas para ${condominios.length} condomínios.`);

// Usuários e auditoria são semeados de forma independente para recuperar bancos parciais.
const countUsers = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
if (countUsers === 0) {
  const insertUser = db.prepare(`INSERT OR REPLACE INTO users
    (id, email, name, role, kind, unit, block, condo_id, password_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const a of accounts) {
    insertUser.run(a.userId, a.email, a.name, a.role, a.kind ?? null, a.unit ?? null, a.block ?? null, a.condoId, bcrypt.hashSync(a.senha, 10));
  }
  console.log(`Usuários criados: ${accounts.length}.`);
}

const countAudit = (db.prepare('SELECT COUNT(*) AS n FROM audit').get() as { n: number }).n;
if (countAudit === 0) {
  const insertAudit = db.prepare('INSERT INTO audit (id, condo_id, user_name, role, action, detail, date, time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const a of seed.audit) {
    insertAudit.run(a.id, condo.id, a.usuario, a.papel, a.acao, a.detalhe ?? null, a.data, a.hora);
  }
}

/** Cópia de segurança diária do banco, mantendo os 7 backups mais recentes. */
function backupDatabase() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `condogestor-${new Date().toISOString().slice(0, 10)}.db`);
    fs.copyFileSync(DB_FILE, dest);
    const antigos = fs.readdirSync(dir).filter((f) => f.endsWith('.db')).sort().reverse().slice(7);
    for (const f of antigos) fs.unlinkSync(path.join(dir, f));
    console.log(`Backup do banco criado: ${path.basename(dest)}`);
  } catch (e) {
    console.error('Falha no backup do banco:', e);
  }
}
backupDatabase();
setInterval(backupDatabase, 24 * 60 * 60 * 1000).unref();

type AuthedRequest = Request & {
  user?: { id: string; name: string; email?: string; role: Role; kind?: string; unit?: string; block?: string; condoId: string };
  condoId?: string;
  jti?: string;
};

const rateAttempts = new Map<string, { count: number; reset: number }>();
function rateLimit(key: string, max: number, windowMs: number) {
  const t = Date.now();
  const atual = rateAttempts.get(key);
  if (!atual || t > atual.reset) {
    rateAttempts.set(key, { count: 1, reset: t + windowMs });
    return true;
  }
  if (atual.count >= max) return false;
  atual.count += 1;
  return true;
}
const clientIp = (req: Request) => String(req.ip || req.headers['x-forwarded-for'] || 'desconhecido').split(',')[0].trim();

const app = express();
// Atrás do proxy do Render, usa o IP real do cliente (X-Forwarded-For) nos limites de tentativas e nas sessões.
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '30mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/config', (_req, res) => res.json({ demoRequired: !!DEMO_KEY, vapidPublicKey }));
app.get('/api/verify-key', (req, res) => {
  if (!DEMO_KEY) return res.json({ ok: true });
  if (req.header('x-demo-key') !== DEMO_KEY) return res.status(401).json({ error: 'Chave de acesso inválida.' });
  res.json({ ok: true });
});
app.use('/api', (req, res, next) => {
  if (!DEMO_KEY || req.path === '/config' || req.path === '/verify-key' || req.path === '/health') return next();
  if (req.header('x-demo-key') !== DEMO_KEY) return res.status(401).json({ error: 'Chave de acesso inválida.' });
  next();
});

const now = () => {
  const d = new Date();
  return { date: d.toISOString().slice(0, 10), time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
};

const ultimoToqueSessao = new Map<string, number>();
const INTERVALO_TOQUE_SESSAO_MS = 60 * 1000;

function auth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Não autenticado.' });
  try {
    const payload = jwt.verify(token, SECRET) as { sub: string; jti?: string; purpose?: string };
    if (payload.purpose === '2fa') return res.status(401).json({ error: 'Confirme o código de verificação.' });
    if (payload.jti) {
      const session = db.prepare('SELECT revoked FROM sessions WHERE jti = ?').get(payload.jti) as { revoked: number } | undefined;
      if (!session || session.revoked) return res.status(401).json({ error: 'Sessão encerrada. Entre novamente.' });
      req.jti = payload.jti;
      // Atualiza o último acesso no máximo uma vez por minuto por sessão.
      const agoraMs = Date.now();
      if (agoraMs - (ultimoToqueSessao.get(payload.jti) ?? 0) > INTERVALO_TOQUE_SESSAO_MS) {
        db.prepare('UPDATE sessions SET last_seen = ? WHERE jti = ?').run(new Date().toISOString(), payload.jti);
        ultimoToqueSessao.set(payload.jti, agoraMs);
        if (ultimoToqueSessao.size > 5000) {
          for (const [chave, quando] of ultimoToqueSessao) {
            if (agoraMs - quando > 30 * 60 * 1000) ultimoToqueSessao.delete(chave);
          }
        }
      }
    }
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as Record<string, string> | undefined;
    if (!row) return res.status(401).json({ error: 'Usuário não encontrado.' });
    if (Number(row.active) === 0) return res.status(401).json({ error: 'Conta desativada.' });
    req.user = {
      id: row.id, name: row.name, email: row.email, role: row.role as Role,
      kind: row.kind || undefined, unit: row.unit || undefined,
      block: row.block || undefined, condoId: row.condo_id,
    };
    const cabecalhoCondo = String(req.header('x-condo-id') || '');
    req.condoId = row.role === 'admin' && condominios.some((c) => c.id === cabecalhoCondo)
      ? cabecalhoCondo
      : row.condo_id;
    next();
  } catch {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}

const MANAGERS: Role[] = ['sindico', 'admin'];
const perms: Record<string, { create: Role[]; update: Role[]; remove: Role[] }> = {
  notices: { create: MANAGERS, update: [...MANAGERS, 'morador'], remove: MANAGERS },
  messages: { create: ['sindico', 'morador', 'porteiro', 'admin'], update: ['sindico', 'morador', 'porteiro', 'admin'], remove: MANAGERS },
  polls: { create: MANAGERS, update: [...MANAGERS, 'morador'], remove: MANAGERS },
  occurrences: { create: ['sindico', 'morador', 'porteiro', 'admin'], update: MANAGERS, remove: MANAGERS },
  reservations: { create: [...MANAGERS, 'morador'], update: [...MANAGERS, 'morador'], remove: MANAGERS },
  invites: { create: [...MANAGERS, 'morador', 'porteiro'], update: [...MANAGERS, 'morador', 'porteiro'], remove: MANAGERS },
  packages: { create: [...MANAGERS, 'porteiro'], update: [...MANAGERS, 'porteiro'], remove: MANAGERS },
  // Registro manual de entrada e saída desativado: o histórico existente é preservado para a futura integração
  // com câmeras/leitura automática de placas, mas novas gravações manuais são bloqueadas no servidor.
  movements: { create: [], update: [], remove: MANAGERS },
  emergencies: { create: [...MANAGERS, 'morador', 'porteiro'], update: [...MANAGERS, 'porteiro'], remove: MANAGERS },
  vehicles: { create: [...MANAGERS, 'morador', 'porteiro'], update: MANAGERS, remove: MANAGERS },
  residents: { create: MANAGERS, update: MANAGERS, remove: MANAGERS },
  units: { create: MANAGERS, update: MANAGERS, remove: MANAGERS },
  employees: { create: MANAGERS, update: MANAGERS, remove: MANAGERS },
  docs: { create: MANAGERS, update: MANAGERS, remove: MANAGERS },
  expenses: { create: MANAGERS, update: MANAGERS, remove: MANAGERS },
  maintenances: { create: MANAGERS, update: [...MANAGERS, 'prestador'], remove: MANAGERS },
  assemblies: { create: MANAGERS, update: [...MANAGERS, 'morador'], remove: MANAGERS },
  attachments: { create: ['sindico', 'morador', 'porteiro', 'prestador', 'admin'], update: MANAGERS, remove: [...MANAGERS, 'morador', 'porteiro'] },
  settings: { create: ['admin'], update: ['admin'], remove: ['admin'] },
  // Cobranças só são criadas/alteradas pelas rotas /api/payments (com validação e auditoria).
  charges: { create: [], update: [], remove: [] },
};

function can(collection: string, user: NonNullable<AuthedRequest['user']>, action: 'create' | 'update' | 'remove', existing?: Record<string, unknown>, patch?: Record<string, unknown>) {
  const rule = perms[collection];
  if (!rule || !rule[action].includes(user.role)) return false;
  if (action === 'update' && user.role === 'morador') {
    if (collection === 'notices') return !!patch && Array.isArray(patch.lidaPor) && (patch.lidaPor as string[]).every((u) => u === user.id);
    if (collection === 'polls') return !!patch && !!patch.votos && Object.keys(patch.votos as object).every((k) => k === user.id);
    if (collection === 'reservations') {
      // O morador só pode cancelar a própria reserva; pagamento é confirmado pelo síndico/admin via cobrança.
      return patch?.status === 'cancelada' && existing?.solicitante === user.name && Object.keys(patch ?? {}).every((k) => k === 'status');
    }
    if (collection === 'invites') return patch?.status === 'cancelado' && existing?.autor === user.name;
    if (collection === 'assemblies') return 'confirmados' in (patch ?? {});
  }
  if (action === 'update' && user.role === 'prestador' && collection === 'maintenances') {
    return existing?.prestador != null;
  }
  return true;
}

function addAudit(user: { name: string; role: Role }, condoId: string, action: string, detail?: string) {
  const { date, time } = now();
  db.prepare('INSERT INTO audit (id, condo_id, user_name, role, action, detail, date, time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, condoId, user.name, user.role, action, detail ?? null, date, time);
}

// ----- ID do morador para retirada de encomendas na portaria -----
// Código aleatório de 8 símbolos (31^8 combinações), único por condomínio e estável entre acessos.
function gerarCodigoMorador(): string {
  let bruto = '';
  for (let i = 0; i < TAMANHO_CODIGO_MORADOR; i += 1) {
    bruto += ALFABETO_ID_MORADOR[randomInt(ALFABETO_ID_MORADOR.length)];
  }
  return formatarCodigoMorador(bruto);
}

function codigoMoradorDisponivel(condoId: string, codigo: string, ignorarUsuarioId?: string): boolean {
  const existente = db.prepare('SELECT id FROM users WHERE condo_id = ? AND codigo_morador = ?').get(condoId, codigo) as { id: string } | undefined;
  return !existente || existente.id === ignorarUsuarioId;
}

function gerarCodigoMoradorUnico(condoId: string): string {
  for (let tentativa = 0; tentativa < 25; tentativa += 1) {
    const codigo = gerarCodigoMorador();
    if (codigoMoradorDisponivel(condoId, codigo)) return codigo;
  }
  throw new Error('Não foi possível gerar um ID de morador único.');
}

/** Garante que o usuário tenha seu ID de morador estável; retorna null para perfis que não são morador. */
function garantirCodigoMorador(userId: string): string | null {
  const linha = db.prepare('SELECT id, role, condo_id, codigo_morador FROM users WHERE id = ?')
    .get(userId) as { id: string; role: string; condo_id: string; codigo_morador: string | null } | undefined;
  if (!linha || linha.role !== 'morador') return null;
  const atual = linha.codigo_morador ? normalizarCodigoMorador(linha.codigo_morador) : '';
  if (atual && atual === linha.codigo_morador && codigoMoradorDisponivel(linha.condo_id, atual, linha.id)) return atual;
  const codigo = gerarCodigoMoradorUnico(linha.condo_id);
  db.prepare('UPDATE users SET codigo_morador = ? WHERE id = ?').run(codigo, linha.id);
  return codigo;
}

/** Preenche o ID de morador de contas criadas antes desta funcionalidade (migração silenciosa e idempotente). */
function garantirCodigosMoradores() {
  const pendentes = db.prepare("SELECT id FROM users WHERE role = 'morador' AND (codigo_morador IS NULL OR TRIM(codigo_morador) = '')")
    .all() as { id: string }[];
  let gerados = 0;
  for (const usuario of pendentes) {
    if (garantirCodigoMorador(usuario.id)) gerados += 1;
  }
  if (gerados > 0) console.log(`IDs de morador gerados: ${gerados}.`);
}
garantirCodigosMoradores();

// ----- Recuperação de senha sem e-mail: códigos de uso único e redefinição pelo administrador -----
// Alfabeto sem caracteres ambíguos (0/O, 1/I/L): 31 símbolos (~4,95 bits por caractere).
const ALFABETO_RECUPERACAO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hashCodigoRecuperacao = (userId: string, codigo: string) =>
  createHash('sha256').update(`${userId}:${normalizarCodigoRecuperacao(codigo)}`).digest('hex');

function gerarSenhaAleatoria(tamanho: number) {
  return Array.from({ length: tamanho }, () => ALFABETO_RECUPERACAO[randomInt(ALFABETO_RECUPERACAO.length)]).join('');
}

/** Substitui os códigos do usuário por um novo lote; apenas os hashes são gravados no banco. */
function gerarCodigosRecuperacao(userId: string): string[] {
  const agora = new Date().toISOString();
  const codigos: string[] = [];
  const inserir = db.prepare('INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES (?, ?, ?, ?)');
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
    while (codigos.length < CODIGOS_RECUPERACAO) {
      const bruto = gerarSenhaAleatoria(CODIGO_RECUPERACAO_TAMANHO);
      if (codigos.includes(bruto)) continue;
      codigos.push(bruto);
      inserir.run(`rec-${Date.now()}-${codigos.length}-${randomInt(1_000_000_000)}`, userId, hashCodigoRecuperacao(userId, bruto), agora);
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* transação já encerrada */ }
    throw e;
  }
  return codigos.map(formatarCodigoRecuperacao);
}

const revogarSessoesDoUsuario = (userId: string) => {
  db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(userId);
};

// ----- Sessões ativas e histórico de segurança da própria conta -----
function addSecurityEvent(userId: string, condoId: string | null, action: string, detail?: string, ip?: string) {
  db.prepare('INSERT INTO security_events (id, user_id, condo_id, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(`seg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, userId, condoId, action, detail ?? null, ip ?? null, new Date().toISOString());
  // Mantém no máximo 100 eventos recentes por usuário para conter o crescimento da tabela.
  db.prepare('DELETE FROM security_events WHERE user_id = ? AND id NOT IN (SELECT id FROM security_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 100)')
    .run(userId, userId);
}

/** Cria a sessão revogável registrando IP e dispositivo para a tela de sessões ativas. */
function criarSessao(userId: string, req: Request): string {
  const jti = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const agora = new Date().toISOString();
  db.prepare('INSERT INTO sessions (jti, user_id, created, revoked, ip, user_agent, last_seen) VALUES (?, ?, ?, 0, ?, ?, ?)')
    .run(jti, userId, agora, clientIp(req), String(req.header('user-agent') || '').slice(0, 300), agora);
  return jti;
}

const ehGestor = (user: NonNullable<AuthedRequest['user']>) => user.role === 'sindico' || user.role === 'admin';
const unidadeDoUsuario = (user: NonNullable<AuthedRequest['user']>) => unidadeDoCadastro(user.block, user.unit);

function lerColecao<T>(condoId: string, collection: string): T[] {
  const rows = db.prepare('SELECT data FROM records WHERE condo_id = ? AND collection = ?').all(condoId, collection) as { data: string }[];
  return rows.map((row) => JSON.parse(row.data) as T);
}

function lerConfig(condoId: string): Setting {
  const row = db.prepare("SELECT data FROM records WHERE condo_id = ? AND collection = 'settings' AND id = 'config'")
    .get(condoId) as { data: string } | undefined;
  const padrao: Setting = {
    id: 'config', cobrancaReservas: false, valores: {}, pagamentosAtivos: false,
    recebedorNome: '', recebedorDocumento: '', pixTipo: 'aleatoria', pixChave: '',
    cidade: 'Montes Claros', taxaCondominial: 0, diaVencimento: 10,
    multaAtrasoPercentual: 0, jurosAtrasoPercentualMes: 0, carenciaAtrasoDias: 0,
    avisosCobrancaAtivos: false, diasAntecedenciaAviso: 3,
  };
  return row ? { ...padrao, ...(JSON.parse(row.data) as Setting) } : padrao;
}

function regrasEncargosDe(config: Setting) {
  return {
    multaAtrasoPercentual: config.multaAtrasoPercentual ?? 0,
    jurosAtrasoPercentualMes: config.jurosAtrasoPercentualMes ?? 0,
    carenciaAtrasoDias: config.carenciaAtrasoDias ?? 0,
  };
}

function salvarConfig(condoId: string, config: Setting) {
  insertRecord.run('settings', 'config', condoId, JSON.stringify(config));
}

function atualizarRegistro<T extends { id: string }>(condoId: string, collection: string, item: T) {
  db.prepare('UPDATE records SET data = ? WHERE condo_id = ? AND collection = ? AND id = ?')
    .run(JSON.stringify(item), condoId, collection, item.id);
}

function competenciaValida(valor: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

function criarCobranca(condoId: string, dados: {
  unidade: string;
  competencia: string;
  tipo: Charge['tipo'];
  descricao: string;
  valor: number;
  vencimento: string;
  itens: ChargeItem[];
  reservaId?: string;
}, criadoPor?: string): Charge {
  const criadoEm = new Date().toISOString();
  const charge: Charge = {
    id: `cob-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    status: 'pendente',
    criadoEm,
    eventos: [{ em: criadoEm, tipo: 'criada', descricao: 'Cobrança gerada', ...(criadoPor ? { por: criadoPor } : {}) }],
    ...dados,
  };
  insertRecord.run('charges', charge.id, condoId, JSON.stringify(charge));
  return charge;
}

/** Trilha da cobrança; cobranças antigas (sem eventos) têm a linha do tempo derivada dos campos. */
function eventosDaCobranca(charge: Charge): ChargeEvento[] {
  if (charge.eventos?.length) return [...charge.eventos];
  const eventos: ChargeEvento[] = [{ em: charge.criadoEm, tipo: 'criada', descricao: 'Cobrança gerada' }];
  if (charge.status === 'pago' && charge.pagoEm) {
    eventos.push({ em: charge.pagoEm, tipo: 'paga', descricao: 'Pagamento confirmado', ...(charge.confirmadoPor ? { por: charge.confirmadoPor } : {}) });
  }
  if (charge.status === 'cancelado') {
    eventos.push({ em: charge.canceladoEm ?? charge.criadoEm, tipo: 'cancelada', descricao: 'Cobrança cancelada', ...(charge.canceladoPor ? { por: charge.canceladoPor } : {}) });
  }
  return eventos;
}

function diasAFrente(dias: number) {
  return new Date(Date.now() + dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function dataBR(iso: string) {
  const [ano, mes, dia] = String(iso ?? '').split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(iso ?? '');
}

async function enviarPushPara(assinaturas: string[], titulo: string, mensagem: string, url: string) {
  let enviados = 0;
  await Promise.allSettled(assinaturas.map(async (subscription) => {
    try {
      await webpush.sendNotification(JSON.parse(subscription), JSON.stringify({ title: titulo, body: mensagem, url }));
      enviados += 1;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE subscription = ?').run(subscription);
      }
    }
  }));
  return enviados;
}

async function enviarPush(condoId: string, titulo: string, mensagem: string, url = '/') {
  const linhas = db.prepare('SELECT subscription FROM push_subscriptions WHERE condo_id = ?').all(condoId) as { subscription: string }[];
  if (!linhas.length) return 0;
  return enviarPushPara(linhas.map((linha) => linha.subscription), titulo, mensagem, url);
}

/** Assinaturas push do condomínio com o perfil e a unidade do usuário inscrito. */
function assinaturasDoCondoNoBanco(condoId: string) {
  const linhas = db.prepare(`
    SELECT ps.subscription, ps.user_id AS usuarioId, u.role AS papel, u.unit AS unidade, u.block AS bloco, u.active AS ativo
    FROM push_subscriptions ps JOIN users u ON u.id = ps.user_id
    WHERE ps.condo_id = ?
  `).all(condoId) as { subscription: string; usuarioId: string; papel: string; unidade: string | null; bloco: string | null; ativo: number }[];
  return linhas.map((l) => ({
    subscription: l.subscription, usuarioId: l.usuarioId, papel: l.papel,
    unidade: l.unidade, bloco: l.bloco, ativo: Number(l.ativo) === 1,
  }));
}

/** Aviso de cobrança/pagamento apenas para os moradores da unidade (melhor esforço, não bloqueia a resposta). */
function notificarUnidade(condoId: string, unidade: string, titulo: string, mensagem: string) {
  const assinaturas = assinaturasDoPublico(assinaturasDoCondoNoBanco(condoId), { tipo: 'unidade', unidade });
  if (assinaturas.length) void enviarPushPara(assinaturas, titulo, mensagem, '/pagamentos');
}

/** Envia uma notificação de rotina para o público planejado, excluindo quem praticou a ação. */
function notificarRotina(condoId: string, notificacao: NotificacaoRotina, excetoUsuarioId: string) {
  const assinaturas = assinaturasDoPublico(assinaturasDoCondoNoBanco(condoId), notificacao.publico, excetoUsuarioId);
  if (assinaturas.length) void enviarPushPara(assinaturas, notificacao.titulo, notificacao.mensagem, notificacao.url);
}

/** Dispara as notificações de rotina (encomendas, reservas e ocorrências) de um create/update. */
function notificarEventoDeRotina(
  condoId: string,
  entrada: EntradaPlanejamentoNotificacoes & { atorId: string },
) {
  const notificacoes = planejarNotificacoesRotina(entrada);
  for (const notificacao of notificacoes) notificarRotina(condoId, notificacao, entrada.atorId);
}

interface ResultadoAvisos {
  total: number;
  lembretes: number;
  atrasos: number;
  destinatarios: number;
}

/**
 * Executa a régua de avisos de cobrança por push (lembrete de vencimento e aviso de atraso).
 * Cada cobrança recebe no máximo um lembrete e um aviso de atraso, registrados em `Charge.avisos`.
 * O envio é de melhor esforço: sem inscrições push na unidade, o aviso fica marcado com 0 destinatários.
 */
async function executarAvisosCobranca(condoId: string, usuario?: { name: string; role: Role }): Promise<ResultadoAvisos> {
  const vazio: ResultadoAvisos = { total: 0, lembretes: 0, atrasos: 0, destinatarios: 0 };
  const config = lerConfig(condoId);
  if (!config.pagamentosAtivos || !config.avisosCobrancaAtivos) return vazio;
  const charges = lerColecao<Charge>(condoId, 'charges');
  const planejados = planejarAvisosCobranca(
    charges,
    { ativos: true, diasAntecedencia: config.diasAntecedenciaAviso ?? 3 },
    regrasEncargosDe(config),
    todayISO(),
  );
  if (!planejados.length) return vazio;
  const porId = new Map(charges.map((c) => [c.id, c]));
  const resultado: ResultadoAvisos = { ...vazio };
  for (const aviso of planejados) {
    const charge = porId.get(aviso.chargeId);
    if (!charge) continue;
    const assinaturas = assinaturasDoPublico(assinaturasDoCondoNoBanco(condoId), { tipo: 'unidade', unidade: charge.unidade });
    const enviados = assinaturas.length ? await enviarPushPara(assinaturas, aviso.titulo, aviso.mensagem, '/pagamentos') : 0;
    const registro: ChargeAviso = { tipo: aviso.tipo, em: new Date().toISOString(), destinatarios: enviados };
    const atualizada: Charge = { ...charge, avisos: [...(charge.avisos ?? []), registro] };
    atualizarRegistro(condoId, 'charges', atualizada);
    porId.set(charge.id, atualizada);
    if (aviso.tipo === 'lembrete') resultado.lembretes += 1;
    else resultado.atrasos += 1;
    resultado.destinatarios += enviados;
  }
  resultado.total = resultado.lembretes + resultado.atrasos;
  if (resultado.total) {
    const resumo = `${resultado.lembretes} lembrete(s) · ${resultado.atrasos} aviso(s) de atraso · ${resultado.destinatarios} notificação(ões) push`;
    if (usuario) addAudit(usuario, condoId, 'Executou avisos de cobrança', resumo);
    else console.log(`Avisos automáticos de cobrança (${condoId}): ${resumo}`);
  }
  return resultado;
}

const INTERVALO_AVISOS_MS = 6 * 60 * 60 * 1000;
async function executarAvisosAutomaticos() {
  for (const c of condominios) {
    try {
      await executarAvisosCobranca(c.id);
    } catch (e) {
      console.error(`Falha nos avisos automáticos de ${c.id}:`, e);
    }
  }
}
setTimeout(() => { void executarAvisosAutomaticos(); }, 60_000).unref();
setInterval(() => { void executarAvisosAutomaticos(); }, INTERVALO_AVISOS_MS).unref();

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'condogestor-api' }));

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) return res.status(400).json({ error: 'Informe e-mail e senha.' });
  const identificador = email.trim().toLowerCase();
  if (!rateLimit(`login:${clientIp(req)}:${identificador}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' });
  }
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(identificador) as Record<string, string> | undefined;
  if (!row || Number(row.active) === 0 || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }
  if (Number(row.two_factor_enabled) === 1) {
    const tempToken = jwt.sign({ sub: row.id, purpose: '2fa' }, SECRET, { expiresIn: '5m' });
    return res.json({ twoFactorRequired: true, tempToken });
  }
  const session = {
    userId: row.id, role: row.role, name: row.name,
    ...(row.kind ? { kind: row.kind as 'proprietario' | 'inquilino' } : {}),
    ...(row.unit ? { unit: row.unit } : {}),
    ...(row.block ? { block: row.block } : {}),
    condoId: row.condo_id,
  };
  const jti = criarSessao(row.id, req);
  const token = jwt.sign({ sub: row.id, role: row.role, jti }, SECRET, { expiresIn: '12h' });
  addSecurityEvent(row.id, row.condo_id, 'Login realizado', dispositivoDoUserAgent(req.header('user-agent')), clientIp(req));
  addAudit({ name: row.name, role: row.role as Role }, row.condo_id, 'Entrou no sistema', row.email);
  res.json({ token, session });
});

app.post('/api/me/password', auth, (req: AuthedRequest, res) => {
  const { senhaAtual, novaSenha } = req.body as { senhaAtual?: string; novaSenha?: string };
  if (!senhaAtual || !novaSenha || novaSenha.length < 6) {
    return res.status(400).json({ error: 'A nova senha deve ter ao menos 6 caracteres.' });
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string } | undefined;
  if (!row || !bcrypt.compareSync(senhaAtual, row.password_hash)) {
    return res.status(401).json({ error: 'Senha atual incorreta.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(novaSenha, 10), req.user!.id);
  if (req.jti) db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND jti <> ?').run(req.user!.id, req.jti);
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Alterou sua senha');
  addSecurityEvent(req.user!.id, req.condoId ?? req.user!.condoId, 'Senha alterada', 'Outras sessões encerradas', clientIp(req));
  res.json({ ok: true });
});

app.get('/api/me/recovery-codes', auth, (req: AuthedRequest, res) => {
  const linha = db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL')
    .get(req.user!.id) as { n: number };
  res.json({ total: CODIGOS_RECUPERACAO, restantes: Number(linha.n) });
});

app.post('/api/me/recovery-codes', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const senhaAtual = String(req.body?.senhaAtual ?? '');
  if (!senhaAtual) return res.status(400).json({ error: 'Informe sua senha atual para gerar os códigos.' });
  if (!rateLimit(`recuperacao-gerar:${user.id}`, 10, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Muitas gerações de códigos. Tente novamente em 15 minutos.' });
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string } | undefined;
  if (!row || !bcrypt.compareSync(senhaAtual, row.password_hash)) {
    return res.status(401).json({ error: 'Senha atual incorreta.' });
  }
  const codigos = gerarCodigosRecuperacao(user.id);
  addAudit(user, req.condoId ?? user.condoId, 'Gerou códigos de recuperação', `${codigos.length} códigos de uso único`);
  addSecurityEvent(user.id, req.condoId ?? user.condoId, 'Códigos de recuperação gerados', `${codigos.length} códigos de uso único`, clientIp(req));
  res.status(201).json({ codigos, total: codigos.length });
});

/** Redefinição de senha com código de recuperação: sem e-mail, com limite de tentativas e revogação de sessões. */
app.post('/api/auth/recover', (req, res) => {
  const { email, codigo, novaSenha } = req.body as { email?: string; codigo?: string; novaSenha?: string };
  const identificador = String(email ?? '').trim().toLowerCase();
  const codigoNormalizado = normalizarCodigoRecuperacao(String(codigo ?? ''));
  const senha = String(novaSenha ?? '');
  if (!identificador || !codigoNormalizado || senha.length < 6) {
    return res.status(400).json({ error: 'Informe e-mail, código de recuperação e nova senha com ao menos 6 caracteres.' });
  }
  if (!rateLimit(`recuperar:${clientIp(req)}:${identificador}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Muitas tentativas de recuperação. Tente novamente em 15 minutos.' });
  }
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(identificador) as Record<string, string | number> | undefined;
  const codigoValido = !!row && Number(row.active) === 1 && codigoNormalizado.length === CODIGO_RECUPERACAO_TAMANHO
    && !!db.prepare('SELECT 1 AS ok FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL')
      .get(String(row.id), hashCodigoRecuperacao(String(row.id), codigoNormalizado));
  if (!row || !codigoValido) {
    if (row) {
      addAudit({ name: String(row.name), role: row.role as Role }, String(row.condo_id), 'Falha na recuperação de senha', `Código inválido · ${identificador}`);
      addSecurityEvent(String(row.id), String(row.condo_id), 'Tentativa de recuperação falhou', 'Código inválido', clientIp(req));
    }
    return res.status(401).json({ error: 'E-mail ou código de recuperação inválidos.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(senha, 10), String(row.id));
  // Após o uso, todos os códigos do lote são descartados; o usuário deve gerar novos códigos ao entrar.
  db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(String(row.id));
  revogarSessoesDoUsuario(String(row.id));
  rateAttempts.delete(`login:${clientIp(req)}:${identificador}`);
  addAudit({ name: String(row.name), role: row.role as Role }, String(row.condo_id), 'Redefiniu a senha com código de recuperação', identificador);
  addSecurityEvent(String(row.id), String(row.condo_id), 'Senha redefinida com código de recuperação', 'Sessões e códigos encerrados', clientIp(req));
  res.json({ ok: true });
});

app.post('/api/auth/logout', auth, (req: AuthedRequest, res) => {
  if (req.jti) db.prepare('UPDATE sessions SET revoked = 1 WHERE jti = ?').run(req.jti);
  addSecurityEvent(req.user!.id, req.condoId ?? req.user!.condoId, 'Saiu do sistema', dispositivoDoUserAgent(req.header('user-agent')), clientIp(req));
  addAudit(req.user!, req.condoId ?? req.user!.condoId,'Encerrou sessão');
  res.json({ ok: true });
});

app.get('/api/me/security', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const linhas = db.prepare('SELECT jti, created, revoked, ip, user_agent, last_seen FROM sessions WHERE user_id = ? AND revoked = 0 ORDER BY created DESC LIMIT 50')
    .all(user.id) as unknown as SessaoBruta[];
  const eventos = db.prepare('SELECT id, action, detail, ip, created_at FROM security_events WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20')
    .all(user.id) as unknown as { id: string; action: string; detail: string | null; ip: string | null; created_at: string }[];
  res.json({
    sessoes: sessoesAtivas(linhas, req.jti),
    eventos: eventos.map((e) => ({
      id: e.id, acao: e.action, ...(e.detail ? { detalhe: e.detail } : {}),
      ip: formatarIp(e.ip), em: e.created_at,
    })),
  });
});

app.post('/api/me/sessions/revoke-others', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  // Só revoga sessões ainda dentro da janela de 12 horas; sessões expiradas já não são válidas.
  const limite = new Date(Date.now() - SESSAO_DURACAO_MS).toISOString();
  const info = db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND revoked = 0 AND jti <> ? AND created > ?')
    .run(user.id, req.jti ?? '', limite);
  const encerradas = Number(info.changes);
  if (encerradas > 0) {
    const texto = `${encerradas} ${encerradas === 1 ? 'sessão' : 'sessões'}`;
    addSecurityEvent(user.id, req.condoId ?? user.condoId, 'Outras sessões encerradas', texto, clientIp(req));
    addAudit(user, req.condoId ?? user.condoId, 'Encerrou outras sessões', `${texto} ${encerradas === 1 ? 'ativa' : 'ativas'}`);
  }
  res.json({ ok: true, encerradas });
});

app.post('/api/me/sessions/:jti/revoke', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const jti = String(req.params.jti);
  if (jti === req.jti) return res.status(400).json({ error: 'Use "Sair" para encerrar a sessão atual.' });
  const sessao = db.prepare('SELECT jti, user_agent, ip FROM sessions WHERE jti = ? AND user_id = ? AND revoked = 0')
    .get(jti, user.id) as { jti: string; user_agent: string | null; ip: string | null } | undefined;
  if (!sessao) return res.status(404).json({ error: 'Sessão não encontrada ou já encerrada.' });
  db.prepare('UPDATE sessions SET revoked = 1 WHERE jti = ?').run(jti);
  const dispositivo = dispositivoDoUserAgent(sessao.user_agent);
  addSecurityEvent(user.id, req.condoId ?? user.condoId, 'Sessão encerrada', dispositivo, sessao.ip ?? undefined);
  addAudit(user, req.condoId ?? user.condoId, 'Encerrou sessão de dispositivo', dispositivo);
  res.json({ ok: true });
});

app.post('/api/auth/2fa/verify', (req, res) => {
  const { tempToken, code } = req.body as { tempToken?: string; code?: string };
  if (!tempToken || !code) return res.status(400).json({ error: 'Informe o código de verificação.' });
  try {
    const payload = jwt.verify(tempToken, SECRET) as { sub: string; purpose?: string };
    if (payload.purpose !== '2fa') return res.status(401).json({ error: 'Solicitação inválida.' });
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as Record<string, string> | undefined;
    if (!row || !row.two_factor_secret) return res.status(400).json({ error: 'Verificação em duas etapas não configurada.' });
    const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(row.two_factor_secret), digits: 6, period: 30 });
    if (totp.validate({ token: String(code).trim(), window: 1 }) === null) {
      return res.status(401).json({ error: 'Código inválido ou expirado.' });
    }
    const jti = criarSessao(row.id, req);
    const token = jwt.sign({ sub: row.id, role: row.role, jti }, SECRET, { expiresIn: '12h' });
    const session = {
      userId: row.id, role: row.role, name: row.name,
      ...(row.kind ? { kind: row.kind as 'proprietario' | 'inquilino' } : {}),
      ...(row.unit ? { unit: row.unit } : {}),
      ...(row.block ? { block: row.block } : {}),
      condoId: row.condo_id,
    };
    addAudit({ name: row.name, role: row.role as Role }, row.condo_id, 'Confirmou verificação em duas etapas');
    addSecurityEvent(row.id, row.condo_id, 'Login confirmado com 2FA', dispositivoDoUserAgent(req.header('user-agent')), clientIp(req));
    res.json({ token, session });
  } catch {
    res.status(401).json({ error: 'Sessão de verificação expirada. Entre novamente.' });
  }
});

app.post('/api/me/2fa/setup', auth, (req: AuthedRequest, res) => {
  const secret = new OTPAuth.Secret({ size: 20 });
  db.prepare('UPDATE users SET two_factor_secret = ?, two_factor_enabled = 0 WHERE id = ?').run(secret.base32, req.user!.id);
  const totp = new OTPAuth.TOTP({ issuer: 'CondoGestor', label: req.user!.name, algorithm: 'SHA1', digits: 6, period: 30, secret });
  res.json({ secret: secret.base32, uri: totp.toString(), enabled: false });
});

const validarCodigo2FA = (req: AuthedRequest, code: string) => {
  const row = db.prepare('SELECT two_factor_secret FROM users WHERE id = ?').get(req.user!.id) as { two_factor_secret: string | null } | undefined;
  if (!row?.two_factor_secret) return false;
  const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(row.two_factor_secret), digits: 6, period: 30 });
  return totp.validate({ token: code.trim(), window: 1 }) !== null;
};

app.post('/api/me/2fa/enable', auth, (req: AuthedRequest, res) => {
  const code = String(req.body?.code ?? '');
  if (!validarCodigo2FA(req, code)) return res.status(401).json({ error: 'Código inválido ou expirado.' });
  db.prepare('UPDATE users SET two_factor_enabled = 1 WHERE id = ?').run(req.user!.id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId,'Ativou verificação em duas etapas');
  addSecurityEvent(req.user!.id, req.condoId ?? req.user!.condoId, 'Verificação em duas etapas ativada', undefined, clientIp(req));
  res.json({ ok: true, enabled: true });
});

app.post('/api/me/2fa/disable', auth, (req: AuthedRequest, res) => {
  const code = String(req.body?.code ?? '');
  if (!validarCodigo2FA(req, code)) return res.status(401).json({ error: 'Código inválido ou expirado.' });
  db.prepare('UPDATE users SET two_factor_secret = NULL, two_factor_enabled = 0 WHERE id = ?').run(req.user!.id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId,'Desativou verificação em duas etapas');
  addSecurityEvent(req.user!.id, req.condoId ?? req.user!.condoId, 'Verificação em duas etapas desativada', undefined, clientIp(req));
  res.json({ ok: true, enabled: false });
});

/** Validação de convite feita no servidor: token, validade, usos e limite de tentativas. */
app.post('/api/invites/validate', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!['sindico', 'porteiro', 'admin'].includes(user.role)) {
    return res.status(403).json({ error: 'Seu perfil não pode validar entradas na portaria.' });
  }
  const digitado = String(req.body?.token ?? '').trim().toUpperCase();
  if (!digitado) return res.status(400).json({ error: 'Digite ou cole o token do convite.' });
  if (!rateLimit(`qr-ip:${clientIp(req)}`, 12, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Muitas tentativas de validação. Aguarde 15 minutos.' });
  }
  const linhas = db.prepare("SELECT data FROM records WHERE condo_id = ? AND collection = 'invites'").all(req.condoId ?? user.condoId) as { data: string }[];
  const convite = linhas.map((l) => JSON.parse(l.data) as Invite).find((c) => c.token.toUpperCase() === digitado);
  const falha = (mensagem: string, detalhe: string, status = 400) => {
    addAudit(user, req.condoId ?? user.condoId,'Falha ao validar convite QR Code', detalhe);
    return res.status(status).json({ error: mensagem });
  };
  if (!convite) return falha('Convite não encontrado. Confira o token digitado.', `Token ${digitado} não encontrado`, 404);
  if (!rateLimit(`qr-token:${digitado}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Muitas tentativas para este convite. Aguarde 15 minutos.' });
  }
  if (convite.status === 'cancelado') return falha('Convite cancelado. Entrada não autorizada.', `${convite.token} · cancelado`);
  if (convite.validoAte < todayISO()) return falha('Convite expirado. Entrada não autorizada.', `${convite.token} · válido até ${convite.validoAte}`);
  if (convite.status === 'usado' || convite.usos >= convite.maxUsos) {
    return falha('Convite esgotado. Limite de usos atingido.', `${convite.token} · ${convite.usos}/${convite.maxUsos} usos`);
  }

  const novosUsos = convite.usos + 1;
  const atualizado: Invite = { ...convite, usos: novosUsos, status: novosUsos >= convite.maxUsos ? 'usado' : 'ativo' };
  db.prepare('UPDATE records SET data = ? WHERE condo_id = ? AND collection = ? AND id = ?')
    .run(JSON.stringify(atualizado), req.condoId ?? user.condoId, 'invites', convite.id);
  // A validação libera o acesso e consome o convite, mas não grava mais registro manual de entrada/saída.
  addAudit(user, req.condoId ?? user.condoId,'Validou convite QR Code', `${convite.token.slice(0, 8)}… · ${convite.unidade} · uso ${novosUsos}/${convite.maxUsos}`);
  res.json({ invite: atualizado });
});

// ----- ID do morador: código pessoal e retirada de encomendas na portaria -----
const PAPEIS_PORTARIA: Role[] = ['sindico', 'porteiro', 'admin'];
const JANELA_ID_MORADOR_MS = 15 * 60 * 1000;
const LIMITE_ID_MORADOR_IP = 60;
const LIMITE_ID_MORADOR_CODIGO = 15;

type LinhaIdMorador = {
  id: string; name: string; role: string; unit: string | null; block: string | null;
  condo_id: string; active: number; codigo_morador: string | null;
};

type ResolucaoIdMorador =
  | { ok: true; morador: LinhaIdMorador; unidade: string; codigo: string }
  | { ok: false; status: number; erro: string; detalhe: string };

/** Resolve o código apresentado na portaria sempre dentro do condomínio do operador. */
function resolverMoradorPorId(condoId: string, entrada: unknown): ResolucaoIdMorador {
  const codigo = normalizarCodigoMorador(entrada);
  if (!codigo) {
    return { ok: false, status: 400, erro: 'ID de morador inválido. Confira o código ou leia o QR Code novamente.', detalhe: 'formato inválido' };
  }
  // A busca é sempre limitada ao condomínio do operador: códigos de outro condomínio não são encontrados.
  const morador = db.prepare('SELECT id, name, role, unit, block, condo_id, active, codigo_morador FROM users WHERE condo_id = ? AND codigo_morador = ?')
    .get(condoId, codigo) as LinhaIdMorador | undefined;
  if (!morador || morador.role !== 'morador') {
    return { ok: false, status: 404, erro: 'ID de morador não encontrado neste condomínio.', detalhe: `código não encontrado neste condomínio (${codigo})` };
  }
  if (Number(morador.active) === 0) {
    return { ok: false, status: 403, erro: 'ID de morador inativo. Retirada não autorizada.', detalhe: `morador inativo (${codigo})` };
  }
  const unidade = unidadeDoCadastro(morador.block, morador.unit);
  if (!unidade) {
    return { ok: false, status: 400, erro: 'Morador sem unidade vinculada. Use a retirada sem ID (nome ou assinatura).', detalhe: `morador sem unidade (${codigo})` };
  }
  return { ok: true, morador, unidade, codigo };
}

function limiteIdMoradorExcedido(req: Request, codigo: string, escopo: 'consulta' | 'retirada'): boolean {
  const ip = clientIp(req);
  if (!rateLimit(`id-morador-${escopo}-ip:${ip}`, LIMITE_ID_MORADOR_IP, JANELA_ID_MORADOR_MS)) return true;
  if (codigo && !rateLimit(`id-morador-${escopo}-codigo:${codigo}`, LIMITE_ID_MORADOR_CODIGO, JANELA_ID_MORADOR_MS)) return true;
  return false;
}

app.get('/api/me/resident-id', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role !== 'morador') return res.status(403).json({ error: 'Apenas moradores possuem ID de morador.' });
  const codigo = garantirCodigoMorador(user.id);
  if (!codigo) return res.status(400).json({ error: 'Não foi possível obter o ID de morador.' });
  res.json({ codigo, payload: payloadQrMorador(codigo), unidade: unidadeDoUsuario(user), nome: user.name });
});

app.post('/api/resident-id/lookup', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!PAPEIS_PORTARIA.includes(user.role)) {
    return res.status(403).json({ error: 'Seu perfil não pode consultar IDs de morador na portaria.' });
  }
  const condoId = req.condoId ?? user.condoId;
  const bruto = (req.body as { codigo?: unknown } | undefined)?.codigo;
  const codigo = normalizarCodigoMorador(bruto);
  if (limiteIdMoradorExcedido(req, codigo, 'consulta')) {
    return res.status(429).json({ error: 'Muitas tentativas com ID de morador. Aguarde 15 minutos.' });
  }
  const identificado = resolverMoradorPorId(condoId, bruto);
  if (!identificado.ok) {
    addAudit(user, condoId, 'Falha na consulta de ID de morador', identificado.detalhe);
    return res.status(identificado.status).json({ error: identificado.erro });
  }
  const encomendas = lerColecao<Package>(condoId, 'packages')
    .filter((p) => p.status === 'aguardando' && p.unidade === identificado.unidade)
    .sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm) || a.descricao.localeCompare(b.descricao, 'pt-BR'));
  addAudit(user, condoId, 'Consultou ID de morador', `${identificado.morador.name} · ${identificado.unidade} · ${encomendas.length} encomenda(s) aguardando`);
  res.json({ morador: { nome: identificado.morador.name, unidade: identificado.unidade }, encomendas });
});

app.post('/api/packages/:id/pickup-by-resident-id', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!PAPEIS_PORTARIA.includes(user.role)) {
    return res.status(403).json({ error: 'Seu perfil não pode confirmar retiradas na portaria.' });
  }
  const condoId = req.condoId ?? user.condoId;
  const encomendaId = String(req.params.id);
  const bruto = (req.body as { codigo?: unknown } | undefined)?.codigo;
  const codigo = normalizarCodigoMorador(bruto);
  if (limiteIdMoradorExcedido(req, codigo, 'retirada')) {
    return res.status(429).json({ error: 'Muitas tentativas com ID de morador. Aguarde 15 minutos.' });
  }
  const identificado = resolverMoradorPorId(condoId, bruto);
  if (!identificado.ok) {
    addAudit(user, condoId, 'Falha na retirada com ID de morador', `${identificado.detalhe} · encomenda ${encomendaId}`);
    return res.status(identificado.status).json({ error: identificado.erro });
  }
  const { morador, unidade } = identificado;
  const linha = db.prepare("SELECT data FROM records WHERE condo_id = ? AND collection = 'packages' AND id = ?")
    .get(condoId, encomendaId) as { data: string } | undefined;
  if (!linha) {
    addAudit(user, condoId, 'Falha na retirada com ID de morador', `encomenda não encontrada · ${morador.name} · ${unidade}`);
    return res.status(404).json({ error: 'Encomenda não encontrada neste condomínio.' });
  }
  const encomenda = JSON.parse(linha.data) as Package;
  if (encomenda.unidade !== unidade) {
    addAudit(user, condoId, 'Falha na retirada com ID de morador', `encomenda de outra unidade (${encomenda.unidade}) · ID de ${morador.name} (${unidade})`);
    return res.status(403).json({ error: `A encomenda pertence à unidade ${encomenda.unidade}, mas o ID apresentado é da unidade ${unidade}. Retirada não autorizada.` });
  }
  if (encomenda.status !== 'aguardando') {
    addAudit(user, condoId, 'Falha na retirada com ID de morador', `encomenda já retirada · ${encomenda.descricao} · ${unidade}`);
    return res.status(409).json({ error: 'Esta encomenda já foi retirada.' });
  }
  const atualizada: Package = {
    ...encomenda,
    status: 'retirado',
    retiradoEm: todayISO(),
    retiradoHora: nowTime(),
    entreguePor: user.name,
    retiradoPor: user.name,
    retirante: morador.name,
    retiradaVia: 'id-morador',
  };
  atualizarRegistro(condoId, 'packages', atualizada);
  addAudit(user, condoId, 'Confirmou retirada com ID de morador', `${encomenda.descricao} · ${unidade} · retirante: ${morador.name} · operador: ${user.name}`);
  res.json({ package: atualizada, morador: { nome: morador.name, unidade } });
});

app.get('/api/me', auth, (req: AuthedRequest, res) => {
  const u = req.user!;
  res.json({
    session: {
      userId: u.id, role: u.role, name: u.name,
      ...(u.kind ? { kind: u.kind as 'proprietario' | 'inquilino' } : {}),
      ...(u.unit ? { unit: u.unit } : {}),
      ...(u.block ? { block: u.block } : {}),
      condoId: u.condoId,
    },
    twoFactorEnabled: ((db.prepare('SELECT two_factor_enabled FROM users WHERE id = ?').get(u.id) as { two_factor_enabled: number } | undefined)?.two_factor_enabled ?? 0) === 1,
  });
});

app.get('/api/state', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const result: Record<string, unknown> = { session: user };
  for (const collection of COLLECTIONS) {
    const rows = db.prepare('SELECT data FROM records WHERE condo_id = ? AND collection = ?').all(req.condoId ?? user.condoId, collection) as { data: string }[];
    result[collection] = rows.map((r) => JSON.parse(r.data));
  }
  const charges = result.charges as Charge[] | undefined;
  if (charges) {
    if (user.role === 'morador') result.charges = charges.filter((c) => c.unidade === unidadeDoUsuario(user));
    else if (!ehGestor(user)) result.charges = [];
  }
  const docs = (result.docs as Doc[] | undefined) ?? [];
  const messages = (result.messages as ChatMessage[] | undefined) ?? [];
  result.attachments = ((result.attachments as Attachment[] | undefined) ?? [])
    .filter((a) => anexoVisivelPara({ role: user.role, id: user.id, name: user.name }, a, docs, messages));
  result.docs = docs.filter((d) => Array.isArray(d.acesso) && d.acesso.includes(user.role));
  const auditRows = db.prepare('SELECT * FROM audit WHERE condo_id = ? ORDER BY date DESC, time DESC LIMIT 200').all(req.condoId ?? user.condoId) as Record<string, string>[];
  result.audit = MANAGERS.includes(user.role)
    ? auditRows.map((a) => ({ id: a.id, acao: a.action, usuario: a.user_name, papel: a.role, detalhe: a.detail ?? undefined, data: a.date, hora: a.time }))
    : [];
  result.queue = [];
  if (user.role === 'admin') {
    const usuarios = db.prepare('SELECT id, email, name, role, kind, unit, block, condo_id, active FROM users ORDER BY name').all() as Record<string, string | number | null>[];
    result.users = usuarios.map((u) => ({
      id: u.id, email: u.email, name: u.name, role: u.role,
      ...(u.kind ? { kind: u.kind } : {}),
      ...(u.unit ? { unit: u.unit } : {}),
      ...(u.block ? { block: u.block } : {}),
      condoId: u.condo_id, active: Number(u.active) === 1,
    }));
  } else {
    result.users = [];
  }
  res.json(result);
});

app.post('/api/audit', auth, (req: AuthedRequest, res) => {
  const { acao, detalhe } = req.body as { acao?: string; detalhe?: string };
  if (!acao) return res.status(400).json({ error: 'Ação obrigatória.' });
  addAudit(req.user!, req.condoId ?? req.user!.condoId,acao, detalhe);
  res.status(201).json({ ok: true });
});

// Gestão de usuários (somente administradores da plataforma).
const soAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Apenas administradores podem gerenciar usuários.' });
  next();
};

app.get('/api/users', auth, soAdmin, (_req, res) => {
  const usuarios = db.prepare('SELECT id, email, name, role, kind, unit, block, condo_id, active FROM users ORDER BY name').all() as Record<string, string | number | null>[];
  res.json(usuarios.map((u) => ({
    id: u.id, email: u.email, name: u.name, role: u.role,
    ...(u.kind ? { kind: u.kind } : {}),
    ...(u.unit ? { unit: u.unit } : {}),
    ...(u.block ? { block: u.block } : {}),
    condoId: u.condo_id, active: Number(u.active) === 1,
  })));
});

app.post('/api/users', auth, soAdmin, (req: AuthedRequest, res) => {
  const { name, email, password, role, condoId, kind, unit, block } = req.body as Record<string, string | undefined>;
  if (!name?.trim() || !email?.trim() || !role || !condoId) {
    return res.status(400).json({ error: 'Informe nome, e-mail, perfil e condomínio.' });
  }
  if (!['sindico', 'morador', 'porteiro', 'prestador', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Perfil inválido.' });
  }
  if (!condominios.some((c) => c.id === condoId)) return res.status(400).json({ error: 'Condomínio inválido.' });
  const existe = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (existe) return res.status(409).json({ error: 'Já existe usuário com este e-mail.' });
  const id = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  db.prepare(`INSERT INTO users (id, email, name, role, kind, unit, block, condo_id, password_hash, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`)
    .run(id, email.trim().toLowerCase(), name.trim(), role, kind ?? null, unit ?? null, block ?? null, condoId, bcrypt.hashSync(password?.trim() || '123456', 10));
  if (role === 'morador') garantirCodigoMorador(id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Criou conta de usuário', `${name.trim()} · ${role} · ${condoId}`);
  res.status(201).json({ id, email: email.trim().toLowerCase(), name: name.trim(), role, condoId, active: true });
});

app.patch('/api/users/:id', auth, soAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, string | number> | undefined;
  if (!row) return res.status(404).json({ error: 'Usuário não encontrado.' });
  const patch = req.body as Record<string, string | number | undefined>;
  const permitidos = ['name', 'email', 'role', 'kind', 'unit', 'block', 'condo_id', 'condoId', 'active', 'password_hash'];
  for (const [chave, valor] of Object.entries(patch)) {
    if (!permitidos.includes(chave)) continue;
    const coluna = chave === 'condoId' ? 'condo_id' : chave;
    if (chave === 'password_hash' && valor) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(valor), 10), id);
    } else if (coluna !== 'password_hash') {
      db.prepare(`UPDATE users SET ${coluna} = ? WHERE id = ?`).run(valor ?? null, id);
    }
  }
  // Ao tornar-se morador (ou ao trocar de condomínio sem código), garante o ID pessoal.
  garantirCodigoMorador(id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Atualizou conta de usuário', id);
  res.json({ ok: true });
});

app.post('/api/users/:id/reset-password', auth, soAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) return res.status(400).json({ error: "Use 'Minha conta' para alterar sua própria senha." });
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, string | number> | undefined;
  if (!row) return res.status(404).json({ error: 'Usuário não encontrado.' });
  const senhaTemporaria = gerarSenhaAleatoria(10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(senhaTemporaria, 10), id);
  db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(id);
  revogarSessoesDoUsuario(id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Redefiniu senha de usuário', `${String(row.name)} · ${String(row.email)}`);
  addSecurityEvent(id, String(row.condo_id), 'Senha redefinida pelo administrador', `Por ${req.user!.name}`, clientIp(req));
  res.json({ ok: true, nome: String(row.name), email: String(row.email), senhaTemporaria });
});

app.delete('/api/users/:id', auth, soAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) return res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM security_events WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Excluiu conta de usuário', id);
  res.status(204).end();
});

// Backup e restauração de um condomínio (somente administradores).
// No plano gratuito do Render o SQLite é efêmero; o JSON exportado permite recuperar os dados depois.
const BACKUP_APP = 'CondoGestor';
const BACKUP_VERSION = 1;
const ROLES_VALIDAS: Role[] = ['sindico', 'morador', 'porteiro', 'prestador', 'admin'];

interface BackupUsuario {
  email: string;
  name: string;
  role: Role;
  kind?: string;
  unit?: string;
  block?: string;
  active: boolean;
  passwordHash?: string;
  twoFactorSecret?: string;
  twoFactorEnabled?: boolean;
  /** ID pessoal do morador; incluído no backup para permanecer o mesmo após uma restauração. */
  codigoMorador?: string;
}

function gerarSnapshotCondominio(condoId: string) {
  const collections: Record<string, unknown[]> = {};
  let totalRegistros = 0;
  for (const collection of COLLECTIONS) {
    const linhas = db.prepare('SELECT data FROM records WHERE condo_id = ? AND collection = ? ORDER BY id')
      .all(condoId, collection) as { data: string }[];
    collections[collection] = linhas.map((l) => JSON.parse(l.data) as unknown);
    totalRegistros += linhas.length;
  }
  const usuarios = db.prepare(`SELECT email, name, role, kind, unit, block, active, password_hash, two_factor_secret, two_factor_enabled, codigo_morador
    FROM users WHERE condo_id = ? ORDER BY email`).all(condoId) as Record<string, string | number | null>[];
  const users: BackupUsuario[] = usuarios.map((u) => ({
    email: String(u.email), name: String(u.name), role: u.role as Role,
    ...(u.kind ? { kind: String(u.kind) } : {}),
    ...(u.unit ? { unit: String(u.unit) } : {}),
    ...(u.block ? { block: String(u.block) } : {}),
    active: Number(u.active) === 1,
    ...(u.password_hash ? { passwordHash: String(u.password_hash) } : {}),
    ...(u.two_factor_secret ? { twoFactorSecret: String(u.two_factor_secret) } : {}),
    twoFactorEnabled: Number(u.two_factor_enabled) === 1,
    ...(u.codigo_morador ? { codigoMorador: String(u.codigo_morador) } : {}),
  }));
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    condoId,
    condominio: condominios.find((c) => c.id === condoId) ?? null,
    totalRegistros,
    collections,
    users,
  };
}

app.get('/api/admin/backup', auth, soAdmin, (req: AuthedRequest, res) => {
  const condoId = req.condoId ?? req.user!.condoId;
  const snapshot = gerarSnapshotCondominio(condoId);
  addAudit(req.user!, condoId, 'Exportou backup do condomínio', `${snapshot.totalRegistros} registros · ${snapshot.users.length} usuários`);
  res.json(snapshot);
});

app.post('/api/admin/restore', auth, soAdmin, (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.app !== BACKUP_APP || body.version !== BACKUP_VERSION) {
    return res.status(400).json({ error: 'Arquivo de backup inválido ou de versão incompatível.' });
  }
  const condoId = typeof body.condoId === 'string' && body.condoId.trim()
    ? body.condoId.trim()
    : (req.condoId ?? req.user!.condoId);
  if (!condominios.some((c) => c.id === condoId)) {
    return res.status(400).json({ error: 'O condomínio do backup não existe nesta instalação.' });
  }
  const collections = body.collections;
  if (!collections || typeof collections !== 'object' || Array.isArray(collections)) {
    return res.status(400).json({ error: 'Backup sem registros para restaurar.' });
  }
  const porColecao: { collection: string; id: string; data: string }[] = [];
  const resumo: Record<string, number> = {};
  for (const [collection, itens] of Object.entries(collections as Record<string, unknown>)) {
    if (!COLLECTIONS.includes(collection as keyof typeof seed)) {
      return res.status(400).json({ error: `Coleção desconhecida no backup: ${collection}.` });
    }
    if (!Array.isArray(itens)) {
      return res.status(400).json({ error: `Coleção inválida no backup: ${collection}.` });
    }
    resumo[collection] = itens.length;
    for (const item of itens) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return res.status(400).json({ error: `Registro inválido em ${collection}.` });
      }
      const id = (item as { id?: unknown }).id;
      if (typeof id !== 'string' || !id.trim()) {
        return res.status(400).json({ error: `Registro sem identificador em ${collection}.` });
      }
      porColecao.push({ collection, id, data: JSON.stringify(item) });
    }
  }
  const usuariosBrutos = body.users === undefined ? [] : body.users;
  if (!Array.isArray(usuariosBrutos)) {
    return res.status(400).json({ error: 'Lista de usuários inválida no backup.' });
  }
  const usuarios: BackupUsuario[] = [];
  for (const bruto of usuariosBrutos) {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
      return res.status(400).json({ error: 'Usuário inválido no backup.' });
    }
    const u = bruto as Record<string, unknown>;
    const email = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
    const name = typeof u.name === 'string' ? u.name.trim() : '';
    const role = u.role as Role;
    if (!email || !email.includes('@') || !name || !ROLES_VALIDAS.includes(role)) {
      return res.status(400).json({ error: 'Usuário com dados inválidos no backup.' });
    }
    if (u.passwordHash !== undefined && typeof u.passwordHash !== 'string') {
      return res.status(400).json({ error: 'Usuário com senha inválida no backup.' });
    }
    const codigoMorador = typeof u.codigoMorador === 'string' ? normalizarCodigoMorador(u.codigoMorador) : '';
    usuarios.push({
      email, name, role,
      ...(typeof u.kind === 'string' && u.kind ? { kind: u.kind } : {}),
      ...(typeof u.unit === 'string' && u.unit ? { unit: u.unit } : {}),
      ...(typeof u.block === 'string' && u.block ? { block: u.block } : {}),
      active: u.active !== false,
      ...(typeof u.passwordHash === 'string' && u.passwordHash ? { passwordHash: u.passwordHash } : {}),
      ...(typeof u.twoFactorSecret === 'string' && u.twoFactorSecret ? { twoFactorSecret: u.twoFactorSecret } : {}),
      twoFactorEnabled: u.twoFactorEnabled === true,
      ...(codigoMorador ? { codigoMorador } : {}),
    });
  }

  try {
    db.exec('BEGIN');
    for (const collection of Object.keys(resumo)) {
      db.prepare('DELETE FROM records WHERE condo_id = ? AND collection = ?').run(condoId, collection);
    }
    const inserirRegistro = db.prepare('INSERT OR REPLACE INTO records (collection, id, condo_id, data) VALUES (?, ?, ?, ?)');
    for (const registro of porColecao) inserirRegistro.run(registro.collection, registro.id, condoId, registro.data);

    const buscarUsuario = db.prepare('SELECT id FROM users WHERE email = ?');
    const inserirUsuario = db.prepare(`INSERT INTO users
      (id, email, name, role, kind, unit, block, condo_id, password_hash, active, two_factor_secret, two_factor_enabled, codigo_morador)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const atualizarUsuario = db.prepare(`UPDATE users SET name = ?, role = ?, kind = ?, unit = ?, block = ?,
      condo_id = ?, active = ?, password_hash = COALESCE(?, password_hash),
      two_factor_secret = COALESCE(?, two_factor_secret), two_factor_enabled = ?, codigo_morador = ? WHERE id = ?`);
    const emailAtual = req.user!.email?.toLowerCase();
    const limparCodigosRecuperacao = db.prepare('DELETE FROM recovery_codes WHERE user_id = ?');
    let usuariosRestaurados = 0;
    let indice = 0;
    for (const u of usuarios) {
      if (emailAtual && u.email === emailAtual) continue;
      indice += 1;
      const existente = buscarUsuario.get(u.email) as { id: string } | undefined;
      // Preserva o ID de morador do backup quando ele está livre no condomínio; senão gera um novo.
      const codigoBackup = u.codigoMorador && codigoMoradorDisponivel(condoId, u.codigoMorador, existente?.id) ? u.codigoMorador : '';
      const codigoRestaurado = u.role === 'morador' ? (codigoBackup || gerarCodigoMoradorUnico(condoId)) : null;
      let idRestaurado: string;
      if (existente) {
        idRestaurado = existente.id;
        atualizarUsuario.run(u.name, u.role, u.kind ?? null, u.unit ?? null, u.block ?? null, condoId,
          u.active ? 1 : 0, u.passwordHash ?? null, u.twoFactorSecret ?? null, u.twoFactorEnabled ? 1 : 0, codigoRestaurado, existente.id);
      } else {
        idRestaurado = `u-${Date.now()}-${indice}-${Math.random().toString(36).slice(2, 7)}`;
        inserirUsuario.run(idRestaurado,
          u.email, u.name, u.role, u.kind ?? null, u.unit ?? null, u.block ?? null, condoId,
          u.passwordHash ?? bcrypt.hashSync('123456', 10), u.active ? 1 : 0,
          u.twoFactorSecret ?? null, u.twoFactorEnabled ? 1 : 0, codigoRestaurado);
      }
      // Códigos de recuperação não fazem parte do backup: invalida lotes antigos dos usuários restaurados.
      limparCodigosRecuperacao.run(idRestaurado);
      usuariosRestaurados += 1;
    }
    db.exec('COMMIT');
    addAudit(req.user!, condoId, 'Restaurou backup do condomínio', `${porColecao.length} registros · ${usuariosRestaurados} usuários`);
    res.json({ ok: true, condoId, registros: porColecao.length, colecoes: resumo, usuarios: usuariosRestaurados });
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* transação já encerrada */ }
    throw e;
  }
});

// LGPD: exportação e solicitação de exclusão dos dados do titular.
app.get('/api/me/data', auth, (req: AuthedRequest, res) => {
  const u = req.user!;
  const condoId = req.condoId ?? u.condoId;
  const identificadores = [u.id, u.name, u.email].filter(Boolean) as string[];
  const pertence = (item: Record<string, unknown>) => Object.values(item)
    .some((valor) => typeof valor === 'string' && identificadores.includes(valor));
  const dados: Record<string, unknown> = {
    conta: {
      id: u.id, nome: u.name, email: u.email, perfil: u.role, condominio: condoId,
      ...(u.role === 'morador' ? { codigoMorador: garantirCodigoMorador(u.id) } : {}),
    },
    exportadoEm: new Date().toISOString(),
  };
  for (const collection of COLLECTIONS) {
    if (collection === 'settings') continue;
    const linhas = db.prepare('SELECT data FROM records WHERE condo_id = ? AND collection = ?').all(condoId, collection) as { data: string }[];
    const itens = linhas.map((l) => JSON.parse(l.data) as Record<string, unknown>).filter(pertence);
    if (itens.length) dados[collection] = itens;
  }
  dados.eventosSeguranca = db.prepare('SELECT action AS acao, detail AS detalhe, ip, created_at AS em FROM security_events WHERE user_id = ? ORDER BY created_at DESC')
    .all(u.id);
  res.json(dados);
});

app.delete('/api/me/data', auth, (req: AuthedRequest, res) => {
  const u = req.user!;
  db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(u.id);
  db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(u.id);
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(u.id);
  db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(u.id);
  db.prepare('DELETE FROM security_events WHERE user_id = ?').run(u.id);
  addAudit(u, req.condoId ?? u.condoId, 'Solicitou exclusão de dados', u.email);
  res.json({ ok: true });
});

app.post('/api/push/subscribe', auth, (req: AuthedRequest, res) => {
  const subscription = req.body?.subscription;
  if (!subscription?.endpoint) return res.status(400).json({ error: 'Inscrição inválida.' });
  db.prepare('INSERT OR REPLACE INTO push_subscriptions (user_id, condo_id, subscription) VALUES (?, ?, ?)')
    .run(req.user!.id, req.condoId ?? req.user!.condoId, JSON.stringify(subscription));
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', auth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND condo_id = ?').run(req.user!.id, req.condoId ?? req.user!.condoId);
  res.json({ ok: true });
});

app.get('/api/push/status', auth, (req: AuthedRequest, res) => {
  const inscrito = db.prepare('SELECT 1 AS ok FROM push_subscriptions WHERE user_id = ? AND condo_id = ?')
    .get(req.user!.id, req.condoId ?? req.user!.condoId);
  res.json({ inscrito: !!inscrito });
});

app.post('/api/push/test', auth, async (req: AuthedRequest, res) => {
  const enviados = await enviarPush(req.condoId ?? req.user!.condoId, 'CondoGestor', 'Notificação de teste recebida com sucesso.', '/');
  addAudit(req.user!, req.condoId ?? req.user!.condoId, 'Enviou notificação push de teste', `${enviados} destinatário(s)`);
  res.json({ ok: true, enviados });
});

// ----- Pagamentos (Fase 1): conta recebedora, cobranças, Pix estático e baixa manual -----
const PIX_TIPOS: PixKeyType[] = ['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'];
type FormaPagamento = NonNullable<Charge['formaPagamento']>;
const FORMAS_PAGAMENTO: FormaPagamento[] = ['pix', 'dinheiro', 'transferencia', 'outro'];
const FORMA_LABEL: Record<FormaPagamento, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', transferencia: 'Transferência bancária', outro: 'Outro',
};

function normalizarChavePix(tipo: PixKeyType, bruta: string): { chave?: string; erro?: string } {
  const valor = bruta.trim();
  if (!valor) return { erro: 'Informe a chave Pix.' };
  if (tipo === 'cpf' || tipo === 'cnpj') {
    const digitos = valor.replace(/\D/g, '');
    const esperado = tipo === 'cpf' ? 11 : 14;
    if (digitos.length !== esperado) return { erro: tipo === 'cpf' ? 'CPF do Pix deve ter 11 dígitos.' : 'CNPJ do Pix deve ter 14 dígitos.' };
    return { chave: digitos };
  }
  if (tipo === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) return { erro: 'E-mail do Pix inválido.' };
    return { chave: valor.toLowerCase() };
  }
  if (tipo === 'telefone') {
    const digitos = valor.replace(/\D/g, '');
    if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) return { chave: `+${digitos}` };
    if (digitos.length === 10 || digitos.length === 11) return { chave: `+55${digitos}` };
    return { erro: 'Telefone do Pix inválido. Informe DDD + número.' };
  }
  if (!/^[A-Za-z0-9-]{16,77}$/.test(valor)) return { erro: 'Chave aleatória do Pix inválida.' };
  return { chave: valor };
}

function situacaoCobranca(charge: Charge): 'pendente' | 'pago' | 'vencido' | 'cancelado' {
  if (charge.status !== 'pendente') return charge.status;
  return charge.vencimento < todayISO() ? 'vencido' : 'pendente';
}

app.get('/api/payments/settings', auth, soAdmin, (req: AuthedRequest, res) => {
  res.json(lerConfig(req.condoId ?? req.user!.condoId));
});

app.put('/api/payments/settings', auth, soAdmin, (req: AuthedRequest, res) => {
  const condoId = req.condoId ?? req.user!.condoId;
  const atual = lerConfig(condoId);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const pagamentosAtivos = body.pagamentosAtivos === undefined ? !!atual.pagamentosAtivos : !!body.pagamentosAtivos;
  const cobrancaReservas = body.cobrancaReservas === undefined ? !!atual.cobrancaReservas : !!body.cobrancaReservas;
  const recebedorNome = typeof body.recebedorNome === 'string' ? body.recebedorNome.trim().slice(0, 120) : (atual.recebedorNome ?? '');
  const documento = typeof body.recebedorDocumento === 'string'
    ? body.recebedorDocumento.replace(/\D/g, '')
    : (atual.recebedorDocumento ?? '').replace(/\D/g, '');
  const pixTipo = (PIX_TIPOS.includes(body.pixTipo as PixKeyType) ? body.pixTipo : (atual.pixTipo ?? 'aleatoria')) as PixKeyType;
  const pixBruta = typeof body.pixChave === 'string' ? body.pixChave : (atual.pixChave ?? '');
  const cidade = typeof body.cidade === 'string' ? body.cidade.trim().slice(0, 60) : (atual.cidade ?? '');
  const taxaCondominial = body.taxaCondominial === undefined ? Number(atual.taxaCondominial ?? 0) : Number(body.taxaCondominial);
  const diaVencimento = body.diaVencimento === undefined ? Number(atual.diaVencimento ?? 10) : Number(body.diaVencimento);
  const multaAtrasoPercentual = body.multaAtrasoPercentual === undefined
    ? Number(atual.multaAtrasoPercentual ?? 0)
    : Number(body.multaAtrasoPercentual);
  const jurosAtrasoPercentualMes = body.jurosAtrasoPercentualMes === undefined
    ? Number(atual.jurosAtrasoPercentualMes ?? 0)
    : Number(body.jurosAtrasoPercentualMes);
  const carenciaAtrasoDias = body.carenciaAtrasoDias === undefined
    ? Number(atual.carenciaAtrasoDias ?? 0)
    : Number(body.carenciaAtrasoDias);
  const avisosCobrancaAtivos = body.avisosCobrancaAtivos === undefined
    ? !!atual.avisosCobrancaAtivos
    : !!body.avisosCobrancaAtivos;
  const diasAntecedenciaAviso = body.diasAntecedenciaAviso === undefined
    ? Number(atual.diasAntecedenciaAviso ?? 3)
    : Number(body.diasAntecedenciaAviso);
  const valores: Record<string, number> = { ...(atual.valores ?? {}) };
  if (body.valores && typeof body.valores === 'object' && !Array.isArray(body.valores)) {
    for (const [area, valor] of Object.entries(body.valores as Record<string, unknown>)) {
      const numero = Number(valor);
      if (Number.isFinite(numero) && numero >= 0) valores[area] = Math.round(numero * 100) / 100;
    }
  }

  if (documento && documento.length !== 11 && documento.length !== 14) {
    return res.status(400).json({ error: 'CPF/CNPJ do recebedor deve ter 11 ou 14 dígitos.' });
  }
  if (!Number.isFinite(taxaCondominial) || taxaCondominial < 0) {
    return res.status(400).json({ error: 'Informe um valor válido para a taxa condominial.' });
  }
  if (!Number.isInteger(diaVencimento) || diaVencimento < 1 || diaVencimento > 31) {
    return res.status(400).json({ error: 'Dia de vencimento deve ser um número entre 1 e 31.' });
  }
  if (!Number.isFinite(multaAtrasoPercentual) || multaAtrasoPercentual < 0 || multaAtrasoPercentual > 20) {
    return res.status(400).json({ error: 'A multa por atraso deve ficar entre 0% e 20%.' });
  }
  if (!Number.isFinite(jurosAtrasoPercentualMes) || jurosAtrasoPercentualMes < 0 || jurosAtrasoPercentualMes > 20) {
    return res.status(400).json({ error: 'Os juros por atraso devem ficar entre 0% e 20% ao mês.' });
  }
  if (!Number.isInteger(carenciaAtrasoDias) || carenciaAtrasoDias < 0 || carenciaAtrasoDias > 30) {
    return res.status(400).json({ error: 'A carência por atraso deve ser um número inteiro de 0 a 30 dias.' });
  }
  if (!Number.isInteger(diasAntecedenciaAviso) || diasAntecedenciaAviso < 0 || diasAntecedenciaAviso > 15) {
    return res.status(400).json({ error: 'A antecedência dos avisos deve ser um número inteiro de 0 a 15 dias.' });
  }
  let pixChave = '';
  if (pixBruta.trim()) {
    const resultado = normalizarChavePix(pixTipo, pixBruta);
    if (resultado.erro) return res.status(400).json({ error: resultado.erro });
    pixChave = resultado.chave ?? '';
  }
  if (pagamentosAtivos) {
    if (!recebedorNome) return res.status(400).json({ error: 'Informe o nome do recebedor para ativar os pagamentos.' });
    if (!cidade) return res.status(400).json({ error: 'Informe a cidade do recebedor para ativar os pagamentos.' });
    if (!pixChave) return res.status(400).json({ error: 'Informe a chave Pix para ativar os pagamentos.' });
  }

  const nova: Setting = {
    ...atual,
    cobrancaReservas,
    valores,
    pagamentosAtivos,
    recebedorNome,
    recebedorDocumento: documento,
    pixTipo,
    pixChave,
    cidade,
    taxaCondominial: Math.round(taxaCondominial * 100) / 100,
    diaVencimento,
    multaAtrasoPercentual: Math.round(multaAtrasoPercentual * 100) / 100,
    jurosAtrasoPercentualMes: Math.round(jurosAtrasoPercentualMes * 100) / 100,
    carenciaAtrasoDias,
    avisosCobrancaAtivos,
    diasAntecedenciaAviso,
  };
  salvarConfig(condoId, nova);
  const temEncargos = multaAtrasoPercentual > 0 || jurosAtrasoPercentualMes > 0;
  const detalheAvisos = avisosCobrancaAtivos
    ? `avisos push: ${diasAntecedenciaAviso === 0 ? 'somente em atraso' : `${diasAntecedenciaAviso} dia(s) de antecedência e atraso`}`
    : 'sem avisos automáticos';
  addAudit(
    req.user!, condoId, 'Atualizou configuração de pagamentos',
    `${pagamentosAtivos ? 'Recebimento ativo' : 'Recebimento inativo'} · ${recebedorNome || 'sem recebedor'} · Pix ${pixTipo} · taxa ${fmtBRL(nova.taxaCondominial ?? 0)} · vencimento dia ${diaVencimento}`
    + (temEncargos
      ? ` · encargos: multa ${nova.multaAtrasoPercentual}% · juros ${nova.jurosAtrasoPercentualMes}% a.m. · carência ${carenciaAtrasoDias} dia(s)`
      : ' · sem encargos por atraso')
    + ` · ${detalheAvisos}`,
  );
  res.json(nova);
});

app.post('/api/payments/avisos/executar', auth, soAdmin, async (req: AuthedRequest, res) => {
  const condoId = req.condoId ?? req.user!.condoId;
  try {
    const resultado = await executarAvisosCobranca(condoId, req.user);
    res.json({ ok: true, ...resultado });
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Não foi possível executar os avisos.' });
  }
});

app.post('/api/payments/charges/generate', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!ehGestor(user)) return res.status(403).json({ error: 'Apenas síndico ou administrador podem gerar cobranças.' });
  const condoId = req.condoId ?? user.condoId;
  const { competencia } = (req.body ?? {}) as { competencia?: string };
  if (!competencia || !competenciaValida(competencia)) return res.status(400).json({ error: 'Informe a competência no formato AAAA-MM.' });
  const config = lerConfig(condoId);
  if (!config.pagamentosAtivos) return res.status(400).json({ error: 'Ative o recebimento de pagamentos antes de gerar cobranças.' });
  if (!config.pixChave) return res.status(400).json({ error: 'Cadastre a chave Pix do condomínio antes de gerar cobranças.' });

  const unidades = lerColecao<Unit>(condoId, 'units');
  const reservas = lerColecao<Reservation>(condoId, 'reservations');
  const existentes = lerColecao<Charge>(condoId, 'charges');
  const vencimento = vencimentoDaCompetencia(competencia, config.diaVencimento ?? 10);
  const criadas: Charge[] = [];
  const ignoradas: string[] = [];

  for (const unidade of unidades) {
    const codigo = `${unidade.bloco}-${unidade.numero}`;
    const jaEmitida = existentes.some((c) => c.tipo === 'taxa' && c.unidade === codigo && c.competencia === competencia && c.status !== 'cancelado')
      || criadas.some((c) => c.unidade === codigo);
    if (jaEmitida) { ignoradas.push(codigo); continue; }

    const taxa = Number.isFinite(unidade.taxaCondominial) ? Number(unidade.taxaCondominial) : Number(config.taxaCondominial ?? 0);
    const reservasDaUnidade = reservas.filter((r) => r.unidade === codigo && r.cobrancaModo === 'mensal'
      && r.status !== 'cancelada' && r.pagamentoStatus !== 'pago' && !r.cobrancaId && Number(r.valor) > 0);
    if (taxa <= 0 && reservasDaUnidade.length === 0) { ignoradas.push(codigo); continue; }

    const itens: ChargeItem[] = [];
    if (taxa > 0) itens.push({ tipo: 'taxa', descricao: 'Taxa condominial', valor: Math.round(taxa * 100) / 100 });
    for (const r of reservasDaUnidade) {
      itens.push({ tipo: 'reserva', descricao: `Reserva · ${r.area} · ${dataBR(r.data)}`, valor: Math.round(Number(r.valor) * 100) / 100, reservaId: r.id });
    }
    const valor = Math.round(itens.reduce((soma, item) => soma + item.valor, 0) * 100) / 100;
    const descricao = taxa > 0
      ? (reservasDaUnidade.length ? `Taxa condominial + ${reservasDaUnidade.length} reserva(s)` : 'Taxa condominial')
      : `Reserva de área · ${reservasDaUnidade.map((r) => r.area).join(', ')}`;
    const charge = criarCobranca(condoId, { unidade: codigo, competencia, tipo: 'taxa', descricao, valor, vencimento, itens }, user.name);
    criadas.push(charge);
    for (const r of reservasDaUnidade) {
      atualizarRegistro(condoId, 'reservations', { ...r, cobrancaId: charge.id, cobrancaModo: 'mensal' as const, pagamentoStatus: 'pendente' as const });
    }
    notificarUnidade(
      condoId, codigo, 'Nova cobrança disponível',
      `${descricao} · ${fmtBRL(valor)} · vencimento ${dataBR(vencimento)}. Pague por Pix na tela Pagamentos.`,
    );
  }

  const total = Math.round(criadas.reduce((soma, c) => soma + c.valor, 0) * 100) / 100;
  if (criadas.length) {
    addAudit(user, condoId, 'Gerou cobranças mensais', `Competência ${competencia} · ${criadas.length} cobrança(s) · ${fmtBRL(total)}`);
  }
  res.status(201).json({ competencia, criadas, ignoradas, total });
});

app.post('/api/payments/reservations/:id/charge', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const condoId = req.condoId ?? user.condoId;
  const reserva = lerColecao<Reservation>(condoId, 'reservations').find((r) => r.id === String(req.params.id));
  if (!reserva) return res.status(404).json({ error: 'Reserva não encontrada.' });
  const ehDono = user.role === 'morador' && reserva.solicitante === user.name;
  if (!ehGestor(user) && !ehDono) return res.status(403).json({ error: 'Você não tem permissão para cobrar esta reserva.' });
  if (reserva.status === 'cancelada') return res.status(400).json({ error: 'Reserva cancelada não pode ser cobrada.' });
  const config = lerConfig(condoId);
  if (!config.pagamentosAtivos) return res.status(400).json({ error: 'O recebimento de pagamentos ainda não foi ativado pelo administrador.' });
  if (!config.cobrancaReservas) return res.status(400).json({ error: 'A cobrança por reservas está desativada.' });
  if (!config.pixChave) return res.status(400).json({ error: 'Cadastre a chave Pix do condomínio antes de gerar cobranças.' });

  const existente = lerColecao<Charge>(condoId, 'charges').find((c) => c.status !== 'cancelado'
    && (c.reservaId === reserva.id || c.itens.some((item) => item.reservaId === reserva.id)));
  if (existente) {
    if (existente.status === 'pago' || reserva.pagamentoStatus === 'pago') return res.status(409).json({ error: 'Esta reserva já está paga.' });
    return res.status(200).json({ ...existente, existente: true });
  }
  if (reserva.pagamentoStatus === 'pago') return res.status(409).json({ error: 'Esta reserva já está paga.' });
  const valor = Math.round(Number(reserva.valor ?? 0) * 100) / 100;
  if (!Number.isFinite(valor) || valor <= 0) return res.status(400).json({ error: 'Reserva sem valor a cobrar.' });

  const hoje = todayISO();
  const prazo = diasAFrente(3);
  const vencimento = reserva.data >= hoje && reserva.data < prazo ? reserva.data : prazo;
  const charge = criarCobranca(condoId, {
    unidade: reserva.unidade,
    competencia: hoje.slice(0, 7),
    tipo: 'reserva',
    descricao: `Reserva · ${reserva.area} · ${dataBR(reserva.data)}`,
    valor,
    vencimento,
    itens: [{ tipo: 'reserva', descricao: `Reserva de ${reserva.area} em ${dataBR(reserva.data)}`, valor, reservaId: reserva.id }],
    reservaId: reserva.id,
  }, user.name);
  atualizarRegistro(condoId, 'reservations', {
    ...reserva, valor, cobrancaId: charge.id, cobrancaModo: 'avista' as const, pagamentoStatus: 'pendente' as const,
  });
  addAudit(user, condoId, 'Gerou cobrança de reserva', `${reserva.unidade} · ${reserva.area} · ${fmtBRL(valor)}`);
  if (!ehDono) {
    notificarUnidade(
      condoId, reserva.unidade, 'Nova cobrança de reserva',
      `${reserva.area} em ${dataBR(reserva.data)} · ${fmtBRL(valor)} · vencimento ${dataBR(vencimento)}.`,
    );
  }
  res.status(201).json(charge);
});

app.get('/api/payments/charges', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!ehGestor(user) && user.role !== 'morador') return res.status(403).json({ error: 'Você não tem permissão para visualizar cobranças.' });
  const condoId = req.condoId ?? user.condoId;
  let charges = lerColecao<Charge>(condoId, 'charges');
  if (user.role === 'morador') charges = charges.filter((c) => c.unidade === unidadeDoUsuario(user));
  charges.sort((a, b) => (b.competencia || '').localeCompare(a.competencia || '') || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  const config = lerConfig(condoId);
  res.json(charges.map((c) => {
    const encargos = encargosCobranca(c, regrasEncargosDe(config));
    const valorAtual = c.status === 'pago'
      ? Math.round(Number(c.valorPago ?? c.valor) * 100) / 100
      : c.status === 'cancelado' ? c.valor : encargos.total;
    return { ...c, situacao: situacaoCobranca(c), encargos, valorAtual };
  }));
});

app.post('/api/payments/charges/:id/confirm', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!ehGestor(user)) return res.status(403).json({ error: 'Apenas síndico ou administrador podem confirmar pagamentos.' });
  const condoId = req.condoId ?? user.condoId;
  const charge = lerColecao<Charge>(condoId, 'charges').find((c) => c.id === String(req.params.id));
  if (!charge) return res.status(404).json({ error: 'Cobrança não encontrada.' });
  if (charge.status === 'pago') return res.status(409).json({ error: 'Esta cobrança já foi confirmada.' });
  if (charge.status === 'cancelado') return res.status(400).json({ error: 'Cobrança cancelada não pode ser confirmada.' });

  const body = (req.body ?? {}) as { observacao?: unknown; formaPagamento?: unknown; aplicarEncargos?: unknown };
  const forma = FORMAS_PAGAMENTO.includes(body.formaPagamento as FormaPagamento) ? (body.formaPagamento as FormaPagamento) : 'pix';
  const observacao = typeof body.observacao === 'string' ? body.observacao.trim().slice(0, 300) : '';
  const config = lerConfig(condoId);
  const encargos = encargosCobranca(charge, regrasEncargosDe(config));
  const aplicarEncargos = body.aplicarEncargos !== false;
  const multaAplicada = aplicarEncargos ? encargos.multa : 0;
  const jurosAplicados = aplicarEncargos ? encargos.juros : 0;
  const valorPago = Math.round((Number(charge.valor) + multaAplicada + jurosAplicados) * 100) / 100;
  const detalheEncargos = multaAplicada + jurosAplicados > 0
    ? ` · total ${fmtBRL(valorPago)} (multa ${fmtBRL(multaAplicada)} + juros ${fmtBRL(jurosAplicados)} · ${encargos.diasCobrados} dia(s) de atraso)`
    : '';
  const pagoEm = new Date().toISOString();
  const atualizada: Charge = {
    ...charge,
    status: 'pago',
    pagoEm,
    confirmadoPor: user.name,
    formaPagamento: forma,
    valorPago,
    ...(multaAplicada > 0 ? { multaAplicada } : {}),
    ...(jurosAplicados > 0 ? { jurosAplicados } : {}),
    ...(observacao ? { observacao } : {}),
    eventos: [
      ...eventosDaCobranca(charge),
      { em: pagoEm, tipo: 'paga', descricao: `Pagamento confirmado · ${FORMA_LABEL[forma]}${detalheEncargos}`, por: user.name },
    ],
  };
  atualizarRegistro(condoId, 'charges', atualizada);

  const reservas = lerColecao<Reservation>(condoId, 'reservations');
  const ids = new Set<string>([
    ...(charge.reservaId ? [charge.reservaId] : []),
    ...charge.itens.filter((item) => item.reservaId).map((item) => item.reservaId as string),
  ]);
  for (const r of reservas) {
    if (ids.has(r.id) || r.cobrancaId === charge.id) {
      atualizarRegistro(condoId, 'reservations', { ...r, pagamentoStatus: 'pago' as const, cobrancaId: charge.id });
    }
  }
  addAudit(
    user, condoId, 'Confirmou pagamento',
    `${charge.unidade} · ${charge.descricao} · ${fmtBRL(valorPago)}`
    + (multaAplicada + jurosAplicados > 0
      ? ` (original ${fmtBRL(charge.valor)} + multa ${fmtBRL(multaAplicada)} + juros ${fmtBRL(jurosAplicados)} · ${encargos.diasCobrados} dia(s) de atraso)`
      : '')
    + (observacao ? ` · ${observacao}` : ''),
  );
  notificarUnidade(
    condoId, charge.unidade, 'Pagamento confirmado',
    `${charge.descricao} · ${fmtBRL(valorPago)} · ${FORMA_LABEL[forma]}. Obrigado!`,
  );
  res.json(atualizada);
});

app.post('/api/payments/charges/:id/cancel', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!ehGestor(user)) return res.status(403).json({ error: 'Apenas síndico ou administrador podem cancelar cobranças.' });
  const condoId = req.condoId ?? user.condoId;
  const charge = lerColecao<Charge>(condoId, 'charges').find((c) => c.id === String(req.params.id));
  if (!charge) return res.status(404).json({ error: 'Cobrança não encontrada.' });
  if (charge.status === 'pago') return res.status(409).json({ error: 'Cobrança paga não pode ser cancelada.' });
  if (charge.status === 'cancelado') return res.status(409).json({ error: 'Esta cobrança já está cancelada.' });

  const canceladoEm = new Date().toISOString();
  const atualizada: Charge = {
    ...charge,
    status: 'cancelado',
    canceladoEm,
    canceladoPor: user.name,
    eventos: [
      ...eventosDaCobranca(charge),
      { em: canceladoEm, tipo: 'cancelada', descricao: 'Cobrança cancelada', por: user.name },
    ],
  };
  atualizarRegistro(condoId, 'charges', atualizada);
  for (const r of lerColecao<Reservation>(condoId, 'reservations')) {
    if (r.cobrancaId === charge.id) {
      const { cobrancaId: _vinculo, ...semVinculo } = r;
      atualizarRegistro(condoId, 'reservations', {
        ...semVinculo,
        pagamentoStatus: Number(r.valor ?? 0) > 0 ? 'pendente' : 'nao_cobrado',
      });
    }
  }
  addAudit(user, condoId, 'Cancelou cobrança', `${charge.unidade} · ${charge.descricao} · ${fmtBRL(charge.valor)}`);
  notificarUnidade(
    condoId, charge.unidade, 'Cobrança cancelada',
    `${charge.descricao} · ${fmtBRL(charge.valor)}. Fale com a administração em caso de dúvida.`,
  );
  res.json(atualizada);
});

app.get('/api/payments/charges/:id/pix', auth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const condoId = req.condoId ?? user.condoId;
  const charge = lerColecao<Charge>(condoId, 'charges').find((c) => c.id === String(req.params.id));
  if (!charge) return res.status(404).json({ error: 'Cobrança não encontrada.' });
  const permitido = ehGestor(user) || (user.role === 'morador' && charge.unidade === unidadeDoUsuario(user));
  if (!permitido) return res.status(403).json({ error: 'Você não tem permissão para acessar esta cobrança.' });
  if (charge.status === 'pago') return res.status(409).json({ error: 'Esta cobrança já foi paga.' });
  if (charge.status === 'cancelado') return res.status(400).json({ error: 'Cobrança cancelada.' });
  const config = lerConfig(condoId);
  if (!config.pagamentosAtivos || !config.pixChave) return res.status(400).json({ error: 'O recebimento por Pix não está configurado.' });
  try {
    const encargos = encargosCobranca(charge, regrasEncargosDe(config));
    const payload = gerarPixPayload({
      chave: config.pixChave,
      nome: config.recebedorNome ?? 'CONDOMINIO',
      cidade: config.cidade ?? 'CIDADE',
      valor: encargos.total,
      txid: charge.id,
    });
    res.json({
      chargeId: charge.id, payload, valor: encargos.total, valorOriginal: charge.valor, encargos,
      recebedor: config.recebedorNome, cidade: config.cidade, pixTipo: config.pixTipo, chave: config.pixChave,
    });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Não foi possível gerar o Pix.' });
  }
});

app.post('/api/:collection', auth, (req: AuthedRequest, res) => {
  const collection = String(req.params.collection);
  if (!COLLECTIONS.includes(collection as keyof typeof seed) || !can(collection, req.user!, 'create')) {
    return res.status(403).json({ error: 'Você não tem permissão para criar neste módulo.' });
  }
  if (collection === 'settings') {
    return res.status(400).json({ error: 'As configurações são alteradas pela tela de administração.' });
  }
  const item = req.body as { id?: string };
  if (!item || !item.id) return res.status(400).json({ error: 'Registro inválido.' });
  if (collection === 'reservations' && !ehGestor(req.user!)) {
    // Morador não define status nem vínculo de pagamento ao criar a reserva.
    const reserva = item as unknown as Reservation;
    reserva.status = 'pendente';
    delete reserva.cobrancaId;
    reserva.pagamentoStatus = Number(reserva.valor) > 0 ? 'pendente' : 'nao_cobrado';
  }
  if (collection === 'attachments') {
    const anexo = item as unknown as Attachment;
    if (!podeEnviarAnexo(anexo.entidade, req.user!.role)) {
      return res.status(403).json({ error: 'Seu perfil não pode enviar anexos para este destino.' });
    }
    if (typeof anexo.dataUrl === 'string' && tamanhoEmBytes(anexo.dataUrl) > TAMANHO_MAX_ANEXO) {
      return res.status(413).json({ error: 'Arquivo muito grande. Limite de 5 MB.' });
    }
    const erroAnexo = validarAnexo(anexo.entidade, anexo);
    if (erroAnexo) return res.status(400).json({ error: erroAnexo });
  }
  const condoId = req.condoId ?? req.user!.condoId;
  db.prepare('INSERT OR REPLACE INTO records (collection, id, condo_id, data) VALUES (?, ?, ?, ?)')
    .run(collection, item.id, condoId, JSON.stringify(item));
  addAudit(req.user!, condoId,`Incluiu registro em ${collection}`, item.id);
  if (collection === 'notices' || collection === 'emergencies') {
    const dados = item as unknown as { titulo?: string; corpo?: string; descricao?: string };
    void enviarPush(
      condoId,
      collection === 'emergencies' ? `Emergência: ${dados.titulo ?? 'Alerta'}` : dados.titulo ?? 'Novo comunicado',
      dados.corpo ?? dados.descricao ?? '',
      collection === 'emergencies' ? '/emergencias' : '/comunicados',
    );
  }
  notificarEventoDeRotina(condoId, {
    colecao: collection, acao: 'criar', atorId: req.user!.id, atorPapel: req.user!.role,
    depois: item as unknown as Record<string, unknown>,
  });
  res.status(201).json(item);
});

app.patch('/api/:collection/:id', auth, (req: AuthedRequest, res) => {
  const collection = String(req.params.collection);
  const id = String(req.params.id);
  const row = db.prepare('SELECT data FROM records WHERE condo_id = ? AND collection = ? AND id = ?').get(req.condoId ?? req.user!.condoId, collection, id) as { data: string } | undefined;
  if (!row) return res.status(404).json({ error: 'Registro não encontrado.' });
  const existing = JSON.parse(row.data) as Record<string, unknown>;
  const patch = req.body as Record<string, unknown>;
  if (!can(collection, req.user!, 'update', existing, patch)) {
    return res.status(403).json({ error: 'Você não tem permissão para alterar este registro.' });
  }
  if (collection === 'settings') {
    return res.status(400).json({ error: 'As configurações são alteradas pela tela de administração.' });
  }
  const updated = { ...existing, ...patch, id };
  const condoId = req.condoId ?? req.user!.condoId;
  db.prepare('UPDATE records SET data = ? WHERE condo_id = ? AND collection = ? AND id = ?')
    .run(JSON.stringify(updated), condoId, collection, id);
  addAudit(req.user!, condoId,`Alterou registro em ${collection}`, id);
  notificarEventoDeRotina(condoId, {
    colecao: collection, acao: 'alterar', atorId: req.user!.id, atorPapel: req.user!.role, antes: existing, depois: updated,
  });
  res.json(updated);
});

app.delete('/api/:collection/:id', auth, (req: AuthedRequest, res) => {
  const collection = String(req.params.collection);
  const id = String(req.params.id);
  if (!can(collection, req.user!, 'remove')) return res.status(403).json({ error: 'Você não tem permissão para excluir neste módulo.' });
  if (collection === 'settings') {
    return res.status(400).json({ error: 'As configurações são alteradas pela tela de administração.' });
  }
  db.prepare('DELETE FROM records WHERE condo_id = ? AND collection = ? AND id = ?').run(req.condoId ?? req.user!.condoId, collection, id);
  addAudit(req.user!, req.condoId ?? req.user!.condoId,`Excluiu registro em ${collection}`, id);
  res.status(204).end();
});

// Em produção, o próprio Express serve o frontend compilado (mesma origem da API).
const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

app.listen(PORT, () => console.log(`CondoGestor API rodando em http://localhost:${PORT}`));
