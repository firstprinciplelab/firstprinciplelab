
'use strict';

import { MorphCoordinator } from './MorphCoordinator.js';
export class DomRenderer { constructor(options = {}) { this.morpher = options.morpher || new MorphCoordinator(options); } async render(target, value, options = {}) { if (options.morph && target.firstChild) return this.morpher.morph(target.firstChild, value, options); if (value?.nodeType != null) target.replaceChildren(value); else if (typeof value === 'string' && value.trim().startsWith('<')) { const template = target.ownerDocument.createElement('template'); template.innerHTML = value; target.replaceChildren(template.content.cloneNode(true)); } else target.textContent = value == null ? '' : String(value); return target; } }
