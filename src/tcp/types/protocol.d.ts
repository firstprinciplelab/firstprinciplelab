export declare const FRAME_TYPE: Readonly<{ JSON: 1; BINARY: 2; CONTROL: 3; COMPRESSED_JSON: 4; STREAM: 5; ERROR: 6 }>;
export declare const HEADER_SIZE: 5;
export declare const PROTOCOL_VERSION: Readonly<Record<string, number>>;
export declare const CAPABILITY: Readonly<Record<string, string>>;
export declare const V3_MAGIC: number;
export declare function frameMessage(payload: unknown, type?: number): [Uint8Array, Uint8Array];
export declare function unframe(buffer: Uint8Array, offset?: number, options?: { maxFrameSize?: number }): any;
export declare class FrameParser { constructor(options?: Record<string, unknown>); push(chunk: Uint8Array): number; reset(): void; readonly bufferedBytes: number; snapshot?(): Record<string, unknown>; }
export declare class ProtocolNegotiator { constructor(options?: Record<string, unknown>); hello(extra?: Record<string, unknown>): Record<string, unknown>; negotiate(peer?: Record<string, unknown>): Record<string, unknown>; }
export declare class CapabilityRegistry { constructor(capabilities?: Iterable<string>); add(name: string): this; has(name: string): boolean; values(): string[]; negotiate(peer?: Iterable<string>): string[]; }
export declare class CodecRegistry { register(codec: any, options?: Record<string, unknown>): this; get(name: string): any; encode(name: string, value: unknown): Promise<Uint8Array>; decode(name: string, value: Uint8Array): Promise<unknown>; names(): string[]; }
export declare class JsonCodec { name: 'json'; encode(value: unknown): Uint8Array; decode(value: Uint8Array): unknown; }
export declare class BinaryCodec { name: 'binary'; encode(value: unknown): Uint8Array; decode(value: Uint8Array): Uint8Array; }
export declare class TextCodec { name: 'text'; encode(value: unknown): Uint8Array; decode(value: Uint8Array): string; }
export declare class BsonCodec { constructor(bson: any); name: 'bson'; encode(value: unknown): Uint8Array; decode(value: Uint8Array): unknown; }
export declare class CompressionRegistry { register(name: string, implementation: any, options?: { replace?: boolean }): this; has(name: string): boolean; names(): string[]; compress(name: string, value: Uint8Array, options?: Record<string, unknown>): Promise<Uint8Array>; decompress(name: string, value: Uint8Array, options?: Record<string, unknown>): Promise<Uint8Array>; }
export declare class CompressionBudget { constructor(options?: Record<string, unknown>); run<T>(operation: () => Promise<T> | T): Promise<T>; snapshot(): Record<string, unknown>; }
export declare class V3FrameParser { constructor(options?: Record<string, unknown>); push(chunk: Uint8Array): number; reset?(): void; }
export declare class FrameWriter { static encode(payload: Uint8Array, options?: Record<string, unknown>): Uint8Array; }
export declare class StreamRegistry { constructor(options?: Record<string, unknown>); open(id?: number | string, metadata?: unknown): any; get(id: number | string): any; close(id: number | string): boolean; cancel(id: number | string, reason?: unknown): boolean; snapshot(): Record<string, unknown>; }
export { MessageParser } from './client.js';
