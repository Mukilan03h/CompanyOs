import { DndContext, DragOverlay, PointerSensor, closestCenter, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { motion } from 'motion/react';
import { Columns2, Eye, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { LayoutSection, ObjectDef } from '@scos/kernel';
import { cn } from '@/lib/format';
import { Button, Card, Input, Select } from '@/components/ui';
import { RecordForm } from '@/components/fields';
import { ExprInput } from '../ExprInput';
import type { Setter } from '../Designer';
import type { Def } from '@/lib/meta';

const POOL = '__pool__';

/** Drag-and-drop form layout (KRN-FORM-01). Fields can move between sections and the "unplaced" pool. */
export function LayoutEditor({ def, set }: { def: ObjectDef; set: Setter }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [active, setActive] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const sections = def.layout.sections;
  const placed = new Set(sections.flatMap((s) => s.fields));
  const pool = def.fields.filter((f) => !placed.has(f.key)).map((f) => f.key);
  const containerOf = (id: string) => (id === POOL || pool.includes(id) ? POOL : sections.find((s) => s.id === id || s.fields.includes(id))?.id);
  const label = (k: string) => def.fields.find((f) => f.key === k)?.label ?? k;

  const setSections = (fn: (s: LayoutSection[]) => LayoutSection[]) => set((d) => ({ ...d, layout: { sections: fn(d.layout.sections) } }));
  const onDragOver = (e: DragOverEvent) => {
    const from = containerOf(String(e.active.id));
    const to = e.over ? containerOf(String(e.over.id)) : undefined;
    if (!from || !to || from === to) return;
    const id = String(e.active.id);
    setSections((ss) =>
      ss.map((s) => {
        if (s.id === from) return { ...s, fields: s.fields.filter((k) => k !== id) };
        if (s.id === to) {
          const idx = s.fields.indexOf(String(e.over!.id));
          const fields = [...s.fields];
          fields.splice(idx >= 0 ? idx : fields.length, 0, id);
          return { ...s, fields };
        }
        return s;
      }),
    );
  };
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const id = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    const c = containerOf(id);
    if (!over || !c || c === POOL) return;
    setSections((ss) => ss.map((s) => (s.id === c && s.fields.includes(over) ? { ...s, fields: arrayMove(s.fields, s.fields.indexOf(id), s.fields.indexOf(over)) } : s)));
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setSections((ss) => [...ss, { id: `s${Date.now().toString(36)}`, title: 'New section', columns: 2, fields: [] }])}>Section</Button>
        <Button size="sm" variant={preview ? 'primary' : 'ghost'} icon={<Eye className="size-3.5" />} onClick={() => setPreview(!preview)}>Live preview</Button>
      </div>
      <div className={cn('grid gap-5', preview ? 'xl:grid-cols-2' : 'lg:grid-cols-[1fr_260px]')}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e: DragStartEvent) => setActive(String(e.active.id))} onDragOver={onDragOver} onDragEnd={onDragEnd}>
          <div className="space-y-4">
            {sections.map((s, si) => (
              <motion.div layout key={s.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <Input className="h-8 font-medium w-56" value={s.title} onChange={(e) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, title: e.target.value } : x)))} />
                    <Select className="h-8 w-28 text-[12px]" value={s.columns ?? 2} onChange={(e) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, columns: Number(e.target.value) as 2 } : x)))}><option value={1}>1 column</option><option value={2}>2 columns</option><option value={3}>3 columns</option></Select>
                    <div className="flex-1 min-w-48"><ExprInput object={def.apiName} value={s.visibleWhen ?? ''} onChange={(v) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, visibleWhen: v || undefined } : x)))} placeholder="Show section when… (optional)" /></div>
                    <Button size="icon" variant="ghost" onClick={() => setSections((ss) => ss.filter((_, i) => i !== si))}><Trash2 className="size-4" /></Button>
                  </div>
                  <Droppable id={s.id}>
                    <SortableContext items={s.fields} strategy={verticalListSortingStrategy}>
                      <div className={cn('grid gap-2 min-h-12', s.columns === 1 ? 'grid-cols-1' : s.columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
                        {s.fields.map((k) => <Chip key={k} id={k} label={label(k)} type={def.fields.find((f) => f.key === k)?.type} />)}
                      </div>
                    </SortableContext>
                  </Droppable>
                </Card>
              </motion.div>
            ))}
          </div>
          {!preview && (
            <Card className="p-4 h-fit sticky top-4">
              <div className="text-[12px] font-medium text-fg-3 font-semibold mb-3 flex items-center gap-1.5"><Columns2 className="size-3.5" />Unplaced fields</div>
              <Droppable id={POOL}>
                <SortableContext items={pool} strategy={verticalListSortingStrategy}>
                  <div className="space-y-2 min-h-16">
                    {pool.map((k) => <Chip key={k} id={k} label={label(k)} type={def.fields.find((f) => f.key === k)?.type} />)}
                    {!pool.length && <div className="text-[12px] text-fg-3">All fields are placed. Drag one here to hide it from the form.</div>}
                  </div>
                </SortableContext>
              </Droppable>
            </Card>
          )}
          <DragOverlay>{active ? <div className="px-3 py-2 rounded-md bg-panel border border-line-2 text-[13px] elev-lg">{label(active)}</div> : null}</DragOverlay>
        </DndContext>
        {preview && <PreviewForm def={def} />}
      </div>
    </div>
  );
}

function PreviewForm({ def }: { def: ObjectDef }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  return (
    <Card className="p-6 h-fit sticky top-4">
      <div className="text-[12px] text-fg-3 mb-4">Preview — conditions evaluate live as you type</div>
      <RecordForm def={def as Def} values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} mode="create" status={def.workflow?.initial} />
    </Card>
  );
}

function Droppable({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} className={cn('rounded-md transition p-1 -m-1', isOver && 'bg-accent/8 ring-1 ring-accent/40')}>{children}</div>;
}

function Chip({ id, label, type }: { id: string; label: string; type?: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} {...attributes} {...listeners} className={cn('flex items-center gap-2 px-3 py-2 rounded-md border border-line bg-panel-2 text-[13px] cursor-grab active:cursor-grabbing select-none', isDragging && 'opacity-30')}>
      <GripVertical className="size-3.5 text-fg-3" />
      <span className="truncate flex-1">{label}</span>
      <span className="text-[10px] font-mono text-fg-3">{type}</span>
    </div>
  );
}
