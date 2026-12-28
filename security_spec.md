# HUELLITAS — Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner Identity**: A `users/{uid}` document can only be read, created, updated, or deleted by `request.auth.uid == uid` with a verified email.
2. **Split PII Isolation**:
   - `pets/{petCode}` NEVER stores exact home address, exact home coordinates, microchip ID, or private vet notes.
   - `petPrivate/{petCode}` holds exact home coordinates & PII, strictly restricted to `ownerId == request.auth.uid`.
   - `privateSightings/{sightingId}` holds exact GPS coordinates and optional finder contact details, strictly readable, updatable (mark read), and deletable only by the pet's owner (`resource.data.ownerId == request.auth.uid`).
   - `pets/{petCode}/publicSightings/{sightingId}` holds only approximate/jittered coordinates and non-PII zone labels.
3. **Pet Ownership Immutability**: `ownerId`, `petCode`, and `createdAt` can never change after creation.
4. **Public List Enforcement**: Anonymous or third-party `list` queries on `/pets` are strictly enforced by rules (`resource.data.status == 'lost' || (isSignedIn() && resource.data.ownerId == request.auth.uid)`).
5. **Sighting Creation Guard**: Any finder (including unauthenticated NFC scanners) may create a sighting ONLY when the parent pet exists AND `alertsEnabled == true`, with strict key allowlists, string lengths, valid lat/lng bounds, and `createdAt == request.time`.
6. **Temporal & Schema Integrity**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict types, bounds, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Spoofed User Profile UID**: `SET /users/alice { uid: "bob", ... }` as Alice -> DENIED.
2. **Ghost Shadow Field on Pet**: `CREATE /pets/HUE-TEST { ..., isAdmin: true }` -> DENIED.
3. **Pet Owner Hijack on Update**: `UPDATE /pets/HUE-1 { ownerId: "attacker" }` -> DENIED.
4. **Unauthorized Read of Exact Home Coords**: `GET /petPrivate/HUE-1` as unauthenticated user or non-owner -> DENIED.
5. **Unscoped List on Private Sightings**: `LIST /privateSightings` without owner filter -> DENIED.
6. **Read of Another Owner's Exact Sighting**: `GET /privateSightings/s1` as non-owner -> DENIED.
7. **Orphan Sighting Creation**: `CREATE /pets/NON-EXISTENT/publicSightings/s1` -> DENIED.
8. **Sighting on Pet with Alerts Disabled**: `CREATE /pets/HUE-PAUSED/publicSightings/s1` when `alertsEnabled == false` -> DENIED.
9. **Client-Spoofed Timestamp**: `CREATE /pets/HUE-1/publicSightings/s1 { ..., createdAt: "2020-01-01" }` -> DENIED.
10. **Coordinate Poisoning**: `CREATE /privateSightings/s1 { ..., exactLat: 999, exactLng: 500 }` -> DENIED.
11. **ID Poisoning Attack**: `CREATE /pets/very_long_junk_id_over_128_chars...` -> DENIED.
12. **Value Poisoning on Update**: `UPDATE /pets/HUE-1 { name: 123456 }` or 50KB string -> DENIED.
