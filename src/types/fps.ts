export type StripEventType = 'TAKEOFF' | 'LANDING' | 'ENGINE_START' | 'TAXI' | 'UNKNOWN';

export type ReviewStatus = 'confirmed' | 'unreviewed';

export type AircraftCategory = 'fixed_wing' | 'helicopter' | 'unknown';

export type WarningCode =
  | 'NON_ALTERNATING'
  | 'POSSIBLE_DUPLICATE'
  | 'UNREADABLE_FIELDS'
  | 'HAS_UNKNOWN_EVENTS'
  | 'LOW_CONFIDENCE';

export const WORKSPACE_ID = 'airnav-semarang-fps' as const;
export const VISIBILITY_SCOPE = 'team' as const;

export const DOC_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export const FIELD_LIMITS = {
  callsignMax: 40,
  stripDateUtcMax: 20,
  timeMax: 16,
  runwayMax: 16,
  areaRemarksMax: 240,
  fingerprintMax: 80,
  sampleAssetPathMax: 160,
  rawTextMax: 120,
  sourceCellMax: 80,
  doubtReasonMax: 200,
  displayNameMax: 80,
  maxEvents: 80,
  maxWarningCodes: 10,
} as const;

export const ALLOWED_EVENT_TYPES: StripEventType[] = [
  'TAKEOFF',
  'LANDING',
  'ENGINE_START',
  'TAXI',
  'UNKNOWN',
];

export const ALLOWED_WARNING_CODES: WarningCode[] = [
  'NON_ALTERNATING',
  'POSSIBLE_DUPLICATE',
  'UNREADABLE_FIELDS',
  'HAS_UNKNOWN_EVENTS',
  'LOW_CONFIDENCE',
];

export interface EditableEvent {
  id: string;
  timeUtc: string; // "HH:mm" or "UNREADABLE"
  eventType: StripEventType;
  rawText: string;
  sourceCell: string;
  isDoubtful: boolean;
  doubtReason: string;
  isCrossedOut: boolean;
  isLastMarkedTg: boolean;
  reviewedByUser: boolean;
  sortOrder: number;
}

export interface StripHeader {
  callsign: string;
  stripDateUtc: string; // "YYYY-MM-DD" or "UNREADABLE"
  firstContactUtc: string; // "HH:mm", "", or "UNREADABLE"
  runwayTakeoff: string;
  runwayLanding: string;
  isTouchAndGo: boolean;
  aircraftCategory: AircraftCategory;
  areaRemarks: string;
}

export interface StripWarning {
  code: WarningCode;
  severity: 'warn' | 'danger';
  title: string;
  message: string;
  eventIds?: string[];
}

export interface SavedFlightStrip extends StripHeader {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  visibility: typeof VISIBILITY_SCOPE;
  imageFingerprint: string;
  sampleAssetPath: string;
  reviewStatus: ReviewStatus;
  hasWarnings: boolean;
  warningCodes: WarningCode[];
  movementTakeoffCount: number;
  movementLandingCount: number;
  movementTotalCount: number;
  eventCount: number;
  unknownEventCount: number;
  doubtfulEventCount: number;
  eventDigests: string[]; // "HH:mm|EVENT_TYPE"
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OcrExtractionResponse {
  header: StripHeader;
  events: Array<{
    timeUtc: string;
    eventType: StripEventType;
    rawText: string;
    sourceCell: string;
    isDoubtful: boolean;
    doubtReason: string;
    isCrossedOut: boolean;
    isLastMarkedTg: boolean;
  }>;
  ocrSummaryNote: string;
  modelUsed: string;
}

export interface HourlyBucket {
  hourUtc: number; // 0..23
  utcLabel: string; // "06:00–06:59"
  wibLabel: string; // "13:00–13:59"
  takeoffs: number;
  landings: number;
  totalMovements: number;
  touchAndGoMovements: number;
  estimatedTgCycles: number;
  activeCallsigns: string[];
  stripIds: string[];
}

export interface DeepAnalysisResult {
  headline: string;
  executiveSummary: string;
  peakWindowAnalysis: string;
  tgImpactProof: string;
  anomalyNotes: string[];
  recommendations: string[];
  thoughtSummary: string;
  modelUsed: string;
}

export interface SampleStrip {
  id: string;
  label: string;
  subtitle: string;
  callsignHint: string;
  isTgHint: boolean;
  assetPath: string;
}

export interface DraftReviewSession {
  stripId: string | null; // null if brand new strip
  header: StripHeader;
  events: EditableEvent[];
  imageUrl: string | null;
  imageFingerprint: string;
  sampleAssetPath: string;
  ocrSummaryNote: string;
  reviewStatus: ReviewStatus;
  createdByUid?: string;
}
