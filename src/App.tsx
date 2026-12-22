import { useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle, Bell, Building2, CheckCircle2, ChevronRight, Info, KeyRound, LogOut, Menu,
  Plus, UserRound, WifiOff, X,
} from 'lucide-react';
import { condo, condominios } from './data';
import { bottomNavFor, NAV_ITEMS, useNav } from './nav';
import { ContaPage } from './pages/Conta';
import { DashboardPage } from './pages/Dashboard';
import { LoginPage } from './pages/Login';
import { ComunicadosPage, EnquetesPage, MensagensPage, OcorrenciasPage } from './pages/Communication';
import { ReservasPage } from './pages/Reservas';
import { ConvitesPage, EmergenciasPage, EncomendasPage, MovimentacoesPage, PortariaPage, VeiculosPage } from './pages/Portaria';
import { PrestadorPage } from './pages/Prestador';
import { DocumentosPage, FuncionariosPage, MoradoresPage, UnidadesPage } from './pages/Cadastros';
import { FinanceiroPage } from './pages/Financeiro';
import { PagamentosPage } from './pages/Pagamentos';
import { ManutencaoPage } from './pages/Manutencao';
import { InteligenciaPage } from './pages/Inteligencia';
import { AdminPage, ConfiguracoesPage, SegurancaPage } from './pages/Admin';
import { AssembleiasPage } from './pages/Assembleias';
import { useApp } from './store';
import { Avatar, Badge, Button, Field, Modal, inputClass } from './ui';

