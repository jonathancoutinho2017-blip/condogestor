import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CODIGO_RECUPERACAO_TAMANHO, CODIGOS_RECUPERACAO, codigoRecuperacaoValido,
  formatarCodigoRecuperacao, normalizarCodigoRecuperacao,
} from '../src/recuperacao';

const RAIZ = process.cwd();
const PORTA = 3900 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-recuperacao-'));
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

async function criarUsuario(admin: string, email: string, nome: string) {
  const r = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: nome, email, password: '123456', role: 'morador', condoId: 'c-1' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return (r.corpo as { id: string }).id;
}

async function gerarCodigos(token: string, senhaAtual = '123456') {
  const r = await pedir('/me/recovery-codes', { method: 'POST', token, corpo: { senhaAtual } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return (r.corpo as { codigos: string[]; total: number }).codigos;
}

before(async () => {
  iniciarServidor();
  await aguardarServidor();
});

after(() => {
  servidor?.kill();
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('códigos de recuperação: normalização, formatação e validação', () => {
  assert.equal(CODIGO_RECUPERACAO_TAMANHO, 10);
  assert.equal(CODIGOS_RECUPERACAO, 8);
  assert.equal(normalizarCodigoRecuperacao(' abcde-23456 '), 'ABCDE23456');
  assert.equal(normalizarCodigoRecuperacao('ab cd ef 23 45'), 'ABCDEF2345');
  assert.equal(formatarCodigoRecuperacao('abcde23456'), 'ABCDE-23456');
  assert.equal(formatarCodigoRecuperacao('ABCDE-23456'), 'ABCDE-23456');
  assert.equal(codigoRecuperacaoValido('abcde-23456'), true);
  assert.equal(codigoRecuperacaoValido('ABCDE2345'), false);
  assert.equal(codigoRecuperacaoValido(''), false);
});

test('códigos de recuperação: geração exige senha atual, substitui lotes e redefine a senha uma única vez', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = 'recupera.teste@email.com';
  await criarUsuario(admin, email, 'Usuário Recuperação');
  const token = await login(email);

  assert.equal((await pedir('/me/recovery-codes')).status, 401);
  const inicial = await pedir('/me/recovery-codes', { token });
  assert.equal(inicial.status, 200);
  assert.deepEqual(inicial.corpo, { total: 8, restantes: 0 });

  assert.equal((await pedir('/me/recovery-codes', { method: 'POST', token, corpo: {} })).status, 400);
  assert.equal((await pedir('/me/recovery-codes', { method: 'POST', token, corpo: { senhaAtual: 'errada' } })).status, 401);

  const primeiroLote = await gerarCodigos(token);
  assert.equal(primeiroLote.length, 8);
  assert.equal(new Set(primeiroLote).size, 8, 'códigos devem ser únicos');
  for (const codigo of primeiroLote) {
    assert.match(codigo, /^[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    assert.ok(!/[01OIL]/.test(codigo), 'código não deve usar caracteres ambíguos');
  }
  assert.deepEqual((await pedir('/me/recovery-codes', { token })).corpo, { total: 8, restantes: 8 });

  // Novo lote invalida o lote anterior.
  const segundoLote = await gerarCodigos(token);
  assert.deepEqual((await pedir('/me/recovery-codes', { token })).corpo, { total: 8, restantes: 8 });

  const senhaNova = 'novaSenha1';
  // Validações de entrada e combinações erradas.
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: segundoLote[0] } })).status, 400);
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: segundoLote[0], novaSenha: '123' } })).status, 400);
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: primeiroLote[0], novaSenha: senhaNova } })).status, 401);
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email: 'juliana@email.com', codigo: segundoLote[0], novaSenha: senhaNova } })).status, 401);
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email: 'nao.existe@email.com', codigo: segundoLote[0], novaSenha: senhaNova } })).status, 401);

  // Código válido (aceita sem hífen e em minúsculas) redefine a senha.
  const recuperado = await pedir('/auth/recover', {
    method: 'POST',
    corpo: { email: email.toUpperCase(), codigo: segundoLote[0].replace('-', '').toLowerCase(), novaSenha: senhaNova },
  });
  assert.equal(recuperado.status, 200, JSON.stringify(recuperado.corpo));
  assert.equal((recuperado.corpo as { ok: boolean }).ok, true);

  // Sessão antiga revogada, senha antiga recusada e nova senha aceita.
  assert.equal((await pedir('/me', { token })).status, 401);
  assert.equal((await pedir('/auth/login', { method: 'POST', corpo: { email, password: '123456' } })).status, 401);
  const tokenNovo = await login(email, senhaNova, false);

  // Todos os códigos do lote foram descartados; nenhum outro código serve.
  assert.deepEqual((await pedir('/me/recovery-codes', { token: tokenNovo })).corpo, { total: 8, restantes: 0 });
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: segundoLote[1], novaSenha: 'outraSenha2' } })).status, 401);
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: segundoLote[0], novaSenha: 'outraSenha2' } })).status, 401);

  // Auditoria registra geração, falha e redefinição.
  const estado = (await pedir('/state', { token: admin })).corpo as { audit: { acao: string; detalhe?: string }[] };
  const acoes = estado.audit.map((a) => a.acao);
  assert.ok(acoes.includes('Gerou códigos de recuperação'));
  assert.ok(acoes.includes('Redefiniu a senha com código de recuperação'));
  assert.ok(acoes.includes('Falha na recuperação de senha'));
});

