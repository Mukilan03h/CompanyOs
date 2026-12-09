import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, Fingerprint, ShieldCheck, Sparkles, Workflow } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { auth, get, post } from '@/lib/api';
import { cn } from '@/lib/format';
import { Aurora } from '@/components/Shell';
import { Avatar } from '@/components/ui';

interface DemoUser {
  id: string;
  name: string;
  email: string;
  title: string;
  roles: string[];
  avatar_color: string;
  kind: string;
}

export default function Login() {
  const { data: users = [], isError } = useQuery<DemoUser[]>({ queryKey: ['demo-users'], queryFn: () => get('/auth/demo-users'), retry: false });
  const [busy, setBusy] = useState<string | null>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  const login = async (email: string) => {
    setBusy(email);
    try {
      const { token } = await post<{ token: string }>('/auth/login', { email });
      auth.set(token);
      qc.clear();
      nav('/');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="min-h-full grid lg:grid-cols-[1.1fr_1fr]">
      <Aurora />
      <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3">
          <div className="size-11 rounded-2xl bg-gradient-brand grid place-items-center text-white font-black text-lg shadow-[0_10px_40px_-6px_rgba(124,58,237,.9)]">S</div>
          <div>
            <div className="font-semibold">Software Company OS</div>
            <div className="text-xs text-fg-3">Opportunity → project → profit, in one graph</div>
          </div>
        </motion.div>
        <div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.1 } }} className="text-5xl xl:text-6xl font-semibold tracking-tight leading-[1.05]">
            Run the whole company
            <br />
            on <span className="text-gradient">metadata</span>,
            <br />
            not code.
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.25 } }} className="mt-6 text-fg-2 max-w-lg text-lg">
            Every object, field, form, workflow, approval and rule is configurable — while money, audit and permissions stay mathematically safe.
          </motion.p>
          <div className="mt-10 grid grid-cols-3 gap-3 max-w-xl">
            {[
              { i: <Sparkles className="size-5" />, t: 'No-code objects', d: 'Fields, layouts, formulas' },
              { i: <Workflow className="size-5" />, t: 'Visual workflows', d: 'States, guards, approvals' },
              { i: <ShieldCheck className="size-5" />, t: 'Provable trust', d: 'Hash-chained audit' },
            ].map((x, i) => (
              <motion.div key={x.t} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.35 + i * 0.08 } }} className="glass rounded-2xl p-4">
                <div className="text-accent">{x.i}</div>
                <div className="mt-3 font-medium text-sm">{x.t}</div>
                <div className="text-xs text-fg-3">{x.d}</div>
              </motion.div>
            ))}
          </div>
        </div>
        <div className="text-xs text-fg-3">Internal system · Production sign-in uses company SSO (Google Workspace / Entra ID) with MFA.</div>
      </div>

      <div className="relative flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 24 }} className="w-full max-w-lg glass-strong rounded-3xl p-7 shadow-2xl">
          <div className="flex items-center gap-3 mb-1">
            <Fingerprint className="size-6 text-accent" />
            <h2 className="text-xl font-semibold">Sign in to the demo tenant</h2>
          </div>
          <p className="text-sm text-fg-2 mb-5">Pick a persona — each sees a different home, menu, data and actions from the same policy engine.</p>
          {isError && <div className="text-sm text-rose-400 p-3 rounded-xl bg-rose-500/10 mb-3">API not reachable. Start it with <code>pnpm dev</code>.</div>}
          <div className="grid gap-1.5 max-h-[62vh] overflow-y-auto pr-1 -mr-1">
            {[...users].sort((a, b) => (a.kind === 'portal' ? 1 : 0) - (b.kind === 'portal' ? 1 : 0)).map((u, i) => (
              <motion.button
                key={u.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0, transition: { delay: 0.03 * i } }}
                whileHover={{ x: 4 }}
                onClick={() => login(u.email)}
                disabled={!!busy}
                className={cn('group flex items-center gap-3 p-2.5 rounded-2xl text-left border border-transparent hover:border-line hover:bg-fg/[.04] transition', u.kind === 'portal' && 'mt-3 border-dashed !border-rose-400/40')}
              >
                <Avatar name={u.name} color={u.avatar_color} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium flex items-center gap-2">
                    {u.name}
                    {u.kind === 'portal' && <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-400 font-semibold uppercase tracking-wide">Customer portal</span>}
                  </div>
                  <div className="text-xs text-fg-3 truncate">
                    {u.title} · {u.roles.map((r) => r.replace(/_/g, ' ')).join(', ')}
                  </div>
                </div>
                {busy === u.email ? (
                  <span className="size-4 rounded-full border-2 border-accent border-t-transparent animate-spin" />
                ) : (
                  <ArrowRight className="size-4 text-fg-3 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition" />
                )}
              </motion.button>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
