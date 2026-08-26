'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';

import {
  PaymentOperationDeniedError,
  PaymentStudioConfigurationError,
} from '../errors/PaymentStudioError.js';
import {
  array,
  parseBool,
  parseDuration,
  readJsonFile,
  safeError,
} from '../support/index.js';

export const PROVIDER_OWNER = 'provider:payment';
export const COMMAND_TAG = 'console.command';

const GENERATOR_META = Object.freeze({
  boot: 'none',
  requires: [],
  optional: ['console.generation'],
  remoteAllowed: false,
  tags: ['payment', 'payment.studio', 'generator'],
});

const RENDER_META = Object.freeze({
  boot: 'application',
  requires: ['payment.studio', 'view'],
  optional: ['logger', 'events'],
  tags: ['payment', 'payment.studio', 'rendering'],
});

const READ_META = Object.freeze({
  boot: 'application',
  requires: ['payment.studio'],
  optional: ['logger', 'events', 'view', 'mail.studio'],
  tags: ['payment', 'payment.studio', 'operations'],
});

const MUTATION_META = Object.freeze({
  boot: 'application',
  requires: ['payment.studio', 'payment.manager'],
  optional: ['logger', 'events', 'cache', 'payment.audit'],
  destructive: true,
  remoteAllowed: false,
  sensitiveOptions: [
    'input',
    'data',
    'data-file',
    'idempotency-key',
    'approval',
    'actor',
  ],
  tags: ['payment', 'payment.studio', 'mutation'],
});

export class PaymentStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) {
      throw new TypeError('Payment Studio command requires a PaymentStudioManager.');
    }

    this.studio = studio;
    Object.assign(this, {
      signature: '',
      description: '',
      boot: 'application',
      requires: ['payment.studio'],
      optional: ['logger', 'events', 'view', 'mail.studio'],
      invocation: 'context',
      processMode: 'finite',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      owner: PROVIDER_OWNER,
      source: 'rawnode-payment/studio',
      outputFormats: ['ansi', 'plain', 'json'],
      remoteAllowed: true,
      tags: ['payment', 'payment.studio'],
      examples: [],
      sensitiveOptions: [],
      destructive: false,
      timeoutMs: 0,
      ...definition,
    });
  }

  async handle(context) {
    context.throwIfAborted?.();
    const result = await this.execute(context);
    report(context, result, this.description);
    return result;
  }

  async execute() {
    throw new Error(`${this.constructor.name}.execute() is not implemented.`);
  }
}

export class OperationCommand extends PaymentStudioCommand {
  constructor(studio, definition, operation) {
    super(studio, definition);
    this.operation = operation;
  }

  async execute(context) {
    return await this.operation.call(this, context, helpers(context));
  }
}

function define(studio, definition, operation) {
  return new OperationCommand(studio, definition, operation);
}

