import { motion } from 'motion/react';
import { GitBranch, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import { Link } from 'react-router';
import { Icon } from '@/lib/icon';
import { useDefs } from '@/lib/meta';
import { Badge, Card, PageHeader, rise, stagger } from '@/components/ui';

/** Cross-object overview of every rule, automation, approval policy and transition action. */
export default function Automations() {
  const { data: defs = [] } = useDefs();
  const rows = defs.flatMap((d) => [
    ...(d.rules ?? []).map((r) => ({ d, kind: r.kind, name: r.name, when: r.trigger, detail: r.condition, active: r.active, actions: r.actions?.length ?? 0 })),
    ...(d.workflow?.transitions ?? []).filter((t) => t.actions?.length || t.approvalPolicy).map((t) => ({ d, kind: 'transition' as const, name: t.label, when: `${t.from.join('|')} → ${t.to}`, detail: t.guard ?? '', active: true, actions: t.actions?.length ?? 0, approval: t.approvalPolicy })),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Automations" subtitle={`${rows.length} rules, automations and workflow actions across ${defs.length} objects. All of them are metadata — edit any in its object designer.`} icon={<Zap />} />
      <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-2">
        {rows.map((r, i) => (
          <motion.div key={i} variants={rise}>
            <Link to={`/admin/objects/${r.d.apiName}`}>
              <Card className="px-5 py-3 flex items-center gap-4 hover:border-accent/40 transition">
                <span className="size-8 rounded-lg grid place-items-center shrink-0 bg-bg-2 border border-line text-fg-2"><Icon name={r.d.icon} className="size-4" /></span>
                <span className={r.kind === 'validation' ? 'text-rose-600 dark:text-rose-400' : r.kind === 'automation' ? 'text-amber-600 dark:text-amber-400' : 'text-fg-3'}>{r.kind === 'validation' ? <ShieldAlert className="size-4" /> : r.kind === 'automation' ? <Zap className="size-4" /> : <GitBranch className="size-4" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium">{r.name} <span className="text-fg-3 font-normal">· {r.d.label}</span></div>
                  <div className="text-[11px] text-fg-3 font-mono truncate">on {r.when}{r.detail ? ` · ${r.detail}` : ''}</div>
                </div>
                {'approval' in r && r.approval && <Badge color="#f59e0b"><ShieldCheck className="size-3 inline" /> approval</Badge>}
                {r.actions > 0 && <Badge color="#8b5cf6" dot={false}>{r.actions} action{r.actions > 1 ? 's' : ''}</Badge>}
                {!r.active && <Badge color="#64748b">off</Badge>}
              </Card>
            </Link>
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}
