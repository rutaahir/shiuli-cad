/**
 * orderDeadlineHelper.ts
 * Shared helpers for computing order progress milestones, live SLA deadlines,
 * and on-time vs late delivery status across Admin modules.
 */

export type OrderSlaStatus =
  | 'on_track'
  | 'at_risk'
  | 'overdue'
  | 'delivered_on_time'
  | 'delivered_late'
  | 'cancelled';

export interface OrderProgressInfo {
  stageLabel: string;
  progressPercentage: number;
  stageStep: 0 | 1 | 2 | 3 | 4;
  deliverablesCount: number;
  hasOpenRevisions: boolean;
  revisionCount: number;
  statusLabel: string;
}

export interface OrderDeadlineInfo {
  dueAtMs: number | null;
  dueAtIso: string | null;
  deadlineHours: number;
  assignedAtMs: number | null;
  submittedAtMs: number | null;
  completedAtMs: number | null;
  effectiveDeliveryMs: number | null;
  slaStatus: OrderSlaStatus;
  diffMs: number;
  remainingRatio: number;
  countdownText: string;
  deliveryDeltaText: string;
  isActiveWip: boolean;
  isDelivered: boolean;
  isUnassigned: boolean;
  neededByDate: string | null;
}

export const WORK_MILESTONE_STAGES = [
  { step: 1, name: 'Started', minProgress: 25 },
  { step: 2, name: 'Modeling', minProgress: 60 },
  { step: 3, name: 'Refining', minProgress: 85 },
  { step: 4, name: 'Delivered', minProgress: 100 },
] as const;

