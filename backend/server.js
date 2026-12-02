import express from 'express';
import cors from 'cors';
import fs from 'fs';
import { exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import db, { nextId } from './database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// ─── AUTH ───────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { usuario, password } = req.body;
  const user = db.usuarios.find(u => u.usuario === usuario && u.password === password);
  if (!user) return res.status(401).json({ error: 'Credenciales incorrectas' });
  res.json({
    user: { id: user.id, nombre: user.nombre, usuario: user.usuario, rol: user.rol }
  });
});

// ─── FAMILIAS ───────────────────────────────────────────
app.get('/api/familias', (req, res) => {
  const list = [...db.familias].sort((a, b) => a.orden - b.orden);
  res.json(list);
});

app.post('/api/familias', (req, res) => {
  const { nombre } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre requerido' });
  const maxOrden = db.familias.reduce((m, f) => Math.max(m, f.orden || 0), 0);
  const nueva = { id: nextId('familias'), nombre, orden: maxOrden + 1 };
  db.familias.push(nueva);
  res.json(nueva);
});

app.put('/api/familias/:id', (req, res) => {
  const id = Number(req.params.id);
  const familia = db.familias.find(f => f.id === id);
  if (!familia) return res.status(404).json({ error: 'Familia no encontrada' });
  familia.nombre = req.body.nombre;
  res.json(familia);
});

app.delete('/api/familias/:id', (req, res) => {
  const id = Number(req.params.id);
  const tieneProductos = db.productos.some(p => Number(p.familia_id) === id);
  if (tieneProductos) {
    return res.status(400).json({ error: 'No se puede eliminar: tiene productos asociados' });
  }
  db.familias = db.familias.filter(f => f.id !== id);
  res.json({ ok: true });
});

// ─── PRODUCTOS ──────────────────────────────────────────
function getFamiliaNombre(familiaId) {
  if (!familiaId) return null;
  const f = db.familias.find(fam => fam.id === Number(familiaId));
  return f ? f.nombre : null;
}

app.get('/api/productos', (req, res) => {
  const { familia_id } = req.query;
  let list = db.productos.filter(p => p.activo === 1);
  if (familia_id) {
    list = list.filter(p => Number(p.familia_id) === Number(familia_id));
  }
  list = list
    .map(p => ({ ...p, familia_nombre: getFamiliaNombre(p.familia_id) }))
    .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
  res.json(list);
});

app.get('/api/productos/stock-bajo', (req, res) => {
  const list = db.productos
    .filter(p => p.activo === 1 && p.stock_actual <= p.stock_minimo)
    .map(p => ({ ...p, familia_nombre: getFamiliaNombre(p.familia_id) }))
    .sort((a, b) => a.stock_actual - b.stock_actual);
  res.json(list);
});

app.get('/api/productos/:id', (req, res) => {
  const id = Number(req.params.id);
  const p = db.productos.find(prod => prod.id === id);
  if (!p) return res.status(404).json({ error: 'No encontrado' });
  res.json(p);
});

app.post('/api/productos', (req, res) => {
  const { codigo, familia_id, nombre, medida, precio, costo, stock_actual, stock_minimo } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Nombre requerido' });
  const codigoTrimmed = codigo && codigo.trim() ? codigo.trim() : null;
  if (codigoTrimmed) {
    if (db.productos.some(p => p.codigo === codigoTrimmed && p.activo === 1)) {
      return res.status(400).json({ error: 'Ya existe un producto con ese código' });
    }
  }
  const nuevo = {
    id: nextId('productos'),
    codigo: codigoTrimmed,
    familia_id: familia_id ? Number(familia_id) : null,
    nombre,
    medida: medida || '',
    precio: Number(precio) || 0,
    costo: Number(costo) || 0,
    stock_actual: Number(stock_actual) || 0,
    stock_minimo: Number(stock_minimo) || 0,
    activo: 1
  };
  db.productos.push(nuevo);
  res.json(nuevo);
});

