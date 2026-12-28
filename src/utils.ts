export const uid = () => Math.random().toString(36).slice(2, 10);

export const todayISO = () => new Date().toISOString().slice(0, 10);
export const nowTime = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const fmtBRL = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });

export const fmtDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
};

export const fmtShort = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
};

/** Data e hora completas no fuso local (ex.: 28/12/2026, 14:05); devolve traço para valores inválidos. */
export const fmtDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const randomToken = () =>
  Array.from({ length: 16 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

export const statusTone = (s: string) =>
  /conclu|resolv|retirado|confirmad|pago|ativo|aprovad/i.test(s)
    ? 'green'
    : /cancel|urgente|alta|encerrad|inadimpl|pendente|vencid/i.test(s)
      ? 'red'
      : /andamento|aguard|aberto|aberta/i.test(s)
        ? 'amber'
        : 'slate';

export type SituacaoCobranca = 'pendente' | 'pago' | 'vencido' | 'cancelado';

/** Situação efetiva da cobrança: pendente com vencimento passado é exibida como vencida. */
export const situacaoCobranca = (c: { status: string; vencimento: string }): SituacaoCobranca => {
  if (c.status === 'pago') return 'pago';
  if (c.status === 'cancelado') return 'cancelado';
  return c.vencimento < todayISO() ? 'vencido' : 'pendente';
};

export const fmtCompetencia = (competencia: string) => {
  const [ano, mes] = competencia.split('-').map(Number);
  if (!ano || !mes) return competencia;
  const texto = new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

import type { EncargosCobranca, RegrasEncargos } from './types';

/** Sábado ou domingo é prorrogado para a segunda-feira seguinte (datas ISO AAAA-MM-DD). */
export const ajustarDiaUtil = (iso: string) => {
  const [ano, mes, dia] = iso.split('-').map(Number);
  if (!ano || !mes || !dia) return iso;
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  const semana = data.getUTCDay();
  if (semana === 6) data.setUTCDate(data.getUTCDate() + 2);
  else if (semana === 0) data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
};

/** Vencimento da competência (AAAA-MM) no dia configurado, limitado ao último dia do mês e ajustado para dia útil. */
export const vencimentoDaCompetencia = (competencia: string, dia: number) => {
  const [ano, mes] = competencia.split('-').map(Number);
  if (!ano || !mes) return `${competencia}-01`;
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const vencimento = Math.min(Math.max(1, Math.floor(dia) || 10), ultimoDia);
  return ajustarDiaUtil(`${competencia}-${String(vencimento).padStart(2, '0')}`);
};

const arredondarCentavos = (valor: number) => Math.round(valor * 100) / 100;

const diasEntreISO = (de: string, ate: string) => {
  const [a1, m1, d1] = de.split('-').map(Number);
  const [a2, m2, d2] = ate.split('-').map(Number);
  if (!a1 || !m1 || !d1 || !a2 || !m2 || !d2) return 0;
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
};

/**
 * Encargos de uma cobrança pendente vencida: multa única sobre o valor original e juros simples ao dia
 * (percentual mensal dividido por 30), aplicados somente após a carência configurada.
 */
export const encargosCobranca = (
  cobranca: { valor: number; vencimento: string; status: string },
  regras?: RegrasEncargos | null,
  hoje = todayISO(),
): EncargosCobranca => {
  const valor = Math.max(0, Number(cobranca.valor) || 0);
  const diasAtraso = cobranca.status === 'pendente' ? Math.max(0, diasEntreISO(cobranca.vencimento, hoje)) : 0;
  const carenciaDias = Math.max(0, Math.floor(Number(regras?.carenciaAtrasoDias) || 0));
  const diasCobrados = Math.max(0, diasAtraso - carenciaDias);
  const multaPct = Math.max(0, Number(regras?.multaAtrasoPercentual) || 0);
  const jurosPct = Math.max(0, Number(regras?.jurosAtrasoPercentualMes) || 0);
  const multa = diasCobrados > 0 ? arredondarCentavos(valor * (multaPct / 100)) : 0;
  const juros = diasCobrados > 0 ? arredondarCentavos(valor * (jurosPct / 100) * (diasCobrados / 30)) : 0;
  return {
    emAtraso: diasAtraso > 0,
    diasAtraso,
    diasCobrados,
    carenciaDias,
    multa,
    juros,
    total: arredondarCentavos(valor + multa + juros),
  };
};

/** Total efetivamente recebido de uma cobrança paga (inclui encargos quando aplicados). */
export const totalPagoCobranca = (c: { valor: number; status: string; valorPago?: number }) =>
  c.status === 'pago' ? arredondarCentavos(Math.max(0, Number(c.valorPago ?? c.valor) || 0)) : 0;

/** Valor em aberto de uma cobrança pendente, já com multa e juros calculados para a data de referência. */
export const totalEmAbertoCobranca = (
  c: { valor: number; vencimento: string; status: string },
  regras?: RegrasEncargos | null,
  hoje = todayISO(),
) => (c.status === 'pendente' ? encargosCobranca(c, regras, hoje).total : 0);

/** Valor a exibir para a cobrança: total pago, valor em aberto atualizado ou valor original (canceladas). */
export const valorAtualCobranca = (
  c: { valor: number; vencimento: string; status: string; valorPago?: number },
  regras?: RegrasEncargos | null,
  hoje = todayISO(),
) => {
  if (c.status === 'pago') return totalPagoCobranca(c);
  if (c.status === 'cancelado') return arredondarCentavos(Math.max(0, Number(c.valor) || 0));
  return encargosCobranca(c, regras, hoje).total;
};
