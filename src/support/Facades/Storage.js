'use strict';
import { defineFacade } from '../Facade.js';
export const Storage = defineFacade('Storage', ['storage', 'fs'], { owner: 'fs' });
export default Storage;
