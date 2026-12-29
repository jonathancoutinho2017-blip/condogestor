import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Accessibility, Bell, Building, CheckCircle2, Cloud, Copy, CreditCard, Database,
  Download, Fingerprint, Globe, History, KeyRound, LayoutGrid, LifeBuoy, LockKeyhole,
  MapPin, Palette, Plus, Save, ScanLine, Settings, Shield, ShieldCheck, Smartphone,
  Sun, Timer, Upload, UserPlus, Users, WifiOff, type LucideIcon,
} from 'lucide-react';
import { accounts, condo, condominios } from '../data';
import { useApp } from '../store';
import type { PixKeyType, Role, User } from '../types';
import { Badge, Button, Card, Field, Modal, PageHeader, QRCode, SectionTitle, StatCard, Toggle, inputClass } from '../ui';
import { fmtDate, fmtShort } from '../utils';

const ROLE_LABEL: Record<Role, string> = {
  sindico: 'Síndico',
  morador: 'Morador',
  porteiro: 'Porteiro',
  prestador: 'Prestador',
  admin: 'Superusuário',
};

/* -------------------------------------------------------------------------- */
/* Admin                                                                       */
/* -------------------------------------------------------------------------- */

const CONDOMINIOS = condominios.map((c) => ({ ...c, atual: c.id === 'c-1' }));

const MODULOS = [
  { nome: 'Comunicados e avisos', descricao: 'Mural, comunicados fixados e convocações.' },
  { nome: 'Portaria digital', descricao: 'Convites QR, veículos e encomendas com retirada por ID do morador.' },
  { nome: 'Convites QR Code', descricao: 'Tokens de visitante, prestador e evento.' },
  { nome: 'Reservas de áreas', descricao: 'Agenda de salão, churrasqueira e quadra.' },
  { nome: 'Enquetes e votações', descricao: 'Consultas e deliberações online.' },
  { nome: 'Financeiro', descricao: 'Receitas, despesas e prestação de contas.' },
  { nome: 'Assembleias', descricao: 'Pautas, proposições e atas.' },
  { nome: 'Inteligência de gestão', descricao: 'Indicadores e insights para o síndico.' },
];

const PLANOS = [
  { nome: 'Starter', preco: 'R$ 199/mês', recursos: ['Até 30 unidades', 'Comunicados e reservas', 'Suporte por e-mail'], destaque: false },
  { nome: 'Profissional', preco: 'R$ 399/mês', recursos: ['Até 100 unidades', 'Portaria digital e QR Code', 'Financeiro e relatórios', 'Suporte prioritário'], destaque: true },
  { nome: 'Enterprise', preco: 'Sob consulta', recursos: ['Múltiplos condomínios', 'API e integrações', 'Gerente de conta dedicado'], destaque: false },
];

