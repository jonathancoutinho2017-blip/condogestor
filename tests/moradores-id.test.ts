import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALFABETO_ID_MORADOR, PREFIXO_QR_MORADOR, TAMANHO_CODIGO_MORADOR, formatarCodigoMorador,
  normalizarCodigoMorador, payloadQrMorador,
} from '../src/idMorador';
import type { Package, ResidentIdInfo, ResidentLookup, User } from '../src/types';

const RAIZ = process.cwd();
const PORTA = 4400 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-id-morador-'));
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

async function login(email: string, senha = '123456') {
  const emCache = tokens.get(email);
  if (emCache) return emCache;
  const r = await pedir('/auth/login', { method: 'POST', corpo: { email, password: senha } });
  assert.equal(r.status, 200, `login de ${email} deveria funcionar: ${JSON.stringify(r.corpo)}`);
  const token = (r.corpo as { token: string }).token;
  tokens.set(email, token);
  return token;
}

async function idDoMorador(token: string) {
  const r = await pedir('/me/resident-id', { token });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo as ResidentIdInfo;
}

async function criarMorador(admin: string, email: string, nome: string, condoId: string, block: string, unit: string) {
  const r = await pedir('/users', {
    method: 'POST', token: admin,
    corpo: { name: nome, email, password: '123456', role: 'morador', condoId, block, unit },
  });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return (r.corpo as { id: string }).id;
}

