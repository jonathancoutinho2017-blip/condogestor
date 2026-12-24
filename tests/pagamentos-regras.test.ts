import test from 'node:test';
import assert from 'node:assert/strict';
import { assinaturasDaUnidade, unidadeDoCadastro } from '../src/notificacoes';
import {
  ajustarDiaUtil, encargosCobranca, totalPagoCobranca, valorAtualCobranca, vencimentoDaCompetencia,
} from '../src/utils';

test('avisos de cobrança vão apenas para moradores ativos da unidade', () => {
  const assinaturas = [
    { subscription: 's-carlos', papel: 'morador', unidade: '203', bloco: 'A', ativo: true },
    { subscription: 's-juliana', papel: 'morador', unidade: '203', bloco: 'A', ativo: true },
    { subscription: 's-outra-unidade', papel: 'morador', unidade: '202', bloco: 'A', ativo: true },
    { subscription: 's-inativo', papel: 'morador', unidade: '203', bloco: 'A', ativo: false },
    { subscription: 's-sindico', papel: 'sindico', unidade: '203', bloco: 'A', ativo: true },
    { subscription: 's-sem-bloco', papel: 'morador', unidade: 'A-203', bloco: null, ativo: true },
  ];
  assert.deepEqual(assinaturasDaUnidade(assinaturas, 'A-203'), ['s-carlos', 's-juliana', 's-sem-bloco']);
  assert.deepEqual(assinaturasDaUnidade(assinaturas, 'B-203'), []);
  assert.deepEqual(assinaturasDaUnidade(assinaturas, ''), []);
  assert.equal(unidadeDoCadastro('A', '203'), 'A-203');
  assert.equal(unidadeDoCadastro(undefined, 'A-203'), 'A-203');
});

test('vencimento mensal respeita o último dia do mês e é prorrogado para dia útil', () => {
  assert.equal(ajustarDiaUtil('2026-12-23'), '2026-12-23'); // quarta-feira
  assert.equal(ajustarDiaUtil('2026-12-26'), '2026-12-28'); // sábado para segunda
  assert.equal(ajustarDiaUtil('2026-12-27'), '2026-12-28'); // domingo para segunda
  assert.equal(vencimentoDaCompetencia('2023-09', 10), '2023-09-11'); // 10/09/2023 era domingo
  assert.equal(vencimentoDaCompetencia('2027-01', 10), '2027-01-11'); // 10/01/2027 é domingo
  assert.equal(vencimentoDaCompetencia('2026-12', 10), '2026-12-10'); // quinta-feira
  assert.equal(vencimentoDaCompetencia('2024-02', 31), '2024-02-29'); // limite do mês bissexto
  assert.equal(vencimentoDaCompetencia('2023-02', 31), '2023-02-28'); // limite do mês
  assert.equal(vencimentoDaCompetencia('2025-05', 31), '2025-06-02'); // sábado 31/05 prorrogado para segunda 02/06
});

test('encargos por atraso aplicam multa única e juros simples após a carência', () => {
  const regras = { multaAtrasoPercentual: 2, jurosAtrasoPercentualMes: 1, carenciaAtrasoDias: 5 };
  const cobranca = { valor: 500, vencimento: '2026-12-10', status: 'pendente' };

  // Dentro da carência: em atraso, mas sem cobrança de multa ou juros.
  const carencia = encargosCobranca(cobranca, regras, '2026-12-13');
  assert.equal(carencia.emAtraso, true);
  assert.equal(carencia.diasAtraso, 3);
  assert.equal(carencia.diasCobrados, 0);
  assert.equal(carencia.multa, 0);
  assert.equal(carencia.juros, 0);
  assert.equal(carencia.total, 500);

  // Vencimento no próprio dia: sem atraso nem encargos.
  const emDia = encargosCobranca(cobranca, regras, '2026-12-10');
  assert.equal(emDia.emAtraso, false);
  assert.equal(emDia.diasAtraso, 0);
  assert.equal(emDia.total, 500);

  // 10 dias de atraso com carência de 5: 5 dias cobrados; juros = 500 × 1% × 5/30 = 0,83.
  const atraso = encargosCobranca(cobranca, regras, '2026-12-20');
  assert.equal(atraso.emAtraso, true);
  assert.equal(atraso.diasAtraso, 10);
  assert.equal(atraso.diasCobrados, 5);
  assert.equal(atraso.multa, 10);
  assert.equal(atraso.juros, 0.83);
  assert.equal(atraso.total, 510.83);

  // Sem carência e 45 dias: multa 2% = 13, juros = 650 × 1% × 45/30 = 9,75.
  const semCarencia = encargosCobranca(
    { valor: 650, vencimento: '2026-11-05', status: 'pendente' },
    { multaAtrasoPercentual: 2, jurosAtrasoPercentualMes: 1, carenciaAtrasoDias: 0 },
    '2026-12-20',
  );
  assert.equal(semCarencia.diasAtraso, 45);
  assert.equal(semCarencia.multa, 13);
  assert.equal(semCarencia.juros, 9.75);
  assert.equal(semCarencia.total, 672.75);

  // Sem regras configuradas ou cobrança não pendente: total é o valor original.
  const semRegras = encargosCobranca({ valor: 500, vencimento: '2026-11-05', status: 'pendente' }, null, '2026-12-20');
  assert.equal(semRegras.multa, 0);
  assert.equal(semRegras.juros, 0);
  assert.equal(semRegras.total, 500);
  const paga = encargosCobranca({ valor: 500, vencimento: '2026-11-05', status: 'pago' }, regras, '2026-12-20');
  assert.equal(paga.emAtraso, false);
  assert.equal(paga.total, 500);
  const cancelada = encargosCobranca({ valor: 500, vencimento: '2026-11-05', status: 'cancelado' }, regras, '2026-12-20');
  assert.equal(cancelada.total, 500);
});

test('valor atual da cobrança usa total pago, total em aberto ou original conforme o status', () => {
  const regras = { multaAtrasoPercentual: 2, jurosAtrasoPercentualMes: 1, carenciaAtrasoDias: 0 };
  const base = { valor: 500, vencimento: '2026-11-05' };
  assert.equal(valorAtualCobranca({ ...base, status: 'pendente' }, regras, '2026-12-20'), 517.5);
  assert.equal(valorAtualCobranca({ ...base, status: 'pendente' }, regras, '2026-11-05'), 500);
  assert.equal(valorAtualCobranca({ ...base, status: 'pago', valorPago: 519.5 }, regras, '2026-12-20'), 519.5);
  assert.equal(valorAtualCobranca({ ...base, status: 'pago' }, regras, '2026-12-20'), 500);
  assert.equal(valorAtualCobranca({ ...base, status: 'cancelado', valorPago: 519.5 }, regras, '2026-12-20'), 500);
  assert.equal(totalPagoCobranca({ ...base, status: 'pago', valorPago: 519.5 }), 519.5);
  assert.equal(totalPagoCobranca({ ...base, status: 'pago' }), 500);
  assert.equal(totalPagoCobranca({ ...base, status: 'pendente' }), 0);
});
