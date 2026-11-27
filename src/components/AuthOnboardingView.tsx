import React, { useState } from 'react';
import { CheckCircle2, Shield } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthOnboardingView: React.FC = () => {
  const {
    isCloudConnected,
    sessionUser,
    signInWithEmail,
    registerRestaurant,
    requestPasswordReset,
    switchDemoRole,
    signOut,
  } = useTableTap();

  const [mode, setMode] = useState<AuthMode>('register');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState('owner@kashispice.demo');
  const [loginPassword, setLoginPassword] = useState('demo1234');

  // Register restaurant state
  const [ownerName, setOwnerName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [city, setCity] = useState('Varanasi');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    const res = await signInWithEmail(loginEmail, loginPassword);
    setSubmitting(false);
    setFeedback({ tone: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    const res = await registerRestaurant({
      ownerName,
      email: regEmail,
      password: regPassword,
      restaurantName,
      city,
      address,
      phone,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.message });
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    const res = await requestPasswordReset(resetEmail);
    setSubmitting(false);
    setFeedback({ tone: res.ok ? 'success' : 'error', text: res.message });
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Value Column */}
        <section className="lg:col-span-5 rounded-2xl bg-[#11382B] text-white p-7 sm:p-9 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-[#C5F277]">
              TABLETAP · Multi-Restaurant SaaS
            </p>
            <h1 className="mt-3 font-editorial text-3xl sm:text-4xl font-semibold leading-tight text-white">
              Every Table. One Smart Experience.
            </h1>
            <p className="mt-4 text-sm text-white/80 leading-relaxed">
              Launch a complete QR menu, live kitchen display, waiter console, and sales dashboard for your restaurant in under two minutes — built to run on free-tier infrastructure.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-white/90">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#C5F277] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Isolated workspace per restaurant with dedicated menus, tables, staff, and orders.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#C5F277] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Printable scannable QR codes automatically linked to every table number.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#C5F277] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Zero-cost Supabase PostgreSQL + Row Level Security migration ready out of the box.</span>
              </li>
            </ul>
          </div>

          {/* Demo Role Switcher when running locally */}
          <div className="mt-8 pt-6 border-t border-white/15">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#C5F277]">
              <Shield className="w-4 h-4" aria-hidden="true" />
              <span>
                {isCloudConnected
                  ? 'Supabase Cloud Authentication Active'
                  : 'Demo Mode Quick Role Access (Local Storage)'}
              </span>
            </div>
            <p className="mt-1 text-xs text-white/70">
              Current session: {sessionUser.fullName} ({sessionUser.role.replace('_', ' ')})
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchDemoRole('owner')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white text-left"
              >
                Restaurant Owner
              </button>
              <button
                type="button"
                onClick={() => switchDemoRole('kitchen')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white text-left"
              >
                Kitchen Chef
              </button>
              <button
                type="button"
                onClick={() => switchDemoRole('waiter')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white text-left"
              >
                Waiter Staff
              </button>
              <button
                type="button"
                onClick={() => switchDemoRole('super_admin')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#C5F277] hover:bg-[#B4E65E] text-xs font-bold text-[#11382B] text-left"
              >
                SaaS Super Admin
              </button>
            </div>
            {sessionUser.email && (
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-3 text-xs text-white/75 underline hover:text-white"
              >
                Sign out current session
              </button>
            )}
          </div>
        </section>

        {/* Right Interactive Auth & Onboarding Card */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E2DDD0] p-6 sm:p-8">
          <div role="tablist" aria-label="Authentication mode" className="inline-flex p-1 bg-[#EFECE3] rounded-xl">
            {(
              [
                { id: 'register', label: 'Register Restaurant' },
                { id: 'login', label: 'Sign In' },
                { id: 'forgot', label: 'Reset Password' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                onClick={() => {
                  setMode(tab.id);
                  setFeedback(null);
                }}
                className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === tab.id ? 'bg-white text-[#11382B] shadow-xs' : 'text-[#5E6862]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
                  Onboard Your Restaurant
                </h2>
                <p className="mt-1 text-sm text-[#5E6862]">
                  Creates a brand-new isolated restaurant tenant with 6 categories and 4 QR tables ready to edit.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-restaurant" className="block text-xs font-semibold text-[#1B1F1D]">
                    Restaurant Name *
                  </label>
                  <input
                    id="reg-restaurant"
                    type="text"
                    required
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    placeholder="e.g. Ganga View Rasoi"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-city" className="block text-xs font-semibold text-[#1B1F1D]">
                    City *
                  </label>
                  <input
                    id="reg-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Ghazipur or Varanasi"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-owner" className="block text-xs font-semibold text-[#1B1F1D]">
                    Owner Full Name *
                  </label>
                  <input
                    id="reg-owner"
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Amit Kumar"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#1B1F1D]">
                    Contact Phone
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-address" className="block text-xs font-semibold text-[#1B1F1D]">
                    Restaurant Address
                  </label>
                  <input
                    id="reg-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, Landmark"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-[#1B1F1D]">
                    Owner Email *
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="owner@yourrestaurant.in"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-[#1B1F1D]">
                    Password (min 6 chars) *
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create a secure password"
                    className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                  />
                </div>
              </div>

              {feedback && (
                <p
                  role="alert"
                  className={`text-xs font-medium ${
                    feedback.tone === 'error' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Creating Workspace...' : 'Create Restaurant Workspace (Free Tier)'}
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
                  Sign In to TABLETAP
                </h2>
                <p className="mt-1 text-sm text-[#5E6862]">
                  {isCloudConnected
                    ? 'Sign in with your Supabase restaurant credentials.'
                    : 'Demo accounts: owner@kashispice.demo, kitchen@kashispice.demo, waiter@kashispice.demo, or superadmin@tabletap.demo.'}
                </p>
              </div>

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#1B1F1D]">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#1B1F1D]">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              {feedback && (
                <p
                  role="alert"
                  className={`text-xs font-medium ${
                    feedback.tone === 'error' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="mt-6 space-y-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
                  Reset Your Password
                </h2>
                <p className="mt-1 text-sm text-[#5E6862]">
                  Enter the email address registered with your restaurant account to receive a reset link.
                </p>
              </div>

              <div>
                <label htmlFor="reset-email" className="block text-xs font-semibold text-[#1B1F1D]">
                  Account Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="owner@yourrestaurant.in"
                  className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              {feedback && (
                <p
                  role="alert"
                  className={`text-xs font-medium ${
                    feedback.tone === 'error' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Sending Reset Link...' : 'Send Password Reset Link'}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
};
