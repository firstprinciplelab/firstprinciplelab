import { randomUUID, randomBytes } from "crypto";

"use strict";// moved import for { randomUUID, randomBytes }

// Crockford base32
const ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function enc32(num, len) {
  let n = BigInt(num);
  let out = "";
  for (let i=0n;i<BigInt(len);i++) {
    out = ABC[Number(n % 32n)] + out;
    n /= 32n;
  }
  return out;
}
function ulidish(timeMs = Date.now()) {
  const time = enc32(BigInt(timeMs), 10); // 48-bit time ~ 10 chars base32
  const rnd = randomBytes(10);
  let r = "";
  for (let i=0;i<rnd.length;i+=5) {
    const slice = rnd.subarray(i, Math.min(i+5, rnd.length));
    let acc = 0n;
    for (let k=0;k<slice.length;k++) acc = (acc<<8n) + BigInt(slice[k]);
    const need = Math.ceil(slice.length * 8 / 5);
    r += enc32(acc, need);
  }
  return (time + r).slice(0,26);
}

function requestId() {
  try { return randomUUID(); } catch { /* Node<14 fallback not needed in ≥20 */ }
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; // v4
  b[8] = (b[8] & 0x3f) | 0x80;
  return [...b].map((x,i)=> (i===4||i===6||i===8||i===10?"-":"") + x.toString(16).padStart(2,"0")).join("");
}

export default { requestId, ulidish };
export  { requestId, ulidish };
