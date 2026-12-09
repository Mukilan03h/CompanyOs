import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Lock, Search, Star, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { test as exprTest, toMajor, type FieldDef, type LayoutSection, type StateDef } from '@scos/kernel';
import { get } from '@/lib/api';
import { cn, fmtDate, fmtMoney, fmtNum, isMoneyVal } from '@/lib/format';
import { useUsers, type Def } from '@/lib/meta';
import { Avatar, Badge, inputCls, Label, Switch, Textarea } from './ui';

export type Refs = Record<string, { name: string; object?: string; number?: string | null; color?: string; status?: string | null }>;

/* ================================================================== display */
export function FieldValue({ f, v, refs, compact }: { f?: FieldDef & { restricted?: boolean }; v: unknown; refs?: Refs; compact?: boolean }) {
  if (f?.restricted) return <span className="inline-flex items-center gap-1 text-fg-3 text-xs"><Lock className="size-3" /> Restricted</span>;
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return <span className="text-fg-3">—</span>;
  const t = f?.type === 'formula' ? f.formulaType ?? 'number' : f?.type;
  if (isMoneyVal(v)) return <span className="tabular-nums font-medium">{fmtMoney(v, compact)}</span>;
  if (f?.options && (t === 'select' || t === 'text' || f.type === 'formula')) {
    const o = f.options.find((x) => x.value === v);
    return <Badge color={o?.color ?? '#64748b'}>{o?.label ?? String(v)}</Badge>;
  }
  switch (t) {
    case 'boolean':
      return v ? <span className="inline-flex items-center gap-1 text-emerald-400"><Check className="size-4" /> Yes</span> : <span className="text-fg-3">No</span>;
    case 'percent':
      return <PercentBar value={Number(v)} compact={compact} />;
    case 'date':
      return <span className="tabular-nums">{fmtDate(v)}</span>;
    case 'datetime':
      return <span className="tabular-nums">{fmtDate(v, { dateStyle: 'medium', timeStyle: 'short' } as Intl.DateTimeFormatOptions)}</span>;
    case 'multiselect':
      return (
        <span className="flex flex-wrap gap-1">
          {(v as string[]).map((x) => {
            const o = f?.options?.find((y) => y.value === x);
            return <Badge key={x} color={o?.color ?? '#6366f1'} dot={false}>{o?.label ?? x}</Badge>;
          })}
        </span>
      );
    case 'tags':
      return (
        <span className="flex flex-wrap gap-1">
          {(v as string[]).slice(0, compact ? 3 : 99).map((x) => (
            <span key={x} className="px-2 h-6 inline-flex items-center rounded-lg bg-fg/[.06] border border-line text-[12px]">{x}</span>
          ))}
          {compact && (v as string[]).length > 3 && <span className="text-fg-3 text-xs">+{(v as string[]).length - 3}</span>}
        </span>
      );
    case 'lookup': {
      const r = refs?.[String(v)];
      return r ? (
        <Link to={`/o/${r.object}/${v}`} onClick={(e) => e.stopPropagation()} className="text-accent hover:underline underline-offset-2 truncate">
          {r.name}
        </Link>
      ) : (
        <span className="text-fg-3 font-mono text-xs">{String(v).slice(0, 8)}…</span>
      );
    }
    case 'user': {
      const r = refs?.[String(v)];
      return (
        <span className="inline-flex items-center gap-2 min-w-0">
          <Avatar name={r?.name} color={r?.color} size={22} />
          <span className="truncate">{r?.name ?? '…'}</span>
        </span>
      );
    }
    case 'url':
      return (
        <a href={String(v)} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline truncate block">
          {String(v).replace(/^https?:\/\//, '')}
        </a>
      );
    case 'email':
      return <a href={`mailto:${v}`} className="text-accent hover:underline">{String(v)}</a>;
    case 'rating':
      return (
        <span className="inline-flex">
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} className={cn('size-4', i <= Number(v) ? 'fill-amber-400 text-amber-400' : 'text-fg-3')} />
          ))}
        </span>
      );
    case 'color':
      return <span className="inline-flex items-center gap-2"><span className="size-4 rounded-md border border-line" style={{ background: String(v) }} />{String(v)}</span>;
    case 'integer':
    case 'decimal':
    case 'number':
    case 'rollup':
    case 'duration':
      return <span className="tabular-nums">{fmtNum(v)}</span>;
    case 'json':
    case 'address':
      return <code className="text-xs font-mono text-fg-2">{JSON.stringify(v)}</code>;
    case 'long_text':
    case 'rich_text':
      return <span className="whitespace-pre-wrap leading-relaxed">{String(v)}</span>;
    default:
      return <span className="truncate">{String(v)}</span>;
  }
}

