const SAFE_PROTOCOLS=new Set(['http:','https:','mailto:','tel:']);
const DROP_KEYS=/^(?:on|srcdoc$)/i;
const SAFE_ATTR=/^(?:id|class|title|role|tabindex|aria-[\w-]+|data-[\w-]+|href|src|alt|width|height|target|rel|colspan|rowspan|open|checked|type|value|name)$/i;
export function sanitizeEditorUrl(value,{allowDataImages=false,base='https://rawnode.invalid'}={}){
 const input=String(value??'').trim();if(!input)return'';
 if(input.startsWith('#')||input.startsWith('/')||input.startsWith('./')||input.startsWith('../'))return input;
 if(allowDataImages&&/^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(input))return input;
 try{const url=new URL(input,base);return SAFE_PROTOCOLS.has(url.protocol)?input:'';}catch{return'';}
}
export function sanitizeAttributes(attributes={}){
 const result={};for(const[key,value]of Object.entries(attributes)){if(DROP_KEYS.test(key)||!SAFE_ATTR.test(key)||value==null)continue;if((key==='href'||key==='src')&&!sanitizeEditorUrl(value,{allowDataImages:key==='src'}))continue;result[key]=String(value);}
 if(result.target==='_blank')result.rel='noopener noreferrer';return result;
}
export function createSafeElement(document,tag,attributes={},children=[]){
 const SAFE_TAGS=new Set(['p','h1','h2','h3','h4','h5','h6','strong','em','u','s','code','pre','a','ul','ol','li','blockquote','img','hr','br','table','thead','tbody','tr','th','td','aside','div','span','details','summary']);
 const name=SAFE_TAGS.has(String(tag).toLowerCase())?String(tag).toLowerCase():'div';const element=document.createElement(name);
 for(const[key,value]of Object.entries(sanitizeAttributes(attributes)))element.setAttribute(key,value);
 for(const child of Array.isArray(children)?children:[children])element.append(child?.nodeType?child:document.createTextNode(String(child??'')));
 return element;
}
