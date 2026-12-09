import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, Reorder } from 'motion/react';
import { GripVertical, Lock, Plus, Search, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { slugify, type FieldDef, type FieldType, type ObjectDef, type SelectOption } from '@scos/kernel';
import { get } from '@/lib/api';
import { cn } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { useDefs } from '@/lib/meta';
import { Badge, Button, Card, Dialog, Input, Label, Select, Switch } from '@/components/ui';
import { ExprInput } from '../ExprInput';
import type { Setter } from '../Designer';

interface FieldTypeInfo {
  type: FieldType;
  label: string;
  icon: string;
  group: string;
  description: string;
}
const SENS = ['', 'compensation', 'bank', 'tax_id', 'personal', 'health', 'legal_privileged', 'financial'];
const OPT_COLORS = ['#64748b', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#f59e0b', '#22c55e', '#14b8a6', '#06b6d4'];

export function useFieldTypes() {
  return useQuery<FieldTypeInfo[]>({ queryKey: ['field-types'], queryFn: () => get('/meta/field-types'), staleTime: Infinity }).data ?? [];
}

export function FieldsEditor({ def, set, published }: { def: ObjectDef; set: Setter; published: ObjectDef }) {
  const types = useFieldTypes();
  const [sel, setSel] = useState<string | null>(def.fields[0]?.key ?? null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const field = def.fields.find((f) => f.key === sel);
  const isPublished = (k: string) => published.fields.some((f) => f.key === k);
  const typeInfo = (t: string) => types.find((x) => x.type === t);

  const update = (patch: Partial<FieldDef>) => set((d) => ({ ...d, fields: d.fields.map((f) => (f.key === sel ? clean({ ...f, ...patch }) : f)) }));
  const remove = async (f: FieldDef) => {
    const refs = await get<{ object: string; kind: string; where: string }[]>(`/meta/objects/${def.apiName}/references?field=${f.key}`);
    const local = refs.filter((r) => r.object !== def.apiName || r.kind !== 'layout');
    if (local.length) return toast.error(`"${f.label}" is still used`, { description: local.map((r) => `${r.object}: ${r.where}`).join('\n') });
    if (!confirm(`Remove field "${f.label}"? Publishing is blocked if records hold data in it.`)) return;
    set((d) => ({
      ...d,
      fields: d.fields.filter((x) => x.key !== f.key),
      layout: { sections: d.layout.sections.map((s) => ({ ...s, fields: s.fields.filter((k) => k !== f.key) })) },
      listColumns: d.listColumns?.filter((k) => k !== f.key),
    }));
    setSel(null);
  };
  const add = (t: FieldTypeInfo) => {
    let key = slugify(t.label);
    let i = 2;
    while (def.fields.some((f) => f.key === key)) key = `${slugify(t.label)}_${i++}`;
    const f: FieldDef = { key, label: t.type === 'formula' ? 'New formula' : t.label, type: t.type };
    if (t.type === 'select' || t.type === 'multiselect') f.options = [{ value: 'option_1', label: 'Option 1', color: OPT_COLORS[1] }];
    if (t.type === 'formula') { f.formula = ''; f.formulaType = 'number'; }
    if (t.type === 'money') f.currency = 'INR';
    if (t.type === 'rollup') f.rollup = { object: '', via: '', aggregate: 'count' };
    set((d) => ({ ...d, fields: [...d.fields, f], layout: { sections: d.layout.sections.length ? d.layout.sections.map((s, idx) => (idx === 0 ? { ...s, fields: [...s.fields, key] } : s)) : [{ id: 'main', title: 'Details', columns: 2, fields: [key] }] } }));
    setSel(key);
    setAdding(false);
  };
  const shown = def.fields.filter((f) => !q || f.label.toLowerCase().includes(q.toLowerCase()) || f.key.includes(q));

  return (
    <div className="grid lg:grid-cols-[360px_1fr] gap-5">
      <Card className="p-3 h-fit">
        <div className="flex gap-2 p-1 mb-2">
          <div className="relative flex-1"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-fg-3" /><Input className="pl-8 h-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter fields" /></div>
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>Field</Button>
        </div>
        <Reorder.Group axis="y" values={shown} onReorder={(fs) => !q && set((d) => ({ ...d, fields: fs }))} className="space-y-0.5 max-h-[64vh] overflow-y-auto">
          {shown.map((f) => (
            <Reorder.Item key={f.key} value={f} className={cn('flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer group', sel === f.key ? 'bg-accent/12 ring-1 ring-accent/30' : 'hover:bg-fg/[.04]')} onClick={() => setSel(f.key)}>
              <GripVertical className="size-3.5 text-fg-3 opacity-0 group-hover:opacity-100 cursor-grab" />
              <span className="size-7 rounded-lg grid place-items-center bg-fg/[.05] text-fg-2"><Icon name={typeInfo(f.type)?.icon} className="size-3.5" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-sm truncate flex items-center gap-1">{f.label}{f.required && <span className="text-rose-400">*</span>}</div>
                <div className="text-[10px] font-mono text-fg-3 truncate">{f.key} · {f.type}</div>
              </div>
              {f.sensitivity && <Lock className="size-3 text-amber-400" />}
              {!isPublished(f.key) && <Badge color="#22c55e" dot={false}>new</Badge>}
            </Reorder.Item>
          ))}
        </Reorder.Group>
      </Card>

      <AnimatePresence mode="wait">
        {field ? (
          <motion.div key={field.key} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <FieldForm def={def} f={field} update={update} keyLocked={isPublished(field.key)} onRemove={() => remove(field)} onRename={(k) => {
              set((d) => ({ ...d, fields: d.fields.map((x) => (x.key === field.key ? { ...x, key: k } : x)), layout: { sections: d.layout.sections.map((s) => ({ ...s, fields: s.fields.map((x) => (x === field.key ? k : x)) })) } }));
              setSel(k);
            }} />
          </motion.div>
        ) : (
          <Card className="p-10 text-center text-fg-3">Select a field, or add one.</Card>
        )}
      </AnimatePresence>

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a field" width={760}>
        {['Basic', 'Number', 'Date', 'Choice', 'Contact', 'Relation', 'Computed', 'Advanced'].map((g) => {
          const ts = types.filter((t) => t.group === g);
          if (!ts.length) return null;
          return (
            <div key={g} className="mb-4">
              <div className="text-[11px] uppercase tracking-widest text-fg-3 font-semibold mb-2">{g}</div>
              <div className="grid grid-cols-3 gap-2">
                {ts.map((t, i) => (
                  <motion.button key={t.type} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.02 } }} whileHover={{ y: -2 }} onClick={() => add(t)} className="flex items-start gap-3 p-3 rounded-xl border border-line hover:border-accent/50 hover:bg-accent/5 text-left">
                    <span className="size-8 rounded-lg grid place-items-center bg-accent/12 text-accent shrink-0"><Icon name={t.icon} className="size-4" /></span>
                    <span><span className="text-sm font-medium block">{t.label}</span><span className="text-[11px] text-fg-3">{t.description}</span></span>
                  </motion.button>
                ))}
              </div>
            </div>
          );
        })}
      </Dialog>
    </div>
  );
}

