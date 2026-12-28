/** Regras puras dos códigos de recuperação de senha (usadas no servidor e na interface). */

export const CODIGOS_RECUPERACAO = 8;
export const CODIGO_RECUPERACAO_TAMANHO = 10;

/** Remove espaços, hífens e pontuação e converte para maiúsculas. */
export const normalizarCodigoRecuperacao = (entrada: string) =>
  entrada.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Formata o código em grupos de 5 caracteres separados por hífen (XXXXX-XXXXX). */
export const formatarCodigoRecuperacao = (codigo: string) => {
  const limpo = normalizarCodigoRecuperacao(codigo);
  return limpo.replace(/(.{5})(?=.)/g, '$1-');
};

/** Um código de recuperação válido tem exatamente 10 caracteres alfanuméricos. */
export const codigoRecuperacaoValido = (codigo: string) =>
  normalizarCodigoRecuperacao(codigo).length === CODIGO_RECUPERACAO_TAMANHO;
