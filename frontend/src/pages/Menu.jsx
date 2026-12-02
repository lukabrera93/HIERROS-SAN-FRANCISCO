import { useNavigate } from 'react-router-dom';

export default function Menu({ user, onLogout, onCerrarCaja }) {
  const navigate = useNavigate();
  
  const modulos = [
    { icon: '🛒', label: 'NUEVA VENTA', color: 'bg-green-600', path: '/venta' },
    { icon: '🧾', label: 'VENTAS DEL DÍA', color: 'bg-indigo-600', path: '/ventas-dia' },
    { icon: '📋', label: 'PRESUPUESTOS', color: 'bg-blue-600', path: '/presupuestos' },
    { icon: '📦', label: 'INVENTARIO', color: 'bg-amber-600', path: '/inventario' },
    { icon: '📊', label: 'REPORTES', color: 'bg-purple-600', path: '/reportes' },
    { icon: '⚙️', label: 'AJUSTES', color: 'bg-gray-600', path: '/ajustes', adminOnly: true }
  ];

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <h1 className="text-xl font-bold text-gray-800">HIERROS SAN FRANCISCO</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-600">{user.nombre}</span>
          <button onClick={onCerrarCaja} className="text-sm bg-orange-100 text-orange-700 px-3 py-1 rounded-lg hover:bg-orange-200 font-medium">
            Cerrar Caja
          </button>
          <button onClick={onLogout} className="text-sm bg-red-100 text-red-700 px-3 py-1 rounded-lg hover:bg-red-200 font-medium">
            Salir
          </button>
        </div>
      </header>

      <main className="p-6 max-w-4xl mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {modulos.filter(m => !m.adminOnly || user.rol === 'admin').map((mod) => (
            <button key={mod.label} onClick={() => navigate(mod.path)}
              className={`${mod.color} text-white rounded-xl p-6 flex flex-col items-center gap-2 hover:opacity-90 transition shadow-md`}>
              <span className="text-3xl">{mod.icon}</span>
              <span className="font-semibold text-sm">{mod.label}</span>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}