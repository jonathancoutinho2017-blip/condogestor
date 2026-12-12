import { useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck2, CalendarDays, Check, Clock, Download, Info, Plus, Users, X,
} from 'lucide-react';
import { useApp } from '../store';
import type { Reservation, Role } from '../types';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, SectionTitle, Tabs,
  inputClass, type Tone,
} from '../ui';
import { addDays, fmtBRL, fmtDate, fmtShort, statusTone, todayISO, uid } from '../utils';

const AREAS = ['Salão de Festas', 'Churrasqueira', 'Quadra', 'Sala de Reuniões'] as const;

const isManager = (role?: Role) => role === 'sindico' || role === 'admin';

/** Trata "Quadra Poliesportiva" e "Quadra" como a mesma área para checar conflitos. */
const areaKey = (area: string) => (area.trim().toLowerCase().startsWith('quadra') ? 'quadra' : area.trim().toLowerCase());

type Filtro = 'proximas' | 'minhas' | 'historico';

type FormReserva = {
  area: string;
  data: string;
  inicio: string;
  fim: string;
  convidados: string;
};

const formVazio = (): FormReserva => ({
  area: AREAS[0],
  data: addDays(todayISO(), 1),
  inicio: '18:00',
  fim: '22:00',
  convidados: '10',
});

