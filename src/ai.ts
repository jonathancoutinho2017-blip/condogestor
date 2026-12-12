import type { AuditEntry, Expense, Occurrence } from './types';
import { fmtBRL, todayISO } from './utils';

export type Classificacao = {
  categoria: string;
  prioridade: 'baixa' | 'media' | 'alta';
  confianca: number;
  justificativa: string;
};

const REGRAS: { categoria: string; palavras: string[]; prioridade: 'baixa' | 'media' | 'alta' }[] = [
  { categoria: 'Manutenção', palavras: ['vazamento', 'vaza', 'cano', 'tubo', 'hidrául', 'infiltra', 'umidade', 'parede', 'piso', 'azulejo', 'reparo', 'quebrado', 'defeito'], prioridade: 'alta' },
  { categoria: 'Iluminação', palavras: ['lâmpada', 'lampada', 'luz', 'iluminação', 'iluminacao', 'apagou', 'piscando', 'corredor escuro', 'reflector'], prioridade: 'media' },
  { categoria: 'Segurança', palavras: ['incêndio', 'incendio', 'fumo', 'fumaça', 'portão', 'portao', 'fechadura', 'câmera', 'camera', 'alarm', 'arrombo', 'furto', 'invasão'], prioridade: 'alta' },
  { categoria: 'Elevador', palavras: ['elevador', 'cabo', 'motor', 'parou', 'preso no elevador'], prioridade: 'alta' },
  { categoria: 'Limpeza', palavras: ['lixo', 'sujeira', 'limpeza', 'fedor', 'inseto', 'praga', 'ratos'], prioridade: 'media' },
  { categoria: 'Convivência', palavras: ['barulho', 'música', 'musica', 'discussão', 'discussao', 'conflicto', 'conflito', 'vizinho', 'reclamação', 'reclamacao'], prioridade: 'baixa' },
  { categoria: 'Portaria', palavras: ['encomenda', 'visitante', 'convite', 'pacote', 'portaria', 'entrega'], prioridade: 'baixa' },
  { categoria: 'Garagem', palavras: ['garagem', 'vaga', 'placa', 'carro', 'moto', 'veículo', 'veiculo'], prioridade: 'media' },
];

const URGENTES = ['incêndio', 'incendio', 'fumaça', 'fumo', 'emergência', 'emergencia', 'vazamento', 'alagamento', 'curto', 'choque', 'preso', 'invasão', 'furto'];

function normalizar(texto: string) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function classificarOcorrencia(titulo: string, descricao = '', local = ''): Classificacao | null {
  const texto = normalizar(`${titulo} ${descricao} ${local}`);
  if (!texto.trim()) return null;

  let melhor: Classificacao | null = null;
  for (const regra of REGRAS) {
    const encontradas = regra.palavras.filter((p) => texto.includes(normalizar(p)));
    if (!encontradas.length) continue;
    const confianca = Math.min(0.96, 0.55 + encontradas.length * 0.12);
    const candidata: Classificacao = {
      categoria: regra.categoria,
      prioridade: URGENTES.some((u) => texto.includes(normalizar(u))) ? 'alta' : regra.prioridade,
      confianca,
      justificativa: `Identificamos termos como “${encontradas[0]}” no relato.`,
    };
    if (!melhor || candidata.confianca > melhor.confianca) melhor = candidata;
  }

  if (!melhor) {
    return {
      categoria: 'Outros',
      prioridade: 'media',
      confianca: 0.4,
      justificativa: 'Não encontramos padrões claros; revise a categoria manualmente.',
    };
  }
  return melhor;
}

export function resumirFinanceiro(despesas: Expense[], receitas: number, inadimplencia: number) {
  const total = despesas.reduce((s, d) => s + d.valor, 0);
  const pendentes = despesas.filter((d) => d.status === 'pendente');
  const porCategoria = new Map<string, number>();
  for (const d of despesas) porCategoria.set(d.categoria, (porCategoria.get(d.categoria) ?? 0) + d.valor);
  const top = [...porCategoria.entries()].sort((a, b) => b[1] - a[1])[0];
  const saldo = receitas - total;

  return [
    `No período, as receitas estimadas somam ${fmtBRL(receitas)} e as despesas lançadas ${fmtBRL(total)}, resultando em saldo de ${fmtBRL(saldo)}.`,
    pendentes.length ? `Há ${pendentes.length} despesa(s) pendente(s), totalizando ${fmtBRL(pendentes.reduce((s, d) => s + d.valor, 0))}.` : 'Não há despesas pendentes.',
    top ? `A categoria com maior gasto é ${top[0]} (${fmtBRL(top[1])}).` : 'Ainda não há despesas categorizadas.',
    `A inadimplência está em ${inadimplencia.toFixed(1).replace('.', ',')}%.`,
  ].join(' ');
}

export function resumirAuditoria(audit: AuditEntry[]) {
  if (!audit.length) return 'Ainda não há ações registradas na auditoria.';
  const porAcao = new Map<string, number>();
  for (const a of audit) porAcao.set(a.acao, (porAcao.get(a.acao) ?? 0) + 1);
  const top = [...porAcao.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return [
    `Foram registradas ${audit.length} ações no período.`,
    `As mais frequentes foram: ${top.map(([acao, n]) => `${acao} (${n})`).join(', ')}.`,
    `A ação mais recente foi “${audit[0].acao}”, por ${audit[0].usuario}, em ${audit[0].data}.`,
  ].join(' ');
}

export function detectarRecorrencias(ocorrencias: Occurrence[]) {
  const grupos = new Map<string, Occurrence[]>();
  for (const o of ocorrencias) {
    const chave = `${o.categoria}|${o.local.toLowerCase().trim()}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), o]);
  }
  return [...grupos.entries()]
    .filter(([, itens]) => itens.length >= 2)
    .map(([chave, itens]) => {
      const [categoria, local] = chave.split('|');
      const datas = itens.map((i) => i.data).sort();
      return {
        categoria,
        local,
        quantidade: itens.length,
        primeiro: datas[0],
        ultimo: datas[datas.length - 1],
        sugestao: `Analisar manutenção preventiva de ${categoria.toLowerCase()} em ${local}.`,
      };
    })
    .sort((a, b) => b.quantidade - a.quantidade);
}

export const avisoIA = 'Análise local, sem custo e sem envio de dados para serviços externos. As sugestões são auxiliares e devem ser revisadas antes de qualquer decisão.';
