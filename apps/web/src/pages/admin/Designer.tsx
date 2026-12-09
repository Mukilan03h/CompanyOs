import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowLeft, Boxes, CheckCircle2, GitBranch, History, LayoutTemplate, ListChecks, Rocket, Save, Settings, ShieldCheck, Table2, Trash2, Undo2, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import type { ObjectDef } from '@scos/kernel';
import { ApiError, del, get, post, put } from '@/lib/api';
import { cn, fmtRelative } from '@/lib/format';
import { Icon, ICON_CHOICES } from '@/lib/icon';
import { AREAS } from '@/lib/meta';
import { Badge, Button, Card, Dialog, Empty, Input, Label, Select, Skeleton, Switch, Tabs, Textarea } from '@/components/ui';
import { FieldsEditor } from './designer/Fields';
import { LayoutEditor } from './designer/Layout';
import { WorkflowEditor } from './designer/Workflow';
import { ApprovalsEditor } from './designer/Approvals';
import { RulesEditor } from './designer/Rules';
import { TablesEditor } from './designer/Tables';

interface MetaResp {
  published: ObjectDef & { version: number };
  draft?: ObjectDef | null;
  version: number;
  isSystem?: boolean;
  recordCount?: number;
}
type TabKey = 'fields' | 'layout' | 'workflow' | 'approvals' | 'rules' | 'tables' | 'versions' | 'settings';
export type Setter = (fn: (d: ObjectDef) => ObjectDef) => void;

