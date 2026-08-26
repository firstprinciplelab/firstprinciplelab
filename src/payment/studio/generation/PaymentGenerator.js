'use strict';

import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { PaymentStudioConfigurationError } from '../errors/PaymentStudioError.js';
import {
  assertNoSymlinkEscape,
  atomicWrite,
  ensureInside,
  fileExists,
  kebab,
  normalizeRelative,
  pascal,
  title,
} from '../support/index.js';

export class PaymentGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.generation = options.generation || null;
    this.paths = Object.freeze({
      payments: options.paymentsPath || 'app/Payments',
      receipts: options.receiptsPath || 'app/Payments/Receipts',
      policies: options.policiesPath || 'app/Payments/Policies',
      listeners: options.listenersPath || 'app/Listeners',
      views: options.viewsPath || 'resources/views/payment',
      stories: options.storiesPath || 'resources/payment/stories',
      tests: options.testsPath || 'tests/Payment',
    });
  }

  async makePayment(name, options = {}) {
    const naming = normalizePaymentName(name, options);
    const all = options.all === true;
    const writes = [[
      `${this.paths.payments}/${naming.type}/${naming.relativeClass}.js`,
      paymentTemplate(naming, options),
    ]];

    if (all || options.receipt === true) {
      writes.push([`${this.paths.receipts}/${naming.receiptClass}.js`, receiptTemplate(naming)]);
    }
    if (all || options.policy === true) {
      writes.push([`${this.paths.policies}/${naming.policyClass}.js`, policyTemplate(naming)]);
    }
    if (all || options.listener === true) {
      writes.push(
        [`${this.paths.listeners}/Generate${naming.receiptClass}.js`, receiptListenerTemplate(naming)],
        [`${this.paths.listeners}/Email${naming.receiptClass}.js`, emailListenerTemplate(naming)],
      );
    }
    if (all || options.views === true || options.receipt === true) {
      writes.push(...await this.receiptViewWrites(naming, options));
    }
    if (all || options.story === true) {
      for (const story of ['successful', 'declined', 'provider-timeout', 'partial-refund']) {
        writes.push([`${this.paths.stories}/${naming.slug}/${story}.js`, storyTemplate(naming, story)]);
      }
    }
    if (all || options.test === true) {
      writes.push([`${this.paths.tests}/${naming.className}.test.js`, testTemplate(naming, options)]);
    }

    return await this.execute(`make:payment:${naming.className}`, writes, options);
  }

  async makeReceipt(name, options = {}) {
    const naming = normalizeReceiptName(name);
    const writes = [[`${this.paths.receipts}/${naming.className}.js`, standaloneReceiptTemplate(naming)]];
    if (options.views === true || options.all === true) {
      writes.push(...await this.receiptViewWrites({
        ...naming,
        receiptSlug: naming.slug,
        receiptClass: naming.className,
        className: naming.className.replace(/Receipt$/, 'Payment'),
      }, options));
    }
    return await this.execute(`make:receipt:${naming.className}`, writes, options);
  }

  async makeView(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new PaymentStudioConfigurationError('Payment view name is required.');
    const formats = options.all === true
      ? ['html', 'markdown', 'text', 'title']
      : [String(options.format || 'html').toLowerCase()];
    const supported = new Set(['html', 'markdown', 'text', 'title']);
    for (const format of formats) {
      if (!supported.has(format)) {
        throw new PaymentStudioConfigurationError(`Unsupported payment view format [${format}].`);
      }
    }
    const writes = formats.map((format) => [
      `${this.paths.views}/receipts/${slug}/${format === 'markdown' ? 'markdown.md' : `${format}.rnv`}`,
      viewTemplate(slug, format),
    ]);
    return await this.execute(`make:payment-view:${slug}`, writes, options);
  }

  async makeLayout(name = 'receipt', options = {}) {
    const slug = kebab(name);
    return await this.execute(
      `make:payment-layout:${slug}`,
      [[`${this.paths.views}/layouts/${slug}.rnv`, layoutTemplate(slug)]],
      options,
    );
  }

  async makeComponent(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new PaymentStudioConfigurationError('Payment component name is required.');
    return await this.execute(
      `make:payment-component:${slug}`,
      [[`${this.paths.views}/components/${slug}.rnv`, componentTemplate(slug)]],
      options,
    );
  }

  async makeStory(definition, story = 'successful', options = {}) {
    const naming = normalizePaymentName(definition, options);
    const storySlug = kebab(story || 'successful');
    return await this.execute(
      `make:payment-story:${naming.slug}:${storySlug}`,
      [[`${this.paths.stories}/${naming.slug}/${storySlug}.js`, storyTemplate(naming, storySlug)]],
      options,
    );
  }

  async makePolicy(name, options = {}) {
    const naming = normalizePaymentName(name, options);
    return await this.execute(
      `make:payment-policy:${naming.policyClass}`,
      [[`${this.paths.policies}/${naming.policyClass}.js`, policyTemplate(naming)]],
      options,
    );
  }

  async makeListener(name, options = {}) {
    const raw = String(name || '').trim();
    if (!raw) throw new PaymentStudioConfigurationError('Payment listener name is required.');
    const className = pascal(raw.endsWith('Listener') ? raw : `${raw}Listener`);
    return await this.execute(
      `make:payment-listener:${className}`,
      [[`${this.paths.listeners}/${className}.js`, genericListenerTemplate(className, options.event)]],
      options,
    );
  }

  async receiptViewWrites(naming, options = {}) {
    const writes = receiptViewWrites(this.paths.views, naming, { includeLayout: false });
    const layout = `${this.paths.views}/layouts/receipt.rnv`;
    const absolute = ensureInside(this.root, path.join(this.root, normalizeRelative(layout)), 'payment receipt layout');
    if (options.force === true || !await fileExists(absolute)) {
      writes.unshift([layout, layoutTemplate('receipt')]);
    }
    return writes;
  }

  async execute(label, writes, options = {}) {
    const normalizedWrites = [];
    for (const [relative, content] of writes) {
      const normalized = normalizeRelative(relative);
      const absolute = ensureInside(this.root, path.join(this.root, normalized), 'generated payment file');
      await assertNoSymlinkEscape(this.root, absolute);
      normalizedWrites.push([normalized, String(content)]);
    }

    if (this.generation?.plan && typeof this.generation.write === 'function') {
      const plan = this.generation.plan(label, {
        metadata: { generator: label.split(':').slice(0, 2).join(':'), module: 'payment.studio' },
      });
      for (const [relative, content] of normalizedWrites) {
        this.generation.write(plan, relative, content, {
          overwrite: options.force === true,
          force: options.force === true,
          mode: 0o644,
        });
      }
      return await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    }

    return await executeLocalPlan(this.root, label, normalizedWrites, options);
  }
}

