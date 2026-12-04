import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
  serverTimestamp,
  waitForPendingWrites
} from 'firebase/firestore';
import { db, auth, OperationType, handleFirestoreError } from '../firebase';

const BOOTSTRAP_ADMIN_EMAIL = 'lukabrera93@gmail.com';
const DEFAULT_FAMILIAS = ['Caños', 'Varillas', 'Perfiles', 'Mallas', 'Accesorios'];

let pendingOfflineOps = false;
const syncListeners = new Set();

function notifySyncListeners() {
  syncListeners.forEach((cb) => cb(pendingOfflineOps));
}

export function subscribePendingSync(cb) {
  syncListeners.add(cb);
  cb(pendingOfflineOps);
  return () => syncListeners.delete(cb);
}

export async function sincronizarPendientes() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    await waitForPendingWrites(db);
    pendingOfflineOps = false;
    notifySyncListeners();
    return true;
  } catch (err) {
    console.warn('Error esperando sincronización:', err);
    return false;
  }
}

// ─── IN-MEMORY + LOCAL CACHE LAYER ──────────────────────
const memCache = {
  uid: null,
  familias: null,
  productos: null,
  cajas: null,
  ventas: null,
  presupuestos: null,
  clientes: null,
  configuracion: null,
  counters: null,
  ventaItems: new Map(),
  presupuestoItems: new Map(),
  lastRefresh: new Map()
};

const REFRESH_TTL_MS = 15000;

function ensureCacheUid(uid) {
  if (memCache.uid !== uid) {
    clearPosCache();
    memCache.uid = uid;
  }
}

export function clearPosCache() {
  memCache.uid = null;
  memCache.familias = null;
  memCache.productos = null;
  memCache.cajas = null;
  memCache.ventas = null;
  memCache.presupuestos = null;
  memCache.clientes = null;
  memCache.configuracion = null;
  memCache.counters = null;
  memCache.ventaItems.clear();
  memCache.presupuestoItems.clear();
  memCache.lastRefresh.clear();
}

function isCacheWarm(uid) {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(`pos_cache_warm_${uid}`) === '1';
  } catch {
    return false;
  }
}

function markCacheWarm(uid) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`pos_cache_warm_${uid}`, '1');
    }
  } catch {
    // Ignore storage errors
  }
}

function shouldRefresh(key) {
  if (!isOnlineNow()) return false;
  const last = memCache.lastRefresh.get(key) || 0;
  return Date.now() - last > REFRESH_TTL_MS;
}

function markRefreshed(key) {
  memCache.lastRefresh.set(key, Date.now());
}

function isOfflineError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('__cache_fallback__')
  );
}

function isOnlineNow() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

const EMPTY_DOC_SNAP = {
  exists: () => false,
  data: () => undefined,
  id: ''
};

async function safeGetDoc(docRef, { cacheFirst = false } = {}) {
  if (!isOnlineNow() || cacheFirst) {
    try {
      const cached = await getDocFromCache(docRef);
      if (cached.exists()) return cached;
      if (!isOnlineNow()) return { ...EMPTY_DOC_SNAP, id: docRef.id };
    } catch {
      if (!isOnlineNow()) return { ...EMPTY_DOC_SNAP, id: docRef.id };
    }
  }

  try {
    return await Promise.race([
      getDoc(docRef),
      new Promise((_, reject) => setTimeout(() => reject(new Error('__cache_fallback__')), 3500))
    ]);
  } catch (err) {
    if (isOfflineError(err)) {
      try {
        return await getDocFromCache(docRef);
      } catch {
        return { ...EMPTY_DOC_SNAP, id: docRef.id };
      }
    }
    throw err;
  }
}

async function safeGetDocs(q) {
  if (!isOnlineNow()) {
    return getDocsFromCache(q);
  }

  try {
    return await Promise.race([
      getDocs(q),
      new Promise((_, reject) => setTimeout(() => reject(new Error('__cache_fallback__')), 3500))
    ]);
  } catch (err) {
    if (isOfflineError(err)) {
      return getDocsFromCache(q);
    }
    throw err;
  }
}

async function fetchCollectionFast(uid, cacheKey, q, mapper, backgroundRefresh = true) {
  ensureCacheUid(uid);

  if (memCache[cacheKey] !== null) {
    if (backgroundRefresh && shouldRefresh(cacheKey)) {
      markRefreshed(cacheKey);
      getDocs(q)
        .then((snap) => {
          if (memCache.uid === uid) {
            memCache[cacheKey] = snap.docs.map(mapper);
          }
        })
        .catch(() => {});
    }
    return memCache[cacheKey];
  }

  if (!isOnlineNow() || isCacheWarm(uid)) {
    try {
      const cachedSnap = await getDocsFromCache(q);
      if (!cachedSnap.empty || !isOnlineNow() || isCacheWarm(uid)) {
        const mapped = cachedSnap.docs.map(mapper);
        memCache[cacheKey] = mapped;
        if (backgroundRefresh && isOnlineNow() && shouldRefresh(cacheKey)) {
          markRefreshed(cacheKey);
          getDocs(q)
            .then((snap) => {
              if (memCache.uid === uid) {
                memCache[cacheKey] = snap.docs.map(mapper);
              }
            })
            .catch(() => {});
        }
        return mapped;
      }
    } catch {
      // Fallback to network
    }
  }

  const snap = await safeGetDocs(q);
  const mapped = snap.docs.map(mapper);
  memCache[cacheKey] = mapped;
  markRefreshed(cacheKey);
  return mapped;
}

async function commitWrite(writeFn) {
  const promise = writeFn();

  if (!isOnlineNow()) {
    pendingOfflineOps = true;
    notifySyncListeners();
    promise
      .then(() => {
        pendingOfflineOps = false;
        notifySyncListeners();
      })
      .catch((err) => {
        console.error('Error al sincronizar operación offline:', err);
      });
    await new Promise((resolve) => setTimeout(resolve, 60));
    return { offline: true };
  }

  const TIMEOUT = Symbol('timeout');
  const outcome = await Promise.race([
    promise.then(() => 'ok'),
    new Promise((resolve) => setTimeout(() => resolve(TIMEOUT), 3500))
  ]);

  if (outcome === TIMEOUT) {
    pendingOfflineOps = true;
    notifySyncListeners();
    promise
      .then(() => {
        pendingOfflineOps = false;
        notifySyncListeners();
      })
      .catch((err) => {
        console.error('Error al completar sincronización en segundo plano:', err);
      });
    return { offline: true };
  }

  return { offline: false };
}

