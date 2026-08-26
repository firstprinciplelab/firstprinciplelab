'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class TicketsPage extends SdspaPageDefinition {
  static id = 'support.tickets';
  static application = 'support';
  static path = '/support/tickets';
  static routeName = 'support.tickets';
  static view = 'sdspa.pages.support.tickets';
  static title = 'Tickets';
  static authorize = 'support.tickets.view';

  static async data(context) {
    context.throwIfAborted();
    const tickets = context.resolve('support.tickets');
    return {
      tickets: await tickets?.forUser?.(context.user, {
        signal: context.signal,
        query: context.query,
      }) ?? [],
    };
  }
}
