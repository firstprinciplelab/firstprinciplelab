import type { LiveResolvedProps } from './props.js';

export type LiveTreeNodeStatus = 'mounting' | 'mounted' | 'rendering' | 'error' | 'disposing' | 'disposed';
export type LiveTreeOperationType = 'replace' | 'remove';

export interface LiveTreeIdentity {
  userHash?: string | null;
  tenantId?: string | null;
}

export interface LiveTreeRegistryOptions {
  maxTrees?: number;
  maxNodesPerTree?: number;
  maxChildrenPerComponent?: number;
  maxDepth?: number;
  maxSnapshotNodes?: number;
  maxSnapshotBytes?: number | string;
  ttlMs?: number;
  strictKeys?: boolean;
  logger?: Console | Record<string, (...args: unknown[]) => unknown>;
  metrics?: unknown;
  clock?: () => number;
}

export interface LiveTreeNode {
  id: string;
  treeId: string;
  rootId: string;
  parentId: string | null;
  name: string;
  key: string;
  path: string;
  depth: number;
  rootTag: string;
  generation: number;
  componentRevision: number;
  propsRevision: string | null;
  publicPropsRevision: string | null;
  stateRevision: string | null;
  renderRevision: number;
  childIds: Set<string>;
  props: Record<string, unknown>;
  publicProps: Record<string, unknown>;
  protectedProps: Record<string, unknown>;
  sensitiveProps: readonly string[];
  state: unknown;
  html: string | null;
  snapshot: Record<string, unknown> | null;
  signature: string | null;
  status: LiveTreeNodeStatus;
}

export interface LiveTreeOperation {
  readonly type: LiveTreeOperationType;
  readonly treeId: string;
  readonly treeGeneration?: number;
  readonly componentId: string;
  readonly componentName: string;
  readonly componentKey: string;
  readonly parentId: string | null;
  readonly depth?: number;
  readonly revision?: number;
  readonly propsRevision?: string | null;
  readonly stateRevision?: string | null;
  readonly renderRevision?: number;
  readonly html?: string;
  readonly data?: unknown;
  readonly snapshot?: Record<string, unknown>;
  readonly signature?: string;
  readonly checksum?: string;
}

export interface LiveTreeRenderResult {
  readonly treeId: string;
  readonly rootId: string;
  readonly treeGeneration: number;
  readonly componentId: string;
  readonly childOperations: readonly LiveTreeOperation[];
  readonly manifest: Readonly<Record<string, unknown>>;
}

export class LiveTreeError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly details: unknown;
}

export const LIVE_TREE_NODE_STATUS: Readonly<Record<string, LiveTreeNodeStatus>>;

export class LiveComponentTreeRegistry {
  constructor(options?: LiveTreeRegistryOptions);
  readonly maxTrees: number;
  readonly maxNodesPerTree: number;
  readonly maxChildrenPerComponent: number;
  readonly maxDepth: number;
  readonly maxSnapshotNodes: number;
  readonly maxSnapshotBytes: number;
  readonly ttlMs: number;
  readonly strictKeys: boolean;
  beginRender(input?: Record<string, unknown>): LiveTreeRenderSession;
  getTree(treeId: string): Record<string, unknown> | null;
  getNode(componentId: string, treeId?: string | null): LiveTreeNode | null;
  find(componentId: string): LiveTreeNode | null;
  adoptVerifiedSnapshot(snapshot: Record<string, unknown>, options?: Record<string, unknown>): LiveTreeNode | null;
  disposeNode(componentId: string, reason?: string, options?: Record<string, unknown>): Promise<boolean>;
  disposeTree(treeId: string, reason?: string): Promise<boolean>;
  prune(now?: number): number;
  snapshot(options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  close(): Promise<void>;
}

export class LiveTreeRenderSession {
  constructor(registry: LiveComponentTreeRegistry, tree: Record<string, unknown>, options?: Record<string, unknown>);
  readonly tree: Record<string, unknown>;
  readonly targetNode: LiveTreeNode | null;
  mountTarget(options?: Record<string, unknown>): LiveTreeNode;
  beginNode(node: LiveTreeNode): LiveTreeNode;
  resolveChild(
    parent: LiveTreeNode,
    name: string,
    propsResult: LiveResolvedProps,
    options?: Record<string, unknown>,
  ): Record<string, unknown> & { node: LiveTreeNode; created: boolean; propsChanged: boolean; canReuseHtml: boolean };
  commitChildProps(relationship: Record<string, unknown>, propsResult: LiveResolvedProps): Record<string, unknown>;
  markRendered(node: LiveTreeNode, result?: Record<string, unknown>, options?: Record<string, unknown>): LiveTreeNode;
  reuseChild(node: LiveTreeNode): string;
  abort(reason?: string): Promise<boolean>;
  complete(): Promise<LiveTreeRenderResult>;
  result(): LiveTreeRenderResult;
}
