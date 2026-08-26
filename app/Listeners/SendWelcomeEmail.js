'use strict';

/**
 * Used by config:
 *   "@listeners/SendWelcomeEmail"
 *
 * EventServiceProvider will instantiate this class once and reuse it.
 * It will call .handle(eventObj).
 */
export default class SendWelcomeEmail {
  constructor(app) {
    this.app = app;
    this.logger = app?.resolve?.('logger') || console;
    this.mailer = app?.resolve?.('mailer') || null; // optional
  }

  async handle(event) {
    const user = event?.user;
    if (!user) return;

    // Keep non-blocking: mailer should be async (Promise)
    if (this.mailer?.send) {
      await this.mailer.send({
        to: user.email,
        subject: 'Welcome!',
        text: `Hi ${user.name || ''} — welcome to RawNode.`
      });
    } else {
      this.logger.info('[SendWelcomeEmail] mailer not configured; would email:', user.email);
    }
  }
}
