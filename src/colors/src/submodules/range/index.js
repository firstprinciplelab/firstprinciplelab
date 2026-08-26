
'use strict';

/**
 * Creates an array of numbers within a specified range.
 *
 * This function is designed to be flexible and accurate, handling various
 * argument patterns and preventing common floating-point errors.
 *
 * @param {number} [start=0] - The starting number. If 'end' is not provided, this is the end point.
 * @param {number} [end] - The ending number. The range is inclusive of this value by default.
 * @param {number} [step] - The increment between numbers. Defaults to 1 or -1 based on direction.
 * @param {object} [options={}] - Configuration options.
 * @param {boolean} [options.inclusive=true] - If false, the end value is excluded.
 * @returns {number[]} An array containing the numbers in the range.
 */
function range(start, end, step, options = {}) {
    // 1. Handle flexible arguments like `range(10)`
    if (end === undefined) {
        end = start;
        start = 0;
    }

    // 2. Set defaults for step and options
    if (step === undefined) {
        step = start < end ? 1 : -1;
    }
    const { inclusive = true } = options;

    if (step === 0) {
        throw new Error("Step cannot be zero.");
    }

    const result = [];
    if (step > 0) {
        for (let i = start; inclusive ? i <= end : i < end; i += step) {
            result.push(i);
        }
    } else { // step < 0
        for (let i = start; inclusive ? i >= end : i > end; i += step) {
            result.push(i);
        }
    }

    return result;
}

export default { range };