function cleanStr(val, maxLen) {
  return String(val ?? '').trim().slice(0, maxLen);
}

function toNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function tsToIso(ts) {
  if (!ts) return new Date().toISOString();
  if (typeof ts.toDate === 'function') return ts.toDate().toISOString();
  return String(ts);
}

function snapData(snap) {
  return snap.data({ serverTimestamps: 'estimate' });
}

function getUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión no iniciada');
  return uid;
}

const mapDocBasic = (d) => ({ id: d.id, ...snapData(d) });
const mapDocFecha = (d) => {
  const data = snapData(d);
  return { id: d.id, ...data, fecha: tsToIso(data.fecha) };
};
const mapDocCaja = (d) => {
  const data = snapData(d);
  return { id: d.id, ...data, fecha_apertura: tsToIso(data.fecha_apertura) };
};

// ─── CACHE PRELOAD (ONLINE) ─────────────────────────────
let preloadPromise = null;

export async function precacheWorkspaceData(uidParam = null) {
  if (!isOnlineNow()) return;
  const uid = uidParam || auth.currentUser?.uid;
  if (!uid) return;
  if (preloadPromise) return preloadPromise;

  ensureCacheUid(uid);

  preloadPromise = (async () => {
    try {
      const [famSnap, prodSnap, cajaSnap, cliSnap, preSnap, venSnap, cfgSnap, cntSnap] = await Promise.all([
        getDocs(query(collection(db, 'familias'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'productos'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'cajas'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'clientes'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'presupuestos'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'ventas'), where('ownerId', '==', uid))),
        getDoc(doc(db, 'configuracion', uid)),
        getDoc(doc(db, 'counters', uid))
      ]);

      if (memCache.uid === uid) {
        memCache.familias = famSnap.docs.map(mapDocBasic);
        memCache.productos = prodSnap.docs.map(mapDocBasic);
        memCache.cajas = cajaSnap.docs.map(mapDocCaja);
        memCache.clientes = cliSnap.docs.map(mapDocBasic);
        memCache.presupuestos = preSnap.docs.map(mapDocFecha);
        memCache.ventas = venSnap.docs.map(mapDocFecha);
        if (cfgSnap.exists()) {
          const d = snapData(cfgSnap);
          memCache.configuracion = {
            nombre_negocio: d.nombre_negocio || '',
            telefono: d.telefono || '',
            direccion: d.direccion || '',
            logo_url: d.logo_url || ''
          };
        } else {
          memCache.configuracion = { nombre_negocio: '', telefono: '', direccion: '', logo_url: '' };
        }
        if (cntSnap.exists()) {
          const c = snapData(cntSnap);
          memCache.counters = { ventas_seq: c.ventas_seq || 0, presupuestos_seq: c.presupuestos_seq || 0 };
        }
        ['familias', 'productos', 'cajas', 'clientes', 'presupuestos', 'ventas', 'configuracion'].forEach(markRefreshed);
        markCacheWarm(uid);
      }

      const hoy = new Date().toISOString().slice(0, 10);
      const pendingPresupuestos = preSnap.docs
        .filter((d) => d.data()?.estado === 'pendiente')
        .slice(0, 20);
      const recentVentas = venSnap.docs
        .filter((d) => tsToIso(d.data({ serverTimestamps: 'estimate' })?.fecha).slice(0, 10) === hoy)
        .slice(0, 25);

      await Promise.all([
        ...pendingPresupuestos.map(async (d) => {
          const itemsSnap = await getDocs(query(collection(db, 'presupuestos', d.id, 'items'), where('ownerId', '==', uid)));
          if (memCache.uid === uid) {
            memCache.presupuestoItems.set(d.id, itemsSnap.docs.map(mapDocBasic));
          }
        }),
        ...recentVentas.map(async (d) => {
          const itemsSnap = await getDocs(query(collection(db, 'ventas', d.id, 'items'), where('ownerId', '==', uid)));
          if (memCache.uid === uid) {
            memCache.ventaItems.set(d.id, itemsSnap.docs.map(mapDocBasic));
          }
        })
      ]);
    } catch (err) {
      console.warn('Pre-carga parcial de caché offline:', err?.message || err);
    } finally {
      preloadPromise = null;
    }
  })();

  return preloadPromise;
}