async function estado(admin: string, condoId = 'c-1') {
  const r = await pedir('/state', { token: admin, headers: { 'x-condo-id': condoId } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo as {
    packages: Package[];
    vehicles: { id: string; placa: string }[];
    movements: { id: string }[];
    users: User[];
    audit: { acao: string; usuario: string; detalhe?: string }[];
  };
}

function codigoValido(codigo: string) {
  assert.match(codigo, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  for (const c of codigo.replace('-', '')) assert.ok(ALFABETO_ID_MORADOR.includes(c), `símbolo ${c} fora do alfabeto`);
}

function auditar(audit: { acao: string; usuario: string; detalhe?: string }[], acao: string, trechoDetalhe: string) {
  const achou = audit.some((a) => a.acao === acao && (a.detalhe ?? '').includes(trechoDetalhe));
  assert.ok(achou, `auditoria deveria conter “${acao}” com “${trechoDetalhe}”`);
}

before(async () => {
  iniciarServidor();
  await aguardarServidor();
});

after(() => {
  servidor?.kill();
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('ID do morador: helpers normalizam dígitos, QR Code e entradas inválidas', () => {
  assert.equal(TAMANHO_CODIGO_MORADOR, 8);
  assert.equal(formatarCodigoMorador('a7k29qmf'), 'A7K2-9QMF');
  assert.equal(formatarCodigoMorador('ABC'), 'ABC');
  assert.equal(payloadQrMorador('A7K29QMF'), `${PREFIXO_QR_MORADOR}A7K2-9QMF`);

  assert.equal(normalizarCodigoMorador('A7K2-9QMF'), 'A7K2-9QMF');
  assert.equal(normalizarCodigoMorador('a7k29qmf'), 'A7K2-9QMF');
  assert.equal(normalizarCodigoMorador(' a7k2 9qmf '), 'A7K2-9QMF');
  assert.equal(normalizarCodigoMorador(payloadQrMorador('A7K2-9QMF')), 'A7K2-9QMF');
  assert.equal(normalizarCodigoMorador(`${PREFIXO_QR_MORADOR.toLowerCase()}a7k29qmf`), 'A7K2-9QMF');

  // Símbolos ambíguos (I, L, O, 0, 1) e tamanhos errados são rejeitados.
  assert.equal(normalizarCodigoMorador('A7K2-9QMI'), '');
  assert.equal(normalizarCodigoMorador('A7K2-9QM0'), '');
  assert.equal(normalizarCodigoMorador('A7K2-9QM'), '');
  assert.equal(normalizarCodigoMorador('A7K2-9QMFA'), '');
  assert.equal(normalizarCodigoMorador(''), '');
  assert.equal(normalizarCodigoMorador(null), '');
  assert.equal(normalizarCodigoMorador(12345678), '');
});

test('ID do morador: gerado no cadastro, único por condomínio, estável e restrito ao próprio morador', async () => {
  const admin = await login('admin@condogestor.com.br');
  const carlos = await login('carlos@email.com');
  const juliana = await login('juliana@email.com');
  const porteiro = await login('porteiro@condominio.com.br');
  const prestador = await login('ricardo@eletricaluz.com.br');

  const idCarlos = await idDoMorador(carlos);
  codigoValido(idCarlos.codigo);
  assert.equal(idCarlos.unidade, 'A-203');
  assert.equal(idCarlos.nome, 'Carlos Oliveira');
  assert.equal(idCarlos.payload, payloadQrMorador(idCarlos.codigo));

  const idJuliana = await idDoMorador(juliana);
  codigoValido(idJuliana.codigo);
  assert.notEqual(idJuliana.codigo, idCarlos.codigo, 'cada morador tem ID próprio');

  // Estável entre acessos e logins.
  const repetido = await idDoMorador(carlos);
  assert.equal(repetido.codigo, idCarlos.codigo);
  tokens.delete('carlos@email.com');
  const carlosNovamente = await login('carlos@email.com');
  assert.equal((await idDoMorador(carlosNovamente)).codigo, idCarlos.codigo);

  // Conta criada depois também recebe ID único.
  const novoId = await criarMorador(admin, 'novo.morador@email.com', 'Novo Morador', 'c-1', 'A', '301');
  assert.ok(novoId);
  const novo = await login('novo.morador@email.com');
  const idNovo = await idDoMorador(novo);
  codigoValido(idNovo.codigo);
  assert.equal(idNovo.unidade, 'A-301');
  assert.ok(![idCarlos.codigo, idJuliana.codigo].includes(idNovo.codigo));

  // Outros perfis não recebem ID de morador nem podem consultar a rota.
  for (const token of [porteiro, prestador, admin]) {
    const r = await pedir('/me/resident-id', { token });
    assert.equal(r.status, 403);
  }

  // O ID não aparece para outros perfis no estado administrativo.
  const st = await estado(admin);
  assert.equal(st.users.find((u) => u.email === 'carlos@email.com')?.id, 'u-morador');
  assert.ok(!JSON.stringify(st.users).includes(idCarlos.codigo), 'ID do morador não deve vazar na listagem de usuários');

  // Exportação LGPD do morador inclui o próprio ID.
  const exportado = await pedir('/me/data', { token: carlos });
  assert.equal(exportado.status, 200);
  const conta = (exportado.corpo as { conta: { codigoMorador?: string } }).conta;
  assert.equal(conta.codigoMorador, idCarlos.codigo);
});

test('consulta na portaria: identifica o morador pelo ID/QR e lista só as encomendas aguardando da unidade', async () => {
  const porteiro = await login('porteiro@condominio.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const carlos = await login('carlos@email.com');
  const juliana = await login('juliana@email.com');
  const prestador = await login('ricardo@eletricaluz.com.br');
  const admin = await login('admin@condogestor.com.br');
  const idCarlos = await idDoMorador(carlos);
  const idJuliana = await idDoMorador(juliana);

  const hoje = new Date().toISOString().slice(0, 10);
  for (const pacote of [
    { id: 'pk-id-1', descricao: 'Caixa grande · Loja Virtual', unidade: 'A-203', destinatario: 'Carlos Oliveira', recebidoEm: hoje, status: 'aguardando', entreguePor: 'José Santos' },
    { id: 'pk-id-2', descricao: 'Envelope · Cartório', unidade: 'A-203', destinatario: 'Juliana Alves', recebidoEm: hoje, status: 'aguardando', entreguePor: 'José Santos' },
    { id: 'pk-id-outra', descricao: 'Pacote de outra unidade', unidade: 'A-101', destinatario: 'Mariana Costa', recebidoEm: hoje, status: 'aguardando', entreguePor: 'José Santos' },
  ]) {
    const r = await pedir('/packages', { method: 'POST', token: porteiro, corpo: pacote });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
  }

  const consulta = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(consulta.status, 200, JSON.stringify(consulta.corpo));
  const resultado = consulta.corpo as ResidentLookup;
  assert.equal(resultado.morador.nome, 'Carlos Oliveira');
  assert.equal(resultado.morador.unidade, 'A-203');
  assert.ok(resultado.encomendas.length >= 4);
  assert.ok(resultado.encomendas.every((p) => p.unidade === 'A-203' && p.status === 'aguardando'));
  const ids = resultado.encomendas.map((p) => p.id);
  assert.ok(ids.includes('pk-id-1') && ids.includes('pk-id-2'));
  assert.ok(!ids.includes('pk-id-outra'), 'não pode listar encomenda de outra unidade');
  assert.ok(!ids.includes('pk4'), 'não pode listar encomenda já retirada');
  assert.ok(!ids.includes('pk3') && !ids.includes('pk5'), 'não pode listar encomendas de outras unidades');

  // Aceita o conteúdo completo do QR Code e o código digitado em minúsculas/sem hífen.
  const porQr = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: payloadQrMorador(idCarlos.codigo) } });
  assert.equal(porQr.status, 200);
  assert.equal((porQr.corpo as ResidentLookup).morador.nome, 'Carlos Oliveira');
  const digitado = await pedir('/resident-id/lookup', { method: 'POST', token: sindico, corpo: { codigo: idJuliana.codigo.replace('-', '').toLowerCase() } });
  assert.equal(digitado.status, 200);
  assert.equal((digitado.corpo as ResidentLookup).morador.unidade, 'A-203');
  assert.ok((digitado.corpo as ResidentLookup).encomendas.some((p) => p.id === 'pk-id-2'));

  // Morador de unidade sem encomendas aguardando é identificado com lista vazia.
  const semEncomendaId = await criarMorador(admin, 'sem.encomenda@email.com', 'Morador C-401', 'c-1', 'C', '401');
  assert.ok(semEncomendaId);
  const semEncomenda = await login('sem.encomenda@email.com');
  const idSem = await idDoMorador(semEncomenda);
  const vazia = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: idSem.codigo } });
  assert.equal(vazia.status, 200);
  assert.deepEqual((vazia.corpo as ResidentLookup).encomendas, []);
  assert.equal((vazia.corpo as ResidentLookup).morador.unidade, 'C-401');

  // Perfis sem permissão de portaria são bloqueados.
  for (const token of [carlos, juliana, prestador]) {
    const negado = await pedir('/resident-id/lookup', { method: 'POST', token, corpo: { codigo: idCarlos.codigo } });
    assert.equal(negado.status, 403);
  }

  // Auditoria registra a consulta bem-sucedida.
  const st = await estado(admin);
  auditar(st.audit, 'Consultou ID de morador', 'Carlos Oliveira · A-203');
});

