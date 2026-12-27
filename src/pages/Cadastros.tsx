import { useMemo, useState } from 'react';
import {
  Building2, CalendarDays, Car, ClipboardList, Download, Eye, FileText, Mail, Phone,
  Plane, Plus, Search, Shield, Upload, UserCheck, UserX, Users,
} from 'lucide-react';
import { useApp } from '../store';
import {
  TAMANHO_MAX_ANEXO, extensaoDoArquivo, formatarTamanho, mimePermitidoPara, tamanhoEmBytes,
} from '../anexos';
import type { Doc, Employee, Resident, Role, Unit } from '../types';
import {
  Avatar, Badge, Button, Card, Empty, Field, Modal, PageHeader, Row, SectionTitle,
  StatCard, Tabs, inputClass, type Tone,
} from '../ui';
import { fmtDate, todayISO, uid } from '../utils';

const TODAS_ROLES: Role[] = ['sindico', 'morador', 'porteiro', 'prestador', 'admin'];
const ROLE_LABEL: Record<Role, string> = {
  sindico: 'Síndico',
  morador: 'Morador',
  porteiro: 'Porteiro',
  prestador: 'Prestador',
  admin: 'Admin',
};
const TIPO_LABEL: Record<Resident['tipo'], string> = {
  proprietario: 'Proprietário',
  inquilino: 'Inquilino',
  dependente: 'Dependente',
};
const tipoStone = (tipo: Resident['tipo']): Tone =>
  tipo === 'proprietario' ? 'blue' : tipo === 'inquilino' ? 'violet' : 'slate';
const employeeTone = (status: Employee['status']): Tone =>
  status === 'Ativo' ? 'green' : status === 'Férias' ? 'blue' : 'amber';

/* -------------------------------------------------------------------------- */
/* Unidades                                                                    */
/* -------------------------------------------------------------------------- */

