import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import { AuthProvider } from './core/auth';
import { I18nProvider } from './core/i18n';
import { NetworkAndUpdateBanner } from './core/NetworkAndUpdateBanner';
import { ThemeProvider } from './core/theme';
import { navigateTo, usePathname } from './core/transitStore';

const AuthScreens = lazy(() =>
  import('./auth/AuthScreens').then((m) => ({ default: m.AuthScreens })),
);
const CommuterApp = lazy(() =>
  import('./commuter/CommuterApp').then((m) => ({ default: m.CommuterApp })),
);
const DriverApp = lazy(() =>
  import('./driver/DriverApp').then((m) => ({ default: m.DriverApp })),
);
const SupervisorApp = lazy(() =>
  import('./supervisor/SupervisorApp').then((m) => ({ default: m.SupervisorApp })),
);

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Surface cleanly via UI fallback
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#F4F7FC] p-6 text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
          <div className="apple-glass-thick w-full max-w-md rounded-3xl border border-[#0A2540]/12 p-6 dark:border-[#1E3A5F]">
            <h1 className="apple-display text-lg font-bold">Something went wrong</h1>
            <p className="mt-2 break-words text-sm text-slate-600 dark:text-blue-100/75">{this.state.message}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  navigateTo('/');
                }}
                className="apple-press min-h-11 rounded-xl bg-[#0A2540] px-4 py-2 text-sm font-semibold text-white hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="apple-press min-h-11 rounded-xl border border-[#0A2540]/15 px-4 py-2 text-sm font-semibold text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-200 dark:hover:bg-[#102647]"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RouteFallback() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0A2540] border-t-[#FACC15] dark:border-[#FACC15] dark:border-t-transparent" />
      <p className="text-sm font-semibold tracking-tight">e-Sakay · Loading…</p>
    </div>
  );
}

function RouterView() {
  const pathname = usePathname();
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === '/driver' || normalized.startsWith('/driver/')) {
    return <DriverApp />;
  }
  if (normalized === '/supervisor' || normalized.startsWith('/supervisor/')) {
    return <SupervisorApp />;
  }
  if (normalized === '/login') {
    return <AuthScreens initialMode="login" />;
  }
  if (normalized === '/register') {
    return <AuthScreens initialMode="register" />;
  }
  return <CommuterApp />;
}

export function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <Suspense fallback={<RouteFallback />}>
              <RouterView />
            </Suspense>
            <NetworkAndUpdateBanner />
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
