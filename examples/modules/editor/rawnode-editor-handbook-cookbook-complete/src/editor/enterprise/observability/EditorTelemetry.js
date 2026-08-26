import { performance } from 'node:perf_hooks';
export class EditorTelemetry{
 #counters=new Map();#histograms=new Map();
 constructor({sink=null,prefix='rawnode_editor'}={}){this.sink=sink;this.prefix=prefix;}
 increment(name,value=1,labels={}){const key=this.#key(name,labels);this.#counters.set(key,(this.#counters.get(key)??0)+value);this.sink?.counter?.(`${this.prefix}_${name}`,value,labels);}
 observe(name,value,labels={}){const key=this.#key(name,labels);const row=this.#histograms.get(key)??{count:0,sum:0,min:Infinity,max:-Infinity};row.count++;row.sum+=value;row.min=Math.min(row.min,value);row.max=Math.max(row.max,value);this.#histograms.set(key,row);this.sink?.observe?.(`${this.prefix}_${name}`,value,labels);}
 async measure(name,operation,labels={}){const start=performance.now();try{const result=await operation();this.observe(`${name}_milliseconds`,performance.now()-start,{...labels,status:'ok'});return result;}catch(error){this.increment(`${name}_errors_total`,1,{...labels,code:error?.code??'unknown'});this.observe(`${name}_milliseconds`,performance.now()-start,{...labels,status:'error'});throw error;}}
 snapshot(){return{counters:Object.fromEntries(this.#counters),histograms:Object.fromEntries(this.#histograms),timestamp:Date.now()};}
 prometheus(){const lines=[];for(const[key,value]of this.#counters)lines.push(`${this.prefix}_${key} ${value}`);for(const[key,row]of this.#histograms){lines.push(`${this.prefix}_${key}_count ${row.count}`,`${this.prefix}_${key}_sum ${row.sum}`,`${this.prefix}_${key}_min ${Number.isFinite(row.min)?row.min:0}`,`${this.prefix}_${key}_max ${Number.isFinite(row.max)?row.max:0}`);}return lines.join('\n')+'\n';}
 #key(name,labels){const suffix=Object.entries(labels).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}_${String(v).replace(/\W+/g,'_')}`).join('__');return suffix?`${name}__${suffix}`:name;}
}
