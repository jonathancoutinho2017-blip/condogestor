import { useMemo } from 'react';
import {
  AlertTriangle, BarChart3, CalendarCheck, CheckCircle2, Lightbulb, Package,
  Percent, Sparkles, TrendingUp, Wallet, Wrench,
} from 'lucide-react';
import { avisoIA, detectarRecorrencias, resumirAuditoria, resumirFinanceiro } from '../ai';
import { useNav } from '../nav';
import { useApp } from '../store';
import {
  Badge, BarChart, Button, Card, PageHeader, Progress, Row, SectionTitle, StatCard,
  type Tone,
} from '../ui';
import { addDays, fmtBRL, fmtDate, fmtShort, statusTone, todayISO } from '../utils';

const TAXA_MEDIA = 850;
const CORES = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316'];
const MESES = ['Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function InteligenciaPage() {
  const { state } = useApp();
  const { navigate } = useNav();

  const ocorrenciasAbertas = state.occurrences.filter((o) => o.status !== 'resolvida');
  const resolvidas = state.occurrences.filter((o) => o.status === 'resolvida').length;
  const tempoMedio = 2.4;
  const reservasMes = state.reservations.filter((r) => r.status !== 'cancelada').length;
  const encomendas = state.packages.filter((p) => p.status === 'aguardando');
  const manutencoesAtivas = state.maintenances.filter((m) => m.status !== 'concluida').length;
  const historico = useMemo(
    () => [...state.maintenances].sort((a, b) => b.abertaEm.localeCompare(a.abertaEm)).slice(0, 5),
    [state.maintenances],
  );

  const totalDespesas = useMemo(
    () => state.expenses.reduce((sum, e) => sum + e.valor, 0),
    [state.expenses],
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

  const receitas = (state.units.length || 48) * TAXA_MEDIA;
  const inadimplencia = Math.round((4 / (state.units.length || 48)) * 1000) / 10;

  const resumoFinanceiroIA = useMemo(
    () => resumirFinanceiro(state.expenses, receitas, inadimplencia),
    [state.expenses, receitas, inadimplencia],
  );
  const resumoAuditoriaIA = useMemo(() => resumirAuditoria(state.audit), [state.audit]);
  const recorrenciasIA = useMemo(() => detectarRecorrencias(state.occurrences), [state.occurrences]);

  const comparativoDespesas = [21400, 22850, 20100, 23700, 22340, Math.round(totalDespesas)];
  const comparativoReceitas = MESES.map((_, i) => Math.round(receitas * (0.94 + i * 0.012)));

  const porCategoriaOcorrencia = useMemo(() => {
    const grupos = new Map<string, number>();
    state.occurrences.forEach((o) => grupos.set(o.categoria, (grupos.get(o.categoria) ?? 0) + 1));
    return Array.from(grupos, ([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total);
  }, [state.occurrences]);

  const catFreq = porCategoriaOcorrencia[0];
  const catDespesa = porCategoria[0];
  const convitesProximos = state.invites.filter(
    (i) => i.status === 'ativo' && i.validoAte <= addDays(todayISO(), 3),
  ).length;
  const pendentes = state.expenses.filter((e) => e.status === 'pendente').length;

  const insights: { titulo: string; texto: string; tone: Tone; icon: typeof Lightbulb }[] = [
    {
      titulo: 'Ocorrência mais frequente',
      texto: catFreq
        ? `"${catFreq.label}" lidera com ${catFreq.total} de ${state.occurrences.length} ocorrências. Vale revisar a rotina preventiva dessa área.`
        : 'Ainda não há ocorrências registradas para análise.',
      tone: 'amber',
      icon: AlertTriangle,
    },
    {
      titulo: 'Atenção às despesas',
      texto: catDespesa
        ? `${catDespesa.label} é a maior categoria (${fmtBRL(catDespesa.value)}). Há ${pendentes} lançamento(s) pendente(s) que podem afetar o saldo do mês.`
        : 'Nenhuma despesa lançada até o momento.',
      tone: 'red',
      icon: TrendingUp,
    },
    {
      titulo: 'Convites próximos do vencimento',
      texto: convitesProximos > 0
        ? `${convitesProximos} convite(s) ativo(s) vencem em até 3 dias. Confirme com a portaria se deseja renovar ou bloquear os tokens.`
        : 'Nenhum convite ativo vence nos próximos 3 dias.',
      tone: 'blue',
      icon: CalendarCheck,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Painel para síndico e administração"
        title="Inteligência de gestão"
        subtitle="Indicadores calculados a partir dos dados do condomínio para apoiar decisões."
        action={<Button variant="secondary" icon={<AlertTriangle size={16} />} onClick={() => navigate('ocorrencias')}>Ver ocorrências</Button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Ocorrências abertas" value={ocorrenciasAbertas.length} hint={`${resolvidas} resolvidas no período`} icon={<AlertTriangle size={18} />} tone="amber" />
        <StatCard label="Tempo médio de resolução" value={`${tempoMedio.toFixed(1).replace('.', ',')} dias`} hint="Estimativa dos últimos 30 dias" icon={<CheckCircle2 size={18} />} tone="green" />
        <StatCard label="Reservas no mês" value={reservasMes} hint="Confirmadas e pendentes" icon={<CalendarCheck size={18} />} tone="blue" />
        <StatCard label="Encomendas a retirar" value={encomendas.length} hint="Aguardando na portaria" icon={<Package size={18} />} tone="violet" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Receitas estimadas" value={fmtBRL(receitas)} icon={<TrendingUp size={18} />} tone="green" />
        <StatCard label="Despesas do mês" value={fmtBRL(totalDespesas)} icon={<Wallet size={18} />} tone="red" />
        <StatCard label="Inadimplência" value={`${inadimplencia.toFixed(1).replace('.', ',')}%`} icon={<Percent size={18} />} tone="amber" />
        <StatCard label="Manutenções ativas" value={manutencoesAtivas} hint="Abertas ou em andamento" icon={<Wrench size={18} />} tone="blue" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Despesas por categoria" action={<Badge tone="blue">{fmtBRL(totalDespesas)}</Badge>} />
          <BarChart data={porCategoria} height={170} />
          {catDespesa && (
            <p className="mt-4 text-[11px] text-slate-500">
              Maior categoria: <strong>{catDespesa.label}</strong> · {((catDespesa.value / Math.max(totalDespesas, 1)) * 100).toFixed(0)}% do total.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <SectionTitle title="Comparativo mensal" action={<span className="inline-flex items-center gap-1.5 text-xs text-slate-400"><BarChart3 size={14} /> Últimos 6 meses</span>} />
          <p className="mb-1 text-[11px] font-semibold text-emerald-700">Receitas estimadas</p>
          <BarChart data={MESES.map((label, i) => ({ label, value: comparativoReceitas[i], color: '#10b981' }))} height={95} />
          <p className="mb-1 mt-4 text-[11px] font-semibold text-rose-700">Despesas</p>
          <BarChart data={MESES.map((label, i) => ({ label, value: comparativoDespesas[i], color: '#f43f5e' }))} height={95} />
          <p className="mt-3 text-[11px] text-slate-400">Meses anteriores ilustrativos; mês atual calculado sobre os lançamentos.</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Histórico de manutenções" action={<Badge tone="slate">{state.maintenances.length} no total</Badge>} />
          <div className="divide-y divide-slate-100">
            {historico.map((m) => (
              <Row
                key={m.id}
                icon={<Wrench size={16} />}
                title={m.titulo}
                subtitle={`${m.local} · ${m.prestador} · Aberta em ${fmtShort(m.abertaEm)}`}
                right={<Badge tone={statusTone(m.status)}>{m.status === 'concluida' ? 'Concluída' : m.status === 'em_andamento' ? 'Em andamento' : 'Aberta'}</Badge>}
              />
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle title="Encomendas aguardando retirada" action={<Badge tone="amber">{encomendas.length} pendente(s)</Badge>} />
          <div className="divide-y divide-slate-100">
            {encomendas.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Nenhuma encomenda aguardando.</p>
            ) : (
              encomendas.map((p) => (
                <Row
                  key={p.id}
                  icon={<Package size={16} />}
                  title={p.descricao}
                  subtitle={`${p.unidade} · ${p.destinatario} · Recebido em ${fmtDate(p.recebidoEm)}`}
                  right={<Badge tone="amber">Aguardando</Badge>}
                />
              ))
            )}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="mb-1.5 text-[11px] font-semibold text-slate-500">Ocorrências por categoria</p>
            {porCategoriaOcorrencia.slice(0, 4).map((c) => (
              <div key={c.label} className="mb-2 flex items-center gap-2">
                <span className="w-24 shrink-0 truncate text-[11px] text-slate-600">{c.label}</span>
                <Progress value={(c.total / Math.max(state.occurrences.length, 1)) * 100} className="flex-1" />
                <span className="w-4 text-right text-[11px] font-semibold text-slate-600">{c.total}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="border-brand-200/70 bg-gradient-to-br from-brand-50/70 to-white p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-brand-600 shadow-sm"><Lightbulb size={18} /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Insights</h2>
            <p className="text-xs text-slate-500">Sugestões automáticas geradas a partir dos dados atuais.</p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {insights.map((item) => {
            const Icon = item.icon;
            const tones: Record<Tone, string> = {
              slate: 'bg-slate-100 text-slate-600',
              green: 'bg-emerald-100 text-emerald-700',
              red: 'bg-rose-100 text-rose-700',
              amber: 'bg-amber-100 text-amber-700',
              blue: 'bg-blue-100 text-blue-700',
              violet: 'bg-violet-100 text-violet-700',
            };
            return (
              <Card key={item.titulo} className="p-4">
                <div className="flex items-start gap-3">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tones[item.tone]}`}><Icon size={16} /></span>
                  <div>
                    <p className="text-xs font-bold text-slate-800">{item.titulo}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.texto}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-white/70 p-3">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-brand-500" />
          <p className="text-[11px] text-slate-500">{avisoIA}</p>
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><Sparkles size={18} /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Análise inteligente (modo gratuito)</h2>
            <p className="text-xs text-slate-500">Resumos e detecção de padrões gerados localmente, sem custo e sem envio de dados.</p>
          </div>
          <Badge tone="green" className="ml-auto">Ativo</Badge>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4">
            <SectionTitle title="Resumo financeiro" />
            <p className="text-xs leading-relaxed text-slate-600">{resumoFinanceiroIA}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <SectionTitle title="Resumo da auditoria" />
            <p className="text-xs leading-relaxed text-slate-600">{resumoAuditoriaIA}</p>
          </div>
        </div>
        <div className="mt-3 rounded-xl border border-slate-200 p-4">
          <SectionTitle title="Problemas recorrentes" action={<Badge tone={recorrenciasIA.length ? 'amber' : 'green'}>{recorrenciasIA.length} padrão(ões)</Badge>} />
          {recorrenciasIA.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhum padrão recorrente detectado até agora.</p>
          ) : (
            <div className="space-y-2">
              {recorrenciasIA.map((r) => (
                <div key={`${r.categoria}-${r.local}`} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                  <div>
                    <p className="text-xs font-bold text-slate-800">{r.categoria} · {r.local}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{r.quantidade} ocorrências entre {fmtShort(r.primeiro)} e {fmtShort(r.ultimo)}</p>
                  </div>
                  <p className="text-[11px] text-brand-700">{r.sugestao}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