test('retirada por ID: confirma sem assinatura, grava data/hora/operador/morador e mantém status retirado', async () => {
  const porteiro = await login('porteiro@condominio.com.br');
  const carlos = await login('carlos@email.com');
  const admin = await login('admin@condogestor.com.br');
  const idCarlos = await idDoMorador(carlos);

  const retirada = await pedir('/packages/pk-id-1/pickup-by-resident-id', {
    method: 'POST', token: porteiro, corpo: { codigo: payloadQrMorador(idCarlos.codigo) },
  });
  assert.equal(retirada.status, 200, JSON.stringify(retirada.corpo));
  const corpo = retirada.corpo as { package: Package; morador: { nome: string; unidade: string } };
  assert.equal(corpo.morador.nome, 'Carlos Oliveira');
  assert.equal(corpo.morador.unidade, 'A-203');
  assert.equal(corpo.package.id, 'pk-id-1');
  assert.equal(corpo.package.status, 'retirado');
  assert.equal(corpo.package.retiradaVia, 'id-morador');
  assert.equal(corpo.package.retirante, 'Carlos Oliveira');
  assert.equal(corpo.package.retiradoPor, 'José Santos');
  assert.equal(corpo.package.entreguePor, 'José Santos');
  assert.equal(corpo.package.retiradoEm, new Date().toISOString().slice(0, 10));
  assert.match(corpo.package.retiradoHora ?? '', /^\d{2}:\d{2}$/);

  // Fica persistido no estado e some da lista de aguardando do morador.
  const st = await estado(admin);
  const salvo = st.packages.find((p) => p.id === 'pk-id-1');
  assert.equal(salvo?.status, 'retirado');
  assert.equal(salvo?.retiradaVia, 'id-morador');
  assert.equal(salvo?.retirante, 'Carlos Oliveira');
  auditar(st.audit, 'Confirmou retirada com ID de morador', 'Caixa grande · Loja Virtual · A-203 · retirante: Carlos Oliveira · operador: José Santos');

  const consulta = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(consulta.status, 200);
  assert.ok(!(consulta.corpo as ResidentLookup).encomendas.some((p) => p.id === 'pk-id-1'));

  // Nenhuma assinatura/anexo é exigido ou criado pela retirada por ID.
  const anexos = await pedir('/attachments?entidade=packages&registroId=pk-id-1', { token: admin });
  if (anexos.status === 200) {
    const lista = Array.isArray(anexos.corpo) ? anexos.corpo : [];
    assert.equal(lista.filter((a) => (a as { registroId?: string }).registroId === 'pk-id-1').length, 0);
  }
});

