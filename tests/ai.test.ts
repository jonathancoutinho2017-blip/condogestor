import test from 'node:test';
import assert from 'node:assert/strict';
import {
  avisoIA, classificarOcorrencia, detectarRecorrencias, resumirAuditoria, resumirFinanceiro,
} from '../src/ai';
import type { AuditEntry, Expense, Occurrence } from '../src/types';

const despesa = (id: string, categoria: string, valor: number, status: Expense['status']): Expense => ({
  id, descricao: `Despesa ${id}`, categoria, valor, data: '2026-12-01', status,
});

const ocorrencia = (id: string, categoria: string, local: string, data: string): Occurrence => ({
  id, titulo: `Ocorrência ${id}`, descricao: 'Registro de teste', local, categoria,
  status: 'aberta', prioridade: 'media', autor: 'Teste', unidade: 'A-101', data, fotos: 0,
});

const auditoria = (id: string, acao: string, usuario: string, data: string): AuditEntry => ({
  id, acao, usuario, papel: 'sindico', data, hora: '10:00',
});

test('classificação local identifica manutenção urgente', () => {
  const resultado = classificarOcorrencia('Vazamento no corredor', 'Água descendo pela parede', 'Bloco A');
  assert.ok(resultado);
  assert.equal(resultado.categoria, 'Manutenção');
  assert.equal(resultado.prioridade, 'alta');
  assert.ok(resultado.confianca >= 0.55 && resultado.confianca <= 0.96);
  assert.match(resultado.justificativa, /vazamento/i);
});

test('classificação ignora acentos e maiúsculas', () => {
  const resultado = classificarOcorrencia('LÂMPADA QUEIMADA', '', 'Garagem');
  assert.ok(resultado);
  assert.equal(resultado.categoria, 'Iluminação');
});

test('classificação sem padrão retorna Outros e texto vazio retorna null', () => {
  const semPadrao = classificarOcorrencia('Assunto geral', 'Sem detalhes', '');
  assert.ok(semPadrao);
  assert.equal(semPadrao.categoria, 'Outros');
  assert.equal(semPadrao.prioridade, 'media');
  assert.equal(semPadrao.confianca, 0.4);
  assert.equal(classificarOcorrencia('', '', ''), null);
});

test('resumo financeiro soma despesas, pendências e aponta maior categoria', () => {
  const resumo = resumirFinanceiro([
    despesa('d1', 'Manutenção', 1000, 'pago'),
    despesa('d2', 'Limpeza', 500, 'pendente'),
  ], 2000, 3.5);
  assert.match(resumo, /R\$\s?2\.000,00/);
  assert.match(resumo, /R\$\s?1\.500,00/);
  assert.match(resumo, /saldo de R\$\s?500,00/);
  assert.match(resumo, /1 despesa\(s\) pendente\(s\), totalizando R\$\s?500,00/);
  assert.match(resumo, /maior gasto é Manutenção/);
  assert.match(resumo, /3,5%/);
});

test('resumo financeiro sem pendências e sem despesas', () => {
  const resumo = resumirFinanceiro([], 0, 0);
  assert.match(resumo, /Não há despesas pendentes/);
  assert.match(resumo, /Ainda não há despesas categorizadas/);
});

test('resumo de auditoria destaca as ações mais frequentes e a mais recente', () => {
  assert.equal(resumirAuditoria([]), 'Ainda não há ações registradas na auditoria.');
  const resumo = resumirAuditoria([
    auditoria('a1', 'Entrou no sistema', 'Ana', '2026-12-18'),
    auditoria('a2', 'Entrou no sistema', 'Ana', '2026-12-17'),
    auditoria('a3', 'Entrou no sistema', 'Bruno', '2026-12-16'),
    auditoria('a4', 'Criou comunicado', 'Ana', '2026-12-15'),
  ]);
  assert.match(resumo, /4 ações/);
  assert.match(resumo, /Entrou no sistema \(3\)/);
  assert.match(resumo, /mais recente foi “Entrou no sistema”, por Ana, em 2026-12-18/);
});

test('detecção de recorrências agrupa por categoria e local', () => {
  const recorrencias = detectarRecorrencias([
    ocorrencia('o1', 'Manutenção', ' Bloco A ', '2026-12-01'),
    ocorrencia('o2', 'Manutenção', 'bloco a', '2026-12-10'),
    ocorrencia('o3', 'Limpeza', 'Bloco B', '2026-12-05'),
    ocorrencia('o4', 'Limpeza', 'Bloco B', '2026-12-08'),
    ocorrencia('o5', 'Limpeza', 'Bloco B', '2026-12-12'),
    ocorrencia('o6', 'Portaria', 'Hall', '2026-12-09'),
  ]);
  assert.equal(recorrencias.length, 2);
  assert.equal(recorrencias[0].categoria, 'Limpeza');
  assert.equal(recorrencias[0].quantidade, 3);
  assert.equal(recorrencias[1].categoria, 'Manutenção');
  assert.equal(recorrencias[1].local, 'bloco a');
  assert.equal(recorrencias[1].primeiro, '2026-12-01');
  assert.equal(recorrencias[1].ultimo, '2026-12-10');
  assert.match(recorrencias[0].sugestao, /manutenção preventiva de limpeza em bloco b/i);
});

test('aviso da IA local informa que não há envio de dados', () => {
  assert.match(avisoIA, /sem custo/);
  assert.match(avisoIA, /sem envio de dados/);
});