export function normalizePaymentName(name, options = {}) {
  const parts = String(name || '').replace(/\\/g, '/').split('/').filter(Boolean);
  if (!parts.length) throw new PaymentStudioConfigurationError('Payment name is required.');
  const raw = pascal(parts.pop());
  const className = raw.endsWith('Payment') ? raw : `${raw}Payment`;
  const namespaces = parts.map(pascal);
  const type = pascal(options.type || 'Charges');
  const slug = kebab(className.replace(/Payment$/, ''));
  return {
    className,
    relativeClass: [...namespaces, className].join('/'),
    namespaces,
    type,
    slug,
    human: title(className.replace(/Payment$/, '')),
    receiptClass: `${className.replace(/Payment$/, '')}Receipt`,
    receiptSlug: slug,
    policyClass: `${className}Policy`,
  };
}

function normalizeReceiptName(name) {
  const raw = pascal(name);
  if (!raw) throw new PaymentStudioConfigurationError('Receipt name is required.');
  const className = raw.endsWith('Receipt') ? raw : `${raw}Receipt`;
  return {
    className,
    slug: kebab(className.replace(/Receipt$/, '')),
    human: title(className.replace(/Receipt$/, '')),
  };
}

async function executeLocalPlan(root, label, writes, options) {
  const changes = [];
  for (const [relative, content] of writes) {
    const absolute = ensureInside(root, path.join(root, relative), 'generated payment file');
    const before = await fileExists(absolute) ? await readFile(absolute, 'utf8') : null;
    if (before !== null && options.force !== true) {
      throw new PaymentStudioConfigurationError(`File already exists: ${relative}`, {
        code: 'PAYMENT_GENERATION_TARGET_EXISTS',
      });
    }
    changes.push({ relative, absolute, before, content, action: before === null ? 'create' : 'replace' });
  }

  if (options.dryRun === true) {
    return {
      ok: true,
      dryRun: true,
      name: label,
      count: changes.length,
      operations: changes.map((change) => ({
        relative: change.relative,
        action: change.action,
        diff: options.diff === false ? '' : simpleDiff(change.before || '', change.content, change.relative),
      })),
    };
  }

  const applied = [];
  try {
    for (const change of changes) {
      await atomicWrite(change.absolute, change.content, { mode: 0o644 });
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) {
      if (change.before === null) await rm(change.absolute, { force: true });
      else await atomicWrite(change.absolute, change.before, { mode: 0o644 });
    }
    throw error;
  }

  return {
    ok: true,
    dryRun: false,
    name: label,
    count: changes.length,
    operations: changes.map((change) => ({ relative: change.relative, action: change.action })),
  };
}

