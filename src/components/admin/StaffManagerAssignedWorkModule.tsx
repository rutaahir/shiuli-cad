import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  ArrowRight,
  Loader2,
  Layers,
  Gem,
  FileCheck,
} from 'lucide-react';
import { api } from '../../services/api';
import { StaffActiveJob } from '../../types';
import { StaffActiveJobWorkspace } from '../staff/StaffActiveJobWorkspace';
import { sanitizeOrderBriefForStaff } from '../../utils/staffSanitizer';

export const StaffManagerAssignedWorkModule: React.FC = () => {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'active' | 'pending_qc' | 'completed'>('active');
  const [selectedJob, setSelectedJob] = useState<StaffActiveJob | null>(null);

  const fetchAssignedOrders = async () => {
    setLoading(true);
    try {
      const res = await api.getMyAssignedOrders();
      setOrders(Array.isArray(res) ? res : []);
    } catch (err) {
      console.warn('Failed to load assigned Staff Manager orders:', err);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignedOrders();
  }, []);

  const mapOrderToStaffJob = (ord: any): StaffActiveJob => {
    const req = ord.custom_request || {};
    const fe = ord.file_edit_request || {};
    const isFileEdit = Boolean(ord.is_file_edit);

    const catName = isFileEdit
      ? `CAD File Modification (${(fe.original_file_format || '3DM').toUpperCase()})`
      : req.category_name || 'Custom Jewellery';

    const title = isFileEdit
      ? fe.original_file_name
        ? `CAD Modification: ${fe.original_file_name}`
        : `CAD File Modification #${ord.id}`
      : req.category_name
      ? `Bespoke ${req.category_name}`
      : `Custom Design #${ord.id}`;

    const referenceImage = isFileEdit
      ? fe.reference_image ||
        ord.preview_image ||
        'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&q=80&w=600'
      : req.catalog_references?.[0]?.image ||
        req.reference_image ||
        req.sketches?.[0]?.image_url ||
        req.sketches?.[0]?.image ||
        ord.preview_image ||
        'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&q=80&w=600';

    const rawDesc = isFileEdit ? fe.description : req.description;
    const metalPref = isFileEdit
      ? fe.modification_type_labels?.join(', ') || 'CAD Modification'
      : req.metal_alloy_name || 'As per brief';

    const dueMs = ord.due_at ? new Date(ord.due_at).getTime() - Date.now() : 0;
    const hoursLeft = Math.max(0, Math.round(dueMs / 3600000));

    return {
      id: String(ord.id),
      rawId: ord.id,
      orderNumber: `SCS-${new Date(ord.created_at || Date.now()).getFullYear()}-${String(ord.id).padStart(4, '0')}`,
      title,
      category: catName,
      clientName: 'Studio Client',
      payoutPrice: 0,
      deadline: ord.due_at
        ? dueMs <= 0
          ? 'OVERDUE'
          : `${hoursLeft}h remaining`
        : `${ord.deadline_hours || 48}h`,
      deadlineHours: ord.deadline_hours || 48,
      dueAt: ord.due_at,
      assignedAt: ord.assigned_at,
      acceptedAt: ord.assigned_at ? new Date(ord.assigned_at).toLocaleDateString() : 'Assigned',
      referenceImage,
      description: sanitizeOrderBriefForStaff(rawDesc) || 'Complete CAD model as per studio specifications.',
      metalPreference: metalPref,
      currentMilestone:
        ord.status === 'pending_review'
          ? 'Refining'
          : ord.status === 'completed' || ord.status === 'preview_ready'
          ? 'Ready for Delivery'
          : 'Modeling',
      progress:
        ord.status === 'completed' || ord.status === 'preview_ready'
          ? 100
          : ord.status === 'pending_review'
          ? 85
          : 40,
      status: ord.status,
      currentVersion: ord.current_version || 1,
      rawOrder: ord,
      customRequest: req,
      fileEditRequest: fe,
      isFileEdit,
      revisionRequests: ord.revision_requests || [],
      deliverables: ord.deliverables || [],
      specsSummary: {
        diamondCount: Array.isArray(req.gemstones) ? req.gemstones.length : 0,
        weightEst: req.target_weight_grams
          ? `${req.target_weight_grams} gm`
          : fe.target_weight_grams
          ? `${fe.target_weight_grams} gm`
          : 'As per brief',
      },
    } as StaffActiveJob;
  };

  if (selectedJob) {
    return (
      <StaffActiveJobWorkspace
        job={selectedJob}
        onBack={() => {
          setSelectedJob(null);
          fetchAssignedOrders();
        }}
        onCompleteJob={() => {
          setSelectedJob(null);
          fetchAssignedOrders();
        }}
      />
    );
  }

  const activeOrders = orders.filter((o) =>
    ['with_designer', 'in_design', 'revision_requested'].includes(o.status)
  );
  const pendingQcOrders = orders.filter((o) => o.status === 'pending_review');
  const completedOrders = orders.filter((o) =>
    ['preview_ready', 'pending_final_payment', 'completed'].includes(o.status)
  );

  const displayed =
    activeTab === 'active'
      ? activeOrders
      : activeTab === 'pending_qc'
      ? pendingQcOrders
      : completedOrders;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#E8D7B7] p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#17345C] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
              Direct Studio Assignment
            </span>
            <span className="text-xs text-[#6B7280] font-mono">• Salaried CAD Workbench</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#17243B] tracking-tight mt-1">
            My Assigned Work &amp; Worksheet
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Orders assigned directly by Studio Admin. Upload CAD files &amp; renders, submit for Admin QC, and track completed work.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchAssignedOrders}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7] text-xs font-semibold text-[#17243B] hover:bg-[#E8D7B7] flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        {[
          { key: 'active', label: `Active & Revisions (${activeOrders.length})` },
          { key: 'pending_qc', label: `Submitted for Admin QC (${pendingQcOrders.length})` },
          { key: 'completed', label: `Completed Worksheet (${completedOrders.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key as any)}
            className={`px-4 py-2 rounded-xl font-medium transition-all cursor-pointer ${
              activeTab === t.key
                ? 'bg-[#09112B] text-[#F5E7A3] font-bold shadow-md'
                : 'bg-white border border-[#E8D7B7] text-[#6B7280] hover:bg-[#FAF8F5]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#E8D7B7] py-16 text-center flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-[#C9A227] animate-spin" />
          <span className="text-xs font-mono text-[#6B7280]">Loading your assigned studio orders...</span>
        </div>
      ) : displayed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8D7B7] py-16 text-center space-y-2 text-xs text-[#6B7280]">
          <Briefcase className="w-9 h-9 text-[#D9B66F] mx-auto opacity-80" />
          <p className="font-semibold text-sm text-[#17243B]">No orders in this section</p>
          <p>Orders directly assigned to you by Admin will appear here automatically.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayed.map((ord) => {
            const job = mapOrderToStaffJob(ord);
            const isRevision = ord.status === 'revision_requested';
            const isPendingQc = ord.status === 'pending_review';
            const isDone = ['preview_ready', 'pending_final_payment', 'completed'].includes(ord.status);

            return (
              <div
                key={ord.id}
                className="bg-white rounded-2xl border border-[#E8D7B7] overflow-hidden shadow-sm hover:shadow-md hover:border-[#C9A227]/60 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] bg-[#FAF8F5] overflow-hidden">
                    <img
                      src={job.referenceImage}
                      alt={job.title}
                      className="w-full h-full object-contain"
                    />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#17345C]/85 text-[10px] font-mono text-white uppercase border border-[#C9A227]/40">
                      ORD-{ord.id} • v{ord.current_version || 1}
                    </div>
                    <div className="absolute top-3 right-3">
                      {isRevision ? (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px] uppercase flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Changes Requested
                        </span>
                      ) : isPendingQc ? (
                        <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-900 border border-sky-300 font-bold text-[10px] uppercase flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Pending QC
                        </span>
                      ) : isDone ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold text-[10px] uppercase flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> QC Approved
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-[#F5E7A3] text-[#17243B] border border-[#D4AF37] font-bold text-[10px] uppercase">
                          In Progress
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div>
                      <div className="text-[10px] font-mono text-[#B88732] uppercase font-bold">{job.category}</div>
                      <h3 className="font-serif font-bold text-base text-[#17243B] line-clamp-1">{job.title}</h3>
                    </div>

                    <p className="text-xs text-[#6B7280] line-clamp-2">{job.description}</p>

                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-[#FAF8F5] p-2.5 rounded-xl border border-[#E8D7B7]/70">
                      <div className="flex items-center gap-1 text-[#17243B] truncate">
                        <Layers className="w-3.5 h-3.5 text-[#C9A227] shrink-0" />
                        <span className="truncate">{job.metalPreference}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[#17243B] justify-end">
                        <Gem className="w-3.5 h-3.5 text-[#C9A227] shrink-0" />
                        <span>{job.specsSummary?.weightEst || 'As per brief'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[#6B7280] flex items-center gap-1">
                    <FileCheck className="w-3.5 h-3.5 text-[#C9A227]" />
                    {(ord.deliverables || []).length} file(s)
                  </span>

                  <button
                    type="button"
                    onClick={() => setSelectedJob(job)}
                    className="px-4 py-2 rounded-xl bg-[#17345C] hover:bg-[#0B1330] text-[#F5E7A3] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>{isDone ? 'View Submission' : isPendingQc ? 'View / Update Files' : 'Open Workbench'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
