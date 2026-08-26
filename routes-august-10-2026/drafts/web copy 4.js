'use strict';

// routes/web.js

import { Router } from '#Router';

import HomeController from '#controllers/HomeController.js';
import RawMongoController from '#controllers/Docs/RawMongo/RawMongoController.js';
import { registerOfficialDocsRoutes } from './official-docs.js';



"use strict";

// routes/docs/rawmongo.js

import { Router } from "#Router";

import Controller from "#controllers/Docs/RawMongo/Controller.js";
import AdminController from "#controllers/Docs/RawMongo/AdminController.js";
import AuthController from "#controllers/Docs/RawMongo/AuthController.js";
import GridfsController from "#controllers/Docs/RawMongo/GridfsController.js";
import BuilderController from "#controllers/Docs/RawMongo/BuilderController.js";
import ChangeStreamController from "#controllers/Docs/RawMongo/ChangeStreamController.js";
import CollectionController from "#controllers/Docs/RawMongo/CollectionController.js";
import CursorController from "#controllers/Docs/RawMongo/CursorController.js";
import DbController from "#controllers/Docs/RawMongo/DbController.js";
import MigratorController from "#controllers/Docs/RawMongo/MigratorController.js";
import ModelController from "#controllers/Docs/RawMongo/ModelController.js";
import MongoController from "#controllers/Docs/RawMongo/MongoController.js";
import MongoClientController from "#controllers/Docs/RawMongo/MongoClientController.js";
import ProtocolController from "#controllers/Docs/RawMongo/ProtocolController.js";
import SchemaController from "#controllers/Docs/RawMongo/SchemaController.js";
import SessionController from "#controllers/Docs/RawMongo/SessionController.js";
import ValidatorController from "#controllers/Docs/RawMongo/ValidatorController.js";
import PoolController from "#controllers/Docs/RawMongo/PoolController.js";

Router.group({ prefix: "/docs/1.x/rawmongo", as: "docs.v1.x" }, () => {
    Router.get('/', [Controller, 'index']);
    Router.get('/admin', [AdminController, 'index']);
    Router.get('/admin/core-philosophy', [AdminController, 'corePhilosophy']);
    Router.get('/admin/mental-model', [AdminController, 'mentalModel']);
    Router.get('/admin/exhaustive-api', [AdminController, 'exhaustiveApi']);
    Router.get('/admin/configuration', [AdminController, 'configuration']);
    Router.get('/admin/security', [AdminController, 'security']);
    Router.get('/admin/recipes', [AdminController, 'recipes']);
    Router.get('/admin/performance', [AdminController, 'performance']);
    Router.get('/admin/faq', [AdminController, 'faq']);
    Router.get('/admin/reference', [AdminController, 'reference']);
    Router.get('/admin/integration', [AdminController, 'integration']);
    Router.get('/admin/source', [AdminController, 'source']);
    Router.get('/admin/enterprise-adoption', [AdminController, 'enterpriseAdoption']);
    Router.get('/admin/final-audit', [AdminController, 'finalAudit']);
    Router.get('/admin/command', [AdminController, 'command']);
    Router.get('/admin/contract-tests', [AdminController, 'contractTests']);
    Router.get('/admin/production-runbooks', [AdminController, 'productionRunbooks']);
    Router.get('/admin/observability', [AdminController, 'observability']);
    Router.get('/admin/type-surface', [AdminController, 'typeSurface']);
    Router.get('/admin/migration-playbooks', [AdminController, 'migrationPlaybooks']);
    Router.get('/admin/service-provider', [AdminController, 'serviceProvider']);
    Router.get( '/admin/main-features', [AdminController, 'mainFeatures']);





Router.get('/auth', [AuthController, 'index']);
Router.get('/auth/exhaustive-api', [AuthController, 'exhaustiveApi']);
Router.get('/auth/mental-model', [AuthController, 'mentalModel']);
Router.get('/auth/configuration', [AuthController, 'configuration']);
Router.get('/auth/recipes', [AuthController, 'recipes']);
Router.get('/auth/performance', [AuthController, 'performance']);
Router.get('/auth/faq', [AuthController, 'faq']);
Router.get('/auth/maintenance', [AuthController, 'maintenance']);
Router.get('/auth/source', [AuthController, 'source']);
Router.get('/auth/integration', [AuthController, 'integration']);
Router.get('/auth/final-contract', [AuthController, 'finalContract']);
Router.get('/auth/failed-connect', [AuthController, 'failedConnect']);
Router.get('/auth/hardening', [AuthController, 'hardening']);

Router.get('/auth/conformance-test', [AuthController, 'conformanceTest']);
Router.get('/auth/operational-runbook', [AuthController, 'operationalRunbook']);
Router.get('/auth/deployment-configuration', [AuthController, 'deploymentConfiguration']);
Router.get('/auth/scram-payload', [AuthController, 'scramPayload']);
Router.get('/auth/cryptographic-derivation', [AuthController, 'cryptographicDerivation']);
Router.get('/auth/flow', [AuthController, 'flow']);
Router.get('/auth/main-features', [AuthController, 'mainFeatures']);


Router.get('/gridfs', [GridfsController, 'index']);
Router.get('/gridfs/introduction', [GridfsController, 'index']);
Router.get('/gridfs/public-api', [GridfsController, 'publicApi']);
Router.get('/gridfs/file-management', [GridfsController, 'fileManagement']);
Router.get('/gridfs/recipes', [GridfsController, 'recipes']);
Router.get('/gridfs/performance', [GridfsController, 'performance']);
Router.get('/gridfs/invariants', [GridfsController, 'invariants']);
Router.get('/gridfs/graph', [GridfsController, 'graph']);
Router.get('/gridfs/extension', [GridfsController, 'extension']);
Router.get('/gridfs/runbooks', [GridfsController, 'runbooks']);
Router.get('/gridfs/edge-cases', [GridfsController, 'edgeCases']);
Router.get('/gridfs/observability', [GridfsController, 'observability']);
Router.get('/gridfs/bootstrap', [GridfsController, 'bootstrap']);
Router.get('/gridfs/modules', [GridfsController, 'modules']);
Router.get('/gridfs/source', [GridfsController, 'source']);
Router.get('/gridfs/contract', [GridfsController, 'contract']);
Router.get('/gridfs/gridfs-compatibility', [GridfsController, 'gridFSCompatibility']);
Router.get('/gridfs/inferred-types', [GridfsController, 'inferredTypes']);
Router.get('/gridfs/change-management', [GridfsController, 'changeManagement']);
Router.get('/gridfs/executable-conformance', [GridfsController, 'executableConformance']);
Router.get('/gridfs/storage-schema', [GridfsController, 'storageSchema']);
Router.get('/gridfs/main-features', [GridfsController, 'mainFeatures']);
Router.get('/gridfs/mental-model', [GridfsController, 'mentalModel']);


Router.get('/builder', [BuilderController, 'index']);
Router.get('/builder/core-philosophy', [BuilderController, 'corePhilosophy']);
Router.get('/builder/exhaustive-api', [BuilderController, 'exhaustiveApi']);
Router.get('/builder/api-reference', [BuilderController, 'apiReference']);
Router.get('/builder/faq', [BuilderController, 'faq']);
Router.get('/builder/integration', [BuilderController, 'integration']);
Router.get('/builder/state', [BuilderController, 'state']);
Router.get('/builder/layer', [BuilderController, 'layer']);
Router.get('/builder/testing', [BuilderController, 'testing']);
Router.get('/builder/flows', [BuilderController, 'flows']);
Router.get('/builder/operator', [BuilderController, 'operator']);
Router.get('/builder/relationship', [BuilderController, 'relationship']);
Router.get('/builder/model', [BuilderController, 'model']);
Router.get('/builder/hydration', [BuilderController, 'hydration']);
Router.get('/builder/source', [BuilderController, 'source']);
Router.get('/builder/configuration', [BuilderController, 'configuration']);
Router.get('/builder/cache-semantics', [BuilderController, 'cacheSemantics']);
Router.get('/builder/contracts', [BuilderController, 'contracts']);
Router.get('/builder/query-composition', [BuilderController, 'queryComposition']);
Router.get('/builder/query-planning', [BuilderController, 'queryPlanning']);
Router.get('/builder/translation-guide', [BuilderController, 'translationGuide']);
Router.get('/builder/main-features', [BuilderController, 'mainFeatures']);
// Router.get('/builder/mental-model', [BuilderController, 'mentalModel']);

})


