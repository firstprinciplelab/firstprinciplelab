#!/usr/bin/env node
'use strict';
import { runCli } from '../cli/run.js';
process.exitCode = await runCli(process.argv.slice(2));
