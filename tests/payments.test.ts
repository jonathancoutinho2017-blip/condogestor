import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc16 } from '../src/pix';

const RAIZ = process.cwd();
const PORTA = 3400 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORTA}/api`;
const CHAVE = 'chave-de-teste-pagamentos';
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'condogestor-pagamentos-'));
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
      JWT_SECRET: 'segredo-de-teste-pagamentos',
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

const COMP = new Date().toISOString().slice(0, 7);
function proximaCompetencia(competencia: string) {
  const [ano, mes] = competencia.split('-').map(Number);
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`;
}
const emDias = (dias: number) => new Date(Date.now() + dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

interface Cobranca {
  id: string;
  unidade: string;
  competencia: string;
  tipo: 'taxa' | 'reserva';
  descricao: string;
  valor: number;
  vencimento: string;
  status: 'pendente' | 'pago' | 'cancelado';
  situacao?: 'pendente' | 'pago' | 'vencido' | 'cancelado';
  itens: { tipo: string; descricao: string; valor: number; reservaId?: string }[];
  reservaId?: string;
  pagoEm?: string;
  confirmadoPor?: string;
  formaPagamento?: string;
  observacao?: string;
  canceladoEm?: string;
  canceladoPor?: string;
  eventos?: { em: string; tipo: string; descricao: string; por?: string }[];
}

before(async () => {
  iniciarServidor();
  await aguardarServidor();
});

after(() => {
  servidor?.kill();
  try { fs.rmSync(PASTA, { recursive: true, force: true }); } catch { /* arquivo em uso */ }
});

test('configuração de pagamentos é exclusiva do administrador, validada e auditada', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');
  const porteiro = await login('porteiro@condominio.com.br');
  const prestador = await login('ricardo@eletricaluz.com.br');

  for (const token of [sindico, morador, porteiro, prestador]) {
    assert.equal((await pedir('/payments/settings', { token })).status, 403);
    assert.equal((await pedir('/payments/settings', { method: 'PUT', token, corpo: { pagamentosAtivos: true } })).status, 403);
  }

  const inicial = await pedir('/payments/settings', { token: admin });
  assert.equal(inicial.status, 200);
  assert.equal((inicial.corpo as { pagamentosAtivos: boolean }).pagamentosAtivos, false);

  const cpfInvalido = await pedir('/payments/settings', {
    method: 'PUT', token: admin,
    corpo: { pagamentosAtivos: true, recebedorNome: 'Condomínio Teste', cidade: 'Montes Claros', pixTipo: 'cpf', pixChave: '123', taxaCondominial: 500, diaVencimento: 10 },
  });
  assert.equal(cpfInvalido.status, 400);

  const semRecebedor = await pedir('/payments/settings', {
    method: 'PUT', token: admin,
    corpo: { pagamentosAtivos: true, recebedorNome: '', cidade: 'Montes Claros', pixTipo: 'email', pixChave: 'financeiro@condominio.com.br', taxaCondominial: 500, diaVencimento: 10 },
  });
  assert.equal(semRecebedor.status, 400);

  const diaInvalido = await pedir('/payments/settings', {
    method: 'PUT', token: admin,
    corpo: { pagamentosAtivos: false, diaVencimento: 40 },
  });
  assert.equal(diaInvalido.status, 400);

  const config = await pedir('/payments/settings', {
    method: 'PUT', token: admin,
    corpo: {
      pagamentosAtivos: true,
      recebedorNome: 'Condomínio Jardim das Flores',
      recebedorDocumento: '12.345.678/0001-90',
      pixTipo: 'email',
      pixChave: 'Financeiro@Condominio.com.br',
      cidade: 'Montes Claros',
      taxaCondominial: 500,
      diaVencimento: 10,
      cobrancaReservas: true,
      valores: { 'Salão de Festas': 150, Churrasqueira: 80, Quadra: 60, 'Sala de Reuniões': 40 },
    },
  });
  assert.equal(config.status, 200, JSON.stringify(config.corpo));
  const salva = config.corpo as { pagamentosAtivos: boolean; pixChave: string; taxaCondominial: number; recebedorDocumento: string };
  assert.equal(salva.pagamentosAtivos, true);
  assert.equal(salva.pixChave, 'financeiro@condominio.com.br');
  assert.equal(salva.taxaCondominial, 500);
  assert.equal(salva.recebedorDocumento, '12345678000190');

  const estado = await pedir('/state', { token: admin });
  const auditoria = (estado.corpo as { audit: { acao: string; detalhe?: string }[] }).audit;
  assert.ok(auditoria.some((a) => a.acao === 'Atualizou configuração de pagamentos' && (a.detalhe ?? '').includes('Condomínio Jardim das Flores')));

  // A rota genérica não pode alterar a configuração sem validação.
  const generico = await pedir('/settings/config', { method: 'PATCH', token: admin, corpo: { pagamentosAtivos: false } });
  assert.equal(generico.status, 400);
});

