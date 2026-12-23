import { useCallback, useEffect, useState } from 'react';
import { detectInstallPlatform, type InstallPlatform } from './pwaPlatform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let appInstalledFlag = false;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

function readIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (appInstalledFlag) return true;
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
  } catch {
    // Ignore restricted matchMedia access
  }
  return false;
}

export function initPwaInstallListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    appInstalledFlag = true;
    notifySubscribers();
  });
}

export interface PwaInstallState {
  platform: InstallPlatform;
  canNativeInstall: boolean;
  installed: boolean;
  installing: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export function usePwaInstall(): PwaInstallState {
  initPwaInstallListeners();

  const [, setTick] = useState(0);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const onUpdate = () => setTick((n) => n + 1);
    subscribers.add(onUpdate);
    return () => {
      subscribers.delete(onUpdate);
    };
  }, []);

  const installed = readIsStandalone();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = detectInstallPlatform(ua, installed);
  const canNativeInstall = Boolean(!installed && deferredPrompt);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    setInstalling(true);
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        appInstalledFlag = true;
      }
      notifySubscribers();
      return choice.outcome;
    } catch {
      notifySubscribers();
      return 'unavailable';
    } finally {
      setInstalling(false);
    }
  }, []);

  return {
    platform,
    canNativeInstall,
    installed,
    installing,
    promptInstall,
  };
}
