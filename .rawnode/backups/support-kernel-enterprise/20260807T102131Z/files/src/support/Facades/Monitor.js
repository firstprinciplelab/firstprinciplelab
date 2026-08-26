'use strict';

import { Facade, createFacade } from '../Facade.js';

class MonitorFacade extends Facade {
  static getAccessor() { return 'monitor.runtime'; }
}

export const Monitor = createFacade(MonitorFacade);
export default Monitor;
