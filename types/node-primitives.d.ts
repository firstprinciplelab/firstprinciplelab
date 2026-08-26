declare const process: {
  argv: string[];
  execPath: string;
  exitCode?: number;
  pid: number;
  env: Record<string, string | undefined>;
  cwd(): string;
};

declare module 'node:events' {
  export class EventEmitter {
    addListener(event: string | symbol, listener: (...args: any[]) => void): this;
    on(event: string | symbol, listener: (...args: any[]) => void): this;
    once(event: string | symbol, listener: (...args: any[]) => void): this;
    off(event: string | symbol, listener: (...args: any[]) => void): this;
    removeListener(event: string | symbol, listener: (...args: any[]) => void): this;
    removeAllListeners(event?: string | symbol): this;
    emit(event: string | symbol, ...args: any[]): boolean;
  }
}

declare module 'node:stream' {
  export class Writable {
    readonly writable: boolean;
    readonly isTTY?: boolean;
    constructor(options?: Record<string, unknown>);
    write(chunk: unknown, encoding?: string | ((error?: Error | null) => void), callback?: (error?: Error | null) => void): boolean;
    end(chunk?: unknown): this;
    once(event: string | symbol, listener: (...args: any[]) => void): this;
    on(event: string | symbol, listener: (...args: any[]) => void): this;
  }
  export class Readable {
    readonly readable: boolean;
    readonly isTTY?: boolean;
    constructor(options?: Record<string, unknown>);
    push(chunk: unknown): boolean;
    on(event: string | symbol, listener: (...args: any[]) => void): this;
    [Symbol.asyncIterator](): AsyncIterator<unknown>;
  }
}