export function AdminPage() {
  const { state, session, log, notify, activeCondoId, setActiveCondo, createUser, updateUser, deleteUser, resetUserPassword, exportCondoBackup, restoreCondoBackup, savePaymentSettings, runPaymentReminders } = useApp();
  const [novoUsuario, setNovoUsuario] = useState(false);
  const inputBackup = useRef<HTMLInputElement>(null);
  const [backupPendente, setBackupPendente] = useState<{ nome: string; info: string; snapshot: unknown } | null>(null);
  const [senhaRedefinida, setSenhaRedefinida] = useState<{ nome: string; email: string; senhaTemporaria: string } | null>(null);
  const condominioAtual = condominios.find((c) => c.id === (activeCondoId ?? 'c-1'));

  const lerBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    try {
      const dados = JSON.parse(await arquivo.text()) as {
        app?: string; version?: number; condoId?: string; exportedAt?: string;
        collections?: Record<string, unknown[]>; users?: unknown[]; condominio?: { nome?: string } | null;
      };
      if (dados.app !== 'CondoGestor' || dados.version !== 1 || !dados.collections || typeof dados.collections !== 'object') {
        notify('Arquivo inválido. Selecione um backup gerado pelo CondoGestor.', 'error');
        return;
      }
      const total = Object.values(dados.collections).reduce((soma, itens) => soma + (Array.isArray(itens) ? itens.length : 0), 0);
      const exportado = dados.exportedAt ? new Date(dados.exportedAt).toLocaleString('pt-BR') : 'data não informada';
      setBackupPendente({
        nome: arquivo.name,
        info: `${dados.condominio?.nome ?? dados.condoId ?? 'Condomínio'} · ${total} registros · ${Array.isArray(dados.users) ? dados.users.length : 0} usuários · exportado em ${exportado}`,
        snapshot: dados,
      });
    } catch {
      notify('Não foi possível ler o arquivo. Verifique se é um JSON válido.', 'error');
    }
  };
  const [formUsuario, setFormUsuario] = useState({ name: '', email: '', password: '123456', role: 'sindico' as User['role'], condoId: 'c-1' });
  const configCobranca = state.settings.find((s) => s.id === 'config');
  const [pagamentosAtivos, setPagamentosAtivos] = useState(configCobranca?.pagamentosAtivos ?? false);
  const [recebedorNome, setRecebedorNome] = useState(configCobranca?.recebedorNome ?? '');
  const [recebedorDocumento, setRecebedorDocumento] = useState(configCobranca?.recebedorDocumento ?? '');
  const [pixTipo, setPixTipo] = useState<PixKeyType>(configCobranca?.pixTipo ?? 'aleatoria');
  const [pixChave, setPixChave] = useState(configCobranca?.pixChave ?? '');
  const [cidade, setCidade] = useState(configCobranca?.cidade ?? 'Montes Claros');
  const [taxaCondominial, setTaxaCondominial] = useState(String(configCobranca?.taxaCondominial ?? 0));
  const [diaVencimento, setDiaVencimento] = useState(String(configCobranca?.diaVencimento ?? 10));
  const [cobranca, setCobranca] = useState(configCobranca?.cobrancaReservas ?? false);
  const [multaAtraso, setMultaAtraso] = useState(String(configCobranca?.multaAtrasoPercentual ?? 0));
  const [jurosAtraso, setJurosAtraso] = useState(String(configCobranca?.jurosAtrasoPercentualMes ?? 0));
  const [carenciaAtraso, setCarenciaAtraso] = useState(String(configCobranca?.carenciaAtrasoDias ?? 0));
  const [avisosCobrancaAtivos, setAvisosCobrancaAtivos] = useState(configCobranca?.avisosCobrancaAtivos ?? false);
  const [diasAntecedenciaAviso, setDiasAntecedenciaAviso] = useState(String(configCobranca?.diasAntecedenciaAviso ?? 3));
  const [executandoAvisos, setExecutandoAvisos] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(configCobranca?.valores ?? {}).map(([k, v]) => [k, String(v)])),
  );
  const [salvandoPag, setSalvandoPag] = useState(false);

  // Ao trocar o condomínio ativo no contexto do superusuário, recarrega o formulário de pagamentos.
  useEffect(() => {
    const c = state.settings.find((s) => s.id === 'config');
    setPagamentosAtivos(c?.pagamentosAtivos ?? false);
    setRecebedorNome(c?.recebedorNome ?? '');
    setRecebedorDocumento(c?.recebedorDocumento ?? '');
    setPixTipo(c?.pixTipo ?? 'aleatoria');
    setPixChave(c?.pixChave ?? '');
    setCidade(c?.cidade ?? 'Montes Claros');
    setTaxaCondominial(String(c?.taxaCondominial ?? 0));
    setDiaVencimento(String(c?.diaVencimento ?? 10));
    setCobranca(c?.cobrancaReservas ?? false);
    setMultaAtraso(String(c?.multaAtrasoPercentual ?? 0));
    setJurosAtraso(String(c?.jurosAtrasoPercentualMes ?? 0));
    setCarenciaAtraso(String(c?.carenciaAtrasoDias ?? 0));
    setAvisosCobrancaAtivos(c?.avisosCobrancaAtivos ?? false);
    setDiasAntecedenciaAviso(String(c?.diasAntecedenciaAviso ?? 3));
    setValores(Object.fromEntries(Object.entries(c?.valores ?? {}).map(([k, v]) => [k, String(v)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCondoId]);

  const salvarPagamentos = async () => {
    const taxa = Number(taxaCondominial.replace(',', '.'));
    const dia = Number(diaVencimento);
    if (!Number.isFinite(taxa) || taxa < 0) {
      notify('Informe um valor válido para a taxa condominial.', 'error');
      return;
    }
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
      notify('O dia de vencimento deve ser um número entre 1 e 31.', 'error');
      return;
    }
    const multa = Number(multaAtraso.replace(',', '.'));
    const juros = Number(jurosAtraso.replace(',', '.'));
    const carencia = Number(carenciaAtraso);
    if (!Number.isFinite(multa) || multa < 0 || multa > 20) {
      notify('A multa por atraso deve ficar entre 0% e 20%.', 'error');
      return;
    }
    if (!Number.isFinite(juros) || juros < 0 || juros > 20) {
      notify('Os juros por atraso devem ficar entre 0% e 20% ao mês.', 'error');
      return;
    }
    if (!Number.isInteger(carencia) || carencia < 0 || carencia > 30) {
      notify('A carência por atraso deve ser um número inteiro de 0 a 30 dias.', 'error');
      return;
    }
    const diasAviso = Number(diasAntecedenciaAviso);
    if (!Number.isInteger(diasAviso) || diasAviso < 0 || diasAviso > 15) {
      notify('A antecedência dos avisos deve ser um número inteiro de 0 a 15 dias.', 'error');
      return;
    }
    const valoresNumericos: Record<string, number> = {};
    for (const [area, valor] of Object.entries(valores)) {
      const n = Number(valor.replace(',', '.'));
      valoresNumericos[area] = Number.isFinite(n) && n >= 0 ? n : 0;
    }
    setSalvandoPag(true);
    await savePaymentSettings({
      pagamentosAtivos,
      recebedorNome: recebedorNome.trim(),
      recebedorDocumento: recebedorDocumento.trim(),
      pixTipo,
      pixChave: pixChave.trim(),
      cidade: cidade.trim(),
      taxaCondominial: taxa,
      diaVencimento: dia,
      multaAtrasoPercentual: multa,
      jurosAtrasoPercentualMes: juros,
      carenciaAtrasoDias: carencia,
      avisosCobrancaAtivos,
      diasAntecedenciaAviso: diasAviso,
      cobrancaReservas: cobranca,
      valores: valoresNumericos,
    });
    setSalvandoPag(false);
  };

  const executarAvisosAgora = async () => {
    setExecutandoAvisos(true);
    await runPaymentReminders();
    setExecutandoAvisos(false);
  };
  const [modulos, setModulos] = useState<Record<string, boolean>>({
    'Comunicados e avisos': true,
    'Portaria digital': true,
    'Convites QR Code': true,
    'Reservas de áreas': true,
    'Enquetes e votações': true,
    Financeiro: true,
    Assembleias: true,
    'Inteligência de gestão': true,
  });

  const cadastrarCondominio = () => {
    log('Solicitou cadastro de condomínio', 'Cadastro iniciado pelo superusuário');
    notify('Solicitação registrada. Nossa equipe entrará em contato para a implantação.', 'info');
  };
  const criarContaSindico = () => {
    log('Solicitou criação de conta de síndico', 'Convite enviado para novo administrador');
    notify('Convite para conta de síndico enviado (simulação).', 'info');
  };
  const alternarModulo = (nome: string, valor: boolean) => {
    setModulos((prev) => ({ ...prev, [nome]: valor }));
    log('Alterou configuração de módulo', `${nome}: ${valor ? 'ativado' : 'desativado'}`);
    notify(`Módulo "${nome}" ${valor ? 'ativado' : 'desativado'}.`, 'info');
  };

  const encargosConfigurados = (Number(String(multaAtraso).replace(',', '.')) || 0) > 0
    || (Number(String(jurosAtraso).replace(',', '.')) || 0) > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Superusuário"
        title="Administração da plataforma"
        subtitle="Condomínios, contas, módulos, planos e suporte técnico."
        action={<Button icon={<Plus size={16} />} onClick={cadastrarCondominio}>Cadastrar condomínio</Button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Condomínios" value={CONDOMINIOS.length} icon={<Building size={18} />} tone="blue" />
        <StatCard label="Contas de acesso" value={accounts.length} icon={<Users size={18} />} tone="violet" />
        <StatCard label="Módulos ativos" value={Object.values(modulos).filter(Boolean).length} icon={<LayoutGrid size={18} />} tone="green" />
        <StatCard label="Plano atual" value="Profissional" icon={<CreditCard size={18} />} tone="amber" />
      </div>

      <Card className="p-5">
        <SectionTitle title="Recebimento de pagamentos" action={<Badge tone={pagamentosAtivos ? 'green' : 'slate'}>{pagamentosAtivos ? 'Ativo' : 'Inativo'}</Badge>} />
        <p className="mb-3 max-w-4xl text-xs leading-relaxed text-slate-500">
          Cadastre a conta que recebe a taxa condominial e as reservas do condomínio em uso ({condominioAtual?.nome ?? 'Condomínio'}).
          Na Fase 1 o pagamento é por Pix estático (BR Code gerado no servidor) e a baixa é confirmada manualmente pelo síndico em Pagamentos,
          com multa e juros por atraso configuráveis abaixo. Boleto registrado e baixa automática por Pix dinâmico dependem da contratação de um provedor (Fase 2).
        </p>
        <Toggle
          checked={pagamentosAtivos}
          onChange={setPagamentosAtivos}
          label="Ativar recebimento de pagamentos"
          description="Permite gerar cobranças mensais e cobranças Pix de reservas para os moradores."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nome do recebedor (beneficiário)">
            <input className={inputClass} value={recebedorNome} maxLength={120} onChange={(e) => setRecebedorNome(e.target.value)} placeholder="Ex.: Condomínio Jardim das Flores" />
          </Field>
          <Field label="CPF/CNPJ do recebedor" hint="Opcional. Somente números (11 ou 14 dígitos).">
            <input className={inputClass} value={recebedorDocumento} inputMode="numeric" onChange={(e) => setRecebedorDocumento(e.target.value.replace(/[^0-9./-]/g, ''))} placeholder="00.000.000/0000-00" />
          </Field>
          <Field label="Cidade do recebedor">
            <input className={inputClass} value={cidade} maxLength={60} onChange={(e) => setCidade(e.target.value)} placeholder="Ex.: Montes Claros" />
          </Field>
          <Field label="Tipo de chave Pix">
            <select className={inputClass} value={pixTipo} onChange={(e) => setPixTipo(e.target.value as PixKeyType)}>
              <option value="aleatoria">Chave aleatória (EVP)</option>
              <option value="cpf">CPF</option>
              <option value="cnpj">CNPJ</option>
              <option value="email">E-mail</option>
              <option value="telefone">Telefone</option>
            </select>
          </Field>
          <Field
            label="Chave Pix"
            className="sm:col-span-2"
            hint={pixTipo === 'aleatoria' ? 'Chave EVP com 16 a 77 caracteres.' : pixTipo === 'telefone' ? 'Informe DDD + número; o sistema acrescenta +55.' : 'Usada para gerar o BR Code (copia e cola e QR Code).'}
          >
            <input
              className={inputClass}
              value={pixChave}
              onChange={(e) => setPixChave(e.target.value)}
              placeholder={pixTipo === 'email' ? 'financeiro@condominio.com.br' : pixTipo === 'telefone' ? '(38) 99999-0000' : pixTipo === 'cpf' ? '000.000.000-00' : pixTipo === 'cnpj' ? '00.000.000/0000-00' : 'Chave aleatória do Pix'}
            />
          </Field>
          <Field label="Taxa condominial mensal (R$)" hint="Aplicada às unidades sem valor específico.">
            <input className={inputClass} value={taxaCondominial} inputMode="decimal" onChange={(e) => setTaxaCondominial(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="0,00" />
          </Field>
          <Field label="Dia de vencimento" hint="Entre 1 e 31; ajustado ao último dia do mês e, se cair em sábado ou domingo, para a segunda-feira seguinte.">
            <input className={inputClass} type="number" min={1} max={31} value={diaVencimento} onChange={(e) => setDiaVencimento(e.target.value)} />
          </Field>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <SectionTitle title="Cobrança por reserva de áreas" action={<Badge tone={cobranca ? 'green' : 'slate'}>{cobranca ? 'Ativada' : 'Desativada'}</Badge>} />
          <p className="mb-2 text-xs leading-relaxed text-slate-500">
            Quando ativada, as reservas exibem o valor da área e o morador escolhe pagar à vista (Pix imediato) ou junto com a taxa mensal do condomínio.
          </p>
          <Toggle checked={cobranca} onChange={setCobranca} label="Cobrar pela reserva de áreas" description="Liga ou desliga a cobrança de reservas neste condomínio." />
          {cobranca && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(valores).map(([area, valor]) => (
                <Field key={area} label={area}>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">R$</span>
                    <input className={`${inputClass} pl-9`} value={valor} inputMode="decimal" onChange={(e) => setValores((v) => ({ ...v, [area]: e.target.value.replace(/[^0-9.,]/g, '') }))} />
                  </div>
                </Field>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <SectionTitle
            title="Encargos por atraso"
            action={<Badge tone={encargosConfigurados ? 'green' : 'slate'}>{encargosConfigurados ? 'Configurados' : 'Desativados'}</Badge>}
          />
          <p className="mb-2 text-xs leading-relaxed text-slate-500">
            Aplicados somente a cobranças pendentes após o vencimento e a carência. A multa incide uma única vez sobre o valor original;
            os juros são simples e proporcionais aos dias em atraso (percentual mensal ÷ 30). Deixe 0 para não cobrar.
            O cálculo aparece no Pix, no detalhe, no comprovante e no resumo financeiro.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Multa por atraso (%)" hint="Entre 0% e 20%, aplicada uma vez após a carência.">
              <input className={inputClass} value={multaAtraso} inputMode="decimal" onChange={(e) => setMultaAtraso(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="Ex.: 2" />
            </Field>
            <Field label="Juros por atraso (% ao mês)" hint="Entre 0% e 20% ao mês, proporcionais aos dias em atraso.">
              <input className={inputClass} value={jurosAtraso} inputMode="decimal" onChange={(e) => setJurosAtraso(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="Ex.: 1" />
            </Field>
            <Field label="Carência para encargos (dias)" hint="Inteiro de 0 a 30. Dias de atraso dentro da carência não geram encargos.">
              <input className={inputClass} type="number" min={0} max={30} value={carenciaAtraso} onChange={(e) => setCarenciaAtraso(e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <SectionTitle
            title="Avisos automáticos de cobrança"
            action={<Badge tone={avisosCobrancaAtivos ? 'green' : 'slate'}>{avisosCobrancaAtivos ? 'Ativados' : 'Desativados'}</Badge>}
          />
          <p className="mb-2 text-xs leading-relaxed text-slate-500">
            Com o recebimento e os avisos ativos, o servidor envia notificações push (a cada 6 horas) somente aos moradores
            da unidade que habilitaram as notificações: um lembrete até a antecedência configurada (ou no dia do vencimento)
            e um aviso após o vencimento com o total atualizado e a composição de multa e juros. Cada cobrança recebe no
            máximo um aviso de cada tipo; o envio é de melhor esforço e sem custo.
          </p>
          <Toggle
            checked={avisosCobrancaAtivos}
            onChange={setAvisosCobrancaAtivos}
            label="Enviar lembrete de vencimento e aviso de atraso por push"
            description="Requer o recebimento de pagamentos ativo e o morador com notificações push habilitadas."
          />
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Antecedência do lembrete (dias)" hint="Inteiro de 0 a 15. Com 0, não há lembrete; o aviso de atraso continua.">
              <input className={inputClass} type="number" min={0} max={15} value={diasAntecedenciaAviso} onChange={(e) => setDiasAntecedenciaAviso(e.target.value)} />
            </Field>
            <Button variant="secondary" icon={<Bell size={14} />} disabled={executandoAvisos} onClick={() => void executarAvisosAgora()}>
              {executandoAvisos ? 'Executando...' : 'Executar avisos agora'}
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">O botão acima usa a configuração já salva e registra em cada cobrança o aviso processado.</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button icon={<Save size={14} />} disabled={salvandoPag} onClick={() => void salvarPagamentos()}>
            {salvandoPag ? 'Salvando...' : 'Salvar configuração de pagamentos'}
          </Button>
          <span className="text-[11px] text-slate-400">Somente o superusuário altera estes dados. Toda alteração é registrada na auditoria.</span>
        </div>
      </Card>

      <div>
        <SectionTitle title="Condomínios" action={<Button size="sm" variant="secondary" icon={<Plus size={14} />} onClick={cadastrarCondominio}>Novo</Button>} />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CONDOMINIOS.map((c) => (
            <Card key={c.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Building size={19} /></span>
                {(activeCondoId ?? 'c-1') === c.id ? <Badge tone="green">Ambiente atual</Badge> : <Badge tone="slate">Disponível</Badge>}
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">{c.nome}</p>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-500"><MapPin size={13} className="mt-0.5 shrink-0" />{c.endereco}</p>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <Badge tone="slate">{c.blocos} blocos</Badge>
                <Badge tone="slate">{c.unidades} unidades</Badge>
                <Badge tone="blue">Síndico: {c.sindico}</Badge>
                <Button size="sm" variant={(activeCondoId ?? 'c-1') === c.id ? 'secondary' : 'primary'} disabled={(activeCondoId ?? 'c-1') === c.id} onClick={() => setActiveCondo(c.id)}>
                  {(activeCondoId ?? 'c-1') === c.id ? 'Em uso' : 'Gerenciar'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>

      <Card className="p-5">
        <SectionTitle title="Backup e restauração" action={<Badge tone="blue">{condominioAtual?.nome ?? 'Condomínio'}</Badge>} />
        <p className="mb-4 max-w-3xl text-xs leading-relaxed text-slate-500">
          Exporta todos os registros e contas do condomínio atual em um arquivo JSON. Use para guardar uma cópia ou
          recuperar os dados após reinícios do banco no plano gratuito do Render. O arquivo contém dados pessoais e
          hashes de senha: armazene-o em local seguro.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button icon={<Download size={16} />} onClick={() => { void exportCondoBackup(); }}>Baixar backup (JSON)</Button>
          <Button variant="secondary" icon={<Upload size={16} />} onClick={() => inputBackup.current?.click()}>Restaurar backup</Button>
          <input ref={inputBackup} type="file" accept="application/json,.json" className="hidden" onChange={lerBackup} />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Usuários e contas" action={<Button size="sm" icon={<UserPlus size={14} />} onClick={() => setNovoUsuario(true)}>Novo usuário</Button>} />
          <div className="divide-y divide-slate-100">
            {state.users.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{u.name}</p>
                  <p className="truncate text-[11px] text-slate-400">{u.email} · {condominios.find((c) => c.id === u.condoId)?.nome ?? u.condoId}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={u.role === 'admin' ? 'violet' : u.role === 'sindico' ? 'blue' : 'slate'}>{ROLE_LABEL[u.role]}</Badge>
                  <Badge tone={u.active ? 'green' : 'red'}>{u.active ? 'Ativo' : 'Inativo'}</Badge>
                  {u.id !== session?.userId && (
                    <Button size="sm" variant="ghost" icon={<KeyRound size={14} />} onClick={async () => { const res = await resetUserPassword(u.id); if (res) setSenhaRedefinida(res); }}>Redefinir senha</Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => updateUser(u.id, { active: !u.active })}>{u.active ? 'Desativar' : 'Ativar'}</Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteUser(u.id)}>Excluir</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle title="Módulos habilitados" action={<Badge tone="green">{Object.values(modulos).filter(Boolean).length}/{MODULOS.length} ativos</Badge>} />
          <div className="grid gap-x-6 sm:grid-cols-2">
            {MODULOS.map((m) => (
              <Toggle key={m.nome} checked={modulos[m.nome]} onChange={(v) => alternarModulo(m.nome, v)} label={m.nome} description={m.descricao} />
            ))}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle title="Planos" />
        <div className="grid gap-3 md:grid-cols-3">
          {PLANOS.map((p) => (
            <Card key={p.nome} className={`p-4 ${p.destaque ? 'border-brand-500/60 ring-1 ring-brand-500/30' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">{p.nome}</p>
                {p.destaque && <Badge tone="green">Plano atual</Badge>}
              </div>
              <p className="mt-2 text-xl font-extrabold text-brand-700">{p.preco}</p>
              <ul className="mt-3 space-y-1.5">
                {p.recursos.map((r) => <li key={r} className="flex items-start gap-1.5 text-xs text-slate-500"><CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />{r}</li>)}
              </ul>
            </Card>
          ))}
        </div>
      </div>

      <Card className="p-4">
        <SectionTitle title="Suporte técnico" action={<Button size="sm" variant="secondary" icon={<LifeBuoy size={14} />} onClick={() => { log('Abriu chamado de suporte'); notify('Chamado de suporte aberto (simulação).', 'info'); }}>Abrir chamado</Button>} />
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold uppercase text-slate-400">E-mail</p><p className="mt-1 text-sm font-semibold text-slate-700">suporte@condogestor.com.br</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold uppercase text-slate-400">Telefone</p><p className="mt-1 text-sm font-semibold text-slate-700">(38) 4000-1234</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold uppercase text-slate-400">Atendimento</p><p className="mt-1 text-sm font-semibold text-slate-700">Seg.–sex., 9h às 18h</p></div>
        </div>
      </Card>

      <Modal
        open={novoUsuario}
        onClose={() => setNovoUsuario(false)}
        title="Novo usuário"
        subtitle="A conta será criada no condomínio selecionado."
        footer={<><Button variant="secondary" onClick={() => setNovoUsuario(false)}>Cancelar</Button><Button onClick={async () => { const ok = await createUser(formUsuario); if (ok) { setNovoUsuario(false); setFormUsuario({ name: '', email: '', password: '123456', role: 'sindico', condoId: 'c-1' }); } }}>Criar conta</Button></>}
      >
        <div className="space-y-4">
          <Field label="Nome"><input className={inputClass} value={formUsuario.name} onChange={(e) => setFormUsuario({ ...formUsuario, name: e.target.value })} placeholder="Nome completo" /></Field>
          <Field label="E-mail"><input type="email" className={inputClass} value={formUsuario.email} onChange={(e) => setFormUsuario({ ...formUsuario, email: e.target.value })} placeholder="usuario@email.com" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Perfil">
              <select className={inputClass} value={formUsuario.role} onChange={(e) => setFormUsuario({ ...formUsuario, role: e.target.value as User['role'] })}>
                <option value="sindico">Síndico</option>
                <option value="morador">Morador</option>
                <option value="porteiro">Porteiro</option>
                <option value="prestador">Prestador</option>
                <option value="admin">Administrador</option>
              </select>
            </Field>
            <Field label="Condomínio">
              <select className={inputClass} value={formUsuario.condoId} onChange={(e) => setFormUsuario({ ...formUsuario, condoId: e.target.value })}>
                {condominios.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Senha inicial" hint="Padrão: 123456. O usuário poderá trocar depois.">
            <input className={inputClass} value={formUsuario.password} onChange={(e) => setFormUsuario({ ...formUsuario, password: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!senhaRedefinida}
        onClose={() => setSenhaRedefinida(null)}
        title="Senha redefinida"
        subtitle={senhaRedefinida ? `${senhaRedefinida.nome} · ${senhaRedefinida.email}` : undefined}
        footer={<>
          <Button variant="secondary" icon={<Copy size={15} />} onClick={async () => {
            if (!senhaRedefinida) return;
            if (!navigator.clipboard) { notify('Área de transferência indisponível neste navegador.', 'error'); return; }
            try { await navigator.clipboard.writeText(senhaRedefinida.senhaTemporaria); notify('Senha temporária copiada.', 'info'); } catch { notify('Não foi possível copiar a senha.', 'error'); }
          }}>Copiar senha</Button>
          <Button onClick={() => setSenhaRedefinida(null)}>Concluir</Button>
        </>}
      >
        {senhaRedefinida && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-slate-600">Informe a senha temporária ao usuário por um canal seguro. Ela é exibida apenas uma vez.</p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-lg font-bold tracking-wider text-slate-900">{senhaRedefinida.senhaTemporaria}</div>
            <p className="text-xs leading-relaxed text-slate-500">As sessões abertas e os códigos de recuperação anteriores deste usuário foram invalidados. No próximo acesso, oriente-o a trocar a senha em Minha conta.</p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!backupPendente}
        onClose={() => setBackupPendente(null)}
        title="Restaurar backup do condomínio"
        subtitle="Os dados atuais do condomínio serão substituídos pelos do arquivo."
        footer={<><Button variant="secondary" onClick={() => setBackupPendente(null)}>Cancelar</Button><Button variant="danger" onClick={async () => { if (!backupPendente) return; const resultado = await restoreCondoBackup(backupPendente.snapshot); if (resultado.ok) setBackupPendente(null); }}>Restaurar dados</Button></>}
      >
        {backupPendente && (
          <div className="space-y-3 text-sm leading-relaxed text-slate-600">
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{backupPendente.nome}</span><br />{backupPendente.info}
            </p>
            <p>
              A restauração substitui os registros das coleções presentes no arquivo e atualiza as contas de usuário
              listadas. A ação fica registrada na auditoria.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Segurança                                                                   */
/* -------------------------------------------------------------------------- */

const RECURSOS_SEGURANCA: { titulo: string; descricao: string; icon: LucideIcon }[] = [
  { titulo: 'Login seguro', descricao: 'Autenticação com credenciais criptografadas e bloqueio por tentativas.', icon: LockKeyhole },
  { titulo: 'Recuperação de senha', descricao: 'Códigos de uso único gerados pelo próprio usuário e redefinição assistida pelo administrador, sem depender de e-mail.', icon: KeyRound },
  { titulo: 'Autenticação em dois fatores', descricao: 'Camada extra de proteção por código temporário para contas sensíveis.', icon: Fingerprint },
  { titulo: 'Permissões por função', descricao: 'Síndico, morador, porteiro, prestador e admin com acessos separados.', icon: Shield },
  { titulo: 'Auditoria', descricao: 'Registro de ações com usuário, papel, data e hora de cada operação.', icon: History },
  { titulo: 'Criptografia', descricao: 'Dados trafegados e armazenados com proteção criptográfica.', icon: Database },
  { titulo: 'Backup', descricao: 'Cópias automáticas e recuperação assistida das informações.', icon: Cloud },
  { titulo: 'Sessões', descricao: 'Controle de sessões ativas e encerramento remoto quando necessário.', icon: Smartphone },
  { titulo: 'LGPD', descricao: 'Tratamento de dados pessoais com finalidade, transparência e exclusão.', icon: ShieldCheck },
];

const CUIDADOS_QR = [
  'Token aleatório e imprevisível gerado para cada convite.',
  'Uso único ou controlado por limite de usos e data de validade.',
  'Bloqueio imediato do convite em caso de perda ou compartilhamento.',
  'Limite de tentativas inválidas antes do bloqueio automático.',
  'Histórico completo de emissões e validações consultável na auditoria.',
  'Proteção contra captura e reenvio indevido do QR Code.',
];

export function SegurancaPage() {
  const { state, log, notify, twoFactorEnabled, setupTwoFactor, enableTwoFactor, disableTwoFactor } = useApp();
  const [twoFAModal, setTwoFAModal] = useState<'setup' | 'disable' | null>(null);
  const [setupData, setSetupData] = useState<{ secret: string; uri: string } | null>(null);
  const [codigo2FA, setCodigo2FA] = useState('');

  const abrirSetup = async () => {
    const data = await setupTwoFactor();
    if (!data) return;
    setSetupData(data);
    setCodigo2FA('');
    setTwoFAModal('setup');
  };

  const confirmar2FA = async () => {
    const ok = twoFAModal === 'setup' ? await enableTwoFactor(codigo2FA.trim()) : await disableTwoFactor(codigo2FA.trim());
    if (ok) {
      setTwoFAModal(null);
      setSetupData(null);
      setCodigo2FA('');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sistema"
        title="Segurança e auditoria"
        subtitle="Recursos de proteção, histórico de ações e boas práticas dos QR Codes."
        action={<Button variant="secondary" icon={<Download size={16} />} onClick={async () => { const { exportarAuditoriaPDF } = await import('../exports'); exportarAuditoriaPDF(state.audit); log('Exportou relatório de auditoria em PDF', `${state.audit.length} registros`); notify('Relatório de auditoria em PDF gerado.'); }}>Exportar relatório de auditoria</Button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Recursos ativos" value={RECURSOS_SEGURANCA.length} icon={<ShieldCheck size={18} />} tone="green" />
        <StatCard label="Ações auditadas" value={state.audit.length} icon={<History size={18} />} tone="blue" />
        <StatCard label="Convites ativos" value={state.invites.filter((i) => i.status === 'ativo').length} icon={<ScanLine size={18} />} tone="violet" />
        <StatCard label="Retiradas por ID" value={state.packages.filter((p) => p.retiradaVia === 'id-morador').length} icon={<KeyRound size={18} />} tone="amber" />
      </div>

      <div>
        <SectionTitle title="Recursos de proteção" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {RECURSOS_SEGURANCA.map((r) => {
            const Icon = r.icon;
            return (
              <Card key={r.titulo} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon size={17} /></span>
                  <Badge tone="green">Ativo</Badge>
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900">{r.titulo}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{r.descricao}</p>
              </Card>
            );
          })}
        </div>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Smartphone size={20} /></span>
            <div>
              <p className="text-sm font-bold text-slate-900">Verificação em duas etapas</p>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">Proteja sua conta com um código temporário gerado por aplicativo autenticador (TOTP). O código é exigido após a senha.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={twoFactorEnabled ? 'green' : 'amber'}>{twoFactorEnabled ? 'Ativa' : 'Desativada'}</Badge>
            {twoFactorEnabled ? (
              <Button size="sm" variant="secondary" icon={<LockKeyhole size={14} />} onClick={() => { setCodigo2FA(''); setTwoFAModal('disable'); }}>Desativar</Button>
            ) : (
              <Button size="sm" icon={<KeyRound size={14} />} onClick={abrirSetup}>Configurar</Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="border-amber-200/80 bg-amber-50/50 p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-amber-600 shadow-sm"><ScanLine size={18} /></span>
          <div>
            <p className="text-sm font-bold text-slate-800">Segurança dos QR Codes</p>
            <p className="mt-1 text-xs text-slate-600">O QR Code é uma credencial temporária e deve ser tratado como uma chave de acesso.</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {CUIDADOS_QR.map((c) => (
                <li key={c} className="flex items-start gap-2 text-xs text-slate-600"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-amber-600" />{c}</li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle title="Linha do tempo de auditoria" action={<Badge tone="slate">Últimas {Math.min(state.audit.length, 8)} ações</Badge>} />
        <div className="ml-2 border-l border-slate-200 pl-5">
          {state.audit.slice(0, 8).map((a) => (
            <div key={a.id} className="relative pb-5 last:pb-0">
              <span className="absolute -left-[26px] top-1 grid h-3 w-3 place-items-center rounded-full bg-brand-500 ring-4 ring-white" />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{a.acao}</p>
                  <p className="text-xs text-slate-500">{a.usuario} · {ROLE_LABEL[a.papel]}</p>
                  {a.detalhe && <p className="mt-0.5 text-[11px] text-slate-400">{a.detalhe}</p>}
                </div>
                <span className="whitespace-nowrap text-[11px] text-slate-400">{fmtShort(a.data)} · {a.hora}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={twoFAModal === 'setup'}
        onClose={() => setTwoFAModal(null)}
        title="Ativar verificação em duas etapas"
        subtitle="Escaneie o QR Code com Google Authenticator, Authy ou outro aplicativo TOTP."
        footer={<><Button variant="secondary" onClick={() => setTwoFAModal(null)}>Cancelar</Button><Button onClick={confirmar2FA} disabled={codigo2FA.trim().length !== 6}>Ativar 2FA</Button></>}
      >
        {setupData && (
          <div className="space-y-4">
            <div className="flex justify-center"><QRCode value={setupData.uri} size={190} /></div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Chave secreta (uso manual)</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-800">{setupData.secret}</p>
            </div>
            <Field label="Código de 6 dígitos" hint="Confirme com o código gerado pelo aplicativo">
              <input value={codigo2FA} onChange={(e) => setCodigo2FA(e.target.value.replace(/\D/g, '').slice(0, 6))} className={`${inputClass} text-center font-mono text-lg tracking-[.35em]`} placeholder="000000" inputMode="numeric" />
            </Field>
            <p className="text-[11px] leading-relaxed text-amber-700">Guarde a chave secreta em local seguro. Sem ela e sem o aplicativo, será necessário contatar o administrador.</p>
          </div>
        )}
      </Modal>

      <Modal
        open={twoFAModal === 'disable'}
        onClose={() => setTwoFAModal(null)}
        title="Desativar verificação em duas etapas"
        subtitle="Informe um código atual do aplicativo autenticador para confirmar."
        footer={<><Button variant="secondary" onClick={() => setTwoFAModal(null)}>Cancelar</Button><Button variant="danger" onClick={confirmar2FA} disabled={codigo2FA.trim().length !== 6}>Desativar</Button></>}
      >
        <Field label="Código de 6 dígitos">
          <input value={codigo2FA} onChange={(e) => setCodigo2FA(e.target.value.replace(/\D/g, '').slice(0, 6))} className={`${inputClass} text-center font-mono text-lg tracking-[.35em]`} placeholder="000000" inputMode="numeric" />
        </Field>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Configurações                                                               */
/* -------------------------------------------------------------------------- */

export function ConfiguracoesPage() {
  const { online, log, notify, changePassword, pushEnabled, subscribePush, unsubscribePush, sendTestPush } = useApp();
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [nome, setNome] = useState(condo.nome);
  const [endereco, setEndereco] = useState(condo.endereco);
  const [email, setEmail] = useState(true);
  const [temaEscuro, setTemaEscuro] = useState(false);
  const [idioma, setIdioma] = useState('PT-BR');
  const [altoContraste, setAltoContraste] = useState(false);
  const [modoOffline, setModoOffline] = useState(true);
  const [tentativasQr, setTentativasQr] = useState('5');

  const salvar = () => {
    log('Atualizou preferências do condomínio', `${nome} · idioma ${idioma}`);
    notify('Preferências salvas com sucesso.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sistema"
        title="Configurações"
        subtitle="Preferências do condomínio, notificações, aparência e segurança."
        action={<Button icon={<Save size={16} />} onClick={salvar}>Salvar preferências</Button>}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Dados do condomínio" />
          <div className="space-y-4">
            <Field label="Nome"><input className={inputClass} value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
            <Field label="Endereço"><input className={inputClass} value={endereco} onChange={(e) => setEndereco(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Blocos"><input className={inputClass} value={condo.blocos} readOnly /></Field>
              <Field label="Unidades"><input className={inputClass} value={condo.unidades} readOnly /></Field>
            </div>
            <p className="text-[11px] text-slate-400">Síndico responsável: {condo.sindico} · Identificador {condo.id}</p>
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle title="Notificações" />
          <Toggle checked={pushEnabled} onChange={async (v) => { if (v) await subscribePush(); else await unsubscribePush(); }} label="Notificações push" description="Comunicados, emergências, encomendas, reservas, ocorrências e cobranças no dispositivo." />
          {pushEnabled && <Button size="sm" variant="secondary" className="my-2" onClick={sendTestPush}>Enviar notificação de teste</Button>}
          <Toggle checked={email} onChange={setEmail} label="Notificações por e-mail" description="Resumos diários e comunicados importantes." />
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700"><Cloud size={14} /> Sincronização: {online ? 'online' : 'offline'}</span>
            <p className="mt-1">Alterações feitas sem conexão ficam na fila e são enviadas automaticamente.</p>
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <SectionTitle title="Alterar senha" />
        <p className="mb-3 text-xs text-slate-500">Ao alterar, as outras sessões deste usuário são encerradas por segurança.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Senha atual"><input type="password" className={inputClass} value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="Nova senha" hint="Mínimo de 6 caracteres"><input type="password" className={inputClass} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirmar nova senha"><input type="password" className={inputClass} value={confirmarSenha} onChange={(e) => setConfirmarSenha(e.target.value)} autoComplete="new-password" /></Field>
        </div>
        <Button size="sm" className="mt-4" disabled={!senhaAtual || novaSenha.length < 6 || novaSenha !== confirmarSenha} onClick={async () => {
          if (await changePassword(senhaAtual, novaSenha)) {
            setSenhaAtual(''); setNovaSenha(''); setConfirmarSenha('');
          }
        }}>Salvar nova senha</Button>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Aparência e acessibilidade" />
          <Field label="Idioma">
            <select className={inputClass} value={idioma} onChange={(e) => setIdioma(e.target.value)}>
              <option value="PT-BR">Português (Brasil)</option>
              <option value="EN">English</option>
            </select>
          </Field>
          <div className="mt-3">
            <Toggle checked={temaEscuro} onChange={setTemaEscuro} label="Tema escuro" description="Reduz o brilho em ambientes com pouca luz." />
            <Toggle checked={altoContraste} onChange={setAltoContraste} label="Alto contraste" description="Melhora a leitura para pessoas com baixa visão." />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-slate-400">
            <Sun size={16} /><Palette size={16} /><Globe size={16} /><Accessibility size={16} />
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle title="Segurança e sincronização" />
          <Toggle checked={modoOffline} onChange={setModoOffline} label="Modo offline" description="Permite registrar dados sem conexão e sincronizar depois." />
          <div className="mt-4">
            <Field label="Limite de tentativas QR" hint="Número de tentativas inválidas antes do bloqueio do convite.">
              <input className={inputClass} type="number" min={1} max={10} value={tentativasQr} onChange={(e) => setTentativasQr(e.target.value)} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone={pushEnabled ? 'green' : 'slate'}><Bell size={12} /> Push {pushEnabled ? 'ativo' : 'inativo'}</Badge>
            <Badge tone="blue"><WifiOff size={12} /> Offline {modoOffline ? 'ativo' : 'inativo'}</Badge>
            <Badge tone="amber"><Timer size={12} /> {tentativasQr || '—'} tentativas</Badge>
          </div>
          <p className="mt-4 text-[11px] text-slate-400">Última atualização das preferências: {fmtDate(new Date().toISOString().slice(0, 10))}</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><Settings size={17} /></span>
            <div>
              <p className="text-sm font-bold text-slate-800">Pronto para aplicar?</p>
              <p className="text-xs text-slate-500">Revise as preferências e salve para registrar a alteração na auditoria.</p>
            </div>
          </div>
          <Button icon={<Save size={16} />} onClick={salvar}>Salvar preferências</Button>
        </div>
      </Card>
    </div>
  );
}
