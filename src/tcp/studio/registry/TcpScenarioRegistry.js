'use strict';
export class TcpScenarioRegistry { constructor(registry){this.registry=registry;} all(){return this.registry.all('scenario');} get(id){return this.registry.get(id,'scenario');} require(id){return this.registry.require(id,'scenario');} }
export default TcpScenarioRegistry;
