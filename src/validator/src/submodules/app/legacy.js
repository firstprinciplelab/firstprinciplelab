"use strict";

const helpers = require("../helpers");
const Validator = require("../validator");
const { EventEmitter } = require("node:events");
const bson = require("../rnbson");

// Build a map of lowercase BSON type names → constructor
const BSON_TYPES = Object.entries(bson)
    .filter(([, fn]) => typeof fn === "function")
    .reduce((map, [name, fn]) => {
        map[name.toLowerCase()] = fn;
        return map;
    }, {});

const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

//
// ─── If WE’RE INSIDE A WORKER ───────────────────────────────────────────────────
//
if (!isMainThread) {
    // workerData contains: { schema, data, context, options }
    const SchemaValidator = require("./legacy");
    const sv = new SchemaValidator(workerData.schema, workerData.options);
    // If you have before/after hooks to carry over, you could serialize them or register anew here.
    const result = sv.validate(workerData.data, workerData.context);
    parentPort.postMessage(result);
    return; // stop further module initialization
}

// helper:
function normalizeRule(rule) {
    // string → { type: rule }
    if (typeof rule === "string") {
        return { type: rule };
    }
    // constructor → { type: constructor }
    if (typeof rule === "function") {
        return { type: rule };
    }
    // [type, opts] tuple
    if (Array.isArray(rule) && (typeof rule[0] === "string" || typeof rule[0] === "function")) {
        return Object.assign({ type: rule[0] }, rule[1] || {});
    }
    // already an object: leave as-is
    return { ...rule };
}
class SchemaValidator extends EventEmitter {
    /** Default options all instances inherit */
    static defaultOptions = {
        locale: "en",
        errorMessages: null,
        enableBenchmark: false,
        useWorkerThreads: false,
        logger: null,
        auditLogger: null,
        ruleOrder: null, // allow override of rule sequence
    };

    /** Built-in default rule execution order */
    static DEFAULT_RULE_ORDER = [
        "_applyDefault",
        "_checkRequired",
        "_checkType",
        "_checkMinMaxLength",
        "_checkMinMax",
        "_checkRegex",
        "_checkDynamicValidators",
        "_checkCustomCompliance", // sync path
        "_checkPlugins",
        "_checkNested",
    ];

    constructor(rawSchema, opts = {}) {
        super();
        // 1) merge user options with defaults
        this.options = { ...SchemaValidator.defaultOptions, ...opts };
        // 2) locale & messages
        this.locale = this.options.locale;
        this.defaultMessages = this.options.errorMessages || helpers.loadLocaleMessages(this.locale);
        // 3) normalize & cache every rule up front
        this.schema = Object.fromEntries(Object.entries(rawSchema).map(([field, rule]) => [field, this._normalizeRule(rule)]));
        this.beforeHooks = [];
        this.afterHooks = [];

        // 4) standard error‐detail map
        this._errorDetails = {
            required: { code: "REQUIRED", severity: "error", status: 400 },
            type: { code: "INVALID_TYPE", severity: "error", status: 400 },
            minLength: { code: "MIN_LENGTH", severity: "error", status: 400 },
            maxLength: { code: "MAX_LENGTH", severity: "error", status: 400 },
            min: { code: "MIN_VALUE", severity: "error", status: 400 },
            max: { code: "MAX_VALUE", severity: "error", status: 400 },
            regex: { code: "PATTERN_MISMATCH", severity: "error", status: 400 },
            isEmail: { code: "INVALID_EMAIL", severity: "error", status: 400 },
            custom: { code: "CUSTOM_ERROR", severity: "error", status: 400 },
            compliance: { code: "COMPLIANCE_ERROR", severity: "error", status: 400 },
        };
    }

