import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type HTMLMotionProps } from 'motion/react';
import { Loader2, X } from 'lucide-react';
import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn, initials } from '@/lib/format';

/* ------------------------------------------------------------------ Button */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'outline';
const VARIANTS: Record<BtnVariant, string> = {
  primary: 'bg-gradient-brand text-white shadow-[0_8px_24px_-8px_rgba(124,58,237,.7)] hover:brightness-110',
  secondary: 'bg-fg/[.06] text-fg hover:bg-fg/[.1] border border-line',
  ghost: 'text-fg-2 hover:text-fg hover:bg-fg/[.06]',
  outline: 'border border-line-2 text-fg hover:bg-fg/[.05]',
  danger: 'bg-rose-500/90 text-white hover:bg-rose-500 shadow-[0_8px_24px_-10px_rgba(244,63,94,.8)]',
  success: 'bg-emerald-500/90 text-white hover:bg-emerald-500 shadow-[0_8px_24px_-10px_rgba(16,185,129,.8)]',
};
export const Button = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg' | 'icon'; loading?: boolean; icon?: ReactNode }>(
  ({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...p }, ref) => (
    <motion.button
      ref={ref}
      whileTap={{ scale: disabled ? 1 : 0.96 }}
      whileHover={{ y: disabled ? 0 : -1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-[background,color,box-shadow,filter] disabled:opacity-45 disabled:cursor-not-allowed select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-9 px-4 text-sm',
        size === 'lg' && 'h-11 px-5 text-[15px]',
        size === 'icon' && 'h-9 w-9',
        VARIANTS[variant],
        className,
      )}
      {...p}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children as ReactNode}
    </motion.button>
  ),
);

/* ------------------------------------------------------------------ Inputs */
export const inputCls =
  'w-full h-9 rounded-xl bg-fg/[.04] border border-line px-3 text-sm text-fg placeholder:text-fg-3 outline-none transition focus:border-accent/60 focus:bg-fg/[.06] focus:ring-4 focus:ring-accent/10 disabled:opacity-60';
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(inputCls, className)} {...p} />);
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(inputCls, 'h-auto min-h-20 py-2 leading-relaxed', className)} {...p} />
));
export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(inputCls, 'appearance-none pr-8 bg-[url("data:image/svg+xml;utf8,<svg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%23888%27 stroke-width=%272.5%27><path d=%27m6 9 6 6 6-6%27/></svg>")] bg-no-repeat bg-[right_10px_center]', className)} {...p}>
      {children}
    </select>
  );
}
export function Label({ children, hint, required, className }: { children: ReactNode; hint?: ReactNode; required?: boolean; className?: string }) {
  return (
    <label className={cn('flex items-center gap-1.5 text-[12px] font-medium text-fg-2 mb-1.5', className)}>
      {children}
      {required && <span className="text-rose-400">*</span>}
      {hint && <span className="ml-auto font-normal text-fg-3">{hint}</span>}
    </label>
  );
}
export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-gradient-brand' : 'bg-fg/15')}
    >
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')} />
    </button>
  );
}

/* ------------------------------------------------------------------ Card */
export function Card({ className, children, spotlight, ...p }: HTMLMotionProps<'div'> & { spotlight?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <motion.div
      ref={ref}
      onMouseMove={
        spotlight
          ? (e) => {
              const r = ref.current!.getBoundingClientRect();
              ref.current!.style.setProperty('--mx', `${e.clientX - r.left}px`);
              ref.current!.style.setProperty('--my', `${e.clientY - r.top}px`);
            }
          : undefined
      }
      className={cn('glass rounded-2xl', spotlight && 'spotlight', className)}
      {...p}
    >
      {children as ReactNode}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ Badge */
export function Badge({ color, children, className, dot = true }: { color?: string; children: ReactNode; className?: string; dot?: boolean }) {
  const c = color ?? '#64748b';
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 h-6 text-[12px] font-medium whitespace-nowrap', className)}
      style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, color: `color-mix(in oklab, ${c} 75%, var(--fg))`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 28%, transparent)` }}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Avatar */
export function Avatar({ name, color, size = 28, ring }: { name?: string; color?: string; size?: number; ring?: boolean }) {
  return (
    <span
      title={name}
      className={cn('inline-grid place-items-center rounded-full font-semibold text-white shrink-0 select-none', ring && 'ring-2 ring-bg')}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${color ?? '#7c3aed'}, color-mix(in oklab, ${color ?? '#7c3aed'} 55%, #0ea5e9))` }}
    >
      {initials(name)}
    </span>
  );
}

