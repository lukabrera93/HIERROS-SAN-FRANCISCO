import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore';
import { db, auth, OperationType, handleFirestoreError } from '../firebase';

const BOOTSTRAP_ADMIN_EMAIL = 'lukabrera93@gmail.com';
const DEFAULT_FAMILIAS = ['Caños', 'Varillas', 'Perfiles', 'Mallas', 'Accesorios'];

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

function getUid() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión no iniciada');
  return uid;
}

// ─── USER PROFILE & BOOTSTRAP ───────────────────────────
export async function syncUserProfile(fbUser) {
  const uid = fbUser.uid;
  const email = cleanStr(fbUser.email || '', 254);
  const nombre = cleanStr(fbUser.displayName || email.split('@')[0] || 'Usuario', 150) || 'Usuario';

  let isAdmin = fbUser.emailVerified && email === BOOTSTRAP_ADMIN_EMAIL;
  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) isAdmin = true;
    } catch {
      // Not an admin
    }
  }

  const userRef = doc(db, 'users', uid);
  let rol = isAdmin ? 'admin' : 'cajero';

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        nombre,
        rol,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      const data = snap.data();
      rol = isAdmin ? 'admin' : (data.rol || 'cajero');
      await updateDoc(userRef, {
        nombre,
        ...(isAdmin && data.rol !== 'admin' ? { rol: 'admin' } : {}),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const privateRef = doc(db, 'users', uid, 'private', 'info');
  try {
    if (email.length >= 3) {
      await setDoc(privateRef, {
        email,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/private/info`);
  }

  // Seed default familias once if workspace has none
  try {
    const famQ = query(collection(db, 'familias'), where('ownerId', '==', uid));
    const famSnap = await getDocs(famQ);
    if (famSnap.empty) {
      await Promise.all(
        DEFAULT_FAMILIAS.map((famNombre, idx) =>
          addDoc(collection(db, 'familias'), {
            ownerId: uid,
            nombre: famNombre,
            orden: idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          })
        )
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'familias');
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
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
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
    const ref = await addDoc(collection(db, 'familias'), {
      ownerId: uid,
      nombre: cleanNombre,
      orden: maxOrden + 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return { id: ref.id, ownerId: uid, nombre: cleanNombre, orden: maxOrden + 1 };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'familias');
  }
}

export async function eliminarFamilia(id) {
  const uid = getUid();
  try {
    const prodQ = query(collection(db, 'productos'), where('ownerId', '==', uid));
    const prodSnap = await getDocs(prodQ);
    const tieneProductos = prodSnap.docs.some((d) => d.data().familia_id === id);
    if (tieneProductos) {
      throw new Error('No se puede eliminar: tiene productos asociados');
    }
    await deleteDoc(doc(db, 'familias', id));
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
    const snap = await getDocs(q);
    let items = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((p) => p.activo === 1);

    if (soloStockBajo) {
      items = items
        .filter((p) => p.stock_actual <= p.stock_minimo)
        .sort((a, b) => a.stock_actual - b.stock_actual);
    } else {
      if (familiaId) {
        items = items.filter((p) => p.familia_id === familiaId);
      }
      items.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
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
      const famSnap = await getDoc(doc(db, 'familias', familia_id));
      if (famSnap.exists()) {
        familia_nombre = cleanStr(famSnap.data().nombre, 100);
      }
    }

    const baseData = {
      codigo,
      familia_id,
      familia_nombre,
      nombre,
      medida: cleanStr(payload.medida, 100),
      precio: toNum(payload.precio, 0),
      costo: toNum(payload.costo, 0),
      stock_actual: toNum(payload.stock_actual, 0),
      stock_minimo: toNum(payload.stock_minimo, 0),
      activo: 1,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(doc(db, 'productos', id), baseData);
      return { id, ...baseData };
    } else {
      const ref = await addDoc(collection(db, 'productos'), {
        ownerId: uid,
        ...baseData,
        createdAt: serverTimestamp()
      });
      return { id: ref.id, ownerId: uid, ...baseData };
    }
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Ya existe') || error.message.includes('requerido'))) {
      throw error;
    }
    handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, id ? `productos/${id}` : 'productos');
  }
}

export async function eliminarProducto(id) {
  try {
    await updateDoc(doc(db, 'productos', id), {
      activo: 0,
      updatedAt: serverTimestamp()
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productos/${id}`);
  }
}

// ─── CONFIGURACIÓN ──────────────────────────────────────
export async function obtenerConfiguracion() {
  const uid = getUid();
  try {
    const snap = await getDoc(doc(db, 'configuracion', uid));
    if (!snap.exists()) {
      return { nombre_negocio: '', telefono: '', direccion: '', logo_url: '' };
    }
    const d = snap.data();
    return {
      nombre_negocio: d.nombre_negocio || '',
      telefono: d.telefono || '',
      direccion: d.direccion || '',
      logo_url: d.logo_url || ''
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `configuracion/${uid}`);
  }
}

export async function guardarConfiguracion(datos) {
  const uid = getUid();
  try {
    await setDoc(doc(db, 'configuracion', uid), {
      ownerId: uid,
      nombre_negocio: cleanStr(datos.nombre_negocio, 150),
      telefono: cleanStr(datos.telefono, 50),
      direccion: cleanStr(datos.direccion, 250),
      logo_url: cleanStr(datos.logo_url, 500),
      updatedAt: serverTimestamp()
    });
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
    const snap = await getDocs(q);
    const abiertas = snap.docs
      .map((d) => ({
        id: d.id,
        ...d.data(),
        fecha_apertura: tsToIso(d.data().fecha_apertura)
      }))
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

    const ref = await addDoc(collection(db, 'cajas'), {
      ownerId: uid,
      usuario_apertura_id: uid,
      fecha_apertura: serverTimestamp(),
      fondo_inicial: toNum(fondoInicial, 0),
      estado: 'abierta',
      updatedAt: serverTimestamp()
    });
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
    const ventasSnap = await getDocs(ventasQ);

    let efectivo = 0;
    let transferencia = 0;
    let cheque = 0;
    let cantidad = 0;
    let totalGeneral = 0;

    for (const d of ventasSnap.docs) {
      const v = d.data();
      const fechaIso = tsToIso(v.fecha);
      if (v.estado === 'completada' && fechaIso >= caja.fecha_apertura) {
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

    await updateDoc(doc(db, 'cajas', caja.id), {
      usuario_cierre_id: uid,
      fecha_cierre: serverTimestamp(),
      efectivo_contado: contadoNum,
      diferencia,
      estado: 'cerrada',
      updatedAt: serverTimestamp()
    });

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
    const result = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'counters', uid);
      const counterSnap = await tx.get(counterRef);

      const prodSnapshots = [];
      for (const item of items) {
        const prodRef = doc(db, 'productos', item.producto_id);
        const prodSnap = await tx.get(prodRef);
        prodSnapshots.push({ item, prodRef, prodSnap });
      }

      for (const { item, prodSnap } of prodSnapshots) {
        if (!prodSnap.exists() || prodSnap.data().activo !== 1) {
          throw new Error(`Producto no encontrado (ID ${item.producto_id})`);
        }
        const prod = prodSnap.data();
        if (prod.stock_actual < item.cantidad) {
          throw new Error(`Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock_actual}`);
        }
      }

      const prevVentas = counterSnap.exists() ? (counterSnap.data().ventas_seq || 0) : 0;
      const prevPres = counterSnap.exists() ? (counterSnap.data().presupuestos_seq || 0) : 0;
      const nextNum = prevVentas + 1;
      const numero = 'V-' + String(nextNum).padStart(4, '0');
      const total = items.reduce((s, i) => s + toNum(i.cantidad, 0) * toNum(i.precio_unitario, 0), 0);

      const ventaRef = doc(collection(db, 'ventas'));

      tx.set(counterRef, {
        ownerId: uid,
        ventas_seq: nextNum,
        presupuestos_seq: prevPres,
        updatedAt: serverTimestamp()
      });

      tx.set(ventaRef, {
        ownerId: uid,
        numero,
        presupuesto_id: '',
        cliente_id: '',
        cliente_nombre: '',
        cliente_telefono: '',
        cliente_direccion: '',
        usuario_id: uid,
        usuario_nombre: cleanStr(user?.nombre || 'Cajero', 150),
        fecha: serverTimestamp(),
        total,
        forma_pago,
        estado: 'completada',
        cheque_numero: forma_pago === 'cheque' ? cleanStr(cheque_numero, 50) : '',
        cheque_banco: forma_pago === 'cheque' ? cleanStr(cheque_banco, 100) : '',
        cheque_fecha: forma_pago === 'cheque' ? cleanStr(cheque_fecha, 30) : '',
        updatedAt: serverTimestamp()
      });

      for (const { item, prodRef, prodSnap } of prodSnapshots) {
        const prod = prodSnap.data();
        const cantidad = toNum(item.cantidad, 1);
        const precio_unitario = toNum(item.precio_unitario, 0);
        const subtotal = cantidad * precio_unitario;
        const itemRef = doc(collection(db, 'ventas', ventaRef.id, 'items'));

        tx.set(itemRef, {
          ownerId: uid,
          venta_id: ventaRef.id,
          producto_id: prodSnap.id,
          producto_nombre: cleanStr(prod.nombre, 150),
          medida: cleanStr(prod.medida, 100),
          codigo: cleanStr(prod.codigo, 50),
          cantidad,
          precio_unitario,
          subtotal
        });

        tx.update(prodRef, {
          stock_actual: prod.stock_actual - cantidad,
          updatedAt: serverTimestamp()
        });
      }

      return { id: ventaRef.id, numero, total };
    });

    return result;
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
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...d.data(),
        fecha: tsToIso(d.data().fecha)
      }))
      .filter((v) => v.fecha.slice(0, 10) === hoy)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ventas');
  }
}

