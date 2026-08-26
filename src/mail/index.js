"use strict"


// const Mail = require('./src/submodules/app');
const Provider = require('./src/submodules/provider');
const MailgunProvider = require('./src/submodules/providers/mailgun');
const SMTPProvider = require('./src/submodules/providers/smtp');
const SendGridProvider = require('./src/submodules/providers/sendgrid');
const CustomProvider = require('./src/submodules/providers/custom');
const DebugProvider = require('./src/submodules/providers/debug');
const GmailProvider = require('./src/submodules/providers/gmail');
const AmazonSESProvider = require('./src/submodules/providers/amazon-ses');
const SparkPostProvider = require('./src/submodules/providers/sparkpost');
const PostmarkProvider = require('./src/submodules/providers/postmark');
const MicrosoftGraphProvider = require('./src/submodules/providers/microsoft-graph');
const SendMailProvider = require('./src/submodules/providers/sendmail');
const ZohoMailProvider = require('./src/submodules/providers/zoho');
const ResendProvider = require('./src/submodules/providers/resend');
const MandrillProvider  = require('./src/submodules/providers/mandrill');
const Mail = require('./src/submodules/mail');

const Hash = require('./src/submodules/hash');
const MailJobQueue = require('./src/submodules/queue/mail-job');
const MetricsTracker = require('./src/submodules/metrics');
const Enterprise = require('./src/submodules/enterprise');
const Studio = require('./studio');
const WebhookServer = require('./src/submodules/mailer');
const Mailer = require('./src/submodules/mailer');
const Router = require('./src/submodules/mailer/router');
const Dispatcher = require('./src/submodules/mailer/dispatcher');
const Scheduler = require('./src/submodules/mailer/scheduler');
const Email = require('./src/submodules/email');

const api = {
  //Mail,
  Provider,
  MailgunProvider,
  SMTPProvider,
  SendGridProvider,
  CustomProvider,
  DebugProvider,
  GmailProvider,
  AmazonSESProvider,
  SparkPostProvider,
  PostmarkProvider,
  MicrosoftGraphProvider,
  SendMailProvider,
  ZohoMailProvider,
  ResendProvider,
  MandrillProvider,
  WebhookServer,
  Mailer,
  Router,
  Dispatcher,
  Scheduler,
  Hash,
  MailJobQueue,
  MetricsTracker,
  Enterprise,
  Studio,
  MailStudioManager: Studio.MailStudioManager,
  Mailable: Studio.Mailable,
  MailEnvelope: Studio.MailEnvelope,
  MailContent: Studio.MailContent,
  MailVariableContract: Studio.MailVariableContract,
  createMailStudio: Studio.createMailStudio,
  MailableRegistry: Studio.MailableRegistry,
  MailStoryLoader: Studio.MailStoryLoader,
  MailManifestManager: Studio.MailManifestManager,
  MailViewRenderer: Studio.MailViewRenderer,
  MailTextRenderer: Studio.MailTextRenderer,
  MailCssInliner: Studio.MailCssInliner,
  MailRenderResult: Studio.MailRenderResult,
  MailLintReport: Studio.MailLintReport,
  MailVariableValidator: Studio.MailVariableValidator,
  MailTemplateValidator: Studio.MailTemplateValidator,
  MailDeliverabilityValidator: Studio.MailDeliverabilityValidator,
  MailCompatibilityAnalyzer: Studio.MailCompatibilityAnalyzer,
  MailSnapshotManager: Studio.MailSnapshotManager,
  MailPreviewManager: Studio.MailPreviewManager,
  MailStudioServer: Studio.MailStudioServer,
  MailGenerator: Studio.MailGenerator,
  MailEventBridge: Studio.MailEventBridge,
  MailQueueOperations: Studio.MailQueueOperations,
  MailDnsInspector: Studio.MailDnsInspector,
  MailSuppressionOperations: Studio.MailSuppressionOperations,
  MailCenterOperations: Studio.MailCenterOperations,
  createMailStudioCommands: Studio.createMailStudioCommands,
  registerMailStudioCommands: Studio.registerMailStudioCommands,
  MailServiceProvider: Enterprise.MailServiceProvider,
  DeliverabilityManager: Enterprise.DeliverabilityManager,
  SuppressionStore: Enterprise.MemorySuppressionStore,
  FSSuppressionStore: Enterprise.FSSuppressionStore,
  WebhookPipeline: Enterprise.WebhookPipeline,
  MailOps: Enterprise.MailOps,
  Mail,
  Email
};

// Proxy makes `require('rawnode-mail')` behave like Mail
module.exports = new Proxy(Mail, {
  get(target, prop) {
    if (prop in api) return api[prop];     // allow destructuring
    return target[prop];                   // fallback to Mail properties
  },
  apply(target, thisArg, args) {
    return Reflect.apply(target, thisArg, args); // allow calling if Mail is constructible
  },
  construct(target, args, newTarget) {
    return Reflect.construct(target, args, newTarget); // allow `new Mail(...)`
  }
});
