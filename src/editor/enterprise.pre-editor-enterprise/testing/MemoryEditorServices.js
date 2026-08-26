import { createDocument } from '../model/DocumentTree.js';
import { EditorTransaction } from '../model/EditorTransaction.js';
export class MemoryDocumentService{
 #documents=new Map();
 constructor(documents=[]){for(const value of documents){const doc=createDocument(value);this.#documents.set(doc.id,doc);}}
 async get(id){return this.#documents.get(id)??null;}
 async create(value){const doc=createDocument(value);this.#documents.set(doc.id,doc);return doc;}
 async put(value){const doc=createDocument(value);this.#documents.set(doc.id,doc);return doc;}
}
export class MemoryTransactionService{
 #documents;#history=new Map();
 constructor(documents){this.#documents=documents;}
 async commit(documentId,value){const document=await this.#documents.get(documentId);if(!document)throw new Error('Document not found.');const tx=EditorTransaction.from(value);const next=tx.apply(document);const version=(document.version??0)+1;await this.#documents.put({...next,version});const rows=this.#history.get(documentId)??[];rows.push({...tx.toJSON(),version});this.#history.set(documentId,rows);return{transaction:tx.toJSON(),version};}
 async since(documentId,version){return{transactions:(this.#history.get(documentId)??[]).filter((x)=>x.version>version),version:Math.max(version,...(this.#history.get(documentId)??[]).map((x)=>x.version))};}
}
