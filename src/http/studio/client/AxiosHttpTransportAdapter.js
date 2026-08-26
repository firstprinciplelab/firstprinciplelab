'use strict';
export class AxiosHttpTransportAdapter {
  constructor(options={}){this.client=options.client||null;this.manager=options.manager||null;this.clientName=options.clientName||'default';}
  resolve(){if(this.client)return this.client;if(this.manager?.client)return this.manager.client(this.clientName);if(this.manager?.get)return this.manager.get(this.clientName);throw new Error('RawNode Axios client is unavailable.');}
  async execute(route,payload,params={},options={}){const client=this.resolve();const url=interpolate(route.path,params);const config={...options,url,method:route.method,params:payload?.query||options.query,headers:{...(options.headers||{}),...(payload?.headers||{})},data:payload?.body!==undefined?payload.body:payload?.data!==undefined?payload.data:payload};delete config.query;if(options.idempotencyKey)config.headers['idempotency-key']=options.idempotencyKey;const response=typeof client.request==='function'?await client.request(config):await client(config);return options.returnResponse===true?response:response?.data??response;}
}
function interpolate(path,params){return String(path||'/').replace(/:([A-Za-z0-9_]+)/gu,(_match,key)=>{if(!(key in params))throw new Error(`Missing HTTP route parameter [${key}].`);return encodeURIComponent(String(params[key]));});}
export default AxiosHttpTransportAdapter;
