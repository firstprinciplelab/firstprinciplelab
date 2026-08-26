export type TcpDefinitionKind = 'application'|'operation'|'rpc'|'command'|'event'|'broadcast'|'stream'|'room'|'presence'|'contract'|'durability'|'recovery'|'codec'|'client-application'|'integration'|'story'|'scenario'|'fixture';
export interface TcpAcknowledgementContract { readonly mode:'none'|'optional'|'required'; readonly timeoutMs:number; }
export interface TcpOperationShape { readonly kind:TcpDefinitionKind; readonly id:string; readonly version:string; readonly operationKind:'rpc'|'event'; readonly direction:'client-to-server'|'server-to-client'; readonly method:string|null; readonly path:string|null; readonly event:string|null; readonly acknowledgement:Readonly<TcpAcknowledgementContract>; readonly maxPayloadBytes:number; readonly maxResponseBytes:number; readonly timeoutMs:number; readonly codec:string; }
export declare class TcpDefinition { static kind:TcpDefinitionKind; static id:string|null; static version:string; static describe():Readonly<Record<string,unknown>>; }
export declare class TcpOperationDefinition extends TcpDefinition { static operationKind:'rpc'|'event'; static direction:'client-to-server'|'server-to-client'; static method:string|null; static path:string|null; static event:string|null; static acknowledgement:Readonly<TcpAcknowledgementContract>; static describe():Readonly<TcpOperationShape>; static registerServer(router:unknown,handler?:unknown):unknown; }
export declare class TcpRpcDefinition extends TcpOperationDefinition {}
export declare class TcpCommandDefinition extends TcpOperationDefinition {}
export declare class TcpEventDefinition extends TcpOperationDefinition {}
export declare class TcpBroadcastDefinition extends TcpOperationDefinition {}
export declare class TcpApplicationDefinition extends TcpDefinition {}
export declare class ClientTcpApplicationDefinition extends TcpDefinition {}
export declare class TcpStreamDefinition extends TcpDefinition {}
export declare class TcpRoomDefinition extends TcpDefinition {}
export declare class TcpPresenceDefinition extends TcpDefinition {}
export declare class TcpContractDefinition extends TcpDefinition {}
export declare class TcpDurabilityDefinition extends TcpDefinition {}
export declare class TcpRecoveryDefinition extends TcpDefinition {}
export declare class TcpCodecDefinition extends TcpDefinition {}
export declare class TcpIntegrationDefinition extends TcpDefinition {}
export declare class TcpStoryDefinition extends TcpDefinition {}
export declare class TcpScenarioDefinition extends TcpStoryDefinition {}
export declare class TcpFixtureDefinition extends TcpStoryDefinition {}
export declare class TcpStudioManager { constructor(options?:Record<string,unknown>); boot(context?:Record<string,unknown>):Promise<this>; close():Promise<void>; doctor(options?:Record<string,unknown>):Promise<Record<string,unknown>>; catalog(kind?:TcpDefinitionKind|null):Promise<readonly Record<string,unknown>[]>; show(id:string,kind?:TcpDefinitionKind|null):Promise<Record<string,unknown>>; contract():Promise<Record<string,unknown>>; clientManifest():Promise<Record<string,unknown>>; parity():Promise<Record<string,unknown>>; validate(options?:Record<string,unknown>):Promise<Record<string,unknown>>; generate(kind:string,name:string,options?:Record<string,unknown>):Promise<Record<string,unknown>>; simulate(type:string,options?:Record<string,unknown>):Promise<Record<string,unknown>>; release(options?:Record<string,unknown>):Promise<Record<string,unknown>>; }
export declare function installTcpStudio(app:unknown,options?:Record<string,unknown>):TcpStudioManager;
export declare function createTcpStudio(options?:Record<string,unknown>):TcpStudioManager;
export declare function createTcpStudioCommands(manager:TcpStudioManager):unknown[];
