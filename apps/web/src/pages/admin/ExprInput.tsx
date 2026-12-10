import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Braces, CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { get, post } from '@/lib/api';
import { cn } from '@/lib/format';
import { inputCls } from '@/components/ui';
import { useDefs } from '@/lib/meta';

interface CheckResult {
  ok: boolean;
  error?: string;
  identifiers?: string[];
  unknown?: string[];
  value?: unknown;
  evalError?: string;
}

/**
 * Expression editor with live validation against the kernel parser on the server,
 * unknown-field detection and autocomplete for fields + whitelisted functions.
 */
export function ExprInput({ value, onChange, object, placeholder, multiline, recordId, extraFields = [] }: { value: string; onChange: (v: string) => void; object?: string; placeholder?: string; multiline?: boolean; recordId?: string; extraFields?: string[] }) {
  const [res, setRes] = useState<CheckResult | null>(null);
  const [focus, setFocus] = useState(false);
  const [word, setWord] = useState('');
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const { data: fns = [] } = useQuery<{ name: string; sig: string; doc: string }[]>({ queryKey: ['fns'], queryFn: () => get('/meta/functions'), staleTime: Infinity });
  const { data: defs = [] } = useDefs();
  const def = defs.find((d) => d.apiName === object);
  useEffect(() => {
    if (!value.trim()) return setRes(null);
    const t = setTimeout(() => {
      post<CheckResult>('/meta/expr/check', { expr: value, object, recordId })
        .then((r) => setRes({ ...r, unknown: (r.unknown ?? []).filter((u) => !extraFields.includes(u)) }))
        .catch(() => setRes(null));
    }, 300);
    return () => clearTimeout(t);
  }, [value, object, recordId, extraFields.join()]); // eslint-disable-line

  const suggestions = word.length >= 1
    ? [
        ...(def?.fields ?? []).filter((f) => f.key.startsWith(word) || f.label.toLowerCase().startsWith(word.toLowerCase())).map((f) => ({ insert: f.key, label: f.key, hint: `${f.label} · ${f.type}` })),
        ...['status', '$user', '$old', '$today'].filter((k) => k.startsWith(word)).map((k) => ({ insert: k, label: k, hint: 'context' })),
        ...fns.filter((f) => f.name.toLowerCase().startsWith(word.toLowerCase())).map((f) => ({ insert: `${f.name}(`, label: f.sig, hint: f.doc })),
      ].slice(0, 8)
    : [];

  const onInput = (v: string, caret: number) => {
    onChange(v);
    const m = /[\w$.]+$/.exec(v.slice(0, caret));
    setWord(m ? m[0] : '');
  };
  const pick = (insert: string) => {
    const el = ref.current;
    if (!el) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, caret - word.length);
    const next = before + insert + value.slice(caret);
    onChange(next);
    setWord('');
    requestAnimationFrame(() => {
      el.focus();
      const p = before.length + insert.length;
      el.setSelectionRange(p, p);
    });
  };
  const state = !value.trim() ? 'empty' : !res ? 'checking' : !res.ok ? 'error' : res.unknown?.length ? 'warn' : 'ok';
  const Comp = multiline ? 'textarea' : 'input';
  return (
    <div className="relative">
      <div className="relative">
        <Braces className="absolute left-3 top-3 size-3.5 text-fg-3 pointer-events-none" />
        <Comp
          ref={ref}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          rows={multiline ? 3 : undefined}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onInput(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          className={cn(inputCls, 'pl-8 font-mono text-[12.5px]', multiline && 'py-2 h-auto resize-y', state === 'error' && '!border-rose-500/60', state === 'ok' && '!border-emerald-500/40', state === 'warn' && '!border-amber-500/50')}
        />
      </div>
      <AnimatePresence>
        {focus && suggestions.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute z-40 left-0 right-0 mt-1 bg-panel border border-line rounded-md p-1 elev-lg max-h-64 overflow-auto">
            {suggestions.map((s) => (
              <button key={s.label} onMouseDown={(e) => { e.preventDefault(); pick(s.insert); }} className="w-full flex items-center gap-3 px-2.5 py-1.5 rounded hover:bg-hover text-left">
                <span className="font-mono text-[12px] text-accent">{s.label}</span>
                <span className="text-[11px] text-fg-3 truncate ml-auto">{s.hint}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        {state !== 'empty' && state !== 'checking' && (
          <motion.div key={state + (res?.error ?? '')} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className={cn('text-[11px] mt-1 flex items-center gap-1.5', state === 'error' ? 'text-rose-600 dark:text-rose-400' : state === 'warn' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')}>
            {state === 'ok' ? <CheckCircle2 className="size-3" /> : <AlertTriangle className="size-3" />}
            {state === 'error' ? res?.error : state === 'warn' ? `Unknown field${res!.unknown!.length > 1 ? 's' : ''}: ${res!.unknown!.join(', ')}` : `Valid${res?.identifiers?.length ? ` · uses ${res.identifiers.slice(0, 5).join(', ')}` : ''}${res && 'value' in res && res.value !== undefined ? ` · = ${JSON.stringify(res.value)}` : ''}`}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
