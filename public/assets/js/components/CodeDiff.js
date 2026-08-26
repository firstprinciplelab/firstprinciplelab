'use strict';
const escapeHtml=(value)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
const sourceOf=(host)=>host.querySelector('script[type="text/plain"]')?.textContent ?? host.textContent ?? '';

export default class CodeDiff extends HTMLElement { connectedCallback(){if(this.dataset.ready)return;this.dataset.ready='true';const before=this.querySelector('script[data-before]')?.textContent??'';const after=this.querySelector('script[data-after]')?.textContent??sourceOf(this);this.innerHTML=`<div role="group" aria-label="Code difference"><pre data-state="removed"><code>${escapeHtml(before)}</code></pre><pre data-state="added"><code>${escapeHtml(after)}</code></pre></div>`;} }
if(!customElements.get('code-diff'))customElements.define('code-diff',CodeDiff);
