import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCircle2, Inbox, Send, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { get, post } from '@/lib/api';
import { cn, fmtMoney, fmtNum, fmtRelative, isMoneyVal } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { Avatar, Badge, Button, Card, Empty, PageHeader, Tabs, Textarea } from '@/components/ui';
import type { InboxItem } from './Home';

export default function Approvals() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'inbox' | 'requested'>('inbox');
  const { data: inbox = [], isLoading } = useQuery<InboxItem[]>({ queryKey: ['inbox'], queryFn: () => get('/approvals/inbox') });
  const { data: requested = [] } = useQuery<{ id: string; status: string; requested_at: string; policy_name: string; transition_label: string; record_id: string; record_name: string; object_api_name: string }[]>({ queryKey: ['requested'], queryFn: () => get('/approvals/requested') });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const current = inbox.find((i) => i.task_id === focus) ?? inbox[0];
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['inbox'] });
    qc.invalidateQueries({ queryKey: ['requested'] });
    qc.invalidateQueries({ queryKey: ['records'] });
  };
  const decide = async (ids: string[], decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !comment.trim()) return toast.error('Add a comment explaining the rejection');
    setBusy(true);
    try {
      const res = await post<{ id: string; error?: string }[]>('/approvals/bulk', { taskIds: ids, decision, comment: comment || undefined });
      const failed = res.filter((r) => r.error);
      if (failed.length) toast.error(failed.map((f) => f.error).join('\n'));
      const ok = res.length - failed.length;
      if (ok) toast.success(`${ok} ${decision === 'approve' ? 'approved' : 'rejected'}`);
      setSel(new Set());
      setComment('');
      setFocus(null);
      refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Approvals" subtitle="Everything waiting on your decision — with the full context to decide in seconds." icon={<Inbox />} />
      <Tabs layoutId="apr-tabs" value={tab} onChange={setTab} tabs={[{ key: 'inbox', label: 'Inbox', count: inbox.length }, { key: 'requested', label: 'Requested by me', icon: <Send className="size-3.5" /> }]} />
      {tab === 'requested' ? (
        <Card className="overflow-hidden">
          {requested.length ? (
            requested.map((r) => (
              <Link key={r.id} to={`/o/${r.object_api_name}/${r.record_id}`} className="flex items-center gap-3 px-5 py-3 border-b border-line last:border-0 hover:bg-fg/[.03]">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{r.record_name}</div>
                  <div className="text-xs text-fg-3">{r.policy_name} · {r.transition_label} · {fmtRelative(r.requested_at)}</div>
                </div>
                <Badge color={r.status === 'approved' ? '#22c55e' : r.status === 'rejected' ? '#f43f5e' : r.status === 'pending' ? '#f59e0b' : '#64748b'}>{r.status}</Badge>
              </Link>
            ))
          ) : (
            <Empty title="You have not requested any approvals" />
          )}
        </Card>
      ) : isLoading ? null : !inbox.length ? (
        <Empty title="Inbox zero" icon={<CheckCircle2 className="text-emerald-400" />}>Nothing needs your approval right now.</Empty>
      ) : (
        <div className="grid lg:grid-cols-[400px_1fr] gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 px-1 text-xs text-fg-3">
              <input type="checkbox" className="accent-violet-500" checked={sel.size === inbox.length} onChange={(e) => setSel(e.target.checked ? new Set(inbox.map((i) => i.task_id)) : new Set())} />
              Select all
              <AnimatePresence>
                {sel.size > 0 && (
                  <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="ml-auto flex gap-2">
                    <Button size="sm" variant="success" loading={busy} icon={<Check className="size-3.5" />} onClick={() => decide([...sel], 'approve')}>Approve {sel.size}</Button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <AnimatePresence initial={false}>
              {inbox.map((a) => (
                <motion.div key={a.task_id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40, height: 0 }}>
                  <div onClick={() => setFocus(a.task_id)} className={cn('flex gap-3 p-3 rounded-2xl border cursor-pointer transition', current?.task_id === a.task_id ? 'border-accent/50 bg-accent/[.07]' : 'border-line hover:bg-fg/[.03]')}>
                    <input type="checkbox" className="accent-violet-500 mt-1" checked={sel.has(a.task_id)} onClick={(e) => e.stopPropagation()} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(a.task_id); else n.delete(a.task_id); setSel(n); }} />
                    <div className="size-9 rounded-xl grid place-items-center shrink-0" style={{ background: `${a.object_color}22`, color: a.object_color }}><Icon name={a.object_icon} className="size-4" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{a.record_name}</div>
                      <div className="text-xs text-fg-3 truncate">{a.transition_label} · {a.step_name}</div>
                      <div className="text-[11px] text-fg-3 mt-1 flex items-center gap-1.5"><Avatar name={a.requested_by_name} color={a.requested_by_color} size={16} />{a.requested_by_name} · {fmtRelative(a.requested_at)}</div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {current && (
            <AnimatePresence mode="wait">
              <motion.div key={current.task_id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Card className="p-6 sticky top-4">
                  <div className="flex items-start gap-3">
                    <div className="size-12 rounded-2xl grid place-items-center" style={{ background: `${current.object_color}22`, color: current.object_color }}><Icon name={current.object_icon} className="size-6" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-fg-3">{current.object_label} {current.record_number && <span className="font-mono">· {current.record_number}</span>}</div>
                      <Link to={`/o/${current.object_api_name}/${current.record_id}`} className="text-xl font-semibold hover:text-accent">{current.record_name}</Link>
                      <div className="text-sm text-fg-2 mt-1">{current.policy_name} → <b>{current.transition_label}</b> · step “{current.step_name}”</div>
                    </div>
                  </div>
                  {current.comment && <div className="mt-4 p-3 rounded-xl bg-fg/[.04] text-sm text-fg-2 italic">“{current.comment}” — {current.requested_by_name}</div>}
                  <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">
                    {current.metrics.map((m) => {
                      const v = current.data[m.expr];
                      if (v === undefined) return null;
                      return (
                        <div key={m.label} className="rounded-xl border border-line px-3 py-2.5">
                          <div className="text-[10px] uppercase tracking-wider text-fg-3">{m.label}</div>
                          <div className="font-semibold tabular-nums mt-0.5">{isMoneyVal(v) ? fmtMoney(v) : m.format === 'percent' ? `${fmtNum(v, 1)}%` : String(v ?? '—')}</div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-5">
                    <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (required to reject)" />
                  </div>
                  <div className="mt-4 flex gap-2 justify-end">
                    <Button variant="ghost" icon={<X className="size-4" />} loading={busy} onClick={() => decide([current.task_id], 'reject')}>Reject</Button>
                    <Button variant="success" icon={<Check className="size-4" />} loading={busy} onClick={() => decide([current.task_id], 'approve')}>Approve</Button>
                  </div>
                  <p className="text-[11px] text-fg-3 mt-3">Four-eyes enforced: you can never approve your own request. Decisions are hash-chained in the audit log.</p>
                </Card>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      )}
    </div>
  );
}
