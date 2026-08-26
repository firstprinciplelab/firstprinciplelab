'use strict';

import { Facade, createFacade } from '../Facade.js';

class StorageFacade extends Facade {
  static getAccessor() {
    return 'storage';
  }
}

export const Storage = createFacade(StorageFacade);
export default Storage;