export default function ObjectDesigner() {
  const { api = '' } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data, isLoading, refetch } = useQuery<MetaResp>({ queryKey: ['meta', api], queryFn: () => get(`/meta/objects/${api}`) });
  const [def, setDef] = useState<ObjectDef | null>(null);
  const [tab, setTab] = useState<TabKey>('fields');
  const [issues, setIssues] = useState<{ level: string; path: string; message: string }[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState('');
  const [showPublish, setShowPublish] = useState(false);
  const [diff, setDiff] = useState<{ path: string; change: string }[]>([]);

  useEffect(() => {
    if (data) {
      const { version: _v, ...pub } = data.published as ObjectDef & { version: number; fields: (ObjectDef['fields'][number] & { restricted?: boolean })[] };
      const base = structuredClone(data.draft ?? pub) as ObjectDef;
      base.fields = base.fields.map(({ restricted: _r, ...f }: ObjectDef['fields'][number] & { restricted?: boolean }) => f);
      setDef(base);
    }
  }, [data]);
  const published = useMemo(() => {
    if (!data) return null;
    const { version: _v, ...p } = data.published;
    return { ...p, fields: p.fields.map(({ restricted: _r, ...f }: ObjectDef['fields'][number] & { restricted?: boolean }) => f) } as ObjectDef;
  }, [data]);
  const dirty = !!def && !!published && JSON.stringify(def) !== JSON.stringify(published);
  const set: Setter = (fn) => setDef((d) => (d ? fn(structuredClone(d)) : d));

  // autosave drafts (debounced) so work is never lost
  useEffect(() => {
    if (!def || !data) return;
    const savedDraft = JSON.stringify(data.draft ?? null);
    if (JSON.stringify(def) === savedDraft || (!dirty && !data.draft)) return;
    const t = setTimeout(async () => {
      try {
        const r = await put<{ issues: typeof issues }>(`/meta/objects/${api}/draft`, def);
        setIssues(r.issues);
      } catch {
        /* surfaced on publish */
      }
    }, 800);
    return () => clearTimeout(t);
  }, [def]); // eslint-disable-line

  if (isLoading || !def || !data) return <Skeleton className="h-[70vh] rounded-3xl" />;

  const openPublish = async () => {
    setDiff(await post(`/meta/objects/${api}/diff`, def));
    setShowPublish(true);
  };
  const doPublish = async () => {
    setPublishing(true);
    try {
      const r = await post<{ version: number }>(`/meta/objects/${api}/publish`, { note: note || undefined, definition: def });
      toast.success(`Published v${r.version}`, { description: 'Live for every user immediately. Existing records keep their workflow version.' });
      setShowPublish(false);
      setNote('');
      setIssues([]);
      await Promise.all([refetch(), qc.invalidateQueries({ queryKey: ['defs'] }), qc.invalidateQueries({ queryKey: ['versions', api] })]);
    } catch (e) {
      if (e instanceof ApiError && e.body.errors) toast.error(e.message, { description: e.body.errors.map((x) => x.message).join('\n') });
      else toast.error((e as Error).message);
    } finally {
      setPublishing(false);
    }
  };
  const discard = async () => {
    await del(`/meta/objects/${api}/draft`);
    await refetch();
    setIssues([]);
    toast('Draft discarded');
  };

  const errors = issues.filter((i) => i.level === 'error');
  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'fields', label: 'Fields', icon: <ListChecks className="size-3.5" />, count: def.fields.length },
    { key: 'layout', label: 'Layout', icon: <LayoutTemplate className="size-3.5" /> },
    { key: 'workflow', label: 'Workflow', icon: <GitBranch className="size-3.5" /> },
    { key: 'approvals', label: 'Approvals', icon: <ShieldCheck className="size-3.5" />, count: def.approvalPolicies?.length },
    { key: 'rules', label: 'Rules', icon: <Zap className="size-3.5" />, count: def.rules?.length },
    { key: 'tables', label: 'Decision tables', icon: <Table2 className="size-3.5" /> },
    { key: 'versions', label: 'Versions', icon: <History className="size-3.5" /> },
    { key: 'settings', label: 'Settings', icon: <Settings className="size-3.5" /> },
  ];

  return (
    <div className="space-y-5 pb-24">
      <Link to="/admin/objects" className="inline-flex items-center gap-1.5 text-xs text-fg-3 hover:text-fg"><ArrowLeft className="size-3.5" /> Objects</Link>
      <div className="flex items-center gap-4">
        <motion.div layoutId={`icon-${api}`} className="size-14 rounded-2xl grid place-items-center shadow-lg" style={{ background: `linear-gradient(135deg, ${def.color}, ${def.color}99)` }}><Icon name={def.icon} className="size-7 text-white" /></motion.div>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-fg-3 font-mono">{def.apiName} · published v{data.version} · {data.recordCount ?? 0} records</div>
          <h1 className="text-2xl font-semibold tracking-tight">{def.pluralLabel}</h1>
        </div>
        <Link to={`/o/${api}`}><Button variant="ghost" icon={<Boxes className="size-4" />}>Open records</Button></Link>
      </div>
      <Tabs layoutId="designer-tabs" value={tab} onChange={setTab} tabs={tabs} />
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
          {tab === 'fields' && <FieldsEditor def={def} set={set} published={published!} />}
          {tab === 'layout' && <LayoutEditor def={def} set={set} />}
          {tab === 'workflow' && <WorkflowEditor def={def} set={set} />}
          {tab === 'approvals' && <ApprovalsEditor def={def} set={set} />}
          {tab === 'rules' && <RulesEditor def={def} set={set} />}
          {tab === 'tables' && <TablesEditor def={def} set={set} />}
          {tab === 'versions' && <Versions api={api} current={data.version} onRolledBack={() => { refetch(); qc.invalidateQueries({ queryKey: ['defs'] }); }} />}
          {tab === 'settings' && <SettingsTab def={def} set={set} system={!!data.isSystem} onDeleted={() => nav('/admin/objects')} />}
        </motion.div>
      </AnimatePresence>

      {/* publish bar */}
      <AnimatePresence>
        {(dirty || data.draft) && (
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }} className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 glass-strong rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-4 min-w-[560px]">
            <span className="relative flex size-2.5"><span className="absolute inset-0 rounded-full bg-amber-400 animate-ping opacity-60" /><span className="relative size-2.5 rounded-full bg-amber-400" /></span>
            <div className="text-sm flex-1">
              <div className="font-medium">Unpublished changes</div>
              <div className="text-xs text-fg-3">{errors.length ? <span className="text-rose-400">{errors.length} error(s): {errors[0].message}</span> : issues.length ? `${issues.length} warning(s)` : 'Draft autosaved · only you see it until published'}</div>
            </div>
            <Button variant="ghost" size="sm" icon={<Undo2 className="size-3.5" />} onClick={discard}>Discard</Button>
            <Button size="sm" icon={<Rocket className="size-3.5" />} disabled={errors.length > 0} onClick={openPublish}>Review & publish</Button>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={showPublish} onClose={() => setShowPublish(false)} title={`Publish ${def.label} v${data.version + 1}`} icon={<Rocket className="size-5 text-accent" />} width={620} footer={<><Button variant="ghost" onClick={() => setShowPublish(false)}>Cancel</Button><Button loading={publishing} icon={<Rocket className="size-4" />} onClick={doPublish}>Publish now</Button></>}>
        <div className="space-y-4">
          <div className="max-h-72 overflow-auto rounded-xl border border-line divide-y divide-line">
            {diff.length ? diff.map((d, i) => (
              <div key={i} className="px-3 py-2 text-sm flex items-center gap-2">
                <Badge color={d.change === 'added' ? '#22c55e' : d.change === 'removed' ? '#f43f5e' : '#f59e0b'}>{d.change}</Badge>
                <span className="font-mono text-xs">{d.path}</span>
              </div>
            )) : <div className="p-4 text-sm text-fg-3">No differences.</div>}
          </div>
          {issues.filter((i) => i.level === 'warning').map((w, i) => <div key={i} className="text-xs text-amber-400 flex gap-1.5"><AlertTriangle className="size-3.5 shrink-0" />{w.message}</div>)}
          <div><Label>Release note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed and why" /></div>
          <p className="text-xs text-fg-3">Removing a field that holds data, or a state that records are in, is blocked. In-flight records keep the workflow version they started on.</p>
        </div>
      </Dialog>
    </div>
  );
}

