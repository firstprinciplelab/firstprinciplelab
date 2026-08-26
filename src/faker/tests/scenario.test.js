'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker } from '../src/index.js';

test('commerce checkout scenario produces a coherent object graph', async () => {
  const faker = createFaker({ seed: 'checkout' });
  try {
    const graph = await faker.scenario.run('commerce.checkout', { itemCount: 3 });
    assert.equal(graph.cart.items.length, 3);
    assert.equal(graph.order.customer.id, graph.customer.id);
    assert.equal(graph.payment.orderId, graph.order.id);
    assert.equal(graph.payment.amount, graph.order.total);
    assert.equal(graph.shipment.destination.formatted, graph.customer.address.formatted);
    assert.equal(graph.synthetic, true);
  } finally { faker.close(); }
});

test('SaaS and blog scenarios preserve relationships', async () => {
  const faker = createFaker({ seed: 'scenarios' });
  try {
    const signup = await faker.scenario.run('saas.signup');
    assert.equal(signup.membership.userId, signup.user.id);
    assert.equal(signup.membership.companyId, signup.company.id);
    assert.equal(signup.session.userId, signup.user.id);

    const blog = await faker.scenario.run('blog.withComments', { comments: 4 });
    assert.equal(blog.comments.length, 4);
    assert.ok(blog.comments.every((comment) => comment.articleId === blog.article.id));
  } finally { faker.close(); }
});