export function createPaymentStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => {
    commands.push(define(studio, definition, operation));
  };

  // -----------------------------------------------------------------------
  // Transaction-safe generation. No application or payment runtime boot.
  // -----------------------------------------------------------------------

  add({
    ...GENERATOR_META,
    signature: 'make:payment {name} {--type=Charges} {--operation=charge} {--receipt} {--policy} {--listener} {--views} {--story} {--test} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate a payment definition and optional receipt, policy, listeners, views, story, and tests.',
    examples: [
      'node raw make:payment OrderPayment --all',
      'node raw make:payment DonationPayment --operation=charge --receipt --story',
    ],
  }, async (_context, h) => await studio.generator.makePayment(h.arg('name'), {
    type: h.opt('type', 'Charges'),
    operation: h.opt('operation', 'charge'),
    receipt: h.flag('receipt'),
    policy: h.flag('policy'),
    listener: h.flag('listener'),
    views: h.flag('views'),
    story: h.flag('story'),
    test: h.flag('test'),
    all: h.flag('all'),
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:receipt {name} {--views} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate an immutable receipt definition and optional receipt views.',
  }, async (_context, h) => await studio.generator.makeReceipt(h.arg('name'), {
    views: h.flag('views'),
    all: h.flag('all'),
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-view {name} {--format=html} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate payment HTML, Markdown, text, or title views.',
  }, async (_context, h) => await studio.generator.makeView(h.arg('name'), {
    format: h.opt('format', 'html'),
    all: h.flag('all'),
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-layout {name=receipt} {--dry-run} {--diff} {--force}',
    description: 'Generate a reusable payment or receipt layout.',
  }, async (_context, h) => await studio.generator.makeLayout(h.arg('name', 'receipt'), {
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-component {name} {--dry-run} {--diff} {--force}',
    description: 'Generate a reusable payment presentation component.',
  }, async (_context, h) => await studio.generator.makeComponent(h.arg('name'), {
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-story {definition} {story=successful} {--type=Charges} {--dry-run} {--diff} {--force}',
    description: 'Generate a deterministic payment scenario.',
  }, async (_context, h) => await studio.generator.makeStory(
    h.arg('definition'),
    h.arg('story', 'successful'),
    {
      type: h.opt('type', 'Charges'),
      dryRun: h.flag('dry-run'),
      diff: h.optBool('diff', true),
      force: h.flag('force'),
    },
  ));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-listener {name} {--event=payment:succeeded} {--dry-run} {--diff} {--force}',
    description: 'Generate a payment-domain event listener.',
  }, async (_context, h) => await studio.generator.makeListener(h.arg('name'), {
    event: h.opt('event', 'payment:succeeded'),
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  add({
    ...GENERATOR_META,
    signature: 'make:payment-policy {name} {--type=Charges} {--dry-run} {--diff} {--force}',
    description: 'Generate a payment operation policy.',
  }, async (_context, h) => await studio.generator.makePolicy(h.arg('name'), {
    type: h.opt('type', 'Charges'),
    dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true),
    force: h.flag('force'),
  }));

  // -----------------------------------------------------------------------
  // Discovery, contracts, rendering, previews, manifests, and snapshots.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:list {--refresh}',
    description: 'List discovered application payment definitions.',
  }, async (_context, h) => ({
    ok: true,
    definitions: await studio.list({ refresh: h.flag('refresh') }),
  }));

  add({
    ...READ_META,
    signature: 'payment:variables {definition} {--story=successful} {--locale=} {--theme=} {--tenant=}',
    description: 'Inspect a payment definition variable contract.',
  }, async (_context, h) => await studio.variables(
    h.arg('definition'),
    h.renderOptions(),
  ));

  add({
    ...READ_META,
    signature: 'payment:stories {definition?}',
    description: 'List deterministic payment stories.',
  }, async (_context, h) => ({
    ok: true,
    stories: await studio.stories(h.arg('definition', null)),
  }));

  add({
    ...READ_META,
    signature: 'payment:manifest {--refresh} {--no-stories}',
    description: 'Build a content-addressed payment definition manifest.',
  }, async (_context, h) => await studio.buildManifest({
    refresh: h.flag('refresh'),
    includeStories: !h.flag('no-stories'),
    write: true,
  }));

  add({
    ...READ_META,
    signature: 'payment:manifest:verify {--required}',
    description: 'Verify the payment definition manifest against current sources.',
  }, async (_context, h) => await studio.verifyManifest({
    required: h.flag('required'),
    refresh: true,
  }));

  add({
    ...RENDER_META,
    signature: 'payment:optimize {--no-validate} {--refresh}',
    description: 'Build the payment manifest and validate discovered definitions.',
  }, async (_context, h) => await studio.optimize({
    validate: !h.flag('no-validate'),
    refresh: h.flag('refresh'),
  }));

  add({
    ...RENDER_META,
    signature: 'payment:validate {definition?} {--all} {--story=successful} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--strict}',
    description: 'Validate one or every payment definition without executing a provider operation.',
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => await runAcrossDefinitions(studio, h, async (name) => (
    await studio.validateNamed(name, {
      ...(await h.renderOptionsAsync()),
      throw: false,
      strict: h.flag('strict'),
    })
  )));

  add({
    ...RENDER_META,
    signature: 'payment:lint {definition?} {--all} {--story=successful} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--strict}',
    description: 'Lint definitions, receipt views, variables, output sizes, and view security.',
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => await runAcrossDefinitions(studio, h, async (name) => (
    await studio.lintNamed(name, {
      ...(await h.renderOptionsAsync()),
      strict: h.flag('strict'),
    })
  )));

  add({
    ...RENDER_META,
    signature: 'payment:render {definition} {--story=successful} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--content}',
    description: 'Render a deterministic receipt without contacting a payment provider.',
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => {
    const result = await studio.renderNamed(
      h.arg('definition'),
      await h.renderOptionsAsync(),
    );
    return result.toJSON({
      includeContent: h.flag('content'),
      includeVariables: h.flag('content'),
    });
  });

  add({
    ...RENDER_META,
    signature: 'payment:preview {definition} {--story=successful} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--output=} {--no-lint}',
    description: 'Generate receipt HTML, text, Markdown, JSON, integrity, and lint artifacts.',
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => await studio.previewNamed(h.arg('definition'), {
    ...(await h.renderOptionsAsync()),
    output: h.opt('output'),
    lint: !h.flag('no-lint'),
  }));

  add({
    ...RENDER_META,
    signature: 'payment:snapshots {definition?} {--story=*} {--update}',
    description: 'Compare deterministic payment snapshots, or update them explicitly.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => await studio.testSnapshots({
    definitions: h.arg('definition') ? [h.arg('definition')] : [],
    stories: h.list('story').filter((story) => story !== '*'),
    update: h.flag('update'),
  }));

  add({
    ...RENDER_META,
    signature: 'payment:scenario {definition} {story=successful} {--execute} {--live} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--actor=}',
    description: 'Run a deterministic payment story against the fake provider or an explicitly authorized live provider.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['idempotency-key', 'approval', 'actor'],
  }, async (context, h) => await studio.runScenario(
    h.arg('definition'),
    h.arg('story', 'successful'),
    {
      execute: h.flag('execute'),
      live: h.flag('live'),
      provider: h.opt('provider'),
      reason: h.opt('reason'),
      idempotencyKey: h.opt('idempotency-key'),
      approvalId: h.opt('approval'),
      actor: h.opt('actor'),
      signal: context.signal,
    },
  ));

  add({
    ...READ_META,
    signature: 'payment:studio:status',
    description: 'Inspect Payment Studio configuration and lifecycle state.',
  }, async () => ({ ok: true, studio: studio.snapshot() }));

  // -----------------------------------------------------------------------
  // Immutable receipt projection, integrity, rendering, and delivery.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:receipts {--limit=100} {--tenant=} {--status=}',
    description: 'List immutable receipt snapshots.',
  }, async (_context, h) => ({
    ok: true,
    receipts: (await studio.listReceipts({
      limit: h.integer('limit', 100, 1, 10_000),
      tenantId: h.opt('tenant'),
      status: h.opt('status'),
    })).map((receipt) => receipt.toJSON?.() || receipt),
  }));

  add({
    ...READ_META,
    signature: 'payment:receipt:show {id}',
    description: 'Show one redacted immutable receipt snapshot.',
  }, async (_context, h) => {
    const receipt = await studio.getReceipt(h.arg('id'));
    return receipt.toJSON?.() || receipt;
  });

  add({
    ...READ_META,
    signature: 'payment:receipt:verify {id}',
    description: 'Verify canonical receipt integrity.',
  }, async (_context, h) => await studio.verifyReceipt(h.arg('id'), { throw: false }));

  add({
    ...RENDER_META,
    signature: 'payment:receipt:render {id} {--definition=} {--content}',
    description: 'Render a stored immutable receipt snapshot.',
  }, async (_context, h) => {
    const result = await studio.renderReceipt(h.arg('id'), {
      definition: h.opt('definition'),
    });
    return result.toJSON({ includeContent: h.flag('content') });
  });

  add({
    ...READ_META,
    signature: 'payment:receipt:create {transactionId} {--replace} {--apply}',
    description: 'Project and persist an immutable receipt from a stored payment transaction.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:receipt:create');
    const receipt = await studio.regenerateReceipt(h.arg('transactionId'), {
      replace: h.flag('replace'),
    });
    return receipt.toJSON?.() || receipt;
  });

  add({
    ...READ_META,
    signature: 'payment:receipt:regenerate {transactionId} {--replace} {--apply}',
    description: 'Regenerate a receipt snapshot from the stored payment transaction.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:receipt:regenerate');
    const receipt = await studio.regenerateReceipt(h.arg('transactionId'), {
      replace: h.flag('replace'),
    });
    return receipt.toJSON?.() || receipt;
  });

  add({
    ...READ_META,
    signature: 'payment:receipt:email {id} {--to=} {--definition=} {--mailable=PaymentReceiptMail} {--idempotency-key=} {--live}',
    description: 'Deliver a stored receipt through RawNode Mail Studio or the Mail manager.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['to', 'idempotency-key'],
  }, async (_context, h) => {
    requireLive(h, 'payment:receipt:email');
    return await studio.deliverReceipt(h.arg('id'), {
      to: h.opt('to'),
      definition: h.opt('definition'),
      mailable: h.opt('mailable', 'PaymentReceiptMail'),
      idempotencyKey: h.opt('idempotency-key'),
    });
  });

  // -----------------------------------------------------------------------
  // Approval workflow. Approvals are bound to a canonical operation digest.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:approval:request {operation} {transactionId?} {--amount=} {--currency=USD} {--provider=} {--reason=} {--idempotency-key=} {--tenant=} {--actor=} {--ttl=15m}',
    description: 'Request approval for one exact canonical payment mutation plan.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['idempotency-key', 'actor'],
  }, async (_context, h) => {
    const operation = h.arg('operation');
    const input = await h.operationInput();
    return await studio.requestApproval(operation, input, {
      ...h.mutationOptions(true),
      live: true,
      ttlMs: parseDuration(h.opt('ttl', '15m'), 15 * 60_000),
    });
  });

  add({
    ...READ_META,
    signature: 'payment:approval:show {id}',
    description: 'Inspect one redacted payment operation approval.',
  }, async (_context, h) => ({
    ok: true,
    approval: await studio.approvals.require(h.arg('id')),
  }));

  add({
    ...READ_META,
    signature: 'payment:approval:approve {id} {--actor=} {--reason=} {--apply}',
    description: 'Approve one pending payment operation plan.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['actor'],
  }, async (_context, h) => {
    requireApply(h, 'payment:approval:approve');
    return await studio.approveOperation(h.arg('id'), {
      actor: h.opt('actor'),
      reason: h.opt('reason'),
    });
  });

  add({
    ...READ_META,
    signature: 'payment:approval:reject {id} {--actor=} {--reason=} {--apply}',
    description: 'Reject one pending or approved payment operation plan.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['actor'],
  }, async (_context, h) => {
    requireApply(h, 'payment:approval:reject');
    return await studio.rejectOperation(h.arg('id'), {
      actor: h.opt('actor'),
      reason: h.opt('reason'),
    });
  });

  // -----------------------------------------------------------------------
  // Plan-first financial operations. Only the live commands mutate providers.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:plan {operation} {transactionId?} {--amount=} {--currency=USD} {--provider=} {--reason=} {--idempotency-key=} {--tenant=} {--actor=} {--input=} {--data-file=}',
    description: 'Build a canonical, redacted, non-mutating financial operation plan.',
    sensitiveOptions: ['input', 'data-file', 'idempotency-key', 'actor'],
  }, async (_context, h) => await studio.executeOperation(
    h.arg('operation'),
    await h.operationInput(),
    h.mutationOptions(false),
  ));

  add({
    ...MUTATION_META,
    signature: 'payment:execute {definition} {--story=successful} {--data=} {--data-file=} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--live}',
    description: 'Execute an application payment definition through the guarded live mutation boundary.',
  }, async (context, h) => {
    requireLive(h, 'payment:execute');
    return await studio.execute(h.arg('definition'), {
      ...(await h.renderOptionsAsync()),
      ...h.mutationOptions(true),
      live: true,
      signal: context.signal,
    });
  });

  addMutationCommand(add, studio, {
    name: 'charge',
    signature: 'payment:charge {--amount=} {--currency=USD} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Create a guarded live payment charge.',
  });

  addMutationCommand(add, studio, {
    name: 'authorize',
    signature: 'payment:authorize {--amount=} {--currency=USD} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Create a guarded live payment authorization.',
  });

  addMutationCommand(add, studio, {
    name: 'capture',
    signature: 'payment:capture {transactionId} {--amount=} {--currency=} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Capture a previously authorized payment.',
  });

  addMutationCommand(add, studio, {
    name: 'refund',
    signature: 'payment:refund {transactionId} {--amount=} {--currency=} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Refund all or part of a stored payment transaction.',
  });

  addMutationCommand(add, studio, {
    name: 'void',
    signature: 'payment:void {transactionId} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Void or cancel an uncaptured payment authorization.',
  });

  addMutationCommand(add, studio, {
    name: 'retry',
    signature: 'payment:retry {transactionId} {--provider=} {--reason=} {--idempotency-key=} {--approval=} {--tenant=} {--actor=} {--input=} {--data-file=} {--live}',
    description: 'Retry a supported payment operation through the guarded live boundary.',
  });

  // -----------------------------------------------------------------------
  // Transaction, timeline, reconciliation, provider, webhook, and ledger ops.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:transactions {--limit=100} {--status=} {--operation=} {--provider=} {--tenant=}',
    description: 'List redacted payment transactions.',
  }, async (_context, h) => await studio.transactions({
    limit: h.integer('limit', 100, 1, 10_000),
    filter: compact({
      status: h.opt('status'),
      operation: h.opt('operation'),
      provider: h.opt('provider'),
      tenant_id: h.opt('tenant'),
    }),
  }));

  add({
    ...READ_META,
    signature: 'payment:transaction:show {id}',
    description: 'Show one redacted payment transaction.',
  }, async (_context, h) => ({
    ok: true,
    transaction: await studio.transaction(h.arg('id')),
  }));

  add({
    ...READ_META,
    signature: 'payment:timeline {id} {--limit=1000}',
    description: 'Build a correlated transaction, attempt, ledger, webhook, event, and receipt timeline.',
  }, async (_context, h) => await studio.timelineFor(h.arg('id'), {
    limit: h.integer('limit', 1_000, 1, 100_000),
  }));

  add({
    ...READ_META,
    signature: 'payment:refunds {--limit=100} {--provider=} {--tenant=}',
    description: 'List redacted refund transactions.',
  }, async (_context, h) => await studio.refunds({
    limit: h.integer('limit', 100, 1, 10_000),
    filter: compact({
      provider: h.opt('provider'),
      tenant_id: h.opt('tenant'),
    }),
  }));

  add({
    ...READ_META,
    signature: 'payment:disputes {--provider=} {--limit=100}',
    description: 'Inspect provider disputes when the provider supports a dispute API.',
  }, async (_context, h) => await studio.disputesList({
    provider: h.opt('provider'),
    limit: h.integer('limit', 100, 1, 10_000),
  }));

  add({
    ...READ_META,
    signature: 'payment:dispute:show {id} {--provider=}',
    description: 'Inspect one provider dispute.',
  }, async (_context, h) => await studio.dispute(h.arg('id'), {
    provider: h.opt('provider'),
  }));

  add({
    ...READ_META,
    signature: 'payment:settlements {--provider=} {--limit=100}',
    description: 'Inspect provider settlements or payouts when supported.',
  }, async (_context, h) => await studio.settlementsList({
    provider: h.opt('provider'),
    limit: h.integer('limit', 100, 1, 10_000),
  }));

  add({
    ...READ_META,
    signature: 'payment:reconcile:plan {--provider=} {--from=} {--to=} {--limit=1000} {--output=}',
    description: 'Build a non-mutating reconciliation plan.',
  }, async (context, h) => {
    const plan = await studio.reconciliationPlan({
      provider: h.opt('provider'),
      from: h.opt('from'),
      to: h.opt('to'),
      limit: h.integer('limit', 1_000, 1, 100_000),
    });
    const output = h.opt('output');
    if (output) {
      await h.writeJson(output, plan, { overwrite: false });
      return { ok: plan.ok !== false, output: path.resolve(context.workingDirectory, output), plan };
    }
    return plan;
  });

  add({
    ...READ_META,
    signature: 'payment:reconcile:apply {planFile} {--reason=} {--actor=} {--apply} {--live}',
    description: 'Apply explicitly supported local reconciliation repairs from a reviewed plan.',
    destructive: true,
    remoteAllowed: false,
    sensitiveOptions: ['actor'],
  }, async (context, h) => {
    requireApply(h, 'payment:reconcile:apply');
    requireLive(h, 'payment:reconcile:apply');
    const planFile = path.resolve(context.workingDirectory, h.arg('planFile'));
    const plan = await readJsonFile(planFile);
    return await studio.reconciliationApply(plan, {
      apply: true,
      live: true,
      reason: h.opt('reason'),
      actor: h.opt('actor'),
    });
  });

  add({
    ...READ_META,
    signature: 'payment:providers:inspect {--no-health}',
    description: 'Inspect payment providers, capabilities, descriptors, and health.',
  }, async (_context, h) => await studio.providerInfo({
    health: !h.flag('no-health'),
  }));

  add({
    ...READ_META,
    signature: 'payment:studio:doctor {--no-payment}',
    description: 'Inspect Payment Studio paths, definitions, receipts, manifest, and payment integration.',
  }, async (_context, h) => await studio.doctor({
    payment: !h.flag('no-payment'),
  }));

  add({
    ...READ_META,
    signature: 'payment:studio:health',
    description: 'Run Payment Studio and payment-runtime health checks.',
  }, async () => await studio.health());

  add({
    ...READ_META,
    signature: 'payment:studio:metrics {--prometheus}',
    description: 'Print Payment Studio metrics as JSON or Prometheus text.',
  }, async (_context, h) => studio.metrics({ prometheus: h.flag('prometheus') }));

  add({
    ...READ_META,
    signature: 'payment:webhooks:inspect {id}',
    description: 'Inspect one redacted webhook inbox record.',
  }, async (_context, h) => await studio.webhookInspect(h.arg('id')));

  add({
    ...READ_META,
    signature: 'payment:webhooks:verify-file {provider} {file} {--headers=}',
    description: 'Verify a stored webhook payload without processing or replaying it.',
    sensitiveOptions: ['headers'],
  }, async (context, h) => await studio.webhookVerifyFile(
    h.arg('provider'),
    path.resolve(context.workingDirectory, h.arg('file')),
    await h.jsonOption('headers', {}),
  ));

  add({
    ...READ_META,
    signature: 'payment:ledger:tail {--limit=100}',
    description: 'Inspect recent tamper-evident ledger entries.',
  }, async (_context, h) => await studio.ledgerTail({
    limit: h.integer('limit', 100, 1, 100_000),
  }));

  add({
    ...READ_META,
    signature: 'payment:ledger:export {file} {--limit=10000} {--overwrite}',
    description: 'Stream redacted payment ledger entries to a private JSONL file.',
    destructive: true,
    remoteAllowed: false,
  }, async (context, h) => await studio.ledgerExport(
    path.resolve(context.workingDirectory, h.arg('file')),
    {
      limit: h.integer('limit', 10_000, 1, 1_000_000),
      overwrite: h.flag('overwrite'),
    },
  ));

  // -----------------------------------------------------------------------
  // Queue diagnostics and explicitly owned workers.
  // -----------------------------------------------------------------------

  add({
    ...READ_META,
    signature: 'payment:queue:stats',
    description: 'Inspect payment queue capacity, pressure, recovery, and dead-letter state.',
  }, async () => {
    await studio.ready({ payment: true });
    return studio.queueOps.stats();
  });

  add({
    ...READ_META,
    signature: 'payment:queue:list {--limit=100}',
    description: 'List queued payment jobs without dispatching them.',
  }, async (_context, h) => {
    await studio.ready({ payment: true });
    return await studio.queueOps.list({ limit: h.integer('limit', 100, 1, 10_000) });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:failed {--limit=100}',
    description: 'List failed or dead-lettered payment jobs.',
  }, async (_context, h) => {
    await studio.ready({ payment: true });
    return await studio.queueOps.failed({ limit: h.integer('limit', 100, 1, 10_000) });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:retry {id} {--apply}',
    description: 'Retry one failed payment queue job.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:queue:retry');
    await studio.ready({ payment: true });
    return await studio.queueOps.retry(h.arg('id'));
  });

  add({
    ...READ_META,
    signature: 'payment:queue:retry-all {--limit=1000} {--apply}',
    description: 'Retry bounded failed payment queue jobs.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:queue:retry-all');
    await studio.ready({ payment: true });
    return await studio.queueOps.retryAll({
      limit: h.integer('limit', 1_000, 1, 100_000),
    });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:forget {id} {--apply}',
    description: 'Forget one failed payment queue job.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:queue:forget');
    await studio.ready({ payment: true });
    return await studio.queueOps.forget(h.arg('id'));
  });

  add({
    ...READ_META,
    signature: 'payment:queue:prune {--older-than=30d} {--apply}',
    description: 'Prune old payment queue records.',
    destructive: true,
    remoteAllowed: false,
  }, async (_context, h) => {
    requireApply(h, 'payment:queue:prune');
    await studio.ready({ payment: true });
    return await studio.queueOps.prune({
      olderThanMs: parseDuration(h.opt('older-than', '30d'), 30 * 86_400_000),
    });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:once {--apply}',
    description: 'Process at most one payment queue job.',
    destructive: true,
    remoteAllowed: false,
    allowBackgroundStart: true,
  }, async (context, h) => {
    requireApply(h, 'payment:queue:once');
    await studio.ready({ payment: true });
    return await studio.queueOps.once({ signal: context.signal });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:drain {--limit=10000} {--apply}',
    description: 'Drain a bounded number of payment queue jobs.',
    destructive: true,
    remoteAllowed: false,
    allowBackgroundStart: true,
  }, async (context, h) => {
    requireApply(h, 'payment:queue:drain');
    await studio.ready({ payment: true });
    return await studio.queueOps.drain({
      limit: h.integer('limit', 10_000, 1, 1_000_000),
      signal: context.signal,
    });
  });

  add({
    ...READ_META,
    signature: 'payment:queue:work {--poll=1s}',
    description: 'Run the dedicated payment queue worker until interrupted.',
    processMode: 'long-running',
    allowBackgroundStart: true,
    allowBackgroundAutoStart: false,
    remoteAllowed: false,
  }, async (context, h) => {
    await studio.ready({ payment: true });
    return await studio.queueOps.work({
      signal: context.signal,
      pollMs: parseDuration(h.opt('poll', '1s'), 1_000),
    });
  });

  // -----------------------------------------------------------------------
  // Explicit read-only local listener. No payment mutation endpoints exist.
  // -----------------------------------------------------------------------

  add({
    ...RENDER_META,
    signature: 'payment:studio {--host=127.0.0.1} {--port=0} {--token=} {--without-token}',
    description: 'Start the authenticated read-only local RawNode Payment Studio.',
    processMode: 'long-running',
    allowTransportStart: true,
    allowTransportAutoStart: false,
    allowBackgroundStart: true,
    allowBackgroundAutoStart: false,
    remoteAllowed: false,
    sensitiveOptions: ['token'],
  }, async (context, h) => {
    const server = await studio.startServer({
      host: h.opt('host', '127.0.0.1'),
      port: h.integer('port', 0, 0, 65_535),
      token: h.opt('token'),
      requireToken: !h.flag('without-token'),
    });
    const address = server.address && typeof server.address === 'object'
      ? { ...server.address }
      : server.address;
    const url = server.url({ includeToken: false });
    const accessUrl = server.url({ includeToken: true });
    if (!context.io?.isMachine?.()) {
      context.io?.success?.(`RawNode Payment Studio listening at ${accessUrl}`);
    }
    await waitForSignal(context.signal);
    await server.close();
    return {
      ok: true,
      stopped: true,
      address,
      url,
      authentication: server.requireToken ? 'token' : 'none',
    };
  });

  return Object.freeze(commands);
}

