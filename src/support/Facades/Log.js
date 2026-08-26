'use strict';
import { defineFacade } from '../Facade.js';
export const Log = defineFacade('Log', ['logger', 'log'], { owner: 'logger' });
export default Log;
