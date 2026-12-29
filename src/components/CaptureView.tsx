import { useRef, useState } from 'react';
import { Camera, Upload, BookOpen, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { SAMPLE_STRIPS } from '../data/samples';
import { DraftReviewSession, EditableEvent, OcrExtractionResponse, SampleStrip } from '../types/fps';
import { compressImageForOcr, computeImageFingerprint, saveLocalStripImage } from '../lib/imageStore';
import { enforceMandatoryUnknownRule, sortEventsDeterministically } from '../lib/fpsEngine';

interface Props {
  onOpenGuide: () => void;
  onExtracted: (draft: DraftReviewSession) => void;
}

export function CaptureView({ onOpenGuide, onExtracted }: Props) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewThumb, setPreviewThumb] = useState<string | null>(null);

  const runOcrPipeline = async (
    blob: Blob,
    label: string,
    sampleAssetPath: string
  ) => {
    setErrorMsg(null);
    setIsProcessing(true);
    setProcessingLabel(`Menyiapkan foto ${label}…`);

    try {
      const { dataUrl, base64, mimeType } = await compressImageForOcr(blob, 2200, 0.88);
      setPreviewThumb(dataUrl);
      const fingerprint = await computeImageFingerprint(base64);

      if (!sampleAssetPath) {
        await saveLocalStripImage(fingerprint, dataUrl);
      }

      setProcessingLabel('Membaca tulisan tangan dengan AI resolusi tinggi…');
      const response = await fetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          filename: label,
        }),
      });

      const body = (await response.json()) as OcrExtractionResponse & { error?: string };
      if (!response.ok) {
        throw new Error(body?.error || `Permintaan OCR gagal (HTTP ${response.status}).`);
      }

      const rawEvents: EditableEvent[] = (body.events || []).map((ev, idx) =>
        enforceMandatoryUnknownRule({
          id: `ev_${Date.now()}_${idx}`,
          timeUtc: ev.timeUtc || 'UNREADABLE',
          eventType: ev.eventType || 'UNKNOWN',
          rawText: ev.rawText || '',
          sourceCell: ev.sourceCell || '',
          isDoubtful: Boolean(ev.isDoubtful),
          doubtReason: ev.doubtReason || '',
          isCrossedOut: Boolean(ev.isCrossedOut),
          isLastMarkedTg: Boolean(ev.isLastMarkedTg),
          reviewedByUser: false,
          sortOrder: idx,
        })
      );

      const sortedEvents = sortEventsDeterministically(rawEvents);

      onExtracted({
        stripId: null,
        header: body.header,
        events: sortedEvents,
        imageUrl: sampleAssetPath || dataUrl,
        imageFingerprint: fingerprint,
        sampleAssetPath,
        ocrSummaryNote: body.ocrSummaryNote || '',
        reviewStatus: 'unreviewed',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih berkas gambar (JPG, PNG, atau WEBP).');
      return;
    }
    await runOcrPipeline(file, file.name, '');
  };

  const handleSampleClick = async (sample: SampleStrip) => {
    setErrorMsg(null);
    setIsProcessing(true);
    setProcessingLabel(`Memuat sampel ${sample.label}…`);
    try {
      const resp = await fetch(sample.assetPath);
      if (!resp.ok) {
        throw new Error(`Gambar sampel ${sample.label} tidak dapat dimuat.`);
      }
      const blob = await resp.blob();
      await runOcrPipeline(blob, sample.label, sample.assetPath);
    } catch (err) {
      setIsProcessing(false);
      setProcessingLabel('');
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-8">
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-sky-700 mb-2">
              Langkah 1 dari 3 · Pengambilan Foto Strip
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mb-2">
              Pindai Flight Progress Strip
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl mb-6">
              Foto satu strip secara horizontal agar seluruh kolom kiri ke kanan terlihat jelas.
              Pembacaan menggunakan resolusi tinggi; teks yang buram akan ditandai{' '}
              <span className="font-mono text-slate-900">UNREADABLE</span> untuk Anda konfirmasi.
            </p>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileSelected}
          />
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelected}
          />

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[48px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Ambil Foto Kamera</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => uploadInputRef.current?.click()}
              className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Unggah dari Galeri</span>
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Tip: hindari bayangan tangan di atas angka jam UTC</span>
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:text-sky-800 min-h-[36px] cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Panduan Kolom Strip</span>
            </button>
          </div>
        </div>

        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 mb-3">
              Ringkasan Aturan Ekstraksi Semarang
            </h2>
            <dl className="space-y-3 text-xs leading-relaxed">
              <div className="pb-2.5 border-b border-slate-100">
                <dt className="font-semibold text-slate-900">Pasangan T/G</dt>
                <dd className="text-slate-600 mt-0.5">
                  Format <span className="font-mono text-slate-800">jam / jam</span> berarti Takeoff
                  / Landing. Garis miring bukan tanda pembatalan.
                </dd>
              </div>
              <div className="pb-2.5 border-b border-slate-100">
                <dt className="font-semibold text-slate-900">Pengurutan Waktu</dt>
                <dd className="text-slate-600 mt-0.5">
                  Sel diurutkan kronologis UTC; jika menit sama,{' '}
                  <span className="font-semibold text-slate-800">LANDING</span> ditempatkan lebih
                  dahulu.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900">Status Wajib UNKNOWN</dt>
                <dd className="text-slate-600 mt-0.5">
                  Penanda <span className="font-mono text-slate-800">R</span>,{' '}
                  <span className="font-mono text-slate-800">L</span>,{' '}
                  <span className="font-mono text-slate-800">R-175</span>, waktu terakhir bertanda
                  pada strip T/G, dan item tercoret.
                </dd>
              </div>
            </dl>
          </div>

          <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Hitungan resmi dilakukan di kode setelah Anda mengonfirmasi: Takeoff = 1, Landing = 1.
          </p>
        </aside>
      </section>

      {isProcessing && (
        <div
          role="status"
          aria-live="polite"
          className="bg-sky-50 border border-sky-200 rounded-2xl p-4 sm:p-5 flex items-center gap-4"
        >
          {previewThumb ? (
            <img
              src={previewThumb}
              alt="Pratinjau strip yang sedang diproses"
              className="w-24 h-12 rounded-lg object-cover border border-sky-200 shrink-0 hidden sm:block"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-sky-700 shrink-0 sm:hidden" />
              <p className="text-sm font-semibold text-slate-900 truncate">{processingLabel}</p>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Mohon tunggu hingga pembacaan seluruh sel selesai. Anda akan diarahkan ke layar
              Konfirmasi.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-red-900"
        >
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold mb-0.5">Gagal membaca strip</p>
            <p className="text-xs text-red-800 leading-relaxed break-words">{errorMsg}</p>
          </div>
        </div>
      )}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Uji Cepat 5 Sampel Semarang
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Ketuk salah satu strip contoh untuk langsung menjalankan pembacaan OCR ke layar
              Konfirmasi.
            </p>
          </div>
          <span className="text-xs text-slate-500">5 foto asli tersedia</span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SAMPLE_STRIPS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isProcessing}
              onClick={() => handleSampleClick(sample)}
              className="group text-left bg-white border border-slate-200 hover:border-sky-600 disabled:opacity-60 rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer"
            >
              <div className="bg-slate-100 border-b border-slate-200 aspect-[16/5] overflow-hidden flex items-center justify-center p-2">
                <img
                  src={sample.assetPath}
                  alt={`Sampel strip ${sample.label}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-150"
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{sample.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{sample.subtitle}</p>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 whitespace-nowrap">
                  <span>Uji OCR</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
