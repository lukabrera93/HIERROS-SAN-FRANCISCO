import { forwardRef } from 'react';
import { formatearGs } from '../utils/format';

const Ticket = forwardRef(({ data }, ref) => {
  if (!data) return null;
  const { venta, detalle, negocio } = data;

  return (
    <div ref={ref} className="bg-white p-4 max-w-sm mx-auto text-sm font-mono text-black" style={{ width: '80mm' }}>
      {/* Encabezado */}
      <div className="text-center mb-4">
        {negocio?.logo_url && (
          <img src={negocio.logo_url} alt="Logo" className="h-12 mx-auto mb-2 object-contain" />
        )}
        <h2 className="font-bold text-lg uppercase">{negocio?.nombre_negocio || 'MI NEGOCIO'}</h2>
        {negocio?.direccion && <p className="text-xs">{negocio.direccion}</p>}
        {negocio?.telefono && <p className="text-xs">Tel: {negocio.telefono}</p>}
      </div>

      <div className="border-t border-b border-dashed border-black py-2 mb-2 text-xs">
        <p><strong>Ticket:</strong> {venta.numero}</p>
        <p><strong>Fecha:</strong> {new Date(venta.fecha).toLocaleString('es-PY')}</p>
        <p><strong>Cajero:</strong> {venta.usuario_nombre || 'N/A'}</p>
        {venta.cliente_nombre && <p><strong>Cliente:</strong> {venta.cliente_nombre}</p>}
      </div>

      {/* Detalle */}
      <table className="w-full text-xs mb-2">
        <thead>
          <tr className="border-b border-black">
            <th className="text-left py-1">Cant</th>
            <th className="text-left py-1">Descripción</th>
            <th className="text-right py-1">Total</th>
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

      {/* Totales */}
      <div className="border-t border-dashed border-black pt-2 mb-4">
        <div className="flex justify-between font-bold text-base mt-1">
          <span>TOTAL:</span>
          <span>{formatearGs(venta.total)}</span>
        </div>
        <p className="text-xs mt-1">Pago: <span className="uppercase">{venta.forma_pago}</span></p>
      </div>

      <div className="text-center text-xs mt-6">
        <p>¡Gracias por su preferencia!</p>
        <p className="mt-1">Conserve su ticket</p>
      </div>
    </div>
  );
});

export default Ticket;