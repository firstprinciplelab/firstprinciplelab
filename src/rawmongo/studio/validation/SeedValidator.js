'use strict';
import { SeedSafetyAnalyzer } from '../analysis/SeedSafetyAnalyzer.js';
export class SeedValidator { constructor(options = {}) { this.analyzer = options.analyzer || new SeedSafetyAnalyzer(); } validate(seed, context = {}) { return this.analyzer.analyze(seed, context); } }
export default SeedValidator;