test('geração mensal inclui reservas mensais, ignora à vista e é idempotente', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');
  const porteiro = await login('porteiro@condominio.com.br');

  // Morador cria reserva "mensal"; o servidor força status pendente e pagamento pendente.
  const mensal = await pedir('/reservations', {
    method: 'POST', token: morador,
    corpo: {
      id: 'res-mensal-teste', area: 'Salão de Festas', data: emDias(365), inicio: '18:00', fim: '22:00',
      status: 'confirmada', solicitante: 'Carlos Oliveira', unidade: 'A-203', convidados: 10,
      valor: 150, pagamentoStatus: 'pago', cobrancaModo: 'mensal',
    },
  });
  assert.equal(mensal.status, 201);
  const reservaMensal = mensal.corpo as { status: string; pagamentoStatus: string };
  assert.equal(reservaMensal.status, 'pendente');
  assert.equal(reservaMensal.pagamentoStatus, 'pendente');

  // Reserva à vista de outra unidade, cobrada pelo síndico.
  const avista = await pedir('/reservations', {
    method: 'POST', token: admin,
    corpo: {
      id: 'res-avista-teste', area: 'Churrasqueira', data: emDias(366), inicio: '12:00', fim: '17:00',
      status: 'confirmada', solicitante: 'Ana Paula', unidade: 'B-102', convidados: 8,
      valor: 80, pagamentoStatus: 'pendente', cobrancaModo: 'avista',
    },
  });
  assert.equal(avista.status, 201);

  // Morador não pode cobrar reserva de outra pessoa.
  assert.equal((await pedir('/payments/reservations/res-avista-teste/charge', { method: 'POST', token: morador })).status, 403);

  const cobrancaAvista = await pedir('/payments/reservations/res-avista-teste/charge', { method: 'POST', token: sindico });
  assert.equal(cobrancaAvista.status, 201, JSON.stringify(cobrancaAvista.corpo));
  const chargeAvista = cobrancaAvista.corpo as Cobranca;
  assert.equal(chargeAvista.tipo, 'reserva');
  assert.equal(chargeAvista.unidade, 'B-102');
  assert.equal(chargeAvista.valor, 80);
  assert.equal(chargeAvista.status, 'pendente');
  assert.equal(chargeAvista.reservaId, 'res-avista-teste');

  // Repetir a cobrança da mesma reserva não duplica: devolve a existente.
  const repetida = await pedir('/payments/reservations/res-avista-teste/charge', { method: 'POST', token: sindico });
  assert.equal(repetida.status, 200);
  assert.equal((repetida.corpo as Cobranca & { existente: boolean }).id, chargeAvista.id);
  assert.equal((repetida.corpo as Cobranca & { existente: boolean }).existente, true);

  // Perfis sem permissão não geram cobranças mensais.
  assert.equal((await pedir('/payments/charges/generate', { method: 'POST', token: morador, corpo: { competencia: COMP } })).status, 403);
  assert.equal((await pedir('/payments/charges/generate', { method: 'POST', token: porteiro, corpo: { competencia: COMP } })).status, 403);

  const estado = await pedir('/state', { token: sindico });
  const totalUnidades = (estado.corpo as { units: unknown[] }).units.length;
  assert.equal(totalUnidades, 10);

  const geracao = await pedir('/payments/charges/generate', { method: 'POST', token: sindico, corpo: { competencia: COMP } });
  assert.equal(geracao.status, 201, JSON.stringify(geracao.corpo));
  const resultado = geracao.corpo as { criadas: Cobranca[]; ignoradas: string[]; total: number };
  assert.equal(resultado.criadas.length, totalUnidades);
  assert.equal(resultado.ignoradas.length, 0);
  assert.equal(resultado.total, totalUnidades * 500 + 150);

  const chargeA203 = resultado.criadas.find((c) => c.unidade === 'A-203');
  assert.ok(chargeA203);
  assert.equal(chargeA203.valor, 650);
  assert.equal(chargeA203.tipo, 'taxa');
  assert.equal(chargeA203.vencimento, `${COMP}-10`);
  assert.equal(chargeA203.itens.length, 2);
  assert.ok(chargeA203.itens.some((i) => i.reservaId === 'res-mensal-teste' && i.valor === 150));
  assert.ok(chargeA203.itens.some((i) => i.tipo === 'taxa' && i.valor === 500));
  // Trilha da cobrança: evento inicial com autor e data/hora.
  assert.equal(chargeA203.eventos?.length, 1);
  assert.equal(chargeA203.eventos?.[0].tipo, 'criada');
  assert.equal(chargeA203.eventos?.[0].por, 'Mariana Costa');
  assert.ok(chargeA203.eventos?.[0].em && !Number.isNaN(Date.parse(chargeA203.eventos[0].em)));
  assert.equal(chargeAvista.eventos?.[0].por, 'Mariana Costa');

  // A reserva à vista já vinculada não entra na mensal (sem cobrança duplicada).
  const chargeB102 = resultado.criadas.find((c) => c.unidade === 'B-102');
  assert.ok(chargeB102);
  assert.equal(chargeB102.valor, 500);
  assert.equal(chargeB102.itens.length, 1);
  assert.ok(!chargeB102.itens.some((i) => i.reservaId === 'res-avista-teste'));

  // Reserva mensal ficou vinculada à cobrança gerada.
  const depois = await pedir('/state', { token: sindico });
  const reservas = (depois.corpo as { reservations: { id: string; cobrancaId?: string; pagamentoStatus?: string }[] }).reservations;
  const reservaAtualizada = reservas.find((r) => r.id === 'res-mensal-teste');
  assert.equal(reservaAtualizada?.cobrancaId, chargeA203.id);
  assert.equal(reservaAtualizada?.pagamentoStatus, 'pendente');
  assert.equal(reservas.find((r) => r.id === 'res-avista-teste')?.cobrancaId, chargeAvista.id);

  // Idempotência: gerar de novo a mesma competência não cria nada.
  const repetidaGeracao = await pedir('/payments/charges/generate', { method: 'POST', token: sindico, corpo: { competencia: COMP } });
  assert.equal(repetidaGeracao.status, 201);
  const resultado2 = repetidaGeracao.corpo as { criadas: Cobranca[]; ignoradas: string[] };
  assert.equal(resultado2.criadas.length, 0);
  assert.equal(resultado2.ignoradas.length, totalUnidades);
});

