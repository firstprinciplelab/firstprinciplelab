'use strict';

import { UdpRouteFacade as Udp } from '#routes/udp/index.js';
import TelemetryGatewayApplication from '#app/Udp/Applications/TelemetryGatewayApplication.js';

TelemetryGatewayApplication.register(Udp);
