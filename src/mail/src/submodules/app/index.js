const https = require("node:https");
const path = require("node:path");
const querystring = require("querystring");
const tls = require("tls");
const EventEmitter = require("events");
const MetricsTracker = require("../metrics");
const MailgunProvider = require("../providers/MailgunProvider");
const SendGridProvider = require("../providers/SendGridProvider");
const SMTPProvider = require("../providers/SMTPProvider");
const TemplateEngine = require("../view");
const EmailJobQueue = require("../queue");
const logger = require('../logger');

// --- Secure Configuration Management & Compliance Enhancements ---

// Helper to merge provider config with environment variables for secure storage.
function secureConfig(providerName, providerConfig) {
    if (providerName === "mailgun") {
        providerConfig.apiKey = providerConfig.apiKey || process.env.MAILGUN_API_KEY;
        providerConfig.domain = providerConfig.domain || process.env.MAILGUN_DOMAIN;
    } else if (providerName === "sendgrid") {
        providerConfig.apiKey = providerConfig.apiKey || process.env.SENDGRID_API_KEY;
    } else if (providerName === "smtp") {
        providerConfig.username = providerConfig.username || process.env.SMTP_USERNAME;
        providerConfig.password = providerConfig.password || process.env.SMTP_PASSWORD;
        providerConfig.host = providerConfig.host || process.env.SMTP_HOST;
        providerConfig.port = providerConfig.port || process.env.SMTP_PORT;
    }
    return providerConfig;
}

// ------------------------------------------------------------------------
// (Assume previous Provider classes, TemplateEngine, secureConfig, etc. exist.)
// ------------------------------------------------------------------------

// For brevity, we assume MailgunProvider, SendGridProvider, SMTPProvider, and TemplateEngine
// are defined as in previous versions. We now focus on integrating monitoring.

// ------------------------------------------------------------------------
// Main Mail Module with Monitoring and Analytics Enhancements
// ------------------------------------------------------------------------
class Mail {
    /**
     * Create a new Mail instance.
     * Configuration can include:
     * - providers: an array of provider definitions.
     * - retryOptions: { retries, delay } for retry logic.
     * - compliance: (from previous enhancements) for unsubscribe links, bounce handling, etc.
     * - logger: a logging function (defaults to console.log).
     */
    constructor(config) {
        if (!config) throw new Error("No configuration provided for Mail module.");
        this.logger = config.logger || logger || console.log;
        this.retryOptions = config.retryOptions || { retries: 3, delay: 2000 };

        // (Secure configuration and compliance handling omitted for brevity)
        this.providersConfig = [];
        if (config.providers && Array.isArray(config.providers)) {
            this.providersConfig = config.providers;
        } else if (config.provider && config.providerConfig) {
            this.providersConfig.push({ provider: config.provider, providerConfig: config.providerConfig });
        } else {
            throw new Error("Invalid provider configuration.");
        }
        // Securely initialize each provider (assuming secureConfig is defined).
        this.providers = this.providersConfig.map((provConfig) => {
            const type = provConfig.provider.toLowerCase();
            const secureProvConfig = secureConfig ? secureConfig(type, provConfig.providerConfig) : provConfig.providerConfig;
            let instance;
            if (type === "mailgun") {
                instance = new MailgunProvider(secureProvConfig);
            } else if (type === "sendgrid") {
                instance = new SendGridProvider(secureProvConfig);
            } else if (type === "smtp") {
                instance = new SMTPProvider(secureProvConfig);
            } else {
                throw new Error(`Unsupported provider type: ${type}`);
            }
            return { type, instance };
        });
        // Default templates (as before)
        // Load default templates. For example, the 'registration' type may refer to a template file.
        this.templates = {
            registration: {
                templateName: "registration", // This corresponds to a file 'registration.blade' in views/
                // Optionally, define a default subject.
                subject: "Welcome, {{username}}!",
            },
            // Additional email types can be defined here.
        };


        // --- CHANGE IS HERE ---
        // Instead of creating a new View instance, we receive it.
        this.view = config.view; 
        if (!this.view) {
            // We require a pre-configured view engine to be passed in.
            // throw new Error('A configured View engine instance must be passed to the Mail constructor.');
            this.view = TemplateEngine;
        }

  
        logger.info("Mail module initialized.");

        // Create a job queue for asynchronous processing.
        this.jobQueue = new EmailJobQueue(5); // Default concurrency is 5.

        // Initialize the metrics tracker.
        this.metrics = new MetricsTracker();
        // Setup basic logging for each event.
        this.metrics.on("delivered", (count) => logger.info(`Delivered: ${count}`));
        this.metrics.on("bounced", (count) => logger.info(`Bounced: ${count}`));
        this.metrics.on("opened", (count) => logger.info(`Opened: ${count}`));
        this.metrics.on("clicked", (count) => logger.info(`Clicked: ${count}`));
        this.metrics.on("failed", (count) => logger.info(`Failed: ${count}`));
    }

