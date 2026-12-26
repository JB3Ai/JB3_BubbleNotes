# BubbleNote Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` (profile, config, and notes) belongs exclusively to the authenticated, email-verified user whose `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's data.
2. **PII Isolation**: User `email` lives strictly on `/users/{userId}` with owner-only `get` access and zero `list` access.
3. **Immutable Identity & Timestamps**: `uid`, `ownerId`, `id`, `createdAt`, and `createdAtMs` cannot be altered after creation. All server timestamps (`createdAt` on create, `updatedAt` on create/update) must equal `request.time`.
4. **Master Gate**: Every document inside `/users/{userId}/notes/{noteId}` and `/users/{userId}/config/{configId}` requires parent `/users/{userId}` existence on creation and ownership matching `request.auth.uid == userId`.
5. **Strict Schema & Bounds**: Shadow/unknown fields are rejected via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update. Every string enforces `.size()` bounds, `tags` is bounded to `<= 12` elements with type checking on index `0`, and `importance` is strictly an integer in `1..5`.
6. **Verified Accounts Only**: All write operations require `request.auth.token.email_verified == true`.
7. **Default Deny**: Unmatched paths are explicitly denied.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User Profile Read**: User B attempts `get /users/userA`. Must return `PERMISSION_DENIED`.
2. **Unverified Email Write**: User A with `email_verified: false` attempts `set /users/userA`. Must return `PERMISSION_DENIED`.
3. **Owner Spoofing on Note Create**: User A attempts to create `/users/userA/notes/n1` with `ownerId: "userB"`. Must return `PERMISSION_DENIED`.
4. **Shadow Field Injection (Ghost Field)**: User A creates or updates a note with `{ ..., isAdmin: true }`. Must return `PERMISSION_DENIED`.
5. **ID Poisoning**: User A attempts to create `/users/userA/notes/bad$id..with/spaces`. Must return `PERMISSION_DENIED`.
6. **Oversized Title DoS**: User A attempts to create a note with a 500-character `title` (limit 200). Must return `PERMISSION_DENIED`.
7. **Oversized Body DoS**: User A attempts to create a note with a 15KB `fullNote` (limit 10,000). Must return `PERMISSION_DENIED`.
8. **Unbounded Tags Array**: User A submits 25 tags (limit 12). Must return `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: User A updates `importance` to `"high"` (string) or `99` (out of range `1..5`). Must return `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: User A updates `createdAt` or `ownerId` on an existing note. Must return `PERMISSION_DENIED`.
11. **Client-Spoofed Timestamp**: User A creates a note with `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`. Must return `PERMISSION_DENIED`.
12. **Cross-User List Scraping**: User B attempts `list /users/userA/notes`. Must return `PERMISSION_DENIED`.
