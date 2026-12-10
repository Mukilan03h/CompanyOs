import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown, CirclePlay, FilePlus2, Hash, Link2, Pencil, Plus, Radio, ShieldAlert, Trash2, Webhook, Workflow, X, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { Action, ObjectDef, Recipient, RuleDef } from '@scos/kernel';
import { get, post } from '@/lib/api';
import { cn } from '@/lib/format';
import { useDefs } from '@/lib/meta';
import { Badge, Button, Card, Empty, Input, Label, Select, Switch, Textarea } from '@/components/ui';
import { ExprInput } from '../ExprInput';
import type { Setter } from '../Designer';

const ACTION_META: Record<Action['type'], { label: string; icon: React.ReactNode; color: string }> = {
  set_field: { label: 'Set a field', icon: <Pencil className="size-3.5" />, color: '#8b5cf6' },
  notify: { label: 'Notify', icon: <Bell className="size-3.5" />, color: '#f59e0b' },
  create_record: { label: 'Create record', icon: <FilePlus2 className="size-3.5" />, color: '#22c55e' },
  update_parent: { label: 'Update parent', icon: <Link2 className="size-3.5" />, color: '#06b6d4' },
  run_transition: { label: 'Run transition on parent', icon: <Workflow className="size-3.5" />, color: '#6366f1' },
  assign_number: { label: 'Assign number', icon: <Hash className="size-3.5" />, color: '#64748b' },
  emit_event: { label: 'Emit event', icon: <Radio className="size-3.5" />, color: '#ec4899' },
  webhook: { label: 'Call webhook', icon: <Webhook className="size-3.5" />, color: '#f97316' },
};