test('morador vê só as cobranças da própria unidade e recebe Pix estático válido', async () => {
  const morador = await login('carlos@email.com');
  const sindico = await login('sindico@condominio.com.br');
  const porteiro = await login('porteiro@condominio.com.br');

  const todas = await pedir('/payments/charges', { token: sindico });
  assert.equal(todas.status, 200);
  const lista = todas.corpo as Cobranca[];
  const chargeA203 = lista.find((c) => c.unidade === 'A-203' && c.competencia === COMP);
  const chargeB102 = lista.find((c) => c.unidade === 'B-102' && c.competencia === COMP && c.tipo === 'taxa');
  assert.ok(chargeA203);
  assert.ok(chargeB102);

  const minhas = await pedir('/payments/charges', { token: morador });
  assert.equal(minhas.status, 200);
  const minhasLista = minhas.corpo as Cobranca[];
  assert.ok(minhasLista.length > 0);
  assert.ok(minhasLista.every((c) => c.unidade === 'A-203'));
  assert.ok(!minhasLista.some((c) => c.unidade === 'B-102'));

  const estadoMorador = await pedir('/state', { token: morador });
  const chargesEstado = (estadoMorador.corpo as { charges: Cobranca[] }).charges;
  assert.ok(chargesEstado.every((c) => c.unidade === 'A-203'));

  assert.equal((await pedir('/payments/charges', { token: porteiro })).status, 403);

  const pix = await pedir(`/payments/charges/${chargeA203.id}/pix`, { token: morador });
  assert.equal(pix.status, 200, JSON.stringify(pix.corpo));
  const dadosPix = pix.corpo as { payload: string; valor: number; recebedor: string; chave: string };
  assert.equal(dadosPix.valor, 650);
  assert.equal(dadosPix.chave, 'financeiro@condominio.com.br');
  assert.ok(dadosPix.payload.startsWith('000201'));
  assert.ok(dadosPix.payload.includes('br.gov.bcb.pix'));
  assert.ok(dadosPix.payload.includes('financeiro@condominio.com.br'));
  assert.ok(dadosPix.payload.includes('5406650.00'));
  assert.ok(dadosPix.payload.includes('5303986'));
  assert.equal(dadosPix.payload.slice(-4), crc16(dadosPix.payload.slice(0, -4)));
  assert.match(dadosPix.payload.slice(-4), /^[0-9A-F]{4}$/);

  // Cobrança de outra unidade: morador não acessa Pix, confirmação ou cancelamento.
  assert.equal((await pedir(`/payments/charges/${chargeB102.id}/pix`, { token: morador })).status, 403);
  assert.equal((await pedir(`/payments/charges/${chargeA203.id}/confirm`, { method: 'POST', token: morador, corpo: {} })).status, 403);
  assert.equal((await pedir(`/payments/charges/${chargeA203.id}/cancel`, { method: 'POST', token: morador })).status, 403);
});

