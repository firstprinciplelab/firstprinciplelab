// src/support/Facades/Router.js

import { Facade, createFacade } from '../Facade.js';
// import { Router } from '../../http/Router.js';

class RouterFacade extends Facade {
  /**
   * Return the key used to bind the Router in the Container.
   * In bootstrap/app.js, we bound the 'Router' class itself.
   */
  // static getAccessor() {
  //   return Router;
  // }
  static getAccessor() { // Matches Base Class
        return 'router';
    }
}

// Wrap the class in the Proxy so static calls (Route.get) are forwarded
export const Router = createFacade(RouterFacade);