app.put('/api/productos/:id', (req, res) => {
  const id = Number(req.params.id);
  const prod = db.productos.find(p => p.id === id);
  if (!prod) return res.status(404).json({ error: 'No encontrado' });

  const { codigo, familia_id, nombre, medida, precio, costo, stock_actual, stock_minimo, activo } = req.body;
  const codigoTrimmed = codigo && codigo.trim() ? codigo.trim() : null;
  if (codigoTrimmed) {
    if (db.productos.some(p => p.codigo === codigoTrimmed && p.id !== id && p.activo === 1)) {
      return res.status(400).json({ error: 'Ya existe otro producto con ese código' });
    }
  }

  prod.codigo = codigoTrimmed;
  prod.familia_id = familia_id ? Number(familia_id) : null;
  prod.nombre = nombre;
  prod.medida = medida || '';
  prod.precio = Number(precio) || 0;
  prod.costo = Number(costo) || 0;
  prod.stock_actual = Number(stock_actual) || 0;
  prod.stock_minimo = Number(stock_minimo) || 0;
  prod.activo = activo !== undefined ? activo : 1;

  res.json(prod);
});

app.delete('/api/productos/:id', (req, res) => {
  const id = Number(req.params.id);
  const prod = db.productos.find(p => p.id === id);
  if (prod) prod.activo = 0;
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// ─── HELPERS ────────────────────────────────────────────
function upsertConfig(clave, valor) {
  const existing = db.configuracion.find(c => c.clave === clave);
  if (existing) {
    existing.valor = String(valor);
  } else {
    db.configuracion.push({ id: nextId('configuracion'), clave, valor: String(valor) });
  }
}

function getNegocioConfig() {
  const keys = ['nombre_negocio', 'telefono', 'direccion', 'logo_url'];
  const negocio = {};
  db.configuracion
    .filter(c => keys.includes(c.clave))
    .forEach(c => { negocio[c.clave] = c.valor; });
  return negocio;
}

// ─── VENTAS ─────────────────────────────────────────────
app.post('/api/ventas', (req, res) => {
  const { cliente_id, usuario_id, forma_pago, items, cheque_numero, cheque_banco, cheque_fecha } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'La venta debe tener al menos un producto' });
  }
  if (!['efectivo', 'transferencia', 'cheque'].includes(forma_pago)) {
    return res.status(400).json({ error: 'Forma de pago inválida' });
  }

  for (const item of items) {
    const prod = db.productos.find(p => p.id === Number(item.producto_id) && p.activo === 1);
    if (!prod) return res.status(400).json({ error: `Producto no encontrado (ID ${item.producto_id})` });
    if (prod.stock_actual < item.cantidad) {
      return res.status(400).json({ error: `Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock_actual}` });
    }
  }

  try {
    const ultimo = db.ventas[db.ventas.length - 1];
    const num = ultimo ? parseInt(ultimo.numero.replace('V-', ''), 10) + 1 : 1;
    const numero = 'V-' + String(num).padStart(4, '0');
    const total = items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);

    const venta = {
      id: nextId('ventas'),
      numero,
      presupuesto_id: null,
      cliente_id: cliente_id ? Number(cliente_id) : null,
      usuario_id: usuario_id ? Number(usuario_id) : null,
      fecha: new Date().toISOString(),
      total,
      forma_pago,
      estado: 'completada'
    };
    db.ventas.push(venta);

    for (const item of items) {
      const subtotal = item.cantidad * item.precio_unitario;
      db.detalle_venta.push({
        id: nextId('detalle_venta'),
        venta_id: venta.id,
        producto_id: Number(item.producto_id),
        cantidad: item.cantidad,
        precio_unitario: item.precio_unitario,
        subtotal
      });
      const prod = db.productos.find(p => p.id === Number(item.producto_id));
      if (prod) prod.stock_actual -= item.cantidad;
    }

    if (forma_pago === 'cheque' && cheque_numero) {
      upsertConfig(`cheque_venta_${venta.id}`, JSON.stringify({
        numero: cheque_numero, banco: cheque_banco, fecha: cheque_fecha
      }));
    }

    res.json({ id: venta.id, numero, total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear la venta' });
  }
});

