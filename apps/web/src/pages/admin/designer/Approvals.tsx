import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, Reorder } from 'motion/react';
import { ArrowDown, GripVertical, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import type { ApprovalPolicy, ApprovalStep, ApproverRef, ObjectDef } from '@scos/kernel';
import { get } from '@/lib/api';
import { cn } from '@/lib/format';
import { useUsers } from '@/lib/meta';
import { Button, Card, Empty, Input, Label, Select } from '@/components/ui';
import { ExprInput } from '../ExprInput';
import type { Setter } from '../Designer';

/** Multi-step approval chains with conditional steps, any/all modes and dynamic approvers (KRN-APR-01..05). */
export function ApprovalsEditor({ def, set }: { def: ObjectDef; set: Setter }) {
  const policies = def.approvalPolicies ?? [];
  const setP = (fn: (p: ApprovalPolicy[]) => ApprovalPolicy[]) => set((d) => ({ ...d, approvalPolicies: fn(d.approvalPolicies ?? []) }));
  const add = () => setP((ps) => [...ps, { id: `policy_${ps.length + 1}`, name: 'New approval', steps: [{ id: 's1', name: 'Manager', mode: 'any', approvers: [{ kind: 'manager' }] }] }]);
  const usedBy = (id: string) => def.workflow?.transitions.filter((t) => t.approvalPolicy === id).map((t) => t.label) ?? [];
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button icon={<Plus className="size-4" />} onClick={add}>Approval policy</Button>
        <span className="text-[12px] text-fg-3">Attach a policy to a workflow transition. Four-eyes is always enforced: requesters never approve their own request.</span>
      </div>
      {!policies.length && <Empty title="No approval policies" icon={<ShieldCheck />} />}
      {policies.map((p, pi) => (
        <motion.div key={pi} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-72"><Label>Name</Label><Input value={p.name} onChange={(e) => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, name: e.target.value } : x)))} /></div>
              <div className="w-48"><Label>Id</Label><Input className="font-mono" value={p.id} onChange={(e) => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, id: e.target.value.replace(/[^a-z0-9_]/g, '') } : x)))} /></div>
              <div className="text-[12px] text-fg-3 pb-2">{usedBy(p.id).length ? `Used by: ${usedBy(p.id).join(', ')}` : <span className="text-amber-600 dark:text-amber-400">Not attached to any transition</span>}</div>
              <Button className="ml-auto" variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setP((ps) => ps.filter((_, i) => i !== pi))}>Delete</Button>
            </div>
            <Reorder.Group axis="y" values={p.steps} onReorder={(steps) => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, steps } : x)))} className="space-y-2">
              {p.steps.map((s, si) => (
                <Reorder.Item key={s.id} value={s}>
                  {si > 0 && <div className="flex justify-center py-1 text-fg-3"><ArrowDown className="size-4" /></div>}
                  <StepCard def={def} s={s} index={si} onChange={(ns) => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, steps: x.steps.map((y, j) => (j === si ? ns : y)) } : x)))} onRemove={() => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, steps: x.steps.filter((_, j) => j !== si) } : x)))} />
                </Reorder.Item>
              ))}
            </Reorder.Group>
            <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, steps: [...x.steps, { id: `s${Date.now().toString(36)}`, name: 'Next step', mode: 'any', approvers: [{ kind: 'role', value: 'exec' }] }] } : x)))}>Add step</Button>
            <div className="grid md:grid-cols-2 gap-4 pt-4 border-t border-line">
              <div>
                <Label hint="KRN-APR-05">Void approval if these change afterwards</Label>
                <div className="flex flex-wrap gap-1.5">{def.fields.filter((f) => !['formula', 'rollup', 'autonumber'].includes(f.type)).map((f) => { const on = p.voidOnChangeOf?.includes(f.key); return <button key={f.key} onClick={() => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, voidOnChangeOf: on ? x.voidOnChangeOf!.filter((k) => k !== f.key) : [...(x.voidOnChangeOf ?? []), f.key] } : x)))} className={cn('h-6 px-2 rounded-md text-[11px] border', on ? 'bg-rose-500/15 border-rose-400/50 text-fg' : 'border-line text-fg-3')}>{f.label}</button>; })}</div>
              </div>
              <div><Label>…and return the record to</Label><Select value={p.voidToState ?? ''} onChange={(e) => setP((ps) => ps.map((x, i) => (i === pi ? { ...x, voidToState: e.target.value || undefined } : x)))}><option value="">Stay in current state</option>{def.workflow?.states.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select></div>
            </div>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

function StepCard({ def, s, index, onChange, onRemove }: { def: ObjectDef; s: ApprovalStep; index: number; onChange: (s: ApprovalStep) => void; onRemove: () => void }) {
  const { data: roles = [] } = useQuery<{ key: string; label: string }[]>({ queryKey: ['roles'], queryFn: () => get('/admin/roles') });
  const { data: users = [] } = useUsers();
  const userFields = def.fields.filter((f) => f.type === 'user');
  const setA = (i: number, a: ApproverRef) => onChange({ ...s, approvers: s.approvers.map((x, j) => (j === i ? a : x)) });
  return (
    <div className="rounded-lg border border-line bg-bg-2 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <GripVertical className="size-4 text-fg-3 cursor-grab" />
        <span className="size-5 rounded-full bg-bg-2 border border-line text-fg-2 text-[11px] grid place-items-center font-semibold">{index + 1}</span>
        <Input className="h-8 w-48" value={s.name} onChange={(e) => onChange({ ...s, name: e.target.value })} />
        <Select className="h-8 w-44 text-[12px]" value={s.mode} onChange={(e) => onChange({ ...s, mode: e.target.value as 'any' })}><option value="any">Any one approver</option><option value="all">All approvers</option></Select>
        <button onClick={onRemove} className="ml-auto text-fg-3 hover:text-rose-400"><X className="size-4" /></button>
      </div>
      <div className="mt-3 grid md:grid-cols-2 gap-3">
        <div>
          <Label hint="blank = always">Only when</Label>
          <ExprInput object={def.apiName} value={s.when ?? ''} onChange={(v) => onChange({ ...s, when: v || undefined })} placeholder="discount_pct > 15" />
        </div>
        <div>
          <Label>Approvers</Label>
          <div className="space-y-1.5">
            <AnimatePresence initial={false}>
              {s.approvers.map((a, i) => (
                <motion.div key={i} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex gap-1.5">
                  <Select className="h-8 w-32 text-[12px]" value={a.kind} onChange={(e) => setA(i, { kind: e.target.value as ApproverRef['kind'] })}><option value="role">Role</option><option value="user">Person</option><option value="field">User field</option><option value="manager">Requester's manager</option></Select>
                  {a.kind === 'role' && <Select className="h-8 flex-1 text-[12px]" value={a.value ?? ''} onChange={(e) => setA(i, { ...a, value: e.target.value })}><option value="">Choose…</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</Select>}
                  {a.kind === 'user' && <Select className="h-8 flex-1 text-[12px]" value={a.value ?? ''} onChange={(e) => setA(i, { ...a, value: e.target.value })}><option value="">Choose…</option>{users.filter((u) => u.kind === 'user').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
                  {a.kind === 'field' && <Select className="h-8 flex-1 text-[12px]" value={a.value ?? ''} onChange={(e) => setA(i, { ...a, value: e.target.value })}><option value="">Choose…</option>{userFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select>}
                  {a.kind === 'manager' && <div className="flex-1" />}
                  <button className="text-fg-3 hover:text-rose-400 px-1" onClick={() => onChange({ ...s, approvers: s.approvers.filter((_, j) => j !== i) })}><X className="size-3.5" /></button>
                </motion.div>
              ))}
            </AnimatePresence>
            <button className="text-[12px] text-accent" onClick={() => onChange({ ...s, approvers: [...s.approvers, { kind: 'role', value: '' }] })}>+ approver</button>
          </div>
        </div>
      </div>
    </div>
  );
}
