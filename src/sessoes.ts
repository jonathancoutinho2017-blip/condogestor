/** Regras puras de sessões ativas e identificação de dispositivos (compartilhadas entre servidor e testes). */

export const SESSAO_DURACAO_HORAS = 12;
export const SESSAO_DURACAO_MS = SESSAO_DURACAO_HORAS * 60 * 60 * 1000;

export interface SessaoBruta {
  jti: string;
  created: string;
  revoked: number;
  ip?: string | null;
  user_agent?: string | null;
  last_seen?: string | null;
}

export interface SessaoAtiva {
  id: string;
  atual: boolean;
  criadaEm: string;
  ultimoAcessoEm: string;
  expiraEm: string;
  ip: string;
  dispositivo: string;
}

export interface EventoSeguranca {
  id: string;
  acao: string;
  detalhe?: string;
  ip: string;
  em: string;
}

export interface SegurancaConta {
  sessoes: SessaoAtiva[];
  eventos: EventoSeguranca[];
}

/** Traduz o user-agent em um rótulo curto de dispositivo/navegador, sem bibliotecas externas. */
export function dispositivoDoUserAgent(userAgent: string | null | undefined): string {
  const ua = String(userAgent ?? '').trim();
  if (!ua) return 'Dispositivo não identificado';
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua);
  const windows = /Windows/i.test(ua);
  const mac = /Mac OS X|Macintosh/i.test(ua);
  const linux = /Linux/i.test(ua) && !android;

  if (/^(curl|node|undici|python-requests|okhttp|postmanruntime)\b/i.test(ua)) return 'Acesso técnico';

  let navegador = 'Navegador';
  if (/CondoGestor/i.test(ua)) navegador = 'Aplicativo CondoGestor';
  else if (/Edg\//i.test(ua) || /EdgA\//i.test(ua)) navegador = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) navegador = 'Opera';
  else if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) navegador = 'Firefox';
  else if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) navegador = android && /; wv\)/i.test(ua) ? 'Aplicativo' : 'Chrome';
  else if (/Safari\//i.test(ua)) navegador = 'Safari';

  const so = android ? 'Android' : ios ? 'iOS' : windows ? 'Windows' : mac ? 'macOS' : linux ? 'Linux' : '';
  return so ? `${navegador} no ${so}` : navegador;
}

/** Remove o prefixo IPv4 mapeado em IPv6 e devolve um rótulo legível para o endereço. */
export function formatarIp(ip: string | null | undefined): string {
  const valor = String(ip ?? '').trim().replace(/^::ffff:/i, '');
  if (!valor || valor === 'desconhecido') return 'IP não registrado';
  return valor.slice(0, 45);
}

/**
 * Lista apenas as sessões não revogadas e ainda dentro das 12 horas do token,
 * colocando a sessão atual em primeiro lugar e, depois, as mais recentes.
 */
export function sessoesAtivas(linhas: SessaoBruta[], atualJti?: string, agora: Date = new Date()): SessaoAtiva[] {
  const agoraMs = agora.getTime();
  return linhas
    .filter((linha) => Number(linha.revoked) === 0)
    .map((linha) => ({ linha, criadaMs: Date.parse(linha.created) }))
    .filter(({ criadaMs }) => Number.isFinite(criadaMs) && criadaMs + SESSAO_DURACAO_MS > agoraMs)
    .sort((a, b) => {
      if (a.linha.jti === atualJti) return -1;
      if (b.linha.jti === atualJti) return 1;
      return b.criadaMs - a.criadaMs;
    })
    .map(({ linha, criadaMs }) => ({
      id: linha.jti,
      atual: linha.jti === atualJti,
      criadaEm: new Date(criadaMs).toISOString(),
      ultimoAcessoEm: linha.last_seen || linha.created,
      expiraEm: new Date(criadaMs + SESSAO_DURACAO_MS).toISOString(),
      ip: formatarIp(linha.ip),
      dispositivo: dispositivoDoUserAgent(linha.user_agent),
    }));
}
