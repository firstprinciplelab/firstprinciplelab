'use strict';
const PRESETS=Object.freeze({
 fade:Object.freeze({enter:[{opacity:0},{opacity:1}],leave:[{opacity:1},{opacity:0}],options:{duration:160,easing:'ease-out'}}),
 'slide-fade':Object.freeze({enter:[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],leave:[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-6px)'}],options:{duration:180,easing:'ease-out'}}),
 scale:Object.freeze({enter:[{opacity:0,transform:'scale(.985)'},{opacity:1,transform:'scale(1)'}],leave:[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.99)'}],options:{duration:150,easing:'ease-out'}}),
 'live-update':Object.freeze({update:[{opacity:.7},{opacity:1}],options:{duration:120,easing:'ease-out'}}),
});
export class TransitionRegistry{
 constructor(options={}){this.values=new Map();for(const[name,value]of Object.entries(PRESETS))this.register(name,value);for(const[name,value]of Object.entries(options.transitions||{}))this.register(name,value,{replace:true});}
 register(name,definition,options={}){const key=String(name||'').trim();if(!key)throw new TypeError('Transition name is required.');if(this.values.has(key)&&options.replace!==true)throw new Error(`CSS transition '${key}' already exists.`);this.values.set(key,Object.freeze({name:key,enter:definition.enter||null,leave:definition.leave||null,update:definition.update||null,options:Object.freeze({...definition.options}),metadata:Object.freeze({...definition.metadata})}));return this;}
 get(name){return this.values.get(String(name))||null;}all(){return[...this.values.values()];}snapshot(){return Object.freeze({count:this.values.size,transitions:this.all().map((value)=>({name:value.name,phases:['enter','leave','update'].filter((phase)=>value[phase]),options:{...value.options}}))});}
}
export const transitionRegistry=new TransitionRegistry();export default transitionRegistry;
