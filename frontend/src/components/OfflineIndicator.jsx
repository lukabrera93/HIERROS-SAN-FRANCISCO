import { useOnlineStatus } from '../hooks/usePWAInstall';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center justify-center sm:justify-start gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg print:hidden">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
      <span>Sin conexión — verificá tu red para sincronizar</span>
    </div>
  );
}
