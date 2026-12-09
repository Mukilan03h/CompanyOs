import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Check, CheckCircle2, CircleDashed, Clock, GitBranch, History, Lock, MessageSquare, Pencil, Save, Send, ShieldCheck, Trash2, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { evaluate, type StateDef } from '@scos/kernel';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { cn, fmtDate, fmtMoney, fmtNum, fmtRelative, isMoneyVal } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { useDef, useDefs, useMe, useUsers, type Def } from '@/lib/meta';
import { Avatar, Badge, Button, Card, Dialog, Empty, Label, Skeleton, Tabs, Textarea } from '@/components/ui';
import { FieldInput, FieldValue, RecordForm, StatusBadge, toPayload, type Refs } from '@/components/fields';
import { columnsFor, NewRecordDrawer, type Rec } from './ObjectList';

interface TransitionInfo {
  key: string;
  label: string;
  to: string;
  variant?: 'primary' | 'success' | 'danger' | 'neutral';
  allowed: boolean;
  reason?: string;
  requireComment?: boolean;
  requiredFields?: string[];
  approvalPolicy?: string;
}
interface ApprovalTask {
  id: string;
  step_index: number;
  step_name: string;
  approver_id: string;
  approver_name: string;
  avatar_color: string;
  status: string;
  decided_at?: string;
  decided_by_name?: string;
  comment?: string;
}
interface Approval {
  id: string;
  status: string;
  requested_at: string;
  completed_at?: string;
  requested_by_name: string;
  comment?: string;
  policy: { name: string; transitionLabel?: string; steps: { id: string; name: string }[] };
  current_step: number;
  tasks: ApprovalTask[];
}
interface RecordResp {
  record: Rec;
  refs: Refs;
  transitions: TransitionInfo[];
  approvals: Approval[];
  workflow: { states: StateDef[]; current?: StateDef } | null;
  permissions: { update: boolean; delete: boolean; locked: boolean };
}

