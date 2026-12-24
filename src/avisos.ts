import type { Charge, ChargeAviso, RegrasEncargos } from './types';
import { encargosCobranca, fmtBRL } from './utils';

/** Regras puras dos avisos automáticos de cobrança por push (sem banco). */

export interface RegraAvisos {
  ativos: boolean;
  diasAntecedencia: number;
}

export interface AvisoPlanejado {
  chargeId: string;
  unidade: string;
  tipo: ChargeAviso['tipo'];
  titulo: string;
  mensagem: string;
}

/** Dias entre a data de referência (hoje) e o vencimento: positivo antes, zero no dia, negativo após. */
export function diasAteVencimento(vencimento: string, hoje: string): number {
  const [a1, m1, d1] = hoje.split('-').map(Number);
  const [a2, m2, d2] = vencimento.split('-').map(Number);
  if (!a1 || !m1 || !d1 || !a2 || !m2 || !d2) return 0;
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

function dataBR(iso: string) {
  const [ano, mes, dia] = String(iso ?? '').split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(iso ?? '');
}

const jaAvisado = (c: Charge, tipo: ChargeAviso['tipo']) => (c.avisos ?? []).some((a) => a.tipo === tipo);

/**
 * Monta a régua de avisos para cobranças pendentes: um lembrete único até N dias antes
 * (ou no próprio dia do vencimento) e um aviso único de atraso após o vencimento, com o
 * total atualizado e a composição de multa e juros quando houver.
 */
export function planejarAvisosCobranca(
  cobrancas: Charge[],
  regra: RegraAvisos,
  regrasEncargos: RegrasEncargos | null | undefined,
  hoje: string,
): AvisoPlanejado[] {
  if (!regra.ativos) return [];
  const diasAntecedencia = Math.max(0, Math.min(15, Math.floor(Number(regra.diasAntecedencia) || 0)));
  const avisos: AvisoPlanejado[] = [];
  const ordenadas = [...cobrancas].sort(
    (a, b) => (a.vencimento || '').localeCompare(b.vencimento || '') || (a.unidade || '').localeCompare(b.unidade || ''),
  );
  for (const c of ordenadas) {
    if (c.status !== 'pendente') continue;
    const dias = diasAteVencimento(c.vencimento, hoje);
    if (dias >= 0) {
      if (diasAntecedencia === 0 || dias > diasAntecedencia || jaAvisado(c, 'lembrete')) continue;
      const quando = dias === 0 ? 'vence hoje' : `vence em ${dias} dia(s)`;
      avisos.push({
        chargeId: c.id,
        unidade: c.unidade,
        tipo: 'lembrete',
        titulo: 'Cobrança próxima do vencimento',
        mensagem: `${c.descricao} (${c.unidade}) ${quando}, em ${dataBR(c.vencimento)}. Valor ${fmtBRL(c.valor)}. Pague por Pix na tela Pagamentos.`,
      });
      continue;
    }
    if (jaAvisado(c, 'atraso')) continue;
    const atraso = Math.abs(dias);
    const encargos = encargosCobranca(c, regrasEncargos, hoje);
    const detalheEncargos = encargos.multa + encargos.juros > 0
      ? ` (original ${fmtBRL(c.valor)} + multa ${fmtBRL(encargos.multa)} + juros ${fmtBRL(encargos.juros)})`
      : '';
    avisos.push({
      chargeId: c.id,
      unidade: c.unidade,
      tipo: 'atraso',
      titulo: 'Cobrança em atraso',
      mensagem: `${c.descricao} (${c.unidade}) está em atraso há ${atraso} dia(s). Total atualizado ${fmtBRL(encargos.total)}${detalheEncargos}. Regularize por Pix na tela Pagamentos.`,
    });
  }
  return avisos;
}
