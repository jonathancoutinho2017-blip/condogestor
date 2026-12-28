import { useState } from 'react';
import { ArrowRight, Building2, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck, Users } from 'lucide-react';
import { accounts, condo } from '../data';
import { useNav } from '../nav';
import { useApp } from '../store';
import type { Session } from '../types';
import { Avatar, Badge, Button, Card, Field, Modal, inputClass } from '../ui';
import { codigoRecuperacaoValido } from '../recuperacao';

const roleLabel = (a: Session) =>
  a.role === 'sindico' ? 'Síndico' :
  a.role === 'porteiro' ? 'Porteiro' :
  a.role === 'prestador' ? 'Prestador de serviços' :
  a.role === 'admin' ? 'Administrador' :
  a.kind === 'proprietario' ? 'Morador · Proprietário' : 'Morador · Inquilino';

export function LoginPage() {
  const { login, verifyTwoFactor, recoverPassword, notify, busy } = useApp();
  const { navigate } = useNav();
  const [selected, setSelected] = useState(accounts[1]);
  const [email, setEmail] = useState(accounts[1].email);
  const [password, setPassword] = useState('123456');
  const [show, setShow] = useState(false);
  const [etapa, setEtapa] = useState<'login' | 'codigo'>('login');
  const [codigo, setCodigo] = useState('');
  const [recuperar, setRecuperar] = useState(false);
  const [emailRec, setEmailRec] = useState('');
  const [codigoRec, setCodigoRec] = useState('');
  const [novaSenhaRec, setNovaSenhaRec] = useState('');
  const [confirmarRec, setConfirmarRec] = useState('');
  const [erroRec, setErroRec] = useState('');
  const [enviandoRec, setEnviandoRec] = useState(false);

  const abrirRecuperacao = () => {
    setEmailRec(email.trim());
    setCodigoRec('');
    setNovaSenhaRec('');
    setConfirmarRec('');
    setErroRec('');
    setRecuperar(true);
  };

  const recuperarSenha = async () => {
    setErroRec('');
    if (!emailRec.trim() || !codigoRecuperacaoValido(codigoRec)) {
      setErroRec('Informe o e-mail e um código de recuperação válido (10 caracteres).');
      return;
    }
    if (novaSenhaRec.length < 6) {
      setErroRec('A nova senha deve ter ao menos 6 caracteres.');
      return;
    }
    if (novaSenhaRec !== confirmarRec) {
      setErroRec('A confirmação não confere com a nova senha.');
      return;
    }
    setEnviandoRec(true);
    const res = await recoverPassword(emailRec.trim(), codigoRec, novaSenhaRec);
    setEnviandoRec(false);
    if (!res.ok) {
      setErroRec(res.message);
      return;
    }
    setRecuperar(false);
    setEmail(emailRec.trim());
    setPassword('');
    setEtapa('login');
    setCodigo('');
    notify(res.message, 'info');
  };

  const selectAccount = (a: typeof accounts[number]) => {
    setSelected(a);
    setEmail(a.email);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (etapa === 'login') {
      const resultado = await login(email.trim(), password);
      if (resultado.twoFactorRequired) {
        setEtapa('codigo');
        return;
      }
      if (resultado.ok) navigate('inicio');
      return;
    }
    if (await verifyTwoFactor(codigo.trim())) navigate('inicio');
  };

  return (
    <main className="flex min-h-screen bg-slate-50">
      <div className="relative hidden w-[46%] shrink-0 overflow-hidden bg-gradient-to-br from-brand-950 via-[#122248] to-[#1d3a70] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/5" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-blue-500/10" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20"><Building2 size={22} /></div>
          <div>
            <p className="text-lg font-extrabold tracking-tight">Condo<span className="text-blue-300">Gestor</span></p>
            <p className="text-[10px] uppercase tracking-[.2em] text-blue-200/70">Gestão condominial conectada</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <Badge tone="blue" className="!bg-white/10 !text-blue-100 !ring-white/20">Plataforma completa</Badge>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight">Tudo o que o condomínio precisa, em um só lugar.</h1>
          <p className="mt-4 text-sm leading-relaxed text-blue-100/80">Comunicados, reservas, portaria, assembleias, manutenção e finanças — com um painel feito para cada perfil.</p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            {[
              { icon: Users, t: '5 perfis de acesso' },
              { icon: ShieldCheck, t: 'Segurança e auditoria' },
              { icon: LockKeyhole, t: 'Convites por QR Code' },
              { icon: Building2, t: 'Multi-condomínios' },
            ].map((f) => (
              <div key={f.t} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-3 text-xs text-blue-50 ring-1 ring-white/10">
                <f.icon size={16} className="text-blue-300" /> {f.t}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-[11px] text-blue-200/60">Montes Claros · MG · 2026</p>
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md animate-fadeUp">
          <div className="mb-7 flex items-center gap-3 lg:hidden">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-950 text-white"><Building2 size={20} /></div>
            <p className="text-lg font-extrabold text-slate-900">Condo<span className="text-brand-600">Gestor</span></p>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">{etapa === 'login' ? 'Acesse sua conta' : 'Verificação em duas etapas'}</h2>
          <p className="mt-1.5 text-sm text-slate-500">{etapa === 'login' ? 'Escolha um perfil para explorar a demonstração.' : 'Digite o código de 6 dígitos do seu aplicativo autenticador.'}</p>

          <Card className="mt-6 p-5">
            {etapa === 'login' && <>
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Entrar como</p>
            <div className="grid grid-cols-2 gap-2">
              {accounts.map((a) => (
                <button
                  key={a.userId}
                  type="button"
                  onClick={() => selectAccount(a)}
                  className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition ${selected.userId === a.userId ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/15' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}
                >
                  <Avatar name={a.name} size={30} />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold text-slate-800">{a.name.split(' ')[0]}</span>
                    <span className="block truncate text-[10px] text-slate-600">{roleLabel(a).replace('Morador · ', '')}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
              <strong className="text-slate-700">{condo.nome}</strong><br />{condo.endereco}
            </div>
            </>}

            <form onSubmit={submit} className="mt-5 space-y-4">
              {etapa === 'login' ? <>
              <Field label="Perfil selecionado">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700">
                  <Avatar name={selected.name} size={26} /> {selected.name} <span className="ml-auto text-xs font-normal text-slate-400">{roleLabel(selected)}</span>
                </div>
              </Field>
              <Field label="E-mail">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="seu@email.com" autoComplete="username" />
              </Field>
              <Field label="Senha" hint="Contas de demonstração: senha 123456">
                <div className="relative">
                  <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} pr-11`} placeholder="Digite sua senha" />
                  <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} title={show ? 'Ocultar senha' : 'Mostrar senha'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700">{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                </div>
              </Field>
              </> : (
                <Field label="Código de verificação" hint="6 dígitos, válido por 30 segundos">
                  <input value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} className={`${inputClass} text-center font-mono text-lg tracking-[.35em]`} placeholder="000000" inputMode="numeric" autoFocus />
                </Field>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={busy || (etapa === 'codigo' && codigo.length !== 6)} icon={<ArrowRight size={17} />}>{busy ? 'Verificando...' : etapa === 'login' ? 'Entrar no CondoGestor' : 'Confirmar código'}</Button>
            </form>
            {etapa === 'login' ? <div className="mt-4 flex items-center justify-between text-[11px]">
              <button type="button" onClick={abrirRecuperacao} className="flex items-center gap-1 font-semibold text-brand-600 hover:underline"><KeyRound size={13} /> Esqueci minha senha</button>
              <span className="flex items-center gap-1 text-slate-400"><LockKeyhole size={12} /> Acesso protegido</span>
            </div> : (
              <button type="button" onClick={() => { setEtapa('login'); setCodigo(''); }} className="mt-4 text-[11px] font-semibold text-brand-600 hover:underline">← Voltar para o login</button>
            )}
          </Card>
          <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">Ao continuar, você concorda com a Política de Privacidade e o tratamento de dados conforme a LGPD.</p>
        </div>
      </div>

      <Modal
        open={recuperar}
        onClose={() => setRecuperar(false)}
        title="Recuperar acesso"
        subtitle="Redefina sua senha com um código de recuperação, sem depender de e-mail."
        footer={<>
          <Button variant="secondary" onClick={() => setRecuperar(false)}>Cancelar</Button>
          <Button icon={<KeyRound size={15} />} onClick={() => { void recuperarSenha(); }} disabled={enviandoRec}>{enviandoRec ? 'Redefinindo...' : 'Redefinir senha'}</Button>
        </>}
      >
        <div className="space-y-4">
          <Field label="E-mail">
            <input type="email" value={emailRec} onChange={(e) => setEmailRec(e.target.value)} className={inputClass} placeholder="seu@email.com" autoComplete="username" />
          </Field>
          <Field label="Código de recuperação" hint="Um dos códigos de uso único gerados em Minha conta (formato XXXXX-XXXXX).">
            <input value={codigoRec} onChange={(e) => setCodigoRec(e.target.value.toUpperCase().slice(0, 11))} className={`${inputClass} font-mono tracking-wider`} placeholder="XXXXX-XXXXX" autoComplete="one-time-code" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nova senha" hint="Mínimo de 6 caracteres">
              <input type="password" value={novaSenhaRec} onChange={(e) => setNovaSenhaRec(e.target.value)} className={inputClass} autoComplete="new-password" />
            </Field>
            <Field label="Confirmar nova senha">
              <input type="password" value={confirmarRec} onChange={(e) => setConfirmarRec(e.target.value)} className={inputClass} autoComplete="new-password" />
            </Field>
          </div>
          {erroRec && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{erroRec}</p>}
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
            Cada código pode ser usado uma vez e, ao redefinir a senha, todos os códigos do lote são descartados e as sessões abertas são encerradas.
            Se a verificação em duas etapas estiver ativa, o aplicativo autenticador continuará sendo solicitado no login.
            Não tem códigos? Peça ao administrador para redefinir sua senha em Administração.
          </p>
        </div>
      </Modal>
    </main>
  );
}
