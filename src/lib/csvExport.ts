import { HourlyBucket, SavedFlightStrip } from '../types/fps';
import { utcTimeToWibTime, warningCodeLabelId } from './fpsEngine';

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value ?? '');
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsvFile(filename: string, content: string): void {
  // UTF-8 BOM ensures Microsoft Excel opens Indonesian characters & columns cleanly
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportHourlySummaryCsv(
  buckets: HourlyBucket[],
  dateFilterLabel: string
): void {
  const headers = [
    'Filter Tanggal',
    'Jam UTC',
    'Jam WIB (UTC+7)',
    'Takeoff',
    'Landing',
    'Total Movement',
    'Movement T/G',
    'Estimasi Siklus T/G',
    'Jumlah Strip Aktif',
    'Daftar Callsign',
  ];

  const rows = buckets.map((b) => [
    dateFilterLabel,
    b.utcLabel,
    b.wibLabel,
    b.takeoffs,
    b.landings,
    b.totalMovements,
    b.touchAndGoMovements,
    b.estimatedTgCycles,
    b.stripIds.length,
    b.activeCallsigns.join(' | '),
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const safeDate = dateFilterLabel.replace(/[^a-zA-Z0-9_\-]/g, '_');
  downloadCsvFile(`FPS_Movement_PerJam_${safeDate}.csv`, csv);
}

export function exportStripEventsCsv(
  strips: SavedFlightStrip[],
  dateFilterLabel: string
): void {
  const headers = [
    'Status Review',
    'Tanggal UTC',
    'Callsign',
    'Tipe Pesawat',
    'T/G',
    'Jam Kontak UTC',
    'Runway Takeoff',
    'Runway Landing',
    'Jam Event UTC',
    'Jam Event WIB',
    'Jenis Event',
    'Hitungan Movement',
    'Total Movement Strip',
    'Peringatan',
    'Area / Catatan',
    'Disimpan Oleh',
  ];

  const rows: Array<Array<string | number>> = [];
  for (const s of strips) {
    const warningsText = s.warningCodes.map(warningCodeLabelId).join(' / ');
    if (s.eventDigests.length === 0) {
      rows.push([
        s.reviewStatus === 'confirmed' ? 'Terkonfirmasi' : 'Perlu Tinjauan',
        s.stripDateUtc,
        s.callsign,
        s.aircraftCategory === 'helicopter'
          ? 'Helikopter'
          : s.aircraftCategory === 'fixed_wing'
            ? 'Fixed-Wing'
            : 'Belum Ditentukan',
        s.isTouchAndGo ? 'Ya' : 'Tidak',
        s.firstContactUtc,
        s.runwayTakeoff,
        s.runwayLanding,
        '',
        '',
        '',
        0,
        s.movementTotalCount,
        warningsText,
        s.areaRemarks,
        s.updatedByName,
      ]);
      continue;
    }

    for (const digest of s.eventDigests) {
      const [timeUtc, evType] = digest.split('|');
      const countVal = evType === 'TAKEOFF' || evType === 'LANDING' ? 1 : 0;
      rows.push([
        s.reviewStatus === 'confirmed' ? 'Terkonfirmasi' : 'Perlu Tinjauan',
        s.stripDateUtc,
        s.callsign,
        s.aircraftCategory === 'helicopter'
          ? 'Helikopter'
          : s.aircraftCategory === 'fixed_wing'
            ? 'Fixed-Wing'
            : 'Belum Ditentukan',
        s.isTouchAndGo ? 'Ya' : 'Tidak',
        s.firstContactUtc,
        s.runwayTakeoff,
        s.runwayLanding,
        timeUtc || '',
        utcTimeToWibTime(timeUtc || ''),
        evType || '',
        countVal,
        s.movementTotalCount,
        warningsText,
        s.areaRemarks,
        s.updatedByName,
      ]);
    }
  }

  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const safeDate = dateFilterLabel.replace(/[^a-zA-Z0-9_\-]/g, '_');
  downloadCsvFile(`FPS_Detail_Event_${safeDate}.csv`, csv);
}
