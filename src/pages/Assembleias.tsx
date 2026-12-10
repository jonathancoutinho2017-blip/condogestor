import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle, CalendarDays, Check, CheckCircle2, ClipboardCheck, FileSignature,
  Landmark, MapPin, Plus, Send, Users, Vote,
} from 'lucide-react';
import { useApp } from '../store';
import type { Assembly } from '../types';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, Progress, SectionTitle,
  StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import { fmtDate, todayISO, uid } from '../utils';

type Filtro = 'agendadas' | 'realizadas' | 'todas';

export function AssembleiasPage() {
  const { state, session, add, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<Filtro>('agendadas');
  const [detalhe, setDetalhe] = useState<Assembly | null>(null);
  const [nova, setNova] = useState(false);
  const [confirmadas, setConfirmadas] = useState<string[]>([]);
  const [form, setForm] = useState({ titulo: '', data: todayISO(), hora: '19:00', local: 'Salão de Festas', pauta: '', proposicoes: '' });

  const gestor = session?.role === 'sindico' || session?.role === 'admin';
  // Proprietários votam em decisões patrimoniais; inquilinos acompanham.
  const podeVotar = session?.role === 'sindico' || session?.role === 'admin' || session?.kind === 'proprietario';

  const statusFiltro: Assembly['status'] | null =
    filtro === 'agendadas' ? 'agendada' : filtro === 'realizadas' ? 'realizada' : null;
  const lista = useMemo(() => state.assemblies
    .filter((a) => !statusFiltro || a.status === statusFiltro)
    .sort((a, b) => filtro === 'realizadas' ? b.data.localeCompare(a.data) : a.data.localeCompare(b.data)), [state.assemblies, filtro, statusFiltro]);

  const agendadas = state.assemblies.filter((a) => a.status === 'agendada').length;
  const realizadas = state.assemblies.filter((a) => a.status === 'realizada').length;
  const proxima = state.assemblies.filter((a) => a.status === 'agendada').sort((a, b) => a.data.localeCompare(b.data))[0];

  const abrir = (a: Assembly) => setDetalhe(a);

  const confirmarPresenca = (a: Assembly) => {
    if (confirmadas.includes(a.id)) {
      notify('Você já confirmou presença nesta assembleia.', 'info');
      return;
    }
    setConfirmadas([...confirmadas, a.id]);
    update('assemblies', a.id, { confirmados: a.confirmados + 1 });
    log('Confirmou presença na assembleia', a.titulo);
    notify('Presença confirmada. Sua participação foi registrada.');
    setDetalhe({ ...a, confirmados: a.confirmados + 1 });
  };

  const registrarProxy = (a: Assembly) => {
    update('assemblies', a.id, { confirmados: a.confirmados + 1 });
    log('Registrou procuração', a.titulo);
    notify('Procuração registrada. Confirme os dados do representante na ata.');
    setDetalhe({ ...a, confirmados: a.confirmados + 1 });
  };

  const votar = (a: Assembly, id: string, campo: 'aFavor' | 'contra' | 'abstencao') => {
    if (!podeVotar) {
      notify('Apenas proprietários e síndico podem registrar votos em decisões patrimoniais.', 'error');
      return;
    }
    const proposicoes = a.proposicoes.map((p) => p.id === id ? { ...p, [campo]: p[campo] + 1 } : p);
    update('assemblies', a.id, { proposicoes });
    log('Registrou voto em assembleia', `${a.titulo} · ${campo}`);
    notify('Voto registrado na proposta.');
    setDetalhe({ ...a, proposicoes });
  };

  const gerarAta = (a: Assembly) => {
    const votos = a.proposicoes.map((p) => {
      const total = p.aFavor + p.contra + p.abstencao;
      const resultado = p.aFavor > p.contra ? 'APROVADA' : 'REPROVADA';
      return `${p.titulo}: ${resultado} (${p.aFavor} a favor, ${p.contra} contra, ${p.abstencao} abstenções; ${total} votos)`;
    }).join('\n');
    const ata = `ATA DE ${a.status === 'realizada' ? 'REUNIÃO' : 'ASSEMBLEIA'} — ${a.titulo}\n\nData: ${fmtDate(a.data)} · Horário: ${a.hora} · Local: ${a.local}\nParticipantes: ${a.confirmados} de ${a.totalUnidades} unidades.\n\nDeliberações:\n${votos || 'Nenhuma proposição registrada.'}\n\nAta gerada eletronicamente pelo CondoGestor. Sujeita à conferência e assinatura dos presentes conforme a convenção.`;
    update('assemblies', a.id, { ata, status: 'realizada' });
    log('Gerou ata de assembleia', a.titulo);
    notify('Ata gerada com sucesso. Revise antes de divulgar.');
    setDetalhe({ ...a, ata, status: 'realizada' });
  };

  const criar = (e: FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim() || !form.data) {
      notify('Informe o título e a data da assembleia.', 'error');
      return;
    }
    const pauta = form.pauta.split('\n').map((s) => s.trim()).filter(Boolean);
    const proposicoes = form.proposicoes.split('\n').map((s) => s.trim()).filter(Boolean)
      .map((titulo, i) => ({ id: `ap${Date.now()}-${i}`, titulo, aFavor: 0, contra: 0, abstencao: 0 }));
    const item: Assembly = {
      id: uid(),
      titulo: form.titulo.trim(),
      data: form.data,
      hora: form.hora,
      local: form.local.trim() || 'Salão de Festas',
      status: 'agendada',
      pauta: pauta.length ? pauta : ['Abertura', 'Prestação de contas', 'Deliberações', 'Encerramento'],
      confirmados: 0,
      totalUnidades: state.units.length || 48,
      proposicoes,
    };
    add('assemblies', item);
    log('Agendou assembleia', `${item.titulo} · ${fmtDate(item.data)}`);
    notify('Assembleia agendada. Envie a convocação aos condôminos.');
    setNova(false);
    setForm({ titulo: '', data: todayISO(), hora: '19:00', local: 'Salão de Festas', pauta: '', proposicoes: '' });
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Gestão essencial"
        title="Assembleias"
        subtitle="Convocação, pauta, presença, procurações, votação e atas."
        action={gestor && <Button icon={<Plus size={17} />} onClick={() => setNova(true)}>Nova assembleia</Button>}
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <p><strong>Atenção:</strong> votações oficiais precisam respeitar a convenção, os quóruns e os requisitos legais. Registros eletrônicos são apoio à assembleia e não substituem os procedimentos formais nem as assinaturas da ata.</p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Agendadas" value={agendadas} hint="Próximos encontros" icon={<CalendarDays size={18} />} tone="blue" />
        <StatCard label="Realizadas" value={realizadas} hint="Histórico de decisões" icon={<CheckCircle2 size={18} />} tone="green" />
        <StatCard label="Confirmados na próxima" value={proxima?.confirmados ?? 0} hint={proxima ? `de ${proxima.totalUnidades} unidades` : '—'} icon={<Users size={18} />} tone="violet" />
        <StatCard label="Proposições" value={state.assemblies.reduce((s, a) => s + a.proposicoes.length, 0)} hint="Em todas as assembleias" icon={<Vote size={18} />} tone="amber" />
      </div>

      <Tabs<Filtro>
        active={filtro}
        onChange={setFiltro}
        items={[
          { id: 'agendadas', label: 'Agendadas', count: agendadas },
          { id: 'realizadas', label: 'Realizadas', count: realizadas },
          { id: 'todas', label: 'Todas', count: state.assemblies.length },
        ]}
      />

      {lista.length === 0 ? (
        <Empty icon={<Landmark size={22} />} title="Nenhuma assembleia encontrada" text="Agende uma assembleia para começar." action={gestor && <Button size="sm" icon={<Plus size={15} />} onClick={() => setNova(true)}>Nova assembleia</Button>} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {lista.map((a) => {
            const quoram = Math.floor(a.totalUnidades / 2) + 1;
            const atingiuQuorum = a.confirmados >= quoram;
            return (
              <Card key={a.id} onClick={() => abrir(a)} className="p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <Badge tone={a.status === 'agendada' ? 'blue' : 'green'}>{a.status === 'agendada' ? 'Agendada' : 'Realizada'}</Badge>
                  <span className="text-[11px] text-slate-400">{fmtDate(a.data)} · {a.hora}</span>
                </div>
                <h2 className="text-sm font-bold leading-snug text-slate-900">{a.titulo}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><MapPin size={13} /> {a.local}</p>
                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-500">
                  <strong className="text-slate-700">Pauta:</strong> {a.pauta.join(' · ')}
                </p>
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-[11px] text-slate-500"><span>Confirmações</span><strong>{a.confirmados}/{a.totalUnidades}</strong></div>
                  <Progress value={(a.confirmados / a.totalUnidades) * 100} tone={atingiuQuorum ? 'green' : 'amber'} />
                  <p className={`mt-1.5 text-[11px] font-semibold ${atingiuQuorum ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {atingiuQuorum ? `Quórum mínimo de ${quoram} atingido` : `Quórum mínimo: ${quoram} unidades`}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><Vote size={12} /> {a.proposicoes.length} proposta(s)</span>
                  {a.ata && <span className="flex items-center gap-1 text-emerald-600"><FileSignature size={12} /> Ata disponível</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!detalhe}
        onClose={() => setDetalhe(null)}
        title={detalhe?.titulo ?? ''}
        subtitle={detalhe ? `${fmtDate(detalhe.data)} · ${detalhe.hora} · ${detalhe.local}` : undefined}
        wide
        footer={<Button variant="secondary" onClick={() => setDetalhe(null)}>Fechar</Button>}
      >
        {detalhe && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={detalhe.status === 'agendada' ? 'blue' : 'green'}>{detalhe.status === 'agendada' ? 'Agendada' : 'Realizada'}</Badge>
              <Badge tone="slate">{detalhe.confirmados} confirmados</Badge>
            </div>

            <section>
              <SectionTitle title="Pauta" />
              <ol className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-xs text-slate-700">
                {detalhe.pauta.map((p, i) => <li key={i} className="flex gap-2"><span className="font-bold text-brand-600">{i + 1}.</span>{p}</li>)}
              </ol>
            </section>

            <section>
              <SectionTitle title="Presença e procurações" />
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[180px] flex-1">
                  <Progress value={(detalhe.confirmados / detalhe.totalUnidades) * 100} tone="green" />
                  <p className="mt-1.5 text-[11px] text-slate-500">{detalhe.confirmados} de {detalhe.totalUnidades} unidades confirmadas</p>
                </div>
                <Button size="sm" variant="secondary" icon={<Check size={14} />} onClick={() => confirmarPresenca(detalhe)}>Confirmar presença</Button>
                {gestor && <Button size="sm" variant="secondary" icon={<ClipboardCheck size={14} />} onClick={() => registrarProxy(detalhe)}>Registrar procuração</Button>}
              </div>
            </section>

            <section>
              <SectionTitle title="Proposições e votação" />
              {detalhe.proposicoes.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">Nenhuma proposição registrada para esta assembleia.</p>}
              <div className="space-y-3">
                {detalhe.proposicoes.map((p) => {
                  const total = p.aFavor + p.contra + p.abstencao;
                  const aprovada = p.aFavor > p.contra;
                  return (
                    <div key={p.id} className="rounded-xl border border-slate-200 p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-800">{p.titulo}</p>
                        {total > 0 && <Badge tone={aprovada ? 'green' : 'red'}>{aprovada ? 'Aprovada' : 'Reprovada'}</Badge>}
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                        {([
                          { campo: 'aFavor' as const, label: 'A favor', cor: 'bg-emerald-50 text-emerald-700' },
                          { campo: 'contra' as const, label: 'Contra', cor: 'bg-rose-50 text-rose-700' },
                          { campo: 'abstencao' as const, label: 'Abstenção', cor: 'bg-slate-100 text-slate-600' },
                        ]).map((v) => (
                          <div key={v.campo} className={`rounded-lg px-2 py-2 ${v.cor}`}>
                            <p className="text-base font-extrabold">{p[v.campo]}</p>
                            <p className="text-[10px] font-semibold">{v.label}</p>
                            <Button size="sm" variant="ghost" className="mt-1 !px-2 !py-1 text-[10px]" onClick={() => votar(detalhe, p.id, v.campo)}>+ registrar</Button>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[10px] text-slate-400">Total de votos registrados: {total} · Quórum de presença: {Math.floor(detalhe.totalUnidades / 2) + 1} unidades</p>
                    </div>
                  );
                })}
              </div>
              {!podeVotar && <p className="mt-2 text-[11px] text-slate-500">Inquilinos acompanham as decisões, mas não votam em matérias patrimoniais.</p>}
            </section>

            {detalhe.ata && (
              <section>
                <SectionTitle title="Ata" />
                <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">{detalhe.ata}</pre>
              </section>
            )}

            {gestor && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {detalhe.status === 'agendada' && <Button size="sm" variant="secondary" icon={<Send size={14} />} onClick={() => { log('Enviou convocação', detalhe.titulo); notify('Convocação enviada aos condôminos.'); }}>Enviar convocação</Button>}
                <Button size="sm" icon={<FileSignature size={14} />} onClick={() => gerarAta(detalhe)}>Gerar ata</Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={nova}
        onClose={() => setNova(false)}
        title="Nova assembleia"
        subtitle="Agende o encontro e defina a pauta e as proposições."
        wide
        footer={<><Button variant="secondary" onClick={() => setNova(false)}>Cancelar</Button><Button type="submit" form="form-assembleia" icon={<Plus size={15} />}>Agendar assembleia</Button></>}
      >
        <form id="form-assembleia" onSubmit={criar} className="space-y-4">
          <Field label="Título"><input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className={inputClass} placeholder="Ex.: Assembleia Geral Ordinária 2027" /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Data"><input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className={inputClass} /></Field>
            <Field label="Horário"><input type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} className={inputClass} /></Field>
            <Field label="Local"><input value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} className={inputClass} /></Field>
          </div>
          <Field label="Pauta" hint="Um item por linha"><textarea rows={5} value={form.pauta} onChange={(e) => setForm({ ...form, pauta: e.target.value })} className={inputClass} placeholder={'Prestação de contas\nObras da fachada\nEleição do síndico'} /></Field>
          <Field label="Proposições para votação" hint="Uma proposta por linha; zeros serão iniciados"><textarea rows={3} value={form.proposicoes} onChange={(e) => setForm({ ...form, proposicoes: e.target.value })} className={inputClass} placeholder={'Aprovar contas\nAutorizar reforma'} /></Field>
        </form>
      </Modal>
    </div>
  );
}
