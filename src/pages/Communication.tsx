import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle, ArrowLeft, Bell, CalendarDays, Check, CheckCheck, Clock, Download, FileText,
  Image as ImageIcon, Info, MapPin, Megaphone, Paperclip, Pin, Plus, Search, Send,
  ShieldAlert, Sparkles, Users, Vote, X,
} from 'lucide-react';
import { avisoIA, classificarOcorrencia } from '../ai';
import { extensaoDoArquivo, formatarTamanho, tamanhoEmBytes } from '../anexos';
import { useApp } from '../store';
import type { ChatMessage, Notice, Occurrence, Poll, PollOption, Role } from '../types';
import {
  Avatar, Badge, Button, Card, Empty, Field, Modal, PageHeader, Progress, Tabs,
  inputClass, type Tone,
} from '../ui';
import { addDays, fmtDate, fmtShort, nowTime, statusTone, todayISO, uid } from '../utils';

const isManager = (role?: Role) => role === 'sindico' || role === 'admin';

const noticeTone = (categoria: Notice['categoria']): Tone =>
  ({ Aviso: 'blue', Convocação: 'violet', Manutenção: 'amber', Segurança: 'red' } as Record<Notice['categoria'], Tone>)[categoria];

const prioridadeTone = (prioridade: Occurrence['prioridade']): Tone =>
  prioridade === 'alta' ? 'red' : prioridade === 'media' ? 'amber' : 'slate';

const prioridadeLabel = (prioridade: Occurrence['prioridade']) =>
  prioridade === 'alta' ? 'Alta' : prioridade === 'media' ? 'Média' : 'Baixa';

const occurrenceStatusLabel = (status: Occurrence['status']) =>
  status === 'aberta' ? 'Aberta' : status === 'em_andamento' ? 'Em andamento' : 'Resolvida';

/* -------------------------------------------------------------------------- */
/* Comunicados                                                                 */
/* -------------------------------------------------------------------------- */

type CatFiltro = 'Todos' | Notice['categoria'];
const CATEGORIAS: Notice['categoria'][] = ['Aviso', 'Convocação', 'Manutenção', 'Segurança'];
const DESTINOS = ['Todos', 'Bloco A', 'Bloco B', 'Bloco C'];

