import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatearGs } from '../utils/format';
import { listarFamilias, listarProductos, eliminarProducto } from '../services/firestorePos';
import ProductoForm from '../components/ProductoForm';
import Familias from './Familias';

export default function Inventario() {
  const navigate = useNavigate();
  const [productos, setProductos] = useState([]);
  const [familias, setFamilias] = useState([]);
  const [familiaFiltro, setFamiliaFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mostrarFamilias, setMostrarFamilias] = useState(false);
  const [productoEditar, setProductoEditar] = useState(null);
  const [cargando, setCargando] = useState(true);

  const cargarFamilias = () => listarFamilias().then(setFamilias).catch(console.error);

  useEffect(() => { cargarFamilias(); }, []);
  useEffect(() => { cargarProductos(); }, [familiaFiltro, soloStockBajo]);

  const cargarProductos = async () => {
    setCargando(true);
    try {
      const items = await listarProductos({ familiaId: familiaFiltro, soloStockBajo });
      setProductos(items);
    } catch (err) { console.error(err); }
    finally { setCargando(false); }
  };

  const productosFiltrados = productos.filter(p => {
    const t = busqueda.toLowerCase().trim();
    if (!t) return true;
    return p.nombre.toLowerCase().includes(t) ||
      (p.medida || '').toLowerCase().includes(t) ||
      (p.codigo || '').toLowerCase().includes(t);
  });

  const handleEliminar = async (p) => {
    if (!confirm(`¿Eliminar "${p.nombre}"?`)) return;
    await eliminarProducto(p.id);
    cargarProductos();
  };

  const handleGuardado = () => { setMostrarForm(false); setProductoEditar(null); cargarProductos(); };
  const handleFamiliasCambiadas = () => { cargarFamilias(); cargarProductos(); };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-6 py-4 flex flex-wrap gap-3 justify-between items-center">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-lg">← Volver</button>
          <h1 className="text-xl font-bold text-gray-800">INVENTARIO</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setMostrarFamilias(true)}
            className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 font-medium">
            Gestionar Familias
          </button>
          <button onClick={() => { setProductoEditar(null); setMostrarForm(true); }}
            className="bg-blue-700 text-white px-4 py-2 rounded-lg hover:bg-blue-800 font-medium">
            + Nuevo Producto
          </button>
        </div>
      </header>

      <main className="p-6 max-w-6xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm p-4 mb-4 flex flex-wrap gap-3 items-center">
          <input type="text" placeholder="🔍 Buscar por nombre, medida o código..." value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="flex-1 min-w-[200px] border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <select value={familiaFiltro} onChange={(e) => setFamiliaFiltro(e.target.value)}
            className="border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">Todas las familias</option>
            {familias.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={soloStockBajo} onChange={(e) => setSoloStockBajo(e.target.checked)} className="w-4 h-4" />
            Solo stock bajo ⚠️
          </label>
        </div>

        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          {cargando ? <div className="p-8 text-center text-gray-500">Cargando...</div>
            : productosFiltrados.length === 0 ? <div className="p-8 text-center text-gray-500">No hay productos.</div>
            : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr className="text-left text-xs font-semibold text-gray-600 uppercase">
                    <th className="px-4 py-3">Código</th>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Familia</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Mín.</th>
                    <th className="px-4 py-3 text-right">Precio</th>
                    <th className="px-4 py-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {productosFiltrados.map(p => {
                    const bajo = p.stock_actual <= p.stock_minimo;
                    return (
                      <tr key={p.id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="px-4 py-3 text-sm font-mono text-gray-600">{p.codigo || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-800">{p.nombre}</div>
                          {p.medida && <div className="text-xs text-gray-500">{p.medida}</div>}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">{p.familia_nombre || '—'}</td>
                        <td className={`px-4 py-3 text-right font-semibold ${bajo ? 'text-red-600' : 'text-gray-800'}`}>
                          {p.stock_actual} {bajo && '⚠️'}
                        </td>
                        <td className="px-4 py-3 text-right text-sm text-gray-500">{p.stock_minimo}</td>
                        <td className="px-4 py-3 text-right text-sm text-gray-800">{formatearGs(p.precio)}</td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <button onClick={() => { setProductoEditar(p); setMostrarForm(true); }}
                            className="text-blue-600 hover:text-blue-800 text-sm font-medium mr-3">Editar</button>
                          <button onClick={() => handleEliminar(p)}
                            className="text-red-600 hover:text-red-800 text-sm font-medium">Eliminar</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-xs text-gray-500 mt-4 text-center">
          Mostrando {productosFiltrados.length} de {productos.length} productos
        </p>
      </main>

      {mostrarForm && (
        <ProductoForm producto={productoEditar} familias={familias}
          onClose={() => { setMostrarForm(false); setProductoEditar(null); }} onSaved={handleGuardado} />
      )}
      {mostrarFamilias && (
        <Familias familias={familias} onClose={() => setMostrarFamilias(false)} onChanged={handleFamiliasCambiadas} />
      )}
    </div>
  );
}
