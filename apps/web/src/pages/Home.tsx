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
        title={`${greeting()}, ${first}`}
        subtitle={me.roleDefs.map((r) => r.label).join(', ')}
      />

      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <div className="space-y-4 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">{board?.name ?? 'Dashboard'}</h2>
            <Link to="/dashboards" className="text-[12.5px] text-fg-2 hover:text-fg inline-flex items-center gap-1">
              All dashboards <ArrowRight className="size-3" />
            </Link>
          </div>
          {isLoading ? (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-32 rounded-lg" />
              ))}
            </div>
          ) : board ? (
            <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 xl:grid-cols-4 gap-3">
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
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-4 h-10 border-b border-line">
              <h2 className="text-[13px] font-semibold">Waiting on you</h2>
              {inbox.length > 0 && <span className="text-[12px] text-fg-3 tabular-nums">{inbox.length}</span>}
            </div>
            {inbox.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-fg-3">
                <CheckCircle2 className="size-5 mx-auto mb-2" />
                Nothing needs your approval.
              </div>
            ) : (
              <div>
                {inbox.slice(0, 6).map((a) => (
                  <motion.div key={a.task_id}>
                    <Link to="/approvals" className="flex items-center gap-3 px-4 py-2 border-b border-line last:border-0 hover:bg-hover">
                      <div className="size-7 rounded-md grid place-items-center shrink-0 bg-bg-2 border border-line text-fg-2">
                        <Icon name={a.object_icon} className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] truncate">{a.record_name}</div>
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

          <Card className="overflow-hidden">
            <div className="px-4 h-10 border-b border-line flex items-center"><h2 className="text-[13px] font-semibold">Shortcuts</h2></div>
            <div className="grid grid-cols-2 p-1.5">
              {defs
                .filter((d) => me.objects[d.apiName]?.read !== 'none')
                .slice(0, 10)
                .map((d) => (
                  <Link key={d.apiName} to={`/o/${d.apiName}`} className="flex items-center gap-2 h-8 px-2.5 rounded hover:bg-hover text-[13px] text-fg-2 hover:text-fg">
                    <span className="size-7 rounded-lg grid place-items-center bg-bg-2 border border-line text-fg-2">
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
      <PageHeader eyebrow="Customer portal" title={`Welcome, ${me?.name.split(' ')[0]}`} subtitle="Your projects, milestones awaiting acceptance and invoices — in one place." />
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
        <span className="size-8 rounded-lg grid place-items-center bg-bg-2 border border-line text-fg-2">
          <Icon name={def.icon} className="size-4" />
        </span>
        <Link to={`/o/${api}`} className="font-semibold hover:underline">
          {def.pluralLabel}
        </Link>
      </div>
      {(data?.items ?? []).map((r) => (
        <Link key={r.id} to={`/o/${api}/${r.id}`} className="flex items-center gap-2 py-2 border-t border-line text-[13px] hover:underline underline-offset-2">
          <span className="truncate flex-1">{r.name}</span>
          <StatusBadge states={def.workflow?.states} status={r.status} />
        </Link>
      ))}
      {data && !data.items.length && <div className="text-[13px] text-fg-3">Nothing shared yet.</div>}
    </Card>
  );
}

export { Avatar };