export function PercentBar({ value, compact }: { value: number; compact?: boolean }) {
  const v = Math.max(-100, Math.min(200, value));
  const color = v < 0 ? '#ef4444' : v < 25 ? '#f59e0b' : v < 60 ? '#3b82f6' : '#10b981';
  return (
    <span className="inline-flex items-center gap-2 min-w-[90px]">
      <span className="tabular-nums font-medium w-12 text-right">{fmtNum(value, 1)}%</span>
      {!compact && (
        <span className="h-1.5 flex-1 rounded-full bg-fg/10 overflow-hidden min-w-12">
          <motion.span className="block h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, v))}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
        </span>
      )}
    </span>
  );
}

export function StatusBadge({ states, status }: { states?: StateDef[]; status?: string | null }) {
  if (!status) return null;
  const s = states?.find((x) => x.key === status);
  return (
    <Badge color={s?.color ?? '#64748b'}>
      {s?.label ?? status}
      {s?.locked && <Lock className="size-3 opacity-70" />}
    </Badge>
  );
}

/* ================================================================== inputs */
function toInput(f: FieldDef, v: unknown): string {
  if (v == null) return '';
  if (isMoneyVal(v)) return String(toMajor(v.amount_minor, v.currency));
  if (typeof v === 'object' && 'amount' in (v as object)) return String((v as { amount: unknown }).amount ?? '');
  return String(v);
}

