export type Role = 'sindico' | 'morador' | 'porteiro' | 'prestador' | 'admin';
export type ResidentKind = 'proprietario' | 'inquilino';

export interface Session {
  userId: string;
  role: Role;
  kind?: ResidentKind;
  name: string;
  unit?: string;
  block?: string;
  condoId: string;
}

export interface UserSession {
  id: string;
  atual: boolean;
  criadaEm: string;
  ultimoAcessoEm: string;
  expiraEm: string;
  ip: string;
  dispositivo: string;
}

export interface SecurityEvent {
  id: string;
  acao: string;
  detalhe?: string;
  ip: string;
  em: string;
}

export interface SecurityOverview {
  sessoes: UserSession[];
  eventos: SecurityEvent[];
}

export interface Notice {
  id: string;
  titulo: string;
  corpo: string;
  categoria: 'Aviso' | 'Convocação' | 'Manutenção' | 'Segurança';
  autor: string;
  data: string;
  destinos: string[];
  lidaPor: string[];
  fixado?: boolean;
}

export interface ChatMessage {
  id: string;
  de: string;
  para: string;
  texto: string;
  data: string;
  hora: string;
  grupo?: string;
  lida: boolean;
  /** Nome exibido do arquivo anexado (mantido por compatibilidade). */
  anexo?: string;
  /** Identificador do anexo real na coleção `attachments`. */
  anexoId?: string;
}

export interface PollOption { id: string; texto: string; }
export interface Poll {
  id: string;
  titulo: string;
  descricao: string;
  opcoes: PollOption[];
  encerramento: string;
  status: 'aberta' | 'encerrada';
  votos: Record<string, string>;
  tipo: 'enquete' | 'votacao';
  elegiveis: Role[];
}

export interface Occurrence {
  id: string;
  titulo: string;
  descricao: string;
  local: string;
  categoria: string;
  status: 'aberta' | 'em_andamento' | 'resolvida';
  prioridade: 'baixa' | 'media' | 'alta';
  autor: string;
  unidade: string;
  data: string;
  fotos: number;
  resposta?: string;
}

