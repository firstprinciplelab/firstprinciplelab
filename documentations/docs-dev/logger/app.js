// app.js

"use strict"  
import { ObservableConsoleTransportEnhanced, AdvancedLogger, Config } from "./index.js";


const { 
  getLevelConfig, 
  updateLevelConfig, 
  resetLevelConfigs, 
  setProfile 
} = Config;



// Create an instance of the enhanced console transport without manually overriding colors.
const enhancedConsole = new ObservableConsoleTransportEnhanced({
  prefix: '[APP] ',
  suffix: ' [END]',

  formatter: (msg, chunk) => {
    const entry =
        typeof chunk === "string"
            ? JSON.parse(chunk)
            : chunk;

    const config = getLevelConfig(entry.level);

    // --- FIX: normalize the message BEFORE applying theme colors ---
    const safeMsg = 
        typeof msg === "object"
            ? JSON.stringify(msg)
            : String(msg);

    return config
        ? `${config.formatted(safeMsg)} [${entry.timestamp}]`
        : `${safeMsg} [${entry.timestamp}]`;
}

});

const logger = new AdvancedLogger({
    level: 'debug',
    transports: [enhancedConsole],
    //serialize: true  // We want AdvancedLogger to output a JSON string.
  });

  logger.applyMiddleware = (entry) => Promise.resolve(entry);


  // Now log some messages.
// logger.info('Just an informational message.', { user: 'Alice' });
// logger.debug('Debugging details here.', { details: 'more info' });
// logger.metrics('System metric recorded', { cpuUsage: '75%', memoryUsage: '1.2GB' });
logger.important('Just an informational message.', { user: 'Alice' });

  // console.log(logger.important('Hello, world'))

// // Log messages using different levels and passing additional data.
logger.critical("Immediate action required!");
logger.metric("Metric action required!");
logger.emergency("System is unusable!", { server: "Server A" });
logger.alert("Immediate action required!", { alertCode: 101 });
logger.critical("Critical condition encountered!", { error: "Memory leak" });
logger.error("An error occurred!", { errorCode: 500 });
logger.urgent("This is an urgent message!", { urgency: "high" });
logger.priority("This is a priority message!", { process: "Job42" });
logger.warn("This is a warning message!", { warnings: 2 });
logger.notice("Take notice of this event.", { notice: "low" });
logger.success("Operation completed successfully!", { duration: "120ms" });
logger.info("Just an informational message.", 'A new user has created an account.');
logger.debug("Debugging details here.", { debug: "Verbose output" });




