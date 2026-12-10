import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, Reorder } from 'motion/react';
import { GripVertical, LayoutDashboard, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { del, get, post, put } from '@/lib/api';
import { useDefs, useMe } from '@/lib/meta';
import { Button, Dialog, Empty, Input, Label, PageHeader, Select, Tabs } from '@/components/ui';
import { Widget, type WidgetDef } from '@/components/Widget';
import type { Dashboard } from './Home';
import { ExprInput } from './admin/ExprInput';

export default function Dashboards() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: boards = [] } = useQuery<Dashboard[]>({ queryKey: ['dashboards'], queryFn: () => get('/dashboards') });
  const [active, setActive] = useState<string>('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Dashboard | null>(null);
  const [widgetDlg, setWidgetDlg] = useState<WidgetDef | null>(null);
  const board = boards.find((b) => b.id === active) ?? boards[0];
  useEffect(() => {
    if (board) setDraft(structuredClone(board));
  }, [board?.id, boards]); // eslint-disable-line

  const save = useMutation({
    mutationFn: (b: Dashboard) => put(`/dashboards/${b.id}`, b),
    onSuccess: () => {
      toast.success('Dashboard saved');
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['dashboards'] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const create = async () => {
    const { id } = await post<{ id: string }>('/dashboards', { name: 'My dashboard', widgets: [], roles: [] });
    await qc.invalidateQueries({ queryKey: ['dashboards'] });
    setActive(id);
    setEditing(true);
  };
  const remove = async () => {
    if (!board || !confirm(`Delete "${board.name}"?`)) return;
    await del(`/dashboards/${board.id}`);
    setActive('');
    qc.invalidateQueries({ queryKey: ['dashboards'] });
  };
  const canEdit = board && (me?.admin || board.owner_id === me?.id);
  const widgets = editing ? draft?.widgets ?? [] : board?.widgets ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboards"
        subtitle="Live, permission-aware metrics. Every number shows its lineage."
        icon={<LayoutDashboard />}
        actions={
          <>
            {canEdit && !editing && (
              <Button variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {editing && (
              <>
                <Button variant="ghost" onClick={() => { setEditing(false); setDraft(structuredClone(board!)); }}>Cancel</Button>
                <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={remove}>Delete</Button>
                <Button icon={<Save className="size-4" />} loading={save.isPending} onClick={() => draft && save.mutate(draft)}>Save</Button>
              </>
            )}
            {!editing && <Button icon={<Plus className="size-4" />} onClick={create}>New dashboard</Button>}
          </>
        }
      />
      {boards.length > 0 && <Tabs layoutId="dash-tabs" tabs={boards.map((b) => ({ key: b.id, label: b.name }))} value={board?.id ?? ''} onChange={(k) => { setActive(k); setEditing(false); }} />}
      {editing && draft && (
        <div className="flex items-end gap-3">
          <div className="w-80">
            <Label>Name</Label>
            <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setWidgetDlg({ id: crypto.randomUUID().slice(0, 8), type: 'kpi', title: 'New metric', object: 'opportunity', aggregate: 'count', w: 1 })}>
            Add widget
          </Button>
        </div>
      )}
      {!board ? (
        <Empty title="No dashboards" icon={<LayoutDashboard />} action={<Button onClick={create}>Create dashboard</Button>} />
      ) : editing && draft ? (
        <Reorder.Group axis="y" values={draft.widgets} onReorder={(ws) => setDraft({ ...draft, widgets: ws })} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {draft.widgets.map((w) => (
            <Reorder.Item key={w.id} value={w} className={w.w === 2 ? 'col-span-2 relative' : w.w === 4 ? 'col-span-full relative' : 'relative'}>
              <div className="absolute z-10 top-2 right-2 flex gap-1">
                <button className="p-1.5 rounded-md bg-panel border border-line elev-sm hover:bg-hover cursor-grab" aria-label="Drag"><GripVertical className="size-3.5" /></button>
                <button className="p-1.5 rounded-md bg-panel border border-line elev-sm hover:bg-hover" onClick={() => setWidgetDlg(w)} aria-label="Edit"><Pencil className="size-3.5" /></button>
                <button className="p-1.5 rounded-md bg-panel border border-line elev-sm hover:bg-hover text-rose-600 dark:text-rose-400" onClick={() => setDraft({ ...draft, widgets: draft.widgets.filter((x) => x.id !== w.id) })} aria-label="Remove"><X className="size-3.5" /></button>
              </div>
              <Widget w={w} className="ring-1 ring-accent/30 ring-dashed" />
            </Reorder.Item>
          ))}
        </Reorder.Group>
      ) : (
        <motion.div key={board.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <AnimatePresence>
            {widgets.map((w, i) => (
              <motion.div key={w.id} className={w.w === 2 ? 'col-span-2' : w.w === 4 ? 'col-span-full' : ''}>
                <Widget w={w} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      {widgetDlg && draft && (
        <WidgetEditor
          w={widgetDlg}
          onClose={() => setWidgetDlg(null)}
          onSave={(w) => {
            const exists = draft.widgets.some((x) => x.id === w.id);
            setDraft({ ...draft, widgets: exists ? draft.widgets.map((x) => (x.id === w.id ? w : x)) : [...draft.widgets, w] });
            setWidgetDlg(null);
          }}
        />
      )}
    </div>
  );
}

function WidgetEditor({ w: init, onClose, onSave }: { w: WidgetDef; onClose: () => void; onSave: (w: WidgetDef) => void }) {
  const { data: defs = [] } = useDefs();
  const [w, setW] = useState(init);
  const def = defs.find((d) => d.apiName === w.object);
  const numeric = def?.fields.filter((f) => ['money', 'integer', 'decimal', 'percent', 'rollup', 'duration', 'rating'].includes(f.type) || (f.type === 'formula' && ['number', 'money', 'percent'].includes(f.formulaType ?? ''))) ?? [];
  const groupable = def?.fields.filter((f) => ['select', 'lookup', 'user', 'boolean'].includes(f.type) || (f.type === 'formula' && f.formulaType === 'text')) ?? [];
  return (
    <Dialog open onClose={onClose} title="Widget" width={640} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(w)}>Apply</Button></>}>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Label>Title</Label><Input value={w.title} onChange={(e) => setW({ ...w, title: e.target.value })} /></div>
        <div><Label>Visual</Label><Select value={w.type} onChange={(e) => setW({ ...w, type: e.target.value as WidgetDef['type'], w: e.target.value === 'kpi' ? 1 : 2 })}><option value="kpi">KPI number</option><option value="bar">Bar chart</option><option value="donut">Donut</option></Select></div>
        <div><Label>Width</Label><Select value={w.w ?? 1} onChange={(e) => setW({ ...w, w: Number(e.target.value) as 1 })}><option value={1}>1 column</option><option value={2}>2 columns</option><option value={4}>Full width</option></Select></div>
        <div><Label>Object</Label><Select value={w.object} onChange={(e) => setW({ ...w, object: e.target.value, field: undefined, groupBy: undefined })}>{defs.map((d) => <option key={d.apiName} value={d.apiName}>{d.pluralLabel}</option>)}</Select></div>
        <div><Label>Aggregate</Label><Select value={w.aggregate} onChange={(e) => setW({ ...w, aggregate: e.target.value as WidgetDef['aggregate'] })}>{['count', 'sum', 'avg', 'min', 'max'].map((a) => <option key={a}>{a}</option>)}</Select></div>
        {w.aggregate !== 'count' && (
          <div><Label>Field</Label><Select value={w.field ?? ''} onChange={(e) => setW({ ...w, field: e.target.value })}><option value="">—</option>{numeric.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></div>
        )}
        {w.type !== 'kpi' && (
          <div><Label>Group by</Label><Select value={w.groupBy ?? ''} onChange={(e) => setW({ ...w, groupBy: e.target.value || undefined })}><option value="">—</option>{def?.workflow && <option value="status">Status</option>}{groupable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</Select></div>
        )}
        <div className="col-span-2"><Label hint="expression">Filter</Label><ExprInput object={w.object} value={w.filter ?? ''} onChange={(v) => setW({ ...w, filter: v || undefined })} placeholder='status == "active"' /></div>
        <div className="col-span-2"><Widget w={w} /></div>
      </div>
    </Dialog>
  );
}
