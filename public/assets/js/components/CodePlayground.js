'use strict';
const escapeHtml=(value)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
const sourceOf=(host)=>host.querySelector('script[type="text/plain"]')?.textContent ?? host.textContent ?? '';

import { tokenizeDetailed } from '../highlighter/engine.js';
export default class CodePlayground extends HTMLElement { connectedCallback(){if(this.dataset.ready)return;this.dataset.ready='true';const source=sourceOf(this);const language=this.getAttribute('language')||'js';this.innerHTML=`<div role="group" aria-label="Code playground"><textarea aria-label="Source code">${escapeHtml(source)}</textarea><pre aria-live="polite"><code></code></pre></div>`;const textarea=this.querySelector('textarea');const code=this.querySelector('code');const render=()=>{try{const result=tokenizeDetailed(textarea.value,language,{throwOnError:false});code.textContent=(result.tokens||[]).map((token)=>token.value??'').join('');}catch{code.textContent=textarea.value;}};textarea.addEventListener('input',render);render();} }
if(!customElements.get('code-playground'))customElements.define('code-playground',CodePlayground);
