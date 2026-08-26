'use strict';
export const TCP_STUDIO_PRESETS=Object.freeze({
 'rpc-service':Object.freeze({kind:'rpc',command:'ServiceCall',broadcast:'ServiceUpdated',room:'Service',presence:'ServiceClient'}),
 'realtime-event-service':Object.freeze({kind:'event',command:'EventSubmit',broadcast:'EventPublished',room:'Events',presence:'Consumer'}),
 'microservice-internal':Object.freeze({kind:'rpc',command:'InternalCommand',broadcast:'InternalEvent',room:'Services',presence:'Instance',durability:true,recovery:true}),
 'secure-mtls-service':Object.freeze({kind:'rpc',command:'SecureCall',broadcast:'SecureEvent',room:'SecureClients',presence:'Certificate',security:'mtls'}),
 'device-gateway':Object.freeze({kind:'event',command:'DeviceTelemetryIngest',broadcast:'DeviceConfigurationChanged',room:'DeviceGroup',presence:'Device',durability:true,recovery:true,codec:'bson'}),
 'iot-telemetry':Object.freeze({kind:'event',command:'TelemetryIngest',broadcast:'TelemetryThresholdExceeded',room:'TelemetryGroup',presence:'Device',durability:true,codec:'bson'}),
 'agent-control':Object.freeze({kind:'event',command:'AgentCommandExecute',broadcast:'AgentCommandIssued',room:'AgentGroup',presence:'Agent',durability:true,recovery:true}),
 'worker-coordinator':Object.freeze({kind:'rpc',command:'WorkerJobClaim',broadcast:'WorkerJobAvailable',room:'WorkerPool',presence:'Worker',durability:true,recovery:true}),
 'job-progress':Object.freeze({kind:'event',command:'JobProgressUpdate',broadcast:'JobProgressChanged',room:'Job',presence:'Worker'}),
 'collaboration-relay':Object.freeze({kind:'event',command:'OperationSubmit',broadcast:'OperationApplied',room:'Document',presence:'Collaborator',durability:true,recovery:true}),
 'file-streaming':Object.freeze({kind:'stream',command:'FileTransferStart',broadcast:'FileTransferProgress',room:'Transfer',presence:'Peer',stream:true,recovery:true}),
 'log-ingestion':Object.freeze({kind:'stream',command:'LogIngest',broadcast:'LogIngested',room:'LogStream',presence:'Agent',stream:true,durability:true}),
 'hybrid-http-tcp':Object.freeze({kind:'rpc',command:'HybridCall',broadcast:'HybridEvent',room:'Hybrid',presence:'Client'}),
 'durable-command-bus':Object.freeze({kind:'event',command:'DurableCommandSubmit',broadcast:'DurableCommandCompleted',room:'CommandBus',presence:'Consumer',durability:true,recovery:true}),
});
export function resolveTcpStudioPreset(name='device-gateway'){return TCP_STUDIO_PRESETS[String(name)]||TCP_STUDIO_PRESETS['device-gateway'];}
export default TCP_STUDIO_PRESETS;
