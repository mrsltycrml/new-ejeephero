import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AuthScreens } from './auth/AuthScreens';
import { CommuterApp } from './commuter/CommuterApp';
import { AuthProvider } from './core/auth';
import { I18nProvider } from './core/i18n';
import { ThemeProvider } from './core/theme';
import { navigateTo, usePathname } from './core/transitStore';
import { DriverApp } from './driver/DriverApp';
import { SupervisorApp } from './supervisor/SupervisorApp';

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
        <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h1 className="text-lg font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{this.state.message}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  navigateTo('/');
                }}
                className="rounded-xl bg-[#0066CC] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0055ad]"
              >
                Return to Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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
            <RouterView />
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
