'use strict';
import config from '../config/institutional-onboarding.js';
import { bootOnboardingRuntime } from '../app/Onboarding/Runtime/OnboardingRuntime.js';
export default async function bootFirstPrincipleLabOnboarding(options={}){
  if(config.enabled===false)return null;
  const runtime=await bootOnboardingRuntime({...options,config:{...config,...(options.config||{})}});
  bind(options.app||options.institutional?.app,'onboarding',runtime);
  return runtime;
}
function bind(app,key,value){try{if(typeof app?.instance==='function')app.instance(key,value);else if(typeof app?.singleton==='function')app.singleton(key,()=>value);else if(app)app[key]=value;}catch{}}
