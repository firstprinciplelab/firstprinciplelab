'use strict';
import AxiosHttpTransportAdapter from './AxiosHttpTransportAdapter.js';
export class HttpClientFactory { constructor(options={}){this.app=options.app||null;this.ClientHttpRouter=options.ClientHttpRouter||null;} create(options={}){if(!this.ClientHttpRouter)throw new Error('ClientHttpRouter constructor must be supplied.');const target=String(options.target||'fetch');const adapter=target==='axios'?new AxiosHttpTransportAdapter(options):options.adapter;return new this.ClientHttpRouter({...options,adapter});} }
export default HttpClientFactory;
