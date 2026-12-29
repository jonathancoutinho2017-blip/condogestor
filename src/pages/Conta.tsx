import { useCallback, useEffect, useState } from 'react';
import { Building2, Copy, Download, History, KeyRound, Laptop, LifeBuoy, LogOut, Mail, MonitorSmartphone, QrCode, RefreshCw, ShieldCheck, Smartphone, Trash2, UserRound } from 'lucide-react';
import { condominios } from '../data';
import { CODIGOS_RECUPERACAO } from '../recuperacao';
import { useApp } from '../store';
import type { ResidentIdInfo, SecurityOverview, UserSession } from '../types';
import { fmtDateTime } from '../utils';
import { Badge, Button, Card, Field, Modal, PageHeader, QRCode, inputClass } from '../ui';

const ROLE_LABEL: Record<string, string> = {
  sindico: 'Síndico', morador: 'Morador', porteiro: 'Porteiro',
  prestador: 'Prestador', admin: 'Administrador',
};

const ICONE_DISPOSITIVO = (dispositivo: string) => (/Android|iOS/i.test(dispositivo) ? Smartphone : Laptop);

export function ContaPage() {
  const {
    session, changePassword, exportMyData, requestDataDeletion, recoveryCodeStatus, generateRecoveryCodes,
    securityOverview, revokeSession, revokeOtherSessions, getResidentId, notify,
  } = useApp();
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [idMorador, setIdMorador] = useState<ResidentIdInfo | null>(null);
  const [carregandoId, setCarregandoId] = useState(true);
  const [seguranca, setSeguranca] = useState<SecurityOverview | null>(null);
  const [carregandoSeguranca, setCarregandoSeguranca] = useState(true);
  const [revogando, setRevogando] = useState<string | null>(null);
  const [confirmarOutras, setConfirmarOutras] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [statusCodigos, setStatusCodigos] = useState<{ total: number; restantes: number } | null>(null);
  const [modalCodigos, setModalCodigos] = useState(false);
  const [senhaConfirmacao, setSenhaConfirmacao] = useState('');
  const [codigosGerados, setCodigosGerados] = useState<string[] | null>(null);
  const [gerando, setGerando] = useState(false);

  const carregarSeguranca = useCallback(async () => {
    setCarregandoSeguranca(true);
    const res = await securityOverview();
    if (res) setSeguranca(res);
    setCarregandoSeguranca(false);
  }, [securityOverview]);

  useEffect(() => {
    let ativo = true;
    void recoveryCodeStatus().then((res) => { if (ativo) setStatusCodigos(res); });
    void carregarSeguranca();
    return () => { ativo = false; };
  }, [recoveryCodeStatus, carregarSeguranca]);

  useEffect(() => {
    if (session?.role !== 'morador') {
      setIdMorador(null);
      setCarregandoId(false);
      return;
    }
    let ativo = true;
    setCarregandoId(true);
    void getResidentId().then((res) => {
      if (!ativo) return;
      setIdMorador(res);
      setCarregandoId(false);
    });
    return () => { ativo = false; };
  }, [session?.role, session?.userId, getResidentId]);

  const copiarIdMorador = async (codigo: string) => {
    if (!navigator.clipboard) {
      notify('Área de transferência indisponível neste navegador.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(codigo);
      notify('ID de morador copiado para a área de transferência.', 'info');
    } catch {
      notify('Não foi possível copiar o ID de morador.', 'error');
    }
  };

  const encerrarSessao = async (sessao: UserSession) => {
    setRevogando(sessao.id);
    const ok = await revokeSession(sessao.id);
    setRevogando(null);
    if (ok) await carregarSeguranca();
  };

  const encerrarOutras = async () => {
    setRevogando('outras');
    const encerradas = await revokeOtherSessions();
    setRevogando(null);
    setConfirmarOutras(false);
    if (encerradas !== null) await carregarSeguranca();
  };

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

  const abrirCodigos = () => {
    setSenhaConfirmacao('');
    setCodigosGerados(null);
    setModalCodigos(true);
  };

  const fecharCodigos = () => {
    setModalCodigos(false);
    setSenhaConfirmacao('');
    setCodigosGerados(null);
  };

  const gerarCodigos = async () => {
    setGerando(true);
    const codigos = await generateRecoveryCodes(senhaConfirmacao);
    setGerando(false);
    if (!codigos) return;
    setCodigosGerados(codigos);
    setSenhaConfirmacao('');
    setStatusCodigos(await recoveryCodeStatus());
  };

  const copiarCodigos = async () => {
    if (!codigosGerados) return;
    if (!navigator.clipboard) {
      notify('Área de transferência indisponível neste navegador.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(codigosGerados.join('\n'));
      notify('Códigos copiados para a área de transferência.', 'info');
    } catch {
      notify('Não foi possível copiar os códigos.', 'error');
    }
  };

  const condominio = condominios.find((c) => c.id === session?.condoId);
  const restantes = statusCodigos?.restantes ?? 0;
  const sessoes = seguranca?.sessoes ?? [];
  const eventos = seguranca?.eventos ?? [];
  const outrasSessoes = sessoes.filter((s) => !s.atual);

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

      {session?.role === 'morador' && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><QrCode size={18} /></span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Meu ID de morador</h2>
                <p className="text-xs text-slate-500">Apresente na portaria para retirar encomendas sem assinatura.</p>
              </div>
            </div>
            {idMorador && <Badge tone="green">Unidade {idMorador.unidade || '—'}</Badge>}
          </div>
          {carregandoId && !idMorador ? (
            <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">Carregando seu ID de morador...</p>
          ) : idMorador ? (
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div className="flex shrink-0 flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
                <QRCode value={idMorador.payload} size={168} />
                <span className="text-[11px] font-semibold text-slate-500">QR Code pessoal</span>
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Código para digitação manual</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tracking-widest text-brand-950">{idMorador.codigo}</p>
                </div>
                <p className="max-w-xl text-xs leading-relaxed text-slate-500">
                  Este código é pessoal e estável, não contém dados pessoais e é validado no servidor a cada retirada.
                  Mostre o QR Code ou informe o código na portaria: o operador verá as encomendas aguardando retirada da sua
                  unidade ({idMorador.unidade || '—'}) e confirmará a entrega sem pedir assinatura.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" icon={<Copy size={14} />} onClick={() => { void copiarIdMorador(idMorador.codigo); }}>Copiar código</Button>
                </div>
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                  Não compartilhe o código com pessoas que não devem retirar encomendas em seu nome. Se outra pessoa for buscar,
                  a portaria usa a retirada sem ID (nome ou assinatura).
                </p>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-rose-50 px-3 py-3 text-xs text-rose-700">Não foi possível carregar seu ID de morador agora. Recarregue a tela para tentar novamente.</p>
          )}
        </Card>
      )}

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
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600"><LifeBuoy size={18} /></span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Códigos de recuperação</h2>
              <p className="text-xs text-slate-500">Redefina sua senha na tela de login sem depender de e-mail.</p>
            </div>
          </div>
          <Badge tone={restantes > 0 ? 'green' : 'amber'}>
            {statusCodigos ? `${restantes} de ${statusCodigos.total || CODIGOS_RECUPERACAO} disponíveis` : 'Consultando...'}
          </Badge>
        </div>
        <p className="mb-4 max-w-2xl text-xs leading-relaxed text-slate-500">
          Gere {CODIGOS_RECUPERACAO} códigos de uso único. Use um deles em “Esqueci minha senha” para definir uma nova senha.
          Os códigos são exibidos uma única vez e apenas os hashes ficam armazenados. Ao usar um código, todos os códigos do lote são descartados; ao gerar novos, os anteriores perdem a validade.
        </p>
        <Button variant="secondary" icon={<KeyRound size={15} />} onClick={abrirCodigos}>Gerar novos códigos</Button>
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-600"><MonitorSmartphone size={18} /></span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Sessões ativas</h2>
              <p className="text-xs text-slate-500">Dispositivos conectados à sua conta. Cada acesso expira após 12 horas.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="blue">{carregandoSeguranca && !seguranca ? 'Consultando...' : `${sessoes.length} ${sessoes.length === 1 ? 'ativa' : 'ativas'}`}</Badge>
            <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} disabled={carregandoSeguranca} onClick={() => { void carregarSeguranca(); }}>
              Atualizar
            </Button>
          </div>
        </div>
        <p className="mb-4 max-w-2xl text-xs leading-relaxed text-slate-500">
          Encerrar uma sessão desconecta o dispositivo na hora. Se você não reconhece algum acesso, encerre-o e altere sua senha.
        </p>
        {carregandoSeguranca && !seguranca ? (
          <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">Carregando sessões...</p>
        ) : sessoes.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">Nenhuma sessão ativa encontrada.</p>
        ) : (
          <ul className="space-y-2.5">
            {sessoes.map((s) => {
              const Icone = ICONE_DISPOSITIVO(s.dispositivo);
              return (
                <li key={s.id} className={`flex flex-wrap items-center gap-3 rounded-xl border px-3.5 py-3 ${s.atual ? 'border-brand-500/30 bg-brand-50/40' : 'border-slate-200 bg-white'}`}>
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${s.atual ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}><Icone size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{s.dispositivo}</p>
                      {s.atual && <Badge tone="green">Este dispositivo</Badge>}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      Entrou em {fmtDateTime(s.criadaEm)} · Último acesso {fmtDateTime(s.ultimoAcessoEm)} · Expira em {fmtDateTime(s.expiraEm)}
                    </p>
                    <p className="text-[11px] text-slate-400">IP {s.ip}</p>
                  </div>
                  {!s.atual && (
                    <Button variant="secondary" size="sm" icon={<LogOut size={14} />} disabled={revogando !== null} onClick={() => { void encerrarSessao(s); }}>
                      {revogando === s.id ? 'Encerrando...' : 'Encerrar'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {outrasSessoes.length > 0 && (
          <Button className="mt-4" variant="danger" size="sm" icon={<LogOut size={15} />} disabled={revogando !== null} onClick={() => setConfirmarOutras(true)}>
            Encerrar outras sessões ({outrasSessoes.length})
          </Button>
        )}
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600"><History size={18} /></span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Histórico de segurança</h2>
            <p className="text-xs text-slate-500">Últimos eventos da sua conta: entradas, alterações de senha, códigos e sessões encerradas.</p>
          </div>
        </div>
        {eventos.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">
            {carregandoSeguranca && !seguranca ? 'Carregando histórico...' : 'Nenhum evento de segurança registrado ainda.'}
          </p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {eventos.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-800">{e.acao}</p>
                  {e.detalhe && <p className="text-[11px] text-slate-500">{e.detalhe}</p>}
                </div>
                <div className="text-right text-[11px] leading-relaxed text-slate-400">
                  <p className="whitespace-nowrap">{fmtDateTime(e.em)}</p>
                  <p>IP {e.ip}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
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
        open={confirmarOutras}
        onClose={() => { if (revogando === null) setConfirmarOutras(false); }}
        title="Encerrar outras sessões"
        subtitle="Todos os outros dispositivos serão desconectados."
        footer={<><Button variant="secondary" disabled={revogando !== null} onClick={() => setConfirmarOutras(false)}>Cancelar</Button><Button variant="danger" icon={<LogOut size={15} />} disabled={revogando !== null} onClick={() => { void encerrarOutras(); }}>{revogando === 'outras' ? 'Encerrando...' : 'Encerrar sessões'}</Button></>}
      >
        <p className="text-sm leading-relaxed text-slate-600">
          Você continuará conectado neste dispositivo. {outrasSessoes.length === 1
            ? 'A outra sessão ativa será encerrada e precisará entrar novamente com e-mail e senha.'
            : `As ${outrasSessoes.length} outras sessões ativas serão encerradas e precisarão entrar novamente com e-mail e senha.`}
        </p>
      </Modal>

      <Modal
        open={confirmarExclusao}
        onClose={() => setConfirmarExclusao(false)}
        title="Excluir minha conta"
        subtitle="Esta ação desativa a conta e encerra todas as sessões."
        footer={<><Button variant="secondary" onClick={() => setConfirmarExclusao(false)}>Cancelar</Button><Button variant="danger" onClick={async () => { if (await requestDataDeletion()) setConfirmarExclusao(false); }}>Confirmar exclusão</Button></>}
      >
        <p className="text-sm leading-relaxed text-slate-600">A solicitação fica registrada na auditoria e a conta deixa de permitir acesso imediatamente. Em uma instalação real, esta ação acionaria o fluxo formal de exclusão de dados previsto na política de privacidade.</p>
      </Modal>

      <Modal
        open={modalCodigos}
        onClose={fecharCodigos}
        title={codigosGerados ? 'Seus novos códigos de recuperação' : 'Gerar códigos de recuperação'}
        subtitle={codigosGerados ? 'Guarde-os agora: eles não serão exibidos novamente.' : 'Confirme sua senha atual para gerar um novo lote.'}
        footer={codigosGerados
          ? <><Button variant="secondary" icon={<Copy size={15} />} onClick={() => { void copiarCodigos(); }}>Copiar códigos</Button><Button onClick={fecharCodigos}>Concluir</Button></>
          : <><Button variant="secondary" onClick={fecharCodigos}>Cancelar</Button><Button icon={<KeyRound size={15} />} disabled={gerando || !senhaConfirmacao} onClick={() => { void gerarCodigos(); }}>{gerando ? 'Gerando...' : 'Gerar códigos'}</Button></>}
      >
        {codigosGerados ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-sm font-semibold tracking-wider text-slate-800">
              {codigosGerados.map((c) => <span key={c}>{c}</span>)}
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
              Cada código pode ser usado uma única vez em “Esqueci minha senha”. Guarde-os em local seguro, fora deste dispositivo.
              Se você perder os códigos, peça ao administrador para redefinir sua senha.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Senha atual">
              <input type="password" className={inputClass} value={senhaConfirmacao} onChange={(e) => setSenhaConfirmacao(e.target.value)} autoComplete="current-password" autoFocus />
            </Field>
            <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-500">
              Serão gerados {CODIGOS_RECUPERACAO} códigos novos. Quaisquer códigos anteriores ainda não usados deixarão de funcionar.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
