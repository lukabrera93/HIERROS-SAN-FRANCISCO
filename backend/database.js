// MOCKED — in-memory store replacing native better-sqlite3, data resets on server restart

let counters = {
  usuarios: 1,
  familias: 5,
  productos: 0,
  clientes: 0,
  presupuestos: 0,
  detalle_presupuesto: 0,
  ventas: 0,
  detalle_venta: 0,
  configuracion: 0,
  cajas: 0
};

export function nextId(table) {
  counters[table] = (counters[table] || 0) + 1;
  return counters[table];
}

const db = {
  usuarios: [
    {
      id: 1,
      nombre: 'Administrador',
      usuario: 'admin',
      password: 'admin123',
      rol: 'admin'
    }
  ],
  familias: [
    { id: 1, nombre: 'Caños', orden: 0 },
    { id: 2, nombre: 'Varillas', orden: 1 },
    { id: 3, nombre: 'Perfiles', orden: 2 },
    { id: 4, nombre: 'Mallas', orden: 3 },
    { id: 5, nombre: 'Accesorios', orden: 4 }
  ],
  productos: [],
  clientes: [],
  presupuestos: [],
  detalle_presupuesto: [],
  ventas: [],
  detalle_venta: [],
  configuracion: [],
  cajas: []
};

export default db;
