import React, { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import type { UserAccount } from '../../types/domain';

const LAKVERSE_LOGO_URL = '/assets/aistudio/Screenshot_2026-12-17_172040_56a81a2b.png';
import {
  fetchAuthStatus,
  loginWithCredentials,
  loginWithGoogle,
  setupFirstRunSuperAdmin,
  type AuthStatusResponse,
} from '../../services/authClient';
import {
  ensureSuperAdminFirebaseAccount,
  signInFirebaseEmailPassword,
  signInWithGooglePopup,
} from '../../services/firebaseClient';

export function LoginScreen({
  signedOutNotice,
  onAuthenticated,
}: {
  signedOutNotice?: boolean;
  onAuthenticated: (user: UserAccount, meta: { firebaseUid?: string; isFirstRun?: boolean }) => void;
}) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [mode, setMode] = useState<'login' | 'setup'>('login');

  const [email, setEmail] = useState('admin@lakverse.ai');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (!active) return;
        setAuthStatus(res);
        setEmail(res.superAdminEmail || 'admin@lakverse.ai');
        setMode(res.superAdminConfigured ? 'login' : 'setup');
      })
      .catch(() => {
        if (!active) return;
        setMode('login');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFirstRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const serverRes = await setupFirstRunSuperAdmin(trimmedEmail, password);
      if (!serverRes.ok || !serverRes.user) {
        setError(serverRes.error || 'Unable to complete Super Admin setup.');
        return;
      }

      // Also sync the Super Admin credential in Firebase Auth (non-blocking if provider not yet enabled)
      const fbRes = await ensureSuperAdminFirebaseAccount(trimmedEmail, password);
      onAuthenticated(serverRes.user, { firebaseUid: fbRes.uid, isFirstRun: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete Super Admin setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Attempt Firebase Auth sign-in first so live RTDB/Firestore security rules receive request.auth
      const fbRes = await signInFirebaseEmailPassword(trimmedEmail, password);

      // 2. Verify credentials on server & obtain in-memory signed Bearer token
      const serverRes = await loginWithCredentials({
        email: trimmedEmail,
        password,
        firebaseIdToken: fbRes.idToken,
      });

      if (!serverRes.ok || !serverRes.user) {
        setError(serverRes.error || 'Invalid email or password.');
        return;
      }

      onAuthenticated(serverRes.user, { firebaseUid: fbRes.uid });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const fbRes = await signInWithGooglePopup();
      if (!fbRes.ok || !fbRes.idToken) {
        setError(fbRes.error || 'Google Sign-In was cancelled or failed.');
        return;
      }
      const serverRes = await loginWithGoogle(fbRes.idToken);
      if (!serverRes.ok || !serverRes.user) {
        setError(serverRes.error || 'Unable to complete Google Sign-In.');
        return;
      }
      onAuthenticated(serverRes.user, { firebaseUid: fbRes.uid });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F9FB] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] bg-white border border-[#E7EDF1] rounded-lg shadow-[0_1px_3px_rgba(17,24,39,0.05)] overflow-hidden">
        {/* Top Brand Band */}
        <div className="px-7 pt-7 pb-5 border-b border-[#E7EDF1] bg-white text-center space-y-3">
          <div className="flex justify-center">
            <img src={LAKVERSE_LOGO_URL} alt="LakVerse AI" className="h-11 w-auto object-contain" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#151B2B] tracking-[-0.015em]">
              {mode === 'setup' ? 'Configure Super Admin Access' : 'Sign in to Lakverse.ai'}
            </h1>
            <p className="text-xs text-[#788391] mt-1">
              {mode === 'setup'
                ? 'Set the initial password for your Platform Super Admin account to unlock the dashboard.'
                : 'Enter your Super Admin or provisioned institutional credentials.'}
            </p>
          </div>
        </div>

        <div className="p-7 space-y-5">
          {signedOutNotice && !error && (
            <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-xs text-[#4B5565] text-center">
              You have been signed out safely. Sign in again to continue.
            </div>
          )}

          {statusLoading ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-[#788391]">
              <Loader2 className="w-5 h-5 animate-spin text-[#20AFBC]" />
              <span>Checking authentication status...</span>
            </div>
          ) : (
            <>
              {!authStatus?.superAdminConfigured && (
                <div className="flex rounded-md border border-[#E7EDF1] bg-[#F6F9FB] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('setup');
                      setEmail(authStatus?.superAdminEmail || 'admin@lakverse.ai');
                      setError(null);
                    }}
                    className={`flex-1 py-1.5 font-semibold rounded transition-colors ${
                      mode === 'setup'
                        ? 'bg-white text-[#151B2B] shadow-xs'
                        : 'text-[#788391] hover:text-[#151B2B]'
                    }`}
                  >
                    Super Admin Setup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`flex-1 py-1.5 font-semibold rounded transition-colors ${
                      mode === 'login'
                        ? 'bg-white text-[#151B2B] shadow-xs'
                        : 'text-[#788391] hover:text-[#151B2B]'
                    }`}
                  >
                    Institution Sign In
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {mode === 'setup' ? (
                <form onSubmit={handleFirstRunSetup} className="space-y-4">
                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-xs font-semibold text-[#151B2B] mb-1.5"
                    >
                      Super Admin Email
                    </label>
                    <input
                      id="setup-email"
                      type="email"
                      value={email}
                      readOnly
                      className="w-full h-10 px-3 text-xs font-mono bg-[#F6F9FB] text-[#4B5565] border border-[#E7EDF1] rounded-md focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-password"
                      className="block text-xs font-semibold text-[#151B2B] mb-1.5"
                    >
                      Set Super Admin Password
                    </label>
                    <div className="relative">
                      <input
                        id="setup-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        autoComplete="new-password"
                        required
                        className="w-full h-10 pl-3 pr-10 text-xs border border-[#E7EDF1] rounded-md text-[#172033] focus:border-[#20AFBC] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788391] hover:text-[#151B2B]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-confirm-password"
                      className="block text-xs font-semibold text-[#151B2B] mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="setup-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      required
                      className="w-full h-10 px-3 text-xs border border-[#E7EDF1] rounded-md text-[#172033] focus:border-[#20AFBC] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Securing Super Admin...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Save Password & Open Dashboard</span>
                      </>
                    )}
                  </button>

                  <p className="text-[11px] text-[#788391] leading-relaxed">
                    This one-time setup hashes your password on the server and syncs with Firebase
                    Authentication. For permanent production credentials, you can also configure{' '}
                    <span className="font-mono text-[#151B2B]">SUPER_ADMIN_PASSWORD</span> in
                    Settings → Secrets.
                  </p>
                </form>
              ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[#151B2B] mb-1.5"
                    >
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@lakverse.ai"
                      autoComplete="username"
                      required
                      className="w-full h-10 px-3 text-xs border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[#151B2B] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        required
                        className="w-full h-10 pl-3 pr-10 text-xs border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788391] hover:text-[#151B2B]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Sign in to Lakverse.ai</span>
                      </>
                    )}
                  </button>

                  <div className="relative py-2">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-[#E7EDF1]" />
                    </div>
                    <div className="relative flex justify-center text-[11px] uppercase">
                      <span className="bg-white px-2 text-[#788391]">or</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={submitting}
                    className="w-full h-10 text-xs font-semibold text-[#151B2B] bg-white hover:bg-[#F6F9FB] border border-[#E7EDF1] disabled:opacity-55 rounded-md transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Continue with Google (50 Free Pages)</span>
                  </button>

                  <div className="pt-2 border-t border-[#E7EDF1] flex items-center justify-between text-[11px] text-[#788391]">
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#20AFBC]" />
                      <span>Institutional &amp; Super Admin Portal</span>
                    </span>
                    <span className="font-mono text-[#4B5565]">Firebase Auth + Server RBAC</span>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
