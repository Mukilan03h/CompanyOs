import { AnimatePresence, motion, type HTMLMotionProps } from 'motion/react';
import { Loader2, X } from 'lucide-react';
import { forwardRef, useEffect, type ReactNode } from 'react';
import { cn, initials } from '@/lib/format';

/* Motion: short, functional transitions only. */
export const ease = [0.2, 0, 0, 1] as const;
const fast = { duration: 0.14, ease };

/* ------------------------------------------------------------------ Button */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'outline';
const VARIANTS: Record<BtnVariant, string> = {
  primary: 'bg-accent text-white hover:brightness-[1.08] active:brightness-95 border border-black/5',
  secondary: 'bg-panel text-fg border border-line-2 elev-sm hover:bg-hover',
  outline: 'bg-transparent text-fg border border-line-2 hover:bg-hover',
  ghost: 'text-fg-2 hover:text-fg hover:bg-hover',
  danger: 'bg-panel text-rose-600 dark:text-rose-400 border border-line-2 elev-sm hover:bg-rose-50 dark:hover:bg-rose-500/10',
  success: 'bg-panel text-fg border border-line-2 elev-sm hover:bg-hover',
};
export const Button = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg' | 'icon'; loading?: boolean; icon?: ReactNode }>(
  ({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...p }, ref) => (
    <motion.button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-1 focus-visible:ring-offset-bg [&_svg]:size-3.5 [&_svg]:shrink-0',
        size === 'sm' && 'h-7 px-2.5 text-[12.5px]',
        size === 'md' && 'h-8 px-3 text-[13px]',
        size === 'lg' && 'h-9 px-4 text-[13.5px]',
        size === 'icon' && 'h-8 w-8',
        VARIANTS[variant],
        className,
      )}
      {...p}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {children as ReactNode}
    </motion.button>
  ),
);

/* ------------------------------------------------------------------ Inputs */
export const inputCls =
  'w-full h-8 rounded-md bg-panel border border-line-2 px-2.5 text-[13px] text-fg placeholder:text-fg-3 outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-[3px] focus:ring-accent/15 disabled:bg-bg-2 disabled:text-fg-2';
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(inputCls, className)} {...p} />);
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(inputCls, 'h-auto min-h-16 py-1.5 leading-relaxed', className)} {...p} />
));
export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(inputCls, 'appearance-none pr-7 bg-[url("data:image/svg+xml;utf8,<svg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%23888%27 stroke-width=%272%27><path d=%27m6 9 6 6 6-6%27/></svg>")] bg-no-repeat bg-[right_8px_center]', className)} {...p}>
      {children}
    </select>
  );
}
export function Label({ children, hint, required, className }: { children: ReactNode; hint?: ReactNode; required?: boolean; className?: string }) {
  return (
    <label className={cn('flex items-center gap-1 text-[12px] font-medium text-fg-2 mb-1', className)}>
      {children}
      {required && <span className="text-rose-500">*</span>}
      {hint && <span className="ml-auto font-normal text-[11px] text-fg-3">{hint}</span>}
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
      className={cn('relative h-[18px] w-8 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-accent' : 'bg-line-2')}
    >
      <span className={cn('absolute top-[2px] size-[14px] rounded-full bg-white shadow-sm transition-[left]', checked ? 'left-[16px]' : 'left-[2px]')} />
    </button>
  );
}

/* ------------------------------------------------------------------ Card */
export function Card({ className, children, spotlight: _s, ...p }: HTMLMotionProps<'div'> & { spotlight?: boolean }) {
  return (
    <motion.div className={cn('bg-panel border border-line rounded-lg elev-sm', className)} {...p}>
      {children as ReactNode}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ Badge */
export function Badge({ color, children, className, dot = true }: { color?: string; children: ReactNode; className?: string; dot?: boolean }) {
  const c = color ?? '#71717a';
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded px-1.5 h-5 text-[11.5px] font-medium whitespace-nowrap border border-line bg-bg-2 text-fg-2', className)}>
      {dot && <span className="size-1.5 rounded-full shrink-0" style={{ background: c }} />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Avatar */
export function Avatar({ name, color, size = 24, ring }: { name?: string; color?: string; size?: number; ring?: boolean }) {
  return (
    <span
      title={name}
      className={cn('inline-grid place-items-center rounded-full font-medium text-white shrink-0 select-none', ring && 'ring-2 ring-panel')}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.4), background: color ?? '#71717a' }}
    >
      {initials(name)}
    </span>
  );
}

/* ------------------------------------------------------------------ Spinner / Skeleton / Empty */
export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('size-4 animate-spin text-fg-3', className)} />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton rounded-md', className)} />;
export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      {icon && <div className="mb-3 text-fg-3 [&_svg]:size-6">{icon}</div>}
      <h3 className="font-medium text-[13.5px] text-fg">{title}</h3>
      {children && <p className="mt-1 text-[13px] text-fg-2 max-w-sm">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* Numbers render statically: no count-up animation. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  return <span className="tabular-nums">{format(value)}</span>;
}

