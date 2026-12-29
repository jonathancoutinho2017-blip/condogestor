/**
 * ID do morador para retirada de encomendas na portaria.
 * Código curto, aleatório e sem dados pessoais (8 símbolos de um alfabeto sem caracteres ambíguos).
 * O QR Code carrega o prefixo de versão + o código; a portaria aceita o QR completo ou o código digitado.
 */
export const PREFIXO_QR_MORADOR = 'CONDOGESTOR:MORADOR:V1:';
export const ALFABETO_ID_MORADOR = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TAMANHO_CODIGO_MORADOR = 8;

/** Formata 8 símbolos como XXXX-XXXX (entrada já sem separadores). */
export function formatarCodigoMorador(bruto: string): string {
  const limpo = bruto.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return limpo.length === TAMANHO_CODIGO_MORADOR ? `${limpo.slice(0, 4)}-${limpo.slice(4)}` : limpo;
}

/** Conteúdo gravado no QR Code pessoal do morador. */
export function payloadQrMorador(codigo: string): string {
  return `${PREFIXO_QR_MORADOR}${formatarCodigoMorador(codigo)}`;
}

/** Aceita o código digitado (com ou sem hífen/espaços, maiúsculas ou minúsculas) ou o conteúdo do QR Code. */
export function normalizarCodigoMorador(entrada: unknown): string {
  if (typeof entrada !== 'string') return '';
  let texto = entrada.trim().toUpperCase().replace(/\s+/g, '');
  if (texto.startsWith(PREFIXO_QR_MORADOR)) texto = texto.slice(PREFIXO_QR_MORADOR.length);
  const limpo = texto.replace(/[^A-Z0-9]/g, '');
  if (limpo.length !== TAMANHO_CODIGO_MORADOR) return '';
  for (const caractere of limpo) {
    if (!ALFABETO_ID_MORADOR.includes(caractere)) return '';
  }
  return `${limpo.slice(0, 4)}-${limpo.slice(4)}`;
}