app.get('/api/ventas/hoy', (req, res) => {
  const hoy = new Date().toISOString().slice(0, 10);
  const ventas = db.ventas
    .filter(v => v.fecha.slice(0, 10) === hoy)
    .map(v => {
      const cliente = db.clientes.find(c => c.id === v.cliente_id);
      const usuario = db.usuarios.find(u => u.id === v.usuario_id);
      return {
        ...v,
        cliente_nombre: cliente ? cliente.nombre : null,
        usuario_nombre: usuario ? usuario.nombre : null
      };
    })
    .sort((a, b) => b.id - a.id);
  res.json(ventas);
});

app.get('/api/ventas/:id', (req, res) => {
  const id = Number(req.params.id);
  const v = db.ventas.find(venta => venta.id === id);
  if (!v) return res.status(404).json({ error: 'Venta no encontrada' });

  const cliente = db.clientes.find(c => c.id === v.cliente_id);
  const usuario = db.usuarios.find(u => u.id === v.usuario_id);
  const venta = {
    ...v,
    cliente_nombre: cliente ? cliente.nombre : null,
    usuario_nombre: usuario ? usuario.nombre : null
  };

  const detalle = db.detalle_venta
    .filter(d => d.venta_id === id)
    .map(d => {
      const p = db.productos.find(prod => prod.id === d.producto_id);
      return {
        ...d,
        producto_nombre: p ? p.nombre : null,
        medida: p ? p.medida : null,
        codigo: p ? p.codigo : null
      };
    });

  res.json({ ...venta, detalle });
});

app.get('/api/ventas/:id/ticket', (req, res) => {
  const id = Number(req.params.id);
  const v = db.ventas.find(venta => venta.id === id);
  if (!v) return res.status(404).json({ error: 'Venta no encontrada' });

  const cliente = db.clientes.find(c => c.id === v.cliente_id);
  const usuario = db.usuarios.find(u => u.id === v.usuario_id);
  const venta = {
    ...v,
    cliente_nombre: cliente ? cliente.nombre : null,
    cliente_telefono: cliente ? cliente.telefono : null,
    cliente_direccion: cliente ? cliente.direccion : null,
    usuario_nombre: usuario ? usuario.nombre : null
  };

  const detalle = db.detalle_venta
    .filter(d => d.venta_id === id)
    .map(d => {
      const p = db.productos.find(prod => prod.id === d.producto_id);
      return {
        ...d,
        producto_nombre: p ? p.nombre : null,
        medida: p ? p.medida : null,
        codigo: p ? p.codigo : null
      };
    });

  res.json({ venta, detalle, negocio: getNegocioConfig() });
});

// ─── PRESUPUESTOS ───────────────────────────────────────
app.post('/api/presupuestos', (req, res) => {
  const { cliente_nombre, cliente_telefono, cliente_direccion, usuario_id, items, observaciones } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'El presupuesto debe tener al menos un producto' });
  }

  try {
    let cliente_id = null;
    if (cliente_nombre && cliente_nombre.trim()) {
      const trimmedName = cliente_nombre.trim();
      const tel = cliente_telefono || '';
      const clienteExistente = db.clientes.find(c => c.nombre === trimmedName && (c.telefono || '') === tel);
      if (clienteExistente) {
        cliente_id = clienteExistente.id;
      } else {
        const nuevoCliente = {
          id: nextId('clientes'),
          nombre: trimmedName,
          telefono: tel,
          direccion: cliente_direccion || '',
          activo: 1
        };
        db.clientes.push(nuevoCliente);
        cliente_id = nuevoCliente.id;
      }
    }

    const ultimo = db.presupuestos[db.presupuestos.length - 1];
    const num = ultimo ? parseInt(ultimo.numero.replace('PRE-', ''), 10) + 1 : 1;
    const numero = 'PRE-' + String(num).padStart(4, '0');
    const total = items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);

    const presupuesto = {
      id: nextId('presupuestos'),
      numero,
      cliente_id,
      usuario_id: usuario_id ? Number(usuario_id) : null,
      fecha: new Date().toISOString(),
      total,
      estado: 'pendiente',
      observaciones: observaciones || ''
    };
    db.presupuestos.push(presupuesto);

    for (const item of items) {
      db.detalle_presupuesto.push({
        id: nextId('detalle_presupuesto'),
        presupuesto_id: presupuesto.id,
        producto_id: Number(item.producto_id),
        cantidad: item.cantidad,
        precio_unitario: item.precio_unitario,
        subtotal: item.cantidad * item.precio_unitario
      });
    }

    res.json({ id: presupuesto.id, numero, total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear el presupuesto' });
  }
});

