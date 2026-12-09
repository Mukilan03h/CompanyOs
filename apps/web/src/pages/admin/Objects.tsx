import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Boxes, Lock, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { slugify } from '@scos/kernel';
import { post } from '@/lib/api';
import { cn } from '@/lib/format';
import { Icon, ICON_CHOICES } from '@/lib/icon';
import { AREAS, useDefs } from '@/lib/meta';
import { Button, Card, Dialog, Input, Label, PageHeader, Select, Textarea, rise, stagger } from '@/components/ui';

const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#f59e0b', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#64748b'];

export default function ObjectsAdmin() {
  const { data: defs = [] } = useDefs();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (sp.get('new') === '1') {
      setOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp]); // eslint-disable-line
  const list = defs.filter((d) => !q || d.label.toLowerCase().includes(q.toLowerCase()) || d.apiName.includes(q.toLowerCase()));
  return (
    <div className="space-y-6">
      <PageHeader title="Objects" subtitle="Standard and custom business objects. Click one to edit its fields, layout, workflow, approvals and rules." icon={<Boxes />} actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>New object</Button>} />
      <div className="relative w-80">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-3" />
        <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an object…" />
      </div>
      {AREAS.map((a) => {
        const items = list.filter((d) => (d.area ?? 'custom') === a.key);
        if (!items.length) return null;
        return (
          <div key={a.key}>
            <div className="text-xs uppercase tracking-widest text-fg-3 font-semibold mb-3 flex items-center gap-2"><Icon name={a.icon} className="size-3.5" />{a.label}</div>
            <motion.div variants={stagger} initial="hidden" animate="show" className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {items.map((d) => (
                <motion.div key={d.apiName} variants={rise}>
                  <Link to={`/admin/objects/${d.apiName}`}>
                    <Card spotlight className="p-4 hover:border-accent/40 transition group h-full">
                      <div className="flex items-start gap-3">
                        <motion.div layoutId={`icon-${d.apiName}`} className="size-10 rounded-xl grid place-items-center shrink-0" style={{ background: `${d.color}22`, color: d.color }}><Icon name={d.icon} className="size-5" /></motion.div>
                        <div className="min-w-0">
                          <div className="font-medium group-hover:text-accent transition flex items-center gap-1.5">{d.pluralLabel}{d.system && <Lock className="size-3 text-fg-3" />}</div>
                          <div className="text-[11px] font-mono text-fg-3">{d.apiName} · v{d.version}</div>
                        </div>
                      </div>
                      <div className="mt-3 flex gap-3 text-[11px] text-fg-3">
                        <span>{d.fields.length} fields</span>
                        {d.workflow && <span>{d.workflow.states.length} states</span>}
                        {!!d.rules?.length && <span>{d.rules.length} rules</span>}
                        {!!d.approvalPolicies?.length && <span>{d.approvalPolicies.length} approvals</span>}
                      </div>
                    </Card>
                  </Link>
                </motion.div>
              ))}
            </motion.div>
          </div>
        );
      })}
      <NewObjectDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function NewObjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [plural, setPlural] = useState('');
  const [apiName, setApiName] = useState('');
  const [touched, setTouched] = useState(false);
  const [icon, setIcon] = useState('Box');
  const [color, setColor] = useState(COLORS[1]);
  const [area, setArea] = useState('custom');
  const [description, setDescription] = useState('');
  const [numberPattern, setNumberPattern] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const qc = useQueryClient();
  const submit = async () => {
    setBusy(true);
    try {
      const d = await post<{ apiName: string }>('/meta/objects', { label, pluralLabel: plural || `${label}s`, apiName: apiName || slugify(label), icon, color, area, description, numberPattern: numberPattern || undefined });
      await qc.invalidateQueries({ queryKey: ['defs'] });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(`${label} created`, { description: 'It already has a name field, a description and a simple workflow. Shape it now.' });
      onClose();
      nav(`/admin/objects/${d.apiName}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="New custom object" icon={<Plus className="size-5 text-accent" />} width={600} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!label.trim()} onClick={submit}>Create object</Button></>}>
      <div className="grid grid-cols-2 gap-4">
        <div><Label required>Label</Label><Input autoFocus value={label} placeholder="Vendor" onChange={(e) => { setLabel(e.target.value); if (!touched) setApiName(slugify(e.target.value)); }} /></div>
        <div><Label>Plural</Label><Input value={plural} placeholder={label ? `${label}s` : 'Vendors'} onChange={(e) => setPlural(e.target.value)} /></div>
        <div><Label hint="immutable">API name</Label><Input className="font-mono" value={apiName} onChange={(e) => { setTouched(true); setApiName(slugify(e.target.value)); }} /></div>
        <div><Label>Area</Label><Select value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</Select></div>
        <div className="col-span-2"><Label>Description</Label><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="col-span-2"><Label hint="{YYYY} {FY} {SEQ:4}">Number pattern</Label><Input className="font-mono" placeholder="VEN-{SEQ:4}" value={numberPattern} onChange={(e) => setNumberPattern(e.target.value)} /></div>
        <div className="col-span-2">
          <Label>Color</Label>
          <div className="flex gap-2">{COLORS.map((c) => <motion.button whileTap={{ scale: 0.85 }} key={c} onClick={() => setColor(c)} className={cn('size-7 rounded-full transition', color === c && 'ring-2 ring-offset-2 ring-offset-panel ring-white/80')} style={{ background: c }} />)}</div>
        </div>
        <div className="col-span-2">
          <Label>Icon</Label>
          <div className="grid grid-cols-10 gap-1.5">
            {ICON_CHOICES.map((i) => (
              <button key={i} onClick={() => setIcon(i)} className={cn('aspect-square rounded-lg grid place-items-center border transition', icon === i ? 'border-transparent text-white' : 'border-line text-fg-2 hover:text-fg')} style={icon === i ? { background: color } : undefined}><Icon name={i} className="size-4" /></button>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
