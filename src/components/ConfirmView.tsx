import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Plus,
  Trash2,
  Clock,
  BookOpen,
} from 'lucide-react';
import {
  ALLOWED_EVENT_TYPES,
  AircraftCategory,
  DraftReviewSession,
  EditableEvent,
  ReviewStatus,
  SavedFlightStrip,
  StripEventType,
  StripHeader,
} from '../types/fps';
import {
  computeMovementCounts,
  detectStripWarnings,
  enforceMandatoryUnknownRule,
  eventTypeLabelId,
  extractWarningCodes,
  normalizeUtcTime,
  sortEventsDeterministically,
  utcTimeToWibTime,
} from '../lib/fpsEngine';
import { ZoomableStripViewer } from './ZoomableStripViewer';

interface Props {
  draft: DraftReviewSession | null;
  existingStrips: SavedFlightStrip[];
  isSaving: boolean;
  onUpdateDraft: (next: DraftReviewSession) => void;
  onSave: (reviewStatus: ReviewStatus, warningCodes: ReturnType<typeof extractWarningCodes>) => void;
  onDiscard: () => void;
  onGoCapture: () => void;
  onOpenGuide: () => void;
}

export function ConfirmView({
  draft,
  existingStrips,
  isSaving,
  onUpdateDraft,
  onSave,
  onDiscard,
  onGoCapture,
  onOpenGuide,
}: Props) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTime, setNewTime] = useState('');
  const [newType, setNewType] = useState<StripEventType>('TAKEOFF');
  const [newRawText, setNewRawText] = useState('');
  const [newSourceCell, setNewSourceCell] = useState('Tambahan manual');

  const warnings = useMemo(() => {
    if (!draft) return [];
    return detectStripWarnings({
      stripId: draft.stripId,
      header: draft.header,
      events: draft.events,
      imageFingerprint: draft.imageFingerprint,
      existingStrips,
    });
  }, [draft, existingStrips]);

  const warningEventIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of warnings) {
      if (w.eventIds) {
        w.eventIds.forEach((id) => ids.add(id));
      }
    }
    return ids;
  }, [warnings]);

  const nonAlternatingIds = useMemo(() => {
    const ids = new Set<string>();
    warnings
      .filter((w) => w.code === 'NON_ALTERNATING')
      .forEach((w) => w.eventIds?.forEach((id) => ids.add(id)));
    return ids;
  }, [warnings]);

  const counts = useMemo(
    () => (draft ? computeMovementCounts(draft.events) : null),
    [draft]
  );

  if (!draft || !counts) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-6">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
          <Clock className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900 mb-1.5">
          Belum Ada Strip yang Sedang Dikonfirmasi
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-5">
          Ambil foto strip baru, pilih salah satu dari 5 sampel Semarang, atau buka strip dari tab
          Riwayat untuk mulai meninjau.
        </p>
        <button
          type="button"
          onClick={onGoCapture}
          className="min-h-[44px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Ke Halaman Pindai Strip
        </button>
      </div>
    );
  }

  const updateHeader = <K extends keyof StripHeader>(key: K, value: StripHeader[K]) => {
    onUpdateDraft({
      ...draft,
      header: {
        ...draft.header,
        [key]: value,
      },
    });
  };

  const updateEvent = (id: string, patch: Partial<EditableEvent>) => {
    const nextEvents = draft.events.map((ev) => {
      if (ev.id !== id) return ev;
      const merged = { ...ev, ...patch };
      if ('isCrossedOut' in patch || 'isLastMarkedTg' in patch) {
        return enforceMandatoryUnknownRule(merged);
      }
      return merged;
    });
    onUpdateDraft({
      ...draft,
      events: nextEvents,
    });
  };

  const handleSortEvents = () => {
    const normalized = draft.events.map((ev) => ({
      ...ev,
      timeUtc: ev.timeUtc.toUpperCase() === 'UNREADABLE' ? 'UNREADABLE' : normalizeUtcTime(ev.timeUtc),
    }));
    onUpdateDraft({
      ...draft,
      events: sortEventsDeterministically(normalized),
    });
  };

  const handleDeleteEvent = (id: string) => {
    onUpdateDraft({
      ...draft,
      events: draft.events.filter((ev) => ev.id !== id),
    });
  };

  const handleAddEvent = () => {
    const cleanTime = normalizeUtcTime(newTime);
    const added: EditableEvent = enforceMandatoryUnknownRule({
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timeUtc: cleanTime,
      eventType: newType,
      rawText: newRawText.trim() || newTime.trim(),
      sourceCell: newSourceCell.trim() || 'Tambahan manual',
      isDoubtful: cleanTime === 'UNREADABLE',
      doubtReason: cleanTime === 'UNREADABLE' ? 'Jam belum diisi atau format tidak valid.' : '',
      isCrossedOut: false,
      isLastMarkedTg: false,
      reviewedByUser: true,
      sortOrder: draft.events.length,
    });
    onUpdateDraft({
      ...draft,
      events: sortEventsDeterministically([...draft.events, added]),
    });
    setNewTime('');
    setNewRawText('');
    setShowAddForm(false);
  };

  const handleMarkAllReviewed = () => {
    onUpdateDraft({
      ...draft,
      events: draft.events.map((ev) => ({
        ...ev,
        reviewedByUser: true,
      })),
    });
  };

  const warningCodes = extractWarningCodes(warnings);

  return (
    <div className="space-y-5 pb-28 lg:pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-sky-700 mb-0.5">
            Langkah 2 dari 3 · Verifikasi Visual &amp; Kejadian
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Konfirmasi Strip: {draft.header.callsign || 'UNREADABLE'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {draft.stripId ? 'Mengedit strip tersimpan' : 'Strip baru dari hasil OCR'}
            <span className="mx-1.5">·</span>
            <span>{draft.header.isTouchAndGo ? 'Mode Touch & Go (T/G)' : 'Penerbangan Reguler'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Panduan</span>
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            Batalkan
          </button>
        </div>
      </div>

      {/* Deterministic live movement summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        <div className="pt-0">
          <p className="text-xs text-slate-500">Total Movement</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {counts.movementTotalCount}
          </p>
          <p className="text-[11px] text-slate-500">Takeoff + Landing</p>
        </div>
        <div className="pt-2 sm:pt-0 sm:pl-4">
          <p className="text-xs text-slate-500">Takeoff</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-0.5">
            {counts.movementTakeoffCount}
          </p>
          <p className="text-[11px] text-slate-500">1 per kejadian</p>
        </div>
        <div className="pt-2 sm:pt-0 sm:pl-4">
          <p className="text-xs text-slate-500">Landing</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {counts.movementLandingCount}
          </p>
          <p className="text-[11px] text-slate-500">1 per kejadian</p>
        </div>
        <div className="pt-2 sm:pt-0 sm:pl-4">
          <p className="text-xs text-slate-500">Unknown / Ragu</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
            {counts.unknownEventCount}
          </p>
          <p className="text-[11px] text-slate-500">{counts.doubtfulEventCount} baris ditandai</p>
        </div>
      </div>

      {/* Main split: sticky photo on mobile, side-by-side 2-col on lg desktop */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <ZoomableStripViewer
            imageUrl={draft.imageUrl}
            altText={`Foto strip ${draft.header.callsign}`}
            compactMobile
          />

          {draft.ocrSummaryNote && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">Catatan OCR: </span>
              {draft.ocrSummaryNote}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="space-y-2.5" role="alert">
              {warnings.map((w) => (
                <div
                  key={w.code}
                  className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs leading-relaxed ${
                    w.severity === 'danger'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      w.severity === 'danger' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">{w.title}</p>
                    <p className="mt-0.5 opacity-90">{w.message}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-5">
          {/* Header fields */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3.5">
              Identitas &amp; Kolom Header Strip
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Callsign / Registrasi</span>
                <input
                  type="text"
                  value={draft.header.callsign}
                  onChange={(e) => updateHeader('callsign', e.target.value)}
                  placeholder="Misal: HA 5176 atau UNREADABLE"
                  className={`mt-1 w-full min-h-[42px] px-3 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-sky-600 ${
                    draft.header.callsign.toUpperCase() === 'UNREADABLE'
                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Tanggal Strip (UTC)</span>
                <input
                  type="text"
                  value={draft.header.stripDateUtc}
                  onChange={(e) => updateHeader('stripDateUtc', e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className={`mt-1 w-full min-h-[42px] px-3 rounded-xl border text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-600 ${
                    draft.header.stripDateUtc.toUpperCase() === 'UNREADABLE'
                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Jam Mulai Kontak (UTC)</span>
                <input
                  type="text"
                  value={draft.header.firstContactUtc}
                  onChange={(e) => updateHeader('firstContactUtc', e.target.value)}
                  placeholder="HH:mm"
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Kategori Pesawat</span>
                <select
                  value={draft.header.aircraftCategory}
                  onChange={(e) =>
                    updateHeader('aircraftCategory', e.target.value as AircraftCategory)
                  }
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                >
                  <option value="unknown">Belum Ditentukan</option>
                  <option value="fixed_wing">Fixed-Wing</option>
                  <option value="helicopter">Helikopter</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Runway Takeoff (Atas)</span>
                <input
                  type="text"
                  value={draft.header.runwayTakeoff}
                  onChange={(e) => updateHeader('runwayTakeoff', e.target.value)}
                  placeholder="13 atau 31"
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Runway Landing / T/G (Bawah)</span>
                <input
                  type="text"
                  value={draft.header.runwayLanding}
                  onChange={(e) => updateHeader('runwayLanding', e.target.value)}
                  placeholder="31 atau T/G"
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </label>
            </div>

            <div className="mt-3.5 grid sm:grid-cols-12 gap-3.5 items-center">
              <label className="sm:col-span-8 block">
                <span className="text-xs font-medium text-slate-600">Area &amp; Catatan Kanan</span>
                <input
                  type="text"
                  value={draft.header.areaRemarks}
                  onChange={(e) => updateHeader('areaRemarks', e.target.value)}
                  placeholder="Misal: SW · R 08.26 L 08.39"
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </label>

              <label className="sm:col-span-4 flex items-center gap-2.5 pt-2 sm:pt-5 cursor-pointer select-none min-h-[44px]">
                <input
                  type="checkbox"
                  checked={draft.header.isTouchAndGo}
                  onChange={(e) => updateHeader('isTouchAndGo', e.target.checked)}
                  className="w-4 h-4 accent-sky-700 rounded cursor-pointer"
                />
                <span className="text-sm font-medium text-slate-800">Strip Touch &amp; Go</span>
              </label>
            </div>
          </section>

          {/* Editable events list */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daftar Kejadian ({draft.events.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Urut waktu UTC (menit sama: Landing lebih dulu)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSortEvents}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>Urutkan</span>
                </button>
                <button
                  type="button"
                  onClick={handleMarkAllReviewed}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Tandai Semua Dicek</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="min-h-[38px] px-3 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-sky-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>
            </div>

            {showAddForm && (
              <div className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-medium text-slate-600">Jam UTC</span>
                  <input
                    type="text"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    placeholder="06:45"
                    className="mt-1 w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-medium text-slate-600">Tipe</span>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as StripEventType)}
                    className="mt-1 w-full min-h-[40px] px-2 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    {ALLOWED_EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {eventTypeLabelId(t)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="sm:col-span-4 block">
                  <span className="text-[11px] font-medium text-slate-600">Teks Asli / Sel</span>
                  <input
                    type="text"
                    value={newRawText}
                    onChange={(e) => setNewRawText(e.target.value)}
                    placeholder="Misal: 06.45"
                    className="mt-1 w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                </label>
                <div className="sm:col-span-2 flex gap-2">
                  <button
                    type="button"
                    onClick={handleAddEvent}
                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Tambah
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {draft.events.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Belum ada kejadian. Klik <strong>Tambah Baris</strong> untuk memasukkan waktu
                  secara manual.
                </div>
              ) : (
                draft.events.map((ev, idx) => {
                  const isConflict = nonAlternatingIds.has(ev.id);
                  const isHighlighted =
                    isConflict ||
                    warningEventIds.has(ev.id) ||
                    ev.isDoubtful ||
                    ev.timeUtc.toUpperCase() === 'UNREADABLE' ||
                    ev.eventType === 'UNKNOWN';

                  return (
                    <div
                      key={ev.id}
                      className={`p-3.5 sm:px-5 transition-colors ${
                        isConflict
                          ? 'bg-red-50/70'
                          : isHighlighted && !ev.reviewedByUser
                            ? 'bg-amber-50/70'
                            : 'bg-white hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="grid grid-cols-12 gap-2.5 items-center">
                        <div className="col-span-4 sm:col-span-3">
                          <label className="sr-only">Jam UTC baris {idx + 1}</label>
                          <input
                            type="text"
                            value={ev.timeUtc}
                            onChange={(e) =>
                              updateEvent(ev.id, {
                                timeUtc: e.target.value,
                                isDoubtful:
                                  e.target.value.trim().toUpperCase() === 'UNREADABLE'
                                    ? true
                                    : ev.isDoubtful,
                              })
                            }
                            placeholder="HH:mm"
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                          />
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 pl-0.5">
                            WIB: {utcTimeToWibTime(ev.timeUtc)}
                          </p>
                        </div>

                        <div className="col-span-6 sm:col-span-4">
                          <label className="sr-only">Tipe kejadian baris {idx + 1}</label>
                          <select
                            value={ev.eventType}
                            onChange={(e) =>
                              updateEvent(ev.id, {
                                eventType: e.target.value as StripEventType,
                              })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                          >
                            {ALLOWED_EVENT_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {eventTypeLabelId(t)}
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate pl-0.5">
                            {ev.sourceCell || '—'}
                            {ev.rawText ? ` · "${ev.rawText}"` : ''}
                          </p>
                        </div>

                        <div className="col-span-2 sm:col-span-5 flex items-center justify-end gap-1.5">
                          <label className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-700 min-h-[40px] px-2 cursor-pointer select-none whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={ev.reviewedByUser}
                              onChange={(e) =>
                                updateEvent(ev.id, { reviewedByUser: e.target.checked })
                              }
                              className="w-4 h-4 accent-emerald-700 cursor-pointer"
                            />
                            <span>Dicek</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => handleDeleteEvent(ev.id)}
                            aria-label={`Hapus kejadian baris ${idx + 1}`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2 text-slate-600">
                          {isConflict && (
                            <span className="font-semibold text-red-700">
                              Konflik urutan Takeoff/Landing
                            </span>
                          )}
                          {ev.timeUtc.toUpperCase() === 'UNREADABLE' && (
                            <span className="font-semibold text-amber-800">
                              Jam UNREADABLE — cek foto
                            </span>
                          )}
                          {ev.isCrossedOut && (
                            <span className="font-semibold text-amber-800">Dicoret</span>
                          )}
                          {ev.isLastMarkedTg && (
                            <span className="font-semibold text-amber-800">
                              Waktu terakhir bertanda T/G
                            </span>
                          )}
                          {ev.doubtReason && (
                            <span className="text-slate-600">{ev.doubtReason}</span>
                          )}
                        </div>

                        <label className="sm:hidden inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={ev.reviewedByUser}
                            onChange={(e) =>
                              updateEvent(ev.id, { reviewedByUser: e.target.checked })
                            }
                            className="w-4 h-4 accent-emerald-700"
                          />
                          <span>Sudah dicek</span>
                        </label>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Action bar */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onSave('unreviewed', warningCodes)}
              className="flex-1 min-h-[48px] px-4 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-950 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Simpan sebagai Perlu Tinjauan
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onSave('confirmed', warningCodes)}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isSaving ? 'Menyimpan…' : 'Konfirmasi & Simpan ke Laporan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
