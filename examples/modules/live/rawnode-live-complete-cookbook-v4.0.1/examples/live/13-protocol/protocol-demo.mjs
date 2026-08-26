'use strict';
import { LIVE_PROTOCOL_VERSION, LIVE_PROTOCOL_SUPPORTED_VERSIONS, LIVE_CAPABILITY, LIVE_PACKET, encodeLivePacket, tupleLivePacket, normalizeLivePacket, negotiateLiveProtocol, protocolManifest } from '#live';
const hello={ protocolVersion:3, supportedVersions:[3,2,1], capabilities:Object.values(LIVE_CAPABILITY) };
const negotiation=negotiateLiveProtocol(hello,{supportedVersions:LIVE_PROTOCOL_SUPPORTED_VERSIONS,capabilities:Object.values(LIVE_CAPABILITY)});
const envelope=encodeLivePacket(LIVE_PACKET.LIVE_ACTION,{name:'counter',action:'increment'},{protocolVersion:LIVE_PROTOCOL_VERSION});
const tuple=tupleLivePacket(LIVE_PACKET.LIVE_ACTION,{name:'counter',action:'increment'});
process.stdout.write(`${JSON.stringify({negotiation,envelope,normalizedTuple:normalizeLivePacket(tuple),manifest:protocolManifest()},null,2)}
`);
