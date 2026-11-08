// Serialized by Playwright and installed before the application's scripts.
// This function must not depend on module-level variables.
export function installRecorder({ origin, binding }) {
  if (location.origin !== origin || window.__qattRecorderInstalled) return;
  window.__qattRecorderInstalled = true;
  let active = true;
  let scrollTimer;
  Object.defineProperty(window, '__qattRecorderStop', { value: () => { active = false; clearTimeout(scrollTimer); }, configurable: true });
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 1500);
  const owned = element => element instanceof Element && !!element.closest('[data-qatt-recorder]');
  const editable = element => !!element.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
  const visible = element => !!element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
  const safeUrl = value => { try { const url = new URL(value, location.href); return /^https?:$/.test(url.protocol) ? url.origin + url.pathname : null; } catch { return null; } };
  function describe(element) {
    const tag = element.tagName.toLowerCase();
    const role = element.getAttribute('role') || ({ button: 'button', a: element.hasAttribute('href') ? 'link' : undefined, select: 'combobox', textarea: 'textbox' }[tag]) || (tag === 'input' ? (['checkbox', 'radio'].includes(element.type) ? element.type : 'textbox') : null);
    const labels = element.labels ? [...element.labels].map(l => clean(l.textContent)) : [];
    const labelledBy = (element.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map(id => clean(document.getElementById(id)?.textContent)).join(' ');
    const name = clean(element.getAttribute('aria-label') || labelledBy || labels.join(' ') || (!editable(element) ? element.innerText || element.textContent : '') || element.getAttribute('title') || element.getAttribute('alt'));
    const attributes = {};
    for (const attr of element.attributes) if (/^(id|class|role|type|name|placeholder|title|aria-label|aria-expanded|aria-disabled|data-testid|data-test|data-id|data-product-id|data-sku|data-offer-id|data-variant-id)$/.test(attr.name)) attributes[attr.name] = clean(attr.value);
    let selector = '';
    const root = element.getRootNode();
    const unique = candidate => { try { return root.querySelectorAll(candidate).length === 1; } catch { return false; } };
    if (element.id && unique('#' + CSS.escape(element.id))) selector = '#' + CSS.escape(element.id);
    else if (element.getAttribute('data-testid') && unique(`[data-testid=${JSON.stringify(element.getAttribute('data-testid'))}]`)) selector = `[data-testid=${JSON.stringify(element.getAttribute('data-testid'))}]`;
    else {
      const parts = []; let current = element;
      while (current instanceof Element && parts.length < 8) {
        const parent = current.parentElement;
        const siblings = parent ? [...parent.children].filter(e => e.tagName === current.tagName) : [current];
        parts.unshift(`${current.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(current) + 1})`);
        const path = parts.join(' > ');
        if (unique(path)) { selector = path; break; }
        current = parent;
      }
    }
    const scopes = []; let parent = element.parentElement;
    while (parent && scopes.length < 5) {
      if (parent === document.body || parent === document.documentElement) break;
      const headings = [...parent.querySelectorAll('h1,h2,h3,h4,[role="heading"]')].filter(visible).slice(0, 3).map(e => clean(e.textContent));
      const ids = {};
      for (const a of parent.attributes) if (/^(id|data-id|data-product-id|data-sku|data-testid)$/.test(a.name)) ids[a.name] = clean(a.value);
      if (headings.length || Object.keys(ids).length || parent.getAttribute('role') === 'dialog') scopes.push({ tag: parent.tagName.toLowerCase(), attributes: ids, headings });
      parent = parent.parentElement;
    }
    return { tag, role, name, attributes, labels, selector: selector || null, selectorKind: 'observed-css-candidate', scopes, ...(element.hasAttribute('href') ? { href: safeUrl(element.getAttribute('href')) } : {}), ...(editable(element) ? { inputRecorded: false } : {}), ...(tag === 'input' && ['checkbox', 'radio'].includes(element.type) ? { checked: element.checked } : {}) };
  }
  function snapshot() {
    if (!document.body) return null;
    const controls = [...document.querySelectorAll('button,a[href],input,textarea,select,[role="button"],[role="dialog"],[data-testid]')].filter(e => !owned(e) && visible(e)).slice(0, 200).map(describe);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const fragments = []; let size = 0;
    while (walker.nextNode() && size < 25000) {
      const node = walker.currentNode; const parent = node.parentElement;
      if (!parent || owned(parent) || editable(parent) || parent.closest('script,style,noscript') || !visible(parent)) continue;
      const text = clean(node.textContent); if (text) { fragments.push(text); size += text.length; }
    }
    return { url: safeUrl(location.href), title: clean(document.title), visibleText: fragments.join('\n').slice(0, 25000), controls, fieldValuesIncluded: false };
  }
  Object.defineProperty(window, '__qattRecorderSnapshot', { value: snapshot, configurable: true });
  const send = payload => { if (active && typeof window[binding] === 'function') void window[binding]({ ...payload, url: safeUrl(location.href) }).catch(() => {}); };
  document.addEventListener('click', event => {
    const path = event.composedPath(); if (path.some(owned)) return;
    const source = path.find(e => e instanceof Element); if (!source) return;
    const element = source.closest('button,a,input,select,textarea,label,[role="button"],[role="link"],[onclick]') || source;
    send({ type: 'click', target: describe(element) });
  }, true);
  document.addEventListener('change', event => { if (event.target instanceof Element && !owned(event.target)) send({ type: 'field-change', target: describe(event.target), inputRecorded: false }); }, true);
  document.addEventListener('scroll', event => { clearTimeout(scrollTimer); const target = event.target; scrollTimer = setTimeout(() => send({ type: 'scroll', x: Math.round(scrollX), y: Math.round(scrollY), ...(target instanceof Element ? { target: describe(target) } : {}) }), 350); }, true);
}