    /**
     * Sanitizes input data based on the schema.
     * Applies recursively to nested objects/arrays.
     *
     * @param {Object} data - The input data object.
     * @returns {Object} - A new object with sanitized values.
     */
    sanitizeData(data) {
        const sanitized = { ...data };

        for (const field in this.schema) {
            const rules = this.schema[field];
            if (!sanitized.hasOwnProperty(field)) continue;
            const value = sanitized[field];

            if (rules.schema) {
                if (rules.type === "object" && typeof value === "object" && value !== null) {
                    const nestedValidator = new SchemaValidator(rules.schema, this.options);
                    sanitized[field] = nestedValidator.sanitizeData(value);
                } else if (rules.type === "array" && Array.isArray(value)) {
                    sanitized[field] = value.map((item) => {
                        const nestedValidator = new SchemaValidator(rules.schema, this.options);
                        return nestedValidator.sanitizeData(item);
                    });
                }
                continue;
            }

            if (rules.type === "string" && typeof value === "string") {
                if (rules.hasOwnProperty("sanitize") && rules.sanitize === false) continue;
                let sanitizer = helpers.defaultSanitizer;
                if (typeof rules.sanitize === "function") {
                    sanitizer = rules.sanitize;
                }
                sanitized[field] = sanitizer(value);
            }
        }
        return sanitized;
    }
    _normalizeRule(raw) {
        // ── 0) Parse pipe-delimited shorthand: "required|string|min:8|email" ──
        if (typeof raw === "string" && raw.includes("|")) {
            const obj = {};

            for (const part of raw.split("|")) {
                // split only on the *first* colon:
                const idx = part.indexOf(":");
                let key, val;

                if (idx === -1) {
                    key = part;
                    val = undefined;
                } else {
                    key = part.slice(0, idx);
                    val = part.slice(idx + 1);
                }

                switch (key) {
                    case "required":
                        obj.required = true;
                        break;
                    case "string":
                    case "number":
                    case "boolean":
                    case "array":
                    case "object":
                        obj.type = key;
                        break;
                    case "email":
                    case "isEmail":
                        obj.isEmail = true;
                        break;
                    case "min":
                        obj.min = Number(val);
                        break;
                    case "max":
                        obj.max = Number(val);
                        break;
                    case "minLength":
                    case "minlength":
                    case "minLen":
                        obj.minLength = Number(val);
                        break;
                    case "maxLength":
                    case "maxlength":
                    case "maxLen":
                        obj.maxLength = Number(val);
                        break;
                    case "regex":
                        obj.regex = val; // will compile to RegExp later
                        break;
                    case "unique":
                        try {
                            obj.unique = JSON.parse(val);
                        } catch {
                            obj.unique = String(val || '').split(',').map((entry) => entry.trim()).filter(Boolean);
                        }
                        break;
                        // in your pipe parser:
                    case 'raw':
                        obj.sanitize = false;
                        break;
                    default:
                        try {
                            obj[key] = val === undefined ? true : JSON.parse(val);
                        } catch {
                            obj[key] = val === undefined ? true : val;
                        }
                }
            }

            // Laravel-compatible shorthand: min/max target length for strings and arrays.
            if ((obj.type === 'string' || obj.type === 'array') && obj.min != null && obj.minLength == null) {
                obj.minLength = obj.min;
                delete obj.min;
            }
            if ((obj.type === 'string' || obj.type === 'array') && obj.max != null && obj.maxLength == null) {
                obj.maxLength = obj.max;
                delete obj.max;
            }

            // ── INSERTED: collect any plugin rules into obj.plugins ──
            {
                const pluginNames = Object.keys(SchemaValidator.plugins || {});
                const entries = Object.entries(obj)
                    .filter(([k]) => pluginNames.includes(k))
                    .map(([name, opts]) => ({ name, options: opts }));
                if (entries.length) {
                    obj.plugins = entries;
                    for (const { name } of entries) {
                        delete obj[name];
                    }
                }
            }
            // ── end insertion ──

            raw = obj;
        }

        // ── 1) The original normalization logic, unchanged ──
        let rule;
        if (typeof raw === "string") {
            rule = { type: raw };
        } else if (typeof raw === "function") {
            rule = { type: raw };
        } else if (Array.isArray(raw) && (typeof raw[0] === "string" || typeof raw[0] === "function")) {
            rule = { type: raw[0], ...(raw[1] || {}) };
        } else {
            rule = { ...raw };
        }

        // 2) Precompile any regex
        if (rule.regex != null && !(rule.regex instanceof RegExp)) {
            rule.regex = new RegExp(rule.regex);
        }

        // 3) Memoize only non-core Validator.* checks. Core rules already have dedicated phases.
        const coreRuleKeys = new Set([
            "required", "type", "minLength", "maxLength", "min", "max", "regex",
            "custom", "compliance", "optional", "default", "when", "schema",
            "plugins", "sanitize", "messages", "meta", "_dynamicChecks"
        ]);
        rule._dynamicChecks = Object.entries(rule).filter(([k, v]) =>
            !coreRuleKeys.has(k) && typeof Validator[k] === "function" && v != null
        );

        return rule;
    }

