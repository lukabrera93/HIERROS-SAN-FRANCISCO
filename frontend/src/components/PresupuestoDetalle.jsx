import { useState, useEffect, useRef } from 'react';
import { formatearGs } from '../utils/format';
import { obtenerPresupuestoDetalle, convertirPresupuestoAVenta } from '../services/firestorePos';
import ModalCobro from './ModalCobro';

export default function PresupuestoDetalle({ id, user, onClose, onUpdate, onEdit }) {
  const [data, setData] = useState(null);
  const [mostrarCobro, setMostrarCobro] = useState(false);
  const printRef = useRef();

  const cargar = () => {
    obtenerPresupuestoDetalle(id).then(setData).catch(console.error);
  };

  useEffect(() => { cargar(); }, [id]);

  const compartirWhatsApp = async () => {
    if (!printRef.current) return;
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(printRef.current, { scale: 2, backgroundColor: '#ffffff' });
      canvas.toBlob(async (blob) => {
        const file = new File([blob], `Presupuesto_${data.presupuesto.numero}.png`, { type: 'image/png' });
        
        if (navigator.share) {
          await navigator.share({
            title: `Presupuesto ${data.presupuesto.numero}`,
            text: `Hola ${data.presupuesto.cliente_nombre || ''}, adjunto tu presupuesto de ${data.negocio?.nombre_negocio || 'Hierros'}.`,
            files: [file]
          });
        } else {
          // Fallback: Descargar imagen
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Presupuesto_${data.presupuesto.numero}.png`;
          a.click();
          URL.revokeObjectURL(url);
          alert('Imagen descargada. Ahora puedes adjuntarla en WhatsApp.');
        }
      });
    } catch (err) {
      console.error(err);
      alert('Error al generar la imagen');
    }
  };

  const convertirAVenta = async (datosPago) => {
    try {
      const resData = await convertirPresupuestoAVenta(id, {
        forma_pago: datosPago.forma_pago,
        user,
        ...datosPago.cheque
      });
      
      alert(`¡Venta ${resData.numero_venta} generada con éxito!`);
      setMostrarCobro(false);
      onUpdate();
      onClose();
    } catch (err) {
      alert(err.message);
    }
  };

  if (!data) return null;
  const { presupuesto, detalle, negocio } = data;
  const esPendiente = presupuesto.estado === 'pendiente';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-gray-100 rounded-xl shadow-2xl w-full max-w-2xl max-h-[95vh] flex flex-col overflow-hidden">
        
        {/* Header acciones */}
        <div className="p-4 bg-white border-b flex flex-wrap gap-2 justify-between items-center">
          <h2 className="font-bold text-lg">Presupuesto {presupuesto.numero}</h2>
          <button onClick={onClose} className="text-gray-500 text-2xl hover:text-black">×</button>
        </div>

        {/* Contenido visual (se convierte a imagen) */}
        <div className="flex-1 overflow-y-auto p-4 bg-gray-200">
          <div ref={printRef} className="bg-white p-6 max-w-md mx-auto text-sm font-mono text-black shadow-sm">
            <div className="text-center mb-4 border-b pb-4">
              {negocio?.logo_url && <img src={negocio.logo_url} alt="Logo" className="h-16 mx-auto mb-2 object-contain" />}
              <h2 className="font-bold text-lg uppercase">{negocio?.nombre_negocio || 'MI NEGOCIO'}</h2>
              {negocio?.direccion && <p className="text-xs">{negocio.direccion}</p>}
              {negocio?.telefono && <p className="text-xs">Tel: {negocio.telefono}</p>}
            </div>

            <div className="mb-4 text-xs">
              <p className="font-bold text-sm mb-1">PRESUPUESTO N° {presupuesto.numero}</p>
              <p>Fecha: {new Date(presupuesto.fecha).toLocaleDateString('es-PY')}</p>
              <p>Cliente: {presupuesto.cliente_nombre || 'Mostrador'}</p>
              {presupuesto.cliente_telefono && <p>Tel: {presupuesto.cliente_telefono}</p>}
              <p>Realizado por: {presupuesto.usuario_nombre}</p>
            </div>

            <table className="w-full text-xs mb-4">
              <thead>
                <tr className="border-b border-black">
                  <th className="text-left py-1">Cant</th>
                  <th className="text-left py-1">Descripción</th>
                  <th className="text-right py-1">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {detalle.map(d => (
                  <tr key={d.id}>
                    <td className="py-1 align-top">{d.cantidad}</td>
                    <td className="py-1 align-top">
                      {d.producto_nombre}
                      {d.medida && <span className="block text-[10px] text-gray-600">{d.medida}</span>}
                    </td>
                    <td className="text-right py-1 align-top">{formatearGs(d.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-black pt-2">
              <div className="flex justify-between font-bold text-base mt-1">
                <span>TOTAL:</span>
                <span>{formatearGs(presupuesto.total)}</span>
              </div>
              {presupuesto.observaciones && (
                <p className="text-xs mt-2 text-gray-700">Obs: {presupuesto.observaciones}</p>
              )}
            </div>

            <div className="text-center text-xs mt-6 pt-4 border-t border-dashed">
              <p>Presupuesto generado el {new Date().toLocaleDateString('es-PY')}</p>
            </div>
          </div>
        </div>

        {/* Footer botones */}
        <div className="p-4 bg-white border-t flex flex-wrap gap-2 justify-end">
          {esPendiente && onEdit && (
            <button onClick={() => onEdit(id)} className="px-4 py-2 bg-amber-500 text-white rounded-lg font-medium hover:bg-amber-600 flex items-center gap-2">
              ✏️ Editar
            </button>
          )}
          <button onClick={compartirWhatsApp} className="px-4 py-2 bg-green-500 text-white rounded-lg font-medium hover:bg-green-600 flex items-center gap-2">
            📱 Compartir WhatsApp
          </button>
          
          {esPendiente && (
            <button onClick={() => setMostrarCobro(true)} className="px-4 py-2 bg-blue-700 text-white rounded-lg font-bold hover:bg-blue-800 flex items-center gap-2">
              💵 Convertir en Venta
            </button>
          )}
        </div>
      </div>

      {mostrarCobro && (
        <ModalCobro 
          total={presupuesto.total} 
          onCancel={() => setMostrarCobro(false)} 
          onConfirm={convertirAVenta} 
        />
      )}
    </div>
  );
}