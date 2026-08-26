'use strict';

import { isIP } from 'node:net';

const V1_PREFIX = Buffer.from('PROXY ', 'ascii');
const V2_SIGNATURE = Buffer.from([0x0d, 0x0a, 0x0d, 0x0a, 0x00, 0x0d, 0x0a, 0x51, 0x55, 0x49, 0x54, 0x0a]);

function prefixState(buffer, signature) {
  const length = Math.min(buffer.length, signature.length);
  if (!buffer.subarray(0, length).equals(signature.subarray(0, length))) return 'none';
  return buffer.length < signature.length ? 'partial' : 'match';
}

function validPort(value) {
  return Number.isInteger(value) && value >= 0 && value <= 65_535;
}

function formatIpv6(buffer, offset) {
  const groups = [];
  for (let index = 0; index < 16; index += 2) groups.push(buffer.readUInt16BE(offset + index).toString(16));
  // Node accepts the uncompressed representation and it avoids an allocation-
  // heavy canonicalization pass in the admission hot path.
  return groups.join(':');
}

export class ProxyProtocolParser {
  constructor(options = {}) {
    this.maxHeaderBytes = Math.max(108, Number(options.maxHeaderBytes) || 536);
    this.allowV1 = options.allowV1 !== false;
    this.allowV2 = options.allowV2 !== false;
    this.preserveTlvs = options.preserveTlvs === true;
  }

  parse(buffer) {
    if (!buffer || !buffer.length) return { status: 'need-more' };
    const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

    const v2 = prefixState(input, V2_SIGNATURE);
    if (v2 !== 'none') {
      if (!this.allowV2) return { status: 'invalid', reason: 'PROXY_V2_DISABLED' };
      if (v2 === 'partial') return this._needMore(input);
      return this._parseV2(input);
    }

    const v1 = prefixState(input, V1_PREFIX);
    if (v1 !== 'none') {
      if (!this.allowV1) return { status: 'invalid', reason: 'PROXY_V1_DISABLED' };
      if (v1 === 'partial') return this._needMore(input);
      return this._parseV1(input);
    }

    return { status: 'none', rest: input, consumedBytes: 0 };
  }

  _needMore(input) {
    if (input.length > this.maxHeaderBytes) return { status: 'invalid', reason: 'PROXY_HEADER_TOO_LARGE' };
    return { status: 'need-more' };
  }

  _parseV1(input) {
    const end = input.indexOf('\r\n');
    if (end < 0) return this._needMore(input);
    if (end + 2 > this.maxHeaderBytes) return { status: 'invalid', reason: 'PROXY_HEADER_TOO_LARGE' };

    const lineBuffer = input.subarray(0, end);
    for (const byte of lineBuffer) {
      if (byte < 0x20 || byte > 0x7e) return { status: 'invalid', reason: 'PROXY_HEADER_INVALID_ASCII' };
    }
    const parts = lineBuffer.toString('ascii').split(' ');
    if (parts[0] !== 'PROXY' || parts.some((part) => part.length === 0)) return { status: 'invalid', reason: 'PROXY_HEADER_INVALID' };
    const consumedBytes = end + 2;

    if (parts[1] === 'UNKNOWN') {
      return { status: 'ok', proxy: { version: 1, command: 'LOCAL', protocol: 'UNKNOWN' }, rest: input.subarray(consumedBytes), consumedBytes };
    }
    if (!['TCP4', 'TCP6'].includes(parts[1]) || parts.length !== 6) return { status: 'invalid', reason: 'PROXY_HEADER_INVALID' };

    const expectedIpVersion = parts[1] === 'TCP4' ? 4 : 6;
    if (isIP(parts[2]) !== expectedIpVersion || isIP(parts[3]) !== expectedIpVersion) return { status: 'invalid', reason: 'PROXY_ADDRESS_INVALID' };
    const sourcePort = Number(parts[4]);
    const destinationPort = Number(parts[5]);
    if (!validPort(sourcePort) || !validPort(destinationPort)) return { status: 'invalid', reason: 'PROXY_PORT_INVALID' };

    return {
      status: 'ok',
      proxy: {
        version: 1,
        command: 'PROXY',
        protocol: parts[1],
        sourceAddress: parts[2],
        destinationAddress: parts[3],
        sourcePort,
        destinationPort,
      },
      rest: input.subarray(consumedBytes),
      consumedBytes,
    };
  }

  _parseV2(input) {
    if (input.length < 16) return this._needMore(input);
    const versionCommand = input[12];
    const version = versionCommand >>> 4;
    const commandCode = versionCommand & 0x0f;
    if (version !== 2) return { status: 'invalid', reason: 'PROXY_VERSION_INVALID' };
    if (commandCode !== 0 && commandCode !== 1) return { status: 'invalid', reason: 'PROXY_COMMAND_INVALID' };

    const payloadLength = input.readUInt16BE(14);
    const consumedBytes = 16 + payloadLength;
    if (consumedBytes > this.maxHeaderBytes) return { status: 'invalid', reason: 'PROXY_HEADER_TOO_LARGE' };
    if (input.length < consumedBytes) return { status: 'need-more' };

    const familyProtocol = input[13];
    const family = familyProtocol >>> 4;
    const transport = familyProtocol & 0x0f;
    const command = commandCode === 0 ? 'LOCAL' : 'PROXY';
    if (command === 'LOCAL' || family === 0 || transport === 0) {
      return { status: 'ok', proxy: { version: 2, command, protocol: 'UNKNOWN' }, rest: input.subarray(consumedBytes), consumedBytes };
    }
    if (transport !== 1) return { status: 'invalid', reason: 'PROXY_TRANSPORT_UNSUPPORTED' };

    let protocol;
    let addressBytes;
    let sourceAddress;
    let destinationAddress;
    let sourcePort;
    let destinationPort;
    if (family === 1) {
      protocol = 'TCP4';
      addressBytes = 12;
      if (payloadLength < addressBytes) return { status: 'invalid', reason: 'PROXY_ADDRESS_TRUNCATED' };
      sourceAddress = `${input[16]}.${input[17]}.${input[18]}.${input[19]}`;
      destinationAddress = `${input[20]}.${input[21]}.${input[22]}.${input[23]}`;
      sourcePort = input.readUInt16BE(24);
      destinationPort = input.readUInt16BE(26);
    } else if (family === 2) {
      protocol = 'TCP6';
      addressBytes = 36;
      if (payloadLength < addressBytes) return { status: 'invalid', reason: 'PROXY_ADDRESS_TRUNCATED' };
      sourceAddress = formatIpv6(input, 16);
      destinationAddress = formatIpv6(input, 32);
      sourcePort = input.readUInt16BE(48);
      destinationPort = input.readUInt16BE(50);
    } else {
      return { status: 'invalid', reason: 'PROXY_FAMILY_UNSUPPORTED' };
    }

    const proxy = { version: 2, command, protocol, sourceAddress, destinationAddress, sourcePort, destinationPort };
    if (this.preserveTlvs && payloadLength > addressBytes) proxy.tlvs = input.subarray(16 + addressBytes, consumedBytes);
    return { status: 'ok', proxy, rest: input.subarray(consumedBytes), consumedBytes };
  }
}

export default ProxyProtocolParser;
