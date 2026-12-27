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

const dataUrlTeste = (mime: string, conteudo: string) => `data:${mime};base64,${Buffer.from(conteudo).toString('base64')}`;

test('documentos com arquivo real respeitam perfis, validação e conteúdo', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');
  const prestador = await login('ricardo@eletricaluz.com.br');

  const doc = {
    id: 'doc-anexo-teste', nome: 'Contrato de teste.pdf', categoria: 'Contratos', versao: 'v1.0',
    atualizado: '2026-12-27', tamanho: '20 B', acesso: ['sindico', 'admin'],
    anexoId: 'anexo-doc-teste', mime: 'application/pdf',
  };
  assert.equal((await pedir('/docs', { method: 'POST', token: sindico, corpo: doc })).status, 201);

  const conteudo = '%PDF-1.4 contrato de teste';
  const anexo = {
    id: 'anexo-doc-teste', entidade: 'docs', registroId: doc.id, nome: 'Contrato de teste.pdf',
    mime: 'application/pdf', dataUrl: dataUrlTeste('application/pdf', conteudo), criadoEm: '2026-12-27 10:00',
  };
  assert.equal((await pedir('/attachments', { method: 'POST', token: sindico, corpo: anexo })).status, 201);

  type Estado = { docs: { id: string }[]; attachments: { id: string; dataUrl: string }[] };
  const estadoSindico = (await pedir('/state', { token: sindico })).corpo as Estado;
  assert.ok(estadoSindico.docs.some((d) => d.id === doc.id));
  assert.equal(estadoSindico.attachments.find((a) => a.id === anexo.id)?.dataUrl, anexo.dataUrl);
  const estadoAdmin = (await pedir('/state', { token: admin })).corpo as Estado;
  assert.ok(estadoAdmin.docs.some((d) => d.id === doc.id));
  assert.ok(estadoAdmin.attachments.some((a) => a.id === anexo.id));
  const estadoMorador = (await pedir('/state', { token: morador })).corpo as Estado;
  assert.ok(!estadoMorador.docs.some((d) => d.id === doc.id));
  assert.ok(!estadoMorador.attachments.some((a) => a.id === anexo.id));
  const estadoPrestador = (await pedir('/state', { token: prestador })).corpo as Estado;
  assert.ok(!estadoPrestador.docs.some((d) => d.id === doc.id));
  assert.ok(!estadoPrestador.attachments.some((a) => a.id === anexo.id));

  // Perfis sem permissão não enviam documentos nem anexos em destinos restritos.
  assert.equal((await pedir('/attachments', { method: 'POST', token: morador, corpo: { ...anexo, id: 'anexo-negado-morador' } })).status, 403);
  assert.equal((await pedir('/attachments', { method: 'POST', token: prestador, corpo: { ...anexo, id: 'anexo-negado-prestador' } })).status, 403);
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: sindico, corpo: { ...anexo, id: 'anexo-destino-invalido', entidade: 'settings' },
  })).status, 403);

  // Validações de tipo, prefixo do data URL e tamanho máximo no servidor.
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: sindico,
    corpo: { ...anexo, id: 'anexo-tipo-invalido', mime: 'application/x-msdownload', dataUrl: dataUrlTeste('application/x-msdownload', 'MZ') },
  })).status, 400);
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: sindico,
    corpo: { ...anexo, id: 'anexo-prefixo-invalido', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' },
  })).status, 400);
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: sindico,
    corpo: { ...anexo, id: 'anexo-grande', dataUrl: dataUrlTeste('application/pdf', 'x'.repeat(5 * 1024 * 1024 + 10)) },
  })).status, 413);

  const estadoFinal = (await pedir('/state', { token: sindico })).corpo as Estado;
  assert.ok(!estadoFinal.attachments.some((a) => ['anexo-negado-morador', 'anexo-tipo-invalido', 'anexo-prefixo-invalido', 'anexo-grande'].includes(a.id)));
});

