import { ExtensionRegistry } from './extensions/ExtensionRegistry.js';
import { coreEditorExtension } from './extensions/core.js';
import { assertDocument, createDocument } from './model/DocumentTree.js';
import { EditorTransaction } from './model/EditorTransaction.js';

export class EditorKernel {
  #registry; #snapshot; #started=false; #context;
  constructor({extensions=[],context={},includeCore=true}={}) {
    this.#registry=new ExtensionRegistry(); this.#context=context;
    if (includeCore) this.#registry.register(coreEditorExtension);
    this.#registry.registerMany(extensions);
  }
  get extensions(){return this.#snapshot;}
  async boot(){
    if(this.#started)return this;
    this.#snapshot=this.#registry.compile(this.#context);
    await this.#registry.ready(); await this.#snapshot.invokeHook('boot',this,this.#context);
    this.#started=true; return this;
  }
  createDocument(value={}){return createDocument(value);}
  async prepareDocument(value={}){const doc=createDocument(value);return this.#snapshot?this.#snapshot.invokeHook('document:create',doc,this.#context):doc;}
  async apply(document,transaction){
    assertDocument(document); const tx=EditorTransaction.from(transaction);
    const prepared=this.#snapshot?await this.#snapshot.invokeHook('transaction:before',tx,this.#context):tx;
    const next=prepared.apply(document); assertDocument(next);
    return this.#snapshot?this.#snapshot.invokeHook('transaction:after',next,{...this.#context,transaction:prepared}):next;
  }
  async shutdown(){if(!this.#started)return;await this.#snapshot.invokeHook('shutdown',this,this.#context);await this.#registry.teardown(this.#context);this.#started=false;}
}