    /** ―― Simple template replacement `{key}` ⇒ value ―― */
    _format(template, reps = {}) {
        return template.replace(/{(\w+)}/g, (_, k) => (reps[k] != null ? reps[k] : `{${k}}`));
    }

    /** ―― Build structured error, applying custom message if given ―― */
    _makeError(type, reps, customMessage) {
        const msgTpl = customMessage || this._format(this.defaultMessages[type] || "", reps);
        const detail = this._errorDetails[type] || { code: "UNKNOWN", severity: "error", status: 400 };
        return { message: msgTpl, ...detail };
    }

    /**
     * Registers a custom validator plugin.
     *
     * @param {string} name - Unique name for the plugin.
     * @param {function} validatorFn - Function (value, options, data, context) => true|string.
     * @param {Object} defaultErrorDetail - Default error details for this plugin.
     */
    static registerValidator(name, validatorFn, defaultErrorDetail) {
        SchemaValidator.plugins = SchemaValidator.plugins || {};
        SchemaValidator.plugins[name] = {
            fn: validatorFn,
            errorDetail: defaultErrorDetail || { code: "PLUGIN_ERROR", severity: "error", status: 400 },
        };
    }

    /**
     * ―― Synchronous validation (unchanged signature) ――
     * @param {Object} data
     * @param {Object} [context={}]
     * @returns {{isValid:boolean,errors:Object,benchmark?:Object}}
     */
    validate(data, context = {}) {
        this.beforeHooks.forEach((fn) => fn(data, context));
        const start = this.options.enableBenchmark ? process.hrtime() : null;
        const errors = {};

        // Fill defaults & run each field
        for (const field of Object.keys(this.schema)) {
            const rule = this.schema[field];
            this._applyDefault(field, data, context);
            this._validateField(field, data[field], data, context, errors);
        }

        // finalize
        const result = {
            isValid: Object.keys(errors).length === 0,
            errors,
        };
        if (start) {
            const diff = process.hrtime(start);
            result.benchmark = { validationTimeMs: diff[0] * 1e3 + diff[1] / 1e6 };
        }
        this.afterHooks.forEach((fn) => fn(data, context, result));

        // async‐tolerant logging/audit
        if (this.options.logger?.info) {
            setImmediate(() =>
                this.options.logger.info("Validation completed", {
                    timestamp: new Date().toISOString(),
                    ...("benchmark" in result ? result.benchmark : {}),
                    errorCount: Object.keys(errors).length,
                    isValid: result.isValid,
                })
            );
        }
        if (this.options.auditLogger?.log) {
            Promise.resolve(
                this.options.auditLogger.log("Audit Trail", {
                    timestamp: new Date().toISOString(),
                    isValid: result.isValid,
                    errors: result.errors,
                })
            ).catch((err) => this.emit("auditError", err));
        }

        return result;
    }

    /** ―― Apply `default` if missing ―― */

    _applyDefault(field, valueOrData, ruleOrContext, dataMaybe, contextMaybe) {
        // Supports both the direct validate() call and legacy DEFAULT_RULE_ORDER dispatch.
        const data = dataMaybe && typeof dataMaybe === 'object' ? dataMaybe : valueOrData;
        const context = dataMaybe && typeof dataMaybe === 'object' ? contextMaybe : ruleOrContext;
        const rule = this.schema[field];
        if (data && data[field] == null && rule.hasOwnProperty("default")) {
            data[field] = typeof rule.default === "function" ? rule.default(data, context) : rule.default;
        }
        return false;
    }

