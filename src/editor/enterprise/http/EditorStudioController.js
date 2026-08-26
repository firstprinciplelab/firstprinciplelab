export class EditorStudioController{
 constructor({documents,view=null,authorize=async()=>true,config={}}={}){if(!documents)throw new TypeError('EditorStudioController requires a documents service.');this.documents=documents;this.view=view;this.authorize=authorize;this.config=config;}
 async show(request,response){
  const documentId=request?.params?.documentId??request?.param?.('documentId');const actor=request?.user??request?.auth?.user??null;
  if(!documentId)return this.#error(response,400,'Document id is required.');if(!await this.authorize('editor.read',actor,{documentId}))return this.#error(response,403,'Forbidden');
  const document=await this.documents.get(documentId);if(!document)return this.#error(response,404,'Document not found.');
  const data={documentId,title:document.title??'Untitled',document,editorConfig:this.#publicConfig()};
  this.#headers(response);
  if(typeof response?.view==='function')return response.view(this.config.view??'editor.studio',data);
  if(typeof this.view?.render==='function'){const html=await this.view.render(this.config.view??'editor.studio',data);return response?.html?.(html)??html;}
  throw new Error('RawNode View is required to render Editor Studio.');
 }
 async create(request,response){
  const actor=request?.user??request?.auth?.user??null;if(!await this.authorize('editor.create',actor,request?.body??{}))return this.#error(response,403,'Forbidden');
  const document=await this.documents.create({...request.body,createdBy:actor?.id??actor?.userId??null});return response?.status?.(201)?.json?.({data:document})??{data:document};
 }
 #publicConfig(){const {realtime=true,comments=true,workflow=true,autosave=1500,maxDocumentBytes=5_000_000}=this.config;return{protocol:3,realtime,comments,workflow,autosave,maxDocumentBytes};}
 #headers(response){response?.setHeader?.('X-Content-Type-Options','nosniff');response?.setHeader?.('Referrer-Policy','strict-origin-when-cross-origin');response?.setHeader?.('Permissions-Policy','camera=(), microphone=(), geolocation=()');}
 #error(response,status,message){if(typeof response?.status==='function'){const result=response.status(status);return result?.json?.({error:{status,message}})??result?.send?.(message);}return{status,error:message};}
}
