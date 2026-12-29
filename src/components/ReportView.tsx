import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import { DeepAnalysisResult, SavedFlightStrip } from '../types/fps';
import { buildHourlyReport, warningCodeLabelId } from '../lib/fpsEngine';
import { exportHourlySummaryCsv, exportStripEventsCsv } from '../lib/csvExport';

interface Props {
  strips: SavedFlightStrip[];
  loading: boolean;
  onOpenStrip: (strip: SavedFlightStrip) => void;
  onNotify: (msg: string) => void;
}

export function ReportView({ strips, loading, onOpenStrip, onNotify }: Props) {
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<DeepAnalysisResult | null>(null);
  const [showThoughts, setShowThoughts] = useState(false);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    strips.forEach((s) => {
      if (s.stripDateUtc && s.stripDateUtc !== 'UNREADABLE') {
        set.add(s.stripDateUtc);
      }
    });
    return Array.from(set).sort().reverse();
  }, [strips]);

  const scopedStrips = useMemo(() => {
    if (dateFilter === 'ALL') return strips;
    return strips.filter((s) => s.stripDateUtc === dateFilter);
  }, [strips, dateFilter]);

  const confirmedStrips = useMemo(
    () => scopedStrips.filter((s) => s.reviewStatus === 'confirmed'),
    [scopedStrips]
  );

  const unreviewedStrips = useMemo(
    () =>
      scopedStrips.filter(
        (s) => s.reviewStatus === 'unreviewed' || s.hasWarnings || s.doubtfulEventCount > 0
      ),
    [scopedStrips]
  );

  const report = useMemo(() => buildHourlyReport(confirmedStrips), [confirmedStrips]);

  const aircraftBreakdown = useMemo(() => {
    let heliMoves = 0;
    let fixedMoves = 0;
    let unknownMoves = 0;
    for (const s of confirmedStrips) {
      if (s.aircraftCategory === 'helicopter') heliMoves += s.movementTotalCount;
      else if (s.aircraftCategory === 'fixed_wing') fixedMoves += s.movementTotalCount;
      else unknownMoves += s.movementTotalCount;
    }
    return { heliMoves, fixedMoves, unknownMoves };
  }, [confirmedStrips]);

  const chartData = useMemo(
    () =>
      report.buckets.map((b) => ({
        label: `${String(b.hourUtc).padStart(2, '0')}Z`,
        utc: b.utcLabel,
        wib: b.wibLabel,
        Takeoff: b.takeoffs,
        Landing: b.landings,
        total: b.totalMovements,
      })),
    [report.buckets]
  );

  const dateLabel = dateFilter === 'ALL' ? 'Semua Tanggal' : dateFilter;

  const handleExportHourly = () => {
    if (report.buckets.length === 0) {
      onNotify('Belum ada data terkonfirmasi untuk diekspor.');
      return;
    }
    exportHourlySummaryCsv(report.buckets, dateLabel);
    onNotify('CSV ringkasan per jam berhasil diunduh.');
  };

  const handleExportDetails = () => {
    if (scopedStrips.length === 0) {
      onNotify('Belum ada strip untuk diekspor.');
      return;
    }
    exportStripEventsCsv(scopedStrips, dateLabel);
    onNotify('CSV rincian event berhasil diunduh.');
  };

  const handleRunDeepAnalysis = async () => {
    if (confirmedStrips.length === 0 && scopedStrips.length === 0) {
      setAnalysisError('Belum ada data strip yang dapat dianalisis.');
      return;
    }
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const response = await fetch('/api/analyze-traffic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateFilterLabel: dateLabel,
          totals: {
            takeoffs: report.totals.takeoffs,
            landings: report.totals.landings,
            movements: report.totals.movements,
            tgMovements: report.totals.tgMovements,
            tgStrips: report.totals.tgStrips,
            regularStrips: report.totals.regularStrips,
          },
          unreviewedCount: scopedStrips.filter((s) => s.reviewStatus === 'unreviewed').length,
          buckets: report.buckets.map((b) => ({
            utcLabel: b.utcLabel,
            wibLabel: b.wibLabel,
            takeoffs: b.takeoffs,
            landings: b.landings,
            totalMovements: b.totalMovements,
            touchAndGoMovements: b.touchAndGoMovements,
            estimatedTgCycles: b.estimatedTgCycles,
            activeCallsigns: b.activeCallsigns.slice(0, 50),
          })),
          stripsSummary: scopedStrips.slice(0, 150).map((s) => ({
            callsign: s.callsign,
            stripDateUtc: s.stripDateUtc,
            isTouchAndGo: s.isTouchAndGo,
            aircraftCategory: s.aircraftCategory,
            reviewStatus: s.reviewStatus,
            movementTotalCount: s.movementTotalCount,
            unknownEventCount: s.unknownEventCount,
            warningCodes: s.warningCodes.slice(0, 10),
          })),
        }),
      });
      const body = (await response.json()) as DeepAnalysisResult & { error?: string };
      if (!response.ok) {
        throw new Error(body?.error || `Analisis gagal (HTTP ${response.status}).`);
      }
      setAnalysisResult(body);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalysisLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Laporan Pergerakan Per Jam
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Hitungan resmi hanya dari strip terkonfirmasi (Takeoff = 1, Landing = 1) · UTC &amp; WIB (UTC+7)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter tanggal laporan"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          >
            <option value="ALL">Semua Tanggal ({strips.length} strip)</option>
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportHourly}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Per Jam</span>
          </button>

          <button
            type="button"
            onClick={handleExportDetails}
            className="min-h-[42px] px-3.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>CSV Detail Event</span>
          </button>
        </div>
      </div>

      {/* KPI Summary row */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Movement</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {loading ? '—' : report.totals.movements}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            dari {confirmedStrips.length} strip terkonfirmasi
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Takeoff / Landing</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-1.5">
            {loading ? '—' : `${report.totals.takeoffs} / ${report.totals.landings}`}
          </p>
          <p className="text-[11px] text-slate-500 mt-1.5">Takeoff · Landing</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Movement T/G</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {loading ? '—' : report.totals.tgMovements}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {report.totals.tgStrips} strip T/G · {report.totals.regularStrips} reguler
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Jam Puncak</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1.5 leading-tight">
            {report.totals.peakBucket ? report.totals.peakBucket.utcLabel : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {report.totals.peakBucket
              ? `WIB ${report.totals.peakBucket.wibLabel} · ${report.totals.peakBucket.totalMovements} mov`
              : 'Belum ada data'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">Perlu Tinjauan</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {loading ? '—' : unreviewedStrips.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Belum dikonfirmasi / ada peringatan
          </p>
        </div>
      </section>

      {/* Hourly Traffic Chart */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Grafik Pergerakan per Jam (UTC)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perbandingan volume Takeoff dan Landing pada setiap slot jam
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Fixed-Wing: {aircraftBreakdown.fixedMoves} · Heli: {aircraftBreakdown.heliMoves} · Belum diset: {aircraftBreakdown.unknownMoves}
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Konfirmasi minimal satu strip untuk menampilkan grafik trafik per jam.
          </div>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => [String(value), String(name)]}
                  labelFormatter={(_label, payload) => {
                    const row = payload?.[0]?.payload as { utc?: string; wib?: string } | undefined;
                    return row ? `${row.utc} UTC  /  ${row.wib} WIB` : '';
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Takeoff" stackId="mov" fill="#0369a1" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Landing" stackId="mov" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Hourly Table UTC & WIB */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Tabel Rekapitulasi per Jam (UTC &amp; WIB)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            WIB dihitung otomatis UTC+7 untuk memudahkan pelaporan manajemen lokal
          </p>
        </div>

        {report.buckets.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Belum ada pergerakan terkonfirmasi pada filter tanggal ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 text-left">
                  <th className="py-3 px-4">Jam UTC</th>
                  <th className="py-3 px-4">Jam WIB</th>
                  <th className="py-3 px-4 text-right">Takeoff</th>
                  <th className="py-3 px-4 text-right">Landing</th>
                  <th className="py-3 px-4 text-right">Total Mov</th>
                  <th className="py-3 px-4 text-right">Mov T/G</th>
                  <th className="py-3 px-4">Callsign Aktif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.buckets.map((b) => (
                  <tr key={b.hourUtc} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {b.utcLabel}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {b.wibLabel}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-sky-800">
                      {b.takeoffs}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-emerald-800">
                      {b.landings}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right font-bold text-slate-900">
                      {b.totalMovements}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700">
                      {b.touchAndGoMovements}
                      {b.estimatedTgCycles > 0 && (
                        <span className="text-[11px] text-slate-500 ml-1">
                          (~{b.estimatedTgCycles}×)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[240px] truncate">
                      {b.activeCallsigns.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <td className="py-3 px-4" colSpan={2}>
                    Total Terkonfirmasi
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-sky-800">
                    {report.totals.takeoffs}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-emerald-800">
                    {report.totals.landings}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right font-bold">
                    {report.totals.movements}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">
                    {report.totals.tgMovements}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500">
                    {confirmedStrips.length} strip aktif
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Deep Analysis (High Thinking) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Brain className="w-4 h-4 text-sky-700 shrink-0" />
              <span>Analisis Mendalam Kepadatan Trafik</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Menyusun argumen eksekutif bagi manajemen untuk membuktikan kepadatan aktual AirNav
              Semarang dibanding asumsi flight plan tunggal, menggunakan mode penalaran tinggi.
            </p>
          </div>
          <button
            type="button"
            disabled={analysisLoading || scopedStrips.length === 0}
            onClick={handleRunDeepAnalysis}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            {analysisLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menganalisis…</span>
              </>
            ) : (
              <>
                <Brain className="w-4 h-4" />
                <span>Buat Analisis Eksekutif</span>
              </>
            )}
          </button>
        </div>

        {analysisError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
          >
            {analysisError}
          </div>
        )}

        {analysisResult && (
          <div className="border-t border-slate-200 pt-4 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{analysisResult.headline}</h3>
              <p className="text-sm text-slate-700 leading-relaxed mt-1.5">
                {analysisResult.executiveSummary}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-4 text-sm">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-semibold text-slate-900 mb-1.5">Analisis Jam Puncak</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {analysisResult.peakWindowAnalysis}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-semibold text-slate-900 mb-1.5">
                  Bukti Dampak Touch &amp; Go
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {analysisResult.tgImpactProof}
                </p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {analysisResult.anomalyNotes.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-900 mb-1.5">
                    Catatan Anomali &amp; Audit
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 leading-relaxed">
                    {analysisResult.anomalyNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
              {analysisResult.recommendations.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-900 mb-1.5">
                    Rekomendasi Operasional
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 leading-relaxed">
                    {analysisResult.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {analysisResult.thoughtSummary && (
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowThoughts((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {showThoughts ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>{showThoughts ? 'Sembunyikan' : 'Lihat'} Ringkasan Penalaran</span>
                </button>
                {showThoughts && (
                  <p className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                    {analysisResult.thoughtSummary}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unreviewed / flagged items list */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Item Belum Ditinjau &amp; Peringatan ({unreviewedStrips.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Strip berstatus Perlu Tinjauan tidak masuk hitungan resmi sebelum dikonfirmasi petugas
          </p>
        </div>

        {unreviewedStrips.length === 0 ? (
          <div className="p-6 text-center text-sm text-emerald-800 bg-emerald-50/40">
            Semua strip pada filter tanggal ini sudah ditinjau tanpa peringatan tertunda.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {unreviewedStrips.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenStrip(s)}
                className="w-full px-4 sm:px-6 py-3.5 hover:bg-amber-50/50 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-bold text-slate-900">{s.callsign}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {s.stripDateUtc}
                    </span>
                    <span className="text-xs font-semibold text-amber-800">
                      {s.reviewStatus === 'unreviewed' ? 'Belum Dikonfirmasi' : 'Ada Catatan'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span className="truncate">
                      {s.warningCodes.length > 0
                        ? s.warningCodes.map(warningCodeLabelId).join(' · ')
                        : `${s.doubtfulEventCount} baris ditandai meragukan`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-sky-700 whitespace-nowrap">
                    Tinjau
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