    /**
     * ―― Core per-field dispatcher ――
     */
    _validateField(field, value, data, context, errors) {
        const rule = this.schema[field];

        // ── NEW: if the rule is optional and the value is “empty”, skip all checks ──
        if (rule.optional && Validator.isEmpty(value)) {
            return;
        }

        // existing “when” guard
        if (rule.when?.(data, context) === false) return;

        // pick rule order: user override or built-in
        const seq = this.options.ruleOrder || SchemaValidator.DEFAULT_RULE_ORDER;
        for (const fnName of seq) {
            // stop on first “handled” (fn returns true)
            if (this[fnName](field, value, rule, data, context, errors)) break;
        }
    }

    /**
     * ―― Core per-field dispatcher ――
     */

    /** returns true if required‐check failed */
    _checkRequired(field, value, rule, data, ctx, errors) {
        if (rule.required && !Validator.required(value)) {
            this._push(field, this._makeError("required", { field }), errors);
            return true;
        }
        return false;
    }

    /** returns true if type/BSON check failed */
    _checkType(field, value, rule, data, ctx, errors) {
        if (rule.type == null || Validator.isEmpty(value)) return false;
        let ok = false;
        const T = rule.type;
        if (typeof T === "function") {
            ok = value instanceof T;
        } else if (typeof T === "string") {
            const lc = T.toLowerCase();
            if (BSON_TYPES[lc]) {
                const B = BSON_TYPES[lc];
                ok = typeof B.isValid === "function" ? B.isValid(value) : value instanceof B;
            } else {
                ok = Validator.type(value, T);
            }
        }
        if (!ok) {
            this._push(field, this._makeError("type", { field, expected: T }), errors);
            return true;
        }
        return false;
    }

    /** minLength / maxLength */
    _checkMinMaxLength(field, value, rule, data, ctx, errors) {
        if (rule.minLength != null && !Validator.minLength(value, rule.minLength)) {
            this._push(field, this._makeError("minLength", { field, min: rule.minLength }), errors);
            return false;
        }
        if (rule.maxLength != null && !Validator.maxLength(value, rule.maxLength)) {
            this._push(field, this._makeError("maxLength", { field, max: rule.maxLength }), errors);
            return false;
        }
        return false;
    }

    /** min / max */
    _checkMinMax(field, value, rule, data, ctx, errors) {
        if (rule.min != null && !Validator.min(value, rule.min)) {
            this._push(field, this._makeError("min", { field, min: rule.min }), errors);
            return false;
        }
        if (rule.max != null && !Validator.max(value, rule.max)) {
            this._push(field, this._makeError("max", { field, max: rule.max }), errors);
            return false;
        }
        return false;
    }

    /** regex (pre-compiled) */
    _checkRegex(field, value, rule, data, ctx, errors) {
        if (rule.regex && !rule.regex.test(value)) {
            this._push(field, this._makeError("regex", { field }), errors);
            return false;
        }
        return false;
    }

    /** dynamic Validator.* rules via memoized list */
    _checkDynamicValidators(field, value, rule, data, ctx, errors) {
        for (const [k, opt] of rule._dynamicChecks) {
            let ok;
            try {
                ok = opt === true ? Validator[k](value) : Validator[k](value, opt);
            } catch {
                ok = false;
            }
            if (!ok) {
                const errType = k === "isEmail" ? "isEmail" : "type";
                const repl = { field, expected: k };
                this._push(field, this._makeError(errType, repl), errors);
            }
        }
        return false;
    }

    /** custom & compliance (sync) */
    _checkCustomCompliance(field, value, rule, data, ctx, errors) {
        // custom
        if (rule.custom) {
            let res = true;
            try {
                res = rule.custom(value, data, ctx);
            } catch {
                res = false;
            }
            if (res !== true) {
                const msg = typeof res === "string" ? res : undefined;
                this._push(field, this._makeError("custom", { field }, msg), errors);
            }
        }
        // compliance (array or single)
        if (rule.compliance) {
            const arr = Array.isArray(rule.compliance) ? rule.compliance : [rule.compliance];
            for (const fn of arr) {
                let ok = true;
                try {
                    ok = fn(value, data, ctx);
                } catch {
                    ok = false;
                }
                if (ok !== true) {
                    const msg = typeof ok === "string" ? ok : undefined;
                    this._push(field, this._makeError("compliance", { field }, msg), errors);
                }
            }
        }
        return false;
    }

    /** plugins */
    /** plugins */

