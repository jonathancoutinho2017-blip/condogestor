import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle, CalendarDays, CheckCircle2, ClipboardList, FileText, Plus,
  Search, Wrench,
} from 'lucide-react';
import { useApp } from '../store';
import type { Maintenance } from '../types';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, Progress, SectionTitle,
  StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import { addDays, fmtDate, fmtShort, todayISO, uid } from '../utils';

type Filtro = 'todas' | Maintenance['status'];

const statusLabel = (s: Maintenance['status']) =>
  s === 'aberta' ? 'Aberta' : s === 'em_andamento' ? 'Em andamento' : 'Concluída';

const statusTone: Record<Maintenance['status'], Tone> = {
  aberta: 'amber',
  em_andamento: 'blue',
  concluida: 'green',
};

const CONTRATOS = [
  { nome: 'Limpeza e conservação', empresa: 'Limpa Bem Serviços', vencimento: addDays(todayISO(), 24), valor: 3200 },
  { nome: 'Elevadores', empresa: 'Elevatec Manutenção', vencimento: addDays(todayISO(), 58), valor: 1450 },
  { nome: 'Segurança contra incêndio', empresa: 'SegurFogo', vencimento: addDays(todayISO(), 12), valor: 690 },
  { nome: 'Monitoramento e portaria remota', empresa: 'Vigia Online', vencimento: addDays(todayISO(), -3), valor: 899 },
];

