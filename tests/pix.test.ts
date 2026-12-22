import test from 'node:test';
import assert from 'node:assert/strict';
import { crc16, gerarPixPayload, normalizarTextoPix } from '../src/pix';

test('CRC16/CCITT-FALSE confere com o vetor de teste', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('BR Code do Pix contém chave, valor e CRC válido', () => {
  const payload = gerarPixPayload({
    chave: 'condominio@email.com',
    nome: 'Condomínio Jardim das Flores',
    cidade: 'Montes Claros',
    valor: 123.45,
    txid: 'cob-2026-12-0001',
  });
  assert.ok(payload.startsWith('000201'));
  assert.match(payload, /br\.gov\.bcb\.pix/);
  assert.match(payload, /5303986/);
  assert.match(payload, /5406123\.45/);
  assert.match(payload, /59\d{2}CONDOMINIO JARDIM/);
  assert.match(payload, /60\d{2}MONTES CLAROS/);
  assert.match(payload, /05\d{2}cob2026120001/);
  assert.equal(payload.slice(-4), crc16(payload.slice(0, -4)));
  assert.match(payload.slice(-4), /^[0-9A-F]{4}$/);
});

test('normalização do Pix remove acentos e limita o tamanho', () => {
  assert.equal(normalizarTextoPix('  Condomínio São José  ', 25), 'CONDOMINIO SAO JOSE');
  assert.equal(normalizarTextoPix('Montes Claros', 15), 'MONTES CLAROS');
  assert.equal(normalizarTextoPix('Montes Claros - MG', 15), 'MONTES CLAROS M');
  assert.equal(normalizarTextoPix('çãéíõú', 25), 'CAEIOU');
});

test('Pix exige chave e valor positivos', () => {
  assert.throws(() => gerarPixPayload({ chave: '  ', nome: 'X', cidade: 'Y', valor: 10, txid: 'a' }), /chave Pix/i);
  assert.throws(() => gerarPixPayload({ chave: 'a', nome: 'X', cidade: 'Y', valor: 0, txid: 'a' }), /Valor/i);
});
