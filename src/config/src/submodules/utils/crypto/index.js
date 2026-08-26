"use strict";
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import hooks from "./hooks/index.js";
import aead from "./aead/index.js";
import sig from "./sign/index.js";
import ecdh from "./ecdh/index.js";
import envelope from "./envelope/index.js";
import { randomBytesSafe, randomId, randomNonce96, b64url, hex, ctEqual, stableStringify } from "./util/index.js";
import { hash, hmac, hashStream, hashFile } from "./hash/index.js";
import { scrypt, pbkdf2, hkdf } from "./kdf/index.js";
import { importKey, exportKey, fingerprint } from "./keyio/index.js";


// src/submodules/utils/crypto/index.js
// moved import for hooks// moved import for { randomBytesSafe, randomId, randomNonce96, b64url, hex, ctEqual, stableStringify }// moved import for { hash, hmac, hashStream, hashFile }// moved import for { scrypt, pbkdf2, hkdf }// moved import for aead// moved import for sig// moved import for ecdh// moved import for envelope// moved import for { importKey, exportKey, fingerprint }

// Public CommonJS surface
export default {
    // rng & encodings
    randomBytesSafe,
    randomId,
    randomNonce96,
    b64url,
    hex,
    ctEqual,
    stableStringify,

    // hash & hmac
    hash,
    hashStream,
    hashFile,
    hmac,

    // kdfs
    scrypt,
    pbkdf2,
    hkdf,

    // aead: AES-256-GCM
    aead: {
        encrypt: aead.encrypt,
        decrypt: aead.decrypt,
        encryptStream: aead.encryptStream,
        decryptStream: aead.decryptStream,
        encryptFile: aead.encryptFile,
        decryptFile: aead.decryptFile,
    },

    // signatures
    sign: sig.sign,
    verify: sig.verify,

    // key agreement & envelope
    ecdh,
    envelope,

    // key import/export
    importKey,
    exportKey,
    fingerprint,

    // tokens
    token: require("./token"),

    // hooks/plugins
    hooks,
    use: hooks.use,

    // constants
    constants: {
        AEAD_ALG: "AES-256-GCM",
        HASH: { SHA256: "sha256", SHA512: "sha512" },
        SIG: { ED25519: "ed25519", RSAPSS_SHA256: "rsa-pss-sha256" },
    },
};


