/** Seleção de destinatários e planejamento de notificações push (regras puras, testáveis sem banco). */

export interface AssinaturaPush {
  subscription: string;
  /** Identificador do usuário inscrito, usado para não notificar quem praticou a ação. */
  usuarioId?: string | null;
  papel: string;
  unidade?: string | null;
  bloco?: string | null;
  ativo: boolean;
}

export type PublicoNotificacao =
  | { tipo: 'unidade'; unidade: string }
  | { tipo: 'gestores' };

export type EventoNotificacao = 'encomenda' | 'reserva' | 'ocorrencia';

export interface NotificacaoRotina {
  evento: EventoNotificacao;
  publico: PublicoNotificacao;
  titulo: string;
  mensagem: string;
  /** Rota interna do aplicativo (ex.: /encomendas), convertida em hash pelo service worker. */
  url: string;
}

export type DadosNotificacao = Record<string, unknown>;

export interface EntradaPlanejamentoNotificacoes {
  colecao: string;
  acao: 'criar' | 'alterar';
  /** Perfil de quem praticou a ação; define se o aviso vai para a gestão ou para a unidade. */
  atorPapel: string;
  antes?: DadosNotificacao;
  depois?: DadosNotificacao;
}

/** Identificador da unidade do usuário no mesmo formato das cobranças (ex.: A-203). */
export function unidadeDoCadastro(bloco?: string | null, unidade?: string | null): string {
  return bloco && unidade ? `${bloco}-${unidade}` : (unidade ?? '');
}

/** Assinaturas ativas de um público: moradores da unidade ou gestores (síndico e admin). */
export function assinaturasDoPublico(
  assinaturas: AssinaturaPush[],
  publico: PublicoNotificacao,
  excetoUsuarioId?: string,
): string[] {
  const ativas = assinaturas.filter((a) => a.ativo && (!excetoUsuarioId || a.usuarioId !== excetoUsuarioId));
  if (publico.tipo === 'unidade') {
    if (!publico.unidade) return [];
    return ativas
      .filter((a) => a.papel === 'morador' && unidadeDoCadastro(a.bloco, a.unidade) === publico.unidade)
      .map((a) => a.subscription);
  }
  return ativas
    .filter((a) => a.papel === 'sindico' || a.papel === 'admin')
    .map((a) => a.subscription);
}

/** Apenas moradores ativos da unidade informada recebem avisos de cobrança, pagamento e encomendas. */
export function assinaturasDaUnidade(assinaturas: AssinaturaPush[], unidade: string, excetoUsuarioId?: string): string[] {
  return assinaturasDoPublico(assinaturas, { tipo: 'unidade', unidade }, excetoUsuarioId);
}

const texto = (valor: unknown) => (typeof valor === 'string' ? valor.trim() : '');
const limitar = (valor: string, max = 120) => (valor.length > max ? `${valor.slice(0, max - 1)}…` : valor);
const ehGestor = (papel: string) => papel === 'sindico' || papel === 'admin';
const dataBR = (iso: string) => {
  const [ano, mes, dia] = iso.split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
};

/**
 * Planeja notificações push de rotina para encomendas, reservas e ocorrências.
 * Encomendas avisam os moradores da unidade; pedidos e cancelamentos feitos por moradores
 * avisam os gestores; respostas, aprovações e cancelamentos feitos pela gestão avisam a unidade.
 */
