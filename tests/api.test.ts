import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RAIZ = process.cwd();
const PORTA = 3197 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-teste-'));
const ARQUIVO_DB = path.join(PASTA, 'teste.db');

let servidor: ChildProcess | undefined;
let logs = '';

function iniciarServidor() {
  servidor = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server/index.ts'], {
    cwd: RAIZ,
    env: {
      ...process.env,
      PORT: String(PORTA),
      DEMO_KEY: CHAVE,
      JWT_SECRET: 'segredo-de-teste',
      DB_FILE: ARQUIVO_DB,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servidor.stdout?.on('data', (d: Buffer) => { logs += d.toString(); });
  servidor.stderr?.on('data', (d: Buffer) => { logs += d.toString(); });
}

async function aguardarServidor() {
  for (let i = 0; i < 160; i += 1) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Servidor de teste não subiu.\n${logs}`);
}

interface Requisicao {
  method?: string;
  token?: string;
  corpo?: unknown;
  headers?: Record<string, string>;
}

async function pedir(caminho: string, opcoes: Requisicao = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-demo-key': CHAVE,
    ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
    ...(opcoes.headers ?? {}),
  };
  const r = await fetch(`${BASE}${caminho}`, {
    method: opcoes.method ?? 'GET',
    headers,
    ...(opcoes.corpo !== undefined ? { body: JSON.stringify(opcoes.corpo) } : {}),
  });
  const texto = await r.text();
  let corpo: unknown = null;
  try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = texto; }
  return { status: r.status, corpo };
}

const tokens = new Map<string, string>();

async function login(email: string, senha = '123456', usarCache = true) {
  const emCache = tokens.get(email);
  if (usarCache && emCache) return emCache;
  const r = await pedir('/auth/login', { method: 'POST', corpo: { email, password: senha } });
  assert.equal(r.status, 200, `login de ${email} deveria funcionar: ${JSON.stringify(r.corpo)}`);
  const token = (r.corpo as { token: string }).token;
  tokens.set(email, token);
  return token;
}

before(async () => {
  iniciarServidor();
  await aguardarServidor();
});

after(() => {
  servidor?.kill();
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('saúde, chave de demonstração e autenticação', async () => {
  const saude = await pedir('/health');
  assert.equal(saude.status, 200);
  assert.equal((saude.corpo as { ok: boolean }).ok, true);

  const semChave = await fetch(`${BASE}/state`);
  assert.equal(semChave.status, 401);

  const semToken = await pedir('/state');
  assert.equal(semToken.status, 401);
});

test('permissões por perfil: morador não lança despesa', async () => {
  const morador = await login('carlos@email.com');
  const despesa = await pedir('/expenses', { method: 'POST', token: morador, corpo: { id: 'desp-teste', descricao: 'Teste', valor: 10 } });
  assert.equal(despesa.status, 403);

  const ocorrencia = await pedir('/occurrences', {
    method: 'POST', token: morador,
    corpo: { id: 'oc-teste', titulo: 'Teste automatizado', descricao: 'Registro de teste', status: 'aberta' },
  });
  assert.equal(ocorrencia.status, 201);

  const semPermissaoExcluir = await pedir('/occurrences/oc-teste', { method: 'DELETE', token: morador });
  assert.equal(semPermissaoExcluir.status, 403);

  const admin = await login('admin@condogestor.com.br');
  const exclusao = await pedir('/occurrences/oc-teste', { method: 'DELETE', token: admin });
  assert.equal(exclusao.status, 204);
});

test('validação de QR Code no servidor respeita limite de usos', async () => {
  const admin = await login('admin@condogestor.com.br');
  const porteiro = await login('porteiro@condominio.com.br');
  const convite = await pedir('/invites', {
    method: 'POST', token: admin,
    corpo: {
      id: 'conv-teste', nome: 'Visitante Teste', unidade: 'A-101', token: 'TESTEQR1',
      tipo: 'visitante', status: 'ativo', usos: 0, maxUsos: 1, validoAte: '2099-12-31', entradaTipo: 'carro', placa: 'ABC1D23',
    },
  });
  assert.equal(convite.status, 201);

  const primeira = await pedir('/invites/validate', { method: 'POST', token: porteiro, corpo: { token: 'TESTEQR1' } });
  assert.equal(primeira.status, 200);
  assert.equal((primeira.corpo as { invite: { status: string } }).invite.status, 'usado');

  const segunda = await pedir('/invites/validate', { method: 'POST', token: porteiro, corpo: { token: 'TESTEQR1' } });
  assert.equal(segunda.status, 400);
});

test('backup do condomínio é restrito ao administrador', async () => {
  const sindico = await login('sindico@condominio.com.br');
  const negado = await pedir('/admin/backup', { token: sindico });
  assert.equal(negado.status, 403);

  const admin = await login('admin@condogestor.com.br');
  const backup = await pedir('/admin/backup', { token: admin });
  assert.equal(backup.status, 200);
  const dados = backup.corpo as {
    app: string; version: number; condoId: string; totalRegistros: number;
    collections: Record<string, unknown[]>; users: { email: string }[];
  };
  assert.equal(dados.app, 'CondoGestor');
  assert.equal(dados.version, 1);
  assert.equal(dados.condoId, 'c-1');
  assert.ok(dados.totalRegistros > 0);
  assert.ok(dados.collections.occurrences.length > 0);
  assert.ok(dados.users.some((u) => u.email === 'sindico@condominio.com.br'));
  assert.ok(dados.users.every((u) => typeof u.email === 'string'));
});

test('restauração recupera registros apagados e isola condomínios', async () => {
  const admin = await login('admin@condogestor.com.br');
  const registro = { id: 'desp-backup-teste', descricao: 'Despesa para teste de backup', valor: 123.45, status: 'pago' };
  assert.equal((await pedir('/expenses', { method: 'POST', token: admin, corpo: registro })).status, 201);

  const backup = await pedir('/admin/backup', { token: admin });
  assert.equal(backup.status, 200);
  const snapshot = backup.corpo as { collections: Record<string, { id: string }[]> };
  assert.ok(snapshot.collections.expenses.some((e) => e.id === registro.id));

  assert.equal((await pedir('/expenses/desp-backup-teste', { method: 'DELETE', token: admin })).status, 204);
  const antes = await pedir('/state', { token: admin });
  const despesasAntes = (antes.corpo as { expenses: { id: string }[] }).expenses;
  assert.ok(!despesasAntes.some((e) => e.id === registro.id));

  const restauracao = await pedir('/admin/restore', { method: 'POST', token: admin, corpo: snapshot });
  assert.equal(restauracao.status, 200, JSON.stringify(restauracao.corpo));
  assert.equal((restauracao.corpo as { ok: boolean }).ok, true);

  const depois = await pedir('/state', { token: admin });
  const despesasDepois = (depois.corpo as { expenses: { id: string }[] }).expenses;
  assert.ok(despesasDepois.some((e) => e.id === registro.id));

  const invalido = await pedir('/admin/restore', { method: 'POST', token: admin, corpo: { app: 'Outro', version: 1 } });
  assert.equal(invalido.status, 400);

  const colecaoDesconhecida = await pedir('/admin/restore', {
    method: 'POST', token: admin,
    corpo: { app: 'CondoGestor', version: 1, condoId: 'c-1', collections: { inexistente: [] } },
  });
  assert.equal(colecaoDesconhecida.status, 400);

  // Condomínio c-2: exporta com o contexto alternado, apaga e restaura sem afetar c-1.
  const cabecalhoC2 = { 'x-condo-id': 'c-2' };
  const despesaC2 = { id: 'desp-c2-teste', descricao: 'Despesa exclusiva do c-2', valor: 50 };
  assert.equal((await pedir('/expenses', { method: 'POST', token: admin, corpo: despesaC2, headers: cabecalhoC2 })).status, 201);
  const backupC2 = await pedir('/admin/backup', { token: admin, headers: cabecalhoC2 });
  assert.equal((backupC2.corpo as { condoId: string }).condoId, 'c-2');
  assert.equal((await pedir('/expenses/desp-c2-teste', { method: 'DELETE', token: admin, headers: cabecalhoC2 })).status, 204);
  assert.equal((await pedir('/admin/restore', { method: 'POST', token: admin, corpo: backupC2.corpo })).status, 200);

  const estadoC2 = await pedir('/state', { token: admin, headers: cabecalhoC2 });
  assert.ok((estadoC2.corpo as { expenses: { id: string }[] }).expenses.some((e) => e.id === 'desp-c2-teste'));
  const estadoC1 = await pedir('/state', { token: admin });
  assert.ok(!(estadoC1.corpo as { expenses: { id: string }[] }).expenses.some((e) => e.id === 'desp-c2-teste'));
});

test('backup restaura usuário desativado', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = 'teste.backup@email.com';
  const criado = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: 'Usuário Teste Backup', email, password: '123456', role: 'morador', condoId: 'c-1' },
  });
  assert.equal(criado.status, 201);
  const id = (criado.corpo as { id: string }).id;
  assert.ok(await login(email));

  const backup = await pedir('/admin/backup', { token: admin });
  const snapshot = backup.corpo as { users: { email: string }[] };
  assert.ok(snapshot.users.some((u) => u.email === email));

  assert.equal((await pedir(`/users/${id}`, { method: 'PATCH', token: admin, corpo: { active: 0 } })).status, 200);
  const bloqueado = await pedir('/auth/login', { method: 'POST', corpo: { email, password: '123456' } });
  assert.equal(bloqueado.status, 401);

  const restauracao = await pedir('/admin/restore', { method: 'POST', token: admin, corpo: snapshot });
  assert.equal(restauracao.status, 200);
  assert.ok(await login(email, '123456', false));
});

test('LGPD: titular exporta os próprios dados e solicita exclusão', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = 'titular.teste@email.com';
  const criado = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: 'Titular Teste', email, password: '123456', role: 'morador', condoId: 'c-1' },
  });
  assert.equal(criado.status, 201);
  const token = await login(email);

  const exportacao = await pedir('/me/data', { token });
  assert.equal(exportacao.status, 200);
  const dados = exportacao.corpo as { conta: { email: string }; exportadoEm: string };
  assert.equal(dados.conta.email, email);
  assert.ok(dados.exportadoEm);

  const exclusao = await pedir('/me/data', { method: 'DELETE', token });
  assert.equal(exclusao.status, 200);
  const bloqueado = await pedir('/auth/login', { method: 'POST', corpo: { email, password: '123456' } });
  assert.equal(bloqueado.status, 401);
});
