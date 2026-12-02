# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Verified Identity**: Only authenticated users with verified emails (`request.auth.token.email_verified == true`) may access their own scoped data or admin-authorized records.
2. **Ownership & Isolation**: Every business record (`familias`, `productos`, `clientes`, `presupuestos`, `ventas`, `cajas`, `configuracion`, `counters`) carries an immutable `ownerId` matching `request.auth.uid` on creation. List queries are strictly enforced at the rule level (`resource.data.ownerId == request.auth.uid || isBootstrapAdmin()`).
3. **PII Isolation**: User email is isolated in `/users/{userId}/private/{docId}` and customer PII (`/clientes`) is readable only by the record owner or admin.
4. **Role Escalation Prevention**: Users cannot assign themselves `'admin'` in `/users/{userId}` unless they satisfy `isAdmin()`; `rol` is immutable for non-admins.
5. **Relational & Atomic Integrity**:
   - Subcollection line items (`/ventas/{ventaId}/items/{itemId}` and `/presupuestos/{presupuestoId}/items/{itemId}`) require the parent document to exist (`existsAfter(...)` on create, `get(...)` ownership check on read/update/delete).
   - Referenced `familia_id` on `productos` (when non-empty) must exist in `/familias/{familiaId}`.
6. **Terminal State Locking**:
   - Closed `cajas` (`estado == 'cerrada'`) cannot be updated by non-admins.
   - Converted/cancelled `presupuestos` (`estado != 'pendiente'`) cannot be modified by non-admins.
   - Completed/annulled `ventas` (`estado != 'pendiente'`) cannot have totals, items, or payment types altered by non-admins.
7. **Temporal Integrity**: `createdAt`, `updatedAt`, `fecha`, `fecha_apertura`, and `fecha_cierre` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Read `/productos` without `request.auth`.
2. **Unverified Email Spoof**: Write `/familias` with `email_verified: false` claiming `lukabrera93@gmail.com`.
3. **Cross-Tenant Ownership Spoof**: Create `/productos` with `ownerId` set to another user's UID.
4. **Self-Assigned Admin Role**: Create `/users/{uid}` with `rol: "admin"` as a non-admin user.
5. **Role Escalation Update**: Update own `/users/{uid}` changing `rol` from `"cajero"` to `"admin"`.
6. **Shadow Field Injection**: Create `/productos` with an extra ghost key `isVerified: true`.
7. **ID Poisoning (Denial of Wallet)**: Create `/productos/{1500_char_id}` exceeding 128 chars or containing invalid characters.
8. **Blanket List Query**: List `/clientes` without filtering by `ownerId == request.auth.uid` as a non-admin.
9. **PII Cross-User Read**: Read `/users/{otherUid}/private/info` as a non-owner non-admin.
10. **Orphaned Sale Line Item**: Create `/ventas/missingVenta/items/item1` without parent `/ventas/missingVenta` in the same batch.
11. **Terminal State Bypass**: Re-open a closed `/cajas/{cajaId}` (`estado: 'cerrada'` -> `'abierta'`) as non-admin.
12. **Client Timestamp Forgery**: Create `/ventas/{ventaId}` with a backdated `fecha` not equal to `request.time`.
