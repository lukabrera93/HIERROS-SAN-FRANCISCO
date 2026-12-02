import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatearGs } from '../utils/format';
import { listarPresupuestos } from '../services/firestorePos';
import PresupuestoForm from '../components/PresupuestoForm';
import PresupuestoDetalle from '../components/PresupuestoDetalle';

export default function Presupuestos({ user }) {
  const navigate = useNavigate();
  const [presupuestos, setPresupuestos] = useState([]);
  const [filtro, setFiltro] = useState('todos');
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editarId, setEditarId] = useState(null);
  const [detalleId, setDetalleId] = useState(null);

  const cargarPresupuestos = () => {
    listarPresupuestos().then(setPresupuestos).catch(console.error);
  };

  useEffect(() => { cargarPresupuestos(); }, []);

  const filtrados = presupuestos.filter(p => filtro === 'todos' ? true : p.estado === filtro);

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-4 sm:px-6 py-4 flex flex-wrap gap-3 justify-between items-center">
        <div className="flex items-center gap-3 sm:gap-4">
          <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-base sm:text-lg">← Volver</button>
          <h1 className="text-lg sm:text-xl font-bold text-gray-800">PRESUPUESTOS</h1>
        </div>
        <button onClick={() => { setEditarId(null); setMostrarForm(true); }}
          className="bg-blue-700 text-white px-4 py-2 rounded-lg hover:bg-blue-800 font-medium text-sm sm:text-base">
          + Nuevo Presupuesto
        </button>
      </header>

      <main className="p-4 sm:p-6 max-w-6xl mx-auto">
        <div className="flex flex-wrap gap-2 mb-4">
          {['todos', 'pendiente', 'vendido', 'cancelado'].map(f => (
            <button key={f} onClick={() => setFiltro(f)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium capitalize ${
                filtro === f ? 'bg-blue-700 text-white' : 'bg-white text-gray-600 border border-gray-300'
              }`}>
              {f}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr className="text-left text-xs font-semibold text-gray-600 uppercase">
                <th className="px-4 py-3">N°</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Cajero</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-center">Estado</th>
                <th className="px-4 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.length === 0 ? (
                <tr><td colSpan="7" className="p-6 text-center text-gray-500">No hay presupuestos.</td></tr>
              ) : filtrados.map(p => (
                <tr key={p.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-sm whitespace-nowrap">{p.numero}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{new Date(p.fecha).toLocaleDateString('es-PY')}</td>
                  <td className="px-4 py-3 text-sm">{p.cliente_nombre || 'Sin nombre'}</td>
                  <td className="px-4 py-3 text-sm">{p.usuario_nombre}</td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatearGs(p.total)}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                      p.estado === 'pendiente' ? 'bg-yellow-100 text-yellow-800' :
                      p.estado === 'vendido' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    }`}>{p.estado}</span>
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <button onClick={() => setDetalleId(p.id)} className="text-blue-600 hover:text-blue-800 text-sm font-medium">
                      Ver / Acciones
                    </button>
                    {p.estado === 'pendiente' && (
                      <button onClick={() => { setMostrarForm(false); setEditarId(p.id); }} className="ml-3 text-amber-600 hover:text-amber-800 text-sm font-medium">
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </main>

      {(mostrarForm || editarId) && (
        <PresupuestoForm
          presupuestoId={editarId}
          user={user}
          onClose={() => { setMostrarForm(false); setEditarId(null); }}
          onSaved={() => { setMostrarForm(false); setEditarId(null); cargarPresupuestos(); }}
        />
      )}

      {detalleId && (
        <PresupuestoDetalle
          id={detalleId}
          user={user}
          onClose={() => setDetalleId(null)}
          onUpdate={cargarPresupuestos}
          onEdit={(id) => { setDetalleId(null); setEditarId(id); }}
        />
      )}
    </div>
  );
}