import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatearGs } from '../utils/format';
import { obtenerReportes } from '../services/firestorePos';

export default function Reportes() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  
  // Fechas por defecto (Mes actual)
  const hoy = new Date().toISOString().split('T')[0];
  const primerDiaMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
  
  const [desde, setDesde] = useState(primerDiaMes);
  const [hasta, setHasta] = useState(hoy);
  const [cargando, setCargando] = useState(false);

  const cargarReporte = async () => {
    setCargando(true);
    try {
      const json = await obtenerReportes(desde, hasta);
      setData(json);
    } catch (err) {
      alert('Error al cargar reportes');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarReporte();
  }, []);

  const exportarCSV = () => {
    if (!data || data.topProductos.length === 0) return alert('No hay datos para exportar');
    
    // 1. Usamos punto y coma (;) como separador (estándar de Excel en español)
    let csv = 'Producto;Medida;Cantidad Vendida;Total Generado (Gs)\n';
    data.topProductos.forEach(p => {
      csv += `"${p.nombre}";"${p.medida || ''}";${p.cantidad_vendida};${p.total_generado}\n`;
    });

    // 2. Agregamos el BOM (\uFEFF) para que Excel detecte los acentos y tildes correctamente
    const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Reporte_${desde}_al_${hasta}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-4 sm:px-6 py-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="flex items-center gap-3 sm:gap-4">
          <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-base sm:text-lg">← Volver</button>
          <h1 className="text-lg sm:text-xl font-bold text-gray-800">REPORTES DE VENTA</h1>
        </div>
        <button onClick={exportarCSV} className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 font-medium text-sm flex items-center gap-2">
          📥 Exportar a Excel
        </button>
      </header>

      <main className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
        {/* Filtros de fecha */}
        <div className="bg-white rounded-lg shadow-sm p-4 flex flex-wrap gap-4 items-end">
          <div className="w-full sm:w-auto">
            <label className="block text-sm font-medium text-gray-700 mb-1">Desde</label>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)}
              className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="w-full sm:w-auto">
            <label className="block text-sm font-medium text-gray-700 mb-1">Hasta</label>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)}
              className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" />
          </div>
          <button onClick={cargarReporte} disabled={cargando} className="w-full sm:w-auto bg-blue-700 text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-800 disabled:opacity-50 h-[42px]">
            {cargando ? 'Buscando...' : 'Buscar'}
          </button>
        </div>

        {data && (
          <>
            {/* Tarjetas de resumen */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-blue-600 text-white rounded-xl p-6 shadow-md">
                <p className="text-blue-100 text-sm font-medium mb-1">Ingresos Totales</p>
                <p className="text-4xl font-bold">{formatearGs(data.resumen.total_ingresos || 0)}</p>
              </div>
              <div className="bg-indigo-600 text-white rounded-xl p-6 shadow-md">
                <p className="text-indigo-100 text-sm font-medium mb-1">Cantidad de Ventas</p>
                <p className="text-4xl font-bold">{data.resumen.cantidad_ventas || 0}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Desglose por pago */}
              <div className="bg-white rounded-lg shadow-sm p-4">
                <h3 className="font-bold text-gray-800 mb-3 border-b pb-2">Por Forma de Pago</h3>
                <ul className="space-y-3">
                  {data.porPago.map(p => (
                    <li key={p.forma_pago} className="flex justify-between items-center text-sm">
                      <span className="capitalize text-gray-600">{p.forma_pago}</span>
                      <span className="font-semibold">{formatearGs(p.total)}</span>
                    </li>
                  ))}
                  {data.porPago.length === 0 && <li className="text-gray-400 text-sm">Sin datos</li>}
                </ul>
              </div>

              {/* Top Productos */}
              <div className="bg-white rounded-lg shadow-sm p-4 md:col-span-2">
                <h3 className="font-bold text-gray-800 mb-3 border-b pb-2">Top 10 Productos Más Vendidos</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-gray-500 uppercase bg-gray-50">
                      <tr>
                        <th className="px-2 py-2">Producto</th>
                        <th className="px-2 py-2 text-center">Cant.</th>
                        <th className="px-2 py-2 text-right">Total (Gs.)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topProductos.map((p, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="px-2 py-2">
                            <div className="font-medium text-gray-800">{p.nombre}</div>
                            <div className="text-xs text-gray-500">{p.medida}</div>
                          </td>
                          <td className="px-2 py-2 text-center font-bold text-blue-700">{p.cantidad_vendida}</td>
                          <td className="px-2 py-2 text-right font-medium">{formatearGs(p.total_generado)}</td>
                        </tr>
                      ))}
                      {data.topProductos.length === 0 && (
                        <tr><td colSpan="3" className="text-center py-4 text-gray-400">Sin ventas en este período</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}