export function FieldInput({ f, value, onChange, refs, disabled, error }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; refs?: Refs; disabled?: boolean; error?: string }) {
  const cls = cn(inputCls, error && 'border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/10');
  switch (f.type) {
    case 'long_text':
    case 'rich_text':
    case 'json':
      return <Textarea className={cn(error && 'border-rose-500/70', f.type === 'json' && 'font-mono text-xs')} value={typeof value === 'object' && value ? JSON.stringify(value, null, 2) : ((value as string) ?? '')} onChange={(e) => onChange(e.target.value)} disabled={disabled} placeholder={f.placeholder} rows={4} />;
    case 'boolean':
      return (
        <div className="h-9 flex items-center">
          <Switch checked={!!value} onChange={onChange} disabled={disabled} />
        </div>
      );
    case 'select': {
      return (
        <div className="relative">
          <select className={cn(cls, 'appearance-none pr-8')} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)} disabled={disabled}>
            <option value="">—</option>
            {f.options?.filter((o) => !o.inactive || o.value === value).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown className="size-4 absolute right-2.5 top-2.5 text-fg-3 pointer-events-none" />
        </div>
      );
    }
    case 'multiselect': {
      const arr = (value as string[]) ?? [];
      return (
        <div className={cn('flex flex-wrap gap-1.5 min-h-9 items-center', disabled && 'opacity-60')}>
          {f.options?.map((o) => {
            const on = arr.includes(o.value);
            return (
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                key={o.value}
                disabled={disabled}
                onClick={() => onChange(on ? arr.filter((x) => x !== o.value) : [...arr, o.value])}
                className={cn('h-7 px-2.5 rounded-lg text-[12px] border transition', on ? 'border-transparent text-white' : 'border-line text-fg-2 hover:border-line-2')}
                style={on ? { background: o.color ?? '#7c3aed' } : undefined}
              >
                {o.label}
              </motion.button>
            );
          })}
        </div>
      );
    }
    case 'tags':
      return <TagsInput value={(value as string[]) ?? []} onChange={onChange} disabled={disabled} />;
    case 'money': {
      const m = value as { amount_minor: number; currency: string } | null;
      return (
        <div className="flex">
          <span className="h-9 px-2.5 grid place-items-center rounded-l-xl border border-r-0 border-line bg-fg/[.06] text-xs text-fg-2 font-medium">{m?.currency ?? f.currency ?? 'INR'}</span>
          <input
            type="number"
            step="0.01"
            className={cn(cls, 'rounded-l-none tabular-nums')}
            value={toInput(f, value)}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value === '' ? null : { amount: e.target.value, currency: m?.currency ?? f.currency })}
          />
        </div>
      );
    }
    case 'integer':
    case 'decimal':
    case 'percent':
    case 'duration':
      return (
        <div className="relative">
          <input type="number" step={f.type === 'integer' ? 1 : 'any'} className={cn(cls, 'tabular-nums', f.type === 'percent' && 'pr-8')} value={toInput(f, value)} min={f.min} max={f.max} disabled={disabled} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
          {f.type === 'percent' && <span className="absolute right-3 top-2 text-sm text-fg-3">%</span>}
        </div>
      );
    case 'rating':
      return (
        <div className="flex h-9 items-center gap-0.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <button type="button" key={i} disabled={disabled} onClick={() => onChange(i)}>
              <Star className={cn('size-5 transition', i <= Number(value ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-fg-3 hover:text-amber-300')} />
            </button>
          ))}
        </div>
      );
    case 'date':
      return <input type="date" className={cls} value={(value as string) ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} />;
    case 'datetime':
      return <input type="datetime-local" className={cls} value={value ? String(value).slice(0, 16) : ''} disabled={disabled} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    case 'color':
      return (
        <div className="flex gap-2">
          <input type="color" className="h-9 w-12 rounded-lg bg-transparent" value={(value as string) || '#7c3aed'} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
          <input className={cls} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
        </div>
      );
    case 'lookup':
      return <LookupInput object={f.lookupObject!} value={value as string | null} onChange={onChange} refs={refs} disabled={disabled} error={!!error} />;
    case 'user':
      return <UserInput value={value as string | null} onChange={onChange} disabled={disabled} error={!!error} />;
    case 'formula':
    case 'rollup':
    case 'autonumber':
      return <div className="h-9 flex items-center text-sm text-fg-2"><FieldValue f={f} v={value} refs={refs} /></div>;
    default:
      return <input type={f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : f.type === 'phone' ? 'tel' : 'text'} className={cls} value={(value as string) ?? ''} placeholder={f.placeholder} disabled={disabled} maxLength={f.maxLength} onChange={(e) => onChange(e.target.value)} />;
  }
}

function TagsInput({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const [t, setT] = useState('');
  return (
    <div className={cn(inputCls, 'h-auto min-h-9 flex flex-wrap items-center gap-1.5 py-1.5')}>
      <AnimatePresence>
        {value.map((x) => (
          <motion.span layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} key={x} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-lg bg-accent/15 text-[12px]">
            {x}
            <button type="button" onClick={() => onChange(value.filter((y) => y !== x))} disabled={disabled}>
              <X className="size-3" />
            </button>
          </motion.span>
        ))}
      </AnimatePresence>
      <input
        className="flex-1 min-w-20 bg-transparent outline-none text-sm"
        value={t}
        disabled={disabled}
        placeholder={value.length ? '' : 'Type and press Enter'}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ',') && t.trim()) {
            e.preventDefault();
            if (!value.includes(t.trim())) onChange([...value, t.trim()]);
            setT('');
          } else if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1));
        }}
      />
    </div>
  );
}