export function UnidadesPage() {
  const { state, session, add, log, notify } = useApp();
  const canEdit = session?.role === 'sindico' || session?.role === 'admin';

  const [bloco, setBloco] = useState('todos');
  const [andar, setAndar] = useState('todos');
  const [busca, setBusca] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ bloco: 'A', andar: '1', numero: '', proprietario: '', inquilino: '', vagas: '1' });

  const blocos = useMemo(
    () => Array.from(new Set(state.units.map((u) => u.bloco))).sort(),
    [state.units],
  );
  const andares = useMemo(
    () => Array.from(new Set(state.units.map((u) => u.andar))).sort((a, b) => a - b),
    [state.units],
  );
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return state.units.filter((u) => {
      const matchBloco = bloco === 'todos' || u.bloco === bloco;
      const matchAndar = andar === 'todos' || u.andar === Number(andar);
      const matchBusca = !q || `${u.numero} ${u.bloco} ${u.proprietario} ${u.inquilino ?? ''}`.toLowerCase().includes(q);
      return matchBloco && matchAndar && matchBusca;
    });
  }, [state.units, bloco, andar, busca]);

  const ocupadas = state.units.filter((u) => Boolean(u.inquilino)).length;
  const totalVagas = state.units.reduce((sum, u) => sum + u.vagas, 0);

  const salvar = () => {
    const numero = form.numero.trim();
    const proprietario = form.proprietario.trim();
    const blocoNovo = form.bloco.trim().toUpperCase();
    if (!blocoNovo || !form.andar.trim() || !numero || !proprietario) {
      notify('Preencha bloco, andar, número e proprietário.', 'error');
      return;
    }
    const unidade: Unit = {
      id: uid(),
      bloco: blocoNovo,
      andar: Number(form.andar),
      numero,
      proprietario,
      inquilino: form.inquilino.trim() || undefined,
      vagas: Math.max(0, Number(form.vagas) || 0),
    };
    add('units', unidade);
    log('Cadastrou nova unidade', `Bloco ${unidade.bloco} · Apto ${unidade.numero}`);
    notify('Unidade cadastrada com sucesso.');
    setOpen(false);
    setForm({ bloco: 'A', andar: '1', numero: '', proprietario: '', inquilino: '', vagas: '1' });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Gestão cadastral"
        title="Unidades"
        subtitle="Localize apartamentos por torre, andar e número, com proprietário, inquilino e vagas."
        action={canEdit ? <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Nova unidade</Button> : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Unidades cadastradas" value={state.units.length} icon={<Building2 size={18} />} tone="blue" />
        <StatCard label="Com inquilino" value={ocupadas} hint={`${state.units.length - ocupadas} sem inquilino`} icon={<Users size={18} />} tone="violet" />
        <StatCard label="Vagas de garagem" value={totalVagas} icon={<Car size={18} />} tone="amber" />
        <StatCard label="Blocos ativos" value={blocos.length} icon={<Building2 size={18} />} tone="green" />
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Buscar unidade">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${inputClass} pl-9`} placeholder="Número, proprietário ou inquilino" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </Field>
          <Field label="Bloco (torre)">
            <select className={inputClass} value={bloco} onChange={(e) => setBloco(e.target.value)}>
              <option value="todos">Todos os blocos</option>
              {blocos.map((b) => <option key={b} value={b}>Bloco {b}</option>)}
            </select>
          </Field>
          <Field label="Andar">
            <select className={inputClass} value={andar} onChange={(e) => setAndar(e.target.value)}>
              <option value="todos">Todos os andares</option>
              {andares.map((a) => <option key={a} value={String(a)}>{a}º andar</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <div>
        <SectionTitle title={`Unidades encontradas (${lista.length})`} />
        {lista.length === 0 ? (
          <Empty icon={<Building2 size={22} />} title="Nenhuma unidade encontrada" text="Ajuste os filtros de bloco, andar ou busca." action={<Button variant="secondary" size="sm" onClick={() => { setBloco('todos'); setAndar('todos'); setBusca(''); }}>Limpar filtros</Button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((u) => (
              <Card key={u.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Building2 size={19} /></span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">Apto {u.numero}</p>
                      <p className="text-xs text-slate-500">Bloco {u.bloco} · {u.andar}º andar</p>
                    </div>
                  </div>
                  <Badge tone="slate"><Car size={12} /> {u.vagas} {u.vagas === 1 ? 'vaga' : 'vagas'}</Badge>
                </div>
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={u.proprietario} size={28} />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-700">{u.proprietario}</p>
                      <p className="text-[11px] text-slate-400">Proprietário</p>
                    </div>
                  </div>
                  {u.inquilino ? (
                    <div className="flex items-center gap-2">
                      <Avatar name={u.inquilino} size={28} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-700">{u.inquilino}</p>
                        <p className="text-[11px] text-slate-400">Inquilino</p>
                      </div>
                    </div>
                  ) : (
                    <p className="pl-9 text-[11px] text-slate-400">Sem inquilino informado</p>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nova unidade"
        subtitle="Cadastre uma unidade e vincule proprietário e inquilino."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={salvar}>Salvar unidade</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bloco (torre)"><input className={inputClass} value={form.bloco} onChange={(e) => setForm({ ...form, bloco: e.target.value })} placeholder="A" /></Field>
          <Field label="Andar"><input className={inputClass} type="number" min={0} value={form.andar} onChange={(e) => setForm({ ...form, andar: e.target.value })} /></Field>
          <Field label="Número da unidade"><input className={inputClass} value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} placeholder="203" /></Field>
          <Field label="Vagas de garagem"><input className={inputClass} type="number" min={0} value={form.vagas} onChange={(e) => setForm({ ...form, vagas: e.target.value })} /></Field>
          <Field label="Proprietário" className="sm:col-span-2"><input className={inputClass} value={form.proprietario} onChange={(e) => setForm({ ...form, proprietario: e.target.value })} placeholder="Nome completo" /></Field>
          <Field label="Inquilino (opcional)" className="sm:col-span-2"><input className={inputClass} value={form.inquilino} onChange={(e) => setForm({ ...form, inquilino: e.target.value })} placeholder="Deixe em branco se não houver" /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Moradores                                                                   */
/* -------------------------------------------------------------------------- */

export function MoradoresPage() {
  const { state, session, add, update, log, notify } = useApp();
  const canEdit = session?.role === 'sindico' || session?.role === 'admin';

  const [bloco, setBloco] = useState('todos');
  const [tipo, setTipo] = useState<'todos' | Resident['tipo']>('todos');
  const [busca, setBusca] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ nome: '', tipo: 'proprietario' as Resident['tipo'], unidade: '', bloco: 'A', email: '', telefone: '' });

  const blocos = useMemo(
    () => Array.from(new Set(state.residents.map((r) => r.bloco))).sort(),
    [state.residents],
  );
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return state.residents.filter((r) => {
      const matchBloco = bloco === 'todos' || r.bloco === bloco;
      const matchTipo = tipo === 'todos' || r.tipo === tipo;
      const matchBusca = !q || `${r.nome} ${r.unidade} ${r.email} ${r.telefone}`.toLowerCase().includes(q);
      return matchBloco && matchTipo && matchBusca;
    });
  }, [state.residents, bloco, tipo, busca]);

  const ativos = state.residents.filter((r) => r.ativo).length;
  const proprietarios = state.residents.filter((r) => r.tipo === 'proprietario').length;
  const inquilinos = state.residents.filter((r) => r.tipo === 'inquilino').length;

  const alternarStatus = (r: Resident) => {
    const novo = !r.ativo;
    update('residents', r.id, { ativo: novo });
    log(novo ? 'Ativou morador' : 'Inativou morador', `${r.nome} · ${r.bloco}-${r.unidade}`);
    notify(novo ? `${r.nome} ativado com sucesso.` : `${r.nome} inativado com sucesso.`, novo ? 'success' : 'info');
  };

  const salvar = () => {
    const nome = form.nome.trim();
    const unidade = form.unidade.trim();
    if (!nome || !unidade || !form.bloco.trim()) {
      notify('Preencha nome, bloco e unidade.', 'error');
      return;
    }
    const resident: Resident = {
      id: uid(),
      nome,
      tipo: form.tipo,
      unidade,
      bloco: form.bloco.trim().toUpperCase(),
      email: form.email.trim() || '—',
      telefone: form.telefone.trim() || '—',
      ativo: true,
    };
    add('residents', resident);
    log('Cadastrou novo morador', `${resident.nome} · ${resident.bloco}-${resident.unidade} · ${TIPO_LABEL[resident.tipo]}`);
    notify('Morador cadastrado com sucesso.');
    setOpen(false);
    setForm({ nome: '', tipo: 'proprietario', unidade: '', bloco: 'A', email: '', telefone: '' });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Gestão cadastral"
        title="Moradores"
        subtitle="Cadastro de proprietários, inquilinos e dependentes por unidade."
        action={canEdit ? <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Novo morador</Button> : undefined}
      />

      <Card className="border-brand-200/70 bg-brand-50/40 p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-brand-600 shadow-sm"><Shield size={18} /></span>
          <div>
            <p className="text-sm font-bold text-slate-800">Proprietário e inquilino são subtipos do perfil morador</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Embora compartilhem o perfil de morador, as permissões são distintas: o <strong>proprietário</strong> responde pela unidade, vota em assembleias e acessa documentos financeiros; o <strong>inquilino</strong> usa áreas comuns, registra ocorrências e faz reservas, sem direito a voto nem acesso às finanças. Dependentes não recebem login.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge tone="blue">Proprietário · voto e finanças</Badge>
              <Badge tone="violet">Inquilino · uso e ocorrências</Badge>
              <Badge tone="slate">Dependente · sem login</Badge>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Moradores cadastrados" value={state.residents.length} icon={<Users size={18} />} tone="blue" />
        <StatCard label="Ativos" value={ativos} hint={`${state.residents.length - ativos} inativos`} icon={<UserCheck size={18} />} tone="green" />
        <StatCard label="Proprietários" value={proprietarios} icon={<Building2 size={18} />} tone="violet" />
        <StatCard label="Inquilinos" value={inquilinos} icon={<Users size={18} />} tone="amber" />
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Buscar morador">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${inputClass} pl-9`} placeholder="Nome, unidade, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </Field>
          <Field label="Bloco">
            <select className={inputClass} value={bloco} onChange={(e) => setBloco(e.target.value)}>
              <option value="todos">Todos os blocos</option>
              {blocos.map((b) => <option key={b} value={b}>Bloco {b}</option>)}
            </select>
          </Field>
          <Field label="Tipo de perfil">
            <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value as 'todos' | Resident['tipo'])}>
              <option value="todos">Todos os tipos</option>
              <option value="proprietario">Proprietário</option>
              <option value="inquilino">Inquilino</option>
              <option value="dependente">Dependente</option>
            </select>
          </Field>
        </div>
      </Card>

      <div>
        <SectionTitle title={`Moradores encontrados (${lista.length})`} />
        {lista.length === 0 ? (
          <Empty icon={<Users size={22} />} title="Nenhum morador encontrado" text="Ajuste os filtros ou cadastre um novo morador." action={<Button variant="secondary" size="sm" onClick={() => { setBloco('todos'); setTipo('todos'); setBusca(''); }}>Limpar filtros</Button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((r) => (
              <Card key={r.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={r.nome} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{r.nome}</p>
                    <p className="text-xs text-slate-500">Bloco {r.bloco} · Apto {r.unidade}</p>
                  </div>
                  <Badge tone={r.ativo ? 'green' : 'slate'}>{r.ativo ? 'Ativo' : 'Inativo'}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge tone={tipoStone(r.tipo)}>{TIPO_LABEL[r.tipo]}</Badge>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Mail size={12} />{r.email}</span>
                </div>
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500"><Phone size={12} />{r.telefone}</p>
                {canEdit && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <Button
                      size="sm"
                      variant={r.ativo ? 'secondary' : 'success'}
                      icon={r.ativo ? <UserX size={14} /> : <UserCheck size={14} />}
                      onClick={() => alternarStatus(r)}
                    >
                      {r.ativo ? 'Inativar' : 'Ativar'}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo morador"
        subtitle="Proprietário e inquilino são perfis distintos, com permissões diferentes."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={salvar}>Salvar morador</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" className="sm:col-span-2"><input className={inputClass} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Nome do morador" /></Field>
          <Field label="Tipo de perfil" className="sm:col-span-2">
            <select className={inputClass} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as Resident['tipo'] })}>
              <option value="proprietario">Proprietário · voto e finanças</option>
              <option value="inquilino">Inquilino · uso e ocorrências</option>
              <option value="dependente">Dependente · sem login</option>
            </select>
          </Field>
          <Field label="Bloco"><input className={inputClass} value={form.bloco} onChange={(e) => setForm({ ...form, bloco: e.target.value })} placeholder="A" /></Field>
          <Field label="Unidade"><input className={inputClass} value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value })} placeholder="203" /></Field>
          <Field label="E-mail"><input className={inputClass} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="nome@email.com" /></Field>
          <Field label="Telefone"><input className={inputClass} value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} placeholder="(38) 99999-0000" /></Field>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Novo cadastro é criado como ativo. Permissões de inquilino não incluem acesso financeiro.</p>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Funcionários                                                                 */
/* -------------------------------------------------------------------------- */

type TabFuncionario = 'todos' | Employee['status'];
const TABS_FUNCIONARIO: { id: TabFuncionario; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'Ativo', label: 'Ativos' },
  { id: 'Férias', label: 'Férias' },
  { id: 'Afastado', label: 'Afastados' },
];
const TREINAMENTOS = [
  { titulo: 'Boas práticas na portaria', data: '12/05/2026', carga: '4h', status: 'Concluído' },
  { titulo: 'Primeiros socorros', data: '28/04/2026', carga: '8h', status: 'Concluído' },
  { titulo: 'Prevenção a incêndio', data: '10/03/2026', carga: '6h', status: 'Concluído' },
  { titulo: 'Atendimento ao condômino', data: '22/02/2026', carga: '3h', status: 'Concluído' },
];

export function FuncionariosPage() {
  const { state, session, add, update, log, notify } = useApp();
  const canEdit = session?.role === 'sindico' || session?.role === 'admin';

  const [aba, setAba] = useState<TabFuncionario>('todos');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ nome: '', funcao: '', escala: '', telefone: '' });

  const lista = useMemo(
    () => state.employees.filter((e) => aba === 'todos' || e.status === aba),
    [state.employees, aba],
  );
  const ativos = state.employees.filter((e) => e.status === 'Ativo').length;
  const afastados = state.employees.filter((e) => e.status !== 'Ativo').length;
  const funcoes = new Set(state.employees.map((e) => e.funcao)).size;
  const ocorrenciasInternas = state.occurrences.filter((o) => ['Segurança', 'Portaria'].includes(o.categoria)).slice(0, 4);

  const mudarStatus = (e: Employee, status: Employee['status']) => {
    if (e.status === status) return;
    update('employees', e.id, { status });
    log('Atualizou situação do funcionário', `${e.nome} · ${status}`);
    notify(`${e.nome}: situação alterada para ${status}.`);
  };

  const salvar = () => {
    const nome = form.nome.trim();
    const funcao = form.funcao.trim();
    if (!nome || !funcao) {
      notify('Preencha nome e função.', 'error');
      return;
    }
    const employee: Employee = {
      id: uid(),
      nome,
      funcao,
      escala: form.escala.trim() || 'A definir',
      telefone: form.telefone.trim() || '—',
      status: 'Ativo',
    };
    add('employees', employee);
    log('Cadastrou novo funcionário', `${employee.nome} · ${employee.funcao}`);
    notify('Funcionário cadastrado com sucesso.');
    setOpen(false);
    setForm({ nome: '', funcao: '', escala: '', telefone: '' });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Gestão cadastral"
        title="Funcionários"
        subtitle="Equipe, escalas, férias, afastamentos e registros internos."
        action={canEdit ? <Button icon={<Plus size={16} />} onClick={() => setOpen(true)}>Novo funcionário</Button> : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Funcionários" value={state.employees.length} icon={<ClipboardList size={18} />} tone="blue" />
        <StatCard label="Em atividade" value={ativos} icon={<UserCheck size={18} />} tone="green" />
        <StatCard label="Férias/afastamento" value={afastados} icon={<Plane size={18} />} tone="amber" />
        <StatCard label="Funções distintas" value={funcoes} icon={<Users size={18} />} tone="violet" />
      </div>

      <div>
        <Tabs items={TABS_FUNCIONARIO} active={aba} onChange={setAba} />
        {lista.length === 0 ? (
          <Empty icon={<ClipboardList size={22} />} title="Nenhum funcionário nesta situação" text="Selecione outra aba para ver a equipe." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((e) => (
              <Card key={e.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={e.nome} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{e.nome}</p>
                    <p className="text-xs text-slate-500">{e.funcao}</p>
                  </div>
                  <Badge tone={employeeTone(e.status)}>{e.status}</Badge>
                </div>
                <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                  <p className="inline-flex items-center gap-1.5"><CalendarDays size={13} /> Escala: {e.escala}</p>
                  <p className="inline-flex items-center gap-1.5"><Phone size={13} /> {e.telefone}</p>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                    {(['Ativo', 'Férias', 'Afastado'] as Employee['status'][]).map((s) => (
                      <button
                        key={s}
                        onClick={() => mudarStatus(e, s)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${e.status === s ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Ocorrências internas recentes" />
          <div className="divide-y divide-slate-100">
            {ocorrenciasInternas.length === 0 ? (
              <p className="py-4 text-xs text-slate-400">Nenhuma ocorrência interna registrada.</p>
            ) : (
              ocorrenciasInternas.map((o) => (
                <Row
                  key={o.id}
                  icon={<Shield size={16} />}
                  title={o.titulo}
                  subtitle={`${o.categoria} · ${o.local}`}
                  right={<Badge tone={o.status === 'resolvida' ? 'green' : 'amber'}>{o.status === 'resolvida' ? 'Encerrada' : 'Em acompanhamento'}</Badge>}
                />
              ))
            )}
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle title="Treinamentos da equipe" />
          <div className="divide-y divide-slate-100">
            {TREINAMENTOS.map((t) => (
              <Row
                key={t.titulo}
                icon={<ClipboardList size={16} />}
                title={t.titulo}
                subtitle={`${t.data} · Carga horária ${t.carga}`}
                right={<Badge tone="green">{t.status}</Badge>}
              />
            ))}
          </div>
        </Card>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo funcionário"
        subtitle="O cadastro é criado com situação Ativo."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={salvar}>Salvar funcionário</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" className="sm:col-span-2"><input className={inputClass} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Nome do funcionário" /></Field>
          <Field label="Função"><input className={inputClass} value={form.funcao} onChange={(e) => setForm({ ...form, funcao: e.target.value })} placeholder="Porteiro, zelador..." /></Field>
          <Field label="Escala"><input className={inputClass} value={form.escala} onChange={(e) => setForm({ ...form, escala: e.target.value })} placeholder="Manhã · 06h–14h" /></Field>
          <Field label="Telefone" className="sm:col-span-2"><input className={inputClass} value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} placeholder="(38) 99999-0000" /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Documentos                                                                  */
/* -------------------------------------------------------------------------- */

export function DocumentosPage() {
  const { state, session, add, log, notify, uploadAnexo } = useApp();
  const role = session?.role;
  const canEdit = role === 'sindico' || role === 'admin';

  const [categoria, setCategoria] = useState('todas');
  const [busca, setBusca] = useState('');
  const [selecionado, setSelecionado] = useState<Doc | null>(null);
  const [openUpload, setOpenUpload] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [form, setForm] = useState<{ nome: string; categoria: string; versao: string; arquivo: File | null }>({ nome: '', categoria: 'Institucional', versao: 'v1.0', arquivo: null });
  const [acesso, setAcesso] = useState<Role[]>(['sindico', 'admin']);

  const visiveis = useMemo(
    () => state.docs.filter((d) => (role ? d.acesso.includes(role) : false)),
    [state.docs, role],
  );
  const categorias = useMemo(
    () => Array.from(new Set(visiveis.map((d) => d.categoria))).sort(),
    [visiveis],
  );
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return visiveis
      .filter((d) => (categoria === 'todas' || d.categoria === categoria) && (!q || `${d.nome} ${d.categoria}`.toLowerCase().includes(q)))
      .sort((a, b) => b.atualizado.localeCompare(a.atualizado));
  }, [visiveis, categoria, busca]);

  const anexoDoDoc = (doc: Doc) => (doc.anexoId ? state.attachments.find((a) => a.id === doc.anexoId) : undefined);

  const baixar = (doc: Doc) => {
    const anexo = anexoDoDoc(doc);
    if (!anexo) {
      notify('Documento de exemplo sem arquivo anexado. Envie um novo documento com arquivo para baixar.', 'info');
      return;
    }
    const link = document.createElement('a');
    link.href = anexo.dataUrl;
    link.download = anexo.nome;
    document.body.appendChild(link);
    link.click();
    link.remove();
    log('Baixou documento', `${doc.nome} · ${anexo.nome}`);
    notify(`Download de "${doc.nome}" iniciado.`);
  };

  const alternarAcesso = (r: Role) => {
    setAcesso((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const selecionarArquivo = (arquivo: File | null) => {
    if (!arquivo) {
      setForm((f) => ({ ...f, arquivo: null }));
      return;
    }
    if (arquivo.size > TAMANHO_MAX_ANEXO) {
      notify(`"${arquivo.name}" passa de 5 MB. Escolha um arquivo menor.`, 'error');
      return;
    }
    if (!mimePermitidoPara('docs', arquivo.type)) {
      notify('Tipo de arquivo não permitido. Envie PDF, imagem, texto ou documento do Office.', 'error');
      return;
    }
    setForm((f) => ({
      ...f,
      arquivo,
      nome: f.nome.trim() ? f.nome : arquivo.name.replace(/\.[^.]+$/, ''),
    }));
  };

  const salvar = async () => {
    const nome = form.nome.trim();
    if (!nome) {
      notify('Informe o nome do documento.', 'error');
      return;
    }
    if (acesso.length === 0) {
      notify('Selecione ao menos um perfil com acesso.', 'error');
      return;
    }
    if (!form.arquivo) {
      notify('Selecione o arquivo que será anexado ao documento.', 'error');
      return;
    }
    setEnviando(true);
    const docId = uid();
    const anexoId = uid();
    const anexo = await uploadAnexo('docs', docId, form.arquivo, anexoId);
    if (!anexo) {
      setEnviando(false);
      return;
    }
    const doc: Doc = {
      id: docId,
      nome,
      categoria: form.categoria.trim() || 'Institucional',
      versao: form.versao.trim() || 'v1.0',
      atualizado: todayISO(),
      tamanho: formatarTamanho(tamanhoEmBytes(anexo.dataUrl)),
      acesso,
      anexoId: anexo.id,
      mime: anexo.mime,
    };
    add('docs', doc);
    log('Enviou novo documento', `${doc.nome} · ${doc.categoria} · ${doc.tamanho}`);
    notify('Documento enviado para a biblioteca.');
    setOpenUpload(false);
    setEnviando(false);
    setForm({ nome: '', categoria: 'Institucional', versao: 'v1.0', arquivo: null });
    setAcesso(['sindico', 'admin']);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Gestão documental"
        title="Documentos"
        subtitle="Biblioteca com arquivos reais, categoria, versão e nível de acesso."
        action={canEdit ? <Button icon={<Plus size={16} />} onClick={() => setOpenUpload(true)}>Enviar documento</Button> : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Documentos disponíveis" value={visiveis.length} hint={`Acesso liberado para ${role ? ROLE_LABEL[role] : 'visitante'}`} icon={<FileText size={18} />} tone="blue" />
        <StatCard label="Categorias" value={categorias.length} icon={<Shield size={18} />} tone="violet" />
        <StatCard label="Exibidos agora" value={lista.length} icon={<Eye size={18} />} tone="green" />
        <StatCard label="Perfil atual" value={role ? ROLE_LABEL[role] : '—'} icon={<Users size={18} />} tone="amber" />
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Buscar documento">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${inputClass} pl-9`} placeholder="Nome ou categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </Field>
          <Field label="Categoria">
            <select className={inputClass} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="todas">Todas as categorias</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Somente documentos autorizados para o seu perfil são exibidos.</p>
      </Card>

      <div>
        <SectionTitle title={`Arquivos (${lista.length})`} />
        {lista.length === 0 ? (
          <Empty icon={<FileText size={22} />} title="Nenhum documento disponível" text="Não há arquivos para este perfil ou filtro." action={<Button variant="secondary" size="sm" onClick={() => { setCategoria('todas'); setBusca(''); }}>Limpar filtros</Button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((d) => {
              const anexo = anexoDoDoc(d);
              return (
                <Card key={d.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><FileText size={19} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-bold text-slate-900">{d.nome}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{d.categoria} · {d.versao}</p>
                    </div>
                    <Badge tone="blue">{extensaoDoArquivo(d.nome, d.mime)}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <Badge tone={anexo ? 'green' : 'slate'}>{anexo ? 'Arquivo anexado' : 'Exemplo'}</Badge>
                    <span>{fmtDate(d.atualizado)}</span>
                    <span>· {d.tamanho}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {d.acesso.map((r) => <Badge key={r} tone="slate" className="!text-[10px]">{ROLE_LABEL[r]}</Badge>)}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <Button size="sm" variant="secondary" icon={<Eye size={14} />} onClick={() => setSelecionado(d)}>Detalhes</Button>
                    {anexo
                      ? <Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={() => baixar(d)}>Baixar</Button>
                      : <span className="text-[11px] text-slate-400">Sem arquivo para baixar</span>}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selecionado)}
        onClose={() => setSelecionado(null)}
        title={selecionado?.nome ?? 'Documento'}
        subtitle="Detalhes do arquivo e controle de acesso."
        footer={<><Button variant="secondary" onClick={() => setSelecionado(null)}>Fechar</Button>{selecionado && anexoDoDoc(selecionado) && <Button icon={<Download size={15} />} onClick={() => baixar(selecionado)}>Baixar arquivo</Button>}</>}
      >
        {selecionado && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2"><span className="text-slate-500">Categoria</span><Badge tone="blue">{selecionado.categoria}</Badge></div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2"><span className="text-slate-500">Versão</span><span className="font-semibold text-slate-800">{selecionado.versao}</span></div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2"><span className="text-slate-500">Atualizado em</span><span className="font-semibold text-slate-800">{fmtDate(selecionado.atualizado)}</span></div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2"><span className="text-slate-500">Tamanho</span><span className="font-semibold text-slate-800">{selecionado.tamanho}</span></div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
              <span className="text-slate-500">Arquivo</span>
              {anexoDoDoc(selecionado)
                ? <Badge tone="green">{extensaoDoArquivo(selecionado.nome, selecionado.mime)} · {anexoDoDoc(selecionado)?.nome}</Badge>
                : <Badge tone="slate">Exemplo sem arquivo anexado</Badge>}
            </div>
            <div>
              <p className="mb-2 text-slate-500">Perfis com acesso</p>
              <div className="flex flex-wrap gap-1.5">{selecionado.acesso.map((r) => <Badge key={r} tone="green">{ROLE_LABEL[r]}</Badge>)}</div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={openUpload}
        onClose={() => setOpenUpload(false)}
        title="Enviar documento"
        subtitle="Anexe o arquivo real, defina categoria, versão e perfis autorizados."
        footer={<><Button variant="secondary" onClick={() => setOpenUpload(false)} disabled={enviando}>Cancelar</Button><Button onClick={() => void salvar()} disabled={enviando} icon={<Upload size={15} />}>{enviando ? 'Enviando...' : 'Enviar documento'}</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Arquivo do documento" className="sm:col-span-2" hint="PDF, imagem, texto ou Office, até 5 MB. O conteúdo fica disponível apenas para os perfis autorizados.">
            <input
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*"
              onChange={(e) => selecionarArquivo(e.target.files?.[0] ?? null)}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-brand-700"
            />
          </Field>
          {form.arquivo && (
            <p className="sm:col-span-2 -mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              <FileText size={14} /> {form.arquivo.name} · {formatarTamanho(form.arquivo.size)}
            </p>
          )}
          <Field label="Nome do documento" className="sm:col-span-2"><input className={inputClass} value={form.nome} maxLength={120} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Regulamento Interno" /></Field>
          <Field label="Categoria"><input className={inputClass} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} /></Field>
          <Field label="Versão"><input className={inputClass} value={form.versao} onChange={(e) => setForm({ ...form, versao: e.target.value })} placeholder="v1.0" /></Field>
        </div>
        <p className="mb-2 mt-4 text-xs font-semibold text-slate-600">Perfis com acesso</p>
        <div className="flex flex-wrap gap-2">
          {TODAS_ROLES.map((r) => (
            <button
              key={r}
              onClick={() => alternarAcesso(r)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 transition ${acesso.includes(r) ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-500 ring-slate-200 hover:bg-slate-50'}`}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