export async function obtenerTicketVenta(ventaId) {
  const uid = getUid();
  try {
    const ventaSnap = await getDoc(doc(db, 'ventas', ventaId));
    if (!ventaSnap.exists()) throw new Error('Venta no encontrada');
    const vData = ventaSnap.data();
    const venta = {
      id: ventaSnap.id,
      ...vData,
      fecha: tsToIso(vData.fecha)
    };

    const itemsQ = query(collection(db, 'ventas', ventaId, 'items'), where('ownerId', '==', uid));
    const itemsSnap = await getDocs(itemsQ);
    const detalle = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
    let cliente_id = '';
    const cNombre = cleanStr(cliente_nombre, 150);
    const cTelefono = cleanStr(cliente_telefono, 50);
    const cDireccion = cleanStr(cliente_direccion, 250);

    if (cNombre) {
      const cliQ = query(collection(db, 'clientes'), where('ownerId', '==', uid));
      const cliSnap = await getDocs(cliQ);
      const existente = cliSnap.docs.find(
        (d) => d.data().nombre === cNombre && (d.data().telefono || '') === cTelefono
      );
      if (existente) {
        cliente_id = existente.id;
      } else {
        const cliRef = await addDoc(collection(db, 'clientes'), {
          ownerId: uid,
          nombre: cNombre,
          telefono: cTelefono,
          direccion: cDireccion,
          activo: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        cliente_id = cliRef.id;
      }
    }

    const result = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'counters', uid);
      const counterSnap = await tx.get(counterRef);

      const prevVentas = counterSnap.exists() ? (counterSnap.data().ventas_seq || 0) : 0;
      const prevPres = counterSnap.exists() ? (counterSnap.data().presupuestos_seq || 0) : 0;
      const nextNum = prevPres + 1;
      const numero = 'PRE-' + String(nextNum).padStart(4, '0');
      const total = items.reduce((s, i) => s + toNum(i.cantidad, 0) * toNum(i.precio_unitario, 0), 0);

      const preRef = doc(collection(db, 'presupuestos'));

      tx.set(counterRef, {
        ownerId: uid,
        ventas_seq: prevVentas,
        presupuestos_seq: nextNum,
        updatedAt: serverTimestamp()
      });

      tx.set(preRef, {
        ownerId: uid,
        numero,
        cliente_id,
        cliente_nombre: cNombre,
        cliente_telefono: cTelefono,
        cliente_direccion: cDireccion,
        usuario_id: uid,
        usuario_nombre: cleanStr(user?.nombre || 'Usuario', 150),
        fecha: serverTimestamp(),
        total,
        estado: 'pendiente',
        observaciones: cleanStr(observaciones, 500),
        updatedAt: serverTimestamp()
      });

      for (const item of items) {
        const cantidad = toNum(item.cantidad, 1);
        const precio_unitario = toNum(item.precio_unitario, 0);
        const itemRef = doc(collection(db, 'presupuestos', preRef.id, 'items'));
        tx.set(itemRef, {
          ownerId: uid,
          presupuesto_id: preRef.id,
          producto_id: cleanStr(item.producto_id, 128),
          producto_nombre: cleanStr(item.nombre || 'Producto', 150),
          medida: cleanStr(item.medida, 100),
          codigo: cleanStr(item.codigo, 50),
          cantidad,
          precio_unitario,
          subtotal: cantidad * precio_unitario
        });
      }

      return { id: preRef.id, numero, total };
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'presupuestos');
  }
}

