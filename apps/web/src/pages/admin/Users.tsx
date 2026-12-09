import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Plus, Search, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { RoleDef } from '@scos/kernel';
import { get, patch, post } from '@/lib/api';
import { cn } from '@/lib/format';
import { useUsers } from '@/lib/meta';
import { Avatar, Badge, Button, Card, Dialog, Input, Label, PageHeader, Select, Switch } from '@/components/ui';

export default function UsersAdmin() {
  const { data: users = [] } = useUsers();
  const { data: roles = [] } = useQuery<RoleDef[]>({ queryKey: ['roles'], queryFn: () => get('/admin/roles') });
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const u = users.find((x) => x.id === edit);
  const [roleSel, setRoleSel] = useState<string[]>([]);
  const [manager, setManager] = useState('');
  const [nu, setNu] = useState({ name: '', email: '', title: '', roles: [] as string[] });
  const open = (id: string) => {
    const x = users.find((y) => y.id === id)!;
    setRoleSel(x.roles);
    setManager(x.manager_id ?? '');
    setEdit(id);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });
  const save = async () => {
    try {
      await patch(`/admin/users/${edit}`, { roles: roleSel, manager_id: manager || null });
      toast.success('User updated — logged as permission.change');
      setEdit(null);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const toggleActive = async (id: string, active: boolean) => {
    await patch(`/admin/users/${id}`, { active });
    toast.success(active ? 'Re-activated' : 'Deactivated — sessions end on next request');
    refresh();
  };
  const create = async () => {
    try {
      await post('/admin/users', nu);
      toast.success('User created');
      setAdding(false);
      setNu({ name: '', email: '', title: '', roles: [] });
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const shown = users.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()) || x.email.includes(q.toLowerCase()));
  const RolePicker = ({ value, onChange, portal }: { value: string[]; onChange: (v: string[]) => void; portal: boolean }) => (
    <div className="flex flex-wrap gap-1.5">
      {roles.filter((r) => !!r.portal === portal).map((r) => {
        const on = value.includes(r.key);
        return <button key={r.key} onClick={() => onChange(on ? value.filter((k) => k !== r.key) : [...value, r.key])} className={cn('h-7 px-2.5 rounded-full text-xs border', on ? 'text-white border-transparent' : 'border-line text-fg-3')} style={on ? { background: r.color ?? '#8b5cf6' } : undefined}>{r.label}</button>;
      })}
    </div>
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Users" subtitle="In production users are provisioned from your IdP via SCIM; roles can also map from IdP groups." icon={<Users />} actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Invite user</Button>} />
      <div className="relative w-80"><Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-3" /><Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" /></div>
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="text-[11px] uppercase tracking-wider text-fg-3 border-b border-line text-left"><th className="px-5 py-3 font-medium">Person</th><th className="px-3 py-3 font-medium">Roles</th><th className="px-3 py-3 font-medium">Manager</th><th className="px-3 py-3 font-medium">Active</th></tr></thead>
          <tbody>
            {shown.map((x, i) => (
              <motion.tr key={x.id} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: i * 0.01 } }} className="border-b border-line/60 last:border-0 hover:bg-fg/[.03] cursor-pointer" onClick={() => open(x.id)}>
                <td className="px-5 py-2.5"><div className="flex items-center gap-3"><Avatar name={x.name} color={x.avatar_color} size={30} /><div><div className="font-medium">{x.name}</div><div className="text-xs text-fg-3">{x.title} · {x.email}</div></div></div></td>
                <td className="px-3 py-2.5"><div className="flex flex-wrap gap-1">{x.roles.map((r) => <Badge key={r} color={roles.find((y) => y.key === r)?.color}>{roles.find((y) => y.key === r)?.label ?? r}</Badge>)}</div></td>
                <td className="px-3 py-2.5 text-fg-2">{users.find((m) => m.id === x.manager_id)?.name ?? '—'}</td>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}><Switch checked={x.active} onChange={(v) => toggleActive(x.id, v)} /></td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Dialog open={!!u} onClose={() => setEdit(null)} title={u?.name} width={560} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        {u && (
          <div className="space-y-4">
            <div><Label>Roles</Label><RolePicker value={roleSel} onChange={setRoleSel} portal={u.kind === 'portal'} /></div>
            {u.kind !== 'portal' && <div><Label>Manager</Label><Select value={manager} onChange={(e) => setManager(e.target.value)}><option value="">—</option>{users.filter((m) => m.id !== u.id && m.kind === 'user').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>}
            <p className="text-xs text-fg-3">Portal users can only hold portal roles; internal users can never hold portal roles.</p>
          </div>
        )}
      </Dialog>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Invite user" width={560} footer={<><Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={!nu.name || !nu.email} onClick={create}>Create</Button></>}>
        <div className="grid grid-cols-2 gap-4">
          <div><Label required>Name</Label><Input value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} /></div>
          <div><Label required>Email</Label><Input value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></div>
          <div className="col-span-2"><Label>Title</Label><Input value={nu.title} onChange={(e) => setNu({ ...nu, title: e.target.value })} /></div>
          <div className="col-span-2"><Label>Roles</Label><RolePicker value={nu.roles} onChange={(r) => setNu({ ...nu, roles: r })} portal={false} /></div>
        </div>
      </Dialog>
    </div>
  );
}