    /** plugins */
_checkPlugins(field, value, rule, data, ctx, errors) {
  if (!Array.isArray(rule.plugins)) return false;

  for (const p of rule.plugins) {
    const plugin = SchemaValidator.plugins?.[p.name];
    if (!plugin) continue;

    // invoke plugin
    const result = plugin.fn(value, p.options, data, ctx);

    // ── SKIP async plugins in sync pass ──
    if (result instanceof Promise) {
      continue;
    }

    // now result is sync (true, false, or string)
    let res = result;
    if (res !== true) {
      const message =
        typeof res === 'string'
          ? res
          : this._format(plugin.errorDetail.message, {
              field,
              ...(typeof p.options === 'object'
                ? p.options
                : { value: p.options }),
            });

      // spread errorDetail *first*, then our formatted message
      this._push(field, { ...plugin.errorDetail, message }, errors);
    }
  }

  return false;
}


    /** nested object/array schemas */
    _checkNested(field, value, rule, data, ctx, errors) {
        if (!rule.schema) return false;
        const nested = new SchemaValidator(rule.schema, this.options);
        if (rule.type === "array" && Array.isArray(value)) {
            const arrErr = value
                .map((item, idx) => {
                    const r = nested.validate(item, ctx);
                    return r.isValid ? null : { [idx]: r.errors };
                })
                .filter(Boolean);
            if (arrErr.length) {
                this._push(field, { nested: arrErr }, errors);
            }
        } else if (rule.type === "object" && value && typeof value === "object") {
            const sub = nested.validate(value, ctx);
            if (!sub.isValid) {
                this._push(field, { nested: sub.errors }, errors);
            }
        }
        return false;
    }

    /** push into errors map */
    _push(field, errObj, errors) {
        (errors[field] ??= []).push(errObj);
    }
    /** record an error into the `errors` bucket */
    _pushError(field, errObj, errors) {
        (errors[field] ??= []).push(errObj);
    }

    validateAsync(data, context = {}) {
        // If user opted into worker threads, and we’re on the main thread:
        if (this.options.useWorkerThreads) {
            return new Promise((resolve, reject) => {
                const worker = new Worker(__filename, {
                    workerData: {
                        schema: this.schema,
                        data,
                        context,
                        options: this.options,
                    },
                });
                worker.once("message", (result) => {
                    resolve(result);
                    worker.terminate();
                });
                worker.once("error", (err) => reject(err));
            });
        }

        // Otherwise fall back to our field-by-field, setImmediate version:
        return this._validateYielding(data, context);
    }

    /**
     * Previous validateAsync logic, extracted for clarity.
     */
    _validateYielding(data, context) {
        return new Promise((resolve) => {
            this.beforeHooks.forEach((h) => h(data, context));
            const fields = Object.keys(this.schema);
            const errors = {};
            let startTime;
            if (this.options.enableBenchmark) startTime = process.hrtime();

            const finish = async () => {
                const result = {
                    isValid: Object.keys(errors).length === 0,
                    errors,
                };
                if (startTime) {
                    const diff = process.hrtime(startTime);
                    result.benchmark = { validationTimeMs: diff[0] * 1e3 + diff[1] / 1e6 };
                }
                this.afterHooks.forEach((h) => h(data, context, result));
                // Async‐style logging / audit same as before…
                resolve(result);
            };

            const processField = (i) => {
                if (i >= fields.length) return finish();
                const field = fields[i];
                const rules = this.schema[field];
                const value = data[field];

                // ─── TYPE + BSON CHECK ──────────────────────────────────────────────
                if (rules.type !== undefined) {
                    let ok = true;
                    const T = rules.type;
                    if (typeof T === "function") {
                        ok = value instanceof T;
                    } else if (typeof T === "string") {
                        const lc = T.toLowerCase();
                        if (BSON_TYPES[lc]) {
                            const B = BSON_TYPES[lc];
                            ok = typeof B.isValid === "function" ? B.isValid(value) : value instanceof B;
                        } else {
                            ok = Validator.type(value, T);
                        }
                    }
                    if (!ok) {
                        errors[field] = errors[field] || [];
                        errors[field].push(this.buildError("type", { field, expected: T }));
                        return setImmediate(() => processField(i + 1));
                    }
                }

                // … repeat for minLength, maxLength, regex, Validator.* rules, custom, compliance, plugins, nested …

                setImmediate(() => processField(i + 1));
            };

            processField(0);
        });
    }
    /**
     * Sync+sanitize wrapper (unchanged).
     */
    validateWithSanitization(data, context = {}) {
        const sanitizedData = this.sanitizeData(data);
        const validationResult = this.validate(sanitizedData, context);
        return {
            sanitizedData,
            ...validationResult,
        };
    }