export async function listarPresupuestos() {
  const uid = getUid();
  try {
    const q = query(collection(db, 'presupuestos'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...d.data(),
        fecha: tsToIso(d.data().fecha)
      }))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'presupuestos');
  }
}

export async function obtenerPresupuestoDetalle(presupuestoId) {
  const uid = getUid();
  try {
    const preSnap = await getDoc(doc(db, 'presupuestos', presupuestoId));
    if (!preSnap.exists()) throw new Error('Presupuesto no encontrado');
    const pData = preSnap.data();
    const presupuesto = {
      id: preSnap.id,
      ...pData,
      fecha: tsToIso(pData.fecha)
    };

    const itemsQ = query(collection(db, 'presupuestos', presupuestoId, 'items'), where('ownerId', '==', uid));
    const itemsSnap = await getDocs(itemsQ);
    const detalle = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const negocio = await obtenerConfiguracion();

    return { presupuesto, detalle, negocio };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Presupuesto no encontrado')) throw error;
    handleFirestoreError(error, OperationType.GET, `presupuestos/${presupuestoId}`);
  }
}

export async function convertirPresupuestoAVenta(presupuestoId, { forma_pago, user, cheque_numero, cheque_banco, cheque_fecha }) {
  const uid = getUid();
  try {
    const itemsQ = query(collection(db, 'presupuestos', presupuestoId, 'items'), where('ownerId', '==', uid));
    const itemsSnap = await getDocs(itemsQ);
    const detalle = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const result = await runTransaction(db, async (tx) => {
      const preRef = doc(db, 'presupuestos', presupuestoId);
      const preSnap = await tx.get(preRef);
      if (!preSnap.exists()) throw new Error('Presupuesto no encontrado');
      const presupuesto = preSnap.data();
      if (presupuesto.estado !== 'pendiente') {
        throw new Error('Este presupuesto ya fue procesado');
      }

      const counterRef = doc(db, 'counters', uid);
      const counterSnap = await tx.get(counterRef);

      const prodSnapshots = [];
      for (const item of detalle) {
        const prodRef = doc(db, 'productos', item.producto_id);
        const prodSnap = await tx.get(prodRef);
        prodSnapshots.push({ item, prodRef, prodSnap });
      }

      for (const { item, prodSnap } of prodSnapshots) {
        if (!prodSnap.exists()) {
          throw new Error(`Producto no encontrado (${item.producto_nombre})`);
        }
        const prod = prodSnap.data();
        if (prod.stock_actual < item.cantidad) {
          throw new Error(`Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock_actual}`);
        }
      }

      const prevVentas = counterSnap.exists() ? (counterSnap.data().ventas_seq || 0) : 0;
      const prevPres = counterSnap.exists() ? (counterSnap.data().presupuestos_seq || 0) : 0;
      const nextNum = prevVentas + 1;
      const numero = 'V-' + String(nextNum).padStart(4, '0');
      const ventaRef = doc(collection(db, 'ventas'));

      tx.set(counterRef, {
        ownerId: uid,
        ventas_seq: nextNum,
        presupuestos_seq: prevPres,
        updatedAt: serverTimestamp()
      });

      tx.set(ventaRef, {
        ownerId: uid,
        numero,
        presupuesto_id: presupuestoId,
        cliente_id: presupuesto.cliente_id || '',
        cliente_nombre: presupuesto.cliente_nombre || '',
        cliente_telefono: presupuesto.cliente_telefono || '',
        cliente_direccion: presupuesto.cliente_direccion || '',
        usuario_id: uid,
        usuario_nombre: cleanStr(user?.nombre || 'Cajero', 150),
        fecha: serverTimestamp(),
        total: presupuesto.total || 0,
        forma_pago,
        estado: 'completada',
        cheque_numero: forma_pago === 'cheque' ? cleanStr(cheque_numero, 50) : '',
        cheque_banco: forma_pago === 'cheque' ? cleanStr(cheque_banco, 100) : '',
        cheque_fecha: forma_pago === 'cheque' ? cleanStr(cheque_fecha, 30) : '',
        updatedAt: serverTimestamp()
      });

      for (const { item, prodRef, prodSnap } of prodSnapshots) {
        const prod = prodSnap.data();
        const itemRef = doc(collection(db, 'ventas', ventaRef.id, 'items'));
        tx.set(itemRef, {
          ownerId: uid,
          venta_id: ventaRef.id,
          producto_id: item.producto_id,
          producto_nombre: cleanStr(item.producto_nombre || prod.nombre, 150),
          medida: cleanStr(item.medida || prod.medida, 100),
          codigo: cleanStr(item.codigo || prod.codigo, 50),
          cantidad: item.cantidad,
          precio_unitario: item.precio_unitario,
          subtotal: item.subtotal
        });
        tx.update(prodRef, {
          stock_actual: prod.stock_actual - item.cantidad,
          updatedAt: serverTimestamp()
        });
      }

      tx.update(preRef, {
        estado: 'vendido',
        updatedAt: serverTimestamp()
      });

      return { venta_id: ventaRef.id, numero_venta: numero };
    });

    return result;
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
    const ventasSnap = await getDocs(ventasQ);

    const ventasRango = ventasSnap.docs
      .map((d) => ({
        id: d.id,
        ...d.data(),
        fechaIso: tsToIso(d.data().fecha)
      }))
      .filter((v) => {
        const dia = v.fechaIso.slice(0, 10);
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

    const itemSnaps = await Promise.all(
      ventasRango.map((v) =>
        getDocs(query(collection(db, 'ventas', v.id, 'items'), where('ownerId', '==', uid)))
      )
    );

    const prodMap = new Map();
    for (const snap of itemSnaps) {
      for (const docItem of snap.docs) {
        const item = docItem.data();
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
