/**
 * Approvals engine (KRN-APR-01..07): multi-step policies with conditions, any/all modes,
 * approver resolution (role, user, record field, manager), four-eyes, delegation,
 * snapshot hashes and voiding on material change.
 */
import { renderTemplate, test, type ApprovalPolicy, type ApprovalStep, type ApproverRef, type ObjectDef, type TransitionDef } from '@scos/kernel';
import { uuidv7, type Q } from '../db.ts';
import { ApiError, audit, deny, emit, notFound, notify, type Ctx } from '../core.ts';
import type { RecordRow, RecordService } from './records.ts';

export interface ApprovalRow {
  id: string;
  record_id: string;
  object_api_name: string;
  transition_key: string;
  policy_id: string;
  policy: ApprovalPolicy & { applicableSteps: number[]; transitionLabel: string };
  status: string;
  current_step: number;
  requested_by: string;
  requested_at: string;
  completed_at: string | null;
  snapshot_hash: string;
  comment: string | null;
}

async function resolveApprovers(q: Q, rec: RecordRow, requesterId: string, refs: ApproverRef[]): Promise<string[]> {
  const ids = new Set<string>();
  for (const a of refs) {
    if (a.kind === 'user' && a.value) ids.add(a.value);
    if (a.kind === 'role' && a.value) {
      const { rows } = await q.query<{ id: string }>("select id from users where $1 = any(roles) and active and kind <> 'portal'", [a.value]);
      rows.forEach((r) => ids.add(r.id));
    }
    if (a.kind === 'field' && a.value) {
      const v = rec.data[a.value];
      if (typeof v === 'string') ids.add(v);
    }
    if (a.kind === 'manager') {
      const { rows } = await q.query<{ manager_id: string | null }>('select manager_id from users where id=$1', [requesterId]);
      if (rows[0]?.manager_id) ids.add(rows[0].manager_id);
    }
  }
  // KRN-APR-06 four-eyes: the requester never approves their own request
  ids.delete(requesterId);
  return [...ids];
}

async function openStep(svc: RecordService, q: Q, ctx: Ctx, def: ObjectDef, rec: RecordRow, approvalId: string, idx: number, step: ApprovalStep, requesterId: string) {
  const approvers = await resolveApprovers(q, rec, requesterId, step.approvers);
  if (!approvers.length)
    throw new ApiError(409, 'no_eligible_approver', `No eligible approver for step "${step.name}" — requesters cannot approve their own requests`);
  for (const a of approvers)
    await q.query('insert into approval_tasks (id, approval_id, step_index, step_name, approver_id) values ($1,$2,$3,$4,$5)', [uuidv7(), approvalId, idx, step.name, a]);
  await notify(q, approvers, {
    kind: 'approval',
    title: `Approval needed: ${def.label} ${rec.number ?? rec.name}`,
    body: `${step.name} — requested by ${ctx.principal.name}`,
    link: `/approvals`,
  });
}

export async function startApproval(
  svc: RecordService,
  q: Q,
  ctx: Ctx,
  def: ObjectDef,
  rec: RecordRow,
  t: TransitionDef,
  policy: ApprovalPolicy,
  exprCtx: Record<string, unknown>,
  comment?: string,
): Promise<ApprovalRow | null> {
  const applicable = policy.steps.map((s, i) => (test(s.when, exprCtx, true, false) ? i : -1)).filter((i) => i >= 0);
  if (!applicable.length) return null; // KRN-APR-03: no condition met → no approval needed
  const id = uuidv7();
  const snapshot = svc.snapshotHash(rec);
  const stored = { ...policy, applicableSteps: applicable, transitionLabel: t.label };
  await q.query(
    `insert into approvals (id, record_id, object_api_name, transition_key, policy_id, policy, status, current_step, requested_by, snapshot_hash, comment)
     values ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10)`,
    [id, rec.id, def.apiName, t.key, policy.id, JSON.stringify(stored), applicable[0], ctx.principal.id, snapshot, comment ?? null],
  );
  await q.query('update records set pending_approval_id=$2 where id=$1', [rec.id, id]);
  await openStep(svc, q, ctx, def, rec, id, applicable[0], policy.steps[applicable[0]], ctx.principal.id);
  await audit(q, ctx, {
    action: 'approval.requested',
    object: def.apiName,
    recordId: rec.id,
    recordName: rec.name,
    meta: { approval_id: id, policy: policy.name, transition: t.key, steps: applicable.map((i) => policy.steps[i].name), snapshot_hash: snapshot, comment: comment ?? null },
  });
  await emit(q, ctx, `approvals.${def.apiName}.requested`, { type: def.apiName, id: rec.id }, { approval_id: id, transition: t.key });
  return loadApproval(q, id);
}

