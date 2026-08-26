import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import path from 'node:path';
import fs from 'node:fs';

// Initialize the export as null (fallback)
let NativeRouter = null;

try {
    // 1. Resolve path to the C++ binary
    // Adjust this path if your build output is somewhere else
    const buildPath = path.resolve(process.cwd(), 'src/submodules/native/build/Release/rawnative.node');

    // 2. Check if it exists before requiring (prevents ugly crashes)
    if (fs.existsSync(buildPath)) {
        const nativeBinding = require(buildPath);
        
        // 3. Export the class from the binding
        if (nativeBinding && nativeBinding.NativeRouter) {
            NativeRouter = nativeBinding.NativeRouter;
        }
    }
} catch (e) {
    // Silent fail - the Router will detect null and use JS fallback
    // console.warn("Native accelerator not found.");
}

// Export the class (or null if failed)
export { NativeRouter };