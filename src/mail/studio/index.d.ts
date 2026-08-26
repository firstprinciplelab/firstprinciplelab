export type MailCategory = 'transactional' | 'notification' | 'security' | 'digest' | 'marketing' | 'system' | string;

export interface MailEnvelopeInput {
  subject?: string;
  from?: string | { address: string; name?: string };
  to?: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string | string[];
  headers?: Record<string, string>;
  tags?: string[];
  metadata?: Record<string, unknown>;
  category?: MailCategory;
  priority?: string | number;
  [key: string]: unknown;
}

export interface MailContentInput {
  view?: string;
  htmlView?: string;
  markdown?: string;
  markdownView?: string;
  textView?: string;
  subjectView?: string;
  preheaderView?: string;
  html?: string;
  text?: string;
  data?: Record<string, unknown>;
  with?: Record<string, unknown>;
  layout?: string;
  locale?: string;
  theme?: string;
  tenant?: string;
  [key: string]: unknown;
}

export interface MailVariableRule {
  type?: string;
  required?: boolean;
  nullable?: boolean;
  secret?: boolean;
  default?: unknown;
  description?: string;
  [key: string]: unknown;
}

export interface MailRenderOutput {
  ok: boolean;
  mailable?: string | null;
  category?: MailCategory | null;
  subject: string;
  preheader?: string;
  html: string;
  text: string;
  envelope: Record<string, unknown>;
  variables?: Record<string, unknown>;
  attachments?: unknown[];
  warnings?: unknown[];
  bytes?: Record<string, number>;
  metadata?: Record<string, unknown>;
  toJSON(): Record<string, unknown>;
}

export class MailEnvelope {
  constructor(input?: MailEnvelopeInput);
  toJSON(): MailEnvelopeInput;
}

export class MailContent {
  constructor(input?: MailContentInput);
  toJSON(): MailContentInput;
}

