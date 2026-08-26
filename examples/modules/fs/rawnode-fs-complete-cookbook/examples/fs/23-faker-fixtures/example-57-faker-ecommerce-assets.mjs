import assert from 'node:assert/strict';
import { Transform, Readable } from 'node:stream';
import { createFaker } from '#faker';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';
function svg(product,index){const label=String(product.name).replace(/[&<>"']/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]));return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect width="640" height="480" fill="#${String(index+1).padStart(6,'0').slice(-6)}"/><text x="32" y="240" font-family="sans-serif" font-size="28">${label}</text></svg>`;}
function jsonl(){return new Transform({objectMode:true,transform(value,_e,cb){cb(null,`${JSON.stringify(value)}\n`);}});}
function csv(){let first=true;return new Transform({objectMode:true,transform(value,_e,cb){const line=[value.id,value.sku,value.name,value.price,value.imageUrl].map((v)=>JSON.stringify(v??'')).join(',');cb(null,`${first?'id,sku,name,price,imageUrl\n':''}${line}\n`);first=false;}});}
export async function run(){return withTemporaryDirectory(async(root)=>{
 const boot=await bootFilesystemApplication({default:'public',audit:{enabled:false},health:{heartbeatMs:0},mounts:{public:{driver:'local',root:`${root}/public/storage`,fsync:false,visibility:'public'}}},{rootPath:root});
 const faker=createFaker({seed:'mama-africa-dev-fixtures',mode:'deterministic'});
 try{
  const disk=boot.app.disk('public'); const products=[];
  for(let index=0;index<8;index++){const product=faker.commerce.product();const record={...product,imageUrl:`/assets/images/products/${product.id}.svg`};products.push(record);await disk.put(`products/${product.id}.svg`,svg(record,index),{contentType:'image/svg+xml',metadata:{synthetic:true,productId:product.id}});}
  await disk.put('fixtures/products.jsonl',Readable.from(products).pipe(jsonl()),{contentType:'application/x-ndjson'});
  await disk.put('fixtures/products.csv',Readable.from(products).pipe(csv()),{contentType:'text/csv'});
  assert.equal(await disk.exists(`products/${products[0].id}.svg`),true);assert.match(products[0].imageUrl,/^\/assets\/images\/products\//);
  return{ok:true,classification:'Application extension',products:products.length,paths:{storage:disk.uri('products'),browserBase:'/assets/images/products'},jsonl:true,csv:true,svg:true};
 }finally{faker.close();await boot.close();}
},'rnfs-faker-assets-');}
await runMain(import.meta.url,run);