function addMutationCommand(add, studio, definition) {
  add({
    ...MUTATION_META,
    signature: definition.signature,
    description: definition.description,
    lock: {
      key: `payment:cli:${definition.name}`,
      ttlMs: 60_000,
      waitMs: 0,
    },
  }, async (context, h) => {
    requireLive(h, `payment:${definition.name}`);
    return await studio.executeOperation(
      definition.name,
      await h.operationInput(),
      {
        ...h.mutationOptions(true),
        live: true,
        signal: context.signal,
      },
    );
  });
}

export function registerPaymentStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createPaymentStudioCommands(studio);
  const bindings = [];

  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    if (bindInstance(app, key, command, options.collisionPolicy || 'preserve')) {
      tag(app, key, COMMAND_TAG, 'payment.command', 'payment.studio.command');
      bindings.push(key);
    }
  }

  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const cwd = path.resolve(context.workingDirectory || process.cwd());
  const h = {
    context,
    cwd,
    arg: (name, fallback = undefined) => input?.argument?.(name, fallback) ?? fallback,
    opt: (name, fallback = undefined) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => {
      const value = input?.option?.(name, false);
      return parseBool(value, value === true);
    },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    number: (name, fallback) => {
      const value = Number(input?.option?.(name, fallback));
      return Number.isFinite(value) ? value : fallback;
    },
    integer: (name, fallback, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) => {
      const value = Number(input?.option?.(name, fallback));
      return Number.isSafeInteger(value) && value >= minimum && value <= maximum
        ? value
        : fallback;
    },
    list: (name) => array(input?.option?.(name, []))
      .flatMap((value) => String(value).split(','))
      .map((value) => value.trim())
      .filter(Boolean),
  };

  h.jsonOption = async (name, fallback = {}) => {
    const value = h.opt(name);
    if (value == null || value === '') return fallback;
    if (typeof value === 'object') return value;
    try {
      return JSON.parse(String(value));
    } catch (cause) {
      throw new PaymentStudioConfigurationError(`--${name} must contain valid JSON.`, {
        code: 'PAYMENT_CLI_JSON_INVALID',
        cause,
      });
    }
  };

  h.data = async () => {
    let output = {};
    const file = h.opt('data-file');
    const inline = h.opt('data');
    if (file) output = await readJsonFile(path.resolve(cwd, file), {});
    if (inline) output = { ...output, ...await h.jsonOption('data', {}) };
    return output;
  };

  h.renderOptions = () => ({
    story: h.opt('story', 'successful'),
    locale: h.opt('locale') || null,
    theme: h.opt('theme') || null,
    tenant: h.opt('tenant') || null,
    tenantId: h.opt('tenant') || context.tenant || null,
    correlationId: context.correlationId || null,
    context: {
      correlationId: context.correlationId || null,
      tenant: context.tenant || null,
    },
  });

  h.renderOptionsAsync = async () => ({
    ...h.renderOptions(),
    data: await h.data(),
  });

  h.operationInput = async () => {
    const fileData = await h.data();
    const inline = await h.jsonOption('input', {});
    const amountOption = h.opt('amount');
    const amount = amountOption == null || amountOption === ''
      ? undefined
      : Number(amountOption);
    return compact({
      ...fileData,
      ...inline,
      transactionId: h.arg('transactionId')
        || h.opt('transaction')
        || inline.transactionId
        || fileData.transactionId,
      amount: amount === undefined ? inline.amount ?? fileData.amount : amount,
      currency: h.opt('currency') || inline.currency || fileData.currency,
      provider: h.opt('provider') || inline.provider || fileData.provider,
      reason: h.opt('reason') || inline.reason || fileData.reason,
      idempotencyKey: h.opt('idempotency-key')
        || inline.idempotencyKey
        || fileData.idempotencyKey,
      tenantId: h.opt('tenant') || inline.tenantId || fileData.tenantId,
    });
  };

  h.mutationOptions = (live) => ({
    live,
    provider: h.opt('provider'),
    reason: h.opt('reason'),
    idempotencyKey: h.opt('idempotency-key'),
    approvalId: h.opt('approval'),
    tenantId: h.opt('tenant') || context.tenant || null,
    actor: h.opt('actor') || null,
    signal: context.signal,
    context: {
      correlationId: context.correlationId || null,
      tenant: context.tenant || null,
    },
  });

  h.writeJson = async (relative, value, options = {}) => {
    const { atomicWrite } = await import('../support/index.js');
    const absolute = path.resolve(cwd, relative);
    await atomicWrite(absolute, `${JSON.stringify(value, null, 2)}\n`, {
      overwrite: options.overwrite === true,
      mode: 0o600,
    });
    return absolute;
  };

  return h;
}

