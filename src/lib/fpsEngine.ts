import {
  EditableEvent,
  FIELD_LIMITS,
  HourlyBucket,
  SavedFlightStrip,
  StripEventType,
  StripHeader,
  StripWarning,
  WarningCode,
} from '../types/fps';

const EVENT_TYPE_SAME_MINUTE_RANK: Record<StripEventType, number> = {
  LANDING: 0, // Same minute rule: LANDING first!
  TAKEOFF: 1,
  ENGINE_START: 2,
  TAXI: 3,
  UNKNOWN: 4,
};

export function normalizeUtcTime(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed === 'UNREADABLE' || trimmed === '?') return 'UNREADABLE';
  const match = trimmed.match(/^(\d{1,2})[:.\s]?(\d{2})$/);
  if (!match) return 'UNREADABLE';
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return 'UNREADABLE';
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function timeToMinutes(timeUtc: string): number | null {
  const normalized = normalizeUtcTime(timeUtc);
  if (normalized === 'UNREADABLE') return null;
  const [h, m] = normalized.split(':').map(Number);
  return h * 60 + m;
}

export function utcHourToWibHour(utcHour: number): number {
  return (utcHour + 7) % 24;
}

export function formatHourRange(hour: number): string {
  const hh = String(((hour % 24) + 24) % 24).padStart(2, '0');
  return `${hh}:00–${hh}:59`;
}

