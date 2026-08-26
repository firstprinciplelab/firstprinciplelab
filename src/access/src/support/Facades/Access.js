'use strict';

import { Facade, createFacade } from '../Facade.js';

class AccessFacade extends Facade {
  static getAccessor() { return 'access'; }
}

export const Access = createFacade(AccessFacade);
export default Access;
