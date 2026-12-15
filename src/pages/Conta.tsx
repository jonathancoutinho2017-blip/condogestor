import { useState } from 'react';
import { Building2, Download, KeyRound, Mail, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { condominios } from '../data';
import { useApp } from '../store';
import { Badge, Button, Card, Field, Modal, PageHeader, inputClass } from '../ui';

const ROLE_LABEL: Record<string, string> = {
  sindico: 'Síndico', morador: 'Morador', porteiro: 'Porteiro',
  prestador: 'Prestador', admin: 'Administrador',
};

export function ContaPage() {
  const { session, changePassword, exportMyData, requestDataDeletion } = useApp();
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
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

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={18} /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Privacidade e LGPD</h2>
            <p className="text-xs text-slate-500">Você pode exportar seus dados ou solicitar a exclusão da sua conta.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Download size={16} />} onClick={exportMyData}>Baixar meus dados (JSON)</Button>
          <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setConfirmarExclusao(true)}>Solicitar exclusão da conta</Button>
        </div>
      </Card>

      <Modal
        open={confirmarExclusao}
        onClose={() => setConfirmarExclusao(false)}
        title="Excluir minha conta"
        subtitle="Esta ação desativa a conta e encerra todas as sessões."
        footer={<><Button variant="secondary" onClick={() => setConfirmarExclusao(false)}>Cancelar</Button><Button variant="danger" onClick={async () => { if (await requestDataDeletion()) setConfirmarExclusao(false); }}>Confirmar exclusão</Button></>}
      >
        <p className="text-sm leading-relaxed text-slate-600">A solicitação fica registrada na auditoria e a conta deixa de permitir acesso imediatamente. Em uma instalação real, esta ação acionaria o fluxo formal de exclusão de dados previsto na política de privacidade.</p>
      </Modal>
    </div>
  );
}
