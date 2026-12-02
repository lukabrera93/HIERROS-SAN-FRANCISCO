// Security Rules Verification Specification for the "Dirty Dozen" Payloads.
// Intended to be run with @firebase/rules-unit-testing against a local Firestore emulator.

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated read on productos',
    operation: 'list',
    path: 'productos',
    auth: null,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Unverified email spoof as bootstrap admin',
    operation: 'create',
    path: 'familias/fam1',
    auth: { uid: 'attacker', token: { email: 'lukabrera93@gmail.com', email_verified: false } },
    payload: { ownerId: 'attacker', nombre: 'Test', orden: 0 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Cross-tenant ownerId spoof on create',
    operation: 'create',
    path: 'productos/prod1',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { ownerId: 'userB', nombre: 'Varilla', precio: 1000 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Self-assigned admin role in users profile',
    operation: 'create',
    path: 'users/userA',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { uid: 'userA', nombre: 'User A', rol: 'admin' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Role escalation on user profile update',
    operation: 'update',
    path: 'users/userA',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { rol: 'admin' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Shadow field injection on producto create',
    operation: 'create',
    path: 'productos/prod1',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { ownerId: 'userA', nombre: 'Caño', isVerified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'ID poisoning > 128 chars',
    operation: 'create',
    path: `familias/${'a'.repeat(200)}`,
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { ownerId: 'userA', nombre: 'Caños', orden: 0 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Blanket list query on clientes without ownerId filter',
    operation: 'list',
    path: 'clientes',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Cross-user PII read on users/userB/private/info',
    operation: 'get',
    path: 'users/userB/private/info',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Orphaned line item without parent venta',
    operation: 'create',
    path: 'ventas/nonExistent/items/item1',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { ownerId: 'userA', venta_id: 'nonExistent', producto_id: 'prod1', cantidad: 1 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Terminal state bypass reopening closed caja',
    operation: 'update',
    path: 'cajas/cajaClosed',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { estado: 'abierta' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Client timestamp forgery on venta create',
    operation: 'create',
    path: 'ventas/venta1',
    auth: { uid: 'userA', token: { email: 'a@example.com', email_verified: true } },
    payload: { ownerId: 'userA', fecha: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  }
];
