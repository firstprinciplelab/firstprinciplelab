'use strict';
import crypto from "crypto";
import { WeakParamError, PolicyViolationError } from "../errors/index.js";

// moved import for crypto// moved import for { WeakParamError, PolicyViolationError }

function keygen() {
  // async keygen for x25519
  return new Promise((resolve, reject) => {
    crypto.generateKeyPair('x25519', {}, (err, publicKey, privateKey) => {
      if (err) { reject(err); return; }
      resolve({ publicKey, privateKey });
    });
  });
}

function derive(publicKey, privateKey) {
  if (!publicKey || !privateKey) { throw new WeakParamError('x25519.derive: keys required'); }
  if (publicKey.asymmetricKeyType !== 'x25519' || privateKey.asymmetricKeyType !== 'x25519') {
    throw new PolicyViolationError('x25519.derive: keys must be x25519');
  }
  const secret = crypto.diffieHellman({ publicKey, privateKey });
  return secret; // Buffer
}

export default { x25519: { derive, keygen } };