test('anexos de mensagens e assinaturas ficam restritos a participantes e perfis', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');
  const outroMorador = await login('juliana@email.com');
  const porteiro = await login('porteiro@condominio.com.br');
  const prestador = await login('ricardo@eletricaluz.com.br');

  const msg = {
    id: 'msg-anexo-teste', de: 'Carlos Oliveira', para: 'u-sindico', texto: 'Segue o comprovante',
    anexo: 'comprovante.txt', anexoId: 'anexo-msg-teste', data: '2026-12-27', hora: '10:00',
    grupo: 'Síndico', lida: false,
  };
  const anexoMsg = {
    id: 'anexo-msg-teste', entidade: 'messages', registroId: msg.id, nome: 'comprovante.txt',
    mime: 'text/plain', dataUrl: dataUrlTeste('text/plain', 'comprovante de teste'), criadoEm: '2026-12-27 10:00',
  };
  assert.equal((await pedir('/attachments', { method: 'POST', token: morador, corpo: anexoMsg })).status, 201);
  assert.equal((await pedir('/messages', { method: 'POST', token: morador, corpo: msg })).status, 201);

  type Estado = { attachments: { id: string }[] };
  for (const token of [morador, sindico, admin]) {
    const estado = (await pedir('/state', { token })).corpo as Estado;
    assert.ok(estado.attachments.some((a) => a.id === anexoMsg.id), 'participante deveria receber o anexo da mensagem');
  }
  for (const token of [outroMorador, porteiro, prestador]) {
    const estado = (await pedir('/state', { token })).corpo as Estado;
    assert.ok(!estado.attachments.some((a) => a.id === anexoMsg.id), 'não participante não deveria receber o anexo da mensagem');
  }
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: prestador, corpo: { ...anexoMsg, id: 'anexo-msg-prestador', registroId: 'msg-x' },
  })).status, 403);

  // Assinatura de encomenda: portaria/gestão enxergam; morador não vê nem envia.
  const assinatura = {
    id: 'anexo-assinatura-teste', entidade: 'packages', registroId: 'pk1', nome: 'Assinatura · Carlos Oliveira',
    mime: 'image/png', dataUrl: dataUrlTeste('image/png', 'png-fake'), criadoEm: '2026-12-27 10:10',
  };
  assert.equal((await pedir('/attachments', { method: 'POST', token: porteiro, corpo: assinatura })).status, 201);
  assert.ok(((await pedir('/state', { token: porteiro })).corpo as Estado).attachments.some((a) => a.id === assinatura.id));
  assert.ok(((await pedir('/state', { token: sindico })).corpo as Estado).attachments.some((a) => a.id === assinatura.id));
  assert.ok(!((await pedir('/state', { token: morador })).corpo as Estado).attachments.some((a) => a.id === assinatura.id));
  assert.equal((await pedir('/attachments', {
    method: 'POST', token: morador, corpo: { ...assinatura, id: 'anexo-assinatura-negada' },
  })).status, 403);

  // Foto de ocorrência continua aceita para morador e visível aos perfis operacionais; prestador não recebe.
  const foto = {
    id: 'anexo-foto-teste', entidade: 'occurrences', registroId: 'oc-anexo-teste', nome: 'vazamento.png',
    mime: 'image/png', dataUrl: dataUrlTeste('image/png', 'png-fake'), criadoEm: '2026-12-27 10:20',
  };
  assert.equal((await pedir('/attachments', { method: 'POST', token: morador, corpo: foto })).status, 201);
  assert.ok(((await pedir('/state', { token: porteiro })).corpo as Estado).attachments.some((a) => a.id === foto.id));
  assert.ok(((await pedir('/state', { token: morador })).corpo as Estado).attachments.some((a) => a.id === foto.id));
  assert.ok(!((await pedir('/state', { token: prestador })).corpo as Estado).attachments.some((a) => a.id === foto.id));
});
