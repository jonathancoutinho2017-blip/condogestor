import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle, Ban, Camera, Car, CheckCircle2,
  Copy, Eye, History, Package as PackageIcon, PackageCheck,
  PenLine, QrCode, RefreshCw, ScanLine, Search, ShieldCheck, Siren, UserPlus,
  Users, WifiOff,
} from 'lucide-react';
import type { Emergency, Invite, Package, ResidentLookup, Role, Session, Vehicle } from '../types';
import { useNav } from '../nav';
import { useApp } from '../store';
import {
  Badge, Button, Card, Empty, Field, Modal, PageHeader, QRCode, Row,
  SectionTitle, StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import { addDays, fmtDate, fmtShort, nowTime, randomToken, todayISO, uid } from '../utils';

const can = (role: Role | undefined, ...permitidos: Role[]) => !!role && permitidos.includes(role);

const unidadeUsuario = (s: Session | null) => (s ? [s.block, s.unit].filter(Boolean).join('-') : '');

const contem = (texto: string, termo: string) =>
  texto.toLocaleLowerCase('pt-BR').includes(termo.toLocaleLowerCase('pt-BR').trim());

const conviteStatus = (c: Invite): { texto: string; tone: Tone } => {
  if (c.status === 'cancelado') return { texto: 'Cancelado', tone: 'red' };
  if (c.validoAte < todayISO()) return { texto: 'Expirado', tone: 'red' };
  if (c.status === 'usado' || c.usos >= c.maxUsos) return { texto: 'Esgotado', tone: 'slate' };
  return { texto: 'Ativo', tone: 'green' };
};

const conviteAtivo = (c: Invite) => conviteStatus(c).texto === 'Ativo';

/* ------------------------------------------------------------------ */
/* Modais compartilhados entre o painel da portaria e as páginas       */
/* ------------------------------------------------------------------ */

function GerarConviteModal({
  open,
  onClose,
  titulo = 'Gerar convite',
  inicial = 'Visitante',
}: {
  open: boolean;
  onClose: () => void;
  titulo?: string;
  inicial?: Invite['tipo'];
}) {
  const { state, session, add, log, notify } = useApp();
  const [tipo, setTipo] = useState<Invite['tipo']>(inicial);
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState('');
  const [dias, setDias] = useState(2);
  const [maxUsos, setMaxUsos] = useState(1);
  const [entradaTipo, setEntradaTipo] = useState<'carro' | 'moto' | 'pe'>('carro');
  const [placa, setPlaca] = useState('');
  const unidades = state.units.map((u) => `${u.bloco}-${u.numero}`);
  const podeGerar = can(session?.role, 'sindico', 'morador', 'porteiro', 'admin');

  const salvar = () => {
    if (!podeGerar) {
      notify('Seu perfil não tem permissão para gerar convites.', 'error');
      return;
    }
    if (!nome.trim()) {
      notify('Informe o nome do convidado ou prestador.', 'error');
      return;
    }
    if (!unidade) {
      notify('Selecione a unidade de destino.', 'error');
      return;
    }
    if (entradaTipo !== 'pe' && !placa.trim()) {
      notify('Informe a placa do veículo ou selecione "A pé".', 'error');
      return;
    }

    const convite: Invite = {
      id: uid(),
      token: randomToken(),
      tipo,
      nome: nome.trim(),
      unidade,
      autor: session?.name ?? 'Portaria',
      criadoEm: todayISO(),
      validoAte: addDays(todayISO(), Math.max(1, dias)),
      usos: 0,
      maxUsos: Math.max(1, maxUsos),
      status: 'ativo',
      entradaTipo,
      ...(entradaTipo !== 'pe' ? { placa: placa.trim().toUpperCase() } : {}),
    };
    add('invites', convite);
    log('Gerou convite QR Code', `${tipo} · ${convite.nome} · ${unidade} · ${entradaTipo === 'pe' ? 'a pé' : `${entradaTipo} ${convite.placa}`} · token ${convite.token.slice(0, 8)}…`);
    notify(`Convite gerado para ${convite.nome}. Token: ${convite.token}`);
    setNome('');
    setUnidade('');
    setDias(2);
    setMaxUsos(1);
    setEntradaTipo('carro');
    setPlaca('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titulo}
      subtitle="O QR Code poderá ser apresentado na portaria durante a validade."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button icon={<QrCode size={16} />} onClick={salvar} disabled={!podeGerar}>Gerar convite</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de convite">
          <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value as Invite['tipo'])}>
            <option value="Visitante">Visitante</option>
            <option value="Prestador">Prestador</option>
            <option value="Evento">Evento</option>
          </select>
        </Field>
        <Field label="Unidade">
          <select className={inputClass} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
            <option value="">Selecione a unidade</option>
            {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="Nome" className="sm:col-span-2" hint="Nome do visitante, prestador ou identificador do evento.">
          <input className={inputClass} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Família Souza" />
        </Field>
        <Field label="Tipo de entrada">
          <select className={inputClass} value={entradaTipo} onChange={(e) => { setEntradaTipo(e.target.value as 'carro' | 'moto' | 'pe'); setPlaca(''); }}>
            <option value="carro">Carro</option>
            <option value="moto">Moto</option>
            <option value="pe">A pé (sem veículo)</option>
          </select>
        </Field>
        {entradaTipo !== 'pe' && (
          <Field label={entradaTipo === 'carro' ? 'Placa do carro' : 'Placa da moto'} hint="Informe a placa que será apresentada na portaria.">
            <input className={`${inputClass} uppercase`} value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="Ex.: ABC-1D23" maxLength={10} />
          </Field>
        )}
        <Field label="Validade (dias)">
          <input type="number" min={1} max={30} className={inputClass} value={dias} onChange={(e) => setDias(Number(e.target.value) || 1)} />
        </Field>
        <Field label="Máximo de usos">
          <input type="number" min={1} max={50} className={inputClass} value={maxUsos} onChange={(e) => setMaxUsos(Number(e.target.value) || 1)} />
        </Field>
      </div>
      {!podeGerar && (
        <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Apenas síndico, morador, porteiro ou administrador podem gerar convites.</p>
      )}
    </Modal>
  );
}

function ValidarQRModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, session, validateInvite, notify } = useApp();
  const [token, setToken] = useState('');
  const [lido, setLido] = useState(false);
  const [validando, setValidando] = useState(false);
  const podeValidar = can(session?.role, 'sindico', 'porteiro', 'admin');

  const simularLeitura = () => {
    const elegivel = state.invites.find((c) => conviteAtivo(c));
    if (!elegivel) {
      notify('Nenhum convite ativo disponível para leitura.', 'error');
      return;
    }
    setToken(elegivel.token);
    setLido(true);
    notify('Leitura simulada concluída. Confira o token e valide a entrada.', 'info');
  };

  const validar = async () => {
    if (!podeValidar) {
      notify('Seu perfil não pode validar entradas na portaria.', 'error');
      return;
    }
    const digitado = token.trim().toUpperCase();
    if (!digitado) {
      notify('Digite ou cole o token do convite.', 'error');
      return;
    }
    setValidando(true);
    const resultado = await validateInvite(digitado);
    setValidando(false);
    notify(resultado.message, resultado.ok ? 'success' : 'error');
    if (resultado.ok) {
      setToken('');
      setLido(false);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Validar QR Code"
      subtitle="Leitura via câmera simulada ou digitação do token."
      footer={
        <>
          <Button variant="secondary" icon={<ScanLine size={16} />} onClick={simularLeitura}>Simular leitura</Button>
          <Button icon={<CheckCircle2 size={16} />} onClick={validar} disabled={!podeValidar || validando}>{validando ? 'Validando...' : 'Validar entrada'}</Button>
        </>
      }
    >
      <div className="mb-4 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-brand-300 bg-brand-50/60 px-4 py-5 text-center">
        <div className="relative grid place-items-center">
          <Camera size={56} className="text-brand-500/70" />
          {lido && <span className="absolute -inset-2 animate-pulse rounded-xl bg-emerald-400/20 ring-2 ring-emerald-500/60" />}
        </div>
        <p className="text-xs font-semibold text-brand-700">Zoom simulado · aponte a câmera para o QR Code do convite</p>
        <p className="text-[11px] text-brand-600/80">Use “Simular leitura” para preencher com um convite ativo.</p>
      </div>
      <Field label="Token do convite" hint="16 caracteres, sem espaços.">
        <input
          className={`${inputClass} font-mono tracking-wider uppercase`}
          value={token}
          onChange={(e) => { setToken(e.target.value.toUpperCase()); setLido(false); }}
          placeholder="EX.: K7M2P9WQ4TZB8HXA"
        />
      </Field>
      {!podeValidar && (
        <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">A validação de entradas é restrita à portaria, síndico e administrador.</p>
      )}
    </Modal>
  );
}

function RegistrarEncomendaModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, session, add, log, notify } = useApp();
  const [descricao, setDescricao] = useState('');
  const [unidade, setUnidade] = useState('');
  const [destinatario, setDestinatario] = useState('');
  const unidades = state.units.map((u) => `${u.bloco}-${u.numero}`);
  const podeRegistrar = can(session?.role, 'sindico', 'porteiro', 'admin');

  const salvar = () => {
    if (!podeRegistrar) {
      notify('Seu perfil não pode registrar encomendas.', 'error');
      return;
    }
    if (!descricao.trim() || !unidade || !destinatario.trim()) {
      notify('Preencha descrição, unidade e destinatário.', 'error');
      return;
    }
    const encomenda: Package = {
      id: uid(),
      descricao: descricao.trim(),
      unidade,
      destinatario: destinatario.trim(),
      recebidoEm: todayISO(),
      status: 'aguardando',
      entreguePor: session?.name ?? 'Portaria',
    };
    add('packages', encomenda);
    log('Registrou encomenda', `${encomenda.descricao} · ${encomenda.unidade} · ${encomenda.destinatario}`);
    notify(`Encomenda registrada para ${encomenda.destinatario}.`);
    setDescricao('');
    setUnidade('');
    setDestinatario('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar encomenda"
      subtitle="A encomenda ficará disponível para retirada na portaria."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button icon={<PackageIcon size={16} />} onClick={salvar} disabled={!podeRegistrar}>Registrar</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Descrição" className="sm:col-span-2">
          <input className={inputClass} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Caixa · Loja Virtual" />
        </Field>
        <Field label="Unidade">
          <select className={inputClass} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
            <option value="">Selecione a unidade</option>
            {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="Destinatário">
          <input className={inputClass} value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder="Nome do morador" />
        </Field>
      </div>
    </Modal>
  );
}

/**
 * Retirada de encomenda com o ID do morador (QR Code ou código digitado).
 * O servidor identifica o morador pelo condomínio, lista o que está aguardando na unidade e confirma a retirada.
 */
function RetiradaPorIdModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lookupResidentId, pickupByResidentId, notify } = useApp();
  const [codigo, setCodigo] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [resultado, setResultado] = useState<ResidentLookup | null>(null);
  const [codigoConsultado, setCodigoConsultado] = useState('');
  const [erro, setErro] = useState('');
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [lendoCamera, setLendoCamera] = useState(false);
  const [erroCamera, setErroCamera] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const pararCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLendoCamera(false);
  }, []);

  const consultar = async (valor?: string) => {
    const informado = (valor ?? codigo).trim();
    setErro('');
    if (!informado) {
      setErro('Informe o ID do morador ou leia o QR Code.');
      return;
    }
    pararCamera();
    setConsultando(true);
    const res = await lookupResidentId(informado);
    setConsultando(false);
    if (!res.ok) {
      setResultado(null);
      setCodigoConsultado('');
      setErro(res.message);
      notify(res.message, 'error');
      return;
    }
    setResultado(res.resultado);
    setCodigoConsultado(informado);
    if (res.resultado.encomendas.length === 0) {
      notify(`${res.resultado.morador.nome} identificado(a), mas não há encomendas aguardando retirada na unidade ${res.resultado.morador.unidade}.`, 'info');
    }
  };

  const confirmarRetirada = async (pacote: Package) => {
    if (!resultado) return;
    setErro('');
    setConfirmandoId(pacote.id);
    const res = await pickupByResidentId(pacote.id, codigoConsultado);
    setConfirmandoId(null);
    if (!res.ok) {
      setErro(res.message);
      notify(res.message, 'error');
      return;
    }
    notify(`Retirada confirmada: ${pacote.descricao} · ${resultado.morador.nome} (${resultado.morador.unidade}).`);
    setResultado((atual) => (atual ? { ...atual, encomendas: atual.encomendas.filter((p) => p.id !== pacote.id) } : atual));
  };

  const iniciarCamera = async () => {
    setErroCamera('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErroCamera('Leitura por câmera indisponível neste dispositivo. Digite o código ou use um leitor que digite no campo.');
      return;
    }
    pararCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setLendoCamera(true);
    } catch {
      setErroCamera('Não foi possível acessar a câmera. Verifique a permissão ou digite o código.');
    }
  };

  // Lê quadros do vídeo e decodifica o QR Code localmente (jsQR), sem enviar imagens ao servidor.
  useEffect(() => {
    if (!lendoCamera || !videoRef.current || !streamRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    let ativo = true;
    let frame = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const ler = () => {
      if (!ativo) return;
      if (video.readyState >= 2 && video.videoWidth > 0 && ctx) {
        const escala = Math.min(1, 480 / video.videoWidth);
        canvas.width = Math.max(1, Math.round(video.videoWidth * escala));
        canvas.height = Math.max(1, Math.round(video.videoHeight * escala));
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imagem = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const lido = jsQR(imagem.data, imagem.width, imagem.height, { inversionAttempts: 'dontInvert' });
        if (lido?.data) {
          ativo = false;
          setCodigo(lido.data);
          pararCamera();
          void consultar(lido.data);
          return;
        }
      }
      frame = requestAnimationFrame(ler);
    };
    void video.play().catch(() => {});
    frame = requestAnimationFrame(ler);
    return () => {
      ativo = false;
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lendoCamera]);

  useEffect(() => {
    if (!open) {
      pararCamera();
      setCodigo('');
      setResultado(null);
      setCodigoConsultado('');
      setErro('');
      setErroCamera('');
    }
  }, [open, pararCamera]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Retirada por ID do morador"
      subtitle="Leia o QR Code do morador ou digite o código exibido em “Minha conta”."
      footer={<Button variant="secondary" onClick={onClose}>Fechar</Button>}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="ID do morador">
              <input
                className={`${inputClass} font-mono uppercase tracking-wider`}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !consultando) void consultar(); }}
                placeholder="Ex.: A7K2-9QMF"
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          </div>
          <Button icon={<ScanLine size={16} />} onClick={() => { void consultar(); }} disabled={consultando || !codigo.trim()}>
            {consultando ? 'Consultando...' : 'Consultar'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lendoCamera ? (
            <Button variant="secondary" size="sm" icon={<Camera size={15} />} onClick={pararCamera}>Parar câmera</Button>
          ) : (
            <Button variant="secondary" size="sm" icon={<Camera size={15} />} onClick={() => { void iniciarCamera(); }}>Ler QR Code pela câmera</Button>
          )}
          <span className="text-[11px] leading-snug text-slate-500">A câmera exige permissão e conexão segura (HTTPS ou app). A digitação manual está sempre disponível.</span>
        </div>

        {lendoCamera && (
          <div className="overflow-hidden rounded-2xl border border-brand-200 bg-black">
            <video ref={videoRef} muted playsInline className="mx-auto h-52 w-full object-cover" />
          </div>
        )}
        {erroCamera && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{erroCamera}</p>}
        {erro && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{erro}</p>}

        {resultado && (
          <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-emerald-900">{resultado.morador.nome}</p>
                <p className="text-xs text-emerald-800">Unidade {resultado.morador.unidade} · ID validado no servidor</p>
              </div>
              <Badge tone="green">Morador identificado</Badge>
            </div>
            {resultado.encomendas.length === 0 ? (
              <p className="rounded-xl bg-white px-3 py-2.5 text-xs text-slate-600">Nenhuma encomenda aguardando retirada para esta unidade.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
                {resultado.encomendas.map((p) => (
                  <Row
                    key={p.id}
                    icon={<PackageIcon size={17} />}
                    title={p.descricao}
                    subtitle={`${p.unidade} · ${p.destinatario} · Recebido em ${fmtShort(p.recebidoEm)}`}
                    right={
                      <Button size="sm" icon={<CheckCircle2 size={14} />} disabled={confirmandoId !== null} onClick={() => { void confirmarRetirada(p); }}>
                        {confirmandoId === p.id ? 'Confirmando...' : 'Confirmar retirada'}
                      </Button>
                    }
                  />
                ))}
              </div>
            )}
            <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} disabled={consultando} onClick={() => { void consultar(codigoConsultado); }}>
              Atualizar lista
            </Button>
          </div>
        )}

        <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
          A retirada por ID dispensa nome e assinatura e fica registrada com data, hora, operador e morador identificado.
          Se o morador não puder apresentar o ID, use a retirada sem ID na lista de encomendas.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Painel da portaria                                                  */
