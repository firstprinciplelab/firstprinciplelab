export type LiveDefinitionType = 'component' | 'form' | 'page' | 'layout' | 'nested' | 'stream' | 'upload' | 'collaboration' | 'wizard' | 'compound';
export type LiveStatePolicy = 'ephemeral' | 'session' | 'persistent' | 'clustered';
export type LiveStateOwner = 'server' | 'hybrid';

export interface LiveDefinitionInput {
  name: string;
  id?: string;
  key?: string;
  type?: LiveDefinitionType;
  version?: string;
  source?: string;
  view?: string;
  viewFormat?: 'rnv' | 'markdown';
  stateOwner?: LiveStateOwner;
  state?: LiveStatePolicy;
  props?: Record<string, unknown>;
  actions?: Record<string, unknown>;
  listeners?: Record<string, unknown>;
  children?: unknown[];
  variables?: Record<string, unknown>;
  room?: Record<string, unknown>;
  broadcast?: Record<string, unknown>;
  companion?: Record<string, unknown>;
  security?: Record<string, unknown>;
}

export class LiveVariableContract {
  constructor(fields?: Record<string, unknown>, options?: Record<string, unknown>);
  validate(input?: Record<string, unknown>, options?: { redact?: boolean }): { ok: boolean; value: Record<string, unknown>; errors: unknown[]; bytes: number };
  describe(): Record<string, unknown>;
}

export class LiveComponentDefinition {
  constructor(input: LiveDefinitionInput);
  readonly name: string;
  readonly id: string;
  readonly key: string;
  readonly type: LiveDefinitionType;
  readonly state: LiveStatePolicy;
  readonly stateOwner: LiveStateOwner;
  toJSON(): Record<string, unknown>;
}
export class LiveFormDefinition extends LiveComponentDefinition {}
export class LivePageDefinition extends LiveComponentDefinition {}
export class LiveLayoutDefinition extends LiveComponentDefinition {}
export class LiveApplicationDefinition { constructor(input?: Record<string, unknown>); toJSON(): Record<string, unknown>; }
export class LiveStoryDefinition { constructor(input?: Record<string, unknown>); toJSON(): Record<string, unknown>; }

export class LiveDefinitionRegistry {
  constructor(options?: Record<string, unknown>);
  register(input: LiveDefinitionInput | LiveComponentDefinition, options?: { replace?: boolean }): LiveComponentDefinition;
  discover(options?: { refresh?: boolean }): Promise<LiveComponentDefinition[]>;
  list(options?: { type?: LiveDefinitionType; tag?: string }): LiveComponentDefinition[];
  get(identity: string): LiveComponentDefinition;
  has(identity: string): boolean;
}

export class LiveStoryLoader { constructor(options?: Record<string, unknown>); list(component?: string | null, options?: Record<string, unknown>): Promise<LiveStoryDefinition[]>; get(component: string, story?: string): Promise<LiveStoryDefinition>; }
export class LiveManifestManager { build(options?: Record<string, unknown>): Promise<Record<string, unknown>>; write(options?: Record<string, unknown>): Promise<Record<string, unknown>>; verify(options?: Record<string, unknown>): Promise<Record<string, unknown>>; diff(): Promise<Record<string, unknown>>; }
export class LiveGenerator { constructor(options?: Record<string, unknown>); plan(name: string, options?: Record<string, unknown>): Record<string, unknown>; execute(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class LivePreviewManager { render(component: string, story?: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; write(component: string, story?: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class LiveStudioServer { start(options?: { signal?: AbortSignal }): Promise<Record<string, unknown>>; close(): Promise<void>; address(): Record<string, unknown>; }
export class LiveStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly registry: LiveDefinitionRegistry;
  readonly stories: LiveStoryLoader;
  readonly manifest: LiveManifestManager;
  readonly generator: LiveGenerator;
  readonly preview: LivePreviewManager;
  boot(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  validate(identity?: string | null, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  studio(options?: Record<string, unknown>): LiveStudioServer;
  close(): Promise<void>;
}

export function createLiveStudio(options?: Record<string, unknown>): LiveStudioManager;
export function createLiveStudioCommands(options?: Record<string, unknown>): unknown[];
export function installLiveStudio(app: unknown, options?: Record<string, unknown>): LiveStudioManager | null;
export const LIVE_STUDIO_VERSION: string;
export const LIVE_STUDIO_SCHEMA_VERSION: number;
export default createLiveStudio;
