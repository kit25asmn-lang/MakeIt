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

const RETRYABLE_HTTP_STATUS = new Set([502, 503, 504, 520, 521, 522, 524]);

function isTransientFetchError(err) {
  if (!err) return false;
  if (err.status && RETRYABLE_HTTP_STATUS.has(Number(err.status))) return true;
  if (err.name === 'AbortError' || err.name === 'TypeError') return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
}

/**
 * Wraps fetch with per-request timeout and automatic exponential backoff on transient
 * network blips or 502/503/504 gateway hiccups (common during cloud container cold starts).
 */
async function resilientFetch(url, options = {}, { retries = 2, timeoutMs = 45000 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller ? controller.signal : options.signal,
      });
      if (timer) window.clearTimeout(timer);
      if (RETRYABLE_HTTP_STATUS.has(res.status) && attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      if (timer) window.clearTimeout(timer);
      lastErr = err;
      if (attempt < retries && isTransientFetchError(err)) {
        await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      break;
    }
  }
  const friendly = new Error(
    'Could not reach the studio server right now (temporary connection drop). Wait a few seconds and try again.',
  );
  friendly.code = 'NETWORK_ERROR';
  friendly.cause = lastErr;
  throw friendly;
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
  const res = await resilientFetch('/api/health', {}, { retries: 2, timeoutMs: 12000 });
  return parseApiResponse(res);
}

export async function fetchThreadPalette() {
  const res = await resilientFetch('/api/threads', {}, { retries: 2, timeoutMs: 15000 });
  return parseApiResponse(res);
}

export async function fetchBackendPricing() {
  const res = await resilientFetch('/api/pricing', {}, { retries: 2, timeoutMs: 15000 });
  return parseApiResponse(res);
}

export async function estimateDynamicPrice(payload) {
  const res = await resilientFetch(
    '/api/pricing/estimate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { retries: 2, timeoutMs: 15000 },
  );
  return parseApiResponse(res);
}

export async function uploadArtworkFile(file, placement = 'left-chest', targetWidthMm = 85) {
  const form = new FormData();
  form.append('file', file);
  form.append('placement', placement);
  form.append('target_width_mm', String(targetWidthMm));
  const res = await resilientFetch(
    '/api/designs/upload',
    {
      method: 'POST',
      body: form,
    },
    { retries: 2, timeoutMs: 60000 },
  );
  return parseApiResponse(res);
}

export async function startBackgroundRemoval(designId, options = {}) {
  const res = await resilientFetch(
    `/api/designs/${encodeURIComponent(designId)}/remove-bg`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    },
    { retries: 2, timeoutMs: 30000 },
  );
  return parseApiResponse(res);
}

export async function editArtwork(designId, options = {}) {
  const res = await resilientFetch(
    `/api/designs/${encodeURIComponent(designId)}/edit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    },
    { retries: 2, timeoutMs: 35000 },
  );
  return parseApiResponse(res);
}

export async function startDigitization(designId, options = {}) {
  const res = await resilientFetch(
    `/api/designs/${encodeURIComponent(designId)}/digitize`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    },
    { retries: 2, timeoutMs: 30000 },
  );
  return parseApiResponse(res);
}

export async function fetchJob(jobId) {
  const res = await resilientFetch(`/api/jobs/${encodeURIComponent(jobId)}`, {}, { retries: 1, timeoutMs: 15000 });
  return parseApiResponse(res);
}

export async function pollJob(jobId, onUpdate, { intervalMs = 800, maxAttempts = 180 } = {}) {
  let consecutiveNetErrors = 0;
  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      const data = await fetchJob(jobId);
      consecutiveNetErrors = 0;
      const job = data.job;
      if (onUpdate) onUpdate(job);
      if (job.status === 'completed') return job;
      if (job.status === 'failed') {
        const err = new Error(job.error?.message || job.stage_message || 'Background job failed.');
        err.job = job;
        throw err;
      }
    } catch (err) {
      if (err.job) throw err;
      if (err.status === 404) {
        throw new Error('The studio job expired or the server restarted. Please tap Generate stitch preview again.');
      }
      consecutiveNetErrors += 1;
      if (consecutiveNetErrors > 8 || (!isTransientFetchError(err) && err.code !== 'NETWORK_ERROR')) {
        throw err;
      }
      if (onUpdate) {
        onUpdate({
          status: 'processing',
          stage_message: 'Reconnecting to studio server...',
        });
      }
      await new Promise((r) => window.setTimeout(r, Math.min(3500, 900 * consecutiveNetErrors)));
      continue;
    }
    await new Promise((r) => window.setTimeout(r, intervalMs));
  }
  throw new Error('Processing timed out. Please try again.');
}

export async function approveAiDesign(designId) {
  const res = await resilientFetch(
    `/api/designs/${encodeURIComponent(designId)}/approve`,
    {
      method: 'POST',
    },
    { retries: 2, timeoutMs: 20000 },
  );
  return parseApiResponse(res);
}

export async function submitBackendOrder(orderPayload) {
  const res = await resilientFetch(
    '/api/orders',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload),
    },
    { retries: 2, timeoutMs: 25000 },
  );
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

/* ================= Customer Profile & Saved Designs Sync ================= */

export async function fetchUserProfile(email) {
  const clean = String(email || '').trim().toLowerCase();
  const res = await resilientFetch(
    `/api/profile?email=${encodeURIComponent(clean)}`,
    {},
    { retries: 2, timeoutMs: 15000 },
  );
  return parseApiResponse(res);
}

export async function saveUserProfile(payload) {
  const res = await resilientFetch(
    '/api/profile',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { retries: 2, timeoutMs: 20000 },
  );
  return parseApiResponse(res);
}
