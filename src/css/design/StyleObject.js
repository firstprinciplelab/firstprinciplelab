'use strict';

const UNITLESS = new Set([
  'animationIterationCount','borderImageOutset','borderImageSlice','borderImageWidth','boxFlex','boxFlexGroup','boxOrdinalGroup','columnCount','columns','flex','flexGrow','flexPositive','flexShrink','flexNegative','flexOrder','gridArea','gridColumn','gridColumnEnd','gridColumnSpan','gridColumnStart','gridRow','gridRowEnd','gridRowSpan','gridRowStart','fontWeight','lineClamp','lineHeight','opacity','order','orphans','tabSize','widows','zIndex','zoom','fillOpacity','floodOpacity','stopOpacity','strokeDasharray','strokeDashoffset','strokeMiterlimit','strokeOpacity','strokeWidth'
]);

export function kebabProperty(name) {
  const key = String(name || '').trim();
  if (!key) throw Object.assign(new TypeError('CSS property name is required.'), { code: 'CSS_PROPERTY_REQUIRED' });
  if (key.startsWith('--')) return key;
  return key.replace(/^ms-/, '-ms-').replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`).replace(/^webkit-/, '-webkit-').replace(/^moz-/, '-moz-');
}

export function normalizeStyleValue(property, value, options = {}) {
  if (value == null || value === false) return null;
  const unitKey=String(property).replace(/-([a-z])/g,(_,char)=>char.toUpperCase());
  if (typeof value === 'number' && value !== 0 && !UNITLESS.has(unitKey)) return `${value}${options.defaultUnit || 'px'}`;
  if (Array.isArray(value)) return value.map((entry) => normalizeStyleValue(property, entry, options)).filter((entry) => entry != null).join(' ');
  let text = String(value).replace(/[\0\r\n]/g, ' ').trim();
  if (options.tokenResolver && /^\$[A-Za-z0-9._-]+$/.test(text)) text = options.tokenResolver(text.slice(1));
  return text;
}

export function declarationsFromObject(input = {}, options = {}) {
  const declarations = [];
  for (const [property, value] of Object.entries(input || {})) {
    if (property.startsWith('@') || property.includes('&') || property.startsWith(':') || property.startsWith('[') || property.startsWith('>') || property.startsWith('+') || property.startsWith('~')) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) continue;
    const normalized = normalizeStyleValue(property, value, options);
    if (normalized == null) continue;
    declarations.push({ property: kebabProperty(property), value: normalized });
  }
  return declarations;
}

export function splitStyleObject(input = {}) {
  const declarations = {};
  const nested = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (key.startsWith('@') || key.includes('&') || key.startsWith(':') || key.startsWith('[') || key.startsWith('>') || key.startsWith('+') || key.startsWith('~')) nested[key] = value;
    else if (value && typeof value === 'object' && !Array.isArray(value)) nested[key] = value;
    else declarations[key] = value;
  }
  return { declarations, nested };
}

export function stableObject(value) {
  if (Array.isArray(value)) return value.map(stableObject);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableObject(value[key])]));
}

export default { kebabProperty, normalizeStyleValue, declarationsFromObject, splitStyleObject, stableObject };
