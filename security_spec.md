# Security Specification — LeadPilot AI Firestore Rules

## 1. Data Invariants
1. Every document under `/leads/{leadId}` must have `ownerUid == request.auth.uid` on creation and may never reassign `ownerUid`, `tenantId`, or `createdAt` on update.
2. PII fields (`email`, `phone`) are never readable by unauthenticated users or non-owners (except verified platform admin).
3. All `list` queries on `/leads` must evaluate `resource.data.ownerUid == request.auth.uid` directly in the rule without `get()` lookups.
4. Once a lead reaches `status == 'sold'`, non-admin updates are blocked (terminal state locking).
5. All string fields enforce explicit `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.
6. All `createdAt` / `updatedAt` fields must equal `request.time` (serverTimestamp).

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Lead Read**: `get /leads/lead_1` with `auth = null`.
2. **Unauthenticated Lead Create**: `create /leads/lead_1` with `auth = null`.
3. **Unverified Email Write**: `create /leads/lead_1` with `auth.token.email_verified = false`.
4. **Identity Spoofing on Create**: `create /leads/lead_1` with `ownerUid = "other-user-uid"`.
5. **Shadow Field Injection**: `create /leads/lead_1` including extra field `isVerified: true` or `adminOverride: true`.
6. **ID Poisoning**: `create /leads/invalid$id*with!badchars` or `150`-char ID.
7. **Cross-Owner Read / List Scrape**: `list /leads` without `where('ownerUid', '==', uid)` or `get /leads/other_owner_lead`.
8. **Cross-Owner Update**: `update /leads/other_owner_lead` changing `status` or `notes`.
9. **Immutable Field Tampering**: `update /leads/own_lead` modifying `ownerUid`, `tenantId`, or `createdAt`.
10. **Client Timestamp Forgery**: `create /leads/lead_1` with hardcoded `createdAt` instead of `serverTimestamp()`.
11. **Value Poisoning / Oversized Notes**: `update /leads/own_lead` with `notes` > 2000 chars or negative `budget: -500`.
12. **Terminal State Bypass**: `update /leads/sold_lead` (where `existing().status == 'sold'`) as non-admin.
