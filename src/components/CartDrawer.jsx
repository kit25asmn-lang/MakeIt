import { useState, useEffect, useMemo } from 'react';
import {
  X,
  Minus,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  Mail,
  Loader2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { PAYMENT_METHODS, formatNPR } from '../data/garments';
import { getBatchStatus } from '../utils/batchSchedule';
import { submitBackendOrder } from '../services/embroideryApi';
import { EmbroideryArtwork } from './EmbroideryArtwork';

export function CartDrawer() {
  const {
    cart,
    itemCount,
    subtotal,
    cartOpen,
    setCartOpen,
    updateQuantity,
    removeItem,
    clearCart,
    resolveDesign,
    storeSettings,
    userEmail,
    signInWithEmail,
    recordOrder,
    setOrderTrackerOpen,
    refreshTrackedOrders,
  } = useStore();

  const [step, setStep] = useState('bag'); // 'bag' | 'checkout' | 'confirmed'
  const [form, setForm] = useState({
    email: userEmail || '',
    fullName: '',
    phone: '',
    address: '',
    paymentMethod: 'esewa',
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  // Sync email input whenever user signs in or updates email via navbar modal
  useEffect(() => {
    if (userEmail) {
      setForm((f) => ({ ...f, email: userEmail }));
    }
  }, [userEmail]);

  const batch = useMemo(() => getBatchStatus(), []);
  const deliveryFee = Number(storeSettings.deliveryFee ?? 150);
  const freeThreshold = Number(storeSettings.freeDeliveryThreshold ?? 2500);
  const deliveryCost = subtotal === 0 || subtotal >= freeThreshold ? 0 : deliveryFee;
  const grandTotal = subtotal + deliveryCost;

  // Reset step cleanly when reopening after a completed order
  useEffect(() => {
    if (cartOpen && step === 'confirmed' && cart.length > 0) {
      setStep('bag');
    }
  }, [cartOpen, step, cart.length]);

  // Close drawer on Escape key & lock body scroll when open
  useEffect(() => {
    if (!cartOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setCartOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cartOpen, setCartOpen]);

  if (!cartOpen) return null;

  const validateCheckout = () => {
    const nextErrors = {};
    const cleanEmail = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      nextErrors.email = 'Enter your email so we can confirm your stitch before Friday production.';
    }
    if (!form.fullName.trim() || form.fullName.trim().length < 2) {
      nextErrors.fullName = 'Enter your full name for delivery.';
    }
    const cleanPhone = form.phone.replace(/[\s-]/g, '');
    if (!/^(97|98)\d{8}$/.test(cleanPhone)) {
      nextErrors.phone = 'Enter a 10-digit Nepal mobile number starting with 97 or 98.';
    }
    if (!form.address.trim() || form.address.trim().length < 8) {
      nextErrors.address = 'Enter your street, area, and city (e.g. Jhamsikhel, Lalitpur).';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateCheckout()) return;

    const cleanEmail = form.email.trim().toLowerCase();
    // Sign the shopper in automatically with their email (no password needed)
    if (cleanEmail !== userEmail) {
      signInWithEmail(cleanEmail, { silent: true });
    }

    const paymentObj = PAYMENT_METHODS.find((m) => m.id === form.paymentMethod) || PAYMENT_METHODS[0];
    const randomCode = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `MI-B${batch.batchNumber}-${randomCode}`;
    const itemsSnapshot = [...cart];
    const hasAiDesign = itemsSnapshot.some((item) =>
      (item.embroiderySlots || []).some((s) => Boolean(s.aiDesignId)),
    );

    setIsSubmitting(true);
    let backendOrderId = null;
    try {
      const apiRes = await submitBackendOrder({
        order_number: orderNumber,
        customer_email: cleanEmail,
        customer_name: form.fullName.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        payment_method: paymentObj.name,
        delivery_window: batch.deliveryWindow,
        subtotal_npr: subtotal,
        delivery_fee_npr: deliveryCost,
        total_npr: grandTotal,
        items: itemsSnapshot,
        notes: '',
      });
      backendOrderId = apiRes?.order?.id || null;
    } catch (err) {
      // Never allow invalid/unapproved AI designs or offline AI orders to bypass server validation
      if (hasAiDesign || err.status === 422 || err.status === 400 || err.status === 404) {
        setIsSubmitting(false);
        setSubmitError(
          err.message ||
            'Could not register your custom AI embroidery order with the studio server. Verify the backend is running and try again.',
        );
        return;
      }
      // Preset-only orders can still complete locally if the FastAPI backend is offline
    } finally {
      setIsSubmitting(false);
    }

    const orderData = {
      orderNumber,
      backendOrderId,
      items: itemsSnapshot,
      total: grandTotal,
      deliveryWindow: batch.deliveryWindow,
      email: cleanEmail,
      customerName: form.fullName.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      paymentName: paymentObj.name,
    };

    recordOrder(orderData);
    setConfirmedOrder(orderData);
    clearCart();
    setStep('confirmed');
    refreshTrackedOrders({ email: cleanEmail, silent: true });
  };

  const handleClose = () => {
    setCartOpen(false);
    if (step === 'confirmed') {
      setStep('bag');
      setConfirmedOrder(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-heading"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-full max-w-md bg-[#F7F7F5] dark:bg-[#0F1116] h-full flex flex-col border-l border-[#D4D7D1] dark:border-[#282C36] shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D4D7D1] dark:border-[#282C36] flex items-center justify-between gap-3 bg-white dark:bg-[#161920]">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => setStep('bag')}
                aria-label="Back to bag"
                className="p-1.5 -ml-1.5 rounded hover:bg-[#EAECE8] dark:hover:bg-[#232732] text-black dark:text-[#F5F6F3] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 id="drawer-heading" className="font-display text-lg font-extrabold text-black dark:text-[#F5F6F3]">
              {step === 'bag' && `Your bag (${itemCount})`}
              {step === 'checkout' && 'Checkout details'}
              {step === 'confirmed' && 'Batch order reserved'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close bag drawer"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#232732] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {/* STEP: BAG */}
          {step === 'bag' && (
            <>
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <p className="font-display text-xl font-bold text-black dark:text-[#F5F6F3]">
                    Your bag is empty
                  </p>
                  <p className="mt-2 text-sm text-[#4B4F56] dark:text-[#A0A6B2] max-w-[30ch]">
                    Pick a blank garment, choose your embroidery stitch, and add your custom piece to Batch {batch.batchNumber}.
                  </p>
                  <a
                    href="#customize"
                    onClick={handleClose}
                    className="mt-6 px-6 py-3 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors"
                  >
                    Start customizing
                  </a>
                </div>
              ) : (
                <ul className="space-y-4">
                  {cart.map((item) => {
                    const slots = Array.isArray(item.embroiderySlots)
                      ? item.embroiderySlots
                      : item.designId
                      ? [
                          {
                            placementId: item.placementId,
                            placementName: item.placementName,
                            designId: item.designId,
                            designName: item.designName,
                          },
                        ]
                      : [];
                    const primaryDesignObj = slots[0] ? resolveDesign(slots[0].designId) : null;
                    return (
                      <li
                        key={item.cartKey}
                        className="p-3.5 rounded-md bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] flex gap-3.5"
                      >
                        {/* Stitch Preview Swatch */}
                        <div
                          className="relative w-20 h-20 rounded shrink-0 p-2.5 flex items-center justify-center border border-black/10 dark:border-white/15"
                          style={{ backgroundColor: item.colorHex }}
                        >
                          {primaryDesignObj ? (
                            <EmbroideryArtwork
                              design={primaryDesignObj}
                              onLightFabric={!item.isDarkFabric}
                              withRelief={false}
                            />
                          ) : (
                            <span
                              className={`text-[10px] font-semibold text-center ${
                                item.isDarkFabric ? 'text-white/75' : 'text-black/70'
                              }`}
                            >
                              Plain blank
                            </span>
                          )}
                          {slots.length > 1 && (
                            <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-[#1F4BFF] text-white text-[10px] font-bold tnum">
                              {slots.length}x
                            </span>
                          )}
                        </div>

                        {/* Item Details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-black dark:text-[#F5F6F3] leading-snug truncate">
                              {item.garmentName} ({item.size})
                            </p>
                            <button
                              type="button"
                              onClick={() => removeItem(item.cartKey)}
                              aria-label={`Remove ${item.garmentName}`}
                              className="text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3] p-0.5 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] mt-0.5">
                            {item.colorName}
                          </p>
                          <div className="mt-1 space-y-0.5">
                            {slots.length > 0 ? (
                              slots.map((s) => (
                                <div key={s.placementId} className="text-xs text-black dark:text-[#F5F6F3] leading-snug">
                                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">{s.placementName}:</span>{' '}
                                  <span className="font-medium">{s.designName}</span>{' '}
                                  <span className="text-[#4B4F56] dark:text-[#8E95A3] tnum">({s.designId})</span>
                                  {s.aiDesignId && (
                                    <span className="flex items-center gap-1 text-[11px] text-[#0D7A4F] dark:text-[#10B981] font-medium tnum mt-0.5">
                                      <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>
                                        AI digitized
                                        {s.stitchCount ? `, ${Number(s.stitchCount).toLocaleString()} stitches` : ''}
                                        {s.widthMm && s.heightMm ? `, ${s.widthMm}x${s.heightMm} mm` : ''}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              ))
                            ) : (
                              <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">Plain blank (no embroidery)</p>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            {/* Qty Stepper */}
                            <div className="inline-flex items-center rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-[#F7F7F5] dark:bg-[#111318]">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.cartKey, -1)}
                                aria-label={`Decrease quantity of ${item.designName}`}
                                className="w-7 h-7 inline-flex items-center justify-center text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#232732] cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-2.5 text-xs font-bold text-black dark:text-[#F5F6F3] tnum">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.cartKey, 1)}
                                aria-label={`Increase quantity of ${item.designName}`}
                                className="w-7 h-7 inline-flex items-center justify-center text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#232732] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <span className="text-sm font-bold text-black dark:text-[#F5F6F3] tnum">
                              {formatNPR(item.unitPrice * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {/* STEP: CHECKOUT FORM */}
          {step === 'checkout' && (
            <form id="makeit-checkout-form" onSubmit={handlePlaceOrder} noValidate className="space-y-4">
              <div className="p-3.5 rounded bg-[#EAECE8] dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] text-xs">
                <p className="font-semibold text-black dark:text-[#F5F6F3]">
                  Batch {batch.batchNumber} weekend drop
                </p>
                <p className="text-[#4B4F56] dark:text-[#A0A6B2] mt-0.5 tnum">
                  Estimated delivery: {batch.deliveryWindow}
                </p>
              </div>

              {/* Passwordless Email Login / Pre-Stitch Confirmation Email */}
              <div className="p-3.5 rounded bg-white dark:bg-[#161920] border border-[#1F4BFF]/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="checkout-email" className="text-xs font-semibold text-black dark:text-[#F5F6F3] inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
                    <span>Email (no password needed)</span>
                  </label>
                  {userEmail && (
                    <span className="text-[11px] font-semibold text-[#0D7A4F] dark:text-[#10B981]">Signed in</span>
                  )}
                </div>
                <input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, email: e.target.value }));
                    if (errors.email) setErrors((err) => ({ ...err, email: undefined }));
                  }}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                  className={`w-full px-3 py-2 rounded border bg-[#F7F7F5] dark:bg-[#0F1116] text-sm text-black dark:text-[#F5F6F3] focus:bg-white dark:focus:bg-[#191C23] focus:outline-none ${
                    errors.email
                      ? 'border-[#DC2626]'
                      : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-black dark:focus:border-[#F5F6F3]'
                  }`}
                />
                <p className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2] leading-snug">
                  We will email you before Friday stitching to make sure you are 100% happy with
                  your custom design.
                </p>
                {errors.email && (
                  <p role="alert" className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                    {errors.email}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="checkout-name" className="block text-xs font-semibold text-black dark:text-[#F5F6F3] mb-1.5">
                  Full name
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  autoComplete="name"
                  value={form.fullName}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, fullName: e.target.value }));
                    if (errors.fullName) setErrors((err) => ({ ...err, fullName: undefined }));
                  }}
                  placeholder="Aarav Shrestha"
                  aria-invalid={Boolean(errors.fullName)}
                  className={`w-full px-3 py-2.5 rounded border bg-white dark:bg-[#161920] text-sm text-black dark:text-[#F5F6F3] focus:outline-none ${
                    errors.fullName
                      ? 'border-[#DC2626]'
                      : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-black dark:focus:border-[#F5F6F3]'
                  }`}
                />
                {errors.fullName && (
                  <p role="alert" className="mt-1 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                    {errors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-semibold text-black dark:text-[#F5F6F3] mb-1.5">
                  Phone number (Nepal)
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, phone: e.target.value }));
                    if (errors.phone) setErrors((err) => ({ ...err, phone: undefined }));
                  }}
                  placeholder="9841234567"
                  aria-invalid={Boolean(errors.phone)}
                  className={`w-full px-3 py-2.5 rounded border bg-white dark:bg-[#161920] text-sm text-black dark:text-[#F5F6F3] tnum focus:outline-none ${
                    errors.phone
                      ? 'border-[#DC2626]'
                      : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-black dark:focus:border-[#F5F6F3]'
                  }`}
                />
                {errors.phone && (
                  <p role="alert" className="mt-1 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                    {errors.phone}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="checkout-address" className="block text-xs font-semibold text-black dark:text-[#F5F6F3] mb-1.5">
                  Delivery address
                </label>
                <textarea
                  id="checkout-address"
                  rows={3}
                  value={form.address}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, address: e.target.value }));
                    if (errors.address) setErrors((err) => ({ ...err, address: undefined }));
                  }}
                  placeholder="Jhamsikhel, Lalitpur (near Big Mart)"
                  aria-invalid={Boolean(errors.address)}
                  className={`w-full px-3 py-2.5 rounded border bg-white dark:bg-[#161920] text-sm text-black dark:text-[#F5F6F3] focus:outline-none resize-none ${
                    errors.address
                      ? 'border-[#DC2626]'
                      : 'border-[#D4D7D1] dark:border-[#2D323E] focus:border-black dark:focus:border-[#F5F6F3]'
                  }`}
                />
                {errors.address && (
                  <p role="alert" className="mt-1 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                    {errors.address}
                  </p>
                )}
              </div>

              {/* Payment Method */}
              <fieldset>
                <legend className="text-xs font-semibold text-black dark:text-[#F5F6F3] mb-2">
                  Payment method
                </legend>
                <div className="space-y-2">
                  {PAYMENT_METHODS.map((pm) => {
                    const checked = form.paymentMethod === pm.id;
                    return (
                      <label
                        key={pm.id}
                        className={`flex items-start gap-3 p-3 rounded border cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#1F4BFF] bg-white dark:bg-[#161920]'
                            : 'border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#161920] hover:border-black dark:hover:border-[#F5F6F3]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={pm.id}
                          checked={checked}
                          onChange={() => setForm((f) => ({ ...f, paymentMethod: pm.id }))}
                          className="mt-0.5 accent-[#1F4BFF]"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-black dark:text-[#F5F6F3]">{pm.name}</span>
                          <span className="block text-xs text-[#4B4F56] dark:text-[#A0A6B2]">{pm.detail}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              {submitError && (
                <div
                  role="alert"
                  className="p-3 rounded bg-[#FEF2F2] dark:bg-[#3B181B] border border-[#FECACA] dark:border-[#7F1D1D] text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}
            </form>
          )}

          {/* STEP: ORDER CONFIRMED */}
          {step === 'confirmed' && confirmedOrder && (
            <div className="space-y-5 py-2">
              <div className="p-4 rounded-md bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border border-[#0D7A4F]/30 dark:border-[#10B981]/40 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#0D7A4F] dark:text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-black dark:text-[#F5F6F3]">
                    Order {confirmedOrder.orderNumber} queued for confirmation
                  </p>
                  <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2] mt-1">
                    We will email <span className="font-semibold text-black dark:text-[#F5F6F3]">{confirmedOrder.email}</span> to
                    confirm your embroidery layout before Friday stitching. Delivery: {confirmedOrder.deliveryWindow}.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-md bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Email</span>
                  <span className="font-semibold text-black dark:text-[#F5F6F3]">{confirmedOrder.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Recipient</span>
                  <span className="font-semibold text-black dark:text-[#F5F6F3]">{confirmedOrder.customerName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Phone</span>
                  <span className="font-semibold text-black dark:text-[#F5F6F3] tnum">{confirmedOrder.phone}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Address</span>
                  <span className="font-semibold text-black dark:text-[#F5F6F3] text-right">{confirmedOrder.address}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4B4F56] dark:text-[#A0A6B2]">Payment</span>
                  <span className="font-semibold text-black dark:text-[#F5F6F3]">{confirmedOrder.paymentName}</span>
                </div>
                <div className="pt-2 mt-2 border-t border-[#EAECE8] dark:border-[#262A34] flex justify-between gap-2 text-sm">
                  <span className="font-semibold text-black dark:text-[#F5F6F3]">Total</span>
                  <span className="font-extrabold text-black dark:text-[#F5F6F3] tnum">
                    {formatNPR(confirmedOrder.total)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-black dark:text-[#F5F6F3]">Custom items</p>
                {confirmedOrder.items.map((item) => {
                  const slots =
                    Array.isArray(item.embroiderySlots) && item.embroiderySlots.length > 0
                      ? item.embroiderySlots
                      : [
                          {
                            placementId: item.placementId,
                            placementName: item.placementName,
                            designId: item.designId,
                            designName: item.designName,
                          },
                        ];
                  return (
                    <div
                      key={item.cartKey}
                      className="p-3 rounded bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] text-xs flex justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-black dark:text-[#F5F6F3]">
                          {item.quantity}x {item.garmentName} ({item.colorName}, Size {item.size})
                        </p>
                        <p className="text-[#4B4F56] dark:text-[#A0A6B2] mt-0.5 tnum">
                          {slots
                            .map((s) =>
                              s.aiDesignId && s.stitchCount
                                ? `${s.placementName}: ${s.designName} (${Number(s.stitchCount).toLocaleString()} stitches, ${s.widthMm}x${s.heightMm} mm)`
                                : `${s.placementName}: ${s.designName}`,
                            )
                            .join(' / ')}
                        </p>
                      </div>
                      <span className="font-semibold text-black dark:text-[#F5F6F3] tnum shrink-0">
                        {formatNPR(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {step === 'bag' && cart.length > 0 && (
          <div className="p-5 border-t border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#161920] space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#4B4F56] dark:text-[#A0A6B2]">
                <span>Subtotal</span>
                <span className="font-semibold text-black dark:text-[#F5F6F3] tnum">{formatNPR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#4B4F56] dark:text-[#A0A6B2]">
                <span>Weekend delivery</span>
                <span className="font-semibold text-black dark:text-[#F5F6F3] tnum">
                  {deliveryCost === 0 ? 'Free' : formatNPR(deliveryCost)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-[#0D7A4F] dark:text-[#10B981] pt-1">
                <span>Estimated arrival</span>
                <span className="font-semibold tnum">{batch.deliveryWindow}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStep('checkout')}
              className="w-full py-3.5 px-6 rounded-full bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] font-semibold text-sm sm:text-base hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white transition-colors cursor-pointer tnum"
            >
              Checkout ({formatNPR(grandTotal)})
            </button>
          </div>
        )}

        {step === 'checkout' && (
          <div className="p-5 border-t border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#161920]">
            <button
              type="submit"
              form="makeit-checkout-form"
              disabled={isSubmitting}
              className="w-full py-3.5 px-6 rounded-full bg-[#1F4BFF] text-white font-semibold text-sm sm:text-base hover:bg-[#1438CC] disabled:opacity-60 transition-colors cursor-pointer tnum inline-flex items-center justify-center gap-2"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>
                {isSubmitting
                  ? 'Saving batch order...'
                  : `Place batch order (${formatNPR(grandTotal)})`}
              </span>
            </button>
          </div>
        )}

        {step === 'confirmed' && (
          <div className="p-5 border-t border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#161920] space-y-2">
            <button
              type="button"
              onClick={() => {
                handleClose();
                setOrderTrackerOpen(true);
              }}
              className="w-full py-3 px-6 rounded-full bg-[#1F4BFF] text-white font-semibold text-sm hover:bg-[#1438CC] transition-colors cursor-pointer"
            >
              Track live stitch status
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-2.5 px-6 rounded-full border border-[#D4D7D1] dark:border-[#2D323E] text-black dark:text-[#F5F6F3] font-semibold text-sm hover:border-black dark:hover:border-[#F5F6F3] transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
