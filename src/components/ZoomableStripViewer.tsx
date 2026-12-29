import { useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, ImageOff } from 'lucide-react';

interface Props {
  imageUrl: string | null;
  altText: string;
  compactMobile?: boolean;
}

export function ZoomableStripViewer({ imageUrl, altText, compactMobile = false }: Props) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imageError, setImageError] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const clampScale = (val: number) => Math.max(1, Math.min(4.5, Number(val.toFixed(2))));

  const handleZoomIn = () => setScale((s) => clampScale(s + 0.5));
  const handleZoomOut = () => {
    setScale((s) => {
      const next = clampScale(s - 0.5);
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };
  const handleReset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scale <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && scale === 1) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    setScale((s) => {
      const next = clampScale(s + delta);
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50">
        <div className="text-xs text-slate-600 truncate">
          <span>Foto Strip</span>
          <span className="mx-1.5 text-slate-300">·</span>
          <span className="font-mono tabular-nums text-slate-900">{Math.round(scale * 100)}%</span>
          {scale > 1 && <span className="hidden sm:inline text-slate-500 ml-2">Geser untuk melihat kolom</span>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= 1}
            aria-label="Perkecil foto"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= 4.5}
            aria-label="Perbesar foto"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={scale === 1 && offset.x === 0 && offset.y === 0}
            aria-label="Reset posisi dan zoom"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className={`relative bg-slate-100 overflow-hidden select-none flex items-center justify-center ${
          compactMobile ? 'h-48 lg:h-[420px]' : 'h-64 lg:h-[440px]'
        } ${scale > 1 ? 'cursor-grab active:cursor-grabbing touch-none' : 'cursor-default'}`}
      >
        {imageUrl && !imageError ? (
          <img
            src={imageUrl}
            alt={altText}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="max-w-full max-h-full object-contain transition-transform duration-150 ease-out"
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            }}
          />
        ) : (
          <div className="p-6 text-center max-w-xs">
            <div className="w-10 h-10 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center mx-auto mb-2.5">
              <ImageOff className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-800 mb-1">
              Foto strip tidak tersedia di perangkat ini
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Foto unggahan disimpan lokal agar database tetap ringan. Anda tetap dapat mengedit dan
              meninjau seluruh data kejadian.
            </p>
          </div>
        )}
      </div>

      <div className="px-3 py-2 border-t border-slate-100 bg-white flex items-center justify-between text-[11px] text-slate-500">
        <span>Ketuk + / − untuk memperbesar angka tulisan tangan</span>
        <span className="hidden sm:inline">Scroll / seret saat zoom &gt; 100%</span>
      </div>
    </div>
  );
}
