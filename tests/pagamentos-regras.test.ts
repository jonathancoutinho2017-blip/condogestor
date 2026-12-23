import test from 'node:test';
import assert from 'node:assert/strict';
import { assinaturasDaUnidade, unidadeDoCadastro } from '../src/notificacoes';
import { ajustarDiaUtil, vencimentoDaCompetencia } from '../src/utils';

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
