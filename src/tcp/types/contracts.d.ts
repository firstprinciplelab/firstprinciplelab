export declare class Skin { onConnection(socket: any, server?: any, context?: any): any; onData(socket: any, chunk: Uint8Array, context?: any): any; }
export declare class Codec { name: string; encode(value: unknown): Uint8Array | Promise<Uint8Array>; decode(value: Uint8Array): unknown | Promise<unknown>; }
export declare class ClusterTransport { publish(type: string, payload: unknown, options?: Record<string, unknown>): any; close(): any; }
export declare class MessageStore { append(message: unknown): Promise<any>; read(options?: Record<string, unknown>): Promise<any[]>; ack(id: string): Promise<any>; }
export declare class Middleware { handle(context: unknown, next: () => Promise<any>): Promise<any>; }
