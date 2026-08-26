'use strict';

import { css as legacyCss } from '../reactive/libs/css.js';
import { createReactiveStyle } from './runtime/ReactiveStyleRuntime.js';
import { styleRegistry } from './runtime/StyleRegistry.js';
import { setStyleScheduler, flushStyleWrites, styleSchedulerSnapshot, subscribeStyleScheduler } from './runtime/StyleScheduler.js';
import { TokenRuntime, createTokens } from './design/TokenRuntime.js';
import { recipe } from './design/RecipeRuntime.js';
import { atomic } from './design/AtomicRuntime.js';
import { ThemeController, createThemeController } from './design/ThemeController.js';
import { DesignSystemWorkbench } from './design/DesignSystemWorkbench.js';
import * as environment from './runtime/EnvironmentSignals.js';
import { containerQuery } from './runtime/ContainerQueries.js';
import * as motion from './runtime/Motion.js';
import { MotionTimeline, timeline } from './runtime/MotionTimeline.js';
import { HotCssClient } from './hot/HotCssClient.js';
import { CssCoverageProfiler } from './coverage/CssCoverageProfiler.js';
import { CssRuntimeProfiler } from './profiling/CssRuntimeProfiler.js';
import { BrowserCascadeTracer } from './studio/BrowserCascadeTracer.js';
import { CssElementPicker } from './studio/CssElementPicker.js';
import { CssStudioRuntime } from './studio/CssStudioRuntime.js';
import { TransitionRegistry, transitionRegistry } from './transitions/TransitionRegistry.js';
import { TransitionCoordinator, createTransitionCoordinator } from './transitions/TransitionCoordinator.js';

// V4 browser Style Intelligence and patch reconciliation.
import { BrowserStyleIR } from './intelligence/BrowserStyleIR.js';
import { StylePatchClient } from './intelligence/StylePatchClient.js';
import { StyleQueryClient } from './intelligence/StyleQueryClient.js';
import { BrowserProvenanceGraph } from './intelligence/BrowserProvenanceGraph.js';

// V4 semantic adaptation, visual continuity, collaboration, quality, delivery.
import { BrowserAdaptiveContext } from './adaptive/AdaptiveContext.js';
import { AdaptiveStateRuntime } from './adaptive/AdaptiveStateRuntime.js';
import { AdaptiveRecipeRuntime } from './adaptive/AdaptiveRecipeRuntime.js';
import { AdaptiveTokenRuntime } from './adaptive/AdaptiveTokenRuntime.js';
import { ContentDensityRuntime } from './adaptive/ContentDensityRuntime.js';
import { VisualTransitionRuntime } from './continuity/VisualTransitionRuntime.js';
import { DesignCollaborationClient } from './collaboration/DesignCollaborationClient.js';
import { VisualContractRuntime } from './quality/VisualContractRuntime.js';
import { DifferentialCssClient } from './delivery/DifferentialCssClient.js';

export function css(strings, ...values) {
  if (Array.isArray(strings) && strings.raw) return createReactiveStyle(strings, values, {});
  const options = strings && typeof strings === 'object' ? strings : {};
  return (template, ...interpolations) => createReactiveStyle(template, interpolations, options);
}

css.sheet = (strings, ...values) => Array.isArray(strings) && strings.raw
  ? createReactiveStyle(strings, values, { constructable: true })
  : (template, ...interpolations) => createReactiveStyle(template, interpolations, { ...(strings || {}), constructable: true });
css.global = (strings, ...values) => Array.isArray(strings) && strings.raw
  ? createReactiveStyle(strings, values, { scope: false })
  : (template, ...interpolations) => createReactiveStyle(template, interpolations, { ...(strings || {}), scope: false });
css.scope = (options = {}) => (strings, ...values) => createReactiveStyle(strings, values, { ...options, scope: true });
css.legacy = legacyCss;
css.registry = styleRegistry;
css.tokens = (options = {}) => createTokens(options);
css.recipe = recipe;
css.atomic = atomic;
css.theme = (options = {}) => createThemeController(options);
css.environment = environment;
css.containerQuery = containerQuery;
css.motion = { ...motion, MotionTimeline, timeline };
css.transitions = transitionRegistry;

export {
  legacyCss,
  createReactiveStyle,
  styleRegistry,
  setStyleScheduler,
  flushStyleWrites,
  styleSchedulerSnapshot,
  subscribeStyleScheduler,
  TokenRuntime,
  createTokens,
  recipe,
  atomic,
  ThemeController,
  createThemeController,
  DesignSystemWorkbench,
  environment,
  containerQuery,
  motion,
  MotionTimeline,
  timeline,
  HotCssClient,
  CssCoverageProfiler,
  CssRuntimeProfiler,
  BrowserCascadeTracer,
  CssElementPicker,
  CssStudioRuntime,
  TransitionRegistry,
  transitionRegistry,
  TransitionCoordinator,
  createTransitionCoordinator,
  BrowserStyleIR,
  StylePatchClient,
  StyleQueryClient,
  BrowserProvenanceGraph,
  BrowserAdaptiveContext,
  AdaptiveStateRuntime,
  AdaptiveRecipeRuntime,
  AdaptiveTokenRuntime,
  ContentDensityRuntime,
  VisualTransitionRuntime,
  DesignCollaborationClient,
  VisualContractRuntime,
  DifferentialCssClient,
};

