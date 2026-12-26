/**
 * Typed-style API client for the MakeIt FastAPI Embroidery Backend (/api/*).
 * Admin API key is entered by the studio owner at runtime and stored only in
 * sessionStorage (never hardcoded into client bundles).
 */

const ADMIN_KEY_SESSION_STORAGE = 'makeit_admin_api_key_session';

export function getStoredAdminKey() {
  try {
    return window.sessionStorage.getItem(ADMIN_KEY_SESSION_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setStoredAdminKey(key) {
  try {
    const cleaned = String(key || '').trim();
    if (cleaned) {
      window.sessionStorage.setItem(ADMIN_KEY_SESSION_STORAGE, cleaned);
    } else {
      window.sessionStorage.removeItem(ADMIN_KEY_SESSION_STORAGE);
    }
  } catch {
    // ignore
  }
}

async function parseApiResponse(res) {
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const detail = payload?.detail;
    const msg =
      typeof detail === 'string'
        ? detail
        : detail?.message || payload?.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = detail?.code || 'API_ERROR';
    throw err;
  }
  return payload;
}

export async function checkBackendHealth() {
  const res = await fetch('/api/health');
  return parseApiResponse(res);
}

export async function fetchThreadPalette() {
  const res = await fetch('/api/threads');
  return parseApiResponse(res);
}

export async function fetchBackendPricing() {
  const res = await fetch('/api/pricing');
  return parseApiResponse(res);
}

export async function estimateDynamicPrice(payload) {
  const res = await fetch('/api/pricing/estimate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function uploadArtworkFile(file, placement = 'left-chest', targetWidthMm = 85) {
  const form = new FormData();
  form.append('file', file);
  form.append('placement', placement);
  form.append('target_width_mm', String(targetWidthMm));
  const res = await fetch('/api/designs/upload', {
    method: 'POST',
    body: form,
  });
  return parseApiResponse(res);
}

export async function startBackgroundRemoval(designId, options = {}) {
  const res = await fetch(`/api/designs/${encodeURIComponent(designId)}/remove-bg`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return parseApiResponse(res);
}

export async function editArtwork(designId, options = {}) {
  const res = await fetch(`/api/designs/${encodeURIComponent(designId)}/edit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return parseApiResponse(res);
}

export async function startDigitization(designId, options = {}) {
  const res = await fetch(`/api/designs/${encodeURIComponent(designId)}/digitize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return parseApiResponse(res);
}

export async function fetchJob(jobId) {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  return parseApiResponse(res);
}

export async function pollJob(jobId, onUpdate, { intervalMs = 650, maxAttempts = 160 } = {}) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const data = await fetchJob(jobId);
    const job = data.job;
    if (onUpdate) onUpdate(job);
    if (job.status === 'completed') return job;
    if (job.status === 'failed') {
      const err = new Error(job.error?.message || job.stage_message || 'Background job failed.');
      err.job = job;
      throw err;
    }
    await new Promise((r) => window.setTimeout(r, intervalMs));
  }
  throw new Error('Processing timed out. Please try again.');
}

export async function approveAiDesign(designId) {
  const res = await fetch(`/api/designs/${encodeURIComponent(designId)}/approve`, {
    method: 'POST',
  });
  return parseApiResponse(res);
}

export async function submitBackendOrder(orderPayload) {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(orderPayload),
  });
  return parseApiResponse(res);
}

/* ================= Admin-Protected Endpoints (HttpOnly Signed Cookie) ================= */

function adminHeaders(adminKey, extra = {}) {
  const headers = { ...extra };
  if (adminKey && String(adminKey).trim()) {
    headers['X-Admin-Key'] = String(adminKey).trim();
  }
  return headers;
}

export async function loginAdmin(username, password) {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return parseApiResponse(res);
}

export async function checkAdminSession() {
  const res = await fetch('/api/admin/me', {
    credentials: 'include',
  });
  return parseApiResponse(res);
}

export async function logoutAdmin() {
  const res = await fetch('/api/admin/logout', {
    method: 'POST',
    credentials: 'include',
  });
  return parseApiResponse(res);
}

export async function verifyAdminKey(adminKey) {
  const res = await fetch('/api/admin/verify', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey),
  });
  return parseApiResponse(res);
}

export async function fetchAdminOrders(adminKey = '') {
  const res = await fetch('/api/admin/orders', {
    credentials: 'include',
    headers: adminHeaders(adminKey),
  });
  return parseApiResponse(res);
}