test('síndico confirma pagamento manualmente e a baixa reflete em reservas, totais e auditoria', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');

  const todas = await pedir('/payments/charges', { token: sindico });
  const lista = todas.corpo as Cobranca[];
  const chargeA203 = lista.find((c) => c.unidade === 'A-203' && c.competencia === COMP);
  const chargeAvista = lista.find((c) => c.reservaId === 'res-avista-teste');
  assert.ok(chargeA203);
  assert.ok(chargeAvista);

  const confirmacao = await pedir(`/payments/charges/${chargeA203.id}/confirm`, {
    method: 'POST', token: sindico,
    corpo: { formaPagamento: 'pix', observacao: 'Pix recebido às 10h' },
  });
  assert.equal(confirmacao.status, 200, JSON.stringify(confirmacao.corpo));
  const paga = confirmacao.corpo as Cobranca;
  assert.equal(paga.status, 'pago');
  assert.equal(paga.confirmadoPor, 'Mariana Costa');
  assert.equal(paga.formaPagamento, 'pix');
  assert.equal(paga.observacao, 'Pix recebido às 10h');
  assert.ok(paga.pagoEm && !Number.isNaN(Date.parse(paga.pagoEm)));
  assert.equal(paga.eventos?.length, 2);
  assert.equal(paga.eventos?.[0].tipo, 'criada');
  assert.equal(paga.eventos?.[1].tipo, 'paga');
  assert.equal(paga.eventos?.[1].por, 'Mariana Costa');
  assert.equal(paga.eventos?.[1].em, paga.pagoEm);
  assert.ok((paga.eventos?.[1].descricao ?? '').includes('Pix'));

  // Confirmar de novo não é permitido.
  assert.equal((await pedir(`/payments/charges/${chargeA203.id}/confirm`, { method: 'POST', token: sindico, corpo: {} })).status, 409);

  // Pix de cobrança já paga não é mais gerado.
  assert.equal((await pedir(`/payments/charges/${chargeA203.id}/pix`, { token: morador })).status, 409);

  const estado = await pedir('/state', { token: morador });
  const corpoEstado = estado.corpo as {
    reservations: { id: string; pagamentoStatus?: string }[];
    charges: Cobranca[];
  };
  assert.equal(corpoEstado.reservations.find((r) => r.id === 'res-mensal-teste')?.pagamentoStatus, 'pago');
  assert.equal(corpoEstado.charges.find((c) => c.id === chargeA203.id)?.status, 'pago');

  // Administrador também pode confirmar a baixa manual.
  const confirmacaoAvista = await pedir(`/payments/charges/${chargeAvista.id}/confirm`, { method: 'POST', token: admin, corpo: {} });
  assert.equal(confirmacaoAvista.status, 200);
  assert.equal((confirmacaoAvista.corpo as Cobranca).formaPagamento, 'pix');

  const estadoAdmin = await pedir('/state', { token: admin });
  const corpoAdmin = estadoAdmin.corpo as {
    reservations: { id: string; pagamentoStatus?: string }[];
    audit: { acao: string; usuario: string; detalhe?: string }[];
  };
  assert.equal(corpoAdmin.reservations.find((r) => r.id === 'res-avista-teste')?.pagamentoStatus, 'pago');
  const auditoria = corpoAdmin.audit.find((a) => a.acao === 'Confirmou pagamento' && (a.detalhe ?? '').includes('A-203'));
  assert.ok(auditoria);
  assert.equal(auditoria?.usuario, 'Mariana Costa');
  assert.ok((auditoria?.detalhe ?? '').includes('Pix recebido às 10h'));
  assert.ok(corpoAdmin.audit.some((a) => a.acao === 'Gerou cobranças mensais'));

  // Totais e situação no painel de fiscalização.
  const painel = await pedir('/payments/charges', { token: sindico });
  const listaPainel = painel.corpo as Cobranca[];
  const validas = listaPainel.filter((c) => c.status !== 'cancelado');
  const recebido = validas.filter((c) => c.situacao === 'pago').reduce((soma, c) => soma + c.valor, 0);
  const pendente = validas.filter((c) => c.situacao === 'pendente').reduce((soma, c) => soma + c.valor, 0);
  const vencido = validas.filter((c) => c.situacao === 'vencido').reduce((soma, c) => soma + c.valor, 0);
  assert.equal(recebido, 650 + 80);
  assert.equal(pendente, 0);
  // As 9 mensalidades restantes venceram no dia 10 da competência corrente.
  assert.equal(vencido, 9 * 500);
  assert.equal(listaPainel.find((c) => c.id === chargeA203.id)?.situacao, 'pago');
});

