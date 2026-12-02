import { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { subscribePendingSync, sincronizarPendientes } from '../services/firestorePos';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [pendingSync, setPendingSync] = useState(false);
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'syncing' | 'synced'
  const wasOfflineRef = useRef(!isOnline);

  useEffect(() => {
    return subscribePendingSync(setPendingSync);
  }, []);

  useEffect(() => {
    let active = true;
    let timerId;

    if (!isOnline) {
      wasOfflineRef.current = true;
      setSyncState('idle');
      return undefined;
    }

    if (wasOfflineRef.current || pendingSync) {
      wasOfflineRef.current = false;
      setSyncState('syncing');
      sincronizarPendientes().then((ok) => {
        if (!active) return;
        if (ok) {
          setSyncState('synced');
          timerId = setTimeout(() => {
            if (active) setSyncState('idle');
          }, 2500);
        } else {
          setSyncState('idle');
        }
      });
    }

    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [isOnline, pendingSync]);

  if (!isOnline) {
    return (
      <div className="fixed bottom-3 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center justify-center sm:justify-start gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg print:hidden">
        <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
        <span>Modo sin conexión — los cambios se guardan localmente</span>
      </div>
    );
  }

  if (syncState === 'syncing') {
    return (
      <div className="fixed bottom-3 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center justify-center sm:justify-start gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-lg print:hidden">
        <span className="h-2 w-2 rounded-full bg-white animate-ping shrink-0" />
        <span>Sincronizando datos pendientes...</span>
      </div>
    );
  }

  if (syncState === 'synced') {
    return (
      <div className="fixed bottom-3 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center justify-center sm:justify-start gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white shadow-lg print:hidden">
        <span className="h-2 w-2 rounded-full bg-white shrink-0" />
        <span>¡Datos sincronizados!</span>
      </div>
    );
  }

  return null;
}
