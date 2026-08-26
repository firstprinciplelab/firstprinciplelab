'use strict';
export class HttpDefinitionRegistrar { constructor(options={}){this.registry=options.registry||null;this.router=options.router||null;} register(definitions=[],options={}){const registered=[];for(const definition of definitions){const entry=this.registry?.register?.(definition,{replace:options.replace===true});if(entry)registered.push(entry);}return{ok:true,registered};} }
export default HttpDefinitionRegistrar;
