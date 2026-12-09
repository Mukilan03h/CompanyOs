import { motion } from 'motion/react';
import { Plus, Table2, Trash2, X } from 'lucide-react';
import type { DecisionTable, ObjectDef } from '@scos/kernel';
import { Button, Card, Empty, Input, Label } from '@/components/ui';
import type { Setter } from '../Designer';

/** Decision tables (KRN-RULE-04): first matching row wins; use with decide("table_id", in1, in2…) in any expression. */
export function TablesEditor({ def, set }: { def: ObjectDef; set: Setter }) {
  const tables = def.decisionTables ?? [];
  const setT = (fn: (t: DecisionTable[]) => DecisionTable[]) => set((d) => ({ ...d, decisionTables: fn(d.decisionTables ?? []) }));
  const upd = (ti: number, fn: (t: DecisionTable) => DecisionTable) => setT((ts) => ts.map((t, i) => (i === ti ? fn(structuredClone(t)) : t)));
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button icon={<Plus className="size-4" />} onClick={() => setT((ts) => [...ts, { id: `table_${ts.length + 1}`, name: 'New table', inputs: [{ key: 'in1', label: 'Input' }], outputs: [{ key: 'out', label: 'Output', type: 'number' }], rows: [{ match: { in1: '*' }, result: { out: 0 } }] }])}>Decision table</Button>
        <span className="text-xs text-fg-3">Call from any formula or rule: <code className="font-mono text-accent">decide("table_id", input…).output</code>. First matching row wins; <code>*</code> matches anything.</span>
      </div>
      {!tables.length && <Empty title="No decision tables" icon={<Table2 />}>Great for rate cards, discount bands, SLA matrices and tax rules.</Empty>}
      {tables.map((t, ti) => (
        <motion.div key={ti} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap gap-3 items-end">
              <div className="w-64"><Label>Name</Label><Input value={t.name} onChange={(e) => upd(ti, (x) => ({ ...x, name: e.target.value }))} /></div>
              <div className="w-48"><Label>Id</Label><Input className="font-mono" value={t.id} onChange={(e) => upd(ti, (x) => ({ ...x, id: e.target.value.replace(/[^a-z0-9_]/g, '') }))} /></div>
              <Button size="sm" variant="ghost" onClick={() => upd(ti, (x) => { const k = `in${x.inputs.length + 1}`; x.inputs.push({ key: k, label: 'Input' }); x.rows.forEach((r) => (r.match[k] = '*')); return x; })}>+ input</Button>
              <Button size="sm" variant="ghost" onClick={() => upd(ti, (x) => { const k = `out${x.outputs.length + 1}`; x.outputs.push({ key: k, label: 'Output', type: 'number' }); return x; })}>+ output</Button>
              <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-3.5" />} onClick={() => setT((ts) => ts.filter((_, i) => i !== ti))}>Delete</Button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-fg/[.03]">
                    {t.inputs.map((inp, ii) => (
                      <th key={inp.key} className="p-1.5 border-r border-line text-left"><div className="text-[9px] uppercase tracking-wider text-sky-400 px-1">when</div><Input className="h-7 text-xs" value={inp.label} onChange={(e) => upd(ti, (x) => { x.inputs[ii].label = e.target.value; return x; })} /></th>
                    ))}
                    {t.outputs.map((o, oi) => (
                      <th key={o.key} className="p-1.5 border-r border-line text-left"><div className="text-[9px] uppercase tracking-wider text-emerald-400 px-1">then · <span className="font-mono normal-case">.{o.key}</span></div><div className="flex gap-1"><Input className="h-7 text-xs" value={o.label} onChange={(e) => upd(ti, (x) => { x.outputs[oi].label = e.target.value; return x; })} /><Input className="h-7 text-xs w-20 font-mono" value={o.key} onChange={(e) => upd(ti, (x) => { const old = x.outputs[oi].key; const nk = e.target.value.replace(/[^a-z0-9_]/gi, ''); x.outputs[oi].key = nk; x.rows.forEach((r) => { r.result[nk] = r.result[old]; if (nk !== old) delete r.result[old]; }); return x; })} /></div></th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, ri) => (
                    <tr key={ri} className="border-t border-line">
                      {t.inputs.map((inp) => <td key={inp.key} className="p-1 border-r border-line"><Input className="h-7 text-xs font-mono" value={r.match[inp.key] ?? '*'} onChange={(e) => upd(ti, (x) => { x.rows[ri].match[inp.key] = e.target.value; return x; })} /></td>)}
                      {t.outputs.map((o) => <td key={o.key} className="p-1 border-r border-line"><Input className="h-7 text-xs font-mono" value={String(r.result[o.key] ?? '')} onChange={(e) => upd(ti, (x) => { const v = e.target.value; x.rows[ri].result[o.key] = o.type === 'text' || v === '' || isNaN(Number(v)) ? v : Number(v); return x; })} /></td>)}
                      <td className="text-center"><button className="text-fg-3 hover:text-rose-400" onClick={() => upd(ti, (x) => { x.rows.splice(ri, 1); return x; })}><X className="size-3.5" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => upd(ti, (x) => { x.rows.push({ match: Object.fromEntries(x.inputs.map((i) => [i.key, '*'])), result: Object.fromEntries(x.outputs.map((o) => [o.key, o.type === 'text' ? '' : 0])) }); return x; })}>Row</Button>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}
