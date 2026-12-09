/**
 * Safe, sandboxed expression language used by validation rules, conditional visibility,
 * guards, defaults, formulas and approval step conditions (KRN-META-05, KRN-FORM-02).
 *
 * No access to globals, prototypes or arbitrary functions: only literals, record fields,
 * operators and a fixed allow-list of functions.
 *
 *   amount > 5000000 && stage == "proposal"
 *   discount_pct > 20 ? "CEO" : "Sales Manager"
 *   isBlank(loss_reason) == false
 *   account.industry in ["Retail", "Fintech"]
 */

export class ExprError extends Error {
  constructor(
    message: string,
    public pos = -1,
  ) {
    super(message);
    this.name = 'ExprError';
  }
}

type Tok =
  | { t: 'num'; v: number; p: number }
  | { t: 'str'; v: string; p: number }
  | { t: 'id'; v: string; p: number }
  | { t: 'op'; v: string; p: number }
  | { t: 'eof'; p: number };

const OPS = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??', '<', '>', '+', '-', '*', '/', '%', '!', '?', ':', '(', ')', ',', '.', '[', ']'];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i;
      while (j < src.length && /[0-9_.]/.test(src[j])) j++;
      const raw = src.slice(i, j).replace(/_/g, '');
      const v = Number(raw);
      if (Number.isNaN(v)) throw new ExprError(`Invalid number "${raw}"`, i);
      out.push({ t: 'num', v, p: i });
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) {
          const n = src[j + 1];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          j += 2;
        } else s += src[j++];
      }
      if (j >= src.length) throw new ExprError('Unterminated string', i);
      out.push({ t: 'str', v: s, p: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j), p: i });
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError(`Unexpected character "${c}"`, i);
    out.push({ t: 'op', v: op === '===' ? '==' : op === '!==' ? '!=' : op, p: i });
    i += op.length;
  }
  out.push({ t: 'eof', p: src.length });
  return out;
}

export type Node =
  | { k: 'lit'; v: unknown }
  | { k: 'id'; name: string }
  | { k: 'mem'; obj: Node; prop: Node }
  | { k: 'call'; fn: string; args: Node[] }
  | { k: 'un'; op: string; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'tern'; c: Node; a: Node; b: Node }
  | { k: 'arr'; items: Node[] };

