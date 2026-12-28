import { useState, useEffect, useMemo, useRef } from 'react';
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

  const dialogRef = useRef(null);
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

  useEffect(() => {
    if (cartOpen && step === 'confirmed' && cart.length > 0) {
      setStep('bag');
    }
  }, [cartOpen, step, cart.length]);

  // Sync native top-layer <dialog> modal drawer
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (cartOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [cartOpen]);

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
      if (hasAiDesign || err.status === 422 || err.status === 400 || err.status === 404) {
        setIsSubmitting(false);
        setSubmitError(
          err.message ||
            'Could not register your custom AI embroidery order with the studio server. Verify the backend is running and try again.',
        );
        return;
      }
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
    <dialog
      ref={dialogRef}
      aria-labelledby="drawer-heading"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="makeit-dialog justify-end"
    >
      {cartOpen && (
        <aside className="dialog-sheet-right w-full max-w-md bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] h-[100dvh] flex flex-col border-l border-[#DFDFDC] dark:border-[#242730]">
          {/* Header */}
          <div className="px-4 sm:px-6 h-16 sm:h-[68px] border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-3 bg-[#FAFAFA] dark:bg-[#0B0C0E] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {step === 'checkout' && (
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  aria-label="Back to bag"
                  className="w-11 h-11 sm:w-9 sm:h-9 -ml-1 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
              <h1
                id="drawer-heading"
                className="font-display text-lg font-extrabold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2] truncate"
              >
                {step === 'bag' && `Shopping bag (${itemCount})`}
                {step === 'checkout' && 'Checkout'}
                {step === 'confirmed' && 'Batch order reserved'}
              </h1>
            </div>

            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close bag drawer"
              className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-6">
            {/* STEP: BAG */}
            {step === 'bag' && (
              <>
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <p className="font-display text-xl font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                      Your bag is empty
                    </p>
                    <p className="mt-2 text-sm text-[#52565E] dark:text-[#9DA1AA] max-w-[30ch]">
                      Explore our football jerseys, hoodies, and tees or build a custom stitch for Batch {batch.batchNumber}.
                    </p>
                    <a
                      href="#ready-made"
                      onClick={handleClose}
                      className="btn-press mt-6 px-6 py-3 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2]"
                    >
                      Explore collections
                    </a>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#DFDFDC] dark:divide-[#242730] border-t border-b border-[#DFDFDC] dark:border-[#242730]">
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
                        <li key={item.cartKey} className="py-5 flex gap-4">
                          {/* Studio Thumbnail */}
                          <div
                            className="relative w-20 h-24 shrink-0 p-2 flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730]"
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
                                className={`text-[10px] font-semibold uppercase tracking-[0.06em] text-center ${
                                  item.isDarkFabric ? 'text-[#F5F5F2]/80' : 'text-[#0B0C0E]/75'
                                }`}
                              >
                                Plain blank
                              </span>
                            )}
                            {slots.length > 1 && (
                              <span className="absolute bottom-0 right-0 px-1.5 py-0.5 bg-[#0B0C0E] text-[#F5F5F2] text-[10px] font-bold tnum">
                                {slots.length}x
                              </span>
                            )}
                          </div>

                          {/* Item Details */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-display text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2] leading-snug truncate">
                                {item.garmentName}
                              </p>
                              <button
                                type="button"
                                onClick={() => removeItem(item.cartKey)}
                                aria-label={`Remove ${item.garmentName}`}
                                className="w-10 h-10 -mt-1.5 -mr-1.5 inline-flex items-center justify-center text-[#52565E] dark:text-[#9DA1AA] hover:text-[#DC2626] cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>

                            <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] mt-0.5">
                              {item.colorName} / Size {item.size}
                            </p>

                            <div className="mt-1.5 space-y-0.5">
                              {slots.length > 0 ? (
                                slots.map((s) => (
                                  <div key={s.placementId} className="text-xs text-[#0B0C0E] dark:text-[#F5F5F2] leading-snug">
                                    <span className="text-[#52565E] dark:text-[#9DA1AA]">{s.placementName}:</span>{' '}
                                    <span className="font-medium">{s.designName}</span>{' '}
                                    <span className="text-[#52565E] dark:text-[#8E95A3] tnum">({s.designId})</span>
                                    {s.aiDesignId && (
                                      <span className="flex items-center gap-1 text-[11px] text-[#0D7A4F] dark:text-[#34D399] font-medium tnum mt-0.5">
                                        <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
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
                                <p className="text-xs text-[#52565E] dark:text-[#9DA1AA]">
                                  Plain blank (no embroidery)
                                </p>
                              )}
                            </div>

                            <div className="mt-3.5 flex items-center justify-between gap-2">
                              <div className="inline-flex items-center border border-[#DFDFDC] dark:border-[#242730]">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(item.cartKey, -1)}
                                  aria-label={`Decrease quantity of ${item.garmentName}`}
                                  className="w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#F2F2EF] dark:hover:bg-[#181B22] cursor-pointer"
                                >
                                  <Minus className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                                <span className="px-3 text-xs font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(item.cartKey, 1)}
                                  aria-label={`Increase quantity of ${item.garmentName}`}
                                  className="w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center text-[#0B0C0E] dark:text-[#F5F5F2] hover:bg-[#F2F2EF] dark:hover:bg-[#181B22] cursor-pointer"
                                >
                                  <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </div>

                              <span className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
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
                <div className="p-3.5 bg-[#F2F2EF] dark:bg-[#121419] border border-[#DFDFDC] dark:border-[#242730] text-xs">
                  <p className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">
                    Batch {batch.batchNumber} weekend drop
                  </p>
                  <p className="text-[#52565E] dark:text-[#9DA1AA] mt-0.5 tnum">
                    Estimated delivery: {batch.deliveryWindow}
                  </p>
                </div>

                {/* Email for stitch confirmation */}
                <div className="p-3.5 bg-[#F2F2EF] dark:bg-[#121419] border border-[#1F4BFF]/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="checkout-email"
                      className="text-xs font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] inline-flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#1F4BFF] dark:text-[#5E86FF]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Email (no password needed)</span>
                    </label>
                    {userEmail && (
                      <span className="text-[11px] font-semibold text-[#0D7A4F] dark:text-[#34D399]">
                        Signed in
                      </span>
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
                    className={`w-full px-3 py-2.5 border bg-[#FAFAFA] dark:bg-[#0B0C0E] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:outline-none ${
                      errors.email
                        ? 'border-[#DC2626]'
                        : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2]'
                    }`}
                  />
                  <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] leading-snug">
                    We email you before Friday stitching to confirm your layout before production.
                  </p>
                  {errors.email && (
                    <p role="alert" className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-name"
                    className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-1.5"
                  >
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
                    className={`w-full px-3 py-2.5 border bg-[#FAFAFA] dark:bg-[#121419] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:outline-none ${
                      errors.fullName
                        ? 'border-[#DC2626]'
                        : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2]'
                    }`}
                  />
                  {errors.fullName && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                      {errors.fullName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-phone"
                    className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-1.5"
                  >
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
                    className={`w-full px-3 py-2.5 border bg-[#FAFAFA] dark:bg-[#121419] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] tnum focus:outline-none ${
                      errors.phone
                        ? 'border-[#DC2626]'
                        : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2]'
                    }`}
                  />
                  {errors.phone && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
                      {errors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-address"
                    className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-1.5"
                  >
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
                    className={`w-full px-3 py-2.5 border bg-[#FAFAFA] dark:bg-[#121419] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:outline-none resize-none ${
                      errors.address
                        ? 'border-[#DC2626]'
                        : 'border-[#DFDFDC] dark:border-[#242730] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2]'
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
                  <legend className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0B0C0E] dark:text-[#F5F5F2] mb-2">
                    Payment method
                  </legend>
                  <div className="space-y-2">
                    {PAYMENT_METHODS.map((pm) => {
                      const checked = form.paymentMethod === pm.id;
                      return (
                        <label
                          key={pm.id}
                          className={`flex items-start gap-3 p-3 border cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#1F4BFF] bg-[#F2F2EF] dark:bg-[#121419]'
                              : 'border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2]'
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
                            <span className="block text-sm font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">
                              {pm.name}
                            </span>
                            <span className="block text-xs text-[#52565E] dark:text-[#9DA1AA]">
                              {pm.detail}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 bg-[#FEF2F2] dark:bg-[#3B181B] border border-[#FECACA] dark:border-[#7F1D1D] text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                )}
              </form>
            )}

            {/* STEP: ORDER CONFIRMED */}
            {step === 'confirmed' && confirmedOrder && (
              <div className="space-y-5 py-2">
                <div className="p-4 bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border border-[#0D7A4F]/35 dark:border-[#10B981]/40 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#0D7A4F] dark:text-[#34D399] shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                      Order {confirmedOrder.orderNumber} reserved
                    </p>
                    <p className="text-xs text-[#52565E] dark:text-[#9DA1AA] mt-1">
                      We will email <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">{confirmedOrder.email}</span> to
                      confirm your embroidery layout before Friday stitching. Delivery: {confirmedOrder.deliveryWindow}.
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-[#F2F2EF] dark:bg-[#121419] border border-[#DFDFDC] dark:border-[#242730] space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52565E] dark:text-[#9DA1AA]">Email</span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">{confirmedOrder.email}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52565E] dark:text-[#9DA1AA]">Recipient</span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">{confirmedOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52565E] dark:text-[#9DA1AA]">Phone</span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">{confirmedOrder.phone}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52565E] dark:text-[#9DA1AA]">Address</span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] text-right">{confirmedOrder.address}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#52565E] dark:text-[#9DA1AA]">Payment</span>
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">{confirmedOrder.paymentName}</span>
                  </div>
                  <div className="pt-2 mt-2 border-t border-[#DFDFDC] dark:border-[#242730] flex justify-between gap-2 text-sm">
                    <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">Total</span>
                    <span className="font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                      {formatNPR(confirmedOrder.total)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#52565E] dark:text-[#9DA1AA]">
                    Items reserved
                  </p>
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
                        className="p-3 bg-[#F2F2EF] dark:bg-[#121419] border border-[#DFDFDC] dark:border-[#242730] text-xs flex justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2]">
                            {item.quantity}x {item.garmentName} ({item.colorName}, Size {item.size})
                          </p>
                          <p className="text-[#52565E] dark:text-[#9DA1AA] mt-0.5 tnum">
                            {slots
                              .map((s) =>
                                s.aiDesignId && s.stitchCount
                                  ? `${s.placementName}: ${s.designName} (${Number(s.stitchCount).toLocaleString()} stitches, ${s.widthMm}x${s.heightMm} mm)`
                                  : `${s.placementName}: ${s.designName}`,
                              )
                              .join(' / ')}
                          </p>
                        </div>
                        <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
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
            <div className="p-6 border-t border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] space-y-4 shrink-0">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#52565E] dark:text-[#9DA1AA]">
                  <span>Subtotal</span>
                  <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">{formatNPR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#52565E] dark:text-[#9DA1AA]">
                  <span>Weekend delivery</span>
                  <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                    {deliveryCost === 0 ? 'Free' : formatNPR(deliveryCost)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-[#0D7A4F] dark:text-[#34D399] pt-1">
                  <span>Estimated arrival</span>
                  <span className="font-semibold tnum">{batch.deliveryWindow}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="btn-press w-full py-3.5 px-6 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] cursor-pointer tnum"
              >
                Checkout ({formatNPR(grandTotal)})
              </button>
            </div>
          )}

          {step === 'checkout' && (
            <div className="p-6 border-t border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] shrink-0">
              <button
                type="submit"
                form="makeit-checkout-form"
                disabled={isSubmitting}
                className="btn-press w-full py-3.5 px-6 bg-[#1F4BFF] text-[#F5F5F2] font-semibold text-xs sm:text-sm uppercase tracking-[0.08em] hover:bg-[#1438CC] disabled:opacity-60 cursor-pointer tnum inline-flex items-center justify-center gap-2"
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
            <div className="p-6 border-t border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] space-y-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  setOrderTrackerOpen(true);
                }}
                className="btn-press w-full py-3 px-6 bg-[#1F4BFF] text-[#F5F5F2] font-semibold text-xs uppercase tracking-[0.08em] hover:bg-[#1438CC] cursor-pointer"
              >
                Track live stitch status
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="btn-press w-full py-3 px-6 border border-[#0B0C0E] dark:border-[#F5F5F2] text-[#0B0C0E] dark:text-[#F5F5F2] font-semibold text-xs uppercase tracking-[0.08em] hover:bg-[#FAFAFA] dark:hover:bg-[#181B22] cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </aside>
      )}
    </dialog>
  );
}
