export interface CodeHighlighterManifest { readonly schemaVersion: 1; readonly buildId: string; readonly bytes: number; readonly languages: readonly unknown[]; readonly themes: readonly unknown[]; readonly definitions: readonly unknown[]; }
export declare class CodeHighlighterEnterpriseStudioManager { constructor(options?: Record<string, unknown>); doctor(): Promise<Record<string, unknown>>; snapshot(): Promise<Record<string, unknown>>; execute(name: string, input?: Record<string, unknown>, context?: Record<string, unknown>): Promise<unknown>; close(): Promise<void>; }
export declare class CodeHighlighterGenerator { constructor(options?: Record<string, unknown>); generate(kind: string, name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export declare class CodeDefinitionRegistry { constructor(options?: Record<string, unknown>); all(kind?: string | null): readonly unknown[]; get(id: string, kind?: string | null): unknown; discover(): Promise<Record<string, unknown>>; }
export declare class CodeHighlighterManifestManager { build(context?: Record<string, unknown>): Promise<CodeHighlighterManifest>; write(manifest: CodeHighlighterManifest): Promise<Record<string, unknown>>; verify(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export declare function installCodeHighlighterEnterpriseStudio(app: unknown, options?: Record<string, unknown>): CodeHighlighterEnterpriseStudioManager;
export declare function createCodeHighlighterEnterpriseStudio(options?: Record<string, unknown>): CodeHighlighterEnterpriseStudioManager;
export declare function createCodeHighlighterEnterpriseCommandClasses(): Array<new (app: unknown, studio?: CodeHighlighterEnterpriseStudioManager) => unknown>;
export declare const CODE_HIGHLIGHTER_ENTERPRISE_COMMAND_SPECS: readonly Readonly<{signature: string; description: string; boot: string}>[];
export declare class CodeVariableContract { constructor(name: string, rule?: Record<string, unknown> | string); validate(value: unknown): readonly unknown[]; }
export declare class CodeLanguageDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class CodeThemeDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class CodeComponentDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class CodePresetDefinition { static describe(): Readonly<Record<string, unknown>>; }