class Parser {
  i = 0;
  constructor(private toks: Tok[]) {}
  peek() {
    return this.toks[this.i];
  }
  next() {
    return this.toks[this.i++];
  }
  isOp(v: string) {
    const t = this.peek();
    return t.t === 'op' && t.v === v;
  }
  isWord(v: string) {
    const t = this.peek();
    return t.t === 'id' && t.v === v;
  }
  expect(v: string) {
    const t = this.next();
    if (t.t !== 'op' || t.v !== v) throw new ExprError(`Expected "${v}"`, t.p);
  }
  parse(): Node {
    const n = this.ternary();
    if (this.peek().t !== 'eof') throw new ExprError('Unexpected token', this.peek().p);
    return n;
  }
  ternary(): Node {
    const c = this.coalesce();
    if (this.isOp('?')) {
      this.next();
      const a = this.ternary();
      this.expect(':');
      const b = this.ternary();
      return { k: 'tern', c, a, b };
    }
    return c;
  }
  coalesce(): Node {
    let a = this.or();
    while (this.isOp('??')) {
      this.next();
      a = { k: 'bin', op: '??', a, b: this.or() };
    }
    return a;
  }
  or(): Node {
    let a = this.and();
    while (this.isOp('||') || this.isWord('or')) {
      this.next();
      a = { k: 'bin', op: '||', a, b: this.and() };
    }
    return a;
  }
  and(): Node {
    let a = this.eq();
    while (this.isOp('&&') || this.isWord('and')) {
      this.next();
      a = { k: 'bin', op: '&&', a, b: this.eq() };
    }
    return a;
  }
  eq(): Node {
    let a = this.cmp();
    while (this.isOp('==') || this.isOp('!=')) {
      const op = (this.next() as { v: string }).v;
      a = { k: 'bin', op, a, b: this.cmp() };
    }
    return a;
  }
  cmp(): Node {
    let a = this.add();
    for (;;) {
      if (this.isOp('<') || this.isOp('<=') || this.isOp('>') || this.isOp('>=')) {
        const op = (this.next() as { v: string }).v;
        a = { k: 'bin', op, a, b: this.add() };
      } else if (this.isWord('in')) {
        this.next();
        a = { k: 'bin', op: 'in', a, b: this.add() };
      } else if (this.isWord('not') && this.toks[this.i + 1]?.t === 'id' && (this.toks[this.i + 1] as { v: string }).v === 'in') {
        this.i += 2;
        a = { k: 'un', op: '!', a: { k: 'bin', op: 'in', a, b: this.add() } };
      } else return a;
    }
  }
  add(): Node {
    let a = this.mul();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.next() as { v: string }).v;
      a = { k: 'bin', op, a, b: this.mul() };
    }
    return a;
  }
  mul(): Node {
    let a = this.unary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = (this.next() as { v: string }).v;
      a = { k: 'bin', op, a, b: this.unary() };
    }
    return a;
  }
  unary(): Node {
    if (this.isOp('!') || this.isWord('not')) {
      this.next();
      return { k: 'un', op: '!', a: this.unary() };
    }
    if (this.isOp('-')) {
      this.next();
      return { k: 'un', op: '-', a: this.unary() };
    }
    return this.postfix();
  }
  postfix(): Node {
    let n = this.primary();
    for (;;) {
      if (this.isOp('.')) {
        this.next();
        const t = this.next();
        if (t.t !== 'id') throw new ExprError('Expected property name', t.p);
        n = { k: 'mem', obj: n, prop: { k: 'lit', v: t.v } };
      } else if (this.isOp('[')) {
        this.next();
        const prop = this.ternary();
        this.expect(']');
        n = { k: 'mem', obj: n, prop };
      } else if (this.isOp('(')) {
        if (n.k !== 'id') throw new ExprError('Only built-in functions can be called', this.peek().p);
        this.next();
        const args: Node[] = [];
        if (!this.isOp(')')) {
          do args.push(this.ternary());
          while (this.isOp(',') && this.next());
        }
        this.expect(')');
        const fn = n.name;
        if (!(fn in FUNCTIONS)) throw new ExprError(`Unknown function "${fn}"`);
        n = { k: 'call', fn, args };
      } else return n;
    }
  }
  primary(): Node {
    const t = this.next();
    if (t.t === 'num' || t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 'id') {
      if (t.v === 'true') return { k: 'lit', v: true };
      if (t.v === 'false') return { k: 'lit', v: false };
      if (t.v === 'null') return { k: 'lit', v: null };
      return { k: 'id', name: t.v };
    }
    if (t.t === 'op' && t.v === '(') {
      const n = this.ternary();
      this.expect(')');
      return n;
    }
    if (t.t === 'op' && t.v === '[') {
      const items: Node[] = [];
      if (!this.isOp(']')) {
        do items.push(this.ternary());
        while (this.isOp(',') && this.next());
      }
      this.expect(']');
      return { k: 'arr', items };
    }
    throw new ExprError(t.t === 'eof' ? 'Unexpected end of expression' : 'Unexpected token', t.p);
  }
}

const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor', '__defineGetter__', '__lookupGetter__']);

function toDate(v: unknown): Date | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const num = (v: unknown): number => {
  if (v == null || v === '') return 0;
  if (typeof v === 'object' && v && 'amount_minor' in v) return (v as { amount_minor: number }).amount_minor / 100;
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
};
const isBlank = (v: unknown) =>
  v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0);

