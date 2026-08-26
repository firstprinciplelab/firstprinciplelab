import { Facade, createFacade } from '../Facade.js';

class AuthFacade extends Facade {
    static getAccessor() { return 'auth'; }
}

export const Auth = createFacade(AuthFacade);