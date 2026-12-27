import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  assinaturasDoPublico, planejarNotificacoesRotina,
  type AssinaturaPush, type EntradaPlanejamentoNotificacoes,
} from '../src/notificacoes';

/* -------------------------------------------------------------------------- */
/* Regras puras: destinatários e planejamento das notificações de rotina       */
/* -------------------------------------------------------------------------- */

const ASSINATURAS: AssinaturaPush[] = [
  { subscription: 's-carlos', usuarioId: 'u-morador', papel: 'morador', unidade: '203', bloco: 'A', ativo: true },
  { subscription: 's-juliana', usuarioId: 'u-inquilino', papel: 'morador', unidade: '203', bloco: 'A', ativo: true },
  { subscription: 's-sem-bloco', usuarioId: 'u-sem-bloco', papel: 'morador', unidade: 'A-203', bloco: null, ativo: true },
  { subscription: 's-ana', usuarioId: 'u-ana', papel: 'morador', unidade: '102', bloco: 'B', ativo: true },
  { subscription: 's-inativo', usuarioId: 'u-inativo', papel: 'morador', unidade: '203', bloco: 'A', ativo: false },
  { subscription: 's-sindico', usuarioId: 'u-sindico', papel: 'sindico', unidade: '101', bloco: 'A', ativo: true },
  { subscription: 's-admin', usuarioId: 'u-admin', papel: 'admin', unidade: null, bloco: null, ativo: true },
  { subscription: 's-porteiro', usuarioId: 'u-porteiro', papel: 'porteiro', unidade: null, bloco: null, ativo: true },
];

test('notificações: público por unidade ou gestão, perfis ativos e exclusão de quem agiu', () => {
  // Unidade: somente moradores ativos da unidade informada (bloco + unidade ou unidade já composta).
  assert.deepEqual(
    assinaturasDoPublico(ASSINATURAS, { tipo: 'unidade', unidade: 'A-203' }),
    ['s-carlos', 's-juliana', 's-sem-bloco'],
  );
  assert.deepEqual(
    assinaturasDoPublico(ASSINATURAS, { tipo: 'unidade', unidade: 'A-203' }, 'u-morador'),
    ['s-juliana', 's-sem-bloco'],
  );
  // Síndico e porteiro não recebem aviso de unidade, mesmo morando nela.
  assert.deepEqual(assinaturasDoPublico(ASSINATURAS, { tipo: 'unidade', unidade: 'A-101' }), []);
  assert.deepEqual(assinaturasDoPublico(ASSINATURAS, { tipo: 'unidade', unidade: '' }), []);

  // Gestão: somente síndico e admin ativos, sem o autor da ação.
  assert.deepEqual(assinaturasDoPublico(ASSINATURAS, { tipo: 'gestores' }), ['s-sindico', 's-admin']);
  assert.deepEqual(assinaturasDoPublico(ASSINATURAS, { tipo: 'gestores' }, 'u-sindico'), ['s-admin']);
  assert.deepEqual(assinaturasDoPublico(ASSINATURAS, { tipo: 'gestores' }, 'u-admin'), ['s-sindico']);
});

const planejar = (entrada: EntradaPlanejamentoNotificacoes) => planejarNotificacoesRotina(entrada);

