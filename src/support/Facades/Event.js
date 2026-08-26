'use strict';
import { defineFacade } from '../Facade.js';
export const Event = defineFacade('Event', ['events', 'event.dispatcher', 'event.bus'], { owner: 'events' });
export default Event;
