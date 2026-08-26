import { ConnectionFactory } from './ConnectionFactory.js';

export class DatabaseServiceProvider {
  constructor(app) {
    this.app = app;
  }

  /**
   * Register the binding in the container.
   */
  register() {
    // 1. Resolve the Config Engine
    // This works because ConfigServiceProvider ran first in bootstrap/app.js
    const config = this.app.resolve('config');

    // 2. Get Connection Settings
    // We look up 'database.connections.mongodb' from config/database.js
    const settings = config.get('database.connections.mongodb');

    // 3. Construct Configuration for Factory
    // We build the URL dynamically from the config parts
    const factoryConfig = {
      url: `mongodb://${settings.host}:${settings.port}`,
      database: settings.database
    };

    // 4. Bind 'db' as a Singleton
    this.app.singleton('db', () => {
      return new ConnectionFactory(factoryConfig);
    });
  }

  /**
   * Boot: Establish the connection when the app starts.
   */
  async boot() {
    const dbFactory = this.app.resolve('db');
    await dbFactory.connect();
  }
}