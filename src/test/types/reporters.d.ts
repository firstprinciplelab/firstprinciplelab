export interface ResultEvent<T = unknown> {
  schemaVersion: number;
  runId: string;
  projectId: string;
  workerId: string | number | null;
  fileId: string | null;
  suiteId: string | null;
  testId: string | null;
  attempt: number | null;
  seed: string | null;
  sequence: number;
  timestamp: string;
  monotonicTime: number;
  type: string;
  payload: T;
}
export interface Reporter { handle?(event: ResultEvent): void | Promise<void>; dispose?(): void | Promise<void> }
export declare class BaseReporter implements Reporter { constructor(options?: Record<string, unknown>); handle(event: ResultEvent): void | Promise<void>; dispose(): void | Promise<void> }
export declare class SpecReporter extends BaseReporter {}
export declare class DotReporter extends BaseReporter {}
export declare class TapReporter extends BaseReporter {}
export declare class JsonReporter extends BaseReporter {}
export declare class NdjsonReporter extends BaseReporter {}
export declare class JUnitReporter extends BaseReporter {}
export declare class HtmlReporter extends BaseReporter {}
export declare class SummaryReporter extends BaseReporter {}
export declare class ReporterBus {
  static create(configuration: object): Promise<ReporterBus>;
  attach(eventBus: unknown): this;
  takeErrors(): Array<{ reporter: string; error: unknown }>;
  dispose(): Promise<void>;
}
export declare function createTerminalStyler(configuration: object, stream?: { isTTY?: boolean; write(chunk: string | Uint8Array): unknown }): Promise<Record<string, unknown>>;
