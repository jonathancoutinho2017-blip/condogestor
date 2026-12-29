import type { ReactNode } from 'react';
import {
  AlertTriangle, Banknote, BarChart3, Bell, Building2, CalendarDays, Car, CheckCircle2,
  ChevronRight, ClipboardList, Clock, FileText, Landmark, LockKeyhole, Megaphone,
  MessageSquare, Package, QrCode, Settings, ShieldCheck, Siren, Users, Wallet, Wrench,
} from 'lucide-react';
import { condo } from '../data';
import { useNav } from '../nav';
import { useApp } from '../store';
import type { Role } from '../types';
import { Avatar, Badge, BarChart, Button, Card, Progress, Row, SectionTitle, StatCard, type Tone } from '../ui';
import { fmtBRL, fmtDate, fmtShort, situacaoCobranca, todayISO, totalPagoCobranca } from '../utils';
import { EmergencyButton } from './Portaria';

function Welcome({ name, unit, block, role }: { name: string; unit?: string; block?: string; role: Role }) {
  const roleName: Record<Role, string> = { sindico: 'Síndico', morador: 'Morador', porteiro: 'Portaria', prestador: 'Prestador de serviços', admin: 'Administrador' };
  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl bg-gradient-to-r from-brand-950 via-[#15264c] to-[#21406f] p-5 text-white shadow-card sm:p-6">
      <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/5" />
      <div className="pointer-events-none absolute -bottom-24 right-32 h-48 w-48 rounded-full bg-blue-400/10" />
      <div className="relative">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-blue-200/80"><Bell size={12} /> Bem-vindo de volta</div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Olá, {name.split(' ')[0]}!</h1>
        <p className="mt-1.5 text-xs text-blue-100/80 sm:text-sm">
          {condo.nome} <span className="mx-1.5 text-blue-300/60">·</span> {roleName[role]}
          {unit && <><span className="mx-1.5 text-blue-300/60">·</span> Bloco {block} · Apto {unit}</>}
        </p>
      </div>
    </div>
  );
}

function QuickCard({ icon, title, subtitle, badge, tone = 'blue', onClick }: { icon: ReactNode; title: string; subtitle: string; badge?: string; tone?: Tone; onClick: () => void }) {
  const colors: Record<Tone, string> = { blue: 'text-blue-600', green: 'text-emerald-600', red: 'text-rose-600', amber: 'text-amber-600', violet: 'text-violet-600', slate: 'text-slate-600' };
  return (
    <button onClick={onClick} className="group rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-lg">
      <div className="flex items-start justify-between">
        <span className={`${colors[tone]} transition group-hover:scale-110`}>{icon}</span>
        {badge && <Badge tone={tone}>{badge}</Badge>}
      </div>
      <p className="mt-3 text-sm font-bold text-slate-900">{title}</p>
      <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
    </button>
  );
}

