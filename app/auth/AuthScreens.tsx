import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bus,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  LogOut,
  Map as MapIcon,
  Moon,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../core/auth';
import { useI18n } from '../core/i18n';
import { useTheme } from '../core/theme';
import { navigateTo } from '../core/transitStore';
import type { UserProfile } from '../core/types';

interface AuthScreensProps {
  initialMode?: 'login' | 'register';
}

function routeAfterAuth(profile: UserProfile | null): void {
  if (
    profile &&
    profile.status === 'approved' &&
    (profile.is_admin || profile.role === 'admin' || profile.role === 'supervisor')
  ) {
    navigateTo('/supervisor');
    return;
  }
  if (profile?.role === 'driver') {
    navigateTo('/driver');
    return;
  }
  navigateTo('/');
}

export function AuthScreens({ initialMode = 'login' }: AuthScreensProps) {
  const { user, profile, loading, isAdmin, isApprovedDriver, signIn, signUp, signOut } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { isDark, setMode } = useTheme();

  const [authTab, setAuthTab] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<'passenger' | 'driver'>('passenger');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setAuthTab(initialMode);
    setFormError(null);
    setNotice(null);
  }, [initialMode]);

  const switchTab = (next: 'login' | 'register') => {
    setAuthTab(next);
    setFormError(null);
    setNotice(null);
    navigateTo(next === 'register' ? '/register' : '/login');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setFormError(t('Enter email & password.', 'Ilagay ang email at password.'));
      return;
    }

    if (authTab === 'register') {
      if (fullName.trim().length < 2) {
        setFormError(t('Enter full name.', 'Ilagay ang buong pangalan.'));
        return;
      }
      if (password.length < 6) {
        setFormError(t('Min 6 characters.', 'Min 6 karakter.'));
        return;
      }
    }

    setSubmitting(true);
    try {
      if (authTab === 'login') {
        const res = await signIn(cleanEmail, password);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        routeAfterAuth(res.profile ?? null);
      } else {
        const res = await signUp(cleanEmail, password, fullName.trim(), role);
        if (res.error) {
          setFormError(res.error);
          return;
        }
        if (res.needsEmailConfirm) {
          setNotice(
            role === 'driver'
              ? t('Verify email · Pending supervisor approval.', 'I-verify ang email · Hintayin ang supervisor.')
              : t('Check email to verify.', 'I-verify sa email.'),
          );
          setAuthTab('login');
          return;
        }
        routeAfterAuth(res.profile ?? null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F7FC] text-[#0A2540] dark:bg-[#061121] dark:text-slate-100">
      <header className="safe-pt sticky top-0 z-10 border-b border-[#0A2540]/10 bg-[#F4F7FC]/90 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#061121]/90">
        <div className="mx-auto flex max-w-md items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:text-slate-100 dark:hover:bg-[#102647]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('Map', 'Mapa')}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
              className="inline-flex h-11 min-w-11 items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white px-2.5 text-xs font-extrabold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 dark:hover:bg-[#102647]"
              aria-label={t('Switch language', 'Palitan ang wika')}
            >
              {lang === 'en' ? 'EN' : 'FIL'}
            </button>
            <button
              type="button"
              onClick={() => setMode(isDark ? 'light' : 'dark')}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#0A2540]/12 bg-white text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-[#FACC15] dark:hover:bg-[#102647]"
              aria-label={t('Toggle dark mode', 'Palitan ang tema')}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-6">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0A2540] text-[#FACC15] shadow-lg shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]">
            <Bus className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0A2540] dark:text-white">
            EjeepHero
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-blue-200/75">
            e-Sakay · Route 1
          </p>
        </div>

        {!loading && user ? (
          <section className="rounded-3xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-xl shadow-[#0A2540]/10 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-[#FACC15]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-extrabold text-[#0A2540] dark:text-white">
                  {profile?.full_name || user.email}
                </p>
                {user.email && (
                  <p className="truncate text-xs text-slate-500 dark:text-blue-200/75">{user.email}</p>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-[#EBF2FF] px-2.5 py-0.5 text-xs font-bold capitalize text-[#0A2540] dark:bg-[#102647] dark:text-blue-100">
                {profile?.role === 'passenger' ? t('Commuter', 'Pasahero') : profile?.role || 'commuter'}
              </span>
              <span
                className={
                  profile?.status === 'approved'
                    ? 'inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold capitalize text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'inline-flex items-center gap-1 rounded-full bg-[#FEF9C3] px-2.5 py-0.5 text-xs font-bold capitalize text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]'
                }
              >
                {profile?.status === 'approved' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                {profile?.status || 'pending'}
              </span>
            </div>

            <div className="mt-5 grid gap-2.5">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#0A2540] px-4 text-sm font-extrabold text-white shadow-sm shadow-[#0A2540]/25 transition active:scale-[0.97] hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
              >
                <MapIcon className="h-4 w-4" />
                <span>{t('Map', 'Mapa')}</span>
              </button>

              {(isApprovedDriver || profile?.role === 'driver' || isAdmin) && (
                <button
                  type="button"
                  onClick={() => navigateTo('/driver')}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#0A2540]/15 bg-white px-4 text-sm font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]"
                >
                  <Bus className="h-4 w-4" />
                  <span>{t('Driver', 'Drayber')}</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateTo('/supervisor')}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#0A2540]/20 bg-[#EBF2FF] px-4 text-sm font-bold text-[#0A2540] transition active:scale-[0.97] hover:bg-[#DCE8FF] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15] dark:hover:bg-[#17335D]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{t('Supervisor', 'Supervisor')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void signOut()}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold text-red-600 transition active:scale-[0.97] hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>{t('Sign Out', 'Mag-out')}</span>
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-3xl border border-[#0A2540]/12 bg-white/95 p-5 shadow-xl shadow-[#0A2540]/10 backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95">
            <div
              role="tablist"
              aria-label={t('Auth mode', 'Mode')}
              className="mb-4 grid grid-cols-2 rounded-2xl bg-[#EBF2FF] p-1 dark:bg-[#081529]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'login'}
                onClick={() => switchTab('login')}
                className={`min-h-11 rounded-xl text-sm font-extrabold transition active:scale-[0.97] ${
                  authTab === 'login'
                    ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-blue-200/75 dark:hover:text-white'
                }`}
              >
                {t('Sign In', 'Sign In')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'register'}
                onClick={() => switchTab('register')}
                className={`min-h-11 rounded-xl text-sm font-extrabold transition active:scale-[0.97] ${
                  authTab === 'register'
                    ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-blue-200/75 dark:hover:text-white'
                }`}
              >
                {t('Sign Up', 'Sign Up')}
              </button>
            </div>

            {notice && (
              <div
                role="status"
                className="mb-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {notice}
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mb-3.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {authTab === 'register' && (
                <>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('Role', 'Role')}>
                    <button
                      type="button"
                      aria-pressed={role === 'passenger'}
                      onClick={() => setRole('passenger')}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition active:scale-[0.97] ${
                        role === 'passenger'
                          ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#102647] dark:text-[#FACC15]'
                          : 'border-[#0A2540]/12 bg-white text-slate-600 hover:bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-300'
                      }`}
                    >
                      <User className="h-4 w-4" />
                      <span>{t('Commuter', 'Pasahero')}</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={role === 'driver'}
                      onClick={() => setRole('driver')}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition active:scale-[0.97] ${
                        role === 'driver'
                          ? 'border-[#0A2540] bg-[#EBF2FF] text-[#0A2540] dark:border-[#FACC15] dark:bg-[#102647] dark:text-[#FACC15]'
                          : 'border-[#0A2540]/12 bg-white text-slate-600 hover:bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-300'
                      }`}
                    >
                      <Bus className="h-4 w-4" />
                      <span>{t('Driver', 'Drayber')}</span>
                    </button>
                  </div>

                  {role === 'driver' && (
                    <p className="rounded-xl border border-[#FACC15]/70 bg-[#FEF9C3] px-3 py-2 text-center text-[11px] font-semibold text-[#0A2540] dark:border-[#FACC15]/40 dark:bg-[#1C2A3F] dark:text-[#FACC15]">
                      {t('Supervisor approval required', 'Kailangan ng supervisor approval')}
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-blue-100"
                    >
                      {t('Name', 'Pangalan')}
                    </label>
                    <input
                      id="auth-full-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className="min-h-11 w-full rounded-2xl border border-[#0A2540]/15 bg-white px-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 sm:text-sm dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-white dark:focus:border-[#FACC15]"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-blue-100"
                >
                  {t('Email', 'Email')}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-11 w-full rounded-2xl border border-[#0A2540]/15 bg-white px-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 sm:text-sm dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-white dark:focus:border-[#FACC15]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs font-bold text-[#0A2540] dark:text-blue-100"
                >
                  {t('Password', 'Password')}
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-11 w-full rounded-2xl border border-[#0A2540]/15 bg-white pr-12 pl-3.5 text-base text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 sm:text-sm dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-white dark:focus:border-[#FACC15]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? t('Hide password', 'Itago')
                        : t('Show password', 'Ipakita')
                    }
                    className="absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition active:scale-[0.95] hover:text-[#0A2540] dark:hover:text-[#FACC15]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 w-full rounded-2xl bg-[#0A2540] px-4 text-sm font-extrabold text-white shadow-sm shadow-[#0A2540]/25 transition active:scale-[0.97] hover:bg-[#103466] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
              >
                {submitting
                  ? t('Wait…', 'Sandali…')
                  : authTab === 'login'
                    ? t('Sign In', 'Sign In')
                    : t('Sign Up', 'Sign Up')}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] font-medium text-slate-500 dark:text-blue-200/70">
              {t('No login needed to track live.', 'Track live nang walang login.')}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