function paymentTemplate(naming, options) {
  const operation = escapeJs(options.operation || 'charge');
  return `'use strict';

import { PaymentDefinition, PaymentOperationPolicy } from '#payment/studio/index.js';

export default class ${naming.className} extends PaymentDefinition {
  operation() { return '${operation}'; }

  money() {
    return {
      amount: this.data.amount,
      currency: this.data.currency || 'USD',
    };
  }

  customer() { return this.data.customer || null; }
  provider() { return this.data.provider || null; }
  idempotencyKey() { return this.data.idempotencyKey || null; }
  receipt() { return '${naming.receiptClass}'; }
  policy() { return '${naming.policyClass}'; }

  metadata() {
    return {
      orderId: this.data.orderId || null,
      ...(this.data.metadata || {}),
    };
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        amount: 'required|integer',
        currency: 'required|currency',
        customer: { type: 'object', nullable: true },
        orderId: { type: 'string', nullable: true, max: 200 },
        metadata: { type: 'object', nullable: true },
      },
    };
  }

  operationPolicy() {
    return PaymentOperationPolicy.create({
      operations: ['${operation}'],
      requiresIdempotency: true,
      allowProduction: false,
    });
  }
}
`;
}

function receiptTemplate(naming) {
  return `'use strict';

import { ReceiptDefinition } from '#payment/studio/index.js';

export default class ${naming.receiptClass} extends ReceiptDefinition {
  views() {
    return {
      html: 'payment::receipts.${naming.receiptSlug}.html',
      markdown: 'payment::receipts.${naming.receiptSlug}.markdown',
      text: 'payment::receipts.${naming.receiptSlug}.text',
      title: 'payment::receipts.${naming.receiptSlug}.title',
      layout: 'payment::layouts.receipt',
    };
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        receipt: 'required|object',
        display: 'required|object',
        merchant: 'required|object',
        customer: 'required|object',
        method: 'required|object',
        timeline: 'required|array',
        items: 'required|array',
      },
    };
  }
}
`;
}

function standaloneReceiptTemplate(naming) {
  return `'use strict';

import { ReceiptDefinition } from '#payment/studio/index.js';

export default class ${naming.className} extends ReceiptDefinition {
  views() {
    return {
      html: 'payment::receipts.${naming.slug}.html',
      markdown: 'payment::receipts.${naming.slug}.markdown',
      text: 'payment::receipts.${naming.slug}.text',
      title: 'payment::receipts.${naming.slug}.title',
    };
  }

  variables() {
    return {
      unknown: 'allow',
      variables: {
        receipt: 'required|object',
        display: 'required|object',
      },
    };
  }
}
`;
}

function policyTemplate(naming) {
  return `'use strict';

export default class ${naming.policyClass} {
  constructor(app) { this.app = app; }

  execute(actor) {
    return actor?.permissions?.includes?.('payments.execute') === true;
  }

  refund(actor, transaction, amount) {
    return actor?.permissions?.includes?.('payments.refund') === true
      && Number.isSafeInteger(amount)
      && amount <= Number(transaction?.amount || 0);
  }

  capture(actor) {
    return actor?.permissions?.includes?.('payments.capture') === true;
  }
}
`;
}

function receiptListenerTemplate(naming) {
  return `'use strict';

export default class Generate${naming.receiptClass} {
  static event = 'payment:succeeded';

  constructor(app) { this.app = app; }

  async handle(event = {}) {
    return await this.app.resolve('payment.studio').createReceipt(
      event.result || event.payment || event,
      {
        definition: '${naming.receiptClass}',
        tenantId: event.tenantId,
        correlationId: event.correlationId,
      },
    );
  }
}
`;
}

function emailListenerTemplate(naming) {
  return `'use strict';

export default class Email${naming.receiptClass} {
  static event = 'payment:receipt:created';

  constructor(app) { this.app = app; }

  async handle(event = {}) {
    if (!event.to) return { ok: false, skipped: true, reason: 'recipient_missing' };
    return await this.app.resolve('payment.studio').deliverReceipt(event.receiptId, {
      to: event.to,
      correlationId: event.correlationId,
    });
  }
}
`;
}

