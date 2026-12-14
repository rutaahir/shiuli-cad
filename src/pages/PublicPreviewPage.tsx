import React, { useEffect, useState } from 'react';
import {
  Loader2,
  Sparkles,
  ZoomIn,
  X,
  ArrowLeft,
  ShieldCheck,
  Download,
  Film,
  Package,
  CheckCircle2,
  MessageSquare,
  Upload,
} from 'lucide-react';
import { PageId } from '../types';
import { BrandLogo } from '../components/BrandLogo';

interface PublicPreviewPageProps {
  orderId: string;
  onNavigate: (page: PageId) => void;
}

export const PublicPreviewPage: React.FC<PublicPreviewPageProps> = ({ orderId, onNavigate }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{
    order_id: number;
    title: string;
    status?: string;
    already_approved?: boolean;
    revisions_count?: number;
    renders: { id?: number; url: string; filename?: string }[];
    items?: {
      id: number;
      file_type: string;
      filename: string;
      file_size?: string;
      url: string;
      download_url: string;
    }[];
  } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Customer Approval & Revision Feedback states
  const [approving, setApproving] = useState(false);
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [revisionComment, setRevisionComment] = useState('');
  const [revisionFile, setRevisionFile] = useState<File | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadPreview = async () => {
      setLoading(true);
      setError(null);
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const shareToken = searchParams.get('s');
        const query = shareToken ? `?s=${encodeURIComponent(shareToken)}` : '';
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/public-preview/${query}`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || 'This preview link is private or no longer available.');
        }
        const data = await res.json();
        if (active) setPreviewData(data);
      } catch (err: any) {
        if (active) setError(err?.message || 'Unable to load CAD preview.');
      } finally {
        if (active) setLoading(false);
      }
    };
    if (orderId) loadPreview();
    return () => {
      active = false;
    };
  }, [orderId]);

  const handleApprovePreview = async () => {
    setApproving(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const shareToken = new URLSearchParams(window.location.search).get('s');
      const query = shareToken ? `?s=${encodeURIComponent(shareToken)}` : '';
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/public-preview/approve/${query}`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to approve preview.');
      }
      setPreviewData((prev) => (prev ? { ...prev, already_approved: true, status: data.status || prev.status } : prev));
      setShowRevisionForm(false);
      setActionSuccess('Thank you! You have approved the 3D CAD preview.');
    } catch (err: any) {
      setActionError(err?.message || 'Unable to submit approval. Please try again.');
    } finally {
      setApproving(false);
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionComment.trim()) {
      setActionError('Please describe the changes you would like us to make.');
      return;
    }
    setSubmittingRevision(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const formData = new FormData();
      formData.append('comment', revisionComment.trim());
      if (revisionFile) {
        formData.append('reference_image', revisionFile);
      }
      const shareToken = new URLSearchParams(window.location.search).get('s');
      const query = shareToken ? `?s=${encodeURIComponent(shareToken)}` : '';
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/public-preview/request-revision/${query}`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to submit revision request.');
      }
      setPreviewData((prev) =>
        prev
          ? {
              ...prev,
              already_approved: false,
              status: data.status || 'revision_requested',
              revisions_count: (prev.revisions_count || 0) + 1,
            }
          : prev
      );
      setRevisionComment('');
      setRevisionFile(null);
      setShowRevisionForm(false);
      setActionSuccess(
        `Your change request (Revision #${data.revision_number || 1}) has been sent to our CAD team.`
      );
    } catch (err: any) {
      setActionError(err?.message || 'Unable to submit revision request. Please try again.');
    } finally {
      setSubmittingRevision(false);
    }
  };

  const videoItems =
    previewData?.items?.filter((it) => it.file_type === 'video' || it.filename.toLowerCase().endsWith('.mp4')) || [];
  const fileItems =
    previewData?.items?.filter(
      (it) => it.file_type !== 'render' && it.file_type !== 'video' && !it.filename.toLowerCase().endsWith('.mp4')
    ) || [];
  const hasAnyMedia = Boolean(previewData && (previewData.items?.length || previewData.renders.length) > 0);

  return (
    <div className="min-h-screen bg-[#070D22] text-[#FAF8F3] py-6 sm:py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Compact Upper Header with Small Corner Logo */}
        <div className="bg-gradient-to-r from-[#0B1330] via-[#12204D] to-[#0B1330] border border-[#D4AF37]/50 rounded-2xl p-4 sm:p-5 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="bg-white/95 rounded-lg px-2.5 py-1.5 shadow-sm border border-[#D4AF37]/40 shrink-0 max-w-[155px] overflow-hidden flex items-center justify-center">
              <BrandLogo variant="horizontal" size="sm" theme="light" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-[#D4AF37] text-[#070D22] text-[10px] font-mono font-black uppercase tracking-wider">
                  Official CAD Preview
                </span>
                <span className="text-xs font-mono text-[#F5E7A3]">#ORD-{orderId}</span>
              </div>
              <h1 className="font-serif text-base sm:text-xl font-bold text-white mt-1 truncate">
                {previewData?.title || 'Bespoke Jewellery 3D CAD Render'}
              </h1>
              <p className="text-[11px] text-slate-300 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>Shiuli CAD Studio • Client Design Verification</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('account')}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow cursor-pointer shrink-0 hover:brightness-105 transition-all self-start sm:self-center"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Open Client Portal</span>
          </button>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 bg-[#0B1330]/80 rounded-2xl border border-[#D4AF37]/20">
            <Loader2 className="w-8 h-8 text-[#D4AF37] animate-spin" />
            <span className="text-xs font-mono text-slate-300">Loading high-resolution CAD preview...</span>
          </div>
        ) : error ? (
          <div className="py-16 px-6 text-center bg-[#0B1330]/80 rounded-2xl border border-rose-400/30 space-y-4">
            <p className="text-sm text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Shiuli CAD Studio</span>
            </button>
          </div>
        ) : hasAnyMedia && previewData ? (
          <div className="space-y-6">
            {/* 1. Render Photos */}
            {previewData.renders.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#F5E7A3]">
                  3D CAD Render Photos ({previewData.renders.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {previewData.renders.map((r, idx) => {
                    const matchedItem = previewData.items?.find((it) => it.id === r.id);
                    return (
                      <div
                        key={r.id || idx}
                        onClick={() => setLightboxUrl(r.url)}
                        className="group relative rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#0B1330] shadow-xl cursor-pointer hover:border-[#D4AF37] transition-all"
                      >
                        <div className="w-full h-64 sm:h-72 bg-black/50 flex items-center justify-center p-2">
                          <img
                            src={r.url}
                            alt={r.filename || `CAD Render ${idx + 1}`}
                            className="max-w-full max-h-full object-contain"
                          />
                        </div>
                        <div className="px-4 py-2.5 bg-[#0B1330] border-t border-white/10 flex items-center justify-between text-xs gap-2">
                          <span className="font-mono text-[#F5E7A3] truncate">
                            {r.filename || `Render #${idx + 1}`}
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            {matchedItem?.download_url && (
                              <a
                                href={matchedItem.download_url}
                                download={matchedItem.filename}
                                onClick={(e) => e.stopPropagation()}
                                className="text-emerald-300 hover:text-emerald-200 flex items-center gap-1 font-mono"
                              >
                                <Download className="w-3.5 h-3.5" /> Save
                              </a>
                            )}
                            <span className="text-slate-300 flex items-center gap-1 group-hover:text-[#D4AF37]">
                              <ZoomIn className="w-3.5 h-3.5" /> Zoom
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Shared Videos */}
            {videoItems.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#F5E7A3]">
                  360° Turntable &amp; Preview Videos ({videoItems.length})
                </h2>
                <div className="space-y-4">
                  {videoItems.map((vid) => (
                    <div
                      key={vid.id}
                      className="rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#0B1330] shadow-xl"
                    >
                      <video
                        src={vid.url}
                        controls
                        className="w-full max-h-[460px] bg-black"
                      />
                      <div className="px-4 py-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Film className="w-4 h-4 text-[#D4AF37] shrink-0" />
                          <span className="font-mono text-[#F5E7A3] truncate">{vid.filename}</span>
                          {vid.file_size && <span className="text-slate-400 text-[11px]">({vid.file_size})</span>}
                        </div>
                        <a
                          href={vid.download_url}
                          download={vid.filename}
                          className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D22] font-bold flex items-center gap-1.5 shrink-0 hover:brightness-110"
                        >
                          <Download className="w-3.5 h-3.5" /> Download Video
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3. Shared ZIP / CAD Files */}
            {fileItems.length > 0 && (
              <div className="bg-[#0B1330] border border-[#D4AF37]/30 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#F5E7A3] uppercase tracking-wider">
                  <Package className="w-4 h-4 text-[#D4AF37]" />
                  <span>Shared Production Files ({fileItems.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {fileItems.map((fileItem) => (
                    <div
                      key={fileItem.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/40 border border-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{fileItem.filename}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          <span className="uppercase text-[#F5E7A3]">{fileItem.file_type}</span>
                          {fileItem.file_size ? ` • ${fileItem.file_size}` : ''}
                        </div>
                      </div>
                      <a
                        href={fileItem.download_url}
                        download={fileItem.filename}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-xs flex items-center gap-1.5 shrink-0 hover:brightness-110"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Customer Approval & Change Request Section */}
            <div className="bg-[#0B1330] border border-[#D4AF37]/40 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
              {actionSuccess && (
                <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{actionSuccess}</span>
                </div>
              )}
              {actionError && (
                <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
                  {actionError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {previewData.already_approved
                      ? '3D Preview Approved'
                      : 'Verify & Confirm Your 3D Design'}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {previewData.already_approved
                      ? 'This design preview has been approved. Need further tweaks? You can still request changes below.'
                      : 'Satisfied with this 3D preview? Approve below, or let us know if you want any changes.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRevisionForm((prev) => !prev);
                      setActionError(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
                    <span>{showRevisionForm ? 'Hide Change Form' : 'Not Satisfied / Request Changes'}</span>
                  </button>

                  {previewData.already_approved ? (
                    <span className="px-4 py-2.5 rounded-xl bg-emerald-600/20 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={approving}
                      onClick={handleApprovePreview}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all cursor-pointer"
                    >
                      {approving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Approve 3D Preview</span>
                    </button>
                  )}
                </div>
              </div>

              {showRevisionForm && (
                <form
                  onSubmit={handleSubmitRevision}
                  className="pt-4 border-t border-white/10 space-y-3"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#F5E7A3] mb-1.5">
                      Describe the Changes Needed *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={revisionComment}
                      onChange={(e) => setRevisionComment(e.target.value)}
                      placeholder="e.g. Make the prongs slightly thinner, increase band width to 2.2mm, adjust halo spacing..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span className="truncate max-w-[220px]">
                        {revisionFile ? revisionFile.name : 'Attach Reference Sketch / Photo (Optional)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setRevisionFile(e.target.files?.[0] || null)}
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={submittingRevision}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {submittingRevision ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <MessageSquare className="w-4 h-4" />
                      )}
                      <span>Submit Change Request</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="py-16 text-center bg-[#0B1330]/80 rounded-2xl border border-[#D4AF37]/20 text-sm text-slate-300">
            No render preview images are attached to this order yet.
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="High Resolution CAD Preview"
            className="max-w-full max-h-[90vh] object-contain rounded-xl border border-[#D4AF37]/40"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
