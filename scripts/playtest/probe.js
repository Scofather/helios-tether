// These functions are sent into the page by Playwright, so each must stand alone.

/** Measures every button and piece of text inside `scope`, as the player sees it. */
export function measureScreen(scope) {
  const plain = (r) => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });
  const cross = (a, b) => {
    const r = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
    return r.right > r.left && r.bottom > r.top ? r : null;
  };
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const label = (s) => s.trim().replace(/\s+/g, ' ').slice(0, 60);
  const nameOf = (el) => label(el.getAttribute('aria-label') || el.innerText || el.id || el.tagName.toLowerCase());
  const scrollsDown = (el, style) => /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
  const screenRect = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };

  // What is left of a rectangle after everything around it has clipped it
  const visiblePart = (el, rect, includeSelf) => {
    let part = rect;
    let scrolls = false;
    for (let at = el, first = true; at && at !== document.body; at = at.parentElement, first = false) {
      const style = getComputedStyle(at);
      if ((!first || includeSelf) && style.overflow !== 'visible' && style.display !== 'inline') {
        scrolls ||= scrollsDown(at, style);
        part = part && cross(part, at.getBoundingClientRect());
      }
      if (style.position === 'fixed') break;
    }
    return { part: part && cross(part, screenRect), scrolls };
  };

  const buttons = [];
  const texts = [];
  for (const root of document.querySelectorAll(scope)) {
    const found = [...root.querySelectorAll('button, a[href], summary, input, select, [role="button"]')];
    if (root.matches('button')) found.push(root);
    for (const el of found) {
      if (!shown(el)) continue;
      const rect = el.getBoundingClientRect();
      const { part, scrolls } = visiblePart(el, rect, false);
      if (!part && scrolls) continue; // further down a list
      const hit = part && document.elementFromPoint((part.left + part.right) / 2, (part.top + part.bottom) / 2);
      const covered = hit && !el.contains(hit);
      buttons.push({ name: nameOf(el), rect: plain(rect), visible: part && plain(part), scrolls, coveredBy: covered ? (hit.id ? `#${hit.id}` : `"${nameOf(hit)}"`) : '' });
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.data.trim() || !shown(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const pieces = [...range.getClientRects()].filter((r) => r.width > 0.5);
      if (!pieces.length) continue;
      const rect = {
        left: Math.min(...pieces.map((r) => r.left)),
        top: Math.min(...pieces.map((r) => r.top)),
        right: Math.max(...pieces.map((r) => r.right)),
        bottom: Math.max(...pieces.map((r) => r.bottom)),
      };
      const { part, scrolls } = visiblePart(el, rect, true);
      if (!part && scrolls) continue;

      // The box the text should stay in: the nearest thing around it with an edge you can see
      let holder = el;
      for (; holder !== root; holder = holder.parentElement) {
        const s = getComputedStyle(holder);
        if (s.display !== 'inline' && (parseFloat(s.borderTopWidth) > 0 || !/^rgba\(.*, 0\)$/.test(s.backgroundColor))) break;
      }
      const edge = plain(holder.getBoundingClientRect());
      if (scrollsDown(holder, getComputedStyle(holder))) Object.assign(edge, { y: -1e6, h: 2e6 });

      const lost = !part || rect.right - rect.left - (part.right - part.left) > 4 || (!scrolls && rect.bottom - rect.top - (part.bottom - part.top) > 4);
      texts.push({
        name: label(node.data),
        rect: plain(rect),
        box: edge,
        boxName: holder.id ? `#${holder.id}` : `its ${holder.tagName === 'BUTTON' ? 'button' : 'box'}`,
        lines: new Set(pieces.map((r) => Math.round(r.top / 4))).size,
        words: node.data.trim().split(/\s+/).length,
        clipped: lost,
        visible: part && plain(part),
        inButton: Boolean(el.closest('button, a[href], summary')),
      });
    }
  }
  return { buttons, texts };
}

/** Looks at the game picture twice, at least ten frames and `gap` ms apart. */
export async function samplePicture({ selector, gap }) {
  const canvas = document.querySelector(selector);
  const small = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
  const g = small.getContext('2d', { willReadFrequently: true });
  const look = () => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 320, 180);
    g.drawImage(canvas, 0, 0, 320, 180);
    const { data } = g.getImageData(0, 0, 320, 180);
    return Array.from({ length: 320 * 180 }, (_, i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11);
  };
  const a = look();
  const start = performance.now();
  for (let frames = 0; frames < 10 || performance.now() - start < gap; frames++) await new Promise(requestAnimationFrame);
  const b = look();
  const mean = b.reduce((sum, v) => sum + v, 0) / b.length;
  return {
    contrast: Math.sqrt(b.reduce((sum, v) => sum + (v - mean) ** 2, 0) / b.length),
    changed: b.filter((v, i) => Math.abs(v - a[i]) > 2).length / b.length,
  };
}