// ─── USER PROFILE & BOOTSTRAP ───────────────────────────
export async function syncUserProfile(fbUser) {
  const uid = fbUser.uid;
  ensureCacheUid(uid);

  const email = cleanStr(fbUser.email || '', 254);
  const nombre = cleanStr(fbUser.displayName || email.split('@')[0] || 'Usuario', 150) || 'Usuario';
  const isBootstrap = fbUser.emailVerified && email === BOOTSTRAP_ADMIN_EMAIL;
  const userRef = doc(db, 'users', uid);

  // Parallel cache-first lookup for admin + user profile
  const [adminSnap, userSnap] = await Promise.all([
    isBootstrap ? Promise.resolve(null) : safeGetDoc(doc(db, 'admins', uid), { cacheFirst: isCacheWarm(uid) }).catch(() => null),
    safeGetDoc(userRef, { cacheFirst: isCacheWarm(uid) }).catch(() => ({ ...EMPTY_DOC_SNAP, id: uid }))
  ]);

  const isAdmin = isBootstrap || !!(adminSnap && adminSnap.exists());
  let rol = isAdmin ? 'admin' : 'cajero';

  if (userSnap.exists()) {
    const data = snapData(userSnap);
    rol = isAdmin ? 'admin' : (data.rol || 'cajero');
  }

  // Run profile writes & default familias seeding in background so startup never blocks
  if (isOnlineNow()) {
    (async () => {
      try {
        if (!userSnap.exists()) {
          await commitWrite(() =>
            setDoc(userRef, {
              uid,
              nombre,
              rol,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            })
          );
        } else {
          const data = snapData(userSnap);
          if (data.nombre !== nombre || (isAdmin && data.rol !== 'admin')) {
            await commitWrite(() =>
              updateDoc(userRef, {
                nombre,
                ...(isAdmin && data.rol !== 'admin' ? { rol: 'admin' } : {}),
                updatedAt: serverTimestamp()
              })
            );
          }
        }

        if (email.length >= 3) {
          const privateRef = doc(db, 'users', uid, 'private', 'info');
          const privSnap = await safeGetDoc(privateRef, { cacheFirst: true });
          if (!privSnap.exists() || snapData(privSnap)?.email !== email) {
            await commitWrite(() =>
              setDoc(privateRef, {
                email,
                updatedAt: serverTimestamp()
              })
            );
          }
        }

        const famQ = query(collection(db, 'familias'), where('ownerId', '==', uid));
        const famSnap = await safeGetDocs(famQ);
        if (famSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_FAMILIAS.forEach((famNombre, idx) => {
            const famRef = doc(collection(db, 'familias'));
            batch.set(famRef, {
              ownerId: uid,
              nombre: famNombre,
              orden: idx,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          });
          await commitWrite(() => batch.commit());
        }
      } catch (err) {
        console.warn('Sincronización en segundo plano del perfil:', err?.message || err);
      } finally {
        precacheWorkspaceData(uid);
      }
    })();
  }

  return {
    id: uid,
    uid,
    nombre,
    email,
    photoURL: fbUser.photoURL || '',
    rol
  };
}

// ─── FAMILIAS ───────────────────────────────────────────
export async function listarFamilias() {
  const uid = getUid();
  try {
    const q = query(collection(db, 'familias'), where('ownerId', '==', uid));
    const items = await fetchCollectionFast(uid, 'familias', q, mapDocBasic);
    return [...items].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'familias');
  }
}

export async function crearFamilia(nombre) {
  const uid = getUid();
  const cleanNombre = cleanStr(nombre, 100);
  if (!cleanNombre) throw new Error('Nombre requerido');

  try {
    const actuales = await listarFamilias();
    const maxOrden = actuales.reduce((m, f) => Math.max(m, f.orden || 0), 0);
    const ref = doc(collection(db, 'familias'));
    const nuevo = { id: ref.id, ownerId: uid, nombre: cleanNombre, orden: maxOrden + 1 };
    if (memCache.uid === uid && memCache.familias) {
      memCache.familias = [...memCache.familias, nuevo];
    }
    await commitWrite(() =>
      setDoc(ref, {
        ownerId: uid,
        nombre: cleanNombre,
        orden: maxOrden + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    );
    return nuevo;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'familias');
  }
}

export async function eliminarFamilia(id) {
  const uid = getUid();
  try {
    const prods = await listarProductos();
    const tieneProductos = prods.some((p) => p.familia_id === id);
    if (tieneProductos) {
      throw new Error('No se puede eliminar: tiene productos asociados');
    }
    if (memCache.uid === uid && memCache.familias) {
      memCache.familias = memCache.familias.filter((f) => f.id !== id);
    }
    await commitWrite(() => deleteDoc(doc(db, 'familias', id)));
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes('productos asociados')) throw error;
    handleFirestoreError(error, OperationType.DELETE, `familias/${id}`);
  }
}

// ─── PRODUCTOS ──────────────────────────────────────────
export async function listarProductos({ familiaId = '', soloStockBajo = false } = {}) {
  const uid = getUid();
  try {
    const q = query(collection(db, 'productos'), where('ownerId', '==', uid));
    const all = await fetchCollectionFast(uid, 'productos', q, mapDocBasic);
    let items = all.filter((p) => p.activo === 1);

    if (soloStockBajo) {
      items = items
        .filter((p) => p.stock_actual <= p.stock_minimo)
        .sort((a, b) => a.stock_actual - b.stock_actual);
    } else {
      if (familiaId) {
        items = items.filter((p) => p.familia_id === familiaId);
      }
      items = [...items].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    }
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'productos');
  }
}

export async function guardarProducto(payload, id = null) {
  const uid = getUid();
  const nombre = cleanStr(payload.nombre, 150);
  if (!nombre) throw new Error('Nombre requerido');

  const codigo = cleanStr(payload.codigo, 50);
  const familia_id = cleanStr(payload.familia_id, 128);
  let familia_nombre = '';

  try {
    const existentes = await listarProductos();
    if (codigo) {
      const dup = existentes.find((p) => p.codigo === codigo && p.id !== id);
      if (dup) throw new Error('Ya existe un producto con ese código');
    }

    if (familia_id) {
      const fams = memCache.uid === uid && memCache.familias ? memCache.familias : await listarFamilias();
      const fam = fams.find((f) => f.id === familia_id);
      if (fam) {
        familia_nombre = cleanStr(fam.nombre, 100);
      } else {
        const famSnap = await safeGetDoc(doc(db, 'familias', familia_id), { cacheFirst: true });
        if (famSnap.exists()) {
          familia_nombre = cleanStr(snapData(famSnap).nombre, 100);
        }
      }
    }

    const plainFields = {
      codigo,
      familia_id,
      familia_nombre,
      nombre,
      medida: cleanStr(payload.medida, 100),
      precio: toNum(payload.precio, 0),
      costo: toNum(payload.costo, 0),
      stock_actual: toNum(payload.stock_actual, 0),
      stock_minimo: toNum(payload.stock_minimo, 0),
      activo: 1
    };

    if (id) {
      if (memCache.uid === uid && memCache.productos) {
        memCache.productos = memCache.productos.map((p) => (p.id === id ? { ...p, ...plainFields } : p));
      }
      await commitWrite(() =>
        updateDoc(doc(db, 'productos', id), {
          ...plainFields,
          updatedAt: serverTimestamp()
        })
      );
      return { id, ...plainFields };
    } else {
      const ref = doc(collection(db, 'productos'));
      const created = { id: ref.id, ownerId: uid, ...plainFields };
      if (memCache.uid === uid && memCache.productos) {
        memCache.productos = [...memCache.productos, created];
      }
      await commitWrite(() =>
        setDoc(ref, {
          ownerId: uid,
          ...plainFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        })
      );
      return created;
    }
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Ya existe') || error.message.includes('requerido'))) {
      throw error;
    }
    handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, id ? `productos/${id}` : 'productos');
  }
}