export async function loadApproval(q: Q, id: string): Promise<ApprovalRow> {
  const { rows } = await q.query<ApprovalRow>('select * from approvals where id=$1', [id]);
  if (!rows[0]) throw notFound('Approval');
  return rows[0];
}

async function isDelegate(q: Q, delegateId: string, approverId: string): Promise<boolean> {
  const { rows } = await q.query('select 1 from delegations where from_user=$1 and to_user=$2 and current_date between starts_on and ends_on', [approverId, delegateId]);
  return rows.length > 0;
}

export async function decide(svc: RecordService, q: Q, ctx: Ctx, taskId: string, decision: 'approve' | 'reject', comment?: string, channel = 'web') {
  const { rows } = await q.query<{ id: string; approval_id: string; step_index: number; step_name: string; approver_id: string; status: string }>(
    'select * from approval_tasks where id=$1 for update',
    [taskId],
  );
  const task = rows[0];
  if (!task) throw notFound('Approval task');
  const approval = await loadApproval(q, task.approval_id);
  if (approval.status !== 'pending' || task.status !== 'pending') throw new ApiError(409, 'already_decided', 'This approval has already been decided');
  const delegated = task.approver_id !== ctx.principal.id;
  if (delegated && !(await isDelegate(q, ctx.principal.id, task.approver_id)))
    throw deny(ctx, 'approve', 'You are not an approver for this step', approval.object_api_name, approval.record_id);
  if (approval.requested_by === ctx.principal.id) throw deny(ctx, 'approve', 'Four-eyes rule: you cannot approve your own request', approval.object_api_name, approval.record_id);
  if (decision === 'reject' && !comment?.trim()) throw new ApiError(422, 'comment_required', 'A comment is required when rejecting');

  const def = svc.reg.get(approval.object_api_name);
  const rec = await svc.load(q, approval.record_id, true);
  const currentHash = svc.snapshotHash(rec);

  await q.query("update approval_tasks set status=$2, decided_at=now(), decided_by=$3, comment=$4, channel=$5 where id=$1", [
    task.id,
    decision === 'approve' ? 'approved' : 'rejected',
    ctx.principal.id,
    comment ?? null,
    channel,
  ]);
  await audit(q, ctx, {
    action: `approval.${decision === 'approve' ? 'approved' : 'rejected'}`,
    object: def.apiName,
    recordId: rec.id,
    recordName: rec.name,
    onBehalfOf: delegated ? task.approver_id : null,
    meta: { approval_id: approval.id, step: task.step_name, comment: comment ?? null, channel, snapshot_hash: currentHash, requested_snapshot: approval.snapshot_hash },
  });

  const requester = approval.requested_by;
  if (decision === 'reject') {
    await q.query("update approvals set status='rejected', completed_at=now() where id=$1", [approval.id]);
    await q.query("update approval_tasks set status='skipped' where approval_id=$1 and status='pending'", [approval.id]);
    await q.query('update records set pending_approval_id=null, version=version+1 where id=$1', [rec.id]);
    await notify(q, [requester], { kind: 'approval', title: `Rejected: ${def.label} ${rec.number ?? rec.name}`, body: `${ctx.principal.name}: ${comment}`, link: `/o/${def.apiName}/${rec.id}` });
    await emit(q, ctx, `approvals.${def.apiName}.rejected`, { type: def.apiName, id: rec.id }, { approval_id: approval.id });
    return { status: 'rejected' as const };
  }

  const step = approval.policy.steps[task.step_index];
  const { rows: pending } = await q.query<{ c: number }>("select count(*)::int as c from approval_tasks where approval_id=$1 and step_index=$2 and status='pending'", [approval.id, task.step_index]);
  const stepDone = step.mode === 'any' || pending[0].c === 0;
  if (!stepDone) return { status: 'pending' as const };
  if (step.mode === 'any') await q.query("update approval_tasks set status='skipped' where approval_id=$1 and step_index=$2 and status='pending'", [approval.id, task.step_index]);

  const order = approval.policy.applicableSteps;
  const nextIdx = order[order.indexOf(task.step_index) + 1];
  if (nextIdx !== undefined) {
    await q.query('update approvals set current_step=$2 where id=$1', [approval.id, nextIdx]);
    await openStep(svc, q, { ...ctx, principal: { ...ctx.principal, name: 'workflow' } }, def, rec, approval.id, nextIdx, approval.policy.steps[nextIdx], requester);
    return { status: 'pending' as const };
  }

  await q.query("update approvals set status='approved', completed_at=now() where id=$1", [approval.id]);
  const wf = await svc.reg.workflowFor(q, def.apiName, rec.workflow_version);
  const t = wf?.transitions.find((x) => x.key === approval.transition_key);
  if (t) await svc.applyTransition(q, ctx, def, rec, t, { onBehalfOf: requester, approvalId: approval.id });
  await notify(q, [requester], {
    kind: 'approval',
    title: `Approved: ${def.label} ${rec.number ?? rec.name}`,
    body: renderTemplate(`"${t?.label ?? approval.transition_key}" completed after all approvals`, {}),
    link: `/o/${def.apiName}/${rec.id}`,
  });
  await emit(q, ctx, `approvals.${def.apiName}.approved`, { type: def.apiName, id: rec.id }, { approval_id: approval.id });
  return { status: 'approved' as const };
}

