/**
 * Metadata model for SCOS (KRN-META-01). Every business object — standard or custom —
 * is described by an ObjectDef. The runtime (API + form renderer) is driven entirely by it.
 */

export type FieldType =
  | 'text'
  | 'long_text'
  | 'rich_text'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'percent'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'duration'
  | 'email'
  | 'phone'
  | 'url'
  | 'select'
  | 'multiselect'
  | 'user'
  | 'lookup'
  | 'formula'
  | 'rollup'
  | 'autonumber'
  | 'json'
  | 'address'
  | 'rating'
  | 'color'
  | 'tags';

export type SensitivityClass =
  | 'compensation'
  | 'bank'
  | 'tax_id'
  | 'personal'
  | 'health'
  | 'legal_privileged'
  /** Cost, margin and other internal financials */
  | 'financial';

export interface SelectOption {
  value: string;
  label: string;
  color?: string;
  inactive?: boolean;
  /** Dependent picklists (KRN-META-06): option only shown when controlling field has one of these values. */
  dependsOn?: string[];
}

export interface RollupDef {
  /** Child object api name */
  object: string;
  /** Lookup field on the child that points to this object */
  via: string;
  aggregate: 'count' | 'sum' | 'min' | 'max' | 'avg';
  /** Field on the child to aggregate (not needed for count) */
  field?: string;
  /** Optional expression filter evaluated on the child */
  where?: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  helpText?: string;
  placeholder?: string;
  required?: boolean;
  /** Expression — field becomes required when true (KRN-FORM-02) */
  requiredWhen?: string;
  /** Expression — field visible only when true */
  visibleWhen?: string;
  /** Expression — field read-only when true */
  readOnlyWhen?: string;
  readOnly?: boolean;
  /** Expression evaluated on create when value is empty (KRN-FORM-03) */
  defaultValue?: string;
  options?: SelectOption[];
  /** For dependent picklists */
  controllingField?: string;
  lookupObject?: string;
  /** Formula expression (type formula) */
  formula?: string;
  /** Result type of a formula, for formatting */
  formulaType?: 'number' | 'money' | 'percent' | 'text' | 'boolean' | 'date';
  rollup?: RollupDef;
  min?: number;
  max?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  currency?: string;
  sensitivity?: SensitivityClass;
  unique?: boolean;
  /** System fields cannot be deleted by admins */
  system?: boolean;
  /** Show in list views by default */
  inList?: boolean;
  /** Personal-data tag (PRV-01) */
  personalData?: 'identity' | 'contact' | 'financial' | 'employment' | 'sensitive';
}

export interface LayoutSection {
  id: string;
  title: string;
  columns?: 1 | 2 | 3;
  fields: string[];
  visibleWhen?: string;
  collapsed?: boolean;
}

export interface LayoutDef {
  sections: LayoutSection[];
}

export type StateCategory = 'draft' | 'open' | 'active' | 'waiting' | 'done' | 'lost';

export interface StateDef {
  key: string;
  label: string;
  color?: string;
  category: StateCategory;
  /** Records in a locked state reject edits (hard invariant style) */
  locked?: boolean;
  /** Probability or other numeric weight attached to the state (e.g. stage probability) */
  weight?: number;
  x?: number;
  y?: number;
}

export type Action =
  | { type: 'set_field'; field: string; value: string }
  | {
      type: 'notify';
      to: Recipient;
      title: string;
      body?: string;
    }
  | {
      type: 'create_record';
      object: string;
      values: Record<string, string>;
      /** Expression whose value makes the creation idempotent per source record */
      onceKey?: string;
      /** Optional: create one record per element of a list expression; `$item` / `$index` are bound */
      forEach?: string;
      /** Bind the created record as `$created.<as>` for later actions */
      as?: string;
    }
  | { type: 'update_parent'; via: string; values: Record<string, string> }
  | { type: 'run_transition'; via: string; transition: string }
  | { type: 'assign_number' }
  | { type: 'emit_event'; event: string }
  | { type: 'webhook'; url: string };

export interface Recipient {
  kind: 'role' | 'user' | 'field' | 'owner' | 'manager' | 'requester';
  value?: string;
}

export interface TransitionDef {
  key: string;
  label: string;
  from: string[];
  to: string;
  /** Expression — must be truthy for the transition to be allowed */
  guard?: string;
  guardMessage?: string;
  requiredFields?: string[];
  /** Approval policy id that must complete before the transition commits */
  approvalPolicy?: string;
  /** Restrict who may trigger it (roles). Empty = anyone with transition permission */
  roles?: string[];
  actions?: Action[];
  /** Ask for a comment / reason when triggering */
  requireComment?: boolean;
  /** Visual style */
  variant?: 'primary' | 'success' | 'danger' | 'neutral';
}

