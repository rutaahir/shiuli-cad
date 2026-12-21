import React, { useState, useRef, useCallback } from 'react';
import { Sparkles, MoveHorizontal } from 'lucide-react';

interface BeforeAfterSliderProps {
  beforeImage?: string;
  afterImage?: string;
  beforeLabel?: string;
  afterLabel?: string;
  className?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeImage = '/assets/redesign/ring_sketch_before.jpg',
  afterImage = '/assets/redesign/ring_cad_after.jpg',
  beforeLabel = 'Drawing Design',
  afterLabel = 'CAD Design',
  className = '',
}) => {
  const [sliderPosition, setSliderPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = useCallback((clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const percent = Math.max(4, Math.min(96, (x / rect.width) * 100));
    setSliderPosition(percent);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Compare drawing sketch and 3D CAD design"
      aria-valuemin={4}
      aria-valuemax={96}
      aria-valuenow={Math.round(sliderPosition)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setSliderPosition((p) => Math.max(4, p - 4));
        if (e.key === 'ArrowRight') setSliderPosition((p) => Math.min(96, p + 4));
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative w-full aspect-[5/4] select-none touch-none overflow-hidden rounded-2xl border border-[#D4AF37]/30 bg-black shadow-2xl focus:outline-none focus:ring-2 focus:ring-[#D4AF37] ${className}`}
      style={{ cursor: isDragging ? 'ew-resize' : 'grab' }}
    >
      {/* After Image (Right - Gold 3D CAD Render) */}
      <img
        src={afterImage}
        alt={afterLabel}
        draggable={false}
        decoding="async"
        className="w-full h-full object-cover pointer-events-none"
      />

      {/* Before Image (Left - Pencil Sketch, clipped identically without width distortion) */}
      <div
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
      >
        <img
          src={beforeImage}
          alt={beforeLabel}
          draggable={false}
          decoding="async"
          className="w-full h-full object-cover pointer-events-none"
        />
      </div>

      {/* Divider Line */}
      <div
        className="absolute top-0 bottom-0 z-20 w-[2px] bg-gradient-to-b from-[#F5E7A3] via-[#D4AF37] to-[#1E4FA3] shadow-[0_0_12px_rgba(212,175,55,0.8)] pointer-events-none"
        style={{ left: `${sliderPosition}%`, transform: 'translateX(-50%)' }}
      >
        {/* Center Drag Handle */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#0B1330] border-2 border-[#D4AF37] shadow-[0_4px_16px_rgba(0,0,0,0.8)]">
          <MoveHorizontal className="w-4 h-4 text-[#F5E7A3]" />
        </div>
      </div>

      {/* Floating Badges */}
      <div className="absolute top-2.5 sm:top-4 left-2.5 sm:left-4 z-10 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-[#0B1330]/90 backdrop-blur-md border border-[#D4AF37]/40 text-[10px] sm:text-xs font-semibold text-[#FAF8F3] flex items-center gap-1.5 shadow-md pointer-events-none">
        <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-400" />
        {beforeLabel}
      </div>

      <div className="absolute top-2.5 sm:top-4 right-2.5 sm:right-4 z-10 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-[#0B1330]/90 backdrop-blur-md border border-[#D4AF37]/40 text-[10px] sm:text-xs font-semibold text-[#FAF8F3] flex items-center gap-1.5 shadow-md pointer-events-none">
        <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#D4AF37]" />
        {afterLabel}
      </div>

      {/* Drag instruction pill */}
      <div className="absolute bottom-2.5 sm:bottom-4 left-1/2 -translate-x-1/2 z-10 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full bg-[#0B1330]/85 backdrop-blur-md border border-[#D4AF37]/25 text-[9px] sm:text-[11px] text-[#C9C2A6] tracking-wider uppercase whitespace-nowrap pointer-events-none">
        Drag slider to compare craftsmanship
      </div>
    </div>
  );
};
