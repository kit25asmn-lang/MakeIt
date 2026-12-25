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
    signInWithEmail,
    signOutEmail,
    refreshAdminSession,
    showToast,
  } = useStore();

  const [emailInput, setEmailInput] = useState(userEmail || '');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  // Admin email verification challenge state
  const [adminChallenge, setAdminChallenge] = useState(null); // { email, message, delivery }
  const [otpCode, setOtpCode] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);

  const inputRef = useRef(null);
  const otpInputRef = useRef(null);

  useEffect(() => {
    if (emailModalOpen) {
      setEmailInput(userEmail || '');
      setError('');
      setAdminChallenge(null);
      setOtpCode('');
      setChecking(false);
      setVerifyingCode(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [emailModalOpen, userEmail]);

  useEffect(() => {
    if (adminChallenge) {
      window.setTimeout(() => otpInputRef.current?.focus(), 40);
    }
  }, [adminChallenge]);

  useEffect(() => {
    if (!emailModalOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setEmailModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [emailModalOpen, setEmailModalOpen]);

  if (!emailModalOpen) return null;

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
      // If rate-limited or SMTP delivery failed for admin email, show the exact backend error
      if (err?.status === 429 || err?.status === 502) {
        setError(err.message || 'Could not send admin verification email.');
      } else {
        // Storefront shopper sign-in remains usable even if backend is offline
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-auth-heading"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={() => setEmailModalOpen(false)}
        aria-hidden="true"
      />

      {/* Modal Card */}
      <div className="relative z-10 w-full max-w-md rounded-md bg-[#F7F7F5] dark:bg-[#111318] border border-[#D4D7D1] dark:border-[#282C36] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-white dark:bg-[#191C23] border-b border-[#D4D7D1] dark:border-[#282C36] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {adminChallenge ? (
              <ShieldCheck className="w-4 h-4 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
            ) : (
              <Mail className="w-4 h-4 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
            )}
            <h2 id="email-auth-heading" className="font-display text-lg font-extrabold text-black dark:text-[#F5F6F3]">
              {adminChallenge
                ? 'Verify admin login'
                : userEmail
                ? 'Your email'
                : 'Sign in with email'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEmailModalOpen(false)}
            aria-label="Close email sign in"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#242834] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {adminChallenge ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/15 border border-[#1F4BFF]/30 text-xs leading-relaxed text-black dark:text-[#F5F6F3]">
                <p className="font-bold">Admin email detected: {adminChallenge.email}</p>
                <p className="mt-1 text-[#4B4F56] dark:text-[#C5CAD4]">{adminChallenge.message}</p>
              </div>

              <form onSubmit={handleVerifyCode} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-otp-input"
                    className="block text-xs font-semibold text-black dark:text-[#F5F6F3] mb-1.5"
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
                    className={`w-full px-3.5 py-3 rounded border bg-white dark:bg-[#191C23] text-center font-display text-2xl font-extrabold tracking-[0.28em] text-black dark:text-[#F5F6F3] tnum focus:outline-none ${
                      error
                        ? 'border-[#DC2626]'
                        : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-[#1F4BFF]'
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
                  className="w-full py-3 px-5 rounded-full bg-[#1F4BFF] text-white text-sm font-semibold hover:bg-[#1438CC] disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {verifyingCode && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {verifyingCode ? 'Verifying code...' : 'Verify & open admin dashboard'}
                  </span>
                </button>
              </form>

              <div className="pt-3 border-t border-[#D4D7D1] dark:border-[#282C36] flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => triggerAdminVerification(adminChallenge.email)}
                  className="inline-flex items-center gap-1 font-semibold text-[#1F4BFF] dark:text-[#608CFF] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resend verification email</span>
                </button>
                <button
                  type="button"
                  onClick={() => signInWithEmail(adminChallenge.email)}
                  className="font-medium text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3] cursor-pointer"
                >
                  Continue as shopper only
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-[#4B4F56] dark:text-[#A0A6B2] leading-relaxed">
                No password needed. We use your email to send a quick design check before Friday's
                batch run so you can confirm you are sure about your stitch before we embroider it.
              </p>

              {userEmail && (
                <div className="mt-4 p-3 rounded bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border border-[#0D7A4F]/25 dark:border-[#10B981]/35 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Check className="w-4 h-4 text-[#0D7A4F] dark:text-[#10B981] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-black dark:text-[#F5F6F3] truncate">
                      Signed in as {userEmail}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={signOutEmail}
                    className="inline-flex items-center gap-1 text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3] font-semibold shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                <div>
                  <label htmlFor="auth-email-input" className="block text-xs font-semibold text-black dark:text-[#F5F6F3] mb-1.5">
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
                    className={`w-full px-3.5 py-2.5 rounded border bg-white dark:bg-[#191C23] text-sm text-black dark:text-[#F5F6F3] placeholder:text-[#4B4F56]/70 dark:placeholder:text-[#7D8492] focus:outline-none ${
                      error
                        ? 'border-[#DC2626]'
                        : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-black dark:focus:border-[#F5F6F3]'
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
                  className="w-full py-3 px-5 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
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
    </div>
  );
}
