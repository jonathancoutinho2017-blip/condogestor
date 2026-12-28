import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SESSAO_DURACAO_HORAS, SESSAO_DURACAO_MS, dispositivoDoUserAgent, formatarIp, sessoesAtivas, type SessaoBruta,
} from '../src/sessoes';
import type { SecurityOverview } from '../src/types';

const RAIZ = process.cwd();
const PORTA = 4100 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-sessoes-'));
const ARQUIVO_DB = path.join(PASTA, 'teste.db');

const UA_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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

async function login(email: string, senha = '123456') {
  const r = await pedir('/auth/login', { method: 'POST', corpo: { email, password: senha } });
  assert.equal(r.status, 200, `login de ${email} deveria funcionar: ${JSON.stringify(r.corpo)}`);
  return (r.corpo as { token: string }).token;
}

/** Faz um login novo (sem cache) registrando dispositivo e IP encaminhado pelo proxy. */
async function entrar(email: string, userAgent: string, ip: string, senha = '123456') {
  const r = await pedir('/auth/login', {
    method: 'POST', corpo: { email, password: senha },
    headers: { 'User-Agent': userAgent, 'X-Forwarded-For': ip },
  });
  assert.equal(r.status, 200, `login de ${email} deveria funcionar: ${JSON.stringify(r.corpo)}`);
  return (r.corpo as { token: string }).token;
}

async function criarUsuario(admin: string, email: string, nome: string) {
  const r = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: nome, email, password: '123456', role: 'morador', condoId: 'c-1' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return (r.corpo as { id: string }).id;
}

function jtiDoToken(token: string): string {
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as { jti?: string };
  assert.ok(payload.jti, 'token deve carregar o identificador da sessão');
  return payload.jti;
}

async function seguranca(token: string) {
  const r = await pedir('/me/security', { token });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo as SecurityOverview;
}

before(async () => {
  iniciarServidor();
  await aguardarServidor();
});

