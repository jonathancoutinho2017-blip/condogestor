import { useMemo, useState } from 'react';
import {
  AlertTriangle, Ban, CalendarDays, CheckCircle2, Clock, Copy, Download, FileText, History, Info,
  QrCode, Receipt, RefreshCw, ShieldCheck, TrendingUp, Wallet,
} from 'lucide-react';
import { useNav } from '../nav';
import { useApp } from '../store';
import type { Charge, ChargeEvento, ChargePix, EncargosCobranca, GenerateChargesResult } from '../types';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, QRCode, SectionTitle, StatCard,
  Tabs, inputClass, type Tone,
} from '../ui';
import {
  encargosCobranca, fmtBRL, fmtCompetencia, fmtDate, situacaoCobranca, todayISO, totalPagoCobranca,
  type SituacaoCobranca,
} from '../utils';

const FORMA_LABEL: Record<string, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência bancária',
  outro: 'Outro',
};

const SITUACAO_META: Record<SituacaoCobranca, { label: string; tone: Tone }> = {
  pendente: { label: 'Pendente', tone: 'amber' },
  pago: { label: 'Pago', tone: 'green' },
  vencido: { label: 'Vencido', tone: 'red' },
  cancelado: { label: 'Cancelado', tone: 'slate' },
};

type AbaMorador = 'abertas' | 'pagas' | 'todas';
type FiltroStatus = 'todas' | SituacaoCobranca;
type FiltroTipo = 'todos' | Charge['tipo'];

const EVENTO_ESTILO: Record<ChargeEvento['tipo'], { bolinha: string; titulo: string }> = {
  criada: { bolinha: 'bg-sky-500', titulo: 'text-slate-700' },
  paga: { bolinha: 'bg-emerald-500', titulo: 'text-emerald-700' },
  cancelada: { bolinha: 'bg-rose-500', titulo: 'text-rose-700' },
};

const fmtDataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');

/** Trilha da cobrança; cobranças antigas (sem eventos) têm a linha do tempo derivada dos campos. */
function eventosDaCobranca(c: Charge): ChargeEvento[] {
  if (c.eventos?.length) return [...c.eventos].sort((a, b) => (a.em || '').localeCompare(b.em || ''));
  const eventos: ChargeEvento[] = [{ em: c.criadoEm, tipo: 'criada', descricao: 'Cobrança gerada' }];
  if (c.status === 'pago' && c.pagoEm) {
    eventos.push({
      em: c.pagoEm,
      tipo: 'paga',
      descricao: `Pagamento confirmado · ${FORMA_LABEL[c.formaPagamento ?? 'pix'] ?? c.formaPagamento ?? ''}`,
      por: c.confirmadoPor,
    });
  }
  if (c.status === 'cancelado') {
    eventos.push({ em: c.canceladoEm ?? '', tipo: 'cancelada', descricao: 'Cobrança cancelada', por: c.canceladoPor });
  }
  return eventos;
}

