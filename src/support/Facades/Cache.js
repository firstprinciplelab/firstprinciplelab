'use strict';
import { defineFacade } from '../Facade.js';
export const Cache = defineFacade('Cache', ['cache.repository', 'cache'], { owner: 'cache' });
export default Cache;