function Sidebar() {
  const { session, logout, notify, state, online, activeCondoId } = useApp();
  const { route, navigate } = useNav();
  const [open, setOpen] = useState(false);
  if (!session) return null;
  const groups = [...new Set(NAV_ITEMS.filter((n) => n.roles.includes(session.role)).map((n) => n.group))];
  const go = (id: string) => { navigate(id); setOpen(false); };

  const content = (
    <div className="flex h-full flex-col bg-brand-950 text-white">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15"><Building2 size={20} /></div>
        <div className="min-w-0">
          <p className="text-[15px] font-extrabold tracking-tight">Condo<span className="text-blue-300">Gestor</span></p>
          <p className="truncate text-[10px] uppercase tracking-[.16em] text-blue-200/60">Gestão condominial</p>
        </div>
        <button onClick={() => setOpen(false)} aria-label="Fechar menu" title="Fechar menu" className="ml-auto rounded-lg p-1.5 text-blue-200 lg:hidden"><X size={18} /></button>
      </div>
      <button onClick={() => go('inicio')} className="mx-3 mb-3 rounded-xl bg-white/5 px-3 py-2.5 text-left ring-1 ring-white/10 transition hover:bg-white/10">
        <p className="truncate text-xs font-semibold">{condominios.find((c) => c.id === (session?.role === 'admin' ? activeCondoId ?? 'c-1' : condo.id))?.nome ?? condo.nome}</p>
        <p className="mt-0.5 truncate text-[10px] text-blue-200/60">{session?.role === 'admin' ? 'Administrador · contexto ativo' : `${condo.unidades} unidades · ${condo.blocos} blocos`}</p>
      </button>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g} className="mb-4">
            <p className="mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[.16em] text-blue-300/50">{g}</p>
            {NAV_ITEMS.filter((n) => n.group === g && n.roles.includes(session.role)).map((n) => (
              <button key={n.id} onClick={() => go(n.id)} className={`mb-0.5 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition ${route === n.id ? 'bg-white text-brand-900 shadow-sm' : 'text-blue-100/70 hover:bg-white/10 hover:text-white'}`}>
                <n.icon size={17} className={route === n.id ? 'text-brand-600' : 'text-blue-300/70'} />
                <span className="truncate">{n.label}</span>
                {n.id === 'mensagens' && state.messages.some((m) => m.para === session.userId && !m.lida) && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-rose-400" />}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        {!online && <div className="mb-2 flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200"><WifiOff size={13} /> Modo offline</div>}
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <Avatar name={session.name} size={34} />
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{session.name}</p><p className="truncate text-[10px] capitalize text-blue-200/60">{session.role}{session.kind ? ` · ${session.kind}` : ''}</p></div>
          <button onClick={() => { logout(); notify('Sessão encerrada.', 'info'); }} className="rounded-lg p-1.5 text-blue-200/70 hover:bg-white/10 hover:text-white" title="Sair"><LogOut size={16} /></button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Abrir menu" title="Abrir menu" className="fixed left-3 top-3 z-30 rounded-lg bg-brand-950 p-2 text-white shadow-lg lg:hidden"><Menu size={18} /></button>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setOpen(false)}><div className="h-full w-72 animate-slideIn" onClick={(e) => e.stopPropagation()}>{content}</div></div>}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 lg:block">{content}</aside>
    </>
  );
}

function Topbar() {
  const { session, state, logout, notify } = useApp();
  const { navigate } = useNav();
  const unread = state.messages.filter((m) => m.para === session?.userId && !m.lida).length;
  return (
    <div className="mb-4 flex items-center gap-2 pl-12 lg:hidden">
      <button onClick={() => navigate('inicio')} className="flex items-center gap-2">
        <Building2 size={18} className="text-brand-700" />
        <span className="text-sm font-extrabold text-slate-900">Condo<span className="text-brand-600">Gestor</span></span>
      </button>
      <button onClick={() => navigate('mensagens')} aria-label="Notificações" title="Notificações" className="relative ml-auto rounded-lg p-2 text-slate-500"><Bell size={18} />{unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}</button>
      <button onClick={() => { logout(); notify('Sessão encerrada.', 'info'); }}><Avatar name={session?.name ?? 'U'} size={30} /></button>
    </div>
  );
}

function BottomNav() {
  const { session, logout, notify } = useApp();
  const { route, navigate } = useNav();
  const [profile, setProfile] = useState(false);
  if (!session) return null;
  const items = bottomNavFor(session.role);
  const central = session.role === 'prestador' ? 'servicos' : session.role === 'admin' ? 'condominios' : 'convites';
  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-md items-end justify-around">
          {items.slice(0, 2).map((it) => (
            <button key={it.id} onClick={() => navigate(it.id)} className={`flex w-16 flex-col items-center gap-1 py-1 text-[10px] font-semibold ${route === it.id ? 'text-brand-600' : 'text-slate-400'}`}>
              <it.icon size={20} strokeWidth={route === it.id ? 2.4 : 1.8} /><span className="truncate">{it.label.split(' ')[0]}</span>
            </button>
          ))}
          <button onClick={() => navigate(central)} aria-label="Ação rápida" title="Ação rápida" className="-mt-6 grid h-12 w-12 place-items-center rounded-full border-4 border-white bg-brand-600 text-white shadow-lg active:scale-95"><Plus size={22} /></button>
          {items.slice(2).map((it) => (
            <button key={it.id} onClick={() => navigate(it.id)} className={`flex w-16 flex-col items-center gap-1 py-1 text-[10px] font-semibold ${route === it.id ? 'text-brand-600' : 'text-slate-400'}`}>
              <it.icon size={20} strokeWidth={route === it.id ? 2.4 : 1.8} /><span className="truncate">{it.label.split(' ')[0]}</span>
            </button>
          ))}
          <button onClick={() => setProfile(true)} className={`flex w-16 flex-col items-center gap-1 py-1 text-[10px] font-semibold ${route === 'perfil' ? 'text-brand-600' : 'text-slate-400'}`}><UserRound size={20} /><span>Perfil</span></button>
        </div>
      </nav>
      <Modal open={profile} onClose={() => setProfile(false)} title="Meu perfil" subtitle="Conta de demonstração">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
          <Avatar name={session.name} size={46} />
          <div><p className="font-bold text-slate-900">{session.name}</p><p className="text-xs capitalize text-slate-500">{session.role}{session.kind ? ` · ${session.kind}` : ''} · {condo.nome}</p></div>
        </div>
        <div className="mt-4 space-y-2">
          <Button variant="secondary" className="w-full" icon={<ChevronRight size={16} />} onClick={() => { setProfile(false); navigate('conta'); }}>Minha conta e senha</Button>
          <Button variant="secondary" className="w-full" icon={<ChevronRight size={16} />} onClick={() => { setProfile(false); navigate('configuracoes'); }}>Configurações e preferências</Button>
          <Button variant="secondary" className="w-full" icon={<ChevronRight size={16} />} onClick={() => { setProfile(false); navigate('seguranca'); }}>Segurança e privacidade</Button>
          <Button variant="danger" className="w-full" icon={<LogOut size={16} />} onClick={() => { logout(); setProfile(false); notify('Sessão encerrada.', 'info'); }}>Trocar perfil / Sair</Button>
        </div>
      </Modal>
    </>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useApp();
  const icons = { success: CheckCircle2, error: AlertTriangle, info: Info };
  const colors = { success: 'border-emerald-200 bg-emerald-50 text-emerald-800', error: 'border-rose-200 bg-rose-50 text-rose-800', info: 'border-blue-200 bg-blue-50 text-blue-800' };
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2">
      {toasts.map((t) => {
        const Icon = icons[t.kind];
        return (
          <div key={t.id} onClick={() => dismissToast(t.id)} className={`pointer-events-auto flex cursor-pointer items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg animate-slideIn ${colors[t.kind]}`}>
            <Icon size={17} className="mt-0.5 shrink-0" /><span className="flex-1">{t.text}</span><X size={14} className="shrink-0 opacity-50" />
          </div>
        );
      })}
    </div>
  );
}

function DemoGate() {
  const { setDemoKey, notify } = useApp();
  const [chave, setChave] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErro('');
    const ok = await setDemoKey(chave.trim());
    setLoading(false);
    if (!ok) {
      setErro('Chave incorreta. Tente novamente.');
      return;
    }
    notify('Acesso liberado.');
  };

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <form onSubmit={entrar} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-brand-950 text-white"><KeyRound size={22} /></div>
        <h1 className="text-xl font-extrabold text-slate-900">Acesso restrito</h1>
        <p className="mt-1.5 text-sm text-slate-500">Esta demonstração está publicada na internet. Informe a chave de acesso para continuar.</p>
        <div className="mt-5"><Field label="Chave de acesso"><input value={chave} onChange={(e) => setChave(e.target.value)} className={inputClass} placeholder="Digite a chave" autoFocus /></Field></div>
        {erro && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{erro}</p>}
        <Button type="submit" className="mt-5 w-full" disabled={loading || !chave.trim()} icon={<KeyRound size={16} />}>{loading ? 'Verificando...' : 'Liberar acesso'}</Button>
        <p className="mt-4 text-center text-[11px] text-slate-400">A chave fica salva apenas neste navegador.</p>
      </form>
    </main>
  );
}

