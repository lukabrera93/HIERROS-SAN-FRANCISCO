import { useState } from 'react';
import { crearFamilia, eliminarFamilia } from '../services/firestorePos';

export default function Familias({ familias, onClose, onChanged }) {
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState('');

  const handleAgregar = async (e) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    setError('');
    try {
      await crearFamilia(nombre.trim());
      setNombre('');
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleEliminar = async (f) => {
    if (!confirm(`¿Eliminar la familia "${f.nombre}"?`)) return;
    setError('');
    try {
      await eliminarFamilia(f.id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h2 className="text-lg font-bold text-gray-800">Gestionar Familias</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">×</button>
        </div>
        <div className="p-6">
          <form onSubmit={handleAgregar} className="flex gap-2 mb-4">
            <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)}
              placeholder="Nueva familia..."
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="submit" className="bg-blue-700 text-white px-4 py-2 rounded-lg hover:bg-blue-800 font-medium">
              Agregar
            </button>
          </form>
          {error && <p className="text-red-600 text-sm bg-red-50 border border-red-200 rounded p-2 mb-3">{error}</p>}
          <ul className="space-y-2 max-h-64 overflow-y-auto">
            {familias.map(f => (
              <li key={f.id} className="flex justify-between items-center bg-gray-50 rounded px-3 py-2">
                <span className="text-gray-800">{f.nombre}</span>
                <button onClick={() => handleEliminar(f)} className="text-red-600 hover:text-red-800 text-sm">Eliminar</button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
