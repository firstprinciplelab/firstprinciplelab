'use strict';

import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';

function respond(res,status,payload){const body=Buffer.from(JSON.stringify(payload,null,2));res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':body.length,'cache-control':'no-store, max-age=0',pragma:'no-cache','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer','cross-origin-opener-policy':'same-origin','cross-origin-resource-policy':'same-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'});res.end(body);}
export class CodeHighlighterStudioServer {
  constructor(options={}){this.manager=options.manager;this.host=String(options.host||'127.0.0.1');this.port=Number(options.port)||0;this.token=String(options.token||crypto.randomBytes(32).toString('base64url'));this.server=null;}
  authorized(req){const header=String(req.headers.authorization||'');const token=header.startsWith('Bearer ')?header.slice(7):'';if(!token||token.length!==this.token.length)return false;return crypto.timingSafeEqual(Buffer.from(token),Buffer.from(this.token));}
  async handle(req,res){if(!this.authorized(req))return respond(res,401,{ok:false,error:'unauthorized'});const url=new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);try{if(url.pathname==='/api/doctor')return respond(res,200,await this.manager.doctor());if(url.pathname==='/api/snapshot')return respond(res,200,await this.manager.snapshot());if(url.pathname==='/api/manifest')return respond(res,200,await this.manager.manifest.verify());if(url.pathname==='/api/components')return respond(res,200,{components:this.manager.registry.all('component')});if(url.pathname==='/api/presets')return respond(res,200,{presets:this.manager.registry.all('preset')});respond(res,404,{ok:false,error:'not-found'});}catch(error){respond(res,500,{ok:false,error:error.message});}}
  async start(options={}){if(this.server)return this.address();if(!['127.0.0.1','::1','localhost'].includes(this.host)&&options.allowRemote!==true)throw new Error('Remote Highlighter Studio binding is disabled.');options.assertTransportStartAllowed?.();this.server=http.createServer((req,res)=>void this.handle(req,res));await new Promise((resolve,reject)=>{this.server.once('error',reject);this.server.listen(this.port,this.host,resolve);});options.signal?.addEventListener('abort',()=>void this.close(),{once:true});return this.address();}
  address(){const value=this.server?.address();const host=typeof value==='object'&&value?value.address:this.host;const port=typeof value==='object'&&value?value.port:this.port;return {host,port,token:this.token,url:`http://${host.includes(':')?`[${host}]`:host}:${port}/api/doctor`};}
  async close(){if(!this.server)return;const server=this.server;this.server=null;await new Promise((resolve)=>server.close(resolve));}
}