    _initProvider(type, config) {
        switch (type) {
            case "mailgun":
                /* return new MailgunProvider(config); */ break;
            case "sendgrid":
                /* return new SendGridProvider(config); */ break;
            case "smtp":
                return new SMTPProvider(config);
            default:
                throw new Error(`Unsupported provider type: ${type}`);
        }
    }

    // Exponential backoff retry helper.
    _retry(operation, retries, delay, providerType) {
        return new Promise((resolve, reject) => {
            let attempt = 0;
            const tryOperation = () => {
                logger.info(`Provider '${providerType}': Attempt ${attempt + 1}`);
                operation()
                    .then(resolve)
                    .catch((err) => {
                        attempt++;
                        if (attempt < retries) {
                            const backoffDelay = delay * Math.pow(2, attempt);
                            logger.info(`Provider '${providerType}': Attempt ${attempt} failed: ${err.message}. Retrying in ${backoffDelay}ms.`);
                            setTimeout(tryOperation, backoffDelay);
                        } else {
                            logger.info(`Provider '${providerType}': All ${retries} attempts failed.`);
                            reject(err);
                        }
                    });
            };
            tryOperation();
        });
    }

    // Retry helper (as defined previously)
  

    async send(options) {
        // New alternative: if options.name or options.view is provided, use that instead.
        if (options.name || options.view) {
          const templateName = String(options.name || options.view);
          const templateData = options.data || {};
          try {
            // Render the template with the provided data.
            const renderedContent = await this.view.render(templateName, templateData);
            // Use the rendered content as the email HTML body if not provided.
            options.html = options.html || renderedContent;
            // Optionally, if a subject isn't provided, do a simple interpolation on the template name.
            options.subject = options.subject || templateName;
          } catch (err) {
            logger.error("Error rendering template:", err);
            throw err;
          }
        }
        // Otherwise, fall back to the existing behavior using type and templateData.
        else if (options.type && this.templates[options.type]) {
          const templateConfig = this.templates[options.type];
          const templateName = String(templateConfig.templateName || options.type);
          try {
            const renderedContent = await this.view.render(templateName, options.templateData || {});
            options.html = options.html || renderedContent;
            // For the subject, check if it appears to be a file-based template.
            if (templateConfig.subject.endsWith(this.view.viewExtension)) {
              options.subject = options.subject || await this.view.render(templateConfig.subject, options.templateData || {});
            } else {
              options.subject = options.subject || templateConfig.subject.replace(/{{\s*(\w+)\s*}}/g, (_, key) => {
                return options.templateData && options.templateData[key] ? options.templateData[key] : '';
              });
            }
          } catch (err) {
            logger.error("Error rendering template:", err);
            throw err;
          }
        }
        
        // Try each provider until one successfully sends the email.
        let lastError;
        for (const providerObj of this.providers) {
          const providerType = providerObj.type;
          const providerInstance = providerObj.instance;
          logger.info(`Attempting to send email using provider '${providerType}'.`);
          try {
            const result = await this._retry(
              () => providerInstance.sendEmail(options),
              this.retryOptions.retries,
              this.retryOptions.delay,
              providerType
            );
            logger.info(`Email sent successfully using provider '${providerType}'.`);
            return result;
          } catch (err) {
            logger.info(`Provider '${providerType}' failed: ${err.message}`);
            lastError = err;
          }
        }
        throw new Error(`All providers failed. Last error: ${lastError.message}`);
      }
      

