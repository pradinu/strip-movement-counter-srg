# Security Specification — FPS Movement Counter

## 1. Data Invariants
1. **Authentication & Verification**: Every read and write on `/strips` and `/strips/{stripId}/events` requires a signed-in Firebase Auth user with `email_verified == true`.
2. **Workspace Isolation**: All documents must carry `workspaceId == 'airnav-semarang-fps'` and `visibility == 'team'`. List queries are strictly enforced against these fields on `resource.data`.
3. **No PII Storage**: User emails, phone numbers, and addresses are never stored in Firestore strip or event documents. Only `uid` and `displayName` are recorded for audit trails.
4. **Immutable Provenance**: On `FlightStrip`, `createdByUid`, `createdByName`, `createdAt`, `workspaceId`, and `visibility` cannot be altered after creation. On every `create`, `createdByUid == request.auth.uid` and `createdAt == request.time`. On every `update`, `updatedByUid == request.auth.uid` and `updatedAt == request.time`.
5. **Relational Sync & Existence**: Every `StripEvent` under `/strips/{stripId}/events/{eventId}` must have `stripId == stripId` and verify parent existence via `existsAfter` / `exists` so events cannot be orphaned.
6. **Strict Schema & Bounds**: Every string field enforces `.size()` limits, every array (`warningCodes` <= 10, `eventDigests` <= 80) enforces total size limits, and unknown/shadow keys are rejected via `hasOnly`.
7. **Deterministic Numeric Bounds**: `movementTakeoffCount`, `movementLandingCount`, `movementTotalCount`, `eventCount`, `unknownEventCount`, `doubtfulEventCount` must be non-negative integers within bounds (`<= 200`), and `movementTotalCount == movementTakeoffCount + movementLandingCount`.
8. **ID Poisoning Guard**: Every single-document operation validates document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Write**: Create `/strips/strip_1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Create `/strips/strip_1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Create `/strips/strip_1` with `createdByUid: "other-user"` -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field Injection**: Create or update `/strips/strip_1` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Workspace Escape**: List or create `/strips` with `workspaceId: "other-airport"` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Write to `/strips/a..b$bad` or a 200-char ID -> `PERMISSION_DENIED`.
7. **Client Timestamp Forgery**: Create `/strips/strip_1` with fake `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
8. **Immortal Field Tamper**: Update `/strips/strip_1` changing `createdByUid` or `createdAt` -> `PERMISSION_DENIED`.
9. **Math Manipulation**: Create `/strips/strip_1` with `movementTakeoffCount: 5`, `movementLandingCount: 5`, `movementTotalCount: 99` -> `PERMISSION_DENIED`.
10. **Array Exhaustion**: Create `/strips/strip_1` with 200 entries in `eventDigests` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Update `/strips/strip_1` setting `callsign` to a 500-char string or integer -> `PERMISSION_DENIED`.
12. **Orphaned Event / Wrong Parent**: Create `/strips/strip_1/events/ev_1` with `stripId: "strip_999"` or non-existent parent -> `PERMISSION_DENIED`.
