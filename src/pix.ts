export interface PixPayloadInput {
  chave: string;
  nome: string;
  cidade: string;
  valor: number;
  txid: string;
}

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** CRC16/CCITT-FALSE, usado no BR Code do Pix. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i += 1) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Remove acentos e caracteres especiais, respeitando o limite do BR Code. */
export function normalizarTextoPix(texto: string, limite: number): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, limite);
}

export function gerarPixPayload({ chave, nome, cidade, valor, txid }: PixPayloadInput): string {
  const chaveLimpa = chave.trim();
  if (!chaveLimpa) throw new Error('Cadastre a chave Pix do condomínio antes de gerar a cobrança.');
  if (!Number.isFinite(valor) || valor <= 0) throw new Error('Valor da cobrança inválido.');

  const nomeRecebedor = normalizarTextoPix(nome || 'CONDOMINIO', 25) || 'CONDOMINIO';
  const cidadeRecebedor = normalizarTextoPix(cidade || 'CIDADE', 15) || 'CIDADE';
  const identificador = txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chaveLimpa);
  const adicional = campo('05', identificador);

  const semCrc = [
    campo('00', '01'),
    campo('01', '12'),
    campo('26', conta),
    campo('52', '0000'),
    campo('53', '986'),
    campo('54', valor.toFixed(2)),
    campo('58', 'BR'),
    campo('59', nomeRecebedor),
    campo('60', cidadeRecebedor),
    campo('62', adicional),
    '6304',
  ].join('');

  return semCrc + crc16(semCrc);
}
