'use strict';

const MailStudioManager = require('./MailStudioManager');
const Mailable = require('./contracts/Mailable');
const MailEnvelope = require('./contracts/MailEnvelope');
const MailContent = require('./contracts/MailContent');
const MailVariableContract = require('./contracts/MailVariableContract');
const MailableRegistry = require('./registry/MailableRegistry');
const MailStoryLoader = require('./registry/MailStoryLoader');
const MailManifestManager = require('./registry/MailManifestManager');
const MailViewRenderer = require('./rendering/MailViewRenderer');
const MailTextRenderer = require('./rendering/MailTextRenderer');
const MailCssInliner = require('./rendering/MailCssInliner');
const MailRenderResult = require('./rendering/MailRenderResult');
const MailLintReport = require('./validation/MailLintReport');
const MailVariableValidator = require('./validation/MailVariableValidator');
const MailTemplateValidator = require('./validation/MailTemplateValidator');
const MailDeliverabilityValidator = require('./validation/MailDeliverabilityValidator');
const MailCompatibilityAnalyzer = require('./validation/MailCompatibilityAnalyzer');
const MailSnapshotManager = require('./validation/MailSnapshotManager');
const MailPreviewManager = require('./preview/MailPreviewManager');
const MailStudioServer = require('./preview/MailStudioServer');
const MailGenerator = require('./generation/MailGenerator');
const MailEventBridge = require('./events/MailEventBridge');
const MailQueueOperations = require('./operations/MailQueueOperations');
const MailDnsInspector = require('./operations/MailDnsInspector');
const MailSuppressionOperations = require('./operations/MailSuppressionOperations');
const MailCenterOperations = require('./operations/MailCenterOperations');
const errors = require('./errors/MailStudioError');
const consoleApi = require('./console');

function createMailStudio(options = {}) { return new MailStudioManager(options); }

const api = {
  createMailStudio,
  MailStudioManager,
  Mailable,
  MailEnvelope,
  MailContent,
  MailVariableContract,
  MailableRegistry,
  MailStoryLoader,
  MailManifestManager,
  MailViewRenderer,
  MailTextRenderer,
  MailCssInliner,
  MailRenderResult,
  MailLintReport,
  MailVariableValidator,
  MailTemplateValidator,
  MailDeliverabilityValidator,
  MailCompatibilityAnalyzer,
  MailSnapshotManager,
  MailPreviewManager,
  MailStudioServer,
  MailGenerator,
  MailEventBridge,
  MailQueueOperations,
  MailDnsInspector,
  MailSuppressionOperations,
  MailCenterOperations,
  ...errors,
  ...consoleApi,
};

api.default = api;
module.exports = Object.freeze(api);
