# Security Specification — Firestore Security Rules

## 1. Data Invariants
1. **Admin-Only Merchant Registry (`stores/{storeId}`)**: Merchant registration records containing personal/WhatsApp phone numbers (`registeredPhones`, `phone`) and subscription states can ONLY be read (`get`) or listed (`list`) by the verified Administrator (`marciaalves050709@gmail.com` with `email_verified == true` or UID present in `/admins/{uid}`).
2. **Tenant Isolation on Writes (`stores/{storeId}`, `publicCatalogs/{slug}`)**: Every store document carries an immutable `companyId`, `createdAt`, and `ownerToken`. Unauthenticated/external browsers can create a new store document if it passes strict schema validation and server-time checks, and can ONLY update a store document if their `ownerToken` matches `resource.data.ownerToken` (or if the caller is `isAdmin()`).
3. **No Public Directory Enumeration**: `allow list: if false;` on `publicCatalogs` and `trialClaims` prevents scraping or listing all stores or client phone numbers.
4. **Temporal & Schema Integrity**: Every create requires `createdAt == request.time && updatedAt == request.time`; every update preserves `createdAt == existing().createdAt` and requires `updatedAt == request.time`. Strict `keys().hasAll(...)` and `keys().hasOnly(...)` reject unknown/ghost fields.
5. **Admin-Controlled Trial Extensions (`extendedTrials`, `trialClaims`, `admins`)**: Only verified Admin can create, read, list, update, or delete trial extensions or admin records.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated `list` on `/stores`: Rejected (`!isAdmin()`).
2. Unauthenticated `get` on `/stores/empresa_123`: Rejected (`!isAdmin()`).
3. Authenticated non-admin (`user@example.com`) `list` on `/stores`: Rejected (`!isAdmin()`).
4. Spoofed admin token (`email: "marciaalves050709@gmail.com"`, `email_verified: false`) `list` on `/stores`: Rejected (`email_verified == true` failed).
5. Shadow-field injection on `/stores/empresa_123` (`{ ..., "isAdmin": true }`): Rejected (`keys().hasOnly(...)` failed).
6. Cross-tenant overwrite on `/stores/empresa_123` (`ownerToken: "attacker_token"` != existing `ownerToken`): Rejected.
7. Oversized ID injection (`storeId` > 128 chars or containing `..` / `$`): Rejected (`isValidId()` failed).
8. Client-forged timestamps (`createdAt: "2020-01-01T00:00:00Z"` != `request.time`): Rejected.
9. Oversized `companyName` (> 120 chars) or oversized `products` array (> 300 items): Rejected.
10. Unauthenticated `list` on `/publicCatalogs`: Rejected (`allow list: if false`).
11. Unauthenticated `write` on `/extendedTrials/ext_1` or `/trialClaims/91993192405`: Rejected (`!isAdmin()`).
12. Privilege escalation write to `/admins/{attackerUid}` by non-admin: Rejected (`!isAdmin()`).
