# FolioPress Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation (PII & History)**: A user profile at `/users/{userId}` contains PII (`email`, `displayName`, `photoURL`) and may only be read, created, updated, or deleted when `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate on History Subcollection**: Every processing history record at `/users/{userId}/history/{recordId}` requires the parent `/users/{userId}` document to exist and belong to `request.auth.uid`.
3. **Immutable Identity & Creation Timestamps**: `uid`, `email`, and `createdAt` on `UserProfile` and `id`, `userId`, and `createdAt` on `ProcessingRecord` cannot be altered after creation.
4. **Strict Payload Boundaries**: Every string, number, enum, and document ID is length-checked and type-checked, with `keys().hasOnly(...)` on creation and `affectedKeys().hasOnly(...)` on updates to block shadow fields and resource poisoning.
5. **Server-Enforced Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Cross-user read of `/users/userB` while authenticated as `userA`.
3. Unverified email account (`email_verified: false`) attempting to write `/users/userA`.
4. Creating `/users/userA` with mismatched `uid: "userB"`.
5. Creating `/users/userA` with a ghost shadow field `{ ..., role: "admin" }`.
6. Updating `/users/userA` to mutate immutable `createdAt` or `uid` or `email`.
7. Updating `/users/userA` with oversized `displayName` (> 100 chars) or invalid `retentionDays` (e.g., `999`).
8. Creating `/users/userA/history/rec1` with invalid document ID (`"bad$id"` or > 128 chars).
9. Creating `/users/userA/history/rec1` with spoofed `userId: "userB"`.
10. Creating `/users/userA/history/rec1` with client-forged `createdAt` not equal to `request.time`.
11. Listing `/users` collection globally as an authenticated user (blanket read attempt).
12. Creating `/users/userA/history/rec1` when `tool` is not in the allowed enum (`"unknown-tool"`).
