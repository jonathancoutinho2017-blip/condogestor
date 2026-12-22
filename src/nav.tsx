import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Banknote, BarChart3, Building, Building2, CalendarDays, Car, ClipboardList,
  FileText, History, Home, Landmark, LockKeyhole, Megaphone, MessageSquare, Package,
  QrCode, Settings, Shield, ShieldCheck, Siren, UserRound, Users, Vote, Wallet, Wrench, type LucideIcon,
} from 'lucide-react';
import type { Role } from './types';

export type NavItem = { id: string; label: string; icon: LucideIcon; roles: Role[]; group: string };
const ALL: Role[] = ['sindico', 'morador', 'porteiro', 'prestador', 'admin'];

export const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Início', icon: Home, roles: ALL, group: 'Principal' },
  { id: 'conta', label: 'Minha conta', icon: UserRound, roles: ALL, group: 'Principal' },
  { id: 'comunicados', label: 'Comunicados', icon: Megaphone, roles: ['sindico', 'morador', 'admin'], group: 'Comunicação' },
  { id: 'mensagens', label: 'Mensagens', icon: MessageSquare, roles: ['sindico', 'morador', 'porteiro', 'admin'], group: 'Comunicação' },
  { id: 'enquetes', label: 'Enquetes e votos', icon: Vote, roles: ['sindico', 'morador', 'admin'], group: 'Comunicação' },
  { id: 'ocorrencias', label: 'Ocorrências', icon: AlertTriangle, roles: ['sindico', 'morador', 'admin'], group: 'Comunicação' },
  { id: 'reservas', label: 'Reservas', icon: CalendarDays, roles: ['sindico', 'morador', 'admin'], group: 'Comunicação' },
  { id: 'portaria', label: 'Painel da portaria', icon: ShieldCheck, roles: ['sindico', 'porteiro', 'admin'], group: 'Operação' },
  { id: 'convites', label: 'Convites QR', icon: QrCode, roles: ['sindico', 'morador', 'porteiro'], group: 'Operação' },
  { id: 'encomendas', label: 'Encomendas', icon: Package, roles: ['sindico', 'morador', 'porteiro'], group: 'Operação' },
  { id: 'veiculos', label: 'Veículos e garagem', icon: Car, roles: ['sindico', 'morador', 'porteiro', 'admin'], group: 'Operação' },
  { id: 'movimentacoes', label: 'Movimentações', icon: History, roles: ['sindico', 'porteiro', 'admin'], group: 'Operação' },
  { id: 'emergencias', label: 'Emergências', icon: Siren, roles: ['sindico', 'porteiro', 'admin'], group: 'Operação' },
  { id: 'moradores', label: 'Moradores', icon: Users, roles: ['sindico', 'admin'], group: 'Gestão' },
  { id: 'unidades', label: 'Unidades', icon: Building2, roles: ['sindico', 'admin'], group: 'Gestão' },
  { id: 'funcionarios', label: 'Funcionários', icon: ClipboardList, roles: ['sindico', 'admin'], group: 'Gestão' },
  { id: 'documentos', label: 'Documentos', icon: FileText, roles: ALL, group: 'Gestão' },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet, roles: ['sindico', 'morador', 'admin'], group: 'Gestão' },
  { id: 'pagamentos', label: 'Pagamentos', icon: Banknote, roles: ['sindico', 'morador', 'admin'], group: 'Gestão' },
  { id: 'manutencao', label: 'Manutenção', icon: Wrench, roles: ['sindico', 'admin'], group: 'Gestão' },
  { id: 'servicos', label: 'Meus serviços', icon: ClipboardList, roles: ['prestador'], group: 'Gestão' },
  { id: 'assembleias', label: 'Assembleias', icon: Landmark, roles: ['sindico', 'morador', 'admin'], group: 'Gestão' },
  { id: 'inteligencia', label: 'Inteligência de gestão', icon: BarChart3, roles: ['sindico', 'admin'], group: 'Gestão' },
  { id: 'seguranca', label: 'Segurança e auditoria', icon: LockKeyhole, roles: ['sindico', 'admin'], group: 'Sistema' },
  { id: 'configuracoes', label: 'Configurações', icon: Settings, roles: ['sindico', 'admin'], group: 'Sistema' },
  { id: 'condominios', label: 'Condomínios', icon: Building, roles: ['admin'], group: 'Sistema' },
  { id: 'permissoes', label: 'Permissões', icon: Shield, roles: ['admin'], group: 'Sistema' },
];

interface NavValue { route: string; navigate: (r: string) => void }
const NavContext = createContext<NavValue>({ route: 'inicio', navigate: () => {} });

export function NavProvider({ children }: { children: ReactNode }) {
  const read = () => window.location.hash.replace(/^#\/?/, '') || 'inicio';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onHash = () => { setRoute(read()); window.scrollTo({ top: 0, behavior: 'instant' }); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const navigate = (r: string) => {
    if (read() === r) return;
    window.location.hash = '/' + r;
    setRoute(r);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  return <NavContext.Provider value={{ route, navigate }}>{children}</NavContext.Provider>;
}

export const useNav = () => useContext(NavContext);

export const bottomNavFor = (role: Role): { id: string; label: string; icon: LucideIcon }[] => {
  const byId = (id: string) => NAV_ITEMS.find((n) => n.id === id)!;
  const pick = (...ids: string[]) => ids.map((id) => {
    const n = byId(id);
    return { id: n.id, label: n.label, icon: n.icon };
  });
  switch (role) {
    case 'morador': return pick('inicio', 'reservas', 'convites', 'encomendas');
    case 'porteiro': return pick('inicio', 'portaria', 'convites', 'encomendas');
    case 'prestador': return pick('inicio', 'servicos', 'manutencao', 'documentos');
    case 'admin': return pick('inicio', 'condominios', 'permissoes', 'seguranca');
    default: return pick('inicio', 'comunicados', 'reservas', 'ocorrencias');
  }
};