export function utcTimeToWibTime(timeUtc: string): string {
  const mins = timeToMinutes(timeUtc);
  if (mins === null) return '—';
  const wibMins = (mins + 7 * 60) % (24 * 60);
  const h = Math.floor(wibMins / 60);
  const m = wibMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function enforceMandatoryUnknownRule(event: EditableEvent): EditableEvent {
  const rawUpper = (event.rawText || '').trim().toUpperCase();
  const matchesRestrictedToken =
    rawUpper === 'R' ||
    rawUpper === 'L' ||
    /^R[\s\-]?\d+/.test(rawUpper) ||
    /^L[\s\-]?\d+/.test(rawUpper);

  if (event.isCrossedOut || event.isLastMarkedTg || matchesRestrictedToken) {
    let reason = event.doubtReason;
    if (!reason) {
      if (event.isCrossedOut) {
        reason = 'Item dicoret pada strip — diklasifikasikan UNKNOWN.';
      } else if (event.isLastMarkedTg) {
        reason = 'Waktu terakhir bertanda pada strip T/G — diklasifikasikan UNKNOWN.';
      } else {
        reason = `Penanda "${event.rawText.trim()}" wajib diklasifikasikan UNKNOWN.`;
      }
    }
    return {
      ...event,
      eventType: 'UNKNOWN',
      isDoubtful: true,
      doubtReason: reason.slice(0, FIELD_LIMITS.doubtReasonMax),
    };
  }
  return event;
}

/**
 * Sorts events chronologically by UTC time.
 * Same-minute tie-breaker: LANDING first, then TAKEOFF, ENGINE_START, TAXI, UNKNOWN.
 * UNREADABLE timestamps are placed at the end preserving original order.
 */
export function sortEventsDeterministically(events: EditableEvent[]): EditableEvent[] {
  return [...events]
    .map((ev, index) => ({ ev, index, mins: timeToMinutes(ev.timeUtc) }))
    .sort((a, b) => {
      if (a.mins === null && b.mins === null) return a.index - b.index;
      if (a.mins === null) return 1;
      if (b.mins === null) return -1;
      if (a.mins !== b.mins) return a.mins - b.mins;
      const rankDiff =
        EVENT_TYPE_SAME_MINUTE_RANK[a.ev.eventType] - EVENT_TYPE_SAME_MINUTE_RANK[b.ev.eventType];
      if (rankDiff !== 0) return rankDiff;
      return a.index - b.index;
    })
    .map((item, sortOrder) => ({ ...item.ev, sortOrder }));
}

export function computeMovementCounts(events: EditableEvent[]) {
  let takeoffCount = 0;
  let landingCount = 0;
  let unknownCount = 0;
  let doubtfulCount = 0;

  for (const ev of events) {
    if (ev.eventType === 'TAKEOFF') takeoffCount += 1;
    else if (ev.eventType === 'LANDING') landingCount += 1;
    else if (ev.eventType === 'UNKNOWN') unknownCount += 1;

    if (ev.isDoubtful || ev.timeUtc.toUpperCase() === 'UNREADABLE') {
      doubtfulCount += 1;
    }
  }

  return {
    movementTakeoffCount: takeoffCount,
    movementLandingCount: landingCount,
    movementTotalCount: takeoffCount + landingCount,
    eventCount: events.length,
    unknownEventCount: unknownCount,
    doubtfulEventCount: doubtfulCount,
  };
}

export function buildEventDigests(events: EditableEvent[]): string[] {
  return events
    .slice(0, FIELD_LIMITS.maxEvents)
    .map((ev) => `${ev.timeUtc}|${ev.eventType}`.slice(0, 32));
}

export function detectStripWarnings(params: {
  stripId: string | null;
  header: StripHeader;
  events: EditableEvent[];
  imageFingerprint: string;
  existingStrips: SavedFlightStrip[];
}): StripWarning[] {
  const { stripId, header, events, imageFingerprint, existingStrips } = params;
  const warnings: StripWarning[] = [];

  // 1. Check unreadable header fields or events
  const unreadableHeaderFields: string[] = [];
  if (!header.callsign.trim() || header.callsign.toUpperCase() === 'UNREADABLE') {
    unreadableHeaderFields.push('Callsign');
  }
  if (!header.stripDateUtc.trim() || header.stripDateUtc.toUpperCase() === 'UNREADABLE') {
    unreadableHeaderFields.push('Tanggal UTC');
  }
  if (header.firstContactUtc.toUpperCase() === 'UNREADABLE') {
    unreadableHeaderFields.push('Jam Kontak');
  }
  if (header.runwayTakeoff.toUpperCase() === 'UNREADABLE') {
    unreadableHeaderFields.push('Runway Takeoff');
  }
  if (header.runwayLanding.toUpperCase() === 'UNREADABLE') {
    unreadableHeaderFields.push('Runway Landing');
  }

  const unreadableEvents = events.filter((e) => e.timeUtc.toUpperCase() === 'UNREADABLE');
  if (unreadableHeaderFields.length > 0 || unreadableEvents.length > 0) {
    warnings.push({
      code: 'UNREADABLE_FIELDS',
      severity: 'warn',
      title: 'Ada kolom atau jam tidak terbaca',
      message:
        unreadableHeaderFields.length > 0
          ? `Periksa manual: ${unreadableHeaderFields.join(', ')}${unreadableEvents.length ? ` serta ${unreadableEvents.length} kejadian berstempel UNREADABLE.` : '.'}`
          : `Terdapat ${unreadableEvents.length} kejadian dengan waktu UNREADABLE yang perlu diperiksa ulang pada foto strip.`,
      eventIds: unreadableEvents.map((e) => e.id),
    });
  }

  // 2. Check takeoff / landing alternation
  const sorted = sortEventsDeterministically(events);
  const flightMoves = sorted.filter((e) => e.eventType === 'TAKEOFF' || e.eventType === 'LANDING');
  const nonAlternatingIds: string[] = [];
  for (let i = 1; i < flightMoves.length; i++) {
    if (flightMoves[i].eventType === flightMoves[i - 1].eventType) {
      nonAlternatingIds.push(flightMoves[i - 1].id, flightMoves[i].id);
    }
  }
  if (nonAlternatingIds.length > 0) {
    const uniqueIds = Array.from(new Set(nonAlternatingIds));
    warnings.push({
      code: 'NON_ALTERNATING',
      severity: 'danger',
      title: 'Urutan TAKEOFF dan LANDING tidak berselang-seling',
      message:
        'Ditemukan dua kejadian sejenis secara berurutan. Pastikan tidak ada jam yang terlewat, salah posisi atas/bawah, atau salah tipe kejadian.',
      eventIds: uniqueIds,
    });
  }

  // 3. Check duplicate strip against team log
  const normalizedCallsign = header.callsign.trim().toUpperCase().replace(/\s+/g, '');
  const normalizedDate = header.stripDateUtc.trim().toUpperCase();
  const normalizedFc = normalizeUtcTime(header.firstContactUtc);

  const duplicateMatch = existingStrips.find((existing) => {
    if (stripId && existing.id === stripId) return false;
    if (
      imageFingerprint &&
      existing.imageFingerprint &&
      existing.imageFingerprint === imageFingerprint
    ) {
      return true;
    }
    const existingCs = existing.callsign.trim().toUpperCase().replace(/\s+/g, '');
    const sameCallsign =
      normalizedCallsign !== '' &&
      normalizedCallsign !== 'UNREADABLE' &&
      existingCs === normalizedCallsign;
    const sameDate =
      normalizedDate !== '' &&
      normalizedDate !== 'UNREADABLE' &&
      existing.stripDateUtc.trim().toUpperCase() === normalizedDate;
    if (!sameCallsign || !sameDate) return false;

    const existingFc = normalizeUtcTime(existing.firstContactUtc);
    if (normalizedFc !== 'UNREADABLE' && existingFc !== 'UNREADABLE' && normalizedFc === existingFc) {
      return true;
    }

    const currentTimes = new Set(
      events.map((e) => normalizeUtcTime(e.timeUtc)).filter((t) => t !== 'UNREADABLE')
    );
    const overlapCount = existing.eventDigests.reduce((acc, digest) => {
      const [t] = digest.split('|');
      return t && currentTimes.has(t) ? acc + 1 : acc;
    }, 0);
    return overlapCount >= 2;
  });

  if (duplicateMatch) {
    warnings.push({
      code: 'POSSIBLE_DUPLICATE',
      severity: 'danger',
      title: 'Strip berpotensi duplikat',
      message: `Mirip dengan strip tim yang sudah tersimpan: ${duplicateMatch.callsign} (${duplicateMatch.stripDateUtc}, jam kontak ${duplicateMatch.firstContactUtc || '—'} UTC, ${duplicateMatch.movementTotalCount} movement).`,
    });
  }

  // 4. Check doubtful / unknown events
  const unknownCount = events.filter((e) => e.eventType === 'UNKNOWN').length;
  if (unknownCount > 0) {
    warnings.push({
      code: 'HAS_UNKNOWN_EVENTS',
      severity: 'warn',
      title: `${unknownCount} item berstatus UNKNOWN`,
      message:
        'Item bertanda R, L, R-175, waktu terakhir bertanda pada T/G, atau coretan tidak dihitung sebagai movement sampai Anda memastikan sebaliknya.',
      eventIds: events.filter((e) => e.eventType === 'UNKNOWN').map((e) => e.id),
    });
  }

  const doubtfulEvents = events.filter((e) => e.isDoubtful && !e.reviewedByUser);
  if (doubtfulEvents.length > 0 && unreadableEvents.length === 0) {
    warnings.push({
      code: 'LOW_CONFIDENCE',
      severity: 'warn',
      title: `${doubtfulEvents.length} baris ditandai meragukan`,
      message: 'Tinjau baris berlatar kuning lembut di samping foto strip sebelum mengonfirmasi.',
      eventIds: doubtfulEvents.map((e) => e.id),
    });
  }

  return warnings;
}

export function extractWarningCodes(warnings: StripWarning[]): WarningCode[] {
  return Array.from(new Set(warnings.map((w) => w.code))).slice(0, FIELD_LIMITS.maxWarningCodes);
}

/**
 * Deterministic hourly aggregation (UTC & WIB) strictly from CONFIRMED strips.
 */
export function buildHourlyReport(confirmedStrips: SavedFlightStrip[]): {
  buckets: HourlyBucket[];
  totals: {
    takeoffs: number;
    landings: number;
    movements: number;
    tgMovements: number;
    tgStrips: number;
    regularStrips: number;
    peakBucket: HourlyBucket | null;
  };
} {
  const map = new Map<
    number,
    {
      takeoffs: number;
      landings: number;
      tgMovements: number;
      callsigns: Set<string>;
      stripIds: Set<string>;
    }
  >();

  let totalTakeoffs = 0;
  let totalLandings = 0;
  let totalTgMovements = 0;
  let tgStrips = 0;
  let regularStrips = 0;

  for (const strip of confirmedStrips) {
    if (strip.isTouchAndGo) tgStrips += 1;
    else regularStrips += 1;

    for (const digest of strip.eventDigests) {
      const [rawTime, rawType] = digest.split('|');
      if (rawType !== 'TAKEOFF' && rawType !== 'LANDING') continue;
      const mins = timeToMinutes(rawTime || '');
      if (mins === null) continue;
      const hourUtc = Math.floor(mins / 60);

      let entry = map.get(hourUtc);
      if (!entry) {
        entry = {
          takeoffs: 0,
          landings: 0,
          tgMovements: 0,
          callsigns: new Set<string>(),
          stripIds: new Set<string>(),
        };
        map.set(hourUtc, entry);
      }

      if (rawType === 'TAKEOFF') {
        entry.takeoffs += 1;
        totalTakeoffs += 1;
      } else {
        entry.landings += 1;
        totalLandings += 1;
      }

      if (strip.isTouchAndGo) {
        entry.tgMovements += 1;
        totalTgMovements += 1;
      }
      entry.callsigns.add(strip.callsign);
      entry.stripIds.add(strip.id);
    }
  }

  const buckets: HourlyBucket[] = Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hourUtc, entry]) => ({
      hourUtc,
      utcLabel: formatHourRange(hourUtc),
      wibLabel: formatHourRange(utcHourToWibHour(hourUtc)),
      takeoffs: entry.takeoffs,
      landings: entry.landings,
      totalMovements: entry.takeoffs + entry.landings,
      touchAndGoMovements: entry.tgMovements,
      estimatedTgCycles: Math.floor(entry.tgMovements / 2),
      activeCallsigns: Array.from(entry.callsigns),
      stripIds: Array.from(entry.stripIds),
    }));

  const peakBucket =
    buckets.length > 0
      ? buckets.reduce((best, curr) =>
          curr.totalMovements > best.totalMovements ? curr : best
        )
      : null;

  return {
    buckets,
    totals: {
      takeoffs: totalTakeoffs,
      landings: totalLandings,
      movements: totalTakeoffs + totalLandings,
      tgMovements: totalTgMovements,
      tgStrips,
      regularStrips,
      peakBucket,
    },
  };
}

