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

export function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-[30%] -left-[10%] size-[70vmax] rounded-full opacity-[.18] dark:opacity-[.22] blur-[120px] animate-float" style={{ background: 'radial-gradient(circle, #7c3aed, transparent 60%)' }} />
      <div className="absolute -bottom-[35%] -right-[15%] size-[70vmax] rounded-full opacity-[.14] dark:opacity-[.18] blur-[120px] animate-float [animation-delay:-6s]" style={{ background: 'radial-gradient(circle, #06b6d4, transparent 60%)' }} />
      <div className="absolute top-[20%] right-[20%] size-[40vmax] rounded-full opacity-[.08] dark:opacity-[.12] blur-[120px] animate-float [animation-delay:-11s]" style={{ background: 'radial-gradient(circle, #ec4899, transparent 60%)' }} />
      <div className="absolute inset-0 opacity-[.035] dark:opacity-[.06]" style={{ backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)', backgroundSize: '26px 26px' }} />
    </div>
  );
}

export function useTheme() {
  const [dark, setDark] = useState(() => localStorage.getItem('scos.theme') !== 'light');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('scos.theme', dark ? 'dark' : 'light');
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

function NavItem({ to, icon, label, collapsed, badge, color }: { to: string; icon: ReactNode; label: string; collapsed: boolean; badge?: number; color?: string }) {
  return (
    <NavLink to={to} end={to === '/'} className="block">
      {({ isActive }) => (
        <div className={cn('relative flex items-center gap-3 h-9 rounded-xl px-2.5 text-[13.5px] transition-colors group', isActive ? 'text-fg' : 'text-fg-2 hover:text-fg hover:bg-fg/[.04]')} title={collapsed ? label : undefined}>
          {isActive && <motion.div layoutId="nav-active" className="absolute inset-0 rounded-xl bg-fg/[.07] border border-line" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          {isActive && <motion.div layoutId="nav-bar" className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-gradient-brand" />}
          <span className="relative shrink-0 grid place-items-center size-5" style={isActive && color ? { color } : undefined}>
            {icon}
          </span>
          {!collapsed && <span className="relative truncate flex-1">{label}</span>}
          {!!badge && (
            <span className={cn('relative grid place-items-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold bg-gradient-brand text-white', collapsed && 'absolute -top-1 -right-1 min-w-4 h-4 text-[10px]')}>{badge}</span>
          )}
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
      <Aurora />
      {/* Sidebar */}
      <motion.aside animate={{ width: collapsed ? 72 : 256 }} transition={{ type: 'spring', stiffness: 300, damping: 34 }} className="hidden md:flex flex-col h-full border-r border-line glass !border-y-0 !border-l-0 z-20 shrink-0">
        <div className="h-16 flex items-center gap-2.5 px-4 shrink-0">
          <motion.div whileHover={{ rotate: 12, scale: 1.05 }} className="size-9 rounded-xl bg-gradient-brand grid place-items-center text-white font-black shadow-[0_8px_24px_-6px_rgba(124,58,237,.8)]">
            S
          </motion.div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-semibold tracking-tight leading-4">SCOS</div>
              <div className="text-[11px] text-fg-3 truncate">Software Company OS</div>
            </div>
          )}
          <button onClick={() => setCollapsed((c) => !c)} className="ml-auto text-fg-3 hover:text-fg p-1 rounded-lg hover:bg-fg/5" aria-label="Collapse sidebar">
            <motion.span animate={{ rotate: collapsed ? 180 : 0 }} className="block">
              <ChevronsLeft className="size-4" />
            </motion.span>
          </button>
        </div>
        <button onClick={() => setPalette(true)} className={cn('mx-3 mb-3 h-9 rounded-xl border border-line bg-fg/[.03] hover:bg-fg/[.06] text-fg-3 text-[13px] flex items-center gap-2 px-2.5 transition', collapsed && 'justify-center')}>
          <Search className="size-4" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Search or jump…</span>
              <Kbd>⌘K</Kbd>
            </>
          )}
        </button>
        <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
          <div className="space-y-0.5">
            <NavItem to="/" icon={<Home className="size-[18px]" />} label="Home" collapsed={collapsed} />
            {!me.portal && <NavItem to="/approvals" icon={<Inbox className="size-[18px]" />} label="Approvals" collapsed={collapsed} badge={inbox.length} />}
            {!me.portal && <NavItem to="/dashboards" icon={<LayoutDashboard className="size-[18px]" />} label="Insights" collapsed={collapsed} />}
          </div>
          {areas.map((a) => {
            const items = visible.filter((d) => d.area === a.key);
            if (!items.length) return null;
            return (
              <div key={a.key}>
                {!collapsed && <div className="px-2.5 mb-1.5 text-[10.5px] uppercase tracking-[.14em] font-semibold text-fg-3">{a.label}</div>}
                <div className="space-y-0.5">
                  {items.map((d) => (
                    <NavItem key={d.apiName} to={`/o/${d.apiName}`} icon={<Icon name={d.icon} className="size-[18px]" />} label={d.pluralLabel} collapsed={collapsed} color={d.color} />
                  ))}
                </div>
              </div>
            );
          })}
          {(me.admin || me.roles.includes('auditor')) && (
            <div>
              {!collapsed && <div className="px-2.5 mb-1.5 text-[10.5px] uppercase tracking-[.14em] font-semibold text-fg-3">Build & govern</div>}
              <div className="space-y-0.5">
                {me.admin && <NavItem to="/admin/objects" icon={<Boxes className="size-[18px]" />} label="Objects & fields" collapsed={collapsed} />}
                {me.admin && <NavItem to="/admin/automations" icon={<Workflow className="size-[18px]" />} label="Automations" collapsed={collapsed} />}
                <NavItem to="/admin/roles" icon={<ShieldCheck className="size-[18px]" />} label="Roles & access" collapsed={collapsed} />
                {me.admin && <NavItem to="/admin/users" icon={<Users className="size-[18px]" />} label="Users" collapsed={collapsed} />}
                <NavItem to="/admin/audit" icon={<FileClock className="size-[18px]" />} label="Audit & events" collapsed={collapsed} />
                {me.admin && <NavItem to="/admin" icon={<Cog className="size-[18px]" />} label="Config health" collapsed={collapsed} />}
              </div>
            </div>
          )}
        </nav>
        <div className="p-3 border-t border-line">
          <div className={cn('flex items-center gap-2.5 rounded-xl p-1.5', !collapsed && 'hover:bg-fg/[.04]')}>
            <Avatar name={me.name} color={me.avatar_color} size={32} />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium truncate">{me.name}</div>
                <div className="text-[11px] text-fg-3 truncate">{me.roleDefs.map((r) => r.label).join(', ')}</div>
              </div>
            )}
          </div>
        </div>
      </motion.aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        <header className="h-16 shrink-0 flex items-center gap-2 px-4 md:px-8 border-b border-line glass !border-x-0 !border-t-0 z-10">
          <button onClick={() => setPalette(true)} className="md:hidden h-9 w-9 grid place-items-center rounded-xl border border-line">
            <Search className="size-4" />
          </button>
          <Breadcrumbs />
          <div className="ml-auto flex items-center gap-1.5">
            {!me.portal && <QuickCreate />}
            <button onClick={theme.toggle} className="h-9 w-9 grid place-items-center rounded-xl hover:bg-fg/[.06] text-fg-2" aria-label="Toggle theme">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={theme.dark ? 'd' : 'l'} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
                  {theme.dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
                </motion.span>
              </AnimatePresence>
            </button>
            <div className="relative">
              <button onClick={() => setNotifOpen((o) => !o)} className="relative h-9 w-9 grid place-items-center rounded-xl hover:bg-fg/[.06] text-fg-2" aria-label="Notifications">
                <Bell className="size-[18px]" />
                {!!notifs?.unread && (
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center">
                    {notifs.unread > 9 ? '9+' : notifs.unread}
                  </motion.span>
                )}
              </button>
              <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} items={notifs?.items ?? []} />
            </div>
            <button
              onClick={() => {
                auth.clear();
                location.href = '/login';
              }}
              className="h-9 w-9 grid place-items-center rounded-xl hover:bg-fg/[.06] text-fg-2"
              title="Sign out"
            >
              <LogOut className="size-[18px]" />
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div key={loc.pathname.split('/').slice(0, 3).join('/')} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }} className="px-4 md:px-8 py-6 max-w-[1600px] mx-auto">
              <Suspense fallback={<div className="h-64 grid place-items-center"><Spinner className="size-7" /></div>}>
                <Outlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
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
    <div className="flex items-center gap-2 text-sm min-w-0">
      {crumbs.map((c, i) => (
        <span key={i} className={cn('truncate', i === crumbs.length - 1 ? 'text-fg font-medium' : 'text-fg-3')}>
          {i > 0 && <span className="text-fg-3 mr-2">/</span>}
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
    <div className="relative">
      <motion.button whileTap={{ scale: 0.95 }} onClick={() => setOpen((o) => !o)} className="h-9 pl-2.5 pr-3.5 rounded-xl bg-gradient-brand text-white text-sm font-medium flex items-center gap-1.5 shadow-[0_8px_24px_-8px_rgba(124,58,237,.8)]">
        <motion.span animate={{ rotate: open ? 45 : 0 }}>
          <Plus className="size-4" />
        </motion.span>
        <span className="hidden sm:inline">New</span>
      </motion.button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.96 }} className="absolute right-0 mt-2 w-72 glass-strong rounded-2xl shadow-2xl p-2 z-40 grid grid-cols-2 gap-1 max-h-[70vh] overflow-y-auto">
              {creatable.map((d, i) => (
                <motion.button
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: i * 0.015 } }}
                  key={d.apiName}
                  onClick={() => {
                    setOpen(false);
                    nav(`/o/${d.apiName}?new=1`);
                  }}
                  className="flex items-center gap-2 p-2 rounded-xl hover:bg-fg/[.06] text-left text-[13px]"
                >
                  <span className="size-7 rounded-lg grid place-items-center text-white shrink-0" style={{ background: d.color }}>
                    <Icon name={d.icon} className="size-4" />
                  </span>
                  <span className="truncate">{d.label}</span>
                </motion.button>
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
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.97 }} className="absolute right-0 mt-2 w-[380px] glass-strong rounded-2xl shadow-2xl z-40 overflow-hidden">
            <div className="flex items-center px-4 h-12 border-b border-line">
              <span className="font-semibold text-sm flex-1">Notifications</span>
              <button className="text-xs text-accent hover:underline" onClick={async () => (await post('/notifications/read-all'), qc.invalidateQueries({ queryKey: ['notifications'] }))}>
                Mark all read
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {!items.length && <div className="p-8 text-center text-sm text-fg-3">You're all caught up ✨</div>}
              {items.map((n, i) => (
                <motion.button
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0, transition: { delay: i * 0.02 } }}
                  key={n.id}
                  onClick={async () => {
                    await post(`/notifications/${n.id}/read`);
                    qc.invalidateQueries({ queryKey: ['notifications'] });
                    onClose();
                    if (n.link) nav(n.link);
                  }}
                  className="w-full text-left px-4 py-3 flex gap-3 hover:bg-fg/[.04] border-b border-line last:border-0"
                >
                  <span className={cn('mt-1.5 size-2 rounded-full shrink-0', n.read_at ? 'bg-transparent' : 'bg-accent shadow-[0_0_10px_var(--accent)]')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{n.title}</span>
                    {n.body && <span className="block text-[12px] text-fg-2 line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] text-fg-3 mt-0.5">{fmtRelative(n.created_at)}</span>
                  </span>
                </motion.button>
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
  const item = 'flex items-center gap-3 px-3 h-11 rounded-xl text-sm cursor-pointer aria-selected:bg-fg/[.07] aria-selected:text-fg text-fg-2';
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
          <motion.div initial={{ opacity: 0, scale: 0.95, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }} className="relative w-full max-w-2xl">
            <div className="absolute -inset-px rounded-[22px] bg-gradient-brand opacity-50 blur-md" />
            <Command className="relative glass-strong rounded-[20px] overflow-hidden shadow-2xl" shouldFilter={false} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
              <div className="flex items-center gap-3 px-4 border-b border-line">
                <Search className="size-5 text-accent" />
                <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search records, jump to pages, run actions…" className="h-14 flex-1 bg-transparent outline-none text-[15px] placeholder:text-fg-3" />
                <Kbd>esc</Kbd>
              </div>
              <Command.List className="max-h-[56vh] overflow-y-auto p-2">
                <Command.Empty className="p-6 text-center text-sm text-fg-3">No results for “{q}”</Command.Empty>
                {!!results.length && (
                  <Command.Group heading="Records" className="text-[11px] text-fg-3 px-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                    {results.map((r) => (
                      <Command.Item key={r.id} value={`r-${r.id}`} onSelect={() => go(`/o/${r.object_api_name}/${r.id}`)} className={item}>
                        <span className="size-7 rounded-lg grid place-items-center text-white" style={{ background: r.color }}>
                          <Icon name={r.icon} className="size-4" />
                        </span>
                        <span className="flex-1 truncate text-fg">{r.name}</span>
                        {r.number && <span className="font-mono text-[11px] text-fg-3">{r.number}</span>}
                        <span className="text-[11px] text-fg-3">{r.label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                <Command.Group heading="Actions" className="text-[11px] text-fg-3 px-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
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
                        <span className="size-7 rounded-lg grid place-items-center bg-fg/[.07]">
                          <Icon name={a.icon} className="size-4" />
                        </span>
                        {a.label}
                      </Command.Item>
                    ))}
                </Command.Group>
                <Command.Group heading="Go to" className="text-[11px] text-fg-3 px-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                  {defs
                    .filter((d) => me?.objects[d.apiName]?.read !== 'none')
                    .filter((d) => !q || d.pluralLabel.toLowerCase().includes(q.toLowerCase()))
                    .map((d) => (
                      <Command.Item key={d.apiName} value={`go-${d.apiName}`} onSelect={() => go(`/o/${d.apiName}`)} className={item}>
                        <span className="size-7 rounded-lg grid place-items-center text-white" style={{ background: d.color }}>
                          <Icon name={d.icon} className="size-4" />
                        </span>
                        {d.pluralLabel}
                      </Command.Item>
                    ))}
                  {me?.admin && (!q || 'admin objects fields workflow'.includes(q.toLowerCase())) && (
                    <Command.Item value="go-admin" onSelect={() => go('/admin/objects')} className={item}>
                      <span className="size-7 rounded-lg grid place-items-center bg-fg/[.07]">
                        <BookOpenCheck className="size-4" />
                      </span>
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
