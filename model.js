'use strict';

window.TripFlowModel = (() => {
  const planner = window.TripFlowPlanner;
  const prefix = 'tripflow-openrouter-';
  const cloudOrigin = 'https://openrouter.ai';
  const canAuthorize = location.protocol === 'https:' || (location.protocol === 'http:' && ['127.0.0.1','localhost'].includes(location.hostname));
  let worker;

  function read(key) {
    try { return sessionStorage.getItem(prefix + key); } catch { return null; }
  }

  function write(key, value) { sessionStorage.setItem(prefix + key, value); }
  function remove(key) { try { sessionStorage.removeItem(prefix + key); } catch { /* Optional store. */ } }
  const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  function source() {
    if (window.TripFlowModelEnabled) return 'server';
    if (read('key')) return 'cloud';
    if (read('local') === 'enabled' && navigator.gpu && canAuthorize) return 'browser';
    return 'rules';
  }

  async function authorize(draft) {
    if (!canAuthorize) throw Error('HTTPS required');
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const state = base64url(crypto.getRandomValues(new Uint8Array(20)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    write('pending', JSON.stringify({ verifier, state, draft, expires: Date.now() + 15 * 60_000 }));
    const callbackUrl = new URL(location.pathname, location.origin);
    const url = new URL('/auth', cloudOrigin);
    url.search = new URLSearchParams({ callback_url: callbackUrl.href, code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: 'S256', state, key_label: 'TripFlow', expiration: '1-hour', limit: '0.10' });
    location.assign(url.href);
  }

  async function completeAuth() {
    const url = new URL(location.href);
    const code = url.searchParams.get('code');
    if (!code || !canAuthorize) return false;
    const pending = read('pending');
    remove('pending');
    const state = url.searchParams.get('state');
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    url.hash = 'change-title';
    history.replaceState(null, '', url);
    const expected = pending ? JSON.parse(pending) : null;
    if (!expected || state !== expected.state || Date.now() > expected.expires) throw Error('Authorization expired');
    const response = await fetch(`${cloudOrigin}/api/v1/auth/keys`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ code, code_verifier: expected.verifier, code_challenge_method: 'S256' }),
    });
    if (!response.ok) throw Error('Authorization failed');
    const { key } = await response.json();
    if (typeof key !== 'string' || !key) throw Error('Authorization failed');
    write('key', key);
    return { draft: typeof expected.draft === 'string' ? expected.draft : '' };
  }

  function enableBrowser() {
    if (!navigator.gpu || !canAuthorize) throw Error('WebGPU unavailable');
    write('local', 'enabled');
    remove('key');
  }

  function disconnect() {
    remove('key');
    remove('local');
    worker?.terminate();
    worker = null;
  }

  function runBrowser(messages, progress, signal) {
    return new Promise((resolve, reject) => {
      if (!worker) worker = new Worker('./model-worker.mjs', { type: 'module' });
      function stop(error) {
        signal.removeEventListener('abort', cancel);
        if (error) {
          worker?.terminate();
          worker = null;
          reject(error);
        }
      }
      function cancel() { stop(new DOMException('Model request cancelled', 'AbortError')); }
      if (signal.aborted) { cancel(); return; }
      signal.addEventListener('abort', cancel, { once: true });
      worker.onerror = () => stop(Error('Could not load the in-browser model'));
      worker.onmessage = ({ data }) => {
        if (typeof data.progress === 'number') progress(Math.round(data.progress * 100));
        else if (data.error) stop(Error(data.error));
        else {
          stop();
          resolve(data.content);
        }
      };
      worker.postMessage({ messages });
    });
  }

  async function understand(text, { mode, progress, signal }) {
    if (mode === 'browser') return planner.parseModelResult(await runBrowser(planner.modelMessages(text, true), progress, signal));
    if (mode === 'server') {
      const response = await fetch('./api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }), signal });
      if (!response.ok) throw Error('Model request failed');
      return planner.validateIntent((await response.json()).intent);
    }
    const response = await fetch(`${cloudOrigin}/api/v1/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${read('key')}`, 'Content-Type': 'application/json' }, redirect: 'error', signal,
      body: JSON.stringify({ model: 'openrouter/free', messages: planner.modelMessages(text), max_tokens: 600,
        response_format: { type: 'json_object' } }),
    });
    if ([401,403].includes(response.status)) remove('key');
    if (!response.ok) throw Error('Model request failed');
    return planner.parseModelResult((await response.json()).choices[0]?.message.content);
  }

  return { source, completeAuth, authorize, enableBrowser, disconnect, understand, canAuthorize };
})();
