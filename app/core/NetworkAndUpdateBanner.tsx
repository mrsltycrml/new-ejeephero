import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Wifi, WifiOff, X } from 'lucide-react';
import { useI18n } from './i18n';

export function NetworkAndUpdateBanner() {
  const { t } = useI18n();
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [showReconnected, setShowReconnected] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);
  const hadControllerRef = useRef<boolean>(
    typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller),
  );
  const userRequestedUpdateRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onOffline = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      setOnline(false);
      setShowReconnected(false);
    };
    const onOnline = () => {
      setOnline(true);
      setShowReconnected(true);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        setShowReconnected(false);
      }, 3500);
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (!hadControllerRef.current || !userRequestedUpdateRef.current || refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let cleanupRegistration: (() => void) | undefined;
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
        const onUpdateFound = () => {
          const installing = reg.installing;
          if (!installing) return;
          const onStateChange = () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setWaitingWorker(installing);
              setDismissedUpdate(false);
            }
          };
          installing.addEventListener('statechange', onStateChange);
        };
        reg.addEventListener('updatefound', onUpdateFound);
        cleanupRegistration = () => reg.removeEventListener('updatefound', onUpdateFound);
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      cleanupRegistration?.();
    };
  }, []);

  const handleReloadToUpdate = () => {
    userRequestedUpdateRef.current = true;
    hadControllerRef.current = true;
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  };

  if (online && !showReconnected && (!waitingWorker || dismissedUpdate)) {
    return null;
  }

  return (
    <div
      className="no-print pointer-events-none fixed inset-x-0 top-[68px] z-[60] flex flex-col items-center gap-2 px-3 sm:top-auto sm:right-5 sm:bottom-5 sm:left-auto sm:items-end"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {!online && (
        <div
          role="status"
          className="pointer-events-auto inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full border border-amber-300/90 bg-amber-50/95 px-3.5 text-xs font-bold text-amber-950 shadow-lg backdrop-blur-xl dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{t('Offline · Cached', 'Offline · Naka-cache')}</span>
        </div>
      )}

      {online && showReconnected && (
        <div
          role="status"
          className="pointer-events-auto inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full border border-emerald-300/90 bg-emerald-50/95 px-3.5 text-xs font-bold text-emerald-900 shadow-lg backdrop-blur-xl dark:border-emerald-700 dark:bg-emerald-950/95 dark:text-emerald-100"
        >
          <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{t('Back Online', 'Online Na')}</span>
        </div>
      )}

      {waitingWorker && !dismissedUpdate && (
        <div
          role="alert"
          className="pointer-events-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FACC15]/80 bg-[#0A2540]/95 py-1 pr-1 pl-3.5 text-xs font-bold text-white shadow-xl backdrop-blur-xl dark:bg-[#0C1D36]/95"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
          <span>{t('Update ready', 'May update')}</span>
          <button
            type="button"
            onClick={handleReloadToUpdate}
            className="ml-1 inline-flex min-h-11 items-center justify-center rounded-full bg-[#FACC15] px-3.5 text-xs font-extrabold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#FDE047]"
          >
            {t('Reload', 'I-reload')}
          </button>
          <button
            type="button"
            aria-label={t('Dismiss', 'Isara')}
            onClick={() => setDismissedUpdate(true)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-blue-100 transition active:scale-[0.97] hover:bg-[#103466]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