export async function updateAdminOrderStatus(adminKey = '', orderId, status) {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    credentials: 'include',
    headers: adminHeaders(adminKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return parseApiResponse(res);
}

export async function updateAdminPricing(adminKey = '', rules) {
  const res = await fetch('/api/admin/pricing', {
    method: 'PUT',
    credentials: 'include',
    headers: adminHeaders(adminKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(rules),
  });
  return parseApiResponse(res);
}

export async function downloadAdminAsset(adminKey = '', designId, kind, fallbackFilename) {
  const res = await fetch(
    `/api/admin/designs/${encodeURIComponent(designId)}/download/${encodeURIComponent(kind)}`,
    {
      credentials: 'include',
      headers: adminHeaders(adminKey),
    },
  );
  if (!res.ok) {
    await parseApiResponse(res);
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename || `${designId}_${kind}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ================= Admin Storefront Catalog Upload & Delete ================= */

export async function fetchBackendCatalog() {
  const res = await fetch('/api/catalog/designs');
  return parseApiResponse(res);
}

export async function uploadAdminCatalogDesign(adminKey = '', payload) {
  const form = new FormData();
  form.append('name', String(payload.name || '').trim());
  form.append('category', String(payload.category || 'Street'));
  form.append('stitch_count', String(Number(payload.stitchCount) || 12500));
  form.append('tags', String(payload.tags || ''));
  form.append('remove_bg', payload.removeBg ? 'true' : 'false');
  if (payload.file) {
    form.append('file', payload.file);
  }
  if (payload.assetUrl) {
    form.append('asset_url', String(payload.assetUrl).trim());
  }
  const res = await fetch('/api/admin/catalog/designs', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey),
    body: form,
  });
  return parseApiResponse(res);
}

export async function updateAdminCatalogDesign(adminKey = '', designId, payload) {
  const form = new FormData();
  form.append('name', String(payload.name || '').trim());
  form.append('category', String(payload.category || 'Street'));
  form.append('stitch_count', String(Number(payload.stitchCount) || 12500));
  form.append('tags', String(payload.tags || ''));
  form.append('remove_bg', payload.removeBg ? 'true' : 'false');
  if (payload.file) {
    form.append('file', payload.file);
  }
  if (payload.assetUrl) {
    form.append('asset_url', String(payload.assetUrl).trim());
  }
  const res = await fetch(`/api/admin/catalog/designs/${encodeURIComponent(designId)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: adminHeaders(adminKey),
    body: form,
  });
  return parseApiResponse(res);
}

export async function deleteAdminCatalogDesign(adminKey = '', designId) {
  const res = await fetch(`/api/admin/catalog/designs/${encodeURIComponent(designId)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: adminHeaders(adminKey),
  });
  return parseApiResponse(res);
}

export async function restoreAdminCatalogDesigns(adminKey = '', designId = null) {
  const res = await fetch('/api/admin/catalog/restore', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ design_id: designId }),
  });
  return parseApiResponse(res);
}

export async function uploadAdminCatalogPhotoAndDigitize(adminKey = '', payload) {
  const form = new FormData();
  form.append('name', String(payload.name || '').trim());
  form.append('category', String(payload.category || 'Street'));
  form.append('tags', String(payload.tags || ''));
  form.append('target_width_mm', String(Number(payload.targetWidthMm) || 90));
  form.append('max_colors', String(Number(payload.maxColors) || 6));
  form.append('remove_bg', payload.removeBg !== false ? 'true' : 'false');
  if (payload.designIdOverride) {
    form.append('design_id_override', String(payload.designIdOverride).trim());
  }
  if (payload.file) {
    form.append('file', payload.file);
  }
  const res = await fetch('/api/admin/catalog/designs/from-photo', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey),
    body: form,
  });
  return parseApiResponse(res);
}

export async function downloadAdminCatalogMachineFile(adminKey = '', designId, fmt, fallbackFilename) {
  const res = await fetch(
    `/api/admin/catalog/designs/${encodeURIComponent(designId)}/download/${encodeURIComponent(fmt)}`,
    {
      credentials: 'include',
      headers: adminHeaders(adminKey),
    },
  );
  if (!res.ok) {
    await parseApiResponse(res);
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename || `${designId}.${fmt}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ================= Admin Email OTP & Magic Link Verification ================= */

export async function requestAdminEmailVerification(email, source = 'storefront') {
  const res = await fetch('/api/admin/email-auth/request', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: String(email || '').trim(), source }),
  });
  return parseApiResponse(res);
}

export async function verifyAdminEmailCode(email, code) {
  const res = await fetch('/api/admin/email-auth/verify', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: String(email || '').trim(),
      code: String(code || '').trim(),
    }),
  });
  return parseApiResponse(res);
}

