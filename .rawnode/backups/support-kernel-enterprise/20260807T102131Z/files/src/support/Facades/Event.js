import { Facade, createFacade } from '../Facade.js'; // Adjust path to your base Facade.js

class EventFacade extends Facade {
  /**
   * Return the key bound in the container.
   */
  static getAccessor() {
    return 'events'; // This matches app.singleton('events', ...)
  }
}

export const Event = createFacade(EventFacade);