import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Info, Lock } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { post } from '@/lib/api';
import { cn, fmtCompactINR, fmtNum } from '@/lib/format';
import { AnimatedNumber, Card, Skeleton } from './ui';

export interface WidgetDef {
  id: string;
  type: 'kpi' | 'bar' | 'donut';
  title: string;
  object: string;
  aggregate: 'count' | 'sum' | 'avg' | 'min' | 'max';
  field?: string;
  groupBy?: string;
  filter?: string;
  format?: 'percent' | 'number' | 'money';
  w?: 1 | 2 | 4;
}
interface Result {
  value?: number;
  groups?: { key: string; label: string; color?: string; value: number; count: number }[];
  isMoney?: boolean;
  restricted?: boolean;
  lineage?: { metric: string; filter: string | null; records: number };
}

const PALETTE = ['#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e', '#6366f1', '#14b8a6', '#f97316', '#e11d48', '#84cc16'];

export function useWidget(w: WidgetDef) {
  return useQuery<Result>({ queryKey: ['widget', w.object, w.aggregate, w.field, w.groupBy, w.filter], queryFn: () => post('/analytics/query', w), staleTime: 30_000 });
}

export function Widget({ w, onClick, className }: { w: WidgetDef; onClick?: () => void; className?: string }) {
  const { data, isLoading, isError } = useWidget(w);
  const [showLineage, setShowLineage] = useState(false);
  const fmt = (n: number) => (data?.isMoney ? fmtCompactINR(n) : w.format === 'percent' ? `${fmtNum(n, 1)}%` : fmtNum(n, n % 1 ? 1 : 0));
  return (
    <Card spotlight className={cn('p-5 flex flex-col min-h-[140px]', w.type !== 'kpi' && 'min-h-[300px]', className)} onClick={onClick}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[13px] text-fg-2 font-medium">{w.title}</div>
        {data?.lineage && (
          <button className="text-fg-3 hover:text-fg relative" onMouseEnter={() => setShowLineage(true)} onMouseLeave={() => setShowLineage(false)} aria-label="Metric lineage">
            <Info className="size-3.5" />
            {showLineage && (
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="absolute right-0 top-5 z-30 w-64 text-left glass-strong rounded-xl p-3 text-[11px] text-fg-2 shadow-xl">
                <div className="font-mono text-accent">{data.lineage.metric}</div>
                {data.lineage.filter && <div className="font-mono mt-1 break-words">where {data.lineage.filter}</div>}
                <div className="mt-1">{data.lineage.records} records · your permissions applied</div>
              </motion.div>
            )}
          </button>
        )}
      </div>
      {isLoading ? (
        <Skeleton className="mt-4 h-10 w-2/3" />
      ) : isError ? (
        <div className="mt-4 text-sm text-rose-400">Could not load</div>
      ) : data?.restricted ? (
        <div className="mt-4 text-sm text-fg-3 flex items-center gap-2">
          <Lock className="size-4" /> Restricted for your role
        </div>
      ) : w.type === 'kpi' ? (
        <div className="mt-auto pt-4 text-3xl font-semibold tracking-tight">
          <AnimatedNumber value={data?.value ?? 0} format={fmt} />
        </div>
      ) : w.type === 'bar' ? (
        <div className="flex-1 mt-4 -ml-3">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data?.groups ?? []} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <XAxis dataKey="label" tick={{ fill: 'var(--color-fg-3)', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} angle={(data?.groups?.length ?? 0) > 4 ? -28 : 0} textAnchor={(data?.groups?.length ?? 0) > 4 ? 'end' : 'middle'} height={(data?.groups?.length ?? 0) > 4 ? 54 : 24} tickFormatter={(s: string) => (s.length > 12 ? s.slice(0, 11) + '…' : s)} />
              <YAxis tick={{ fill: 'var(--color-fg-3)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={fmt} width={56} />
              <Tooltip cursor={{ fill: 'rgba(139,92,246,.08)' }} contentStyle={{ background: 'var(--color-panel-2)', border: '1px solid var(--color-line)', borderRadius: 12, fontSize: 12 }} formatter={(v) => fmt(Number(v))} />
              <Bar dataKey="value" radius={[8, 8, 2, 2]} animationDuration={900}>
                {(data?.groups ?? []).map((g, i) => (
                  <Cell key={g.key} fill={g.color ?? PALETTE[i % PALETTE.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className={cn('flex-1 mt-2 flex gap-4', (w.w ?? 1) === 1 ? 'flex-col items-stretch' : 'items-center')}>
          <ResponsiveContainer width={(w.w ?? 1) === 1 ? '100%' : '55%'} height={(w.w ?? 1) === 1 ? 150 : 220}>
            <PieChart>
              <Pie data={data?.groups ?? []} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="92%" paddingAngle={3} cornerRadius={6} stroke="none" animationDuration={900}>
                {(data?.groups ?? []).map((g, i) => (
                  <Cell key={g.key} fill={g.color ?? PALETTE[i % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: 'var(--color-panel-2)', border: '1px solid var(--color-line)', borderRadius: 12, fontSize: 12 }} formatter={(v) => fmt(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex-1 space-y-1.5 text-xs min-w-0">
            {(data?.groups ?? []).map((g, i) => (
              <div key={g.key} className="flex items-center gap-2">
                <span className="size-2.5 rounded-full shrink-0" style={{ background: g.color ?? PALETTE[i % PALETTE.length] }} />
                <span className="truncate text-fg-2">{g.label}</span>
                <span className="ml-auto font-medium tabular-nums">{fmt(g.value)}</span>
              </div>
            ))}
            {!data?.groups?.length && <div className="text-fg-3">No data</div>}
          </div>
        </div>
      )}
    </Card>
  );
}