export * from './runtime/EnvironmentSignals.js';
export * from './runtime/ContainerQueries.js';
export * from './runtime/Motion.js';
export * from './runtime/MotionTimeline.js';
export * from './runtime/StyleRegistry.js';
export * from './runtime/StyleScheduler.js';
export * from './design/TokenRuntime.js';
export * from './design/RecipeRuntime.js';
export * from './design/AtomicRuntime.js';
export * from './design/ThemeController.js';
export * from './design/DesignSystemWorkbench.js';
export * from './coverage/CssCoverageProfiler.js';
export * from './profiling/CssRuntimeProfiler.js';
export * from './transitions/TransitionRegistry.js';
export * from './transitions/TransitionCoordinator.js';
export * from './hot/HotCssClient.js';
export * from './studio/BrowserCascadeTracer.js';
export * from './studio/CssElementPicker.js';
export * from './studio/CssStudioRuntime.js';
export * from './studio/CssStudioElement.js';
export * from './studio/VisualOverlayElement.js';
export * from './studio/TokenCanvasElement.js';
export * from './studio/ResponsiveMatrixElement.js';
export * from './studio/StyleTimeTravelElement.js';
export * from './studio/DesignReleaseElement.js';
export * from './studio/CssIntelligenceStudioElement.js';
export * from './intelligence/BrowserStyleIR.js';
export * from './intelligence/StylePatchQueue.js';
export * from './intelligence/StylePatchReconciler.js';
export * from './intelligence/StylePatchClient.js';
export * from './intelligence/StyleQueryClient.js';
export * from './intelligence/BrowserProvenanceGraph.js';
export * from './adaptive/index.js';
export * from './continuity/index.js';
export * from './collaboration/index.js';
export * from './quality/index.js';
export * from './delivery/index.js';
export * from './integrations/index.js';

const config = globalThis.__RAWNODE_CSS_CONFIG__ || {};
const browser = typeof globalThis.document !== 'undefined';
const studio = new CssStudioRuntime({ autoTransitions: config.transitions?.autoStart === true }).start();
const themeController = browser ? createThemeController({}) : null;
const hot = browser ? new HotCssClient() : null;

const styleIR = browser ? new BrowserStyleIR({ registry: styleRegistry, ...(config.intelligence || {}) }) : null;
const styleQuery = styleIR ? new StyleQueryClient({ ir: styleIR }) : null;
const provenance = browser ? new BrowserProvenanceGraph({ query: styleQuery, registry: styleRegistry }) : null;
const patchClient = browser ? new StylePatchClient({ registry: styleRegistry, ...(config.patches || {}) }) : null;
if (patchClient && config.patches?.autoStart === true) patchClient.start();

const adaptiveContext = browser ? new BrowserAdaptiveContext(config.adaptive || {}) : null;
const adaptiveState = browser ? new AdaptiveStateRuntime(config.adaptive?.initial || {}) : null;
const adaptiveTokens = browser ? new AdaptiveTokenRuntime(config.adaptive || {}) : null;
const adaptiveRecipes = browser ? new AdaptiveRecipeRuntime(config.adaptive || {}) : null;
const contentDensity = browser ? new ContentDensityRuntime(config.adaptive || {}) : null;
if (adaptiveContext && config.adaptive?.autoStart === true) adaptiveContext.start(config.adaptive);
if (contentDensity && config.adaptive?.densityAutoStart === true) contentDensity.start();

const continuity = browser ? new VisualTransitionRuntime(config.continuity || {}) : null;
const visualContracts = browser ? new VisualContractRuntime(config.quality || {}) : null;
const delivery = browser ? new DifferentialCssClient(config.delivery || {}) : null;
const collaboration = browser && config.collaboration?.autoStart === true
  ? new DesignCollaborationClient(config.collaboration).start()
  : null;

const runtime = {
  css,
  legacyCss,
  createReactiveStyle,
  registry: styleRegistry,
  tokens: createTokens,
  recipe,
  atomic,
  theme: themeController,
  environment,
  containerQuery,
  motion: { ...motion, MotionTimeline, timeline },
  transitions: transitionRegistry,
  createTransitionCoordinator,
  setScheduler: setStyleScheduler,
  flush: flushStyleWrites,
  studio,
  hot,

  // V4 control-plane clients.
  styleIR,
  styleQuery,
  provenance,
  patchClient,
  adaptive: {
    context: adaptiveContext,
    state: adaptiveState,
    tokens: adaptiveTokens,
    recipes: adaptiveRecipes,
    density: contentDensity,
    snapshot() {
      return Object.freeze({
        context: adaptiveContext?.snapshot?.() || null,
        state: adaptiveState?.snapshot?.() || null,
        tokens: adaptiveTokens?.snapshot?.() || null,
        density: contentDensity?.snapshot?.() || null,
      });
    },
  },
  continuity,
  visualContracts,
  delivery,
  collaboration,
};

if (typeof globalThis !== 'undefined') {
  globalThis.RawNode = globalThis.RawNode || {};
  globalThis.RawNode.css = runtime;
  globalThis.rawnode = globalThis.rawnode || {};
  globalThis.rawnode.css = runtime;
}

export { runtime };
export default runtime;