/* ------------------------------------------------------------------ Dialog / Drawer */
export function Dialog({ open, onClose, title, children, footer, width = 520, icon: _icon }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; icon?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fast}>
          <div className="absolute inset-0 bg-black/30 dark:bg-black/60" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.985 }}
            transition={fast}
            className="relative bg-panel border border-line rounded-lg elev-lg w-full max-h-[88vh] flex flex-col"
            style={{ maxWidth: width }}
          >
            <div className="flex items-center gap-3 pl-5 pr-3 h-12 border-b border-line shrink-0">
              <h2 className="text-[14px] font-semibold flex-1 truncate">{title}</h2>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X />
              </Button>
            </div>
            <div className="p-5 overflow-y-auto">{children}</div>
            {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2 bg-bg rounded-b-lg">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, title, children, width = 520, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fast}>
          <div className="absolute inset-0 bg-black/25 dark:bg-black/55" onClick={onClose} />
          <motion.aside
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.18, ease }}
            className="absolute right-0 top-0 h-full bg-panel border-l border-line flex flex-col elev-lg"
            style={{ width: `min(${width}px, 100vw)` }}
          >
            <div className="flex items-center pl-5 pr-3 h-12 border-b border-line shrink-0">
              <h2 className="text-[14px] font-semibold flex-1 truncate">{title}</h2>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
            {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2 bg-bg">{footer}</div>}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ Tabs: underline style */
export function Tabs<T extends string>({ tabs, value, onChange, className, layoutId = 'tabs' }: { tabs: { key: T; label: ReactNode; icon?: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; className?: string; layoutId?: string }) {
  return (
    <div className={cn('flex items-center gap-4 border-b border-line overflow-x-auto max-w-full', className)}>
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)} className={cn('relative h-9 text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors [&_svg]:size-3.5', value === t.key ? 'text-fg' : 'text-fg-3 hover:text-fg-2')}>
          {t.icon}
          {t.label}
          {t.count != null && <span className="text-[11px] text-fg-3 tabular-nums">{t.count}</span>}
          {value === t.key && <motion.span layoutId={layoutId} className="absolute left-0 right-0 -bottom-px h-[2px] bg-fg" transition={{ duration: 0.18, ease }} />}
        </button>
      ))}
    </div>
  );
}

/* Segmented control for view switches */
export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: ReactNode; icon?: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex items-center p-0.5 rounded-md bg-bg-2 border border-line">
      {options.map((o) => (
        <button key={o.key} onClick={() => onChange(o.key)} className={cn('h-6 px-2 rounded text-[12px] font-medium flex items-center gap-1.5 [&_svg]:size-3.5 transition-colors', value === o.key ? 'bg-panel text-fg elev-sm' : 'text-fg-3 hover:text-fg-2')}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Page header */
export function PageHeader({ title, subtitle, icon: _icon, color: _color, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; color?: string; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-4 mb-5">
      <div className="flex-1 min-w-0">
        {eyebrow && <div className="text-[12px] text-fg-3 mb-0.5">{eyebrow}</div>}
        <h1 className="text-[20px] font-semibold tracking-[-0.01em] truncate">{title}</h1>
        {subtitle && <p className="text-[13px] text-fg-2 mt-0.5 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}

/* Kept for compatibility: a plain fade, no stagger theatrics. */
export const stagger = { hidden: {}, show: {} };
export const rise = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.15 } } };

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex items-center h-[18px] min-w-[18px] px-1 rounded border border-line-2 bg-panel text-[10.5px] font-sans text-fg-3">{children}</kbd>;
}

export function Section({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-4', className)}>
      {(title || actions) && (
        <div className="flex items-center mb-3 gap-2">
          <h3 className="font-semibold text-[13px] flex-1">{title}</h3>
          {actions}
        </div>
      )}
      {children}
    </Card>
  );
}
