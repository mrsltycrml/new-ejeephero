import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bus,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  LogOut,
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
      setFormError(t('Enter your email and password.', 'Ilagay ang iyong email at password.'));
      return;
    }

    if (authTab === 'register') {
      if (fullName.trim().length < 2) {
        setFormError(t('Enter your full name.', 'Ilagay ang iyong buong pangalan.'));
        return;
      }
      if (password.length < 6) {
        setFormError(
          t('Password must be at least 6 characters.', 'Ang password ay dapat hindi bababa sa 6 na karakter.'),
        );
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
              ? t(
                  'Account created! Verify your email, then wait for an e-Sakay Supervisor to approve your driver account.',
                  'Nagawa na ang account! I-verify ang iyong email at maghintay ng pag-apruba ng e-Sakay Supervisor para sa iyong driver account.',
                )
              : t(
                  'Account created! Check your email to verify your address, then sign in.',
                  'Nagawa na ang account! Suriin ang iyong email para i-verify ito, pagkatapos ay mag-sign in.',
                ),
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
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="safe-pt sticky top-0 z-10 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/85">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('Commuter Map', 'Mapa ng Pasahero')}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label={t('Switch language', 'Palitan ang wika')}
            >
              {lang === 'en' ? 'EN' : 'FIL'}
            </button>
            <button
              type="button"
              onClick={() => setMode(isDark ? 'light' : 'dark')}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label={t('Toggle dark mode', 'Palitan ang tema')}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0066CC] text-white shadow-sm">
            <Bus className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            EjeepHero
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t(
              'e-Sakay Makati Route 1 Account Portal',
              'Portal ng Account para sa e-Sakay Makati Route 1',
            )}
          </p>
        </div>

        {!loading && user ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[#0066CC] dark:bg-blue-500/15 dark:text-blue-300">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('Signed In', 'Naka-sign In')}
                </p>
                <p className="truncate text-base font-semibold text-slate-900 dark:text-white">
                  {profile?.full_name || user.email}
                </p>
                {user.email && (
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {profile?.role || 'passenger'}
                  </span>
                  <span
                    className={
                      profile?.status === 'approved'
                        ? 'inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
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
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0066CC] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0055ad]"
              >
                {t('Open Commuter App', 'Buksan ang Commuter App')}
              </button>

              {(isApprovedDriver || profile?.role === 'driver' || isAdmin) && (
                <button
                  type="button"
                  onClick={() => navigateTo('/driver')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Bus className="h-4 w-4" />
                  {t('Open Driver Cockpit', 'Buksan ang Driver Cockpit')}
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateTo('/supervisor')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-[#0066CC] transition-colors hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {t('Open Supervisor Portal', 'Buksan ang Supervisor Portal')}
                </button>
              )}

              <button
                type="button"
                onClick={() => void signOut()}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                {t('Sign Out', 'Mag-sign Out')}
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div
              role="tablist"
              aria-label={t('Authentication mode', 'Paraan ng pag-login')}
              className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'login'}
                onClick={() => switchTab('login')}
                className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                  authTab === 'login'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t('Sign In', 'Mag-sign In')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'register'}
                onClick={() => switchTab('register')}
                className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
                  authTab === 'register'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t('Create Account', 'Gumawa ng Account')}
              </button>
            </div>

            {notice && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              >
                {notice}
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {authTab === 'register' && (
                <>
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {t('Account Role', 'Uri ng Account')}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('passenger')}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                          role === 'passenger'
                            ? 'border-[#0066CC] bg-blue-50 text-[#0066CC] dark:border-blue-400 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <User className="h-4 w-4" />
                        <span>{t('Passenger', 'Pasahero')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('driver')}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                          role === 'driver'
                            ? 'border-[#0066CC] bg-blue-50 text-[#0066CC] dark:border-blue-400 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <Bus className="h-4 w-4" />
                        <span>{t('Driver', 'Tsuper')}</span>
                      </button>
                    </div>
                  </div>

                  {role === 'driver' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                      {t(
                        'Driver accounts start in Pending status and require approval from an e-Sakay Fleet Supervisor before broadcasting live shifts.',
                        'Ang driver account ay magsisimula sa Pending status at kailangan munang aprubahan ng e-Sakay Supervisor bago makapagsimula ng biyahe.',
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {t('Full Name', 'Buong Pangalan')}
                    </label>
                    <input
                      id="auth-full-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('Juan Dela Cruz', 'Juan Dela Cruz')}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:outline-none focus:ring-2 focus:ring-[#0066CC]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {t('Email Address', 'Email Address')}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:outline-none focus:ring-2 focus:ring-[#0066CC]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:outline-none focus:ring-2 focus:ring-[#0066CC]/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? t('Hide password', 'Itago ang password')
                        : t('Show password', 'Ipakita ang password')
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0066CC] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0055ad] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? t('Please wait…', 'Sandali lang…')
                  : authTab === 'login'
                    ? t('Sign In', 'Mag-sign In')
                    : role === 'driver'
                      ? t('Register as Driver', 'Magrehistro bilang Tsuper')
                      : t('Create Passenger Account', 'Gumawa ng Passenger Account')}
              </button>
            </form>

            <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {t(
                'Commuters can track live e-jeeps, calculate fares, use HeroBot, and trigger SOS without signing in.',
                'Maaaring gumamit ang mga pasahero ng live map, fare calculator, HeroBot, at SOS nang hindi nagla-login.',
              )}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
