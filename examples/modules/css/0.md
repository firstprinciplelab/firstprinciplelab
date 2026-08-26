# RawNode CSS Fabric v4 Examples

These examples use the actual V4 public surface. They move from ordinary native CSS registration to Style Intelligence, signed patches, DesignOps, federation, differential delivery, adaptive design, visual contracts, transactional continuity, collaboration, and continuous optimization.

## 1. Native CSS registration

```js
const css = app.css();

css.global('application', `
  @layer rawnode.components {
    .button {
      display: inline-flex;
      align-items: center;
      color: white;
      background: var(--rn-color-brand);
    }
  }
`, {
  owner: 'view:home',
  critical: true,
  layer: 'rawnode.components',
  href: '/build/css/application.css',
});
```

## 2. Scoped CSS

```js
const result = css.style('profile-card', `
  .card {
    display: grid;
    gap: var(--rn-spacing-md);
  }
`);

console.log(result.selector);
```

View's `@cssscope` directive delegates to the same canonical compiler.

## 3. Tokens, themes, atomic styles, and recipes

```js
css.tokens.defineMany({
  color: {
    brand: '#635bff',
    surface: '#ffffff',
    text: '#111827',
  },
  spacing: {
    sm: '8px',
    md: '16px',
  },
});

css.theme('dark', {
  color: {
    surface: '#0b1020',
    text: '#f8fafc',
  },
});

css.defineRecipe('button', {
  base: {
    display: 'inline-flex',
    alignItems: 'center',
  },
  variants: {
    tone: {
      primary: {
        color: 'white',
        background: '$color.brand',
      },
      neutral: {
        color: '$color.text',
        background: '$color.surface',
      },
    },
    size: {
      sm: { padding: 8 },
      lg: { padding: 16 },
    },
  },
  defaultVariants: {
    tone: 'primary',
    size: 'sm',
  },
});

const button = css.recipe('button', {
  tone: 'primary',
  size: 'lg',
});

console.log(button.className);
```

## 4. Stable Style IR and minimal diff

```js
css.global('buttons', `
  .button {
    color: white;
    background: #635bff;
  }
`, {
  owner: 'view:dashboard',
});

const first = css.intelligence.document('buttons');

// Re-registering the same canonical sheet ID creates the next revision.
css.global('buttons', `
  .button {
    color: white;
    background: #4f46e5;
  }
`, {
  owner: 'view:dashboard',
});

const change = css.styleChange('buttons');

console.log(first.revision);
console.log(change.patch.strategy);
console.log(change.patch.operations);
// One declaration.set operation for background.
```

## 5. Query and provenance

```js
const query = css.intelligence.query({
  sheetId: 'buttons',
  selector: '.button',
  property: 'background',
});

for (const node of query.results) {
  console.dir(css.intelligence.explain(node.id), { depth: null });
}
```

## 6. Signed Style Patch Protocol

Configure a purpose-specific key:

```js
const css = new CssManager({
  config: {
    profile: 'enterprise',
    patches: {
      enabled: true,
      application: 'operations',
      namespace: 'operations',
      signingKey: process.env.CSS_PATCH_SIGNING_KEY,
      signingKeyId: 'css-2026-08',
      requireSignature: true,
    },
  },
});
```

Create, inspect, and publish a patch:

```js
css.global('operations', '.status { color: green; }');
css.global('operations', '.status { color: purple; }');

const patch = css.createStylePatch('operations');
const encoded = css.patchProtocol.encode(patch);
const inspection = css.inspectStylePatch(encoded, {
  application: 'operations',
});

if (!inspection.ok) throw new Error('Patch failed validation');

await css.publishStylePatch('operations', {
  correlationId: request.id,
});
```

Server-side reconciliation against an explicit target:

```js
const target = {
  sheets: {
    operations: {
      cssText: '.status { color: green; }',
    },
  },
  tokens: {},
  themes: {},
};

const result = await css.reconcileStylePatch(target, encoded, {
  application: 'operations',
});
```

Granular operations require an explicit target handler. Unsupported partial application rolls the transaction back.

