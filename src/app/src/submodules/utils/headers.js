"use strict";

function get(obj, name) {
  if (!obj || !name) return undefined;
  const key = name.toLowerCase();
  if (typeof obj.getHeader === "function") return obj.getHeader(name);
  for (const k in obj) if (k.toLowerCase() === key) return obj[k];
  return undefined;
}
function set(obj, name, value) {
  if (typeof obj.setHeader === "function") obj.setHeader(name, value);
  else obj[name] = value;
}
function append(obj, name, value, sep=", ") {
  const cur = get(obj, name);
  if (cur == null) return set(obj, name, value);
  set(obj, name, String(cur) + sep + String(value));
}
function vary(obj, field) {
  if (!field) return;
  const name = "Vary";
  const cur = get(obj, name);
  if (!cur) return set(obj, name, field);
  const list = splitList(cur);
  if (!list.includes(field)) set(obj, name, cur + ", " + field);
}
function splitList(val) {
  if (!val) return [];
  return String(val).split(",").map(s => s.trim()).filter(Boolean);
}

export default { get, set, append, vary, splitList };
export{ get, set, append, vary, splitList };