function genericListenerTemplate(className, event = 'payment:succeeded') {
  return `'use strict';

export default class ${className} {
  static event = '${escapeJs(event || 'payment:succeeded')}';

  constructor(app) { this.app = app; }

  async handle(payload = {}) {
    return payload;
  }
}
`;
}

function storyTemplate(naming, story) {
  const outcome = /declin|fail/.test(story)
    ? 'declined'
    : (/timeout/.test(story) ? 'timeout' : 'success');
  const status = outcome === 'success' ? 'succeeded' : 'failed';
  const refund = /partial-refund/.test(story);
  return `'use strict';

export default Object.freeze({
  data: {
    amount: 2599,
    currency: 'USD',
    orderId: 'order_demo_1001',
    idempotencyKey: '${naming.slug}-${story}-1001',
    provider: 'fake',
    customer: {
      id: 'customer_demo',
      name: 'Ada Lovelace',
      email: 'ada@example.test',
    },
    metadata: { story: '${story}' },
  },
  context: { locale: 'en', tenantId: 'demo' },
  fake: { outcome: '${outcome}' },
  expected: { status: '${status}', refundedAmount: ${refund ? 500 : 0} },
});
`;
}

function receiptViewWrites(base, naming, options = {}) {
  const directory = `${base}/receipts/${naming.receiptSlug}`;
  const writes = [
    [`${directory}/html.rnv`, viewTemplate(naming.receiptSlug, 'html')],
    [`${directory}/markdown.md`, viewTemplate(naming.receiptSlug, 'markdown')],
    [`${directory}/text.rnv`, viewTemplate(naming.receiptSlug, 'text')],
    [`${directory}/title.rnv`, viewTemplate(naming.receiptSlug, 'title')],
  ];
  if (options.includeLayout === true) writes.unshift([`${base}/layouts/receipt.rnv`, layoutTemplate('receipt')]);
  return writes;
}

function viewTemplate(_slug, format) {
  if (format === 'title') return 'Receipt {{ receipt.number }}\n';
  if (format === 'text') {
    return `Receipt {{ receipt.number }}
Status: {{ receipt.status }}
Total: {{ display.total }}
Transaction: {{ receipt.transactionId }}
`;
  }
  if (format === 'markdown') {
    return `---
title: Receipt {{ receipt.number }}
---

# Payment receipt

**Status:** {{ receipt.status }}

**Total:** {{ display.total }}

**Transaction:** {{ receipt.transactionId }}
`;
  }
  return `@extends('payment::layouts.receipt')
@section('content')
<h1>Payment receipt</h1>
<p>Receipt <strong>{{ receipt.number }}</strong></p>
<p>Status: {{ receipt.status }}</p>
<p>Total: {{ display.total }}</p>
<p>Transaction: {{ receipt.transactionId }}</p>
@endsection
`;
}

function layoutTemplate() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>@yield('title', 'Payment receipt')</title>
<style>
body{font-family:system-ui,sans-serif;background:#f5f7fb;color:#111827;margin:0;padding:32px}
.receipt{max-width:760px;margin:auto;background:#fff;padding:32px;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.08)}
table{width:100%;border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left}.muted{color:#6b7280}
</style>
</head>
<body><main class="receipt">@yield('content')</main></body>
</html>
`;
}

function componentTemplate(slug) {
  if (slug === 'amount') return '<span class="payment-amount">{{ amount }}</span>\n';
  if (slug === 'status-badge') return '<span class="payment-status payment-status-{{ status }}">{{ status }}</span>\n';
  return `<div class="payment-${slug}">{{ $slot }}</div>\n`;
}

function testTemplate(naming, options = {}) {
  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ${naming.className} from '../../app/Payments/${naming.type}/${naming.relativeClass}.js';

test('${naming.className} exposes deterministic payment intent', async () => {
  const payment = new ${naming.className}({
    amount: 2599,
    currency: 'USD',
    idempotencyKey: 'test-1',
  });
  const context = await payment.resolveContext();
  assert.equal(context.operation, '${escapeJs(options.operation || 'charge')}');
  assert.equal(context.money.amount, 2599);
});
`;
}

function escapeJs(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, '\\n');
}

function simpleDiff(before, after, relative) {
  if (before === after) return '';
  return `--- a/${relative}\n+++ b/${relative}\n@@\n-${before.slice(0, 400)}\n+${after.slice(0, 400)}\n`;
}

export default PaymentGenerator;
