import { useState } from 'react';
import {
  CalendarDays, Camera, CheckCircle2, ClipboardList, Clock, FileText,
  MapPin, Play, Wrench,
} from 'lucide-react';
import type { Maintenance, Role } from '../types';
import { useApp } from '../store';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, SectionTitle,
  StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import { fmtDate, fmtShort, nowTime, todayISO } from '../utils';

const podeGerenciar = (role: Role | undefined) => !!role && ['prestador', 'sindico', 'admin'].includes(role);

const statusInfo: Record<Maintenance['status'], { texto: string; tone: Tone }> = {
  aberta: { texto: 'Aberta', tone: 'amber' },
  em_andamento: { texto: 'Em andamento', tone: 'blue' },
  concluida: { texto: 'Concluída', tone: 'green' },
};

/** Substitui apenas a linha com determinado prefixo, preservando o restante da descrição. */
function definirLinha(descricao: string, prefixo: string, texto: string): string {
  const linhas = descricao.split('\n').filter((linha) => !linha.trimStart().startsWith(prefixo));
  return [...linhas, `${prefixo} ${texto}`].filter(Boolean).join('\n');
}

export function PrestadorPage() {
  const { state, session, update, log, notify, uploadFiles } = useApp();
  const [filtro, setFiltro] = useState<'todas' | Maintenance['status']>('todas');
  const [selecionada, setSelecionada] = useState<Maintenance | null>(null);
  const [modal, setModal] = useState<'horarios' | 'relatorio' | null>(null);
  const [ordemFotos, setOrdemFotos] = useState<Maintenance | null>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [inicio, setInicio] = useState(nowTime());
  const [termino, setTermino] = useState('');
  const [relatorio, setRelatorio] = useState('');
  const hoje = todayISO();
  const pode = podeGerenciar(session?.role);

  const nomeUsuario = (session?.name ?? '').toLocaleLowerCase('pt-BR');
  const vinculadas = state.maintenances.filter((m) =>
    m.prestador.toLocaleLowerCase('pt-BR').includes(nomeUsuario),
  );
  const ordens = session?.role === 'prestador' && vinculadas.length > 0
    ? vinculadas
    : state.maintenances;
  const lista = ordens.filter((m) => filtro === 'todas' || m.status === filtro);
  const agenda = state.maintenances
    .filter((m) => m.status !== 'concluida' && m.previsao >= hoje)
    .sort((a, b) => a.previsao.localeCompare(b.previsao))
    .slice(0, 5);

  const abas: { id: 'todas' | Maintenance['status']; label: string; count: number }[] = [
    { id: 'todas', label: 'Todas', count: ordens.length },
    { id: 'aberta', label: 'Abertas', count: ordens.filter((m) => m.status === 'aberta').length },
    { id: 'em_andamento', label: 'Em andamento', count: ordens.filter((m) => m.status === 'em_andamento').length },
    { id: 'concluida', label: 'Concluídas', count: ordens.filter((m) => m.status === 'concluida').length },
  ];

  const iniciarServico = (m: Maintenance) => {
    if (!pode) {
      notify('Apenas o prestador responsável pode iniciar serviços.', 'error');
      return;
    }
    update('maintenances', m.id, { status: 'em_andamento' });
    log('Iniciou serviço', `${m.titulo} · ${m.local}`);
    notify(`Serviço iniciado: ${m.titulo}.`);
  };

  const abrirHorarios = (m: Maintenance) => {
    setSelecionada(m);
    setInicio(nowTime());
    setTermino('');
    setModal('horarios');
  };

  const salvarHorarios = () => {
    if (!selecionada || !pode) return;
    if (!inicio) {
      notify('Informe o horário de início.', 'error');
      return;
    }
    let descricao = definirLinha(selecionada.descricao, 'Início:', `${fmtDate(hoje)} às ${inicio}`);
    if (termino) descricao = definirLinha(descricao, 'Término:', `${fmtDate(hoje)} às ${termino}`);
    update('maintenances', selecionada.id, {
      descricao,
      status: termino ? 'concluida' : 'em_andamento',
    });
    log('Registrou horários da ordem de serviço', `${selecionada.titulo} · início ${inicio}${termino ? ` · término ${termino}` : ''}`);
    notify(termino ? 'Término registrado. Ordem concluída.' : 'Horário de início registrado.');
    setModal(null);
    setSelecionada(null);
  };

  const abrirFotos = (m: Maintenance) => {
    if (!pode) {
      notify('Apenas o prestador responsável pode enviar fotos.', 'error');
      return;
    }
    setOrdemFotos(m);
    setArquivos([]);
  };

  const confirmarFotos = async () => {
    if (!ordemFotos || !arquivos.length) return;
    const enviados = await uploadFiles('maintenances', ordemFotos.id, arquivos);
    if (enviados) {
      update('maintenances', ordemFotos.id, { fotos: ordemFotos.fotos + enviados });
      log('Enviou fotos da ordem de serviço', `${ordemFotos.titulo} · ${enviados} foto(s)`);
    }
    setOrdemFotos(null);
    setArquivos([]);
  };

  const abrirRelatorio = (m: Maintenance) => {
    setSelecionada(m);
    const existente = m.descricao.split('\n').find((linha) => linha.startsWith('Relatório:'));
    setRelatorio(existente ? existente.replace('Relatório:', '').trim() : '');
    setModal('relatorio');
  };

  const salvarRelatorio = () => {
    if (!selecionada || !pode) return;
    if (!relatorio.trim()) {
      notify('Escreva o texto do relatório antes de salvar.', 'error');
      return;
    }
    update('maintenances', selecionada.id, {
      descricao: definirLinha(selecionada.descricao, 'Relatório:', relatorio.trim()),
    });
    log('Anexou relatório da ordem de serviço', `${selecionada.titulo} · ${relatorio.trim().slice(0, 80)}`);
    notify('Relatório anexado à ordem de serviço.');
    setModal(null);
    setSelecionada(null);
    setRelatorio('');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Portal do prestador"
        title="Meus serviços"
        subtitle={`Olá, ${session?.name ?? 'prestador'}. Acompanhe suas ordens de serviço e registre a execução.`}
        action={
          <Badge tone={pode ? 'green' : 'slate'} className="gap-1.5">
            <Wrench size={13} />
            {pode ? 'Prestador' : 'Somente leitura'}
          </Badge>
        }
      />

      {!pode && (
        <Card className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Ações de execução disponíveis apenas para prestadores, síndico e administrador.
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ordens atribuídas" value={ordens.length} icon={<ClipboardList size={18} />} tone="blue" />
        <StatCard label="Em andamento" value={ordens.filter((m) => m.status === 'em_andamento').length} icon={<Play size={18} />} tone="amber" />
        <StatCard label="Concluídas" value={ordens.filter((m) => m.status === 'concluida').length} icon={<CheckCircle2 size={18} />} tone="green" />
        <StatCard label="Previsões para hoje" value={state.maintenances.filter((m) => m.previsao === hoje).length} icon={<CalendarDays size={18} />} tone="violet" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionTitle title="Ordens de serviço atribuídas" />
          <Tabs items={abas} active={filtro} onChange={setFiltro} />

          {lista.length ? (
            <div className="space-y-3">
              {lista.map((m) => {
                const info = statusInfo[m.status];
                return (
                  <Card key={m.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-900">{m.titulo}</h2>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <MapPin size={13} /> {m.local} · Responsável: {m.prestador}
                        </p>
                      </div>
                      <Badge tone={info.tone}>{info.texto}</Badge>
                    </div>

                    <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{m.descricao || 'Sem descrição adicional.'}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5"><Clock size={13} /> Aberta em {fmtShort(m.abertaEm)}</span>
                      <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} /> Previsão: {fmtDate(m.previsao)}</span>
                      <span className="inline-flex items-center gap-1.5"><Camera size={13} /> {m.fotos} foto(s)</span>
                    </div>
                    {state.attachments.filter((a) => a.entidade === 'maintenances' && a.registroId === m.id).length > 0 && (
                      <div className="mt-3 flex gap-2">
                        {state.attachments.filter((a) => a.entidade === 'maintenances' && a.registroId === m.id).slice(0, 4).map((a) => (
                          <a key={a.id} href={a.dataUrl} target="_blank" rel="noreferrer"><img src={a.dataUrl} alt={a.nome} className="h-14 w-14 rounded-lg object-cover ring-1 ring-slate-200" /></a>
                        ))}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                      <Button size="sm" variant="secondary" icon={<Play size={14} />} onClick={() => iniciarServico(m)} disabled={!pode || m.status !== 'aberta'}>Iniciar serviço</Button>
                      <Button size="sm" variant="secondary" icon={<Clock size={14} />} onClick={() => abrirHorarios(m)} disabled={!pode}>Registrar início/término</Button>
                      <Button size="sm" variant="secondary" icon={<Camera size={14} />} onClick={() => abrirFotos(m)} disabled={!pode}>Enviar fotos</Button>
                      <Button size="sm" variant="secondary" icon={<FileText size={14} />} onClick={() => abrirRelatorio(m)} disabled={!pode}>Anexar relatório</Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Empty icon={<ClipboardList size={22} />} title="Nenhuma ordem neste filtro" text="Selecione outra aba para ver mais serviços." />
          )}
        </div>

        <div className="space-y-4">
          <SectionTitle title="Agenda de atendimentos" />
          <Card className="p-5">
            {agenda.length ? (
              <div className="space-y-3">
                {agenda.map((m) => (
                  <div key={m.id} className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <span className="text-[11px] font-bold">{fmtShort(m.previsao)}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">{m.titulo}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">{m.local}</p>
                      <p className="mt-1 text-[10px] font-semibold text-brand-600">{statusInfo[m.status].texto}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Nenhum atendimento programado para os próximos dias.</p>
            )}
          </Card>

          <Card className="bg-brand-900 p-5 text-white">
            <p className="text-[11px] font-bold uppercase tracking-[.14em] text-brand-100">Resumo do dia</p>
            <p className="mt-2 text-sm text-brand-50">
              {ordens.filter((m) => m.status === 'em_andamento').length} serviço(s) em andamento e {ordens.filter((m) => m.status === 'aberta').length} aguardando início.
            </p>
            <div className="mt-4 flex items-center gap-2 border-t border-white/15 pt-4 text-xs text-brand-100">
              <Camera size={14} /> {ordens.reduce((total, m) => total + m.fotos, 0)} foto(s) enviadas no total
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={modal === 'horarios'}
        onClose={() => { setModal(null); setSelecionada(null); }}
        title="Registrar início/término"
        subtitle={selecionada?.titulo}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setModal(null); setSelecionada(null); }}>Cancelar</Button>
            <Button icon={<Clock size={16} />} onClick={salvarHorarios} disabled={!pode}>Salvar horários</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Início" hint="Horário em que o serviço foi iniciado.">
            <input type="time" className={inputClass} value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </Field>
          <Field label="Término (opcional)" hint="Ao informar, a ordem será concluída.">
            <input type="time" className={inputClass} value={termino} onChange={(e) => setTermino(e.target.value)} />
          </Field>
        </div>
        <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Data de referência: {fmtDate(hoje)}. Os horários ficam registrados na descrição da ordem e na auditoria.
        </p>
      </Modal>

      <Modal
        open={modal === 'relatorio'}
        onClose={() => { setModal(null); setSelecionada(null); }}
        title="Anexar relatório"
        subtitle={selecionada?.titulo}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setModal(null); setSelecionada(null); }}>Cancelar</Button>
            <Button icon={<FileText size={16} />} onClick={salvarRelatorio} disabled={!pode}>Salvar relatório</Button>
          </>
        }
      >
        <Field label="Relatório de execução" hint="O texto será salvo na descrição da ordem de serviço.">
          <textarea
            className={`${inputClass} min-h-32 resize-y`}
            value={relatorio}
            onChange={(e) => setRelatorio(e.target.value)}
            placeholder="Descreva o serviço executado, materiais utilizados e recomendações."
          />
        </Field>
      </Modal>

      <Modal
        open={!!ordemFotos}
        onClose={() => setOrdemFotos(null)}
        title="Enviar fotos do serviço"
        subtitle={ordemFotos?.titulo}
        footer={<><Button variant="secondary" onClick={() => setOrdemFotos(null)}>Cancelar</Button><Button icon={<Camera size={16} />} onClick={confirmarFotos} disabled={!arquivos.length}>Enviar fotos</Button></>}
      >
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-brand-300 bg-brand-50/50 px-4 py-8 text-center text-sm font-semibold text-brand-700">
          <Camera size={28} /> Selecione fotos (JPG/PNG, até 4 MB cada)
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => setArquivos(Array.from(e.target.files ?? []).slice(0, 5))} />
        </label>
        {arquivos.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {arquivos.map((f, i) => <span key={i} className="rounded-md bg-slate-100 px-2 py-1 text-[11px] text-slate-600">{f.name}</span>)}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Alias para a rota 'servicos'. */
export const ServicosPage = PrestadorPage;
