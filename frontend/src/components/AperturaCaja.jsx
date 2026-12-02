import { useState } from 'react';
import { formatearGs } from '../utils/format';
import { abrirCaja } from '../services/firestorePos';

export default function AperturaCaja({ user, onAbierta, onCancelar }) {
  const [fondo, setFondo] = useState('');
  const [procesando, setProcesando] = useState(false);

  const handleAbrir = async () => {
    setProcesando(true);
    try {
      await abrirCaja(parseInt(fondo, 10) || 0);
      onAbierta();
    } catch (err) { alert(err.message); }
    finally { setProcesando(false); }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-lg p-8 w-full max-w-md">
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-2">Apertura de Caja</h2>
        <p className="text-center text-gray-500 mb-6">{user.nombre}</p>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-center">
          <p className="text-sm text-blue-800 mb-2">Ingresa el fondo inicial en efectivo</p>
          <input 
            type="number" 
            value={fondo} 
            onChange={(e) => setFondo(e.target.value)}
            className="w-full text-center text-3xl font-bold text-blue-900 bg-transparent border-b-2 border-blue-300 focus:outline-none focus:border-blue-600 pb-1"
            placeholder="0"
            autoFocus
          />
          <p className="text-sm font-semibold text-blue-700 mt-2">{formatearGs(parseInt(fondo) || 0)}</p>
        </div>

        <div className="flex gap-3">
          {onCancelar && (
            <button onClick={onCancelar} className="flex-1 border border-gray-300 text-gray-700 py-3 rounded-lg font-medium hover:bg-gray-50">
              Cancelar
            </button>
          )}
          <button onClick={handleAbrir} disabled={procesando} className="flex-1 bg-blue-700 text-white py-3 rounded-lg font-bold hover:bg-blue-800 disabled:opacity-50">
            {procesando ? 'Abriendo...' : 'ABRIR CAJA'}
          </button>
        </div>
      </div>
    </div>
  );
}