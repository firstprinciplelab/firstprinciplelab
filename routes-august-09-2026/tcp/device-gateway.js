'use strict';
import { TcpRouteFacade as Tcp } from '#routes/tcp/index.js';
import DeviceTelemetryIngestCommand from '#app/Tcp/Commands/DeviceTelemetryIngestCommand.js';
import TelemetryController from '#app/Tcp/Controllers/TelemetryController.js';
DeviceTelemetryIngestCommand.registerServer(Tcp,[TelemetryController,'ingest']);
