'use strict';

// src/support/Facades/Cache.js

import { Facade, createFacade } from '../Facade.js';

class CacheFacade extends Facade {
  static getAccessor() { return 'cache.repository'; }
}

export const Cache = createFacade(CacheFacade);
export default Cache;
