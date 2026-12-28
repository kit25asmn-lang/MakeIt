import { useState, useEffect, useRef } from 'react';
import { X, Mail, LogOut, Check, ShieldCheck, Loader2, RefreshCw } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  requestAdminEmailVerification,
  verifyAdminEmailCode,
} from '../services/embroideryApi';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function EmailAuthModal() {
  const {
    userEmail,
    emailModalOpen,
    setEmailModalOpen,
    setProfileOpen,
    signInWithEmail,
    signOutEmail,
    refreshAdminSession,
    showToast,
  } = useStore();

  const dialogRef = useRef(null);
  const [emailInput, setEmailInput] = useState(userEmail || '');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const [adminChallenge, setAdminChallenge] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);

  const inputRef = useRef(null);
  const otpInputRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (emailModalOpen) {
      setEmailInput(userEmail || '');
      setError('');
      setAdminChallenge(null);
      setOtpCode('');
      setChecking(false);
      setVerifyingCode(false);
      if (!dialog.open) dialog.showModal();
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [emailModalOpen, userEmail]);

  useEffect(() => {
    if (adminChallenge) {
      window.setTimeout(() => otpInputRef.current?.focus(), 40);
    }
  }, [adminChallenge]);

  const triggerAdminVerification = async (cleanedEmail) => {
    setChecking(true);
    setError('');
    try {
      const res = await requestAdminEmailVerification(cleanedEmail, 'storefront');
      if (res?.is_admin_email && res?.verification_required) {
        setAdminChallenge({
          email: cleanedEmail,
          delivery: res.delivery || 'smtp',
          message:
            res.message ||
            `We sent a 6-digit verification code and login link to ${cleanedEmail}.`,
        });
        setOtpCode('');
        return;
      }
      signInWithEmail(cleanedEmail);
    } catch (err) {
      if (err?.status === 429 || err?.status === 502) {
        setError(err.message || 'Could not send admin verification email.');
      } else {
        signInWithEmail(cleanedEmail);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleaned)) {
      setError('Enter a valid email address (e.g. you@example.com).');
      return;
    }
    await triggerAdminVerification(cleaned);
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    if (!adminChallenge) return;
    const digits = otpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Enter the 6-digit verification code from your email.');
      return;
    }
    setError('');
    setVerifyingCode(true);
    try {
      await verifyAdminEmailCode(adminChallenge.email, digits);
      signInWithEmail(adminChallenge.email, { silent: true });
      await refreshAdminSession();
      setEmailModalOpen(false);
      showToast('Admin email verified. Opening MakeIt Private Studio...');
      window.location.assign('/studio-admin');
    } catch (err) {
      setError(err.message || 'Invalid or expired verification code.');
    } finally {
      setVerifyingCode(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="email-auth-heading"
      onClose={() => setEmailModalOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef.current) setEmailModalOpen(false);
      }}
      className="makeit-dialog items-center justify-center p-4"
    >
      {emailModalOpen && (
        <div className="dialog-sheet-center w-full max-w-md bg-[#121215]/95 backdrop-blur-2xl text-[#FAFAFA] border border-white/[0.08] rounded-2xl overflow-hidden">
          <div className="px-6 h-14 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {adminChallenge ? (
                <ShieldCheck className="w-4 h-4 text-[#FAFAFA]" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Mail className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
              )}
              <h1 id="email-auth-heading" className="text-base font-semibold tracking-[-0.02em]">
                {adminChallenge
                  ? 'Verify Admin Login'
                  : userEmail
                  ? 'Your Email'
                  : 'Sign In'}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setEmailModalOpen(false)}
              aria-label="Close email sign in"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            {adminChallenge ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.1] text-xs leading-relaxed">
                  <p className="font-semibold text-[#FAFAFA]">
                    Admin email detected: {adminChallenge.email}
                  </p>
                  <p className="mt-1 text-[#A1A1AA]">{adminChallenge.message}</p>
                </div>

                <form onSubmit={handleVerifyCode} noValidate className="space-y-4">
                  <div>
                    <label htmlFor="admin-otp-input" className="studio-label block mb-1.5">
                      6-digit verification code
                    </label>
                    <input
                      ref={otpInputRef}
                      id="admin-otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (error) setError('');
                      }}
                      placeholder="000000"
                      className={`w-full px-3.5 py-3 rounded-xl border bg-[#18181B] text-center font-mono text-2xl font-bold tracking-[0.28em] text-[#FAFAFA] tnum focus:outline-none ${
                        error ? 'border-red-500' : 'border-white/[0.1] focus:border-white/40'
                      }`}
                    />
                    {error && (
                      <p role="alert" className="mt-1.5 text-xs text-red-400">
                        {error}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={verifyingCode}
                    className="studio-cta w-full h-11 px-5 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {verifyingCode && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {verifyingCode ? 'Verifying code...' : 'Verify & open admin'}
                    </span>
                  </button>
                </form>

                <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => triggerAdminVerification(adminChallenge.email)}
                    className="inline-flex items-center gap-1 font-medium text-[#FAFAFA] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Resend code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => signInWithEmail(adminChallenge.email)}
                    className="text-[#71717A] hover:text-[#FAFAFA] cursor-pointer"
                  >
                    Continue as shopper
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  No password needed. We use your email to sync saved 3D builds and confirm your stitch layout before Friday's batch run.
                </p>

                {userEmail && (
                  <div className="mt-4 p-3 rounded-xl bg-[#18181B] border border-white/[0.08] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span className="font-medium text-[#FAFAFA] truncate">
                          Signed in as {userEmail}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={signOutEmail}
                        className="inline-flex items-center gap-1 text-[#71717A] hover:text-[#FAFAFA] font-medium shrink-0 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailModalOpen(false);
                        setProfileOpen(true);
                      }}
                      className="text-[11px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] underline cursor-pointer"
                    >
                      Open saved designs profile
                    </button>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="auth-email-input" className="studio-label block mb-1.5">
                      Email address
                    </label>
                    <input
                      ref={inputRef}
                      id="auth-email-input"
                      type="email"
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="you@example.com"
                      aria-invalid={Boolean(error)}
                      className={`w-full h-10 px-3.5 rounded-xl border bg-[#18181B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none ${
                        error ? 'border-red-500' : 'border-white/[0.08] focus:border-white/30'
                      }`}
                    />
                    {error && (
                      <p role="alert" className="mt-1.5 text-xs text-red-400">
                        {error}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={checking}
                    className="studio-cta w-full h-11 px-5 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {checking && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {checking ? 'Checking email...' : userEmail ? 'Update email' : 'Continue with email'}
                    </span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