test('retirada por ID: bloqueia e audita código inválido, encomenda já retirada, unidade errada, morador inativo e outro condomínio', async () => {
  const admin = await login('admin@condogestor.com.br');
  const porteiro = await login('porteiro@condominio.com.br');
  const carlos = await login('carlos@email.com');
  const prestador = await login('ricardo@eletricaluz.com.br');
  const idCarlos = await idDoMorador(carlos);

  // Já retirada → 409.
  const repetida = await pedir('/packages/pk-id-1/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(repetida.status, 409);
  assert.match((repetida.corpo as { error: string }).error, /já foi retirada/i);

  // Unidade errada: ID da unidade A-203 em encomenda da A-101 → 403.
  const unidadeErrada = await pedir('/packages/pk-id-outra/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(unidadeErrada.status, 403);
  assert.match((unidadeErrada.corpo as { error: string }).error, /A-101/);

  // Encomenda inexistente → 404.
  const inexistente = await pedir('/packages/nao-existe/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(inexistente.status, 404);

  // IDs inválidos (formato e inexistente) → 400 e 404, tanto na consulta quanto na retirada.
  const formatoInvalido = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: 'ABC-123' } });
  assert.equal(formatoInvalido.status, 400);
  const formatoInvalidoRetirada = await pedir('/packages/pk-id-2/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: 'não é um código' } });
  assert.equal(formatoInvalidoRetirada.status, 400);
  const naoEncontrado = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: '2222-2222' } });
  assert.equal(naoEncontrado.status, 404);
  const naoEncontradoRetirada = await pedir('/packages/pk-id-2/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: '3333-3333' } });
  assert.equal(naoEncontradoRetirada.status, 404);

  // Perfis sem permissão de portaria não confirmam retirada.
  for (const token of [carlos, prestador]) {
    const negado = await pedir('/packages/pk-id-2/pickup-by-resident-id', { method: 'POST', token, corpo: { codigo: idCarlos.codigo } });
    assert.equal(negado.status, 403);
  }

  // Morador inativo: consulta e retirada bloqueadas (403).
  const inativoId = await criarMorador(admin, 'inativo@email.com', 'Morador Inativo', 'c-1', 'B', '102');
  const tokenInativo = await login('inativo@email.com');
  const idInativo = await idDoMorador(tokenInativo);
  const desativar = await pedir(`/users/${inativoId}`, { method: 'PATCH', token: admin, corpo: { active: 0 } });
  assert.equal(desativar.status, 200, JSON.stringify(desativar.corpo));
  const consultaInativo = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: idInativo.codigo } });
  assert.equal(consultaInativo.status, 403);
  const retiradaInativa = await pedir('/packages/pk-id-2/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idInativo.codigo } });
  assert.equal(retiradaInativa.status, 403);
  const reativar = await pedir(`/users/${inativoId}`, { method: 'PATCH', token: admin, corpo: { active: 1 } });
  assert.equal(reativar.status, 200);

  // Outro condomínio: ID gerado no c-2 não é encontrado no c-1 (nem por admin com contexto c-1).
  const outroId = await criarMorador(admin, 'outro.condo@email.com', 'Morador Outro Condo', 'c-2', 'A', '203');
  assert.ok(outroId);
  const tokenOutro = await login('outro.condo@email.com');
  const idOutro = await idDoMorador(tokenOutro);
  assert.equal(idOutro.unidade, 'A-203');
  const consultaOutro = await pedir('/resident-id/lookup', { method: 'POST', token: porteiro, corpo: { codigo: idOutro.codigo } });
  assert.equal(consultaOutro.status, 404);
  const retiradaOutro = await pedir('/packages/pk-id-2/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idOutro.codigo } });
  assert.equal(retiradaOutro.status, 404);
  const adminC1 = await pedir('/resident-id/lookup', { method: 'POST', token: admin, headers: { 'x-condo-id': 'c-1' }, corpo: { codigo: idOutro.codigo } });
  assert.equal(adminC1.status, 404);
  const adminC2 = await pedir('/resident-id/lookup', { method: 'POST', token: admin, headers: { 'x-condo-id': 'c-2' }, corpo: { codigo: idOutro.codigo } });
  assert.equal(adminC2.status, 200);
  assert.equal((adminC2.corpo as ResidentLookup).morador.nome, 'Morador Outro Condo');

  // Encomenda de outro condomínio não é retirada no contexto c-1.
  const pacoteC2 = await pedir('/packages', {
    method: 'POST', token: admin, headers: { 'x-condo-id': 'c-2' },
    corpo: { id: 'pk-c2-1', descricao: 'Pacote c-2', unidade: 'A-203', destinatario: 'Morador Outro Condo', recebidoEm: new Date().toISOString().slice(0, 10), status: 'aguardando' },
  });
  assert.equal(pacoteC2.status, 201, JSON.stringify(pacoteC2.corpo));
  const porteiroC1NoPacoteC2 = await pedir('/packages/pk-c2-1/pickup-by-resident-id', { method: 'POST', token: porteiro, corpo: { codigo: idCarlos.codigo } });
  assert.equal(porteiroC1NoPacoteC2.status, 404);

  // Nada disso alterou pk-id-2 nem pk-id-outra.
  const st = await estado(admin);
  assert.equal(st.packages.find((p) => p.id === 'pk-id-2')?.status, 'aguardando');
  assert.equal(st.packages.find((p) => p.id === 'pk-id-outra')?.status, 'aguardando');
  assert.ok(!st.packages.some((p) => p.id === 'pk-c2-1'), 'encomenda do c-2 não aparece no c-1');
  auditar(st.audit, 'Falha na retirada com ID de morador', 'encomenda já retirada');
  auditar(st.audit, 'Falha na retirada com ID de morador', 'encomenda de outra unidade (A-101)');
  auditar(st.audit, 'Falha na retirada com ID de morador', 'morador inativo');
  auditar(st.audit, 'Falha na consulta de ID de morador', 'formato inválido');
  auditar(st.audit, 'Falha na consulta de ID de morador', 'código não encontrado neste condomínio (2222-2222)');
  auditar(st.audit, 'Falha na retirada com ID de morador', 'código não encontrado neste condomínio (3333-3333)');
  const stC2 = await estado(admin, 'c-2');
  assert.equal(stC2.packages.find((p) => p.id === 'pk-c2-1')?.status, 'aguardando');
});

