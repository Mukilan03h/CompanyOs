import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  BookOpenCheck,
  Boxes,
  ChevronsLeft,
  Cog,
  FileClock,
  Home,
  Inbox,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Users,
  Workflow,
} from 'lucide-react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { auth, get, post } from '@/lib/api';
import { cn, fmtRelative } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { AREAS, useDefs, useMe } from '@/lib/meta';
import { Avatar, Kbd, Spinner } from './ui';

/** Kept as a no-op for compatibility: the app uses a flat background. */
export function Aurora() {
  return null;
}

export function useTheme() {
  const [dark, setDark] = useState(() => localStorage.getItem('scos.theme') === 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('scos.theme', dark ? 'dark' : 'light');
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

function NavItem({ to, icon, label, collapsed, badge }: { to: string; icon: ReactNode; label: string; collapsed: boolean; badge?: number; color?: string }) {
  return (
    <NavLink to={to} end={to === '/' || to === '/admin'} className="block" title={collapsed ? label : undefined}>
      {({ isActive }) => (
        <div className={cn('relative flex items-center gap-2.5 h-7 rounded-md px-2 text-[13px] transition-colors', isActive ? 'bg-panel text-fg font-medium elev-sm border border-line' : 'text-fg-2 hover:text-fg hover:bg-hover border border-transparent', collapsed && 'justify-center px-0')}>
          <span className={cn('shrink-0 grid place-items-center [&_svg]:size-[15px]', isActive ? 'text-fg' : 'text-fg-3')}>{icon}</span>
          {!collapsed && <span className="truncate flex-1">{label}</span>}
          {!!badge && !collapsed && <span className="text-[11px] tabular-nums font-medium text-fg-2 bg-bg-2 border border-line rounded px-1.5 leading-4">{badge}</span>}
          {!!badge && collapsed && <span className="absolute top-0.5 right-1 size-1.5 rounded-full bg-accent" />}
        </div>
      )}
    </NavLink>
  );
}

export function Shell() {
  const { data: me } = useMe();
  const { data: defs = [] } = useDefs();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('scos.nav') === '1');
  const [palette, setPalette] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const theme = useTheme();
  const loc = useLocation();
  const { data: inbox = [] } = useQuery<unknown[]>({ queryKey: ['inbox'], queryFn: () => get('/approvals/inbox'), refetchInterval: 20000, enabled: !!me && !me.portal });
  const { data: notifs } = useQuery<{ items: { id: string; title: string; body?: string; link?: string; read_at?: string; created_at: string; kind: string }[]; unread: number }>({
    queryKey: ['notifications'],
    queryFn: () => get('/notifications'),
    refetchInterval: 15000,
  });
  useEffect(() => localStorage.setItem('scos.nav', collapsed ? '1' : '0'), [collapsed]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  if (!me) return null;

  const visible = defs.filter((d) => me.objects[d.apiName]?.read !== 'none');
  const areas = [...AREAS, ...[...new Set(visible.map((d) => d.area))].filter((a) => !AREAS.some((x) => x.key === a)).map((a) => ({ key: a, label: a.replace(/\b\w/g, (c) => c.toUpperCase()), icon: 'Box' }))];

  return (
    <div className="h-full flex">
      {/* Sidebar */}
      <aside className={cn('hidden md:flex flex-col h-full bg-sidebar border-r border-line shrink-0 transition-[width] duration-200', collapsed ? 'w-[56px]' : 'w-[232px]')}>
        <div className="h-12 flex items-center gap-2 px-3 shrink-0">
          <div className="size-6 rounded-md bg-fg text-bg grid place-items-center text-[12px] font-bold shrink-0">S</div>
          {!collapsed && <div className="font-semibold text-[13.5px] tracking-tight truncate">SCOS</div>}
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} className="ml-auto text-fg-3 hover:text-fg p-1 rounded hover:bg-hover" aria-label="Collapse sidebar">
              <ChevronsLeft className="size-4" />
            </button>
          )}
        </div>
        {collapsed ? (
          <button onClick={() => setCollapsed(false)} className="mx-auto mb-2 text-fg-3 hover:text-fg p-1 rounded hover:bg-hover" aria-label="Expand sidebar">
            <ChevronsLeft className="size-4 rotate-180" />
          </button>
        ) : (
          <button onClick={() => setPalette(true)} className="mx-2.5 mb-2 h-7 rounded-md border border-line bg-panel hover:border-line-2 text-fg-3 text-[12.5px] flex items-center gap-2 px-2 transition-colors">
            <Search className="size-3.5" />
            <span className="flex-1 text-left">Search</span>
            <Kbd>⌘K</Kbd>
          </button>
        )}
        <nav className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-4">
          <div className="space-y-px">
            <NavItem to="/" icon={<Home />} label="Home" collapsed={collapsed} />
            {!me.portal && <NavItem to="/approvals" icon={<Inbox />} label="Approvals" collapsed={collapsed} badge={inbox.length} />}
            {!me.portal && <NavItem to="/dashboards" icon={<LayoutDashboard />} label="Dashboards" collapsed={collapsed} />}
          </div>
          {areas.map((a) => {
            const items = visible.filter((d) => d.area === a.key);
            if (!items.length) return null;
            return (
              <div key={a.key}>
                {!collapsed && <div className="px-2 mb-1 text-[11.5px] font-medium text-fg-3">{a.label}</div>}
                <div className="space-y-px">
                  {items.map((d) => (
                    <NavItem key={d.apiName} to={`/o/${d.apiName}`} icon={<Icon name={d.icon} />} label={d.pluralLabel} collapsed={collapsed} />
                  ))}
                </div>
              </div>
            );
          })}
          {(me.admin || me.roles.includes('auditor')) && (
            <div>
              {!collapsed && <div className="px-2 mb-1 text-[11.5px] font-medium text-fg-3">Settings</div>}
              <div className="space-y-px">
                {me.admin && <NavItem to="/admin/objects" icon={<Boxes />} label="Objects & fields" collapsed={collapsed} />}
                {me.admin && <NavItem to="/admin/automations" icon={<Workflow />} label="Automations" collapsed={collapsed} />}
                <NavItem to="/admin/roles" icon={<ShieldCheck />} label="Roles & access" collapsed={collapsed} />
                {me.admin && <NavItem to="/admin/users" icon={<Users />} label="Users" collapsed={collapsed} />}
                <NavItem to="/admin/audit" icon={<FileClock />} label="Audit log" collapsed={collapsed} />
                {me.admin && <NavItem to="/admin" icon={<Cog />} label="System" collapsed={collapsed} />}
              </div>
            </div>
          )}
        </nav>
        <div className="p-2.5 border-t border-line">
          <div className={cn('flex items-center gap-2 rounded-md p-1', collapsed && 'justify-center')}>
            <Avatar name={me.name} color={me.avatar_color} size={24} />
            {!collapsed && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[12.5px] font-medium truncate">{me.name}</div>
                <div className="text-[11px] text-fg-3 truncate">{me.roleDefs.map((r) => r.label).join(', ')}</div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        <header className="h-12 shrink-0 flex items-center gap-2 px-4 md:px-6 border-b border-line bg-panel">
          <button onClick={() => setPalette(true)} className="md:hidden h-8 w-8 grid place-items-center rounded-md border border-line">
            <Search className="size-4" />
          </button>
          <Breadcrumbs />
          <div className="ml-auto flex items-center gap-1">
            {!me.portal && <QuickCreate />}
            <button onClick={theme.toggle} className="h-8 w-8 grid place-items-center rounded-md hover:bg-hover text-fg-3 hover:text-fg" aria-label="Toggle theme" title="Toggle theme">
              {theme.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <div className="relative">
              <button onClick={() => setNotifOpen((o) => !o)} className="relative h-8 w-8 grid place-items-center rounded-md hover:bg-hover text-fg-3 hover:text-fg" aria-label="Notifications" title="Notifications">
                <Bell className="size-4" />
                {!!notifs?.unread && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent" />}
              </button>
              <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} items={notifs?.items ?? []} />
            </div>
            <button
              onClick={() => {
                auth.clear();
                location.href = '/login';
              }}
              className="h-8 w-8 grid place-items-center rounded-md hover:bg-hover text-fg-3 hover:text-fg"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div key={loc.pathname.split('/').slice(0, 3).join('/')} className="px-4 md:px-6 py-5 max-w-[1440px] mx-auto">
            <Suspense fallback={<div className="h-64 grid place-items-center"><Spinner /></div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

function Breadcrumbs() {
  const loc = useLocation();
  const { data: defs = [] } = useDefs();
  const parts = loc.pathname.split('/').filter(Boolean);
  const crumbs: string[] = [];
  if (parts[0] === 'o' && parts[1]) {
    const d = defs.find((x) => x.apiName === parts[1]);
    crumbs.push(d?.pluralLabel ?? parts[1]);
    if (parts[2]) crumbs.push('Record');
  } else if (parts[0] === 'admin') crumbs.push('Admin', ...(parts[1] ? [parts[1].replace(/^\w/, (c) => c.toUpperCase())] : []));
  else if (parts[0]) crumbs.push(parts[0].replace(/^\w/, (c) => c.toUpperCase()));
  else crumbs.push('Home');
  return (
    <div className="flex items-center gap-1.5 text-[13px] min-w-0">
      {crumbs.map((c, i) => (
        <span key={i} className={cn('truncate', i === crumbs.length - 1 ? 'text-fg font-medium' : 'text-fg-3')}>
          {i > 0 && <span className="text-line-2 mr-1.5">/</span>}
          {c}
        </span>
      ))}
    </div>
  );
}

function QuickCreate() {
  const { data: defs = [] } = useDefs();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const creatable = defs.filter((d) => me?.objects[d.apiName]?.create !== 'none');
  return (
    <div className="relative mr-1">
      <button onClick={() => setOpen((o) => !o)} className="h-7 pl-2 pr-2.5 rounded-md bg-accent text-white text-[12.5px] font-medium flex items-center gap-1 hover:brightness-[1.08]">
        <Plus className="size-3.5" />
        <span className="hidden sm:inline">New</span>
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="absolute right-0 mt-1.5 w-56 bg-panel border border-line rounded-lg elev-lg p-1 z-40 max-h-[70vh] overflow-y-auto">
              <div className="px-2 py-1.5 text-[11.5px] text-fg-3">Create</div>
              {creatable.map((d) => (
                <button
                  key={d.apiName}
                  onClick={() => {
                    setOpen(false);
                    nav(`/o/${d.apiName}?new=1`);
                  }}
                  className="w-full flex items-center gap-2 h-7 px-2 rounded hover:bg-hover text-left text-[13px]"
                >
                  <Icon name={d.icon} className="size-3.5 text-fg-3" />
                  <span className="truncate">{d.label}</span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function NotificationPanel({ open, onClose, items }: { open: boolean; onClose: () => void; items: { id: string; title: string; body?: string; link?: string; read_at?: string; created_at: string; kind: string }[] }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={onClose} />
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="absolute right-0 mt-1.5 w-[360px] bg-panel border border-line rounded-lg elev-lg z-40 overflow-hidden">
            <div className="flex items-center px-3 h-10 border-b border-line">
              <span className="font-semibold text-[13px] flex-1">Notifications</span>
              <button className="text-xs text-accent hover:underline" onClick={async () => (await post('/notifications/read-all'), qc.invalidateQueries({ queryKey: ['notifications'] }))}>
                Mark all read
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {!items.length && <div className="p-8 text-center text-sm text-fg-3">No notifications</div>}
              {items.map((n) => (
                <button
                  key={n.id}
                  onClick={async () => {
                    await post(`/notifications/${n.id}/read`);
                    qc.invalidateQueries({ queryKey: ['notifications'] });
                    onClose();
                    if (n.link) nav(n.link);
                  }}
                  className="w-full text-left px-3 py-2.5 flex gap-2.5 hover:bg-hover border-b border-line last:border-0"
                >
                  <span className={cn('mt-1.5 size-2 rounded-full shrink-0', n.read_at ? 'bg-transparent' : 'bg-accent')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{n.title}</span>
                    {n.body && <span className="block text-[12px] text-fg-2 line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] text-fg-3 mt-0.5">{fmtRelative(n.created_at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const { data: defs = [] } = useDefs();
  const { data: me } = useMe();
  const { data: results = [] } = useQuery<{ id: string; object_api_name: string; name: string; number?: string; label: string; icon: string; color: string }[]>({
    queryKey: ['search', q],
    queryFn: () => get(`/search?q=${encodeURIComponent(q)}`),
    enabled: open && q.trim().length >= 2,
  });
  useEffect(() => {
    if (!open) setQ('');
  }, [open]);
  const go = (to: string) => {
    onClose();
    nav(to);
  };
  const item = 'flex items-center gap-2.5 px-2.5 h-8 rounded-md text-[13px] cursor-pointer aria-selected:bg-hover aria-selected:text-fg text-fg-2';
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center pt-[14vh] px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
          <div className="absolute inset-0 bg-black/25 dark:bg-black/55" onClick={onClose} />
          <motion.div initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="relative w-full max-w-xl">
            <Command className="relative bg-panel border border-line rounded-lg overflow-hidden elev-lg" shouldFilter={false} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
              <div className="flex items-center gap-2.5 px-3 border-b border-line">
                <Search className="size-4 text-fg-3" />
                <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search records or jump to…" className="h-11 flex-1 bg-transparent outline-none text-[14px] placeholder:text-fg-3" />
                <Kbd>esc</Kbd>
              </div>
              <Command.List className="max-h-[56vh] overflow-y-auto p-1.5">
                <Command.Empty className="p-6 text-center text-sm text-fg-3">No results for “{q}”</Command.Empty>
                {!!results.length && (
                  <Command.Group heading="Records" className="text-[11.5px] text-fg-3 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5">
                    {results.map((r) => (
                      <Command.Item key={r.id} value={`r-${r.id}`} onSelect={() => go(`/o/${r.object_api_name}/${r.id}`)} className={item}>
                        <Icon name={r.icon} className="size-3.5 text-fg-3" />
                        <span className="flex-1 truncate text-fg">{r.name}</span>
                        {r.number && <span className="font-mono text-[11px] text-fg-3">{r.number}</span>}
                        <span className="text-[11px] text-fg-3">{r.label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                <Command.Group heading="Actions" className="text-[11.5px] text-fg-3 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5">
                  {[
                    ...(me?.objects.time_entry?.create !== 'none' ? [{ k: 'log', label: 'Log time', to: '/o/time_entry?new=1', icon: 'Clock' }] : []),
                    ...(me?.objects.opportunity?.create !== 'none' ? [{ k: 'opp', label: 'New opportunity', to: '/o/opportunity?new=1', icon: 'Target' }] : []),
                    ...(me?.objects.expense?.create !== 'none' ? [{ k: 'exp', label: 'Submit expense', to: '/o/expense?new=1', icon: 'Wallet' }] : []),
                    ...(!me?.portal ? [{ k: 'apr', label: 'Open approvals inbox', to: '/approvals', icon: 'Inbox' }] : []),
                    ...(me?.admin ? [{ k: 'obj', label: 'Create a custom object', to: '/admin/objects?new=1', icon: 'Boxes' }] : []),
                  ]
                    .filter((a) => !q || a.label.toLowerCase().includes(q.toLowerCase()))
                    .map((a) => (
                      <Command.Item key={a.k} value={a.k} onSelect={() => go(a.to)} className={item}>
                        <Icon name={a.icon} className="size-3.5 text-fg-3" />
                        {a.label}
                      </Command.Item>
                    ))}
                </Command.Group>
                <Command.Group heading="Go to" className="text-[11.5px] text-fg-3 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5">
                  {defs
                    .filter((d) => me?.objects[d.apiName]?.read !== 'none')
                    .filter((d) => !q || d.pluralLabel.toLowerCase().includes(q.toLowerCase()))
                    .map((d) => (
                      <Command.Item key={d.apiName} value={`go-${d.apiName}`} onSelect={() => go(`/o/${d.apiName}`)} className={item}>
                        <Icon name={d.icon} className="size-3.5 text-fg-3" />
                        {d.pluralLabel}
                      </Command.Item>
                    ))}
                  {me?.admin && (!q || 'admin objects fields workflow'.includes(q.toLowerCase())) && (
                    <Command.Item value="go-admin" onSelect={() => go('/admin/objects')} className={item}>
                      <BookOpenCheck className="size-3.5 text-fg-3" />
                      Objects, fields & workflows
                    </Command.Item>
                  )}
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