## 7. Browser patch client

```js
import { StylePatchClient } from '#rawnode-css';

const patches = new StylePatchClient({
  queueOptions: {
    maxPatches: 1000,
    maxBytes: 2 * 1024 * 1024,
    maxRemembered: 10_000,
  },
});

patches.start(RawNode.live);
```

The client maintains a bounded queue and emits `rawnode:css:reconcile-required` when the browser's base revision cannot safely accept the patch.

## 8. DesignOps commit and release

```js
const committed = await css.designOps.commit({
  tokens: {
    color: {
      brand: '#635bff',
    },
  },
  themes: {},
  recipes: {},
}, {
  branch: 'main',
  approved: true,
  author: 'architect',
  message: 'Initial design system',
});

const candidate = await css.designOps.createRelease(
  committed.version.id,
  { actor: 'architect' },
);

const releaseId = candidate.release.id;

css.designOps.approveRelease(releaseId, {
  actor: 'design-lead',
  role: 'architect',
  reason: 'Visual matrix reviewed',
});

await css.designOps.canaryRelease(
  releaseId,
  ['tenant-a', 'tenant-b', 'tenant-c'],
  {
    percentage: 10,
    apply: async (tenant, rollout) => deployDesignRelease(tenant, rollout),
  },
);

await css.designOps.promoteRelease(releaseId, {
  apply: async (tenant, rollout) => deployDesignRelease(tenant, rollout),
});
```

Rollback:

```js
await css.designOps.rollbackRelease(releaseId, {
  rollback: async (tenant, rollout) => restorePreviousDesignRelease(tenant, rollout),
});
```

## 9. Breaking-change policy

```js
const baseline = await css.designOps.commit({
  tokens: {
    color: {
      brand: '#111111',
      secondary: '#222222',
    },
  },
}, {
  branch: 'main',
  approved: true,
  author: 'architect',
});

const breaking = await css.designOps.commit({
  tokens: {
    color: {
      brand: '#111111',
    },
  },
}, {
  branch: 'main',
  approved: true,
  author: 'architect',
  message: 'Remove secondary token',
});

// With requireCompatibility enabled, this rejects the release.
await css.designOps.createRelease(breaking.version.id, {
  actor: 'architect',
});
```

## 10. CSS federation

```js
css.federation.register({
  application: 'shell',
  version: '1.2.0',
  capabilities: ['layers', 'tokens'],
  sharedTokens: {
    'color.brand': '#635bff',
  },
  contracts: [
    {
      id: 'shell',
      namespace: 'shell',
      exportedTokens: {
        'color.brand': 'color',
      },
    },
  ],
});

css.federation.register({
  application: 'documentation',
  version: '1.1.0',
  capabilities: ['layers'],
  contracts: [
    {
      id: 'documentation',
      namespace: 'docs',
      requiredTokens: {
        'color.brand': 'color',
      },
    },
  ],
  chunks: [
    {
      id: 'docs-base',
      hash: 'sha256-content-hash',
      bytes: 14_200,
      href: '/build/css/docs-base.css',
    },
  ],
});

const report = css.federation.negotiate(
  'shell',
  'documentation',
  {
    requiredVersion: '^1.0.0',
    requiredCapabilities: ['layers'],
    cached: [],
  },
);

if (!report.ok) throw new Error('Federated CSS contract failed');
console.log(report.chunks.fetch);
```

Namespace conflicts reject registration atomically and do not retain the rejected manifest.

## 11. Differential delivery

Register metadata on canonical sheets:

```js
css.global('global', '.application-shell { min-height: 100vh; }', {
  href: '/build/css/global.css',
});

css.global('dashboard', '.dashboard { display: grid; }', {
  route: '/dashboard',
  component: 'stats',
  tenant: 'acme',
  theme: 'dark',
  capabilities: ['grid'],
  href: '/build/css/dashboard.css',
});
```

Plan a request or SDSPA navigation:

