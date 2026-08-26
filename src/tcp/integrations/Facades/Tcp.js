'use strict';

let application = null;

export class Tcp {
  static setApplication(app) { application = app; return this; }
  static getApplication() { return application; }
  static manager() {
    if (!application) throw new Error('TCP facade application has not been configured');
    return application.resolve?.('tcp.manager') || application.container?.resolve?.('tcp.manager');
  }
  static server(name, options) { return this.manager().server(name, options); }
  static client(name, options) { return this.manager().client(name, options); }
  static listen(name, options) { return this.manager().listen(name, options); }
  static connect(name, options) { return this.manager().connect(name, options); }
  static to(room, name) { return this.manager().to(room, name); }
  static broadcast(event, data, name) { return this.manager().broadcast(event, data, name); }
  static connection(id, name) { return this.manager().connection(id, name); }
  static health() { return this.manager().health(); }
  static snapshot() { return this.manager().snapshot(); }
}

export default Tcp;
