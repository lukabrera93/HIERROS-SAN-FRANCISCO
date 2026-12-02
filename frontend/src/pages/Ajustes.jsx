import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { obtenerConfiguracion, guardarConfiguracion } from '../services/firestorePos';

export default function Ajustes() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    nombre_negocio: '',
    telefono: '',
    direccion: '',
    logo_url: ''
  });
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  useEffect(() => {
    obtenerConfiguracion()
      .then(data => {
        setForm({
          nombre_negocio: data.nombre_negocio || '',
          telefono: data.telefono || '',
          direccion: data.direccion || '',
          logo_url: data.logo_url || ''
        });
      })
      .catch(console.error);
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setMensaje('');
    try {
      await guardarConfiguracion(form);
      setMensaje('¡Ajustes guardados correctamente!');
      setTimeout(() => setMensaje(''), 3000);
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-6 py-4 flex items-center gap-4">
        <button onClick={() => navigate('/')} className="text-gray-600 hover:text-gray-900 text-lg">← Volver</button>
        <h1 className="text-xl font-bold text-gray-800">AJUSTES DEL NEGOCIO</h1>
      </header>

      <main className="p-6 max-w-2xl mx-auto">
        <form onSubmit={handleGuardar} className="bg-white rounded-lg shadow-sm p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Negocio</label>
            <input type="text" name="nombre_negocio" value={form.nombre_negocio} onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" 
              placeholder="Ej: Hierros del Sur" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
            <input type="text" name="telefono" value={form.telefono} onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" 
              placeholder="Ej: 0981-123456" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
            <input type="text" name="direccion" value={form.direccion} onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" 
              placeholder="Ej: Av. Principal 123" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Logo (URL de la imagen)</label>
            <input type="text" name="logo_url" value={form.logo_url} onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500" 
              placeholder="https://ejemplo.com/logo.png" />
            <p className="text-xs text-gray-500 mt-1">
              Por ahora ingresa la URL de una imagen. (Subir archivos requiere configurar un servidor de almacenamiento, lo veremos luego).
            </p>
          </div>

          {form.logo_url && (
            <div className="border border-gray-200 rounded-lg p-4 flex justify-center bg-gray-50">
              <img src={form.logo_url} alt="Logo" className="max-h-24 object-contain" onError={(e) => e.target.style.display = 'none'} />
            </div>
          )}

          {mensaje && (
            <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm font-medium">
              {mensaje}
            </div>
          )}

          <div className="pt-2">
            <button type="submit" disabled={guardando}
              className="w-full bg-blue-700 text-white py-3 rounded-lg font-bold hover:bg-blue-800 disabled:opacity-50">
              {guardando ? 'Guardando...' : 'GUARDAR CAMBIOS'}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}