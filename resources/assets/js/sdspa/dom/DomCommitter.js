import { applyAttributes, parseFragment, parseHtmlDocument } from '../support/dom.js';
import { SdspaLifecycleError } from '../support/errors.js';

export class DomCommitter {
  constructor(options = {}) {
    this.document = options.document || document;
    this.defaultTarget = options.target || '#app';
    this.defaultLayoutTarget = options.layoutTarget || '#rn-layout';
  }

  snapshot(page = null) {
    const pageTarget = this.document.querySelector(page?.layout?.pageTarget || this.defaultTarget);
    const layoutTarget = this.document.querySelector(page?.layout?.target || this.defaultLayoutTarget);
    return {
      pageTarget,
      pageHtml: pageTarget?.innerHTML ?? null,
      layoutTarget,
      layoutHtml: layoutTarget?.innerHTML ?? null,
      bodyHtml: this.document.body.innerHTML,
      bodyAttributes: Object.fromEntries([...this.document.body.attributes].map((entry) => [entry.name, entry.value])),
      layout: page?.layout || null,
    };
  }

  commit(currentPage, nextPage) {
    const snapshot = this.snapshot(currentPage);
    const sameLayout = layoutCompatible(currentPage?.layout, nextPage.layout);
    const componentOnly = nextPage.componentOnly === true && sameLayout;
    if (componentOnly || sameLayout) this._commitPage(nextPage);
    else this._commitDocument(nextPage);
    this.document.documentElement.dataset.rnSdspa = '1';
    this.document.documentElement.dataset.rnSdspaProtocol = String(nextPage.protocol);
    this.document.documentElement.dataset.rnSdspaLayout = nextPage.layout.key === false ? 'false' : String(nextPage.layout.key);
    this.document.documentElement.dataset.rnSdspaLayoutBuild = nextPage.layout.build || '';
    this.document.documentElement.dataset.rnSdspaImportMap = nextPage.importMap || '';
    this.document.documentElement.dataset.rnSdspaPage = nextPage.id;
    const pageTarget = this.document.querySelector(nextPage.layout.pageTarget || this.defaultTarget);
    if (pageTarget) {
      pageTarget.dataset.rnOwner = 'sdspa:page';
      pageTarget.dataset.rnSdspaPage = nextPage.id;
    }
    return { snapshot, sameLayout, componentOnly, pageTarget, rollback: () => this.rollback(snapshot, currentPage) };
  }

  rollback(snapshot, page = null) {
    if (!snapshot) return;
    const currentPageTarget = this.document.querySelector(page?.layout?.pageTarget || this.defaultTarget);
    const currentLayoutTarget = this.document.querySelector(page?.layout?.target || this.defaultLayoutTarget);
    if (snapshot.layoutTarget && currentLayoutTarget === snapshot.layoutTarget && snapshot.layoutHtml != null) {
      currentLayoutTarget.innerHTML = snapshot.layoutHtml;
    } else if (snapshot.pageTarget && currentPageTarget === snapshot.pageTarget && snapshot.pageHtml != null) {
      currentPageTarget.innerHTML = snapshot.pageHtml;
    } else {
      this.document.body.innerHTML = snapshot.bodyHtml;
      restoreAttributes(this.document.body, snapshot.bodyAttributes);
    }
  }

  _commitPage(page) {
    const selector = page.layout.pageTarget || this.defaultTarget;
    const target = this.document.querySelector(selector);
    if (!target) throw new SdspaLifecycleError(`SDSPA page target '${selector}' was not found.`, { code: 'SDSPA_PAGE_TARGET_NOT_FOUND', navigationId: page.navigationId, phase: 'committing' });
    const fragment = parseFragment(page.html, this.document);
    preservePersistent(target, fragment);
    if (page.morph !== false) morphChildren(target, fragment);
    else target.replaceChildren(fragment);
    this._commitRegions(page);
  }

  _commitDocument(page) {
    if (!page.document?.body) {
      this._commitPage(page);
      return;
    }
    const parsed = parseHtmlDocument(`<!doctype html><html><head></head><body>${page.document.body}</body></html>`);
    const nextBody = parsed.body;
    preservePersistent(this.document.body, nextBody);
    this.document.body.replaceChildren(...[...nextBody.childNodes].map((node) => this.document.importNode(node, true)));
    restoreAttributes(this.document.body, page.document.bodyAttributes || {});
    const selector = page.layout.pageTarget || this.defaultTarget;
    if (!this.document.querySelector(selector)) {
      throw new SdspaLifecycleError(`Different-layout SDSPA response does not contain page target '${selector}'.`, { code: 'SDSPA_DOCUMENT_PAGE_TARGET_NOT_FOUND', navigationId: page.navigationId, phase: 'committing' });
    }
    this._commitRegions(page);
  }

