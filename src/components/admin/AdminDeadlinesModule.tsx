import React, { useState, useEffect, useMemo } from 'react';
import { StaffMember } from '../../types';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { StaffAvatar } from '../common/StaffAvatar';
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Calendar,
  Search,
  RefreshCw,
  Loader2,
  Timer,
  TrendingUp,
  UserCheck,
  Pencil,
  X,
  ExternalLink,
  Layers,
  FileCheck,
  Wrench,
  Sparkles,
  Check,
  ArrowUpDown,
  Eye,
  Save,
  AlertCircle,
} from 'lucide-react';
import {
  isProductionOrder,
  getOrderDisplayCode,
  getOrderTitle,
  getOrderClientInfo,
  getOrderStaffInfo,
  computeOrderProgress,
  computeOrderDeadlineInfo,
  WORK_MILESTONE_STAGES,
  OrderProgressInfo,
  OrderDeadlineInfo,
} from '../../utils/orderDeadlineHelper';

interface AdminDeadlinesModuleProps {
  staffList: StaffMember[];
  onOpenMasterOrder?: (orderId: number) => void;
}

type DeadlineFilterTab =
  | 'all'
  | 'wip'
  | 'overdue'
  | 'at_risk'
  | 'delivered_on_time'
  | 'delivered_late'
  | 'unassigned';

type SortMode = 'urgency' | 'newest' | 'progress_desc' | 'progress_asc';

interface EnrichedOrder {
  raw: any;
  code: string;
  title: string;
  isFileEdit: boolean;
  client: { name: string; email: string; phone: string };
  staff: { id: string | null; name: string; avatar: string | null; isAssigned: boolean };
  progress: OrderProgressInfo;
  deadline: OrderDeadlineInfo;
}

