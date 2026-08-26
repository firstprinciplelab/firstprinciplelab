const NAME=/^[a-z][a-z0-9]*(?:[._/-][a-z0-9]+)*$/i;

export class EditorExtensionError extends Error {
  constructor(message, details = undefined) {
    super(message); this.name='EditorExtensionError'; this.code='ERR_EDITOR_EXTENSION'; this.details=details;
  }
}

function normalizeList(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new EditorExtensionError('Extension collection must be an array.');
  return value;
}

function normalizeExtension(extension) {
  if (!extension || typeof extension!=='object') throw new EditorExtensionError('Extension must be an object.');
  const name=String(extension.name??'').trim();
  if (!NAME.test(name)) throw new EditorExtensionError(`Invalid extension name "${name}".`);
  return Object.freeze({
    name,
    version:String(extension.version??'0.0.0'),
    priority:Number.isFinite(extension.priority)?extension.priority:100,
    dependencies:Object.freeze(normalizeList(extension.dependencies).map(String)),
    optionalDependencies:Object.freeze(normalizeList(extension.optionalDependencies).map(String)),
    nodes:Object.freeze(normalizeList(extension.nodes)),
    marks:Object.freeze(normalizeList(extension.marks)),
    commands:Object.freeze(normalizeList(extension.commands)),
    keymaps:Object.freeze(normalizeList(extension.keymaps)),
    inputRules:Object.freeze(normalizeList(extension.inputRules)),
    serializers:Object.freeze(normalizeList(extension.serializers)),
    renderers:Object.freeze(normalizeList(extension.renderers)),
    hooks:Object.freeze({ ...(extension.hooks??{}) }),
    capabilities:Object.freeze(normalizeList(extension.capabilities).map(String)),
    setup:typeof extension.setup==='function'?extension.setup:null,
    teardown:typeof extension.teardown==='function'?extension.teardown:null,
    source:extension,
  });
}

function topoSort(extensions) {
  const byName=new Map(extensions.map((x)=>[x.name,x]));
  const temporary=new Set(); const permanent=new Set(); const result=[];
  const visit=(extension,path=[])=>{
    if (permanent.has(extension.name)) return;
    if (temporary.has(extension.name)) throw new EditorExtensionError('Extension dependency cycle.',{cycle:[...path,extension.name]});
    temporary.add(extension.name);
    for (const depName of extension.dependencies) {
      const dep=byName.get(depName);
      if (!dep) throw new EditorExtensionError(`Extension "${extension.name}" requires missing extension "${depName}".`);
      visit(dep,[...path,extension.name]);
    }
    temporary.delete(extension.name); permanent.add(extension.name); result.push(extension);
  };
  [...extensions].sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name)).forEach((x)=>visit(x));
  return result;
}

function compileNamed(items, kind, owners) {
  const map=new Map();
  for (const [owner,list] of items) {
    for (const value of list) {
      if (!value || typeof value!=='object' || typeof value.name!=='string') {
        throw new EditorExtensionError(`${kind} contributions require a name.`,{owner});
      }
      if (map.has(value.name)) throw new EditorExtensionError(`Duplicate ${kind} "${value.name}".`,{owners:[owners.get(`${kind}:${value.name}`),owner]});
      map.set(value.name,Object.freeze({ ...value, extension:owner })); owners.set(`${kind}:${value.name}`,owner);
    }
  }
  return map;
}

export class ExtensionRegistry {
  #extensions=new Map(); #snapshot=null; #setups=[];

  register(extension) {
    if (this.#snapshot) throw new EditorExtensionError('Extension registry is compiled and immutable.');
    const normalized=normalizeExtension(extension);
    if (this.#extensions.has(normalized.name)) throw new EditorExtensionError(`Extension "${normalized.name}" is already registered.`);
    this.#extensions.set(normalized.name,normalized); return this;
  }

  registerMany(extensions) { for (const extension of extensions) this.register(extension); return this; }

  has(name) { return this.#extensions.has(name); }

  compile(context = {}) {
    if (this.#snapshot) return this.#snapshot;
    const ordered=topoSort([...this.#extensions.values()]);
    const owners=new Map();
    const collect=(field)=>ordered.map((x)=>[x.name,x[field]]);
    const hooks=new Map();
    for (const extension of ordered) for (const [name,hook] of Object.entries(extension.hooks)) {
      if (typeof hook!=='function') throw new EditorExtensionError(`Hook "${name}" from "${extension.name}" must be a function.`);
      const list=[...(hooks.get(name)??[])]; list.push({extension:extension.name,handler:hook}); hooks.set(name,Object.freeze(list));
    }
    const capabilities=new Map();
    for (const extension of ordered) for (const capability of extension.capabilities) {
      const list=[...(capabilities.get(capability)??[])]; list.push(extension.name); capabilities.set(capability,Object.freeze(list));
    }
    const snapshot={
      extensions:new Map(ordered.map((x)=>[x.name,x])),
      nodes:compileNamed(collect('nodes'),'node',owners),
      marks:compileNamed(collect('marks'),'mark',owners),
      commands:compileNamed(collect('commands'),'command',owners),
      serializers:compileNamed(collect('serializers'),'serializer',owners),
      renderers:compileNamed(collect('renderers'),'renderer',owners),
      keymaps:Object.freeze(ordered.flatMap((x)=>x.keymaps.map((item)=>Object.freeze({...item,extension:x.name})))),
      inputRules:Object.freeze(ordered.flatMap((x)=>x.inputRules.map((item)=>Object.freeze({...item,extension:x.name})))),
      hooks,
      capabilities,
      async invokeHook(name,payload,hookContext=context) {
        let value=payload;
        for (const entry of hooks.get(name)??[]) {
          const next=await entry.handler(value,hookContext);
          if (next!==undefined) value=next;
        }
        return value;
      },
    };
    this.#snapshot=Object.freeze(snapshot);
    for (const extension of ordered) if (extension.setup) this.#setups.push(Promise.resolve(extension.setup({ ...context, registry:this.#snapshot })));
    return this.#snapshot;
  }

  async ready() { await Promise.all(this.#setups); return this.#snapshot; }

  async teardown(context={}) {
    const ordered=[...this.#extensions.values()].reverse();
    for (const extension of ordered) if (extension.teardown) await extension.teardown(context);
    this.#setups=[];
  }
}
