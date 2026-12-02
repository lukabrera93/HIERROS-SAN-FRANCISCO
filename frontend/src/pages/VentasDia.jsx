import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatearGs } from '../utils/format';
import { listarVentasHoy, obtenerTicketVenta } from '../services/firestorePos';
import Ticket from '../components/Ticket';

export default function VentasDia({ user }) {
  const navigate = useNavigate();
  const [ventas, setVentas] = useState([]);
  const [filtroPago, setFiltroPago] = useState('todas');
  const [ticketData, setTicketData] = useState(null);
  const ticketRef = useRef();

  useEffect(() => {
    cargarVentas();
  }, []);

  const cargarVentas = async () => {
    try {
      const data = await listarVentasHoy();
      setVentas(data);
    } catch (err) {
      console.error(err);
    }
  };

  const verTicket = async (id) => {
    try {
      const data = await obtenerTicketVenta(id);
      setTicketData(data);
    } catch (err) {
      alert(err.message);
    }
  };

  const imprimirTicket = () => {
    // Oculta todo excepto el ticket e imprime
    const originalTitle = document.title;
    document.title = `Ticket ${ticketData.venta.numero}`;
    window.print();
    document.title = originalTitle;
  };

  const ventasFiltradas = ventas.filter(v => 
    filtroPago === 'todas' ? true : v.forma_pago === filtroPago
  );

  const totalDia = ventasFiltradas.reduce((s, v) => s + v.total, 0);

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Estilos para impresión (solo imprime el ticket) */}
      <style>{`
        @media print {
          @page { margin: 0; size: 80mm auto; } /* Configura el papel de la impresora térmica */
          body * { visibility: hidden; }
          .ticket-print, .ticket-print * { visibility: visible; }
          .ticket-print { 
            position: absolute; 
            left: 0; 
            top: 0; 
            width: 80mm; 
            padding: 5px; 
            margin: 0;
          }
        }
      `}</style>

      <header className="bg-white shadow-sm px-4 sm:px-6 py-4 flex flex-wrap gap-2 justify-between items-center print:hidden">
        <div className="flex items-center gap-3 sm:gap-4">
          <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-base sm:text-lg">← Volver</button>
          <h1 className="text-lg sm:text-xl font-bold text-gray-800">VENTAS DEL DÍA</h1>
        </div>
        <span className="text-xs sm:text-sm text-gray-500">
          {new Date().toLocaleDateString('es-PY', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </span>
      </header>

      <main className="p-4 sm:p-6 max-w-5xl mx-auto print:hidden">
        <div className="flex flex-wrap gap-2 mb-4">
          {['todas', 'efectivo', 'transferencia', 'cheque'].map(f => (
            <button key={f} onClick={() => setFiltroPago(f)}
              className={`px-3 sm:px-4 py-2 rounded-lg text-sm font-medium capitalize ${
                filtroPago === f ? 'bg-blue-700 text-white' : 'bg-white text-gray-600 border border-gray-300'
              }`}>
              {f}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full min-w-[540px]">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr className="text-left text-xs font-semibold text-gray-600 uppercase">
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Hora</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {ventasFiltradas.length === 0 ? (
                <tr><td colSpan="6" className="p-6 text-center text-gray-500">No hay ventas registradas hoy.</td></tr>
              ) : ventasFiltradas.map(v => (
                <tr key={v.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-sm whitespace-nowrap">{v.numero}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{new Date(v.fecha).toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' })}</td>
                  <td className="px-4 py-3 text-sm">{v.cliente_nombre || 'Mostrador'}</td>
                  <td className="px-4 py-3 text-sm capitalize">{v.forma_pago}</td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatearGs(v.total)}</td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <button onClick={() => verTicket(v.id)} className="text-blue-600 hover:text-blue-800 text-sm font-medium mr-3">
                      Ver Ticket
                    </button>
                    <button onClick={async () => {
                      await verTicket(v.id);
                      setTimeout(() => window.print(), 500);
                    }} className="text-gray-600 hover:text-gray-800 text-sm font-medium" title="Imprimir directo">
                      🖨️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        <div className="mt-4 bg-white rounded-lg shadow-sm p-4 flex justify-between items-center">
          <span className="text-gray-600">Total de ventas ({ventasFiltradas.length}):</span>
          <span className="text-xl font-bold text-blue-700">{formatearGs(totalDia)}</span>
        </div>
      </main>

      {/* Modal para ver ticket */}
      {ticketData && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 print:bg-white print:p-0">
          <div className="bg-gray-100 rounded-lg shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden print:shadow-none print:rounded-none print:max-h-full">
            <div className="p-4 border-b flex justify-between items-center bg-white print:hidden">
              <h3 className="font-bold">Ticket {ticketData.venta.numero}</h3>
              <button onClick={() => setTicketData(null)} className="text-gray-500 text-2xl leading-none hover:text-black">×</button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 print:p-0">
              <div className="ticket-print bg-white shadow-sm mx-auto">
                <Ticket ref={ticketRef} data={ticketData} />
              </div>
            </div>

            <div className="p-4 border-t bg-white flex gap-3 print:hidden">
              <button onClick={() => setTicketData(null)} className="flex-1 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50">
                Cerrar
              </button>
              <button onClick={imprimirTicket} className="flex-1 py-2 bg-blue-700 text-white rounded-lg font-bold hover:bg-blue-800 flex items-center justify-center gap-2">
                🖨️ Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}