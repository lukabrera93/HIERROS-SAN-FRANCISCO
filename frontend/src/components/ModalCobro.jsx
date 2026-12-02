import { useState } from 'react';
import { formatearGs } from '../utils/format';

export default function ModalCobro({ total, onCancel, onConfirm }) {
  const [formaPago, setFormaPago] = useState('efectivo');
  const [montoRecibido, setMontoRecibido] = useState('');
  const [cheque, setCheque] = useState({ numero: '', banco: '', fecha: '' });
  const [procesando, setProcesando] = useState(false);

  const cambio = formaPago === 'efectivo'
    ? (parseInt(montoRecibido) || 0) - total
    : 0;

  const handleConfirmar = async () => {
    if (formaPago === 'efectivo' && (parseInt(montoRecibido) || 0) < total) {
      alert('El monto recibido es menor al total');
      return;
    }
    if (formaPago === 'cheque' && (!cheque.numero || !cheque.banco)) {
      alert('Completa número y banco del cheque');
      return;
    }
    setProcesando(true);
    await onConfirm({
      forma_pago: formaPago,
      cheque: formaPago === 'cheque' ? {
        cheque_numero: cheque.numero,
        cheque_banco: cheque.banco,
        cheque_fecha: cheque.fecha
      } : {}
    });
    setProcesando(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-bold text-gray-800">COBRAR VENTA</h2>
        </div>

        <div className="p-6">
          <div className="text-center mb-6">
            <p className="text-sm text-gray-500 mb-1">TOTAL A COBRAR</p>
            <p className="text-4xl font-bold text-blue-700">{formatearGs(total)}</p>
          </div>

          <div className="space-y-2 mb-4">
            <p className="text-sm font-medium text-gray-700">Forma de pago:</p>
            {[
              { val: 'efectivo', label: '💵 Efectivo' },
              { val: 'transferencia', label: '🏦 Transferencia' },
              { val: 'cheque', label: '📝 Cheque' }
            ].map(opt => (
              <label key={opt.val} className="flex items-center gap-3 p-3 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50">
                <input type="radio" name="pago" value={opt.val}
                  checked={formaPago === opt.val}
                  onChange={(e) => setFormaPago(e.target.value)}
                  className="w-4 h-4" />
                <span className="text-gray-800">{opt.label}</span>
              </label>
            ))}
          </div>

          {formaPago === 'efectivo' && (
            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Monto recibido (Gs.)</label>
                <input type="number" value={montoRecibido}
                  onChange={(e) => setMontoRecibido(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="0" min="0" autoFocus />
              </div>
              {montoRecibido && (
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <span className="text-sm text-gray-600">Cambio: </span>
                  <span className={`font-bold text-lg ${cambio < 0 ? 'text-red-600' : 'text-blue-700'}`}>
                    {formatearGs(Math.max(0, cambio))}
                  </span>
                </div>
              )}
            </div>
          )}

          {formaPago === 'cheque' && (
            <div className="space-y-2 mb-4">
              <input type="text" value={cheque.numero}
                onChange={(e) => setCheque({ ...cheque, numero: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="N° de cheque" />
              <input type="text" value={cheque.banco}
                onChange={(e) => setCheque({ ...cheque, banco: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Banco" />
              <input type="date" value={cheque.fecha}
                onChange={(e) => setCheque({ ...cheque, fecha: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button onClick={onCancel} disabled={procesando}
              className="flex-1 border border-gray-300 text-gray-700 py-3 rounded-lg hover:bg-gray-50 font-medium disabled:opacity-50">
              Cancelar
            </button>
            <button onClick={handleConfirmar} disabled={procesando}
              className="flex-1 bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 font-bold disabled:opacity-50">
              {procesando ? 'Procesando...' : 'CONFIRMAR'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}