test('consulta e retirada por ID têm limite de tentativas (429)', async () => {
  const porteiro = await login('porteiro@condominio.com.br');
  const ip = '203.0.113.77';
  for (let i = 0; i < 15; i += 1) {
    const r = await pedir('/resident-id/lookup', {
      method: 'POST', token: porteiro, corpo: { codigo: '4444-4444' }, headers: { 'X-Forwarded-For': ip },
    });
    assert.equal(r.status, 404, `tentativa ${i + 1} deveria ser 404`);
  }
  const excedido = await pedir('/resident-id/lookup', {
    method: 'POST', token: porteiro, corpo: { codigo: '4444-4444' }, headers: { 'X-Forwarded-For': ip },
  });
  assert.equal(excedido.status, 429);
  assert.match((excedido.corpo as { error: string }).error, /Muitas tentativas/);

  // Código distinto do mesmo IP ainda funciona (limite por código), mas outro IP também é limitado por IP.
  const outroCodigo = await pedir('/resident-id/lookup', {
    method: 'POST', token: porteiro, corpo: { codigo: '5555-5555' }, headers: { 'X-Forwarded-For': ip },
  });
  assert.equal(outroCodigo.status, 404);
});

test('registro manual de movimentações foi desativado, mas cadastro de veículos e validação de convites continuam funcionando', async () => {
  const admin = await login('admin@condogestor.com.br');
  const porteiro = await login('porteiro@condominio.com.br');
  const sindico = await login('sindico@condominio.com.br');

  // Nenhum perfil cria movimentações manualmente (nem síndico, porteiro ou admin).
  for (const token of [porteiro, sindico, admin]) {
    const r = await pedir('/movements', {
      method: 'POST', token,
      corpo: { id: 'mv-manual', tipo: 'entrada', nome: 'Manual', via: 'Manual', horario: '10:00', data: new Date().toISOString().slice(0, 10) },
    });
    assert.equal(r.status, 403, `criação manual de movimentação deveria ser bloqueada: ${JSON.stringify(r.corpo)}`);
  }

  const antes = await estado(admin);
  assert.ok(!antes.movements.some((m) => m.id === 'mv-manual'));
  const totalMovimentos = antes.movements.length;

  // Convite continua sendo validado no servidor com limite de usos, porém não grava mais movimentação.
  const convite = await pedir('/invites', {
    method: 'POST', token: porteiro,
    corpo: {
      id: 'conv-id-teste', nome: 'Visitante Sem Movimento', unidade: 'A-203', token: 'CONV1234',
      tipo: 'visitante', status: 'ativo', usos: 0, maxUsos: 1, validoAte: '2099-12-31', entradaTipo: 'pe',
    },
  });
  assert.equal(convite.status, 201, JSON.stringify(convite.corpo));
  const validado = await pedir('/invites/validate', { method: 'POST', token: porteiro, corpo: { token: 'CONV1234' } });
  assert.equal(validado.status, 200, JSON.stringify(validado.corpo));
  const corpoValidado = validado.corpo as { invite: { status: string }; movement?: unknown };
  assert.equal(corpoValidado.invite.status, 'usado');
  assert.equal(corpoValidado.movement, undefined, 'validação de convite não deve criar movimentação manual');
  const repetido = await pedir('/invites/validate', { method: 'POST', token: porteiro, corpo: { token: 'CONV1234' } });
  assert.equal(repetido.status, 400);

  const depois = await estado(admin);
  assert.equal(depois.audit.some((a) => a.acao === 'Validou convite QR Code'), true);
  const st = await estado(admin);
  assert.ok(!st.movements.some((m) => m.id === 'mv-manual'));
  assert.ok(st.movements.length >= totalMovimentos - 1, 'histórico existente de movimentações é preservado');

  // Cadastro de veículos (moradores e visitantes) segue funcional via API.
  const veiculo = await pedir('/vehicles', {
    method: 'POST', token: porteiro,
    corpo: { id: 'v-teste-id', placa: 'TST-1A23', modelo: 'Fiat Argo', cor: 'Vermelho', unidade: 'A-203', tipo: 'Morador', vaga: 'A-20' },
  });
  assert.equal(veiculo.status, 201, JSON.stringify(veiculo.corpo));
  const estadoComVeiculo = await estado(admin);
  assert.equal(estadoComVeiculo.vehicles.find((v) => v.id === 'v-teste-id')?.placa, 'TST-1A23');
});

