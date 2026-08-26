'use strict';

export function registerBuiltinScenarios(registry) {
  registry.register('saas.signup', ({ faker, options }) => {
    const user = faker.profile.user({ role: options.role || 'user' });
    const company = options.company === false ? null : faker.business.company();
    const session = faker.auth.session({ user });
    const events = [
      faker.analytics.event({ name: 'user.signed_up', user }),
      faker.analytics.event({ name: 'user.logged_in', user }),
    ];
    return {
      user,
      company,
      membership: company ? {
        id: `membership_test_${faker.random.string(16)}`,
        userId: user.id,
        companyId: company.id,
        role: options.role || 'owner',
        synthetic: true,
      } : null,
      session,
      events,
      welcomeEmail: {
        to: user.email,
        subject: `Welcome, ${user.firstName}`,
        template: 'auth/welcome',
        data: { user, company },
        synthetic: true,
      },
      synthetic: true,
    };
  }, { description: 'A coherent SaaS signup graph.', builtin: true });

  registry.register('commerce.checkout', ({ faker, options }) => {
    const customer = options.customer || faker.profile.customer();
    const cart = faker.commerce.cart({ itemCount: options.itemCount });
    const order = faker.commerce.order({ cart, customer, status: options.status || 'paid' });
    const payment = {
      id: faker.finance.transactionId(),
      orderId: order.id,
      amount: order.total,
      currency: order.currency,
      status: order.status === 'paid' ? 'captured' : 'pending',
      method: faker.finance.testCard(),
      synthetic: true,
    };
    const shipment = options.shipment === false ? null : faker.logistics.shipment({ destination: customer.address });
    return {
      customer,
      cart,
      order,
      payment,
      shipment,
      events: [
        faker.analytics.event({ name: 'checkout.started', userId: customer.id, properties: { cartId: cart.id } }),
        faker.analytics.event({ name: 'order.completed', userId: customer.id, properties: { orderId: order.id, total: order.total } }),
      ],
      synthetic: true,
    };
  }, { description: 'A complete cart, payment, order, and shipment graph.', builtin: true });

  registry.register('blog.withComments', ({ faker, options }) => {
    const author = options.author || faker.profile.user();
    const article = faker.content.article({ author, status: 'published' });
    const count = options.comments ?? faker.random.int(2, 10);
    const comments = Array.from({ length: count }, () => faker.content.comment({ articleId: article.id }));
    return { article, comments, synthetic: true };
  }, { description: 'A published article with related comments.', builtin: true });

  registry.register('chat.room', ({ faker, options }) => {
    const members = Array.from({ length: options.members ?? 5 }, () => faker.profile.user());
    const room = {
      id: `room_test_${faker.random.string(16)}`,
      name: options.name || faker.lorem.words(3),
      members: members.map((member) => member.id),
      synthetic: true,
    };
    const messages = Array.from({ length: options.messages ?? 20 }, (_, index) => {
      const sender = faker.random.choice(members);
      return {
        id: `msg_test_${faker.random.string(18)}`,
        roomId: room.id,
        senderId: sender.id,
        text: faker.lorem.sentence(),
        sentAt: new Date(faker.now().getTime() - ((options.messages ?? 20) - index) * 30_000),
        synthetic: true,
      };
    });
    return { room, members, messages, synthetic: true };
  }, { description: 'A chat room with members and ordered messages.', builtin: true });

  return registry;
}

export default registerBuiltinScenarios;
