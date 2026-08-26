'use strict';
export default class TelemetryStore { constructor(){this.configuration=null;this.status='disconnected';} setConfiguration(value){this.configuration=value;} setStatus(value){this.status=String(value);} snapshot(){return Object.freeze({configuration:this.configuration,status:this.status});} }