async function runAcrossDefinitions(studio, h, callback) {
  const requested = h.arg('definition');
  if (requested && !h.flag('all')) return await callback(requested);

  const entries = await studio.list();
  const results = [];
  for (const entry of entries) {
    try {
      results.push({ definition: entry.name, result: await callback(entry.name) });
    } catch (error) {
      results.push({
        definition: entry.name,
        result: { ok: false, error: safeError(error) },
      });
    }
  }

  return {
    ok: results.every((entry) => entry.result?.ok !== false),
    count: results.length,
    results,
  };
}

function requireLive(h, command) {
  if (h.flag('live')) return;
  throw new PaymentOperationDeniedError(`${command} requires explicit --live authorization.`, {
    code: 'PAYMENT_LIVE_FLAG_REQUIRED',
  });
}

function requireApply(h, command) {
  if (h.flag('apply')) return;
  throw new PaymentOperationDeniedError(`${command} requires explicit --apply authorization.`, {
    code: 'PAYMENT_APPLY_FLAG_REQUIRED',
  });
}

function compact(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== ''),
  );
}

function report(context, result, fallback) {
  if (context.io?.isMachine?.()) return;
  if (result?.ok === false) {
    context.io?.warning?.(result.message || `${fallback} completed with issues.`);
  } else {
    context.io?.success?.(result?.message || fallback || 'Payment Studio command completed.');
  }
}

function bindInstance(app, key, value, policy = 'preserve') {
  if (isBound(app, key)) {
    if (policy === 'preserve') return false;
    if (policy !== 'replace') {
      throw new PaymentStudioConfigurationError(`Application binding [${key}] already exists.`, {
        code: 'PAYMENT_STUDIO_COMMAND_COLLISION',
      });
    }
    try { app?.container?.forget?.(key); } catch {}
  }
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else if (typeof app?.singleton === 'function') app.singleton(key, () => value);
  else if (typeof app?.bind === 'function') app.bind(key, () => value, { singleton: true });
  else {
    throw new TypeError(`Application cannot bind Payment Studio command [${key}].`);
  }
  return true;
}

function isBound(app, key) {
  try {
    if (typeof app?.bound === 'function') return app.bound(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {}
  return false;
}

function tag(app, key, ...values) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...values);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values);
  } catch {}
  return null;
}

function waitForSignal(signal) {
  if (!signal || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

export default createPaymentStudioCommands;
