'use strict';
export async function requestInput(req){if(typeof req?.all==='function')return await req.all();if(typeof req?.input==='function'){const v=await req.input();if(v&&typeof v==='object')return v;}if(typeof req?.body==='function'){const v=await req.body();if(v&&typeof v==='object')return v;}return req?.body&&typeof req.body==='object'?req.body:{};}
export function param(req,name,fallback=''){return req?.params?.[name]??(typeof req?.param==='function'?req.param(name):fallback)??fallback;}
export function query(req,name,fallback=''){return typeof req?.query==='function'?(req.query()?.[name]??fallback):(req?.query?.[name]??fallback);}
export function path(req){const value=typeof req?.path==='function'?req.path():req?.pathname??req?.url??'/';return String(value||'/').split(/[?#]/,1)[0]||'/';}