test('cancelamento desvincula a reserva e permite nova cobrança sem duplicar', async () => {
  const sindico = await login('sindico@condominio.com.br');
  const morador = await login('carlos@email.com');

  const reserva = await pedir('/reservations', {
    method: 'POST', token: morador,
    corpo: {
      id: 'res-cancel-teste', area: 'Sala de Reuniões', data: emDias(367), inicio: '10:00', fim: '12:00',
      status: 'pendente', solicitante: 'Carlos Oliveira', unidade: 'A-203', convidados: 6,
      valor: 40, pagamentoStatus: 'pendente', cobrancaModo: 'avista',
    },
  });
  assert.equal(reserva.status, 201);

  const primeira = await pedir('/payments/reservations/res-cancel-teste/charge', { method: 'POST', token: morador });
  assert.equal(primeira.status, 201, JSON.stringify(primeira.corpo));
  const charge1 = primeira.corpo as Cobranca;

  const cancelamento = await pedir(`/payments/charges/${charge1.id}/cancel`, { method: 'POST', token: sindico });
  assert.equal(cancelamento.status, 200);
  const cancelada = cancelamento.corpo as Cobranca;
  assert.equal(cancelada.status, 'cancelado');
  assert.equal(cancelada.canceladoPor, 'Mariana Costa');
  assert.ok(cancelada.canceladoEm && !Number.isNaN(Date.parse(cancelada.canceladoEm)));
  assert.equal(cancelada.eventos?.length, 2);
  assert.equal(cancelada.eventos?.[0].tipo, 'criada');
  assert.equal(cancelada.eventos?.[1].tipo, 'cancelada');
  assert.equal(cancelada.eventos?.[1].por, 'Mariana Costa');
  assert.equal(cancelada.eventos?.[1].em, cancelada.canceladoEm);

  // Cobrança cancelada não pode ser confirmada nem cancelada de novo.
  assert.equal((await pedir(`/payments/charges/${charge1.id}/confirm`, { method: 'POST', token: sindico, corpo: {} })).status, 400);
  assert.equal((await pedir(`/payments/charges/${charge1.id}/cancel`, { method: 'POST', token: sindico })).status, 409);

  const estado = await pedir('/state', { token: morador });
  const reservaAtual = (estado.corpo as { reservations: { id: string; cobrancaId?: string; pagamentoStatus?: string }[] }).reservations.find((r) => r.id === 'res-cancel-teste');
  assert.equal(reservaAtual?.cobrancaId, undefined);
  assert.equal(reservaAtual?.pagamentoStatus, 'pendente');

  const segunda = await pedir('/payments/reservations/res-cancel-teste/charge', { method: 'POST', token: morador });
  assert.equal(segunda.status, 201);
  const charge2 = segunda.corpo as Cobranca;
  assert.notEqual(charge2.id, charge1.id);
  assert.equal(charge2.valor, 40);

  // Cobrança já paga não pode ser cancelada.
  const todas = await pedir('/payments/charges', { token: sindico });
  const paga = (todas.corpo as Cobranca[]).find((c) => c.unidade === 'A-203' && c.competencia === COMP && c.status === 'pago');
  assert.ok(paga);
  assert.equal((await pedir(`/payments/charges/${paga.id}/cancel`, { method: 'POST', token: sindico })).status, 409);
});