export class MailVariableContract {
  constructor(rules?: Record<string, MailVariableRule | string>);
  rules: Readonly<Record<string, MailVariableRule>>;
  validate(data?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  toJSON(): Record<string, MailVariableRule>;
}

export class Mailable {
  constructor(data?: Record<string, unknown>);
  data: Record<string, unknown>;
  envelope(): MailEnvelopeInput | Promise<MailEnvelopeInput>;
  content(): MailContentInput | Promise<MailContentInput>;
  attachments(): unknown[] | Promise<unknown[]>;
  metadata(): Record<string, unknown> | Promise<Record<string, unknown>>;
  variables(): Record<string, MailVariableRule | string> | MailVariableContract;
  category(): MailCategory;
  shouldQueue(): boolean;
  retryPolicy(): Record<string, unknown>;
  idempotencyKey(): string | null;
  tags(): string[];
  middleware(): unknown[];
  locale(): string | null;
  theme(): string | null;
  tenant(): string | null;
  expiresAt(): Date | string | number | null;
  tracking(): Record<string, unknown>;
  retention(): Record<string, unknown>;
}

export class MailRenderResult implements MailRenderOutput {
  constructor(input?: Partial<MailRenderOutput>);
  ok: boolean;
  mailable?: string | null;
  category?: MailCategory | null;
  subject: string;
  preheader?: string;
  html: string;
  text: string;
  envelope: Record<string, unknown>;
  variables?: Record<string, unknown>;
  attachments?: unknown[];
  warnings?: unknown[];
  bytes?: Record<string, number>;
  metadata?: Record<string, unknown>;
  toJSON(): Record<string, unknown>;
}

export interface MailStudioOptions {
  app?: unknown;
  root?: string;
  config?: Record<string, unknown>;
  mailManager?: unknown;
  view?: unknown;
  events?: unknown;
  logger?: unknown;
  generation?: unknown;
  mailCenter?: unknown;
  api?: Record<string, unknown>;
  enterprise?: Record<string, unknown>;
}

export class MailStudioManager {
  constructor(options?: MailStudioOptions);
  initialize(options?: Record<string, unknown>): Promise<this>;
  ready(options?: Record<string, unknown>): Promise<this>;
  canResolve(input: unknown): boolean;
  resolve(input: unknown, options?: Record<string, unknown>): Promise<unknown>;
  prepareMessage(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  render(input: unknown, options?: Record<string, unknown>): Promise<MailRenderResult>;
  renderNamed(name: string, options?: Record<string, unknown>): Promise<MailRenderResult>;
  validate(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  lint(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  preview(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  previewMatrix(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  test(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  send(input: unknown, options?: Record<string, unknown>): Promise<unknown>;
  queue(input: unknown, options?: Record<string, unknown>): Promise<unknown>;
  later(delayMs: number, input: unknown, options?: Record<string, unknown>): Promise<unknown>;
  sendBatch(name: string, records: AsyncIterable<unknown> | Iterable<unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  list(options?: Record<string, unknown>): Promise<unknown[]>;
  stories(mailable?: string | null): Promise<unknown[]>;
  variables(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  templates(options?: Record<string, unknown>): Promise<unknown[]>;
  templateGraph(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  buildManifest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  verifyManifest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  compatibility(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  testSnapshots(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  optimize(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  providers(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  metrics(options?: Record<string, unknown>): Record<string, unknown> | string;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  clear(): Promise<Record<string, unknown>>;
  startServer(options?: Record<string, unknown>): Promise<MailStudioServer>;
  close(): Promise<void>;
  safeConfig(): Record<string, unknown>;
}

export class MailableRegistry { constructor(options?: Record<string, unknown>); discover(options?: Record<string, unknown>): Promise<unknown[]>; list(): unknown[]; resolve(name: string): Promise<unknown>; }
export class MailStoryLoader { constructor(options?: Record<string, unknown>); list(mailable?: string | null): Promise<unknown[]>; load(mailable: string, story?: string, context?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailManifestManager { constructor(options?: Record<string, unknown>); build(options?: Record<string, unknown>): Promise<Record<string, unknown>>; verify(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailViewRenderer { constructor(options?: Record<string, unknown>); render(input: unknown, options?: Record<string, unknown>): Promise<MailRenderResult>; }
export class MailTextRenderer { constructor(options?: Record<string, unknown>); render(html: string, options?: Record<string, unknown>): string; }
export class MailCssInliner { constructor(options?: Record<string, unknown>); inline(html: string, css?: string, options?: Record<string, unknown>): Record<string, unknown>; }
export class MailPreviewManager { constructor(options?: Record<string, unknown>); preview(input: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailStudioServer { constructor(options?: Record<string, unknown>); start(options?: Record<string, unknown>): Promise<this>; address(): unknown; close(): Promise<void>; }
export class MailGenerator { constructor(options?: Record<string, unknown>); makeMail(name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailQueueOperations { constructor(options?: Record<string, unknown>); stats(): Record<string, unknown>; list(options?: Record<string, unknown>): Promise<Record<string, unknown>>; failed(options?: Record<string, unknown>): Promise<Record<string, unknown>>; retry(id: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; forget(id: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; prune(options?: Record<string, unknown>): Promise<Record<string, unknown>>; once(options?: Record<string, unknown>): Promise<Record<string, unknown>>; work(options?: Record<string, unknown>): Promise<void>; }
export class MailDnsInspector { constructor(options?: Record<string, unknown>); check(domain: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; makeDkim(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailSuppressionOperations { constructor(options?: Record<string, unknown>); add(email: string, reason?: string, meta?: Record<string, unknown>): Promise<unknown>; remove(email: string, meta?: Record<string, unknown>): Promise<unknown>; check(email: string): Promise<Record<string, unknown>>; list(): Promise<unknown[]>; }
export class MailCenterOperations { constructor(options?: Record<string, unknown>); doctor(): Promise<Record<string, unknown>>; stats(): Promise<Record<string, unknown>>; }
export class MailEventBridge { constructor(options?: Record<string, unknown>); emit(name: string, payload?: Record<string, unknown>): Promise<void>; }
export class MailLintReport { constructor(options?: Record<string, unknown>); toJSON(): Record<string, unknown>; }
export class MailVariableValidator { constructor(options?: Record<string, unknown>); validate(contract: unknown, data?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailTemplateValidator { constructor(options?: Record<string, unknown>); validate(result: MailRenderResult, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailDeliverabilityValidator { constructor(options?: Record<string, unknown>); validate(result: MailRenderResult, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class MailCompatibilityAnalyzer { constructor(options?: Record<string, unknown>); analyze(result: MailRenderResult, options?: Record<string, unknown>): Record<string, unknown>; }
export class MailSnapshotManager { constructor(options?: Record<string, unknown>); compare(name: string, result: MailRenderResult, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }

export function createMailStudio(options?: MailStudioOptions): MailStudioManager;
export function createMailStudioCommands(studio: MailStudioManager, options?: Record<string, unknown>): unknown[];
export function registerMailStudioCommands(app: unknown, studio: MailStudioManager, options?: Record<string, unknown>): unknown[];

declare const api: {
  createMailStudio: typeof createMailStudio;
  MailStudioManager: typeof MailStudioManager;
  Mailable: typeof Mailable;
  MailEnvelope: typeof MailEnvelope;
  MailContent: typeof MailContent;
  MailVariableContract: typeof MailVariableContract;
};
export default api;