after(() => {
  servidor?.kill();
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('sessões: identificação de dispositivo, IP e filtro de sessões ativas', () => {
  assert.equal(SESSAO_DURACAO_HORAS, 12);
  assert.equal(SESSAO_DURACAO_MS, 12 * 60 * 60 * 1000);

  assert.equal(dispositivoDoUserAgent(UA_WINDOWS), 'Chrome no Windows');
  assert.equal(dispositivoDoUserAgent(UA_ANDROID), 'Chrome no Android');
  assert.equal(dispositivoDoUserAgent(UA_IPHONE), 'Safari no iOS');
  assert.equal(
    dispositivoDoUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0'),
    'Edge no Windows',
  );
  assert.equal(dispositivoDoUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'), 'Aplicativo no Android');
  assert.equal(dispositivoDoUserAgent('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 CondoGestor/1.0'), 'Aplicativo CondoGestor no Android');
  assert.equal(dispositivoDoUserAgent('curl/8.5.0'), 'Acesso técnico');
  assert.equal(dispositivoDoUserAgent(''), 'Dispositivo não identificado');

  assert.equal(formatarIp('::ffff:127.0.0.1'), '127.0.0.1');
  assert.equal(formatarIp('203.0.113.10'), '203.0.113.10');
  assert.equal(formatarIp(undefined), 'IP não registrado');
  assert.equal(formatarIp('desconhecido'), 'IP não registrado');

  const agora = new Date('2026-12-28T15:00:00.000Z');
  const linhas: SessaoBruta[] = [
    { jti: 'antiga', created: '2026-12-28T10:00:00.000Z', revoked: 0, ip: '::ffff:10.0.0.2', user_agent: UA_WINDOWS, last_seen: '2026-12-28T14:00:00.000Z' },
    { jti: 'revogada', created: '2026-12-28T14:30:00.000Z', revoked: 1 },
    { jti: 'expirada', created: '2026-12-28T02:00:00.000Z', revoked: 0 },
    { jti: 'atual', created: '2026-12-28T13:00:00.000Z', revoked: 0, ip: '::ffff:127.0.0.1', user_agent: 'curl/8.5.0', last_seen: null },
  ];
  const ativas = sessoesAtivas(linhas, 'atual', agora);
  assert.deepEqual(ativas.map((s) => s.id), ['atual', 'antiga']);
  assert.equal(ativas[0].atual, true);
  assert.equal(ativas[0].ultimoAcessoEm, '2026-12-28T13:00:00.000Z');
  assert.equal(ativas[0].expiraEm, '2026-12-29T01:00:00.000Z');
  assert.equal(ativas[0].ip, '127.0.0.1');
  assert.equal(ativas[0].dispositivo, 'Acesso técnico');
  assert.equal(ativas[1].atual, false);
  assert.equal(ativas[1].ultimoAcessoEm, '2026-12-28T14:00:00.000Z');
  assert.equal(ativas[1].dispositivo, 'Chrome no Windows');
  assert.equal(ativas[1].ip, '10.0.0.2');
});

test('sessões ativas: lista dispositivos, revoga sessão individual e isola contas', async () => {
  const admin = await login('admin@condogestor.com.br');
  const emailA = 'sessoes.a@email.com';
  await criarUsuario(admin, emailA, 'Usuária Sessões A');
  const emailB = 'sessoes.b@email.com';
  await criarUsuario(admin, emailB, 'Usuário Sessões B');

  assert.equal((await pedir('/me/security')).status, 401);

  const tokenA = await entrar(emailA, UA_WINDOWS, '203.0.113.10');
  const tokenB = await entrar(emailA, UA_ANDROID, '203.0.113.20');
  const jtiA = jtiDoToken(tokenA);
  const jtiB = jtiDoToken(tokenB);
  assert.notEqual(jtiA, jtiB);

  const visaoA = await seguranca(tokenA);
  assert.equal(visaoA.sessoes.length, 2);
  assert.equal(visaoA.sessoes[0].id, jtiA);
  assert.equal(visaoA.sessoes[0].atual, true);
  assert.equal(visaoA.sessoes[0].dispositivo, 'Chrome no Windows');
  assert.equal(visaoA.sessoes[0].ip, '203.0.113.10');
  assert.equal(visaoA.sessoes[1].id, jtiB);
  assert.equal(visaoA.sessoes[1].atual, false);
  assert.equal(visaoA.sessoes[1].dispositivo, 'Chrome no Android');
  assert.equal(visaoA.sessoes[1].ip, '203.0.113.20');
  assert.ok(!Number.isNaN(Date.parse(visaoA.sessoes[0].criadaEm)));
  assert.ok(!Number.isNaN(Date.parse(visaoA.sessoes[0].ultimoAcessoEm)));
  assert.equal(Date.parse(visaoA.sessoes[0].expiraEm) - Date.parse(visaoA.sessoes[0].criadaEm), SESSAO_DURACAO_MS);
  // A resposta não expõe token nem user-agent bruto.
  assert.ok(!JSON.stringify(visaoA).includes('Mozilla'));

  const logins = visaoA.eventos.filter((e) => e.acao === 'Login realizado');
  assert.equal(logins.length, 2);
  assert.ok(logins.some((e) => e.detalhe === 'Chrome no Windows' && e.ip === '203.0.113.10'));
  assert.ok(logins.some((e) => e.detalhe === 'Chrome no Android' && e.ip === '203.0.113.20'));
  for (const evento of visaoA.eventos) {
    assert.ok(evento.id);
    assert.ok(!Number.isNaN(Date.parse(evento.em)));
  }

  // A sessão atual não pode ser revogada por esta rota; use "Sair".
  const atual = await pedir(`/me/sessions/${encodeURIComponent(jtiA)}/revoke`, { method: 'POST', token: tokenA });
  assert.equal(atual.status, 400);
  assert.match((atual.corpo as { error: string }).error, /Sair/);
  assert.equal((await pedir('/me/sessions/nao-existe/revoke', { method: 'POST', token: tokenA })).status, 404);

  // Outro usuário não consegue encerrar a sessão de A.
  const tokenOutro = await entrar(emailB, UA_WINDOWS, '203.0.113.30');
  assert.equal((await pedir(`/me/sessions/${encodeURIComponent(jtiB)}/revoke`, { method: 'POST', token: tokenOutro })).status, 404);
  assert.equal((await pedir('/me', { token: tokenB })).status, 200);

  // A encerra a sessão do Android; o token de B deixa de valer na hora.
  const revogada = await pedir(`/me/sessions/${encodeURIComponent(jtiB)}/revoke`, { method: 'POST', token: tokenA });
  assert.equal(revogada.status, 200, JSON.stringify(revogada.corpo));
  assert.deepEqual(revogada.corpo, { ok: true });
  const negado = await pedir('/me', { token: tokenB });
  assert.equal(negado.status, 401);
  assert.match((negado.corpo as { error: string }).error, /Sessão encerrada/);
  assert.equal((await pedir('/me', { token: tokenA })).status, 200);
  assert.equal((await pedir(`/me/sessions/${encodeURIComponent(jtiB)}/revoke`, { method: 'POST', token: tokenA })).status, 404);

  const aposRevogar = await seguranca(tokenA);
  assert.deepEqual(aposRevogar.sessoes.map((s) => s.id), [jtiA]);
  const encerrada = aposRevogar.eventos.find((e) => e.acao === 'Sessão encerrada');
  assert.ok(encerrada);
  assert.equal(encerrada.detalhe, 'Chrome no Android');
  assert.equal(encerrada.ip, '203.0.113.20');

  // Sair revoga a sessão atual e registra o evento; novo login vê o histórico.
  assert.equal((await pedir('/auth/logout', { method: 'POST', token: tokenA, headers: { 'User-Agent': UA_WINDOWS } })).status, 200);
  assert.equal((await pedir('/me', { token: tokenA })).status, 401);
  const tokenA2 = await entrar(emailA, UA_WINDOWS, '203.0.113.11');
  const depoisDeSair = await seguranca(tokenA2);
  assert.equal(depoisDeSair.sessoes.length, 1);
  assert.equal(depoisDeSair.sessoes[0].atual, true);
  assert.ok(depoisDeSair.eventos.some((e) => e.acao === 'Saiu do sistema' && e.detalhe === 'Chrome no Windows'));

  const estado = (await pedir('/state', { token: admin })).corpo as { audit: { acao: string; detalhe?: string }[] };
  assert.ok(estado.audit.some((a) => a.acao === 'Encerrou sessão de dispositivo' && a.detalhe === 'Chrome no Android'));
});

test('sessões ativas: encerrar outras sessões mantém a atual e é idempotente', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = 'sessoes.outras@email.com';
  await criarUsuario(admin, email, 'Usuário Várias Sessões');

  const token1 = await entrar(email, UA_WINDOWS, '198.51.100.1');
  const token2 = await entrar(email, UA_ANDROID, '198.51.100.2');
  const token3 = await entrar(email, UA_IPHONE, '198.51.100.3');
  const jti3 = jtiDoToken(token3);

  const antes = await seguranca(token3);
  assert.equal(antes.sessoes.length, 3);
  assert.equal(antes.sessoes[0].id, jti3);
  assert.equal(antes.sessoes[0].atual, true);
  assert.equal(antes.sessoes[0].dispositivo, 'Safari no iOS');
  assert.deepEqual(new Set(antes.sessoes.map((s) => s.id)), new Set([jtiDoToken(token1), jtiDoToken(token2), jti3]));

  const primeira = await pedir('/me/sessions/revoke-others', { method: 'POST', token: token3 });
  assert.equal(primeira.status, 200, JSON.stringify(primeira.corpo));
  assert.deepEqual(primeira.corpo, { ok: true, encerradas: 2 });

  assert.equal((await pedir('/me', { token: token1 })).status, 401);
  assert.equal((await pedir('/me', { token: token2 })).status, 401);
  assert.equal((await pedir('/me', { token: token3 })).status, 200);

  const segunda = await pedir('/me/sessions/revoke-others', { method: 'POST', token: token3 });
  assert.deepEqual(segunda.corpo, { ok: true, encerradas: 0 });

  const depois = await seguranca(token3);
  assert.deepEqual(depois.sessoes.map((s) => s.id), [jti3]);
  const evento = depois.eventos.find((e) => e.acao === 'Outras sessões encerradas');
  assert.ok(evento);
  assert.equal(evento.detalhe, '2 sessões');

  const estado = (await pedir('/state', { token: admin })).corpo as { audit: { acao: string; detalhe?: string }[] };
  const auditorias = estado.audit.filter((a) => a.acao === 'Encerrou outras sessões' && a.detalhe === '2 sessões ativas');
  assert.equal(auditorias.length, 1);
});

test('histórico de segurança: senha, códigos, redefinição pelo administrador e exportação LGPD', async () => {
  const admin = await login('admin@condogestor.com.br');
  const nomeAdmin = ((await pedir('/me', { token: admin })).corpo as { session: { name: string } }).session.name;
  const email = 'sessoes.hist@email.com';
  const id = await criarUsuario(admin, email, 'Usuário Histórico');

  const token1 = await entrar(email, UA_WINDOWS, '192.0.2.10');
  const token2 = await entrar(email, UA_ANDROID, '192.0.2.11');

  // Alterar a senha encerra as outras sessões e registra o evento.
  const troca = await pedir('/me/password', { method: 'POST', token: token1, corpo: { senhaAtual: '123456', novaSenha: 'novaSenha9' } });
  assert.equal(troca.status, 200, JSON.stringify(troca.corpo));
  assert.equal((await pedir('/me', { token: token2 })).status, 401);
  assert.equal((await pedir('/me', { token: token1 })).status, 200);

  const aposTroca = await seguranca(token1);
  assert.equal(aposTroca.sessoes.length, 1);
  assert.ok(aposTroca.eventos.some((e) => e.acao === 'Senha alterada' && e.detalhe === 'Outras sessões encerradas'));

  // Gerar códigos de recuperação entra no histórico.
  const codigos = await pedir('/me/recovery-codes', { method: 'POST', token: token1, corpo: { senhaAtual: 'novaSenha9' } });
  assert.equal(codigos.status, 201, JSON.stringify(codigos.corpo));
  assert.ok((await seguranca(token1)).eventos.some((e) => e.acao === 'Códigos de recuperação gerados' && e.detalhe === '8 códigos de uso único'));

  // Redefinição pelo administrador revoga a sessão e aparece no histórico do titular.
  const reset = await pedir(`/users/${id}/reset-password`, { method: 'POST', token: admin });
  assert.equal(reset.status, 200, JSON.stringify(reset.corpo));
  const temporaria = (reset.corpo as { senhaTemporaria: string }).senhaTemporaria;
  assert.equal((await pedir('/me', { token: token1 })).status, 401);

  const tokenTemp = await entrar(email, UA_WINDOWS, '192.0.2.12', temporaria);
  const aposReset = await seguranca(tokenTemp);
  assert.equal(aposReset.sessoes.length, 1);
  const doAdmin = aposReset.eventos.find((e) => e.acao === 'Senha redefinida pelo administrador');
  assert.ok(doAdmin);
  assert.equal(doAdmin.detalhe, `Por ${nomeAdmin}`);
  assert.ok(aposReset.eventos.some((e) => e.acao === 'Senha alterada'), 'eventos anteriores permanecem no histórico');

  // Exportação LGPD inclui o histórico de segurança e não expõe hash de senha.
  const exportado = await pedir('/me/data', { token: tokenTemp });
  assert.equal(exportado.status, 200);
  const dados = exportado.corpo as { eventosSeguranca?: { acao: string; ip: string | null; em: string }[] };
  assert.ok(Array.isArray(dados.eventosSeguranca));
  const acoes = dados.eventosSeguranca.map((e) => e.acao);
  for (const esperada of ['Login realizado', 'Senha alterada', 'Códigos de recuperação gerados', 'Senha redefinida pelo administrador']) {
    assert.ok(acoes.includes(esperada), `exportação deve conter o evento "${esperada}"`);
  }
  assert.ok(!JSON.stringify(dados).includes('password'));
});