test('competência passada fica vencida, taxa por unidade vale e reserva mensal paga não é cobrada de novo', async () => {
  const sindico = await login('sindico@condominio.com.br');
  const admin = await login('admin@condogestor.com.br');

  // Exceção de taxa para a unidade A-101.
  assert.equal((await pedir('/units/un1', { method: 'PATCH', token: sindico, corpo: { taxaCondominial: 600 } })).status, 200);

  // Competência passada: vencimento já passou e a situação derivada é "vencido".
  const passada = await pedir('/payments/charges/generate', { method: 'POST', token: sindico, corpo: { competencia: '2025-01' } });
  assert.equal(passada.status, 201);
  const criadasPassada = (passada.corpo as { criadas: Cobranca[] }).criadas;
  assert.ok(criadasPassada.length > 0);
  assert.ok(criadasPassada.every((c) => c.vencimento === '2025-01-10'));
  assert.equal(criadasPassada.find((c) => c.unidade === 'A-101')?.valor, 600);
  assert.equal(criadasPassada.find((c) => c.unidade === 'A-203')?.valor, 500);

  const painel = await pedir('/payments/charges', { token: sindico });
  const vencidas = (painel.corpo as Cobranca[]).filter((c) => c.competencia === '2025-01');
  assert.ok(vencidas.length > 0);
  assert.ok(vencidas.every((c) => c.situacao === 'vencido'));

  // Próxima competência: a reserva mensal já paga não entra de novo; só a taxa (com exceção da A-101).
  const proxima = proximaCompetencia(COMP);
  const geracao = await pedir('/payments/charges/generate', { method: 'POST', token: sindico, corpo: { competencia: proxima } });
  assert.equal(geracao.status, 201, JSON.stringify(geracao.corpo));
  const criadas = (geracao.corpo as { criadas: Cobranca[] }).criadas;
  const a203 = criadas.find((c) => c.unidade === 'A-203');
  assert.ok(a203);
  assert.equal(a203.valor, 500);
  assert.equal(a203.itens.length, 1);
  assert.ok(!a203.itens.some((i) => i.reservaId === 'res-mensal-teste'));
  assert.equal(criadas.find((c) => c.unidade === 'A-101')?.valor, 600);

  // Confirmação em competência passada continua funcionando.
  const vencidaA203 = vencidas.find((c) => c.unidade === 'A-203');
  assert.ok(vencidaA203);
  assert.equal((await pedir(`/payments/charges/${vencidaA203.id}/confirm`, { method: 'POST', token: admin, corpo: { formaPagamento: 'transferencia' } })).status, 200);
});

test('cobrança mensal com vencimento em fim de semana é prorrogada para segunda-feira', async () => {
  const sindico = await login('sindico@condominio.com.br');
  // 10/09/2023 caiu em um domingo; o vencimento deve ir para 11/09/2023 (segunda-feira).
  const geracao = await pedir('/payments/charges/generate', { method: 'POST', token: sindico, corpo: { competencia: '2023-09' } });
  assert.equal(geracao.status, 201, JSON.stringify(geracao.corpo));
  const criadas = (geracao.corpo as { criadas: Cobranca[] }).criadas;
  assert.equal(criadas.length, 10);
  assert.ok(criadas.every((c) => c.vencimento === '2023-09-11'));
  assert.ok(criadas.every((c) => c.eventos?.[0].tipo === 'criada' && c.eventos?.[0].por === 'Mariana Costa'));
});