export default function App() {
  const { session, state, online, sync, demoRequired, demoKey, configLoading } = useApp();
  const { route } = useNav();
  if (configLoading) return <div className="grid min-h-screen place-items-center bg-slate-50 text-sm text-slate-500">Carregando...</div>;
  if (demoRequired && !demoKey) return <><DemoGate /><Toasts /></>;
  if (!session) return <><LoginPage /><Toasts /></>;

  const allowed = NAV_ITEMS.find((n) => n.id === route && n.roles.includes(session.role));
  const current = allowed ? route : 'inicio';
  const pages: Record<string, ReactNode> = {
    inicio: <DashboardPage />,
    conta: <ContaPage />,
    comunicados: <ComunicadosPage />,
    mensagens: <MensagensPage />,
    enquetes: <EnquetesPage />,
    ocorrencias: <OcorrenciasPage />,
    reservas: <ReservasPage />,
    portaria: <PortariaPage />,
    convites: <ConvitesPage />,
    encomendas: <EncomendasPage />,
    veiculos: <VeiculosPage />,
    movimentacoes: <MovimentacoesPage />,
    emergencias: <EmergenciasPage />,
    moradores: <MoradoresPage />,
    unidades: <UnidadesPage />,
    funcionarios: <FuncionariosPage />,
    documentos: <DocumentosPage />,
    financeiro: <FinanceiroPage />,
    pagamentos: <PagamentosPage />,
    manutencao: <ManutencaoPage />,
    servicos: <PrestadorPage />,
    assembleias: <AssembleiasPage />,
    inteligencia: <InteligenciaPage />,
    seguranca: <SegurancaPage />,
    configuracoes: <ConfiguracoesPage />,
    condominios: <AdminPage />,
    permissoes: <AdminPage />,
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <div className="lg:pl-64">
        <Topbar />
        {!online && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-800">
            <WifiOff size={13} /> <span className="font-semibold">Modo offline.</span> Registros locais serão sincronizados depois.
            {state.queue.length > 0 && <button onClick={sync} className="ml-auto font-bold underline">{state.queue.length} pendente(s) · Sincronizar</button>}
          </div>
        )}
        <main className="mx-auto max-w-6xl px-3 pb-28 pt-4 sm:px-5 lg:pb-10 lg:pt-7">
          {pages[current] ?? <DashboardPage />}
        </main>
      </div>
      <BottomNav />
      <Toasts />
    </div>
  );
}
