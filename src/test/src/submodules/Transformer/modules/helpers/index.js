// Helper function (can be a static method or a utility)
function deepMergeOptions(target, ...sources) {
    const isObject = (item) => item && typeof item === 'object' && !Array.isArray(item);

    if (!sources.length) return target;
    const source = sources.shift();

    if (isObject(target) && isObject(source)) {
        for (const key in source) {
            if (isObject(source[key])) {
                if (!target[key]) Object.assign(target, { [key]: {} });
                deepMergeOptions(target[key], source[key]);
            } else {
                // Assign value (null is a valid value to override)
                Object.assign(target, { [key]: source[key] });
            }
        }
    }
    return deepMergeOptions(target, ...sources);
}


// Helper (can be outside the class or a static method if preferred)
const isObject = (item) => item && typeof item === 'object' && !Array.isArray(item);

function deepMerge(target, ...sources) {
    if (!sources.length) return target;
    const source = sources.shift();

    if (isObject(target) && isObject(source)) {
        for (const key in source) {
            if (isObject(source[key])) {
                if (!target[key] || !isObject(target[key])) {
                     target[key] = {}; // Ensure target[key] is an object
                }
                deepMerge(target[key], source[key]);
            } else {
                target[key] = source[key]; // Assign value
            }
        }
    }
    return deepMerge(target, ...sources);
}


module.exports = {
    deepMergeOptions,
    deepMerge
}