test('notificações: encomenda aguardando retirada avisa os moradores da unidade', () => {
  const encomenda = { descricao: 'Caixa · Loja Virtual', unidade: 'A-203', status: 'aguardando' };
  const criada = planejar({ colecao: 'packages', acao: 'criar', atorPapel: 'porteiro', depois: encomenda });
  assert.equal(criada.length, 1);
  assert.equal(criada[0].evento, 'encomenda');
  assert.deepEqual(criada[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.equal(criada[0].titulo, 'Encomenda aguardando retirada');
  assert.ok(criada[0].mensagem.includes('Caixa · Loja Virtual'));
  assert.ok(criada[0].mensagem.includes('A-203'));
  assert.equal(criada[0].url, '/encomendas');

  // Já retirada, sem unidade ou em alteração não gera novo aviso.
  assert.deepEqual(planejar({ colecao: 'packages', acao: 'criar', atorPapel: 'porteiro', depois: { ...encomenda, retiradoEm: '2026-12-27' } }), []);
  assert.deepEqual(planejar({ colecao: 'packages', acao: 'criar', atorPapel: 'porteiro', depois: { ...encomenda, status: 'retirado' } }), []);
  assert.deepEqual(planejar({ colecao: 'packages', acao: 'criar', atorPapel: 'porteiro', depois: { ...encomenda, unidade: '' } }), []);
  assert.deepEqual(planejar({ colecao: 'packages', acao: 'alterar', atorPapel: 'porteiro', antes: encomenda, depois: encomenda }), []);
});

test('notificações: reservas avisam a gestão ou a unidade conforme quem age e o status', () => {
  const base = { area: 'Salão de Festas', data: '2027-01-15', unidade: 'A-203' };

  // Morador solicita: gestão é avisada para aprovar.
  const solicitada = planejar({ colecao: 'reservations', acao: 'criar', atorPapel: 'morador', depois: { ...base, status: 'pendente' } });
  assert.equal(solicitada.length, 1);
  assert.deepEqual(solicitada[0].publico, { tipo: 'gestores' });
  assert.equal(solicitada[0].titulo, 'Nova solicitação de reserva');
  assert.ok(solicitada[0].mensagem.includes('Salão de Festas'));
  assert.ok(solicitada[0].mensagem.includes('15/01/2027'));
  assert.ok(solicitada[0].mensagem.includes('A-203'));
  assert.equal(solicitada[0].url, '/reservas');

  // Gestor cria já confirmada: unidade é avisada.
  const confirmadaNaCriacao = planejar({ colecao: 'reservations', acao: 'criar', atorPapel: 'sindico', depois: { ...base, status: 'confirmada' } });
  assert.equal(confirmadaNaCriacao.length, 1);
  assert.deepEqual(confirmadaNaCriacao[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.equal(confirmadaNaCriacao[0].titulo, 'Reserva confirmada');

  // Gestor aprova pedido pendente: unidade é avisada da confirmação.
  const aprovada = planejar({
    colecao: 'reservations', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...base, status: 'pendente' }, depois: { ...base, status: 'confirmada' },
  });
  assert.equal(aprovada.length, 1);
  assert.deepEqual(aprovada[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.equal(aprovada[0].titulo, 'Reserva confirmada');

  // Morador cancela a própria reserva: gestão é avisada.
  const canceladaPeloMorador = planejar({
    colecao: 'reservations', acao: 'alterar', atorPapel: 'morador',
    antes: { ...base, status: 'pendente' }, depois: { ...base, status: 'cancelada' },
  });
  assert.equal(canceladaPeloMorador.length, 1);
  assert.deepEqual(canceladaPeloMorador[0].publico, { tipo: 'gestores' });
  assert.equal(canceladaPeloMorador[0].titulo, 'Reserva cancelada pelo morador');

  // Gestor cancela: unidade é avisada.
  const canceladaPelaGestao = planejar({
    colecao: 'reservations', acao: 'alterar', atorPapel: 'admin',
    antes: { ...base, status: 'confirmada' }, depois: { ...base, status: 'cancelada' },
  });
  assert.equal(canceladaPelaGestao.length, 1);
  assert.deepEqual(canceladaPelaGestao[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.equal(canceladaPelaGestao[0].titulo, 'Reserva cancelada');

  // Alterações sem mudança de status ou status fora da rotina não geram aviso.
  assert.deepEqual(planejar({
    colecao: 'reservations', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...base, status: 'pendente' }, depois: { ...base, status: 'pendente', convidados: 20 },
  }), []);
  assert.deepEqual(planejar({
    colecao: 'reservations', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...base, status: 'confirmada' }, depois: { ...base, status: 'pendente' },
  }), []);
});

test('notificações: ocorrências avisam a gestão na abertura e a unidade em status ou resposta', () => {
  const ocorrencia = {
    titulo: 'Lâmpada queimada no corredor', local: 'Bloco A · 3º andar', categoria: 'Iluminação', unidade: 'A-203',
  };

  const aberta = planejar({ colecao: 'occurrences', acao: 'criar', atorPapel: 'morador', depois: { ...ocorrencia, status: 'aberta' } });
  assert.equal(aberta.length, 1);
  assert.deepEqual(aberta[0].publico, { tipo: 'gestores' });
  assert.equal(aberta[0].titulo, 'Nova ocorrência registrada');
  assert.ok(aberta[0].mensagem.includes('Lâmpada queimada no corredor'));
  assert.ok(aberta[0].mensagem.includes('Bloco A · 3º andar'));
  assert.ok(aberta[0].mensagem.includes('Iluminação'));
  assert.equal(aberta[0].url, '/ocorrencias');

  const emAndamento = planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...ocorrencia, status: 'aberta' }, depois: { ...ocorrencia, status: 'em_andamento' },
  });
  assert.equal(emAndamento.length, 1);
  assert.deepEqual(emAndamento[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.equal(emAndamento[0].titulo, 'Ocorrência em andamento');

  const resolvida = planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'admin',
    antes: { ...ocorrencia, status: 'em_andamento' }, depois: { ...ocorrencia, status: 'resolvida' },
  });
  assert.equal(resolvida[0].titulo, 'Ocorrência resolvida');

  const reaberta = planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...ocorrencia, status: 'resolvida' }, depois: { ...ocorrencia, status: 'aberta' },
  });
  assert.equal(reaberta[0].titulo, 'Ocorrência reaberta');

  const respondida = planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...ocorrencia, status: 'aberta' }, depois: { ...ocorrencia, status: 'aberta', resposta: 'Chamado encaminhado ao prestador.' },
  });
  assert.equal(respondida.length, 1);
  assert.deepEqual(respondida[0].publico, { tipo: 'unidade', unidade: 'A-203' });
  assert.ok(respondida[0].mensagem.includes('Chamado encaminhado ao prestador.'));

  // Mudança que não é status nem resposta, ou ocorrência sem unidade, não avisa.
  assert.deepEqual(planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...ocorrencia, status: 'aberta', prioridade: 'media' },
    depois: { ...ocorrencia, status: 'aberta', prioridade: 'alta' },
  }), []);
  assert.deepEqual(planejar({
    colecao: 'occurrences', acao: 'alterar', atorPapel: 'sindico',
    antes: { ...ocorrencia, unidade: '', status: 'aberta' }, depois: { ...ocorrencia, unidade: '', status: 'resolvida' },
  }), []);
});

