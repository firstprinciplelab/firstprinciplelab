
'use strict';

export class Portal {
  constructor(target) { this.target = typeof target === 'string' ? document.querySelector(target) : target; if (!this.target) throw new Error('Portal target was not found.'); this.nodes = []; }
  mount(content) { const nodes = content?.nodeType === 11 ? [...content.childNodes] : [content]; for (const node of nodes) { this.target.appendChild(node); this.nodes.push(node); } return () => this.close(); }
  close() { for (const node of this.nodes) node.remove?.(); this.nodes.length = 0; }
}