export function PagamentosPage() {
  const {
    state, session, generateCharges, confirmCharge, cancelCharge, fetchChargePix, notify,
  } = useApp();
  const { navigate } = useNav();

  const role = session?.role;
  const gestor = role === 'sindico' || role === 'admin';
  const morador = role === 'morador';

  const config = state.settings.find((s) => s.id === 'config');
  const configurado = !!config?.pagamentosAtivos && !!config?.pixChave;
  const taxaCondominial = config?.taxaCondominial ?? 0;

  const [abaMorador, setAbaMorador] = useState<AbaMorador>('abertas');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todas');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todos');
  const [filtroCompetencia, setFiltroCompetencia] = useState('todas');
  const [filtroUnidade, setFiltroUnidade] = useState('todas');

  const [gerarOpen, setGerarOpen] = useState(false);
  const [competencia, setCompetencia] = useState(todayISO().slice(0, 7));
  const [gerando, setGerando] = useState(false);
  const [ultimoResultado, setUltimoResultado] = useState<GenerateChargesResult | null>(null);

  const [pixCharge, setPixCharge] = useState<Charge | null>(null);
  const [pixData, setPixData] = useState<ChargePix | null>(null);
  const [pixLoading, setPixLoading] = useState(false);
  const [pixErro, setPixErro] = useState('');

  const [confirmTarget, setConfirmTarget] = useState<Charge | null>(null);
  const [formaPagamento, setFormaPagamento] = useState('pix');
  const [observacao, setObservacao] = useState('');
  const [aplicarEncargos, setAplicarEncargos] = useState(true);
  const [processando, setProcessando] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Charge | null>(null);
  const [detalheTarget, setDetalheTarget] = useState<Charge | null>(null);

  const charges = state.charges;

  /** Encargos, total e composição exibidos para a cobrança conforme o status. */
  const calcCobranca = (c: Charge): { encargos: EncargosCobranca; total: number; multa: number; juros: number } => {
    const encargos = encargosCobranca(c, config);
    if (c.status === 'pago') {
      return { encargos, total: totalPagoCobranca(c), multa: c.multaAplicada ?? 0, juros: c.jurosAplicados ?? 0 };
    }
    if (c.status === 'cancelado') return { encargos, total: c.valor, multa: 0, juros: 0 };
    return { encargos, total: encargos.total, multa: encargos.multa, juros: encargos.juros };
  };

  const resumo = useMemo(() => {
    let recebido = 0;
    let emAberto = 0;
    let vencido = 0;
    let pagas = 0;
    let abertas = 0;
    let vencidas = 0;
    for (const c of charges) {
      if (c.status === 'cancelado') continue;
      const situacao = situacaoCobranca(c);
      if (situacao === 'pago') {
        recebido += totalPagoCobranca(c);
        pagas += 1;
      } else {
        const valorAtual = encargosCobranca(c, config).total;
        emAberto += valorAtual;
        abertas += 1;
        if (situacao === 'vencido') {
          vencido += valorAtual;
          vencidas += 1;
        }
      }
    }
    return {
      emitido: recebido + emAberto, recebido, emAberto, vencido, pagas, abertas, vencidas,
      total: charges.filter((c) => c.status !== 'cancelado').length,
    };
  }, [charges, config]);

  const competencias = useMemo(
    () => Array.from(new Set(charges.map((c) => c.competencia))).sort().reverse(),
    [charges],
  );
  const unidades = useMemo(
    () => Array.from(new Set(charges.map((c) => c.unidade))).sort(),
    [charges],
  );

  const listaGestor = useMemo(() => {
    return charges
      .filter((c) => {
        const situacao = situacaoCobranca(c);
        if (filtroStatus !== 'todas' && situacao !== filtroStatus) return false;
        if (filtroTipo !== 'todos' && c.tipo !== filtroTipo) return false;
        if (filtroCompetencia !== 'todas' && c.competencia !== filtroCompetencia) return false;
        if (filtroUnidade !== 'todas' && c.unidade !== filtroUnidade) return false;
        return true;
      })
      .sort((a, b) => (b.competencia || '').localeCompare(a.competencia || '') || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  }, [charges, filtroStatus, filtroTipo, filtroCompetencia, filtroUnidade]);

  const listaMorador = useMemo(() => {
    return charges
      .filter((c) => {
        const situacao = situacaoCobranca(c);
        if (abaMorador === 'abertas') return situacao === 'pendente' || situacao === 'vencido';
        if (abaMorador === 'pagas') return situacao === 'pago';
        return true;
      })
      .sort((a, b) => (b.vencimento || '').localeCompare(a.vencimento || '') || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  }, [charges, abaMorador]);

  const abrirGerar = () => {
    setCompetencia(todayISO().slice(0, 7));
    setGerarOpen(true);
  };

  const gerar = async () => {
    if (!competencia) {
      notify('Informe a competência.', 'error');
      return;
    }
    setGerando(true);
    const resultado = await generateCharges(competencia);
    setGerando(false);
    if (resultado) {
      setUltimoResultado(resultado);
      setGerarOpen(false);
    }
  };

  const abrirPix = async (c: Charge) => {
    setPixCharge(c);
    setPixData(null);
    setPixErro('');
    setPixLoading(true);
    const data = await fetchChargePix(c.id);
    setPixLoading(false);
    if (!data) {
      setPixErro('Não foi possível gerar o Pix desta cobrança. Verifique se o recebimento está ativo e se a chave Pix foi cadastrada corretamente.');
      return;
    }
    setPixData(data);
  };

  const fecharPix = () => {
    setPixCharge(null);
    setPixData(null);
    setPixErro('');
    setPixLoading(false);
  };

  const copiarPix = async (payload: string) => {
    try {
      await navigator.clipboard.writeText(payload);
      notify('Código Pix copia e cola copiado.');
    } catch {
      notify('Não foi possível copiar automaticamente. Selecione o código e copie manualmente.', 'error');
    }
  };

  const abrirConfirmar = (c: Charge) => {
    setConfirmTarget(c);
    setFormaPagamento('pix');
    setObservacao('');
    setAplicarEncargos(true);
  };

  const fecharConfirmar = () => {
    setConfirmTarget(null);
    setObservacao('');
    setAplicarEncargos(true);
    setProcessando(false);
  };

  const confirmar = async () => {
    if (!confirmTarget) return;
    setProcessando(true);
    const ok = await confirmCharge(confirmTarget.id, { formaPagamento, observacao: observacao.trim(), aplicarEncargos });
    setProcessando(false);
    if (ok) fecharConfirmar();
  };

  const cancelarCobranca = async () => {
    if (!cancelTarget) return;
    setProcessando(true);
    const ok = await cancelCharge(cancelTarget.id);
    setProcessando(false);
    if (ok) setCancelTarget(null);
  };

  const exportarPDF = async () => {
    const { exportarPagamentosPDF } = await import('../exports');
    exportarPagamentosPDF(listaGestor, resumo, config);
    notify('Relação de pagamentos em PDF gerada.');
  };

  const exportarExcel = async () => {
    const { exportarPagamentosExcel } = await import('../exports');
    exportarPagamentosExcel(listaGestor, config);
    notify('Planilha de pagamentos em Excel gerada.');
  };

  const baixarComprovante = async (c: Charge) => {
    const { exportarComprovantePagamento } = await import('../exports');
    exportarComprovantePagamento(c);
    notify('Comprovante de pagamento em PDF gerado.');
  };

  const cardCobranca = (c: Charge) => {
    const situacao = situacaoCobranca(c);
    const meta = SITUACAO_META[situacao];
    const pendente = c.status === 'pendente';
    const { total, multa, juros, encargos } = calcCobranca(c);
    const temEncargos = multa + juros > 0;
    return (
      <Card key={c.id} className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Receipt size={18} /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-bold text-slate-900">{c.descricao}</p>
                <Badge tone={meta.tone}>{meta.label}</Badge>
                <Badge tone="slate">{c.tipo === 'taxa' ? 'Mensal' : 'Reserva'}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Unidade {c.unidade} · {fmtCompetencia(c.competencia)} · Vencimento {fmtDate(c.vencimento)}
              </p>
              {c.itens.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
                  {c.itens.map((item, i) => (
                    <li key={`${c.id}-${i}`}>• {item.descricao} — {fmtBRL(item.valor)}</li>
                  ))}
                </ul>
              )}
              {c.status === 'pago' && (
                <p className="mt-2 text-[11px] leading-relaxed text-emerald-700">
                  Confirmado por {c.confirmadoPor ?? '—'} em {c.pagoEm ? new Date(c.pagoEm).toLocaleString('pt-BR') : '—'}
                  {' '}· {FORMA_LABEL[c.formaPagamento ?? 'pix'] ?? c.formaPagamento}
                  {c.observacao ? ` · ${c.observacao}` : ''}
                </p>
              )}
              {temEncargos && (
                <p className={`mt-1 text-[11px] leading-relaxed ${c.status === 'pago' ? 'text-slate-500' : 'text-rose-600'}`}>
                  {c.status === 'pago'
                    ? `Original ${fmtBRL(c.valor)} + multa ${fmtBRL(multa)} + juros ${fmtBRL(juros)} = ${fmtBRL(total)}`
                    : `${encargos.diasAtraso} dia(s) em atraso (${encargos.diasCobrados} após carência de ${encargos.carenciaDias} dia(s)) · multa ${fmtBRL(multa)} + juros ${fmtBRL(juros)}`}
                </p>
              )}
              {c.status === 'cancelado' && (
                <p className="mt-2 text-[11px] text-slate-400">
                  Cobrança cancelada{c.canceladoPor ? ` por ${c.canceladoPor}` : ''}{c.canceladoEm ? ` em ${fmtDataHora(c.canceladoEm)}` : ''}.
                  Reservas vinculadas voltam a ficar pendentes.
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <p className="text-lg font-extrabold tracking-tight text-slate-900">{fmtBRL(total)}</p>
            {temEncargos && (
              <p className="text-[10px] text-slate-400">original {fmtBRL(c.valor)} + encargos</p>
            )}
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {pendente && (
                gestor ? (
                  <>
                    <Button size="sm" variant="secondary" icon={<QrCode size={14} />} onClick={() => void abrirPix(c)}>Pix</Button>
                    <Button size="sm" variant="success" icon={<CheckCircle2 size={14} />} onClick={() => abrirConfirmar(c)}>Confirmar</Button>
                    <Button size="sm" variant="ghost" icon={<Ban size={14} />} onClick={() => setCancelTarget(c)}>Cancelar</Button>
                  </>
                ) : (
                  <Button size="sm" icon={<QrCode size={14} />} onClick={() => void abrirPix(c)}>Pagar com Pix</Button>
                )
              )}
              {c.status === 'pago' && (
                <Button size="sm" variant="secondary" icon={<Download size={14} />} onClick={() => void baixarComprovante(c)}>Comprovante</Button>
              )}
              <Button size="sm" variant="ghost" icon={<History size={14} />} onClick={() => setDetalheTarget(c)}>Detalhes</Button>
            </div>
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Pagamentos"
        title={morador ? 'Meus pagamentos' : 'Pagamentos e cobranças'}
        subtitle={morador
          ? 'Cobranças da sua unidade: pague por Pix e acompanhe a confirmação do síndico.'
          : 'Gere cobranças mensais, acompanhe o que foi recebido e confirme os pagamentos por Pix.'}
        action={gestor ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Download size={16} />} onClick={() => void exportarPDF()}>PDF</Button>
            <Button variant="secondary" icon={<Download size={16} />} onClick={() => void exportarExcel()}>Excel</Button>
            <Button icon={<RefreshCw size={16} />} disabled={!configurado} onClick={abrirGerar}>Gerar cobranças</Button>
          </div>
        ) : undefined}
      />

      {!configurado && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">Recebimento de pagamentos ainda não ativado</p>
              <p className="mt-0.5">
                {morador
                  ? 'O administrador precisa cadastrar a conta recebedora e a chave Pix do condomínio. Depois disso o síndico poderá gerar as cobranças.'
                  : role === 'admin'
                    ? 'Cadastre o recebedor, a chave Pix, a taxa condominial e o dia de vencimento para liberar a geração de cobranças e o Pix.'
                    : 'Solicite ao administrador que cadastre a conta recebedora, a chave Pix, a taxa condominial e o dia de vencimento.'}
              </p>
            </div>
          </div>
          {role === 'admin' && (
            <Button size="sm" onClick={() => navigate('condominios')}>Configurar recebimento</Button>
          )}
        </Card>
      )}

      {gestor ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total emitido" value={fmtBRL(resumo.emitido)} hint={`${resumo.total} cobrança(s) válida(s)`} icon={<TrendingUp size={18} />} tone="blue" />
          <StatCard label="Recebido" value={fmtBRL(resumo.recebido)} hint={`${resumo.pagas} pagamento(s) confirmado(s)`} icon={<CheckCircle2 size={18} />} tone="green" />
          <StatCard label="Em aberto" value={fmtBRL(resumo.emAberto)} hint={`${resumo.abertas} cobrança(s) pendente(s)`} icon={<Clock size={18} />} tone="amber" />
          <StatCard label="Vencido" value={fmtBRL(resumo.vencido)} hint={`${resumo.vencidas} cobrança(s) em atraso`} icon={<AlertTriangle size={18} />} tone="red" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Em aberto" value={fmtBRL(resumo.emAberto)} hint={`${resumo.abertas} cobrança(s)`} icon={<Clock size={18} />} tone="amber" />
          <StatCard label="Pago" value={fmtBRL(resumo.recebido)} hint={`${resumo.pagas} pagamento(s) confirmado(s)`} icon={<CheckCircle2 size={18} />} tone="green" />
          <StatCard label="Vencido" value={fmtBRL(resumo.vencido)} hint={`${resumo.vencidas} cobrança(s) em atraso`} icon={<AlertTriangle size={18} />} tone="red" />
          <StatCard label="Total da unidade" value={fmtBRL(resumo.emitido)} hint={`Unidade ${session?.block && session?.unit ? `${session.block}-${session.unit}` : session?.unit ?? '—'}`} icon={<Wallet size={18} />} tone="blue" />
        </div>
      )}

      {ultimoResultado && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-emerald-200 bg-emerald-50 p-4">
          <div className="text-xs leading-relaxed text-emerald-800">
            <p className="font-bold">Competência {fmtCompetencia(ultimoResultado.competencia)} processada</p>
            <p className="mt-0.5">
              {ultimoResultado.criadas.length} cobrança(s) gerada(s) · total {fmtBRL(ultimoResultado.total)} · {ultimoResultado.ignoradas.length} unidade(s) ignorada(s) (já emitida ou sem valor).
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setUltimoResultado(null)}>Fechar aviso</Button>
        </Card>
      )}

      {gestor ? (
        <>
          <Card className="p-4">
            <SectionTitle
              title={`Cobranças (${listaGestor.length})`}
              action={<span className="text-[11px] text-slate-400">Fiscalização · baixa manual pelo síndico/admin</span>}
            />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Situação">
                <select className={inputClass} value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as FiltroStatus)}>
                  <option value="todas">Todas as situações</option>
                  <option value="pendente">Pendentes</option>
                  <option value="vencido">Vencidas</option>
                  <option value="pago">Pagas</option>
                  <option value="cancelado">Canceladas</option>
                </select>
              </Field>
              <Field label="Tipo">
                <select className={inputClass} value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value as FiltroTipo)}>
                  <option value="todos">Taxa mensal e reservas</option>
                  <option value="taxa">Cobrança mensal</option>
                  <option value="reserva">Reserva à vista</option>
                </select>
              </Field>
              <Field label="Competência">
                <select className={inputClass} value={filtroCompetencia} onChange={(e) => setFiltroCompetencia(e.target.value)}>
                  <option value="todas">Todas as competências</option>
                  {competencias.map((comp) => <option key={comp} value={comp}>{fmtCompetencia(comp)}</option>)}
                </select>
              </Field>
              <Field label="Unidade">
                <select className={inputClass} value={filtroUnidade} onChange={(e) => setFiltroUnidade(e.target.value)}>
                  <option value="todas">Todas as unidades</option>
                  {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
            </div>
          </Card>

          {listaGestor.length === 0 ? (
            <Empty
              icon={<FileText size={22} />}
              title={charges.length === 0 ? 'Nenhuma cobrança gerada ainda' : 'Nenhuma cobrança encontrada'}
              text={charges.length === 0
                ? 'Com o recebimento ativo, use “Gerar cobranças” para emitir a taxa condominial e as reservas mensais das unidades.'
                : 'Ajuste os filtros para visualizar outras cobranças.'}
              action={gestor && configurado && charges.length === 0 ? (
                <Button size="sm" icon={<RefreshCw size={15} />} onClick={abrirGerar}>Gerar cobranças do mês</Button>
              ) : undefined}
            />
          ) : (
            <div className="space-y-3">{listaGestor.map(cardCobranca)}</div>
          )}

          <p className="text-[11px] leading-relaxed text-slate-400">
            Fase 1 (sem custo): Pix estático com BR Code gerado no servidor e baixa manual confirmada pelo síndico/administrador.
            Boleto registrado e baixa automática por Pix dinâmico (webhook) dependem da contratação de um provedor de pagamentos (Fase 2).
          </p>
        </>
      ) : (
        <>
          {charges.length > 0 && (
            <Tabs<AbaMorador>
              active={abaMorador}
              onChange={setAbaMorador}
              items={[
                { id: 'abertas', label: 'Em aberto', count: charges.filter((c) => c.status === 'pendente').length },
                { id: 'pagas', label: 'Pagas', count: charges.filter((c) => c.status === 'pago').length },
                { id: 'todas', label: 'Todas', count: charges.length },
              ]}
            />
          )}
          {listaMorador.length === 0 ? (
            <Empty
              icon={<Receipt size={22} />}
              title={charges.length === 0 ? 'Nenhuma cobrança emitida para a sua unidade' : 'Nenhuma cobrança nesta aba'}
              text={charges.length === 0
                ? 'Quando o síndico gerar a cobrança mensal ou a cobrança de uma reserva à vista, ela aparece aqui com o Pix para pagamento.'
                : 'Escolha outra aba para ver suas cobranças.'}
            />
          ) : (
            <div className="space-y-3">{listaMorador.map(cardCobranca)}</div>
          )}
          <div className="flex gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand-500" />
            <span>
              O Pix é gerado com os dados cadastrados pelo condomínio. O pagamento não é identificado automaticamente:
              após pagar, envie o comprovante ao síndico para que ele confirme a baixa. A confirmação fica registrada com data, hora e responsável.
            </span>
          </div>
        </>
      )}

      <Modal
        open={gerarOpen}
        onClose={() => setGerarOpen(false)}
        title="Gerar cobranças mensais"
        subtitle="Emite a taxa condominial e as reservas marcadas para pagar junto com a mensal."
        footer={
          <>
            <Button variant="secondary" onClick={() => setGerarOpen(false)}>Cancelar</Button>
            <Button icon={<RefreshCw size={15} />} disabled={gerando || !competencia || !configurado} onClick={() => void gerar()}>
              {gerando ? 'Gerando...' : 'Gerar cobranças'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Competência" hint="Unidades que já possuem cobrança mensal nesta competência são ignoradas.">
            <input type="month" className={inputClass} value={competencia} onChange={(e) => setCompetencia(e.target.value)} />
          </Field>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            <p><strong>Taxa condominial:</strong> {fmtBRL(taxaCondominial)} por unidade{config?.diaVencimento ? ` · vencimento no dia ${config.diaVencimento} (se cair em sábado ou domingo, vence na segunda-feira seguinte)` : ''}.</p>
            <p className="mt-1">Reservas com opção <strong>“junto com a taxa mensal”</strong> e ainda sem cobrança entram automaticamente na cobrança da unidade, sem duplicar.</p>
            <p className="mt-1">O pagamento é por Pix estático; a baixa é confirmada manualmente por você na lista de cobranças.</p>
          </div>
          {taxaCondominial <= 0 && (
            <p className="text-xs text-amber-700">
              A taxa condominial está zerada: só serão geradas cobranças para unidades com reservas mensais pendentes. Ajuste a taxa em Administração.
            </p>
          )}
        </div>
      </Modal>

      <Modal
        open={!!pixCharge}
        onClose={fecharPix}
        title="Pix da cobrança"
        subtitle={pixCharge ? `${pixCharge.unidade} · ${pixCharge.descricao}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={fecharPix}>Fechar</Button>
            {gestor && pixCharge && pixCharge.status === 'pendente' && (
              <Button
                variant="success"
                icon={<CheckCircle2 size={15} />}
                onClick={() => { const alvo = pixCharge; fecharPix(); if (alvo) abrirConfirmar(alvo); }}
              >
                Confirmar recebimento
              </Button>
            )}
          </>
        }
      >
        {pixLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">Gerando BR Code do Pix...</p>
        ) : pixErro ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{pixErro}</div>
        ) : pixData && (
          <div className="space-y-4">
            <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-3">
              <QRCode value={pixData.payload} size={220} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Recebedor</p>
                <p className="mt-0.5 font-semibold text-slate-800">{pixData.recebedor}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Valor a pagar</p>
                <p className="mt-0.5 font-semibold text-slate-800">{fmtBRL(pixData.valor)}</p>
                {pixData.valorOriginal !== undefined && pixData.valor > pixData.valorOriginal && (
                  <p className="mt-0.5 text-[10px] text-slate-500">Original {fmtBRL(pixData.valorOriginal)}</p>
                )}
              </div>
              <div className="col-span-2 rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Chave Pix ({pixData.pixTipo})</p>
                <p className="mt-0.5 break-all font-semibold text-slate-800">{pixData.chave}</p>
              </div>
            </div>
            {pixData.encargos && pixData.encargos.multa + pixData.encargos.juros > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] leading-relaxed text-rose-800">
                <p className="font-bold">Encargos por atraso</p>
                <p className="mt-0.5">
                  {pixData.encargos.diasAtraso} dia(s) em atraso · {pixData.encargos.diasCobrados} dia(s) cobrados após carência de {pixData.encargos.carenciaDias} dia(s)
                </p>
                <p className="mt-1 flex justify-between"><span>Valor original</span><span>{fmtBRL(pixData.valorOriginal ?? pixData.valor)}</span></p>
                <p className="flex justify-between"><span>Multa ({config?.multaAtrasoPercentual ?? 0}%)</span><span>{fmtBRL(pixData.encargos.multa)}</span></p>
                <p className="flex justify-between"><span>Juros ({config?.jurosAtrasoPercentualMes ?? 0}% a.m.)</span><span>{fmtBRL(pixData.encargos.juros)}</span></p>
                <p className="mt-1 flex justify-between border-t border-rose-200 pt-1 font-bold"><span>Total a pagar</span><span>{fmtBRL(pixData.valor)}</span></p>
              </div>
            )}
            <Field label="Pix copia e cola" hint="Selecione o código ou use o botão para copiar.">
              <textarea
                readOnly
                value={pixData.payload}
                rows={4}
                onFocus={(e) => e.currentTarget.select()}
                className={`${inputClass} break-all font-mono text-[10px] leading-relaxed`}
              />
            </Field>
            <Button variant="secondary" className="w-full" icon={<Copy size={15} />} onClick={() => void copiarPix(pixData.payload)}>
              Copiar código Pix
            </Button>
            <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
              <Info size={14} className="mt-0.5 shrink-0" />
              <span>
                Pix estático (BR Code). O pagamento não é identificado automaticamente: após pagar, {gestor
                  ? 'confira o valor na conta do condomínio e confirme a baixa.'
                  : 'avise o síndico para confirmar a baixa no sistema.'}
              </span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!confirmTarget}
        onClose={fecharConfirmar}
        title="Confirmar recebimento"
        subtitle="Baixa manual da cobrança"
        footer={
          <>
            <Button variant="secondary" onClick={fecharConfirmar}>Cancelar</Button>
            <Button variant="success" icon={<CheckCircle2 size={15} />} disabled={processando} onClick={() => void confirmar()}>
              {processando ? 'Confirmando...' : 'Confirmar pagamento'}
            </Button>
          </>
        }
      >
        {confirmTarget && (() => {
          const encargos = encargosCobranca(confirmTarget, config);
          const temEncargos = encargos.diasCobrados > 0 && encargos.multa + encargos.juros > 0;
          const multaFinal = temEncargos && aplicarEncargos ? encargos.multa : 0;
          const jurosFinal = temEncargos && aplicarEncargos ? encargos.juros : 0;
          const totalFinal = Math.round((Number(confirmTarget.valor) + multaFinal + jurosFinal) * 100) / 100;
          return (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-800">{confirmTarget.unidade} · {confirmTarget.descricao}</p>
                <Badge tone={temEncargos && aplicarEncargos ? 'red' : 'amber'}>{fmtBRL(totalFinal)}</Badge>
              </div>
              <p className="mt-1 text-slate-500">Competência {fmtCompetencia(confirmTarget.competencia)} · vencimento {fmtDate(confirmTarget.vencimento)}</p>
              {temEncargos && (
                <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                  <p className="font-bold">
                    Encargos por atraso · {encargos.diasAtraso} dia(s) em atraso ({encargos.diasCobrados} após carência de {encargos.carenciaDias} dia(s))
                  </p>
                  <p className="mt-1 flex justify-between"><span>Valor original</span><span>{fmtBRL(confirmTarget.valor)}</span></p>
                  <p className="flex justify-between"><span>Multa</span><span>{fmtBRL(multaFinal)}</span></p>
                  <p className="flex justify-between"><span>Juros</span><span>{fmtBRL(jurosFinal)}</span></p>
                  <p className="mt-1 flex justify-between border-t border-rose-200 pt-1 font-bold"><span>Total a receber</span><span>{fmtBRL(totalFinal)}</span></p>
                  <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-rose-900">
                    <input type="checkbox" checked={aplicarEncargos} onChange={(e) => setAplicarEncargos(e.target.checked)} />
                    Aplicar multa e juros neste recebimento
                  </label>
                  {!aplicarEncargos && (
                    <p className="mt-1 text-[10px] text-rose-700">Desmarcado: a baixa registra apenas o valor original, sem multa nem juros.</p>
                  )}
                </div>
              )}
              {confirmTarget.itens.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
                  {confirmTarget.itens.map((item, i) => <li key={`${confirmTarget.id}-${i}`}>• {item.descricao} — {fmtBRL(item.valor)}</li>)}
                </ul>
              )}
            </div>
            <Field label="Forma de pagamento">
              <select className={inputClass} value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
                {Object.entries(FORMA_LABEL).map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
              </select>
            </Field>
            <Field label="Observação (opcional)" hint="Ex.: Pix recebido em 22/12 às 10h; comprovante enviado pelo morador.">
              <input className={inputClass} value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} placeholder="Informações para a trilha da cobrança" />
            </Field>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Confirme apenas depois de verificar o recebimento na conta do condomínio. A ação fica registrada na auditoria com seu nome e data/hora.
            </p>
          </div>
          );
        })()}
      </Modal>

      <Modal
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        title="Cancelar cobrança"
        subtitle="A cobrança deixará de aparecer para o morador."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>Voltar</Button>
            <Button variant="danger" icon={<Ban size={15} />} disabled={processando} onClick={() => void cancelarCobranca()}>
              {processando ? 'Cancelando...' : 'Cancelar cobrança'}
            </Button>
          </>
        }
      >
        {cancelTarget && (
          <div className="space-y-3 text-sm text-slate-600">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <p className="font-bold">{cancelTarget.unidade} · {cancelTarget.descricao}</p>
              <p className="mt-1">{fmtCompetencia(cancelTarget.competencia)} · {fmtBRL(cancelTarget.valor)} · vencimento {fmtDate(cancelTarget.vencimento)}</p>
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              Reservas vinculadas a esta cobrança voltam a ficar pendentes e podem ser incluídas em uma próxima geração.
              Cobranças já pagas não podem ser canceladas.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!detalheTarget}
        onClose={() => setDetalheTarget(null)}
        title="Detalhes da cobrança"
        subtitle={detalheTarget ? `${detalheTarget.unidade} · ${detalheTarget.descricao}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetalheTarget(null)}>Fechar</Button>
            {detalheTarget?.status === 'pago' && (
              <Button variant="secondary" icon={<Download size={15} />} onClick={() => void baixarComprovante(detalheTarget)}>
                Baixar comprovante PDF
              </Button>
            )}
            {detalheTarget?.status === 'pendente' && morador && (
              <Button
                icon={<QrCode size={15} />}
                onClick={() => { const alvo = detalheTarget; setDetalheTarget(null); if (alvo) void abrirPix(alvo); }}
              >
                Pagar com Pix
              </Button>
            )}
            {detalheTarget?.status === 'pendente' && gestor && (
              <>
                <Button
                  variant="secondary"
                  icon={<QrCode size={15} />}
                  onClick={() => { const alvo = detalheTarget; setDetalheTarget(null); if (alvo) void abrirPix(alvo); }}
                >
                  Pix
                </Button>
                <Button
                  variant="success"
                  icon={<CheckCircle2 size={15} />}
                  onClick={() => { const alvo = detalheTarget; setDetalheTarget(null); if (alvo) abrirConfirmar(alvo); }}
                >
                  Confirmar
                </Button>
              </>
            )}
          </>
        }
      >
        {detalheTarget && (() => {
          const situacao = situacaoCobranca(detalheTarget);
          const meta = SITUACAO_META[situacao];
          const eventos = eventosDaCobranca(detalheTarget);
          const detalhe = calcCobranca(detalheTarget);
          const temEncargosDetalhe = detalhe.multa + detalhe.juros > 0;
          return (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <Badge tone="slate">{detalheTarget.tipo === 'taxa' ? 'Mensal' : 'Reserva'}</Badge>
                  </div>
                  <p className="text-lg font-extrabold tracking-tight text-slate-900">{fmtBRL(detalhe.total)}</p>
                </div>
                {temEncargosDetalhe && (
                  <div className="mt-3 rounded-lg border border-rose-100 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                    <p className="font-bold">
                      {detalheTarget.status === 'pago'
                        ? 'Encargos aplicados no pagamento'
                        : `Encargos por atraso · ${detalhe.encargos.diasAtraso} dia(s) em atraso (${detalhe.encargos.diasCobrados} após carência)`}
                    </p>
                    <p className="mt-0.5 flex justify-between"><span>Valor original</span><span>{fmtBRL(detalheTarget.valor)}</span></p>
                    <p className="flex justify-between"><span>Multa</span><span>{fmtBRL(detalhe.multa)}</span></p>
                    <p className="flex justify-between"><span>Juros</span><span>{fmtBRL(detalhe.juros)}</span></p>
                    <p className="mt-1 flex justify-between border-t border-rose-200 pt-1 font-bold">
                      <span>{detalheTarget.status === 'pago' ? 'Total pago' : 'Total atualizado'}</span><span>{fmtBRL(detalhe.total)}</span>
                    </p>
                  </div>
                )}
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-400">Unidade</dt>
                    <dd className="font-semibold text-slate-700">{detalheTarget.unidade}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Competência</dt>
                    <dd className="font-semibold text-slate-700">{fmtCompetencia(detalheTarget.competencia)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Vencimento</dt>
                    <dd className="font-semibold text-slate-700">{fmtDate(detalheTarget.vencimento)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Forma de pagamento</dt>
                    <dd className="font-semibold text-slate-700">
                      {detalheTarget.status === 'cancelado'
                        ? '—'
                        : detalheTarget.formaPagamento
                          ? FORMA_LABEL[detalheTarget.formaPagamento]
                          : 'Pix (a confirmar)'}
                    </dd>
                  </div>
                </dl>
                {detalheTarget.itens.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600">
                    {detalheTarget.itens.map((item, i) => (
                      <li key={`${detalheTarget.id}-det-${i}`} className="flex items-start justify-between gap-3">
                        <span>• {item.descricao}</span>
                        <span className="shrink-0 font-semibold">{fmtBRL(item.valor)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {detalheTarget.observacao && (
                  <p className="mt-3 rounded-lg bg-white px-3 py-2 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-500">Observação:</span> {detalheTarget.observacao}
                  </p>
                )}
                {detalheTarget.avisos && detalheTarget.avisos.length > 0 && (
                  <div className="mt-3 rounded-lg bg-white px-3 py-2 text-[11px] text-slate-600">
                    <p className="font-semibold text-slate-500">Avisos automáticos por push</p>
                    <ul className="mt-1 space-y-0.5">
                      {detalheTarget.avisos.map((aviso, i) => (
                        <li key={`${detalheTarget.id}-aviso-${i}`} className="flex items-start justify-between gap-3">
                          <span>• {aviso.tipo === 'lembrete' ? 'Lembrete de vencimento' : 'Aviso de atraso'} · {fmtDataHora(aviso.em)}</span>
                          <span className="shrink-0 font-semibold">{aviso.destinatarios} destinatário(s)</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div>
                <SectionTitle title="Histórico da cobrança" />
                <ol className="relative ml-1.5 space-y-3 border-l border-slate-200 pl-4">
                  {eventos.map((evento, i) => (
                    <li key={`${detalheTarget.id}-ev-${i}`} className="relative">
                      <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${EVENTO_ESTILO[evento.tipo].bolinha}`} />
                      <p className={`text-xs font-bold ${EVENTO_ESTILO[evento.tipo].titulo}`}>{evento.descricao}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {evento.em ? fmtDataHora(evento.em) : 'Data não registrada'}{evento.por ? ` · por ${evento.por}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>

              <p className="break-all text-[11px] text-slate-400">Identificador: {detalheTarget.id}</p>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
