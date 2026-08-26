

'use strict';

// bootstrap/app.js

import process from 'node:process';
import { Application } from '../src/foundation/Application.js';

/**
 * --------------------------------------------------------------------------
 * Create The Application
 * --------------------------------------------------------------------------
 * The first thing we do is create a new RawNode application instance which
 * serves as the "glue" for all the components of this framework.
 */

// 1. Instantiate the Application
// We pass process.cwd() so the App knows the project root path.
const app = new Application(process.cwd());

/**
 * --------------------------------------------------------------------------
 * Boot The Application
 * --------------------------------------------------------------------------
 * This method triggers the ServiceProviderManager to auto-discover all
 * providers in 'app/Providers', registers them, and runs the
 * Bootstrapper to initialize the system (Database, Session, etc.).
 */

//await app.boot();

/**
 * --------------------------------------------------------------------------
 * Return The Application
 * --------------------------------------------------------------------------
 * This instance is returned to the calling script (like bin/raw or server.js)
 * so it can start the HTTP server or handle CLI commands.
 */

export default app;