'use strict';
export class TcpStudioHttpBridge { constructor(options={}){this.manager=options.manager;this.registered=false;}
 register(router,options={}){if(!router)throw new TypeError('TCP Studio HTTP bridge requires an existing HTTP router.');if(this.registered)return{ok:true,unchanged:true,listenerOwned:false};const prefix=String(options.prefix||'/internal/tcp-studio').replace(/\/+$/,'');router.get?.(`${prefix}/doctor`,async(req,res)=>res.json?res.json(await this.manager.doctor()):await this.manager.doctor());router.get?.(`${prefix}/catalog`,async(req,res)=>res.json?res.json({definitions:await this.manager.catalog()}):{definitions:await this.manager.catalog()});this.registered=true;return{ok:true,prefix,listenerOwned:false};}}
export default TcpStudioHttpBridge;
