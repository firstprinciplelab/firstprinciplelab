/**
 * Minimal structural Node.js type surface used by RawNode Axios declarations.
 * It intentionally avoids a runtime or development dependency on @types/node.
 * When an application already includes @types/node these interfaces merge with
 * the richer upstream declarations.
 */
declare module 'node:buffer' {
  export interface Buffer extends Uint8Array {
    toString(encoding?: string, start?: number, end?: number): string;
    equals(otherBuffer: Uint8Array): boolean;
    subarray(start?: number, end?: number): Buffer;
  }
}

declare module 'node:stream' {
  export interface Readable extends AsyncIterable<unknown> {
    readonly readable?: boolean;
    pipe<T>(destination: T, options?: { end?: boolean }): T;
    destroy(error?: Error): this;
    on(event: string | symbol, listener: (...args: unknown[]) => void): this;
    once(event: string | symbol, listener: (...args: unknown[]) => void): this;
    off(event: string | symbol, listener: (...args: unknown[]) => void): this;
  }

  export interface Writable {
    readonly writable?: boolean;
    write(chunk: unknown, encoding?: string, callback?: (error?: Error | null) => void): boolean;
    end(chunk?: unknown, encoding?: string, callback?: () => void): this;
    destroy(error?: Error): this;
    on(event: string | symbol, listener: (...args: unknown[]) => void): this;
    once(event: string | symbol, listener: (...args: unknown[]) => void): this;
    off(event: string | symbol, listener: (...args: unknown[]) => void): this;
  }
}

interface SymbolConstructor {
  readonly asyncDispose: unique symbol;
}
