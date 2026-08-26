'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssEarlyHintPlanner { plan(chunks = [], options = {}) { const maximum = Math.max(0, Number(options.maxHints ?? 16)); const links = chunks.filter((chunk) => chunk.href && chunk.cached !== true).slice(0, maximum).map((chunk) => `<${chunk.href}>; rel=preload; as=style${chunk.media ? `; media="${escape(chunk.media)}"` : ''}${chunk.integrity ? `; integrity="${escape(chunk.integrity)}"; crossorigin=anonymous` : ''}`); return deepFreeze({ links, headers: links.length ? { link: links } : {} }); } }
function escape(value) { return String(value).replace(/["\r\n]/g, ''); }
export default CssEarlyHintPlanner;
