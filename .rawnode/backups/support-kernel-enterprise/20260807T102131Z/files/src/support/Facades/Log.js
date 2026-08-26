// src/support/Facades/Log.js

import { Facade, createFacade } from '../Facade.js';

class LogFacade extends Facade {
  static getAccessor() {
    // resolves app.resolve('logger')
    return 'logger';
  }
}

export const Log = createFacade(LogFacade);
export default Log;
