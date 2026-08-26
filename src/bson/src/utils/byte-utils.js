const { nodeJsByteUtils } = require( './node-byte-utils');
const { webByteUtils } = require( './web-byte-utils');

/**
 * A collection of functions that help work with data in a Uint8Array.
 * ByteUtils is configured at load time to use Node.js or Web based APIs for the internal implementations.
 */

// Check that a global Buffer exists that is a function and
// does not have a '_isBuffer' property defined on the prototype
// (this is to prevent using the npm buffer)
const hasGlobalBuffer = typeof Buffer === 'function' && Buffer.prototype && Buffer.prototype._isBuffer !== true;

/**
 * This is the only ByteUtils that should be used across the rest of the BSON library.
 *
 * The platform-specific utils implementations are chosen based on the availability of a global Buffer.
 *
 * @internal
 */
const ByteUtils = hasGlobalBuffer ? nodeJsByteUtils : webByteUtils;

module.exports = { ByteUtils };
