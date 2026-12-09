import { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, type Connection, type Edge, type Node, type NodeProps, type NodeChange, applyNodeChanges } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AnimatePresence, motion } from 'motion/react';
import { Flag, Lock, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { slugify, type ObjectDef, type StateCategory, type StateDef, type TransitionDef } from '@scos/kernel';
import { cn } from '@/lib/format';
import { Button, Card, Empty, Input, Label, Select, Switch } from '@/components/ui';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import { ExprInput } from '../ExprInput';
import { ActionsEditor } from './Rules';
import type { Setter } from '../Designer';

const CATS: StateCategory[] = ['draft', 'open', 'active', 'waiting', 'done', 'lost'];
const COLORS = ['#64748b', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#f97316', '#10b981', '#22c55e', '#ef4444', '#06b6d4'];

type StateNodeData = { s: StateDef; initial: boolean };
function StateNode({ data, selected }: NodeProps<Node<StateNodeData>>) {
  const { s, initial } = data;
  return (
    <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn('rounded-2xl px-4 py-3 min-w-[150px] border backdrop-blur-xl transition', selected ? 'shadow-[0_0_0_2px_var(--color-accent)]' : 'shadow-lg')} style={{ background: `color-mix(in oklab, ${s.color ?? '#64748b'} 18%, var(--color-panel-2))`, borderColor: `${s.color}66` }}>
      <Handle type="target" position={Position.Left} className="!size-3 !border-2 !bg-panel" style={{ borderColor: s.color }} />
      <div className="flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: s.color }} />
        <span className="font-semibold text-sm">{s.label}</span>
        {s.locked && <Lock className="size-3 text-amber-400" />}
      </div>
      <div className="text-[10px] text-fg-3 mt-1 flex items-center gap-1.5 font-mono">
        {initial && <span className="inline-flex items-center gap-0.5 text-emerald-400"><Flag className="size-2.5" />start</span>}
        {s.category}
        {s.weight != null && <span>· {s.weight}%</span>}
      </div>
      <Handle type="source" position={Position.Right} className="!size-3 !border-2 !bg-panel" style={{ borderColor: s.color }} />
    </motion.div>
  );
}
const nodeTypes = { state: StateNode };

export function WorkflowEditor(props: { def: ObjectDef; set: Setter }) {
  if (!props.def.workflow) return <Empty title="This object has no workflow">Enable one under Settings.</Empty>;
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}

function Inner({ def, set }: { def: ObjectDef; set: Setter }) {
  const wf = def.workflow!;
  const [sel, setSel] = useState<{ kind: 'state' | 'transition'; key: string } | null>(null);
  const nodes: Node<StateNodeData>[] = useMemo(() => wf.states.map((s, i) => ({ id: s.key, type: 'state', position: { x: s.x ?? (i % 4) * 240, y: s.y ?? Math.floor(i / 4) * 160 }, data: { s, initial: wf.initial === s.key }, selected: sel?.kind === 'state' && sel.key === s.key })), [wf, sel]);
  const edges: Edge[] = useMemo(
    () =>
      wf.transitions.flatMap((t) =>
        t.from.map((f) => ({
          id: `${t.key}:${f}`,
          source: f,
          target: t.to,
          label: t.label,
          animated: sel?.kind === 'transition' && sel.key === t.key,
          type: 'smoothstep',
          markerEnd: { type: MarkerType.ArrowClosed, color: t.variant === 'danger' ? '#f43f5e' : '#8b5cf6' },
          style: { stroke: t.variant === 'danger' ? '#f43f5e' : sel?.key === t.key ? '#a78bfa' : '#8b5cf688', strokeWidth: sel?.key === t.key ? 2.5 : 1.5, strokeDasharray: t.approvalPolicy ? '6 4' : undefined },
          labelStyle: { fill: 'var(--color-fg-2)', fontSize: 11, fontWeight: 500 },
          labelBgStyle: { fill: 'var(--color-panel-2)' },
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 6,
        })),
      ),
    [wf, sel],
  );
  const setWf = (fn: (w: NonNullable<ObjectDef['workflow']>) => NonNullable<ObjectDef['workflow']>) => set((d) => ({ ...d, workflow: fn(d.workflow!) }));
  const onNodesChange = (changes: NodeChange<Node<StateNodeData>>[]) => {
    const moved = applyNodeChanges(changes, nodes);
    const pos = changes.filter((c) => c.type === 'position' && c.position);
    if (pos.length) setWf((w) => ({ ...w, states: w.states.map((s) => { const n = moved.find((m) => m.id === s.key); return n ? { ...s, x: Math.round(n.position.x), y: Math.round(n.position.y) } : s; }) }));
  };
  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    const to = wf.states.find((s) => s.key === c.target)!;
    const existing = wf.transitions.find((t) => t.to === c.target);
    if (existing && !existing.from.includes(c.source)) {
      setWf((w) => ({ ...w, transitions: w.transitions.map((t) => (t.key === existing.key ? { ...t, from: [...t.from, c.source!] } : t)) }));
      setSel({ kind: 'transition', key: existing.key });
      return;
    }
    let key = slugify(`to_${to.key}`);
    let i = 2;
    while (wf.transitions.some((t) => t.key === key)) key = `${slugify(`to_${to.key}`)}_${i++}`;
    setWf((w) => ({ ...w, transitions: [...w.transitions, { key, label: `Move to ${to.label}`, from: [c.source!], to: c.target!, variant: 'primary' }] }));
    setSel({ kind: 'transition', key });
  };
  const addState = () => {
    let key = 'new_state';
    let i = 2;
    while (wf.states.some((s) => s.key === key)) key = `new_state_${i++}`;
    const maxX = Math.max(0, ...wf.states.map((s) => s.x ?? 0));
    setWf((w) => ({ ...w, states: [...w.states, { key, label: 'New state', category: 'active', color: COLORS[w.states.length % COLORS.length], x: maxX + 240, y: 80 }] }));
    setSel({ kind: 'state', key });
  };
  const state = sel?.kind === 'state' ? wf.states.find((s) => s.key === sel.key) : undefined;
  const tr = sel?.kind === 'transition' ? wf.transitions.find((t) => t.key === sel.key) : undefined;

  return (
    <div className="grid xl:grid-cols-[1fr_400px] gap-5">
      <Card className="relative h-[620px] overflow-hidden p-0">
        <div className="absolute z-10 top-3 left-3 flex gap-2">
          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={addState}>State</Button>
          <span className="text-[11px] text-fg-3 self-center glass rounded-lg px-2 py-1">Drag from a state's right handle to another state to create a transition</span>
        </div>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onConnect={onConnect} onNodeClick={(_, n) => setSel({ kind: 'state', key: n.id })} onEdgeClick={(_, e) => setSel({ kind: 'transition', key: e.id.split(':')[0] })} onPaneClick={() => setSel(null)} fitView fitViewOptions={{ padding: 0.25 }} proOptions={{ hideAttribution: true }} colorMode="dark">
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="rgba(148,163,184,.25)" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor={(n) => (n.data as StateNodeData).s.color ?? '#64748b'} maskColor="rgba(0,0,0,.4)" style={{ background: 'var(--color-panel)' }} />
        </ReactFlow>
      </Card>
      <AnimatePresence mode="wait">
        <motion.div key={sel ? `${sel.kind}-${sel.key}` : 'none'} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
          {state ? (
            <StatePanel def={def} s={state} initial={wf.initial === state.key} setWf={setWf} onDelete={() => { setWf((w) => ({ ...w, states: w.states.filter((x) => x.key !== state.key), transitions: w.transitions.map((t) => ({ ...t, from: t.from.filter((f) => f !== state.key) })).filter((t) => t.to !== state.key && t.from.length) })); setSel(null); }} />
          ) : tr ? (
            <TransitionPanel def={def} t={tr} setWf={setWf} onDelete={() => { setWf((w) => ({ ...w, transitions: w.transitions.filter((x) => x.key !== tr.key) })); setSel(null); }} />
          ) : (
            <Card className="p-6 space-y-3">
              <h3 className="font-semibold">Workflow</h3>
              <p className="text-sm text-fg-2">{wf.states.length} states · {wf.transitions.length} transitions. Click a state or an arrow to configure it.</p>
              <div className="space-y-1">
                {wf.transitions.map((t) => (
                  <button key={t.key} onClick={() => setSel({ kind: 'transition', key: t.key })} className="w-full flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-fg/[.04] text-left">
                    <span className="font-medium">{t.label}</span>
                    <span className="text-xs text-fg-3 truncate">{t.from.join(', ')} → {t.to}</span>
                    {t.approvalPolicy && <span className="ml-auto text-[10px] text-amber-400">approval</span>}
                  </button>
                ))}
              </div>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function StatePanel({ def, s, initial, setWf, onDelete }: { def: ObjectDef; s: StateDef; initial: boolean; setWf: (fn: (w: NonNullable<ObjectDef['workflow']>) => NonNullable<ObjectDef['workflow']>) => void; onDelete: () => void }) {
  const upd = (p: Partial<StateDef>) => setWf((w) => ({ ...w, states: w.states.map((x) => (x.key === s.key ? { ...x, ...p } : x)) }));
  const [key, setKey] = useState(s.key);
  const rename = () => {
    if (!key || key === s.key || def.workflow!.states.some((x) => x.key === key)) return setKey(s.key);
    setWf((w) => ({ ...w, initial: w.initial === s.key ? key : w.initial, states: w.states.map((x) => (x.key === s.key ? { ...x, key } : x)), transitions: w.transitions.map((t) => ({ ...t, to: t.to === s.key ? key : t.to, from: t.from.map((f) => (f === s.key ? key : f)) })) }));
  };
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between"><h3 className="font-semibold">State</h3><Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={onDelete}>Delete</Button></div>
      <div className="grid grid-cols-2 gap-3">
        <div><Label>Label</Label><Input value={s.label} onChange={(e) => upd({ label: e.target.value })} /></div>
        <div><Label>Key</Label><Input className="font-mono" value={key} onChange={(e) => setKey(slugify(e.target.value))} onBlur={rename} /></div>
        <div><Label>Category</Label><Select value={s.category} onChange={(e) => upd({ category: e.target.value as StateCategory })}>{CATS.map((c) => <option key={c}>{c}</option>)}</Select></div>
        <div><Label hint="e.g. probability">Weight</Label><Input type="number" value={s.weight ?? ''} onChange={(e) => upd({ weight: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>
      </div>
      <div><Label>Color</Label><div className="flex flex-wrap gap-2">{COLORS.map((c) => <button key={c} onClick={() => upd({ color: c })} className={cn('size-7 rounded-full', s.color === c && 'ring-2 ring-offset-2 ring-offset-panel ring-white/80')} style={{ background: c }} />)}</div></div>
      <label className="flex items-center gap-3 text-sm"><Switch checked={!!s.locked} onChange={(v) => upd({ locked: v || undefined })} />Lock records in this state (no edits)</label>
      <label className="flex items-center gap-3 text-sm"><Switch checked={initial} onChange={(v) => v && setWf((w) => ({ ...w, initial: s.key }))} />Initial state for new records</label>
    </Card>
  );
}

function TransitionPanel({ def, t, setWf, onDelete }: { def: ObjectDef; t: TransitionDef; setWf: (fn: (w: NonNullable<ObjectDef['workflow']>) => NonNullable<ObjectDef['workflow']>) => void; onDelete: () => void }) {
  const upd = (p: Partial<TransitionDef>) => setWf((w) => ({ ...w, transitions: w.transitions.map((x) => (x.key === t.key ? { ...x, ...p } : x)) }));
  const { data: roles = [] } = useQuery<{ key: string; label: string }[]>({ queryKey: ['roles'], queryFn: () => get('/admin/roles') });
  const states = def.workflow!.states;
  return (
    <Card className="p-6 space-y-4 max-h-[620px] overflow-y-auto">
      <div className="flex items-center justify-between"><h3 className="font-semibold">Transition</h3><Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={onDelete}>Delete</Button></div>
      <div className="grid grid-cols-2 gap-3">
        <div><Label>Button label</Label><Input value={t.label} onChange={(e) => upd({ label: e.target.value })} /></div>
        <div><Label>Style</Label><Select value={t.variant ?? 'primary'} onChange={(e) => upd({ variant: e.target.value as TransitionDef['variant'] })}>{['primary', 'success', 'danger', 'neutral'].map((v) => <option key={v}>{v}</option>)}</Select></div>
        <div><Label>To</Label><Select value={t.to} onChange={(e) => upd({ to: e.target.value })}>{states.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select></div>
        <div><Label>Key</Label><Input className="font-mono" value={t.key} disabled /></div>
      </div>
      <div>
        <Label>From states</Label>
        <div className="flex flex-wrap gap-1.5">{states.map((s) => { const on = t.from.includes(s.key); return <button key={s.key} onClick={() => upd({ from: on ? t.from.filter((x) => x !== s.key) : [...t.from, s.key] })} className={cn('h-7 px-2.5 rounded-full text-xs border', on ? 'text-white border-transparent' : 'border-line text-fg-3')} style={on ? { background: s.color } : undefined}>{s.label}</button>; })}</div>
      </div>
      <div><Label hint="must be true">Guard</Label><ExprInput object={def.apiName} value={t.guard ?? ''} onChange={(v) => upd({ guard: v || undefined })} placeholder="amount > 0 && notBlank(account)" /></div>
      {t.guard && <div><Label>Message when blocked</Label><Input value={t.guardMessage ?? ''} onChange={(e) => upd({ guardMessage: e.target.value || undefined })} /></div>}
      <div>
        <Label>Fields required to proceed</Label>
        <div className="flex flex-wrap gap-1.5">{def.fields.filter((f) => !['formula', 'rollup', 'autonumber'].includes(f.type)).map((f) => { const on = t.requiredFields?.includes(f.key); return <button key={f.key} onClick={() => upd({ requiredFields: on ? t.requiredFields!.filter((x) => x !== f.key) : [...(t.requiredFields ?? []), f.key] })} className={cn('h-6 px-2 rounded-md text-[11px] border', on ? 'bg-accent/20 border-accent/50 text-fg' : 'border-line text-fg-3')}>{f.label}</button>; })}</div>
      </div>
      <div><Label>Approval policy</Label><Select value={t.approvalPolicy ?? ''} onChange={(e) => upd({ approvalPolicy: e.target.value || undefined })}><option value="">None — commits immediately</option>{(def.approvalPolicies ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      <div>
        <Label hint="empty = anyone with transition permission">Only these roles</Label>
        <div className="flex flex-wrap gap-1.5">{roles.map((r) => { const on = t.roles?.includes(r.key); return <button key={r.key} onClick={() => upd({ roles: on ? t.roles!.filter((x) => x !== r.key) : [...(t.roles ?? []), r.key] })} className={cn('h-6 px-2 rounded-md text-[11px] border', on ? 'bg-accent/20 border-accent/50 text-fg' : 'border-line text-fg-3')}>{r.label}</button>; })}</div>
      </div>
      <label className="flex items-center gap-3 text-sm"><Switch checked={!!t.requireComment} onChange={(v) => upd({ requireComment: v || undefined })} />Ask for a comment</label>
      <div><Label>Actions when it completes</Label><ActionsEditor def={def} actions={t.actions ?? []} onChange={(a) => upd({ actions: a.length ? a : undefined })} /></div>
    </Card>
  );
}