  _commitRegions(page) {
    for (const region of page.regions || []) {
      if (region.html == null) continue;
      const target = this.document.querySelector(region.selector);
      if (!target) continue;
      const fragment = parseFragment(region.html, this.document);
      if (region.morph !== false) morphChildren(target, fragment);
      else target.replaceChildren(fragment);
      target.dataset.rnOwner = region.owner || 'sdspa:region';
    }
  }
}

function layoutCompatible(left, right) {
  if (!left || !right) return false;
  if (String(left.key) !== String(right.key)) return false;
  if (String(left.target || '') !== String(right.target || '')) return false;
  if (String(left.pageTarget || '') !== String(right.pageTarget || '')) return false;
  if (left.build && right.build && String(left.build) !== String(right.build)) return false;
  if (left.importMap && right.importMap && String(left.importMap) !== String(right.importMap)) return false;
  return true;
}

function morphChildren(target, fragment) {
  const nextChildren = [...fragment.childNodes];
  const currentChildren = [...target.childNodes];
  const keyed = new Map(currentChildren.map((node) => [nodeKey(node), node]).filter(([key]) => key));
  const used = new Set();
  let cursor = target.firstChild;
  for (const next of nextChildren) {
    const key = nodeKey(next);
    let current = key ? keyed.get(key) : cursor;
    if (current && used.has(current)) current = null;
    if (current && compatibleNode(current, next)) {
      patchNode(current, next);
      used.add(current);
      if (current !== cursor) target.insertBefore(current, cursor);
      cursor = current.nextSibling;
    } else {
      const clone = target.ownerDocument.importNode(next, true);
      target.insertBefore(clone, cursor);
      used.add(clone);
      cursor = clone.nextSibling;
    }
  }
  for (const node of [...target.childNodes]) if (!used.has(node) && !node.matches?.('[data-rn-persist]')) node.remove();
}

function patchNode(current, next) {
  if (current.nodeType === Node.TEXT_NODE || current.nodeType === Node.COMMENT_NODE) {
    if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
    return;
  }
  if (current.nodeType !== Node.ELEMENT_NODE) return;
  if (current.matches('[data-rn-persist]')) return;
  const formState = captureControl(current);
  applyAttributes(current, next, { preserve: ['data-rn-owner'] });
  const fragment = current.ownerDocument.createDocumentFragment();
  for (const child of [...next.childNodes]) fragment.append(current.ownerDocument.importNode(child, true));
  morphChildren(current, fragment);
  restoreControl(current, formState);
}

function compatibleNode(left, right) {
  return left.nodeType === right.nodeType && (left.nodeType !== Node.ELEMENT_NODE || left.tagName === right.tagName);
}
function nodeKey(node) {
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  return node.getAttribute('data-rn-key') || node.id || node.getAttribute('data-key') || null;
}
function captureControl(node) {
  if (!node.matches?.('input,textarea,select')) return null;
  return { value: node.value, checked: node.checked, selectedIndex: node.selectedIndex, selectionStart: node.selectionStart, selectionEnd: node.selectionEnd, active: node === document.activeElement };
}
function restoreControl(node, state) {
  if (!state) return;
  if (state.active || node.dataset.rnPreserveValue === 'true') {
    node.value = state.value;
    if ('checked' in node) node.checked = state.checked;
    if ('selectedIndex' in node) node.selectedIndex = state.selectedIndex;
    try { if (state.active && state.selectionStart != null) node.setSelectionRange(state.selectionStart, state.selectionEnd); } catch {}
  }
}
function preservePersistent(currentRoot, nextRoot) {
  const persistent = currentRoot.querySelectorAll?.('[data-rn-persist]') || [];
  for (const node of persistent) {
    const key = node.getAttribute('data-rn-persist') || node.id;
    if (!key) continue;
    const selector = `[data-rn-persist="${escapeSelector(key)}"]${node.id ? `,#${escapeSelector(node.id)}` : ''}`;
    const placeholder = nextRoot.querySelector?.(selector);
    if (placeholder) placeholder.replaceWith(node);
  }
}
function restoreAttributes(target, values) {
  for (const attribute of [...target.attributes]) if (!attribute.name.startsWith('data-rn-sdspa')) target.removeAttribute(attribute.name);
  for (const [key, value] of Object.entries(values || {})) if (!/^on/i.test(key)) target.setAttribute(key, value);
}
function escapeSelector(value) { return globalThis.CSS?.escape ? CSS.escape(value) : String(value).replace(/[^A-Za-z0-9_-]/g, '\\$&'); }

export { layoutCompatible };
export default DomCommitter;