/* -------------------------------------------------------------------------- */
/* Integração: status de inscrição e entrega real por Web Push                 */
/* -------------------------------------------------------------------------- */

const RAIZ = process.cwd();
const PORTA = 3700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste-notificacoes';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-notificacoes-'));
const ARQUIVO_DB = path.join(PASTA, 'teste.db');

let servidor: ChildProcess | undefined;
let logs = '';
let fakePush: https.Server | undefined;
let fakePorta = 0;
let openssl: string | null = null;

interface PushRecebido {
  caminho: string;
  bytes: number;
  criptografia: string | undefined;
  autorizacao: string | undefined;
}
const recebidos: PushRecebido[] = [];

function acharOpenSSL(): string | null {
  const candidatos = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'];
  for (const bin of candidatos) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' });
      return bin;
    } catch { /* tenta o próximo */ }
  }
  return null;
}

async function iniciarFakePush(): Promise<void> {
  openssl = acharOpenSSL();
  if (!openssl) return;
  const chave = path.join(PASTA, 'fake-key.pem');
  const certificado = path.join(PASTA, 'fake-cert.pem');
  execFileSync(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
    '-keyout', chave, '-out', certificado, '-subj', '/CN=127.0.0.1',
  ], { stdio: 'ignore' });
  fakePush = https.createServer({ key: fs.readFileSync(chave), cert: fs.readFileSync(certificado) }, (req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (parte: Buffer) => partes.push(parte));
    req.on('end', () => {
      recebidos.push({
        caminho: req.url ?? '',
        bytes: Buffer.concat(partes).length,
        criptografia: req.headers['content-encoding'],
        autorizacao: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      });
      res.writeHead(201, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
  });
  await new Promise<void>((resolve) => fakePush!.listen(0, '127.0.0.1', resolve));
  fakePorta = (fakePush.address() as AddressInfo).port;
}

function iniciarServidor() {
  servidor = spawn(process.execPath, [path.join(RAIZ, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server/index.ts'], {
    cwd: RAIZ,
    env: {
      ...process.env,
      PORT: String(PORTA),
      DEMO_KEY: CHAVE,
      JWT_SECRET: 'segredo-de-teste-notificacoes',
      DB_FILE: ARQUIVO_DB,
      // O endpoint de push do teste usa certificado próprio; o servidor aceita o TLS local.
      ...(fakePush ? { NODE_TLS_REJECT_UNAUTHORIZED: '0' } : {}),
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

async function login(email: string, senha = '123456') {
  const emCache = tokens.get(email);
  if (emCache) return emCache;
  const r = await pedir('/auth/login', { method: 'POST', corpo: { email, password: senha } });
  assert.equal(r.status, 200, `login de ${email} deveria funcionar: ${JSON.stringify(r.corpo)}`);
  const token = (r.corpo as { token: string }).token;
  tokens.set(email, token);
  return token;
}

/** Assinatura Web Push válida (chaves ECDH P-256) apontando para o endpoint falso. */
function inscricaoFalsa(caminho: string) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `https://127.0.0.1:${fakePorta}${caminho}`,
    expirationTime: null,
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url'),
    },
  };
}

async function inscrever(token: string, caminho: string) {
  const r = await pedir('/push/subscribe', { method: 'POST', token, corpo: { subscription: inscricaoFalsa(caminho) } });
  assert.equal(r.status, 200, `assinatura de ${caminho} deveria ser aceita: ${JSON.stringify(r.corpo)}`);
}

const emDias = (dias: number) => new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);

function limparRecebidos() {
  recebidos.length = 0;
}

/** Aguarda os destinos esperados e confirma que nenhum outro recebeu a notificação. */
async function aguardarPush(esperados: string[]): Promise<PushRecebido[]> {
  const limite = Date.now() + 6000;
  while (Date.now() < limite) {
    const atuais = new Set(recebidos.map((r) => r.caminho));
    if (esperados.every((e) => atuais.has(e))) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  // Pequena espera para capturar envios indevidos a outros destinatários.
  await new Promise((r) => setTimeout(r, 300));
  return [...recebidos];
}

async function conferirPush(esperados: string[]) {
  const entregues = await aguardarPush(esperados);
  assert.deepEqual(
    entregues.map((r) => r.caminho).sort(),
    [...esperados].sort(),
    `destinatários inesperados; recebidos: ${JSON.stringify(entregues.map((r) => r.caminho))}`,
  );
  for (const entrega of entregues) {
    assert.ok(entrega.bytes > 0, `payload vazio em ${entrega.caminho}`);
    assert.equal(entrega.criptografia, 'aes128gcm');
    assert.ok((entrega.autorizacao ?? '').startsWith('vapid '), 'notificação deveria ser assinada com VAPID');
  }
}

before(async () => {
  await iniciarFakePush();
  iniciarServidor();
  await aguardarServidor();
});

after(async () => {
  servidor?.kill();
  if (fakePush) await new Promise<void>((resolve) => fakePush!.close(() => resolve()));
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('notificações: status de push reflete a inscrição do usuário no condomínio', async () => {
  const carlos = await login('carlos@email.com');
  const juliana = await login('juliana@email.com');

  const statusInicial = await pedir('/push/status', { token: carlos });
  assert.equal(statusInicial.status, 200);
  assert.equal((statusInicial.corpo as { inscrito: boolean }).inscrito, false);
  assert.equal((await pedir('/push/status')).status, 401);

  const invalida = await pedir('/push/subscribe', { method: 'POST', token: carlos, corpo: { subscription: {} } });
  assert.equal(invalida.status, 400);

  assert.equal((await pedir('/push/subscribe', { method: 'POST', token: carlos, corpo: { subscription: { endpoint: 'https://exemplo.test/push/carlos' } } })).status, 200);
  assert.equal(((await pedir('/push/status', { token: carlos })).corpo as { inscrito: boolean }).inscrito, true);
  // A inscrição é por usuário: a outra moradora da mesma unidade continua sem push.
  assert.equal(((await pedir('/push/status', { token: juliana })).corpo as { inscrito: boolean }).inscrito, false);

  assert.equal((await pedir('/push/unsubscribe', { method: 'POST', token: carlos })).status, 200);
  assert.equal(((await pedir('/push/status', { token: carlos })).corpo as { inscrito: boolean }).inscrito, false);
});

test('notificações de rotina: encomendas, reservas e ocorrências chegam aos destinatários certos', async (t) => {
  if (!fakePush) {
    t.skip('OpenSSL indisponível para gerar o certificado do endpoint de push falso.');
    return;
  }

  const carlos = await login('carlos@email.com');
  const juliana = await login('juliana@email.com');
  const sindico = await login('sindico@condominio.com.br');
  const admin = await login('admin@condogestor.com.br');
  const porteiro = await login('porteiro@condominio.com.br');

  // Todas as inscrições usam um endpoint HTTPS local que aceita as notificações.
  await inscrever(carlos, '/push/carlos');
  await inscrever(juliana, '/push/juliana');
  await inscrever(sindico, '/push/sindico');
  await inscrever(admin, '/push/admin');
  await inscrever(porteiro, '/push/porteiro');

  // 1) Porteiro registra encomenda para A-203: apenas os moradores da unidade (Carlos e Juliana).
  limparRecebidos();
  const encomenda = await pedir('/packages', {
    method: 'POST', token: porteiro,
    corpo: {
      id: 'pk-push-1', descricao: 'Caixa · Loja Virtual', unidade: 'A-203', destinatario: 'Carlos Oliveira',
      recebidoEm: emDias(0), status: 'aguardando', entreguePor: 'José Santos',
    },
  });
  assert.equal(encomenda.status, 201, JSON.stringify(encomenda.corpo));
  await conferirPush(['/push/carlos', '/push/juliana']);

  // Encomenda para a unidade do síndico (A-101) não avisa o síndico: aviso de unidade é só para moradores.
  limparRecebidos();
  const encomendaSindico = await pedir('/packages', {
    method: 'POST', token: porteiro,
    corpo: {
      id: 'pk-push-2', descricao: 'Documento · Cartório', unidade: 'A-101', destinatario: 'Mariana Costa',
      recebidoEm: emDias(0), status: 'aguardando', entreguePor: 'José Santos',
    },
  });
  assert.equal(encomendaSindico.status, 201);
  await conferirPush([]);

  // 2) Morador solicita reserva: a gestão (síndico e admin) é avisada, sem os moradores.
  limparRecebidos();
  const reserva = await pedir('/reservations', {
    method: 'POST', token: carlos,
    corpo: {
      id: 'res-push-1', area: 'Salão de Festas', data: emDias(3), inicio: '18:00', fim: '22:00',
      status: 'confirmada', solicitante: 'Carlos Oliveira', unidade: 'A-203', convidados: 15,
    },
  });
  assert.equal(reserva.status, 201, JSON.stringify(reserva.corpo));
  // O servidor força status pendente para reservas criadas por morador.
  assert.equal((reserva.corpo as { status: string }).status, 'pendente');
  await conferirPush(['/push/sindico', '/push/admin']);

  // 3) Síndico confirma a reserva: os moradores da unidade são avisados.
  limparRecebidos();
  const confirmada = await pedir('/reservations/res-push-1', { method: 'PATCH', token: sindico, corpo: { status: 'confirmada' } });
  assert.equal(confirmada.status, 200);
  await conferirPush(['/push/carlos', '/push/juliana']);

  // 4) Morador cancela a própria reserva: a gestão é avisada.
  limparRecebidos();
  const cancelada = await pedir('/reservations/res-push-1', { method: 'PATCH', token: carlos, corpo: { status: 'cancelada' } });
  assert.equal(cancelada.status, 200);
  await conferirPush(['/push/sindico', '/push/admin']);

  // 5) Morador abre ocorrência: a gestão é avisada; ele mesmo não recebe.
  limparRecebidos();
  const ocorrencia = await pedir('/occurrences', {
    method: 'POST', token: carlos,
    corpo: {
      id: 'oc-push-1', titulo: 'Lâmpada queimada no hall', descricao: 'Hall do Bloco A sem iluminação.',
      local: 'Hall do Bloco A', categoria: 'Iluminação', status: 'aberta', prioridade: 'media',
      autor: 'Carlos Oliveira', unidade: 'A-203', data: emDias(0), fotos: 0,
    },
  });
  assert.equal(ocorrencia.status, 201, JSON.stringify(ocorrencia.corpo));
  await conferirPush(['/push/sindico', '/push/admin']);

  // 6) Síndico altera o status e responde: os moradores da unidade são avisados a cada mudança relevante.
  limparRecebidos();
  assert.equal((await pedir('/occurrences/oc-push-1', { method: 'PATCH', token: sindico, corpo: { status: 'em_andamento' } })).status, 200);
  await conferirPush(['/push/carlos', '/push/juliana']);

  limparRecebidos();
  assert.equal((await pedir('/occurrences/oc-push-1', { method: 'PATCH', token: sindico, corpo: { resposta: 'Chamado encaminhado ao prestador.' } })).status, 200);
  await conferirPush(['/push/carlos', '/push/juliana']);

  // Alteração sem status nem resposta não gera notificação.
  limparRecebidos();
  assert.equal((await pedir('/occurrences/oc-push-1', { method: 'PATCH', token: sindico, corpo: { prioridade: 'alta' } })).status, 200);
  await conferirPush([]);

  // 7) Síndico abre uma ocorrência: o admin é avisado, mas o próprio síndico (autor) não.
  limparRecebidos();
  const ocorrenciaSindico = await pedir('/occurrences', {
    method: 'POST', token: sindico,
    corpo: {
      id: 'oc-push-2', titulo: 'Portão eletrônico com falha', descricao: 'Portão social fecha com lentidão.',
      local: 'Portaria', categoria: 'Segurança', status: 'aberta', prioridade: 'alta',
      autor: 'Mariana Costa', unidade: 'A-101', data: emDias(0), fotos: 0,
    },
  });
  assert.equal(ocorrenciaSindico.status, 201);
  await conferirPush(['/push/admin']);

  // A baixa de notificação só afeta quem se descadastra: após Juliana sair, Carlos continua recebendo.
  assert.equal((await pedir('/push/unsubscribe', { method: 'POST', token: juliana })).status, 200);
  limparRecebidos();
  assert.equal((await pedir('/occurrences/oc-push-1', { method: 'PATCH', token: sindico, corpo: { status: 'resolvida' } })).status, 200);
  await conferirPush(['/push/carlos']);

  // Sem inscrições restantes na unidade, a alteração continua funcionando e não gera envios.
  assert.equal((await pedir('/push/unsubscribe', { method: 'POST', token: carlos })).status, 200);
  limparRecebidos();
  assert.equal((await pedir('/occurrences/oc-push-1', { method: 'PATCH', token: sindico, corpo: { status: 'aberta' } })).status, 200);
  await conferirPush([]);
});

test('notificações: exclusão de conta remove a inscrição push do usuário', async () => {
  const admin = await login('admin@condogestor.com.br');
  const email = `push-removido-${Date.now()}@email.com`;
  const criado = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: 'Morador Push', email, password: '123456', role: 'morador', condoId: 'c-1', unit: '203', block: 'A' },
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  const usuario = criado.corpo as { id: string };

  const token = await login(email);
  assert.equal((await pedir('/push/subscribe', {
    method: 'POST', token, corpo: { subscription: { endpoint: 'https://exemplo.test/push/temporario' } },
  })).status, 200);
  assert.equal(((await pedir('/push/status', { token })).corpo as { inscrito: boolean }).inscrito, true);

  assert.equal((await pedir(`/users/${usuario.id}`, { method: 'DELETE', token: admin })).status, 204);

  const db = new DatabaseSync(ARQUIVO_DB, { readOnly: true });
  try {
    const linha = db.prepare('SELECT COUNT(*) AS total FROM push_subscriptions WHERE user_id = ?').get(usuario.id) as { total: number };
    assert.equal(Number(linha.total), 0);
  } finally {
    db.close();
  }
});
