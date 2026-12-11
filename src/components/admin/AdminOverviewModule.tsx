import React, { useState, useEffect, useMemo, useRef } from 'react';
import { StaffMember, AdminModuleId, ActivityLogItem } from '../../types';
import { api } from '../../services/api';
import { StaffAvatar } from '../common/StaffAvatar';
import {
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Users,
  IndianRupee,
  ArrowUpRight,
  ArrowDownRight,
  Edit2,
  X,
  ChevronRight,
  Sparkles,
  Zap,
  ShieldAlert,
  RefreshCw,
  Loader2,
  Check,
  AlertCircle,
  ShoppingBag,
  ExternalLink,
  Calendar,
  Briefcase,
  UserCheck,
  Sliders
} from 'lucide-react';

interface AdminOverviewModuleProps {
  staffList: StaffMember[];
  onSelectModule: (module: AdminModuleId) => void;
  onUpdateStaffLimit: (staffId: string, newLimit: number) => void;
  escalationTimerMinutes: number;
  activityLogs: ActivityLogItem[];
}

import { getLiveUsdToInrRate } from '../../utils/currencyHelper';

const formatINR = (val: number | string | undefined | null) => {
  if (val === undefined || val === null || val === '') return '$0.00';
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (isNaN(num) || num <= 0) return '$0.00';
  const usd = num / getLiveUsdToInrRate();
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const AdminOverviewModule: React.FC<AdminOverviewModuleProps> = ({
  staffList: initialStaffList,
  onSelectModule,
  onUpdateStaffLimit,
  escalationTimerMinutes,
  activityLogs,
}) => {
  const [selectedStaffDrawer, setSelectedStaffDrawer] = useState<StaffMember | null>(null);

  // Real dynamic states
  const [orders, setOrders] = useState<any[]>([]);
  const [customRequests, setCustomRequests] = useState<any[]>([]);
  const [fileEdits, setFileEdits] = useState<any[]>([]);
  const [pendingProducts, setPendingProducts] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [analyticsData, setAnalyticsData] = useState<any | null>(null);
  const [pendingAppsCount, setPendingAppsCount] = useState<number>(0);
  const [pendingReviewsCount, setPendingReviewsCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Quick Assignment Modal State
  const [assignModalOrder, setAssignModalOrder] = useState<any | null>(null);
  const [selectedModellerId, setSelectedModellerId] = useState<string>('');
  const [isAssigning, setIsAssigning] = useState<boolean>(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const initialLoadedRef = useRef(false);

  // Fetch all live data from backend APIs
  const fetchAllData = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else if (!initialLoadedRef.current) {
      setLoading(true);
    }

    try {
      try { api.ensureAdminToken(); } catch {}

      const [ordersRes, customReqsRes, analyticsRes, appsRes, fileEditsRes, pendingProdsRes, gatewayRes, reviewsRes] = await Promise.allSettled([
        api.request<any>('/orders/'),
        api.getCustomRequests(),
        api.getAnalyticsSummary(),
        api.getDesignerApplications('pending'),
        api.getFileEditRequests(),
        api.request<any>('/catalog/products/pending/?page_size=500'),
        api.getGatewayLogs(),
        api.getTestimonials(),
      ]);

      // 1. Process Orders
      if (ordersRes.status === 'fulfilled') {
        const raw = ordersRes.value;
        const arr = Array.isArray(raw) ? raw : (raw?.results || raw?.data || []);
        setOrders(arr);
      }

      // 2. Process Custom Requests
      if (customReqsRes.status === 'fulfilled') {
        const raw = customReqsRes.value as any;
        const arr = Array.isArray(raw) ? raw : (raw?.results || raw?.data || []);
        setCustomRequests(arr);
      }

      // 3. Process Analytics Summary
      if (analyticsRes.status === 'fulfilled') {
        setAnalyticsData(analyticsRes.value);
      }

      // 4. Process Designer Applications & Client Reviews
      if (appsRes.status === 'fulfilled') {
        const apps = Array.isArray(appsRes.value) ? appsRes.value : [];
        setPendingAppsCount(apps.length);
      }
      if (reviewsRes.status === 'fulfilled') {
        const revs = Array.isArray(reviewsRes.value) ? reviewsRes.value : [];
        setPendingReviewsCount(revs.filter((r: any) => !r.is_approved).length);
      }

      // 5. Process File Edit Requests
      if (fileEditsRes.status === 'fulfilled') {
        const raw = fileEditsRes.value as any;
        const arr = Array.isArray(raw) ? raw : (raw?.results || raw?.data || []);
        setFileEdits(arr);
      }

      // 6. Process Pending Staff Catalog Products (Staff Design Approvals Queue)
      if (pendingProdsRes.status === 'fulfilled') {
        const raw = pendingProdsRes.value as any;
        const arr = Array.isArray(raw) ? raw : (raw?.results || raw?.data || []);
        setPendingProducts(arr);
      }

      // 7. Process Gateway Purchases (Store Orders)
      if (gatewayRes.status === 'fulfilled') {
        const raw = gatewayRes.value;
        const list = Array.isArray(raw) ? raw : [];
        const purList = list.filter((it: any) => it.entry_type === 'purchase' || it.purchase_id || String(it.id).startsWith('PUR-'));
        setPurchases(purList);
      }
    } catch (err) {
      console.warn('[AdminOverview] Error fetching live dashboard data:', err);
    } finally {
      initialLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // Compute staff real active loads from orders
  const staffWithComputedLoads = useMemo(() => {
    return initialStaffList.map((staff) => {
      const staffActiveOrders = orders.filter((o) => {
        const staffIdMatch = o.assigned_staff?.id === Number(staff.id);
        const staffNameMatch = o.assigned_staff?.username === staff.name ||
          `${o.assigned_staff?.first_name || ''} ${o.assigned_staff?.last_name || ''}`.trim() === staff.name;
        const isActiveStatus = ['with_designer', 'in_design', 'pending_review', 'revision_requested'].includes(o.status);
        return (staffIdMatch || staffNameMatch) && isActiveStatus;
      });

      const computedLoad = staffActiveOrders.length;
      return {
        ...staff,
        currentLoad: Math.max(staff.currentLoad || 0, computedLoad),
        activeJobsList: staffActiveOrders,
      };
    });
  }, [initialStaffList, orders]);

  // Available staff: active status and load < max limit
  const activeStaffMembers = staffWithComputedLoads.filter((s) => s.status === 'active');
  const availableStaff = activeStaffMembers.filter((s) => s.currentLoad < s.maxJobLimit);

  // Active non-deleted orders (excluding unpaid awaiting-payment custom orders)
  const nonDeletedOrders = useMemo(() => {
    return orders.filter(
      (o) => !o.is_deleted && !(o.order_type === 'custom' && o.status === 'awaiting_payment' && !o.advance_paid && !o.balance_paid)
    );
  }, [orders]);

  const isSameDay = (dateStr?: string | null) => {
    if (!dateStr) return false;
    try {
      const d = new Date(dateStr);
      const now = new Date();
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    } catch {
      return false;
    }
  };

  const customOrdersCount = useMemo(() => {
    return nonDeletedOrders.filter((o) => o.order_type === 'custom').length;
  }, [nonDeletedOrders]);

  // File Modification Orders (orders + file edit requests)
  const fileEditOrders = useMemo(() => {
    return nonDeletedOrders.filter((o) => o.order_type === 'file_edit' || Boolean(o.is_file_edit));
  }, [nonDeletedOrders]);

  const activeFileEditsCount = useMemo(() => {
    return fileEdits.filter((f) => !['completed', 'rejected', 'cancelled'].includes(f.status)).length;
  }, [fileEdits]);

  const totalFileEditsCount = useMemo(() => {
    return fileEdits.length;
  }, [fileEdits]);

  // Active Custom Requests in pipeline (excluding completed/rejected/cancelled or already converted to master orders)
  const activeCustomRequestsCount = useMemo(() => {
    const linkedReqIds = new Set(
      nonDeletedOrders.map((o) => o.custom_request?.id || o.custom_request_id).filter(Boolean)
    );
    return customRequests.filter((r) => !['completed', 'rejected', 'cancelled', 'expired'].includes(r.status) && !linkedReqIds.has(r.id)).length;
  }, [customRequests, nonDeletedOrders]);

  // Total Orders sum across all studio channels (Master Orders + Standalone Custom Requests + Standalone File Edits + Store Purchases)
  const totalAllOrdersSum = useMemo(() => {
    const linkedReqIds = new Set(
      nonDeletedOrders.map((o) => o.custom_request?.id || o.custom_request_id).filter(Boolean)
    );
    const linkedFeIds = new Set(
      nonDeletedOrders.map((o) => o.file_edit_request?.id || o.file_edit_request_id).filter(Boolean)
    );
    const unlinkedReqs = customRequests.filter((r) => !linkedReqIds.has(r.id));
    const unlinkedFes = fileEdits.filter((f) => !linkedFeIds.has(f.id));
    return nonDeletedOrders.length + unlinkedReqs.length + unlinkedFes.length + purchases.length;
  }, [nonDeletedOrders, customRequests, fileEdits, purchases]);

  // Active Master Orders in studio pipeline (excluding completed/cancelled)
  const masterOrdersList = useMemo(() => {
    return nonDeletedOrders
      .filter((o) => !['completed', 'cancelled'].includes(o.status) && !o.is_deleted)
      .map((o) => {
        let staffName = 'Unassigned Pool';
        if (o.assigned_staff) {
          if (typeof o.assigned_staff === 'object') {
            const fullName = `${o.assigned_staff.first_name || ''} ${o.assigned_staff.last_name || ''}`.trim();
            staffName = (fullName && fullName !== 'Staff Staff') ? fullName : (o.assigned_staff.username || fullName || 'Staff');
          } else if (typeof o.assigned_staff === 'string') {
            staffName = o.assigned_staff;
          }
        }
        const orderNumber = `SCS-2026-${String(o.id).padStart(4, '0')}`;
        return {
          id: o.id,
          staffName,
          orderNumber,
          status: o.status,
          totalPrice: o.total_price,
        };
      });
  }, [nonDeletedOrders]);

  // Orders placed today (present calendar day)
  const todayOrdersCount = useMemo(() => {
    const ordersToday = nonDeletedOrders.filter((o) => isSameDay(o.created_at));
    const linkedReqIds = new Set(
      nonDeletedOrders.map((o) => o.custom_request?.id || o.custom_request_id).filter(Boolean)
    );
    const linkedFeIds = new Set(
      nonDeletedOrders.map((o) => o.file_edit_request?.id || o.file_edit_request_id).filter(Boolean)
    );

    const reqsToday = customRequests.filter((r) => r.status !== 'expired' && isSameDay(r.created_at) && !linkedReqIds.has(r.id));
    const fesToday = fileEdits.filter((f) => isSameDay(f.created_at) && !linkedFeIds.has(f.id));
    const pursToday = purchases.filter((p) => isSameDay(p.created_at_iso || p.date));

    const total = ordersToday.length + reqsToday.length + fesToday.length + pursToday.length;
    return Math.min(total, totalAllOrdersSum);
  }, [nonDeletedOrders, customRequests, fileEdits, purchases, totalAllOrdersSum]);

  // Pending Approvals count (Staff Design Approvals Queue: pending QC on orders + staff catalog designs + pending applications)
  const pendingQualityReviews = useMemo(() => {
    return orders.filter((o) => o.status === 'pending_review' || o.status === 'revision_requested');
  }, [orders]);

  const totalPendingApprovals = useMemo(() => {
    return pendingQualityReviews.length + pendingProducts.length + pendingAppsCount + pendingReviewsCount;
  }, [pendingQualityReviews, pendingProducts, pendingAppsCount, pendingReviewsCount]);

  // Monthly Verified Revenue Calculation (Strictly Paid Collections)
  const totalCalculatedRevenue = useMemo(() => {
    if (analyticsData?.total_revenue_inr !== undefined && analyticsData?.total_revenue_inr !== null) {
      return Number(analyticsData.total_revenue_inr) || 0;
    }
    if (analyticsData?.total_revenue !== undefined && analyticsData?.total_revenue !== null) {
      return Math.round(Number(analyticsData.total_revenue) || 0);
    }
    const orderSum = nonDeletedOrders
      .filter((o) => o.advance_paid || o.balance_paid || ['completed', 'preview_ready', 'pending_final_payment', 'with_designer'].includes(o.status))
      .reduce((acc, o) => {
        const val = parseFloat(o.paid_amount ?? o.total_price) || 0;
        const inr = (o.currency === 'USD' || val <= 500) ? val * getLiveUsdToInrRate() : val;
        return acc + inr;
      }, 0);
    return Math.round(orderSum);
  }, [analyticsData, nonDeletedOrders]);

  // Helper to format wait time in professional human-readable format
  const formatWaitTime = (totalMinutes: number) => {
    if (totalMinutes < 60) return `${Math.max(1, totalMinutes)}m wait`;
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours < 24) return `${hours}h ${mins > 0 ? `${mins}m ` : ''}wait`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days}d ${remHours > 0 ? `${remHours}h ` : ''}wait`;
  };

  // Orders Requiring Attention (Real urgent pipeline: unassigned, pending QC, or active revisions)
  const urgentOrders = useMemo(() => {
    // 1. Truly unassigned orders waiting for a CAD modeller assignment (no staff assigned)
    const unassigned = orders.filter(
      (o) => !o.assigned_staff && !['completed', 'cancelled', 'preview_ready'].includes(o.status)
    );
    // 2. Pending admin quality review (Modeller finished and submitted CAD for QC)
    const pendingRev = orders.filter((o) => o.status === 'pending_review');
    // 3. Client requested revisions that need studio review
    const revisions = orders.filter((o) => o.status === 'revision_requested');
    // 4. Actively with designer but marked overdue in backend
    const overdueWithDesigner = orders.filter(
      (o) => o.assigned_staff && o.status === 'with_designer' && Boolean(o.is_overdue)
    );

    // Combine uniquely by order ID
    const map = new Map<number, any>();
    [...unassigned, ...pendingRev, ...revisions, ...overdueWithDesigner].forEach((o) => {
      if (!map.has(o.id) && !o.is_deleted) map.set(o.id, o);
    });

    return Array.from(map.values());
  }, [orders]);

  // Handle Quick Modeller Reassign / Assign
  const handleConfirmAssignment = async () => {
    if (!assignModalOrder || !selectedModellerId) {
      setAssignError('Please select a CAD modeller to assign.');
      return;
    }

    setIsAssigning(true);
    setAssignError(null);

    try {
      try { api.ensureAdminToken(); } catch {}
      const res = await api.request<any>(`/orders/${assignModalOrder.id}/reassign/`, {
        method: 'POST',
        body: JSON.stringify({ staff_id: selectedModellerId }),
      });

      const assignedStaffObj = staffWithComputedLoads.find((s) => s.id === selectedModellerId);
      const staffName = assignedStaffObj?.name || 'Modeller';

      // Update local orders list immediately
      setOrders((prev) =>
        prev.map((o) =>
          o.id === assignModalOrder.id
            ? { ...o, assigned_staff: res?.assigned_staff || { id: Number(selectedModellerId), username: staffName }, status: 'with_designer', unassigned_since: null }
            : o
        )
      );

      showToast(`Order #${assignModalOrder.id} successfully assigned to ${staffName}!`);
      setAssignModalOrder(null);
      setSelectedModellerId('');
      // Re-fetch to keep all backend relations fresh
      fetchAllData(true);
    } catch (err: any) {
      setAssignError(err?.message || 'Failed to assign modeller. Please verify capacity or try again.');
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 bg-[#09112B] border border-[#D4AF37] text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-300">
          <CheckCircle2 className="w-5 h-5 text-[#D4AF37]" />
          <span className="text-xs font-semibold">{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-white/60 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Welcome Title Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#E8D7B7] shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-serif text-2xl font-bold text-[#17243B] tracking-tight">
              Studio Command Center
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-mono font-bold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Connected
            </span>
          </div>
          <p className="text-xs text-[#6B7280] mt-0.5 font-light">
            Real-time staff workload, live design pipeline, and order assignment monitoring.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => fetchAllData(true)}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#17243B] text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer disabled:opacity-60"
            title="Refresh all real-time stats"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#C9A227]' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Sync Data'}</span>
          </button>

          <button
            onClick={() => onSelectModule('approvals')}
            className="px-3.5 py-2 rounded-xl bg-[#C9A227]/10 text-[#C9A227] hover:bg-[#C9A227]/20 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-[#C9A227]/20 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Review Approvals ({totalPendingApprovals})</span>
          </button>

          <button
            onClick={() => onSelectModule('custom-requests')}
            className="btn-gold-luxury px-4 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider shadow-md cursor-pointer"
          >
            Manage Quotes ({activeCustomRequestsCount})
          </button>
        </div>
      </div>

      {/* Section 1: KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Stat 1: Total Orders Today */}
        <div
          onClick={() => onSelectModule('orders')}
          className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2 cursor-pointer group min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#17345C] transition-colors truncate">Total Orders Today</span>
            <span className="p-1 rounded-lg bg-[#17345C]/10 text-[#17345C] shrink-0">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B]">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : todayOrdersCount}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-[#1F9D66] font-medium truncate">
            <span>{todayOrdersCount > 0 ? `+${todayOrdersCount} Today` : `0 Today`}</span>
            <span className="text-[#6B7280] font-normal">({totalAllOrdersSum} total)</span>
          </div>
        </div>

        {/* Stat 2: Pending Approvals */}
        <div
          onClick={() => onSelectModule('approvals')}
          className="bg-[#FAF9F5] p-4 rounded-2xl border border-[#C9A227]/30 shadow-sm hover:border-[#C9A227]/60 transition-all space-y-2 cursor-pointer group min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#C9A227] transition-colors truncate">Pending Approvals</span>
            <span className="p-1 rounded-lg bg-[#E8A93B]/10 text-[#E8A93B] shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B]">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : totalPendingApprovals}
          </div>
          <div className="text-[11px] text-[#E8A93B] font-medium truncate">
            {totalPendingApprovals > 0 ? (
              [
                pendingProducts.length > 0 ? `${pendingProducts.length} staff designs` : '',
                pendingQualityReviews.length > 0 ? `${pendingQualityReviews.length} order QC` : '',
                pendingAppsCount > 0 ? `${pendingAppsCount} applications` : '',
                pendingReviewsCount > 0 ? `${pendingReviewsCount} client reviews` : '',
              ].filter(Boolean).join(', ') + ' needs review'
            ) : (
              'All clear'
            )}
          </div>
        </div>

        {/* Stat 3: Active Custom Requests */}
        <div
          onClick={() => onSelectModule('custom-requests')}
          className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2 cursor-pointer group min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#17345C] transition-colors truncate">Active Custom Requests</span>
            <span className="p-1 rounded-lg bg-[#17345C]/10 text-[#17345C] shrink-0">
              <Zap className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B]">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : activeCustomRequestsCount}
          </div>
          <div className="text-[11px] text-[#17345C] font-medium truncate">
            {activeCustomRequestsCount > 0 ? `${activeCustomRequestsCount} active in studio` : 'Up to date'}
          </div>
        </div>

        {/* Stat 4: File Modification Orders */}
        <div
          onClick={() => onSelectModule('file-edits')}
          className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2 cursor-pointer group min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#17345C] transition-colors truncate">File Modification Orders</span>
            <span className="p-1 rounded-lg bg-[#C9A227]/10 text-[#C9A227] shrink-0">
              <Sliders className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B]">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : activeFileEditsCount > 0 ? activeFileEditsCount : totalFileEditsCount}
          </div>
          <div className="text-[11px] text-[#6B7280] font-normal truncate">
            {activeFileEditsCount > 0 ? `${activeFileEditsCount} active in pipeline` : totalFileEditsCount > 0 ? `${totalFileEditsCount} total requests` : 'No file edits'}
          </div>
        </div>

        {/* Stat 5: Total Orders */}
        <div
          onClick={() => onSelectModule('orders')}
          className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2 cursor-pointer group min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#1F9D66] transition-colors truncate">Total Orders</span>
            <span className="p-1 rounded-lg bg-[#1F9D66]/10 text-[#1F9D66] shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B]">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" /> : totalAllOrdersSum}
          </div>
          <div className="text-[11px] text-[#1F9D66] font-medium truncate">
            {totalAllOrdersSum > 0 ? 'Custom, edits & purchases' : 'Excludes deleted orders'}
          </div>
        </div>

        {/* Stat 6: Master Orders (Staff Name -> Order Number) */}
        <div
          onClick={() => onSelectModule('orders')}
          className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2 cursor-pointer group flex flex-col justify-between min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span className="group-hover:text-[#17345C] transition-colors font-medium truncate">Master Orders</span>
            <span className="p-1 rounded-lg bg-[#C9A227]/10 text-[#C9A227] shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="space-y-1.5 flex-1 min-h-[46px]">
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin text-slate-400 my-auto" />
            ) : masterOrdersList.length === 0 ? (
              <div className="text-[11px] text-[#6B7280] italic py-1">
                No staff currently working on orders
              </div>
            ) : (
              <div className="max-h-20 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                {masterOrdersList.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-[11px] gap-2">
                    <span className="text-[#17243B] font-medium truncate" title={item.staffName}>
                      {item.staffName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 font-mono">
                      <span className="text-[#C9A227] font-semibold">→ {item.orderNumber}</span>
                      <span className="text-[9px] px-1 py-0.2 rounded bg-slate-100 text-slate-600 capitalize font-sans">
                        {item.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="text-[10px] text-[#C9A227] font-semibold flex items-center justify-between pt-1 border-t border-[#E8D7B7]/40">
            <span>
              {masterOrdersList.length} {masterOrdersList.length === 1 ? 'order' : 'orders'} in pipeline
            </span>
            <span className="group-hover:underline flex items-center gap-0.5">
              <span>View all</span>
              <ChevronRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Section 2: Live Staff Workload Panel */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E8D7B7] p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
            <div>
              <h2 className="font-serif text-base font-bold text-[#17243B] flex items-center gap-2">
                <span>Live Staff Workload Monitor</span>
                <span className="px-2 py-0.5 rounded-full bg-[#1F9D66]/10 text-[#1F9D66] font-mono text-[10px] uppercase font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1F9D66] animate-ping" />
                  Live
                </span>
              </h2>
              <p className="text-xs text-[#6B7280]">
                Real-time active load per modeller. Click any row to view jobs or adjust max capacity limit.
              </p>
            </div>
            <button
              onClick={() => onSelectModule('staff')}
              className="text-xs font-semibold text-[#17345C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Full Board</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Workload Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8D7B7] text-[11px] font-mono uppercase text-[#6B7280]">
                  <th className="pb-2 font-medium">Modeller</th>
                  <th className="pb-2 font-medium">Max Limit</th>
                  <th className="pb-2 font-medium">Current Load</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D7B7] text-xs">
                {staffWithComputedLoads.map((staff) => {
                  const maxLimit = staff.maxJobLimit || 2;
                  const currentLoad = staff.currentLoad || 0;
                  const isFull = currentLoad >= maxLimit;
                  const loadPercent = Math.min(100, Math.round((currentLoad / maxLimit) * 100));

                  return (
                    <tr
                      key={staff.id}
                      className="hover:bg-[#FAF8F5] transition-colors group cursor-pointer"
                      onClick={() => setSelectedStaffDrawer(staff)}
                    >
                      <td className="py-3 pr-2">
                        <div className="flex items-center gap-2.5">
                          <StaffAvatar
                            src={staff.avatar}
                            alt={staff.name}
                            className="w-8 h-8 rounded-full object-cover border border-[#E8D7B7]"
                          />
                          <div>
                            <div className="font-semibold text-[#17243B] group-hover:text-[#17345C]">
                              {staff.name}
                            </div>
                            <div className="text-[10px] text-[#6B7280]">{staff.role}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 font-mono font-semibold text-[#17243B]">
                        {maxLimit} jobs
                      </td>

                      <td className="py-3 w-40">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] font-mono">
                            <span>
                              {currentLoad} / {maxLimit} slots
                            </span>
                            <span className="font-semibold">{loadPercent}%</span>
                          </div>
                          <div className="h-2 w-full bg-[#E8D7B7] rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-500 rounded-full ${
                                isFull ? 'bg-[#D14343]' : loadPercent > 50 ? 'bg-[#C9A227]' : 'bg-[#17345C]'
                              }`}
                              style={{ width: `${loadPercent}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3">
                        {isFull ? (
                          <span className="px-2.5 py-1 rounded-full bg-[#D14343]/10 text-[#D14343] font-semibold text-[11px] inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#D14343]" />
                            Full Capacity
                          </span>
                        ) : staff.status === 'active' ? (
                          <span className="px-2.5 py-1 rounded-full bg-[#1F9D66]/10 text-[#1F9D66] font-semibold text-[11px] inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#1F9D66] animate-pulse" />
                            Available
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-[#6B7280]/10 text-[#6B7280] font-semibold text-[11px]">
                            Inactive
                          </span>
                        )}
                      </td>

                      <td className="py-3 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStaffDrawer(staff);
                          }}
                          className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#17345C] hover:bg-[#E8D7B7] transition-colors cursor-pointer"
                          title="Quick manage modeller"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 3: Orders Requiring Attention (Auto-Escalated Timer List) */}
        <div className="bg-white rounded-2xl border border-[#E8D7B7] p-5 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
              <h2 className="font-serif text-base font-bold text-[#17243B] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#E8A93B]" />
                <span>Orders Requiring Attention</span>
              </h2>
              <span className="text-[10px] font-mono text-[#6B7280]">
                Escalation Limit: {escalationTimerMinutes} min
              </span>
            </div>

            <div className="mt-3 space-y-3">
              {urgentOrders.length === 0 ? (
                <div className="py-8 text-center text-slate-500 space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                  <p className="text-xs font-semibold text-[#17243B]">All Orders Assigned &amp; On Track</p>
                  <p className="text-[11px] text-slate-400">No overdue orders or unassigned pool items.</p>
                </div>
              ) : (
                urgentOrders.slice(0, 3).map((order) => {
                  const isAssigned = Boolean(order.assigned_staff);
                  const isPendingQC = order.status === 'pending_review';
                  const isRevision = order.status === 'revision_requested';
                  const createdTime = new Date(order.unassigned_since || order.created_at || Date.now()).getTime();
                  const unassignedMinutes = Math.max(1, Math.round((Date.now() - createdTime) / 60000));
                  const isEscalated = !isAssigned ? (unassignedMinutes > escalationTimerMinutes) : Boolean(order.is_overdue);

                  const orderTitle =
                    order.custom_request?.category_name ? `Bespoke ${order.custom_request.category_name}` :
                    (order.custom_request?.description?.match(/(?:Requirement|Category|Design Requirement):\s*([^\n•]+)/i)?.[1]?.trim()
                      ? `Bespoke ${order.custom_request.description.match(/(?:Requirement|Category|Design Requirement):\s*([^\n•]+)/i)[1].trim()}`
                      : null) ||
                    order.product?.title ||
                    order.custom_request?.title ||
                    'Bespoke Custom CAD Design';

                  const clientName =
                    order.client?.first_name
                      ? `${order.client.first_name} ${order.client.last_name || ''}`.trim()
                      : (order.custom_request?.contact_name || order.client?.username || 'Client');

                  const orderCode = `SCS-2026-${String(order.id).padStart(4, '0')}`;

                  return (
                    <div
                      key={order.id}
                      className={`p-3.5 rounded-xl border transition-all ${
                        isEscalated || isRevision
                          ? 'bg-[#D14343]/5 border-l-4 border-l-[#D14343] border-y-[#E8D7B7] border-r-[#E8D7B7]'
                          : isPendingQC
                          ? 'bg-emerald-50/50 border-l-4 border-l-emerald-600 border-y-[#E8D7B7] border-r-[#E8D7B7]'
                          : 'bg-[#E8A93B]/5 border-l-4 border-l-[#E8A93B] border-y-[#E8D7B7] border-r-[#E8D7B7]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] font-bold text-[#17345C]">
                            {orderCode}
                          </span>
                          <h4 className="font-semibold text-xs text-[#17243B] truncate" title={orderTitle}>{orderTitle}</h4>
                          <div className="text-[10px] text-[#6B7280]">Client: {clientName}</div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              isEscalated || isRevision
                                ? 'bg-[#D14343] text-white'
                                : isPendingQC
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#E8A93B]/20 text-[#17243B]'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>{!isAssigned ? formatWaitTime(unassignedMinutes) : isPendingQC ? 'QC Ready' : isRevision ? 'Revision' : 'In Progress'}</span>
                          </span>
                          {(isEscalated || isPendingQC || isRevision) && (
                            <div className={`text-[9px] font-bold mt-1 uppercase flex items-center justify-end gap-1 ${
                              isPendingQC ? 'text-emerald-700' : 'text-[#D14343]'
                            }`}>
                              <ShieldAlert className="w-3 h-3" />
                              {isPendingQC ? 'QC REVIEW NEEDED' : isRevision ? 'REVISION REQUESTED' : 'UNASSIGNED ESCALATED!'}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-[#E8D7B7]/60 flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#17243B]">
                          {formatINR(order.total_price)}
                        </span>
                        {isPendingQC ? (
                          <button
                            onClick={() => onSelectModule('approvals')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors text-[11px] font-medium cursor-pointer shadow-xs flex items-center gap-1"
                          >
                            <span>Review Handover</span>
                          </button>
                        ) : isRevision ? (
                          <button
                            onClick={() => onSelectModule('orders')}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors text-[11px] font-medium cursor-pointer shadow-xs flex items-center gap-1"
                          >
                            <span>Review Revision</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setAssignModalOrder(order);
                              setSelectedModellerId(order.assigned_staff?.id ? String(order.assigned_staff.id) : '');
                              setAssignError(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#17345C] hover:bg-[#12245E] text-white transition-colors text-[11px] font-medium cursor-pointer shadow-xs flex items-center gap-1"
                          >
                            <span>{isAssigned ? 'Reassign Modeller' : 'Assign Modeller Now'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E8D7B7] text-center">
            <button
              onClick={() => onSelectModule('orders')}
              className="text-xs font-semibold text-[#17345C] hover:underline cursor-pointer"
            >
              View All {orders.length} Master Orders →
            </button>
          </div>
        </div>
      </div>


      {/* Staff Drawer Modal */}
      {selectedStaffDrawer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl p-6 overflow-y-auto space-y-6 animate-in slide-in-from-right duration-250">
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
              <h3 className="font-serif text-lg font-bold text-[#17243B]">Modeller Quick Manage</h3>
              <button
                onClick={() => setSelectedStaffDrawer(null)}
                className="p-1 rounded-lg text-[#6B7280] hover:text-[#17243B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <StaffAvatar
                src={selectedStaffDrawer.avatar}
                alt={selectedStaffDrawer.name}
                className="w-14 h-14 rounded-full object-cover border-2 border-[#C9A227]"
              />
              <div>
                <h4 className="font-bold text-base text-[#17243B]">{selectedStaffDrawer.name}</h4>
                <p className="text-xs text-[#6B7280]">{selectedStaffDrawer.role}</p>
                <span className="mt-1 inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  {selectedStaffDrawer.currentLoad} / {selectedStaffDrawer.maxJobLimit} Jobs Active
                </span>
              </div>
            </div>

            {/* Quick Limit Edit */}
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7] space-y-3">
              <label className="text-xs font-semibold text-[#17243B] block">
                Max Concurrent Job Limit
              </label>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    const newLim = Math.max(1, selectedStaffDrawer.maxJobLimit - 1);
                    onUpdateStaffLimit(selectedStaffDrawer.id, newLim);
                    setSelectedStaffDrawer({ ...selectedStaffDrawer, maxJobLimit: newLim });
                  }}
                  className="w-9 h-9 rounded-xl bg-white border border-[#E8D7B7] font-bold text-lg hover:bg-[#E8D7B7] cursor-pointer"
                >
                  -
                </button>
                <span className="font-serif text-xl font-bold text-[#17243B] font-mono">
                  {selectedStaffDrawer.maxJobLimit} jobs
                </span>
                <button
                  onClick={() => {
                    const newLim = selectedStaffDrawer.maxJobLimit + 1;
                    onUpdateStaffLimit(selectedStaffDrawer.id, newLim);
                    setSelectedStaffDrawer({ ...selectedStaffDrawer, maxJobLimit: newLim });
                  }}
                  className="w-9 h-9 rounded-xl bg-white border border-[#E8D7B7] font-bold text-lg hover:bg-[#E8D7B7] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Active assigned jobs */}
            <div className="space-y-3">
              <h4 className="text-xs font-serif font-bold uppercase tracking-wider text-[#17243B]">
                Active Assigned Jobs
              </h4>
              {((selectedStaffDrawer as any).activeJobsList && (selectedStaffDrawer as any).activeJobsList.length > 0) ? (
                (selectedStaffDrawer as any).activeJobsList.map((job: any) => (
                  <div key={job.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex justify-between items-center font-bold">
                      <span className="font-mono text-[#17345C]">ORD-#{job.id}</span>
                      <span className="text-[#C9A227]">{formatINR(job.total_price)}</span>
                    </div>
                    <p className="text-[#17243B] line-clamp-1">{job.custom_request?.description || job.product?.title || 'Custom CAD'}</p>
                    <div className="text-[10px] text-slate-500 flex justify-between pt-1">
                      <span>Status: {job.status}</span>
                      <span>Due: {job.due_at ? new Date(job.due_at).toLocaleDateString() : '72h'}</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                  No active orders currently assigned to this modeller.
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#E8D7B7]">
              <button
                onClick={() => {
                  setSelectedStaffDrawer(null);
                  onSelectModule('staff');
                }}
                className="w-full py-2.5 bg-[#17345C] text-[#FAF8F3] hover:bg-[#12245E] rounded-xl text-xs font-semibold cursor-pointer"
              >
                Open Full Modeller Management →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ASSIGN MODELLER MODAL */}
      {assignModalOrder && (
        <div className="fixed inset-0 z-50 bg-[#0B1330]/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-[#D4AF37]/40 space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#17243B]">Assign CAD Modeller</h3>
                <p className="text-xs text-[#6B7280]">
                  Dispatch this custom design order directly to a specialist modeller.
                </p>
              </div>
              <button
                onClick={() => {
                  setAssignModalOrder(null);
                  setSelectedModellerId('');
                }}
                className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Order Preview Summary */}
            <div className="p-3.5 rounded-2xl bg-[#09112B] text-[#FAF8F3] border border-[#D4AF37]/30 space-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="font-mono text-[#F5E7A3] font-bold">
                  SCS-2026-{String(assignModalOrder.id).padStart(4, '0')}
                </span>
                <span className="font-mono font-bold text-emerald-400">
                  {formatINR(assignModalOrder.total_price)}
                </span>
              </div>
              <div className="font-semibold text-sm line-clamp-1">
                {assignModalOrder.custom_request?.description || assignModalOrder.product?.title || 'Bespoke Custom CAD Design'}
              </div>
              <div className="text-[11px] text-white/60">
                Client: {assignModalOrder.client?.first_name ? `${assignModalOrder.client.first_name} ${assignModalOrder.client.last_name || ''}`.trim() : (assignModalOrder.custom_request?.contact_name || assignModalOrder.client?.username || 'Client')}
              </div>
            </div>

            {assignError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{assignError}</span>
              </div>
            )}

            {/* Modellers Select List */}
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              <label className="block text-xs font-semibold text-[#17243B]">
                Select Available Modeller:
              </label>

              {staffWithComputedLoads.map((staff) => {
                const isSelected = selectedModellerId === staff.id;
                const isFull = (staff.currentLoad || 0) >= (staff.maxJobLimit || 2);

                return (
                  <div
                    key={staff.id}
                    onClick={() => setSelectedModellerId(staff.id)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? 'border-[#C9A227] bg-[#FAF9F5] ring-2 ring-[#C9A227]/30'
                        : isFull
                        ? 'border-slate-200 bg-slate-50/60 opacity-60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <StaffAvatar
                        src={staff.avatar}
                        alt={staff.name}
                        className="w-10 h-10 rounded-full object-cover border border-slate-200"
                      />
                      <div>
                        <div className="font-bold text-xs text-[#17243B] flex items-center gap-1.5">
                          <span>{staff.name}</span>
                          {isFull && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 font-bold">
                              Full
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">{staff.role}</div>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-xs font-mono font-bold text-[#17243B]">
                        {staff.currentLoad || 0} / {staff.maxJobLimit || 2} slots
                      </span>
                      <div className="text-[10px] text-slate-400">
                        {isFull ? 'At Capacity' : 'Available'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setAssignModalOrder(null);
                  setSelectedModellerId('');
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isAssigning || !selectedModellerId}
                onClick={handleConfirmAssignment}
                className="px-5 py-2.5 rounded-xl bg-[#17345C] hover:bg-[#12245E] text-[#FAF8F3] text-xs font-bold shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isAssigning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Assigning...</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-4 h-4 text-[#F5E7A3]" />
                    <span>Confirm & Assign</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
