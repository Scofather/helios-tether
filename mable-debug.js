/* Mable 本地开发面板。只在本地执行；CLI/MCP 打包时移除带标记的 script。 */
(() => {
  const hostName = location.hostname.toLowerCase();
  const parts = hostName.split('.').map(Number);
  const ipv4 = parts.length === 4 && parts.every((n, i) => /^\d+$/.test(hostName.split('.')[i]) && n >= 0 && n <= 255);
  const local = location.protocol === 'file:' || (/^https?:$/.test(location.protocol) && (
    hostName === 'localhost' || hostName === '[::1]' || hostName === '::1' ||
    (ipv4 && (parts[0] === 127 || parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)))));
  if (!local || window.__mableLocalDebugInstalled) return;
  window.__mableLocalDebugInstalled = true;

  // 本地替身（楷诚 12-17 实测 P0-4）：window.Mable / MableI18n / MableBoot 只在上传到 Mable 后由平台注入，
  // 本地打开时游戏一调用就 ReferenceError。这里按 get_platform_rules 教的接口形状给一份内存 + localStorage 的轻量替身。
  // 只在第一次被访问时才创建：页面里已有平台运行时（mable preview 会注入 script#mable-game / #mable-i18n）就让位，
  // 绝不覆盖真对象；上传时本脚本整段被剥除，线上不受影响。
  const own = (name, value) => Object.defineProperty(window, name, { value, writable: true, configurable: true, enumerable: true });
  const lazy = (name, realId, make) => {
    if (Object.prototype.hasOwnProperty.call(window, name)) return;
    Object.defineProperty(window, name, {
      configurable: true,
      get() {
        const value = document.querySelector(`script#${realId}`) ? undefined : make();
        own(name, value);
        return value;
      },
      set(value) { own(name, value); },
    });
  };
  const note = (...args) => { try { console.info('[Mable local stand-in]', ...args); } catch (_) { /* 无 console */ } };
  const makeMable = () => {
    const post = message => { try { (parent !== window ? parent : window).postMessage(message, '*'); } catch (_) { /* 宿主不可达 */ } };
    const send = (type, fields) => { post(Object.assign({}, fields, { source: 'mable-playable', type })); note(type, fields || {}); };
    const host = {
      send, on() {}, ask() {}, supports: () => false, entry: () => '',
      // 本地没有 Continue 卡片，onContinue 的回调不会被调用（与真运行时没收到宿主上下文时一致）。
      onContinue() {}, whenContext: () => Promise.resolve(false),
      request: (type, fields, answer, ms) => new Promise(resolve => { send(type, fields); setTimeout(() => resolve(null), Number(ms) || 0); }),
    };
    const keys = new Set();
    const register = o => {
      let phase = 'empty', reason = null, revision = 0, summary = null, baseline = null, blocked = false, timer = 0;
      const status = () => ({ phase, reason, revision, summary, resumeKind: o && o.resumeKind });
      const notify = (next, why = null) => { phase = next; reason = why; try { o.onStatus?.(status()); } catch (_) { /* 游戏 UI 出错不影响存档 */ } };
      if (o?.resumeKind === 'none') return { commit: () => false, status, dispose: () => { phase = 'disposed'; } };
      if (!o || typeof o.key !== 'string' || !o.key || !Number.isSafeInteger(o.schemaVersion) || o.schemaVersion < 1
        || !['run', 'checkpoint', 'replay'].includes(o.resumeKind)
        || ['capture', 'restore', 'validate', 'summarize'].some(k => typeof o[k] !== 'function')) throw new Error('invalid_registration');
      if (keys.has(o.key)) throw new Error('already_registered');
      keys.add(o.key);
      const state = value => { const s = JSON.parse(JSON.stringify(value)); if (o.validate(s) !== true) throw new Error('invalid_state'); return s; };
      const load = () => {
        try {
          const raw = localStorage.getItem(o.key);
          if (raw !== null) {
            const e = JSON.parse(raw), wrapped = e?.format === 'mable-progress:1';
            const from = wrapped ? e.schemaVersion : 0;
            if (from > o.schemaVersion) throw new Error('newer_schema');
            const s = state(from === o.schemaVersion ? e.state : o.migrate?.(wrapped ? e.state : e, from));
            o.restore(JSON.parse(JSON.stringify(s)));
            revision = wrapped && Number.isSafeInteger(e.revision) ? e.revision : 0;
            summary = o.summarize(JSON.parse(JSON.stringify(s)));
            notify('restored');
          }
          baseline = JSON.stringify(state(o.capture()));
          return true;
        } catch (err) {
          // 与真运行时一样：register 写在顶层声明之前时 restore 会撞 TDZ，挪到下一轮再试。
          if (err instanceof ReferenceError) return false;
          blocked = true; notify('blocked', 'restore_failed'); note('restore failed', o.key, String(err?.message || err));
          return true;
        }
      };
      const commit = () => {
        if (blocked || phase === 'disposed') return false;
        try {
          const s = state(o.capture()), captured = JSON.stringify(s);
          if (captured === baseline) return false;
          const next = o.summarize(JSON.parse(captured));
          localStorage.setItem(o.key, JSON.stringify({ format: 'mable-progress:1', schemaVersion: o.schemaVersion,
            resumeKind: o.resumeKind, revision: revision + 1, state: s, summary: next }));
          revision++; baseline = captured; summary = next;
          notify('submitted');
          return true;
        } catch (err) {
          notify('error', 'write_failed'); note('save failed', o.key, String(err?.message || err));
          return false;
        }
      };
      const start = () => { if (!blocked) timer = setInterval(commit, o.intervalMs ?? 5000); };
      if (load()) start(); else setTimeout(() => { if (!load()) { blocked = true; notify('blocked', 'restore_failed'); } start(); }, 0);
      return { commit, status, dispose: () => { clearInterval(timer); keys.delete(o.key); notify('disposed'); } };
    };
    let open = true;
    const leaderboard = {
      show(element, score) {
        if (element && 'textContent' in element) element.textContent = `Leaderboard appears here on Mable (local preview, score ${score ?? '-'})`;
      },
      get declared() {
        try { return JSON.parse(document.getElementById('mable-leaderboard').textContent); } catch (_) { return null; }
      },
    };
    const round = {
      start() { open = true; },
      end(result) {
        if (!open) return false;
        open = false;
        send('round_end', result && Number.isFinite(result.score) ? { score: result.score } : {});
        if (result && result.leaderboard) leaderboard.show(result.leaderboard, result.score);
        return true;
      },
      onReviewEnd() {},
    };
    return { host, persistence: { register }, round, leaderboard };
  };
  let i18n = null;
  const makeI18n = () => {
    if (i18n) return i18n;
    let data = {};
    try { data = JSON.parse(document.getElementById('mable-strings').textContent) || {}; } catch (_) { /* 没有词条表 */ }
    const table = data.strings || {}, source = typeof data.source === 'string' ? data.source : 'en';
    const avail = Object.keys(table).filter(l => table[l]);
    if (!avail.includes(source)) avail.unshift(source);
    const pick = tag => { const p = String(tag || '').toLowerCase().split(/[-_]/)[0], l = p === 'pt' ? 'pt-BR' : p; return avail.includes(l) ? l : null; };
    let hash = null;
    try { hash = new URLSearchParams(location.hash.slice(1)).get('mable-lang'); } catch (_) { /* 无 hash */ }
    let cur = pick(hash) || [...(navigator.languages || [navigator.language])].map(pick).find(Boolean) || source;
    let listeners = [];
    const number = (n, options) => { try { return new Intl.NumberFormat(cur, options).format(n); } catch (_) { return String(n); } };
    const t = (key, vars) => {
      key = String(key);
      const s = [cur, source, 'en'].map(l => table[l]?.[key]).find(v => typeof v === 'string' && v);
      if (!s) return key;
      return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : typeof vars[k] === 'number' ? number(vars[k]) : String(vars[k]))) : s;
    };
    const apply = (root = document) => {
      if (!root.querySelectorAll) return;
      for (const e of root.querySelectorAll('[data-i18n],[data-i18n-aria]')) {
        let vars = null;
        try { vars = e.dataset.i18nVars ? JSON.parse(e.dataset.i18nVars) : null; } catch (_) { /* 参数不是 JSON */ }
        if (e.dataset.i18n) e.textContent = t(e.dataset.i18n, vars);
        if (e.dataset.i18nAria) e.setAttribute('aria-label', t(e.dataset.i18nAria, vars));
      }
    };
    const dir = () => (['ar', 'he', 'fa', 'ur'].includes(cur.split('-')[0]) ? 'rtl' : 'ltr');
    const setLocale = loc => {
      const l = pick(loc);
      if (!l) return false;
      if (l !== cur) { cur = l; apply(); for (const cb of listeners) { try { cb(cur); } catch (_) { /* 单个回调出错不影响其他 */ } } }
      return true;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply(), { once: true });
    else apply();
    i18n = {
      api: {
        t, apply, canvasText: ctx => ctx, fmt: { number }, setLocale, localeName: loc => loc,
        onChange: cb => { listeners.push(cb); return () => { listeners = listeners.filter(x => x !== cb); }; },
        get locale() { return cur; }, get dir() { return dir(); }, get locales() { return avail.slice(); }, get source() { return source; },
      },
      boot: { ready() {}, status() {}, progress() {} },
    };
    return i18n;
  };
  lazy('Mable', 'mable-game', makeMable);
  lazy('MableI18n', 'mable-i18n', () => makeI18n().api);
  lazy('MableBoot', 'mable-i18n', () => makeI18n().boot);

  const errors = [];
  let renderErrors = () => {};
  const report = value => {
    errors.push(String(value).slice(0, 600));
    if (errors.length > 30) errors.shift();
    renderErrors();
  };
  addEventListener('error', event => {
    const target = event.target;
    report(event.message || `Failed to load resource: ${target?.currentSrc || target?.src || target?.href || 'unknown resource'}`);
  }, true);
  addEventListener('unhandledrejection', event => report(event.reason?.message || event.reason));
  const start = () => {
    const host = document.createElement('div');
    host.setAttribute('data-mable-local-debug-panel', '');
    // 只有按钮和展开的面板接收输入，收起后不留下透明遮罩。
    host.style.cssText = 'position:fixed;right:12px;top:12px;z-index:2147483647;max-width:calc(100vw - 24px)';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      :host{color-scheme:dark;font:14px/1.5 system-ui;color:#eee}*{box-sizing:border-box}
      button,input,textarea{font:inherit}button{cursor:pointer;background:#303747;color:#fff;border:1px solid #667085;border-radius:8px;padding:8px 12px}
      button:focus-visible,input:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}[hidden]{display:none!important}
      section{width:min(300px,calc(100vw - 24px));background:#181c27;border:1px solid #667085;border-radius:12px;box-shadow:0 8px 28px #0008}
      header{display:flex;align-items:center;justify-content:space-between;padding:8px;cursor:move;touch-action:none}
      .body{padding:0 12px 12px;max-height:calc(100vh - 100px);overflow:auto}.hint{color:#b9c3d4;font-size:12px}
      label{display:block;margin:12px 0}label span{display:flex;justify-content:space-between;gap:12px}input{width:100%}
      pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#ffb4b4;font:12px/1.4 monospace}
      textarea{width:100%;height:120px;margin-top:8px;background:#10131c;color:#eee}.actions{display:flex;gap:8px}
    </style><button class="open" aria-expanded="false" title="Drag to move">Debug</button>
    <section hidden aria-label="Local Debug"><header><strong>Debug · Local preview</strong><button class="close" aria-label="Collapse Debug">Collapse</button></header>
    <div class="body"><p class="hint">For local development only. Does not change source files or the published game.</p>
    <p class="fps">Preview refresh rate: waiting for samples</p><div class="fields"></div><p class="empty">No tuning data. Runtime errors are still shown.</p>
    <div class="actions" hidden><button class="reset">Reset values</button><button class="export">Export values</button></div>
    <textarea class="output" aria-label="Exported values JSON" readonly hidden></textarea>
    <p class="hint">The preview refresh rate comes from browser animation callbacks, not the game's real render frame rate. After exporting, give the values to the creation agent to write back into the code.</p>
    <strong>Runtime errors</strong><pre class="errors">No errors</pre></div></section>`;
    document.body.append(host);
    const q = selector => shadow.querySelector(selector);
    const button = q('.open'), panel = q('section');
    let sampleId = 0, sampleStart = 0, frames = 0, dragged = false, placed = false;
    // 宿主（如 mable preview /play）可能裁掉画面边缘；按 host-geometry 的可见区域放置，避免按钮落在屏幕外。
    let inset = { top: 0, right: 0, bottom: 0, left: 0 };
    const clampX = (x, w) => Math.max(inset.left, Math.min(innerWidth - inset.right - w, x));
    const clampY = (y, h) => Math.max(inset.top, Math.min(innerHeight - inset.bottom - h, y));
    const place = () => {
      if (!placed) { host.style.top = 12 + inset.top + 'px'; host.style.right = 12 + inset.right + 'px'; host.style.left = 'auto'; return; }
      const rect = host.getBoundingClientRect();
      host.style.left = clampX(rect.left, rect.width) + 'px'; host.style.top = clampY(rect.top, rect.height) + 'px';
    };
    addEventListener('message', event => {
      const data = event.data, rect = data && data.type === 'mable:host-geometry' && data.visibleRect;
      if (event.source !== parent || parent === window || !rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) return;
      const scale = Number.isFinite(data.canvas?.width) && data.canvas.width > 0 ? innerWidth / data.canvas.width : 1;
      inset = { top: Math.max(0, rect.y * scale), left: Math.max(0, rect.x * scale),
        right: Math.max(0, innerWidth - (rect.x + rect.width) * scale), bottom: Math.max(0, innerHeight - (rect.y + rect.height) * scale) };
      place();
    });
    if (parent !== window) parent.postMessage({ type: 'mable:host-geometry-request' }, '*');
    const sample = now => {
      if (panel.hidden) return;
      if (!sampleStart) sampleStart = now;
      frames++;
      if (now - sampleStart >= 1000) {
        q('.fps').textContent = `Preview refresh rate: ${Math.round((frames - 1) * 1000 / (now - sampleStart))} FPS`;
        sampleStart = now; frames = 1;
      }
      sampleId = requestAnimationFrame(sample);
    };
    const fields = [];
    const baseline = Object.create(null);
    let params;
    const refresh = () => fields.forEach(({ key, input, value }) => {
      input.value = String(params[key]); value.textContent = String(params[key]);
    });
    const loadFields = () => {
      // 每次展开重新读取，兼容游戏在加载完成后才注册调参数据。
      fields.length = 0; q('.fields').replaceChildren();
      params = window.MABLE_PARAMS;
      const schema = window.__MABLE_TUNING__?.schema;
      if (params && schema && typeof schema === 'object') {
        for (const [key, item] of Object.entries(schema).slice(0, 12)) {
          if (!item || ![item.min, item.max, item.step, params[key]].every(Number.isFinite) || item.min >= item.max || item.step <= 0) continue;
          if (!Object.hasOwn(baseline, key)) baseline[key] = params[key];
          const label = document.createElement('label'), row = document.createElement('span');
          const name = document.createElement('span'), value = document.createElement('output'), input = document.createElement('input');
          name.textContent = String(item.label || key); row.append(name, value);
          input.type = 'range'; input.min = String(item.min); input.max = String(item.max); input.step = String(item.step);
          input.setAttribute('aria-label', String(item.label || key));
          input.oninput = () => { params[key] = Number(input.value); q('.output').hidden = true; refresh(); };
          label.append(row, input); q('.fields').append(label); fields.push({ key, input, value });
        }
      }
      q('.empty').hidden = fields.length > 0; q('.actions').hidden = fields.length === 0;
      refresh();
    };
    button.onclick = () => {
      if (dragged) { dragged = false; return; }
      panel.hidden = false; button.hidden = true; button.setAttribute('aria-expanded', 'true');
      loadFields();
      const rect = host.getBoundingClientRect(); placed = true;
      host.style.left = clampX(rect.left, rect.width) + 'px'; host.style.right = 'auto';
      host.style.top = clampY(rect.top, rect.height) + 'px';
      sampleStart = 0; frames = 0; sampleId = requestAnimationFrame(sample); q('.close').focus();
    };
    const close = () => {
      panel.hidden = true; button.hidden = false; button.setAttribute('aria-expanded', 'false');
      cancelAnimationFrame(sampleId); dragged = false; button.focus();
    };
    q('.close').onclick = close;
    q('.reset').onclick = () => { for (const { key } of fields) params[key] = baseline[key]; q('.output').hidden = true; refresh(); };
    q('.export').onclick = () => {
      q('.output').value = JSON.stringify(Object.fromEntries(fields.map(({ key }) => [key, params[key]])), null, 2);
      q('.output').hidden = false; q('.output').focus(); q('.output').select();
    };
    renderErrors = () => { q('.errors').textContent = errors.length ? errors.join('\n') : 'No errors'; };
    renderErrors();
    // 拖动入口或标题可避开游戏控件，不在 document 上截获游戏输入。
    for (const handle of [button, q('header')]) {
      handle.style.touchAction = 'none';
      handle.onpointerdown = event => {
        if (event.button !== 0 || (handle !== button && event.target.closest('button'))) return;
        const rect = host.getBoundingClientRect(), x = event.clientX, y = event.clientY;
        dragged = false; handle.setPointerCapture(event.pointerId);
        handle.onpointermove = move => {
          const dx = move.clientX - x, dy = move.clientY - y;
          if (Math.abs(dx) + Math.abs(dy) > 5) dragged = true;
          if (!dragged) return;
          placed = true;
          host.style.left = clampX(rect.left + dx, rect.width) + 'px';
          host.style.top = clampY(rect.top + dy, rect.height) + 'px'; host.style.right = 'auto';
        };
        handle.onpointerup = handle.onpointercancel = () => { handle.onpointermove = null; };
      };
    }
    host.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) close(); });
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend']) {
      host.addEventListener(name, event => event.stopPropagation());
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