test('isolamento entre condomínios nas cobranças e na configuração de pagamentos', async () => {
  const admin = await login('admin@condogestor.com.br');
  const sindico = await login('sindico@condominio.com.br');
  const c2 = { 'x-condo-id': 'c-2' };

  const c1Antes = await pedir('/payments/charges', { token: admin });
  const idsC1 = new Set((c1Antes.corpo as Cobranca[]).map((c) => c.id));
  assert.ok(idsC1.size > 0);

  // c-2 ainda não tem cobranças nem recebimento ativo.
  const chargesC2 = await pedir('/payments/charges', { token: admin, headers: c2 });
  assert.equal(chargesC2.status, 200);
  assert.deepEqual(chargesC2.corpo, []);

  const semConfig = await pedir('/payments/charges/generate', { method: 'POST', token: admin, headers: c2, corpo: { competencia: COMP } });
  assert.equal(semConfig.status, 400);

  const configC2 = await pedir('/payments/settings', {
    method: 'PUT', token: admin, headers: c2,
    corpo: {
      pagamentosAtivos: true, recebedorNome: 'Condomínio Vila Verde', pixTipo: 'cnpj', pixChave: '98.765.432/0001-10',
      cidade: 'Belo Horizonte', taxaCondominial: 300, diaVencimento: 5,
    },
  });
  assert.equal(configC2.status, 200, JSON.stringify(configC2.corpo));

  // Configuração de c-2 não afeta c-1.
  const configC1 = await pedir('/payments/settings', { token: admin });
  assert.equal((configC1.corpo as { recebedorNome: string; taxaCondominial: number }).recebedorNome, 'Condomínio Jardim das Flores');
  assert.equal((configC1.corpo as { taxaCondominial: number }).taxaCondominial, 500);

  const geracaoC2 = await pedir('/payments/charges/generate', { method: 'POST', token: admin, headers: c2, corpo: { competencia: COMP } });
  assert.equal(geracaoC2.status, 201);
  const criadasC2 = (geracaoC2.corpo as { criadas: Cobranca[] }).criadas;
  assert.equal(criadasC2.length, 10);
  assert.ok(criadasC2.every((c) => c.valor === 300));

  // Cobranças de c-2 não aparecem em c-1 e vice-versa.
  const c1Depois = await pedir('/payments/charges', { token: admin });
  const idsC1Depois = new Set((c1Depois.corpo as Cobranca[]).map((c) => c.id));
  assert.deepEqual(idsC1Depois, idsC1);

  const chargesC2Depois = await pedir('/payments/charges', { token: admin, headers: c2 });
  const idsC2 = new Set((chargesC2Depois.corpo as Cobranca[]).map((c) => c.id));
  assert.equal(idsC2.size, 10);
  for (const id of idsC2) assert.ok(!idsC1.has(id));

  // Confirmar cobrança de c-1 usando o contexto de c-2 não encontra o registro.
  const chargeC1 = (c1Antes.corpo as Cobranca[]).find((c) => c.status === 'pendente');
  assert.ok(chargeC1);
  assert.equal((await pedir(`/payments/charges/${chargeC1.id}/confirm`, { method: 'POST', token: admin, headers: c2, corpo: {} })).status, 404);
  assert.equal((await pedir(`/payments/charges/${chargeC1.id}/pix`, { token: admin, headers: c2 })).status, 404);

  // Síndico de c-1 (não admin) não consegue usar o cabeçalho para trocar de condomínio.
  const tentativaSindico = await pedir('/payments/charges', { token: sindico, headers: c2 });
  assert.equal(tentativaSindico.status, 200);
  const listaSindico = tentativaSindico.corpo as Cobranca[];
  assert.ok(listaSindico.some((c) => idsC1.has(c.id)));
  assert.ok(listaSindico.every((c) => !idsC2.has(c.id)));

  // Pix de c-2 usa a chave e o recebedor de c-2.
  const chargeC2 = (chargesC2Depois.corpo as Cobranca[])[0];
  const pixC2 = await pedir(`/payments/charges/${chargeC2.id}/pix`, { token: admin, headers: c2 });
  assert.equal(pixC2.status, 200);
  const dadosC2 = pixC2.corpo as { payload: string; recebedor: string; chave: string };
  assert.equal(dadosC2.recebedor, 'Condomínio Vila Verde');
  assert.equal(dadosC2.chave, '98765432000110');
  assert.ok(dadosC2.payload.includes('98765432000110'));
  assert.ok(dadosC2.payload.includes('5406300.00'));
});
