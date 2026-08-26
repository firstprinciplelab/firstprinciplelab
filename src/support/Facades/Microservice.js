'use strict';
import { Facade, createFacade } from '../Facade.js';
class MicroserviceFacade extends Facade { static getAccessor() { return 'microservice'; } }
export const Microservice = createFacade(MicroserviceFacade);
export const Services = Microservice;
export default Microservice;