test('redefinição pelo administrador invalida sessões e códigos; recuperação tem limite de tentativas', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = 'reset.admin@email.com';
  const id = await criarUsuario(admin, email, 'Usuário Reset Admin');
  const tokenUsuario = await login(email);
  const codigosAntigos = await gerarCodigos(tokenUsuario);

  const sindico = await login('sindico@condominio.com.br');
  assert.equal((await pedir(`/users/${id}/reset-password`, { method: 'POST', token: sindico })).status, 403);

  const usuarios = (await pedir('/users', { token: admin })).corpo as { id: string; email: string }[];
  const idAdmin = usuarios.find((u) => u.email === 'admin@condogestor.com.br')?.id;
  assert.ok(idAdmin);
  assert.equal((await pedir(`/users/${idAdmin}/reset-password`, { method: 'POST', token: admin })).status, 400);
  assert.equal((await pedir('/users/nao-existe/reset-password', { method: 'POST', token: admin })).status, 404);

  const reset = await pedir(`/users/${id}/reset-password`, { method: 'POST', token: admin });
  assert.equal(reset.status, 200, JSON.stringify(reset.corpo));
  const dados = reset.corpo as { ok: boolean; nome: string; email: string; senhaTemporaria: string };
  assert.equal(dados.ok, true);
  assert.equal(dados.email, email);
  assert.match(dados.senhaTemporaria, /^[A-Z0-9]{10}$/);

  assert.equal((await pedir('/me', { token: tokenUsuario })).status, 401);
  assert.equal((await pedir('/auth/login', { method: 'POST', corpo: { email, password: '123456' } })).status, 401);
  const tokenTemporario = await login(email, dados.senhaTemporaria, false);
  assert.deepEqual((await pedir('/me/recovery-codes', { token: tokenTemporario })).corpo, { total: 8, restantes: 0 });
  assert.equal((await pedir('/auth/recover', { method: 'POST', corpo: { email, codigo: codigosAntigos[0], novaSenha: 'senhaQualquer1' } })).status, 401);

  // Limite de tentativas: após 5 códigos inválidos, a 6ª tentativa retorna 429.
  const emailLimite = 'limite.rec@email.com';
  await criarUsuario(admin, emailLimite, 'Usuário Limite');
  for (let i = 1; i <= 5; i += 1) {
    const tentativa = await pedir('/auth/recover', { method: 'POST', corpo: { email: emailLimite, codigo: `AAAAA-BBBBC`, novaSenha: 'senhaQualquer1' } });
    assert.equal(tentativa.status, 401, `tentativa ${i} deveria ser recusada`);
  }
  const bloqueada = await pedir('/auth/recover', { method: 'POST', corpo: { email: emailLimite, codigo: 'AAAAA-BBBBC', novaSenha: 'senhaQualquer1' } });
  assert.equal(bloqueada.status, 429);
});