export interface Reservation {
  id: string;
  area: string;
  data: string;
  inicio: string;
  fim: string;
  status: 'confirmada' | 'pendente' | 'cancelada';
  solicitante: string;
  unidade: string;
  convidados: number;
  valor?: number;
  pagamentoStatus?: 'nao_cobrado' | 'pendente' | 'pago';
  cobrancaModo?: 'avista' | 'mensal';
  cobrancaId?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  kind?: 'proprietario' | 'inquilino';
  unit?: string;
  block?: string;
  condoId: string;
  active: boolean;
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

export interface Setting {
  id: string;
  cobrancaReservas: boolean;
  valores: Record<string, number>;
  pagamentosAtivos?: boolean;
  recebedorNome?: string;
  recebedorDocumento?: string;
  pixTipo?: PixKeyType;
  pixChave?: string;
  cidade?: string;
  taxaCondominial?: number;
  diaVencimento?: number;
  multaAtrasoPercentual?: number;
  jurosAtrasoPercentualMes?: number;
  carenciaAtrasoDias?: number;
  /** Avisos automáticos de vencimento e atraso por push para os moradores da unidade. */
  avisosCobrancaAtivos?: boolean;
  /** Dias de antecedência do lembrete (0–15; 0 desativa o lembrete, mantendo o aviso de atraso). */
  diasAntecedenciaAviso?: number;
}

export interface RegrasEncargos {
  multaAtrasoPercentual?: number;
  jurosAtrasoPercentualMes?: number;
  carenciaAtrasoDias?: number;
}

export interface EncargosCobranca {
  emAtraso: boolean;
  diasAtraso: number;
  diasCobrados: number;
  carenciaDias: number;
  multa: number;
  juros: number;
  /** Valor original + multa + juros. */
  total: number;
}

export interface ChargeItem {
  tipo: 'taxa' | 'reserva';
  descricao: string;
  valor: number;
  reservaId?: string;
}

export interface ChargeEvento {
  em: string;
  tipo: 'criada' | 'paga' | 'cancelada';
  descricao: string;
  por?: string;
}

export interface ChargeAviso {
  tipo: 'lembrete' | 'atraso';
  em: string;
  destinatarios: number;
}

export interface Charge {
  id: string;
  unidade: string;
  competencia: string;
  tipo: 'taxa' | 'reserva';
  descricao: string;
  valor: number;
  vencimento: string;
  status: 'pendente' | 'pago' | 'cancelado';
  itens: ChargeItem[];
  reservaId?: string;
  criadoEm: string;
  pagoEm?: string;
  confirmadoPor?: string;
  formaPagamento?: 'pix' | 'dinheiro' | 'transferencia' | 'outro';
  observacao?: string;
  canceladoEm?: string;
  canceladoPor?: string;
  eventos?: ChargeEvento[];
  /** Valor total recebido na baixa (original + encargos aplicados). */
  valorPago?: number;
  multaAplicada?: number;
  jurosAplicados?: number;
  /** Avisos automáticos já processados para esta cobrança (no máximo um por tipo). */
  avisos?: ChargeAviso[];
}

export interface Invite {
  id: string;
  token: string;
  tipo: 'Visitante' | 'Prestador' | 'Evento';
  nome: string;
  unidade: string;
  autor: string;
  criadoEm: string;
  validoAte: string;
  usos: number;
  maxUsos: number;
  status: 'ativo' | 'usado' | 'cancelado';
  entradaTipo?: 'carro' | 'moto' | 'pe';
  placa?: string;
}

export interface Package {
  id: string;
  descricao: string;
  unidade: string;
  destinatario: string;
  recebidoEm: string;
  retiradoEm?: string;
  /** Hora da retirada (HH:MM), complementa `retiradoEm`. */
  retiradoHora?: string;
  status: 'aguardando' | 'retirado';
  entreguePor?: string;
  /** Pessoa que retirou a encomenda (morador identificado pelo ID ou nome informado). */
  retirante?: string;
  /** Operador da portaria que confirmou a retirada. */
  retiradoPor?: string;
  /** Forma de identificação usada na retirada. */
  retiradaVia?: 'id-morador' | 'nome' | 'assinatura';
}

/** ID pessoal do morador exibido no app (QR Code + código para digitação). */
export interface ResidentIdInfo {
  codigo: string;
  payload: string;
  unidade: string;
  nome: string;
}

/** Resultado da leitura do ID do morador na portaria: quem foi identificado e o que está aguardando retirada. */
export interface ResidentLookup {
  morador: { nome: string; unidade: string };
  encomendas: Package[];
}

export interface Movement {
  id: string;
  tipo: 'entrada' | 'saída';
  nome: string;
  unidade?: string;
  placa?: string;
  via: 'QR Code' | 'Manual' | 'Placa';
  horario: string;
  data: string;
}

export interface Emergency {
  id: string;
  unidade: string;
  autor: string;
  data: string;
  hora: string;
  tipo: string;
  status: 'ativa' | 'encerrada';
  descricao?: string;
}

export interface Resident {
  id: string;
  nome: string;
  tipo: ResidentKind | 'dependente';
  unidade: string;
  bloco: string;
  email: string;
  telefone: string;
  ativo: boolean;
}

export interface Unit {
  id: string;
  bloco: string;
  andar: number;
  numero: string;
  proprietario: string;
  inquilino?: string;
  vagas: number;
  taxaCondominial?: number;
}

export interface Vehicle {
  id: string;
  placa: string;
  modelo: string;
  cor: string;
  unidade: string;
  tipo: 'Morador' | 'Visitante';
  vaga?: string;
}

export interface Employee {
  id: string;
  nome: string;
  funcao: string;
  escala: string;
  status: 'Ativo' | 'Férias' | 'Afastado';
  telefone: string;
}

export interface Doc {
  id: string;
  nome: string;
  categoria: string;
  versao: string;
  atualizado: string;
  tamanho: string;
  acesso: Role[];
  /** Identificador do arquivo real na coleção `attachments` (documentos de exemplo não têm). */
  anexoId?: string;
  mime?: string;
}

export interface Expense {
  id: string;
  descricao: string;
  categoria: string;
  valor: number;
  data: string;
  status: 'pago' | 'pendente';
}

export interface Maintenance {
  id: string;
  titulo: string;
  local: string;
  prestador: string;
  status: 'aberta' | 'em_andamento' | 'concluida';
  abertaEm: string;
  previsao: string;
  descricao: string;
  fotos: number;
}

export interface AssemblyProposal {
  id: string;
  titulo: string;
  aFavor: number;
  contra: number;
  abstencao: number;
}

export interface Assembly {
  id: string;
  titulo: string;
  data: string;
  hora: string;
  local: string;
  status: 'agendada' | 'realizada';
  pauta: string[];
  confirmados: number;
  totalUnidades: number;
  proposicoes: AssemblyProposal[];
  ata?: string;
}

export interface AuditEntry {
  id: string;
  acao: string;
  usuario: string;
  papel: Role;
  data: string;
  hora: string;
  detalhe?: string;
}

export interface Attachment {
  id: string;
  entidade: string;
  registroId: string;
  nome: string;
  mime: string;
  dataUrl: string;
  criadoEm: string;
}

export interface QueueItem {
  id: string;
  acao: string;
  entidade: string;
  criadoEm: string;
  method?: 'POST' | 'PATCH' | 'DELETE';
  collection?: string;
  recordId?: string;
  payload?: unknown;
}

export interface ChargePix {
  chargeId: string;
  payload: string;
  valor: number;
  valorOriginal?: number;
  encargos?: EncargosCobranca;
  recebedor: string;
  cidade: string;
  pixTipo: PixKeyType;
  chave: string;
}

export interface GenerateChargesResult {
  competencia: string;
  criadas: Charge[];
  ignoradas: string[];
  total: number;
}

export interface AppState {
  session: Session | null;
  notices: Notice[];
  messages: ChatMessage[];
  polls: Poll[];
  occurrences: Occurrence[];
  reservations: Reservation[];
  invites: Invite[];
  packages: Package[];
  movements: Movement[];
  emergencies: Emergency[];
  residents: Resident[];
  units: Unit[];
  vehicles: Vehicle[];
  employees: Employee[];
  docs: Doc[];
  expenses: Expense[];
  maintenances: Maintenance[];
  assemblies: Assembly[];
  settings: Setting[];
  charges: Charge[];
  users: User[];
  attachments: Attachment[];
  audit: AuditEntry[];
  queue: QueueItem[];
}

export type ListKey = Exclude<keyof AppState, 'session' | 'audit' | 'queue'>;
export type Item<K extends ListKey> = AppState[K][number];
