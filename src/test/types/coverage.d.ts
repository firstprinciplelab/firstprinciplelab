export interface CoverageSummary {
  lines: number;
  functions: number;
  ranges: number;
  coveredLines: number;
  totalLines: number;
  coveredFunctions: number;
  totalFunctions: number;
  coveredRanges: number;
  totalRanges: number;
}
export interface CoverageFileReport { file: string; summary: CoverageSummary; uncoveredLines: number[] }
export interface CoverageReport { schemaVersion: number; summary: CoverageSummary; files: CoverageFileReport[] }
export declare class V8CoverageSession { started: boolean; start(): Promise<this>; stop(): Promise<unknown> }
export declare class CoverageMerger {
  constructor(configuration: object);
  add(coverage: unknown): void;
  report(): Promise<CoverageReport>;
  checkThresholds(report: CoverageReport): { ok: boolean; failures: unknown[] };
  write(report: CoverageReport): Promise<void>;
}
export declare function formatCoverageText(report: CoverageReport): string;
export declare function formatCoverageHtml(report: CoverageReport): string;
export declare function formatLcov(report: CoverageReport): string;
