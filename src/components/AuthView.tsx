import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Building2, Check, Globe, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import {
  demoLoginApi,
  fetchDemoAccounts,
  loginApi,
  signupDealershipApi,
  type SessionBundleResponse,
} from '../lib/api';
import { PAKISTAN_CITIES, ROLE_LABELS, UI_TEXT } from '../lib/i18n';
import type { DemoAccountSummary, Language } from '../lib/types';

interface AuthViewProps {
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (session: SessionBundleResponse) => void;
}

export function AuthView({ lang, onToggleLang, onAuthenticated }: AuthViewProps) {
  const t = UI_TEXT[lang];
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);
  const [loadingDemo, setLoadingDemo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sign-in form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Sign-up form
  const [dealershipName, setDealershipName] = useState('');
  const [city, setCity] = useState<string>('Lahore');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');

  useEffect(() => {
    let active = true;
    fetchDemoAccounts()
      .then((accounts) => {
        if (active) setDemoAccounts(accounts);
      })
      .catch(() => {
        // Non-fatal if demo list fails
      })
      .finally(() => {
        if (active) setLoadingDemo(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await loginApi({ email: loginEmail, password: loginPassword });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignUp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await signupDealershipApi({
        dealershipName,
        city,
        phone,
        fullName,
        email: signupEmail,
        password: signupPassword,
        preferredLanguage: lang,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create dealership.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(email: string) {
    setError(null);
    setSubmitting(true);
    try {
      const session = await demoLoginApi(email);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  // Group demo accounts by dealership name
  const groupedTenants = demoAccounts.reduce<Record<string, DemoAccountSummary[]>>((acc, item) => {
    acc[item.tenantName] = acc[item.tenantName] ?? [];
    acc[item.tenantName].push(item);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: Brand wordmark — concise nav summary — Language toggle */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <span className="whitespace-nowrap shrink-0">Phase 1: Auth &amp; Multi-Tenancy</span>
            <span aria-hidden="true" className="text-slate-300">/</span>
            <span className="whitespace-nowrap shrink-0">Pakistan Dealership CRM</span>
          </nav>
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <span>{t.switchLangLabel}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left column: Value prop & Pre-seeded Tenant Role Switcher */}
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-medium text-teal-700">
              {lang === 'ur' ? 'فیز 1 · ملٹی ٹیننٹ فاؤنڈیشن' : 'Phase 1 · Multi-Tenant Foundation & RLS'}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
              {t.tagline}
            </h1>
            <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
              {lang === 'ur'
                ? 'پاکستان کے یوزڈ کار شورومز کے لیے محفوظ کلاؤڈ CRM۔ ہر ڈیلرشپ کا ڈیٹا مکمل طور پر الگ رہتا ہے اور مالک، مینیجر اور سیلز ایجنٹ کے لیے الگ رولز مقرر ہیں۔'
                : 'Built for used-car dealerships across Lahore, Karachi, and Islamabad. Every showroom runs inside an isolated tenant workspace with strict role permissions for Owners, Managers, and Sales Agents.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-slate-200 py-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>Tenant Isolation</span>
              </div>
              <p className="text-xs text-slate-600">
                Strict <code className="font-mono text-slate-800">tenant_id</code> scoping &amp; PostgreSQL RLS policies.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <UserCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>3-Tier RBAC</span>
              </div>
              <p className="text-xs text-slate-600">
                Owner, Manager, and Sales Agent boundaries enforced on every API route.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Building2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>Branch Ready</span>
              </div>
              <p className="text-xs text-slate-600">
                Multi-showroom branch support with automatic 7-stage pipeline provisioning.
              </p>
            </div>
          </div>

          {/* Demo Tenants Section */}
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t.demoAccountsHeading}</h2>
              <p className="text-sm text-slate-600 mt-1">{t.demoAccountsHint}</p>
            </div>

            {loadingDemo ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="h-36 bg-white border border-slate-200 rounded-xl animate-pulse" />
                <div className="h-36 bg-white border border-slate-200 rounded-xl animate-pulse" />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.entries(groupedTenants).map(([tenantName, accounts]) => (
                  <div
                    key={tenantName}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="flex items-baseline justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/60">
                      <h3 className="font-semibold text-slate-900">{tenantName}</h3>
                      <span className="text-xs text-slate-500 font-mono">
                        {accounts[0]?.city}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {accounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDemoLogin(acc.email)}
                          className="w-full flex items-center justify-between gap-3 px-5 py-3 text-left hover:bg-teal-50/70 transition-colors disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {acc.fullName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {ROLE_LABELS[lang][acc.role]} · {acc.branchName}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right column: Sign In / Create Dealership Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.signInTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.signUpTab}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {error}
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-slate-900">{t.signInTitle}</h2>
                <p className="text-sm text-slate-500">
                  Enter your registered dealership email and password.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                  {t.email}
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="owner@dealership.pk"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  {t.password}
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Signing in...' : t.signInBtn}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-slate-900">{t.signUpTitle}</h2>
                <p className="text-sm text-slate-500">
                  Starts with a 14-day Starter trial, main branch, and Owner permissions.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="signup-dealership" className="block text-sm font-medium text-slate-700">
                    {t.dealershipName}
                  </label>
                  <input
                    id="signup-dealership"
                    type="text"
                    required
                    minLength={2}
                    value={dealershipName}
                    onChange={(e) => setDealershipName(e.target.value)}
                    placeholder="Karachi Auto Mart"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-city" className="block text-sm font-medium text-slate-700">
                    {t.city}
                  </label>
                  <select
                    id="signup-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {PAKISTAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="signup-name" className="block text-sm font-medium text-slate-700">
                    {t.fullName}
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Tariq Mahmood"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-phone" className="block text-sm font-medium text-slate-700">
                    {t.phone}
                  </label>
                  <input
                    id="signup-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0300-8887766"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-sm font-medium text-slate-700">
                  {t.email}
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="tariq@karachiauto.pk"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="block text-sm font-medium text-slate-700">
                  {t.password}
                </label>
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={8}
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <ul className="space-y-1.5 pt-1 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>Creates isolated tenant workspace &amp; main showroom branch</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>Seeds 7-stage Pakistani car sales pipeline automatically</span>
                </li>
              </ul>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
              >
                {submitting ? 'Creating Workspace...' : t.createAccountBtn}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
