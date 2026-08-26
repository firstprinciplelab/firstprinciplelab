import type { SdspaAuthorizer, SdspaPageDefinition } from './application.d.ts';

export interface SdspaRouteOptions extends Record<string, unknown> {
  application?: string;
  shell?: string;
  pageId?: string;
  title?: unknown;
  description?: string;
  props?: unknown;
  layoutData?: unknown;
  authorize?: SdspaAuthorizer;
  assets?: unknown[];
  modules?: unknown[];
  regions?: unknown[];
}

export interface SdspaFluentRouter {
  sdspa(path: string, source: string | typeof SdspaPageDefinition, options?: SdspaRouteOptions): this;
  spa(path: string, source: string | typeof SdspaPageDefinition, options?: SdspaRouteOptions): this;
  liveSpa(path: string, component: Function, options?: SdspaRouteOptions): this;
  sdspaGroup(application: string | Record<string, unknown>, options: Record<string, unknown> | ((router: this) => void), callback?: (router: this) => void): this;
  sdspaOptions(options?: SdspaRouteOptions): this;
  application(id: string): this;
  shell(id: string): this;
  title(value: unknown): this;
  description(value: string): this;
  data(value: unknown): this;
  authorize(value: SdspaAuthorizer): this;
  layout(value: string | false): this;
  transition(value: string | Record<string, unknown>): this;
  cache(value?: boolean | Record<string, unknown>): this;
  prefetch(value?: boolean | Record<string, unknown>): this;
  assets(value: unknown[]): this;
  modules(value: unknown[]): this;
  regions(value: unknown[]): this;
  name(value: string): this;
}
