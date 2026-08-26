// app/Providers/MailCenterServiceProvider.js
import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();
import { User } from '#models/User.js';
import MailCenterService from '#servicesMail/MailCenterService.js';
import { mailUserRoom } from '#servicesMail/MailRealtimeService.js';
import { clean, idOf, value } from '#servicesMail/MailSupport.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') {
    return app.singleton(key, factory);
  }

  if (typeof app?.container?.singleton === 'function') {
    return app.container.singleton(key, factory);
  }

  throw new Error(
    `[MailCenterServiceProvider] Application cannot register singleton '${key}'.`
  );
}

export default class MailCenterServiceProvider {
  static dependencies = ['app'];
  static priority = 38;
  static provides = [
    'mail.center',
    'mail.mailbox',
    'mail.dispatch',
    'mail.inbound',
    'mail.uploads',
    'mail.realtime',
    'mail.realtime.tickets',
  ];

  constructor(app) {
    this.app = app;
    this._namespaceBound = false;
  }

  register() {
    bindSingleton(this.app, 'mail.center', () => new MailCenterService({
      mail: safeResolve(this.app, 'mail.manager') || safeResolve(this.app, 'mail'),
      storage: safeResolve(this.app, 'storage'),
      events: safeResolve(this.app, 'events'),
      ws: safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket'),
      cache: safeResolve(this.app, 'cache'),
      logger: safeResolve(this.app, 'logger', console),
    }));

    bindSingleton(this.app, 'mail.mailbox', () => this.app.resolve('mail.center').mailbox);
    bindSingleton(this.app, 'mail.dispatch', () => this.app.resolve('mail.center').dispatch);
    bindSingleton(this.app, 'mail.inbound', () => this.app.resolve('mail.center').inbound);
    bindSingleton(this.app, 'mail.uploads', () => this.app.resolve('mail.center').uploads);
    bindSingleton(this.app, 'mail.realtime', () => this.app.resolve('mail.center').realtime);
    bindSingleton(this.app, 'mail.realtime.tickets', () => this.app.resolve('mail.center').tickets);

    if (typeof this.app.mailbox !== 'function') this.app.mailbox = () => this.app.resolve('mail.mailbox');
    if (typeof this.app.mailCenter !== 'function') this.app.mailCenter = () => this.app.resolve('mail.center');
  }

    async boot() {
    if (process.env.MAIL_CENTER_ENABLED === 'false') {
      console.warn('[MailCenterServiceProvider] Disabled by configuration.');
      return;
    }

    const center = this.app.resolve('mail.center');

    if (!center) {
      throw new Error(
        '[MailCenterServiceProvider] mail.center was not registered.'
      );
    }

    const storage = safeResolve(this.app, 'storage');
    const attachmentDisk = String(
      process.env.MAIL_ATTACHMENT_DISK || center.uploads?.diskName || 'private',
    ).trim();
    const mounts = storage?.config?.()?.mounts || {};

    if (!storage?.disk) {
      throw new Error(
        '[MailCenterServiceProvider] RawNode storage is unavailable for mail attachments.',
      );
    }

    if (Object.keys(mounts).length > 0 && !mounts[attachmentDisk]) {
      throw new Error(
        `[MailCenterServiceProvider] Mail attachment disk '${attachmentDisk}' is not configured. ` +
        `Configured mounts: ${Object.keys(mounts).join(', ') || '(none)'}.`,
      );
    }

    this.bindNamespace();

    const health = typeof center.health === 'function'
      ? center.health()
      : { status: 'registered' };

    console.log('[MailCenterServiceProvider] Ready', {
      mailbox: Boolean(center.mailbox),
      dispatch: Boolean(center.dispatch),
      inbound: Boolean(center.inbound),
      uploads: Boolean(center.uploads),
      realtime: Boolean(center.realtime),
      attachmentDisk,
    });

    const events = safeResolve(this.app, 'events');

    if (events?.dispatch) {
      await Promise.resolve(
        events.dispatch('mail:center:ready', health)
      ).catch((error) => {
        console.warn(
          '[MailCenterServiceProvider] Could not dispatch ready event:',
          error?.message || error
        );
      });
    }
  }

  bindNamespace() {
    if (this._namespaceBound || process.env.MAIL_REALTIME === 'false') return;
    const ws = safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket');
    if (!ws?.of) return;
    const namespace = ws.of('/mail');
    if (!namespace?.use || !namespace?.on) return;
    const tickets = this.app.resolve('mail.realtime.tickets');

    namespace.use(async (socket, next) => {
      try {
        const ticket = socket?.handshake?.query?.ticket
          || socket?.handshake?.query?.token
          || socket?.auth?.ticket
          || '';
        const claims = tickets.verify(ticket);
        const user = await User.find(claims.sub);
        if (!user || value(user, 'status', 'active') !== 'active') throw new Error('Mail realtime user is unavailable.');
        socket.data = socket.data || Object.create(null);
        socket.data.user = user;
        socket.data.claims = claims;
        socket.user = user;
        next?.();
      } catch (error) {
        next?.(error);
      }
    });

    namespace.on('connection', (socket) => {
      const user = socket?.data?.user || socket?.user || null;
      const uid = idOf(user);
      if (!uid) return socket.disconnect?.(1008, 'Unauthenticated');
      socket.join?.(mailUserRoom(uid));
      socket.emit?.('mail:ready', { ok: true, user_id: uid, connected_at: new Date().toISOString() });

      socket.on?.('mail:ping', (payload = {}, ack = null) => {
        if (typeof ack === 'function') ack({ ok: true, at: new Date().toISOString(), echo: clean(payload?.id, 100) });
      });
    });

    this._namespaceBound = true;
  }
}

export { MailCenterServiceProvider };