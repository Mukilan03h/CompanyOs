import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, FileClock, Fingerprint, Radio, ShieldX, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { get } from '@/lib/api';
import { cn, fmtRelative } from '@/lib/format';
import { useDefs } from '@/lib/meta';
import { Avatar, Badge, Button, Card, Input, PageHeader, Select, Tabs } from '@/components/ui';

interface AuditRow { id: number; at: string; action: string; object_api_name?: string; record_id?: string; record_name?: string; before: unknown; after: unknown; meta: unknown; channel: string; request_id: string; hash: string; prev_hash: string; actor_name?: string; actor_color?: string; on_behalf_name?: string }

export default function AuditExplorer() {
  const [tab, setTab] = useState<'audit' | 'events' | 'access'>('audit');
  return (
    <div className="space-y-5">
      <PageHeader title="Audit & events" subtitle="Append-only, hash-chained per day. Tampering with any row breaks the chain and is detected." icon={<FileClock />} />
      <Tabs layoutId="audit-tabs" value={tab} onChange={setTab} tabs={[{ key: 'audit', label: 'Audit trail', icon: <Fingerprint className="size-3.5" /> }, { key: 'events', label: 'Event outbox', icon: <Radio className="size-3.5" /> }, { key: 'access', label: 'Access denials', icon: <ShieldX className="size-3.5" /> }]} />
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          {tab === 'audit' ? <AuditTab /> : tab === 'events' ? <EventsTab /> : <AccessTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function AuditTab() {
  const { data: defs = [] } = useDefs();
  const [object, setObject] = useState('');
  const [action, setAction] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const qs = new URLSearchParams({ limit: '200' });
  if (object) qs.set('object', object);
  if (action) qs.set('action', action);
  const { data = [] } = useQuery<AuditRow[]>({ queryKey: ['audit', object, action], queryFn: () => get(`/audit?${qs}`) });
  const [verify, setVerify] = useState<{ day: string; ok: boolean; rows: number; brokenAt?: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <Select className="w-56" value={object} onChange={(e) => setObject(e.target.value)}><option value="">All objects</option>{defs.map((d) => <option key={d.apiName} value={d.apiName}>{d.pluralLabel}</option>)}</Select>
        <Input className="w-56" placeholder="Action prefix, e.g. transition" value={action} onChange={(e) => setAction(e.target.value)} />
        <Button className="ml-auto" variant="secondary" loading={busy} icon={<Fingerprint className="size-4" />} onClick={async () => { setBusy(true); setVerify(await get('/audit/verify')); setBusy(false); }}>Verify hash chain</Button>
      </div>
      <AnimatePresence>
        {verify && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex flex-wrap gap-2">
            {verify.map((v, i) => (
              <motion.div key={v.day} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1, transition: { delay: i * 0.04 } }} className={cn('flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border', v.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/15 text-rose-300')}>
                {v.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}{v.day} · {v.rows} rows{!v.ok && v.brokenAt ? ` · broken at #${v.brokenAt}` : ''}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <Card className="overflow-hidden">
        {data.map((r) => (
          <div key={r.id} className="border-b border-line/60 last:border-0">
            <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full flex items-center gap-3 px-5 py-2.5 text-left hover:bg-fg/[.03]">
              <span className="text-[11px] font-mono text-fg-3 w-12">#{r.id}</span>
              <Avatar name={r.actor_name ?? 'System'} color={r.actor_color} size={22} />
              <span className="text-sm"><b className="font-medium">{r.actor_name ?? 'System'}</b> <span className="text-fg-2">{r.action}</span> {r.record_name && (r.object_api_name && r.record_id ? <Link onClick={(e) => e.stopPropagation()} to={`/o/${r.object_api_name}/${r.record_id}`} className="text-accent hover:underline">{r.record_name}</Link> : r.record_name)}</span>
              {r.on_behalf_name && <Badge color="#f59e0b">for {r.on_behalf_name}</Badge>}
              <span className="ml-auto text-[11px] text-fg-3 whitespace-nowrap">{r.channel} · {fmtRelative(r.at)}</span>
              <span className="text-[10px] font-mono text-fg-3 hidden md:inline">{r.hash.slice(0, 10)}…</span>
            </button>
            <AnimatePresence>
              {open === r.id && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                  <div className="px-5 pb-4 grid md:grid-cols-3 gap-3 text-[11px] font-mono">
                    <pre className="rounded-lg bg-fg/[.04] p-3 overflow-auto max-h-64">{JSON.stringify(r.before, null, 2) ?? 'null'}</pre>
                    <pre className="rounded-lg bg-fg/[.04] p-3 overflow-auto max-h-64">{JSON.stringify(r.after, null, 2) ?? 'null'}</pre>
                    <div className="rounded-lg bg-fg/[.04] p-3 space-y-1 break-all"><div>meta: {JSON.stringify(r.meta)}</div><div>request: {r.request_id}</div><div>prev: {r.prev_hash}</div><div>hash: {r.hash}</div></div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </Card>
    </div>
  );
}

function EventsTab() {
  const { data = [] } = useQuery<{ id: string; type: string; occurred_at: string; aggregate_id?: string; actor_name?: string; published_at?: string; last_error?: string; payload: unknown }[]>({ queryKey: ['events'], queryFn: () => get('/events') });
  return (
    <Card className="overflow-hidden">
      {data.map((e) => (
        <div key={e.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-line/60 last:border-0 text-sm">
          <span className={cn('size-2 rounded-full', e.last_error ? 'bg-rose-400' : e.published_at ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse')} />
          <span className="font-mono text-xs text-accent">{e.type}</span>
          <span className="text-fg-3 text-xs">{e.actor_name ?? 'system'}</span>
          {e.last_error && <span className="text-xs text-rose-400 truncate">{e.last_error}</span>}
          <span className="ml-auto text-[11px] text-fg-3">{fmtRelative(e.occurred_at)}</span>
        </div>
      ))}
    </Card>
  );
}

function AccessTab() {
  const { data = [] } = useQuery<{ id: number; at: string; action: string; object?: string; decision: string; reason?: string; actor_name?: string }[]>({ queryKey: ['access-log'], queryFn: () => get('/access-log') });
  return (
    <Card className="overflow-hidden">
      {data.length ? data.map((a) => (
        <div key={a.id} className="flex items-center gap-3 px-5 py-2.5 border-b border-line/60 last:border-0 text-sm">
          <ShieldX className={cn('size-4', a.decision === 'deny' ? 'text-rose-400' : 'text-emerald-400')} />
          <span className="font-medium">{a.actor_name ?? '—'}</span>
          <span className="text-fg-2">{a.action} {a.object}</span>
          <span className="text-xs text-fg-3 truncate">{a.reason}</span>
          <span className="ml-auto text-[11px] text-fg-3">{fmtRelative(a.at)}</span>
        </div>
      )) : <div className="p-8 text-center text-sm text-fg-3">No access events recorded.</div>}
    </Card>
  );
}
