'use strict';

export class EditorMentionResolver {
  constructor(options = {}) { this.resolveUser = options.resolveUser || null; this.pattern = options.pattern || /(?:^|\s)@([a-zA-Z0-9._-]{1,64})\b/g; }
  parse(text) { const output = []; const source = String(text || ''); let match; this.pattern.lastIndex = 0; while ((match = this.pattern.exec(source))) output.push(match[1]); return Array.from(new Set(output)); }
  async resolve(text, context = {}) { const handles = this.parse(text); if (!this.resolveUser) return handles.map((handle) => ({ handle, id: null })); const output = []; for (const handle of handles) output.push({ handle, ...(await this.resolveUser(handle, context) || {}) }); return output; }
}
export default EditorMentionResolver;
