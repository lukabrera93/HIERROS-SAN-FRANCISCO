import { useState, useEffect } from 'react';
import { formatearGs } from '../utils/format';
import {
  listarFamilias,
  listarProductos,
  crearPresupuesto,
  obtenerPresupuestoDetalle,
  actualizarPresupuesto
} from '../services/firestorePos';

export default function PresupuestoForm({ presupuestoId = null, user, onClose, onSaved }) {
  const esEdicion = !!presupuestoId;
  const [productos, setProductos] = useState([]);
  const [familias, setFamilias] = useState([]);
  const [familiaFiltro, setFamiliaFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [numeroPresupuesto, setNumeroPresupuesto] = useState('');

  const [carrito, setCarrito] = useState([]);
  const [cliente, setCliente] = useState({ nombre: '', telefono: '', direccion: '' });
  const [obs, setObs] = useState('');
  const [cargandoInicial, setCargandoInicial] = useState(esEdicion);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    listarFamilias().then(setFamilias).catch(console.error);
  }, []);

  useEffect(() => {
    listarProductos({ familiaId: familiaFiltro }).then(setProductos).catch(console.error);
  }, [familiaFiltro]);

  useEffect(() => {
    if (!presupuestoId) return;
    let active = true;
    setCargandoInicial(true);
    obtenerPresupuestoDetalle(presupuestoId)
      .then(({ presupuesto, detalle }) => {
        if (!active) return;
        setNumeroPresupuesto(presupuesto.numero || '');
        setCliente({
          nombre: presupuesto.cliente_nombre || '',
          telefono: presupuesto.cliente_telefono || '',
          direccion: presupuesto.cliente_direccion || ''
        });
        setObs(presupuesto.observaciones || '');
        setCarrito(
          detalle.map((d) => ({
            producto_id: d.producto_id,
            nombre: d.producto_nombre,
            medida: d.medida || '',
            codigo: d.codigo || '',
            precio_unitario: d.precio_unitario,
            cantidad: d.cantidad
          }))
        );
      })
      .catch((err) => {
        alert(err.message);
        onClose();
      })
      .finally(() => {
        if (active) setCargandoInicial(false);
      });
    return () => {
      active = false;
    };
  }, [presupuestoId]);

  const prodsFiltrados = productos.filter((p) => {
    const t = busqueda.toLowerCase();
    return p.nombre.toLowerCase().includes(t) || (p.codigo || '').toLowerCase().includes(t);
  });

  const agregar = (p) => {
    setCarrito((prev) => {
      const ex = prev.find((i) => i.producto_id === p.id);
      if (ex) return prev.map((i) => (i.producto_id === p.id ? { ...i, cantidad: i.cantidad + 1 } : i));
      return [
        ...prev,
        {
          producto_id: p.id,
          nombre: p.nombre,
          medida: p.medida,
          codigo: p.codigo,
          precio_unitario: p.precio,
          cantidad: 1
        }
      ];
    });
  };

  const cambiarCantidad = (productoId, delta) => {
    setCarrito((prev) =>
      prev.flatMap((item) => {
        if (item.producto_id !== productoId) return [item];
        const nueva = item.cantidad + delta;
        if (nueva <= 0) return [];
        return [{ ...item, cantidad: nueva }];
      })
    );
  };

  const quitar = (productoId) => {
    setCarrito((prev) => prev.filter((item) => item.producto_id !== productoId));
  };

  const total = carrito.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);

  const guardar = async () => {
    if (carrito.length === 0) return alert('Agrega al menos un producto');
    setGuardando(true);
    try {
      if (esEdicion) {
        await actualizarPresupuesto(presupuestoId, {
          cliente_nombre: cliente.nombre,
          cliente_telefono: cliente.telefono,
          cliente_direccion: cliente.direccion,
          observaciones: obs,
          items: carrito
        });
      } else {
        await crearPresupuesto({
          cliente_nombre: cliente.nombre,
          cliente_telefono: cliente.telefono,
          cliente_direccion: cliente.direccion,
          user,
          observaciones: obs,
          items: carrito
        });
      }
      onSaved();
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-2 sm:p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
          <h2 className="text-lg font-bold text-gray-800">
            {esEdicion
              ? `Editar Presupuesto ${numeroPresupuesto ? numeroPresupuesto : ''}`.trim()
              : 'Nuevo Presupuesto'}
          </h2>
          <button onClick={onClose} className="text-gray-500 text-2xl leading-none hover:text-black">×</button>
        </div>

        {cargandoInicial ? (
          <div className="p-10 text-center text-gray-500">Cargando presupuesto...</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 flex flex-col md:flex-row gap-4">
            {/* Columna Productos */}
            <div className="flex-1">
              <div className="flex gap-2 mb-3">
                <input
                  type="text"
                  placeholder="🔍 Buscar..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="flex-1 border rounded-lg px-3 py-2 text-sm"
                />
                <select
                  value={familiaFiltro}
                  onChange={(e) => setFamiliaFiltro(e.target.value)}
                  className="border rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Familias</option>
                  {familias.map((f) => (
                    <option key={f.id} value={f.id}>{f.nombre}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                {prodsFiltrados.map((p) => (
                  <div key={p.id} className="flex justify-between items-center bg-gray-50 p-2 rounded border">
                    <div className="min-w-0 pr-2">
                      <div className="text-sm font-medium truncate">{p.nombre}</div>
                      <div className="text-xs text-gray-500">
                        {p.medida && <span className="mr-2">{p.medida}</span>}
                        {formatearGs(p.precio)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => agregar(p)}
                      className="bg-blue-600 text-white w-9 h-9 md:w-8 md:h-8 rounded font-bold hover:bg-blue-700 shrink-0"
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Columna Carrito y Cliente */}
            <div className="w-full md:w-96 flex flex-col border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4">
              <h3 className="font-bold text-gray-700 mb-2">Datos del Cliente</h3>
              <input
                type="text"
                placeholder="Nombre (opcional)"
                value={cliente.nombre}
                onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })}
                className="border rounded px-2 py-1.5 mb-2 text-sm"
              />
              <input
                type="text"
                placeholder="Teléfono"
                value={cliente.telefono}
                onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })}
                className="border rounded px-2 py-1.5 mb-2 text-sm"
              />
              <input
                type="text"
                placeholder="Dirección"
                value={cliente.direccion}
                onChange={(e) => setCliente({ ...cliente, direccion: e.target.value })}
                className="border rounded px-2 py-1.5 mb-4 text-sm"
              />

              <h3 className="font-bold text-gray-700 mb-2">Carrito ({carrito.length})</h3>
              <div className="flex-1 overflow-y-auto space-y-2 mb-4 min-h-[150px] max-h-72">
                {carrito.length === 0 ? (
                  <p className="text-gray-400 text-sm text-center py-6">Vacío</p>
                ) : (
                  carrito.map((i) => (
                    <div key={i.producto_id} className="border border-gray-200 rounded-lg p-2 bg-gray-50">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-gray-800 truncate">{i.nombre}</div>
                          {i.medida && <div className="text-xs text-gray-500">{i.medida}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => quitar(i.producto_id)}
                          title="Quitar producto"
                          className="text-red-500 hover:text-red-700 text-sm px-1"
                        >
                          🗑
                        </button>
                      </div>
                      <div className="flex justify-between items-center mt-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cambiarCantidad(i.producto_id, -1)}
                            title="Disminuir cantidad"
                            className="w-8 h-8 md:w-7 md:h-7 border border-gray-300 bg-white rounded font-bold text-gray-700 hover:bg-gray-100"
                          >
                            −
                          </button>
                          <span className="w-8 text-center text-sm font-semibold">{i.cantidad}</span>
                          <button
                            type="button"
                            onClick={() => cambiarCantidad(i.producto_id, 1)}
                            title="Aumentar cantidad"
                            className="w-8 h-8 md:w-7 md:h-7 border border-gray-300 bg-white rounded font-bold text-gray-700 hover:bg-gray-100"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-sm font-semibold">{formatearGs(i.cantidad * i.precio_unitario)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-gray-50 p-3 rounded-lg border">
                <div className="flex justify-between font-bold text-lg mb-2">
                  <span>TOTAL</span>
                  <span className="text-blue-700">{formatearGs(total)}</span>
                </div>
                <textarea
                  placeholder="Observaciones..."
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  className="w-full border rounded px-2 py-1 text-xs mb-2"
                  rows="2"
                />
                <button
                  type="button"
                  onClick={guardar}
                  disabled={guardando}
                  className="w-full bg-green-600 text-white py-2.5 rounded-lg font-bold hover:bg-green-700 disabled:opacity-50"
                >
                  {guardando
                    ? 'Guardando...'
                    : esEdicion
                      ? 'GUARDAR CAMBIOS'
                      : 'GUARDAR PRESUPUESTO'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}