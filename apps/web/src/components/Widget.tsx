import { useQuery } from '@tanstack/react-query';
import { Info, Lock } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { post } from '@/lib/api';
import { cn, fmtCompactINR, fmtNum } from '@/lib/format';
import { Card, Skeleton } from './ui';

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

/** Restrained categorical palette: one hue family, distinguished by lightness, plus neutrals. */
const PALETTE = ['#3b5bdb', '#748ffc', '#a5b4fc', '#1e3a8a', '#94a3b8', '#cbd5e1', '#475569', '#64748b'];
const tooltipStyle = { background: 'var(--color-panel)', border: '1px solid var(--color-line)', borderRadius: 6, fontSize: 12, boxShadow: 'var(--shadow-md)', padding: '6px 10px' };

export function useWidget(w: WidgetDef) {
  return useQuery<Result>({ queryKey: ['widget', w.object, w.aggregate, w.field, w.groupBy, w.filter], queryFn: () => post('/analytics/query', w), staleTime: 30_000 });
}

export function Widget({ w, onClick, className }: { w: WidgetDef; onClick?: () => void; className?: string }) {
  const { data, isLoading, isError } = useWidget(w);
  const [showLineage, setShowLineage] = useState(false);
  const fmt = (n: number) => (data?.isMoney ? fmtCompactINR(n) : w.format === 'percent' ? `${fmtNum(n, 1)}%` : fmtNum(n, n % 1 ? 1 : 0));
  const groups = data?.groups ?? [];
  const many = groups.length > 4;
  return (
    <Card className={cn('flex flex-col', w.type === 'kpi' ? 'px-4 py-3 min-h-[92px]' : 'p-4 min-h-[280px]', className)} onClick={onClick}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[12.5px] text-fg-2">{w.title}</div>
        {data?.lineage && (
          <span className="relative text-fg-3 hover:text-fg-2 cursor-help" onMouseEnter={() => setShowLineage(true)} onMouseLeave={() => setShowLineage(false)} aria-label="How this is calculated">
            <Info className="size-3.5" />
            {showLineage && (
              <div className="absolute right-0 top-5 z-30 w-64 text-left bg-panel border border-line rounded-md p-2.5 text-[11.5px] text-fg-2 elev-lg">
                <div className="font-mono text-fg">{data.lineage.metric}</div>
                {data.lineage.filter && <div className="font-mono mt-1 break-words">where {data.lineage.filter}</div>}
                <div className="mt-1 text-fg-3">{data.lineage.records} records, filtered by your permissions</div>
              </div>
            )}
          </span>
        )}
      </div>
      {isLoading ? (
        <Skeleton className={w.type === 'kpi' ? 'mt-3 h-7 w-1/2' : 'mt-4 flex-1'} />
      ) : isError ? (
        <div className="mt-3 text-[13px] text-fg-3">Could not load</div>
      ) : data?.restricted ? (
        <div className="mt-3 text-[13px] text-fg-3 flex items-center gap-1.5">
          <Lock className="size-3.5" /> Not available for your role
        </div>
      ) : w.type === 'kpi' ? (
        <div className="mt-auto pt-2 text-[22px] font-semibold tracking-[-0.01em] tabular-nums">{fmt(data?.value ?? 0)}</div>
      ) : w.type === 'bar' ? (
        <div className="flex-1 mt-3 -ml-2">
          <ResponsiveContainer width="100%" height={many ? 230 : 210}>
            <BarChart data={groups} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--color-line)" />
              <XAxis dataKey="label" tick={{ fill: 'var(--color-fg-3)', fontSize: 11 }} axisLine={{ stroke: 'var(--color-line)' }} tickLine={false} interval={0} angle={many ? -30 : 0} textAnchor={many ? 'end' : 'middle'} height={many ? 56 : 22} tickFormatter={(s: string) => (s.length > 14 ? s.slice(0, 13) + '…' : s)} />
              <YAxis tick={{ fill: 'var(--color-fg-3)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={fmt} width={52} />
              <Tooltip cursor={{ fill: 'var(--color-hover)' }} contentStyle={tooltipStyle} formatter={(v) => fmt(Number(v))} />
              <Bar dataKey="value" fill={PALETTE[0]} radius={[2, 2, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className={cn('flex-1 mt-2 flex gap-4', (w.w ?? 1) === 1 ? 'flex-col' : 'items-center')}>
          <ResponsiveContainer width={(w.w ?? 1) === 1 ? '100%' : '50%'} height={(w.w ?? 1) === 1 ? 140 : 200}>
            <PieChart>
              <Pie data={groups} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="92%" paddingAngle={1} stroke="var(--color-panel)" strokeWidth={2} isAnimationActive={false}>
                {groups.map((g, i) => (
                  <Cell key={g.key} fill={PALETTE[i % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => fmt(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex-1 space-y-1 text-[12px] min-w-0">
            {groups.map((g, i) => (
              <div key={g.key} className="flex items-center gap-2">
                <span className="size-2 rounded-sm shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="truncate text-fg-2">{g.label}</span>
                <span className="ml-auto tabular-nums text-fg">{fmt(g.value)}</span>
              </div>
            ))}
            {!groups.length && <div className="text-fg-3">No data</div>}
          </div>
        </div>
      )}
    </Card>
  );
}
