import { useState, useEffect } from 'react';
import { formatearGs } from '../utils/format';
import { guardarProducto } from '../services/firestorePos';

export default function ProductoForm({ producto, familias, onClose, onSaved }) {
  const esEdicion = !!producto;
  const [form, setForm] = useState({
    codigo: '', familia_id: '', nombre: '', medida: '',
    precio: '', costo: '', porcentaje: '', stock_actual: '', stock_minimo: ''
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (producto) {
      const costoNum = Number(producto.costo) || 0;
      const precioNum = Number(producto.precio) || 0;
      const porcentajeInicial =
        costoNum > 0 && precioNum >= costoNum
          ? String(Number((((precioNum - costoNum) / costoNum) * 100).toFixed(2)))
          : '';
      setForm({
        codigo: producto.codigo || '',
        familia_id: producto.familia_id || '',
        nombre: producto.nombre || '',
        medida: producto.medida || '',
        precio: producto.precio ?? '',
        costo: producto.costo ?? '',
        porcentaje: porcentajeInicial,
        stock_actual: producto.stock_actual ?? '',
        stock_minimo: producto.stock_minimo ?? ''
      });
    }
  }, [producto]);

  const handleChange = (campo, valor) => setForm(prev => ({ ...prev, [campo]: valor }));

  const handleCostoChange = (valor) => {
    setForm(prev => {
      const costoNum = parseFloat(valor);
      const pctNum = parseFloat(prev.porcentaje);
      let nextPrecio = prev.precio;
      if (valor !== '' && !Number.isNaN(costoNum) && prev.porcentaje !== '' && !Number.isNaN(pctNum)) {
        nextPrecio = String(Math.max(0, Math.round(costoNum * (1 + pctNum / 100))));
      }
      return { ...prev, costo: valor, precio: nextPrecio };
    });
  };

  const handlePorcentajeChange = (valor) => {
    setForm(prev => {
      const costoNum = parseFloat(prev.costo);
      const pctNum = parseFloat(valor);
      let nextPrecio = prev.precio;
      if (prev.costo !== '' && !Number.isNaN(costoNum) && valor !== '' && !Number.isNaN(pctNum)) {
        nextPrecio = String(Math.max(0, Math.round(costoNum * (1 + pctNum / 100))));
      }
      return { ...prev, porcentaje: valor, precio: nextPrecio };
    });
  };

  const handlePrecioChange = (valor) => {
    setForm(prev => {
      const costoNum = parseFloat(prev.costo);
      const precioNum = parseFloat(valor);
      let nextPct = prev.porcentaje;
      if (costoNum > 0 && valor !== '' && !Number.isNaN(precioNum)) {
        nextPct = String(Number((((precioNum - costoNum) / costoNum) * 100).toFixed(2)));
      }
      return { ...prev, precio: valor, porcentaje: nextPct };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.nombre.trim()) { setError('El nombre es obligatorio'); return; }
    setGuardando(true);
    try {
      const payload = {
        codigo: form.codigo.trim(),
        familia_id: form.familia_id || '',
        nombre: form.nombre.trim(),
        medida: form.medida.trim(),
        precio: parseInt(form.precio, 10) || 0,
        costo: parseInt(form.costo, 10) || 0,
        stock_actual: parseInt(form.stock_actual, 10) || 0,
        stock_minimo: parseInt(form.stock_minimo, 10) || 0
      };
      await guardarProducto(payload, esEdicion ? producto.id : null);
      onSaved();
    } catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h2 className="text-lg font-bold text-gray-800">{esEdicion ? 'Editar Producto' : 'Nuevo Producto'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Código interno</label>
            <input type="text" value={form.codigo} onChange={(e) => handleChange('codigo', e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              placeholder="Ej: CAÑ-001 (opcional)" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
            <input type="text" value={form.nombre} onChange={(e) => handleChange('nombre', e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Caño estructural 2x2" autoFocus={!esEdicion} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Familia</label>
            <select value={form.familia_id} onChange={(e) => handleChange('familia_id', e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Sin familia</option>
              {familias.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Medida</label>
            <input type="text" value={form.medida} onChange={(e) => handleChange('medida', e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="x 6m / 3/8 / 1 pulgada" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Costo (Gs.)</label>
              <input type="number" value={form.costo} onChange={(e) => handleCostoChange(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" min="0" placeholder="0" />
              {form.costo !== '' && <p className="text-xs text-gray-500 mt-1">{formatearGs(parseInt(form.costo, 10) || 0)}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">% Ganancia</label>
              <input type="number" step="any" value={form.porcentaje} onChange={(e) => handlePorcentajeChange(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" min="0" placeholder="Ej: 30" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Precio de venta (Gs.)</label>
            <input type="number" value={form.precio} onChange={(e) => handlePrecioChange(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold" min="0" placeholder="0" />
            {form.precio !== '' && (
              <p className="text-xs text-blue-700 font-medium mt-1">
                {formatearGs(parseInt(form.precio, 10) || 0)}
                {(parseInt(form.costo, 10) || 0) > 0 && (
                  <span className="text-gray-500 font-normal">
                    {' '}· Ganancia: {formatearGs((parseInt(form.precio, 10) || 0) - (parseInt(form.costo, 10) || 0))}
                  </span>
                )}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock actual</label>
              <input type="number" value={form.stock_actual} onChange={(e) => handleChange('stock_actual', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" min="0" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Stock mínimo ⚠️</label>
              <input type="number" value={form.stock_minimo} onChange={(e) => handleChange('stock_minimo', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" min="0" />
            </div>
          </div>
          {error && <p className="text-red-600 text-sm bg-red-50 border border-red-200 rounded p-2">{error}</p>}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 border border-gray-300 text-gray-700 py-2 rounded-lg hover:bg-gray-50 font-medium">Cancelar</button>
            <button type="submit" disabled={guardando}
              className="flex-1 bg-blue-700 text-white py-2 rounded-lg hover:bg-blue-800 font-medium disabled:opacity-50">
              {guardando ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}