export function ReservasPage() {
  const { state, session, add, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<Filtro>('proximas');
  const [dia, setDia] = useState<string | null>(null);
  const [nova, setNova] = useState(false);
  const [form, setForm] = useState<FormReserva>(formVazio);

  const gestor = isManager(session?.role);
  const hoje = todayISO();
  const configCobranca = state.settings.find((s) => s.id === 'config');
  const cobrancaAtiva = configCobranca?.cobrancaReservas ?? false;
  const valorArea = (area: string) => configCobranca?.valores[area] ?? configCobranca?.valores['Quadra Poliesportiva'] ?? 0;

  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(hoje, i)), [hoje]);
  const porDia = (data: string) => state.reservations.filter((r) => r.data === data && r.status !== 'cancelada').length;

  const lista = useMemo(() => {
    const base = state.reservations.filter((r) => {
      if (filtro === 'proximas') return r.data >= hoje && r.status !== 'cancelada';
      if (filtro === 'minhas') return r.solicitante === (session?.name ?? '') && r.status !== 'cancelada';
      return r.data < hoje || r.status === 'cancelada';
    });
    const filtradas = dia && filtro !== 'historico' ? base.filter((r) => r.data === dia) : base;
    return [...filtradas].sort((a, b) =>
      filtro === 'historico'
        ? `${b.data} ${b.inicio}`.localeCompare(`${a.data} ${a.inicio}`)
        : `${a.data} ${a.inicio}`.localeCompare(`${b.data} ${b.inicio}`),
    );
  }, [state.reservations, filtro, hoje, session?.name, dia]);

  const conflito = state.reservations.find((r) =>
    r.status !== 'cancelada' &&
    areaKey(r.area) === areaKey(form.area) &&
    r.data === form.data &&
    form.inicio < r.fim &&
    form.fim > r.inicio,
  );

  const criar = (e: FormEvent) => {
    e.preventDefault();
    const convidados = Number(form.convidados);
    if (!form.area || !form.data || !form.inicio || !form.fim) {
      notify('Preencha todos os campos da reserva.', 'error');
      return;
    }
    if (form.data < hoje) {
      notify('Não é possível reservar uma data passada.', 'error');
      return;
    }
    if (form.inicio >= form.fim) {
      notify('O horário final deve ser posterior ao inicial.', 'error');
      return;
    }
    if (!Number.isFinite(convidados) || convidados < 1 || convidados > 100) {
      notify('Informe um número de convidados entre 1 e 100.', 'error');
      return;
    }
    if (conflito) {
      notify(`Conflito de horário: ${conflito.area} já reservada das ${conflito.inicio} às ${conflito.fim} nesta data.`, 'error');
      return;
    }
    const item: Reservation = {
      id: uid(),
      area: form.area,
      data: form.data,
      inicio: form.inicio,
      fim: form.fim,
      status: gestor ? 'confirmada' : 'pendente',
      solicitante: session?.name ?? 'Morador',
      unidade: session?.block && session?.unit ? `${session.block}-${session.unit}` : (session?.unit ?? '—'),
      convidados,
      valor: cobrancaAtiva ? valorArea(form.area) : 0,
      pagamentoStatus: cobrancaAtiva ? 'pendente' : 'nao_cobrado',
    };
    add('reservations', item);
    log(gestor ? 'Agendou reserva' : 'Solicitou reserva', `${item.area} · ${fmtDate(item.data)} · ${item.inicio}–${item.fim}`);
    notify(gestor ? 'Reserva confirmada com sucesso.' : 'Solicitação enviada. Aguarde a aprovação da administração.');
    setNova(false);
    setForm(formVazio());
    setFiltro(gestor ? 'proximas' : 'minhas');
    setDia(null);
  };

  const aprovar = (r: Reservation) => {
    update('reservations', r.id, { status: 'confirmada' });
    log('Aprovou reserva', `${r.area} · ${fmtDate(r.data)} · ${r.solicitante}`);
    notify('Reserva aprovada com sucesso.');
  };

  const cancelar = (r: Reservation) => {
    update('reservations', r.id, { status: 'cancelada' });
    log('Cancelou reserva', `${r.area} · ${fmtDate(r.data)} · ${r.solicitante}`);
    notify('Reserva cancelada.');
  };

  const pagar = (r: Reservation) => {
    update('reservations', r.id, { pagamentoStatus: 'pago' });
    log('Confirmou pagamento de reserva', `${r.area} · ${fmtDate(r.data)} · ${fmtBRL(r.valor ?? 0)}`);
    notify('Pagamento registrado. A reserva está quitada.');
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Comunicação"
        title="Reservas de áreas comuns"
        subtitle="Agende o salão, a churrasqueira, a quadra ou a sala de reuniões."
        action={<div className="flex flex-wrap gap-2">
          {gestor && <Button variant="secondary" icon={<Download size={16} />} onClick={async () => { const { exportarReservasExcel } = await import('../exports'); exportarReservasExcel(state.reservations); log('Exportou planilha de reservas', `${state.reservations.length} reservas`); notify('Planilha de reservas gerada.'); }}>Exportar Excel</Button>}
          <Button icon={<Plus size={17} />} onClick={() => { setForm(formVazio()); setNova(true); }}>Nova reserva</Button>
        </div>}
      />

      <Card className="mb-5 p-4">
        <SectionTitle
          title="Próximos dias"
          action={<button onClick={() => setDia(null)} className={`text-[11px] font-semibold ${dia ? 'text-brand-600 hover:underline' : 'text-slate-400'}`}>Ver todas</button>}
        />
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {dias.map((d) => {
            const data = new Date(`${d}T12:00:00`);
            const selecionado = dia === d;
            return (
              <button
                key={d}
                onClick={() => { setDia(selecionado ? null : d); setFiltro('proximas'); }}
                className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 transition ${selecionado ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/15' : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-slate-50'}`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{data.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</span>
                <span className={`text-lg font-extrabold leading-none ${selecionado ? 'text-brand-700' : 'text-slate-800'}`}>{data.getDate()}</span>
                <span className="text-[10px] text-slate-400">{porDia(d)} reserva(s)</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Tabs<Filtro>
        active={filtro}
        onChange={(f) => { setFiltro(f); if (f === 'historico') setDia(null); }}
        items={[
          { id: 'proximas', label: 'Próximas', count: state.reservations.filter((r) => r.data >= hoje && r.status !== 'cancelada').length },
          { id: 'minhas', label: 'Minhas reservas', count: state.reservations.filter((r) => r.solicitante === (session?.name ?? '') && r.status !== 'cancelada').length },
          { id: 'historico', label: 'Histórico', count: state.reservations.filter((r) => r.data < hoje || r.status === 'cancelada').length },
        ]}
      />

      {dia && filtro !== 'historico' && (
        <p className="mb-3 flex items-center gap-2 text-xs text-slate-500">
          <CalendarDays size={14} className="text-brand-500" /> Exibindo reservas de <strong className="text-slate-700">{fmtDate(dia)}</strong>
          <button onClick={() => setDia(null)} className="text-brand-600 hover:underline">limpar filtro</button>
        </p>
      )}

      <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">
        <Info size={14} className="shrink-0 text-brand-500" />
        Reservas de moradores ficam <strong className="text-slate-700">pendentes</strong> até a aprovação do síndico. Conflitos de área e horário são bloqueados automaticamente.
      </div>

      {lista.length === 0 ? (
        <Empty
          icon={<CalendarCheck2 size={22} />}
          title="Nenhuma reserva encontrada"
          text={filtro === 'minhas' ? 'Você ainda não possui reservas ativas.' : 'Escolha outra data ou crie uma nova reserva.'}
          action={<Button size="sm" icon={<Plus size={15} />} onClick={() => { setForm(formVazio()); setNova(true); }}>Nova reserva</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((r) => {
            const minha = r.solicitante === session?.name;
            const podeCancelar = r.status !== 'cancelada' && (gestor || (minha && r.data >= hoje));
            return (
              <Card key={r.id} className="flex flex-col p-5">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><CalendarDays size={19} /></span>
                  <Badge tone={statusTone(r.status) as Tone}>
                    {r.status === 'confirmada' ? 'Confirmada' : r.status === 'pendente' ? 'Pendente' : 'Cancelada'}
                  </Badge>
                </div>
                <h2 className="text-sm font-bold text-slate-900">{r.area}</h2>
                <p className="mt-1 text-xs font-semibold text-brand-700">{fmtDate(r.data)}</p>

                {!!r.valor && r.valor > 0 && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                    <span className="text-slate-500">Valor: <strong className="text-slate-800">{fmtBRL(r.valor)}</strong></span>
                    <Badge tone={r.pagamentoStatus === 'pago' ? 'green' : r.pagamentoStatus === 'pendente' ? 'amber' : 'slate'}>
                      {r.pagamentoStatus === 'pago' ? 'Pago' : r.pagamentoStatus === 'pendente' ? 'Pagamento pendente' : 'Sem cobrança'}
                    </Badge>
                  </div>
                )}

                <div className="mt-3 space-y-1.5 text-[11px] text-slate-500">
                  <p className="flex items-center gap-1.5"><Clock size={13} className="shrink-0 text-slate-400" /> {r.inicio} às {r.fim}</p>
                  <p className="flex items-center gap-1.5"><Users size={13} className="shrink-0 text-slate-400" /> {r.convidados} convidado(s)</p>
                  <p className="flex items-center gap-1.5"><CalendarCheck2 size={13} className="shrink-0 text-slate-400" /> {r.solicitante} · {r.unidade}</p>
                </div>

                {(gestor || minha) && r.status !== 'cancelada' && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {gestor && r.status === 'pendente' && (
                      <Button size="sm" icon={<Check size={14} />} onClick={() => aprovar(r)}>Aprovar</Button>
                    )}
                    {(gestor || minha) && r.pagamentoStatus === 'pendente' && (
                      <Button size="sm" variant="success" icon={<Check size={14} />} onClick={() => pagar(r)}>Registrar pagamento</Button>
                    )}
                    {podeCancelar && (
                      <Button size="sm" variant="secondary" icon={<X size={14} />} onClick={() => cancelar(r)}>
                        {gestor ? 'Cancelar' : 'Cancelar minha reserva'}
                      </Button>
                    )}
                  </div>
                )}
                {!gestor && !minha && r.status !== 'cancelada' && (
                  <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400">Reserva de outro condômino</p>
                )}
                {r.status === 'cancelada' && (
                  <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400">Reserva cancelada em {fmtShort(r.data)}</p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={nova}
        onClose={() => setNova(false)}
        title="Nova reserva"
        subtitle="Escolha a área, a data e o horário desejados."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNova(false)}>Cancelar</Button>
            <Button type="submit" form="form-reserva" icon={<Check size={15} />}>Solicitar reserva</Button>
          </>
        }
      >
        <form id="form-reserva" onSubmit={criar} className="space-y-4">
          <Field label="Área comum">
            <select value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className={inputClass}>
              {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </Field>
          <Field label="Data">
            <input type="date" min={hoje} value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Início">
              <input type="time" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fim">
              <input type="time" value={form.fim} onChange={(e) => setForm({ ...form, fim: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Número de convidados" hint="Máximo de 100 convidados por reserva.">
            <input type="number" min={1} max={100} value={form.convidados} onChange={(e) => setForm({ ...form, convidados: e.target.value })} className={inputClass} />
          </Field>

          {cobrancaAtiva && (
            <div className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-xs text-brand-800">
              <span className="font-semibold">Valor da reserva</span>
              <strong className="text-base">{fmtBRL(valorArea(form.area))}</strong>
            </div>
          )}

          {conflito ? (
            <div className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] leading-relaxed text-rose-700">
              <X size={14} className="mt-0.5 shrink-0" />
              <span><strong>Horário indisponível.</strong> Já existe uma reserva de {conflito.area} em {fmtDate(conflito.data)}, das {conflito.inicio} às {conflito.fim} ({conflito.solicitante}). Escolha outro horário ou outra área.</span>
            </div>
          ) : (
            form.data && form.inicio && form.fim && (
              <div className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] leading-relaxed text-emerald-700">
                <Check size={14} className="mt-0.5 shrink-0" />
                <span>Horário disponível para {form.area} em {fmtDate(form.data)}, das {form.inicio} às {form.fim}.</span>
              </div>
            )
          )}
        </form>
      </Modal>
    </div>
  );
}
