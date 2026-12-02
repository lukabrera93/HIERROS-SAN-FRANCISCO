import { Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { syncUserProfile, obtenerEstadoCaja } from './services/firestorePos';
import Login from './pages/Login';
import Menu from './pages/Menu';
import Inventario from './pages/Inventario';
import Venta from './pages/Venta';
import VentasDia from './pages/VentasDia';
import Presupuestos from './pages/Presupuestos';
import AperturaCaja from './components/AperturaCaja';
import CierreCaja from './components/CierreCaja';
import Ajustes from './pages/Ajustes';
import Reportes from './pages/Reportes';
import OfflineIndicator from './components/OfflineIndicator';

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [cajaAbierta, setCajaAbierta] = useState(false);
  const [mostrarCierre, setMostrarCierre] = useState(false);
  const [cargandoCaja, setCargandoCaja] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setCajaAbierta(false);
        setCargandoCaja(false);
        setAuthReady(true);
        return;
      }

      setCargandoCaja(true);
      setAuthError('');
      try {
        const perfil = await syncUserProfile(fbUser);
        setUser(perfil);
        const estadoCaja = await obtenerEstadoCaja();
        setCajaAbierta(estadoCaja.abierta);
      } catch (err) {
        console.error(err);
        setAuthError(err?.message || 'Error al inicializar la sesión');
      } finally {
        setCargandoCaja(false);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    setUser(null);
    setCajaAbierta(false);
    setMostrarCierre(false);
  };

  const renderContent = () => {
    if (!authReady) {
      return <div className="min-h-screen flex items-center justify-center">Cargando...</div>;
    }

    if (authError) {
      return (
        <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-md w-full text-center">
            <p className="text-red-600 text-sm mb-4 break-words">{authError}</p>
            <button
              onClick={handleLogout}
              className="bg-blue-700 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-800"
            >
              Volver al inicio
            </button>
          </div>
        </div>
      );
    }

    if (!user) {
      return <Login />;
    }

    if (cargandoCaja) {
      return <div className="min-h-screen flex items-center justify-center">Cargando...</div>;
    }

    if (!cajaAbierta && !mostrarCierre) {
      return <AperturaCaja user={user} onAbierta={() => setCajaAbierta(true)} />;
    }

    if (mostrarCierre) {
      return (
        <CierreCaja
          user={user}
          onCerrada={() => {
            setMostrarCierre(false);
            setCajaAbierta(false);
          }}
          onCancelar={() => setMostrarCierre(false)}
        />
      );
    }

    return (
      <Routes>
        <Route path="/" element={<Menu user={user} onLogout={handleLogout} onCerrarCaja={() => setMostrarCierre(true)} />} />
        <Route path="/inventario" element={<Inventario />} />
        <Route path="/venta" element={<Venta user={user} />} />
        <Route path="/ventas-dia" element={<VentasDia user={user} />} />
        <Route path="/presupuestos" element={<Presupuestos user={user} />} />
        <Route path="/ajustes" element={<Ajustes />} />
        <Route path="/reportes" element={<Reportes />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-100">
      <div className="flex-1 flex flex-col [&>div]:min-h-0 [&>div]:flex-1">
        {renderContent()}
      </div>
      <footer className="py-3 px-4 text-center text-xs text-gray-500 bg-gray-100 print:hidden">
        Desarrollado por Lucio Cabrera
      </footer>
      <OfflineIndicator />
    </div>
  );
}