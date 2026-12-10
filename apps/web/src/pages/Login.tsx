import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { auth, get, post } from '@/lib/api';
import { Avatar, Button, Spinner } from '@/components/ui';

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
  const { data: users = [], isError, isLoading } = useQuery<DemoUser[]>({ queryKey: ['demo-users'], queryFn: () => get('/auth/demo-users'), retry: false });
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
  const internal = users.filter((u) => u.kind !== 'portal');
  const external = users.filter((u) => u.kind === 'portal');
  const Row = ({ u }: { u: DemoUser }) => (
    <button onClick={() => login(u.email)} disabled={!!busy} className="group w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-hover border-b border-line last:border-0 transition-colors">
      <Avatar name={u.name} color={u.avatar_color} size={28} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium truncate">{u.name}</div>
        <div className="text-[12px] text-fg-3 truncate">{u.title}</div>
      </div>
      {busy === u.email ? <Spinner /> : <ChevronRight className="size-4 text-fg-3 opacity-0 group-hover:opacity-100" />}
    </button>
  );
  return (
    <div className="min-h-full flex flex-col items-center justify-center bg-bg px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="flex items-center gap-2 mb-8">
          <div className="size-7 rounded-md bg-fg text-bg grid place-items-center text-[13px] font-bold">S</div>
          <span className="font-semibold text-[15px] tracking-tight">SCOS</span>
        </div>
        <h1 className="text-[20px] font-semibold tracking-[-0.01em]">Sign in</h1>
        <p className="text-[13px] text-fg-2 mt-1 mb-5">Demo environment. Choose a user to sign in as; each has different roles and permissions.</p>

        <Button variant="secondary" size="lg" className="w-full mb-5" disabled title="Configured per tenant in production">
          Continue with SSO
        </Button>

        {isError && <div className="text-[13px] text-rose-600 dark:text-rose-400 p-3 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 mb-4">The API is not reachable. Start it with <code className="font-mono">pnpm dev</code>.</div>}
        {isLoading && <div className="py-10 grid place-items-center"><Spinner /></div>}

        {internal.length > 0 && (
          <>
            <div className="text-[12px] font-medium text-fg-3 mb-1.5">Employees</div>
            <div className="bg-panel border border-line rounded-lg elev-sm overflow-hidden max-h-[46vh] overflow-y-auto">
              {internal.map((u) => <Row key={u.id} u={u} />)}
            </div>
          </>
        )}
        {external.length > 0 && (
          <>
            <div className="text-[12px] font-medium text-fg-3 mt-4 mb-1.5">Customer portal</div>
            <div className="bg-panel border border-line rounded-lg elev-sm overflow-hidden">
              {external.map((u) => <Row key={u.id} u={u} />)}
            </div>
          </>
        )}
        <p className="text-[12px] text-fg-3 mt-6">Production sign-in uses your identity provider (Google Workspace or Microsoft Entra ID) with MFA.</p>
      </div>
    </div>
  );
}