export function ComunicadosPage() {
  const { state, session, add, update, log, notify } = useApp();
  const [categoria, setCategoria] = useState<CatFiltro>('Todos');
  const [destino, setDestino] = useState('Todos');
  const [busca, setBusca] = useState('');
  const [detalhe, setDetalhe] = useState<Notice | null>(null);
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState<{ titulo: string; corpo: string; categoria: Notice['categoria']; destino: string }>({
    titulo: '', corpo: '', categoria: 'Aviso', destino: 'Todos',
  });

  const uidUser = session?.userId ?? '';
  const gestor = isManager(session?.role);

  const lista = useMemo(() => {
    const alvo = destino === 'Meu bloco' ? `Bloco ${session?.block ?? ''}` : destino;
    const q = busca.trim().toLowerCase();
    return state.notices
      .filter((n) => {
        if (categoria !== 'Todos' && n.categoria !== categoria) return false;
        if (destino !== 'Todos' && !n.destinos.includes(alvo)) return false;
        if (q && !`${n.titulo} ${n.corpo} ${n.autor}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(!!b.fixado) - Number(!!a.fixado) || b.data.localeCompare(a.data));
  }, [state.notices, categoria, destino, busca, session?.block]);

  const naoLidas = state.notices.filter((n) => !n.lidaPor.includes(uidUser)).length;

  const marcarLida = (n: Notice) => {
    if (!session || n.lidaPor.includes(session.userId)) return;
    update('notices', n.id, { lidaPor: [...n.lidaPor, session.userId] });
    log('Marcou comunicado como lido', n.titulo);
    notify('Comunicado marcado como lido.');
  };

  const publicar = (e: FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim() || !form.corpo.trim()) {
      notify('Preencha o título e o texto do comunicado.', 'error');
      return;
    }
    const item: Notice = {
      id: uid(),
      titulo: form.titulo.trim(),
      corpo: form.corpo.trim(),
      categoria: form.categoria,
      autor: session?.name ?? 'Administração',
      data: todayISO(),
      destinos: [form.destino],
      lidaPor: [],
    };
    add('notices', item);
    log('Publicou comunicado', `${item.titulo} · ${item.destinos.join(', ')}`);
    notify('Comunicado publicado com sucesso.');
    setNovo(false);
    setForm({ titulo: '', corpo: '', categoria: 'Aviso', destino: 'Todos' });
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Comunicação"
        title="Comunicados"
        subtitle="Avisos, convocações e informações oficiais do condomínio."
        action={gestor && (
          <Button icon={<Plus size={17} />} onClick={() => setNovo(true)}>Novo comunicado</Button>
        )}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por título, texto ou autor..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={destino} onChange={(e) => setDestino(e.target.value)} className={inputClass} aria-label="Filtrar por destinatário">
          {[...DESTINOS, 'Meu bloco'].map((d) => <option key={d} value={d}>{d === 'Meu bloco' ? `Meu bloco (${session?.block ?? '—'})` : d}</option>)}
        </select>
      </div>

      <Tabs<CatFiltro>
        active={categoria}
        onChange={setCategoria}
        items={[
          { id: 'Todos', label: 'Todos', count: state.notices.length },
          ...CATEGORIAS.map((c) => ({ id: c as CatFiltro, label: c, count: state.notices.filter((n) => n.categoria === c).length })),
        ]}
      />

      <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
        <Bell size={14} className="text-brand-500" />
        <span><strong className="text-slate-700">{lista.length}</strong> comunicado(s) encontrado(s)</span>
        <span className="text-slate-300">·</span>
        <span><strong className="text-slate-700">{naoLidas}</strong> não lido(s) para você</span>
      </div>

      {lista.length === 0 ? (
        <Empty icon={<Megaphone size={22} />} title="Nenhum comunicado encontrado" text="Ajuste os filtros ou a busca para ver outros avisos." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((n) => {
            const lida = n.lidaPor.includes(uidUser);
            return (
              <Card key={n.id} onClick={() => setDetalhe(n)} className="flex flex-col p-5">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={noticeTone(n.categoria)}>{n.categoria}</Badge>
                    {n.fixado && <Badge tone="amber"><Pin size={10} /> Fixado</Badge>}
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">{fmtShort(n.data)}</span>
                </div>
                <h2 className="text-sm font-bold leading-snug text-slate-900">{n.titulo}</h2>
                <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-500">{n.corpo}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {n.destinos.map((d) => <span key={d} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">{d}</span>)}
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar name={n.autor} size={24} />
                    <span className="truncate text-[11px] text-slate-500">{n.autor}</span>
                  </div>
                  <span className={`flex shrink-0 items-center gap-1 text-[11px] font-semibold ${lida ? 'text-emerald-600' : 'text-brand-600'}`}>
                    {lida ? <CheckCheck size={13} /> : <Bell size={13} />}
                    {lida ? 'Lido' : 'Não lido'}
                  </span>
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
        subtitle={detalhe ? `${detalhe.categoria} · ${detalhe.autor} · ${fmtDate(detalhe.data)}` : undefined}
        footer={detalhe && (
          <>
            <Button variant="secondary" onClick={() => setDetalhe(null)}>Fechar</Button>
            {!detalhe.lidaPor.includes(uidUser) && (
              <Button icon={<CheckCheck size={15} />} onClick={() => marcarLida(detalhe)}>Marcar como lido</Button>
            )}
          </>
        )}
      >
        {detalhe && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={noticeTone(detalhe.categoria)}>{detalhe.categoria}</Badge>
              {detalhe.fixado && <Badge tone="amber"><Pin size={10} /> Fixado</Badge>}
              <span className="flex items-center gap-1 text-xs text-slate-500"><Clock size={13} /> {fmtDate(detalhe.data)}</span>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{detalhe.corpo}</div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-600">Destinatários</p>
              <div className="flex flex-wrap gap-1.5">{detalhe.destinos.map((d) => <Badge key={d} tone="slate"><Users size={10} /> {d}</Badge>)}</div>
            </div>
            <p className="text-[11px] text-slate-400">Publicado por {detalhe.autor}</p>
          </div>
        )}
      </Modal>

      <Modal
        open={novo}
        onClose={() => setNovo(false)}
        title="Novo comunicado"
        subtitle="O aviso ficará visível para os destinatários escolhidos."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNovo(false)}>Cancelar</Button>
            <Button type="submit" form="form-comunicado" icon={<Send size={15} />}>Publicar comunicado</Button>
          </>
        }
      >
        <form id="form-comunicado" onSubmit={publicar} className="space-y-4">
          <Field label="Título">
            <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className={inputClass} placeholder="Ex.: Manutenção do elevador" />
          </Field>
          <Field label="Texto do comunicado">
            <textarea rows={5} value={form.corpo} onChange={(e) => setForm({ ...form, corpo: e.target.value })} className={inputClass} placeholder="Descreva o aviso com detalhes..." />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Categoria">
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value as Notice['categoria'] })} className={inputClass}>
                {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Destinatários">
              <select value={form.destino} onChange={(e) => setForm({ ...form, destino: e.target.value })} className={inputClass}>
                {DESTINOS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
          </div>
          <div className="rounded-xl bg-brand-50 px-3 py-2.5 text-[11px] leading-relaxed text-brand-700">
            <Info size={13} className="mr-1 inline" /> A publicação fica registrada na auditoria do condomínio.
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mensagens                                                                   */
/* -------------------------------------------------------------------------- */

type Conversa = {
  key: string;
  titulo: string;
  msgs: ChatMessage[];
  unread: number;
  ultima: ChatMessage;
};

export function MensagensPage() {
  const { state, session, add, update, log, notify, uploadAnexo } = useApp();
  const [ativo, setAtivo] = useState<string | null>(null);
  const [mobileChat, setMobileChat] = useState(false);
  const [texto, setTexto] = useState('');
  const [arquivoAnexo, setArquivoAnexo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const inputAnexo = useRef<HTMLInputElement>(null);

  const uidUser = session?.userId ?? '';
  const nomeUser = session?.name ?? '';

  const conversas = useMemo<Conversa[]>(() => {
    const visiveis = state.messages.filter(
      (m) => m.para === uidUser || m.de === nomeUser || session?.role === 'admin',
    );
    const mapa = new Map<string, ChatMessage[]>();
    visiveis.forEach((m) => {
      const key = m.grupo || m.de;
      const lista = mapa.get(key) ?? [];
      lista.push(m);
      mapa.set(key, lista);
    });
    return Array.from(mapa, ([key, msgs]) => {
      const ordenadas = [...msgs].sort((a, b) => `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`));
      return {
        key,
        titulo: key,
        msgs: ordenadas,
        unread: ordenadas.filter((m) => !m.lida && m.para === uidUser).length,
        ultima: ordenadas[ordenadas.length - 1],
      };
    }).sort((a, b) => `${b.ultima.data} ${b.ultima.hora}`.localeCompare(`${a.ultima.data} ${a.ultima.hora}`));
  }, [state.messages, uidUser, nomeUser, session?.role]);

  const selecionada = conversas.find((c) => c.key === ativo) ?? conversas[0] ?? null;
  const totalUnread = conversas.reduce((acc, c) => acc + c.unread, 0);

  const selecionar = (c: Conversa) => {
    setAtivo(c.key);
    setMobileChat(true);
    setArquivoAnexo(null);
    const naoLidas = c.msgs.filter((m) => !m.lida && m.para === uidUser);
    naoLidas.forEach((m) => update('messages', m.id, { lida: true }));
    if (naoLidas.length > 0) {
      log('Visualizou mensagens', c.titulo);
      notify(`${naoLidas.length} mensagem(ns) marcada(s) como lida(s).`, 'info');
    }
  };

  const escolherAnexo = (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (arquivo) setArquivoAnexo(arquivo);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if ((!texto.trim() && !arquivoAnexo) || !selecionada || !session || enviando) return;
    const para = selecionada.msgs.find((m) => m.para !== uidUser)?.para ?? selecionada.key;
    const msgId = uid();
    const anexoId = arquivoAnexo ? uid() : undefined;
    const nomeArquivo = arquivoAnexo?.name.slice(0, 160);
    if (arquivoAnexo && anexoId) {
      setEnviando(true);
      const anexo = await uploadAnexo('messages', msgId, arquivoAnexo, anexoId);
      if (!anexo) {
        setEnviando(false);
        return;
      }
    }
    const msg: ChatMessage = {
      id: msgId,
      de: session.name,
      para,
      texto: texto.trim(),
      data: todayISO(),
      hora: nowTime(),
      grupo: selecionada.key,
      lida: true,
      ...(nomeArquivo ? { anexo: nomeArquivo, anexoId } : {}),
    };
    add('messages', msg);
    log('Enviou mensagem', `${selecionada.titulo}${nomeArquivo ? ` · anexo ${nomeArquivo}` : ''}`);
    notify(nomeArquivo ? 'Mensagem com anexo enviada.' : 'Mensagem enviada.');
    setTexto('');
    setArquivoAnexo(null);
    setEnviando(false);
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Comunicação"
        title="Mensagens"
        subtitle="Converse com a administração, a portaria e os vizinhos."
      />
      <Card className="overflow-hidden">
        <div className="grid min-h-[560px] md:grid-cols-[280px_minmax(0,1fr)]">
          <div className={`${mobileChat ? 'hidden' : 'flex'} flex-col border-slate-100 bg-slate-50/60 md:flex md:border-r`}>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-bold text-slate-800">Conversas</p>
              {totalUnread > 0 && <Badge tone="red">{totalUnread} não lidas</Badge>}
            </div>
            <div className="flex-1 overflow-y-auto">
              {conversas.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-400">Nenhuma conversa disponível.</p>
              ) : conversas.map((c) => (
                <button
                  key={c.key}
                  onClick={() => selecionar(c)}
                  className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3.5 text-left transition last:border-0 ${(selecionada?.key === c.key) ? 'bg-brand-50/70' : 'hover:bg-white'}`}
                >
                  <Avatar name={c.titulo} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-800">{c.titulo}</span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">{c.ultima.texto || (c.ultima.anexo ? `Anexo: ${c.ultima.anexo}` : '')}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[10px] text-slate-400">{fmtShort(c.ultima.data)}</span>
                    {c.unread > 0 && <Badge tone="red">{c.unread}</Badge>}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className={`${mobileChat ? 'flex' : 'hidden'} min-w-0 flex-col md:flex`}>
            {selecionada ? (
              <>
                <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                  <button onClick={() => setMobileChat(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Voltar às conversas"><ArrowLeft size={18} /></button>
                  <Avatar name={selecionada.titulo} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{selecionada.titulo}</p>
                    <p className="truncate text-[11px] text-slate-400">{selecionada.msgs.length} mensagem(ns) · {fmtShort(selecionada.ultima.data)}</p>
                  </div>
                  <button onClick={() => inputAnexo.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50" title="Anexar arquivo (PDF, imagem, texto ou Office, até 5 MB)">
                    <Paperclip size={15} /><span className="hidden sm:inline">Anexar</span>
                  </button>
                  <input ref={inputAnexo} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*" className="hidden" onChange={escolherAnexo} aria-label="Escolher arquivo para anexar" />
                </header>

                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
                  {selecionada.msgs.map((m) => {
                    const meu = m.de === nomeUser;
                    const anexo = m.anexoId ? state.attachments.find((a) => a.id === m.anexoId) : undefined;
                    return (
                      <div key={m.id} className={`flex ${meu ? 'justify-end' : 'justify-start'}`}>
                        {!meu && <Avatar name={m.de} size={28} className="mr-2 self-end" />}
                        <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${meu ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-700'}`}>
                          {!meu && <p className="mb-1 text-[10px] font-bold text-brand-600">{m.de}</p>}
                          {m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
                          {anexo && (
                            anexo.mime.startsWith('image/') ? (
                              <a href={anexo.dataUrl} download={anexo.nome} className={`mt-1 block overflow-hidden rounded-xl ring-1 ${meu ? 'ring-white/25' : 'ring-slate-200'}`} title={`Baixar ${anexo.nome}`}>
                                <img src={anexo.dataUrl} alt={anexo.nome} className="max-h-48 w-full object-cover" />
                                <span className={`flex items-center gap-1.5 px-2 py-1.5 text-[10px] font-semibold ${meu ? 'bg-white/10 text-blue-50' : 'bg-slate-50 text-slate-600'}`}>
                                  <ImageIcon size={11} /> {anexo.nome} · {formatarTamanho(tamanhoEmBytes(anexo.dataUrl))}
                                </span>
                              </a>
                            ) : (
                              <a href={anexo.dataUrl} download={anexo.nome} className={`mt-2 flex max-w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${meu ? 'border-white/25 bg-white/10 text-white hover:bg-white/20' : 'border-slate-200 bg-slate-50 text-brand-700 hover:bg-slate-100'}`} title={`Baixar ${anexo.nome}`}>
                                <FileText size={15} className="shrink-0" />
                                <span className="min-w-0 flex-1 truncate">
                                  {anexo.nome}
                                  <span className={`block text-[10px] font-normal ${meu ? 'text-blue-100' : 'text-slate-400'}`}>{extensaoDoArquivo(anexo.nome, anexo.mime)} · {formatarTamanho(tamanhoEmBytes(anexo.dataUrl))}</span>
                                </span>
                                <Download size={14} className="shrink-0" />
                              </a>
                            )
                          )}
                          {!anexo && m.anexo && <p className="mt-1 flex items-center gap-1 text-[11px] opacity-80"><Paperclip size={11} /> {m.anexo}</p>}
                          <p className={`mt-1 text-[10px] ${meu ? 'text-blue-100' : 'text-slate-400'}`}>{m.hora} · {fmtShort(m.data)}{meu ? ' · Enviada' : ''}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {arquivoAnexo && (
                  <div className="flex items-center gap-2 border-t border-slate-100 bg-brand-50/60 px-3 py-2 text-xs text-brand-800">
                    <Paperclip size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{arquivoAnexo.name} · {formatarTamanho(arquivoAnexo.size)}</span>
                    <button type="button" onClick={() => setArquivoAnexo(null)} className="rounded-lg p-1 text-brand-700 hover:bg-brand-100" aria-label="Remover anexo" title="Remover anexo"><X size={14} /></button>
                  </div>
                )}
                <form onSubmit={(e) => void enviar(e)} className="flex items-center gap-2 border-t border-slate-100 bg-white p-3">
                  <input value={texto} onChange={(e) => setTexto(e.target.value)} className={inputClass} placeholder={arquivoAnexo ? 'Escreva uma legenda (opcional)...' : 'Escreva sua mensagem...'} aria-label="Mensagem" />
                  <Button type="submit" icon={<Send size={16} />} disabled={(!texto.trim() && !arquivoAnexo) || enviando} className="shrink-0">{enviando ? 'Enviando...' : 'Enviar'}</Button>
                </form>
              </>
            ) : (
              <Empty icon={<Paperclip size={22} />} title="Selecione uma conversa" text="Escolha um grupo na lista para começar a conversar." />
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Enquetes                                                                    */
/* -------------------------------------------------------------------------- */

type PollFiltro = 'abertas' | 'encerradas' | 'todas';

export function EnquetesPage() {
  const { state, session, add, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<PollFiltro>('abertas');
  const [criar, setCriar] = useState(false);
  const [form, setForm] = useState<{ titulo: string; descricao: string; opcoes: string[]; prazo: string; tipo: Poll['tipo'] }>({
    titulo: '', descricao: '', opcoes: ['', '', ''], prazo: addDays(todayISO(), 7), tipo: 'enquete',
  });

  const uidUser = session?.userId ?? '';
  const gestor = isManager(session?.role);

  const lista = state.polls
    .filter((p) => (filtro === 'todas' ? true : filtro === 'abertas' ? p.status === 'aberta' : p.status === 'encerrada'))
    .sort((a, b) => b.encerramento.localeCompare(a.encerramento));

  const votar = (p: Poll, opcao: PollOption) => {
    if (!session) return;
    if (p.status !== 'aberta') {
      notify('Esta votação já foi encerrada.', 'error');
      return;
    }
    if (p.tipo === 'votacao') {
      notify('Votação oficial: participe da assembleia. Esta área é apenas informativa.', 'error');
      return;
    }
    if (!p.elegiveis.includes(session.role)) {
      notify('Seu perfil não está habilitado para votar nesta enquete.', 'error');
      return;
    }
    update('polls', p.id, { votos: { ...p.votos, [uidUser]: opcao.id } });
    log('Registrou voto em enquete', `${p.titulo} · ${opcao.texto}`);
    notify('Voto registrado com sucesso!');
  };

  const criarEnquete = (e: FormEvent) => {
    e.preventDefault();
    const opcoes = form.opcoes.map((t) => t.trim()).filter(Boolean);
    if (!form.titulo.trim() || opcoes.length < 2 || !form.prazo) {
      notify('Informe o título, ao menos duas opções e o prazo.', 'error');
      return;
    }
    if (form.prazo < todayISO()) {
      notify('O prazo da enquete não pode ser no passado.', 'error');
      return;
    }
    const item: Poll = {
      id: uid(),
      titulo: form.titulo.trim(),
      descricao: form.descricao.trim(),
      opcoes: opcoes.map((texto, i) => ({ id: `o${i + 1}`, texto })),
      encerramento: form.prazo,
      status: 'aberta',
      votos: {},
      tipo: form.tipo,
      elegiveis: ['sindico', 'morador', 'admin'],
    };
    add('polls', item);
    log('Criou enquete', `${item.titulo} · ${item.tipo}`);
    notify('Enquete criada com sucesso.');
    setCriar(false);
    setForm({ titulo: '', descricao: '', opcoes: ['', '', ''], prazo: addDays(todayISO(), 7), tipo: 'enquete' });
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Comunicação"
        title="Enquetes e votações"
        subtitle="Opiniões informais e deliberações oficiais do condomínio."
        action={gestor && <Button icon={<Plus size={17} />} onClick={() => setCriar(true)}>Criar enquete</Button>}
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <p><strong>Votação oficial ≠ enquete informal.</strong> Deliberações oficiais de assembleia acontecem presencialmente ou conforme a convenção, com ata e quórum. As enquetes deste painel servem apenas para levantar opiniões; não substituem a votação da assembleia.</p>
      </div>

      <Tabs<PollFiltro>
        active={filtro}
        onChange={setFiltro}
        items={[
          { id: 'abertas', label: 'Abertas', count: state.polls.filter((p) => p.status === 'aberta').length },
          { id: 'encerradas', label: 'Encerradas', count: state.polls.filter((p) => p.status === 'encerrada').length },
          { id: 'todas', label: 'Todas', count: state.polls.length },
        ]}
      />

      {lista.length === 0 ? (
        <Empty icon={<Vote size={22} />} title="Nenhuma enquete por aqui" text="Quando uma enquete for publicada, ela aparecerá nesta lista." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {lista.map((p) => {
            const total = Object.keys(p.votos).length;
            const meuVoto = p.votos[uidUser];
            const podeVotar = p.status === 'aberta' && p.tipo === 'enquete' && p.elegiveis.includes(session?.role ?? ('morador' as Role));
            return (
              <Card key={p.id} className="flex flex-col p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={p.tipo === 'votacao' ? 'violet' : 'blue'}>
                      {p.tipo === 'votacao' ? <ShieldAlert size={10} /> : <Vote size={10} />}
                      {p.tipo === 'votacao' ? 'Votação oficial' : 'Enquete informal'}
                    </Badge>
                    <Badge tone={p.status === 'aberta' ? 'green' : 'slate'}>{p.status === 'aberta' ? 'Aberta' : 'Encerrada'}</Badge>
                  </div>
                  <span className="flex items-center gap-1 text-[11px] text-slate-400"><CalendarDays size={12} /> Até {fmtDate(p.encerramento)}</span>
                </div>

                <h2 className="text-sm font-bold text-slate-900">{p.titulo}</h2>
                {p.descricao && <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{p.descricao}</p>}

                {p.tipo === 'votacao' && (
                  <div className="mt-3 flex gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-[11px] leading-relaxed text-violet-800">
                    <Info size={14} className="mt-0.5 shrink-0" />
                    <span>Esta é uma deliberação oficial de assembleia. O resultado válido é o registrado em ata — enquetes online não têm valor deliberativo.</span>
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  {p.opcoes.map((o, index) => {
                    const votos = Object.values(p.votos).filter((v) => v === o.id).length;
                    const pct = total ? Math.round((votos / total) * 100) : 0;
                    const escolhida = meuVoto === o.id;
                    return (
                      <div key={o.id} className={`rounded-xl border p-3 ${escolhida ? 'border-brand-400 bg-brand-50/60' : 'border-slate-200 bg-white'}`}>
                        <div className="flex items-center gap-2">
                          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[11px] font-bold ${escolhida ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{String.fromCharCode(65 + index)}</span>
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700">{o.texto}</span>
                          {escolhida && <Check size={14} className="shrink-0 text-brand-600" />}
                          <Button size="sm" variant={escolhida ? 'success' : 'secondary'} disabled={!podeVotar} onClick={() => votar(p, o)}>
                            {escolhida ? 'Seu voto' : 'Votar'}
                          </Button>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <Progress value={pct} className="flex-1" />
                          <span className="w-14 shrink-0 text-right text-[11px] font-semibold text-slate-500">{pct}% · {votos}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                  <span>{total} voto(s) registrado(s)</span>
                  <span>Elegíveis: {p.elegiveis.map((r) => (r === 'morador' ? 'Moradores' : r === 'sindico' ? 'Síndico' : 'Admin')).join(', ')}</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={criar}
        onClose={() => setCriar(false)}
        title="Criar enquete"
        subtitle="Defina as opções e o prazo para a participação."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCriar(false)}>Cancelar</Button>
            <Button type="submit" form="form-enquete" icon={<Plus size={15} />}>Publicar enquete</Button>
          </>
        }
      >
        <form id="form-enquete" onSubmit={criarEnquete} className="space-y-4">
          <Field label="Título">
            <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className={inputClass} placeholder="Ex.: Cor da fachada" />
          </Field>
          <Field label="Descrição">
            <textarea rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className={inputClass} placeholder="Explique o objetivo da enquete..." />
          </Field>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-600">Opções (mínimo 2)</p>
            <div className="space-y-2">
              {form.opcoes.map((op, i) => (
                <input key={i} value={op} onChange={(e) => setForm({ ...form, opcoes: form.opcoes.map((x, idx) => (idx === i ? e.target.value : x)) })} className={inputClass} placeholder={`Opção ${String.fromCharCode(65 + i)}`} />
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prazo (encerramento)">
              <input type="date" value={form.prazo} onChange={(e) => setForm({ ...form, prazo: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Tipo">
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as Poll['tipo'] })} className={inputClass}>
                <option value="enquete">Enquete informal</option>
                <option value="votacao">Votação oficial de assembleia</option>
              </select>
            </Field>
          </div>
          {form.tipo === 'votacao' ? (
            <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>Votações oficiais exigem assembleia, quórum e ata. Este item ficará apenas informativo e não aceitará votos pelo aplicativo.</span>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500"><Info size={13} className="mr-1 inline" /> Resultados informais, sem valor deliberativo.</div>
          )}
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Ocorrências                                                                 */
/* -------------------------------------------------------------------------- */

type OccFiltro = 'todas' | Occurrence['status'];
const OC_CATEGORIAS = ['Manutenção', 'Iluminação', 'Convivência', 'Segurança', 'Portaria', 'Outros'];

export function OcorrenciasPage() {
  const { state, session, add, update, log, notify, uploadFiles } = useApp();
  const [filtro, setFiltro] = useState<OccFiltro>('todas');
  const [prioridade, setPrioridade] = useState('Todas');
  const [detalhe, setDetalhe] = useState<Occurrence | null>(null);
  const [resposta, setResposta] = useState('');
  const [registrar, setRegistrar] = useState(false);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [form, setForm] = useState<{
    titulo: string; descricao: string; local: string; categoria: string;
    prioridade: Occurrence['prioridade']; fotos: number;
  }>({ titulo: '', descricao: '', local: '', categoria: 'Manutenção', prioridade: 'media', fotos: 0 });

  const sugestaoIA = classificarOcorrencia(form.titulo, form.descricao, form.local);
  const gestor = isManager(session?.role);

  const lista = state.occurrences
    .filter((o) => filtro === 'todas' || o.status === filtro)
    .filter((o) => prioridade === 'Todas' || o.prioridade === prioridade)
    .sort((a, b) => b.data.localeCompare(a.data));

  const abrir = (o: Occurrence) => {
    setDetalhe(o);
    setResposta(o.resposta ?? '');
  };

  const enviarResposta = () => {
    if (!detalhe || !resposta.trim()) {
      notify('Escreva uma resposta antes de enviar.', 'error');
      return;
    }
    update('occurrences', detalhe.id, { resposta: resposta.trim() });
    log('Respondeu ocorrência', `${detalhe.titulo} · ${resposta.trim().slice(0, 60)}`);
    notify('Resposta registrada e enviada ao solicitante.');
    setDetalhe({ ...detalhe, resposta: resposta.trim() });
  };

  const alterarStatus = (o: Occurrence, status: Occurrence['status']) => {
    if (o.status === status) return;
    update('occurrences', o.id, { status });
    log('Alterou status da ocorrência', `${o.titulo} → ${occurrenceStatusLabel(status)}`);
    notify(`Status alterado para ${occurrenceStatusLabel(status).toLowerCase()}.`);
    setDetalhe({ ...o, status });
  };

  const registrarOcorrencia = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim() || !form.descricao.trim() || !form.local.trim()) {
      notify('Preencha título, descrição e local da ocorrência.', 'error');
      return;
    }
    const item: Occurrence = {
      id: uid(),
      titulo: form.titulo.trim(),
      descricao: form.descricao.trim(),
      local: form.local.trim(),
      categoria: form.categoria,
      status: 'aberta',
      prioridade: form.prioridade,
      autor: session?.name ?? 'Morador',
      unidade: session?.block && session?.unit ? `${session.block}-${session.unit}` : (session?.unit ?? '—'),
      data: todayISO(),
      fotos: arquivos.length || form.fotos,
    };
    add('occurrences', item);
    log('Registrou ocorrência', `${item.titulo} · ${item.local}`);
    if (arquivos.length) {
      setEnviando(true);
      await uploadFiles('occurrences', item.id, arquivos);
      setEnviando(false);
    }
    notify('Ocorrência registrada. A administração foi avisada.');
    setRegistrar(false);
    setArquivos([]);
    setForm({ titulo: '', descricao: '', local: '', categoria: 'Manutenção', prioridade: 'media', fotos: 0 });
  };

  return (
    <div className="animate-fadeUp">
      <PageHeader
        eyebrow="Comunicação"
        title="Ocorrências"
        subtitle="Registre problemas e acompanhe o atendimento da administração."
        action={!gestor && (
          <Button icon={<Plus size={17} />} onClick={() => setRegistrar(true)}>Registrar ocorrência</Button>
        )}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
        <div className="relative">
          <select value={prioridade} onChange={(e) => setPrioridade(e.target.value)} className={`${inputClass} pl-9`} aria-label="Filtrar por prioridade">
            <option value="Todas">Todas as prioridades</option>
            <option value="baixa">Baixa</option>
            <option value="media">Média</option>
            <option value="alta">Alta</option>
          </select>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        </div>
        <div className="rounded-xl bg-white px-3.5 py-2.5 text-xs text-slate-500 ring-1 ring-slate-200">
          <strong className="text-slate-800">{lista.length}</strong> ocorrência(s) · <strong className="text-rose-600">{lista.filter((o) => o.status === 'aberta').length}</strong> aberta(s)
        </div>
      </div>

      <Tabs<OccFiltro>
        active={filtro}
        onChange={setFiltro}
        items={[
          { id: 'todas', label: 'Todas', count: state.occurrences.length },
          { id: 'aberta', label: 'Abertas', count: state.occurrences.filter((o) => o.status === 'aberta').length },
          { id: 'em_andamento', label: 'Em andamento', count: state.occurrences.filter((o) => o.status === 'em_andamento').length },
          { id: 'resolvida', label: 'Resolvidas', count: state.occurrences.filter((o) => o.status === 'resolvida').length },
        ]}
      />

      {lista.length === 0 ? (
        <Empty icon={<AlertTriangle size={22} />} title="Nenhuma ocorrência encontrada" text="Ajuste os filtros ou registre uma nova ocorrência." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((o) => (
            <Card key={o.id} onClick={() => abrir(o)} className="flex flex-col p-5">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={statusTone(o.status) as Tone}>{occurrenceStatusLabel(o.status)}</Badge>
                  <Badge tone={prioridadeTone(o.prioridade)}>{prioridadeLabel(o.prioridade)} prioridade</Badge>
                </div>
                <span className="text-[11px] text-slate-400">{fmtShort(o.data)}</span>
              </div>
              <h2 className="text-sm font-bold text-slate-900">{o.titulo}</h2>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{o.descricao}</p>
              <div className="mt-3 space-y-1.5 text-[11px] text-slate-500">
                <p className="flex items-center gap-1.5"><MapPin size={12} className="shrink-0 text-slate-400" /> {o.local}</p>
                <p className="flex items-center gap-1.5"><FileText size={12} className="shrink-0 text-slate-400" /> {o.categoria} · {o.autor} · {o.unidade}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                <span className="flex items-center gap-1"><ImageIcon size={13} /> {o.fotos} foto(s)</span>
                <span className="font-semibold text-brand-600">{o.resposta ? 'Com resposta' : 'Ver detalhes'}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!detalhe}
        onClose={() => setDetalhe(null)}
        title={detalhe?.titulo ?? ''}
        subtitle={detalhe ? `${detalhe.categoria} · ${occurrenceStatusLabel(detalhe.status)}` : undefined}
        footer={<Button variant="secondary" onClick={() => setDetalhe(null)}>Fechar</Button>}
      >
        {detalhe && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={statusTone(detalhe.status) as Tone}>{occurrenceStatusLabel(detalhe.status)}</Badge>
              <Badge tone={prioridadeTone(detalhe.prioridade)}>{prioridadeLabel(detalhe.prioridade)} prioridade</Badge>
              <Badge tone="slate">{detalhe.categoria}</Badge>
            </div>
            <p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{detalhe.descricao}</p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><p className="text-slate-400">Local</p><p className="mt-0.5 font-semibold text-slate-700">{detalhe.local}</p></div>
              <div><p className="text-slate-400">Registrado em</p><p className="mt-0.5 font-semibold text-slate-700">{fmtDate(detalhe.data)}</p></div>
              <div><p className="text-slate-400">Solicitante</p><p className="mt-0.5 font-semibold text-slate-700">{detalhe.autor}</p></div>
              <div><p className="text-slate-400">Unidade</p><p className="mt-0.5 font-semibold text-slate-700">{detalhe.unidade}</p></div>
              <div><p className="text-slate-400">Fotos anexadas</p><p className="mt-0.5 font-semibold text-slate-700">{detalhe.fotos}</p></div>
            </div>
            {state.attachments.filter((a) => a.entidade === 'occurrences' && a.registroId === detalhe.id).length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold text-slate-700">Imagens enviadas</p>
                <div className="grid grid-cols-3 gap-2">
                  {state.attachments.filter((a) => a.entidade === 'occurrences' && a.registroId === detalhe.id).map((a) => (
                    <a key={a.id} href={a.dataUrl} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg ring-1 ring-slate-200">
                      <img src={a.dataUrl} alt={a.nome} className="h-24 w-full object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}
            {detalhe.resposta && (
              <div className="rounded-xl border border-brand-100 bg-brand-50 p-3.5 text-xs leading-relaxed text-brand-800">
                <p className="mb-1 font-bold">Resposta da administração</p>{detalhe.resposta}
              </div>
            )}
            {gestor && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div>
                  <p className="mb-1.5 text-xs font-bold text-slate-700">Responder ao solicitante</p>
                  <textarea rows={3} value={resposta} onChange={(e) => setResposta(e.target.value)} className={inputClass} placeholder="Escreva a resposta..." />
                  <Button size="sm" className="mt-2" onClick={enviarResposta}>Enviar resposta</Button>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-bold text-slate-700">Alterar status</p>
                  <div className="flex flex-wrap gap-2">
                    {(['aberta', 'em_andamento', 'resolvida'] as Occurrence['status'][]).map((s) => (
                      <Button key={s} size="sm" variant={detalhe.status === s ? 'primary' : 'secondary'} disabled={detalhe.status === s} onClick={() => alterarStatus(detalhe, s)}>
                        {occurrenceStatusLabel(s)}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={registrar}
        onClose={() => setRegistrar(false)}
        title="Registrar ocorrência"
        subtitle="Descreva o problema para a administração."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRegistrar(false)}>Cancelar</Button>
            <Button type="submit" form="form-ocorrencia" icon={<Send size={15} />} disabled={enviando}>{enviando ? 'Enviando...' : 'Enviar ocorrência'}</Button>
          </>
        }
      >
        <form id="form-ocorrencia" onSubmit={registrarOcorrencia} className="space-y-4">
          <Field label="Título">
            <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} className={inputClass} placeholder="Ex.: Vazamento no corredor" />
          </Field>
          <Field label="Descrição">
            <textarea rows={4} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className={inputClass} placeholder="Conte o que aconteceu..." />
          </Field>
          <Field label="Local">
            <input value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} className={inputClass} placeholder="Ex.: Bloco A · 3º andar" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Categoria">
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className={inputClass}>
                {OC_CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Prioridade">
              <select value={form.prioridade} onChange={(e) => setForm({ ...form, prioridade: e.target.value as Occurrence['prioridade'] })} className={inputClass}>
                <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option>
              </select>
            </Field>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
              <ImageIcon size={15} className="text-slate-400" /> Anexar fotos reais ({arquivos.length})
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => setArquivos(Array.from(e.target.files ?? []).slice(0, 5))} />
            </label>
            {arquivos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {arquivos.map((f, i) => <span key={i} className="rounded-md bg-white px-2 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200">{f.name}</span>)}
                <button type="button" onClick={() => setArquivos([])} className="text-[11px] font-semibold text-rose-600 hover:underline">limpar</button>
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400">Imagens JPG/PNG de até 4 MB cada, enviadas para o servidor.</p>
          </div>

          {(form.titulo || form.descricao) && sugestaoIA && (
            <div className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-bold text-violet-800"><Sparkles size={13} /> Sugestão da análise local</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-violet-700">
                    Categoria: <strong>{sugestaoIA.categoria}</strong> · Prioridade: <strong>{sugestaoIA.prioridade === 'alta' ? 'Alta' : sugestaoIA.prioridade === 'media' ? 'Média' : 'Baixa'}</strong> ({Math.round(sugestaoIA.confianca * 100)}% de confiança)
                  </p>
                  <p className="mt-0.5 text-[11px] text-violet-700/80">{sugestaoIA.justificativa}</p>
                </div>
                <Button type="button" size="sm" variant="secondary" onClick={() => setForm((f) => ({ ...f, categoria: sugestaoIA.categoria, prioridade: sugestaoIA.prioridade }))}>Aplicar</Button>
              </div>
              <p className="mt-2 text-[10px] text-violet-700/70">{avisoIA}</p>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
