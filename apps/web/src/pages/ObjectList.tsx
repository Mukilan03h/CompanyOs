import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Download, Kanban, Plus, Search, Settings2, Table2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, auth, get, post } from '@/lib/api';
import { cn, fmtDate } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { useDef, useMe, type Def } from '@/lib/meta';
import { Avatar, Badge, Button, Drawer, Empty, Input, PageHeader, Skeleton, Tabs } from '@/components/ui';
import { FieldValue, RecordForm, StatusBadge, toPayload, type Refs } from '@/components/fields';
import { useUsers } from '@/lib/meta';

export interface Rec {
  id: string;
  object: string;
  number?: string | null;
  name: string;
  status: string | null;
  owner_id?: string | null;
  version: number;
  pending_approval_id?: string | null;
  created_at: string;
  updated_at: string;
  data: Record<string, unknown>;
}
interface ListResp {
  items: Rec[];
  total: number;
  nextCursor: string | null;
  refs: Refs;
}
type View = 'table' | 'kanban' | 'calendar';

export default function ObjectList() {
  const { api = '' } = useParams();
  const { data: def, isLoading } = useDef(api);
  const { data: me } = useMe();
  const [sp, setSp] = useSearchParams();
  const [view, setView] = useState<View>('table');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [status, setStatus] = useState<string[]>([]);
  const [sort, setSort] = useState('-updated_at');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setDq(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    setView('table');
    setStatus([]);
    setQ('');
    setPage(0);
    setSort('-updated_at');
  }, [api]);
  const qs = new URLSearchParams({ limit: view === 'table' ? '50' : '500', cursor: String(view === 'table' ? page * 50 : 0), sort });
  if (dq) qs.set('q', dq);
  if (status.length) qs.set('filter[status][in]', status.join(','));
  const { data, isFetching } = useQuery<ListResp>({ queryKey: ['records', api, qs.toString()], queryFn: () => get(`/objects/${api}/records?${qs}`), placeholderData: keepPreviousData, enabled: !!def });
  if (isLoading) return <Skeleton className="h-96" />;
  if (!def) return <Empty title="Object not found" />;
  const perms = me?.objects[api] ?? {};
  const states = def.workflow?.states ?? [];
  const exportCsv = async () => {
    const res = await fetch(`/api/v1/objects/${api}/export.csv`, { headers: { authorization: `Bearer ${auth.get()}` } });
    if (!res.ok) return toast.error((await res.json()).title ?? 'Export failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `${api}.csv` }).click();
    URL.revokeObjectURL(url);
    toast.success('Export ready — logged in the audit trail');
  };
  return (
    <div className="space-y-5">
      <PageHeader
        title={def.pluralLabel}
        subtitle={def.description}
        icon={<Icon name={def.icon} />}
        color={def.color}
        eyebrow={data ? `${data.total} record${data.total === 1 ? '' : 's'}` : undefined}
        actions={
          <>
            {me?.admin && (
              <Link to={`/admin/objects/${api}`}>
                <Button variant="ghost" icon={<Settings2 className="size-4" />}>Customize</Button>
              </Link>
            )}
            {perms.export && perms.export !== 'none' && (
              <Button variant="ghost" icon={<Download className="size-4" />} onClick={exportCsv}>Export</Button>
            )}
            {perms.create && perms.create !== 'none' && (
              <Button icon={<Plus className="size-4" />} onClick={() => setSp({ new: '1' })}>
                New {def.label.toLowerCase()}
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-3" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder={`Search ${def.pluralLabel.toLowerCase()}…`} className="pl-9" />
        </div>
        {states.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {states.map((s) => {
              const on = status.includes(s.key);
              return (
                <motion.button
                  key={s.key}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => { setStatus(on ? status.filter((x) => x !== s.key) : [...status, s.key]); setPage(0); }}
                  className={cn('h-7 px-2.5 rounded-full text-xs border transition flex items-center gap-1.5', on ? 'border-transparent text-white' : 'border-line text-fg-2 hover:text-fg')}
                  style={on ? { background: s.color ?? 'var(--color-accent)' } : undefined}
                >
                  {!on && <span className="size-1.5 rounded-full" style={{ background: s.color }} />}
                  {s.label}
                </motion.button>
              );
            })}
            {status.length > 0 && (
              <button onClick={() => setStatus([])} className="h-7 px-2 text-xs text-fg-3 hover:text-fg flex items-center gap-1">
                <X className="size-3" /> Clear
              </button>
            )}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {isFetching && <span className="size-3 rounded-full border-2 border-accent border-t-transparent animate-spin" />}
          <Tabs
            layoutId="view-tabs"
            value={view}
            onChange={setView}
            tabs={[
              { key: 'table' as View, label: 'Table', icon: <Table2 className="size-3.5" /> },
              ...(def.workflow ? [{ key: 'kanban' as View, label: 'Board', icon: <Kanban className="size-3.5" /> }] : []),
              ...(def.fields.some((f) => f.type === 'date') ? [{ key: 'calendar' as View, label: 'Calendar', icon: <CalendarDays className="size-3.5" /> }] : []),
            ]}
          />
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
          {!data ? (
            <Skeleton className="h-96 rounded-2xl" />
          ) : view === 'table' ? (
            <TableView def={def} data={data} sort={sort} setSort={setSort} page={page} setPage={setPage} />
          ) : view === 'kanban' ? (
            <KanbanView def={def} data={data} />
          ) : (
            <CalendarView def={def} data={data} />
          )}
        </motion.div>
      </AnimatePresence>
      <NewRecordDrawer def={def} open={sp.get('new') === '1'} onClose={() => setSp({})} />
    </div>
  );
}

export function columnsFor(def: Def) {
  const cols = def.listColumns?.length ? def.listColumns : def.fields.filter((f) => f.inList).map((f) => f.key);
  return cols
    .map((k) => def.fields.find((f) => f.key === k))
    .filter((f): f is NonNullable<typeof f> => !!f && !f.restricted && f.key !== def.nameField)
    .slice(0, 7);
}

function TableView({ def, data, sort, setSort, page, setPage }: { def: Def; data: ListResp; sort: string; setSort: (s: string) => void; page: number; setPage: (n: number) => void }) {
  const cols = columnsFor(def);
  const nav = useNavigate();
  const { data: users = [] } = useUsers();
  const userName = (id?: string | null) => users.find((u) => u.id === id);
  if (!data.items.length) return <Empty title={`No ${def.pluralLabel.toLowerCase()} match`} icon={<Icon name={def.icon} />}>Try a different filter, or create one.</Empty>;
  const SortH = ({ k, children, className }: { k: string; children: React.ReactNode; className?: string }) => (
    <th className={cn('px-4 py-3 font-medium cursor-pointer select-none whitespace-nowrap hover:text-fg', className)} onClick={() => setSort(sort === k ? `-${k}` : k)}>
      <span className="inline-flex items-center gap-1">
        {children}
        {sort === k ? <ArrowUp className="size-3" /> : sort === `-${k}` ? <ArrowDown className="size-3" /> : null}
      </span>
    </th>
  );
  return (
    <div className="glass rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-fg-3 border-b border-line">
              <SortH k="name">Name</SortH>
              {def.workflow && <SortH k="status">Status</SortH>}
              {cols.map((c) => (
                <SortH key={c.key} k={c.key} className={['money', 'integer', 'decimal', 'percent', 'rollup'].includes(c.type) || c.formulaType === 'money' ? 'text-right' : ''}>
                  {c.label}
                </SortH>
              ))}
              <th className="px-4 py-3 font-medium">Owner</th>
              <SortH k="updated_at" className="text-right">Updated</SortH>
            </tr>
          </thead>
          <tbody>
            {data.items.map((r, i) => {
              const owner = userName(r.owner_id);
              return (
                <motion.tr
                  key={r.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.012, 0.3) } }}
                  onClick={() => nav(`/o/${def.apiName}/${r.id}`)}
                  className="border-b border-line/60 last:border-0 hover:bg-fg/[.03] cursor-pointer group"
                >
                  <td className="px-4 py-2.5 max-w-[320px]">
                    <div className="font-medium truncate group-hover:text-accent transition">{r.name}</div>
                    {r.number && <div className="text-[11px] text-fg-3 font-mono">{r.number}</div>}
                  </td>
                  {def.workflow && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge states={def.workflow.states} status={r.status} />
                        {r.pending_approval_id && <Badge color="#f59e0b">Approval</Badge>}
                      </div>
                    </td>
                  )}
                  {cols.map((c) => (
                    <td key={c.key} className={cn('px-4 py-2.5 max-w-[240px] truncate', (['money', 'integer', 'decimal', 'percent', 'rollup'].includes(c.type) || c.formulaType === 'money') && 'text-right tabular-nums')}>
                      <FieldValue f={c} v={r.data[c.key]} refs={data.refs} compact />
                    </td>
                  ))}
                  <td className="px-4 py-2.5">{owner && <span className="inline-flex items-center gap-2 text-fg-2"><Avatar name={owner.name} color={owner.avatar_color} size={22} /><span className="truncate max-w-[110px]">{owner.name}</span></span>}</td>
                  <td className="px-4 py-2.5 text-right text-fg-3 whitespace-nowrap">{fmtDate(r.updated_at, { day: 'numeric', month: 'short' })}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.total > 50 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-line text-xs text-fg-3">
          <span>
            {page * 50 + 1}–{Math.min((page + 1) * 50, data.total)} of {data.total}
          </span>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
            <Button size="icon" variant="ghost" disabled={!data.nextCursor} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Board: dragging a card attempts the workflow transition into that column — guards, approvals and role checks all apply. */
function KanbanView({ def, data }: { def: Def; data: ListResp }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const states = def.workflow!.states;
  const metric = def.fields.find((f) => f.type === 'money' && !f.restricted) ?? def.fields.find((f) => f.formulaType === 'money' && !f.restricted);
  const drop = async (rec: Rec, to: string) => {
    setOver(null);
    if (rec.status === to) return;
    const t = def.workflow!.transitions.find((x) => x.to === to && (x.from.includes(rec.status ?? '') || x.from.includes('*')));
    if (!t) return toast.error(`No transition from "${rec.status}" to "${to}" in this workflow`);
    if (t.requireComment || t.requiredFields?.length) {
      toast.info(`"${t.label}" needs more input — opening the record`);
      return nav(`/o/${def.apiName}/${rec.id}?action=${t.key}`);
    }
    setMoving(rec.id);
    try {
      const r = await post<{ approval: { id: string } | null }>(`/objects/${def.apiName}/records/${rec.id}/actions/${t.key}`, {}, true);
      toast.success(r.approval ? `Sent for approval: ${t.label}` : `${rec.name} → ${t.label}`);
      await qc.invalidateQueries({ queryKey: ['records', def.apiName] });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.body.errors?.map((x) => x.message).join('; ') || e.message : (e as Error).message);
    } finally {
      setMoving(null);
    }
  };
  return (
    <div className="flex gap-3 overflow-x-auto pb-4 -mx-1 px-1">
      {states.map((s) => {
        const items = data.items.filter((r) => r.status === s.key);
        const sum = metric ? items.reduce((a, r) => a + (((r.data[metric.key] as { amount_minor?: number })?.amount_minor ?? 0) / 100), 0) : 0;
        return (
          <div
            key={s.key}
            onDragOver={(e) => { e.preventDefault(); setOver(s.key); }}
            onDragLeave={() => setOver((o) => (o === s.key ? null : o))}
            onDrop={(e) => { const r = data.items.find((x) => x.id === e.dataTransfer.getData('id')); if (r) drop(r, s.key); }}
            className={cn('w-72 shrink-0 rounded-2xl p-2 transition border', over === s.key ? 'bg-accent/10 border-accent/40' : 'bg-fg/[.02] border-transparent')}
          >
            <div className="flex items-center gap-2 px-2 py-2">
              <span className="size-2 rounded-full" style={{ background: s.color }} />
              <span className="text-sm font-medium">{s.label}</span>
              <span className="text-xs text-fg-3">{items.length}</span>
              {metric && sum > 0 && <span className="ml-auto text-[11px] text-fg-3 tabular-nums">₹{Intl.NumberFormat('en-IN', { notation: 'compact' }).format(sum)}</span>}
            </div>
            <div className="space-y-2 min-h-24">
              <AnimatePresence>
                {items.map((r) => (
                  <motion.div
                    layout
                    layoutId={r.id}
                    key={r.id}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: moving === r.id ? 0.5 : 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    draggable
                    onDragStart={(e) => (e as unknown as React.DragEvent).dataTransfer.setData('id', r.id)}
                    onClick={() => nav(`/o/${def.apiName}/${r.id}`)}
                    className="glass rounded-xl p-3 cursor-grab active:cursor-grabbing hover:border-accent/40 hover:shadow-lg transition-shadow"
                  >
                    <div className="text-sm font-medium leading-snug">{r.name}</div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-fg-3">
                      {r.number && <span className="font-mono">{r.number}</span>}
                      {metric && <span className="ml-auto text-fg-2 font-medium"><FieldValue f={metric} v={r.data[metric.key]} compact /></span>}
                    </div>
                    {r.pending_approval_id && <div className="mt-2"><Badge color="#f59e0b">Awaiting approval</Badge></div>}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CalendarView({ def, data }: { def: Def; data: ListResp }) {
  const dateFields = def.fields.filter((f) => f.type === 'date' && !f.restricted);
  const [field, setField] = useState(def.calendarField ?? dateFields[0]?.key);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((start.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const byDay = new Map<string, Rec[]>();
  for (const r of data.items) {
    const v = r.data[field ?? ''];
    if (typeof v === 'string') byDay.set(v.slice(0, 10), [...(byDay.get(v.slice(0, 10)) ?? []), r]);
  }
  const color = (s: string | null) => def.workflow?.states.find((x) => x.key === s)?.color ?? def.color;
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-center gap-3 mb-4">
        <Button size="icon" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="size-4" /></Button>
        <div className="font-semibold w-40 text-center">{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div>
        <Button size="icon" variant="ghost" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="size-4" /></Button>
        <select value={field} onChange={(e) => setField(e.target.value)} className="ml-auto bg-transparent text-sm border border-line rounded-lg px-2 h-8">
          {dateFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-7 gap-px bg-line rounded-xl overflow-hidden">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="bg-panel px-2 py-1.5 text-[11px] text-fg-3 uppercase">{d}</div>)}
        {days.map((d) => {
          const items = byDay.get(iso(d)) ?? [];
          const today = iso(d) === iso(new Date());
          return (
            <div key={iso(d)} className={cn('bg-panel min-h-24 p-1.5', d.getMonth() !== month.getMonth() && 'opacity-40')}>
              <div className={cn('text-[11px] size-5 grid place-items-center rounded-full mb-1', today && 'bg-accent text-white')}>{d.getDate()}</div>
              {items.slice(0, 3).map((r) => (
                <Link key={r.id} to={`/o/${def.apiName}/${r.id}`} className="block truncate text-[11px] px-1.5 py-0.5 rounded-md mb-0.5 hover:brightness-125" style={{ background: `${color(r.status)}26`, color: color(r.status) }}>
                  {r.name}
                </Link>
              ))}
              {items.length > 3 && <div className="text-[10px] text-fg-3 px-1">+{items.length - 3} more</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function NewRecordDrawer({ def, open, onClose, initial = {}, onCreated }: { def: Def; open: boolean; onClose: () => void; initial?: Record<string, unknown>; onCreated?: (r: Rec) => void }) {
  const [values, setValues] = useState<Record<string, unknown>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { data: me } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  useEffect(() => {
    if (open) {
      setValues(initial);
      setErrors({});
    }
  }, [open]); // eslint-disable-line
  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      const rec = await post<Rec>(`/objects/${def.apiName}/records`, toPayload(def, values), true);
      toast.success(`${def.label} created`, { description: rec.name });
      qc.invalidateQueries({ queryKey: ['records', def.apiName] });
      onClose();
      if (onCreated) onCreated(rec);
      else nav(`/o/${def.apiName}/${rec.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.body.errors?.length) {
        setErrors(Object.fromEntries(e.body.errors.map((x) => [x.field ?? '_', x.message])));
        const general = e.body.errors.filter((x) => !x.field || !def.fields.some((f) => f.key === x.field));
        if (general.length) toast.error(general.map((x) => x.message).join('\n'));
      } else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={640}
      title={
        <span className="flex items-center gap-2">
          <span className="size-7 rounded-lg grid place-items-center" style={{ background: `${def.color}22`, color: def.color }}><Icon name={def.icon} className="size-4" /></span>
          New {def.label}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={submit}>Create {def.label.toLowerCase()}</Button>
        </>
      }
    >
      <RecordForm def={def} values={values} errors={errors} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} mode="create" status={def.workflow?.initial} me={me ? { id: me.id, roles: me.roles } : undefined} />
    </Drawer>
  );
}