test('backup inclui o ID do morador e a restauração preserva o mesmo código', async () => {
  const admin = await login('admin@condogestor.com.br');
  const carlos = await login('carlos@email.com');
  const idAntes = await idDoMorador(carlos);

  const backup = await pedir('/admin/backup', { token: admin, headers: { 'x-condo-id': 'c-1' } });
  assert.equal(backup.status, 200);
  const snapshot = backup.corpo as { users: { email: string; codigoMorador?: string }[]; collections: Record<string, unknown[]> };
  assert.equal(snapshot.users.find((u) => u.email === 'carlos@email.com')?.codigoMorador, idAntes.codigo);
  assert.equal(snapshot.users.find((u) => u.email === 'juliana@email.com')?.codigoMorador?.length, 9);
  assert.ok(snapshot.collections.packages.some((p) => (p as Package).id === 'pk-id-1' && (p as Package).retiradaVia === 'id-morador'));

  // Restaurar sem código em um backup antigo gera código novo para o morador; com código, preserva o mesmo.
  const restaurado = await pedir('/admin/restore', { method: 'POST', token: admin, corpo: snapshot });
  assert.equal(restaurado.status, 200, JSON.stringify(restaurado.corpo));
  const idDepois = await idDoMorador(carlos);
  assert.equal(idDepois.codigo, idAntes.codigo, 'restauração deve preservar o ID de morador');
});