    /**
     * Async+sanitize wrapper, with true async-plugin support.
     */

    /**
     * Async+sanitize wrapper, with true async-plugin support and placeholder replacement.
     */
    async validateWithSanitizationAsync(data, context = {}) {
        // 1) Sanitize & run the full sync validation pass
        const sanitizedData = this.sanitizeData(data);
        const syncResult = this.validate(sanitizedData, context);

        // Copy over sync errors
        const errors = { ...syncResult.errors };

        // 2) Now run any async plugins (like `unique`)
        for (const field of Object.keys(this.schema)) {
            const rule = this.schema[field];
            if (!Array.isArray(rule.plugins)) continue;

            for (const p of rule.plugins) {
                const plugin = SchemaValidator.plugins?.[p.name];
                if (!plugin) continue;
                let res;
                try {
                    res = await plugin.fn(sanitizedData[field], p.options, sanitizedData, context);
                } catch {
                    res = false;
                }
                // … inside the async plugins loop …
if (res !== true) {
  const message = typeof res === "string"
    ? res
    : this._format(plugin.errorDetail.message, { field, ...p.options });

  // Spread errorDetail first, then overwrite with our formatted message
  (errors[field] ??= []).push({
    ...plugin.errorDetail,
    message
  });
}

                // if (res !== true) {
                //     // If plugin returns a string, use it. Otherwise format the default template.
                //     const message = typeof res === "string" ? res : this._format(plugin.errorDetail.message, { field, ...p.options });
                //     (errors[field] ??= []).push({ message, ...plugin.errorDetail });
                // }
            }
        }

        // 3) Build final result
        const isValid = Object.keys(errors).length === 0;
        const out = { sanitizedData, isValid, errors };
        if (syncResult.benchmark) out.benchmark = syncResult.benchmark;
        return out;
    }


      /**
   * Aggregates and flattens structured errors from the validation result.
   *
   * @param {Object} validationResult - The result object returned from validate().
   * @returns {Array} - A flat array of error objects, each including the field name.
   */
  aggregateErrors(validationResult) {
    const aggregated = [];
  
    const addErrors = (fieldPath, errorsArr) => {
      errorsArr.forEach(err => {
        if (err && typeof err === 'object' && err.nested) {
          if (Array.isArray(err.nested)) {
            err.nested.forEach((nestedItem, index) => {
              if (nestedItem) {
                for (const key in nestedItem) {
                  addErrors(`${fieldPath}[${index}].${key}`, nestedItem[key]);
                }
              }
            });
          } else {
            for (const key in err.nested) {
              addErrors(`${fieldPath}.${key}`, err.nested[key]);
            }
          }
        } else {
          aggregated.push({ field: fieldPath, ...err });
        }
      });
    };

    for (const field in validationResult.errors) {
      addErrors(field, validationResult.errors[field]);
    }
     const errors = {};
    for(let error of aggregated){
      errors[error.field] = error.message
    }
    // return aggregated;
    return {
     aggregated,
     aggregateErrors: aggregated,
     errors
    }
  }

    /**
   * Extends the current schema by merging in new rules.
   *
   * @param {Object} newSchema - An object with additional schema rules.
   */
  extendSchema(newSchema) {
    this.schema = { ...this.schema, ...newSchema };
  }

     /**
   * Formats error messages by replacing placeholders with provided values.
   *
   * @param {string} template - The error message template.
   * @param {Object} replacements - Key/value pairs for placeholder replacement.
   * @returns {string} - The formatted error message.
   */
  formatMessage(template, replacements) {
    return template.replace(/{(\w+)}/g, (match, key) => {
      return replacements[key] || match;
    });
  }


}

module.exports = SchemaValidator;