/* ------------------------------------------------------------------ Spinner / Skeleton / Empty */
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('size-5 animate-spin text-accent', className)} />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton rounded-lg', className)} />;
export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="relative mb-5">
        <div className="absolute inset-0 blur-2xl bg-gradient-brand opacity-30 rounded-full" />
        <div className="relative size-14 rounded-2xl glass grid place-items-center text-accent">{icon}</div>
      </div>
      <h3 className="font-semibold text-fg">{title}</h3>
      {children && <p className="mt-1.5 text-sm text-fg-2 max-w-sm">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ AnimatedNumber */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 70, damping: 20 });
  const text = useTransform(spring, (n) => format(n));
  const [s, setS] = useState(format(0));
  useEffect(() => {
    mv.set(value);
  }, [value, mv]);
  useEffect(() => text.on('change', setS), [text]);
  return <span className="tabular-nums">{s}</span>;
}

/* ------------------------------------------------------------------ Dialog / Drawer */
export function Dialog({ open, onClose, title, children, footer, width = 520, icon }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; icon?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            initial={{ opacity: 0, scale: 0.94, y: 16, filter: 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, y: 8, filter: 'blur(4px)' }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="relative glass-strong rounded-3xl shadow-2xl w-full max-h-[88vh] flex flex-col"
            style={{ maxWidth: width }}
          >
            <div className="flex items-center gap-3 px-6 pt-5 pb-3">
              {icon && <div className="size-9 rounded-xl bg-gradient-brand grid place-items-center text-white">{icon}</div>}
              <h2 className="text-lg font-semibold flex-1">{title}</h2>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X className="size-4" />
              </Button>
            </div>
            <div className="px-6 pb-4 overflow-y-auto">{children}</div>
            {footer && <div className="px-6 py-4 border-t border-line flex justify-end gap-2">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, title, children, width = 520, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className="absolute right-0 top-0 h-full glass-strong flex flex-col shadow-2xl"
            style={{ width: `min(${width}px, 100vw)` }}
          >
            <div className="flex items-center px-6 h-16 border-b border-line">
              <h2 className="font-semibold flex-1 truncate">{title}</h2>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X className="size-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">{children}</div>
            {footer && <div className="px-6 py-4 border-t border-line flex justify-end gap-2">{footer}</div>}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ Tabs (animated pill) */
export function Tabs<T extends string>({ tabs, value, onChange, className, layoutId = 'tabs' }: { tabs: { key: T; label: ReactNode; icon?: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; className?: string; layoutId?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-1 p-1 rounded-2xl bg-fg/[.04] border border-line overflow-x-auto max-w-full', className)}>
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)} className={cn('relative h-8 px-3.5 rounded-xl text-[13px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap', value === t.key ? 'text-fg' : 'text-fg-3 hover:text-fg-2')}>
          {value === t.key && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-xl bg-panel-2 shadow-sm border border-line" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative flex items-center gap-1.5">
            {t.icon}
            {t.label}
            {t.count != null && <span className="text-[11px] px-1.5 rounded-full bg-fg/10 text-fg-2">{t.count}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Page header & stagger */
export function PageHeader({ title, subtitle, icon, color, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; color?: string; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-4 mb-6">
      {icon && (
        <div className="relative">
          <div className="absolute inset-0 blur-xl opacity-60 rounded-2xl" style={{ background: color ?? 'var(--accent)' }} />
          <div className="relative size-12 rounded-2xl grid place-items-center text-white" style={{ background: `linear-gradient(135deg, ${color ?? '#7c3aed'}, color-mix(in oklab, ${color ?? '#7c3aed'} 50%, #0ea5e9))` }}>
            {icon}
          </div>
        </div>
      )}
      <div className="flex-1 min-w-0">
        {eyebrow && <div className="text-[12px] uppercase tracking-widest text-fg-3 font-semibold mb-0.5">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight truncate">{title}</h1>
        {subtitle && <p className="text-sm text-fg-2 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </motion.div>
  );
}

export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } };
export const rise = { hidden: { opacity: 0, y: 14, filter: 'blur(4px)' }, show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { type: 'spring' as const, stiffness: 260, damping: 26 } } };

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex items-center h-5 min-w-5 px-1.5 rounded-md border border-line-2 bg-fg/[.04] text-[11px] font-mono text-fg-2">{children}</kbd>;
}

export function Section({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-5', className)}>
      {(title || actions) && (
        <div className="flex items-center mb-4 gap-2">
          <h3 className="font-semibold text-[15px] flex-1">{title}</h3>
          {actions}
        </div>
      )}
      {children}
    </Card>
  );
}
