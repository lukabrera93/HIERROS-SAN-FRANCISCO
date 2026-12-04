import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PWAInstallButton from '../components/PWAInstallButton';

export default function Menu({ user, onLogout, onCerrarCaja }) {
  const navigate = useNavigate();

  useEffect(() => {
    const prefetch = () => {
      import('./Venta');
      import('./Inventario');
      import('./Presupuestos');
      import('./VentasDia');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 800 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(prefetch, 200);
    return () => clearTimeout(t);
  }, []);
  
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
      <header className="bg-white shadow-sm px-4 py-3 sm:px-6 sm:py-4 flex flex-wrap gap-3 justify-between items-center">
        <h1 className="text-lg sm:text-xl font-bold text-gray-800">HIERROS SAN FRANCISCO</h1>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="text-sm text-gray-600 max-w-[140px] truncate">{user.nombre}</span>
          <PWAInstallButton />
          <button onClick={onCerrarCaja} className="text-sm bg-orange-100 text-orange-700 px-3 py-1.5 rounded-lg hover:bg-orange-200 font-medium">
            Cerrar Caja
          </button>
          <button onClick={onLogout} className="text-sm bg-red-100 text-red-700 px-3 py-1.5 rounded-lg hover:bg-red-200 font-medium">
            Salir
          </button>
        </div>
      </header>

      <main className="p-4 sm:p-6 max-w-4xl mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
          {modulos.filter(m => !m.adminOnly || user.rol === 'admin').map((mod) => (
            <button key={mod.label} onClick={() => navigate(mod.path)}
              className={`${mod.color} text-white rounded-xl p-5 sm:p-6 flex flex-col items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition shadow-md min-h-[116px]`}>
              <span className="text-3xl">{mod.icon}</span>
              <span className="font-semibold text-xs sm:text-sm text-center">{mod.label}</span>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}