app.get('/api/presupuestos', (req, res) => {
  const list = db.presupuestos
    .map(p => {
      const cliente = db.clientes.find(c => c.id === p.cliente_id);
      const usuario = db.usuarios.find(u => u.id === p.usuario_id);
      return {
        ...p,
        cliente_nombre: cliente ? cliente.nombre : null,
        cliente_telefono: cliente ? cliente.telefono : null,
        usuario_nombre: usuario ? usuario.nombre : null
      };
    })
    .sort((a, b) => b.id - a.id);
  res.json(list);
});

app.get('/api/presupuestos/:id', (req, res) => {
  const id = Number(req.params.id);
  const p = db.presupuestos.find(pre => pre.id === id);
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });

  const cliente = db.clientes.find(c => c.id === p.cliente_id);
  const usuario = db.usuarios.find(u => u.id === p.usuario_id);
  const presupuesto = {
    ...p,
    cliente_nombre: cliente ? cliente.nombre : null,
    cliente_telefono: cliente ? cliente.telefono : null,
    cliente_direccion: cliente ? cliente.direccion : null,
    usuario_nombre: usuario ? usuario.nombre : null
  };

  const detalle = db.detalle_presupuesto
    .filter(d => d.presupuesto_id === id)
    .map(d => {
      const prod = db.productos.find(pr => pr.id === d.producto_id);
      return {
        ...d,
        producto_nombre: prod ? prod.nombre : null,
        medida: prod ? prod.medida : null,
        codigo: prod ? prod.codigo : null
      };
    });

  res.json({ presupuesto, detalle, negocio: getNegocioConfig() });
});

app.post('/api/presupuestos/:id/convertir', (req, res) => {
  const id = Number(req.params.id);
  const { forma_pago, usuario_id, cheque_numero, cheque_banco, cheque_fecha } = req.body;

  const presupuesto = db.presupuestos.find(p => p.id === id);
  if (!presupuesto) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (presupuesto.estado !== 'pendiente') return res.status(400).json({ error: 'Este presupuesto ya fue procesado' });

  const detalle = db.detalle_presupuesto.filter(d => d.presupuesto_id === id);

  for (const item of detalle) {
    const prod = db.productos.find(p => p.id === item.producto_id);
    if (!prod || prod.stock_actual < item.cantidad) {
      return res.status(400).json({
        error: `Stock insuficiente para "${prod ? prod.nombre : item.producto_id}". Disponible: ${prod ? prod.stock_actual : 0}`
      });
    }
  }

  try {
    const ultimo = db.ventas[db.ventas.length - 1];
    const num = ultimo ? parseInt(ultimo.numero.replace('V-', ''), 10) + 1 : 1;
    const numero = 'V-' + String(num).padStart(4, '0');

    const venta = {
      id: nextId('ventas'),
      numero,
      presupuesto_id: presupuesto.id,
      cliente_id: presupuesto.cliente_id,
      usuario_id: usuario_id ? Number(usuario_id) : null,
      fecha: new Date().toISOString(),
      total: presupuesto.total,
      forma_pago,
      estado: 'completada'
    };
    db.ventas.push(venta);

    for (const item of detalle) {
      db.detalle_venta.push({
        id: nextId('detalle_venta'),
        venta_id: venta.id,
        producto_id: item.producto_id,
        cantidad: item.cantidad,
        precio_unitario: item.precio_unitario,
        subtotal: item.subtotal
      });
      const prod = db.productos.find(p => p.id === item.producto_id);
      if (prod) prod.stock_actual -= item.cantidad;
    }

    presupuesto.estado = 'vendido';

    if (forma_pago === 'cheque' && cheque_numero) {
      upsertConfig(`cheque_venta_${venta.id}`, JSON.stringify({
        numero: cheque_numero, banco: cheque_banco, fecha: cheque_fecha
      }));
    }

    res.json({ venta_id: venta.id, numero_venta: numero });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al convertir a venta' });
  }
});

