import type { ColorsRuntime, RenderOptions } from './index.js';

export interface RendererOptions {
  runtime?: ColorsRuntime;
  security?: unknown;
  resolveStyle?: (style: unknown) => unknown;
}

export interface Renderer<T = string> {
  render(value: unknown, options?: RenderOptions & Record<string, unknown>): T;
}

export class AnsiRenderer implements Renderer<string> {
  constructor(runtimeOrOptions?: ColorsRuntime | RendererOptions);
  render(value: unknown, options?: RenderOptions & { sanitize?: boolean }): string;
}

export class PlainRenderer implements Renderer<string> {
  constructor(runtimeOrOptions?: ColorsRuntime | RendererOptions);
  render(value: unknown, options?: RenderOptions & { sanitize?: boolean }): string;
}

export class HtmlRenderer implements Renderer<string> {
  constructor(runtimeOrOptions?: ColorsRuntime | RendererOptions);
  render(value: unknown, options?: RenderOptions & { sanitize?: boolean }): string;
}

export interface RenderToken {
  type: 'text' | 'style' | 'link' | 'unknown';
  value?: string;
  url?: string | null;
  style?: unknown[];
  children?: RenderToken[];
  trustedAnsi?: boolean;
}

export class TokenRenderer implements Renderer<RenderToken[]> {
  constructor(runtimeOrOptions?: ColorsRuntime | RendererOptions);
  render(value: unknown, options?: RenderOptions & { sanitize?: boolean }): RenderToken[];
}