/* ------------------------------------------------------------------ */

export function PortariaPage() {
  const { state, session, online, sync } = useApp();
  const { navigate } = useNav();
  const [modal, setModal] = useState<'qr' | 'visitante' | 'encomenda' | null>(null);
  const hoje = todayISO();
  const pendentes = state.packages
    .filter((p) => p.status === 'aguardando')
    .sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm));
  const retiradasHoje = state.packages.filter((p) => p.status === 'retirado' && p.retiradoEm === hoje).length;
  const convitesAtivos = state.invites.filter(conviteAtivo).length;
  const alertas = state.emergencies.filter((e) => e.status === 'ativa');
  const podeOperar = can(session?.role, 'sindico', 'porteiro', 'admin');

  const acoes = [
    { id: 'qr' as const, titulo: 'Validar QR Code', descricao: 'Liberar acesso de convidados', icon: <QrCode size={20} />, cor: 'bg-brand-50 text-brand-600' },
    { id: 'visitante' as const, titulo: 'Cadastrar visitante', descricao: 'Gerar convite de acesso', icon: <UserPlus size={20} />, cor: 'bg-violet-50 text-violet-600' },
    { id: 'encomenda' as const, titulo: 'Registrar encomenda', descricao: 'Avisar o morador sobre a entrega', icon: <PackageIcon size={20} />, cor: 'bg-emerald-50 text-emerald-600' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operação"
        title="Painel da portaria"
        subtitle={`${fmtDate(hoje)} · convites, encomendas e atendimentos em tempo real`}
        action={
          <div className="flex items-center gap-2">
            <Badge tone={online ? 'green' : 'red'} className="gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              {online ? 'Online' : 'Offline'}
            </Badge>
            <Badge tone="slate">{session?.name ?? 'Operador'}</Badge>
          </div>
        }
      />

      {!online && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 shadow-card">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-600"><WifiOff size={20} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-rose-800">Modo offline ativo</p>
            <p className="mt-0.5 text-xs text-rose-700">
              Os registros ficam salvos neste dispositivo. {state.queue.length > 0
                ? `${state.queue.length} item(ns) aguardando sincronização.`
                : 'Nenhum item pendente no momento.'}
            </p>
          </div>
          {state.queue.length > 0 && (
            <Button variant="danger" size="sm" icon={<RefreshCw size={15} />} onClick={sync}>Sincronizar agora</Button>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Encomendas pendentes" value={pendentes.length} hint="Aguardando retirada" icon={<PackageIcon size={18} />} tone="amber" />
        <StatCard label="Retiradas hoje" value={retiradasHoje} hint="Entregues aos moradores" icon={<PackageCheck size={18} />} tone="green" />
        <StatCard label="Convites ativos" value={convitesAtivos} hint="QR Codes válidos" icon={<QrCode size={18} />} tone="blue" />
        <StatCard label="Alertas ativos" value={alertas.length} hint="Emergências em aberto" icon={<AlertTriangle size={18} />} tone="red" />
      </div>

      <Card className="p-5">
        <SectionTitle title="Ações rápidas" action={!podeOperar && <Badge tone="amber">Somente leitura</Badge>} />
        <div className="grid gap-3 sm:grid-cols-3">
          {acoes.map((acao) => (
            <button
              key={acao.id}
              type="button"
              disabled={!podeOperar}
              onClick={() => setModal(acao.id)}
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${acao.cor}`}>{acao.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-800">{acao.titulo}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{acao.descricao}</span>
              </span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-800">Encomendas aguardando retirada</h2>
            <p className="mt-0.5 text-xs text-slate-500">Confirme a entrega com o ID do morador na tela Encomendas</p>
          </div>
          <Button variant="secondary" size="sm" icon={<ScanLine size={15} />} onClick={() => navigate('encomendas')}>Abrir encomendas</Button>
        </div>
        {pendentes.length ? (
          <div>
            {pendentes.slice(0, 5).map((p) => (
              <Row
                key={p.id}
                icon={<PackageIcon size={17} />}
                title={p.descricao}
                subtitle={`${p.unidade} · ${p.destinatario} · Recebido em ${fmtShort(p.recebidoEm)}`}
                right={<Badge tone="amber">Aguardando</Badge>}
                onClick={() => navigate('encomendas')}
              />
            ))}
          </div>
        ) : (
          <div className="px-5 pb-5"><Empty icon={<PackageCheck size={22} />} title="Nenhuma encomenda aguardando" text="As encomendas recebidas na portaria aparecerão aqui." /></div>
        )}
      </Card>

      {alertas.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 p-4 shadow-card">
          <Siren size={20} className="text-rose-600" />
          <p className="flex-1 text-sm font-semibold text-rose-800">
            {alertas.length} alerta(s) de emergência ativo(s). Acompanhe em Emergências.
          </p>
        </div>
      )}

      <GerarConviteModal open={modal === 'visitante'} onClose={() => setModal(null)} titulo="Cadastrar visitante" inicial="Visitante" />
      <ValidarQRModal open={modal === 'qr'} onClose={() => setModal(null)} />
      <RegistrarEncomendaModal open={modal === 'encomenda'} onClose={() => setModal(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Convites                                                            */
/* ------------------------------------------------------------------ */

type FiltroConvite = 'todos' | 'ativo' | 'usado' | 'cancelado' | 'expirado';

export function ConvitesPage() {
  const { state, session, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<FiltroConvite>('todos');
  const [busca, setBusca] = useState('');
  const [modalGerar, setModalGerar] = useState(false);
  const [modalValidar, setModalValidar] = useState(false);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const detalhe = state.invites.find((c) => c.id === detalheId) ?? null;
  const podeOperar = can(session?.role, 'sindico', 'porteiro', 'admin');
  const podeGerar = can(session?.role, 'sindico', 'morador', 'porteiro', 'admin');

  const abas: { id: FiltroConvite; label: string; count: number }[] = [
    { id: 'todos', label: 'Todos', count: state.invites.length },
    { id: 'ativo', label: 'Ativos', count: state.invites.filter(conviteAtivo).length },
    { id: 'usado', label: 'Usados', count: state.invites.filter((c) => c.status === 'usado').length },
    { id: 'cancelado', label: 'Cancelados', count: state.invites.filter((c) => c.status === 'cancelado').length },
    { id: 'expirado', label: 'Expirados', count: state.invites.filter((c) => c.status === 'ativo' && c.validoAte < todayISO()).length },
  ];

  const lista = state.invites.filter((c) => {
    const noFiltro = filtro === 'todos'
      || (filtro === 'expirado'
        ? c.status === 'ativo' && c.validoAte < todayISO()
        : c.status === filtro);
    return noFiltro && contem(`${c.token} ${c.nome} ${c.unidade} ${c.tipo}`, busca);
  });

  const cancelar = (convite: Invite) => {
    if (!podeOperar && convite.autor !== session?.name) {
      notify('Você não tem permissão para cancelar este convite.', 'error');
      return;
    }
    update('invites', convite.id, { status: 'cancelado' });
    log('Cancelou convite QR Code', `${convite.token.slice(0, 8)}… · ${convite.nome}`);
    notify(`Convite de ${convite.nome} cancelado.`, 'info');
  };

  const copiar = async (token: string) => {
    if (!navigator.clipboard) {
      notify('Área de transferência indisponível neste navegador.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      notify('Token copiado para a área de transferência.', 'info');
    } catch {
      notify('Não foi possível copiar o token.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operação"
        title="Convites QR"
        subtitle="Emita, acompanhe e valide convites de acesso ao condomínio."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<ScanLine size={16} />} onClick={() => setModalValidar(true)} disabled={!podeOperar}>Validar QR Code</Button>
            <Button icon={<QrCode size={16} />} onClick={() => setModalGerar(true)} disabled={!podeGerar}>Gerar convite</Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Convites ativos" value={state.invites.filter(conviteAtivo).length} icon={<QrCode size={18} />} tone="green" />
        <StatCard label="Usos realizados" value={state.invites.reduce((total, c) => total + c.usos, 0)} icon={<CheckCircle2 size={18} />} tone="blue" />
        <StatCard label="Cancelados" value={state.invites.filter((c) => c.status === 'cancelado').length} icon={<Ban size={18} />} tone="red" />
      </div>

      <Card className="p-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por token, nome, unidade ou tipo" />
        </div>
      </Card>

      <Tabs items={abas} active={filtro} onChange={setFiltro} />

      {lista.length ? (
        <Card className="overflow-hidden">
          {lista.map((convite) => {
            const status = conviteStatus(convite);
            const podeCancelar = convite.status === 'ativo' && (podeOperar || convite.autor === session?.name);
            return (
              <Row
                key={convite.id}
                icon={<QrCode size={17} />}
                title={`${convite.tipo} · ${convite.nome}`}
                subtitle={
                  <>
                    <span className="font-mono text-[11px]">{convite.token}</span>
                    {' · '}{convite.unidade}{' · '}Até {fmtShort(convite.validoAte)}
                    {' · '}Usos {convite.usos}/{convite.maxUsos}
                    {' · '}{convite.entradaTipo === 'pe' ? 'A pé' : `${convite.entradaTipo === 'moto' ? 'Moto' : 'Carro'} ${convite.placa ?? ''}`}
                  </>
                }
                right={
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={status.tone}>{status.texto}</Badge>
                    {conviteAtivo(convite) && (
                      <Button size="sm" variant="ghost" icon={<Eye size={14} />} onClick={() => setDetalheId(convite.id)}>QR</Button>
                    )}
                    {podeCancelar && (
                      <Button size="sm" variant="ghost" icon={<Ban size={14} />} onClick={() => cancelar(convite)}>Cancelar</Button>
                    )}
                  </div>
                }
              />
            );
          })}
        </Card>
      ) : (
        <Empty icon={<QrCode size={22} />} title="Nenhum convite encontrado" text="Ajuste os filtros ou gere um novo convite." action={podeGerar && <Button size="sm" onClick={() => setModalGerar(true)}>Gerar convite</Button>} />
      )}

      <GerarConviteModal open={modalGerar} onClose={() => setModalGerar(false)} />
      <ValidarQRModal open={modalValidar} onClose={() => setModalValidar(false)} />
      <Modal open={!!detalhe} onClose={() => setDetalheId(null)} title="Convite QR Code" subtitle={detalhe ? `${detalhe.tipo} · ${detalhe.nome}` : undefined}>
        {detalhe && (
          <div className="space-y-4">
            <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-4">
              <QRCode value={detalhe.token} size={180} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Token</p><p className="break-all font-mono text-xs font-semibold text-slate-800">{detalhe.token}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unidade</p><p className="font-semibold text-slate-800">{detalhe.unidade}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Validade</p><p className="font-semibold text-slate-800">Até {fmtDate(detalhe.validoAte)}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Usos</p><p className="font-semibold text-slate-800">{detalhe.usos} de {detalhe.maxUsos}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Entrada</p><p className="font-semibold text-slate-800">{detalhe.entradaTipo === 'pe' ? 'A pé' : `${detalhe.entradaTipo === 'moto' ? 'Moto' : 'Carro'} · ${detalhe.placa ?? '—'}`}</p></div>
            </div>
            <Button variant="secondary" icon={<Copy size={15} />} onClick={() => copiar(detalhe.token)}>Copiar token</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Encomendas                                                          */
/* ------------------------------------------------------------------ */

type FiltroEncomenda = 'aguardando' | 'retirado' | 'todos';

export function EncomendasPage() {
  const { state, session, update, log, notify, saveSignature } = useApp();
  const { navigate } = useNav();
  const [filtro, setFiltro] = useState<FiltroEncomenda>('aguardando');
  const [busca, setBusca] = useState('');
  const [modalNovo, setModalNovo] = useState(false);
  const [modalId, setModalId] = useState(false);
  const [retirada, setRetirada] = useState<Package | null>(null);
  const [retirante, setRetirante] = useState('');
  const [desenhou, setDesenhou] = useState(false);
  const [verAssinatura, setVerAssinatura] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const desenhando = useRef(false);
  const podeOperar = can(session?.role, 'sindico', 'porteiro', 'admin');
  const minhaUnidade = unidadeUsuario(session);

  const visiveis = session?.role === 'morador'
    ? state.packages.filter((p) => p.unidade === minhaUnidade)
    : state.packages;

  const abas: { id: FiltroEncomenda; label: string; count: number }[] = [
    { id: 'aguardando', label: 'Aguardando', count: visiveis.filter((p) => p.status === 'aguardando').length },
    { id: 'retirado', label: 'Retiradas', count: visiveis.filter((p) => p.status === 'retirado').length },
    { id: 'todos', label: 'Todas', count: visiveis.length },
  ];

  const lista = visiveis.filter((p) =>
    (filtro === 'todos' || p.status === filtro)
    && contem(`${p.descricao} ${p.unidade} ${p.destinatario} ${p.retirante ?? ''}`, busca),
  );

  /** Resumo da retirada para exibir na lista (data/hora, retirante e forma de identificação). */
  const infoRetirada = (p: Package): string => {
    if (p.status !== 'retirado') return '';
    const partes: string[] = [];
    if (p.retiradoEm) partes.push(`Retirado em ${fmtShort(p.retiradoEm)}${p.retiradoHora ? ` às ${p.retiradoHora}` : ''}`);
    if (p.retirante || p.entreguePor) partes.push(`por ${p.retirante ?? p.entreguePor}`);
    if (p.retiradaVia === 'id-morador') partes.push('ID do morador');
    else if (p.retiradaVia === 'assinatura') partes.push('assinatura');
    else if (p.retiradaVia === 'nome') partes.push('nome informado');
    return partes.join(' · ');
  };

  const pontoCanvas = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
      y: (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height)),
    };
  };

  const iniciarAssinatura = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    ctx.strokeStyle = '#4f46e5';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const p = pontoCanvas(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    desenhando.current = true;
  };

  const moverAssinatura = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!desenhando.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = pontoCanvas(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setDesenhou(true);
  };

  const fimAssinatura = () => { desenhando.current = false; };

  const limparAssinatura = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setDesenhou(false);
  };

  const abrirRetirada = (p: Package) => {
    setRetirada(p);
    setRetirante('');
    setDesenhou(false);
    limparAssinatura();
  };

  const confirmarRetirada = () => {
    if (!retirada) return;
    if (!podeOperar) {
      notify('Seu perfil não pode confirmar retiradas.', 'error');
      return;
    }
    if (!retirante.trim() && !desenhou) {
      notify('Informe o nome do retirante ou desenhe a assinatura.', 'error');
      return;
    }
    const nomeRetirante = retirante.trim() || retirada.destinatario;
    update('packages', retirada.id, {
      status: 'retirado',
      retiradoEm: todayISO(),
      retiradoHora: nowTime(),
      entreguePor: session?.name ?? 'Portaria',
      retiradoPor: session?.name ?? 'Portaria',
      retirante: nomeRetirante,
      retiradaVia: desenhou ? 'assinatura' : 'nome',
    });
    if (desenhou && canvasRef.current) {
      void saveSignature('packages', retirada.id, nomeRetirante, canvasRef.current.toDataURL('image/png'));
    }
    log('Confirmou retirada sem ID', `${retirada.descricao} · ${retirada.unidade} · retirante: ${nomeRetirante}${desenhou ? ' · assinatura desenhada' : ''}`);
    notify(`Retirada confirmada para ${retirada.destinatario}.`);
    setRetirada(null);
    setRetirante('');
    setDesenhou(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operação"
        title="Encomendas"
        subtitle={session?.role === 'morador' ? `Encomendas da unidade ${minhaUnidade || '—'}` : 'Controle de recebimento e retirada na portaria.'}
        action={podeOperar ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<ScanLine size={16} />} onClick={() => setModalId(true)}>Retirada por ID</Button>
            <Button icon={<PackageIcon size={16} />} onClick={() => setModalNovo(true)}>Registrar encomenda</Button>
          </div>
        ) : undefined}
      />

      {session?.role === 'morador' && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><QrCode size={19} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-800">Retire sem assinatura usando seu ID de morador</p>
            <p className="text-xs text-slate-500">Mostre o QR Code ou informe o código exibido em “Minha conta” na portaria.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('conta')}>Ver meu ID</Button>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Aguardando retirada" value={visiveis.filter((p) => p.status === 'aguardando').length} icon={<PackageIcon size={18} />} tone="amber" />
        <StatCard label="Retiradas" value={visiveis.filter((p) => p.status === 'retirado').length} icon={<PackageCheck size={18} />} tone="green" />
        <StatCard label="Total de registros" value={visiveis.length} icon={<History size={18} />} tone="blue" />
      </div>

      <Card className="p-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por descrição, unidade, destinatário ou retirante" />
        </div>
      </Card>

      <Tabs items={abas} active={filtro} onChange={setFiltro} />

      {lista.length ? (
        <Card className="overflow-hidden">
          {lista.map((p) => (
            <Row
              key={p.id}
              icon={p.status === 'retirado' ? <PackageCheck size={17} className="text-emerald-600" /> : <PackageIcon size={17} />}
              title={p.descricao}
              subtitle={`${p.unidade} · ${p.destinatario} · Recebido em ${fmtShort(p.recebidoEm)}${infoRetirada(p) ? ` · ${infoRetirada(p)}` : ''}`}
              right={
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={p.status === 'retirado' ? 'green' : 'amber'}>{p.status === 'retirado' ? 'Retirado' : 'Aguardando'}</Badge>
                  {state.attachments.some((a) => a.entidade === 'packages' && a.registroId === p.id) && (
                    <button type="button" onClick={() => setVerAssinatura(state.attachments.find((a) => a.entidade === 'packages' && a.registroId === p.id)?.dataUrl ?? null)} className="text-[11px] font-semibold text-brand-600 hover:underline">Ver assinatura</button>
                  )}
                  {p.status === 'aguardando' && podeOperar && (
                    <Button size="sm" variant="secondary" icon={<PenLine size={14} />} onClick={() => abrirRetirada(p)}>Sem ID</Button>
                  )}
                </div>
              }
            />
          ))}
        </Card>
      ) : (
        <Empty icon={<PackageIcon size={22} />} title="Nenhuma encomenda encontrada" text="Ajuste os filtros ou registre uma nova encomenda." />
      )}

      <RegistrarEncomendaModal open={modalNovo} onClose={() => setModalNovo(false)} />
      <RetiradaPorIdModal open={modalId} onClose={() => setModalId(false)} />

      <Modal
        open={!!retirada}
        onClose={() => setRetirada(null)}
        title="Retirada sem ID (nome ou assinatura)"
        subtitle={retirada ? `${retirada.descricao} · ${retirada.unidade}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRetirada(null)}>Cancelar</Button>
            <Button icon={<CheckCircle2 size={16} />} onClick={confirmarRetirada}>Confirmar retirada</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
            Use esta opção quando o morador ou retirante não puder apresentar o ID de morador. A retirada com ID dispensa nome e assinatura.
          </p>
          <Field label="Nome do retirante" hint="Informe o nome ou deixe apenas a assinatura desenhada.">
            <input className={inputClass} value={retirante} onChange={(e) => setRetirante(e.target.value)} placeholder="Ex.: Carlos Oliveira" />
          </Field>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-600">Assinatura digital (desenhe com o dedo ou mouse)</p>
            <canvas
              ref={canvasRef}
              width={600}
              height={140}
              onPointerDown={iniciarAssinatura}
              onPointerMove={moverAssinatura}
              onPointerUp={fimAssinatura}
              onPointerLeave={fimAssinatura}
              className="h-28 w-full cursor-crosshair touch-none rounded-xl border border-dashed border-slate-300 bg-slate-50"
            />
            <button type="button" onClick={limparAssinatura} className="mt-2 text-xs font-semibold text-brand-600 hover:underline">Limpar assinatura</button>
          </div>
          {retirada && (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Destinatário: <span className="font-semibold text-slate-800">{retirada.destinatario}</span>
            </div>
          )}
        </div>
      </Modal>

      <Modal open={!!verAssinatura} onClose={() => setVerAssinatura(null)} title="Assinatura do retirante" subtitle="Comprovante salvo no servidor">
        {verAssinatura && <img src={verAssinatura} alt="Assinatura digital" className="w-full rounded-xl border border-slate-200 bg-white" />}
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Veículos                                                            */
/* ------------------------------------------------------------------ */

type FiltroVeiculo = 'todos' | 'Morador' | 'Visitante';

/**
 * Cadastro de veículos (moradores e visitantes).
 * O registro manual de entrada/saída foi retirado; o controle de acesso por câmeras e leitura automática de placas
 * está previsto como evolução futura, fora do escopo desta versão.
 */
export function VeiculosPage() {
  const { state, session, add, log, notify } = useApp();
  const [filtro, setFiltro] = useState<FiltroVeiculo>('todos');
  const [busca, setBusca] = useState('');
  const [modalNovo, setModalNovo] = useState(false);
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [cor, setCor] = useState('');
  const [unidade, setUnidade] = useState('');
  const [tipo, setTipo] = useState<Vehicle['tipo']>('Morador');
  const [vaga, setVaga] = useState('');
  const podeCadastrar = can(session?.role, 'sindico', 'morador', 'porteiro', 'admin');
  const unidades = state.units.map((u) => `${u.bloco}-${u.numero}`);

  const abas: { id: FiltroVeiculo; label: string; count: number }[] = [
    { id: 'todos', label: 'Todos', count: state.vehicles.length },
    { id: 'Morador', label: 'Moradores', count: state.vehicles.filter((v) => v.tipo === 'Morador').length },
    { id: 'Visitante', label: 'Visitantes', count: state.vehicles.filter((v) => v.tipo === 'Visitante').length },
  ];

  const lista = state.vehicles.filter((v) =>
    (filtro === 'todos' || v.tipo === filtro)
    && contem(`${v.placa} ${v.unidade} ${v.modelo}`, busca),
  );

  const salvar = () => {
    if (!podeCadastrar) {
      notify('Seu perfil não pode cadastrar veículos.', 'error');
      return;
    }
    if (!placa.trim() || !modelo.trim() || !unidade) {
      notify('Preencha placa, modelo e unidade.', 'error');
      return;
    }
    const veiculo: Vehicle = {
      id: uid(),
      placa: placa.trim().toUpperCase(),
      modelo: modelo.trim(),
      cor: cor.trim() || 'Não informada',
      unidade,
      tipo,
      vaga: vaga.trim() || undefined,
    };
    add('vehicles', veiculo);
    log('Cadastrou veículo', `${veiculo.placa} · ${veiculo.modelo} · ${veiculo.unidade}`);
    notify(`Veículo ${veiculo.placa} cadastrado.`);
    setPlaca(''); setModelo(''); setCor(''); setUnidade(''); setTipo('Morador'); setVaga('');
    setModalNovo(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operação"
        title="Veículos e garagem"
        subtitle="Cadastro de veículos de moradores e visitantes vinculados às unidades."
        action={<Button icon={<Car size={16} />} onClick={() => setModalNovo(true)} disabled={!podeCadastrar}>Cadastrar veículo</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Veículos cadastrados" value={state.vehicles.length} icon={<Car size={18} />} tone="blue" />
        <StatCard label="De moradores" value={state.vehicles.filter((v) => v.tipo === 'Morador').length} icon={<Users size={18} />} tone="green" />
        <StatCard label="Visitantes" value={state.vehicles.filter((v) => v.tipo === 'Visitante').length} icon={<UserPlus size={18} />} tone="amber" />
      </div>

      <Card className="p-4">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por placa, unidade ou modelo" />
        </div>
      </Card>

      <Tabs items={abas} active={filtro} onChange={setFiltro} />

      {lista.length ? (
        <Card className="overflow-hidden">
          {lista.map((v) => (
            <Row
              key={v.id}
              icon={<Car size={17} />}
              title={`${v.placa} · ${v.modelo}`}
              subtitle={`${v.cor} · ${v.unidade}${v.vaga ? ` · Vaga ${v.vaga}` : ''}`}
              right={<Badge tone={v.tipo === 'Morador' ? 'blue' : 'amber'}>{v.tipo}</Badge>}
            />
          ))}
        </Card>
      ) : (
        <Empty icon={<Car size={22} />} title="Nenhum veículo encontrado" text="Ajuste os filtros ou cadastre um novo veículo." />
      )}

      <Modal
        open={modalNovo}
        onClose={() => setModalNovo(false)}
        title="Cadastrar veículo"
        subtitle="Informe os dados do veículo e a unidade vinculada."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalNovo(false)}>Cancelar</Button>
            <Button icon={<Car size={16} />} onClick={salvar} disabled={!podeCadastrar}>Cadastrar</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Placa">
            <input className={`${inputClass} uppercase`} value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="ABC-1D23" />
          </Field>
          <Field label="Modelo">
            <input className={inputClass} value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Ex.: Toyota Corolla" />
          </Field>
          <Field label="Cor">
            <input className={inputClass} value={cor} onChange={(e) => setCor(e.target.value)} placeholder="Ex.: Prata" />
          </Field>
          <Field label="Unidade">
            <select className={inputClass} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
              <option value="">Selecione a unidade</option>
              {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value as Vehicle['tipo'])}>
              <option value="Morador">Morador</option>
              <option value="Visitante">Visitante</option>
            </select>
          </Field>
          <Field label="Vaga (opcional)">
            <input className={inputClass} value={vaga} onChange={(e) => setVaga(e.target.value)} placeholder="Ex.: A-12" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Emergências                                                         */
/* ------------------------------------------------------------------ */

export function EmergencyButton({ compact = false }: { compact?: boolean }) {
  const { session, add, log, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<string>('Incêndio');
  const [descricao, setDescricao] = useState('');
  const tipos = ['Incêndio', 'Emergência médica', 'Segurança', 'Acidente', 'Outro'];
  const unidade = unidadeUsuario(session) || 'Não informada';

  const acionar = () => {
    if (session?.role !== 'morador') {
      notify('Apenas moradores podem acionar uma emergência por aqui.', 'error');
      return;
    }
    const emergencia: Emergency = {
      id: uid(),
      unidade,
      autor: session.name,
      data: todayISO(),
      hora: nowTime(),
      tipo,
      status: 'ativa',
      descricao: descricao.trim() || undefined,
    };
    add('emergencies', emergencia);
    log('Acionou emergência', `${tipo} · ${unidade}${descricao.trim() ? ` · ${descricao.trim()}` : ''}`);
    notify('Alerta enviado! A portaria e a administração foram notificadas.', 'info');
    setDescricao('');
    setTipo('Incêndio');
    setOpen(false);
  };

  return (
    <>
      <Button
        variant="danger"
        size={compact ? 'sm' : 'md'}
        icon={<Siren size={compact ? 15 : 17} className="animate-pulse" />}
        className="ring-4 ring-rose-100 shadow-lg shadow-rose-500/25"
        onClick={() => setOpen(true)}
      >
        Acionar emergência
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Acionar emergência"
        subtitle="A portaria será avisada imediatamente. Use apenas em situações reais."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="danger" icon={<Siren size={16} />} onClick={acionar}>Confirmar acionamento</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p>Confirme os dados antes de enviar. O alerta ficará visível para a portaria e para a administração.</p>
          </div>
          <Field label="Unidade"><input className={inputClass} value={unidade} readOnly /></Field>
          <Field label="Tipo de emergência">
            <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Descrição (opcional)">
            <textarea className={`${inputClass} min-h-20 resize-y`} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Fumaça na cozinha, equipe acionada" />
          </Field>
        </div>
      </Modal>
    </>
  );
}

type FiltroEmergencia = 'ativa' | 'encerrada' | 'todas';

export function EmergenciasPage() {
  const { state, session, update, log, notify } = useApp();
  const [filtro, setFiltro] = useState<FiltroEmergencia>('ativa');
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const detalhe = state.emergencies.find((e) => e.id === detalheId) ?? null;
  const podeEncerrar = can(session?.role, 'sindico', 'porteiro', 'admin');

  const abas: { id: FiltroEmergencia; label: string; count: number }[] = [
    { id: 'ativa', label: 'Ativas', count: state.emergencies.filter((e) => e.status === 'ativa').length },
    { id: 'encerrada', label: 'Encerradas', count: state.emergencies.filter((e) => e.status === 'encerrada').length },
    { id: 'todas', label: 'Todas', count: state.emergencies.length },
  ];

  const lista = state.emergencies
    .filter((e) => filtro === 'todas' || e.status === filtro)
    .sort((a, b) => b.data.localeCompare(a.data) || b.hora.localeCompare(a.hora));

  const encerrar = (emergencia: Emergency) => {
    if (!podeEncerrar) {
      notify('Seu perfil não pode encerrar alertas.', 'error');
      return;
    }
    update('emergencies', emergencia.id, { status: 'encerrada' });
    log('Encerrou alerta de emergência', `${emergencia.tipo} · ${emergencia.unidade}`);
    notify('Alerta encerrado com sucesso.', 'info');
    setDetalheId(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operação"
        title="Emergências"
        subtitle="Acompanhamento e encerramento de alertas de emergência."
        action={session?.role === 'morador' ? <EmergencyButton /> : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Alertas ativos" value={state.emergencies.filter((e) => e.status === 'ativa').length} icon={<Siren size={18} />} tone="red" />
        <StatCard label="Encerrados" value={state.emergencies.filter((e) => e.status === 'encerrada').length} icon={<CheckCircle2 size={18} />} tone="green" />
        <StatCard label="Total de alertas" value={state.emergencies.length} icon={<AlertTriangle size={18} />} tone="amber" />
      </div>

      {state.emergencies.some((e) => e.status === 'ativa') && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 shadow-card">
          <Siren size={20} className="animate-pulse text-rose-600" />
          <p className="text-sm font-bold text-rose-800">Existem alertas ativos. Verifique o status e acione a equipe responsável.</p>
        </div>
      )}

      <Tabs items={abas} active={filtro} onChange={setFiltro} />

      {lista.length ? (
        <Card className="overflow-hidden">
          {lista.map((e) => (
            <Row
              key={e.id}
              icon={<Siren size={17} className={e.status === 'ativa' ? 'text-rose-600' : 'text-slate-400'} />}
              title={`${e.tipo} · ${e.unidade}`}
              subtitle={`${e.autor} · ${fmtDate(e.data)} às ${e.hora}${e.descricao ? ` · ${e.descricao}` : ''}`}
              right={
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={e.status === 'ativa' ? 'red' : 'slate'}>{e.status === 'ativa' ? 'Ativa' : 'Encerrada'}</Badge>
                  <Button size="sm" variant="ghost" icon={<Eye size={14} />} onClick={() => setDetalheId(e.id)}>Detalhe</Button>
                </div>
              }
            />
          ))}
        </Card>
      ) : (
        <Empty icon={<ShieldCheck size={22} />} title="Nenhum alerta neste filtro" text="Tudo tranquilo por aqui." />
      )}

      <Modal
        open={!!detalhe}
        onClose={() => setDetalheId(null)}
        title="Detalhes do alerta"
        subtitle={detalhe ? `${detalhe.tipo} · ${detalhe.unidade}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetalheId(null)}>Fechar</Button>
            {detalhe?.status === 'ativa' && (
              <Button variant="danger" icon={<CheckCircle2 size={16} />} onClick={() => encerrar(detalhe)} disabled={!podeEncerrar}>Encerrar alerta</Button>
            )}
          </>
        }
      >
        {detalhe && (
          <div className="space-y-4">
            <div className={`rounded-2xl border p-4 ${detalhe.status === 'ativa' ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-slate-900">{detalhe.tipo}</p>
                <Badge tone={detalhe.status === 'ativa' ? 'red' : 'slate'}>{detalhe.status === 'ativa' ? 'Ativa' : 'Encerrada'}</Badge>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{detalhe.descricao || 'Sem descrição adicional.'}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Unidade</p><p className="font-semibold text-slate-800">{detalhe.unidade}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Autor</p><p className="font-semibold text-slate-800">{detalhe.autor}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Data</p><p className="font-semibold text-slate-800">{fmtDate(detalhe.data)}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Hora</p><p className="font-semibold text-slate-800">{detalhe.hora}</p></div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
