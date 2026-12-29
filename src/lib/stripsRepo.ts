import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import {
  EditableEvent,
  FIELD_LIMITS,
  SavedFlightStrip,
  StripHeader,
  VISIBILITY_SCOPE,
  WORKSPACE_ID,
  ReviewStatus,
  WarningCode,
  StripEventType,
} from '../types/fps';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  buildEventDigests,
  computeMovementCounts,
  enforceMandatoryUnknownRule,
  sanitizeHeaderForSave,
  sortEventsDeterministically,
} from './fpsEngine';

const STRIPS_COLLECTION = 'strips';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapStripDoc(id: string, data: Record<string, unknown>): SavedFlightStrip {
  return {
    id,
    workspaceId: WORKSPACE_ID,
    visibility: VISIBILITY_SCOPE,
    callsign: String(data.callsign ?? 'UNREADABLE'),
    stripDateUtc: String(data.stripDateUtc ?? 'UNREADABLE'),
    firstContactUtc: String(data.firstContactUtc ?? ''),
    runwayTakeoff: String(data.runwayTakeoff ?? ''),
    runwayLanding: String(data.runwayLanding ?? ''),
    isTouchAndGo: Boolean(data.isTouchAndGo),
    aircraftCategory:
      data.aircraftCategory === 'fixed_wing' || data.aircraftCategory === 'helicopter'
        ? data.aircraftCategory
        : 'unknown',
    areaRemarks: String(data.areaRemarks ?? ''),
    imageFingerprint: String(data.imageFingerprint ?? ''),
    sampleAssetPath: String(data.sampleAssetPath ?? ''),
    reviewStatus: data.reviewStatus === 'confirmed' ? 'confirmed' : 'unreviewed',
    hasWarnings: Boolean(data.hasWarnings),
    warningCodes: Array.isArray(data.warningCodes)
      ? (data.warningCodes as WarningCode[])
      : [],
    movementTakeoffCount: Number(data.movementTakeoffCount ?? 0),
    movementLandingCount: Number(data.movementLandingCount ?? 0),
    movementTotalCount: Number(data.movementTotalCount ?? 0),
    eventCount: Number(data.eventCount ?? 0),
    unknownEventCount: Number(data.unknownEventCount ?? 0),
    doubtfulEventCount: Number(data.doubtfulEventCount ?? 0),
    eventDigests: Array.isArray(data.eventDigests)
      ? data.eventDigests.map(String)
      : [],
    createdByUid: String(data.createdByUid ?? ''),
    createdByName: String(data.createdByName ?? 'Operator'),
    updatedByUid: String(data.updatedByUid ?? ''),
    updatedByName: String(data.updatedByName ?? 'Operator'),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function subscribeTeamStrips(
  onData: (strips: SavedFlightStrip[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, STRIPS_COLLECTION),
    where('workspaceId', '==', WORKSPACE_ID),
    where('visibility', '==', VISIBILITY_SCOPE),
    orderBy('updatedAt', 'desc'),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const strips = snapshot.docs.map((d) =>
        mapStripDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(strips);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, STRIPS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchStripEvents(stripId: string): Promise<EditableEvent[]> {
  const path = `${STRIPS_COLLECTION}/${stripId}/events`;
  try {
    const q = query(
      collection(db, STRIPS_COLLECTION, stripId, 'events'),
      where('workspaceId', '==', WORKSPACE_ID),
      where('visibility', '==', VISIBILITY_SCOPE),
      where('stripId', '==', stripId),
      orderBy('sortOrder', 'asc'),
      limit(FIELD_LIMITS.maxEvents)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        timeUtc: String(data.timeUtc ?? 'UNREADABLE'),
        eventType: (['TAKEOFF', 'LANDING', 'ENGINE_START', 'TAXI', 'UNKNOWN'].includes(
          String(data.eventType)
        )
          ? String(data.eventType)
          : 'UNKNOWN') as StripEventType,
        rawText: String(data.rawText ?? ''),
        sourceCell: String(data.sourceCell ?? ''),
        isDoubtful: Boolean(data.isDoubtful),
        doubtReason: String(data.doubtReason ?? ''),
        isCrossedOut: Boolean(data.isCrossedOut),
        isLastMarkedTg: Boolean(data.isLastMarkedTg),
        reviewedByUser: Boolean(data.reviewedByUser),
        sortOrder: Number(data.sortOrder ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function sanitizeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveFlightStripWithEvents(params: {
  existingStripId: string | null;
  header: StripHeader;
  events: EditableEvent[];
  imageFingerprint: string;
  sampleAssetPath: string;
  reviewStatus: ReviewStatus;
  warningCodes: WarningCode[];
  userUid: string;
  userDisplayName: string;
  existingCreatedByUid?: string;
}): Promise<string> {
  const {
    existingStripId,
    header,
    events,
    imageFingerprint,
    sampleAssetPath,
    reviewStatus,
    warningCodes,
    userUid,
    userDisplayName,
    existingCreatedByUid,
  } = params;

  const isCreate = !existingStripId;
  const stripId = existingStripId
    ? sanitizeDocId(existingStripId, 'strip')
    : `strip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const cleanHeader = sanitizeHeaderForSave(header);
  const safeName = (userDisplayName.trim() || 'Operator').slice(0, FIELD_LIMITS.displayNameMax);
  const safeFingerprint = (imageFingerprint.trim() || `fp_${stripId}`).slice(
    0,
    FIELD_LIMITS.fingerprintMax
  );
  const safeSamplePath = sampleAssetPath.trim().slice(0, FIELD_LIMITS.sampleAssetPathMax);

  const normalizedEvents = sortEventsDeterministically(
    events.slice(0, FIELD_LIMITS.maxEvents).map((ev) => {
      const enforced = enforceMandatoryUnknownRule(ev);
      return {
        ...enforced,
        id: sanitizeDocId(enforced.id, 'ev'),
        timeUtc: (enforced.timeUtc.trim() || 'UNREADABLE').slice(0, FIELD_LIMITS.timeMax),
        rawText: enforced.rawText.trim().slice(0, FIELD_LIMITS.rawTextMax),
        sourceCell: enforced.sourceCell.trim().slice(0, FIELD_LIMITS.sourceCellMax),
        doubtReason: enforced.doubtReason.trim().slice(0, FIELD_LIMITS.doubtReasonMax),
        reviewedByUser: reviewStatus === 'confirmed' ? true : enforced.reviewedByUser,
      };
    })
  );

  const counts = computeMovementCounts(normalizedEvents);
  const eventDigests = buildEventDigests(normalizedEvents);
  const safeWarnings = Array.from(new Set(warningCodes)).slice(0, FIELD_LIMITS.maxWarningCodes);

  const stripRef = doc(db, STRIPS_COLLECTION, stripId);

  try {
    const batch = writeBatch(db);

    if (isCreate) {
      batch.set(stripRef, {
        workspaceId: WORKSPACE_ID,
        visibility: VISIBILITY_SCOPE,
        ...cleanHeader,
        imageFingerprint: safeFingerprint,
        sampleAssetPath: safeSamplePath,
        reviewStatus,
        hasWarnings: safeWarnings.length > 0,
        warningCodes: safeWarnings,
        ...counts,
        eventDigests,
        createdByUid: userUid,
        createdByName: safeName,
        updatedByUid: userUid,
        updatedByName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      // Update existing strip: preserve immutable provenance fields!
      batch.update(stripRef, {
        ...cleanHeader,
        imageFingerprint: safeFingerprint,
        sampleAssetPath: safeSamplePath,
        reviewStatus,
        hasWarnings: safeWarnings.length > 0,
        warningCodes: safeWarnings,
        ...counts,
        eventDigests,
        updatedByUid: userUid,
        updatedByName: safeName,
        updatedAt: serverTimestamp(),
      });

      // Remove stale events no longer present
      const existingSnap = await getDocs(
        query(
          collection(db, STRIPS_COLLECTION, stripId, 'events'),
          where('workspaceId', '==', WORKSPACE_ID),
          where('visibility', '==', VISIBILITY_SCOPE),
          where('stripId', '==', stripId),
          limit(FIELD_LIMITS.maxEvents)
        )
      );
      const keepIds = new Set(normalizedEvents.map((e) => e.id));
      for (const oldDoc of existingSnap.docs) {
        if (!keepIds.has(oldDoc.id)) {
          batch.delete(oldDoc.ref);
        }
      }

      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      for (const ev of normalizedEvents) {
        const evRef = doc(db, STRIPS_COLLECTION, stripId, 'events', ev.id);
        if (existingIds.has(ev.id)) {
          batch.update(evRef, {
            timeUtc: ev.timeUtc,
            eventType: ev.eventType,
            rawText: ev.rawText,
            sourceCell: ev.sourceCell,
            isDoubtful: ev.isDoubtful,
            doubtReason: ev.doubtReason,
            isCrossedOut: ev.isCrossedOut,
            isLastMarkedTg: ev.isLastMarkedTg,
            reviewedByUser: ev.reviewedByUser,
            sortOrder: ev.sortOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(evRef, {
            stripId,
            workspaceId: WORKSPACE_ID,
            visibility: VISIBILITY_SCOPE,
            timeUtc: ev.timeUtc,
            eventType: ev.eventType,
            rawText: ev.rawText,
            sourceCell: ev.sourceCell,
            isDoubtful: ev.isDoubtful,
            doubtReason: ev.doubtReason,
            isCrossedOut: ev.isCrossedOut,
            isLastMarkedTg: ev.isLastMarkedTg,
            reviewedByUser: ev.reviewedByUser,
            sortOrder: ev.sortOrder,
            createdByUid: userUid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      void existingCreatedByUid;
      return stripId;
    }

    // Create events atomically with parent strip (existsAfter passes in rules!)
    for (const ev of normalizedEvents) {
      const evRef = doc(db, STRIPS_COLLECTION, stripId, 'events', ev.id);
      batch.set(evRef, {
        stripId,
        workspaceId: WORKSPACE_ID,
        visibility: VISIBILITY_SCOPE,
        timeUtc: ev.timeUtc,
        eventType: ev.eventType,
        rawText: ev.rawText,
        sourceCell: ev.sourceCell,
        isDoubtful: ev.isDoubtful,
        doubtReason: ev.doubtReason,
        isCrossedOut: ev.isCrossedOut,
        isLastMarkedTg: ev.isLastMarkedTg,
        reviewedByUser: ev.reviewedByUser,
        sortOrder: ev.sortOrder,
        createdByUid: userUid,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return stripId;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${STRIPS_COLLECTION}/${stripId}`
    );
  }
}

export async function deleteFlightStripWithEvents(stripId: string): Promise<void> {
  const path = `${STRIPS_COLLECTION}/${stripId}`;
  try {
    const eventsSnap = await getDocs(
      query(
        collection(db, STRIPS_COLLECTION, stripId, 'events'),
        where('workspaceId', '==', WORKSPACE_ID),
        where('visibility', '==', VISIBILITY_SCOPE),
        where('stripId', '==', stripId),
        limit(FIELD_LIMITS.maxEvents)
      )
    );
    const batch = writeBatch(db);
    for (const d of eventsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, STRIPS_COLLECTION, stripId));
    await batch.commit();
    return;
  } catch (error) {
    // Fallback single delete attempt if subcollection query had issues
    try {
      await deleteDoc(doc(db, STRIPS_COLLECTION, stripId));
    } catch {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}
