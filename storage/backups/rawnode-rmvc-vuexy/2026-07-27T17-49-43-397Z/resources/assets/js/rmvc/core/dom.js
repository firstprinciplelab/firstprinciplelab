'use strict';

export function node(value, documentRef = document) {
  if (value == null || value === false) return documentRef.createTextNode('');
  if (value?.nodeType != null) return value;
  return documentRef.createTextNode(String(value));
}

export function append(parent, ...children) {
  for (const child of children.flat(Infinity)) parent.append(node(child, parent.ownerDocument || document));
  return parent;
}

export function el(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);

  for (const [key, value] of Object.entries(attributes || {})) {
    if (value == null || value === false) continue;

    if (key === 'class' || key === 'className') {
      element.className = String(value);
      continue;
    }

    if (key === 'text') {
      element.textContent = String(value);
      continue;
    }

    if (key === 'html') {
      // Use only with framework-owned static markup. User values must use text.
      element.innerHTML = String(value);
      continue;
    }

    if (key === 'dataset' && value && typeof value === 'object') {
      for (const [name, datasetValue] of Object.entries(value)) {
        if (datasetValue != null) element.dataset[name] = String(datasetValue);
      }
      continue;
    }

    if (key === 'style' && value && typeof value === 'object') {
      Object.assign(element.style, value);
      continue;
    }

    if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
      continue;
    }

    if (key in element && !key.includes('-') && typeof value !== 'object') {
      try {
        element[key] = value;
        continue;
      } catch {}
    }

    element.setAttribute(key, value === true ? '' : String(value));
  }

  return append(element, children);
}

export function fragment(...children) {
  const output = document.createDocumentFragment();
  return append(output, children);
}

export function listen(target, type, handler, options) {
  target?.addEventListener?.(type, handler, options);
  return () => target?.removeEventListener?.(type, handler, options);
}

export function clear(target) {
  target?.replaceChildren?.();
  return target;
}

export function icon(name, classes = '') {
  return el('i', { class: `icon-base ti tabler-${name} ${classes}`.trim(), 'aria-hidden': 'true' });
}

export function money(value, currency = 'USD', locale = undefined) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export function date(value, locale = undefined) {
  if (!value) return '—';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}

export function initials(name = 'RawNode') {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'RN';
}

export function formObject(formData) {
  const output = Object.create(null);
  for (const [key, value] of formData.entries()) {
    if (Object.prototype.hasOwnProperty.call(output, key)) {
      output[key] = Array.isArray(output[key]) ? [...output[key], value] : [output[key], value];
    } else {
      output[key] = value;
    }
  }
  return output;
}
