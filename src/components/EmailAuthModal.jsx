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
        <div className="dialog-sheet-center w-full max-w-md bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] border border-[#DFDFDC] dark:border-[#242730] overflow-hidden">
          <div className="px-6 py-4 bg-[#F2F2EF] dark:bg-[#121419] border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {adminChallenge ? (
                <ShieldCheck className="w-4 h-4 text-[#1F4BFF] dark:text-[#5E86FF]" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Mail className="w-4 h-4 text-[#1F4BFF] dark:text-[#5E86FF]" strokeWidth={1.75} aria-hidden="true" />
              )}
              <h1 id="email-auth-heading" className="font-display text-lg font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2]">
                {adminChallenge
                  ? 'Verify admin login'
                  : userEmail
                  ? 'Your email'
                  : 'Sign in with email'}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setEmailModalOpen(false)}
              aria-label="Close email sign in"
              className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            {adminChallenge ? (
              <div className="space-y-4">
                <div className="p-3.5 bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/15 border border-[#1F4BFF]/35 text-xs leading-relaxed text-[#0B0C0E] dark:text-[#F5F5F2]">
                  <p className="font-bold">Admin email detected: {adminChallenge.email}</p>
                  <p className="mt-1 text-[#52565E] dark:text-[#C5CAD4]">{adminChallenge.message}</p>
                </div>

                <form onSubmit={handleVerifyCode} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="admin-otp-input"
                      className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-1.5"
                    >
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
                      className={`w-full px-3.5 py-3 border bg-[#FAFAFA] dark:bg-[#121419] text-center font-display text-2xl font-extrabold tracking-[0.28em] text-[#0B0C0E] dark:text-[#F5F5F2] tnum focus:outline-none ${
                        error
                          ? 'border-[#DC2626]'
                          : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#1F4BFF]'
                      }`}
                    />
                    {error && (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                        {error}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={verifyingCode}
                    className="btn-press w-full py-3 px-5 bg-[#1F4BFF] text-[#F5F5F2] text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#1438CC] disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {verifyingCode && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {verifyingCode ? 'Verifying code...' : 'Verify & open admin dashboard'}
                    </span>
                  </button>
                </form>

                <div className="pt-3 border-t border-[#DFDFDC] dark:border-[#242730] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => triggerAdminVerification(adminChallenge.email)}
                    className="inline-flex items-center gap-1 font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Resend verification email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => signInWithEmail(adminChallenge.email)}
                    className="font-medium text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] cursor-pointer"
                  >
                    Continue as shopper only
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm text-[#52565E] dark:text-[#9DA1AA] leading-relaxed">
                  No password needed. We use your email to send a quick design check before Friday's
                  batch run so you can confirm your stitch before production.
                </p>

                {userEmail && (
                  <div className="mt-4 p-3 bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border border-[#0D7A4F]/30 dark:border-[#10B981]/35 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Check className="w-4 h-4 text-[#0D7A4F] dark:text-[#34D399] shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                          Signed in as {userEmail}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={signOutEmail}
                        className="inline-flex items-center gap-1 text-[#52565E] dark:text-[#9DA1AA] hover:text-[#0B0C0E] dark:hover:text-[#F5F5F2] font-semibold shrink-0 cursor-pointer"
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
                      className="text-[11px] font-semibold text-[#1F4BFF] dark:text-[#5E86FF] hover:underline cursor-pointer"
                    >
                      Open saved designs profile
                    </button>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="auth-email-input"
                      className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-1.5"
                    >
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
                      className={`w-full px-3.5 py-2.5 border bg-[#FAFAFA] dark:bg-[#121419] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:outline-none ${
                        error
                          ? 'border-[#DC2626]'
                          : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2]'
                      }`}
                    />
                    {error && (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                        {error}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={checking}
                    className="btn-press w-full py-3 px-5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {checking && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {checking
                        ? 'Checking email...'
                        : userEmail
                        ? 'Update email'
                        : 'Continue with email'}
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