export async function eliminarProducto(id) {
  const uid = auth.currentUser?.uid;
  try {
    if (uid && memCache.uid === uid && memCache.productos) {
      memCache.productos = memCache.productos.map((p) => (p.id === id ? { ...p, activo: 0 } : p));
    }
    await commitWrite(() =>
      updateDoc(doc(db, 'productos', id), {
        activo: 0,
        updatedAt: serverTimestamp()
      })
    );
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productos/${id}`);
  }
}

// ─── CONFIGURACIÓN ──────────────────────────────────────
export async function obtenerConfiguracion() {
  const uid = getUid();
  ensureCacheUid(uid);
  try {
    if (memCache.configuracion) {
      if (shouldRefresh('configuracion')) {
        markRefreshed('configuracion');
        getDoc(doc(db, 'configuracion', uid))
          .then((snap) => {
            if (memCache.uid === uid && snap.exists()) {
              const d = snapData(snap);
              memCache.configuracion = {
                nombre_negocio: d.nombre_negocio || '',
                telefono: d.telefono || '',
                direccion: d.direccion || '',
                logo_url: d.logo_url || ''
              };
            }
          })
          .catch(() => {});
      }
      return memCache.configuracion;
    }

    const snap = await safeGetDoc(doc(db, 'configuracion', uid), { cacheFirst: isCacheWarm(uid) });
    const cfg = !snap.exists()
      ? { nombre_negocio: '', telefono: '', direccion: '', logo_url: '' }
      : {
          nombre_negocio: snapData(snap).nombre_negocio || '',
          telefono: snapData(snap).telefono || '',
          direccion: snapData(snap).direccion || '',
          logo_url: snapData(snap).logo_url || ''
        };
    memCache.configuracion = cfg;
    markRefreshed('configuracion');
    return cfg;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `configuracion/${uid}`);
  }
}

export async function guardarConfiguracion(datos) {
  const uid = getUid();
  const cleanCfg = {
    nombre_negocio: cleanStr(datos.nombre_negocio, 150),
    telefono: cleanStr(datos.telefono, 50),
    direccion: cleanStr(datos.direccion, 250),
    logo_url: cleanStr(datos.logo_url, 500)
  };
  try {
    if (memCache.uid === uid) {
      memCache.configuracion = cleanCfg;
    }
    await commitWrite(() =>
      setDoc(doc(db, 'configuracion', uid), {
        ownerId: uid,
        ...cleanCfg,
        updatedAt: serverTimestamp()
      })
    );
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `configuracion/${uid}`);
  }
}

// ─── CAJAS ──────────────────────────────────────────────
export async function obtenerEstadoCaja() {
  const uid = getUid();
  try {
    const q = query(collection(db, 'cajas'), where('ownerId', '==', uid));
    const cajas = await fetchCollectionFast(uid, 'cajas', q, mapDocCaja);
    const abiertas = cajas
      .filter((c) => c.estado === 'abierta')
      .sort((a, b) => a.fecha_apertura.localeCompare(b.fecha_apertura));

    const caja = abiertas[abiertas.length - 1] || null;
    return { abierta: !!caja, caja };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'cajas');
  }
}

export async function abrirCaja(fondoInicial) {
  const uid = getUid();
  try {
    const estado = await obtenerEstadoCaja();
    if (estado.abierta) throw new Error('Ya hay una caja abierta');

    const ref = doc(collection(db, 'cajas'));
    const nuevaCaja = {
      id: ref.id,
      ownerId: uid,
      usuario_apertura_id: uid,
      fecha_apertura: new Date().toISOString(),
      fondo_inicial: toNum(fondoInicial, 0),
      estado: 'abierta'
    };

    if (memCache.uid === uid) {
      memCache.cajas = [...(memCache.cajas || []), nuevaCaja];
    }

    await commitWrite(() =>
      setDoc(ref, {
        ownerId: uid,
        usuario_apertura_id: uid,
        fecha_apertura: serverTimestamp(),
        fondo_inicial: nuevaCaja.fondo_inicial,
        estado: 'abierta',
        updatedAt: serverTimestamp()
      })
    );
    return { ok: true, caja_id: ref.id };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Ya hay una caja abierta')) throw error;
    handleFirestoreError(error, OperationType.CREATE, 'cajas');
  }
}

export async function cerrarCaja(efectivoContado) {
  const uid = getUid();
  try {
    const estado = await obtenerEstadoCaja();
    if (!estado.abierta || !estado.caja) throw new Error('No hay caja abierta');
    const caja = estado.caja;

    const ventasQ = query(collection(db, 'ventas'), where('ownerId', '==', uid));
    const ventas = await fetchCollectionFast(uid, 'ventas', ventasQ, mapDocFecha);

    let efectivo = 0;
    let transferencia = 0;
    let cheque = 0;
    let cantidad = 0;
    let totalGeneral = 0;

    for (const v of ventas) {
      if (v.estado === 'completada' && v.fecha >= caja.fecha_apertura) {
        if (v.forma_pago === 'efectivo') efectivo += v.total;
        if (v.forma_pago === 'transferencia') transferencia += v.total;
        if (v.forma_pago === 'cheque') cheque += v.total;
        cantidad += 1;
        totalGeneral += v.total;
      }
    }

    const contadoNum = toNum(efectivoContado, 0);
    const efectivoEsperado = (caja.fondo_inicial || 0) + efectivo;
    const diferencia = contadoNum - efectivoEsperado;

    if (memCache.uid === uid && memCache.cajas) {
      memCache.cajas = memCache.cajas.map((c) =>
        c.id === caja.id
          ? { ...c, estado: 'cerrada', efectivo_contado: contadoNum, diferencia }
          : c
      );
    }

    await commitWrite(() =>
      updateDoc(doc(db, 'cajas', caja.id), {
        usuario_cierre_id: uid,
        fecha_cierre: serverTimestamp(),
        efectivo_contado: contadoNum,
        diferencia,
        estado: 'cerrada',
        updatedAt: serverTimestamp()
      })
    );

    return {
      caja_id: caja.id,
      fondo_inicial: caja.fondo_inicial || 0,
      ventas_efectivo: efectivo,
      ventas_transferencia: transferencia,
      ventas_cheque: cheque,
      cantidad_ventas: cantidad,
      total_general: totalGeneral,
      efectivo_esperado: efectivoEsperado,
      efectivo_contado: contadoNum,
      diferencia
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('No hay caja abierta')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, 'cajas');
  }
}

// ─── HELPERS FOR COUNTERS & ITEMS ───────────────────────
async function getCounterState(uid) {
  if (memCache.uid === uid && memCache.counters) {
    return memCache.counters;
  }
  const counterSnap = await safeGetDoc(doc(db, 'counters', uid), { cacheFirst: isCacheWarm(uid) });
  const c = counterSnap.exists()
    ? {
        ventas_seq: snapData(counterSnap).ventas_seq || 0,
        presupuestos_seq: snapData(counterSnap).presupuestos_seq || 0
      }
    : { ventas_seq: 0, presupuestos_seq: 0 };
  if (memCache.uid === uid) memCache.counters = c;
  return c;
}

// ─── VENTAS ─────────────────────────────────────────────
export async function crearVenta({ user, forma_pago, items, cheque_numero, cheque_banco, cheque_fecha }) {
  const uid = getUid();
  if (!items || items.length === 0) {
    throw new Error('La venta debe tener al menos un producto');
  }
  if (!['efectivo', 'transferencia', 'cheque'].includes(forma_pago)) {
    throw new Error('Forma de pago inválida');
  }

  try {
    ensureCacheUid(uid);
    const [counterState, cachedProds] = await Promise.all([
      getCounterState(uid),
      memCache.productos ? Promise.resolve(memCache.productos) : listarProductos()
    ]);

    const prodMap = new Map(cachedProds.map((p) => [p.id, p]));
    const resolvedProds = [];

    for (const item of items) {
      let prod = prodMap.get(item.producto_id);
      if (!prod) {
        const snap = await safeGetDoc(doc(db, 'productos', item.producto_id), { cacheFirst: true });
        if (snap.exists()) prod = { id: snap.id, ...snapData(snap) };
      }
      if (!prod || prod.activo !== 1) {
        throw new Error(`Producto no encontrado (ID ${item.producto_id})`);
      }
      if (prod.stock_actual < item.cantidad) {
        throw new Error(`Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock_actual}`);
      }
      resolvedProds.push({ item, prod, prodRef: doc(db, 'productos', prod.id) });
    }

    const nextNum = (counterState.ventas_seq || 0) + 1;
    const prevPres = counterState.presupuestos_seq || 0;
    const numero = 'V-' + String(nextNum).padStart(4, '0');
    const total = items.reduce((s, i) => s + toNum(i.cantidad, 0) * toNum(i.precio_unitario, 0), 0);

    const counterRef = doc(db, 'counters', uid);
    const ventaRef = doc(collection(db, 'ventas'));
    const batch = writeBatch(db);

    batch.set(counterRef, {
      ownerId: uid,
      ventas_seq: nextNum,
      presupuestos_seq: prevPres,
      updatedAt: serverTimestamp()
    });

    const ventaPlain = {
      ownerId: uid,
      numero,
      presupuesto_id: '',
      cliente_id: '',
      cliente_nombre: '',
      cliente_telefono: '',
      cliente_direccion: '',
      usuario_id: uid,
      usuario_nombre: cleanStr(user?.nombre || 'Cajero', 150),
      total,
      forma_pago,
      estado: 'completada',
      cheque_numero: forma_pago === 'cheque' ? cleanStr(cheque_numero, 50) : '',
      cheque_banco: forma_pago === 'cheque' ? cleanStr(cheque_banco, 100) : '',
      cheque_fecha: forma_pago === 'cheque' ? cleanStr(cheque_fecha, 30) : ''
    };

    batch.set(ventaRef, {
      ...ventaPlain,
      fecha: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const itemsMem = [];
    for (const { item, prod, prodRef } of resolvedProds) {
      const cantidad = toNum(item.cantidad, 1);
      const precio_unitario = toNum(item.precio_unitario, 0);
      const subtotal = cantidad * precio_unitario;
      const itemRef = doc(collection(db, 'ventas', ventaRef.id, 'items'));
      const itemDoc = {
        ownerId: uid,
        venta_id: ventaRef.id,
        producto_id: prod.id,
        producto_nombre: cleanStr(prod.nombre, 150),
        medida: cleanStr(prod.medida, 100),
        codigo: cleanStr(prod.codigo, 50),
        cantidad,
        precio_unitario,
        subtotal
      };
      batch.set(itemRef, itemDoc);
      itemsMem.push({ id: itemRef.id, ...itemDoc });

      batch.update(prodRef, {
        stock_actual: prod.stock_actual - cantidad,
        updatedAt: serverTimestamp()
      });
    }

    // Update memory cache immediately
    memCache.counters = { ventas_seq: nextNum, presupuestos_seq: prevPres };
    if (memCache.productos) {
      const deltaMap = new Map(resolvedProds.map(({ item, prod }) => [prod.id, toNum(item.cantidad, 1)]));
      memCache.productos = memCache.productos.map((p) =>
        deltaMap.has(p.id) ? { ...p, stock_actual: p.stock_actual - deltaMap.get(p.id) } : p
      );
    }
    const ventaMem = { id: ventaRef.id, ...ventaPlain, fecha: new Date().toISOString() };
    memCache.ventas = [ventaMem, ...(memCache.ventas || [])];
    memCache.ventaItems.set(ventaRef.id, itemsMem);

    const { offline } = await commitWrite(() => batch.commit());
    return { id: ventaRef.id, numero, total, offline };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Stock insuficiente') || error.message.includes('Producto no encontrado'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'ventas');
  }
}

export async function listarVentasHoy() {
  const uid = getUid();
  const hoy = new Date().toISOString().slice(0, 10);
  try {
    const q = query(collection(db, 'ventas'), where('ownerId', '==', uid));
    const ventas = await fetchCollectionFast(uid, 'ventas', q, mapDocFecha);
    return ventas
      .filter((v) => v.fecha.slice(0, 10) === hoy)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ventas');
  }
}

export async function obtenerTicketVenta(ventaId) {
  const uid = getUid();
  ensureCacheUid(uid);
  try {
    let venta = memCache.ventas?.find((v) => v.id === ventaId) || null;
    if (!venta) {
      const ventaSnap = await safeGetDoc(doc(db, 'ventas', ventaId), { cacheFirst: true });
      if (!ventaSnap.exists()) throw new Error('Venta no encontrada');
      venta = mapDocFecha(ventaSnap);
    }

    let detalle = memCache.ventaItems.get(ventaId);
    if (!detalle) {
      const itemsQ = query(collection(db, 'ventas', ventaId, 'items'), where('ownerId', '==', uid));
      const itemsSnap = await safeGetDocs(itemsQ);
      detalle = itemsSnap.docs.map(mapDocBasic);
      memCache.ventaItems.set(ventaId, detalle);
    }

    const negocio = await obtenerConfiguracion();
    return { venta, detalle, negocio };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Venta no encontrada')) throw error;
    handleFirestoreError(error, OperationType.GET, `ventas/${ventaId}`);
  }
}

// ─── PRESUPUESTOS ───────────────────────────────────────
export async function crearPresupuesto({
  cliente_nombre,
  cliente_telefono,
  cliente_direccion,
  user,
  items,
  observaciones
}) {
  const uid = getUid();
  if (!items || items.length === 0) {
    throw new Error('El presupuesto debe tener al menos un producto');
  }

  try {
    ensureCacheUid(uid);
    let cliente_id = '';
    const cNombre = cleanStr(cliente_nombre, 150);
    const cTelefono = cleanStr(cliente_telefono, 50);
    const cDireccion = cleanStr(cliente_direccion, 250);
    const batch = writeBatch(db);

    if (cNombre) {
      const cliQ = query(collection(db, 'clientes'), where('ownerId', '==', uid));
      const clientes = await fetchCollectionFast(uid, 'clientes', cliQ, mapDocBasic, false);
      const existente = clientes.find(
        (c) => c.nombre === cNombre && (c.telefono || '') === cTelefono
      );
      if (existente) {
        cliente_id = existente.id;
      } else {
        const cliRef = doc(collection(db, 'clientes'));
        const nuevoCli = {
          ownerId: uid,
          nombre: cNombre,
          telefono: cTelefono,
          direccion: cDireccion,
          activo: 1
        };
        batch.set(cliRef, {
          ...nuevoCli,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        cliente_id = cliRef.id;
        if (memCache.clientes) memCache.clientes = [...memCache.clientes, { id: cliRef.id, ...nuevoCli }];
      }
    }

    const counterState = await getCounterState(uid);
    const prevVentas = counterState.ventas_seq || 0;
    const nextNum = (counterState.presupuestos_seq || 0) + 1;
    const numero = 'PRE-' + String(nextNum).padStart(4, '0');
    const total = items.reduce((s, i) => s + toNum(i.cantidad, 0) * toNum(i.precio_unitario, 0), 0);

    const counterRef = doc(db, 'counters', uid);
    const preRef = doc(collection(db, 'presupuestos'));

    batch.set(counterRef, {
      ownerId: uid,
      ventas_seq: prevVentas,
      presupuestos_seq: nextNum,
      updatedAt: serverTimestamp()
    });

    const prePlain = {
      ownerId: uid,
      numero,
      cliente_id,
      cliente_nombre: cNombre,
      cliente_telefono: cTelefono,
      cliente_direccion: cDireccion,
      usuario_id: uid,
      usuario_nombre: cleanStr(user?.nombre || 'Usuario', 150),
      total,
      estado: 'pendiente',
      observaciones: cleanStr(observaciones, 500)
    };

    batch.set(preRef, {
      ...prePlain,
      fecha: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const itemsMem = [];
    for (const item of items) {
      const cantidad = toNum(item.cantidad, 1);
      const precio_unitario = toNum(item.precio_unitario, 0);
      const itemRef = doc(collection(db, 'presupuestos', preRef.id, 'items'));
      const itemDoc = {
        ownerId: uid,
        presupuesto_id: preRef.id,
        producto_id: cleanStr(item.producto_id, 128),
        producto_nombre: cleanStr(item.nombre || 'Producto', 150),
        medida: cleanStr(item.medida, 100),
        codigo: cleanStr(item.codigo, 50),
        cantidad,
        precio_unitario,
        subtotal: cantidad * precio_unitario
      };
      batch.set(itemRef, itemDoc);
      itemsMem.push({ id: itemRef.id, ...itemDoc });
    }

    memCache.counters = { ventas_seq: prevVentas, presupuestos_seq: nextNum };
    const preMem = { id: preRef.id, ...prePlain, fecha: new Date().toISOString() };
    memCache.presupuestos = [preMem, ...(memCache.presupuestos || [])];
    memCache.presupuestoItems.set(preRef.id, itemsMem);

    const { offline } = await commitWrite(() => batch.commit());
    return { id: preRef.id, numero, total, offline };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'presupuestos');
  }
}

export async function listarPresupuestos() {
  const uid = getUid();
  try {
    const q = query(collection(db, 'presupuestos'), where('ownerId', '==', uid));
    const list = await fetchCollectionFast(uid, 'presupuestos', q, mapDocFecha);
    return [...list].sort((a, b) => b.fecha.localeCompare(a.fecha));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'presupuestos');
  }
}

export async function obtenerPresupuestoDetalle(presupuestoId) {
  const uid = getUid();
  ensureCacheUid(uid);
  try {
    let presupuesto = memCache.presupuestos?.find((p) => p.id === presupuestoId) || null;
    if (!presupuesto) {
      const preSnap = await safeGetDoc(doc(db, 'presupuestos', presupuestoId), { cacheFirst: true });
      if (!preSnap.exists()) throw new Error('Presupuesto no encontrado');
      presupuesto = mapDocFecha(preSnap);
    }

    let detalle = memCache.presupuestoItems.get(presupuestoId);
    if (!detalle) {
      const itemsQ = query(collection(db, 'presupuestos', presupuestoId, 'items'), where('ownerId', '==', uid));
      const itemsSnap = await safeGetDocs(itemsQ);
      detalle = itemsSnap.docs.map(mapDocBasic);
      memCache.presupuestoItems.set(presupuestoId, detalle);
    }

    const negocio = await obtenerConfiguracion();
    return { presupuesto, detalle, negocio };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Presupuesto no encontrado')) throw error;
    handleFirestoreError(error, OperationType.GET, `presupuestos/${presupuestoId}`);
  }
}

export async function actualizarPresupuesto(
  presupuestoId,
  { cliente_nombre, cliente_telefono, cliente_direccion, items, observaciones }
) {
  const uid = getUid();
  if (!items || items.length === 0) {
    throw new Error('El presupuesto debe tener al menos un producto');
  }

  try {
    ensureCacheUid(uid);
    const preRef = doc(db, 'presupuestos', presupuestoId);
    const preSnap = await safeGetDoc(preRef, { cacheFirst: true });
    if (!preSnap.exists()) throw new Error('Presupuesto no encontrado');
    const actual = snapData(preSnap);
    if (actual.estado !== 'pendiente') {
      throw new Error('Solo se pueden editar presupuestos pendientes');
    }

    let cliente_id = '';
    const cNombre = cleanStr(cliente_nombre, 150);
    const cTelefono = cleanStr(cliente_telefono, 50);
    const cDireccion = cleanStr(cliente_direccion, 250);
    const batch = writeBatch(db);

    if (cNombre) {
      const cliQ = query(collection(db, 'clientes'), where('ownerId', '==', uid));
      const clientes = await fetchCollectionFast(uid, 'clientes', cliQ, mapDocBasic, false);
      const existente = clientes.find(
        (c) => c.nombre === cNombre && (c.telefono || '') === cTelefono
      );
      if (existente) {
        cliente_id = existente.id;
      } else {
        const cliRef = doc(collection(db, 'clientes'));
        const nuevoCli = {
          ownerId: uid,
          nombre: cNombre,
          telefono: cTelefono,
          direccion: cDireccion,
          activo: 1
        };
        batch.set(cliRef, {
          ...nuevoCli,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        cliente_id = cliRef.id;
        if (memCache.clientes) memCache.clientes = [...memCache.clientes, { id: cliRef.id, ...nuevoCli }];
      }
    }

    const oldItemsQ = query(collection(db, 'presupuestos', presupuestoId, 'items'), where('ownerId', '==', uid));
    const oldItemsSnap = await safeGetDocs(oldItemsQ);
    for (const oldDoc of oldItemsSnap.docs) {
      batch.delete(oldDoc.ref);
    }

    const total = items.reduce((s, i) => s + toNum(i.cantidad, 0) * toNum(i.precio_unitario, 0), 0);
    const cleanObs = cleanStr(observaciones, 500);

    batch.update(preRef, {
      cliente_id,
      cliente_nombre: cNombre,
      cliente_telefono: cTelefono,
      cliente_direccion: cDireccion,
      total,
      observaciones: cleanObs,
      updatedAt: serverTimestamp()
    });

    const itemsMem = [];
    for (const item of items) {
      const cantidad = toNum(item.cantidad, 1);
      const precio_unitario = toNum(item.precio_unitario, 0);
      const itemRef = doc(collection(db, 'presupuestos', presupuestoId, 'items'));
      const itemDoc = {
        ownerId: uid,
        presupuesto_id: presupuestoId,
        producto_id: cleanStr(item.producto_id, 128),
        producto_nombre: cleanStr(item.nombre || item.producto_nombre || 'Producto', 150),
        medida: cleanStr(item.medida, 100),
        codigo: cleanStr(item.codigo, 50),
        cantidad,
        precio_unitario,
        subtotal: cantidad * precio_unitario
      };
      batch.set(itemRef, itemDoc);
      itemsMem.push({ id: itemRef.id, ...itemDoc });
    }

    if (memCache.presupuestos) {
      memCache.presupuestos = memCache.presupuestos.map((p) =>
        p.id === presupuestoId
          ? {
              ...p,
              cliente_id,
              cliente_nombre: cNombre,
              cliente_telefono: cTelefono,
              cliente_direccion: cDireccion,
              total,
              observaciones: cleanObs
            }
          : p
      );
    }
    memCache.presupuestoItems.set(presupuestoId, itemsMem);

    const { offline } = await commitWrite(() => batch.commit());
    return { id: presupuestoId, numero: actual.numero, total, offline };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Presupuesto no encontrado') ||
        error.message.includes('pendientes') ||
        error.message.includes('al menos un producto'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `presupuestos/${presupuestoId}`);
  }
}

export async function convertirPresupuestoAVenta(presupuestoId, { forma_pago, user, cheque_numero, cheque_banco, cheque_fecha }) {
  const uid = getUid();
  try {
    ensureCacheUid(uid);
    const preRef = doc(db, 'presupuestos', presupuestoId);
    const preSnap = await safeGetDoc(preRef, { cacheFirst: true });
    if (!preSnap.exists()) throw new Error('Presupuesto no encontrado');
    const presupuesto = snapData(preSnap);
    if (presupuesto.estado !== 'pendiente') {
      throw new Error('Este presupuesto ya fue procesado');
    }

    let detalle = memCache.presupuestoItems.get(presupuestoId);
    if (!detalle) {
      const itemsQ = query(collection(db, 'presupuestos', presupuestoId, 'items'), where('ownerId', '==', uid));
      const itemsSnap = await safeGetDocs(itemsQ);
      detalle = itemsSnap.docs.map(mapDocBasic);
    }

    const [counterState, cachedProds] = await Promise.all([
      getCounterState(uid),
      memCache.productos ? Promise.resolve(memCache.productos) : listarProductos()
    ]);

    const prodMap = new Map(cachedProds.map((p) => [p.id, p]));
    const resolvedProds = [];

    for (const item of detalle) {
      let prod = prodMap.get(item.producto_id);
      if (!prod) {
        const snap = await safeGetDoc(doc(db, 'productos', item.producto_id), { cacheFirst: true });
        if (snap.exists()) prod = { id: snap.id, ...snapData(snap) };
      }
      if (!prod) {
        throw new Error(`Producto no encontrado (${item.producto_nombre})`);
      }
      if (prod.stock_actual < item.cantidad) {
        throw new Error(`Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock_actual}`);
      }
      resolvedProds.push({ item, prod, prodRef: doc(db, 'productos', prod.id) });
    }

    const nextNum = (counterState.ventas_seq || 0) + 1;
    const prevPres = counterState.presupuestos_seq || 0;
    const numero = 'V-' + String(nextNum).padStart(4, '0');
    const ventaRef = doc(collection(db, 'ventas'));
    const counterRef = doc(db, 'counters', uid);
    const batch = writeBatch(db);

    batch.set(counterRef, {
      ownerId: uid,
      ventas_seq: nextNum,
      presupuestos_seq: prevPres,
      updatedAt: serverTimestamp()
    });

    const ventaPlain = {
      ownerId: uid,
      numero,
      presupuesto_id: presupuestoId,
      cliente_id: presupuesto.cliente_id || '',
      cliente_nombre: presupuesto.cliente_nombre || '',
      cliente_telefono: presupuesto.cliente_telefono || '',
      cliente_direccion: presupuesto.cliente_direccion || '',
      usuario_id: uid,
      usuario_nombre: cleanStr(user?.nombre || 'Cajero', 150),
      total: presupuesto.total || 0,
      forma_pago,
      estado: 'completada',
      cheque_numero: forma_pago === 'cheque' ? cleanStr(cheque_numero, 50) : '',
      cheque_banco: forma_pago === 'cheque' ? cleanStr(cheque_banco, 100) : '',
      cheque_fecha: forma_pago === 'cheque' ? cleanStr(cheque_fecha, 30) : ''
    };

    batch.set(ventaRef, {
      ...ventaPlain,
      fecha: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const ventaItemsMem = [];
    for (const { item, prod, prodRef } of resolvedProds) {
      const itemRef = doc(collection(db, 'ventas', ventaRef.id, 'items'));
      const itemDoc = {
        ownerId: uid,
        venta_id: ventaRef.id,
        producto_id: item.producto_id,
        producto_nombre: cleanStr(item.producto_nombre || prod.nombre, 150),
        medida: cleanStr(item.medida || prod.medida, 100),
        codigo: cleanStr(item.codigo || prod.codigo, 50),
        cantidad: item.cantidad,
        precio_unitario: item.precio_unitario,
        subtotal: item.subtotal
      };
      batch.set(itemRef, itemDoc);
      ventaItemsMem.push({ id: itemRef.id, ...itemDoc });

      batch.update(prodRef, {
        stock_actual: prod.stock_actual - item.cantidad,
        updatedAt: serverTimestamp()
      });
    }

    batch.update(preRef, {
      estado: 'vendido',
      updatedAt: serverTimestamp()
    });

    memCache.counters = { ventas_seq: nextNum, presupuestos_seq: prevPres };
    if (memCache.productos) {
      const deltaMap = new Map(resolvedProds.map(({ item, prod }) => [prod.id, item.cantidad]));
      memCache.productos = memCache.productos.map((p) =>
        deltaMap.has(p.id) ? { ...p, stock_actual: p.stock_actual - deltaMap.get(p.id) } : p
      );
    }
    if (memCache.presupuestos) {
      memCache.presupuestos = memCache.presupuestos.map((p) =>
        p.id === presupuestoId ? { ...p, estado: 'vendido' } : p
      );
    }
    memCache.ventas = [{ id: ventaRef.id, ...ventaPlain, fecha: new Date().toISOString() }, ...(memCache.ventas || [])];
    memCache.ventaItems.set(ventaRef.id, ventaItemsMem);

    const { offline } = await commitWrite(() => batch.commit());
    return { venta_id: ventaRef.id, numero_venta: numero, offline };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Presupuesto no encontrado') ||
        error.message.includes('procesado') ||
        error.message.includes('Stock insuficiente'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `presupuestos/${presupuestoId}/convertir`);
  }
}

// ─── REPORTES ───────────────────────────────────────────
export async function obtenerReportes(desde, hasta) {
  const uid = getUid();
  const fDesde = desde || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
  const fHasta = hasta || new Date().toISOString().split('T')[0];

  try {
    const ventasQ = query(collection(db, 'ventas'), where('ownerId', '==', uid));
    const ventasAll = await fetchCollectionFast(uid, 'ventas', ventasQ, mapDocFecha);

    const ventasRango = ventasAll.filter((v) => {
      const dia = v.fecha.slice(0, 10);
      return dia >= fDesde && dia <= fHasta && v.estado === 'completada';
    });

    const resumen = {
      cantidad_ventas: ventasRango.length,
      total_ingresos: ventasRango.reduce((s, v) => s + (v.total || 0), 0)
    };

    const pagoMap = new Map();
    for (const v of ventasRango) {
      pagoMap.set(v.forma_pago, (pagoMap.get(v.forma_pago) || 0) + (v.total || 0));
    }
    const porPago = Array.from(pagoMap.entries()).map(([forma_pago, total]) => ({ forma_pago, total }));

    const itemLists = await Promise.all(
      ventasRango.map(async (v) => {
        const cached = memCache.ventaItems.get(v.id);
        if (cached) return cached;
        const snap = await safeGetDocs(query(collection(db, 'ventas', v.id, 'items'), where('ownerId', '==', uid)));
        const items = snap.docs.map(mapDocBasic);
        memCache.ventaItems.set(v.id, items);
        return items;
      })
    );

    const prodMap = new Map();
    for (const list of itemLists) {
      for (const item of list) {
        const existing = prodMap.get(item.producto_id) || {
          nombre: item.producto_nombre,
          medida: item.medida || '',
          cantidad_vendida: 0,
          total_generado: 0
        };
        existing.cantidad_vendida += item.cantidad || 0;
        existing.total_generado += item.subtotal || 0;
        prodMap.set(item.producto_id, existing);
      }
    }

    const topProductos = Array.from(prodMap.values())
      .sort((a, b) => b.cantidad_vendida - a.cantidad_vendida)
      .slice(0, 10);

    return {
      desde: fDesde,
      hasta: fHasta,
      resumen,
      porPago,
      topProductos
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ventas');
  }
}