function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fn();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, fn]);
}

export function LookupInput({ object, value, onChange, refs, disabled, error }: { object: string; value: string | null; onChange: (v: string | null) => void; refs?: Refs; disabled?: boolean; error?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [label, setLabel] = useState<string | undefined>(value ? refs?.[value]?.name : undefined);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  useEffect(() => setLabel(value ? refs?.[value]?.name ?? label : undefined), [value, refs]); // eslint-disable-line
  const { data = [], isFetching } = useQuery<{ id: string; name: string; number?: string }[]>({ queryKey: ['lookup', object, q], queryFn: () => get(`/objects/${object}/lookup?q=${encodeURIComponent(q)}`), enabled: open });
  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={cn(inputCls, 'text-left flex items-center gap-2', error && 'border-rose-500/70')}>
        <span className={cn('flex-1 truncate', !value && 'text-fg-3')}>{value ? label ?? 'Selected' : `Select ${object.replace(/_/g, ' ')}…`}</span>
        {value && !disabled && (
          <X
            className="size-3.5 text-fg-3 hover:text-fg"
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
          />
        )}
        <ChevronDown className="size-4 text-fg-3" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }} className="absolute z-30 mt-1.5 w-full glass-strong rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-3 border-b border-line">
              <Search className="size-4 text-fg-3" />
              <input autoFocus className="h-10 bg-transparent outline-none text-sm flex-1" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="max-h-64 overflow-y-auto p-1">
              {isFetching && !data.length && <div className="p-3 text-sm text-fg-3">Searching…</div>}
              {!isFetching && !data.length && <div className="p-3 text-sm text-fg-3">No matches</div>}
              {data.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-fg/[.06] flex items-center gap-2"
                  onClick={() => {
                    onChange(r.id);
                    setLabel(r.name);
                    setOpen(false);
                  }}
                >
                  <span className="flex-1 truncate">{r.name}</span>
                  {r.number && <span className="text-[11px] text-fg-3 font-mono">{r.number}</span>}
                  {r.id === value && <Check className="size-4 text-accent" />}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function UserInput({ value, onChange, disabled, error }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean; error?: boolean }) {
  const { data: users = [] } = useUsers();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  const sel = users.find((u) => u.id === value);
  const list = users.filter((u) => u.kind === 'user' && u.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className={cn(inputCls, 'text-left flex items-center gap-2', error && 'border-rose-500/70')}>
        {sel ? <Avatar name={sel.name} color={sel.avatar_color} size={20} /> : null}
        <span className={cn('flex-1 truncate', !sel && 'text-fg-3')}>{sel?.name ?? 'Select person…'}</span>
        <ChevronDown className="size-4 text-fg-3" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute z-30 mt-1.5 w-full glass-strong rounded-xl shadow-2xl overflow-hidden">
            <input autoFocus className="h-10 w-full px-3 bg-transparent outline-none text-sm border-b border-line" placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="max-h-64 overflow-y-auto p-1">
              {value && (
                <button type="button" className="w-full text-left px-3 py-2 rounded-lg text-sm text-fg-3 hover:bg-fg/[.06]" onClick={() => (onChange(null), setOpen(false))}>
                  Clear
                </button>
              )}
              {list.map((u) => (
                <button type="button" key={u.id} className="w-full text-left px-3 py-1.5 rounded-lg text-sm hover:bg-fg/[.06] flex items-center gap-2" onClick={() => (onChange(u.id), setOpen(false))}>
                  <Avatar name={u.name} color={u.avatar_color} size={24} />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{u.name}</span>
                    <span className="block text-[11px] text-fg-3 truncate">{u.title}</span>
                  </span>
                  {u.id === value && <Check className="size-4 text-accent" />}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ================================================================== RecordForm */
export function useFormCtx(values: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return useMemo(() => ({ ...values, ...extra }), [values, extra]);
}

/**
 * Renders any object's layout from metadata. Visibility / required / read-only conditions
 * are evaluated client-side with the same kernel expression engine the API enforces.
 */
export function RecordForm({
  def,
  values,
  onChange,
  errors = {},
  refs,
  status,
  mode,
  sections,
  me,
}: {
  def: Def;
  values: Record<string, unknown>;
  onChange: (key: string, v: unknown) => void;
  errors?: Record<string, string>;
  refs?: Refs;
  status?: string | null;
  mode: 'create' | 'edit';
  sections?: LayoutSection[];
  me?: { id: string; roles: string[] };
}) {
  const ctx = { ...values, status, $user: me };
  const layout = sections ?? def.layout.sections;
  const placed = new Set(layout.flatMap((s) => s.fields));
  const extraFields = def.fields.filter((f) => !placed.has(f.key) && f.required);
  const all = extraFields.length ? [...layout, { id: '_extra', title: 'Other required fields', fields: extraFields.map((f) => f.key), columns: 2 as const }] : layout;
  return (
    <div className="space-y-6">
      {all.map((s) => {
        if (s.visibleWhen && !exprTest(s.visibleWhen, ctx, true, true)) return null;
        const fields = s.fields
          .map((k) => def.fields.find((f) => f.key === k))
          .filter((f): f is NonNullable<typeof f> => !!f)
          .filter((f) => !(mode === 'create' && ['formula', 'rollup', 'autonumber'].includes(f.type)))
          .filter((f) => !(mode === 'create' && f.readOnly))
          .filter((f) => !f.restricted)
          .filter((f) => exprTest(f.visibleWhen, ctx, true, true));
        if (!fields.length) return null;
        return (
          <motion.fieldset layout key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <legend className="text-[11px] uppercase tracking-widest font-semibold text-fg-3 mb-3">{s.title}</legend>
            <div className={cn('grid gap-x-4 gap-y-4', s.columns === 1 ? 'grid-cols-1' : s.columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}>
              <AnimatePresence initial={false}>
                {fields.map((f) => {
                  const req = f.required || exprTest(f.requiredWhen, ctx, false, false);
                  const ro = f.readOnly || exprTest(f.readOnlyWhen, ctx, false, false) || ['formula', 'rollup', 'autonumber'].includes(f.type);
                  const wide = ['long_text', 'rich_text', 'json', 'multiselect'].includes(f.type);
                  return (
                    <motion.div layout key={f.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className={cn(wide && s.columns !== 1 && 'sm:col-span-full')}>
                      <Label required={req} hint={f.sensitivity ? <span className="inline-flex items-center gap-1"><Lock className="size-3" />{f.sensitivity}</span> : undefined}>
                        {f.label}
                      </Label>
                      <FieldInput f={f} value={values[f.key]} onChange={(v) => onChange(f.key, v)} refs={refs} disabled={ro && !(mode === 'create' && !f.readOnly && !['formula', 'rollup'].includes(f.type))} error={errors[f.key]} />
                      <AnimatePresence>
                        {errors[f.key] ? (
                          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-[12px] text-rose-400 mt-1">
                            {errors[f.key]}
                          </motion.p>
                        ) : f.helpText ? (
                          <p className="text-[11px] text-fg-3 mt-1">{f.helpText}</p>
                        ) : null}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </motion.fieldset>
        );
      })}
    </div>
  );
}

/** Serialize form values for the API (money inputs as {amount, currency}). */
export function toPayload(def: Def, values: Record<string, unknown>, initial?: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of def.fields) {
    if (['formula', 'rollup', 'autonumber'].includes(f.type) || f.restricted) continue;
    if (!(f.key in values)) continue;
    const v = values[f.key];
    if (initial && JSON.stringify(initial[f.key] ?? null) === JSON.stringify(v ?? null)) continue;
    out[f.key] = v === '' ? null : v;
  }
  return out;
}
