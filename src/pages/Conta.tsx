import { useState } from 'react';
import { Building2, KeyRound, Mail, UserRound } from 'lucide-react';
import { condominios } from '../data';
import { useApp } from '../store';
import { Badge, Button, Card, Field, PageHeader, inputClass } from '../ui';

const ROLE_LABEL: Record<string, string> = {
  sindico: 'Síndico', morador: 'Morador', porteiro: 'Porteiro',
  prestador: 'Prestador', admin: 'Administrador',
};

export function ContaPage() {
  const { session, changePassword } = useApp();
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    setSalvando(true);
    const ok = await changePassword(senhaAtual, novaSenha);
    setSalvando(false);
    if (ok) {
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
    }
  };

  const condominio = condominios.find((c) => c.id === session?.condoId);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Perfil" title="Minha conta" subtitle="Dados de acesso e segurança da sua conta." />

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand-600"><UserRound size={22} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-slate-900">{session?.name}</p>
            <p className="flex items-center gap-1.5 text-xs text-slate-500"><Mail size={13} /> {session?.userId}</p>
          </div>
          <Badge tone="blue">{ROLE_LABEL[session?.role ?? 'morador']}</Badge>
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
          <Building2 size={15} className="text-brand-500" /> {condominio?.nome ?? session?.condoId}
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><KeyRound size={18} /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Alterar senha</h2>
            <p className="text-xs text-slate-500">Ao salvar, outras sessões deste usuário são encerradas.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Senha atual"><input type="password" className={inputClass} value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="Nova senha" hint="Mínimo de 6 caracteres"><input type="password" className={inputClass} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirmar nova senha"><input type="password" className={inputClass} value={confirmarSenha} onChange={(e) => setConfirmarSenha(e.target.value)} autoComplete="new-password" /></Field>
        </div>
        <Button className="mt-4" disabled={salvando || !senhaAtual || novaSenha.length < 6 || novaSenha !== confirmarSenha} onClick={salvar}>
          {salvando ? 'Salvando...' : 'Salvar nova senha'}
        </Button>
      </Card>
    </div>
  );
}