export function formatDurationCompact(ms: number): string {
  const absMs = Math.max(0, Math.abs(ms));
  const totalSecs = Math.floor(absMs / 1000);
  const days = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${mins.toString().padStart(2, '0')}m`;
  }
  if (hours > 0) {
    return `${hours}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export function formatDurationShort(ms: number): string {
  const absMs = Math.max(0, Math.abs(ms));
  const totalMins = Math.floor(absMs / 60000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function isProductionOrder(ord: any): boolean {
  if (!ord || ord.is_deleted) return false;
  if (
    ord.order_type === 'custom' &&
    ord.status === 'awaiting_payment' &&
    !ord.advance_paid &&
    !ord.balance_paid
  ) {
    return false;
  }
  // Instant storefront Ready CAD purchases with no assigned designer are not SLA production jobs
  if (ord.order_type === 'ready' && !ord.assigned_staff) {
    return false;
  }
  return true;
}

export function getOrderDisplayCode(ord: any): string {
  if (!ord) return 'ORD-—';
  const isFileEdit =
    ord.order_type === 'file_edit' ||
    Boolean(ord.file_edit_request) ||
    Boolean(ord.is_file_edit);
  return isFileEdit ? `FE-ORD-${ord.id}` : `ORD-${ord.id}`;
}

export function getOrderTitle(ord: any): string {
  if (!ord) return 'Custom Order';
  const isFileEdit =
    ord.order_type === 'file_edit' ||
    Boolean(ord.file_edit_request) ||
    Boolean(ord.is_file_edit);
  if (isFileEdit && ord.file_edit_request) {
    const fe = ord.file_edit_request;
    const fmt = (fe.original_file_format || '3dm').toUpperCase();
    return fe.original_file_name
      ? `CAD Modification: ${fe.original_file_name}`
      : `CAD File Modification #${ord.id} (${fmt})`;
  }
  const req = ord.custom_request;
  if (req?.special_instructions && req.special_instructions.length <= 80 && !req.special_instructions.includes('\n')) {
    return req.special_instructions;
  }
  if (req?.category_name) {
    return `Bespoke ${req.category_name}`;
  }
  if (ord.product?.title) {
    return ord.product.title;
  }
  return `Custom CAD Order #${ord.id}`;
}

export function getOrderClientInfo(ord: any): { name: string; email: string; phone: string } {
  const req = ord?.custom_request;
  const fe = ord?.file_edit_request;
  const c = ord?.client;
  const fullName = c ? `${c.first_name || ''} ${c.last_name || ''}`.trim() : '';
  return {
    name:
      req?.contact_name ||
      fe?.contact_name ||
      fullName ||
      c?.username ||
      'Client',
    email: req?.contact_email || fe?.contact_email || c?.email || '',
    phone: req?.contact_phone || fe?.contact_phone || c?.phone_number || '',
  };
}

export function getOrderStaffInfo(ord: any): {
  id: string | null;
  name: string;
  avatar: string | null;
  isAssigned: boolean;
} {
  const s = ord?.assigned_staff;
  if (!s) {
    return { id: null, name: 'Unassigned (Open Pool)', avatar: null, isAssigned: false };
  }
  const fullName = `${s.first_name || ''} ${s.last_name || ''}`.trim();
  return {
    id: s.id ? String(s.id) : null,
    name: fullName || s.username || s.email || 'Assigned Modeller',
    avatar: s.profile_photo || null,
    isAssigned: true,
  };
}

const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: 'Awaiting Booking Payment',
  in_design: 'In Open Pool',
  with_designer: 'With CAD Designer',
  pending_review: 'Pending Admin QC',
  preview_ready: 'Preview Ready (Client)',
  revision_requested: 'Revision Requested',
  pending_final_payment: 'Pending Final Payment',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function computeOrderProgress(ord: any): OrderProgressInfo {
  const milestones: any[] = Array.isArray(ord?.milestones) ? ord.milestones : [];
  const deliverables: any[] = Array.isArray(ord?.deliverables) ? ord.deliverables : [];
  const revisions: any[] = Array.isArray(ord?.revision_requests) ? ord.revision_requests : [];

  const hasOpenRevisions =
    revisions.some((r: any) => r.status === 'open' || r.status === 'in_progress') ||
    ord?.status === 'revision_requested';
  const revisionCount = revisions.length;
  const statusLabel = STATUS_LABELS[ord?.status] || String(ord?.status || 'Active');

  if (ord?.status === 'completed' || ord?.status === 'delivered') {
    return {
      stageLabel: 'Delivered',
      progressPercentage: 100,
      stageStep: 4,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }

  if (ord?.status === 'pending_review' || ord?.status === 'preview_ready' || ord?.status === 'pending_final_payment') {
    return {
      stageLabel: ord.status === 'pending_review' ? 'Admin QC Review' : 'Client 3D Review',
      progressPercentage: deliverables.length > 0 ? 90 : 85,
      stageStep: 3,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }

  if (ord?.status === 'in_design' && !ord?.assigned_staff) {
    return {
      stageLabel: 'Awaiting Modeller',
      progressPercentage: 0,
      stageStep: 0,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }

  const stageNames = milestones.map((m: any) => String(m.stage || '').toLowerCase());
  let highestIdx = -1;

  if (
    stageNames.some(
      (s) =>
        s.includes('04.') ||
        s.includes('ready for delivery') ||
        s.includes('final stl export') ||
        s.includes('watertight cad export')
    )
  ) {
    highestIdx = deliverables.length > 0 ? 3 : 2;
  } else if (
    stageNames.some(
      (s) => s.includes('03.') || s.includes('refining') || s.includes('tolerances') || s.includes('admin qc')
    )
  ) {
    highestIdx = 2;
  } else if (
    stageNames.some(
      (s) => s.includes('02.') || s.includes('modeling') || s.includes('modifications') || s.includes('stone seats')
    )
  ) {
    highestIdx = 1;
  } else if (
    stageNames.some(
      (s) => s.includes('01.') || s.includes('started') || s.includes('mesh blocking') || s.includes('mesh inspected')
    )
  ) {
    highestIdx = 0;
  }

  if (highestIdx === -1) {
    if (deliverables.length >= 3) highestIdx = 2;
    else if (deliverables.length >= 2) highestIdx = 1;
    else if (deliverables.length >= 1) highestIdx = 0;
  }

  if (highestIdx === 3) {
    return {
      stageLabel: 'Ready for Delivery',
      progressPercentage: 100,
      stageStep: 4,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }
  if (highestIdx === 2) {
    return {
      stageLabel: 'Refining & QC Prep',
      progressPercentage: 85,
      stageStep: 3,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }
  if (highestIdx === 1) {
    return {
      stageLabel: '3D Modeling',
      progressPercentage: 60,
      stageStep: 2,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }
  if (highestIdx === 0) {
    return {
      stageLabel: 'Started / Blocking',
      progressPercentage: 25,
      stageStep: 1,
      deliverablesCount: deliverables.length,
      hasOpenRevisions,
      revisionCount,
      statusLabel,
    };
  }

  return {
    stageLabel: 'Just Accepted',
    progressPercentage: 0,
    stageStep: 0,
    deliverablesCount: deliverables.length,
    hasOpenRevisions,
    revisionCount,
    statusLabel,
  };
}

function parseTimestamp(val?: string | null): number | null {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function computeOrderDeadlineInfo(ord: any, nowMs: number = Date.now()): OrderDeadlineInfo {
  const deadlineHours = Number(ord?.deadline_hours) > 0 ? Number(ord.deadline_hours) : 48;
  const assignedAtMs = parseTimestamp(ord?.assigned_at) ?? parseTimestamp(ord?.created_at);
  const neededByDate: string | null = ord?.custom_request?.needed_by_date || null;

  let dueAtMs = parseTimestamp(ord?.due_at);
  if (dueAtMs === null && neededByDate) {
    dueAtMs = parseTimestamp(`${neededByDate}T23:59:59`);
  }
  if (dueAtMs === null && assignedAtMs !== null) {
    dueAtMs = assignedAtMs + deadlineHours * 3600 * 1000;
  }

  const dueAtIso = dueAtMs !== null ? new Date(dueAtMs).toISOString() : null;
  const totalSlaMs = Math.max(3600 * 1000, deadlineHours * 3600 * 1000);

  // Determine staff submission / completion timestamps
  const milestones: any[] = Array.isArray(ord?.milestones) ? ord.milestones : [];
  const deliverables: any[] = Array.isArray(ord?.deliverables) ? ord.deliverables : [];

  const qcSubmitMilestones = milestones
    .filter((m: any) => {
      const st = String(m.stage || '').toLowerCase();
      return st.includes('submitted for admin qc') || st.includes('submitted for qc');
    })
    .map((m: any) => parseTimestamp(m.reached_at))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b);

  const latestDeliverableMs = deliverables
    .map((d: any) => parseTimestamp(d.uploaded_at))
    .filter((t): t is number => t !== null)
    .sort((a, b) => b - a)[0] ?? null;

  const completedAtMs = parseTimestamp(ord?.handed_over_at);
  const submittedAtMs =
    qcSubmitMilestones[qcSubmitMilestones.length - 1] ??
    (['pending_review', 'preview_ready', 'pending_final_payment', 'completed'].includes(ord?.status)
      ? latestDeliverableMs ?? completedAtMs
      : null);

  const isDelivered = ['pending_review', 'preview_ready', 'pending_final_payment', 'completed'].includes(ord?.status);
  const isCancelled = ord?.status === 'cancelled';
  const isUnassigned = !ord?.assigned_staff && ord?.status === 'in_design';
  const isActiveWip = !isDelivered && !isCancelled;
  const effectiveDeliveryMs = isDelivered ? (submittedAtMs ?? completedAtMs) : null;

  if (isCancelled) {
    return {
      dueAtMs,
      dueAtIso,
      deadlineHours,
      assignedAtMs,
      submittedAtMs,
      completedAtMs,
      effectiveDeliveryMs: null,
      slaStatus: 'cancelled',
      diffMs: 0,
      remainingRatio: 0,
      countdownText: 'Cancelled',
      deliveryDeltaText: 'Order Cancelled',
      isActiveWip: false,
      isDelivered: false,
      isUnassigned: false,
      neededByDate,
    };
  }

  if (isDelivered) {
    if (dueAtMs !== null && effectiveDeliveryMs !== null) {
      const marginMs = dueAtMs - effectiveDeliveryMs;
      if (marginMs >= 0) {
        return {
          dueAtMs,
          dueAtIso,
          deadlineHours,
          assignedAtMs,
          submittedAtMs,
          completedAtMs,
          effectiveDeliveryMs,
          slaStatus: 'delivered_on_time',
          diffMs: marginMs,
          remainingRatio: 1,
          countdownText: 'Delivered',
          deliveryDeltaText: marginMs < 60000 ? 'Right on deadline' : `${formatDurationShort(marginMs)} early`,
          isActiveWip: false,
          isDelivered: true,
          isUnassigned: false,
          neededByDate,
        };
      }
      return {
        dueAtMs,
        dueAtIso,
        deadlineHours,
        assignedAtMs,
        submittedAtMs,
        completedAtMs,
        effectiveDeliveryMs,
        slaStatus: 'delivered_late',
        diffMs: marginMs,
        remainingRatio: 0,
        countdownText: 'Delivered Late',
        deliveryDeltaText: `${formatDurationShort(Math.abs(marginMs))} late`,
        isActiveWip: false,
        isDelivered: true,
        isUnassigned: false,
        neededByDate,
      };
    }

    // Delivered without explicit due_at or timestamp fallback
    return {
      dueAtMs,
      dueAtIso,
      deadlineHours,
      assignedAtMs,
      submittedAtMs,
      completedAtMs,
      effectiveDeliveryMs,
      slaStatus: ord?.is_overdue ? 'delivered_late' : 'delivered_on_time',
      diffMs: 0,
      remainingRatio: ord?.is_overdue ? 0 : 1,
      countdownText: 'Delivered',
      deliveryDeltaText: ord?.is_overdue ? 'Marked Late' : 'Completed On Time',
      isActiveWip: false,
      isDelivered: true,
      isUnassigned: false,
      neededByDate,
    };
  }

  // Active WIP order
  const targetMs = dueAtMs ?? (nowMs + totalSlaMs);
  const diffMs = targetMs - nowMs;
  const remainingRatio = Math.max(0, Math.min(1, diffMs / totalSlaMs));

  if (diffMs <= 0) {
    return {
      dueAtMs: targetMs,
      dueAtIso: new Date(targetMs).toISOString(),
      deadlineHours,
      assignedAtMs,
      submittedAtMs,
      completedAtMs,
      effectiveDeliveryMs: null,
      slaStatus: 'overdue',
      diffMs,
      remainingRatio: 0,
      countdownText: `OVERDUE by ${formatDurationCompact(diffMs)}`,
      deliveryDeltaText: `Past deadline by ${formatDurationShort(diffMs)}`,
      isActiveWip,
      isDelivered: false,
      isUnassigned,
      neededByDate,
    };
  }

  const isAtRisk = remainingRatio <= 0.2 || diffMs <= 6 * 3600 * 1000;
  return {
    dueAtMs: targetMs,
    dueAtIso: new Date(targetMs).toISOString(),
    deadlineHours,
    assignedAtMs,
    submittedAtMs,
    completedAtMs,
    effectiveDeliveryMs: null,
    slaStatus: isAtRisk ? 'at_risk' : 'on_track',
    diffMs,
    remainingRatio,
    countdownText: `${formatDurationCompact(diffMs)} left`,
    deliveryDeltaText: isAtRisk ? 'Due soon' : 'Within SLA',
    isActiveWip,
    isDelivered: false,
    isUnassigned,
    neededByDate,
  };
}
