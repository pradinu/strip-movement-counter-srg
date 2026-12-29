import { useMemo, useState } from 'react';
import { ChevronRight, Search, Trash2, AlertTriangle, FolderOpen } from 'lucide-react';
import { SavedFlightStrip } from '../types/fps';
import { warningCodeLabelId } from '../lib/fpsEngine';

type HistoryFilter = 'all' | 'confirmed' | 'unreviewed' | 'tg';

interface Props {
  strips: SavedFlightStrip[];
  loading: boolean;
  currentUserUid: string;
  onOpenStrip: (strip: SavedFlightStrip) => void;
  onDeleteStrip: (strip: SavedFlightStrip) => void;
  onGoCapture: () => void;
}

export function HistoryView({
  strips,
  loading,
  currentUserUid,
  onOpenStrip,
  onDeleteStrip,
  onGoCapture,
}: Props) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return strips.filter((s) => {
      if (filter === 'confirmed' && s.reviewStatus !== 'confirmed') return false;
      if (filter === 'unreviewed' && s.reviewStatus !== 'unreviewed') return false;
      if (filter === 'tg' && !s.isTouchAndGo) return false;
      if (q) {
        const hay = `${s.callsign} ${s.stripDateUtc} ${s.areaRemarks} ${s.createdByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [strips, searchTerm, filter]);

  const counts = useMemo(() => {
    let confirmed = 0;
    let unreviewed = 0;
    let tg = 0;
    for (const s of strips) {
      if (s.reviewStatus === 'confirmed') confirmed += 1;
      else unreviewed += 1;
      if (s.isTouchAndGo) tg += 1;
    }
    return { all: strips.length, confirmed, unreviewed, tg };
  }, [strips]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Riwayat Strip Tim
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Log bersama AirNav Semarang · {strips.length} strip tersimpan
          </p>
        </div>

        <div className="w-full sm:w-72 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari callsign atau tanggal…"
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* Interactive segmented filter controls */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto">
        {(
          [
            { key: 'all', label: `Semua (${counts.all})` },
            { key: 'confirmed', label: `Terkonfirmasi (${counts.confirmed})` },
            { key: 'unreviewed', label: `Perlu Tinjauan (${counts.unreviewed})` },
            { key: 'tg', label: `T/G (${counts.tg})` },
          ] as Array<{ key: HistoryFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="p-4 animate-pulse flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-32 bg-slate-200 rounded" />
                <div className="h-3 w-56 bg-slate-100 rounded" />
              </div>
              <div className="h-6 w-16 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            <FolderOpen className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900 mb-1">
            {strips.length === 0
              ? 'Belum ada strip yang tersimpan'
              : 'Tidak ada strip yang sesuai filter'}
          </p>
          <p className="text-xs text-slate-500 mb-5">
            {strips.length === 0
              ? 'Mulai pindai foto strip atau uji 5 sampel Semarang pada tab Pindai.'
              : 'Ubah kata kunci pencarian atau pilih tab filter lain.'}
          </p>
          {strips.length === 0 && (
            <button
              type="button"
              onClick={onGoCapture}
              className="min-h-[44px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Pindai Strip Pertama
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {filtered.map((s) => {
            const canDelete =
              s.createdByUid === currentUserUid || s.reviewStatus === 'unreviewed';
            const isConfirmingDelete = confirmDeleteId === s.id;

            return (
              <div key={s.id} className="p-4 sm:px-5 hover:bg-slate-50/70 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenStrip(s)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-base font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                        {s.callsign}
                      </span>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {s.stripDateUtc}
                      </span>
                      <span className="text-xs text-slate-300">·</span>
                      <span
                        className={`text-xs font-semibold ${
                          s.reviewStatus === 'confirmed'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {s.reviewStatus === 'confirmed' ? 'Terkonfirmasi' : 'Perlu Tinjauan'}
                      </span>
                      {s.isTouchAndGo && (
                        <>
                          <span className="text-xs text-slate-300">·</span>
                          <span className="text-xs font-semibold text-sky-700">T/G</span>
                        </>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span className="font-mono tabular-nums">
                        Rwy {s.runwayTakeoff || '—'}/{s.runwayLanding || '—'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono tabular-nums">
                        Kontak {s.firstContactUtc || '—'} UTC
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>Oleh {s.updatedByName}</span>
                    </div>

                    {s.warningCodes.length > 0 && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-800">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {s.warningCodes.map(warningCodeLabelId).join(' · ')}
                        </span>
                      </div>
                    )}
                  </button>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 leading-none">
                        {s.movementTotalCount}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                        {s.movementTakeoffCount} TO / {s.movementLandingCount} LD
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenStrip(s)}
                      aria-label={`Buka strip ${s.callsign}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-sky-700 hover:bg-sky-50 cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {canDelete && (
                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                    {isConfirmingDelete ? (
                      <>
                        <span className="text-xs text-red-700 font-medium mr-1">
                          Hapus strip ini dari log tim?
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteStrip(s);
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(s.id)}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 min-h-[32px] px-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