type Fn = (args: unknown[], ctx: Ctx) => unknown;
export const FUNCTIONS: Record<string, Fn> = {
  len: ([a]) => (a == null ? 0 : Array.isArray(a) || typeof a === 'string' ? a.length : 0),
  lower: ([a]) => String(a ?? '').toLowerCase(),
  upper: ([a]) => String(a ?? '').toUpperCase(),
  trim: ([a]) => String(a ?? '').trim(),
  concat: (args) => args.map((a) => (a == null ? '' : String(a))).join(''),
  contains: ([a, b]) => (Array.isArray(a) ? a.includes(b) : String(a ?? '').toLowerCase().includes(String(b ?? '').toLowerCase())),
  startsWith: ([a, b]) => String(a ?? '').startsWith(String(b ?? '')),
  endsWith: ([a, b]) => String(a ?? '').endsWith(String(b ?? '')),
  matches: ([a, re]) => {
    const s = String(re ?? '');
    if (s.length > 200) throw new ExprError('Pattern too long');
    return new RegExp(s).test(String(a ?? ''));
  },
  isBlank: ([a]) => isBlank(a),
  notBlank: ([a]) => !isBlank(a),
  coalesce: (args) => args.find((a) => !isBlank(a)) ?? null,
  if: ([c, a, b]) => (c ? a : b),
  number: ([a]) => num(a),
  string: ([a]) => (a == null ? '' : String(a)),
  round: ([a, d]) => {
    const f = 10 ** num(d ?? 0);
    return Math.round(num(a) * f) / f;
  },
  floor: ([a]) => Math.floor(num(a)),
  ceil: ([a]) => Math.ceil(num(a)),
  abs: ([a]) => Math.abs(num(a)),
  min: (args) => Math.min(...(Array.isArray(args[0]) ? (args[0] as unknown[]) : args).map(num)),
  max: (args) => Math.max(...(Array.isArray(args[0]) ? (args[0] as unknown[]) : args).map(num)),
  sum: ([a]) => (Array.isArray(a) ? a.reduce((s: number, x) => s + num(x), 0) : num(a)),
  pct: ([a, b]) => (num(b) === 0 ? 0 : (num(a) / num(b)) * 100),
  today: () => iso(new Date()),
  now: () => new Date().toISOString(),
  year: ([d]) => toDate(d)?.getUTCFullYear() ?? null,
  month: ([d]) => (toDate(d) ? toDate(d)!.getUTCMonth() + 1 : null),
  addDays: ([d, n]) => {
    const x = toDate(d);
    if (!x) return null;
    return iso(new Date(x.getTime() + num(n) * 86400000));
  },
  daysBetween: ([a, b]) => {
    const x = toDate(a);
    const y = toDate(b);
    if (!x || !y) return null;
    return Math.round((y.getTime() - x.getTime()) / 86400000);
  },
  money: ([a]) => num(a),
  hasRole: ([r], ctx) => {
    const u = ctx.$user as { roles?: string[] } | undefined;
    return !!u?.roles?.includes(String(r));
  },
  /** Decision tables (KRN-RULE-02): decide("rate_card", "bill_rate", role, location, seniority) */
  decide: ([table, out, ...inputs], ctx) => {
    const tables = (ctx.$tables ?? []) as { id: string; inputs: { key: string }[]; rows: { match: Record<string, string>; result: Record<string, unknown> }[] }[];
    const t = tables.find((x) => x.id === table);
    if (!t) return null;
    const row = t.rows.find((r) => t.inputs.every((inp, i) => { const m = r.match[inp.key]; return m == null || m === '*' || m === '' || String(m).toLowerCase() === String(inputs[i] ?? '').toLowerCase(); }));
    return row ? (row.result[String(out)] ?? null) : null;
  },
  changed: ([f], ctx) => {
    const old = ctx.$old as Record<string, unknown> | undefined;
    if (!old) return false;
    return JSON.stringify(old[String(f)] ?? null) !== JSON.stringify(ctx[String(f)] ?? null);
  },
};

