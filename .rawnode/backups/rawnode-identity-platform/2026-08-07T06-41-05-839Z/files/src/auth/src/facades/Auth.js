'use strict';

import { Facade, createFacade } from '#support/Facade.js';

class AuthFacade extends Facade {
  static getAccessor() { return 'auth'; }
}

export const Auth = createFacade(AuthFacade);
export default Auth;