export async function approvalDetails(q: Q, recordId: string) {
  const { rows } = await q.query<ApprovalRow>('select * from approvals where record_id=$1 order by requested_at desc', [recordId]);
  const out = [];
  for (const a of rows) {
    const { rows: tasks } = await q.query(
      `select t.*, u.name as approver_name, u.avatar_color, d.name as decided_by_name from approval_tasks t join users u on u.id=t.approver_id left join users d on d.id=t.decided_by where approval_id=$1 order by step_index, u.name`,
      [a.id],
    );
    const { rows: req } = await q.query<{ name: string }>('select name from users where id=$1', [a.requested_by]);
    out.push({ ...a, requested_by_name: req[0]?.name, tasks });
  }
  return out;
}

export async function inbox(q: Q, userId: string) {
  const { rows } = await q.query(
    `select t.id as task_id, t.step_name, t.step_index, a.id as approval_id, a.policy->>'name' as policy_name, a.policy->>'transitionLabel' as transition_label,
            a.requested_at, a.comment, u.name as requested_by_name, u.avatar_color as requested_by_color, r.id as record_id, r.name as record_name, r.number as record_number,
            r.object_api_name, r.status, r.data
       from approval_tasks t
       join approvals a on a.id = t.approval_id
       join records r on r.id = a.record_id
       join users u on u.id = a.requested_by
      where t.status='pending' and a.status='pending'
        and (t.approver_id=$1 or exists (select 1 from delegations dl where dl.from_user=t.approver_id and dl.to_user=$1 and current_date between dl.starts_on and dl.ends_on))
      order by a.requested_at desc`,
    [userId],
  );
  return rows;
}