export function planejarNotificacoesRotina(entrada: EntradaPlanejamentoNotificacoes): NotificacaoRotina[] {
  const { colecao, acao, atorPapel } = entrada;
  const antes = entrada.antes ?? {};
  const depois = entrada.depois ?? {};

  if (colecao === 'packages') {
    if (acao !== 'criar') return [];
    const unidade = texto(depois.unidade);
    if (!unidade || texto(depois.status) !== 'aguardando' || texto(depois.retiradoEm)) return [];
    const descricao = limitar(texto(depois.descricao) || 'Encomenda');
    return [{
      evento: 'encomenda',
      publico: { tipo: 'unidade', unidade },
      titulo: 'Encomenda aguardando retirada',
      mensagem: `${descricao} chegou para a unidade ${unidade}. Retire na portaria.`,
      url: '/encomendas',
    }];
  }

  if (colecao === 'reservations') {
    const unidade = texto(depois.unidade);
    const area = limitar(texto(depois.area) || 'Área comum', 60);
    const data = texto(depois.data) ? ` em ${dataBR(texto(depois.data))}` : '';
    const statusAntes = texto(antes.status);
    const statusDepois = texto(depois.status);

    if (acao === 'criar') {
      if (statusDepois === 'confirmada' && ehGestor(atorPapel) && unidade) {
        return [{
          evento: 'reserva',
          publico: { tipo: 'unidade', unidade },
          titulo: 'Reserva confirmada',
          mensagem: `${area}${data} foi confirmada para a unidade ${unidade}.`,
          url: '/reservas',
        }];
      }
      if (statusDepois === 'pendente' && atorPapel === 'morador') {
        return [{
          evento: 'reserva',
          publico: { tipo: 'gestores' },
          titulo: 'Nova solicitação de reserva',
          mensagem: `${area}${data} aguarda aprovação${unidade ? ` (${unidade})` : ''}.`,
          url: '/reservas',
        }];
      }
      return [];
    }

    if (statusDepois === statusAntes) return [];
    if (statusDepois === 'confirmada' && unidade) {
      return [{
        evento: 'reserva',
        publico: { tipo: 'unidade', unidade },
        titulo: 'Reserva confirmada',
        mensagem: `${area}${data} foi confirmada.`,
        url: '/reservas',
      }];
    }
    if (statusDepois === 'cancelada') {
      if (ehGestor(atorPapel)) {
        if (!unidade) return [];
        return [{
          evento: 'reserva',
          publico: { tipo: 'unidade', unidade },
          titulo: 'Reserva cancelada',
          mensagem: `${area}${data} foi cancelada.`,
          url: '/reservas',
        }];
      }
      return [{
        evento: 'reserva',
        publico: { tipo: 'gestores' },
        titulo: 'Reserva cancelada pelo morador',
        mensagem: `${area}${data}${unidade ? ` (${unidade})` : ''} foi cancelada.`,
        url: '/reservas',
      }];
    }
    return [];
  }

  if (colecao === 'occurrences') {
    if (acao === 'criar') {
      const titulo = limitar(texto(depois.titulo) || 'Nova ocorrência', 80);
      const detalhe = [texto(depois.local), texto(depois.categoria)].filter(Boolean).join(' · ');
      return [{
        evento: 'ocorrencia',
        publico: { tipo: 'gestores' },
        titulo: 'Nova ocorrência registrada',
        mensagem: detalhe ? `${titulo} — ${limitar(detalhe, 90)}` : titulo,
        url: '/ocorrencias',
      }];
    }

    const unidade = texto(depois.unidade);
    if (!unidade) return [];
    const titulo = limitar(texto(depois.titulo) || 'Ocorrência', 80);
    const statusAntes = texto(antes.status);
    const statusDepois = texto(depois.status);
    const respostaAntes = texto(antes.resposta);
    const respostaDepois = texto(depois.resposta);
    const statusMudou = statusDepois !== statusAntes;
    const respostaMudou = respostaDepois !== respostaAntes;
    if (!statusMudou && !respostaMudou) return [];

    let tituloNotificacao = 'Ocorrência atualizada';
    let mensagem = `"${titulo}" foi atualizada.`;
    if (statusMudou) {
      if (statusDepois === 'resolvida') {
        tituloNotificacao = 'Ocorrência resolvida';
        mensagem = `"${titulo}" foi marcada como resolvida.`;
      } else if (statusDepois === 'em_andamento') {
        tituloNotificacao = 'Ocorrência em andamento';
        mensagem = `"${titulo}" está em atendimento.`;
      } else if (statusDepois === 'aberta') {
        tituloNotificacao = 'Ocorrência reaberta';
        mensagem = `"${titulo}" foi reaberta.`;
      }
    } else if (respostaMudou) {
      mensagem = respostaDepois
        ? `"${titulo}": ${limitar(respostaDepois, 110)}`
        : `"${titulo}" recebeu uma atualização.`;
    }
    return [{
      evento: 'ocorrencia',
      publico: { tipo: 'unidade', unidade },
      titulo: tituloNotificacao,
      mensagem,
      url: '/ocorrencias',
    }];
  }

  return [];
}