function clean(f: FieldDef): FieldDef {
  const out = { ...f } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === '' || out[k] === undefined) delete out[k];
  return out as unknown as FieldDef;
}

function FieldForm({ def, f, update, keyLocked, onRemove, onRename }: { def: ObjectDef; f: FieldDef; update: (p: Partial<FieldDef>) => void; keyLocked: boolean; onRemove: () => void; onRename: (k: string) => void }) {
  const { data: defs = [] } = useDefs();
  const [key, setKey] = useState(f.key);
  const children = defs.filter((d) => d.fields.some((x) => x.type === 'lookup' && x.lookupObject === def.apiName));
  const rollChild = defs.find((d) => d.apiName === f.rollup?.object);
  return (
    <Card className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <h3 className="font-semibold text-lg flex-1">{f.label}</h3>
        <Badge color="#8b5cf6" dot={false}>{f.type}</Badge>
        {!f.system && <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={onRemove}>Remove</Button>}
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><Label required>Label</Label><Input value={f.label} onChange={(e) => update({ label: e.target.value })} /></div>
        <div>
          <Label hint={keyLocked ? <span className="inline-flex items-center gap-1"><Lock className="size-3" />immutable once published</span> : 'api key'}>Key</Label>
          <Input className="font-mono" disabled={keyLocked} value={key} onChange={(e) => setKey(slugify(e.target.value))} onBlur={() => key !== f.key && key && !def.fields.some((x) => x.key === key) && onRename(key)} />
        </div>
        <div className="sm:col-span-2"><Label>Help text</Label><Input value={f.helpText ?? ''} onChange={(e) => update({ helpText: e.target.value })} /></div>
      </div>

      {(f.type === 'select' || f.type === 'multiselect') && <OptionsEditor def={def} f={f} update={update} />}

      {f.type === 'lookup' && (
        <div><Label required>Points to</Label><Select value={f.lookupObject ?? ''} onChange={(e) => update({ lookupObject: e.target.value })}><option value="">Choose object…</option>{defs.map((d) => <option key={d.apiName} value={d.apiName}>{d.label}</option>)}</Select></div>
      )}

      {f.type === 'formula' && (
        <div className="grid sm:grid-cols-[1fr_180px] gap-4">
          <div><Label required hint="recomputed on every save">Formula</Label><ExprInput multiline object={def.apiName} value={f.formula ?? ''} onChange={(v) => update({ formula: v })} placeholder="amount * probability / 100" /></div>
          <div><Label>Result type</Label><Select value={f.formulaType ?? 'number'} onChange={(e) => update({ formulaType: e.target.value as FieldDef['formulaType'] })}>{['number', 'money', 'percent', 'text', 'boolean', 'date'].map((t) => <option key={t}>{t}</option>)}</Select></div>
        </div>
      )}

      {f.type === 'rollup' && (
        <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-fg/[.03] border border-line">
          <div><Label required>Child object</Label><Select value={f.rollup?.object ?? ''} onChange={(e) => { const c = defs.find((d) => d.apiName === e.target.value); update({ rollup: { ...f.rollup!, object: e.target.value, via: c?.fields.find((x) => x.type === 'lookup' && x.lookupObject === def.apiName)?.key ?? '' } }); }}><option value="">Choose…</option>{children.map((d) => <option key={d.apiName} value={d.apiName}>{d.pluralLabel}</option>)}</Select></div>
          <div><Label required>Via lookup</Label><Select value={f.rollup?.via ?? ''} onChange={(e) => update({ rollup: { ...f.rollup!, via: e.target.value } })}><option value="">—</option>{rollChild?.fields.filter((x) => x.type === 'lookup' && x.lookupObject === def.apiName).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></div>
          <div><Label>Aggregate</Label><Select value={f.rollup?.aggregate ?? 'count'} onChange={(e) => update({ rollup: { ...f.rollup!, aggregate: e.target.value as 'count' } })}>{['count', 'sum', 'min', 'max', 'avg'].map((a) => <option key={a}>{a}</option>)}</Select></div>
          {f.rollup?.aggregate !== 'count' && <div><Label>Field</Label><Select value={f.rollup?.field ?? ''} onChange={(e) => update({ rollup: { ...f.rollup!, field: e.target.value } })}><option value="">—</option>{rollChild?.fields.filter((x) => ['money', 'integer', 'decimal', 'percent', 'formula', 'duration'].includes(x.type)).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></div>}
          <div className="sm:col-span-2"><Label hint="evaluated on each child">Only children where</Label><ExprInput object={f.rollup?.object} value={f.rollup?.where ?? ''} onChange={(v) => update({ rollup: { ...f.rollup!, where: v || undefined } })} placeholder='status == "approved"' /></div>
        </div>
      )}

      {['integer', 'decimal', 'percent', 'money', 'rating', 'duration'].includes(f.type) && (
        <div className="grid sm:grid-cols-3 gap-4">
          <div><Label>Min</Label><Input type="number" value={f.min ?? ''} onChange={(e) => update({ min: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>
          <div><Label>Max</Label><Input type="number" value={f.max ?? ''} onChange={(e) => update({ max: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>
          {f.type === 'money' && <div><Label>Default currency</Label><Select value={f.currency ?? 'INR'} onChange={(e) => update({ currency: e.target.value })}>{['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map((c) => <option key={c}>{c}</option>)}</Select></div>}
        </div>
      )}
      {['text', 'long_text', 'email', 'phone', 'url'].includes(f.type) && (
        <div className="grid sm:grid-cols-3 gap-4">
          <div><Label>Max length</Label><Input type="number" value={f.maxLength ?? ''} onChange={(e) => update({ maxLength: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>
          <div><Label hint="regex">Pattern</Label><Input className="font-mono text-xs" value={f.pattern ?? ''} onChange={(e) => update({ pattern: e.target.value })} placeholder="^[0-9A-Z]{15}$" /></div>
          <div><Label>Pattern message</Label><Input value={f.patternMessage ?? ''} onChange={(e) => update({ patternMessage: e.target.value })} /></div>
        </div>
      )}

      <div className="space-y-4 pt-2 border-t border-line">
        <div className="text-[11px] uppercase tracking-widest text-fg-3 font-semibold pt-3">Behaviour — static or conditional</div>
        <div className="grid sm:grid-cols-4 gap-4">
          {(['required', 'readOnly', 'unique', 'inList'] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm"><Switch checked={!!f[k]} onChange={(v) => update({ [k]: v || undefined })} />{{ required: 'Required', readOnly: 'Read only', unique: 'Unique', inList: 'Show in lists' }[k]}</label>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><Label hint="expression">Required when</Label><ExprInput object={def.apiName} value={f.requiredWhen ?? ''} onChange={(v) => update({ requiredWhen: v })} placeholder='status == "won"' /></div>
          <div><Label hint="expression">Visible when</Label><ExprInput object={def.apiName} value={f.visibleWhen ?? ''} onChange={(v) => update({ visibleWhen: v })} placeholder='type == "risk"' /></div>
          <div><Label hint="expression">Read-only when</Label><ExprInput object={def.apiName} value={f.readOnlyWhen ?? ''} onChange={(v) => update({ readOnlyWhen: v })} placeholder='status != "draft"' /></div>
          {!['formula', 'rollup', 'autonumber'].includes(f.type) && <div><Label hint="expression, on create">Default value</Label><ExprInput object={def.apiName} value={f.defaultValue ?? ''} onChange={(v) => update({ defaultValue: v })} placeholder="addDays($today, 30)" /></div>}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><Label hint="field-level security">Sensitivity class</Label><Select value={f.sensitivity ?? ''} onChange={(e) => update({ sensitivity: (e.target.value || undefined) as FieldDef['sensitivity'] })}>{SENS.map((s) => <option key={s} value={s}>{s || 'None — visible to anyone who can read the record'}</option>)}</Select></div>
          <div><Label hint="DPDP / GDPR register">Personal data</Label><Select value={f.personalData ?? ''} onChange={(e) => update({ personalData: (e.target.value || undefined) as FieldDef['personalData'] })}>{['', 'identity', 'contact', 'financial', 'employment', 'sensitive'].map((s) => <option key={s} value={s}>{s || 'Not personal data'}</option>)}</Select></div>
        </div>
      </div>
    </Card>
  );
}

function OptionsEditor({ def, f, update }: { def: ObjectDef; f: FieldDef; update: (p: Partial<FieldDef>) => void }) {
  const opts = f.options ?? [];
  const setOpt = (i: number, p: Partial<SelectOption>) => update({ options: opts.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const controlling = def.fields.find((x) => x.key === f.controllingField);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label>Options</Label>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-fg-3">Depends on</span>
          <Select className="h-7 w-40 text-xs" value={f.controllingField ?? ''} onChange={(e) => update({ controllingField: e.target.value || undefined })}><option value="">—</option>{def.fields.filter((x) => x.type === 'select' && x.key !== f.key).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select>
        </div>
      </div>
      <Reorder.Group axis="y" values={opts} onReorder={(o) => update({ options: o })} className="space-y-1.5">
        {opts.map((o, i) => (
          <Reorder.Item key={o.value} value={o} className="flex items-center gap-2">
            <GripVertical className="size-3.5 text-fg-3 cursor-grab" />
            <div className="relative">
              <input type="color" value={o.color ?? '#64748b'} onChange={(e) => setOpt(i, { color: e.target.value })} className="absolute inset-0 opacity-0 cursor-pointer" />
              <span className="block size-6 rounded-full" style={{ background: o.color ?? '#64748b' }} />
            </div>
            <Input className="h-8 flex-1" value={o.label} onChange={(e) => setOpt(i, { label: e.target.value })} />
            <Input className="h-8 w-36 font-mono text-xs" value={o.value} onChange={(e) => setOpt(i, { value: slugify(e.target.value) })} />
            {controlling && (
              <Select className="h-8 w-40 text-xs" value={o.dependsOn?.[0] ?? ''} onChange={(e) => setOpt(i, { dependsOn: e.target.value ? [e.target.value] : undefined })}><option value="">any {controlling.label}</option>{controlling.options?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
            )}
            <label className="text-[11px] text-fg-3 flex items-center gap-1"><input type="checkbox" checked={!!o.inactive} onChange={(e) => setOpt(i, { inactive: e.target.checked || undefined })} />retired</label>
            <button className="text-fg-3 hover:text-rose-400" onClick={() => update({ options: opts.filter((_, j) => j !== i) })}><X className="size-4" /></button>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => update({ options: [...opts, { value: `option_${opts.length + 1}`, label: `Option ${opts.length + 1}`, color: OPT_COLORS[opts.length % OPT_COLORS.length] }] })}>Add option</Button>
    </div>
  );
}