export function sanitizeHeaderForSave(header: StripHeader): StripHeader {
  return {
    callsign: (header.callsign.trim() || 'UNREADABLE').slice(0, FIELD_LIMITS.callsignMax),
    stripDateUtc: (header.stripDateUtc.trim() || 'UNREADABLE').slice(0, FIELD_LIMITS.stripDateUtcMax),
    firstContactUtc: header.firstContactUtc.trim().slice(0, FIELD_LIMITS.timeMax),
    runwayTakeoff: header.runwayTakeoff.trim().slice(0, FIELD_LIMITS.runwayMax),
    runwayLanding: header.runwayLanding.trim().slice(0, FIELD_LIMITS.runwayMax),
    isTouchAndGo: Boolean(header.isTouchAndGo),
    aircraftCategory: header.aircraftCategory,
    areaRemarks: header.areaRemarks.trim().slice(0, FIELD_LIMITS.areaRemarksMax),
  };
}

export function eventTypeLabelId(type: StripEventType): string {
  switch (type) {
    case 'TAKEOFF':
      return 'Takeoff';
    case 'LANDING':
      return 'Landing';
    case 'ENGINE_START':
      return 'Mesin Nyala';
    case 'TAXI':
      return 'Taxi';
    case 'UNKNOWN':
      return 'Unknown';
  }
}

export function warningCodeLabelId(code: WarningCode): string {
  switch (code) {
    case 'NON_ALTERNATING':
      return 'Urutan tak berselang';
    case 'POSSIBLE_DUPLICATE':
      return 'Potensi duplikat';
    case 'UNREADABLE_FIELDS':
      return 'Ada teks tak terbaca';
    case 'HAS_UNKNOWN_EVENTS':
      return 'Ada item UNKNOWN';
    case 'LOW_CONFIDENCE':
      return 'Perlu cek visual';
  }
}
