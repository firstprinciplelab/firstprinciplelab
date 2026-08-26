export default class Service { constructor(options?: Record<string, unknown>); start?(): Promise<this>; stop?(): Promise<this>; close?(): Promise<void>; [key: string]: any }
