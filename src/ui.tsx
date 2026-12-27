import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { X } from 'lucide-react';
import QRCodeLib from 'qrcode';
import { initials } from './utils';

export type Tone = 'slate' | 'green' | 'red' | 'amber' | 'blue' | 'violet';

const toneMap: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Badge({ children, tone = 'slate', className = '' }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${toneMap[tone]} ${className}`}>{children}</span>;
}

export function Card({ children, className = '', onClick, style }: { children: ReactNode; className?: string; onClick?: () => void; style?: CSSProperties }) {
  const Tag = onClick ? 'button' : 'div';
  // Evita que o fundo padrão branco sobrescreça um fundo customizado passado via className.
  const hasCustomBg = /\bbg-/.test(className);
  return (
    <Tag onClick={onClick} style={style} className={`rounded-2xl border border-slate-200/80 ${hasCustomBg ? '' : 'bg-white'} shadow-card ${onClick ? 'w-full text-left transition hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-lg' : ''} ${className}`}>
      {children}
    </Tag>
  );
}

export function PageHeader({ title, subtitle, action, eyebrow }: { title: string; subtitle?: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="mb-1 text-[11px] font-bold uppercase tracking-[.14em] text-brand-500">{eyebrow}</p>}
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-slate-800">{title}</h2>
      {action}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
};

export function Button({ children, variant = 'primary', size = 'md', icon, className = '', ...props }: ButtonProps) {
  const variants = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm',
    secondary: 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    success: 'bg-emerald-700 text-white hover:bg-emerald-800',
  };
  const sizes = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2.5 text-sm', lg: 'px-5 py-3 text-sm' };
  return (
    <button {...props} className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}>
      {icon}
      {children}
    </button>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, wide = false }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-pop animate-fadeUp sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer && <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-slate-50/90 px-5 py-3 backdrop-blur">{footer}</div>}
      </div>
    </div>
  );
}

export const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15';

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

export function StatCard({ label, value, hint, icon, tone = 'blue', trend }: { label: string; value: string | number; hint?: string; icon?: ReactNode; tone?: Tone; trend?: string }) {
  const iconTone: Record<Tone, string> = { slate: 'bg-slate-100 text-slate-600', green: 'bg-emerald-50 text-emerald-600', red: 'bg-rose-50 text-rose-600', amber: 'bg-amber-50 text-amber-600', blue: 'bg-blue-50 text-blue-600', violet: 'bg-violet-50 text-violet-600' };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{value}</p>
          {hint && <p className="mt-1 truncate text-[11px] text-slate-400">{hint}</p>}
        </div>
        {icon && <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconTone[tone]}`}>{icon}</span>}
      </div>
      {trend && <p className="mt-2 text-[11px] font-semibold text-emerald-600">{trend}</p>}
    </Card>
  );
}

export function Avatar({ name, size = 36, className = '' }: { name: string; size?: number; className?: string }) {
  const colors = ['bg-blue-700', 'bg-violet-700', 'bg-emerald-700', 'bg-amber-700', 'bg-rose-700'];
  const color = colors[name.charCodeAt(0) % colors.length];
  return <span style={{ width: size, height: size, fontSize: size * 0.34 }} className={`grid shrink-0 place-items-center rounded-full font-bold text-white ${color} ${className}`}>{initials(name)}</span>;
}

export function Progress({ value, tone = 'brand', className = '' }: { value: number; tone?: 'brand' | 'green' | 'amber' | 'red'; className?: string }) {
  const bar = { brand: 'bg-brand-600', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500' }[tone];
  return <div className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 ${className}`}><div className={`h-full rounded-full transition-all ${bar}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>;
}

export function Tabs<T extends string>({ items, active, onChange }: { items: { id: T; label: string; count?: number }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm">
      {items.map((it) => (
        <button key={it.id} onClick={() => onChange(it.id)} className={`whitespace-nowrap rounded-lg px-3.5 py-2 font-semibold transition ${active === it.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}>
          {it.label}{it.count !== undefined && <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${active === it.id ? 'bg-brand-50 text-brand-700' : 'bg-white text-slate-400'}`}>{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-50 text-slate-400">{icon}</div>}
      <p className="font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}

export function QRCode({ value, size = 180, className = '' }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCodeLib.toDataURL(value, { width: size, margin: 1, color: { dark: '#0f1b3d', light: '#ffffff' } })
      .then((url) => alive && setSrc(url))
      .catch(() => {});
    return () => { alive = false; };
  }, [value, size]);
  return src ? <img src={src} alt="QR Code do convite" width={size} height={size} className={`rounded-lg ${className}`} /> : <div style={{ width: size, height: size }} className="animate-pulse rounded-lg bg-slate-100" />;
}

export function Row({ icon, title, subtitle, right, onClick }: { icon?: ReactNode; title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3.5 last:border-0 ${onClick ? 'text-left transition hover:bg-slate-50' : ''}`}>
      {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-800">{title}</p>
        {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </Tag>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (value: boolean) => void; label: string; description?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-2.5 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-700">{label}</p>
        {description && <p className="text-[11px] text-slate-400">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

export function BarChart({ data, height = 120 }: { data: { label: string; value: number; color?: string }[]; height?: number }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex items-end gap-2" style={{ height }}>
      {data.map((d) => (
        <div key={d.label} className="flex flex-1 flex-col items-center gap-1.5">
          <span className="text-[10px] font-semibold text-slate-500">{d.value >= 1000 ? `${(d.value / 1000).toFixed(1)}k` : d.value}</span>
          <div className="flex w-full flex-1 items-end">
            <div className="w-full rounded-t-md bg-brand-500/85 transition-all" style={{ height: `${Math.max(4, (d.value / max) * 100)}%`, background: d.color }} />
          </div>
          <span className="truncate text-[10px] text-slate-400">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