Router.group({ prefix: "/docs/1.x/rawmongo/change-stream", as: "docs.v1.x" }, () => {
    Router.get("/", [ChangeStreamController, "index"]).name("docs.v1.x.rawmongo.change-stream.index");
    Router.get("/model", [ChangeStreamController, "model"]).name("docs.v1.x.rawmongo.change-stream.model");
    Router.get("/exhaustive-api", [ChangeStreamController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.change-stream.exhaustive-api");
    Router.get("/recipes", [ChangeStreamController, "recipes"]).name("docs.v1.x.rawmongo.change-stream.recipes");
    Router.get("/turning", [ChangeStreamController, "turning"]).name("docs.v1.x.rawmongo.change-stream.turning");
    Router.get("/tuning", [ChangeStreamController, "turning"]).name("docs.v1.x.rawmongo.change-stream.tuning");
    Router.get("/faq", [ChangeStreamController, "faq"]).name("docs.v1.x.rawmongo.change-stream.faq");
    Router.get("/source", [ChangeStreamController, "source"]).name("docs.v1.x.rawmongo.change-stream.source");
    Router.get("/edge-cases", [ChangeStreamController, "edgeCases"]).name("docs.v1.x.rawmongo.change-stream.edge-cases");
    Router.get("/orm", [ChangeStreamController, "orm"]).name("docs.v1.x.rawmongo.change-stream.orm");
    Router.get("/sessions", [ChangeStreamController, "sessions"]).name("docs.v1.x.rawmongo.change-stream.sessions");
    Router.get("/contract", [ChangeStreamController, "contract"]).name("docs.v1.x.rawmongo.change-stream.contract");
    Router.get("/stability", [ChangeStreamController, "stability"]).name("docs.v1.x.rawmongo.change-stream.stability");
    Router.get("/concordance", [ChangeStreamController, "concordance"]).name("docs.v1.x.rawmongo.change-stream.concordance");
    Router.get("/consolidation", [ChangeStreamController, "consolidation"]).name("docs.v1.x.rawmongo.change-stream.consolidation");
    Router.get("/patterns", [ChangeStreamController, "patterns"]).name("docs.v1.x.rawmongo.change-stream.patterns");
    Router.get("/failure-injection", [ChangeStreamController, "failureInjection"]).name("docs.v1.x.rawmongo.change-stream.failure-injection");
    Router.get("/source-derived", [ChangeStreamController, "sourceDerived"]).name("docs.v1.x.rawmongo.change-stream.source-derived");
    Router.get("/production-readiness", [ChangeStreamController, "productionReadiness"]).name("docs.v1.x.rawmongo.change-stream.production-readiness");
    Router.get('/security', [ChangeStreamController, 'security']).name("docs.v1.x.rawmongo.change-stream.security");
    Router.get('/master-index', [ChangeStreamController, 'masterIndex']).name("docs.v1.x.rawmongo.change-stream.master-index");
    Router.get('/main-features', [ChangeStreamController, 'mainFeatures']).name("docs.v1.x.rawmongo.change-stream.main-features");

});

Router.group({ prefix: "/docs/1.x/rawmongo/collection", as: "docs.v1.x" }, () => {
    Router.get("/", [CollectionController, "index"]).name("docs.v1.x.rawmongo.collection.index");
    Router.get("/mental-model", [CollectionController, "mentalModel"]).name("docs.v1.x.rawmongo.collection.mental-model");
    Router.get("/public-api", [CollectionController, "publicApi"]).name("docs.v1.x.rawmongo.collection.public-api");
    Router.get("/exhaustive-api", [CollectionController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.collection.exhaustive-api");
    Router.get("/configuration", [CollectionController, "configuration"]).name("docs.v1.x.rawmongo.collection.configuration");
    Router.get("/recipes", [CollectionController, "recipes"]).name("docs.v1.x.rawmongo.collection.recipes");
    Router.get("/performance", [CollectionController, "performance"]).name("docs.v1.x.rawmongo.collection.performance");
    Router.get("/diagnostics", [CollectionController, "diagnostics"]).name("docs.v1.x.rawmongo.collection.diagnostics");
    Router.get("/diognostics", [CollectionController, "diagnostics"]).name("docs.v1.x.rawmongo.collection.diognostics");
    Router.get("/security", [CollectionController, "security"]).name("docs.v1.x.rawmongo.collection.security");
    Router.get("/faq", [CollectionController, "faq"]).name("docs.v1.x.rawmongo.collection.faq");
    Router.get("/appendix", [CollectionController, "appendix"]).name("docs.v1.x.rawmongo.collection.appendix");
    Router.get("/lifecycle", [CollectionController, "lifecycle"]).name("docs.v1.x.rawmongo.collection.lifecycle");
    Router.get("/layer", [CollectionController, "layer"]).name("docs.v1.x.rawmongo.collection.layer");
    Router.get("/audit", [CollectionController, "audit"]).name("docs.v1.x.rawmongo.collection.audit");
    Router.get("/mutation-matrix", [CollectionController, "mutationMatrix"]).name("docs.v1.x.rawmongo.collection.mutation-matrix");
    Router.get("/atlas", [CollectionController, "atlas"]).name("docs.v1.x.rawmongo.collection.atlas");
    Router.get("/testing", [CollectionController, "testing"]).name("docs.v1.x.rawmongo.collection.testing");
    Router.get("/runbooks", [CollectionController, "runbooks"]).name("docs.v1.x.rawmongo.collection.runbooks");
    Router.get("/sessions", [CollectionController, "sessions"]).name("docs.v1.x.rawmongo.collection.sessions");
    Router.get("/edge-cases", [CollectionController, "edgeCases"]).name("docs.v1.x.rawmongo.collection.edge-cases");
    Router.get("/contract-sketch", [CollectionController, "contractSketch"]).name("docs.v1.x.rawmongo.collection.contract-sketch");
    Router.get("/main-features", [CollectionController, "mainFeatures"]).name("docs.v1.x.rawmongo.collection.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/cursor", as: "docs.v1.x" }, () => {
    Router.get("/", [CursorController, "index"]).name("docs.v1.x.rawmongo.cursor.index");
    Router.get("/mental-model", [CursorController, "mentalModel"]).name("docs.v1.x.rawmongo.cursor.mental-model");
    Router.get("/exhaustive-api", [CursorController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.cursor.exhaustive-api");
    Router.get("/configuration", [CursorController, "configuration"]).name("docs.v1.x.rawmongo.cursor.configuration");
    Router.get("/performance", [CursorController, "performance"]).name("docs.v1.x.rawmongo.cursor.performance");
    Router.get("/contracts", [CursorController, "contracts"]).name("docs.v1.x.rawmongo.cursor.contracts");
    Router.get("/walkthrough", [CursorController, "walkthrough"]).name("docs.v1.x.rawmongo.cursor.walkthrough");
    Router.get("/playbook", [CursorController, "playbook"]).name("docs.v1.x.rawmongo.cursor.playbook");
    Router.get("/audit-ledger", [CursorController, "auditLedger"]).name("docs.v1.x.rawmongo.cursor.audit-ledger");
    Router.get("/traces", [CursorController, "traces"]).name("docs.v1.x.rawmongo.cursor.traces");
    Router.get("/atlas", [CursorController, "atlas"]).name("docs.v1.x.rawmongo.cursor.atlas");
    Router.get("/defect-audit", [CursorController, "defectAudit"]).name("docs.v1.x.rawmongo.cursor.defect-audit");
    Router.get("/cross-reference", [CursorController, "crossReference"]).name("docs.v1.x.rawmongo.cursor.cross-reference");
    Router.get("/usage-matrix", [CursorController, "usageMatrix"]).name("docs.v1.x.rawmongo.cursor.usage-matrix");
    Router.get("/semantics-ledger", [CursorController, "semanticsLedger"]).name("docs.v1.x.rawmongo.cursor.semantics-ledger");
    Router.get("/seams", [CursorController, "seams"]).name("docs.v1.x.rawmongo.cursor.seams");
    Router.get("/harness", [CursorController, "harness"]).name("docs.v1.x.rawmongo.cursor.harness");
    Router.get("/runbooks", [CursorController, "runbooks"]).name("docs.v1.x.rawmongo.cursor.runbooks");
    Router.get("/blueprint", [CursorController, "blueprint"]).name("docs.v1.x.rawmongo.cursor.blueprint");
    Router.get("/migration", [CursorController, "migration"]).name("docs.v1.x.rawmongo.cursor.migration");
    Router.get("/consumer-contracts", [CursorController, "consumerContracts"]).name("docs.v1.x.rawmongo.cursor.consumer-contracts");
    Router.get("/main-features", [CursorController, "mainFeatures"]).name("docs.v1.x.rawmongo.cursor.main-features");
});

Router.group({ prefix: "/docs/1.x/rawmongo/db", as: "docs.v1.x" }, () => {
    Router.get("/", [DbController, "index"]).name("docs.v1.x.rawmongo.db.index");
    Router.get("/index", [DbController, "index"]).name("docs.v1.x.rawmongo.db.index-alias");
    Router.get("/mental-model", [DbController, "mentalModel"]).name("docs.v1.x.rawmongo.db.mental-model");
    Router.get("/construction", [DbController, "construction"]).name("docs.v1.x.rawmongo.db.construction");
    Router.get("/commands", [DbController, "commands"]).name("docs.v1.x.rawmongo.db.commands");
    Router.get("/admin-commands", [DbController, "adminCommands"]).name("docs.v1.x.rawmongo.db.admin-commands");
    Router.get("/cursors", [DbController, "cursors"]).name("docs.v1.x.rawmongo.db.cursors");
    Router.get("/patterns", [DbController, "patterns"]).name("docs.v1.x.rawmongo.db.patterns");
    Router.get("/faq", [DbController, "faq"]).name("docs.v1.x.rawmongo.db.faq");
    Router.get("/tests", [DbController, "tests"]).name("docs.v1.x.rawmongo.db.tests");
    Router.get("/walkthrough", [DbController, "walkthrough"]).name("docs.v1.x.rawmongo.db.walkthrough");
    Router.get("/integration", [DbController, "integration"]).name("docs.v1.x.rawmongo.db.integration");
    Router.get("/semantics", [DbController, "semantics"]).name("docs.v1.x.rawmongo.db.semantics");
    Router.get("/payloads", [DbController, "payloads"]).name("docs.v1.x.rawmongo.db.payloads");
    Router.get("/shell-style", [DbController, "shellStyle"]).name("docs.v1.x.rawmongo.db.shell-style");
    Router.get("/error-surfaces", [DbController, "errorSurfaces"]).name("docs.v1.x.rawmongo.db.error-surfaces");
    Router.get("/security", [DbController, "security"]).name("docs.v1.x.rawmongo.db.security");
    Router.get("/performance", [DbController, "performance"]).name("docs.v1.x.rawmongo.db.performance");
    Router.get("/profiles", [DbController, "profiles"]).name("docs.v1.x.rawmongo.db.profiles");
    Router.get("/type-surface", [DbController, "typeSurface"]).name("docs.v1.x.rawmongo.db.type-surface");
    Router.get("/migration", [DbController, "migration"]).name("docs.v1.x.rawmongo.db.migration");
    Router.get("/main-features", [DbController, "mainFeatures"]).name("docs.v1.x.rawmongo.db.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/migrator", as: "docs.v1.x" }, () => {
    Router.get("/", [MigratorController, "index"]).name("docs.v1.x.rawmongo.migrator.index");
    Router.get("/mental-model", [MigratorController, "mentalModel"]).name("docs.v1.x.rawmongo.migrator.mental-model");
    Router.get("/exhaustive-api", [MigratorController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.migrator.exhaustive-api");
    Router.get("/configuration", [MigratorController, "configuration"]).name("docs.v1.x.rawmongo.migrator.configuration");
    Router.get("/recipes", [MigratorController, "recipes"]).name("docs.v1.x.rawmongo.migrator.recipes");
    Router.get("/performance", [MigratorController, "performance"]).name("docs.v1.x.rawmongo.migrator.performance");
    Router.get("/security", [MigratorController, "security"]).name("docs.v1.x.rawmongo.migrator.security");
    Router.get("/faq", [MigratorController, "faq"]).name("docs.v1.x.rawmongo.migrator.faq");
    Router.get("/machinery", [MigratorController, "machinery"]).name("docs.v1.x.rawmongo.migrator.machinery");
    Router.get("/testing", [MigratorController, "testing"]).name("docs.v1.x.rawmongo.migrator.testing");
    Router.get("/guide", [MigratorController, "guide"]).name("docs.v1.x.rawmongo.migrator.guide");
    Router.get("/integration", [MigratorController, "integration"]).name("docs.v1.x.rawmongo.migrator.integration");
    Router.get("/hardening", [MigratorController, "hardening"]).name("docs.v1.x.rawmongo.migrator.hardening");
    Router.get("/contract", [MigratorController, "contract"]).name("docs.v1.x.rawmongo.migrator.contract");
    Router.get("/errata", [MigratorController, "errata"]).name("docs.v1.x.rawmongo.migrator.errata");
    Router.get("/state-machine", [MigratorController, "stateMachine"]).name("docs.v1.x.rawmongo.migrator.state-machine");
    Router.get("/operations", [MigratorController, "operations"]).name("docs.v1.x.rawmongo.migrator.operations");
    Router.get("/cli", [MigratorController, "cli"]).name("docs.v1.x.rawmongo.migrator.cli");
    Router.get("/idempotency", [MigratorController, "idempotency"]).name("docs.v1.x.rawmongo.migrator.idempotency");
    Router.get("/multi-database", [MigratorController, "multiDatabase"]).name("docs.v1.x.rawmongo.migrator.multi-database");
    Router.get("/governance", [MigratorController, "governance"]).name("docs.v1.x.rawmongo.migrator.governance");
    Router.get("/security", [MigratorController, "security"]).name("docs.v1.x.rawmongo.migrator.security");
    Router.get("/main-features", [MigratorController, "mainFeatures"]).name("docs.v1.x.rawmongo.migrator.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/model", as: "docs.v1.x" }, () => {
    Router.get("/", [ModelController, "index"]).name("docs.v1.x.rawmongo.model.index");
    Router.get("/mental-model", [ModelController, "mentalModel"]).name("docs.v1.x.rawmongo.model.mental-model");
    Router.get("/anatomy", [ModelController, "anatomy"]).name("docs.v1.x.rawmongo.model.anatomy");
    Router.get("/lifecycle", [ModelController, "lifecycle"]).name("docs.v1.x.rawmongo.model.lifecycle");
    Router.get("/relationships", [ModelController, "relationships"]).name("docs.v1.x.rawmongo.model.relationships");
    Router.get("/proxy-apis", [ModelController, "proxyApis"]).name("docs.v1.x.rawmongo.model.proxy-apis");
    Router.get("/proxy-api", [ModelController, "proxyApis"]).name("docs.v1.x.rawmongo.model.proxy-api");
    Router.get("/performance", [ModelController, "performance"]).name("docs.v1.x.rawmongo.model.performance");
    Router.get("/appendix", [ModelController, "appendix"]).name("docs.v1.x.rawmongo.model.appendix");
    Router.get("/edge-cases", [ModelController, "edgeCases"]).name("docs.v1.x.rawmongo.model.edge-cases");
    Router.get("/patterns", [ModelController, "patterns"]).name("docs.v1.x.rawmongo.model.patterns");
    Router.get("/invariants", [ModelController, "invariants"]).name("docs.v1.x.rawmongo.model.invariants");
    Router.get("/traces", [ModelController, "traces"]).name("docs.v1.x.rawmongo.model.traces");
    Router.get("/blueprints", [ModelController, "blueprints"]).name("docs.v1.x.rawmongo.model.blueprints");
    Router.get("/testing", [ModelController, "testing"]).name("docs.v1.x.rawmongo.model.testing");
    Router.get("/choosing", [ModelController, "choosing"]).name("docs.v1.x.rawmongo.model.choosing");
    Router.get("/refactoring", [ModelController, "refactoring"]).name("docs.v1.x.rawmongo.model.refactoring");
    Router.get("/configuration", [ModelController, "configuration"]).name("docs.v1.x.rawmongo.model.configuration");
    Router.get("/limitations", [ModelController, "limitations"]).name("docs.v1.x.rawmongo.model.limitations");
    Router.get("/security", [ModelController, "security"]).name("docs.v1.x.rawmongo.model.security");
    Router.get("/error-handling", [ModelController, "errorHandling"]).name("docs.v1.x.rawmongo.model.error-handling");
    Router.get("/observability", [ModelController, "observability"]).name("docs.v1.x.rawmongo.model.observability");
    Router.get("/main-features", [ModelController, "mainFeatures"]).name("docs.v1.x.rawmongo.model.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/mongo", as: "docs.v1.x" }, () => {
    Router.get("/", [MongoController, "index"]).name("docs.v1.x.rawmongo.mongo.index");
    Router.get("/core-philosophy", [MongoController, "corePhilosophy"]).name("docs.v1.x.rawmongo.mongo.core-philosophy");
    Router.get("/public-api", [MongoController, "publicApi"]).name("docs.v1.x.rawmongo.mongo.public-api");
    Router.get("/mental-model", [MongoController, "mentalModel"]).name("docs.v1.x.rawmongo.mongo.mental-model");
    Router.get("/quick-start", [MongoController, "quickStart"]).name("docs.v1.x.rawmongo.mongo.quick-start");
    Router.get("/configuration", [MongoController, "configuration"]).name("docs.v1.x.rawmongo.mongo.configuration");
    Router.get("/recipes", [MongoController, "recipes"]).name("docs.v1.x.rawmongo.mongo.recipes");
    Router.get("/performance", [MongoController, "performance"]).name("docs.v1.x.rawmongo.mongo.performance");
    Router.get("/appendix", [MongoController, "appendix"]).name("docs.v1.x.rawmongo.mongo.appendix");
    Router.get("/faq", [MongoController, "faq"]).name("docs.v1.x.rawmongo.mongo.faq");
    Router.get("/testing", [MongoController, "testing"]).name("docs.v1.x.rawmongo.mongo.testing");
    Router.get("/advanced-integration", [MongoController, "advancedIntegration"]).name("docs.v1.x.rawmongo.mongo.advanced-integration");
    Router.get("/layer", [MongoController, "layer"]).name("docs.v1.x.rawmongo.mongo.layer");
    Router.get("/surface-map", [MongoController, "surfaceMap"]).name("docs.v1.x.rawmongo.mongo.surface-map");
    Router.get("/surfrace-map", [MongoController, "surfaceMap"]).name("docs.v1.x.rawmongo.mongo.surfrace-map");
    Router.get("/truth-overrides", [MongoController, "truthOverrides"]).name("docs.v1.x.rawmongo.mongo.truth-overrides");
    Router.get("/production-integration", [MongoController, "productionIntegration"]).name("docs.v1.x.rawmongo.mongo.production-integration");
    Router.get("/failure-modes", [MongoController, "failureModes"]).name("docs.v1.x.rawmongo.mongo.failure-modes");
    Router.get("/observability", [MongoController, "observability"]).name("docs.v1.x.rawmongo.mongo.observability");
    Router.get("/native-driver", [MongoController, "nativeDriver"]).name("docs.v1.x.rawmongo.mongo.native-driver");
    Router.get("/walkthrough", [MongoController, "walkthrough"]).name("docs.v1.x.rawmongo.mongo.walkthrough");
    Router.get("/main-features", [MongoController, "mainFeatures"]).name("docs.v1.x.rawmongo.mongo.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/mongo-client", as: "docs.v1.x" }, () => {
    Router.get("/", [MongoClientController, "index"]).name("docs.v1.x.rawmongo.mongo-client.index");
    Router.get("/runtime-model", [MongoClientController, "runtimeModel"]).name("docs.v1.x.rawmongo.mongo-client.runtime-model");
    Router.get("/exhaustive-api", [MongoClientController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.mongo-client.exhaustive-api");
    Router.get("/configuration", [MongoClientController, "configuration"]).name("docs.v1.x.rawmongo.mongo-client.configuration");
    Router.get("/recipes", [MongoClientController, "recipes"]).name("docs.v1.x.rawmongo.mongo-client.recipes");
    Router.get("/performance", [MongoClientController, "performance"]).name("docs.v1.x.rawmongo.mongo-client.performance");
    Router.get("/failure-modes", [MongoClientController, "failureModes"]).name("docs.v1.x.rawmongo.mongo-client.failure-modes");
    Router.get("/security", [MongoClientController, "security"]).name("docs.v1.x.rawmongo.mongo-client.security");
    Router.get("/faq", [MongoClientController, "faq"]).name("docs.v1.x.rawmongo.mongo-client.faq");
    Router.get("/appendix", [MongoClientController, "appendix"]).name("docs.v1.x.rawmongo.mongo-client.appendix");
    Router.get("/decision-guide", [MongoClientController, "decisionGuide"]).name("docs.v1.x.rawmongo.mongo-client.decision-guide");
    Router.get("/source-walkthrough", [MongoClientController, "sourceWalkthrough"]).name("docs.v1.x.rawmongo.mongo-client.source-walkthrough");
    Router.get("/testing", [MongoClientController, "testing"]).name("docs.v1.x.rawmongo.mongo-client.testing");
    Router.get("/limitations", [MongoClientController, "limitations"]).name("docs.v1.x.rawmongo.mongo-client.limitations");
    Router.get("/module-selection", [MongoClientController, "moduleSelection"]).name("docs.v1.x.rawmongo.mongo-client.module-selection");
    Router.get("/incremental-adoption", [MongoClientController, "incrementalAdoption"]).name("docs.v1.x.rawmongo.mongo-client.incremental-adoption");
    Router.get("/deployment-topologies", [MongoClientController, "deploymentTopologies"]).name("docs.v1.x.rawmongo.mongo-client.deployment-topologies");
    Router.get("/operation-runbooks", [MongoClientController, "operationRunbooks"]).name("docs.v1.x.rawmongo.mongo-client.operation-runbooks");
    Router.get("/observability", [MongoClientController, "observability"]).name("docs.v1.x.rawmongo.mongo-client.observability");
    Router.get("/contract-tests", [MongoClientController, "contractTests"]).name("docs.v1.x.rawmongo.mongo-client.contract-tests");
    Router.get("/runtime-templates", [MongoClientController, "runtimeTemplates"]).name("docs.v1.x.rawmongo.mongo-client.runtime-templates");
    Router.get("/main-features", [MongoClientController, "mainFeatures"]).name("docs.v1.x.rawmongo.mongo-client.main-features");
});

Router.group({ prefix: "/docs/1.x/rawmongo/protocol", as: "docs.v1.x" }, () => {
    Router.get("/", [ProtocolController, "index"]).name("docs.v1.x.rawmongo.protocol.index");
    Router.get("/mental-model", [ProtocolController, "mentalModel"]).name("docs.v1.x.rawmongo.protocol.mental-model");
    Router.get("/exhaustive-api", [ProtocolController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.protocol.exhaustive-api");
    Router.get("/configuration", [ProtocolController, "configuration"]).name("docs.v1.x.rawmongo.protocol.configuration");
    Router.get("/integration-patterns", [ProtocolController, "integrationPatterns"]).name("docs.v1.x.rawmongo.protocol.integration-patterns");
    Router.get("/performance", [ProtocolController, "performance"]).name("docs.v1.x.rawmongo.protocol.performance");
    Router.get("/troubleshooting", [ProtocolController, "troubleshooting"]).name("docs.v1.x.rawmongo.protocol.troubleshooting");
    Router.get("/security", [ProtocolController, "security"]).name("docs.v1.x.rawmongo.protocol.security");
    Router.get("/source-audit", [ProtocolController, "sourceAudit"]).name("docs.v1.x.rawmongo.protocol.source-audit");
    Router.get("/cross-module", [ProtocolController, "crossModule"]).name("docs.v1.x.rawmongo.protocol.cross-module");
    Router.get("/op-msg-frame", [ProtocolController, "opMsgFrame"]).name("docs.v1.x.rawmongo.protocol.op-msg-frame");
    Router.get("/opmsg-frame", [ProtocolController, "opMsgFrame"]).name("docs.v1.x.rawmongo.protocol.opmsg-frame");
    Router.get("/state", [ProtocolController, "state"]).name("docs.v1.x.rawmongo.protocol.state");
    Router.get("/behavioral-invariants", [ProtocolController, "behavioralInvariants"]).name("docs.v1.x.rawmongo.protocol.behavioral-invariants");
    Router.get("/translation-matrix", [ProtocolController, "translationMatrix"]).name("docs.v1.x.rawmongo.protocol.translation-matrix");
    Router.get("/streaming-contract", [ProtocolController, "streamingContract"]).name("docs.v1.x.rawmongo.protocol.streaming-contract");
    Router.get("/active-runtime", [ProtocolController, "activeRuntime"]).name("docs.v1.x.rawmongo.protocol.active-runtime");
    Router.get("/test-harnesses", [ProtocolController, "testHarnesses"]).name("docs.v1.x.rawmongo.protocol.test-harnesses");
    Router.get("/operational-diagnostics", [ProtocolController, "operationalDiagnostics"]).name("docs.v1.x.rawmongo.protocol.operational-diagnostics");
    Router.get("/stabilization-plan", [ProtocolController, "stabilizationPlan"]).name("docs.v1.x.rawmongo.protocol.stabilization-plan");
    Router.get("/non-goals", [ProtocolController, "nonGoals"]).name("docs.v1.x.rawmongo.protocol.non-goals");
    Router.get("/reference-compendium", [ProtocolController, "referenceCompendium"]).name("docs.v1.x.rawmongo.protocol.reference-compendium");
    Router.get("/appendix", [ProtocolController, "appendix"]).name("docs.v1.x.rawmongo.protocol.appendix");
    Router.get("/main-features", [ProtocolController, "mainFeatures"]).name("docs.v1.x.rawmongo.protocol.main-features");
});


Router.group({ prefix: "/docs/1.x/rawmongo/schema", as: "docs.v1.x" }, () => {
    Router.get("/", [SchemaController, "index"]).name("docs.v1.x.rawmongo.schema.index");
    Router.get("/core-philosophy", [SchemaController, "corePhilosophy"]).name("docs.v1.x.rawmongo.schema.core-philosophy");
    Router.get("/setup", [SchemaController, "setup"]).name("docs.v1.x.rawmongo.schema.setup");
    Router.get("/mental-model", [SchemaController, "mentalModel"]).name("docs.v1.x.rawmongo.schema.mental-model");
    Router.get("/exhaustive-api", [SchemaController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.schema.exhaustive-api");
    Router.get("/configuration", [SchemaController, "configuration"]).name("docs.v1.x.rawmongo.schema.configuration");
    Router.get("/recipes", [SchemaController, "recipes"]).name("docs.v1.x.rawmongo.schema.recipes");
    Router.get("/performance", [SchemaController, "performance"]).name("docs.v1.x.rawmongo.schema.performance");
    Router.get("/debugging", [SchemaController, "debugging"]).name("docs.v1.x.rawmongo.schema.debugging");
    Router.get("/security", [SchemaController, "security"]).name("docs.v1.x.rawmongo.schema.security");
    Router.get("/compatibility", [SchemaController, "compatibility"]).name("docs.v1.x.rawmongo.schema.compatibility");
    Router.get("/faq", [SchemaController, "faq"]).name("docs.v1.x.rawmongo.schema.faq");
    Router.get("/appendix", [SchemaController, "appendix"]).name("docs.v1.x.rawmongo.schema.appendix");
    Router.get("/operational-playbook", [SchemaController, "operationalPlaybook"]).name("docs.v1.x.rawmongo.schema.operational-playbook");
    Router.get("/source-walkthrough", [SchemaController, "sourceWalkthrough"]).name("docs.v1.x.rawmongo.schema.source-walkthrough");
    Router.get("/behavioral-invariants", [SchemaController, "behavioralInvariants"]).name("docs.v1.x.rawmongo.schema.behavioral-invariants");
    Router.get("/migration-workflow", [SchemaController, "migrationWorkflow"]).name("docs.v1.x.rawmongo.schema.migration-workflow");
    Router.get("/native-escape", [SchemaController, "nativeEscape"]).name("docs.v1.x.rawmongo.schema.native-escape");
    Router.get("/declaration-semantics", [SchemaController, "declarationSemantics"]).name("docs.v1.x.rawmongo.schema.declaration-semantics");
    Router.get("/known-limitations", [SchemaController, "knownLimitations"]).name("docs.v1.x.rawmongo.schema.known-limitations");
    Router.get("/know-limitations", [SchemaController, "knownLimitations"]).name("docs.v1.x.rawmongo.schema.know-limitations");
    Router.get("/quality-gate", [SchemaController, "qualityGate"]).name("docs.v1.x.rawmongo.schema.quality-gate");
    Router.get("/main-features", [SchemaController, "mainFeatures"]).name("docs.v1.x.rawmongo.schema.main-features");
});

Router.group({ prefix: "/docs/1.x/rawmongo/session", as: "docs.v1.x" }, () => {
    Router.get("/", [SessionController, "index"]).name("docs.v1.x.rawmongo.session.index");
    Router.get("/mental-model", [SessionController, "mentalModel"]).name("docs.v1.x.rawmongo.session.mental-model");
    Router.get("/api-reference", [SessionController, "apiReference"]).name("docs.v1.x.rawmongo.session.api-reference");
    Router.get("/configuration", [SessionController, "configuration"]).name("docs.v1.x.rawmongo.session.configuration");
    Router.get("/recipes", [SessionController, "recipes"]).name("docs.v1.x.rawmongo.session.recipes");
    Router.get("/performance", [SessionController, "performance"]).name("docs.v1.x.rawmongo.session.performance");
    Router.get("/debugging", [SessionController, "debugging"]).name("docs.v1.x.rawmongo.session.debugging");
    Router.get("/faq", [SessionController, "faq"]).name("docs.v1.x.rawmongo.session.faq");
    Router.get("/machinery", [SessionController, "machinery"]).name("docs.v1.x.rawmongo.session.machinery");
    Router.get("/validation", [SessionController, "validation"]).name("docs.v1.x.rawmongo.session.validation");
    Router.get("/integration", [SessionController, "integration"]).name("docs.v1.x.rawmongo.session.integration");
    Router.get("/cross-module", [SessionController, "crossModule"]).name("docs.v1.x.rawmongo.session.cross-module");
    Router.get("/production-adoption", [SessionController, "productionAdoption"]).name("docs.v1.x.rawmongo.session.production-adoption");
    Router.get("/source-walkthrough", [SessionController, "sourceWalkthrough"]).name("docs.v1.x.rawmongo.session.source-walkthrough");
    Router.get("/behavioral-mismatch", [SessionController, "behavioralMismatch"]).name("docs.v1.x.rawmongo.session.behavioral-mismatch");
    Router.get("/command-shape", [SessionController, "commandShape"]).name("docs.v1.x.rawmongo.session.command-shape");
    Router.get("/failure-semantics", [SessionController, "failureSemantics"]).name("docs.v1.x.rawmongo.session.failure-semantics");
    Router.get("/concurrency", [SessionController, "concurrency"]).name("docs.v1.x.rawmongo.session.concurrency");
    Router.get("/static-analysis", [SessionController, "staticAnalysis"]).name("docs.v1.x.rawmongo.session.static-analysis");
    Router.get("/operational-runbooks", [SessionController, "operationalRunbooks"]).name("docs.v1.x.rawmongo.session.operational-runbooks");
    Router.get("/canonical-production", [SessionController, "canonicalProduction"]).name("docs.v1.x.rawmongo.session.canonical-production");
    Router.get("/concurency", [SessionController, "concurrency"]).name("docs.v1.x.rawmongo.session.concurency");
    Router.get("/statis-analysis", [SessionController, "staticAnalysis"]).name("docs.v1.x.rawmongo.session.statis-analysis");
    Router.get('/core-philosophy', [SessionController, 'corePhilosophy']).name("docs.v1.x.rawmongo.session.core-philosophy");
    Router.get('/overview', [SessionController, 'overview']).name("docs.v1.x.rawmongo.session.overview");
    Router.get('/core-philosophy', [SessionController, 'corePhilosophy']).name("docs.v1.x.rawmongo.session.core-philosophy");
    Router.get('/mental-model', [SessionController, 'mentalModel']).name("docs.v1.x.rawmongo.session.mental-model");
    Router.get('/main-features', [SessionController, 'mainFeatures']).name("docs.v1.x.rawmongo.session.main-features");
});

Router.group({ prefix: "/docs/1.x/rawmongo/validator", as: "docs.v1.x" }, () => {
    Router.get("/", [ValidatorController, "index"]).name("docs.v1.x.rawmongo.validator.index");
    Router.get("/mental-model", [ValidatorController, "mentalModel"]).name("docs.v1.x.rawmongo.validator.mental-model");
    Router.get("/exhaustive-api", [ValidatorController, "exhaustiveApi"]).name("docs.v1.x.rawmongo.validator.exhaustive-api");
    Router.get("/configuration", [ValidatorController, "configuration"]).name("docs.v1.x.rawmongo.validator.configuration");
    Router.get("/recipes", [ValidatorController, "recipes"]).name("docs.v1.x.rawmongo.validator.recipes");
    Router.get("/performance", [ValidatorController, "performance"]).name("docs.v1.x.rawmongo.validator.performance");
    Router.get("/debugging", [ValidatorController, "debugging"]).name("docs.v1.x.rawmongo.validator.debugging");
    Router.get("/faq", [ValidatorController, "faq"]).name("docs.v1.x.rawmongo.validator.faq");
    Router.get("/source-walkthrough", [ValidatorController, "sourceWalkthrough"]).name("docs.v1.x.rawmongo.validator.source-walkthrough");
    Router.get("/testing", [ValidatorController, "testing"]).name("docs.v1.x.rawmongo.validator.testing");
    Router.get("/interoperability", [ValidatorController, "interoperability"]).name("docs.v1.x.rawmongo.validator.interoperability");
    Router.get("/sessions", [ValidatorController, "sessions"]).name("docs.v1.x.rawmongo.validator.sessions");
    Router.get("/consumer-contract", [ValidatorController, "consumerContract"]).name("docs.v1.x.rawmongo.validator.consumer-contract");
    Router.get("/cross-module", [ValidatorController, "crossModule"]).name("docs.v1.x.rawmongo.validator.cross-module");
    Router.get("/formal-semantics", [ValidatorController, "formalSemantics"]).name("docs.v1.x.rawmongo.validator.formal-semantics");
    Router.get("/migration-playbook", [ValidatorController, "migrationPlaybook"]).name("docs.v1.x.rawmongo.validator.migration-playbook");
    Router.get("/production-governance", [ValidatorController, "productionGovernance"]).name("docs.v1.x.rawmongo.validator.production-governance");
    Router.get("/incident-response", [ValidatorController, "incidentResponse"]).name("docs.v1.x.rawmongo.validator.incident-response");
    Router.get("/ci-conformance", [ValidatorController, "ciConformance"]).name("docs.v1.x.rawmongo.validator.ci-conformance");
    Router.get("/compatibility-evolution", [ValidatorController, "compatibilityEvolution"]).name("docs.v1.x.rawmongo.validator.compatibility-evolution");
    Router.get("/cheat-sheet", [ValidatorController, "cheatSheet"]).name("docs.v1.x.rawmongo.validator.cheat-sheet");
    Router.get("/main-features", [ValidatorController, "mainFeatures"]).name("docs.v1.x.rawmongo.validator.main-features");
});

Router.group({ prefix: "/docs/1.x/rawmongo/pool", as: "docs.v1.x" }, () => {
    Router.get("/", [PoolController, "index"]).name("docs.v1.x.rawmongo.pool.index");
    Router.get("/operating-model", [PoolController, "index"]).name("docs.v1.x.rawmongo.pool.operating-model");
    Router.get("/construction", [PoolController, "construction"]).name("docs.v1.x.rawmongo.pool.construction");
    Router.get("/connection-runtime", [PoolController, "connectionRuntime"]).name("docs.v1.x.rawmongo.pool.connection-runtime");
    Router.get("/integration-patterns", [PoolController, "integrationPatterns"]).name("docs.v1.x.rawmongo.pool.integration-patterns");
    Router.get("/troubleshooting", [PoolController, "troubleshooting"]).name("docs.v1.x.rawmongo.pool.troubleshooting");
    Router.get("/faq", [PoolController, "faq"]).name("docs.v1.x.rawmongo.pool.faq");
    Router.get("/source-walkthrough", [PoolController, "sourceWalkthrough"]).name("docs.v1.x.rawmongo.pool.source-walkthrough");
    Router.get("/behavioral-snapshot", [PoolController, "behavioralSnapshot"]).name("docs.v1.x.rawmongo.pool.behavioral-snapshot");
    Router.get("/routing", [PoolController, "routing"]).name("docs.v1.x.rawmongo.pool.routing");
    Router.get("/protocol", [PoolController, "protocol"]).name("docs.v1.x.rawmongo.pool.protocol");
    Router.get("/resource-ownership", [PoolController, "resourceOwnership"]).name("docs.v1.x.rawmongo.pool.resource-ownership");
    Router.get("/execution", [PoolController, "execution"]).name("docs.v1.x.rawmongo.pool.execution");
    Router.get("/verified-quirks", [PoolController, "verifiedQuirks"]).name("docs.v1.x.rawmongo.pool.verified-quirks");
    Router.get("/error-propagation", [PoolController, "errorPropagation"]).name("docs.v1.x.rawmongo.pool.error-propagation");
    Router.get("/production-patterns", [PoolController, "productionPatterns"]).name("docs.v1.x.rawmongo.pool.production-patterns");
    Router.get("/concurrency-model", [PoolController, "concurrencyModel"]).name("docs.v1.x.rawmongo.pool.concurrency-model");
    Router.get("/concurency-model", [PoolController, "concurrencyModel"]).name("docs.v1.x.rawmongo.pool.concurency-model");
    Router.get("/deployment-runbooks", [PoolController, "deploymentRunbooks"]).name("docs.v1.x.rawmongo.pool.deployment-runbooks");
    Router.get("/audit-map", [PoolController, "auditMap"]).name("docs.v1.x.rawmongo.pool.audit-map");
    Router.get("/compatibility-contracts", [PoolController, "compatibilityContracts"]).name("docs.v1.x.rawmongo.pool.compatibility-contracts");
    Router.get("/api-contract", [PoolController, "apiContract"]).name("docs.v1.x.rawmongo.pool.api-contract");
    Router.get("/main-features", [PoolController, "mainFeatures"]).name("docs.v1.x.rawmongo.pool.main-features");
    Router.get('/operating-model', [PoolController, 'operatingModel']).name('docs.v1.x.rawmongo.pool.operating-model');
});

// export default Router;



// import Counter from "#Live/Counter.js";


// import './docs/index.js';




// const DOCS_VERSION = '1.x';
// const DOCS_BASE_PATH = `/docs/${DOCS_VERSION}`;

// const DOCS_BUILD =
//   process.env.DOCS_SHELL_BUILD
//   || process.env.RAWNODE_BUILD_ID
//   || 'docs-development';

// function requestPath(req) {
//   return new URL(
//     String(req?.url || DOCS_BASE_PATH),
//     'http://rawnode.local',
//   ).pathname;
// }

// function canonicalUrl(pathname) {
//   const applicationUrl = String(process.env.APP_URL || '')
//     .trim()
//     .replace(/\/+$/, '');

//   return applicationUrl
//     ? `${applicationUrl}${pathname}`
//     : pathname;
// }

// Router.get('/docs/1.x/introduction', async (req, res) => {
//   const viewName = 'docs/introduction';
//   const currentPath = requestPath(req);

//   /*
//    * The docs layout exposes a "View Markdown" URL with ?format=md.
//    * res.markdown() returns the original Markdown rather than rendered HTML.
//    */
//   if (String(req.query?.format || '').toLowerCase() === 'md') {
//     return await res.markdown(viewName, {
//       docsVersion: DOCS_VERSION,
//     });
//   }

//   return await res.docs(
//     viewName,
//     {
//       appName: 'RawNode',

//       docsVersion: DOCS_VERSION,
//       docsBasePath: DOCS_BASE_PATH,
//       docsCurrentPath: currentPath,
//       docsCurrentDocKey: 'introduction',

//       docPath: 'introduction',
//       currentUrl: currentPath,
//       canonicalUrl: canonicalUrl(currentPath),

//       docsLayoutVersion: '1',
//       docsBuildId: DOCS_BUILD,
//       docsShellBuild: DOCS_BUILD,

//       nextUrl: '/docs/1.x/installation',
//       nextTitle: 'Installation',
//     },
//     {
//       layout: 'layouts.docs',

//       sdspa: true,
//       target: '#app',
//       layoutTarget: '#rn-docs-layout',

//       layoutVersion: '1',
//       layoutKey: 'rawnode.docs.vuexy.vertical',
//       buildId: DOCS_BUILD,

//       /*
//        * Markdown articles should normally be replaced cleanly.
//        * The Docs runtime then enhances the committed article.
//        */
//       morph: false,
//       preserveScroll: true,
//       titleStrategy: 'server',

//       focus: {
//         restore: true,
//         target: '#docs-article',
//         announce: true,
//       },

//       scroll: {
//         restore: true,
//         topOnNavigate: true,
//         anchor: true,
//       },
//     },
//   );
// })
//   .name('labo')
//   .meta({
//     sdspa: true,
//     sdspaTarget: '#app',
//     sdspaLayoutTarget: '#rn-docs-layout',
//     sdspaLayout: 'layouts.docs',
//     sdspaLayoutVersion: '1',
//     sdspaLayoutKey: 'rawnode.docs.vuexy.vertical',
//     sdspaBuild: DOCS_BUILD,
//   });



// Router.live('/counter', Counter);
Router.liveSpa('/counter', Counter, {
  layout: 'layouts.live.spa',
  target: '#app',
  layoutTarget: '#rn-layout',
  layoutVersion: '1',
  layoutKey: 'layouts.live.spa',
});


Router.get('/me', (req, res) => {
  return res.docs('labo')
})

import WorkshopCounter from "#Live/WorkshopCounter.js";
import WorkshopTodos from "#Live/WorkshopTodos.js";
import WorkshopContactForm from "#Live/WorkshopContactForm.js";
import WorkshopDashboard from "#Live/WorkshopDashboard.js";




const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';



/* -------------------------------------------------------------------------- */
/* Live workshop                                                            */
/* -------------------------------------------------------------------------- */



Router.live("/workshop", WorkshopDashboard, {
    name: "workshop.index",
    page: true,
    sdspa: true,
    title: "RawNode Live Workshop",
    room: "public.workshop.dashboard",
});
Router.live("/workshop/counter", WorkshopCounter, {
    name: "workshop.counter",
    page: true,
    sdspa: true,
    title: "Workshop Counter",
    props: { count: 0, step: 1 },
});
Router.live("/workshop/todos", WorkshopTodos, {
    name: "workshop.todos",
    page: true,
    sdspa: true,
    title: "Workshop Todos",
});
Router.live("/workshop/contact", WorkshopContactForm, {
    name: "workshop.contact",
    page: true,
    sdspa: true,
    title: "Workshop Contact",
});

import CounterVNext from '#Live/CounterVNext.js';

Router.live('/examples/live-vnext-counter', CounterVNext, {
  name: 'examples.live-vnext-counter',
  page: true,
  sdspa: true,

  room: 'public.examples.counter',
  props: { count: 0, step: 1 },
});


import './auth/index.js';


Router.get('/', [HomeController, 'index'])
  .name('home');

// Official documentation routes are registered after RawMongo-specific routes.


/* -------------------------------------------------------------------------- */
/* RawMongo root context                                                      */
/* -------------------------------------------------------------------------- */

// The canonical RawMongo landing page is registered by the official docs catalog.
// Root RawMongo guide pages. These Markdown files live directly under:
// resources/views/docs/rawmongo/*.md
Router.get(
  '/docs/1.x/rawmongo/main-features',
  [RawMongoController, 'mainFeatures'],
)
  .name('docs.rawmongo.mainFeatures');

Router.get(
  '/docs/1.x/rawmongo/quick-start',
  [RawMongoController, 'quickStart'],
)
  .name('docs.rawmongo.quickStart');

Router.get(
  '/docs/1.x/rawmongo/architecture',
  [RawMongoController, 'architecture'],
)
  .name('docs.rawmongo.architecture');

Router.get(
  '/docs/1.x/rawmongo/configuration',
  [RawMongoController, 'configuration'],
)
  .name('docs.rawmongo.configuration');



/* -------------------------------------------------------------------------- */
/* RawMongo generic primitive landing                                         */
/* -------------------------------------------------------------------------- */

// This route is only for actual primitive submodule landing pages, such as
// /rawmongo/model or /rawmongo/gridfs. Keep it after every static/root/deep
// RawMongo route.
Router.get(
  '/docs/1.x/rawmongo/:module',
  [RawMongoController, 'submodule'],
)
  .name('docs.rawmongo.submodule');


/* -------------------------------------------------------------------------- */
/* Official RawNode documentation SDSPA                                       */
/* -------------------------------------------------------------------------- */

registerOfficialDocsRoutes(Router);




Router.get('/favicon.ico', (req, res) =>
  res.status(204).send(),
);


Router.get('*', (req, res, next) => {
  const accept = String(req?.headers?.accept || '');

  if (!accept.includes('text/html')) {
    return next();
  }

  return res.status(404).render('errors.404', {
    title: 'Page Not Found',
    message: 'The requested documentation page could not be found.',
    docsVersion: '1.x',
    docsBase: '/docs/1.x',
    docsBasePath: '/docs/1.x',
    backUrl: '/docs/1.x',
    backLabel: 'Back to Documentation',
  });
});



export default Router;