export interface WorkflowDef {
  initial: string;
  states: StateDef[];
  transitions: TransitionDef[];
}

export interface ApproverRef {
  kind: 'role' | 'user' | 'field' | 'manager';
  value?: string;
}

export interface ApprovalStep {
  id: string;
  name: string;
  /** Expression — step applies only when true (KRN-APR-03) */
  when?: string;
  mode: 'any' | 'all';
  approvers: ApproverRef[];
}

export interface ApprovalPolicy {
  id: string;
  name: string;
  steps: ApprovalStep[];
  /** Changing any of these fields after approval voids it (KRN-APR-05) */
  voidOnChangeOf?: string[];
  /** State to return to when approval is voided */
  voidToState?: string;
}

export type RuleTrigger = 'create' | 'update' | 'save' | 'delete' | `enter:${string}`;

export interface RuleDef {
  id: string;
  name: string;
  kind: 'validation' | 'automation';
  active: boolean;
  trigger: RuleTrigger;
  /** For validation: expression that must be TRUE for the record to be valid.
   *  For automation: condition that must be true for the actions to run. */
  condition: string;
  message?: string;
  field?: string;
  actions?: Action[];
  description?: string;
}

export interface HeaderMetric {
  label: string;
  expr: string;
  format?: 'number' | 'money' | 'percent' | 'text' | 'date';
}

export interface DecisionTable {
  id: string;
  name: string;
  inputs: { key: string; label: string }[];
  outputs: { key: string; label: string; type: 'number' | 'money' | 'text' }[];
  /** Each row: input matchers ('*' = any) followed by outputs */
  rows: { match: Record<string, string>; result: Record<string, string | number> }[];
}

export interface ObjectDef {
  apiName: string;
  label: string;
  pluralLabel: string;
  icon: string;
  color: string;
  area: string;
  description?: string;
  /** Field key used as record name; or `recordName` expression */
  nameField?: string;
  recordName?: string;
  /** Auto number pattern, e.g. "PRJ-{YYYY}-{SEQ:4}" or "INV/{FY}/{SEQ:5}" */
  numberPattern?: string;
  /** When number is assigned: on create, or only by an assign_number action (gap-free invoices) */
  numberOn?: 'create' | 'action';
  /** Gap-free series per legal entity and financial year (KRN-SEQ-01) */
  gapFree?: boolean;
  fields: FieldDef[];
  layout: LayoutDef;
  listColumns?: string[];
  workflow?: WorkflowDef;
  approvalPolicies?: ApprovalPolicy[];
  rules?: RuleDef[];
  metrics?: HeaderMetric[];
  decisionTables?: DecisionTable[];
  /** Field used for kanban grouping (defaults to status) */
  kanbanField?: string;
  /** Date field used for calendar view */
  calendarField?: string;
  system?: boolean;
  /** Visible in the customer portal when shared via the account */
  portalVisible?: boolean;
}

/* ---------------- Authorization ---------------- */

export type Scope = 'all' | 'team' | 'own' | 'account' | 'none';

export interface ObjectPermission {
  read?: Scope;
  create?: boolean;
  update?: Scope;
  delete?: Scope;
  transition?: Scope;
  export?: boolean;
  approve?: boolean;
}

export interface RoleDef {
  key: string;
  label: string;
  description?: string;
  system?: boolean;
  color?: string;
  home?: string;
  /** '*' applies to every object not explicitly listed */
  objects: Record<string, ObjectPermission>;
  /** Sensitive field classes this role may read/edit (KRN-AUTHZ-03) */
  fieldClasses?: SensitivityClass[];
  /** Explicit denies, override any allow (KRN-AUTHZ-06) */
  deny?: { object: string; action: keyof ObjectPermission }[];
  /** May configure metadata */
  admin?: boolean;
  /** External portal role — can never be combined with internal roles */
  portal?: boolean;
  mfaRequired?: boolean;
}

export interface Principal {
  id: string;
  name: string;
  email: string;
  roles: string[];
  managerId?: string | null;
  accountId?: string | null;
  teamIds?: string[];
  legalEntityIds?: string[];
  activeEntityId?: string | null;
  kind?: 'user' | 'service' | 'portal';
}

export interface MoneyValue {
  amount_minor: number;
  currency: string;
}
