/**
 * ============================================================================
 * SIRESO TURBO REST API CLIENT (gas-pro-api + gas-scale-turbo)
 * ============================================================================
 * - Menggunakan fetch() POST dengan Content-Type: text/plain;charset=utf-8 (Anti-CORS GAS)
 * - In-flight request deduplication & _writeEpoch
 * - SWR (Stale-While-Revalidate) cache di localStorage untuk render instan (<5 ms)
 * ============================================================================
 */
window.SiresoAPI = (function () {
  const TOKEN_KEY = 'sireso_hmac_token_v2';
  const USER_KEY = 'sireso_user_meta_v2';
  const URL_OVERRIDE_KEY = 'sireso_gas_url_override';
  const SWR_PREFIX = 'sireso_swr_v2_';

  const _inflight = {};
  let _writeEpoch = 0;

  function getGasUrl() {
    const override = localStorage.getItem(URL_OVERRIDE_KEY);
    if (override && override.startsWith('https://script.google.com/')) return override;
    return (window.SIRESO_CONFIG && window.SIRESO_CONFIG.GAS_URL) || '';
  }

  function setGasUrlOverride(url) {
    localStorage.setItem(URL_OVERRIDE_KEY, String(url || '').trim());
  }

  function isConfigured() {
    const u = getGasUrl();
    return Boolean(u && u.startsWith('https://script.google.com/') && !u.includes('GANTI_DENGAN_DEPLOYMENT_ID'));
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setSession(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    clearSwrCache();
  }

  function getUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; }
  }

  function getSwr(tahun, rentang) {
    try {
      const raw = localStorage.getItem(SWR_PREFIX + tahun + '_' + rentang);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setSwr(tahun, rentang, data) {
    try {
      localStorage.setItem(SWR_PREFIX + tahun + '_' + rentang, JSON.stringify({ ts: Date.now(), data }));
    } catch (e) {}
  }

  function clearSwrCache() {
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith(SWR_PREFIX)) localStorage.removeItem(k);
    });
  }

  async function callRaw(action, data, isRead) {
    const url = getGasUrl();
    if (!url || url.includes('GANTI_DENGAN_DEPLOYMENT_ID')) {
      throw new Error('GAS_URL belum dikonfigurasi pada js/config.js.');
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB anti-CORS preflight GAS
      body: JSON.stringify({
        action: action,
        token: getToken(),
        data: data || {}
      })
    });

    if (!res.ok) {
      throw new Error('HTTP Error ' + res.status + ' dari server GAS.');
    }

    const json = await res.json();
    if (json && !json.success && json.data && json.data.code === 'UNAUTHORIZED') {
      clearSession();
      window.dispatchEvent(new CustomEvent('sireso:unauthorized', { detail: json.message }));
    }
    return json;
  }

  /**
   * Panggil endpoint dengan deduplikasi request kembar (gas-scale-turbo).
   */
  async function call(action, data, opts) {
    opts = opts || {};
    const isRead = /^(boot|auth\.config|migrasi\.scan)/i.test(action);
    if (!isRead) {
      _writeEpoch++;
      clearSwrCache();
      return callRaw(action, data, false);
    }

    const key = _writeEpoch + '|' + action + '|' + JSON.stringify(data || {});
    if (_inflight[key] && !opts.force) {
      return _inflight[key];
    }

    const p = callRaw(action, data, true);
    _inflight[key] = p;
    p.then(() => delete _inflight[key], () => delete _inflight[key]);
    return p;
  }

  async function getAuthConfig() {
    const url = getGasUrl();
    if (!isConfigured()) return null;
    try {
      const res = await fetch(url + '?action=authConfig');
      const json = await res.json();
      return json && json.success ? json.data : null;
    } catch (e) {
      return null;
    }
  }

  return {
    getGasUrl,
    setGasUrlOverride,
    isConfigured,
    getToken,
    setSession,
    clearSession,
    getUser,
    getSwr,
    setSwr,
    clearSwrCache,
    call,
    getAuthConfig
  };
})();