export default function RecordPage() {
  const { api = '', id = '' } = useParams();
  const { data: def } = useDef(api);
  const { data, isLoading, error } = useQuery<RecordResp>({ queryKey: ['record', api, id], queryFn: () => get(`/objects/${api}/records/${id}`), retry: false });
  const [tab, setTab] = useState<'details' | 'related' | 'history'>('details');
  const [sp, setSp] = useSearchParams();
  const [pending, setPending] = useState<TransitionInfo | null>(null);
  const qc = useQueryClient();
  const nav = useNavigate();
  useEffect(() => {
    const a = sp.get('action');
    if (a && data) {
      const t = data.transitions.find((x) => x.key === a);
      if (t) setPending(t);
      setSp({}, { replace: true });
    }
  }, [sp, data]); // eslint-disable-line

  if (error) return <Empty title={(error as Error).message} icon={<Lock />}>You may not have access to this record.</Empty>;
  if (isLoading || !data || !def) return <div className="space-y-4"><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const { record: r } = data;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['record', api, id] });
    qc.invalidateQueries({ queryKey: ['timeline', api, id] });
    qc.invalidateQueries({ queryKey: ['records', api] });
    qc.invalidateQueries({ queryKey: ['inbox'] });
  };
  const runTransition = async (t: TransitionInfo, comment?: string, values?: Record<string, unknown>) => {
    try {
      const res = await post<{ approval: { id: string } | null }>(`/objects/${api}/records/${id}/actions/${t.key}`, { comment, values }, true);
      if (res.approval) toast.success('Submitted for approval', { description: `${t.label} will complete once approved.` });
      else toast.success(`${t.label} ✓`, { description: r.name });
      setPending(null);
      refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.body.errors?.map((x) => x.message).join('\n') || e.message : (e as Error).message);
    }
  };
  const onTransition = (t: TransitionInfo) => {
    if (!t.allowed) return toast.error(t.reason ?? 'Not allowed');
    if (t.requireComment || t.requiredFields?.length || t.variant === 'danger') setPending(t);
    else runTransition(t);
  };
  const remove = async () => {
    if (!confirm(`Delete ${r.name}? It will be archived and audited.`)) return;
    try {
      await del(`/objects/${api}/records/${id}`);
      toast.success('Deleted');
      nav(`/o/${api}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const pendingApproval = data.approvals.find((a) => a.status === 'pending');

  return (
    <div className="space-y-5">
      <Link to={`/o/${api}`} className="inline-flex items-center gap-1.5 text-xs text-fg-3 hover:text-fg">
        <ArrowLeft className="size-3.5" /> {def.pluralLabel}
      </Link>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative glass rounded-3xl p-6 overflow-hidden">
        <div className="absolute -top-24 -right-24 size-72 rounded-full blur-3xl opacity-25 pointer-events-none" style={{ background: def.color }} />
        <div className="relative flex flex-wrap items-start gap-4">
          <motion.div layoutId={`icon-${api}`} className="size-14 rounded-2xl grid place-items-center shrink-0 shadow-lg" style={{ background: `linear-gradient(135deg, ${def.color}, ${def.color}99)` }}>
            <Icon name={def.icon} className="size-7 text-white" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-fg-3 flex items-center gap-2">
              {def.label}
              {r.number && <span className="font-mono">{r.number}</span>}
              {data.permissions.locked && <span className="inline-flex items-center gap-1 text-amber-400"><Lock className="size-3" />Locked</span>}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight mt-0.5">{r.name}</h1>
            <div className="mt-2 flex items-center gap-2">
              <StatusBadge states={data.workflow?.states} status={r.status} />
              {pendingApproval && <Badge color="#f59e0b">Awaiting approval · {pendingApproval.policy.name}</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.transitions.map((t) => (
              <Button key={t.key} title={t.allowed ? undefined : t.reason} variant={t.variant === 'danger' ? 'danger' : t.variant === 'success' ? 'success' : t.variant === 'neutral' ? 'secondary' : 'primary'} disabled={!t.allowed || !!r.pending_approval_id} onClick={() => onTransition(t)} icon={t.approvalPolicy ? <ShieldCheck className="size-4" /> : undefined}>
                {t.label}
              </Button>
            ))}
            {data.permissions.delete && (
              <Button variant="ghost" size="icon" onClick={remove} aria-label="Delete"><Trash2 className="size-4" /></Button>
            )}
          </div>
        </div>
        {data.workflow && <Stepper states={data.workflow.states} current={r.status} />}
        {def.metrics && def.metrics.length > 0 && <Metrics def={def} rec={r} />}
      </motion.div>

      <div className="grid xl:grid-cols-[1fr_380px] gap-5">
        <div className="min-w-0 space-y-4">
          <Tabs layoutId="rec-tabs" value={tab} onChange={setTab} tabs={[{ key: 'details', label: 'Details' }, { key: 'related', label: 'Related' }, { key: 'history', label: 'History', icon: <History className="size-3.5" /> }]} />
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              {tab === 'details' ? <Details def={def} data={data} onSaved={refresh} /> : tab === 'related' ? <Related api={api} id={id} /> : <Timeline api={api} id={id} def={def} />}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="space-y-4">
          {data.approvals.length > 0 && <ApprovalsCard approvals={data.approvals} onChange={refresh} />}
          <Comments api={api} id={id} />
        </div>
      </div>

      {pending && <TransitionDialog def={def} t={pending} rec={r} refs={data.refs} onClose={() => setPending(null)} onRun={runTransition} />}
    </div>
  );
}

function Stepper({ states, current }: { states: StateDef[]; current: string | null }) {
  const main = states.filter((s) => s.category !== 'lost' || s.key === current);
  const idx = main.findIndex((s) => s.key === current);
  return (
    <div className="relative mt-6 flex items-center gap-1 overflow-x-auto pb-1">
      {main.map((s, i) => {
        const done = i < idx;
        const here = i === idx;
        return (
          <div key={s.key} className="flex items-center gap-1 flex-1 min-w-[90px]">
            <motion.div initial={false} animate={{ scale: here ? 1 : 0.9 }} className={cn('flex items-center gap-1.5 px-2.5 h-7 rounded-full text-[11px] font-medium whitespace-nowrap border', here ? 'text-white border-transparent shadow-lg' : done ? 'border-transparent text-fg-2 bg-fg/[.06]' : 'border-line text-fg-3')} style={here ? { background: s.color, boxShadow: `0 6px 24px -6px ${s.color}` } : undefined}>
              {done ? <Check className="size-3" /> : here ? <span className="size-1.5 rounded-full bg-white animate-pulse" /> : <CircleDashed className="size-3" />}
              {s.label}
            </motion.div>
            {i < main.length - 1 && (
              <div className="h-px flex-1 bg-line relative overflow-hidden min-w-3">
                <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: done ? 1 : 0 }} transition={{ duration: 0.6, delay: i * 0.05 }} className="absolute inset-0 origin-left bg-gradient-brand" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Metrics({ def, rec }: { def: Def; rec: Rec }) {
  return (
    <div className="relative mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">
      {def.metrics!.map((m, i) => {
        const f = def.fields.find((x) => x.key === m.expr);
        let v: unknown = f ? rec.data[m.expr] : undefined;
        if (f?.restricted) v = undefined;
        else if (!f) {
          try {
            v = evaluate(m.expr, { ...rec.data, status: rec.status });
          } catch {
            v = undefined;
          }
        }
        const text = v == null ? '—' : isMoneyVal(v) ? fmtMoney(v) : m.format === 'percent' ? `${fmtNum(v, 1)}%` : m.format === 'date' ? fmtDate(v) : m.format === 'number' ? fmtNum(v, 0) : String(v);
        return (
          <motion.div key={m.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.1 + i * 0.05 } }} className="rounded-2xl bg-fg/[.03] border border-line px-4 py-3">
            <div className="text-[11px] uppercase tracking-wider text-fg-3">{m.label}</div>
            <div className="text-lg font-semibold mt-0.5 tabular-nums truncate">{f?.restricted ? <span className="text-fg-3 text-sm inline-flex items-center gap-1"><Lock className="size-3" />Restricted</span> : text}</div>
          </motion.div>
        );
      })}
    </div>
  );
}

function Details({ def, data, onSaved }: { def: Def; data: RecordResp; onSaved: () => void }) {
  const r = data.record;
  const { data: me } = useMe();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, unknown>>(r.data);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!editing) setValues(r.data);
  }, [r, editing]);
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      await patch(`/objects/${def.apiName}/records/${r.id}`, toPayload(def, values, r.data), r.version);
      toast.success('Saved');
      setEditing(false);
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) toast.error('Someone else changed this record. Reloaded the latest version.', { description: 'Your edits were kept in the form.' });
      if (e instanceof ApiError && e.body.errors?.length) {
        setErrors(Object.fromEntries(e.body.errors.map((x) => [x.field ?? '_', x.message])));
        toast.error(e.body.errors.map((x) => x.message).join('\n'));
      } else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-6">
      <div className="flex justify-end gap-2 -mt-2 mb-2">
        {editing ? (
          <>
            <Button variant="ghost" icon={<X className="size-4" />} onClick={() => { setEditing(false); setErrors({}); }}>Cancel</Button>
            <Button loading={busy} icon={<Save className="size-4" />} onClick={save}>Save</Button>
          </>
        ) : data.permissions.update ? (
          <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>
        ) : (
          <span className="text-xs text-fg-3 inline-flex items-center gap-1"><Lock className="size-3" />{data.permissions.locked ? 'Locked in this state' : r.pending_approval_id ? 'Locked while approval is pending' : 'Read only'}</span>
        )}
      </div>
      {editing ? (
        <RecordForm def={def} values={values} errors={errors} refs={data.refs} status={r.status} mode="edit" onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} me={me ? { id: me.id, roles: me.roles } : undefined} />
      ) : (
        <div className="space-y-7">
          {def.layout.sections.map((s) => {
            const fields = s.fields.map((k) => def.fields.find((f) => f.key === k)).filter((f): f is NonNullable<typeof f> => !!f);
            if (!fields.length) return null;
            return (
              <div key={s.id}>
                <div className="text-[11px] uppercase tracking-widest font-semibold text-fg-3 mb-3">{s.title}</div>
                <div className={cn('grid gap-x-6 gap-y-4', s.columns === 1 ? 'grid-cols-1' : s.columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
                  {fields.map((f) => (
                    <div key={f.key} className={cn(['long_text', 'rich_text', 'json'].includes(f.type) && 'sm:col-span-full')}>
                      <div className="text-xs text-fg-3 mb-1 flex items-center gap-1">
                        {f.label}
                        {f.type === 'formula' && <span className="text-[9px] px-1 rounded bg-accent/15 text-accent font-mono">fx</span>}
                        {f.type === 'rollup' && <span className="text-[9px] px-1 rounded bg-cyan-500/15 text-cyan-400 font-mono">Σ</span>}
                      </div>
                      <div className="text-sm break-words"><FieldValue f={f} v={r.data[f.key]} refs={data.refs} /></div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function TransitionDialog({ def, t, rec, refs, onClose, onRun }: { def: Def; t: TransitionInfo; rec: Rec; refs: Refs; onClose: () => void; onRun: (t: TransitionInfo, comment?: string, values?: Record<string, unknown>) => Promise<void> }) {
  const [comment, setComment] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>(() => Object.fromEntries((t.requiredFields ?? []).map((k) => [k, rec.data[k] ?? null])));
  const [busy, setBusy] = useState(false);
  const fields = (t.requiredFields ?? []).map((k) => def.fields.find((f) => f.key === k)).filter((f): f is NonNullable<typeof f> => !!f);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.label}
      icon={t.approvalPolicy ? <ShieldCheck className="size-5 text-amber-400" /> : <GitBranch className="size-5 text-accent" />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={t.variant === 'danger' ? 'danger' : 'primary'} loading={busy} disabled={t.requireComment && !comment.trim()} onClick={async () => { setBusy(true); await onRun(t, comment || undefined, fields.length ? values : undefined); setBusy(false); }}>
            {t.approvalPolicy ? 'Submit for approval' : t.label}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-fg-2">
          Moves <b>{rec.name}</b> to <StatusBadge states={def.workflow?.states} status={t.to} />.
          {t.approvalPolicy && ' An approval policy applies — the change commits when approvers sign off.'}
        </p>
        {fields.map((f) => (
          <div key={f.key}>
            <Label required>{f.label}</Label>
            <FieldInput f={f} value={values[f.key]} refs={refs} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
          </div>
        ))}
        <div>
          <Label required={t.requireComment}>Comment</Label>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} placeholder={t.requireComment ? 'A reason is required' : 'Optional'} />
        </div>
      </div>
    </Dialog>
  );
}

function ApprovalsCard({ approvals, onChange }: { approvals: Approval[]; onChange: () => void }) {
  const { data: me } = useMe();
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (task: ApprovalTask, decision: 'approve' | 'reject') => {
    const comment = decision === 'reject' ? prompt('Reason for rejection?') ?? undefined : undefined;
    if (decision === 'reject' && !comment) return;
    setBusy(task.id);
    try {
      await post(`/approvals/tasks/${task.id}/decide`, { decision, comment }, true);
      toast.success(decision === 'approve' ? 'Approved' : 'Rejected');
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold flex items-center gap-2 mb-4"><ShieldCheck className="size-4 text-accent" /> Approvals</h3>
      <div className="space-y-5">
        {approvals.slice(0, 3).map((a) => (
          <div key={a.id}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">{a.policy.name}</span>
              <Badge color={a.status === 'approved' ? '#22c55e' : a.status === 'rejected' ? '#f43f5e' : a.status === 'pending' ? '#f59e0b' : '#64748b'}>{a.status}</Badge>
            </div>
            <div className="text-[11px] text-fg-3 mt-0.5">Requested by {a.requested_by_name} · {fmtRelative(a.requested_at)}</div>
            <div className="mt-3 space-y-2 relative pl-4 border-l border-line">
              {a.tasks.map((t) => (
                <div key={t.id} className="relative">
                  <span className={cn('absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-4 ring-panel', t.status === 'approved' ? 'bg-emerald-400' : t.status === 'rejected' ? 'bg-rose-400' : t.status === 'pending' ? 'bg-amber-400 animate-pulse' : 'bg-fg-3')} />
                  <div className="flex items-center gap-2">
                    <Avatar name={t.approver_name} color={t.avatar_color} size={22} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs truncate">{t.approver_name}</div>
                      <div className="text-[10px] text-fg-3">{t.step_name} · {t.status}{t.decided_by_name && t.decided_by_name !== t.approver_name ? ` by ${t.decided_by_name}` : ''}</div>
                    </div>
                    {t.status === 'approved' ? <CheckCircle2 className="size-4 text-emerald-400" /> : t.status === 'rejected' ? <XCircle className="size-4 text-rose-400" /> : <Clock className="size-4 text-fg-3" />}
                  </div>
                  {t.comment && <div className="text-[11px] text-fg-2 mt-1 ml-8 italic">“{t.comment}”</div>}
                  {t.status === 'pending' && a.status === 'pending' && t.approver_id === me?.id && (
                    <div className="flex gap-2 mt-2 ml-8">
                      <Button size="sm" variant="success" loading={busy === t.id} onClick={() => decide(t, 'approve')}>Approve</Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(t, 'reject')}>Reject</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Comments({ api, id }: { api: string; id: string }) {
  const { data } = useQuery<{ comments: { id: string; body: string; at: string; actor_name: string; actor_color: string }[] }>({ queryKey: ['timeline', api, id], queryFn: () => get(`/objects/${api}/records/${id}/timeline`) });
  const [body, setBody] = useState('');
  const qc = useQueryClient();
  const send = async () => {
    if (!body.trim()) return;
    try {
      await post(`/objects/${api}/records/${id}/comments`, { body });
      setBody('');
      qc.invalidateQueries({ queryKey: ['timeline', api, id] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold flex items-center gap-2 mb-3"><MessageSquare className="size-4 text-accent" /> Discussion</h3>
      <div className="relative">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} rows={2} placeholder="Comment… use @name to mention" className="pr-10" />
        <button onClick={send} className="absolute right-2 bottom-2 p-1.5 rounded-lg text-accent hover:bg-accent/10" aria-label="Send"><Send className="size-4" /></button>
      </div>
      <div className="mt-4 space-y-3 max-h-[420px] overflow-y-auto">
        <AnimatePresence initial={false}>
          {(data?.comments ?? []).map((c) => (
            <motion.div key={c.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2.5">
              <Avatar name={c.actor_name} color={c.actor_color} size={26} />
              <div className="min-w-0">
                <div className="text-xs"><span className="font-medium">{c.actor_name}</span> <span className="text-fg-3">{fmtRelative(c.at)}</span></div>
                <div className="text-sm text-fg-2 whitespace-pre-wrap break-words">{c.body.split(/(@[A-Za-z]+(?: [A-Za-z]+)?)/g).map((p, i) => (p.startsWith('@') ? <span key={i} className="text-accent font-medium">{p}</span> : p))}</div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {data && !data.comments.length && <div className="text-xs text-fg-3 text-center py-4">No comments yet.</div>}
      </div>
    </Card>
  );
}

function Related({ api, id }: { api: string; id: string }) {
  const { data: defs = [] } = useDefs();
  const { data: me } = useMe();
  const { data, isLoading } = useQuery<{ object: string; label: string; icon: string; color: string; via: string[]; total: number; items: Rec[]; refs: Refs }[]>({ queryKey: ['related', api, id], queryFn: () => get(`/objects/${api}/records/${id}/related`) });
  const [creating, setCreating] = useState<{ def: Def; via: string } | null>(null);
  const qc = useQueryClient();
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!data?.length) return <Empty title="Nothing related yet" />;
  return (
    <div className="space-y-4">
      {data.map((g, gi) => {
        const d = defs.find((x) => x.apiName === g.object);
        if (!d) return null;
        const cols = columnsFor(d).slice(0, 4);
        const canCreate = me?.objects[g.object]?.create && me.objects[g.object].create !== 'none';
        return (
          <motion.div key={g.object} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: gi * 0.04 } }}>
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-3 border-b border-line">
                <span className="size-7 rounded-lg grid place-items-center" style={{ background: `${g.color}22`, color: g.color }}><Icon name={g.icon} className="size-3.5" /></span>
                <span className="font-medium text-sm">{g.label}</span>
                <span className="text-xs text-fg-3">{g.total}</span>
                {canCreate && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setCreating({ def: d, via: g.via[0] })}>+ New</Button>}
              </div>
              {g.items.length ? (
                <table className="w-full text-sm">
                  <tbody>
                    {g.items.map((r) => (
                      <tr key={r.id} className="border-b border-line/60 last:border-0 hover:bg-fg/[.03]">
                        <td className="px-5 py-2"><Link to={`/o/${g.object}/${r.id}`} className="hover:text-accent font-medium">{r.name}</Link></td>
                        {d.workflow && <td className="px-3 py-2"><StatusBadge states={d.workflow.states} status={r.status} /></td>}
                        {cols.map((c) => <td key={c.key} className="px-3 py-2 text-fg-2 truncate max-w-[180px]"><FieldValue f={c} v={r.data[c.key]} refs={g.refs} compact /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="px-5 py-4 text-xs text-fg-3">None yet.</div>
              )}
            </Card>
          </motion.div>
        );
      })}
      {creating && <NewRecordDrawer def={creating.def} open onClose={() => setCreating(null)} initial={{ [creating.via]: id }} onCreated={() => qc.invalidateQueries({ queryKey: ['related', api, id] })} />}
    </div>
  );
}

function Timeline({ api, id, def }: { api: string; id: string; def: Def }) {
  const { data } = useQuery<{ events: { id: number; at: string; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; meta: Record<string, unknown> | null; actor_name: string; actor_color: string; on_behalf_name?: string; channel: string }[] }>({ queryKey: ['timeline', api, id], queryFn: () => get(`/objects/${api}/records/${id}/timeline`) });
  useUsers();
  if (!data) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <Card className="p-6">
      <div className="relative pl-6 border-l border-line space-y-5">
        {data.events.map((e, i) => {
          const changed = e.after && e.before ? Object.keys(e.after).filter((k) => JSON.stringify(e.after![k]) !== JSON.stringify(e.before![k])) : [];
          return (
            <motion.div key={e.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0, transition: { delay: Math.min(i * 0.02, 0.4) } }} className="relative">
              <span className="absolute -left-[31px] top-0.5"><Avatar name={e.actor_name ?? 'System'} color={e.actor_color} size={18} /></span>
              <div className="text-sm">
                <span className="font-medium">{e.actor_name ?? 'System'}</span>{' '}
                <span className="text-fg-2">{e.action.replace(/[._]/g, ' ')}</span>
                {e.on_behalf_name && <span className="text-fg-3"> on behalf of {e.on_behalf_name}</span>}
                <span className="text-fg-3 text-xs ml-2">{fmtRelative(e.at)} · {e.channel}</span>
              </div>
              {e.meta && typeof e.meta === 'object' && ('transition' in e.meta || 'comment' in e.meta) && (
                <div className="text-xs text-fg-3 mt-0.5">{String((e.meta as Record<string, unknown>).transition ?? '')} {(e.meta as Record<string, unknown>).comment ? `— “${String((e.meta as Record<string, unknown>).comment)}”` : ''}</div>
              )}
              {changed.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {changed.slice(0, 8).map((k) => {
                    const f = def.fields.find((x) => x.key === k);
                    return (
                      <div key={k} className="text-xs flex flex-wrap items-center gap-1.5">
                        <span className="text-fg-3">{f?.label ?? k}</span>
                        <span className="line-through text-rose-400/80"><FieldValue f={f} v={e.before![k]} compact /></span>
                        <span className="text-fg-3">→</span>
                        <span className="text-emerald-400"><FieldValue f={f} v={e.after![k]} compact /></span>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </Card>
  );
}
