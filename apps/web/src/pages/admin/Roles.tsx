import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Ban, KeyRound, Lock, Plus, Save, Shield, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { slugify, type ObjectPermission, type RoleDef, type Scope, type SensitivityClass } from '@scos/kernel';
import { del, get, put } from '@/lib/api';
import { cn } from '@/lib/format';
import { Icon } from '@/lib/icon';
import { useDefs } from '@/lib/meta';
import { Badge, Button, Card, Input, Label, PageHeader, Switch } from '@/components/ui';

const SCOPES: Scope[] = ['none', 'own', 'team', 'account', 'all'];
const SCOPE_COLOR: Record<Scope, string> = { none: 'transparent', own: '#3b82f6', team: '#8b5cf6', account: '#ec4899', all: '#22c55e' };
const CLASSES: SensitivityClass[] = ['compensation', 'bank', 'tax_id', 'personal', 'health', 'legal_privileged', 'financial'];
const SCOPED = ['read', 'update', 'delete', 'transition'] as const;
const BOOLS = ['create', 'export', 'approve'] as const;

/** Permission matrix (KRN-AUTHZ-01..06): object × action scopes, field classes and explicit denies. */
export default function RolesAdmin() {
  const qc = useQueryClient();
  const { data: roles = [] } = useQuery<(RoleDef & { userCount: number })[]>({ queryKey: ['roles'], queryFn: () => get('/admin/roles') });
  const { data: defs = [] } = useDefs();
  const [sel, setSel] = useState<string>('');
  const [role, setRole] = useState<RoleDef | null>(null);
  const current = roles.find((r) => r.key === sel) ?? roles[0];
  useEffect(() => {
    if (current) setRole(structuredClone(current));
  }, [current?.key, roles]); // eslint-disable-line
  if (!role) return null;
  const dirty = JSON.stringify(role) !== JSON.stringify(current ? (({ userCount: _u, ...r }) => r)(current) : null);
  const perm = (o: string): ObjectPermission => role.objects[o] ?? role.objects['*'] ?? {};
  const setPerm = (o: string, p: Partial<ObjectPermission>) => setRole({ ...role, objects: { ...role.objects, [o]: { ...perm(o), ...p } } });
  const cycle = (s: Scope | undefined) => SCOPES[(SCOPES.indexOf(s ?? 'none') + 1) % SCOPES.length];
  const save = async () => {
    try {
      await put(`/admin/roles/${role.key}`, role);
      toast.success('Role saved', { description: 'Takes effect on the next request. Logged as permission.change.' });
      qc.invalidateQueries({ queryKey: ['roles'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const create = async () => {
    const label = prompt('Role name?');
    if (!label) return;
    const key = slugify(label);
    await put(`/admin/roles/${key}`, { key, label, objects: {}, color: '#8b5cf6' });
    await qc.invalidateQueries({ queryKey: ['roles'] });
    setSel(key);
  };
  const remove = async () => {
    if (!confirm(`Delete role ${role.label}?`)) return;
    try {
      await del(`/admin/roles/${role.key}`);
      setSel('');
      qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const denied = (o: string, a: keyof ObjectPermission) => role.deny?.some((d) => (d.object === o || d.object === '*') && d.action === a);
  const toggleDeny = (o: string, a: keyof ObjectPermission) => setRole({ ...role, deny: denied(o, a) ? role.deny!.filter((d) => !(d.object === o && d.action === a)) : [...(role.deny ?? []), { object: o, action: a }] });

  return (
    <div className="space-y-6">
      <PageHeader title="Roles & permissions" subtitle="Click a cell to cycle its scope: none → own → team → account → all. Right-click to add an explicit deny, which overrides every allow." icon={<KeyRound />} actions={<Button icon={<Plus className="size-4" />} onClick={create}>New role</Button>} />
      <div className="grid lg:grid-cols-[260px_1fr] gap-5">
        <Card className="p-2 h-fit">
          {roles.map((r) => (
            <button key={r.key} onClick={() => setSel(r.key)} className={cn('w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left', current?.key === r.key ? 'bg-hover text-fg font-medium' : 'hover:bg-hover')}>
              <span className="size-2.5 rounded-full" style={{ background: r.color ?? '#64748b' }} />
              <span className="text-[13px] flex-1 truncate">{r.label}</span>
              {r.admin && <Shield className="size-3 text-amber-600 dark:text-amber-400" />}
              {r.portal && <Badge color="#f43f5e" dot={false}>portal</Badge>}
              <span className="text-[11px] text-fg-3">{r.userCount}</span>
            </button>
          ))}
        </Card>
        <motion.div key={role.key} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="space-y-4 min-w-0">
          <Card className="p-5">
            <div className="flex flex-wrap items-end gap-4">
              <div className="w-60"><Label>Label</Label><Input value={role.label} onChange={(e) => setRole({ ...role, label: e.target.value })} /></div>
              <div className="flex-1 min-w-60"><Label>Description</Label><Input value={role.description ?? ''} onChange={(e) => setRole({ ...role, description: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-[13px] pb-1.5"><Switch checked={!!role.admin} disabled={role.system} onChange={(v) => setRole({ ...role, admin: v })} />Configure metadata</label>
              <label className="flex items-center gap-2 text-[13px] pb-1.5"><Switch checked={!!role.mfaRequired} onChange={(v) => setRole({ ...role, mfaRequired: v })} />Require MFA</label>
            </div>
            <div className="mt-4">
              <Label hint="sensitive field classes this role may see">Field classes</Label>
              <div className="flex flex-wrap gap-1.5">{CLASSES.map((c) => { const on = role.fieldClasses?.includes(c); return <motion.button key={c} onClick={() => setRole({ ...role, fieldClasses: on ? role.fieldClasses!.filter((x) => x !== c) : [...(role.fieldClasses ?? []), c] })} className={cn('h-7 px-2 rounded-md text-[12.5px] border inline-flex items-center gap-1', on ? 'border-fg/25 bg-hover text-fg font-medium' : 'border-line text-fg-3')}><Lock className="size-3" />{c}</motion.button>; })}</div>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-[12px] font-medium text-fg-3 border-b border-line">
                    <th className="text-left px-4 py-3 font-medium">Object</th>
                    {[...SCOPED, ...BOOLS].map((a) => <th key={a} className="px-2 py-3 font-medium">{a}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[{ apiName: '*', pluralLabel: 'Default (all others)', icon: 'Layers', color: '#64748b' }, ...defs].map((d) => {
                    const p = perm(d.apiName);
                    const inherited = !role.objects[d.apiName] && d.apiName !== '*';
                    return (
                      <tr key={d.apiName} className={cn('border-b border-line/60 last:border-0', inherited && 'opacity-60')}>
                        <td className="px-4 py-2"><span className="inline-flex items-center gap-2"><Icon name={d.icon} className="size-3.5 text-fg-3" />{d.pluralLabel}</span></td>
                        {SCOPED.map((a) => {
                          const s = (p[a] as Scope | undefined) ?? 'none';
                          const dn = denied(d.apiName, a);
                          return (
                            <td key={a} className="px-1 py-1.5 text-center">
                              <motion.button onClick={() => setPerm(d.apiName, { [a]: cycle(s) })} onContextMenu={(e) => { e.preventDefault(); toggleDeny(d.apiName, a); }} className={cn('w-[72px] h-6 rounded-md text-[11.5px] border transition-colors flex items-center justify-center gap-1.5 mx-auto', s === 'none' ? 'border-line text-fg-3' : 'border-line-2 bg-panel text-fg', dn && '!border-rose-500/50 !text-rose-600 dark:!text-rose-400')}>
                                {dn ? <span className="inline-flex items-center gap-1"><Ban className="size-3" />deny</span> : <>{s !== 'none' && <span className="size-1.5 rounded-full" style={{ background: SCOPE_COLOR[s] }} />}{s}</>}
                              </motion.button>
                            </td>
                          );
                        })}
                        {BOOLS.map((a) => (
                          <td key={a} className="px-2 py-1.5 text-center">
                            <input type="checkbox" className="accent-[var(--color-accent)] size-4" checked={!!p[a]} onChange={(e) => setPerm(d.apiName, { [a]: e.target.checked })} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="flex gap-2 justify-end">
            {!role.system && <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={remove}>Delete role</Button>}
            <Button disabled={!dirty} icon={<Save className="size-4" />} onClick={save}>Save role</Button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
