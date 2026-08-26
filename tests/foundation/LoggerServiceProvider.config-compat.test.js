'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import currentConfig from '../current-logger-config.js';
import enterpriseConfig from '../enterprise-logger-config.js';
import { LoggerServiceProvider } from '../src/foundation/providers/LoggerServiceProvider.js';
import { LoggerConfiguration } from '#logger';

class Container {
  constructor() { this.m = new Map(); this.a = new Map(); }
  instance(k,v){this.m.set(k,v);return v;} singleton(k,f){return this.instance(k,f(this));}
  alias(a,t){this.a.set(a,t);} has(k){return this.m.has(k)||this.a.has(k);} resolve(k){return this.m.get(this.a.get(k)||k);}
  tag(){} tagged(){return [];}
}
class App {
  constructor(logger){this.container=new Container();this.instance('config',{get:(key)=>key==='logger'?logger:key==='app'?{name:'Compat App',env:'development'}:key==='app.name'?'Compat App':key==='app.env'?'development':undefined});}
  instance(k,v){return this.container.instance(k,v);} singleton(k,f){return this.container.singleton(k,f);} resolve(k){return this.container.resolve(k);}
}
const original = { ...process.env };
test.afterEach(()=>{for(const key of Object.keys(process.env))if(!(key in original))delete process.env[key];Object.assign(process.env,original);delete globalThis.logger;delete globalThis.log;});

test('the exact uploaded legacy config boots without migration', async()=>{
  process.env.APP_ENV='development'; process.env.LOG_GLOBALS='false'; process.env.LOG_PROCESS_ERRORS='false'; process.env.LOG_CONSOLE_ENABLED='false';
  const app=new App(currentConfig); const provider=new LoggerServiceProvider(app); provider.register(); await provider.init(); await provider.boot();
  assert.equal(app.resolve('logger.configuration').get('level'),'debug');
  assert.equal(provider.health().status,'healthy'); await provider.teardown();
});

test('the proposed enterprise config is strictly valid and boots', async()=>{
  process.env.APP_ENV='development'; process.env.LOG_GLOBALS='false'; process.env.LOG_PROCESS_ERRORS='false'; process.env.LOG_CONSOLE_ENABLED='false';
  const compiled=new LoggerConfiguration(enterpriseConfig,{defaults:false,strict:true});
  assert.equal(compiled.get('channel'),'stack');
  const app=new App(enterpriseConfig); const provider=new LoggerServiceProvider(app); provider.register(); await provider.init(); await provider.boot();
  assert.equal(provider.health().status,'healthy');
  const doctor=await provider.doctor(); assert.equal(doctor.ok,true,JSON.stringify(doctor,null,2));
  await provider.teardown();
});