export const FUNCTION_DOCS: { name: string; sig: string; doc: string }[] = [
  { name: 'isBlank', sig: 'isBlank(x)', doc: 'True when empty, null or []' },
  { name: 'notBlank', sig: 'notBlank(x)', doc: 'Opposite of isBlank' },
  { name: 'len', sig: 'len(text|list)', doc: 'Length of text or list' },
  { name: 'contains', sig: 'contains(text|list, x)', doc: 'Case-insensitive contains' },
  { name: 'round', sig: 'round(n, digits)', doc: 'Round a number' },
  { name: 'pct', sig: 'pct(part, whole)', doc: 'Percentage part/whole*100' },
  { name: 'today', sig: 'today()', doc: 'Today as YYYY-MM-DD' },
  { name: 'addDays', sig: 'addDays(date, n)', doc: 'Shift a date' },
  { name: 'daysBetween', sig: 'daysBetween(a, b)', doc: 'Days from a to b' },
  { name: 'coalesce', sig: 'coalesce(a, b, …)', doc: 'First non-blank value' },
  { name: 'hasRole', sig: 'hasRole("role")', doc: 'Current user has role' },
  { name: 'decide', sig: 'decide("table", "output", in1, in2…)', doc: 'Look up a decision table row' },
  { name: 'changed', sig: 'changed("field")', doc: 'Field changed in this save' },
  { name: 'concat', sig: 'concat(a, b, …)', doc: 'Join as text' },
  { name: 'min / max / sum', sig: 'max(a, b)', doc: 'Aggregates' },
  { name: 'upper / lower / trim', sig: 'upper(x)', doc: 'Text helpers' },
];

export type Ctx = Record<string, unknown>;

function getMember(obj: unknown, prop: unknown): unknown {
  if (obj == null) return null;
  const key = String(prop);
  if (FORBIDDEN.has(key)) throw new ExprError(`Access to "${key}" is not allowed`);
  if (Array.isArray(obj)) {
    if (key === 'length') return obj.length;
    const i = Number(key);
    return Number.isInteger(i) ? (obj[i] ?? null) : null;
  }
  if (typeof obj === 'string') return key === 'length' ? obj.length : null;
  if (typeof obj !== 'object') return null;
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return null;
  const v = (obj as Record<string, unknown>)[key];
  return v === undefined ? null : v;
}

function looseEq(a: unknown, b: unknown): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return a === '' || b === '' ? true : false;
  if (typeof a === 'object' && a && 'amount_minor' in a) a = num(a);
  if (typeof b === 'object' && b && 'amount_minor' in b) b = num(b);
  if (typeof a === 'object' && a && 'id' in a) a = (a as { id: unknown }).id;
  if (typeof b === 'object' && b && 'id' in b) b = (b as { id: unknown }).id;
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '' && !Number.isNaN(Number(b))) return a === Number(b);
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '' && !Number.isNaN(Number(a))) return b === Number(a);
  if (typeof a === 'boolean' || typeof b === 'boolean') return Boolean(a) === Boolean(b);
  return a === b;
}

function cmpVal(v: unknown): number | string {
  if (typeof v === 'number') return v;
  if (v == null) return 0;
  if (typeof v === 'object' && 'amount_minor' in (v as object)) return num(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v);
  if (s.trim() !== '' && !Number.isNaN(Number(s))) return Number(s);
  return s;
}

function evalNode(n: Node, ctx: Ctx, depth = 0): unknown {
  if (depth > 200) throw new ExprError('Expression too deep');
  switch (n.k) {
    case 'lit':
      return n.v;
    case 'arr':
      return n.items.map((x) => evalNode(x, ctx, depth + 1));
    case 'id':
      return getMember(ctx, n.name);
    case 'mem':
      return getMember(evalNode(n.obj, ctx, depth + 1), evalNode(n.prop, ctx, depth + 1));
    case 'call':
      return FUNCTIONS[n.fn](n.args.map((a) => evalNode(a, ctx, depth + 1)), ctx);
    case 'un': {
      const a = evalNode(n.a, ctx, depth + 1);
      return n.op === '!' ? !truthy(a) : -num(a);
    }
    case 'tern':
      return truthy(evalNode(n.c, ctx, depth + 1)) ? evalNode(n.a, ctx, depth + 1) : evalNode(n.b, ctx, depth + 1);
    case 'bin': {
      if (n.op === '&&') return truthy(evalNode(n.a, ctx, depth + 1)) && truthy(evalNode(n.b, ctx, depth + 1));
      if (n.op === '||') {
        const a = evalNode(n.a, ctx, depth + 1);
        return truthy(a) ? a : evalNode(n.b, ctx, depth + 1);
      }
      if (n.op === '??') {
        const a = evalNode(n.a, ctx, depth + 1);
        return isBlank(a) ? evalNode(n.b, ctx, depth + 1) : a;
      }
      const a = evalNode(n.a, ctx, depth + 1);
      const b = evalNode(n.b, ctx, depth + 1);
      switch (n.op) {
        case '==':
          return looseEq(a, b);
        case '!=':
          return !looseEq(a, b);
        case 'in':
          if (Array.isArray(b)) return b.some((x) => looseEq(a, x));
          if (typeof b === 'string') return b.includes(String(a ?? ''));
          return false;
        case '<':
          return cmpVal(a) < cmpVal(b);
        case '<=':
          return cmpVal(a) <= cmpVal(b);
        case '>':
          return cmpVal(a) > cmpVal(b);
        case '>=':
          return cmpVal(a) >= cmpVal(b);
        case '+':
          if (typeof a === 'string' || typeof b === 'string') {
            if ((typeof a === 'string' && Number.isNaN(Number(a))) || (typeof b === 'string' && Number.isNaN(Number(b))) || a === '' || b === '')
              return `${a ?? ''}${b ?? ''}`;
          }
          return num(a) + num(b);
        case '-':
          return num(a) - num(b);
        case '*':
          return num(a) * num(b);
        case '/':
          return num(b) === 0 ? 0 : num(a) / num(b);
        case '%':
          return num(b) === 0 ? 0 : num(a) % num(b);
      }
    }
  }
  throw new ExprError('Bad expression');
}

