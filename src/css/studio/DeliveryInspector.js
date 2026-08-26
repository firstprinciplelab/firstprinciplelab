'use strict';
export class DeliveryInspector { constructor(options={}){this.delivery=options.delivery;} plan(context={}){return this.delivery.plan(context);} snapshot(){return this.delivery.snapshot();} } export default DeliveryInspector;