// ─── CAJAS ──────────────────────────────────────────────
app.get('/api/caja/estado', (req, res) => {
  const abiertas = db.cajas.filter(c => c.estado === 'abierta');
  const caja = abiertas[abiertas.length - 1] || null;
  res.json({ abierta: !!caja, caja });
});

app.post('/api/caja/abrir', (req, res) => {
  const { usuario_id, fondo_inicial } = req.body;
  const cajaAbierta = db.cajas.find(c => c.estado === 'abierta');
  if (cajaAbierta) return res.status(400).json({ error: 'Ya hay una caja abierta' });

  const nuevaCaja = {
    id: nextId('cajas'),
    usuario_apertura_id: usuario_id,
    usuario_cierre_id: null,
    fecha_apertura: new Date().toISOString(),
    fecha_cierre: null,
    fondo_inicial: Number(fondo_inicial) || 0,
    efectivo_contado: null,
    diferencia: null,
    estado: 'abierta'
  };
  db.cajas.push(nuevaCaja);

  res.json({ ok: true, caja_id: nuevaCaja.id });
});

app.post('/api/caja/cerrar', (req, res) => {
  const { usuario_id, efectivo_contado } = req.body;
  const abiertas = db.cajas.filter(c => c.estado === 'abierta');
  const caja = abiertas[abiertas.length - 1];
  if (!caja) return res.status(400).json({ error: 'No hay caja abierta' });

  const ventasTurno = db.ventas.filter(
    v => v.fecha >= caja.fecha_apertura && v.estado === 'completada'
  );

  let efectivo = 0;
  let transferencia = 0;
  let cheque = 0;
  let totalGeneral = 0;

  for (const v of ventasTurno) {
    if (v.forma_pago === 'efectivo') efectivo += v.total;
    if (v.forma_pago === 'transferencia') transferencia += v.total;
    if (v.forma_pago === 'cheque') cheque += v.total;
    totalGeneral += v.total;
  }

  const efectivoEsperado = caja.fondo_inicial + efectivo;
  const contadoNum = Number(efectivo_contado) || 0;
  const diferencia = contadoNum - efectivoEsperado;

  caja.usuario_cierre_id = usuario_id;
  caja.fecha_cierre = new Date().toISOString();
  caja.efectivo_contado = contadoNum;
  caja.diferencia = diferencia;
  caja.estado = 'cerrada';

  res.json({
    caja_id: caja.id,
    fondo_inicial: caja.fondo_inicial,
    ventas_efectivo: efectivo,
    ventas_transferencia: transferencia,
    ventas_cheque: cheque,
    cantidad_ventas: ventasTurno.length,
    total_general: totalGeneral,
    efectivo_esperado: efectivoEsperado,
    efectivo_contado: contadoNum,
    diferencia
  });
});

// ─── CONFIGURACIÓN / AJUSTES ────────────────────────────
app.get('/api/configuracion', (req, res) => {
  const obj = {};
  db.configuracion.forEach(c => { obj[c.clave] = c.valor; });
  res.json(obj);
});

