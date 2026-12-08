# Security Specification & Threat Model — Jadwalin

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`filterRules`, `notifications`, `agendas`, `digests`) is strictly owned by `userId == request.auth.uid` and requires `request.auth.token.email_verified == true`.
2. Parent ownership verification (`Master Gate`): every subcollection document checks `exists(/databases/$(database)/documents/users/$(userId))` and matches `ownerId == userId`.
3. Path variable hardening: `isValidId(id)` enforces `^[a-zA-Z0-9_\-]+$` and length `<= 128` on all single-document targets.
4. Temporal integrity: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on creation and update.
5. Terminal state locking: once an `AgendaItem` reaches `status == 'completed'`, non-admin clients cannot revert or mutate `status` or core fields unless only marking `calendarSynced` or `reminderSent`? No, once `'completed'`, lock status transitions cleanly.
6. Strict field allowlists (`keys().hasAll(...) && keys().hasOnly(...)` on create; `affectedKeys().hasOnly(...)` on update) prevent shadow fields and payload injection.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/userA`.
2. Cross-user read/list to `/users/userB/notifications` while authenticated as `userA`.
3. Unverified email user (`email_verified: false`) attempting write to `/users/userA`.
4. Shadow field injection on create: `/users/userA` with extra `{ "isAdmin": true }`.
5. Identity spoofing on create: `/users/userA/agendas/ag1` with `ownerId: "userB"`.
6. Oversized ID injection: `/users/userA/filterRules/${'x'.repeat(200)}`.
7. Oversized string DoW attack: `FilterRule.name` > 100 chars or `AgendaItem.notes` > 1500 chars.
8. Unbounded array injection: `FilterRule.keywords` with 25 items (> 10 max) or non-string element `[123]`.
9. Client-forged `createdAt` timestamp (not equal to `request.time`).
10. Modifying immutable `createdAt` or `ownerId` during an update.
11. Mutating an `AgendaItem` whose `status` is already `'completed'`.
12. Enum bypass: setting `FilteredNotification.source` to `"whatsapp"` or `AgendaItem.agendaType` to `"spam"`.