    async send4(options) {
        // New alternative: if options.name or options.view is provided, use that instead.
        if (options.name || options.view) {
          const templateName = String(options.name || options.view);
          const templateData = options.data || {};
          try {
            // Render the template with the provided data.
            const renderedContent = await this.view.render(templateName, templateData);
            // Use the rendered content as the email HTML body if not provided.
            options.html = options.html || renderedContent;
            // Optionally, if a subject isn't provided, do a simple interpolation on the template name.
            options.subject = options.subject || templateName;
          } catch (err) {
            logger.error("Error rendering template:", err);
            throw err;
          }
        }
        // Otherwise, fall back to the existing behavior using type and templateData.
        else if (options.type && this.templates[options.type]) {
          const templateConfig = this.templates[options.type];
          const templateName = String(templateConfig.templateName || options.type);
          try {
            const renderedContent = await this.view.render(templateName, options.templateData || {});
            options.html = options.html || renderedContent;
            // For the subject, check if it appears to be a file-based template.
            if (templateConfig.subject.endsWith(this.view.viewExtension)) {
              options.subject = options.subject || await this.view.render(templateConfig.subject, options.templateData || {});
            } else {
              options.subject = options.subject || templateConfig.subject.replace(/{{\s*(\w+)\s*}}/g, (_, key) => {
                return options.templateData && options.templateData[key] ? options.templateData[key] : '';
              });
            }
          } catch (err) {
            logger.error("Error rendering template:", err);
            throw err;
          }
        }
        
        // Try each provider until one successfully sends the email.
        let lastError;
        for (const providerObj of this.providers) {
          const providerType = providerObj.type;
          const providerInstance = providerObj.instance;
          logger.info(`Attempting to send email using provider '${providerType}'.`);
          try {
            const result = await this._retry(
              () => providerInstance.sendEmail(options),
              this.retryOptions.retries,
              this.retryOptions.delay,
              providerType
            );
            logger.info(`Email sent successfully using provider '${providerType}'.`);
            return result;
          } catch (err) {
            logger.info(`Provider '${providerType}' failed: ${err.message}`);
            lastError = err;
          }
        }
        throw new Error(`All providers failed. Last error: ${lastError.message}`);
      }
      


  
    /**
     * Batch send emails.
     * Accepts an array of email option objects.
     * Throttle delay (in ms) can be specified between sends.
     */
    async batchSend(emailOptionsArray, throttleDelay = 1000) {
        const results = [];
        for (const emailOpts of emailOptionsArray) {
            try {
                const result = await this.send(emailOpts);
                results.push({ success: true, result });
            } catch (err) {
                results.push({ success: false, error: err.message });
            }
            // Throttle between sends.
            await new Promise((resolve) => setTimeout(resolve, throttleDelay));
        }
        return results;
    }

    /**
     * Enqueue an email job to be processed asynchronously.
     * The job returns a promise that resolves when the email is sent.
     */
    enqueueEmail(emailOptions) {
        return new Promise((resolve, reject) => {
            this.jobQueue.addJob(() => this.send(emailOptions));
            // For simplicity, here we do not capture individual job completion.
            // In production, you might want to link the job's promise to resolve/reject.
            resolve("Job enqueued");
        });
    }

    /**
     * Schedule an email to be sent at a future time.
     * sendTime can be a Date or a parseable time string.
     */
    schedule(options, sendTime) {
        const delay = new Date(sendTime) - new Date();
        if (delay <= 0) {
            logger.info("Scheduled time is in the past. Sending immediately.");
            return this.send(options);
        }
        logger.info(`Email scheduled to be sent in ${delay}ms at ${sendTime}.`);
        return new Promise((resolve, reject) => {
            setTimeout(() => {
                this.send(options).then(resolve).catch(reject);
            }, delay);
        });
    }


    // Hook for bounce notifications (e.g. invoked from your webhook handling)
    handleBounce(bounceData) {
        this.metrics.recordBounce();
        logger.info("Bounce notification:", bounceData);
    }

    // Hook for tracking opens (e.g. from an embedded tracking pixel or webhook)
    handleOpen(openData) {
        this.metrics.recordOpen();
        logger.info("Open event:", openData);
    }

    // Hook for tracking clicks (e.g. from a tracked URL in your email)
    handleClick(clickData) {
        this.metrics.recordClick();
        logger.info("Click event:", clickData);
    }

    // (Other methods like schedule, batchSend remain unchanged.)
}

module.exports = Mail;


