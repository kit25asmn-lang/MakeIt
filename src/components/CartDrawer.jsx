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
        <aside className="dialog-sheet-right w-full max-w-md bg-[#121215]/94 backdrop-blur-2xl text-[#FAFAFA] h-[100dvh] flex flex-col border-l border-white/[0.08]">
          {/* Header */}
          <div className="px-5 sm:px-6 h-16 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {step === 'checkout' && (
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  aria-label="Back to bag"
                  className="w-9 h-9 rounded-full -ml-1 inline-flex items-center justify-center border border-white/[0.08] hover:border-white/25 text-[#FAFAFA] cursor-pointer shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
              <h1
                id="drawer-heading"
                className="text-base font-semibold tracking-[-0.02em] text-[#FAFAFA] truncate"
              >
                {step === 'bag' && `Bag (${itemCount})`}
                {step === 'checkout' && 'Checkout'}
                {step === 'confirmed' && 'Order Reserved'}
              </h1>
            </div>

            <button
              type="button"
              autoFocus
              onClick={handleClose}
              aria-label="Close bag drawer"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto studio-scroll px-5 sm:px-6 py-6">
            {step === 'bag' && (
              <>
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <p className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                      Your bag is empty
                    </p>
                    <p className="mt-2 text-xs text-[#71717A] max-w-[30ch] leading-relaxed">
                      Configure a custom garment in the 3D Studio or add a drop piece for Batch {batch.batchNumber}.
                    </p>
                    <a
                      href="#ready-made"
                      onClick={handleClose}
                      className="studio-cta mt-6 px-6 py-2.5 rounded-full text-xs font-semibold"
                    >
                      Explore drops
                    </a>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.08]">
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
                          <div
                            className="relative w-20 h-24 rounded-xl shrink-0 p-2 flex items-center justify-center border border-white/[0.08]"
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
                                className={`text-[10px] font-medium uppercase tracking-[0.06em] text-center ${
                                  item.isDarkFabric ? 'text-white/75' : 'text-black/75'
                                }`}
                              >
                                Blank
                              </span>
                            )}
                            {slots.length > 1 && (
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-[#09090B]/90 text-[#FAFAFA] font-mono text-[10px] font-semibold tnum">
                                {slots.length}x
                              </span>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-[#FAFAFA] leading-snug truncate">
                                {item.garmentName}
                              </p>
                              <button
                                type="button"
                                onClick={() => removeItem(item.cartKey)}
                                aria-label={`Remove ${item.garmentName}`}
                                className="w-8 h-8 -mt-1 -mr-1 rounded-full inline-flex items-center justify-center text-[#71717A] hover:text-red-400 hover:bg-white/[0.05] cursor-pointer shrink-0 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>

                            <p className="text-xs text-[#71717A] mt-0.5 font-mono">
                              {item.colorName} · Size {item.size}
                            </p>

                            <div className="mt-1.5 space-y-0.5">
                              {slots.length > 0 ? (
                                slots.map((s) => (
                                  <div key={s.placementId} className="text-[11px] text-[#A1A1AA] leading-snug">
                                    <span className="text-[#71717A]">{s.placementName}:</span>{' '}
                                    <span className="text-[#FAFAFA] font-medium">{s.designName}</span>{' '}
                                    <span className="font-mono text-[#71717A] tnum">({s.designId})</span>
                                    {s.aiDesignId && (
                                      <span className="flex items-center gap-1 text-[10.5px] text-emerald-400 font-medium tnum mt-0.5">
                                        <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                        <span>
                                          AI digitized
                                          {s.stitchCount ? `, ${Number(s.stitchCount).toLocaleString()} st` : ''}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <p className="text-[11px] text-[#71717A]">Plain blank</p>
                              )}
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2">
                              <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#18181B]">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(item.cartKey, -1)}
                                  aria-label={`Decrease quantity of ${item.garmentName}`}
                                  className="w-8 h-8 inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                                <span className="px-2.5 font-mono text-xs font-semibold text-[#FAFAFA] tnum">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(item.cartKey, 1)}
                                  aria-label={`Increase quantity of ${item.garmentName}`}
                                  className="w-8 h-8 inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </div>

                              <span className="font-mono text-xs font-semibold text-[#FAFAFA] tnum">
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

            {step === 'checkout' && (
              <form id="makeit-checkout-form" onSubmit={handlePlaceOrder} noValidate className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.08] text-xs">
                  <p className="font-semibold text-[#FAFAFA]">
                    Batch {batch.batchNumber} weekend drop
                  </p>
                  <p className="font-mono text-[11px] text-[#71717A] mt-0.5 tnum">
                    Estimated delivery: {batch.deliveryWindow}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#18181B] border border-white/[0.1] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="checkout-email"
                      className="studio-label inline-flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Email (no password needed)</span>
                    </label>
                    {userEmail && (
                      <span className="font-mono text-[10px] font-semibold text-emerald-400">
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
                    className={`w-full h-10 px-3 rounded-xl border bg-[#09090B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none ${
                      errors.email ? 'border-red-500' : 'border-white/[0.08] focus:border-white/30'
                    }`}
                  />
                  {errors.email && (
                    <p role="alert" className="text-xs text-red-400">
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-name" className="studio-label block mb-1.5">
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
                    className={`w-full h-10 px-3 rounded-xl border bg-[#18181B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none ${
                      errors.fullName ? 'border-red-500' : 'border-white/[0.08] focus:border-white/30'
                    }`}
                  />
                  {errors.fullName && (
                    <p role="alert" className="mt-1 text-xs text-red-400">
                      {errors.fullName}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="studio-label block mb-1.5">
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
                    className={`w-full h-10 px-3 rounded-xl border bg-[#18181B] font-mono text-xs text-[#FAFAFA] placeholder:text-[#71717A] tnum focus:outline-none ${
                      errors.phone ? 'border-red-500' : 'border-white/[0.08] focus:border-white/30'
                    }`}
                  />
                  {errors.phone && (
                    <p role="alert" className="mt-1 text-xs text-red-400">
                      {errors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="checkout-address" className="studio-label block mb-1.5">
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
                    className={`w-full p-3 rounded-xl border bg-[#18181B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none resize-none ${
                      errors.address ? 'border-red-500' : 'border-white/[0.08] focus:border-white/30'
                    }`}
                  />
                  {errors.address && (
                    <p role="alert" className="mt-1 text-xs text-red-400">
                      {errors.address}
                    </p>
                  )}
                </div>

                <fieldset>
                  <legend className="studio-label mb-2">Payment method</legend>
                  <div className="space-y-2">
                    {PAYMENT_METHODS.map((pm) => {
                      const checked = form.paymentMethod === pm.id;
                      return (
                        <label
                          key={pm.id}
                          className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? 'border-white bg-white/[0.08]'
                              : 'border-white/[0.08] bg-[#18181B] hover:border-white/20'
                          }`}
                        >
                          <input
                            type="radio"
                            name="paymentMethod"
                            value={pm.id}
                            checked={checked}
                            onChange={() => setForm((f) => ({ ...f, paymentMethod: pm.id }))}
                            className="mt-0.5 accent-white"
                          />
                          <span>
                            <span className="block text-xs font-semibold text-[#FAFAFA]">{pm.name}</span>
                            <span className="block text-[11px] text-[#71717A] mt-0.5">{pm.detail}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-950/50 border border-red-500/30 text-xs text-red-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                )}
              </form>
            )}

            {step === 'confirmed' && confirmedOrder && (
              <div className="space-y-5 py-2">
                <div className="p-4 rounded-xl bg-emerald-950/35 border border-emerald-500/30 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-[#FAFAFA] font-mono">
                      Order {confirmedOrder.orderNumber} reserved
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
                      We will email <span className="font-semibold text-[#FAFAFA]">{confirmedOrder.email}</span> to
                      confirm your embroidery layout before Friday stitching. Delivery: {confirmedOrder.deliveryWindow}.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#18181B] border border-white/[0.08] space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A]">Email</span>
                    <span className="font-medium text-[#FAFAFA]">{confirmedOrder.email}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A]">Recipient</span>
                    <span className="font-medium text-[#FAFAFA]">{confirmedOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A]">Phone</span>
                    <span className="font-mono font-medium text-[#FAFAFA] tnum">{confirmedOrder.phone}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A]">Address</span>
                    <span className="font-medium text-[#FAFAFA] text-right">{confirmedOrder.address}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#71717A]">Payment</span>
                    <span className="font-medium text-[#FAFAFA]">{confirmedOrder.paymentName}</span>
                  </div>
                  <div className="pt-2.5 mt-2 border-t border-white/[0.08] flex justify-between gap-2 text-sm">
                    <span className="font-semibold text-[#FAFAFA]">Total</span>
                    <span className="font-mono font-bold text-[#FAFAFA] tnum">
                      {formatNPR(confirmedOrder.total)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          {step === 'bag' && cart.length > 0 && (
            <div className="p-5 sm:p-6 border-t border-white/[0.08] bg-[#121215]/95 space-y-4 shrink-0">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold text-[#FAFAFA] tnum">{formatNPR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Weekend delivery</span>
                  <span className="font-mono font-semibold text-[#FAFAFA] tnum">
                    {deliveryCost === 0 ? 'Free' : formatNPR(deliveryCost)}
                  </span>
                </div>
                <div className="flex justify-between text-[#71717A] pt-1">
                  <span>Estimated arrival</span>
                  <span className="font-mono text-[#FAFAFA] tnum">{batch.deliveryWindow}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="studio-cta w-full h-11 px-6 rounded-xl font-semibold text-xs cursor-pointer font-mono tnum"
              >
                Checkout · {formatNPR(grandTotal)}
              </button>
            </div>
          )}

          {step === 'checkout' && (
            <div className="p-5 sm:p-6 border-t border-white/[0.08] bg-[#121215]/95 shrink-0">
              <button
                type="submit"
                form="makeit-checkout-form"
                disabled={isSubmitting}
                className="studio-cta w-full h-11 px-6 rounded-xl font-semibold text-xs disabled:opacity-60 cursor-pointer font-mono tnum inline-flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>
                  {isSubmitting
                    ? 'Saving batch order...'
                    : `Place batch order · ${formatNPR(grandTotal)}`}
                </span>
              </button>
            </div>
          )}

          {step === 'confirmed' && (
            <div className="p-5 sm:p-6 border-t border-white/[0.08] bg-[#121215]/95 space-y-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  setOrderTrackerOpen(true);
                }}
                className="studio-cta w-full h-11 px-6 rounded-xl font-semibold text-xs cursor-pointer"
              >
                Track live stitch status
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="w-full h-10 px-6 rounded-xl border border-white/[0.12] bg-[#18181B] text-[#FAFAFA] font-medium text-xs hover:border-white/25 cursor-pointer"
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
