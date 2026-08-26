'use strict';
import { inspectBinding } from '../support/index.js';
export class TcpIntegrationAnalyzer { constructor(app=null){this.app=app;} probe(name){const bindings={events:['events'],redis:['redis','redis.default'],cache:['cache'],security:['security'],unified:['unified','unified.server'],routes:['routes.tcp','router.tcp'],microservice:['microservice'],mongo:['mongo','db'],validator:['validator','validator.manager']}[name]||[name];const probes=bindings.map((binding)=>inspectBinding(this.app,binding));return{name,available:probes.some((entry)=>entry.bound),bindings:probes};} all(){return Object.fromEntries(['events','redis','cache','security','unified','routes','microservice','mongo','validator'].map((name)=>[name,this.probe(name)]));} }
export default TcpIntegrationAnalyzer;
