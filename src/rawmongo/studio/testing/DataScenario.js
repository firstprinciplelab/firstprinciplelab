'use strict';
export class DataScenario { constructor(options = {}) { this.subject = options.subject || null; this.name = options.name || 'default'; this.data = Object.freeze({ ...(options.data || {}) }); this.expected = Object.freeze({ ...(options.expected || {}) }); Object.freeze(this); } }
export default DataScenario;