export function truthy(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return !!v;
}

const cache = new Map<string, Node>();

export function compile(src: string): Node {
  const hit = cache.get(src);
  if (hit) return hit;
  if (src.length > 4000) throw new ExprError('Expression too long');
  const ast = new Parser(tokenize(src)).parse();
  if (cache.size > 2000) cache.clear();
  cache.set(src, ast);
  return ast;
}

export function evaluate(src: string | undefined | null, ctx: Ctx): unknown {
  if (src == null || src.trim() === '') return null;
  return evalNode(compile(src), ctx);
}

/** Evaluate as boolean; blank expression returns `fallback`. Errors return `onError`. */
export function test(src: string | undefined | null, ctx: Ctx, fallback = true, onError = false): boolean {
  if (src == null || src.trim() === '') return fallback;
  try {
    return truthy(evaluate(src, ctx));
  } catch {
    return onError;
  }
}

/** Collect top-level identifiers referenced (for impact analysis KRN-CFG-04 / KRN-META-07). */
export function identifiers(src: string): string[] {
  const out = new Set<string>();
  const walk = (n: Node) => {
    switch (n.k) {
      case 'id':
        out.add(n.name);
        break;
      case 'mem':
        walk(n.obj);
        if (n.prop.k !== 'lit') walk(n.prop);
        break;
      case 'call':
        n.args.forEach(walk);
        if (n.fn === 'changed' && n.args[0]?.k === 'lit') out.add(String(n.args[0].v));
        break;
      case 'un':
        walk(n.a);
        break;
      case 'bin':
        walk(n.a);
        walk(n.b);
        break;
      case 'tern':
        walk(n.c);
        walk(n.a);
        walk(n.b);
        break;
      case 'arr':
        n.items.forEach(walk);
        break;
    }
  };
  walk(compile(src));
  return [...out];
}

export function check(src: string): { ok: true; identifiers: string[] } | { ok: false; error: string; pos: number } {
  try {
    return { ok: true, identifiers: identifiers(src) };
  } catch (e) {
    const err = e as ExprError;
    return { ok: false, error: err.message, pos: err.pos ?? -1 };
  }
}

/** Render "Hello {{name}} — {{round(amount,0)}}" templates. */
export function renderTemplate(tpl: string | undefined, ctx: Ctx): string {
  if (!tpl) return '';
  return tpl.replace(/\{\{([^}]+)\}\}/g, (_, e: string) => {
    try {
      const v = evaluate(e, ctx);
      if (v == null) return '';
      if (typeof v === 'object' && 'name' in (v as object)) return String((v as { name: unknown }).name);
      if (typeof v === 'object' && 'amount_minor' in (v as object)) return String(num(v));
      return String(v);
    } catch {
      return '';
    }
  });
}
