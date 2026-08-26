'use strict';
export class UdpFaultScenario { constructor(name,run){this.name=String(name);this.runOperation=run;} async execute(context={}){const startedAt=performance.now();try{return{ok:true,name:this.name,durationMs:performance.now()-startedAt,result:await this.runOperation(context)}}catch(error){return{ok:false,name:this.name,durationMs:performance.now()-startedAt,error:{name:error.name,code:error.code||null,message:error.message}};}} }
export default UdpFaultScenario;