function Versions({ api, current, onRolledBack }: { api: string; current: number; onRolledBack: () => void }) {
  const { data = [] } = useQuery<{ version: number; note?: string; published_at: string; published_by_name?: string; field_count: number }[]>({ queryKey: ['versions', api], queryFn: () => get(`/meta/objects/${api}/versions`) });
  const [open, setOpen] = useState<number | null>(null);
  const { data: detail } = useQuery<{ diff: { path: string; change: string }[] }>({ queryKey: ['version', api, open], queryFn: () => get(`/meta/objects/${api}/versions/${open}`), enabled: open != null });
  const rollback = async (v: number) => {
    if (!confirm(`Roll back to v${v}? This publishes v${current + 1} with v${v}'s definition.`)) return;
    try {
      await post(`/meta/objects/${api}/rollback`, { version: v });
      toast.success(`Rolled back to v${v}`);
      onRolledBack();
    } catch (e) {
      toast.error((e as Error).message, { description: e instanceof ApiError ? e.body.errors?.map((x) => x.message).join('\n') : undefined });
    }
  };
  return (
    <Card className="p-6">
      <div className="relative pl-6 border-l border-line space-y-4">
        {data.map((v) => (
          <div key={v.version} className="relative">
            <span className={cn('absolute -left-[31px] top-1 size-3 rounded-full ring-4 ring-panel', v.version === current ? 'bg-accent' : 'bg-fg-3')} />
            <div className="flex items-center gap-3">
              <button onClick={() => setOpen(open === v.version ? null : v.version)} className="font-semibold hover:text-accent">v{v.version}</button>
              {v.version === current && <Badge color="#22c55e">live</Badge>}
              <span className="text-sm text-fg-2">{v.note ?? '—'}</span>
              <span className="text-xs text-fg-3 ml-auto">{v.published_by_name ?? 'System'} · {fmtRelative(v.published_at)} · {v.field_count} fields</span>
              {v.version !== current && <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} onClick={() => rollback(v.version)}>Roll back</Button>}
            </div>
            <AnimatePresence>
              {open === v.version && detail && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="mt-2 space-y-1">
                    {detail.diff.map((d, i) => <div key={i} className="text-xs flex gap-2"><span className={d.change === 'added' ? 'text-emerald-400' : d.change === 'removed' ? 'text-rose-400' : 'text-amber-400'}>{d.change === 'added' ? '+' : d.change === 'removed' ? '−' : '~'}</span><span className="font-mono">{d.path}</span></div>)}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SettingsTab({ def, set, system, onDeleted }: { def: ObjectDef; set: Setter; system: boolean; onDeleted: () => void }) {
  const qc = useQueryClient();
  const remove = async () => {
    if (!confirm(`Delete the ${def.label} object? This only works when it has no records and nothing references it.`)) return;
    try {
      await del(`/meta/objects/${def.apiName}`);
      await qc.invalidateQueries({ queryKey: ['defs'] });
      toast.success('Object deleted');
      onDeleted();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const dateFields = def.fields.filter((f) => f.type === 'date');
  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold">Identity</h3>
        <div className="grid grid-cols-2 gap-4">
          <div><Label>Label</Label><Input value={def.label} onChange={(e) => set((d) => ({ ...d, label: e.target.value }))} /></div>
          <div><Label>Plural</Label><Input value={def.pluralLabel} onChange={(e) => set((d) => ({ ...d, pluralLabel: e.target.value }))} /></div>
          <div><Label>Area</Label><Select value={def.area} onChange={(e) => set((d) => ({ ...d, area: e.target.value }))}>{AREAS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</Select></div>
          <div><Label>Color</Label><Input type="color" value={def.color} onChange={(e) => set((d) => ({ ...d, color: e.target.value }))} className="p-1" /></div>
          <div className="col-span-2"><Label>Description</Label><Textarea rows={2} value={def.description ?? ''} onChange={(e) => set((d) => ({ ...d, description: e.target.value }))} /></div>
          <div className="col-span-2">
            <Label>Icon</Label>
            <div className="grid grid-cols-10 gap-1.5">{ICON_CHOICES.map((i) => <button key={i} onClick={() => set((d) => ({ ...d, icon: i }))} className={cn('aspect-square rounded-lg grid place-items-center border', def.icon === i ? 'border-transparent text-white' : 'border-line text-fg-2')} style={def.icon === i ? { background: def.color } : undefined}><Icon name={i} className="size-4" /></button>)}</div>
          </div>
        </div>
      </Card>
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold">Behaviour</h3>
        <div className="grid grid-cols-2 gap-4">
          <div><Label>Record name field</Label><Select value={def.nameField ?? ''} onChange={(e) => set((d) => ({ ...d, nameField: e.target.value || undefined }))}><option value="">— expression —</option>{def.fields.filter((f) => ['text', 'email', 'formula'].includes(f.type)).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></div>
          <div><Label hint="template">Record name template</Label><Input className="font-mono text-xs" value={def.recordName ?? ''} placeholder="{{account.name}} – {{title}}" onChange={(e) => set((d) => ({ ...d, recordName: e.target.value || undefined }))} /></div>
          <div><Label hint="{YYYY} {FY} {SEQ:n}">Number pattern</Label><Input className="font-mono text-xs" value={def.numberPattern ?? ''} onChange={(e) => set((d) => ({ ...d, numberPattern: e.target.value || undefined, numberOn: d.numberOn ?? 'create' }))} /></div>
          <div><Label>Assign number</Label><Select value={def.numberOn ?? 'create'} onChange={(e) => set((d) => ({ ...d, numberOn: e.target.value as 'create' }))}><option value="create">On create</option><option value="action">Only by an "assign number" action</option></Select></div>
          <div><Label>Calendar date</Label><Select value={def.calendarField ?? ''} onChange={(e) => set((d) => ({ ...d, calendarField: e.target.value || undefined }))}><option value="">—</option>{dateFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></div>
          <div className="flex items-end gap-3 pb-1"><Switch checked={!!def.gapFree} onChange={(v) => set((d) => ({ ...d, gapFree: v }))} /><span className="text-sm">Gap-free numbering per entity & FY</span></div>
          <div className="flex items-end gap-3 pb-1"><Switch checked={!!def.portalVisible} onChange={(v) => set((d) => ({ ...d, portalVisible: v }))} /><span className="text-sm">Visible in customer portal</span></div>
          <div className="flex items-end gap-3 pb-1"><Switch checked={!!def.workflow} onChange={(v) => set((d) => ({ ...d, workflow: v ? { initial: 'new', states: [{ key: 'new', label: 'New', category: 'draft', color: '#64748b', x: 0, y: 0 }, { key: 'done', label: 'Done', category: 'done', color: '#10b981', x: 300, y: 0 }], transitions: [{ key: 'complete', label: 'Complete', from: ['new'], to: 'done', variant: 'success' }] } : undefined }))} /><span className="text-sm">Has a workflow</span></div>
        </div>
        {!system && (
          <div className="pt-4 border-t border-line">
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={remove}>Delete object</Button>
          </div>
        )}
        {system && <p className="text-xs text-fg-3 flex items-center gap-1.5"><CheckCircle2 className="size-3.5" />Standard object — customizable, but not deletable.</p>}
      </Card>
    </div>
  );
}

export { Empty, Save };
