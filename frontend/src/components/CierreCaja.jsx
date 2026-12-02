import { useState } from 'react';
import { formatearGs } from '../utils/format';
import { cerrarCaja } from '../services/firestorePos';

export default function CierreCaja({ user, onCerrada, onCancelar }) {
  const [contado, setContado] = useState('');
  const [resumen, setResumen] = useState(null);
  const [procesando, setProcesando] = useState(false);

  const handleCerrar = async () => {
    if (!contado) return alert('Ingresa el efectivo contado');

    setProcesando(true);
    try {
      const data = await cerrarCaja(parseInt(contado, 10) || 0);
      setResumen(data);
      
      // Esperar 4 segundos para que el usuario vea el resumen antes de salir
      setTimeout(() => onCerrada(), 4000);
    } catch (err) { 
      alert(err.message); 
    } finally { 
      setProcesando(false); 
    }
  };

  if (resumen) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 w-full max-w-md text-center">
          <div className="text-6xl mb-4">🔒</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-6">Caja Cerrada</h2>
          
          <div className="space-y-2 text-left bg-gray-50 p-4 rounded-lg mb-6 text-sm">
            <div className="flex justify-between"><span>Fondo inicial:</span> <span>{formatearGs(resumen.fondo_inicial)}</span></div>
            <div className="flex justify-between"><span>Ventas Efectivo:</span> <span>{formatearGs(resumen.ventas_efectivo)}</span></div>
            <div className="flex justify-between font-bold border-t pt-2 mt-2"><span>Esperado en caja:</span> <span>{formatearGs(resumen.efectivo_esperado)}</span></div>
            <div className="flex justify-between"><span>Contado:</span> <span>{formatearGs(resumen.efectivo_contado)}</span></div>
            <div className={`flex justify-between font-bold ${resumen.diferencia === 0 ? 'text-green-600' : resumen.diferencia > 0 ? 'text-blue-600' : 'text-red-600'}`}>
              <span>Diferencia:</span> <span>{formatearGs(resumen.diferencia)}</span>
            </div>
          </div>
          <p className="text-gray-500 text-sm">Redirigiendo para nueva apertura...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-lg p-8 w-full max-w-md">
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-2">Cierre de Caja</h2>
        <p className="text-center text-gray-500 mb-6">{user.nombre}</p>

        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Efectivo contado en caja (Gs.)</label>
          <input 
            type="number" 
            value={contado} 
            onChange={(e) => setContado(e.target.value)}
            className="w-full text-center text-3xl font-bold text-gray-800 border-b-2 border-gray-300 focus:outline-none focus:border-blue-600 pb-1"
            placeholder="0"
            autoFocus
          />
          <p className="text-sm font-semibold text-gray-600 mt-2 text-center">{formatearGs(parseInt(contado) || 0)}</p>
        </div>

        <div className="flex flex-col gap-3">
          <button onClick={handleCerrar} disabled={procesando || !contado} className="w-full bg-red-600 text-white py-3 rounded-lg font-bold hover:bg-red-700 disabled:opacity-50">
            {procesando ? 'Procesando...' : 'CERRAR CAJA'}
          </button>
          <button onClick={onCancelar} className="w-full border border-gray-300 text-gray-700 py-3 rounded-lg font-medium hover:bg-gray-50">
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}