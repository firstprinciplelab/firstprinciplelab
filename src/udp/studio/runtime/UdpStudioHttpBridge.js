'use strict';
export class UdpStudioHttpBridge {
 constructor(options={}){this.manager=options.manager;this.routes=[];}
 register(router,options={}){if(!router||typeof router.get!=='function')throw new TypeError('UDP Studio HTTP bridge requires an existing HTTP router.');const prefix=String(options.prefix||'/internal/udp-studio').replace(/\/$/,'');const add=(path,handler)=>{const route=router.get(`${prefix}${path}`,handler);this.routes.push(route);return route;};add('/health',async(_req,res)=>send(res,await this.manager.doctor({requireManifest:false})));add('/catalog',async(_req,res)=>send(res,{definitions:await this.manager.catalog()}));add('/graph',async(_req,res)=>send(res,await this.manager.graph()));add('/manifest',async(_req,res)=>send(res,await this.manager.manifest.build({profile:this.manager.settings.profile})));return{ok:true,routes:this.routes.length,listenerOwned:false,transportOwned:false};}
 close(){this.routes.length=0;return true;}
}
function send(res,value){if(typeof res?.json==='function')return res.json(value);if(typeof res?.send==='function')return res.send(value);return value;}
export default UdpStudioHttpBridge;
