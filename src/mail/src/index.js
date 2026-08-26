"use strict";

// const Mail = require('./submodules/app');
const Provider = require('./submodules/provider');
const MailgunProvider = require('./submodules/providers/mailgun');
const SMTPProvider = require('./submodules/providers/smtp');
const SendGridProvider = require('./submodules/providers/sendgrid');
const CustomProvider = require('./submodules/providers/custom');
const DebugProvider = require('./submodules/providers/debug');
const GmailProvider = require('./submodules/providers/gmail');
const AmazonSESProvider = require('./submodules/providers/amazon-ses');
const SparkPostProvider = require('./submodules/providers/sparkpost');
const PostmarkProvider = require('./submodules/providers/postmark');
const MicrosoftGraphProvider = require('./submodules/providers/microsoft-graph');
const SendMailProvider = require('./submodules/providers/sendmail');
const ZohoMailProvider = require('./submodules/providers/zoho');
const ResendProvider = require('./submodules/providers/resend');
const MandrillProvider  = require('./submodules/providers/mandrill');
const Mail = require('./submodules/mail');
const View = require('./submodules/view');
const TemplateEngine = require('./submodules/view');
const Hash = require('./submodules/hash');
const MailJobQueue = require('./submodules/queue/mail-job');
const MetricsTracker = require('./submodules/metrics');
const Enterprise = require('./submodules/enterprise');
const Studio = require('../studio');
const WebhookServer = require('./submodules/mailer');
const Mailer = require('./submodules/mailer');
const Router = require('./submodules/mailer/router');
const Dispatcher = require('./submodules/mailer/dispatcher');
const Scheduler = require('./submodules/mailer/scheduler');
const Email = require('./submodules/email');

const api = {
  Mail,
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
  View,
  TemplateEngine,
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
