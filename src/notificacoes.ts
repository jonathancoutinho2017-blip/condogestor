/** Seleção de destinatários de notificações push (regras puras, testáveis sem banco). */

export interface AssinaturaMorador {
  subscription: string;
  papel: string;
  unidade?: string | null;
  bloco?: string | null;
  ativo: boolean;
}

/** Identificador da unidade do usuário no mesmo formato das cobranças (ex.: A-203). */
export function unidadeDoCadastro(bloco?: string | null, unidade?: string | null): string {
  return bloco && unidade ? `${bloco}-${unidade}` : (unidade ?? '');
}

/** Apenas moradores ativos da unidade informada recebem avisos de cobrança e pagamento. */
export function assinaturasDaUnidade(assinaturas: AssinaturaMorador[], unidade: string): string[] {
  if (!unidade) return [];
  return assinaturas
    .filter((a) => a.ativo && a.papel === 'morador' && unidadeDoCadastro(a.bloco, a.unidade) === unidade)
    .map((a) => a.subscription);
}
