import { useMemo, useState } from 'react';
import {
  AlertTriangle, BarChart3, CheckCircle2, Clock, Download, FileText, Plus, QrCode,
  Receipt, TrendingDown, TrendingUp, Wallet,
} from 'lucide-react';
import { condo } from '../data';
import { useNav } from '../nav';
import { useApp } from '../store';
import type { Expense } from '../types';
import {
  Badge, BarChart, Button, Card, Empty, Field, Modal, PageHeader, Row, SectionTitle,
  StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import {
  encargosCobranca, fmtBRL, fmtCompetencia, fmtDate, situacaoCobranca, statusTone, todayISO, totalPagoCobranca, uid,
  valorAtualCobranca,
} from '../utils';

const CORES = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316'];

type TabDespesa = 'todas' | 'pagas' | 'pendentes';
const TABS_DESPESA: { id: TabDespesa; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'pagas', label: 'Pagas' },
  { id: 'pendentes', label: 'Pendentes' },
];

export function FinanceiroPage() {
  const { state, session, add, update, log, notify } = useApp();
  const { navigate } = useNav();
  const role = session?.role;
  const canEdit = role === 'sindico' || role === 'admin';
  const isMorador = role === 'morador';

  const [aba, setAba] = useState<TabDespesa>('todas');
  const [categoria, setCategoria] = useState('todas');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    descricao: '',
    categoria: 'Pessoal',
    valor: '',
    data: todayISO(),
    status: 'pendente' as Expense['status'],
  });

  const totalDespesas = useMemo(
    () => state.expenses.reduce((sum, e) => sum + e.valor, 0),
    [state.expenses],
  );
  const config = state.settings.find((s) => s.id === 'config');
  const taxaCondominial = config?.taxaCondominial ?? 0;
  const totalUnidades = state.units.length || condo.unidades;

  // Cobranças confirmadas entram como receita; em aberto/vencidas alimentam inadimplência e saldo.
  const chargesValidas = useMemo(
    () => state.charges.filter((c) => c.status !== 'cancelado'),
    [state.charges],
  );
  const resumo = useMemo(() => {
    let recebido = 0;
    let emAberto = 0;
    let vencido = 0;
    let pagas = 0;
    let abertas = 0;
    let vencidas = 0;
    for (const c of chargesValidas) {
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
      total: chargesValidas.length,
    };
  }, [chargesValidas, config]);

  const unidadesInadimplentes = useMemo(
    () => new Set(chargesValidas.filter((c) => situacaoCobranca(c) === 'vencido').map((c) => c.unidade)).size,
    [chargesValidas],
  );
  const inadimplencia = totalUnidades > 0 ? Math.round((unidadesInadimplentes / totalUnidades) * 1000) / 10 : 0;

  // Para o gestor, receita realizada = cobranças confirmadas. Para o morador, a prestação de contas usa a previsão do condomínio.
  const receitas = isMorador ? totalUnidades * taxaCondominial : resumo.recebido;
  const saldo = receitas - totalDespesas;

  const minhasCobrancas = useMemo(
    () => state.charges
      .filter((c) => c.status !== 'cancelado')
      .sort((a, b) => (b.vencimento || '').localeCompare(a.vencimento || ''))
      .slice(0, 6),
    [state.charges],
  );

  const porCategoria = useMemo(() => {
    const grupos = new Map<string, number>();
    state.expenses.forEach((e) => grupos.set(e.categoria, (grupos.get(e.categoria) ?? 0) + e.valor));
    return Array.from(grupos, ([label, value], i) => ({
      label,
      value: Math.round(value),
      color: CORES[i % CORES.length],
    })).sort((a, b) => b.value - a.value);
  }, [state.expenses]);

  const categorias = useMemo(
    () => Array.from(new Set(state.expenses.map((e) => e.categoria))).sort(),
    [state.expenses],
  );

  const lista = useMemo(() => {
    return state.expenses
      .filter((e) => {
        const matchTab = aba === 'todas' || (aba === 'pagas' ? e.status === 'pago' : e.status === 'pendente');
        const matchCat = categoria === 'todas' || e.categoria === categoria;
        return matchTab && matchCat;
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [state.expenses, aba, categoria]);

  const pendentes = state.expenses.filter((e) => e.status === 'pendente').length;
  const pago = (e: Expense) => {
    update('expenses', e.id, { status: 'pago' });
    log('Marcou despesa como paga', `${e.descricao} · ${fmtBRL(e.valor)}`);
    notify(`Despesa "${e.descricao}" marcada como paga.`);
  };

  const exportarPDF = async () => {
    const { exportarDespesasPDF } = await import('../exports');
    exportarDespesasPDF(state.expenses, { receitas, despesas: totalDespesas, saldo, inadimplencia });
    log('Exportou relatório financeiro em PDF', `${state.expenses.length} lançamentos`);
    notify('Relatório PDF gerado.');
  };

  const exportarExcel = async () => {
    const { exportarDespesasExcel } = await import('../exports');
    exportarDespesasExcel(state.expenses);
    log('Exportou planilha de despesas', `${state.expenses.length} lançamentos`);
    notify('Planilha Excel gerada.');
  };

  const salvar = () => {
    const descricao = form.descricao.trim();
    const valor = Number(form.valor);
    if (!descricao || !form.valor || !Number.isFinite(valor) || valor <= 0) {
      notify('Informe descrição e valor válidos.', 'error');
      return;
    }
    const expense: Expense = {
      id: uid(),
      descricao,
      categoria: form.categoria.trim() || 'Outros',
      valor,
      data: form.data || todayISO(),
      status: form.status,
    };
    add('expenses', expense);
    log('Lançou nova despesa', `${expense.descricao} · ${fmtBRL(expense.valor)}`);
    notify('Despesa lançada com sucesso.');
    setOpen(false);
    setForm({ descricao: '', categoria: 'Pessoal', valor: '', data: todayISO(), status: 'pendente' });
  };

  const pct = (valor: number) => `${valor.toFixed(1).replace('.', ',')}%`;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Gestão financeira"
        title="Financeiro"
        subtitle="Acompanhe receitas recebidas, despesas, inadimplência e saldo do condomínio."
        action={canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Download size={16} />} onClick={exportarPDF}>Relatório PDF</Button>
            <Button variant="secondary" icon={<Download size={16} />} onClick={exportarExcel}>Excel</Button>
            <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Lançar despesa</Button>
          </div>
        ) : undefined}
      />

      {isMorador ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Em aberto" value={fmtBRL(resumo.emAberto)} hint={`${resumo.abertas} cobrança(s) da sua unidade`} icon={<Clock size={18} />} tone="amber" />
          <StatCard label="Pagos" value={fmtBRL(resumo.recebido)} hint={`${resumo.pagas} pagamento(s) confirmado(s)`} icon={<CheckCircle2 size={18} />} tone="green" />
          <StatCard label="Vencidas" value={fmtBRL(resumo.vencido)} hint={`${resumo.vencidas} cobrança(s) em atraso`} icon={<AlertTriangle size={18} />} tone="red" />
          <StatCard label="Despesas do condomínio" value={fmtBRL(totalDespesas)} hint={`${state.expenses.length} lançamentos`} icon={<TrendingDown size={18} />} tone="blue" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Receitas recebidas"
            value={fmtBRL(resumo.recebido)}
            hint={resumo.total ? `${resumo.pagas} de ${resumo.total} cobrança(s) confirmada(s)` : 'Nenhuma cobrança emitida'}
            icon={<TrendingUp size={18} />}
            tone="green"
          />
          <StatCard label="Despesas do mês" value={fmtBRL(totalDespesas)} hint={`${state.expenses.length} lançamentos`} icon={<TrendingDown size={18} />} tone="red" />
          <StatCard
            label="Inadimplência"
            value={pct(inadimplencia)}
            hint={unidadesInadimplentes ? `${unidadesInadimplentes} unidade(s) com cobrança vencida` : 'Nenhuma cobrança vencida'}
            icon={<AlertTriangle size={18} />}
            tone="amber"
          />
          <StatCard label="Saldo confirmado" value={fmtBRL(saldo)} hint="Receitas recebidas menos despesas" icon={<Wallet size={18} />} tone="blue" />
        </div>
      )}

      {isMorador ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <SectionTitle title="Minhas cobranças" action={<Badge tone={resumo.abertas ? 'amber' : 'green'}>{resumo.abertas} em aberto</Badge>} />
            {minhasCobrancas.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs leading-relaxed text-slate-500">
                Nenhuma cobrança emitida para a sua unidade. Quando o síndico gerar a cobrança mensal ou de uma reserva, ela aparece aqui e na tela Pagamentos.
              </div>
            ) : (
              <div className="space-y-3">
                {minhasCobrancas.map((c) => {
                  const situacao = situacaoCobranca(c);
                  const meta: { label: string; tone: Tone } = situacao === 'pago'
                    ? { label: 'Pago', tone: 'green' }
                    : situacao === 'vencido'
                      ? { label: 'Vencido', tone: 'red' }
                      : situacao === 'cancelado'
                        ? { label: 'Cancelado', tone: 'slate' }
                        : { label: 'Pendente', tone: 'amber' };
                  return (
                    <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-brand-600 shadow-sm"><Receipt size={17} /></span>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{c.descricao}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{fmtCompetencia(c.competencia)} · Vencimento: {fmtDate(c.vencimento)}</p>
                          </div>
                        </div>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <span className="text-base font-extrabold text-slate-900">{fmtBRL(valorAtualCobranca(c, config))}</span>
                        <Button size="sm" variant={situacao === 'pago' ? 'secondary' : 'primary'} icon={<QrCode size={14} />} onClick={() => navigate('pagamentos')}>
                          {situacao === 'pago' ? 'Ver detalhes' : 'Pagar com Pix'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              Pagamentos por Pix com baixa manual confirmada pelo síndico. Boleto e baixa automática estão previstos para a Fase 2 (provedor de pagamentos).
            </p>
          </Card>

          <Card className="p-4">
            <SectionTitle title="Prestação de contas resumida" action={<Badge tone="blue">{fmtDate(todayISO())}</Badge>} />
            <div className="grid grid-cols-1 gap-2 text-center sm:grid-cols-3">
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] font-semibold uppercase text-emerald-700">Receitas previstas</p><p className="mt-1 text-sm font-bold text-emerald-800">{fmtBRL(receitas)}</p></div>
              <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] font-semibold uppercase text-rose-700">Despesas</p><p className="mt-1 text-sm font-bold text-rose-800">{fmtBRL(totalDespesas)}</p></div>
              <div className="rounded-xl bg-blue-50 p-3"><p className="text-[10px] font-semibold uppercase text-blue-700">Saldo previsto</p><p className="mt-1 text-sm font-bold text-blue-800">{fmtBRL(saldo)}</p></div>
            </div>
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-slate-600">Despesas por categoria</p>
              <BarChart data={porCategoria} height={130} />
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              Receitas previstas com base em {totalUnidades} unidade(s) × {fmtBRL(taxaCondominial)} de taxa condominial. Valores confirmados ficam na tela Pagamentos.
            </p>
          </Card>
        </div>
      ) : (
        <>
          <Card className="p-4">
            <SectionTitle
              title="Recebimentos de cobranças"
              action={<Button size="sm" variant="secondary" icon={<Receipt size={14} />} onClick={() => navigate('pagamentos')}>Abrir Pagamentos</Button>}
            />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Emitido</p><p className="mt-1 text-sm font-extrabold text-slate-800">{fmtBRL(resumo.emitido)}</p></div>
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Recebido</p><p className="mt-1 text-sm font-extrabold text-emerald-800">{fmtBRL(resumo.recebido)}</p></div>
              <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">Em aberto</p><p className="mt-1 text-sm font-extrabold text-amber-800">{fmtBRL(resumo.emAberto)}</p></div>
              <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">Vencido</p><p className="mt-1 text-sm font-extrabold text-rose-800">{fmtBRL(resumo.vencido)}</p></div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              {resumo.total === 0
                ? 'Nenhuma cobrança emitida ainda. O administrador configura o recebimento em Administração e o síndico gera as cobranças na tela Pagamentos.'
                : `${resumo.total} cobrança(s) emitida(s). Pagamentos confirmados pelo síndico entram como receita e reduzem a inadimplência.`}
            </p>
          </Card>

          <Card className="p-4">
            <SectionTitle title="Despesas por categoria" action={<span className="inline-flex items-center gap-1.5 text-xs text-slate-400"><BarChart3 size={14} /> Total {fmtBRL(totalDespesas)}</span>} />
            <BarChart data={porCategoria} height={160} />
          </Card>

          <div>
            <SectionTitle title={`Lançamentos (${lista.length})`} action={<Badge tone="amber">{pendentes} pendente(s)</Badge>} />
            <Card>
              <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2">
                <Tabs items={TABS_DESPESA} active={aba} onChange={setAba} />
                <select className={inputClass} value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Filtrar por categoria">
                  <option value="todas">Todas as categorias</option>
                  {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {lista.length === 0 ? (
                <Empty icon={<FileText size={22} />} title="Nenhum lançamento encontrado" text="Ajuste os filtros ou lance uma nova despesa." />
              ) : (
                <div className="divide-y divide-slate-100">
                  {lista.map((e) => (
                    <Row
                      key={e.id}
                      icon={e.status === 'pago' ? <CheckCircle2 size={17} /> : <Clock size={17} />}
                      title={e.descricao}
                      subtitle={`${e.categoria} · ${fmtDate(e.data)}`}
                      right={
                        <div className="flex items-center gap-3">
                          <span className="whitespace-nowrap text-sm font-bold text-slate-800">{fmtBRL(e.valor)}</span>
                          <Badge tone={statusTone(e.status)}>{e.status === 'pago' ? 'Pago' : 'Pendente'}</Badge>
                          {canEdit && e.status === 'pendente' && (
                            <Button size="sm" variant="success" onClick={(event) => { event.stopPropagation(); pago(e); }}>Marcar como pago</Button>
                          )}
                        </div>
                      }
                    />
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Lançar despesa"
        subtitle="Registre um gasto e defina sua situação."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={salvar}>Salvar despesa</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Descrição" className="sm:col-span-2"><input className={inputClass} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} placeholder="Ex.: Energia elétrica" /></Field>
          <Field label="Categoria">
            <select className={inputClass} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>
              {['Pessoal', 'Utilidades', 'Serviços', 'Manutenção', 'Seguros', 'Administração', 'Outros'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Valor (R$)"><input className={inputClass} type="number" step="0.01" min="0" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="0,00" /></Field>
          <Field label="Data"><input className={inputClass} type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /></Field>
          <Field label="Situação">
            <select className={inputClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Expense['status'] })}>
              <option value="pendente">Pendente</option>
              <option value="pago">Pago</option>
            </select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}
