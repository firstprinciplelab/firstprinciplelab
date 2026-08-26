import type { ServiceInstanceInput, UnknownRecord } from './index.js';
export class FakeServiceRegistry {
  constructor(instances?: ServiceInstanceInput[], options?: UnknownRecord);
  register(instance: ServiceInstanceInput): Promise<unknown>;
  list(service: string, options?: UnknownRecord): Promise<unknown[]>;
  close(): Promise<void>;
}
export class FaultInjectingTransport {
  constructor(adapter: unknown, options?: UnknownRecord);
  call(instance: unknown, envelope: unknown, options?: UnknownRecord): Promise<unknown>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}