export function ManutencaoPage() {
  const { state, session, add, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  const [detalhe, setDetalhe] = useState<Maintenance | null>(null);
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState({ titulo: '', local: '', prestador: '', previsao: addDays(todayISO(), 5), descricao: '' });

  const gestor = session?.role === 'sindico' || session?.role === 'admin';

  const lista = useMemo(() => state.maintenances
    .filter((m) => filtro === 'todas' || m.status === filtro)
    .filter((m) => !busca || `${m.titulo} ${m.local} ${m.prestador}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => b.abertaEm.localeCompare(a.abertaEm)), [state.maintenances, filtro, busca]);

  const alterar = (m: Maintenance, status: Maintenance['status']) => {
    if (m.status === status) return;
    update('maintenances', m.id, { status });
    log('Atualizou ordem de serviço', `${m.titulo} → ${statusLabel(status)}`);
    notify(`Ordem de serviço atualizada para ${statusLabel(status).toLowerCase()}.`);
    setDetalhe({ ...m, status });
  };

  const criar = (e: FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim() || !form.local.trim() || !form.prestador.trim()) {
      notify('Informe título, local e prestador.', 'error');
      return;
    }
    const item: Maintenance = {
      id: uid(),
      titulo: form.titulo.trim(),
      local: form.local.trim(),
      prestador: form.prestador.trim(),
      status: 'aberta',
      abertaEm: todayISO(),
      previsao: form.previsao || addDays(todayISO(), 5),
      descricao: form.descricao.trim(),
      fotos: 0,
    };
    add('maintenances', item);
    log('Abriu ordem de serviço', `${item.titulo} · ${item.prestador}`);
    notify('Ordem de serviço criada e enviada ao prestador.');
    setNovo(false);
    setForm({ titulo: '', local: '', prestador: '', previsao: addDays(todayISO(), 5), descricao: '' });
  };

  const abertas = state.maintenances.filter((m) => m.status === 'aberta').length;
  const andamento = state.maintenances.filter((m) => m.status === 'em_andamento').length;
  const concluidas = state.maintenances.filter((m) => m.status === 'concluida').length;
  const atrasadas = state.maintenances.filter((m) => m.status !== 'concluida' && m.previsao < todayISO()).length;

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Gestão"
        title="Manutenção e ordens de serviço"
        subtitle="Chamados, vistorias, prestadores e contratos do condomínio."
        action={gestor && <Button icon={<Plus size={17} />} onClick={() => setNovo(true)}>Abrir chamado</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Ordens abertas" value={abertas} hint="Aguardando executante" icon={<ClipboardList size={18} />} tone="amber" />
        <StatCard label="Em andamento" value={andamento} hint="Execução em curso" icon={<Wrench size={18} />} tone="blue" />
        <StatCard label="Concluídas" value={concluidas} hint="Últimos registros" icon={<CheckCircle2 size={18} />} tone="green" />
        <StatCard label="Com prazo vencido" value={atrasadas} hint="Requer atenção" icon={<AlertTriangle size={18} />} tone="red" />
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por serviço, local ou prestador..." className={`${inputClass} pl-9`} />
        </div>
      </div>

      <Tabs<Filtro>
        active={filtro}
        onChange={setFiltro}
        items={[
          { id: 'todas', label: 'Todas', count: state.maintenances.length },
          { id: 'aberta', label: 'Abertas', count: abertas },
          { id: 'em_andamento', label: 'Em andamento', count: andamento },
          { id: 'concluida', label: 'Concluídas', count: concluidas },
        ]}
      />

      {lista.length === 0 ? (
        <Empty icon={<Wrench size={22} />} title="Nenhuma ordem encontrada" text="Ajuste os filtros ou abra um novo chamado." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {lista.map((m) => {
            const atrasada = m.status !== 'concluida' && m.previsao < todayISO();
            return (
              <Card key={m.id} onClick={() => setDetalhe(m)} className="p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={statusTone[m.status]}>{statusLabel(m.status)}</Badge>
                    {atrasada && <Badge tone="red"><AlertTriangle size={10} /> Prazo vencido</Badge>}
                  </div>
                  <span className="text-[11px] text-slate-400">Aberta em {fmtShort(m.abertaEm)}</span>
                </div>
                <h2 className="text-sm font-bold text-slate-900">{m.titulo}</h2>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{m.descricao || 'Sem descrição adicional.'}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-500">
                  <p><span className="text-slate-400">Local:</span> {m.local}</p>
                  <p><span className="text-slate-400">Prestador:</span> {m.prestador}</p>
                  <p className="flex items-center gap-1"><CalendarDays size={12} /> Previsão: {fmtShort(m.previsao)}</p>
                  <p><span className="text-slate-400">Fotos:</span> {m.fotos}</p>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <Progress value={m.status === 'concluida' ? 100 : m.status === 'em_andamento' ? 55 : 15} tone={m.status === 'concluida' ? 'green' : 'brand'} className="flex-1" />
                  <span className="text-[11px] font-semibold text-slate-500">Ver detalhes</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="mt-5 p-5">
        <SectionTitle title="Contratos e vencimentos" action={<span className="text-[11px] text-slate-400">Alertas automáticos evitam atrasos</span>} />
        <div className="grid gap-3 md:grid-cols-2">
          {CONTRATOS.map((c) => {
            const dias = Math.ceil((new Date(c.vencimento + 'T12:00:00').getTime() - new Date(todayISO() + 'T12:00:00').getTime()) / 86400000);
            return (
              <div key={c.nome} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><FileText size={17} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-800">{c.nome}</p>
                  <p className="truncate text-[11px] text-slate-500">{c.empresa} · vence em {fmtDate(c.vencimento)}</p>
                </div>
                <Badge tone={dias < 0 ? 'red' : dias <= 30 ? 'amber' : 'green'}>{dias < 0 ? 'Vencido' : `${dias} dias`}</Badge>
              </div>
            );
          })}
        </div>
      </Card>

      <Modal
        open={!!detalhe}
        onClose={() => setDetalhe(null)}
        title={detalhe?.titulo ?? ''}
        subtitle={detalhe ? `${detalhe.local} · ${detalhe.prestador}` : undefined}
        footer={<Button variant="secondary" onClick={() => setDetalhe(null)}>Fechar</Button>}
      >
        {detalhe && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={statusTone[detalhe.status]}>{statusLabel(detalhe.status)}</Badge>
              <Badge tone="slate">{detalhe.fotos} foto(s)</Badge>
            </div>
            <p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{detalhe.descricao || 'Sem descrição adicional.'}</p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><p className="text-slate-400">Abertura</p><p className="mt-0.5 font-semibold text-slate-700">{fmtDate(detalhe.abertaEm)}</p></div>
              <div><p className="text-slate-400">Previsão</p><p className="mt-0.5 font-semibold text-slate-700">{fmtDate(detalhe.previsao)}</p></div>
            </div>
            {gestor && (
              <div className="border-t border-slate-100 pt-4">
                <p className="mb-2 text-xs font-bold text-slate-700">Alterar status</p>
                <div className="flex flex-wrap gap-2">
                  {(['aberta', 'em_andamento', 'concluida'] as Maintenance['status'][]).map((s) => (
                    <Button key={s} size="sm" variant={detalhe.status === s ? 'primary' : 'secondary'} disabled={detalhe.status === s} onClick={() => alterar(detalhe, s)}>{statusLabel(s)}</Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={novo}
        onClose={() => setNovo(false)}
        title="Abrir ordem de serviço"
        subtitle="O chamado ficará visível para o prestador responsável."
        footer={<><Button variant="secondary" onClick={() => setNovo(false)}>Cancelar</Button><Button type="submit" form="form-manutencao" icon={<Plus size={15} />}>Criar ordem</Button></>}
      >
        <form id="form-manutencao" onSubmit={criar} className="space-y-4">
          <Field label="Título do serviço"><input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className={inputClass} placeholder="Ex.: Troca de luminárias" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Local"><input value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} className={inputClass} placeholder="Ex.: Bloco A · 2º andar" /></Field>
            <Field label="Prestador"><input value={form.prestador} onChange={(e) => setForm({ ...form, prestador: e.target.value })} className={inputClass} placeholder="Ex.: Elétrica Luz" /></Field>
          </div>
          <Field label="Previsão de conclusão"><input type="date" value={form.previsao} onChange={(e) => setForm({ ...form, previsao: e.target.value })} className={inputClass} /></Field>
          <Field label="Descrição"><textarea rows={4} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className={inputClass} placeholder="Descreva o serviço..." /></Field>
        </form>
      </Modal>
    </div>
  );
}
