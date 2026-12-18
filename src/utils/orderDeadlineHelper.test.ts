import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOrderDeadlineInfo,
  computeOrderProgress,
  isProductionOrder,
} from './orderDeadlineHelper.ts';

test('computeOrderProgress reflects 4-stage milestones accurately', () => {
  const ord = {
    status: 'with_designer',
    assigned_staff: { id: 5, username: 'modeller1' },
    milestones: [
      { stage: '01. Started Mesh Blocking' },
      { stage: '02. Modeling Stone Seats' },
    ],
    deliverables: [{ id: 1 }, { id: 2 }],
  };
  const prog = computeOrderProgress(ord);
  assert.equal(prog.progressPercentage, 60);
  assert.equal(prog.stageLabel, '3D Modeling');
  assert.equal(prog.deliverablesCount, 2);
});

test('computeOrderDeadlineInfo flags active overdue, at_risk, and on_track orders', () => {
  const now = new Date('2026-12-18T12:00:00Z').getTime();

  const overdue = computeOrderDeadlineInfo(
    {
      status: 'with_designer',
      deadline_hours: 48,
      due_at: '2026-12-18T10:00:00Z',
    },
    now
  );
  assert.equal(overdue.slaStatus, 'overdue');
  assert.match(overdue.countdownText, /^OVERDUE by 2h/);

  const atRisk = computeOrderDeadlineInfo(
    {
      status: 'with_designer',
      deadline_hours: 48,
      due_at: '2026-12-18T16:00:00Z',
    },
    now
  );
  assert.equal(atRisk.slaStatus, 'at_risk');

  const onTrack = computeOrderDeadlineInfo(
    {
      status: 'with_designer',
      deadline_hours: 48,
      due_at: '2026-12-20T00:00:00Z',
    },
    now
  );
  assert.equal(onTrack.slaStatus, 'on_track');
});

test('computeOrderDeadlineInfo evaluates delivered on-time vs late from QC submission milestone', () => {
  const due = '2026-12-18T18:00:00Z';

  const onTimeOrder = {
    status: 'completed',
    due_at: due,
    handed_over_at: '2026-12-18T20:00:00Z', // completed after due, but staff submitted for QC before due
    milestones: [
      {
        stage: 'CAD Deliverables v1 Submitted for Admin QC',
        reached_at: '2026-12-18T15:00:00Z',
      },
    ],
  };
  const resOnTime = computeOrderDeadlineInfo(onTimeOrder);
  assert.equal(resOnTime.slaStatus, 'delivered_on_time');
  assert.equal(resOnTime.deliveryDeltaText, '3h 0m early');

  const lateOrder = {
    status: 'completed',
    due_at: due,
    handed_over_at: '2026-12-18T21:30:00Z',
    milestones: [
      {
        stage: 'CAD Deliverables v1 Submitted for Admin QC',
        reached_at: '2026-12-18T20:15:00Z',
      },
    ],
  };
  const resLate = computeOrderDeadlineInfo(lateOrder);
  assert.equal(resLate.slaStatus, 'delivered_late');
  assert.equal(resLate.deliveryDeltaText, '2h 15m late');
});

test('isProductionOrder excludes deleted and unpaid custom awaiting_payment orders', () => {
  assert.equal(isProductionOrder({ is_deleted: true, order_type: 'custom', status: 'with_designer' }), false);
  assert.equal(
    isProductionOrder({
      is_deleted: false,
      order_type: 'custom',
      status: 'awaiting_payment',
      advance_paid: false,
      balance_paid: false,
    }),
    false
  );
  assert.equal(
    isProductionOrder({
      is_deleted: false,
      order_type: 'custom',
      status: 'with_designer',
      assigned_staff: { id: 1 },
    }),
    true
  );
});