export function DashboardPage() {
  const { state, session, online } = useApp();
  const { navigate } = useNav();
  if (!session) return null;
  const role = session.role;
  const T = todayISO();
  const openOcc = state.occurrences.filter((o) => o.status !== 'resolvida').length;
  const pendingPkg = state.packages.filter((p) => p.status === 'aguardando').length;
  const monthRes = state.reservations.filter((r) => r.status === 'confirmada').length;
  const activeEmergencies = state.emergencies.filter((e) => e.status === 'ativa').length;
  const activeInvites = state.invites.filter((i) => i.status === 'ativo').length;
  const retiradasHoje = state.packages.filter((p) => p.status === 'retirado' && p.retiradoEm === T).length;
  const aguardando = state.packages
    .filter((p) => p.status === 'aguardando')
    .sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm));
  const expenses = state.expenses.reduce((s, e) => s + e.valor, 0);
  // Receita realizada = cobranças confirmadas pelo síndico/admin; vencidas alimentam a inadimplência.
  const chargesValidas = state.charges.filter((c) => c.status !== 'cancelado');
  const revenue = chargesValidas.filter((c) => situacaoCobranca(c) === 'pago').reduce((s, c) => s + totalPagoCobranca(c), 0);
  const unidadesVencidas = new Set(chargesValidas.filter((c) => situacaoCobranca(c) === 'vencido').map((c) => c.unidade)).size;
  const totalUnidades = state.units.length || condo.unidades;
  const inadimplenciaPct = totalUnidades > 0 ? `${((unidadesVencidas / totalUnidades) * 100).toFixed(1).replace('.', ',')}%` : '0,0%';
  const cobrancasAbertas = chargesValidas.filter((c) => situacaoCobranca(c) !== 'pago').length;
  const unread = state.messages.filter((m) => m.para === session.userId && !m.lida).length;
  const unreadNotices = state.notices.filter((n) => !n.lidaPor.includes(session.userId)).length;

  return (
    <div className="space-y-5">
      <Welcome name={session.name} unit={session.unit} block={session.block} role={role} />

      {!online && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <Wrench size={15} /> <strong>Modo offline:</strong> você pode continuar usando o aplicativo normalmente. Os registros serão sincronizados quando a internet voltar.
          {state.queue.length > 0 && <span className="ml-auto font-semibold">{state.queue.length} registro(s) pendente(s)</span>}
        </div>
      )}

      {role === 'morador' && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <QuickCard icon={<CalendarDays size={22} />} title="Reservas" subtitle="Agende espaços comuns" onClick={() => navigate('reservas')} />
            <QuickCard icon={<Package size={22} />} title="Encomendas" subtitle="Acompanhe suas entregas" badge={pendingPkg ? `${pendingPkg} pendentes` : undefined} tone="green" onClick={() => navigate('encomendas')} />
            <QuickCard icon={<Users size={22} />} title="Visitantes" subtitle="Gerar convite digital" tone="violet" onClick={() => navigate('convites')} />
            <QuickCard icon={<AlertTriangle size={22} />} title="Ocorrências" subtitle="Registrar problemas" tone="amber" onClick={() => navigate('ocorrencias')} />
            <QuickCard icon={<Wallet size={22} />} title="Financeiro" subtitle="Boletos e pagamentos" tone="green" onClick={() => navigate('financeiro')} />
            <QuickCard icon={<Banknote size={22} />} title="Pagamentos" subtitle="Pix e cobranças da unidade" tone="green" badge={cobrancasAbertas ? `${cobrancasAbertas} em aberto` : undefined} onClick={() => navigate('pagamentos')} />
            <QuickCard icon={<MessageSquare size={22} />} title="Mensagens" subtitle="Comunicação interna" badge={unread ? String(unread) : undefined} onClick={() => navigate('mensagens')} />
            {session.kind === 'proprietario' && (
              <QuickCard icon={<Landmark size={22} />} title="Votações patrimoniais" subtitle="Decisões de proprietários" tone="violet" onClick={() => navigate('assembleias')} />
            )}
            <QuickCard icon={<FileText size={22} />} title="Documentos" subtitle="Convenção, atas e regulamentos" tone="slate" onClick={() => navigate('documentos')} />
            <QuickCard icon={<QrCode size={22} />} title="Meus convites" subtitle="QR Code para visitantes" tone="blue" onClick={() => navigate('convites')} />
          </div>

          <Card className="border-rose-200 bg-rose-50/60 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-rose-100 text-rose-600"><Siren size={22} /></div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-rose-800">Emergência</p>
                <p className="text-xs text-rose-700/80">Acione a portaria em uma situação de emergência.</p>
              </div>
              <EmergencyButton />
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <SectionTitle title="Últimos comunicados" />
              <button onClick={() => navigate('comunicados')} className="flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">Ver todos <ChevronRight size={13} /></button>
            </div>
            {state.notices.slice(0, 3).map((n) => (
              <Row key={n.id} icon={<Megaphone size={17} />} title={n.titulo} subtitle={`${n.categoria} · ${n.autor} · ${fmtShort(n.data)}`} right={<span className="shrink-0 text-[11px] text-slate-400">{n.destinos[0]}</span>} onClick={() => navigate('comunicados')} />
            ))}
          </Card>
        </>
      )}

      {role === 'sindico' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Ocorrências abertas" value={openOcc} hint="Requerem acompanhamento" icon={<AlertTriangle size={18} />} tone="amber" />
            <StatCard label="Inadimplência" value={inadimplenciaPct} hint={unidadesVencidas ? `${unidadesVencidas} unidade(s) com cobrança vencida` : 'Nenhuma cobrança vencida'} icon={<Wallet size={18} />} tone="red" />
            <StatCard label="Reservas no mês" value={monthRes} hint="Espaços comuns" icon={<CalendarDays size={18} />} tone="blue" />
            <StatCard label="Encomendas pendentes" value={pendingPkg} hint="Aguardando retirada" icon={<Package size={18} />} tone="green" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-4 lg:col-span-2">
              <SectionTitle title="Resumo financeiro" action={<button onClick={() => navigate('financeiro')} className="text-xs font-semibold text-brand-600 hover:underline">Ver detalhes</button>} />
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[11px] text-emerald-700">Receitas recebidas</p><p className="text-base font-extrabold text-emerald-800 sm:text-lg">{fmtBRL(revenue)}</p></div>
                <div className="rounded-xl bg-rose-50 p-3"><p className="text-[11px] text-rose-700">Despesas</p><p className="text-base font-extrabold text-rose-800 sm:text-lg">{fmtBRL(expenses)}</p></div>
                <div className="rounded-xl bg-blue-50 p-3"><p className="text-[11px] text-blue-700">Saldo</p><p className="text-base font-extrabold text-blue-800 sm:text-lg">{fmtBRL(revenue - expenses)}</p></div>
              </div>
              <BarChart height={120} data={['Pessoal', 'Utilidades', 'Serviços', 'Manutenção', 'Admin.'].map((c) => ({ label: c, value: Math.round(state.expenses.filter((e) => e.categoria === c).reduce((s, e) => s + e.valor, 0)) }))} />
            </Card>
            <Card className="p-4">
              <SectionTitle title="Próxima assembleia" action={<button onClick={() => navigate('assembleias')} className="text-xs font-semibold text-brand-600">Ver</button>} />
              {(() => {
                const a = state.assemblies.find((x) => x.status === 'agendada');
                return a ? (
                  <div>
                    <p className="text-sm font-bold text-slate-900">{a.titulo}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={13} /> {fmtDate(a.data)} · {a.hora}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><Building2 size={13} /> {a.local}</p>
                    <div className="mt-4"><div className="mb-1.5 flex justify-between text-[11px] text-slate-500"><span>Confirmações</span><strong>{a.confirmados}/{a.totalUnidades}</strong></div><Progress value={(a.confirmados / a.totalUnidades) * 100} tone="green" /></div>
                    <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={() => navigate('assembleias')}>Abrir assembleia</Button>
                  </div>
                ) : <p className="text-xs text-slate-500">Nenhuma assembleia agendada.</p>;
              })()}
            </Card>
          </div>
          <Card className="p-4">
            <SectionTitle title="Ações rápidas" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <QuickCard icon={<Megaphone size={20} />} title="Comunicados" subtitle="Publicar aviso" onClick={() => navigate('comunicados')} />
              <QuickCard icon={<Banknote size={20} />} title="Pagamentos" subtitle="Cobranças e Pix" badge={cobrancasAbertas ? `${cobrancasAbertas} em aberto` : undefined} tone="green" onClick={() => navigate('pagamentos')} />
              <QuickCard icon={<AlertTriangle size={20} />} title="Ocorrências" subtitle="Analisar chamados" tone="amber" onClick={() => navigate('ocorrencias')} />
              <QuickCard icon={<Wrench size={20} />} title="Manutenção" subtitle="Ordens de serviço" tone="violet" onClick={() => navigate('manutencao')} />
              <QuickCard icon={<Users size={20} />} title="Moradores" subtitle="Cadastros e unidades" onClick={() => navigate('moradores')} />
              <QuickCard icon={<BarChart3 size={20} />} title="Inteligência" subtitle="Indicadores" tone="green" onClick={() => navigate('inteligencia')} />
              <QuickCard icon={<ShieldCheck size={20} />} title="Auditoria" subtitle="Segurança e LGPD" tone="slate" onClick={() => navigate('seguranca')} />
            </div>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="overflow-hidden">
              <div className="px-4 py-3.5"><SectionTitle title="Ocorrências recentes" /></div>
              {state.occurrences.slice(0, 4).map((o) => <Row key={o.id} icon={<AlertTriangle size={16} />} title={o.titulo} subtitle={`${o.local} · ${o.autor}`} right={<Badge tone={o.status === 'resolvida' ? 'green' : o.prioridade === 'alta' ? 'red' : 'amber'}>{o.status}</Badge>} onClick={() => navigate('ocorrencias')} />)}
            </Card>
            <Card className="overflow-hidden">
              <div className="px-4 py-3.5"><SectionTitle title="Agenda da portaria" /></div>
              <Row icon={<QrCode size={16} />} title="Convites ativos" subtitle="QR Codes válidos" right={<Badge tone="blue">{activeInvites}</Badge>} onClick={() => navigate('convites')} />
              <Row icon={<Package size={16} />} title="Encomendas aguardando" subtitle="Retirada na portaria" right={<Badge tone="green">{pendingPkg}</Badge>} onClick={() => navigate('encomendas')} />
              <Row icon={<Siren size={16} />} title="Alertas de emergência ativos" subtitle="Acompanhe e encerre após o atendimento" right={<Badge tone={activeEmergencies ? 'red' : 'slate'}>{activeEmergencies}</Badge>} onClick={() => navigate('emergencias')} />
            </Card>
          </div>
        </>
      )}

      {role === 'porteiro' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Encomendas pendentes" value={pendingPkg} hint="Aguardando retirada" icon={<Package size={18} />} tone="amber" />
            <StatCard label="Retiradas hoje" value={retiradasHoje} hint="Entregues aos moradores" icon={<CheckCircle2 size={18} />} tone="green" />
            <StatCard label="Convites ativos" value={activeInvites} hint="QR Codes válidos" icon={<QrCode size={18} />} tone="violet" />
            <StatCard label="Alertas ativos" value={activeEmergencies} hint="Emergências em aberto" icon={<Siren size={18} />} tone="red" />
          </div>
          {activeEmergencies > 0 && (
            <Card className="flex items-center gap-3 border-rose-200 bg-rose-50 px-4 py-3">
              <Siren size={20} className="text-rose-600" />
              <div className="flex-1"><p className="text-sm font-bold text-rose-800">{activeEmergencies} alerta(s) de emergência ativo(s)</p><p className="text-xs text-rose-700/80">Acompanhe e encerre após o atendimento.</p></div>
              <Button variant="danger" size="sm" onClick={() => navigate('emergencias')}>Ver alertas</Button>
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <SectionTitle title="Operação rápida" />
              <div className="grid grid-cols-2 gap-3">
                <QuickCard icon={<QrCode size={20} />} title="Validar QR Code" subtitle="Ler convite do visitante" tone="blue" onClick={() => navigate('convites')} />
                <QuickCard icon={<Users size={20} />} title="Visitante sem convite" subtitle="Cadastro manual" tone="violet" onClick={() => navigate('portaria')} />
                <QuickCard icon={<Package size={20} />} title="Encomendas" subtitle="Retirada por ID do morador" tone="green" onClick={() => navigate('encomendas')} />
                <QuickCard icon={<Car size={20} />} title="Registrar veículo" subtitle="Placa e vaga" tone="amber" onClick={() => navigate('veiculos')} />
              </div>
              <Button variant="secondary" className="mt-3 w-full" onClick={() => navigate('portaria')} icon={<ShieldCheck size={16} />}>Abrir painel completo da portaria</Button>
            </Card>
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5">
                <SectionTitle title="Encomendas aguardando retirada" />
                <button onClick={() => navigate('encomendas')} className="flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">Abrir <ChevronRight size={13} /></button>
              </div>
              {aguardando.length ? aguardando.slice(0, 5).map((p) => (
                <Row key={p.id} icon={<Package size={16} className="text-amber-600" />} title={p.descricao} subtitle={`${p.unidade} · ${p.destinatario} · recebido em ${fmtShort(p.recebidoEm)}`} right={<span className="shrink-0 text-[11px] text-slate-400">Aguardando</span>} onClick={() => navigate('encomendas')} />
              )) : (
                <p className="px-4 pb-4 text-xs text-slate-500">Nenhuma encomenda aguardando retirada no momento.</p>
              )}
            </Card>
          </div>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600"><Clock size={19} /></div>
              <div className="flex-1"><p className="text-sm font-bold text-slate-800">Modo offline da portaria</p><p className="text-xs text-slate-500">Registros locais são sincronizados automaticamente quando a internet retorna. Convites revogados podem não aparecer no modo offline.</p></div>
              <Button variant="secondary" size="sm" onClick={() => navigate('portaria')}>Sincronizar</Button>
            </div>
          </Card>
        </>
      )}

      {role === 'prestador' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Serviços atribuídos" value={state.maintenances.filter((m) => m.prestador.includes('Elétrica') || m.status !== 'concluida').length} hint="Ordens em aberto" icon={<ClipboardList size={18} />} tone="blue" />
            <StatCard label="Em andamento" value={state.maintenances.filter((m) => m.status === 'em_andamento').length} hint="Execução atual" icon={<Wrench size={18} />} tone="amber" />
            <StatCard label="Concluídos" value={state.maintenances.filter((m) => m.status === 'concluida').length} hint="Últimos 30 dias" icon={<CheckCircle2 size={18} />} tone="green" />
            <StatCard label="Agendamentos" value={3} hint="Próximos atendimentos" icon={<CalendarDays size={18} />} tone="violet" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <SectionTitle title="Ordens de serviço" action={<button onClick={() => navigate('servicos')} className="text-xs font-semibold text-brand-600">Ver todas</button>} />
              {state.maintenances.slice(0, 4).map((m) => <Row key={m.id} icon={<Wrench size={16} />} title={m.titulo} subtitle={`${m.local} · ${m.prestador}`} right={<Badge tone={m.status === 'concluida' ? 'green' : m.status === 'em_andamento' ? 'amber' : 'slate'}>{m.status}</Badge>} onClick={() => navigate('servicos')} />)}
            </Card>
            <Card className="p-4">
              <SectionTitle title="Agenda de atendimentos" />
              {[
                { t: 'Vistoria de incêndio', l: 'Todos os blocos', d: fmtShort(state.maintenances[1]?.previsao) },
                { t: 'Troca de luminárias', l: 'Bloco A · corredores', d: fmtShort(state.maintenances[0]?.previsao) },
                { t: 'Reparo no portão', l: 'Portaria', d: fmtShort(state.maintenances[2]?.previsao) },
              ].map((a) => <div key={a.t} className="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0"><div className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-600"><CalendarDays size={16} /></div><div className="flex-1"><p className="text-sm font-semibold text-slate-800">{a.t}</p><p className="text-xs text-slate-500">{a.l}</p></div><Badge tone="blue">{a.d}</Badge></div>)}
            </Card>
          </div>
          <Card className="p-4 text-center">
            <Button onClick={() => navigate('servicos')} icon={<ClipboardList size={16} />}>Acessar meus serviços</Button>
          </Card>
        </>
      )}

      {role === 'admin' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Condomínios" value={3} hint="2 ativos · 1 em implantação" icon={<Building2 size={18} />} tone="blue" />
            <StatCard label="Usuários" value={state.residents.length + 6} hint="5 perfis de acesso" icon={<Users size={18} />} tone="violet" />
            <StatCard label="Eventos de auditoria" value={state.audit.length} hint="Registro de ações" icon={<ShieldCheck size={18} />} tone="green" />
            <StatCard label="Alertas de suporte" value={2} hint="Chamados abertos" icon={<Bell size={18} />} tone="amber" />
          </div>
          <Card className="p-4">
            <SectionTitle title="Administração do sistema" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <QuickCard icon={<Building2 size={20} />} title="Condomínios" subtitle="Cadastrar e gerenciar" onClick={() => navigate('condominios')} />
              <QuickCard icon={<Users size={20} />} title="Usuários" subtitle="Contas de síndicos" tone="violet" onClick={() => navigate('condominios')} />
              <QuickCard icon={<LockKeyhole size={20} />} title="Permissões" subtitle="Papéis e módulos" tone="amber" onClick={() => navigate('permissoes')} />
              <QuickCard icon={<ShieldCheck size={20} />} title="Segurança" subtitle="Auditoria e LGPD" tone="green" onClick={() => navigate('seguranca')} />
              <QuickCard icon={<Settings size={20} />} title="Configurações" subtitle="Planos e suporte" tone="slate" onClick={() => navigate('configuracoes')} />
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="px-4 py-3.5"><SectionTitle title="Atividade recente" /></div>
            {state.audit.slice(0, 5).map((a) => <Row key={a.id} icon={<Avatar name={a.usuario} size={28} />} title={a.acao} subtitle={`${a.usuario} · ${a.papel} · ${fmtDate(a.data)} ${a.hora}`} right={<span className="hidden text-[11px] text-slate-400 sm:block">{a.detalhe}</span>} />)}
          </Card>
        </>
      )}

      <div className="flex items-center justify-center gap-2 pb-2 text-[11px] text-slate-400">
        <CheckCircle2 size={13} /> CondoGestor · Dados salvos localmente nesta demonstração
      </div>
    </div>
  );
}
