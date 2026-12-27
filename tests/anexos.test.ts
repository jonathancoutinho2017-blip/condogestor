import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAMANHO_MAX_ANEXO, anexoVisivelPara, extensaoDoArquivo, formatarTamanho, mimePermitidoPara,
  podeEnviarAnexo, tamanhoEmBytes, validarAnexo,
} from '../src/anexos';
import type { ChatMessage, Doc } from '../src/types';

const pdf = (conteudo = '%PDF-1.4 teste') => `data:application/pdf;base64,${Buffer.from(conteudo).toString('base64')}`;

test('anexos: perfis e tipos permitidos por destino', () => {
  assert.equal(podeEnviarAnexo('docs', 'sindico'), true);
  assert.equal(podeEnviarAnexo('docs', 'admin'), true);
  assert.equal(podeEnviarAnexo('docs', 'morador'), false);
  assert.equal(podeEnviarAnexo('docs', 'prestador'), false);
  assert.equal(podeEnviarAnexo('messages', 'morador'), true);
  assert.equal(podeEnviarAnexo('messages', 'porteiro'), true);
  assert.equal(podeEnviarAnexo('messages', 'prestador'), false);
  assert.equal(podeEnviarAnexo('occurrences', 'morador'), true);
  assert.equal(podeEnviarAnexo('occurrences', 'prestador'), false);
  assert.equal(podeEnviarAnexo('maintenances', 'prestador'), true);
  assert.equal(podeEnviarAnexo('maintenances', 'morador'), false);
  assert.equal(podeEnviarAnexo('packages', 'porteiro'), true);
  assert.equal(podeEnviarAnexo('packages', 'morador'), false);
  assert.equal(podeEnviarAnexo('desconhecida', 'admin'), false);
  assert.equal(podeEnviarAnexo('docs', undefined), false);

  assert.equal(mimePermitidoPara('docs', 'application/pdf'), true);
  assert.equal(mimePermitidoPara('docs', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), true);
  assert.equal(mimePermitidoPara('messages', 'text/plain'), true);
  assert.equal(mimePermitidoPara('messages', 'image/jpeg'), true);
  assert.equal(mimePermitidoPara('docs', 'application/x-msdownload'), false);
  assert.equal(mimePermitidoPara('occurrences', 'application/pdf'), false);
  assert.equal(mimePermitidoPara('occurrences', 'image/png'), true);
  assert.equal(mimePermitidoPara('packages', 'image/png'), true);
});

