'use strict';

const ESCAPE = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' });
function html(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ESCAPE[character]); }
function attr(value) { return html(value).replace(/`/g, '&#96;'); }
function format(value) { return JSON.stringify(value, null, 2); }

export class ValidatorStudio extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.endpoint = '';
    this.token = '';
    this.schemas = [];
    this.selected = null;
    this.detail = null;
    this.result = null;
    this.error = null;
    this.loading = false;
    this.abort = null;
  }

  connectedCallback() {
    this.endpoint = this.getAttribute('endpoint') || globalThis.RawNode?.validatorStudio?.endpoint || '';
    this.token = this.getAttribute('token') || globalThis.RawNode?.validatorStudio?.token || '';
    this.render();
    void this.loadSchemas();
  }
  disconnectedCallback() { this.abort?.abort?.(); }

  async request(path, options = {}) {
    if (!this.endpoint) throw new Error('Validator Studio endpoint is required.');
    this.abort?.abort?.();
    this.abort = new AbortController();
    const base = this.endpoint.replace(/\/api\/doctor\/?$/, '').replace(/\/$/, '');
    const response = await fetch(`${base}${path}`, {
      ...options,
      headers: { accept: 'application/json', authorization: `Bearer ${this.token}`, ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) },
      credentials: 'omit',
      cache: 'no-store',
      signal: this.abort.signal,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) {
      const error = new Error(payload?.error?.message || `Studio request failed with status ${response.status}.`);
      error.code = payload?.error?.code || 'VALIDATOR_STUDIO_REQUEST_FAILED';
      throw error;
    }
    return payload;
  }

  async loadSchemas() {
    this.loading = true; this.error = null; this.render();
    try {
      const payload = await this.request('/api/schemas');
      this.schemas = payload.schemas || [];
      if (!this.selected && this.schemas.length) this.selected = this.schemas[0].id;
      if (this.selected) await this.loadSchema(this.selected);
    } catch (error) { this.error = error; }
    finally { this.loading = false; this.render(); }
  }
  async loadSchema(id) {
    this.selected = id; this.loading = true; this.error = null; this.result = null; this.render();
    try { this.detail = await this.request(`/api/schemas/${encodeURIComponent(id)}`); }
    catch (error) { this.error = error; }
    finally { this.loading = false; this.render(); }
  }
  async validate() {
    const textarea = this.shadowRoot.querySelector('[data-input]');
    let data;
    try { data = JSON.parse(textarea?.value || '{}'); }
    catch { this.error = new Error('Input must be valid JSON.'); this.render(); return; }
    this.loading = true; this.error = null; this.render();
    try { this.result = await this.request(`/api/validate/${encodeURIComponent(this.selected)}`, { method: 'POST', body: JSON.stringify({ data }) }); }
    catch (error) { this.error = error; }
    finally { this.loading = false; this.render(); }
  }
  async parity() {
    const textarea = this.shadowRoot.querySelector('[data-input]');
    let data;
    try { data = JSON.parse(textarea?.value || '{}'); }
    catch { this.error = new Error('Input must be valid JSON.'); this.render(); return; }
    this.loading = true; this.error = null; this.render();
    try { this.result = await this.request(`/api/parity/${encodeURIComponent(this.selected)}`, { method: 'POST', body: JSON.stringify({ data }) }); }
    catch (error) { this.error = error; }
    finally { this.loading = false; this.render(); }
  }

  render() {
    const selected = this.selected;
    const fields = this.detail?.compiled?.fields || [];
    const analysis = this.detail?.analysis || null;
    this.shadowRoot.innerHTML = `${styles()}
      <section class="shell" aria-busy="${this.loading ? 'true' : 'false'}">
        <header><div><strong>RawNode Validation Studio</strong><span>Universal contracts, manifests, parity, and runtime diagnostics</span></div><button data-refresh type="button">Refresh</button></header>
        ${this.error ? `<div class="error" role="alert"><strong>${html(this.error.code || 'Error')}</strong> ${html(this.error.message)}</div>` : ''}
        <div class="grid">
          <aside><label>Schemas<select data-schema>${this.schemas.map((schema) => `<option value="${attr(schema.id)}"${schema.id === selected ? ' selected' : ''}>${html(schema.id)}</option>`).join('')}</select></label>
            <div class="cards"><div><span>Fields</span><strong>${fields.length}</strong></div><div><span>Portable</span><strong>${Math.round((analysis?.reports?.capabilities?.browserCoverage ?? 0) * 100)}%</strong></div><div><span>Issues</span><strong>${analysis?.issues?.length || 0}</strong></div></div>
            <label>Input JSON<textarea data-input spellcheck="false">{\n  "name": "RawNode"\n}</textarea></label>
            <div class="actions"><button data-validate type="button">Validate</button><button data-parity type="button">Parity</button></div>
          </aside>
          <main>
            <section><h2>Schema</h2><pre>${html(format(this.detail?.definition || null))}</pre></section>
            <section><h2>Analysis</h2><pre>${html(format(analysis))}</pre></section>
            <section><h2>Result</h2><pre>${html(format(this.result))}</pre></section>
          </main>
        </div>
      </section>`;
    this.shadowRoot.querySelector('[data-refresh]')?.addEventListener('click', () => void this.loadSchemas());
    this.shadowRoot.querySelector('[data-schema]')?.addEventListener('change', (event) => void this.loadSchema(event.currentTarget.value));
    this.shadowRoot.querySelector('[data-validate]')?.addEventListener('click', () => void this.validate());
    this.shadowRoot.querySelector('[data-parity]')?.addEventListener('click', () => void this.parity());
  }
}

function styles() { return `<style>:host{display:block;color:#e7edf5;background:#09111b;font:14px/1.5 system-ui,sans-serif}.shell{border:1px solid #23364b;border-radius:16px;overflow:hidden;background:#0c1724}header{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid #23364b;background:#101e2e}header div{display:grid;gap:2px}header strong{font-size:18px}header span{color:#91a4b9;font-size:12px}.grid{display:grid;grid-template-columns:minmax(260px,360px) 1fr;min-height:650px}aside{padding:16px;border-right:1px solid #23364b;display:grid;gap:14px;align-content:start}main{padding:16px;display:grid;gap:14px;align-content:start;overflow:auto}section section{border:1px solid #23364b;border-radius:12px;background:#0a1320;overflow:hidden}h2{font-size:13px;margin:0;padding:10px 12px;border-bottom:1px solid #23364b;color:#a9bad0;text-transform:uppercase;letter-spacing:.08em}label{display:grid;gap:6px;color:#a9bad0;font-size:12px}select,textarea,button{font:inherit;color:inherit;background:#101e2e;border:1px solid #31485f;border-radius:8px;padding:9px}textarea{min-height:180px;resize:vertical;font:12px/1.5 ui-monospace,SFMono-Regular,monospace}.actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}button{cursor:pointer}button:hover{border-color:#6f9fd1}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cards div{display:grid;gap:2px;padding:9px;border:1px solid #23364b;border-radius:8px}.cards span{font-size:10px;color:#8195aa;text-transform:uppercase}.cards strong{font-size:17px}pre{margin:0;padding:12px;max-height:320px;overflow:auto;white-space:pre-wrap;word-break:break-word;color:#c9d6e5;font:12px/1.55 ui-monospace,SFMono-Regular,monospace}.error{margin:12px;padding:10px;border:1px solid #7d3340;border-radius:8px;background:#2a1117;color:#ffb3c0}@media(max-width:900px){.grid{grid-template-columns:1fr}aside{border-right:0;border-bottom:1px solid #23364b}}</style>`; }

if (typeof customElements !== 'undefined' && !customElements.get('rawnode-validator-studio')) customElements.define('rawnode-validator-studio', ValidatorStudio);
export default ValidatorStudio;
