/**
 * Pure policy evaluation (KRN-AUTHZ-01..06). The API wraps this in `authorize()` which adds
 * record-level checks, SQL predicate compilation and access logging.
 */
import type { FieldDef, ObjectPermission, RoleDef, Scope, SensitivityClass } from './types.ts';

const RANK: Record<Scope, number> = { none: 0, own: 1, account: 1, team: 2, all: 3 };

export type AuthzAction = 'read' | 'create' | 'update' | 'delete' | 'transition' | 'export' | 'approve' | 'configure';

export interface EffectivePermissions {
  roles: string[];
  admin: boolean;
  portal: boolean;
  fieldClasses: Set<SensitivityClass>;
  scope(object: string, action: AuthzAction): Scope;
}

function widest(a: Scope | undefined, b: Scope | undefined): Scope {
  const x = a ?? 'none';
  const y = b ?? 'none';
  if (x === 'account' || y === 'account') return RANK[x] > 1 ? x : RANK[y] > 1 ? y : 'account';
  return RANK[x] >= RANK[y] ? x : y;
}

function toScope(v: Scope | boolean | undefined): Scope {
  if (v === true) return 'all';
  if (v === false || v === undefined) return 'none';
  return v;
}

export function effectivePermissions(roles: RoleDef[]): EffectivePermissions {
  const fieldClasses = new Set<SensitivityClass>();
  let admin = false;
  let portal = false;
  for (const r of roles) {
    r.fieldClasses?.forEach((c) => fieldClasses.add(c));
    if (r.admin) admin = true;
    if (r.portal) portal = true;
  }
  return {
    roles: roles.map((r) => r.key),
    admin,
    portal,
    fieldClasses,
    scope(object: string, action: AuthzAction): Scope {
      if (action === 'configure') return admin ? 'all' : 'none';
      // deny overrides allow
      for (const r of roles) if (r.deny?.some((d) => (d.object === object || d.object === '*') && d.action === action)) return 'none';
      let s: Scope = 'none';
      for (const r of roles) {
        const p: ObjectPermission | undefined = r.objects[object] ?? r.objects['*'];
        if (!p) continue;
        s = widest(s, toScope(p[action as keyof ObjectPermission] as Scope | boolean | undefined));
      }
      return s;
    },
  };
}

export function canSeeField(perms: EffectivePermissions, f: FieldDef): boolean {
  if (!f.sensitivity) return true;
  return perms.fieldClasses.has(f.sensitivity);
}

export interface RecordFacts {
  owner_id?: string | null;
  account_id?: string | null;
  id?: string;
}

/** Record-level check for a known scope (used for single-record access). */
export function scopeAllows(
  scope: Scope,
  principal: { id: string; accountId?: string | null; teamIds?: string[] },
  rec: RecordFacts,
): boolean {
  switch (scope) {
    case 'all':
      return true;
    case 'team':
      return rec.owner_id === principal.id || (!!rec.owner_id && !!principal.teamIds?.includes(rec.owner_id));
    case 'own':
      return rec.owner_id === principal.id;
    case 'account':
      return !!principal.accountId && (rec.account_id === principal.accountId || rec.id === principal.accountId);
    default:
      return false;
  }
}