```js
const plan = css.deliveryPlan({
  route: '/dashboard',
  components: ['stats'],
  tenant: 'acme',
  theme: 'dark',
  capabilities: ['grid'],
  cached: request.cssHashes || [],
});

console.log(plan.selected);
console.log(plan.inline);
console.log(plan.fetch);
console.log(plan.cached);
console.log(plan.omitted);
```

## 12. Browser differential-delivery client

```js
import { DifferentialCssClient } from '#rawnode-css';

const delivery = new DifferentialCssClient();
await delivery.apply(plan);

// Before a likely SDSPA navigation:
await delivery.prefetch(nextPlan);
```

## 13. Semantic adaptive design

```js
css.adaptive.define({
  id: 'operations-table',
  rules: [
    {
      when: {
        density: 'compact',
      },
      output: {
        tokens: {
          'spacing.row': '0.25rem',
        },
        attributes: {
          'data-mode': 'dense',
        },
      },
    },
  ],
});

const state = css.adaptive.resolve('operations-table', {
  density: 'compact',
  locale: 'fr',
  direction: 'ltr',
  container: {
    width: 1200,
  },
  accessibility: {
    reducedMotion: true,
  },
});

console.log(state.tokens);
console.log(state.attributes);
console.log(state.environment);
```

## 14. Browser adaptive runtime

```js
import { effect } from '#reactivity';
import {
  BrowserAdaptiveContext,
  AdaptiveRecipeRuntime,
  AdaptiveStateRuntime,
} from '#rawnode-css';

const context = new BrowserAdaptiveContext().start();
const recipes = new AdaptiveRecipeRuntime();
const state = new AdaptiveStateRuntime();

recipes.define('operations-table', {
  rules: [
    {
      when: { density: 'compact' },
      tokens: { 'spacing.row': '0.25rem' },
      attributes: { 'data-mode': 'dense' },
    },
  ],
});

effect(() => {
  const environment = context.value();
  const output = recipes.apply('operations-table', environment);
  state.set({ environment, output });
});
```

## 15. Executable visual contracts

```js
css.registerVisualContract({
  id: 'primary-button',
  assertions: [
    {
      type: 'computed.equals',
      property: 'color',
      value: 'rgb(255, 255, 255)',
    },
    {
      type: 'layout.range',
      path: 'width',
      min: 40,
      max: 240,
    },
  ],
});

const report = await css.runVisualContract(
  'primary-button',
  {
    computed: {
      color: 'rgb(255, 255, 255)',
    },
    layout: {
      width: 120,
    },
  },
);

if (!report.ok) console.error(report.failed);
```

Responsive matrix:

```js
const matrix = css.visualMatrixPlan({
  theme: ['light', 'dark'],
  viewport: [320, 768, 1440],
  locale: ['en', 'fr', 'ar'],
  reducedMotion: [false, true],
});

console.log(matrix.count);
```

Matrix expansion is bounded by `CSS_MAX_VISUAL_MATRIX_CASES`.

## 16. Browser visual evidence

```js
import { VisualContractRuntime } from '#rawnode-css';

const visual = new VisualContractRuntime({
  endpoint: '/_internal/css/visual-contracts',
});

const evidence = await visual.capture({
  id: 'primary-button',
  target: '.button',
  properties: ['display', 'color', 'background-color'],
  cases: [
    { theme: 'light', viewport: 320 },
    { theme: 'dark', viewport: 1440 },
  ],
});

await visual.submit(evidence);
```

## 17. Transactional visual continuity

```js
css.continuity.define({
  id: 'list-detail',
  from: 'list',
  to: 'detail',
  leave: [{ type: 'fade' }],
  enter: [{ type: 'slide' }],
});

await css.continuity.transition({
  from: 'list',
  to: 'detail',
  capture: async (phase) => captureVisualState(phase),
  leave: async () => runLeaveAnimation(),
  commit: async () => commitDestinationDom(),
  enter: async () => runEnterAnimation(),
});
```

When commit fails, the source focus/scroll/visual snapshot is restored.

Browser integration:

