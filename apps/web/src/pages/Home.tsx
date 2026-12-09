import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, Inbox, LayoutDashboard } from 'lucide-react';
import { Link } from 'react-router';
import { get } from '@/lib/api';
import { fmtRelative } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { useDefs, useMe } from '@/lib/meta';
import { Avatar, Badge, Card, Empty, PageHeader, Skeleton, rise, stagger } from '@/components/ui';
import { Widget, type WidgetDef } from '@/components/Widget';
import { StatusBadge } from '@/components/fields';

export interface Dashboard {
  id: string;
  name: string;
  roles: string[];
  owner_id: string;
  widgets: WidgetDef[];
}
export interface InboxItem {
  task_id: string;
  step_name: string;
  approval_id: string;
  policy_name: string;
  transition_label: string;
  requested_at: string;
  comment?: string;
  requested_by_name: string;
  requested_by_color: string;
  record_id: string;
  record_name: string;
  record_number?: string;
  object_api_name: string;
  status: string;
  data: Record<string, unknown>;
  object_label: string;
  object_icon: string;
  object_color: string;
  metrics: { label: string; expr: string; format?: string }[];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const { data: me } = useMe();
  const { data: defs = [] } = useDefs();
  const { data: boards, isLoading } = useQuery<Dashboard[]>({ queryKey: ['dashboards'], queryFn: () => get('/dashboards') });
  const { data: inbox = [] } = useQuery<InboxItem[]>({ queryKey: ['inbox'], queryFn: () => get('/approvals/inbox'), enabled: !me?.portal });
  if (!me) return null;
  if (me.portal) return <PortalHome />;
  const board = boards?.find((b) => b.roles.some((r) => me.roles.includes(r))) ?? boards?.[0];
  const first = me.name.split(' ')[0];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={
          <>
            {greeting()}, <span className="text-gradient">{first}</span>
          </>
        }
        subtitle={`${me.roleDefs.map((r) => r.label).join(' · ')} — here is what needs you today.`}
      />

      <div className="grid lg:grid-cols-[1fr_360px] gap-6">
        <div className="space-y-4 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-fg-2 flex items-center gap-2">
              <LayoutDashboard className="size-4" /> {board?.name ?? 'Dashboard'}
            </h2>
            <Link to="/dashboards" className="text-xs text-accent hover:underline inline-flex items-center gap-1">
              All dashboards <ArrowRight className="size-3" />
            </Link>
          </div>
          {isLoading ? (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-32 rounded-2xl" />
              ))}
            </div>
          ) : board ? (
            <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              {board.widgets.map((w) => (
                <motion.div key={w.id} variants={rise} className={w.w === 2 ? 'col-span-2' : w.w === 4 ? 'col-span-full' : ''}>
                  <Widget w={w} />
                </motion.div>
              ))}
            </motion.div>
          ) : (
            <Empty title="No dashboard yet" icon={<LayoutDashboard />}>
              Create one from Dashboards.
            </Empty>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Inbox className="size-4 text-accent" /> Waiting on you
              </h2>
              {inbox.length > 0 && <Badge color="#f43f5e">{inbox.length}</Badge>}
            </div>
            {inbox.length === 0 ? (
              <div className="py-8 text-center text-sm text-fg-3">
                <CheckCircle2 className="size-8 mx-auto mb-2 text-emerald-400" />
                Inbox zero. Nicely done.
              </div>
            ) : (
              <div className="space-y-1">
                {inbox.slice(0, 6).map((a, i) => (
                  <motion.div key={a.task_id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.05 } }}>
                    <Link to="/approvals" className="flex items-center gap-3 p-2 -mx-2 rounded-xl hover:bg-fg/[.04]">
                      <div className="size-8 rounded-lg grid place-items-center shrink-0" style={{ background: `${a.object_color}22`, color: a.object_color }}>
                        <Icon name={a.object_icon} className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm truncate">{a.record_name}</div>
                        <div className="text-[11px] text-fg-3 truncate">
                          {a.transition_label} · {a.requested_by_name} · {fmtRelative(a.requested_at)}
                        </div>
                      </div>
                    </Link>
                  </motion.div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold mb-3">Jump to</h2>
            <div className="grid grid-cols-2 gap-2">
              {defs
                .filter((d) => me.objects[d.apiName]?.read !== 'none')
                .slice(0, 10)
                .map((d) => (
                  <Link key={d.apiName} to={`/o/${d.apiName}`} className="flex items-center gap-2 p-2 rounded-xl hover:bg-fg/[.04] text-sm">
                    <span className="size-7 rounded-lg grid place-items-center" style={{ background: `${d.color}22`, color: d.color }}>
                      <Icon name={d.icon} className="size-3.5" />
                    </span>
                    <span className="truncate">{d.pluralLabel}</span>
                  </Link>
                ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** Customer portal (§5.12): only records shared with the user's account; the policy engine decides. */
function PortalHome() {
  const { data: me } = useMe();
  const { data: defs = [] } = useDefs();
  const visible = defs.filter((d) => me?.objects[d.apiName]?.read !== 'none');
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Customer portal" title={<>Welcome, <span className="text-gradient">{me?.name.split(' ')[0]}</span></>} subtitle="Your projects, milestones awaiting acceptance and invoices — in one place." />
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visible.map((d) => (
          <PortalList key={d.apiName} api={d.apiName} />
        ))}
      </div>
    </div>
  );
}

function PortalList({ api }: { api: string }) {
  const { data: defs = [] } = useDefs();
  const def = defs.find((d) => d.apiName === api);
  const { data } = useQuery<{ items: { id: string; name: string; number?: string; status: string }[] }>({ queryKey: ['records', api, 'portal'], queryFn: () => get(`/objects/${api}/records?limit=8`) });
  if (!def) return null;
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-3">
        <span className="size-8 rounded-lg grid place-items-center" style={{ background: `${def.color}22`, color: def.color }}>
          <Icon name={def.icon} className="size-4" />
        </span>
        <Link to={`/o/${api}`} className="font-semibold hover:underline">
          {def.pluralLabel}
        </Link>
      </div>
      {(data?.items ?? []).map((r) => (
        <Link key={r.id} to={`/o/${api}/${r.id}`} className="flex items-center gap-2 py-2 border-t border-line text-sm hover:text-accent">
          <span className="truncate flex-1">{r.name}</span>
          <StatusBadge states={def.workflow?.states} status={r.status} />
        </Link>
      ))}
      {data && !data.items.length && <div className="text-sm text-fg-3">Nothing shared yet.</div>}
    </Card>
  );
}

export { Avatar };