app.post('/api/configuracion', (req, res) => {
  const datos = req.body;
  try {
    for (const [clave, valor] of Object.entries(datos)) {
      upsertConfig(clave, valor);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Error al guardar la configuración' });
  }
});

// ─── REPORTES ───────────────────────────────────────────
app.get('/api/reportes', (req, res) => {
  const { desde, hasta } = req.query;
  const fDesde = desde || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
  const fHasta = hasta || new Date().toISOString().split('T')[0];

  const ventasRango = db.ventas.filter(v => {
    const fechaDia = v.fecha.slice(0, 10);
    return fechaDia >= fDesde && fechaDia <= fHasta && v.estado === 'completada';
  });

  const resumen = {
    cantidad_ventas: ventasRango.length,
    total_ingresos: ventasRango.reduce((s, v) => s + v.total, 0)
  };

  const pagoMap = new Map();
  for (const v of ventasRango) {
    pagoMap.set(v.forma_pago, (pagoMap.get(v.forma_pago) || 0) + v.total);
  }
  const porPago = Array.from(pagoMap.entries()).map(([forma_pago, total]) => ({ forma_pago, total }));

  const ventaIds = new Set(ventasRango.map(v => v.id));
  const prodMap = new Map();
  for (const d of db.detalle_venta) {
    if (!ventaIds.has(d.venta_id)) continue;
    const prod = db.productos.find(p => p.id === d.producto_id);
    if (!prod) continue;
    const existing = prodMap.get(prod.id) || {
      nombre: prod.nombre,
      medida: prod.medida,
      cantidad_vendida: 0,
      total_generado: 0
    };
    existing.cantidad_vendida += d.cantidad;
    existing.total_generado += d.subtotal;
    prodMap.set(prod.id, existing);
  }

  const topProductos = Array.from(prodMap.values())
    .sort((a, b) => b.cantidad_vendida - a.cantidad_vendida)
    .slice(0, 10);

  res.json({
    desde: fDesde,
    hasta: fHasta,
    resumen,
    porPago,
    topProductos
  });
});

// ─── STATIC FRONTEND & SPA FALLBACK ─────────────────────
const frontendDist = path.resolve(__dirname, '../frontend/dist');
const indexHtmlPath = path.join(frontendDist, 'index.html');
const swJsPath = path.join(frontendDist, 'sw.js');
let isBuildingFrontend = false;

const loadingHtml = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="refresh" content="2" />
    <title>POS Hierros San Francisco</title>
  </head>
  <body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f3f4f6;">
    <p>Cargando aplicación...</p>
  </body>
</html>`;

function isFrontendDistReady() {
  return !isBuildingFrontend && fs.existsSync(indexHtmlPath) && fs.existsSync(swJsPath);
}

function ensureFrontendBuilt() {
  if ((fs.existsSync(indexHtmlPath) && fs.existsSync(swJsPath)) || isBuildingFrontend) return;
  isBuildingFrontend = true;
  console.log('Construyendo frontend/dist en segundo plano...');
  exec('npm --prefix frontend run build', { cwd: path.resolve(__dirname, '..') }, (err) => {
    isBuildingFrontend = false;
    if (err) {
      console.error('Error al construir frontend:', err);
    } else {
      console.log('Frontend construido correctamente.');
    }
  });
}

ensureFrontendBuilt();

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  if (!isFrontendDistReady()) {
    ensureFrontendBuilt();
    const hasFileExt = /\.[a-z0-9]+$/i.test(req.path) && req.path !== '/index.html';
    if (hasFileExt) {
      return res.status(503).set('Retry-After', '2').type('text/plain').send('Frontend building');
    }
    return res.status(200).type('text/html').send(loadingHtml);
  }
  if (req.path === '/sw.js' || req.path === '/registerSW.js' || req.path === '/manifest.webmanifest') {
    res.setHeader('Cache-Control', 'no-cache');
  }
  next();
});

app.use(express.static(frontendDist));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint no encontrado' });
  }
  if (/\.[a-z0-9]+$/i.test(req.path) && req.path !== '/index.html') {
    return res.status(404).type('text/plain').send('Archivo no encontrado');
  }
  if (!isFrontendDistReady()) {
    ensureFrontendBuilt();
    return res.status(200).type('text/html').send(loadingHtml);
  }
  res.sendFile(indexHtmlPath);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor corriendo en http://0.0.0.0:${PORT}`);
});
