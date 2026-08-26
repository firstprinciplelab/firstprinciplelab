'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class OverviewPage extends SdspaPageDefinition {
  static id = 'support.overview';
  static application = 'support';
  static path = '/support';
  static routeName = 'support.overview';
  static view = 'sdspa.pages.support.overview';
  static title = 'Support Overview';

  static async data(context) {
    const tickets = context.resolve('support.tickets');
    return {
      openTickets: await tickets?.countOpen?.({ user: context.user }) ?? 0,
    };
  }
}