```js
import { VisualTransitionRuntime } from '#rawnode-css';

const transitions = new VisualTransitionRuntime();
await transitions.run({
  root: document,
  selector: '#app',
  leave: [
    { opacity: 1 },
    { opacity: 0 },
  ],
  commit: () => RawNode.sdspa.navigate('/editor'),
  enter: [
    { opacity: 0 },
    { opacity: 1 },
  ],
});
```

Native View Transitions are used when available; RawNode motion remains the fallback.

## 18. Collaborative design session

```js
const session = css.collaboration.createSession({
  document: {
    tokens: {},
    themes: {},
    recipes: {},
  },
});

css.collaboration.apply(session.id, {
  actor: 'designer-a',
  type: 'set',
  path: 'tokens.color.brand',
  value: '#635bff',
  clock: 1,
});

css.collaboration.apply(session.id, {
  actor: 'designer-b',
  type: 'set',
  path: 'tokens.color.brand',
  value: '#7c3aed',
  clock: 2,
});

const revisionOne = css.collaboration.stateAt(session.id, 1);
const current = css.collaboration.session(session.id).document;
```

## 19. Browser collaboration client

```js
import { DesignCollaborationClient } from '#rawnode-css';

const collaboration = new DesignCollaborationClient({
  runtime: RawNode.live,
  sessionId: 'brand-refresh',
  actor: currentUser.id,
  document: initialDesignDocument,
}).start();

collaboration.operation(
  'set',
  'tokens.color.brand',
  '#7c3aed',
);

collaboration.subscribe((operation) => {
  console.log('remote design operation', operation);
});
```

## 20. Continuous optimization

```js
css.ingestOptimizationTelemetry({
  route: '/docs',
  sheets: ['shared', 'docs'],
  latencyMs: 4,
  errors: 0,
});

css.ingestOptimizationTelemetry({
  route: '/editor',
  sheets: ['shared', 'editor'],
  latencyMs: 5,
  errors: 0,
});

const candidate = css.continuousOptimizer.candidate();

const canary = await css.continuousOptimizer.canary(
  candidate.id,
  {
    percentage: 10,
    baseline: {
      errors: 0,
      latencyMs: 10,
    },
  },
);

css.continuousOptimizer.observe(canary.canary.id, {
  errors: 0,
  latencyMs: 5,
});

const evaluation = css.continuousOptimizer.evaluate(canary.canary.id);
if (evaluation.ok) {
  css.continuousOptimizer.promote(canary.canary.id, {
    actor: 'release-controller',
  });
}
```

Rollback remains available through the optimizer's rollback controller.

## 21. Visual and intelligence Studio

```html
<rawnode-css-studio></rawnode-css-studio>
<rawnode-css-intelligence-studio></rawnode-css-intelligence-studio>
<rawnode-css-overlay></rawnode-css-overlay>
<rawnode-css-token-canvas></rawnode-css-token-canvas>
<rawnode-css-responsive-matrix></rawnode-css-responsive-matrix>
<rawnode-css-time-travel></rawnode-css-time-travel>
<rawnode-css-design-release></rawnode-css-design-release>

<script type="module">
  import '#rawnode-css';
</script>
```

Server snapshot:

```js
const snapshot = css.intelligenceStudio.snapshot();
```

## 22. View-native scoped styles

```rnv
@cssscope('account-card', `
  .card {
    display: grid;
    gap: var(--rn-spacing-md);
    background: var(--rn-color-surface);
  }
`)
  <article class="card">
    <h2>{{ $title }}</h2>
  </article>
@endcssscope
```

Global styles through the same compiler:

```rnv
@cssglobal('print', `
  @media print {
    .navigation { display: none; }
  }
`)
```

## 23. Production manifest and doctor

```js
await css.start();

const doctor = css.doctor();
if (!doctor.ok) throw new Error('RawNode CSS doctor failed');

const manifest = css.manifest();
await css.manifests.write(manifest);

const verification = await css.manifests.verify({
  compareCurrent: true,
});

if (!verification.ok) {
  throw new Error('RawNode CSS deployment drift detected');
}
```

## 24. Graceful shutdown

```js
await app.css().close();
```

This closes owned worker threads, hot watchers, distribution bridges, patch transports, and other lifecycle-owned resources.