/** Validation and automation rules (KRN-RULE-01..03) with simulation against real data. */
export function RulesEditor({ def, set }: { def: ObjectDef; set: Setter }) {
  const rules = def.rules ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const setR = (fn: (r: RuleDef[]) => RuleDef[]) => set((d) => ({ ...d, rules: fn(d.rules ?? []) }));
  const add = (kind: RuleDef['kind']) => {
    const id = `rule_${Date.now().toString(36)}`;
    setR((rs) => [...rs, kind === 'validation' ? { id, name: 'New validation', kind, active: true, trigger: 'save', condition: '', message: 'This record is not valid' } : { id, name: 'New automation', kind, active: true, trigger: 'create', condition: 'true', actions: [] }]);
    setOpen(id);
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button icon={<ShieldAlert className="size-4" />} onClick={() => add('validation')}>Validation rule</Button>
        <Button variant="secondary" icon={<Zap className="size-4" />} onClick={() => add('automation')}>Automation</Button>
      </div>
      {!rules.length && <Empty title="No rules yet" icon={<Zap />}>Validations block bad data. Automations react to changes: set fields, notify people, create linked records, call webhooks.</Empty>}
      {rules.map((r, i) => (
        <motion.div key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className={cn('overflow-hidden', !r.active && 'opacity-60')}>
            <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full flex items-center gap-3 px-5 py-3.5 text-left">
              <span className={cn('size-8 rounded-lg grid place-items-center', r.kind === 'validation' ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400')}>{r.kind === 'validation' ? <ShieldAlert className="size-4" /> : <Zap className="size-4" />}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-[13px]">{r.name}</div>
                <div className="text-[11px] text-fg-3 font-mono truncate">on {r.trigger} · {r.condition || 'always'}</div>
              </div>
              {r.actions?.length ? <Badge color="#f59e0b" dot={false}>{r.actions.length} action{r.actions.length > 1 ? 's' : ''}</Badge> : null}
              <span onClick={(e) => e.stopPropagation()}><Switch checked={r.active} onChange={(v) => setR((rs) => rs.map((x, j) => (j === i ? { ...x, active: v } : x)))} /></span>
              <ChevronDown className={cn('size-4 text-fg-3 transition', open === r.id && 'rotate-180')} />
            </button>
            <AnimatePresence initial={false}>
              {open === r.id && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                  <RuleForm def={def} r={r} onChange={(nr) => setR((rs) => rs.map((x, j) => (j === i ? nr : x)))} onRemove={() => setR((rs) => rs.filter((_, j) => j !== i))} />
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

function RuleForm({ def, r, onChange, onRemove }: { def: ObjectDef; r: RuleDef; onChange: (r: RuleDef) => void; onRemove: () => void }) {
  const [sim, setSim] = useState<{ evaluated: number; matched: number; label: string; sample: { id: string; name: string; status: string }[] } | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const simulate = async () => {
    setSimBusy(true);
    try {
      setSim(await post(`/meta/objects/${def.apiName}/simulate`, { condition: r.condition || 'true', kind: r.kind }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSimBusy(false);
    }
  };
  const triggers = ['create', 'update', 'save', 'delete', ...(def.workflow?.states.map((s) => `enter:${s.key}`) ?? [])];
  return (
    <div className="px-5 pb-5 pt-1 space-y-4 border-t border-line">
      <div className="grid md:grid-cols-[1fr_200px] gap-4 pt-4">
        <div><Label>Name</Label><Input value={r.name} onChange={(e) => onChange({ ...r, name: e.target.value })} /></div>
        <div><Label>When</Label><Select value={r.trigger} onChange={(e) => onChange({ ...r, trigger: e.target.value as RuleDef['trigger'] })}>{triggers.map((t) => <option key={t} value={t}>{t.startsWith('enter:') ? `Enters “${def.workflow?.states.find((s) => `enter:${s.key}` === t)?.label}”` : { create: 'Created', update: 'Updated', save: 'Created or updated', delete: 'Deleted' }[t]}</option>)}</Select></div>
      </div>
      <div>
        <Label hint={r.kind === 'validation' ? 'must be TRUE for the record to be valid' : 'actions run when TRUE'}>{r.kind === 'validation' ? 'Valid when' : 'Condition'}</Label>
        <ExprInput multiline object={def.apiName} value={r.condition} onChange={(v) => onChange({ ...r, condition: v })} placeholder={r.kind === 'validation' ? 'isBlank(end_date) || end_date >= start_date' : 'changed("status") && amount > 1000000'} />
      </div>
      {r.kind === 'validation' && (
        <div className="grid md:grid-cols-[1fr_220px] gap-4">
          <div><Label>Error message</Label><Input value={r.message ?? ''} onChange={(e) => onChange({ ...r, message: e.target.value })} /></div>
          <div><Label>Show on field</Label><Select value={r.field ?? ''} onChange={(e) => onChange({ ...r, field: e.target.value || undefined })}><option value="">Form level</option>{def.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></div>
        </div>
      )}
      {r.kind === 'automation' && <div><Label>Then</Label><ActionsEditor def={def} actions={r.actions ?? []} onChange={(a) => onChange({ ...r, actions: a })} /></div>}
      <div className="flex items-center gap-2 pt-2">
        <Button size="sm" variant="secondary" loading={simBusy} icon={<CirclePlay className="size-3.5" />} onClick={simulate}>Simulate on last 90 days</Button>
        <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} className="ml-auto" onClick={onRemove}>Delete rule</Button>
      </div>
      <AnimatePresence>
        {sim && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-md bg-bg-2 border border-line p-3 text-[13px]">
            <div><b className={sim.matched ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>{sim.matched}</b> of {sim.evaluated} records {sim.label}.</div>
            <div className="mt-2 flex flex-wrap gap-1.5">{sim.sample.map((s) => <Link key={s.id} to={`/o/${def.apiName}/${s.id}`} target="_blank" className="text-[11px] px-2 py-0.5 rounded-md bg-bg-2 hover:underline underline-offset-2">{s.name}</Link>)}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const RECIPIENTS: Recipient['kind'][] = ['owner', 'role', 'user', 'field', 'manager', 'requester'];

export function ActionsEditor({ def, actions, onChange }: { def: ObjectDef; actions: Action[]; onChange: (a: Action[]) => void }) {
  const { data: defs = [] } = useDefs();
  const { data: roles = [] } = useQuery<{ key: string; label: string }[]>({ queryKey: ['roles'], queryFn: () => get('/admin/roles') });
  const [adding, setAdding] = useState(false);
  const setA = (i: number, a: Action) => onChange(actions.map((x, j) => (j === i ? a : x)));
  const parents = def.fields.filter((f) => f.type === 'lookup');
  const make = (t: Action['type']): Action => {
    switch (t) {
      case 'set_field': return { type: t, field: def.fields[0]?.key ?? '', value: '' };
      case 'notify': return { type: t, to: { kind: 'owner' }, title: '{{name}} needs attention' };
      case 'create_record': return { type: t, object: defs[0]?.apiName ?? '', values: {} };
      case 'update_parent': return { type: t, via: parents[0]?.key ?? '', values: {} };
      case 'run_transition': return { type: t, via: parents[0]?.key ?? '', transition: '' };
      case 'emit_event': return { type: t, event: `${def.apiName}.custom` };
      case 'webhook': return { type: t, url: 'https://' };
      default: return { type: 'assign_number' };
    }
  };
  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {actions.map((a, i) => {
          const m = ACTION_META[a.type];
          return (
            <motion.div key={i} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-md border border-line p-3 bg-panel-2/60">
              <div className="flex items-center gap-2 mb-2">
                <span className="size-6 rounded-md grid place-items-center bg-bg-2 border border-line text-fg-2">{m.icon}</span>
                <span className="text-[13px] font-medium">{m.label}</span>
                <button className="ml-auto text-fg-3 hover:text-rose-400" onClick={() => onChange(actions.filter((_, j) => j !== i))}><X className="size-4" /></button>
              </div>
              {a.type === 'set_field' && (
                <div className="grid grid-cols-[180px_1fr] gap-2">
                  <Select className="h-8 text-[12px]" value={a.field} onChange={(e) => setA(i, { ...a, field: e.target.value })}>{def.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select>
                  <ExprInput object={def.apiName} value={a.value} onChange={(v) => setA(i, { ...a, value: v })} placeholder="expression, e.g. $today" />
                </div>
              )}
              {a.type === 'notify' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-[140px_1fr] gap-2">
                    <Select className="h-8 text-[12px]" value={a.to.kind} onChange={(e) => setA(i, { ...a, to: { kind: e.target.value as Recipient['kind'] } })}>{RECIPIENTS.map((k) => <option key={k}>{k}</option>)}</Select>
                    {a.to.kind === 'role' ? <Select className="h-8 text-[12px]" value={a.to.value ?? ''} onChange={(e) => setA(i, { ...a, to: { ...a.to, value: e.target.value } })}><option value="">Choose role…</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</Select> : a.to.kind === 'field' ? <Select className="h-8 text-[12px]" value={a.to.value ?? ''} onChange={(e) => setA(i, { ...a, to: { ...a.to, value: e.target.value } })}><option value="">Choose field…</option>{def.fields.filter((f) => f.type === 'user').map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select> : a.to.kind === 'user' ? <Input className="h-8 text-[12px]" placeholder="user id" value={a.to.value ?? ''} onChange={(e) => setA(i, { ...a, to: { ...a.to, value: e.target.value } })} /> : <div />}
                  </div>
                  <Input className="h-8 text-[12px]" value={a.title} onChange={(e) => setA(i, { ...a, title: e.target.value })} placeholder="Title — supports {{expressions}}" />
                  <Textarea rows={2} className="text-[12px]" value={a.body ?? ''} onChange={(e) => setA(i, { ...a, body: e.target.value || undefined })} placeholder="Body (optional)" />
                </div>
              )}
              {a.type === 'create_record' && <CreateRecordAction def={def} a={a} onChange={(n) => setA(i, n)} />}
              {(a.type === 'update_parent' || a.type === 'run_transition') && (
                <div className="space-y-2">
                  <Select className="h-8 text-[12px]" value={a.via} onChange={(e) => setA(i, { ...a, via: e.target.value })}><option value="">Via lookup…</option>{parents.map((f) => <option key={f.key} value={f.key}>{f.label} → {f.lookupObject}</option>)}</Select>
                  {a.type === 'run_transition' ? (
                    <Select className="h-8 text-[12px]" value={a.transition} onChange={(e) => setA(i, { ...a, transition: e.target.value })}><option value="">Transition…</option>{defs.find((d) => d.apiName === parents.find((p) => p.key === a.via)?.lookupObject)?.workflow?.transitions.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select>
                  ) : (
                    <ValuesMap object={parents.find((p) => p.key === a.via)?.lookupObject} ctxObject={def.apiName} values={a.values} onChange={(v) => setA(i, { ...a, values: v })} />
                  )}
                </div>
              )}
              {a.type === 'emit_event' && <Input className="h-8 text-[12px] font-mono" value={a.event} onChange={(e) => setA(i, { ...a, event: e.target.value })} />}
              {a.type === 'webhook' && <Input className="h-8 text-[12px] font-mono" value={a.url} onChange={(e) => setA(i, { ...a, url: e.target.value })} />}
              {a.type === 'assign_number' && <div className="text-[12px] text-fg-3">Assigns the next {def.gapFree ? 'gap-free ' : ''}number from “{def.numberPattern ?? '—'}”.</div>}
            </motion.div>
          );
        })}
      </AnimatePresence>
      {adding ? (
        <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="grid grid-cols-2 gap-1.5">
          {(Object.keys(ACTION_META) as Action['type'][]).map((t) => (
            <button key={t} onClick={() => { onChange([...actions, make(t)]); setAdding(false); }} className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-line hover:border-accent/50 text-[12px] text-left">
              <span style={{ color: ACTION_META[t].color }}>{ACTION_META[t].icon}</span>{ACTION_META[t].label}
            </button>
          ))}
        </motion.div>
      ) : (
        <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>Add action</Button>
      )}
    </div>
  );
}

function CreateRecordAction({ def, a, onChange }: { def: ObjectDef; a: Extract<Action, { type: 'create_record' }>; onChange: (a: Action) => void }) {
  const { data: defs = [] } = useDefs();
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Select className="h-8 text-[12px]" value={a.object} onChange={(e) => onChange({ ...a, object: e.target.value, values: {} })}>{defs.map((d) => <option key={d.apiName} value={d.apiName}>{d.label}</option>)}</Select>
        <Input className="h-8 text-[12px] font-mono" placeholder="bind as (optional)" value={a.as ?? ''} onChange={(e) => onChange({ ...a, as: e.target.value || undefined })} />
      </div>
      <ValuesMap object={a.object} ctxObject={def.apiName} values={a.values} onChange={(v) => onChange({ ...a, values: v })} />
      <div className="grid grid-cols-2 gap-2">
        <Input className="h-8 text-[12px] font-mono" placeholder='once key, e.g. "proj-" + id' value={a.onceKey ?? ''} onChange={(e) => onChange({ ...a, onceKey: e.target.value || undefined })} />
        <Input className="h-8 text-[12px] font-mono" placeholder="for each (list expression)" value={a.forEach ?? ''} onChange={(e) => onChange({ ...a, forEach: e.target.value || undefined })} />
      </div>
    </div>
  );
}

function ValuesMap({ object, ctxObject, values, onChange }: { object?: string; ctxObject: string; values: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const { data: defs = [] } = useDefs();
  const target = defs.find((d) => d.apiName === object);
  const [k, setK] = useState('');
  const fields = target?.fields.filter((f) => !['formula', 'rollup', 'autonumber'].includes(f.type)) ?? [];
  return (
    <div className="space-y-1.5 pl-3 border-l-2 border-line">
      {Object.entries(values).map(([key, v]) => (
        <div key={key} className="grid grid-cols-[140px_1fr_20px] gap-2 items-start">
          <span className="text-[12px] text-fg-2 pt-2 truncate">{target?.fields.find((f) => f.key === key)?.label ?? key}</span>
          <ExprInput object={ctxObject} value={v} onChange={(nv) => onChange({ ...values, [key]: nv })} />
          <button className="text-fg-3 hover:text-rose-400 pt-2" onClick={() => { const n = { ...values }; delete n[key]; onChange(n); }}><X className="size-3.5" /></button>
        </div>
      ))}
      <Select className="h-7 text-[12px] w-56" value={k} onChange={(e) => { if (e.target.value) onChange({ ...values, [e.target.value]: '' }); setK(''); }}>
        <option value="">+ set a field on {target?.label ?? 'target'}…</option>
        {fields.filter((f) => !(f.key in values)).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
      </Select>
    </div>
  );
}
