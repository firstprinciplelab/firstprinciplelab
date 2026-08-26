'use strict';

/**
 * Isolated bridge for the additive Editor Enterprise layer.
 *
 * Prefer the public package export once it is published. The fallback matches
 * the current RawNode monorepo layout when this application is copied to the
 * framework root. Keeping this bridge in one file prevents internal paths from
 * spreading through application code.
 */
let Enterprise;
try {
  Enterprise = await import('rawnode/editor/enterprise');
} catch (publicError) {
  try {
    const fallback = new URL('../../../src/editor/enterprise/index.js', import.meta.url).href;
    Enterprise = await import(fallback);
  } catch (internalError) {
    throw new AggregateError(
      [publicError, internalError],
      'RawNode Editor Enterprise is unavailable. Publish rawnode/editor/enterprise or install src/editor/enterprise.',
    );
  }
}

export const CommentService = Enterprise.CommentService;
export const EditorialWorkflow = Enterprise.EditorialWorkflow;
export const EditorTransaction = Enterprise.EditorTransaction;
export const RebaseEngine = Enterprise.RebaseEngine;
export const createEditorEnterprise = Enterprise.createEditorEnterprise;
export const createProtocolEnvelope = Enterprise.createProtocolEnvelope;
export const registerEditorRealtimeRoutes = Enterprise.registerEditorRealtimeRoutes;

export default Enterprise;
