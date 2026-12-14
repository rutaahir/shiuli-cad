import React, { useEffect, useState } from 'react';
import { Loader2, Sparkles, ZoomIn, X, ArrowLeft, ShieldCheck, Download, Film, Package } from 'lucide-react';
import { PageId } from '../types';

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
          throw new Error('Preview not found or no longer available.');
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

  return (
    <div className="min-h-screen bg-[#070D22] text-[#FAF8F3] py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Identity Header Box with Shiuli Logo */}
        <div className="bg-gradient-to-r from-[#0B1330] via-[#12204D] to-[#0B1330] border-2 border-[#D4AF37]/60 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="bg-white/95 rounded-xl p-2 shadow-md border border-[#D4AF37]/40 shrink-0">
              <img
                src="/assets/logo.png"
                alt="Shiuli CAD Studio"
                className="h-10 sm:h-12 w-auto object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#D4AF37] text-[#070D22] text-[10px] font-mono font-black uppercase tracking-wider">
                  Official CAD Preview
                </span>
                <span className="text-xs font-mono text-[#F5E7A3]">#ORD-{orderId}</span>
              </div>
              <h1 className="font-serif text-lg sm:text-2xl font-bold text-white mt-1">
                {previewData?.title || 'Bespoke Jewellery 3D CAD Render'}
              </h1>
              <p className="text-[11px] text-slate-300 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Shiuli CAD Studio • Precision Jewellery CAD Engineering</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('account')}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow cursor-pointer shrink-0 hover:brightness-105 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Open Client Portal</span>
          </button>
        </div>

        {/* Render Gallery */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 bg-[#0B1330]/80 rounded-2xl border border-[#D4AF37]/20">
            <Loader2 className="w-8 h-8 text-[#D4AF37] animate-spin" />
            <span className="text-xs font-mono text-slate-300">Loading high-resolution CAD renders...</span>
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
        ) : previewData && (previewData.items?.length || previewData.renders.length) > 0 ? (
          <div className="space-y-6">
            {/* Render Photos */}
            {previewData.renders.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {previewData.renders.map((r, idx) => {
                  const matchedItem = previewData.items?.find((it) => it.id === r.id);
                  return (
                    <div
                      key={r.id || idx}
                      onClick={() => setLightboxUrl(r.url)}
                      className="group relative rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#0B1330] shadow-xl cursor-pointer hover:border-[#D4AF37] transition-all"
                    >
                      <img
                        src={r.url}
                        alt={r.filename || `CAD Render ${idx + 1}`}
                        className="w-full h-72 sm:h-80 object-contain bg-black/50 p-2"
                      />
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
            )}

            {/* Shared Videos */}
            {previewData.items && previewData.items.some((it) => it.file_type === 'video' || it.filename.toLowerCase().endsWith('.mp4')) && (
              <div className="space-y-4">
                {previewData.items
                  .filter((it) => it.file_type === 'video' || it.filename.toLowerCase().endsWith('.mp4'))
                  .map((vid) => (
                    <div
                      key={vid.id}
                      className="rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#0B1330] shadow-xl"
                    >
                      <video
                        src={vid.url}
                        controls
                        className="w-full max-h-[480px] bg-black"
                      />
                      <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between gap-3 text-xs">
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
            )}

            {/* Shared ZIP / CAD Files */}
            {previewData.items && previewData.items.some((it) => it.file_type !== 'render' && it.file_type !== 'video' && !it.filename.toLowerCase().endsWith('.mp4')) && (
              <div className="bg-[#0B1330] border border-[#D4AF37]/30 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#F5E7A3] uppercase tracking-wider">
                  <Package className="w-4 h-4 text-[#D4AF37]" />
                  <span>Shared Production Files</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {previewData.items
                    .filter((it) => it.file_type !== 'render' && it.file_type !== 'video' && !it.filename.toLowerCase().endsWith('.mp4'))
                    .map((fileItem) => (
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