test('anexos: validação de nome, tipo, prefixo base64 e limite de 5 MB', () => {
  assert.equal(validarAnexo('docs', { nome: 'Contrato.pdf', mime: 'application/pdf', dataUrl: pdf() }), null);
  assert.match(validarAnexo('destino-invalido', { nome: 'x.pdf', mime: 'application/pdf', dataUrl: pdf() }) ?? '', /Destino de anexo inválido/);
  assert.match(validarAnexo('docs', { nome: '   ', mime: 'application/pdf', dataUrl: pdf() }) ?? '', /Informe o nome/);
  assert.match(validarAnexo('docs', { nome: `${'a'.repeat(161)}.pdf`, mime: 'application/pdf', dataUrl: pdf() }) ?? '', /muito longo/);
  assert.match(validarAnexo('docs', { nome: 'virus.exe', mime: 'application/x-msdownload', dataUrl: 'data:application/x-msdownload;base64,TVo=' }) ?? '', /Tipo de arquivo não permitido/);
  assert.match(validarAnexo('occurrences', { nome: 'contrato.pdf', mime: 'application/pdf', dataUrl: pdf() }) ?? '', /Anexo inválido\. Envie uma imagem/);
  assert.match(validarAnexo('docs', { nome: 'Contrato.pdf', mime: 'application/pdf', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' }) ?? '', /Conteúdo do anexo inválido/);

  const grande = `data:application/pdf;base64,${'A'.repeat(Math.ceil(((TAMANHO_MAX_ANEXO + 10) * 4) / 3))}`;
  assert.match(validarAnexo('docs', { nome: 'Grande.pdf', mime: 'application/pdf', dataUrl: grande }) ?? '', /Arquivo muito grande\. Limite de 5 MB/);
  assert.equal(tamanhoEmBytes(`data:application/pdf;base64,${'A'.repeat(Math.ceil((TAMANHO_MAX_ANEXO * 4) / 3))}`) <= TAMANHO_MAX_ANEXO, true);
});

test('anexos: tamanho em bytes, formatação e extensão exibida', () => {
  assert.equal(tamanhoEmBytes('sem-virgula'), 0);
  assert.equal(tamanhoEmBytes('data:text/plain;base64,QQ=='), 1);
  assert.equal(tamanhoEmBytes('data:text/plain;base64,QUI='), 2);
  assert.equal(tamanhoEmBytes('data:text/plain;base64,QUJD'), 3);
  assert.equal(tamanhoEmBytes(pdf()), '%PDF-1.4 teste'.length);

  assert.equal(formatarTamanho(0), '0 KB');
  assert.equal(formatarTamanho(-1), '0 KB');
  assert.equal(formatarTamanho(Number.NaN), '0 KB');
  assert.equal(formatarTamanho(512), '512 B');
  assert.equal(formatarTamanho(1024), '1 KB');
  assert.equal(formatarTamanho(240 * 1024), '240 KB');
  assert.equal(formatarTamanho(1.5 * 1024 * 1024), '1,5 MB');

  assert.equal(extensaoDoArquivo('Contrato.pdf', 'application/pdf'), 'PDF');
  assert.equal(extensaoDoArquivo('foto.JPG'), 'JPG');
  assert.equal(extensaoDoArquivo('arquivo', 'application/pdf'), 'PDF');
  assert.equal(extensaoDoArquivo('arquivo', 'image/png'), 'PNG');
  assert.equal(extensaoDoArquivo('dados', 'text/csv'), 'CSV');
  assert.equal(extensaoDoArquivo('notas', 'text/plain'), 'TXT');
  assert.equal(extensaoDoArquivo('arquivo', 'application/octet-stream'), 'ARQ');
  assert.equal(extensaoDoArquivo('sem-extensao'), 'ARQ');
});

test('anexos: visibilidade por documento, participante da mensagem e perfil', () => {
  const docs = [{
    id: 'd-ata', nome: 'Ata', categoria: 'Atas', versao: 'v1', atualizado: '2026-12-27',
    tamanho: '1 KB', acesso: ['sindico', 'admin'], anexoId: 'a-doc',
  }] as Doc[];
  const messages = [{
    id: 'm-1', de: 'Carlos Oliveira', para: 'u-sindico', texto: 'Segue o comprovante',
    data: '2026-12-27', hora: '10:00', lida: false, anexo: 'comprovante.pdf', anexoId: 'a-msg',
  }] as ChatMessage[];

  const sindico = { role: 'sindico' as const, id: 'u-sindico', name: 'Mariana Costa' };
  const admin = { role: 'admin' as const, id: 'u-admin', name: 'Paula Mendes' };
  const carlos = { role: 'morador' as const, id: 'u-morador', name: 'Carlos Oliveira' };
  const juliana = { role: 'morador' as const, id: 'u-inquilino', name: 'Juliana Alves' };
  const porteiro = { role: 'porteiro' as const, id: 'u-porteiro', name: 'José Santos' };
  const prestador = { role: 'prestador' as const, id: 'u-prestador', name: 'Ricardo Lima' };

  const anexoDoc = { id: 'a-doc', entidade: 'docs', registroId: 'd-ata' };
  assert.equal(anexoVisivelPara(sindico, anexoDoc, docs, messages), true);
  assert.equal(anexoVisivelPara(admin, anexoDoc, docs, messages), true);
  assert.equal(anexoVisivelPara(carlos, anexoDoc, docs, messages), false);
  assert.equal(anexoVisivelPara(porteiro, anexoDoc, docs, messages), false);
  assert.equal(anexoVisivelPara(prestador, anexoDoc, docs, messages), false);
  assert.equal(anexoVisivelPara(sindico, { ...anexoDoc, id: 'outro' }, docs, messages), false);
  assert.equal(anexoVisivelPara(sindico, { ...anexoDoc, registroId: 'outro-doc' }, docs, messages), false);
  const semAcesso = [{ ...docs[0], acesso: undefined as unknown as Doc['acesso'] }] as Doc[];
  assert.equal(anexoVisivelPara(sindico, anexoDoc, semAcesso, messages), false);

  const anexoMsg = { id: 'a-msg', entidade: 'messages', registroId: 'm-1' };
  assert.equal(anexoVisivelPara(carlos, anexoMsg, docs, messages), true);
  assert.equal(anexoVisivelPara(sindico, anexoMsg, docs, messages), true);
  assert.equal(anexoVisivelPara(admin, anexoMsg, docs, messages), true);
  assert.equal(anexoVisivelPara(juliana, anexoMsg, docs, messages), false);
  assert.equal(anexoVisivelPara(porteiro, anexoMsg, docs, messages), false);
  assert.equal(anexoVisivelPara(prestador, anexoMsg, docs, messages), false);
  assert.equal(anexoVisivelPara(carlos, { ...anexoMsg, id: 'outra-msg' }, docs, messages), false);

  const anexoPackage = { id: 'a-assinatura', entidade: 'packages', registroId: 'pk1' };
  assert.equal(anexoVisivelPara(porteiro, anexoPackage, docs, messages), true);
  assert.equal(anexoVisivelPara(sindico, anexoPackage, docs, messages), true);
  assert.equal(anexoVisivelPara(admin, anexoPackage, docs, messages), true);
  assert.equal(anexoVisivelPara(carlos, anexoPackage, docs, messages), false);
  assert.equal(anexoVisivelPara(prestador, anexoPackage, docs, messages), false);

  const anexoOcorrencia = { id: 'a-foto', entidade: 'occurrences', registroId: 'oc1' };
  assert.equal(anexoVisivelPara(carlos, anexoOcorrencia, docs, messages), true);
  assert.equal(anexoVisivelPara(porteiro, anexoOcorrencia, docs, messages), true);
  assert.equal(anexoVisivelPara(sindico, anexoOcorrencia, docs, messages), true);
  assert.equal(anexoVisivelPara(prestador, anexoOcorrencia, docs, messages), false);

  const anexoManutencao = { id: 'a-servico', entidade: 'maintenances', registroId: 'mt1' };
  assert.equal(anexoVisivelPara(prestador, anexoManutencao, docs, messages), true);
  assert.equal(anexoVisivelPara(sindico, anexoManutencao, docs, messages), true);
  assert.equal(anexoVisivelPara(admin, anexoManutencao, docs, messages), true);
  assert.equal(anexoVisivelPara(carlos, anexoManutencao, docs, messages), false);
  assert.equal(anexoVisivelPara(porteiro, anexoManutencao, docs, messages), false);

  assert.equal(anexoVisivelPara(admin, { id: 'x', entidade: 'desconhecida' }, docs, messages), false);
});
