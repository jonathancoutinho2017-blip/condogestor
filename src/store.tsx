import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { seed } from './data';
import { TAMANHO_MAX_ANEXO, mimePermitidoPara, validarAnexo } from './anexos';
import type { AppState, Attachment, AuditEntry, Charge, ChargePix, GenerateChargesResult, Invite, Item, ListKey, Package, QueueItem, ResidentIdInfo, ResidentLookup, SecurityOverview, Session, Setting, User } from './types';
import { nowTime, todayISO, uid } from './utils';

const STATE_KEY = 'condogestor.state.v1';
const TOKEN_KEY = 'condogestor.token';
const CONDO_KEY = 'condogestor.activeCondo';
const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) || '').replace(/\/$/, '');
const apiUrl = (path: string) => `${API_BASE}/api${path}`;
const getActiveCondo = () => localStorage.getItem(CONDO_KEY);

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return new Uint8Array(Array.from(raw, (c) => c.charCodeAt(0)));
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return seed;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return { ...seed, ...parsed, session: null };
  } catch {
    return seed;
  }
}

type Toast = { id: string; text: string; kind: 'success' | 'error' | 'info' };

interface StoreValue {
  state: AppState;
  session: Session | null;
  online: boolean;
  busy: boolean;
  syncing: boolean;
  demoRequired: boolean;
  demoKey: string | null;
  configLoading: boolean;
  twoFactorEnabled: boolean;
  activeCondoId: string | null;
  toasts: Toast[];
  setDemoKey: (key: string) => Promise<boolean>;
  setActiveCondo: (id: string) => Promise<void>;
  createUser: (data: { name: string; email: string; password: string; role: User['role']; condoId: string; kind?: string; unit?: string; block?: string }) => Promise<boolean>;
  updateUser: (id: string, patch: Partial<User>) => Promise<boolean>;
  deleteUser: (id: string) => Promise<boolean>;
  changePassword: (senhaAtual: string, novaSenha: string) => Promise<boolean>;
  recoveryCodeStatus: () => Promise<{ total: number; restantes: number } | null>;
  generateRecoveryCodes: (senhaAtual: string) => Promise<string[] | null>;
  recoverPassword: (email: string, codigo: string, novaSenha: string) => Promise<{ ok: boolean; message: string }>;
  resetUserPassword: (id: string) => Promise<{ nome: string; email: string; senhaTemporaria: string } | null>;
  securityOverview: () => Promise<SecurityOverview | null>;
  revokeSession: (jti: string) => Promise<boolean>;
  revokeOtherSessions: () => Promise<number | null>;
  vapidPublicKey: string | null;
  pushEnabled: boolean;
  subscribePush: () => Promise<boolean>;
  unsubscribePush: () => Promise<boolean>;
  sendTestPush: () => Promise<number>;
  exportMyData: () => Promise<boolean>;
  requestDataDeletion: () => Promise<boolean>;
  exportCondoBackup: () => Promise<boolean>;
  restoreCondoBackup: (snapshot: unknown) => Promise<{ ok: boolean; registros?: number; usuarios?: number }>;
  savePaymentSettings: (data: Partial<Setting>) => Promise<boolean>;
  runPaymentReminders: () => Promise<{ total: number; lembretes: number; atrasos: number; destinatarios: number } | null>;
  generateCharges: (competencia: string) => Promise<GenerateChargesResult | null>;
  chargeReservation: (reservationId: string) => Promise<Charge | null>;
  confirmCharge: (id: string, data?: { observacao?: string; formaPagamento?: string; aplicarEncargos?: boolean }) => Promise<boolean>;
  cancelCharge: (id: string) => Promise<boolean>;
  fetchChargePix: (id: string) => Promise<ChargePix | null>;
  login: (email: string, password: string) => Promise<{ ok: boolean; twoFactorRequired?: boolean }>;
  verifyTwoFactor: (code: string) => Promise<boolean>;
  setupTwoFactor: () => Promise<{ secret: string; uri: string } | null>;
  enableTwoFactor: (code: string) => Promise<boolean>;
  disableTwoFactor: (code: string) => Promise<boolean>;
  logout: () => void;
  validateInvite: (token: string) => Promise<{ ok: boolean; message: string }>;
  getResidentId: () => Promise<ResidentIdInfo | null>;
  lookupResidentId: (codigo: string) => Promise<{ ok: true; resultado: ResidentLookup } | { ok: false; message: string }>;
  pickupByResidentId: (packageId: string, codigo: string) => Promise<{ ok: true; pacote: Package } | { ok: false; message: string }>;
  uploadFiles: (entidade: string, registroId: string, files: File[]) => Promise<number>;
  uploadAnexo: (entidade: string, registroId: string, arquivo: File, id?: string) => Promise<Attachment | null>;
  saveSignature: (entidade: string, registroId: string, nome: string, dataUrl: string) => Promise<boolean>;
  add: <K extends ListKey>(key: K, item: Item<K>) => void;
  update: <K extends ListKey>(key: K, id: string, patch: Partial<Item<K>>) => void;
  remove: <K extends ListKey>(key: K, id: string) => void;
  log: (acao: string, detalhe?: string) => void;
  notify: (text: string, kind?: Toast['kind']) => void;
  sync: () => Promise<void>;
  refresh: () => Promise<void>;
  dismissToast: (id: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

const getToken = () => localStorage.getItem(TOKEN_KEY);
const getDemoKey = () => {
  try { return sessionStorage.getItem('condogestor.demoKey'); } catch { return null; }
};

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const demoKey = getDemoKey();
  const condoId = getActiveCondo();
  const res = await fetch(apiUrl(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(demoKey ? { 'x-demo-key': demoKey } : {}),
      ...(condoId ? { 'x-condo-id': condoId } : {}),
      ...(options.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Erro ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      message = body.error || message;
    } catch { /* resposta sem corpo */ }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [demoRequired, setDemoRequired] = useState(false);
  const [demoKey, setDemoKeyState] = useState<string | null>(getDemoKey);
  const [configLoading, setConfigLoading] = useState(true);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [activeCondoId, setActiveCondoId] = useState<string | null>(getActiveCondo);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch { /* armazenamento indisponível */ }
  }, [state]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    void fetch(apiUrl('/config'))
      .then((r) => r.json())
      .then((c: { demoRequired?: boolean; vapidPublicKey?: string }) => {
        setDemoRequired(!!c.demoRequired);
        setVapidPublicKey(c.vapidPublicKey ?? null);
      })
      .catch(() => {})
      .finally(() => setConfigLoading(false));
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const setDemoKey = useCallback(async (key: string) => {
    try {
      const res = await fetch(apiUrl('/verify-key'), { headers: { 'x-demo-key': key } });
      if (!res.ok) return false;
      sessionStorage.setItem('condogestor.demoKey', key);
      setDemoKeyState(key);
      return true;
    } catch {
      return false;
    }
  }, []);

  const notify = useCallback((text: string, kind: Toast['kind'] = 'success') => {
    const id = uid();
    setToasts((t) => [...t, { id, text, kind }]);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const fail = useCallback((e: unknown) => notify(e instanceof Error ? e.message : 'Falha de comunicação com o servidor.', 'error'), [notify]);

  const runSequential = useCallback((task: () => Promise<unknown>) => {
    chainRef.current = chainRef.current.then(task).catch(fail);
    return chainRef.current;
  }, [fail]);

  const refresh = useCallback(async () => {
    try {
      const server = await api<AppState>('/state');
      setState((s) => ({ ...server, session: s.session, queue: s.queue }));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  useEffect(() => {
    const tokenInicial = getToken();
    if (!tokenInicial) return;
    void (async () => {
      try {
        const me = await api<{ session: Session; twoFactorEnabled?: boolean }>('/me');
        const server = await api<AppState>('/state');
        setState({ ...server, session: me.session, queue: [] });
        setTwoFactorEnabled(!!me.twoFactorEnabled);
      } catch {
        // Só remove se ainda for o mesmo token: um login novo pode ter acontecido nesse intervalo.
        if (getToken() === tokenInicial) localStorage.removeItem(TOKEN_KEY);
      }
    })();
  }, []);

  // Restaura o estado do toggle de push a partir da inscrição do usuário no condomínio ativo.
  useEffect(() => {
    const userId = state.session?.userId;
    if (!userId || !getToken()) {
      setPushEnabled(false);
      return;
    }
    let ativo = true;
    void api<{ inscrito: boolean }>('/push/status')
      .then((res) => { if (ativo) setPushEnabled(!!res.inscrito); })
      .catch(() => { /* mantém o estado atual se a consulta falhar */ });
    return () => { ativo = false; };
  }, [state.session?.userId, activeCondoId]);

  const setActiveCondo = useCallback(async (id: string) => {
    if (getActiveCondo() === id) return;
    localStorage.setItem(CONDO_KEY, id);
    setActiveCondoId(id);
    await refresh();
    notify('Contexto de condomínio alterado.', 'info');
  }, [refresh, notify]);

  const createUser = useCallback(async (data: { name: string; email: string; password: string; role: User['role']; condoId: string; kind?: string; unit?: string; block?: string }) => {
    try {
      await api('/users', { method: 'POST', body: JSON.stringify(data) });
      await refresh();
      notify(`Conta criada para ${data.name}.`);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const updateUser = useCallback(async (id: string, patch: Partial<User>) => {
    try {
      await api(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await refresh();
      notify('Conta atualizada.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const deleteUser = useCallback(async (id: string) => {
    try {
      await api(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refresh();
      notify('Conta excluída.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const subscribePush = useCallback(async () => {
    try {
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !vapidPublicKey) {
        notify('Este navegador não suporta notificações push.', 'error');
        return false;
      }
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') {
        notify('Permissão de notificação negada.', 'error');
        return false;
      }
      const registro = await navigator.serviceWorker.ready;
      const inscricao = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      await api('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: inscricao.toJSON() }) });
      setPushEnabled(true);
      notify('Notificações push ativadas.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [vapidPublicKey, notify, fail]);

  const unsubscribePush = useCallback(async () => {
    try {
      const registro = await navigator.serviceWorker.ready;
      const inscricao = await registro.pushManager.getSubscription();
      if (inscricao) await inscricao.unsubscribe();
      await api('/push/unsubscribe', { method: 'POST' });
      setPushEnabled(false);
      notify('Notificações push desativadas.', 'info');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const sendTestPush = useCallback(async () => {
    try {
      const res = await api<{ enviados: number }>('/push/test', { method: 'POST' });
      notify(`Notificação enviada para ${res.enviados} dispositivo(s).`);
      return res.enviados;
    } catch (e) {
      fail(e);
      return 0;
    }
  }, [notify, fail]);

  const exportMyData = useCallback(async () => {
    try {
      const token = getToken();
      const demoKey = getDemoKey();
      const condoId = getActiveCondo();
      const res = await fetch(apiUrl('/me/data'), {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(demoKey ? { 'x-demo-key': demoKey } : {}),
          ...(condoId ? { 'x-condo-id': condoId } : {}),
        },
      });
      if (!res.ok) throw new Error('Não foi possível exportar os dados.');
      const conteudo = await res.text();
      const blob = new Blob([conteudo], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'condogestor-meus-dados.json';
      a.click();
      URL.revokeObjectURL(url);
      notify('Seus dados foram exportados em JSON.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const requestDataDeletion = useCallback(async () => {
    try {
      await api('/me/data', { method: 'DELETE' });
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(CONDO_KEY);
      setActiveCondoId(null);
      setState((s) => ({ ...s, session: null }));
      notify('Solicitação registrada. A conta foi desativada.', 'info');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const exportCondoBackup = useCallback(async () => {
    try {
      const token = getToken();
      const demoKey = getDemoKey();
      const condoIdAtual = getActiveCondo();
      const res = await fetch(apiUrl('/admin/backup'), {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(demoKey ? { 'x-demo-key': demoKey } : {}),
          ...(condoIdAtual ? { 'x-condo-id': condoIdAtual } : {}),
        },
      });
      if (!res.ok) {
        let mensagem = 'Não foi possível gerar o backup.';
        try {
          const corpo = (await res.json()) as { error?: string };
          mensagem = corpo.error || mensagem;
        } catch { /* resposta sem JSON */ }
        throw new Error(mensagem);
      }
      const conteudo = await res.text();
      const blob = new Blob([conteudo], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `condogestor-backup-${condoIdAtual ?? 'condominio'}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Backup do condomínio baixado. Guarde o arquivo em local seguro.');
      await refresh();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail, refresh]);

  const restoreCondoBackup = useCallback(async (snapshot: unknown) => {
    try {
      const res = await api<{ ok: boolean; condoId: string; registros: number; usuarios: number }>('/admin/restore', {
        method: 'POST',
        body: JSON.stringify(snapshot),
      });
      if (res.condoId && res.condoId !== getActiveCondo()) {
        localStorage.setItem(CONDO_KEY, res.condoId);
        setActiveCondoId(res.condoId);
      }
      await refresh();
      notify(`Backup restaurado: ${res.registros} registros e ${res.usuarios} usuários.`);
      return { ok: true, registros: res.registros, usuarios: res.usuarios };
    } catch (e) {
      fail(e);
      return { ok: false };
    }
  }, [refresh, notify, fail]);

  const changePassword = useCallback(async (senhaAtual: string, novaSenha: string) => {
    try {
      await api('/me/password', { method: 'POST', body: JSON.stringify({ senhaAtual, novaSenha }) });
      notify('Senha alterada com sucesso. Outras sessões foram encerradas.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const recoveryCodeStatus = useCallback(async () => {
    try {
      return await api<{ total: number; restantes: number }>('/me/recovery-codes');
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const generateRecoveryCodes = useCallback(async (senhaAtual: string) => {
    try {
      const res = await api<{ codigos: string[]; total: number }>('/me/recovery-codes', {
        method: 'POST', body: JSON.stringify({ senhaAtual }),
      });
      notify('Novos códigos de recuperação gerados. Guarde-os em local seguro.');
      return res.codigos;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [notify, fail]);

  const recoverPassword = useCallback(async (email: string, codigo: string, novaSenha: string) => {
    try {
      await api('/auth/recover', { method: 'POST', body: JSON.stringify({ email, codigo, novaSenha }) });
      return { ok: true, message: 'Senha redefinida. Entre com a nova senha.' };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Falha ao redefinir a senha.' };
    }
  }, []);

  const resetUserPassword = useCallback(async (id: string) => {
    try {
      const res = await api<{ nome: string; email: string; senhaTemporaria: string }>(`/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST' });
      return res;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const securityOverview = useCallback(async () => {
    try {
      return await api<SecurityOverview>('/me/security');
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const revokeSession = useCallback(async (jti: string) => {
    try {
      await api(`/me/sessions/${encodeURIComponent(jti)}/revoke`, { method: 'POST' });
      notify('Sessão encerrada. O dispositivo precisará entrar novamente.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const revokeOtherSessions = useCallback(async () => {
    try {
      const res = await api<{ ok: boolean; encerradas: number }>('/me/sessions/revoke-others', { method: 'POST' });
      if (res.encerradas > 0) notify(`${res.encerradas} outra(s) sessão(ões) encerrada(s).`);
      else notify('Nenhuma outra sessão ativa para encerrar.', 'info');
      return res.encerradas;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [notify, fail]);

  const login = useCallback(async (email: string, password: string) => {
    setBusy(true);
    try {
      const data = await api<{ token?: string; session?: Session; twoFactorRequired?: boolean; tempToken?: string }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ email, password }),
      });
      if (data.twoFactorRequired && data.tempToken) {
        sessionStorage.setItem('condogestor.tempToken', data.tempToken);
        return { ok: false, twoFactorRequired: true };
      }
      if (!data.token || !data.session) return { ok: false };
      localStorage.setItem(TOKEN_KEY, data.token);
      const server = await api<AppState>('/state');
      setState({ ...server, session: data.session, queue: [] });
      notify(`Bem-vindo(a), ${data.session.name.split(' ')[0]}!`);
      return { ok: true };
    } catch (e) {
      fail(e);
      return { ok: false };
    } finally {
      setBusy(false);
    }
  }, [notify, fail]);

  const verifyTwoFactor = useCallback(async (code: string) => {
    setBusy(true);
    try {
      const tempToken = sessionStorage.getItem('condogestor.tempToken') ?? '';
      const data = await api<{ token: string; session: Session }>('/auth/2fa/verify', {
        method: 'POST', body: JSON.stringify({ tempToken, code }),
      });
      sessionStorage.removeItem('condogestor.tempToken');
      localStorage.setItem(TOKEN_KEY, data.token);
      const server = await api<AppState>('/state');
      setState({ ...server, session: data.session, queue: [] });
      setTwoFactorEnabled(true);
      notify(`Bem-vindo(a), ${data.session.name.split(' ')[0]}!`);
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  }, [notify, fail]);

  const setupTwoFactor = useCallback(async () => {
    try {
      const data = await api<{ secret: string; uri: string }>('/me/2fa/setup', { method: 'POST' });
      return data;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const enableTwoFactor = useCallback(async (code: string) => {
    try {
      await api('/me/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) });
      setTwoFactorEnabled(true);
      notify('Verificação em duas etapas ativada.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const disableTwoFactor = useCallback(async (code: string) => {
    try {
      await api('/me/2fa/disable', { method: 'POST', body: JSON.stringify({ code }) });
      setTwoFactorEnabled(false);
      notify('Verificação em duas etapas desativada.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [notify, fail]);

  const logout = useCallback(() => {
    const token = getToken();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CONDO_KEY);
    setActiveCondoId(null);
    setState((s) => ({ ...s, session: null }));
    if (token) void fetch(apiUrl('/auth/logout'), { method: 'POST', headers: { Authorization: `Bearer ${token}`, ...(getDemoKey() ? { 'x-demo-key': getDemoKey()! } : {}) } }).catch(() => {});
  }, []);

  const validateInvite = useCallback(async (token: string) => {
    try {
      const data = await api<{ invite: Invite }>('/invites/validate', {
        method: 'POST', body: JSON.stringify({ token }),
      });
      setState((s) => ({
        ...s,
        invites: s.invites.map((i) => (i.id === data.invite.id ? data.invite : i)),
      }));
      return { ok: true, message: `Entrada liberada para ${data.invite.nome}.` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Falha ao validar o convite.' };
    }
  }, []);

  const getResidentId = useCallback(async () => {
    try {
      return await api<ResidentIdInfo>('/me/resident-id');
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const lookupResidentId = useCallback(async (codigo: string) => {
    try {
      const resultado = await api<ResidentLookup>('/resident-id/lookup', {
        method: 'POST', body: JSON.stringify({ codigo }),
      });
      return { ok: true as const, resultado };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : 'Falha ao consultar o ID de morador.' };
    }
  }, []);

  const pickupByResidentId = useCallback(async (packageId: string, codigo: string) => {
    try {
      const data = await api<{ package: Package }>(`/packages/${encodeURIComponent(packageId)}/pickup-by-resident-id`, {
        method: 'POST', body: JSON.stringify({ codigo }),
      });
      setState((s) => ({
        ...s,
        packages: s.packages.map((p) => (p.id === data.package.id ? data.package : p)),
      }));
      await refresh();
      return { ok: true as const, pacote: data.package };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : 'Falha ao confirmar a retirada.' };
    }
  }, [refresh]);

  const enqueue = useCallback((method: 'POST' | 'PATCH' | 'DELETE', collection: string, recordId: string, payload: unknown) => {
    setState((s) => ({
      ...s,
      queue: [...s.queue, { id: uid(), acao: 'Sincronização pendente', entidade: collection, criadoEm: `${todayISO()} ${nowTime()}`, method, collection, recordId, payload } as QueueItem],
    }));
  }, []);

  const add = useCallback(<K extends ListKey>(key: K, item: Item<K>) => {
    setState((s) => ({ ...s, [key]: [item, ...(s[key] as unknown as unknown[])] }) as AppState);
    if (!navigator.onLine) {
      enqueue('POST', key, item.id, item);
      return;
    }
    runSequential(() => api(`/${key}`, { method: 'POST', body: JSON.stringify(item) }));
  }, [enqueue, runSequential]);

  const update = useCallback(<K extends ListKey>(key: K, id: string, patch: Partial<Item<K>>) => {
    setState((s) => ({
      ...s,
      [key]: (s[key] as unknown as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }) as AppState);
    if (!navigator.onLine) {
      enqueue('PATCH', key, id, patch);
      return;
    }
    runSequential(() => api(`/${key}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
  }, [enqueue, runSequential]);

  const remove = useCallback(<K extends ListKey>(key: K, id: string) => {
    setState((s) => ({ ...s, [key]: (s[key] as unknown as { id: string }[]).filter((x) => x.id !== id) }) as AppState);
    if (!navigator.onLine) {
      enqueue('DELETE', key, id, undefined);
      return;
    }
    runSequential(() => api(`/${key}/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }, [enqueue, runSequential]);

  const fileToDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });

  const uploadFiles = useCallback(async (entidade: string, registroId: string, files: File[]) => {
    let enviados = 0;
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      if (file.size > 4 * 1024 * 1024) {
        notify(`"${file.name}" passa de 4 MB e foi ignorado.`, 'error');
        continue;
      }
      try {
        const dataUrl = await fileToDataUrl(file);
        const anexo: Attachment = {
          id: uid(), entidade, registroId, nome: file.name, mime: file.type,
          dataUrl, criadoEm: `${todayISO()} ${nowTime()}`,
        };
        add('attachments', anexo);
        enviados += 1;
      } catch (e) {
        fail(e);
      }
    }
    if (enviados) notify(`${enviados} anexo(s) enviado(s).`);
    return enviados;
  }, [add, notify, fail]);

  const uploadAnexo = useCallback(async (entidade: string, registroId: string, arquivo: File, id?: string) => {
    if (arquivo.size > TAMANHO_MAX_ANEXO) {
      notify(`"${arquivo.name}" passa de 5 MB e não foi enviado.`, 'error');
      return null;
    }
    if (!mimePermitidoPara(entidade, arquivo.type)) {
      notify('Tipo de arquivo não permitido para este envio.', 'error');
      return null;
    }
    try {
      const dataUrl = await fileToDataUrl(arquivo);
      const anexo: Attachment = {
        id: id ?? uid(), entidade, registroId, nome: arquivo.name.slice(0, 160), mime: arquivo.type,
        dataUrl, criadoEm: `${todayISO()} ${nowTime()}`,
      };
      const erro = validarAnexo(entidade, anexo);
      if (erro) {
        notify(erro, 'error');
        return null;
      }
      add('attachments', anexo);
      return anexo;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [add, notify, fail]);

  const saveSignature = useCallback(async (entidade: string, registroId: string, nome: string, dataUrl: string) => {
    const anexo: Attachment = {
      id: uid(), entidade, registroId, nome: `Assinatura · ${nome}`, mime: 'image/png',
      dataUrl, criadoEm: `${todayISO()} ${nowTime()}`
    };
    add('attachments', anexo);
    notify('Assinatura digital salva no registro.');
    return true;
  }, [add, notify]);

  const log = useCallback((acao: string, detalhe?: string) => {
    const entry: AuditEntry = {
      id: uid(),
      acao,
      usuario: state.session?.name ?? 'Sistema',
      papel: state.session?.role ?? 'admin',
      data: todayISO(),
      hora: nowTime(),
      detalhe,
    };
    setState((s) => ({ ...s, audit: [entry, ...s.audit] }));
    if (navigator.onLine) runSequential(() => api('/audit', { method: 'POST', body: JSON.stringify({ acao, detalhe }) }));
  }, [state.session, runSequential]);

  const savePaymentSettings = useCallback(async (data: Partial<Setting>) => {
    try {
      await api('/payments/settings', { method: 'PUT', body: JSON.stringify(data) });
      await refresh();
      notify('Configuração de pagamentos salva.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const runPaymentReminders = useCallback(async () => {
    try {
      const result = await api<{ ok: boolean; total: number; lembretes: number; atrasos: number; destinatarios: number }>('/payments/avisos/executar', { method: 'POST' });
      await refresh();
      if (!result.total) notify('Nenhuma cobrança elegível a avisos automáticos agora.', 'info');
      else notify(`${result.total} aviso(s) processado(s): ${result.lembretes} lembrete(s), ${result.atrasos} de atraso · ${result.destinatarios} push enviado(s).`);
      return { total: result.total, lembretes: result.lembretes, atrasos: result.atrasos, destinatarios: result.destinatarios };
    } catch (e) {
      fail(e);
      return null;
    }
  }, [refresh, notify, fail]);

  const generateCharges = useCallback(async (competencia: string) => {
    try {
      const result = await api<GenerateChargesResult>('/payments/charges/generate', { method: 'POST', body: JSON.stringify({ competencia }) });
      await refresh();
      notify(
        result.criadas.length ? `${result.criadas.length} cobrança(s) gerada(s) para ${result.competencia}.` : 'Nenhuma nova cobrança gerada.',
        result.criadas.length ? 'success' : 'info',
      );
      return result;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [refresh, notify, fail]);

  const chargeReservation = useCallback(async (reservationId: string) => {
    try {
      // Garante que o POST da reserva (enfileirado em add) termine antes de gerar a cobrança.
      await chainRef.current.catch(() => undefined);
      const charge = await api<Charge & { existente?: boolean }>(`/payments/reservations/${encodeURIComponent(reservationId)}/charge`, { method: 'POST' });
      await refresh();
      notify(
        charge.existente ? 'Esta reserva já possui uma cobrança em aberto.' : 'Cobrança da reserva gerada. Pague na tela Pagamentos.',
        charge.existente ? 'info' : 'success',
      );
      return charge;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [refresh, notify, fail]);

  const confirmCharge = useCallback(async (id: string, data?: { observacao?: string; formaPagamento?: string; aplicarEncargos?: boolean }) => {
    try {
      await api(`/payments/charges/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: JSON.stringify(data ?? {}) });
      await refresh();
      notify('Pagamento confirmado e registrado na auditoria.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const cancelCharge = useCallback(async (id: string) => {
    try {
      await api(`/payments/charges/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      await refresh();
      notify('Cobrança cancelada.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, notify, fail]);

  const fetchChargePix = useCallback(async (id: string) => {
    try {
      return await api<ChargePix>(`/payments/charges/${encodeURIComponent(id)}/pix`);
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail]);

  const sync = useCallback(async () => {
    if (!navigator.onLine) {
      notify('Sem conexão. Aguarde a internet para sincronizar.', 'error');
      return;
    }
    const pendentes = state.queue.filter((q) => q.method && q.collection);
    if (!pendentes.length) {
      await refresh();
      notify('Tudo sincronizado. Nenhum registro pendente.', 'info');
      return;
    }
    setSyncing(true);
    let ok = 0;
    try {
      for (const q of pendentes) {
        const path = `/${q.collection}/${encodeURIComponent(q.recordId ?? '')}`;
        await api(q.method === 'POST' ? `/${q.collection}` : q.method === 'PATCH' ? path : path, {
          method: q.method,
          ...(q.method !== 'DELETE' ? { body: JSON.stringify(q.payload) } : {}),
        });
        ok += 1;
      }
      setState((s) => ({ ...s, queue: [] }));
      await refresh();
      notify(`${ok} registro(s) sincronizado(s) com sucesso.`);
    } catch (e) {
      fail(e);
    } finally {
      setSyncing(false);
    }
  }, [state.queue, notify, refresh, fail]);

  useEffect(() => {
    if (online && state.queue.length > 0 && !syncing) void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const value = useMemo<StoreValue>(
    () => ({ state, session: state.session, online, busy, syncing, demoRequired, demoKey, configLoading, twoFactorEnabled, activeCondoId, vapidPublicKey, pushEnabled, toasts, setDemoKey, setActiveCondo, createUser, updateUser, deleteUser, changePassword, recoveryCodeStatus, generateRecoveryCodes, recoverPassword, resetUserPassword, securityOverview, revokeSession, revokeOtherSessions, subscribePush, unsubscribePush, sendTestPush, exportMyData, requestDataDeletion, exportCondoBackup, restoreCondoBackup, savePaymentSettings, runPaymentReminders, generateCharges, chargeReservation, confirmCharge, cancelCharge, fetchChargePix, login, verifyTwoFactor, setupTwoFactor, enableTwoFactor, disableTwoFactor, logout, validateInvite, getResidentId, lookupResidentId, pickupByResidentId, uploadFiles, uploadAnexo, saveSignature, add, update, remove, log, notify, sync, refresh, dismissToast }),
    [state, online, busy, syncing, demoRequired, demoKey, configLoading, twoFactorEnabled, activeCondoId, vapidPublicKey, pushEnabled, toasts, setDemoKey, setActiveCondo, createUser, updateUser, deleteUser, changePassword, recoveryCodeStatus, generateRecoveryCodes, recoverPassword, resetUserPassword, securityOverview, revokeSession, revokeOtherSessions, subscribePush, unsubscribePush, sendTestPush, exportMyData, requestDataDeletion, exportCondoBackup, restoreCondoBackup, savePaymentSettings, runPaymentReminders, generateCharges, chargeReservation, confirmCharge, cancelCharge, fetchChargePix, login, verifyTwoFactor, setupTwoFactor, enableTwoFactor, disableTwoFactor, logout, validateInvite, getResidentId, lookupResidentId, pickupByResidentId, uploadFiles, uploadAnexo, saveSignature, add, update, remove, log, notify, sync, refresh, dismissToast],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useApp() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de StoreProvider');
  return ctx;
}
