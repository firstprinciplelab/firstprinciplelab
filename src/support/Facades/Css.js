'use strict';
import { Facade, createFacade } from '../Facade.js';
class CssFacade extends Facade { static getAccessor(){ return 'css'; } }
export const Css=createFacade(CssFacade);export default Css;