function formatDateTimeShort(msOrIso: number | string | null | undefined): string {
  if (msOrIso === null || msOrIso === undefined || msOrIso === '') return '—';
  const d = typeof msOrIso === 'number' ? new Date(msOrIso) : new Date(msOrIso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toDatetimeLocalValue(ms: number | null): string {
  const d = ms ? new Date(ms) : new Date(Date.now() + 48 * 3600 * 1000);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AdminDeadlinesModule: React.FC<AdminDeadlinesModuleProps> = ({
  staffList,
  onOpenMasterOrder,
}) => {
  const { user } = useAuth();
  const isStaffManager = Boolean(user?.role === 'staff_manager' && !user?.is_superuser);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Filters & sorting
  const [activeTab, setActiveTab] = useState<DeadlineFilterTab>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('urgency');

  // Inspect Timeline Drawer
  const [inspectOrderId, setInspectOrderId] = useState<number | null>(null);

  // Edit Deadline Modal
  const [editingOrder, setEditingOrder] = useState<EnrichedOrder | null>(null);
  const [editDueLocal, setEditDueLocal] = useState<string>('');
  const [isSavingDeadline, setIsSavingDeadline] = useState<boolean>(false);
  const [deadlineSaveError, setDeadlineSaveError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchOrders = async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    try {
      try {
        api.ensureAdminToken();
      } catch {}
      const res = await api.request<any>('/orders/');
      const list = Array.isArray(res) ? res : res?.results || res?.data || [];
      setOrders(list);
    } catch (err) {
      console.warn('[AdminDeadlinesModule] Failed to fetch orders:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchOrders(false);
  }, []);

  // Live 1-second tick for SLA countdown timers
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const enrichedOrders: EnrichedOrder[] = useMemo(() => {
    return orders.filter(isProductionOrder).map((ord) => {
      const isFileEdit =
        ord.order_type === 'file_edit' ||
        Boolean(ord.file_edit_request) ||
        Boolean(ord.is_file_edit);

      return {
        raw: ord,
        code: getOrderDisplayCode(ord),
        title: getOrderTitle(ord),
        isFileEdit,
        client: getOrderClientInfo(ord),
        staff: getOrderStaffInfo(ord),
        progress: computeOrderProgress(ord),
        deadline: computeOrderDeadlineInfo(ord, nowMs),
      };
    });
  }, [orders, nowMs]);

  // Summary metrics
  const metrics = useMemo(() => {
    const activeWip = enrichedOrders.filter((o) => o.deadline.isActiveWip);
    const overdue = activeWip.filter((o) => o.deadline.slaStatus === 'overdue');
    const atRisk = activeWip.filter((o) => o.deadline.slaStatus === 'at_risk');
    const unassigned = activeWip.filter((o) => o.deadline.isUnassigned);
    const deliveredOnTime = enrichedOrders.filter((o) => o.deadline.slaStatus === 'delivered_on_time');
    const deliveredLate = enrichedOrders.filter((o) => o.deadline.slaStatus === 'delivered_late');
    const totalDelivered = deliveredOnTime.length + deliveredLate.length;
    const onTimeRate =
      totalDelivered > 0 ? Math.round((deliveredOnTime.length / totalDelivered) * 100) : null;

    return {
      total: enrichedOrders.length,
      wipCount: activeWip.length,
      assignedWipCount: activeWip.length - unassigned.length,
      unassignedCount: unassigned.length,
      overdueCount: overdue.length,
      atRiskCount: atRisk.length,
      deliveredOnTimeCount: deliveredOnTime.length,
      deliveredLateCount: deliveredLate.length,
      totalDelivered,
      onTimeRate,
    };
  }, [enrichedOrders]);

  // Per-staff SLA performance summary
  const staffPerformance = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        avatar: string | null;
        wip: number;
        overdue: number;
        onTime: number;
        late: number;
      }
    >();

    staffList.forEach((s) => {
      map.set(String(s.id), {
        id: String(s.id),
        name: s.name,
        avatar: s.avatar || null,
        wip: 0,
        overdue: 0,
        onTime: 0,
        late: 0,
      });
    });

    enrichedOrders.forEach((o) => {
      if (!o.staff.isAssigned || !o.staff.id) return;
      const existing = map.get(o.staff.id) || {
        id: o.staff.id,
        name: o.staff.name,
        avatar: o.staff.avatar,
        wip: 0,
        overdue: 0,
        onTime: 0,
        late: 0,
      };

      if (o.deadline.isActiveWip) {
        existing.wip += 1;
        if (o.deadline.slaStatus === 'overdue') existing.overdue += 1;
      } else if (o.deadline.slaStatus === 'delivered_on_time') {
        existing.onTime += 1;
      } else if (o.deadline.slaStatus === 'delivered_late') {
        existing.late += 1;
      }

      map.set(o.staff.id, existing);
    });

    return Array.from(map.values())
      .filter((s) => s.wip > 0 || s.onTime > 0 || s.late > 0)
      .sort((a, b) => b.overdue - a.overdue || b.wip - a.wip || b.onTime + b.late - (a.onTime + a.late));
  }, [enrichedOrders, staffList]);

  // Apply tab, staff, search, and sort
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = enrichedOrders.filter((item) => {
      if (activeTab === 'wip' && !item.deadline.isActiveWip) return false;
      if (activeTab === 'overdue' && item.deadline.slaStatus !== 'overdue') return false;
      if (activeTab === 'at_risk' && item.deadline.slaStatus !== 'at_risk') return false;
      if (activeTab === 'delivered_on_time' && item.deadline.slaStatus !== 'delivered_on_time') return false;
      if (activeTab === 'delivered_late' && item.deadline.slaStatus !== 'delivered_late') return false;
      if (activeTab === 'unassigned' && !item.deadline.isUnassigned) return false;

      if (staffFilter !== 'all') {
        if (staffFilter === 'unassigned' && item.staff.isAssigned) return false;
        if (staffFilter !== 'unassigned' && item.staff.id !== staffFilter) return false;
      }

      if (q) {
        const hay = [
          item.code,
          String(item.raw.id),
          item.title,
          item.client.name,
          isStaffManager ? '' : item.client.email,
          item.staff.name,
          item.progress.stageLabel,
          item.progress.statusLabel,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const urgencyRank = (o: EnrichedOrder): number => {
      switch (o.deadline.slaStatus) {
        case 'overdue':
          return 0;
        case 'at_risk':
          return 1;
        case 'on_track':
          return 2;
        case 'delivered_late':
          return 3;
        case 'delivered_on_time':
          return 4;
        default:
          return 5;
      }
    };

    return [...list].sort((a, b) => {
      if (sortMode === 'urgency') {
        const rDiff = urgencyRank(a) - urgencyRank(b);
        if (rDiff !== 0) return rDiff;
        if (a.deadline.isActiveWip && b.deadline.isActiveWip) {
          return a.deadline.diffMs - b.deadline.diffMs;
        }
        return (b.deadline.dueAtMs || 0) - (a.deadline.dueAtMs || 0);
      }
      if (sortMode === 'progress_desc') {
        return b.progress.progressPercentage - a.progress.progressPercentage;
      }
      if (sortMode === 'progress_asc') {
        return a.progress.progressPercentage - b.progress.progressPercentage;
      }
      return new Date(b.raw.created_at || 0).getTime() - new Date(a.raw.created_at || 0).getTime();
    });
  }, [enrichedOrders, activeTab, staffFilter, searchQuery, sortMode]);

  const inspectedOrder = useMemo(() => {
    if (inspectOrderId === null) return null;
    return enrichedOrders.find((o) => o.raw.id === inspectOrderId) || null;
  }, [enrichedOrders, inspectOrderId]);

  const openEditDeadlineModal = (item: EnrichedOrder) => {
    setEditingOrder(item);
    setEditDueLocal(toDatetimeLocalValue(item.deadline.dueAtMs));
    setDeadlineSaveError(null);
  };

  const applyPresetHoursFromNow = (hours: number) => {
    setEditDueLocal(toDatetimeLocalValue(Date.now() + hours * 3600 * 1000));
  };

  const applyExtendHours = (hours: number) => {
    const baseMs = editDueLocal ? new Date(editDueLocal).getTime() : editingOrder?.deadline.dueAtMs || Date.now();
    const validBase = Number.isFinite(baseMs) ? baseMs : Date.now();
    setEditDueLocal(toDatetimeLocalValue(validBase + hours * 3600 * 1000));
  };

  const handleSaveDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || !editDueLocal) return;
    const targetDate = new Date(editDueLocal);
    if (isNaN(targetDate.getTime())) {
      setDeadlineSaveError('Please choose a valid date and time.');
      return;
    }

    setIsSavingDeadline(true);
    setDeadlineSaveError(null);
    try {
      const updated = await api.adminUpdateOrder(editingOrder.raw.id, {
        due_at: targetDate.toISOString(),
      });
      setOrders((prev) => prev.map((o) => (o.id === editingOrder.raw.id ? { ...o, ...updated } : o)));
      showToast(`Updated deadline for ${editingOrder.code} to ${formatDateTimeShort(targetDate.getTime())}`);
      setEditingOrder(null);
    } catch (err: any) {
      setDeadlineSaveError(err?.message || 'Failed to update order deadline.');
    } finally {
      setIsSavingDeadline(false);
    }
  };

  const renderSlaStatusBadge = (item: EnrichedOrder) => {
    const { slaStatus, deliveryDeltaText } = item.deadline;
    const st = item.raw.status;
    const isInQcOrPreview = st === 'pending_review' || st === 'preview_ready' || st === 'pending_final_payment';

    if (slaStatus === 'delivered_on_time') {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 text-[11px] font-mono font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{isInQcOrPreview ? 'Submitted On Time' : 'Delivered On Time'}</span>
          </span>
          <div className="text-[10px] font-mono text-emerald-700 font-semibold">
            {deliveryDeltaText}
            {isInQcOrPreview ? ' • Awaiting final release' : ''}
          </div>
        </div>
      );
    }

    if (slaStatus === 'delivered_late') {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-300 text-[11px] font-mono font-bold">
            <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>{isInQcOrPreview ? 'Submitted Late' : 'Delivered Late'}</span>
          </span>
          <div className="text-[10px] font-mono text-rose-700 font-semibold">
            {deliveryDeltaText}
          </div>
        </div>
      );
    }

    if (slaStatus === 'overdue') {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-mono font-bold animate-pulse">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>Overdue</span>
          </span>
          <div className="text-[10px] font-mono text-rose-700 font-semibold">
            {deliveryDeltaText}
          </div>
        </div>
      );
    }

    if (slaStatus === 'at_risk') {
      return (
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[11px] font-mono font-bold">
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Due Soon</span>
          </span>
          <div className="text-[10px] font-mono text-amber-700 font-semibold">
            &lt; 20% SLA remaining
          </div>
        </div>
      );
    }

    if (slaStatus === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-300 text-[11px] font-mono font-bold">
          Cancelled
        </span>
      );
    }

    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFF9F0] text-[#9C7026] border border-[#E8D7B7] text-[11px] font-mono font-bold">
          <Sparkles className="w-3.5 h-3.5 text-[#B88732] shrink-0" />
          <span>On Track</span>
        </span>
        <div className="text-[10px] font-mono text-[#687386]">
          Within deadline
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-[#17345C] text-[#F5E7A3] border border-[#D4AF37] shadow-xl text-xs font-mono font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-[#E8D7B7] shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-[#12204D] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
              SuperAdmin SLA Monitor
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono font-bold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live SLA Countdown
            </span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#17243B] tracking-tight mt-1">
            Work Deadlines &amp; Delivery SLA Tracker
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Track live work-in-progress milestones, staff delivery deadlines, overdue alerts, and whether each order was delivered on time.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => fetchOrders(true)}
            disabled={refreshing || loading}
            className="px-4 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7] text-xs font-semibold text-[#17243B] hover:bg-[#E8D7B7] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
            <span>Sync Deadlines</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('wip')}
          className={`text-left bg-white p-5 rounded-2xl border transition-all shadow-sm cursor-pointer ${
            activeTab === 'wip'
              ? 'border-[#17345C] ring-2 ring-[#17345C]/15'
              : 'border-[#E8D7B7] hover:border-[#D4AF37]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#687386] font-semibold">
              Work In Progress
            </span>
            <div className="p-2 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] text-[#B88732]">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="font-serif text-3xl font-bold text-[#17243B] mt-2">
            {metrics.wipCount}
          </div>
          <div className="text-[11px] text-[#687386] mt-1 font-mono">
            {metrics.assignedWipCount} with modellers &bull; {metrics.unassignedCount} in pool
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('overdue')}
          className={`text-left p-5 rounded-2xl border transition-all shadow-sm cursor-pointer ${
            metrics.overdueCount > 0 ? 'bg-rose-50/50' : 'bg-white'
          } ${
            activeTab === 'overdue'
              ? 'border-rose-500 ring-2 ring-rose-500/20'
              : metrics.overdueCount > 0
              ? 'border-rose-300 hover:border-rose-400'
              : 'border-[#E8D7B7] hover:border-[#D4AF37]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-rose-700 font-semibold">
              Overdue Deadlines
            </span>
            <div className="p-2 rounded-xl bg-rose-100 border border-rose-200 text-rose-700">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className={`font-serif text-3xl font-bold mt-2 ${metrics.overdueCount > 0 ? 'text-rose-700' : 'text-[#17243B]'}`}>
            {metrics.overdueCount}
          </div>
          <div className="text-[11px] text-rose-700/80 mt-1 font-mono">
            {metrics.overdueCount > 0 ? 'Past target delivery SLA' : 'No active overdue jobs'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('at_risk')}
          className={`text-left bg-white p-5 rounded-2xl border transition-all shadow-sm cursor-pointer ${
            activeTab === 'at_risk'
              ? 'border-amber-500 ring-2 ring-amber-500/20'
              : 'border-[#E8D7B7] hover:border-[#D4AF37]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-amber-800 font-semibold">
              Due Soon (At Risk)
            </span>
            <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700">
              <Timer className="w-4 h-4" />
            </div>
          </div>
          <div className="font-serif text-3xl font-bold text-[#17243B] mt-2">
            {metrics.atRiskCount}
          </div>
          <div className="text-[11px] text-amber-800/80 mt-1 font-mono">
            &lt; 20% SLA or &lt; 6h remaining
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('delivered_on_time')}
          className={`text-left bg-white p-5 rounded-2xl border transition-all shadow-sm cursor-pointer ${
            activeTab === 'delivered_on_time' || activeTab === 'delivered_late'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-[#E8D7B7] hover:border-[#D4AF37]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-800 font-semibold">
              On-Time Delivery Rate
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="font-serif text-3xl font-bold text-[#17243B] mt-2">
            {metrics.onTimeRate !== null ? `${metrics.onTimeRate}%` : '—'}
          </div>
          <div className="text-[11px] text-[#687386] mt-1 font-mono">
            <span className="text-emerald-700 font-bold">{metrics.deliveredOnTimeCount} On Time</span>
            {' • '}
            <span className={metrics.deliveredLateCount > 0 ? 'text-rose-700 font-bold' : ''}>
              {metrics.deliveredLateCount} Late
            </span>
          </div>
        </button>
      </div>

      {/* Per-Staff Delivery SLA Strip */}
      {staffPerformance.length > 0 && (
        <div className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#B88732]" />
              <h2 className="font-serif font-bold text-sm text-[#17243B]">
                Modeller Deadline Scorecard
              </h2>
              <span className="text-[11px] text-[#687386] font-mono">
                (Click a modeller to filter their jobs)
              </span>
            </div>
            {staffFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStaffFilter('all')}
                className="text-[11px] font-mono font-bold text-[#17345C] hover:underline cursor-pointer"
              >
                Clear Staff Filter
              </button>
            )}
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1">
            {staffPerformance.map((sp) => {
              const totalDone = sp.onTime + sp.late;
              const pct = totalDone > 0 ? Math.round((sp.onTime / totalDone) * 100) : null;
              const isSelected = staffFilter === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setStaffFilter(isSelected ? 'all' : sp.id)}
                  className={`min-w-[210px] p-3 rounded-xl border text-left transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-[#FFF9F0] border-[#B88732] ring-2 ring-[#D4AF37]/30 shadow-xs'
                      : 'bg-[#FAF8F5] border-[#E8D7B7] hover:border-[#D4AF37]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <StaffAvatar
                      src={sp.avatar}
                      alt={sp.name}
                      className="w-8 h-8 rounded-full object-cover border border-[#D4AF37]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#17243B] truncate">{sp.name}</div>
                      <div className="text-[10px] font-mono text-[#687386]">
                        {sp.wip} WIP
                        {sp.overdue > 0 && (
                          <span className="text-rose-700 font-bold"> • {sp.overdue} Overdue</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-[#E8D7B7]/70 flex items-center justify-between text-[10px] font-mono">
                    <span className="text-emerald-700 font-bold">{sp.onTime} On Time</span>
                    <span className={sp.late > 0 ? 'text-rose-700 font-bold' : 'text-[#687386]'}>
                      {sp.late} Late
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-[#E8D7B7] text-[#17345C] font-bold">
                      {pct !== null ? `${pct}%` : '—'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Tabs, Search, Staff Dropdown & Sort */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {(
            [
              { key: 'all', label: `All (${metrics.total})` },
              { key: 'wip', label: `In Progress (${metrics.wipCount})` },
              { key: 'overdue', label: `Overdue (${metrics.overdueCount})` },
              { key: 'at_risk', label: `Due Soon (${metrics.atRiskCount})` },
              { key: 'delivered_on_time', label: `Delivered On Time (${metrics.deliveredOnTimeCount})` },
              { key: 'delivered_late', label: `Delivered Late (${metrics.deliveredLateCount})` },
              { key: 'unassigned', label: `Unassigned Pool (${metrics.unassignedCount})` },
            ] as { key: DeadlineFilterTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3.5 py-2 rounded-xl font-medium transition-all cursor-pointer ${
                activeTab === tab.key
                  ? 'bg-[#09112B] text-[#F5E7A3] font-bold shadow-md'
                  : 'bg-white border border-[#E8D7B7] text-[#6B7280] hover:bg-[#FAF8F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, title, modeller..."
              className="w-full pl-8 pr-7 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs text-[#17243B] focus:outline-none focus:ring-1 focus:ring-[#C9A227]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#17243B] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs text-[#17243B] focus:outline-none focus:ring-1 focus:ring-[#C9A227]"
            aria-label="Filter by modeller"
          >
            <option value="all">All Modellers</option>
            <option value="unassigned">Unassigned (Open Pool)</option>
            {staffList.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="relative flex items-center">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#B88732] absolute left-2.5 pointer-events-none" />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="pl-8 pr-3 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs text-[#17243B] focus:outline-none focus:ring-1 focus:ring-[#C9A227]"
              aria-label="Sort orders"
            >
              <option value="urgency">Sort: Urgency / Deadline</option>
              <option value="newest">Sort: Newest Created</option>
              <option value="progress_desc">Sort: Progress (High → Low)</option>
              <option value="progress_asc">Sort: Progress (Low → High)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Work Deadlines Table */}
      <div className="bg-white rounded-2xl border border-[#E8D7B7] shadow-sm overflow-hidden">
        {loading && orders.length === 0 ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-[#C9A227] animate-spin" />
            <span className="text-xs font-mono text-[#6B7280]">Loading live work deadlines...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Clock className="w-8 h-8 text-[#B88732] mx-auto opacity-70" />
            <div className="font-serif font-bold text-base text-[#17243B]">
              No matching orders in this SLA view
            </div>
            <p className="text-xs text-[#6B7280]">
              Try switching filter tabs or clearing the search / modeller filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF8F5] border-b border-[#E8D7B7] text-[11px] font-mono uppercase text-[#6B7280]">
                  <th className="p-4 font-medium">Order &amp; Design</th>
                  <th className="p-4 font-medium">Assigned Modeller</th>
                  <th className="p-4 font-medium min-w-[230px]">Work In Progress</th>
                  <th className="p-4 font-medium min-w-[215px]">Deadline &amp; Live Timer</th>
                  <th className="p-4 font-medium">On-Time Status</th>
                  <th className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D7B7] text-xs">
                {filteredOrders.map((item) => {
                  const ord = item.raw;
                  const { slaStatus } = item.deadline;

                  const countdownStyle =
                    slaStatus === 'overdue'
                      ? 'text-rose-700 bg-rose-50 border-rose-300 font-bold animate-pulse'
                      : slaStatus === 'at_risk'
                      ? 'text-amber-800 bg-amber-50 border-amber-300 font-bold'
                      : slaStatus === 'on_track'
                      ? 'text-[#9C7026] bg-[#FFF9EE] border-[#E8D7B7] font-semibold'
                      : 'text-slate-600 bg-slate-50 border-slate-200';

                  return (
                    <tr
                      key={ord.id}
                      className={`transition-colors ${
                        slaStatus === 'overdue'
                          ? 'bg-rose-50/25 hover:bg-rose-50/45'
                          : 'hover:bg-[#FAF8F5]'
                      }`}
                    >
                      {/* Order & Design */}
                      <td className="p-4">
                        <div className="flex items-center gap-1.5 flex-wrap font-mono">
                          <span className="font-bold text-[#17345C] bg-[#FFF9F0] border border-[#E8D7B7] px-2 py-0.5 rounded">
                            {item.code}
                          </span>
                          {item.isFileEdit && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[#9A6A1A] border border-amber-300 text-[9px] font-bold uppercase inline-flex items-center gap-0.5">
                              <Wrench className="w-2.5 h-2.5" />
                              File Edit
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-[#17243B] mt-1 line-clamp-1">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#687386]">
                          Client: <span className="font-medium text-[#17243B]">{item.client.name}</span>
                        </div>
                      </td>

                      {/* Assigned Modeller */}
                      <td className="p-4">
                        {item.staff.isAssigned ? (
                          <div className="flex items-center gap-2.5">
                            <StaffAvatar
                              src={item.staff.avatar}
                              alt={item.staff.name}
                              className="w-8 h-8 rounded-full object-cover border border-[#D4AF37]"
                            />
                            <div>
                              <div className="font-semibold text-[#17243B]">{item.staff.name}</div>
                              <div className="text-[10px] font-mono text-[#687386]">
                                {ord.assigned_at
                                  ? `Assigned ${new Date(ord.assigned_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                                  : 'Assigned'}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-mono font-bold">
                            <Clock className="w-3 h-3" />
                            Unassigned (Open Pool)
                          </span>
                        )}
                      </td>

                      {/* Work In Progress */}
                      <td className="p-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#17345C] text-[11px]">
                              {item.progress.stageLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#17345C] text-[#F5E7A3] font-mono text-[10px] font-bold">
                              {item.progress.progressPercentage}%
                            </span>
                          </div>

                          <div className="w-full bg-[#E8D7B7]/40 rounded-full h-2 overflow-hidden border border-[#E8D7B7]">
                            <div
                              className="bg-gradient-to-r from-[#B88732] via-[#D4AF37] to-[#F5E7A3] h-full rounded-full transition-all duration-500"
                              style={{ width: `${item.progress.progressPercentage}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                ord.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : ord.status === 'revision_requested'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : ord.status === 'pending_review'
                                  ? 'bg-purple-50 text-purple-800 border-purple-200'
                                  : 'bg-blue-50 text-[#17345C] border-blue-200'
                              }`}
                            >
                              {item.progress.statusLabel}
                            </span>
                            <span className="text-[10px] font-mono text-[#687386] flex items-center gap-1">
                              <FileCheck className="w-3 h-3 text-[#B88732]" />
                              {item.progress.deliverablesCount} file{item.progress.deliverablesCount === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Deadline & Live Timer */}
                      <td className="p-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[#17243B] text-[11px] flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-[#B88732] shrink-0" />
                              {formatDateTimeShort(item.deadline.dueAtMs)}
                            </span>
                            {ord.status !== 'completed' && ord.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => openEditDeadlineModal(item)}
                                className="p-1 rounded-lg bg-[#FFF9F0] hover:bg-[#E8D7B7] border border-[#E8D7B7] text-[#17345C] transition-colors cursor-pointer"
                                title="Adjust Deadline"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {item.deadline.isActiveWip ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-mono border ${countdownStyle}`}
                              >
                                <Clock className="w-3 h-3" />
                                {item.deadline.countdownText}
                              </span>
                              <span className="text-[10px] font-mono text-[#687386]">
                                ({item.deadline.deadlineHours}h SLA)
                              </span>
                            </div>
                          ) : item.deadline.effectiveDeliveryMs ? (
                            <div className="text-[10px] font-mono text-[#687386]">
                              Delivered: <strong className="text-[#17243B]">{formatDateTimeShort(item.deadline.effectiveDeliveryMs)}</strong>
                            </div>
                          ) : (
                            <div className="text-[10px] font-mono text-[#687386]">
                              SLA: {item.deadline.deadlineHours}h
                            </div>
                          )}

                          {item.deadline.neededByDate && (
                            <div className="text-[10px] font-mono text-[#8C6D2B]">
                              Client target: {item.deadline.neededByDate}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* On-Time Status */}
                      <td className="p-4">{renderSlaStatusBadge(item)}</td>

                      {/* Actions */}
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectOrderId(ord.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFF9F0] border border-[#E8D7B7] hover:border-[#B88732] text-[#17345C] font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Inspect Milestone Timeline & SLA"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#B88732]" />
                            <span>Timeline</span>
                          </button>
                          {onOpenMasterOrder && (
                            <button
                              type="button"
                              onClick={() => onOpenMasterOrder(ord.id)}
                              className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#E8D7B7] hover:bg-[#E8D7B7] text-[#17345C] transition-colors cursor-pointer"
                              title="Open in Master Orders"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SLA Timeline & Milestone Drawer */}
      {inspectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectOrderId(null);
          }}
        >
          <div className="w-full max-w-lg bg-[#FFFDF9] h-full shadow-2xl border-l border-[#E8D7B7] flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="p-5 bg-white border-b border-[#E8D7B7] flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#17345C] text-[#F5E7A3] text-[10px] font-mono font-bold">
                    {inspectedOrder.code}
                  </span>
                  <span className="text-[11px] font-mono text-[#687386]">
                    SLA &amp; Progress Timeline
                  </span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[#17243B] mt-1">
                  {inspectedOrder.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrderId(null)}
                className="p-2 rounded-xl hover:bg-[#FAF8F5] text-slate-500 hover:text-[#17243B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* SLA Verdict Card */}
              <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono uppercase tracking-wider text-[#687386] font-bold">
                    Delivery SLA Verdict
                  </span>
                  {renderSlaStatusBadge(inspectedOrder)}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E8D7B7]/70 text-xs">
                  <div>
                    <div className="text-[10px] font-mono text-[#687386]">Assigned / Started</div>
                    <div className="font-semibold text-[#17243B] mt-0.5">
                      {formatDateTimeShort(inspectedOrder.deadline.assignedAtMs)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono text-[#687386]">Target Deadline ({inspectedOrder.deadline.deadlineHours}h)</div>
                    <div className="font-semibold text-[#17243B] mt-0.5">
                      {formatDateTimeShort(inspectedOrder.deadline.dueAtMs)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono text-[#687386]">Submitted for QC</div>
                    <div className="font-semibold text-[#17243B] mt-0.5">
                      {formatDateTimeShort(inspectedOrder.deadline.submittedAtMs)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono text-[#687386]">Final Handover</div>
                    <div className="font-semibold text-[#17243B] mt-0.5">
                      {formatDateTimeShort(inspectedOrder.deadline.completedAtMs)}
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-Stage Progress Stepper */}
              <div className="p-4 rounded-2xl bg-[#FFF9F0] border border-[#E8D7B7] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#17345C]">
                    Work Stage: {inspectedOrder.progress.stageLabel}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#17345C] text-[#F5E7A3] font-mono text-[11px] font-bold">
                    {inspectedOrder.progress.progressPercentage}% Complete
                  </span>
                </div>

                <div className="w-full bg-[#E8D7B7]/50 rounded-full h-2.5 overflow-hidden border border-[#D4AF37]/30">
                  <div
                    className="bg-gradient-to-r from-[#B88732] via-[#D4AF37] to-[#F5E7A3] h-full rounded-full transition-all duration-500"
                    style={{ width: `${inspectedOrder.progress.progressPercentage}%` }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1">
                  {WORK_MILESTONE_STAGES.map((st) => {
                    const done = inspectedOrder.progress.progressPercentage >= st.minProgress;
                    return (
                      <div key={st.step} className="text-center">
                        <div
                          className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center text-[10px] font-mono font-bold border ${
                            done
                              ? 'bg-[#B88732] text-white border-[#B88732]'
                              : 'bg-white text-slate-400 border-[#E8D7B7]'
                          }`}
                        >
                          {done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : st.step}
                        </div>
                        <div className={`text-[10px] font-mono mt-1 ${done ? 'text-[#8C6D2B] font-bold' : 'text-slate-400'}`}>
                          {st.name}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Milestone Audit Trail */}
              <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-3">
                <h4 className="font-serif font-bold text-sm text-[#17243B]">
                  Milestone &amp; Activity Log ({(inspectedOrder.raw.milestones || []).length})
                </h4>
                {(inspectedOrder.raw.milestones || []).length === 0 ? (
                  <p className="text-xs text-[#687386] italic">
                    No milestones logged yet by the modeller.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {[...(inspectedOrder.raw.milestones || [])]
                      .sort(
                        (a: any, b: any) =>
                          new Date(b.reached_at || 0).getTime() - new Date(a.reached_at || 0).getTime()
                      )
                      .map((m: any, idx: number) => (
                        <div
                          key={m.id || idx}
                          className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7]/60 text-xs"
                        >
                          <div className="w-2 h-2 rounded-full bg-[#B88732] mt-1.5 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-[#17243B]">{m.stage}</div>
                            <div className="text-[10px] font-mono text-[#687386] mt-0.5">
                              {formatDateTimeShort(m.reached_at)}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Uploaded Deliverables */}
              <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-2.5">
                <h4 className="font-serif font-bold text-sm text-[#17243B]">
                  Uploaded CAD Deliverables ({(inspectedOrder.raw.deliverables || []).length})
                </h4>
                {(inspectedOrder.raw.deliverables || []).length === 0 ? (
                  <p className="text-xs text-[#687386] italic">No CAD deliverables uploaded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(inspectedOrder.raw.deliverables || []).map((del: any) => (
                      <div
                        key={del.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7]/70 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[#17345C] truncate">
                            v{del.version || 1} &bull; {(del.file_type || 'CAD').toUpperCase()} — {del.filename || del.original_filename || 'Deliverable'}
                          </div>
                          <div className="text-[10px] font-mono text-[#687386]">
                            Uploaded {formatDateTimeShort(del.uploaded_at)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 bg-white border-t border-[#E8D7B7] flex items-center justify-between gap-3">
              {inspectedOrder.raw.status !== 'completed' && inspectedOrder.raw.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => openEditDeadlineModal(inspectedOrder)}
                  className="px-4 py-2.5 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] hover:border-[#B88732] text-[#17345C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#B88732]" />
                  <span>Adjust Deadline</span>
                </button>
              )}

              {onOpenMasterOrder && (
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedOrder.raw.id;
                    setInspectOrderId(null);
                    onOpenMasterOrder(id);
                  }}
                  className="btn-gold-luxury flex-1 py-2.5 px-4 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Open in Master Orders</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Adjust Deadline Modal */}
      {editingOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingDeadline) setEditingOrder(null);
          }}
        >
          <form
            onSubmit={handleSaveDeadline}
            className="w-full max-w-md bg-white rounded-3xl border border-[#E8D7B7] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#B88732] font-bold">
                  Adjust Production SLA
                </span>
                <h3 className="font-serif text-lg font-bold text-[#17243B]">
                  {editingOrder.code} — {editingOrder.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#17243B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#17243B] mb-1.5">
                  Target Due Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={editDueLocal}
                  onChange={(e) => setEditDueLocal(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8D7B7] focus:border-[#B88732] focus:outline-none text-xs font-mono text-[#17243B] bg-[#FFFDF9]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-[#687386] font-semibold">
                  Quick Extend / Presets
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '+12h', onClick: () => applyExtendHours(12) },
                    { label: '+24h', onClick: () => applyExtendHours(24) },
                    { label: '+48h', onClick: () => applyExtendHours(48) },
                    { label: '48h from now', onClick: () => applyPresetHoursFromNow(48) },
                    { label: '72h from now', onClick: () => applyPresetHoursFromNow(72) },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={btn.onClick}
                      className="px-2.5 py-1 rounded-lg bg-[#FFF9F0] border border-[#E8D7B7] hover:border-[#B88732] text-[11px] font-mono font-semibold text-[#17345C] cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              {deadlineSaveError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{deadlineSaveError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8D7B7]">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                disabled={isSavingDeadline}
                className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-xs font-semibold text-[#17243B] hover:bg-[#FAF8F5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingDeadline}
                className="btn-gold-luxury px-5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingDeadline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Deadline</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
