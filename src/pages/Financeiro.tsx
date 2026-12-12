import { useMemo, useState } from 'react';
import {
  AlertTriangle, BarChart3, CheckCircle2, Clock, Download, FileText, Plus,
  Receipt, TrendingDown, TrendingUp, Wallet,
} from 'lucide-react';
import { condo } from '../data';
import { useApp } from '../store';
import type { Expense } from '../types';
import {
  Badge, BarChart, Button, Card, Empty, Field, Modal, PageHeader, Row, SectionTitle,
  StatCard, Tabs, inputClass,
} from '../ui';
import { fmtBRL, fmtDate, statusTone, todayISO, uid } from '../utils';

const TAXA_MEDIA = 850;
const UNIDADES_INADIMPLENTES = 4;
const CORES = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316'];

const BOLETOS = [
  { id: 'bol1', competencia: 'Taxa condominial · Novembro', vencimento: '2026-11-10', valor: TAXA_MEDIA, status: 'pago' as const },
  { id: 'bol2', competencia: 'Taxa condominial · Dezembro', vencimento: '2026-12-10', valor: TAXA_MEDIA, status: 'pendente' as const },
];

type TabDespesa = 'todas' | 'pagas' | 'pendentes';
const TABS_DESPESA: { id: TabDespesa; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'pagas', label: 'Pagas' },
  { id: 'pendentes', label: 'Pendentes' },
];

export function FinanceiroPage() {
  const { state, session, add, update, log, notify } = useApp();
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
  const totalUnidades = state.units.length || condo.unidades;
  const receitas = totalUnidades * TAXA_MEDIA;
  const inadimplencia = Math.round((UNIDADES_INADIMPLENTES / totalUnidades) * 1000) / 10;
  const saldo = receitas - totalDespesas;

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
        subtitle="Acompanhe receitas estimadas, despesas, inadimplência e saldo do condomínio."
        action={canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Download size={16} />} onClick={exportarPDF}>Relatório PDF</Button>
            <Button variant="secondary" icon={<Download size={16} />} onClick={exportarExcel}>Excel</Button>
            <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Lançar despesa</Button>
          </div>
        ) : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Receitas do mês" value={fmtBRL(receitas)} hint={`${totalUnidades} unidades × ${fmtBRL(TAXA_MEDIA)} (estimativa)`} icon={<TrendingUp size={18} />} tone="green" />
        <StatCard label="Despesas do mês" value={fmtBRL(totalDespesas)} hint={`${state.expenses.length} lançamentos`} icon={<TrendingDown size={18} />} tone="red" />
        <StatCard label="Inadimplência" value={pct(inadimplencia)} hint={`${UNIDADES_INADIMPLENTES} unidades em atraso`} icon={<AlertTriangle size={18} />} tone="amber" />
        <StatCard label="Saldo estimado" value={fmtBRL(saldo)} hint="Receitas menos despesas" icon={<Wallet size={18} />} tone="blue" />
      </div>

      {isMorador ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <SectionTitle title="Meus boletos" action={<Badge tone="amber">{BOLETOS.filter((b) => b.status === 'pendente').length} em aberto</Badge>} />
            <div className="space-y-3">
              {BOLETOS.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-brand-600 shadow-sm"><Receipt size={17} /></span>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{b.competencia}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Vencimento: {fmtDate(b.vencimento)}</p>
                      </div>
                    </div>
                    <Badge tone={b.status === 'pago' ? 'green' : 'red'}>{b.status === 'pago' ? 'Pago' : 'Pendente'}</Badge>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-base font-extrabold text-slate-900">{fmtBRL(b.valor)}</span>
                    <Button size="sm" variant="secondary" icon={<Download size={14} />} onClick={() => notify(`Boleto de ${b.competencia} disponível (simulação).`, 'info')}>Ver boleto</Button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">Boletos simulados para demonstração. Consulte a administração para emitir a 2ª via.</p>
          </Card>

          <Card className="p-4">
            <SectionTitle title="Prestação de contas resumida" action={<Badge tone="blue">{fmtDate(todayISO())}</Badge>} />
            <div className="grid grid-cols-1 gap-2 text-center sm:grid-cols-3">
              <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] font-semibold uppercase text-emerald-700">Receitas</p><p className="mt-1 text-sm font-bold text-emerald-800">{fmtBRL(receitas)}</p></div>
              <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] font-semibold uppercase text-rose-700">Despesas</p><p className="mt-1 text-sm font-bold text-rose-800">{fmtBRL(totalDespesas)}</p></div>
              <div className="rounded-xl bg-blue-50 p-3"><p className="text-[10px] font-semibold uppercase text-blue-700">Saldo</p><p className="mt-1 text-sm font-bold text-blue-800">{fmtBRL(saldo)}</p></div>
            </div>
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-slate-600">Despesas por categoria</p>
              <BarChart data={porCategoria} height={130} />
            </div>
            <p className="mt-3 text-[11px] text-slate-400">Valores estimados com base no número de unidades e nos lançamentos registrados.</p>
          </Card>
        </div>
      ) : (
        <>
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
