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
