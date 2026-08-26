import { EditorKernel } from './EditorKernel.js';
import { EditorRealtimeGateway } from './realtime/EditorRealtimeGateway.js';
import { PresenceService } from './realtime/PresenceService.js';
import { registerEditorRealtimeRoutes } from './realtime/registerEditorRealtimeRoutes.js';
import { EditorStudioController } from './http/EditorStudioController.js';
import { EditorTelemetry } from './observability/EditorTelemetry.js';

export async function createEditorEnterprise({documents,transactions,comments=null,workflow=null,authorize=async()=>true,events=null,metrics=null,extensions=[],presence=null,view=null,config={}}={}){
 if(!documents||!transactions)throw new TypeError('Editor Enterprise requires documents and transactions services.');
 const telemetry=new EditorTelemetry({sink:metrics});const kernel=new EditorKernel({extensions,context:{documents,transactions,events,telemetry,config}});await kernel.boot();
 const presenceService=presence??new PresenceService({events});const gateway=new EditorRealtimeGateway({documents,transactions,presence:presenceService,comments,workflow,authorize,events,telemetry});
 const controller=new EditorStudioController({documents,view,authorize,config});
 return Object.freeze({kernel,gateway,controller,presence:presenceService,telemetry,registerRealtime:(router,options)=>registerEditorRealtimeRoutes(router,gateway,options),async shutdown(){await kernel.shutdown();}});
}
