// src/submodules/some-service.js (Using native console.log as per our last test setup)

function checkDatabaseConfig() {
    console.log("NATIVE_CONSOLE_LOG: SomeService - checkDatabaseConfig called.");
    if (typeof global.config !== 'function') {
        console.error("NATIVE_CONSOLE_LOG: SomeService - CRITICAL - global.config is not defined or not a function!");
        return;
    }

    const dbSettings = global.config('db'); // dbSettings is an instance of your Config class
    if (dbSettings && typeof dbSettings.get === 'function') {
        const driver = dbSettings.get('driver');
        const connectionObject = dbSettings.get('connection'); // This is the object
        const host = dbSettings.get('connection.host');     // Accessing nested property
        const port = dbSettings.get('connection.port');     // Accessing nested property

        console.log(`NATIVE_CONSOLE_LOG: SomeService - DB Driver: ${driver}`);
        console.log(`NATIVE_CONSOLE_LOG: SomeService - DB Connection Object (raw):`, connectionObject); // See the actual object
        console.log(`NATIVE_CONSOLE_LOG: SomeService - DB Host: ${host}`);
        console.log(`NATIVE_CONSOLE_LOG: SomeService - DB Port: ${port}`);

        // You could also log the stringified object to see its contents clearly
        // console.log(`NATIVE_CONSOLE_LOG: SomeService - DB Connection Object (JSON): ${JSON.stringify(connectionObject)}`);

    } else {
        console.warn("NATIVE_CONSOLE_LOG: SomeService - 'db' configuration not found via global.config or it lacks a .get method.");
    }
}

function checkAppSettings() {
    console.log("NATIVE_CONSOLE_LOG: SomeService - checkAppSettings called.");
     if (typeof global.config !== 'function') {
        console.error("NATIVE_CONSOLE_LOG: SomeService - CRITICAL - global.config is not defined or not a function!");
        return;
    }
    const appSettings = global.config('app'); // appSettings is an instance of your Config class
    if (appSettings && typeof appSettings.get === 'function') {
        const appName = appSettings.get('name');
        if (appName !== undefined) {
            console.log(`NATIVE_CONSOLE_LOG: SomeService - App Name from global.config: ${appName}`);
        } else {
            console.warn("NATIVE_CONSOLE_LOG: SomeService - 'app' config found, but 'name' property is undefined.");
        }
    } else {
        console.warn("NATIVE_CONSOLE_LOG: SomeService - 'app' configuration not found via global.config or it lacks a .get method.");
    }
}

export default { checkDatabaseConfig, checkAppSettings };

