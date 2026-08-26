'use strict';

import { Facade, createFacade } from '../Facade.js';

class SecurityFacade extends Facade {
  static getAccessor() { return 'security'; }
}

export const Security = createFacade(SecurityFacade);
export default Security;
