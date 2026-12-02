import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatearGs } from '../utils/format';
import { listarFamilias, listarProductos, crearVenta } from '../services/firestorePos';
import ModalCobro from '../components/ModalCobro';

export default function Venta({ user }) {
  const navigate = useNavigate();
  const [productos, setProductos] = useState([]);
  const [familias, setFamilias] = useState([]);
  const [familiaFiltro, setFamiliaFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [carrito, setCarrito] = useState([]);
  const [mostrarCobro, setMostrarCobro] = useState(false);
  const [ventaFinalizada, setVentaFinalizada] = useState(null);

  useEffect(() => {
    listarFamilias().then(setFamilias).catch(console.error);
  }, []);

  useEffect(() => {
    listarProductos({ familiaId: familiaFiltro }).then(setProductos).catch(console.error);
  }, [familiaFiltro]);

  const productosFiltrados = productos.filter(p => {
    const t = busqueda.toLowerCase().trim();
    if (!t) return true;
    return p.nombre.toLowerCase().includes(t) ||
      (p.medida || '').toLowerCase().includes(t) ||
      (p.codigo || '').toLowerCase().includes(t);
  });

  const agregarAlCarrito = (producto) => {
    setCarrito(prev => {
      const existe = prev.find(i => i.producto_id === producto.id);
      if (existe) {
        if (existe.cantidad + 1 > producto.stock_actual) return prev;
        return prev.map(i => i.producto_id === producto.id
          ? { ...i, cantidad: i.cantidad + 1 } : i);
      }
      return [...prev, {
        producto_id: producto.id,
        nombre: producto.nombre,
        medida: producto.medida,
        codigo: producto.codigo,
        precio_unitario: producto.precio,
        cantidad: 1,
        stock_max: producto.stock_actual
      }];
    });
  };

  const cambiarCantidad = (productoId, delta) => {
    setCarrito(prev => prev.map(i => {
      if (i.producto_id !== productoId) return i;
      const nueva = i.cantidad + delta;
      if (nueva < 1 || nueva > i.stock_max) return i;
      return { ...i, cantidad: nueva };
    }));
  };

  const quitarDelCarrito = (productoId) => {
    setCarrito(prev => prev.filter(i => i.producto_id !== productoId));
  };

  const total = carrito.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0);

  const finalizarVenta = async (datosPago) => {
    try {
      const data = await crearVenta({
        user,
        forma_pago: datosPago.forma_pago,
        items: carrito.map(i => ({
          producto_id: i.producto_id,
          cantidad: i.cantidad,
          precio_unitario: i.precio_unitario
        })),
        ...datosPago.cheque
      });
      setVentaFinalizada(data);
      setCarrito([]);
      setMostrarCobro(false);
      listarProductos({ familiaId: familiaFiltro }).then(setProductos).catch(console.error);
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  // Pantalla de venta exitosa
  if (ventaFinalizada) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="text-6xl mb-4">✅</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">¡Venta registrada!</h2>
          <p className="text-gray-600 mb-1">Ticket: <span className="font-mono font-bold">{ventaFinalizada.numero}</span></p>
          {ventaFinalizada.offline && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2">
              Guardada localmente sin conexión — se sincronizará al volver a internet.
            </p>
          )}
          <p className="text-3xl font-bold text-blue-700 my-6">{formatearGs(ventaFinalizada.total)}</p>
          <div className="flex gap-3">
            <button onClick={() => setVentaFinalizada(null)}
              className="flex-1 bg-blue-700 text-white py-3 rounded-lg hover:bg-blue-800 font-medium">
              Nueva venta
            </button>
            <button onClick={() => navigate('/')}
              className="flex-1 border border-gray-300 text-gray-700 py-3 rounded-lg hover:bg-gray-50 font-medium">
              Menú
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-4 py-3 flex flex-wrap gap-2 justify-between items-center">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-base sm:text-lg py-1">← Volver</button>
          <h1 className="text-lg font-bold text-gray-800">NUEVA VENTA</h1>
        </div>
        <span className="text-sm text-gray-600 truncate max-w-[160px]">{user.nombre}</span>
      </header>

      <div className="flex flex-col md:flex-row gap-4 p-3 sm:p-4 max-w-7xl mx-auto">
        {/* Panel izquierdo: productos */}
        <div className="flex-1 min-w-0">
          <div className="bg-white rounded-lg shadow-sm p-3 mb-3 flex flex-col sm:flex-row gap-2">
            <input type="text" placeholder="🔍 Buscar..." value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <select value={familiaFiltro} onChange={(e) => setFamiliaFiltro(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Todas las familias</option>
              {familias.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select>
          </div>

          <div className="space-y-2 md:max-h-[calc(100vh-200px)] md:overflow-y-auto">
            {productosFiltrados.length === 0 ? (
              <div className="bg-white rounded-lg p-6 text-center text-gray-500">No hay productos</div>
            ) : productosFiltrados.map(p => {
              const sinStock = p.stock_actual === 0;
              return (
                <div key={p.id} className={`bg-white rounded-lg shadow-sm p-3 flex justify-between items-center ${sinStock ? 'opacity-50' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-800 truncate">{p.nombre}</div>
                    <div className="text-xs text-gray-500">
                      {p.codigo && <span className="font-mono mr-2">{p.codigo}</span>}
                      {p.medida}
                    </div>
                    <div className="text-sm font-semibold text-gray-800 mt-1">{formatearGs(p.precio)}</div>
                  </div>
                  <div className="flex items-center gap-3 ml-3 shrink-0">
                    <span className={`text-xs ${p.stock_actual <= p.stock_minimo ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
                      Stock: {p.stock_actual}
                    </span>
                    <button onClick={() => agregarAlCarrito(p)} disabled={sinStock}
                      className="bg-green-600 text-white w-11 h-11 md:w-10 md:h-10 rounded-lg text-xl font-bold hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed">
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Panel derecho: carrito */}
        <div className="w-full md:w-96 bg-white rounded-lg shadow-sm p-4 flex flex-col md:sticky md:top-4 md:h-[calc(100vh-100px)]">
          <h2 className="font-bold text-gray-800 mb-3">Carrito ({carrito.length})</h2>
          <div className="flex-1 overflow-y-auto space-y-2 max-h-80 md:max-h-none">
            {carrito.length === 0 ? (
              <p className="text-gray-400 text-sm text-center py-8">Agrega productos con el botón +</p>
            ) : carrito.map(item => (
              <div key={item.producto_id} className="border border-gray-200 rounded-lg p-2">
                <div className="flex justify-between items-start">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-800 truncate">{item.nombre}</div>
                    <div className="text-xs text-gray-500">{item.medida}</div>
                  </div>
                  <button onClick={() => quitarDelCarrito(item.producto_id)}
                    className="text-red-500 hover:text-red-700 ml-2 p-1">🗑</button>
                </div>
                <div className="flex justify-between items-center mt-2">
                  <div className="flex items-center gap-1">
                    <button onClick={() => cambiarCantidad(item.producto_id, -1)}
                      className="w-9 h-9 md:w-7 md:h-7 border border-gray-300 rounded font-bold text-gray-600 hover:bg-gray-100">−</button>
                    <span className="w-8 text-center text-sm font-medium">{item.cantidad}</span>
                    <button onClick={() => cambiarCantidad(item.producto_id, 1)}
                      className="w-9 h-9 md:w-7 md:h-7 border border-gray-300 rounded font-bold text-gray-600 hover:bg-gray-100">+</button>
                  </div>
                  <span className="text-sm font-semibold">{formatearGs(item.cantidad * item.precio_unitario)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-gray-200 pt-3 mt-3">
            <div className="flex justify-between items-center mb-3">
              <span className="text-gray-600">TOTAL</span>
              <span className="text-2xl font-bold text-blue-700">{formatearGs(total)}</span>
            </div>
            <button onClick={() => setMostrarCobro(true)} disabled={carrito.length === 0}
              className="w-full bg-green-600 text-white py-3 rounded-lg font-bold hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed">
              💵 COBRAR VENTA
            </button>
          </div>
        </div>
      </div>

      {mostrarCobro && (
        <ModalCobro total={total} onCancel={() => setMostrarCobro(false)} onConfirm={finalizarVenta} />
      )}
    </div>
  );
}