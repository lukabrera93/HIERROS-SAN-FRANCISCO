import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import PWAInstallButton from '../components/PWAInstallButton';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export default function Login() {
  const isOnline = useOnlineStatus();
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  const handleGoogleLogin = async () => {
    if (!isOnline) {
      setError('Necesitás conexión a internet la primera vez para iniciar sesión con Google.');
      return;
    }
    setError('');
    setCargando(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user') {
        setError('Se cerró la ventana de inicio de sesión.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Tu navegador bloqueó la ventana emergente. Habilitá los popups e intentá de nuevo.');
      } else if (err?.code === 'auth/unauthorized-domain') {
        setError('Este dominio no está autorizado en Firebase Authentication.');
      } else {
        setError(err?.message || 'Error al iniciar sesión con Google');
      }
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-lg p-6 sm:p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-800">HIERROS SAN FRANCISCO</h1>
          <p className="text-gray-500 text-sm">Punto de Venta</p>
        </div>

        <div className="space-y-3">
          {!isOnline && (
            <p className="text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-center">
              Sin conexión. Conectate a internet para iniciar sesión por primera vez.
            </p>
          )}
          {error && <p className="text-red-500 text-sm text-center">{error}</p>}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={cargando}
            className="w-full flex items-center justify-center gap-3 bg-white border border-gray-300 text-gray-800 font-semibold py-3 px-4 rounded-lg hover:bg-gray-50 transition shadow-sm disabled:opacity-50"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{cargando ? 'Conectando...' : 'INGRESAR CON GOOGLE'}</span>
          </button>

          <PWAInstallButton fullWidth />
        </div>

        <p className="text-xs text-gray-400 text-center mt-6">Sincronizado con Firebase Firestore</p>
      </div>
    </div>
  );
}