export async function verifyAdminEmailToken(token) {
  const res = await fetch('/api/admin/email-auth/verify-token', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: String(token || '').trim() }),
  });
  return parseApiResponse(res);
}

/* ================= Customer Live Order Status Tracking ================= */

export async function trackCustomerOrders({ email = '', orderNumber = '', orderNumbers = [] } = {}) {
  const params = new URLSearchParams();
  if (email && String(email).trim()) params.set('email', String(email).trim());
  if (orderNumber && String(orderNumber).trim()) {
    params.set('order_number', String(orderNumber).trim());
  }
  const cleanList = Array.isArray(orderNumbers)
    ? orderNumbers.map((n) => String(n || '').trim()).filter(Boolean)
    : [];
  if (cleanList.length > 0) {
    params.set('order_numbers', cleanList.slice(0, 15).join(','));
  }
  const res = await fetch(`/api/orders/track?${params.toString()}`);
  return parseApiResponse(res);
}

/* ================= Storefront Pre-Made / Ready-Made Clothes CRUD ================= */

export async function fetchBackendPremade() {
  const res = await fetch('/api/premade/products');
  return parseApiResponse(res);
}

export async function createAdminPremadeProduct(adminKey = '', payload) {
  const form = new FormData();
  form.append('name', String(payload.name || '').trim());
  form.append('garment_id', String(payload.garmentId || 'hoodie'));
  form.append('color_id', String(payload.colorId || 'black'));
  form.append('default_view', String(payload.defaultView || 'front'));
  form.append('tag', String(payload.tag || '').trim());
  form.append('subtitle', String(payload.subtitle || '').trim());
  form.append('left_chest_design_id', String(payload.slotDesigns?.['left-chest'] || ''));
  form.append('center_chest_design_id', String(payload.slotDesigns?.['center-chest'] || ''));
  form.append('back_print_design_id', String(payload.slotDesigns?.['back-print'] || ''));
  if (payload.priceOverrideNpr !== '' && payload.priceOverrideNpr != null) {
    form.append('price_override_npr', String(payload.priceOverrideNpr));
  }
  if (payload.photoUrl) {
    form.append('photo_url', String(payload.photoUrl).trim());
  }
  if (payload.file) {
    form.append('file', payload.file);
  }
  const res = await fetch('/api/admin/premade/products', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey),
    body: form,
  });
  return parseApiResponse(res);
}

export async function updateAdminPremadeProduct(adminKey = '', productId, payload) {
  const form = new FormData();
  form.append('name', String(payload.name || '').trim());
  form.append('garment_id', String(payload.garmentId || 'hoodie'));
  form.append('color_id', String(payload.colorId || 'black'));
  form.append('default_view', String(payload.defaultView || 'front'));
  form.append('tag', String(payload.tag || '').trim());
  form.append('subtitle', String(payload.subtitle || '').trim());
  form.append('left_chest_design_id', String(payload.slotDesigns?.['left-chest'] || ''));
  form.append('center_chest_design_id', String(payload.slotDesigns?.['center-chest'] || ''));
  form.append('back_print_design_id', String(payload.slotDesigns?.['back-print'] || ''));
  if (payload.priceOverrideNpr !== '' && payload.priceOverrideNpr != null) {
    form.append('price_override_npr', String(payload.priceOverrideNpr));
  }
  if (payload.photoUrl) {
    form.append('photo_url', String(payload.photoUrl).trim());
  }
  if (payload.clearPhoto) {
    form.append('clear_photo', 'true');
  }
  if (payload.file) {
    form.append('file', payload.file);
  }
  const res = await fetch(`/api/admin/premade/products/${encodeURIComponent(productId)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: adminHeaders(adminKey),
    body: form,
  });
  return parseApiResponse(res);
}

export async function deleteAdminPremadeProduct(adminKey = '', productId) {
  const res = await fetch(`/api/admin/premade/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: adminHeaders(adminKey),
  });
  return parseApiResponse(res);
}

export async function restoreAdminPremadeProducts(adminKey = '', productId = null) {
  const res = await fetch('/api/admin/premade/restore', {
    method: 'POST',
    credentials: 'include',
    headers: adminHeaders(adminKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ product_id: productId }),
  });
  return parseApiResponse(res);
}
