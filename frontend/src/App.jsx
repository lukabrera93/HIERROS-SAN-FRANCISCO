import { Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect, lazy, Suspense } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { syncUserProfile, obtenerEstadoCaja, clearPosCache } from './services/firestorePos';
import Login from './pages/Login';
import OfflineIndicator from './components/OfflineIndicator';

const Menu = lazy(() => import('./pages/Menu'));
const Inventario = lazy(() => import('./pages/Inventario'));
const Venta = lazy(() => import('./pages/Venta'));
const VentasDia = lazy(() => import('./pages/VentasDia'));
const Presupuestos = lazy(() => import('./pages/Presupuestos'));
const AperturaCaja = lazy(() => import('./components/AperturaCaja'));
const CierreCaja = lazy(() => import('./components/CierreCaja'));
const Ajustes = lazy(() => import('./pages/Ajustes'));
const Reportes = lazy(() => import('./pages/Reportes'));

const SESSION_HINT_KEY = 'pos_session_hint_v1';

function readSessionHint(uid) {
  try {
    const raw = localStorage.getItem(SESSION_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.user?.uid === uid) return parsed;
    return null;
  } catch {
    return null;
  }
}

function writeSessionHint(user, cajaAbierta) {
  try {
    localStorage.setItem(SESSION_HINT_KEY, JSON.stringify({ user, cajaAbierta }));
  } catch {
    // Ignore storage errors
  }
}

function clearSessionHint() {
  try {
    localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function ScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="text-center">
        <div className="text-sm font-semibold text-gray-700">Cargando...</div>
      </div>
    </div>
  );
}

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
        clearSessionHint();
        clearPosCache();
        setUser(null);
        setCajaAbierta(false);
        setCargandoCaja(false);
        setAuthReady(true);
        return;
      }

      setAuthError('');
      const hint = readSessionHint(fbUser.uid);

      if (hint) {
        setUser(hint.user);
        setCajaAbierta(!!hint.cajaAbierta);
        setCargandoCaja(false);
        setAuthReady(true);
      } else {
        setCargandoCaja(true);
      }

      try {
        const [perfil, estadoCaja] = await Promise.all([
          syncUserProfile(fbUser),
          obtenerEstadoCaja()
        ]);
        setUser(perfil);
        setCajaAbierta(estadoCaja.abierta);
        writeSessionHint(perfil, estadoCaja.abierta);
      } catch (err) {
        console.error(err);
        if (!hint) {
          setAuthError(err?.message || 'Error al inicializar la sesión');
        }
      } finally {
        setCargandoCaja(false);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    clearSessionHint();
    clearPosCache();
    await signOut(auth);
    setUser(null);
    setCajaAbierta(false);
    setMostrarCierre(false);
  };

  const handleCajaAbierta = () => {
    setCajaAbierta(true);
    if (user) writeSessionHint(user, true);
  };

  const handleCajaCerrada = () => {
    setMostrarCierre(false);
    setCajaAbierta(false);
    if (user) writeSessionHint(user, false);
  };

  const renderContent = () => {
    if (!authReady) {
      return <ScreenLoader />;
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
      return <ScreenLoader />;
    }

    if (!cajaAbierta && !mostrarCierre) {
      return (
        <Suspense fallback={<ScreenLoader />}>
          <AperturaCaja user={user} onAbierta={handleCajaAbierta} />
        </Suspense>
      );
    }

    if (mostrarCierre) {
      return (
        <Suspense fallback={<ScreenLoader />}>
          <CierreCaja
            user={user}
            onCerrada={handleCajaCerrada}
            onCancelar={() => setMostrarCierre(false)}
          />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<ScreenLoader />}>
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
      </Suspense>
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