import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Activity, AlertTriangle, Boxes, CheckCircle2, Database, Download, FileClock, Radio, Upload } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { get, post } from '@/lib/api';
import { useDefs } from '@/lib/meta';
import { AnimatedNumber, Button, Card, PageHeader, rise, stagger } from '@/components/ui';

interface Health {
  issues: { object: string; level: string; message: string; path?: string }[];
  records: Record<string, number>;
  events: { pending: number; failed: number; total: number };
  auditRows: number;
  drafts: string[];
  db: string;
}

export default function AdminHealth() {
  const { data } = useQuery<Health>({ queryKey: ['admin-health'], queryFn: () => get('/admin/health') });
  const { data: defs = [] } = useDefs();
  const file = useRef<HTMLInputElement>(null);
  const exportPkg = async () => {
    const pkg = await get('/meta/package');
    const url = URL.createObjectURL(new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `scos-config-${new Date().toISOString().slice(0, 10)}.json` }).click();
    toast.success('Configuration package exported');
  };
  const importPkg = async (f: File) => {
    try {
      const pkg = JSON.parse(await f.text());
      const preview = await post<{ apiName: string; exists: boolean; diff: unknown[] }[]>('/meta/package/preview', pkg);
      const changed = preview.filter((p) => !p.exists || p.diff.length);
      if (!changed.length) return toast.info('Package matches current configuration — nothing to import');
      if (!confirm(`Import will change ${changed.length} object(s):\n${changed.map((c) => `• ${c.apiName} (${c.exists ? `${c.diff.length} changes` : 'new'})`).join('\n')}\n\nContinue?`)) return;
      await post('/meta/package/import', pkg);
      toast.success('Package imported and published');
      location.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const total = Object.values(data?.records ?? {}).reduce((a, b) => a + b, 0);
  const stats = [
    { label: 'Objects', value: defs.length, icon: <Boxes />, to: '/admin/objects' },
    { label: 'Records', value: total, icon: <Database /> },
    { label: 'Audit entries', value: data?.auditRows ?? 0, icon: <FileClock />, to: '/admin/audit' },
    { label: 'Events emitted', value: data?.events.total ?? 0, icon: <Radio />, to: '/admin/audit' },
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Studio"
        subtitle="Configure the company OS without code. Every change is versioned, diffable and reversible."
        icon={<Activity />}
        actions={
          <>
            <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importPkg(e.target.files[0])} />
            <Button variant="ghost" icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>Import package</Button>
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={exportPkg}>Export config</Button>
          </>
        }
      />
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <motion.div key={s.label} variants={rise}>
            <Card spotlight className="p-5">
              <div className="text-fg-3 [&>svg]:size-4">{s.icon}</div>
              <div className="text-[24px] font-semibold mt-3"><AnimatedNumber value={s.value} format={(n) => Math.round(n).toLocaleString('en-IN')} /></div>
              <div className="text-[12px] text-fg-3 mt-1">{s.to ? <Link to={s.to} className="hover:underline underline-offset-2">{s.label} →</Link> : s.label}</div>
            </Card>
          </motion.div>
        ))}
      </motion.div>
      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h3 className="font-semibold text-[13px] mb-3 flex items-center gap-2">{data?.issues.length ? <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" /> : <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />} Configuration health</h3>
          {data?.issues.length ? (
            <div className="space-y-2">{data.issues.map((i, k) => <div key={k} className="text-[13px]"><Link className="text-accent" to={`/admin/objects/${i.object}`}>{i.object}</Link> <span className="text-fg-2">{i.message}</span></div>)}</div>
          ) : (
            <p className="text-[13px] text-fg-2">All {defs.length} object definitions validate: no dangling references, broken expressions or unreachable states.</p>
          )}
          {!!data?.drafts.length && <div className="mt-4 text-[13px] text-amber-600 dark:text-amber-400">Unpublished drafts: {data.drafts.map((d) => <Link key={d} className="underline mr-2" to={`/admin/objects/${d}`}>{d}</Link>)}</div>}
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold text-[13px] mb-3">Runtime</h3>
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div className="text-fg-3">Database</div><div>{data?.db === 'pg' ? 'PostgreSQL' : 'PGlite (embedded Postgres)'}</div>
            <div className="text-fg-3">Outbox pending</div><div>{data?.events.pending ?? '—'}</div>
            <div className="text-fg-3">Delivery failures</div><div className={data?.events.failed ? 'text-rose-600 dark:text-rose-400' : ''}>{data?.events.failed ?? '—'}</div>
          </div>
        </Card>
      </div>
      <Card className="p-5">
        <h3 className="font-semibold text-[13px] mb-3">Records per object</h3>
        <div className="space-y-2">
          {defs.map((d) => {
            const n = data?.records[d.apiName] ?? 0;
            const max = Math.max(1, ...Object.values(data?.records ?? {}));
            return (
              <div key={d.apiName} className="flex items-center gap-3 text-[13px]">
                <Link to={`/admin/objects/${d.apiName}`} className="w-40 truncate hover:underline underline-offset-2">{d.pluralLabel}</Link>
                <div className="flex-1 h-1.5 rounded-full bg-bg-2 overflow-hidden"><div className="h-full rounded-full bg-fg-3" style={{ width: `${(n / max) * 100}%` }} /></div>
                <div className="w-10 text-right tabular-nums text-fg-2">{n}</div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
