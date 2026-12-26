import React, { useState, useEffect } from 'react';
import { DesignApproval } from '../../types';
import { getLiveUsdToInrRate } from '../../utils/currencyHelper';
import {
  CheckCircle2,
  XCircle,
  Eye,
  Maximize2,
  ArrowRight,
  ArrowLeft,
  X,
  Sparkles,
  Zap,
  Check,
  Clock,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Download,
  FileCode,
  Package,
  Video,
  Play,
  Film,
  MessageSquare,
  MessageCircle,
  Volume2,
  Image as ImageIcon,
  RefreshCw,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import { appStore } from '../../services/store';
import { useAuth } from '../../context/AuthContext';
import { StaffAvatar } from '../common/StaffAvatar';
import { AdminDesignerApplicationsSection } from './AdminDesignerApplicationsSection';

const formatApprovalPrice = (val: number | string | null | undefined): string => {
  if (val == null || val === '') return '0.00';
  const num = typeof val === 'number' ? val : parseFloat(String(val));
  if (isNaN(num) || num <= 0) return '0.00';
  const usd = num > 500 ? num / getLiveUsdToInrRate() : num;
  return usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const AdminApprovalsModule: React.FC = () => {
  const { user } = useAuth();
  const isStaffManager = Boolean(user?.role === 'staff_manager' && !user?.is_superuser);
  const [approvals, setApprovals] = useState<DesignApproval[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeFilter, setActiveFilter] = useState<'pending' | 'revision' | 'approved' | 'rejected' | 'all'>('pending');
  const [rejectingItem, setRejectingItem] = useState<DesignApproval | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [inspectingItem, setInspectingItem] = useState<DesignApproval | null>(null);

  // Rapid Reviewer Mode state
  const [rapidReviewIndex, setRapidReviewIndex] = useState<number | null>(null);
  const [downloadingDelId, setDownloadingDelId] = useState<number | null>(null);
  const [modalTab, setModalTab] = useState<'render' | 'video'>('render');
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [activeRenderUrl, setActiveRenderUrl] = useState<string | null>(null);

  // Category switch: CAD Designs vs CAD Designer Applications vs Client Reviews
  const [approvalCategory, setApprovalCategory] = useState<'designs' | 'applications' | 'reviews'>('designs');
  const [pendingAppsCount, setPendingAppsCount] = useState<number>(0);
  const [reviewsList, setReviewsList] = useState<any[]>([]);
  const [loadingReviews, setLoadingReviews] = useState<boolean>(false);

  // WhatsApp selective share modal state
  const [isWaShareOpen, setIsWaShareOpen] = useState<boolean>(false);
  const [waSelectedIds, setWaSelectedIds] = useState<number[]>([]);
  const [waPhoneInput, setWaPhoneInput] = useState<string>('');
  const [waSharing, setWaSharing] = useState<boolean>(false);
  const [waShareError, setWaShareError] = useState<string | null>(null);

  const fetchReviews = async () => {
    setLoadingReviews(true);
    try {
      await api.ensureAdminToken();
      const data = await api.getTestimonials();
      setReviewsList(Array.isArray(data) ? data : []);
    } catch {
      setReviewsList([]);
    } finally {
      setLoadingReviews(false);
    }
  };

  useEffect(() => {
    if (!isStaffManager) {
      api.getDesignerApplications('pending').then((apps) => {
        setPendingAppsCount(apps.length);
      }).catch(() => {});
    }
    fetchReviews();
  }, [approvalCategory, isStaffManager]);

  useEffect(() => {
    if (inspectingItem) {
      const orderId = (inspectingItem as any).rawId;
      const videoDel = (inspectingItem as any).deliverables?.find(
        (d: any) => d.file_type === 'video' || d.filename?.toLowerCase().endsWith('.mp4')
      );
      if (videoDel && orderId) {
        const token = localStorage.getItem('shiuli_access_token');
        const vUrl = `/api/orders/${orderId}/deliverables/${videoDel.id}/download/${token ? `?token=${encodeURIComponent(token)}` : ''}`;
        setActiveVideoUrl(vUrl);
      } else {
        setActiveVideoUrl(null);
      }
      setModalTab('render');
      setActiveRenderUrl(inspectingItem.thumbnail || null);
      setIsWaShareOpen(false);
      setWaShareError(null);
    } else {
      setActiveVideoUrl(null);
      setActiveRenderUrl(null);
      setModalTab('render');
      setIsWaShareOpen(false);
      setWaShareError(null);
    }
  }, [inspectingItem]);

  const handleDownloadDeliverable = async (e: React.MouseEvent, del: any, orderId: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (!del?.id || !orderId) return;

    setDownloadingDelId(del.id);
    try {
      const token = localStorage.getItem('shiuli_access_token');
      const downloadUrl = `/api/orders/${orderId}/deliverables/${del.id}/download/${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      
      const res = await fetch(downloadUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error(`Download failed with HTTP ${res.status}`);
      }

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = del.filename || `${del.file_type}_deliverable`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      alert(err?.message || 'Failed to download CAD deliverable file.');
    } finally {
      setDownloadingDelId(null);
    }
  };

  const fetchApprovalsQueue = async () => {
    setLoading(true);
    try {
      const items: DesignApproval[] = [];

      // 1. Fetch pending/completed custom orders needing review
      try {
        const ordersRes = await api.request<any>('/orders/');
        const orderList = Array.isArray(ordersRes) ? ordersRes : ordersRes?.results || [];
        
        orderList.forEach((ord: any) => {
          const isPendingReview = ord.status === 'pending_review';
          const isApproved = ord.status === 'preview_ready' || ord.status === 'completed' || ord.quality_approved;
          const isRejected = ord.status === 'with_designer' && ord.admin_review_notes;
          const isRevision = ord.status === 'revision_requested';

          if (isPendingReview || isApproved || isRejected || isRevision) {
            const req = ord.custom_request || {};
            const fe = ord.file_edit_request || {};
            const staff = ord.assigned_staff || {};
            const orderCat = ord.is_file_edit
              ? 'CAD File Modification'
              : (req.category_name || (req.description?.match(/(?:Requirement|Category|Design Requirement):\s*([^\n•]+)/i)?.[1]?.trim()) || 'Bespoke Order');

            const orderMetal = ord.is_file_edit
              ? (fe.target_weight_grams ? `${fe.target_weight_grams}g` : 'Original')
              : (req.metal_alloy_name ||
                 req.description?.match(/(?:Full Metal Specification|Full Metal Alloy|Alloy):\s*([^\n•]+)/i)?.[1]?.trim() ||
                 req.description?.match(/Material:\s*([^\n•]+)/i)?.[1]?.trim() ||
                 'Custom Alloy');

            const orderStones = ord.is_file_edit
              ? (fe.target_stone_size || 'Original')
              : (req.gemstones?.length ? `${req.gemstones.length} Pcs` : (req.is_metal_only ? 'Metal Only' : 'As per brief'));

            const rawPrice = parseFloat(ord.total_price || '0');
            const sortedRenders = [...(ord.deliverables || [])]
              .filter((d: any) => d.file_type === 'render')
              .sort((a: any, b: any) =>
                (b.version || 1) - (a.version || 1) ||
                new Date(b.uploaded_at || 0).getTime() - new Date(a.uploaded_at || 0).getTime() ||
                (Number(b.id) || 0) - (Number(a.id) || 0)
              );
            const latestRenderUrl = sortedRenders[0]?.file_url || sortedRenders[0]?.file || '';

            items.push({
              id: `ORD-${ord.id}`,
              title: ord.is_file_edit
                ? `CAD Edit: ${fe.original_file_name || `Model .${fe.original_file_format || '3dm'}`} (Order #${ord.id})`
                : `Bespoke ${orderCat} (Order #${ord.id})`,
              designerName: staff.first_name ? `${staff.first_name} ${staff.last_name || ''}`.trim() : (staff.username || 'CAD Modeller'),
              designerAvatar: staff.profile_photo || (staff as any).avatar || '',
              category: orderCat,
              uploadedDate: ord.assigned_at ? new Date(ord.assigned_at).toISOString().split('T')[0] : 'Recently',
              thumbnail: latestRenderUrl || ord.preview_image || req.sketches?.[0]?.image_url || req.sketches?.[0]?.image || 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&q=80&w=600',
              status: isRevision ? 'revision' : isPendingReview ? 'pending' : isApproved ? 'approved' : 'rejected',
              fileFormats: ['3DM', 'STL', 'Render'],
              suggestedPrice: rawPrice > 0 ? (rawPrice > 500 ? rawPrice / getLiveUsdToInrRate() : rawPrice) : 250,
              specs: {
                metalWeight18k: orderMetal,
                diamondCount: orderStones,
                dimensions: ord.is_file_edit ? (fe.original_file_format ? `.${fe.original_file_format.toUpperCase()} Mesh` : 'Watertight Mesh') : 'Watertight SOW',
              },
              // Metadata for API execution
              rawId: ord.id,
              isCustomOrder: true,
              isFileEdit: Boolean(ord.is_file_edit),
              fileEditRequest: fe,
              deliverables: ord.deliverables || [],
              currentVersion: ord.current_version || 1,
              revisionRequests: ord.revision_requests || [],
              isRevisionRequested: isRevision,
              clientPhone: ord.client?.phone_number || req.contact_phone || fe.contact_phone || '',
              clientName: ord.client?.first_name ? `${ord.client.first_name} ${ord.client.last_name || ''}`.trim() : (req.contact_name || fe.contact_name || 'Client'),
              customerApproved: Boolean(ord.customer_approved || ord.milestones?.some((m: any) => m.stage?.includes('Approved by Client'))),
            } as any);
          }
        });
      } catch (e) {
        console.warn('Could not fetch custom orders for approvals:', e);
      }

      // 2. Fetch catalog products needing review (including explicit /pending/ endpoint)
      try {
        let pendingRes: any = [];
        try {
          pendingRes = await api.request<any>('/catalog/products/pending/?page_size=500');
        } catch {}
        const pendingList = Array.isArray(pendingRes) ? pendingRes : pendingRes?.results || [];

        const prodRes = await api.getProducts({ page_size: '500' });
        const prodList = Array.isArray(prodRes) ? prodRes : prodRes?.results || [];

        // Combine unique products
        const allCatalogProds = [...pendingList];
        prodList.forEach((p: any) => {
          if (!allCatalogProds.some((ex: any) => (ex.slug && ex.slug === p.slug) || ex.id === p.id)) {
            allCatalogProds.push(p);
          }
        });

        allCatalogProds.forEach((p: any) => {
          const isStaffDesign = p.status === 'pending' || p.uploaded_by?.role === 'staff' || p.status === 'rejected';
          if (isStaffDesign) {
              const designerName = p.uploaded_by_name || (p.uploaded_by?.first_name ? `${p.uploaded_by.first_name} ${p.uploaded_by.last_name || ''}`.trim() : (p.uploaded_by?.username || 'Staff Designer'));
              const localStaff = appStore.getStaffList().find((s) => s.id === (p.uploaded_by?.id || p.uploaded_by)?.toString() || s.name.toLowerCase() === designerName.toLowerCase());
              items.push({
                id: p.slug || `PROD-${p.id}`,
                title: p.title,
                designerName: designerName,
                designerAvatar: p.uploaded_by_avatar || p.uploaded_by?.profile_photo || localStaff?.avatar || '',
              category: p.category_name || p.category?.name || 'Catalog Design',
              uploadedDate: p.created_at ? new Date(p.created_at).toISOString().split('T')[0] : 'Recently',
              thumbnail: p.primary_image || p.images?.[0]?.image || 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&q=80&w=600',
              status: p.status === 'approved' ? 'approved' : p.status === 'rejected' ? 'rejected' : 'pending',
              fileFormats: ['3DM', 'STL', 'Render'],
              suggestedPrice: parseFloat(p.price || '0'),
              specs: {
                metalWeight18k: p.metal_weight_grams ? `${p.metal_weight_grams}g` : '14.5g',
                diamondCount: p.stone_count ? `${p.stone_count} Pcs` : '36 Pcs',
                dimensions: 'Standard',
              },
              rawSlug: p.slug,
              isCatalogProduct: true,
              uploadedByRole: p.uploaded_by?.role,
            } as any);
          }
        });
      } catch (e) {
        console.warn('Could not fetch catalog products for approvals:', e);
      }

      setApprovals(items);
    } catch (err) {
      console.error('Failed to load approvals queue:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovalsQueue();
  }, []);

  const pendingList = approvals.filter((a) => a.status === 'pending');
  const filteredList =
    activeFilter === 'all'
      ? approvals
      : approvals.filter((a) => a.status === activeFilter);

  const handleApprove = async (item: DesignApproval | any) => {
    setProcessingId(item.id);
    try {
      if (item.isCustomOrder && item.rawId) {
        // Approve Custom Order Handover -> Transition to preview_ready
        await api.adminReviewOrder(item.rawId, 'approve');
      } else if (item.rawSlug) {
        // Approve Store Catalog Design -> Transition to approved
        await api.approveProduct(item.rawSlug);
      }

      setApprovals((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'approved' } : i))
      );
      await fetchApprovalsQueue();
    } catch (err: any) {
      alert(err?.message || 'Failed to approve submission.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectingItem) return;
    const item: any = rejectingItem;
    setProcessingId(item.id);

    try {
      if (item.isCustomOrder && item.rawId) {
        await api.adminReviewOrder(item.rawId, 'reject', rejectionReason || 'Revisions requested by Admin QC');
      } else if (item.rawSlug) {
        await api.rejectProduct(item.rawSlug, rejectionReason || 'Revisions requested by Admin QC');
      }

      setApprovals((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? { ...i, status: 'rejected', rejectionReason: rejectionReason || 'Quality standards not met' }
            : i
        )
      );
      setRejectingItem(null);
      setRejectionReason('');
      await fetchApprovalsQueue();
    } catch (err: any) {
      alert(err?.message || 'Failed to reject submission.');
    } finally {
      setProcessingId(null);
    }
  };

  // Keyboard navigation for Rapid Reviewer Mode
  useEffect(() => {
    if (rapidReviewIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (pendingList.length === 0) {
        setRapidReviewIndex(null);
        return;
      }
      const currentItem = pendingList[rapidReviewIndex];
      if (!currentItem) return;

      if (e.key === 'ArrowRight') {
        handleApprove(currentItem);
        if (rapidReviewIndex >= pendingList.length - 1) {
          setRapidReviewIndex(Math.max(0, pendingList.length - 2));
        }
      } else if (e.key === 'ArrowLeft') {
        setRejectingItem(currentItem);
      } else if (e.key === 'Escape') {
        setRapidReviewIndex(null);
        setInspectingItem(null);
      }
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && inspectingItem) {
        setInspectingItem(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [rapidReviewIndex, pendingList, inspectingItem]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#E8D7B7] shadow-sm">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#17243B] tracking-tight">
            Staff Design Approvals Queue
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Review modellers' custom order handovers &amp; ready CAD catalog submissions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {pendingList.length > 0 && (
            <button
              onClick={() => setRapidReviewIndex(0)}
              className="btn-gold-luxury px-4 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider flex items-center gap-2 shadow-lg animate-pulse"
            >
              <Zap className="w-4 h-4 text-[#17345C]" />
              <span>Launch Rapid Review Mode ({pendingList.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs: CAD Designs QC vs CAD Designer Applications */}
      <div className="flex items-center gap-4 border-b border-[#E8D7B7] pb-1">
        <button
          onClick={() => setApprovalCategory('designs')}
          className={`pb-3 px-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            approvalCategory === 'designs'
              ? 'border-[#C9A227] text-[#17345C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileCode className="w-4 h-4 text-[#C9A227]" />
          <span>CAD Designs &amp; Deliverables</span>
          {pendingList.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-amber-100 text-amber-900 border border-amber-300">
              {pendingList.length}
            </span>
          )}
        </button>

        {!isStaffManager && (
        <button
          onClick={() => setApprovalCategory('applications')}
          className={`pb-3 px-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            approvalCategory === 'applications'
              ? 'border-[#C9A227] text-[#17345C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-[#C9A227]" />
          <span>CAD Designer Applications</span>
          {pendingAppsCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-[#D4AF37] text-[#0B1330] font-bold animate-pulse">
              {pendingAppsCount} pending
            </span>
          )}
        </button>
        )}

        <button
          onClick={() => setApprovalCategory('reviews')}
          className={`pb-3 px-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            approvalCategory === 'reviews'
              ? 'border-[#C9A227] text-[#17345C]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <MessageSquare className="w-4 h-4 text-[#C9A227]" />
          <span>Client Reviews</span>
          {reviewsList.filter((r) => !r.is_approved).length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-amber-100 text-amber-900 border border-amber-300 font-bold">
              {reviewsList.filter((r) => !r.is_approved).length} pending
            </span>
          )}
        </button>
      </div>

      {approvalCategory === 'applications' ? (
        <AdminDesignerApplicationsSection />
      ) : approvalCategory === 'reviews' ? (
        <div className="bg-white rounded-2xl border border-[#E8D7B7] p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#17243B]">
                Customer Testimonials &amp; Reviews
              </h2>
              <p className="text-xs text-[#6B7280]">
                Cross-check submitted client reviews and click the tickmark to display them on the Home dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchReviews}
              className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7] text-xs font-semibold text-[#17345C] hover:bg-white cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingReviews ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {loadingReviews ? (
            <div className="py-12 flex items-center justify-center text-xs text-[#6B7280] gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#B88732]" />
              <span>Loading client reviews...</span>
            </div>
          ) : reviewsList.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#6B7280]">
              No customer reviews submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {reviewsList.map((rev) => (
                <div
                  key={rev.id}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    rev.is_approved ? 'bg-emerald-50/40 border-emerald-200' : 'bg-[#FAF8F5] border-[#E8D7B7]'
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif font-bold text-sm text-[#17243B]">{rev.name}</span>
                      {rev.role_or_company && (
                        <span className="text-xs text-[#6B7280]">({rev.role_or_company})</span>
                      )}
                      {rev.project_type && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-[#E8D7B7] text-[10px] font-mono text-[#B88732]">
                          {rev.project_type}
                        </span>
                      )}
                      <span className="text-amber-500 font-bold text-xs">
                        {'★'.repeat(Math.max(1, Math.min(5, Number(rev.rating) || 5)))}
                      </span>
                    </div>
                    <p className="text-xs text-[#17243B] italic leading-relaxed">“{rev.quote}”</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const updated = await api.toggleTestimonialApprove(rev.id);
                          setReviewsList((prev) => prev.map((x) => (x.id === rev.id ? updated : x)));
                        } catch (err: any) {
                          alert(err?.message || 'Failed to update review visibility');
                        }
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                        rev.is_approved
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                          : 'bg-white border border-[#E8D7B7] text-[#17345C] hover:border-emerald-400 hover:bg-emerald-50'
                      }`}
                      title={rev.is_approved ? 'Visible on Home — Click to hide' : 'Approve & show on Home dashboard'}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{rev.is_approved ? '✓ Shown on Home' : 'Approve & Show'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete review by ${rev.name}?`)) return;
                        try {
                          await api.deleteTestimonial(rev.id);
                          setReviewsList((prev) => prev.filter((x) => x.id !== rev.id));
                        } catch (err: any) {
                          alert(err?.message || 'Failed to delete review');
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                      title="Delete Review"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter Tabs */}
          <div className="flex items-center gap-2 border-b border-[#E8D7B7] pb-3 text-xs font-semibold overflow-x-auto">
            {(['pending', 'revision', 'approved', 'rejected', 'all'] as const).map((tab) => {
          const count =
            tab === 'pending'
              ? approvals.filter((a) => a.status === 'pending').length
              : tab === 'revision'
              ? approvals.filter((a) => (a as any).status === 'revision').length
              : tab === 'approved'
              ? approvals.filter((a) => a.status === 'approved').length
              : tab === 'rejected'
              ? approvals.filter((a) => a.status === 'rejected').length
              : approvals.length;

          const label =
            tab === 'pending'
              ? 'Pending QC'
              : tab === 'revision'
              ? 'Changes Requested'
              : tab === 'approved'
              ? 'Approved'
              : tab === 'rejected'
              ? 'Rejected'
              : 'All Submissions';

          return (
            <button
              key={tab}
              onClick={() => setActiveFilter(tab)}
              className={`px-4 py-2 rounded-xl transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeFilter === tab
                  ? 'bg-[#17345C] text-white shadow-sm font-bold'
                  : 'bg-white text-[#6B7280] hover:text-[#17243B] border border-[#E8D7B7]'
              }`}
            >
              <span>{label}</span>
              {count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full font-mono font-bold text-[10px] ${
                  activeFilter === tab
                    ? 'bg-[#C9A227] text-[#17345C]'
                    : tab === 'revision'
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-slate-100 text-slate-700'
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Grid of Approval Cards */}
      {loading ? (
        <div className="w-full py-16 bg-white rounded-2xl border border-[#E8D7B7] flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-[#C9A227] animate-spin" />
          <span className="text-xs font-mono text-[#6B7280]">Loading approvals queue from Django database...</span>
        </div>
      ) : filteredList.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-white border border-[#E8D7B7] space-y-3">
          <ShieldCheck className="w-10 h-10 text-[#C9A227] mx-auto opacity-50" />
          <h3 className="font-serif text-lg font-bold text-[#17243B]">No Items in {activeFilter} Queue</h3>
          <p className="text-xs text-[#6B7280]">Submitted CAD deliverables and catalog designs awaiting QC approval will appear here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredList.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-[#E8D7B7] overflow-hidden shadow-sm hover:shadow-md hover:border-[#C9A227]/50 transition-all flex flex-col justify-between"
            >
              <div>
                <div 
                  onClick={() => setInspectingItem(item)}
                  className="relative aspect-[16/10] bg-[#FAF8F5] overflow-hidden group cursor-pointer"
                  title="Click to Enlarge and Inspect 3D Render"
                >
                  <img
                    src={item.thumbnail}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Hover Overlay */}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1.5 backdrop-blur-[2px]">
                    <Maximize2 className="w-4 h-4 text-[#F5E7A3]" />
                    <span>Click to Inspect 3D Render</span>
                  </div>

                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#17345C]/80 backdrop-blur text-[10px] font-mono text-white uppercase border border-[#C9A227]/40 pointer-events-none">
                    {item.category}
                  </div>

                  <div className="absolute top-3 right-3 pointer-events-none flex flex-col items-end gap-1">
                    {(item as any).currentVersion && (item as any).currentVersion > 1 && (
                      <span className="px-2 py-0.5 rounded bg-black/80 backdrop-blur text-[#F5E7A3] font-mono font-bold text-[10px] border border-[#D4AF37]/50 shadow-md">
                        Deliverable v{(item as any).currentVersion}
                      </span>
                    )}
                    {item.status === 'pending' && (
                      <span className="px-2.5 py-1 rounded-full bg-[#E8A93B] text-[#17345C] font-bold text-[10px] uppercase shadow-md flex items-center gap-1">
                        <Clock className="w-3 h-3" /> QC Review
                      </span>
                    )}
                    {(item as any).status === 'revision' && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-600 text-white font-bold text-[10px] uppercase shadow-md flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Changes Requested
                      </span>
                    )}
                    {item.status === 'approved' && (
                      <span className="px-2.5 py-1 rounded-full bg-[#1F9D66] text-white font-bold text-[10px] uppercase shadow-md flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Approved
                      </span>
                    )}
                    {(item as any).customerApproved && (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-white font-bold text-[10px] uppercase shadow-md flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Approved by Customer
                      </span>
                    )}
                    {item.status === 'rejected' && (
                      <span className="px-2.5 py-1 rounded-full bg-[#D14343] text-white font-bold text-[10px] uppercase shadow-md flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Revision
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <StaffAvatar
                        src={item.designerAvatar}
                        alt={item.designerName}
                        className="w-6 h-6 rounded-full object-cover border border-[#E8D7B7]"
                      />
                      <span className="text-xs font-semibold text-[#17243B]">
                        {item.designerName}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#6B7280] font-mono">{item.uploadedDate}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-base font-bold text-[#17243B] leading-snug">
                      {item.title}
                    </h3>
                    {(item as any).currentVersion && (item as any).currentVersion > 1 && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 text-[10px] font-mono font-bold shrink-0">
                        v{(item as any).currentVersion}
                      </span>
                    )}
                  </div>

                  {(item as any).revisionRequests && (item as any).revisionRequests.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-amber-900">
                        <span className="flex items-center gap-1">
                          <MessageSquare className="w-3 h-3 text-amber-700" />
                          Client Revision Feedback ({(item as any).revisionRequests.length})
                        </span>
                        <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                          {((item as any).revisionRequests[0] || {}).status || 'Requested'}
                        </span>
                      </div>
                      <p className="text-amber-950 text-[11px] italic line-clamp-2">
                        "{((item as any).revisionRequests[0] || {}).comment}"
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-[#6B7280] bg-[#FAF8F5] p-2.5 rounded-xl">
                    <div>Spec: {item.specs.metalWeight18k}</div>
                    <div>Stone: {item.specs.diamondCount}</div>
                  </div>

                  {(item as any).deliverables && (item as any).deliverables.length > 0 ? (
                    <div className="space-y-1.5 pt-1 border-t border-[#E8D7B7]">
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7280]">
                        <span className="font-bold flex items-center gap-1 text-[#17345C]">
                          <FileCode className="w-3 h-3 text-[#C9A227]" /> Attached CAD Deliverables:
                        </span>
                        {!isStaffManager && (
                        <span className="font-bold text-xs text-[#17243B]">
                          Value: ${formatApprovalPrice(item.suggestedPrice)}
                        </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(item as any).deliverables.map((del: any) => (
                          <button
                            type="button"
                            key={del.id}
                            disabled={downloadingDelId === del.id}
                            onClick={(e) => handleDownloadDeliverable(e, del, item.rawId)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#17345C] text-[#F5E7A3] text-[10px] font-mono hover:bg-[#1A2E60] transition-colors border border-[#C9A227]/30 shadow-sm cursor-pointer disabled:opacity-50"
                            title={`Download & inspect ${del.filename}`}
                          >
                            {downloadingDelId === del.id ? (
                              <Loader2 className="w-3 h-3 animate-spin text-[#D4AF37]" />
                            ) : del.file_type === 'video' || del.filename?.toLowerCase().endsWith('.mp4') ? (
                              <Play className="w-3 h-3 text-[#D4AF37]" />
                            ) : (
                              <Download className="w-3 h-3 text-[#D4AF37]" />
                            )}
                            <span className="font-bold uppercase">{del.file_type}</span>
                            <span className="text-white/80 truncate max-w-[100px]">{del.filename}</span>
                            {del.file_size && <span className="text-amber-300/90 text-[9px]">({del.file_size})</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 font-mono text-[10px]">
                      {item.fileFormats.map((f) => (
                        <span
                          key={f}
                          className="px-2 py-0.5 rounded bg-[#17345C]/5 text-[#17345C] font-bold border border-[#17345C]/10"
                        >
                          {f}
                        </span>
                      ))}
                      {!isStaffManager && (
                      <span className="ml-auto font-bold text-xs text-[#17243B]">
                        Value: ${formatApprovalPrice(item.suggestedPrice)}
                      </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Actions */}
              {item.status === 'pending' ? (
                <div className="p-4 border-t border-[#E8D7B7] bg-[#FAF8F5] flex items-center justify-between gap-2">
                  <button
                    onClick={() => setInspectingItem(item)}
                    className="p-2 rounded-xl bg-white border border-[#E8D7B7] text-[#17243B] hover:bg-slate-100 hover:border-[#17345C]/40 cursor-pointer shadow-sm transition-all"
                    title="Enlarge & Inspect 3D Render"
                  >
                    <Maximize2 className="w-4 h-4 text-[#17345C]" />
                  </button>
                  <button
                    disabled={processingId === item.id}
                    onClick={() => setRejectingItem(item)}
                    className="flex-1 py-2 rounded-xl bg-white border border-[#D14343]/30 text-[#D14343] hover:bg-[#D14343]/10 font-semibold text-xs transition-colors flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Revision</span>
                  </button>
                  <button
                    disabled={processingId === item.id}
                    onClick={() => handleApprove(item)}
                    className="flex-1 py-2 rounded-xl bg-[#1F9D66] text-white font-semibold text-xs hover:bg-[#198354] transition-colors flex items-center justify-center gap-1 shadow-sm cursor-pointer"
                  >
                    {processingId === item.id ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Approve</span>
                  </button>
                </div>
              ) : (
                <div className="p-4 border-t border-[#E8D7B7] bg-[#FAF8F5]">
                  <button
                    onClick={() => setInspectingItem(item)}
                    className="w-full py-2 rounded-xl bg-white border border-[#E8D7B7] hover:border-[#17345C]/40 text-[#17243B] font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Eye className="w-4 h-4 text-[#17345C]" />
                    <span>Inspect 3D Render &amp; Specifications</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectingItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#E8D7B7] p-6 max-w-md w-full space-y-4">
            <h3 className="font-serif text-base font-bold text-[#17243B]">
              Request Revision: {rejectingItem.title}
            </h3>
            <p className="text-xs text-[#6B7280]">
              Please specify QC feedback notes for {rejectingItem.designerName} so they can adjust the STL mesh or Rhino layer hierarchy.
            </p>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Stone seat angles are 90° instead of 42°; metal thickness is below 0.8mm minimum wall tolerance..."
              className="w-full p-3 rounded-xl bg-[#FAF8F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#D14343]"
            />
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-xs text-[#17243B]"
              >
                Cancel
              </button>
              <button
                disabled={processingId === rejectingItem.id}
                onClick={handleConfirmReject}
                className="px-4 py-2 rounded-xl bg-[#D14343] text-white text-xs font-semibold hover:bg-[#B33535] flex items-center gap-1"
              >
                {processingId === rejectingItem.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>Confirm Revision Request</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {/* Rapid Reviewer Mode Full-Screen Overlay */}
      {rapidReviewIndex !== null && pendingList[rapidReviewIndex] && (
        <div className="fixed inset-0 z-50 bg-[#17345C] text-white p-6 flex flex-col justify-between animate-in fade-in duration-200">
          {/* Top Bar */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <div className="px-3 py-1 rounded-full bg-[#C9A227] text-[#17345C] font-mono font-bold text-xs">
                RAPID REVIEW MODE
              </div>
              <span className="text-xs text-white/70">
                Item {rapidReviewIndex + 1} of {pendingList.length}
              </span>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="flex items-center gap-1 text-[#1F9D66]">
                <kbd className="px-2 py-1 bg-white/10 rounded font-bold">→</kbd> Approve
              </span>
              <span className="flex items-center gap-1 text-[#D14343]">
                <kbd className="px-2 py-1 bg-white/10 rounded font-bold">←</kbd> Reject
              </span>
              <button
                onClick={() => setRapidReviewIndex(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors ml-4"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Main Card View */}
          <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col md:flex-row items-center gap-8 py-6">
            <div className="w-full md:w-1/2 aspect-square rounded-2xl overflow-hidden border border-white/20 shadow-2xl bg-black">
              <img
                src={pendingList[rapidReviewIndex].thumbnail}
                alt=""
                className="w-full h-full object-cover"
              />
            </div>

            <div className="w-full md:w-1/2 space-y-6">
              <div>
                <span className="text-xs font-mono text-[#C9A227] uppercase">
                  {pendingList[rapidReviewIndex].category}
                </span>
                <h2 className="font-serif text-3xl font-bold mt-1 text-white">
                  {pendingList[rapidReviewIndex].title}
                </h2>
                <div className="flex items-center gap-2 mt-2">
                  <StaffAvatar
                    src={pendingList[rapidReviewIndex].designerAvatar}
                    alt={pendingList[rapidReviewIndex].designerName}
                    className="w-6 h-6 rounded-full object-cover border border-white/30"
                    blankClassName="bg-white/10 border-white/30"
                  />
                  <span className="text-xs text-white/80">
                    Modeller: {pendingList[rapidReviewIndex].designerName}
                  </span>
                </div>
              </div>

              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 text-xs font-mono">
                <div>Spec: {pendingList[rapidReviewIndex].specs.metalWeight18k}</div>
                <div>Stone: {pendingList[rapidReviewIndex].specs.diamondCount}</div>
                <div>Dimensions: {pendingList[rapidReviewIndex].specs.dimensions}</div>
              </div>

              <div className="flex items-center gap-4 pt-4">
                <button
                  onClick={() => setRejectingItem(pendingList[rapidReviewIndex])}
                  className="flex-1 py-3 rounded-xl bg-[#D14343] text-white font-bold text-xs hover:bg-[#B33535] flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Revision (←)</span>
                </button>
                <button
                  onClick={() => {
                    handleApprove(pendingList[rapidReviewIndex]);
                    if (rapidReviewIndex >= pendingList.length - 1) {
                      setRapidReviewIndex(Math.max(0, pendingList.length - 2));
                    }
                  }}
                  className="flex-1 py-3 rounded-xl bg-[#1F9D66] text-white font-bold text-xs hover:bg-[#198354] flex items-center justify-center gap-2"
                >
                  <span>Approve (→)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN 3D RENDER INSPECTION LIGHTBOX MODAL */}
      {inspectingItem && (
        <div 
          className="fixed inset-0 z-[9999] bg-[#070D22]/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectingItem(null);
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4 text-white">
            <div className="flex items-center gap-3">
              <span className="px-3 py-1 rounded-md bg-[#C9A227] text-[#17345C] font-mono font-bold text-xs uppercase">
                {inspectingItem.category}
              </span>
              <div>
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#FAF8F3]">
                  {inspectingItem.title}
                </h2>
                <span className="text-xs text-[#C9C2A6]">
                  Crafted by {inspectingItem.designerName} • Uploaded {inspectingItem.uploadedDate}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {activeVideoUrl && (
                <div className="flex items-center gap-1.5 bg-white/10 p-1 rounded-xl border border-white/15">
                  <button
                    type="button"
                    onClick={() => setModalTab('render')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      modalTab === 'render'
                        ? 'bg-[#C9A227] text-[#17345C] shadow-md'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Render Still</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('video')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      modalTab === 'video'
                        ? 'bg-[#C9A227] text-[#17345C] shadow-md'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>360° Video</span>
                  </button>
                </div>
              )}
              <button
                onClick={() => setInspectingItem(null)}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Close Inspection (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Central High-Res Image or Video Display + Multi-Render Gallery & WhatsApp Share */}
          {(() => {
            const renderDels = [...((inspectingItem as any).deliverables || [])]
              .filter((d: any) => d.file_type === 'render')
              .sort((a: any, b: any) =>
                (b.version || 1) - (a.version || 1) ||
                new Date(b.uploaded_at || 0).getTime() - new Date(a.uploaded_at || 0).getTime() ||
                (Number(b.id) || 0) - (Number(a.id) || 0)
              );
            const renderUrls: { id?: any; url: string; name: string }[] = renderDels
              .map((d: any, idx: number) => ({
                id: d.id,
                url: d.file_url || d.file || inspectingItem.thumbnail,
                name: d.filename || `Render_${idx + 1}.png`,
              }))
              .filter((r: any) => Boolean(r.url));
            if (renderUrls.length === 0 && inspectingItem.thumbnail) {
              renderUrls.push({ url: inspectingItem.thumbnail, name: 'Preview_Render.png' });
            }
            const displayedRender = activeRenderUrl || renderUrls[0]?.url || inspectingItem.thumbnail;
            const rawPhone = String((inspectingItem as any).clientPhone || '').replace(/\D/g, '');
            const allDeliverables: any[] = (inspectingItem as any).deliverables || [];
            const handleOpenWaSelector = () => {
              const defaultIds = allDeliverables
                .filter((d: any) => d.file_type === 'render')
                .map((d: any) => d.id);
              setWaSelectedIds(
                defaultIds.length > 0 ? defaultIds : allDeliverables.map((d: any) => d.id)
              );
              setWaPhoneInput((inspectingItem as any).clientPhone || '');
              setWaShareError(null);
              setIsWaShareOpen(true);
            };

            return (
              <div className="flex-1 flex flex-col items-center justify-center py-3 overflow-hidden relative gap-3">
                <div className="max-w-4xl max-h-[60vh] w-full flex-1 flex items-center justify-center relative rounded-2xl overflow-hidden border border-white/15 bg-black/60 shadow-2xl">
                  {modalTab === 'video' && activeVideoUrl ? (
                    <video
                      src={activeVideoUrl}
                      controls
                      autoPlay
                      loop
                      className="max-w-full max-h-full object-contain filter drop-shadow-2xl"
                    />
                  ) : (
                    <img
                      src={displayedRender}
                      alt={inspectingItem.title}
                      className="max-w-full max-h-full object-contain filter drop-shadow-2xl"
                    />
                  )}
                  <div className="absolute bottom-3 left-3 px-3 py-1 rounded-lg bg-black/70 backdrop-blur border border-white/20 text-[11px] font-mono text-[#F5E7A3] flex items-center gap-1.5">
                    {modalTab === 'video' ? (
                      <>
                        <Film className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>🎥 360° Turntable CAD QC Video Player</span>
                      </>
                    ) : (
                      <span>🔍 High-Resolution CAD Master Render Inspection</span>
                    )}
                  </div>
                  {!isStaffManager && (
                  <button
                    type="button"
                    onClick={handleOpenWaSelector}
                    className="absolute bottom-3 right-3 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer"
                    title={rawPhone ? `Select items to share on WhatsApp (+${rawPhone})` : 'Select items to share on WhatsApp'}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Share on WhatsApp{rawPhone ? ` (${(inspectingItem as any).clientPhone})` : ''}</span>
                  </button>
                  )}
                </div>

                {renderUrls.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto max-w-4xl px-2 py-1">
                    {renderUrls.map((r, idx) => (
                      <button
                        type="button"
                        key={r.id || idx}
                        onClick={() => {
                          setModalTab('render');
                          setActiveRenderUrl(r.url);
                        }}
                        className={`w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                          displayedRender === r.url ? 'border-[#D4AF37] scale-105 shadow-lg' : 'border-white/20 opacity-70 hover:opacity-100'
                        }`}
                        title={r.name}
                      >
                        <img src={r.url} alt={r.name} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* File Edit Customer Original CAD File & Brief */}
          {(inspectingItem as any).isFileEdit && (inspectingItem as any).fileEditRequest && (
            <div className="w-full bg-[#09112B]/90 border border-[#D4AF37]/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-[#9A6A1A] font-bold text-[10px] uppercase font-mono">
                    Customer's Original CAD
                  </span>
                  <span className="text-xs font-bold text-white truncate max-w-xs">
                    {(inspectingItem as any).fileEditRequest.original_file_name || 'Original 3D Model'}
                  </span>
                  {(inspectingItem as any).fileEditRequest.original_file_format && (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-[#F5E7A3] text-[10px] font-mono uppercase">
                      .{(inspectingItem as any).fileEditRequest.original_file_format}
                    </span>
                  )}
                </div>
                {(inspectingItem as any).fileEditRequest.modification_types && (
                  <div className="flex flex-wrap gap-1 text-[10px] text-slate-300 font-mono">
                    <span>Modifications:</span>
                    {(inspectingItem as any).fileEditRequest.modification_types.map((m: string, i: number) => (
                      <span key={i} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-amber-200">
                        {m}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {(inspectingItem as any).fileEditRequest.download_url && (
                <a
                  href={(inspectingItem as any).fileEditRequest.download_url}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow hover:brightness-110 transition-all shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#070D22]" />
                  <span>Download Original CAD</span>
                </a>
              )}
            </div>
          )}

          {/* Attached CAD Deliverables List for QC Review */}
          {(inspectingItem as any).deliverables && (inspectingItem as any).deliverables.length > 0 && (
            <div className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#D4AF37]" />
                <span className="text-xs font-mono font-bold text-[#F5E7A3] uppercase tracking-wider">
                  Attached Production Deliverables ({(inspectingItem as any).deliverables.length}):
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(inspectingItem as any).deliverables.map((del: any) => {
                  const isVideo = del.file_type === 'video' || del.filename?.toLowerCase().endsWith('.mp4');
                  return (
                    <div
                      key={del.id}
                      className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#09112B] border border-[#D4AF37]/50 shadow-md"
                    >
                      {isVideo && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalTab('video');
                            const orderId = (inspectingItem as any).rawId;
                            if (orderId) {
                              const token = localStorage.getItem('shiuli_access_token');
                              setActiveVideoUrl(`/api/orders/${orderId}/deliverables/${del.id}/download/${token ? `?token=${encodeURIComponent(token)}` : ''}`);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#C9A227]/20 hover:bg-[#C9A227]/40 text-[#F5E7A3] text-xs font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Watch video in player"
                        >
                          <Play className="w-3 h-3 text-[#D4AF37]" />
                          <span>Play</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={downloadingDelId === del.id}
                        onClick={(e) => handleDownloadDeliverable(e, del, (inspectingItem as any).rawId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-white transition-all cursor-pointer disabled:opacity-50"
                        title={`Download ${del.filename}`}
                      >
                        {downloadingDelId === del.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                        )}
                        <span className="font-bold text-[#F5E7A3] uppercase">{del.file_type}</span>
                        <span className="text-white/90 max-w-[140px] truncate">{del.filename}</span>
                        {del.file_size && <span className="text-[#A2E8C4] text-[10px]">({del.file_size})</span>}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Client Revision Request Instructions (if any feedback is logged) */}
          {(inspectingItem as any).revisionRequests && (inspectingItem as any).revisionRequests.length > 0 && (
            <div className="w-full bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 space-y-2.5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-amber-400" />
                  Client Revision Instructions ({(inspectingItem as any).revisionRequests.length} Iterations Logged)
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-900/60 text-amber-200 border border-amber-500/30">
                  Target Version: v{(inspectingItem as any).currentVersion || 1}
                </span>
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {(inspectingItem as any).revisionRequests.map((rev: any, idx: number) => (
                  <div key={rev.id || idx} className="p-3 rounded-xl bg-black/40 border border-amber-500/20 text-xs space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-white font-serif">
                        Revision #{rev.revision_number} &bull; Against Deliverable v{rev.deliverable_version}
                      </span>
                      <span className="text-[10px] font-mono text-amber-300 uppercase px-2 py-0.5 rounded bg-amber-950 border border-amber-500/30">
                        {rev.status}
                      </span>
                    </div>
                    <p className="text-slate-200 text-xs italic leading-relaxed">
                      "{rev.comment}"
                    </p>
                    {(rev.voice_note || rev.reference_image) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {rev.voice_note && (
                          <div className="flex items-center gap-1.5 text-xs text-amber-200">
                            <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                            <audio controls src={rev.voice_note} className="h-6 w-44" />
                          </div>
                        )}
                        {rev.reference_image && (
                          <a
                            href={rev.reference_image}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-xs text-[#F5E7A3] hover:underline"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>View Customer Markup Reference</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Controls & Specs Bar */}
          <div className="border-t border-white/10 pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-white">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-slate-300">
                Metal: <strong className="text-white">{inspectingItem.specs?.metalWeight18k || 'Custom Alloy'}</strong>
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-slate-300">
                Stone: <strong className="text-amber-300">{inspectingItem.specs?.diamondCount || 'As Specified'}</strong>
              </span>
              {!isStaffManager && (
              <span className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-slate-300">
                Value: <strong className="text-white">${formatApprovalPrice(inspectingItem.suggestedPrice)}</strong>
              </span>
              )}
              <div className="flex items-center gap-1">
                {inspectingItem.fileFormats?.map((f) => (
                  <span key={f} className="px-2 py-0.5 rounded bg-[#C9A227]/20 text-[#F5E7A3] border border-[#C9A227]/40 text-[10px]">
                    {f}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {inspectingItem.status === 'pending' || (inspectingItem as any).status === 'revision' ? (
                <>
                  <button
                    onClick={() => {
                      const item = inspectingItem;
                      setInspectingItem(null);
                      setRejectingItem(item);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#D14343] hover:bg-[#B33535] text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-md"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Request Revision</span>
                  </button>
                  <button
                    disabled={processingId === inspectingItem.id}
                    onClick={async () => {
                      const item = inspectingItem;
                      setInspectingItem(null);
                      await handleApprove(item);
                    }}
                    className="px-6 py-2.5 rounded-xl bg-[#1F9D66] hover:bg-[#198354] text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve CAD Render</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setInspectingItem(null)}
                  className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs cursor-pointer transition-colors"
                >
                  Close Inspection
                </button>
              )}
            </div>
          </div>

          {/* WhatsApp Selective Deliverables Share Modal */}
          {isWaShareOpen && (
            <div
              className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setIsWaShareOpen(false)}
            >
              <div
                className="w-full max-w-lg rounded-2xl bg-[#09112B] border border-[#D4AF37]/40 shadow-2xl overflow-hidden text-white"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-black/30">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                      <MessageCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-[#F5E7A3]">Select Items to Share on WhatsApp</h4>
                      <p className="text-[11px] text-slate-400">
                        Choose which photos, videos, or ZIP files to send to {(inspectingItem as any).clientName || 'Customer'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsWaShareOpen(false)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  {/* Quick Select Filter Buttons */}
                  {(() => {
                    const dels: any[] = (inspectingItem as any).deliverables || [];
                    const photoIds = dels.filter((d) => d.file_type === 'render').map((d) => d.id);
                    const videoIds = dels.filter((d) => d.file_type === 'video' || d.filename?.toLowerCase().endsWith('.mp4')).map((d) => d.id);
                    const zipIds = dels.filter((d) => d.file_type !== 'render' && d.file_type !== 'video' && !d.filename?.toLowerCase().endsWith('.mp4')).map((d) => d.id);
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWaSelectedIds(dels.map((d) => d.id))}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono text-[#F5E7A3] cursor-pointer"
                        >
                          All ({dels.length})
                        </button>
                        {photoIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setWaSelectedIds(photoIds)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono text-slate-200 cursor-pointer"
                          >
                            Photos ({photoIds.length})
                          </button>
                        )}
                        {videoIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setWaSelectedIds(videoIds)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono text-slate-200 cursor-pointer"
                          >
                            Videos ({videoIds.length})
                          </button>
                        )}
                        {zipIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setWaSelectedIds(zipIds)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono text-slate-200 cursor-pointer"
                          >
                            ZIP / CAD ({zipIds.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setWaSelectedIds([])}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] font-mono text-slate-400 ml-auto cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    );
                  })()}

                  {/* Deliverable Checkboxes */}
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                    {((inspectingItem as any).deliverables || []).length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6">
                        No uploaded deliverables found for this order.
                      </p>
                    ) : (
                      ((inspectingItem as any).deliverables || []).map((del: any) => {
                        const checked = waSelectedIds.includes(del.id);
                        const isVideo = del.file_type === 'video' || del.filename?.toLowerCase().endsWith('.mp4');
                        const isPhoto = del.file_type === 'render';
                        return (
                          <label
                            key={del.id}
                            className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${
                              checked
                                ? 'bg-emerald-950/40 border-emerald-500/60'
                                : 'bg-white/5 border-white/10 hover:border-white/25'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setWaSelectedIds((prev) =>
                                  prev.includes(del.id) ? prev.filter((id) => id !== del.id) : [...prev, del.id]
                                )
                              }
                              className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                            />
                            <div className="w-10 h-10 rounded-lg bg-black/50 border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                              {isPhoto && (del.file_url || del.file) ? (
                                <img
                                  src={del.file_url || del.file}
                                  alt={del.filename}
                                  className="w-full h-full object-cover"
                                />
                              ) : isVideo ? (
                                <Film className="w-4 h-4 text-[#D4AF37]" />
                              ) : (
                                <Package className="w-4 h-4 text-[#D4AF37]" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-white truncate">{del.filename}</div>
                              <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2">
                                <span className="uppercase text-[#F5E7A3]">{del.file_type}</span>
                                {del.file_size && <span>• {del.file_size}</span>}
                              </div>
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {/* Customer WhatsApp Number */}
                  <div>
                    <label className="block text-[11px] font-mono text-slate-300 mb-1">
                      Customer WhatsApp Number (with country code)
                    </label>
                    <input
                      type="text"
                      value={waPhoneInput}
                      onChange={(e) => setWaPhoneInput(e.target.value)}
                      placeholder="e.g. 919428061052"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {waShareError && (
                    <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                      {waShareError}
                    </p>
                  )}
                </div>

                <div className="px-5 py-3.5 border-t border-white/10 bg-black/30 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsWaShareOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={waSharing || waSelectedIds.length === 0}
                    onClick={async () => {
                      const orderId = (inspectingItem as any).rawId || String(inspectingItem.id).replace(/\D/g, '');
                      if (!orderId || waSelectedIds.length === 0) return;
                      setWaSharing(true);
                      setWaShareError(null);
                      try {
                        const res = await api.createWhatsAppShareLink(orderId, waSelectedIds);
                        const shareUrl = `${window.location.origin}/p/${orderId}?s=${encodeURIComponent(res.share_token)}`;
                        const clientName = (inspectingItem as any).clientName || 'Client';
                        const selectedDels = ((inspectingItem as any).deliverables || []).filter((d: any) =>
                          waSelectedIds.includes(d.id)
                        );
                        const itemSummary = selectedDels
                          .map((d: any) => `• ${d.filename} (${String(d.file_type || '').toUpperCase()})`)
                          .join('\n');
                        const msg = `Hello ${clientName}, your selected files for "${inspectingItem.title}" are ready:\n${itemSummary}\n\nView & Download:\n${shareUrl}`;
                        const cleanPhone = waPhoneInput.replace(/\D/g, '');
                        const waBase = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
                        window.open(`${waBase}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                        setIsWaShareOpen(false);
                      } catch (err: any) {
                        setWaShareError(err?.message || 'Failed to generate WhatsApp share link.');
                      } finally {
                        setWaSharing(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    {waSharing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
                    <span>Share Selected on WhatsApp ({waSelectedIds.length})</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
