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
      className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-3 sm:bottom-5"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {!online && (
        <div
          role="status"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-lg backdrop-blur dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {t(
              'Offline — cached Makati Route 1 stops & fares active',
              'Offline — naka-cache na Route 1 stops at pamasahe ang aktibo',
            )}
          </span>
        </div>
      )}

      {online && showReconnected && (
        <div
          role="status"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50/95 px-3.5 py-2 text-xs font-semibold text-emerald-900 shadow-lg backdrop-blur dark:border-emerald-700 dark:bg-emerald-950/95 dark:text-emerald-100"
        >
          <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{t('Back online — syncing live fleet', 'May koneksyon na — nagsi-sync ng fleet')}</span>
        </div>
      )}

      {waitingWorker && !dismissedUpdate && (
        <div
          role="alert"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-blue-300 bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xl"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>{t('New EjeepHero update ready', 'May bagong update ang EjeepHero')}</span>
          <button
            type="button"
            onClick={handleReloadToUpdate}
            className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-blue-700 hover:bg-blue-50"
          >
            {t('Reload to Update', 'I-reload')}
          </button>
          <button
            type="button"
            aria-label={t('Dismiss update banner', 'Isara')}
            onClick={() => setDismissedUpdate(true)}
            className="rounded-full p-0.5 text-blue-100 hover:bg-blue-500"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
