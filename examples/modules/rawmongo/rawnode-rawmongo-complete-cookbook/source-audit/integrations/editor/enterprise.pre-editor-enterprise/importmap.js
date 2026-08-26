export function editorEnterpriseImportMap({base='/assets/js/editor'}={}){
 const root=base.replace(/\/$/,'');return Object.freeze({
  '#editor/enterprise':`${root}/enterprise/index.js`,
  '#editor/studio':`${root}/studio/index.js`,
  '#editor/app':`${root}/studio/app.js`,
 });
}
export function mergeEditorImportMap(importMap={},options={}){return{...importMap,imports:{...(importMap.imports??{}),...editorEnterpriseImportMap(options)}};}
