import type { ChatMessage, Doc, Role } from './types';

/** Limite de tamanho do arquivo original (antes da codificação em base64). */
export const TAMANHO_MAX_ANEXO = 5 * 1024 * 1024;

/** Perfis que podem enviar anexos para cada destino. */
export const PERMISSOES_ANEXO: Record<string, Role[]> = {
  docs: ['sindico', 'admin'],
  messages: ['sindico', 'morador', 'porteiro', 'admin'],
  occurrences: ['sindico', 'morador', 'porteiro', 'admin'],
  maintenances: ['prestador', 'sindico', 'admin'],
  packages: ['porteiro', 'sindico', 'admin'],
};

const MIMES_DOCUMENTO = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

const ENTIDADES_COM_DOCUMENTOS = ['docs', 'messages'];

export function podeEnviarAnexo(entidade: string, role: Role | undefined): boolean {
  if (!role) return false;
  return PERMISSOES_ANEXO[entidade]?.includes(role) ?? false;
}

export function mimePermitidoPara(entidade: string, mime: string): boolean {
  if (!entidade || !mime) return false;
  if (mime.startsWith('image/')) return true;
  if (!ENTIDADES_COM_DOCUMENTOS.includes(entidade)) return false;
  return MIMES_DOCUMENTO.includes(mime);
}

/** Tamanho aproximado do arquivo binário a partir de um data URL base64. */
export function tamanhoEmBytes(dataUrl: string): number {
  const inicio = dataUrl.indexOf(',');
  if (inicio < 0) return 0;
  const base64 = dataUrl.slice(inicio + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function formatarTamanho(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

export function extensaoDoArquivo(nome: string, mime?: string): string {
  const encontrada = /\.([a-z0-9]{1,6})$/i.exec(nome.trim());
  if (encontrada) return encontrada[1].toUpperCase();
  if (!mime) return 'ARQ';
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'text/csv') return 'CSV';
  if (mime.startsWith('image/')) return mime.slice(6).split('+')[0].toUpperCase();
  if (mime.startsWith('text/')) return 'TXT';
  return 'ARQ';
}

/** Valida destino, nome, tipo, prefixo do data URL e tamanho. Retorna a mensagem de erro ou null. */
export function validarAnexo(
  entidade: string,
  anexo: { nome?: unknown; mime?: unknown; dataUrl?: unknown },
): string | null {
  if (!PERMISSOES_ANEXO[entidade]) return 'Destino de anexo inválido.';
  const nome = typeof anexo.nome === 'string' ? anexo.nome.trim() : '';
  if (!nome) return 'Informe o nome do arquivo.';
  if (nome.length > 160) return 'Nome do arquivo muito longo (máximo 160 caracteres).';
  if (typeof anexo.mime !== 'string' || !mimePermitidoPara(entidade, anexo.mime)) {
    return ENTIDADES_COM_DOCUMENTOS.includes(entidade)
      ? 'Tipo de arquivo não permitido. Envie PDF, imagem, texto ou documento do Office (até 5 MB).'
      : 'Anexo inválido. Envie uma imagem.';
  }
  if (typeof anexo.dataUrl !== 'string' || !anexo.dataUrl.startsWith(`data:${anexo.mime};base64,`)) {
    return 'Conteúdo do anexo inválido.';
  }
  if (tamanhoEmBytes(anexo.dataUrl) > TAMANHO_MAX_ANEXO) {
    return 'Arquivo muito grande. Limite de 5 MB.';
  }
  return null;
}

export interface UsuarioAnexo {
  role: Role;
  id: string;
  name: string;
}

/**
 * Decide se o usuário pode receber o anexo no estado do condomínio.
 * Documentos seguem os perfis autorizados; mensagens, remetente/destinatário/admin;
 * assinaturas de encomendas ficam com portaria e gestão; fotos de manutenção com prestador e gestão.
 */
export function anexoVisivelPara(
  usuario: UsuarioAnexo,
  anexo: { id: string; entidade: string; registroId?: string },
  docs: Doc[],
  messages: ChatMessage[],
): boolean {
  if (anexo.entidade === 'docs') {
    const doc = docs.find((d) => d.anexoId === anexo.id && (!anexo.registroId || d.id === anexo.registroId));
    return !!doc && Array.isArray(doc.acesso) && doc.acesso.includes(usuario.role);
  }
  if (anexo.entidade === 'messages') {
    const msg = messages.find((m) => m.anexoId === anexo.id && (!anexo.registroId || m.id === anexo.registroId));
    if (!msg) return false;
    return usuario.role === 'admin' || msg.de === usuario.name || msg.para === usuario.id;
  }
  return PERMISSOES_ANEXO[anexo.entidade]?.includes(usuario.role) ?? false;
}
