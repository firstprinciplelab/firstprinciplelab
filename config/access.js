"use strict";
// config/access.js

const TRUE = new Set(["1", "true", "yes", "y", "on", "enabled"]);
const FALSE = new Set(["0", "false", "no", "n", "off", "disabled"]);

function bool(name, fallback = false) {
    const value = process.env[name];
    if (value == null || value === "") return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (TRUE.has(normalized)) return true;
    if (FALSE.has(normalized)) return false;
    return fallback;
}

function int(name, fallback) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function csv(name, fallback = []) {
    const value = process.env[name];
    if (value == null || value === "") return fallback;
    return String(value)
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
}

export default {
    defaults: {
        guard: process.env.ACCESS_GUARD || process.env.AUTH_GUARD || "web",
        modelType: process.env.ACCESS_MODEL_TYPE || "User",
        effect: process.env.ACCESS_DEFAULT_EFFECT || "deny",
    },

    collections: {
        roles: process.env.ACCESS_ROLES_COLLECTION || "roles",
        permissions: process.env.ACCESS_PERMISSIONS_COLLECTION || "permissions",
        rolePermissions: process.env.ACCESS_ROLE_PERMISSIONS_COLLECTION || "role_permissions",
        modelRoles: process.env.ACCESS_MODEL_ROLES_COLLECTION || "model_roles",
        modelPermissions: process.env.ACCESS_MODEL_PERMISSIONS_COLLECTION || "model_permissions",
        audit: process.env.ACCESS_AUDIT_COLLECTION || "access_audit",
    },

    guards: csv("ACCESS_GUARDS", ["web", "api", "jwt", "ws", "cli"]),

    tenancy: {
        enabled: bool("ACCESS_TENANCY", false),
        tenantKey: process.env.ACCESS_TENANT_KEY || "tenant_id",
        teamKey: process.env.ACCESS_TEAM_KEY || "team_id",
        globalTenant: null,
        globalTeam: null,
        allowGlobalFallback: process.env.ACCESS_ALLOW_GLOBAL_FALLBACK !== "false",
    },

    superAdmin: {
        enabled: process.env.ACCESS_SUPER_ADMIN !== "false",
        role: process.env.ACCESS_SUPER_ADMIN_ROLE || "super-admin",
        permission: process.env.ACCESS_SUPER_ADMIN_PERMISSION || "system.**",
        audit: process.env.ACCESS_SUPER_ADMIN_AUDIT !== "false",
    },

    wildcard: {
        enabled: process.env.ACCESS_WILDCARDS !== "false",
        delimiter: ".",
        allowGlobstar: true,
        allowBraces: true,
    },

    aliases: {
        abilities: {},
        permissions: {},
    },

    hierarchy: {
        // Mama Africa VIP role inheritance:
        // super-admin > admin > staff > customer
        //
        // admin automatically inherits staff capabilities,
        // so admins can also use employee/POS routes.
        "super-admin": ["admin"],
        admin: ["staff"],
        staff: [],
        customer: [],
    },

    cache: {
        enabled: process.env.ACCESS_CACHE !== "false",
        store: process.env.ACCESS_CACHE_STORE || "auth",
        ttl: process.env.ACCESS_CACHE_TTL || "5m",
        prefix: process.env.ACCESS_CACHE_PREFIX || "rawnode:access:",
        versionPrefix: process.env.ACCESS_CACHE_VERSION_PREFIX || "rawnode:access:v:",
        invalidateEvents: process.env.ACCESS_CACHE_EVENTS !== "false",
        warmOnBoot: bool("ACCESS_CACHE_WARM_ON_BOOT", false),
    },

    policies: {
        autoDiscover: bool("ACCESS_POLICY_DISCOVERY", false),
        paths: ["app/Policies"],
        objectResultCache: false,
        slowMs: int("ACCESS_POLICY_SLOW_MS", 25),
    },

    middleware: {
        redirectTo: process.env.ACCESS_REDIRECT_TO || "/auth-login-cover",
        forbiddenRedirectTo: process.env.ACCESS_FORBIDDEN_REDIRECT_TO || "/forbidden",
        json: bool("ACCESS_MIDDLEWARE_JSON", false),
        exposeReasonInProduction: false,
    },

    audit: {
        enabled: process.env.ACCESS_AUDIT !== "false",
        store: process.env.ACCESS_AUDIT_STORE || "events", // events | mongo | both | none
        redact: process.env.ACCESS_AUDIT_REDACT !== "false",
    },

    metrics: {
        enabled: process.env.ACCESS_METRICS !== "false",
        prefix: process.env.ACCESS_METRICS_PREFIX || "rawnode_access",
        historyLimit: int("ACCESS_METRICS_HISTORY", 512),
        slowMs: int("ACCESS_SLOW_MS", 20),
    },

    defaultsSeed: {
        roles: [
            {
                name: "super-admin",
                guard: "web",
                system: true,
                description: "Unrestricted system administrator.",
            },
            {
                name: "admin",
                guard: "web",
                system: false,
                description: "Mama Africa VIP administrator.",
            },
            {
                name: "staff",
                guard: "web",
                system: false,
                description: "Mama Africa VIP employee / cashier / server.",
            },
            {
                name: "customer",
                guard: "web",
                system: false,
                description: "Customer account with no internal dashboard access.",
            },
        ],

        permissions: [
            {
  name: 'invoice.view',
  guard: 'web',
  group: 'invoice',
  description: 'View invoice lists and invoice details.',
},
{
  name: 'invoice.create',
  guard: 'web',
  group: 'invoice',
  description: 'Create and duplicate invoices.',
},
{
  name: 'invoice.update',
  guard: 'web',
  group: 'invoice',
  description: 'Update invoice details and status.',
},
{
  name: 'invoice.archive',
  guard: 'web',
  group: 'invoice',
  description: 'Archive invoices while retaining audit history.',
},
{
  name: 'invoice.sync',
  guard: 'web',
  group: 'invoice',
  description: 'Synchronize POS orders into invoices.',
},
          { name: 'mail.view', guard: 'web', group: 'mail', description: 'Open the internal mail center and view the user mailbox.' },
{ name: 'mail.send', guard: 'web', group: 'mail', description: 'Compose, reply, send, and schedule email.' },
{ name: 'mail.draft', guard: 'web', group: 'mail', description: 'Create and update mail drafts.' },
{ name: 'mail.label', guard: 'web', group: 'mail', description: 'Create and manage personal mailbox labels.' },
{ name: 'mail.attachment', guard: 'web', group: 'mail', description: 'Upload and download authorized mail attachments.' },
{ name: 'mail.admin', guard: 'web', group: 'mail', description: 'View provider health, delivery diagnostics, and administrative mail operations.' },
            
            {
                name: "kanban.view",
                guard: "web",
                group: "kanban",
                description: "Open the Kanban application and authorized boards/tasks.",
            },
            {
                name: "kanban.board.create",
                guard: "web",
                group: "kanban",
                description: "Create personal or operational boards.",
            },
            {
                name: "kanban.board.manage",
                guard: "web",
                group: "kanban",
                description: "Manage owned or delegated board settings.",
            },
            { name: "kanban.board.archive", guard: "web", group: "kanban", description: "Archive authorized boards." },
            {
                name: "kanban.board.invite",
                guard: "web",
                group: "kanban",
                description: "Invite and manage authorized board members.",
            },
            {
                name: "kanban.column.manage",
                guard: "web",
                group: "kanban",
                description: "Create, rename, reorder and archive workflow columns.",
            },
            { name: "kanban.label.manage", guard: "web", group: "kanban", description: "Manage board task labels." },
            {
                name: "kanban.task.create",
                guard: "web",
                group: "kanban",
                description: "Create tasks on authorized boards.",
            },
            {
                name: "kanban.task.update",
                guard: "web",
                group: "kanban",
                description: "Update tasks allowed by task and board ACL rules.",
            },
            {
                name: "kanban.task.archive",
                guard: "web",
                group: "kanban",
                description: "Archive tasks allowed by task and board ACL rules.",
            },
            {
                name: "kanban.task.assign",
                guard: "web",
                group: "kanban",
                description: "Assign or invite users to authorized tasks.",
            },
            { name: "kanban.comment", guard: "web", group: "kanban", description: "Comment on visible tasks." },
            {
                name: "kanban.attachment.upload",
                guard: "web",
                group: "kanban",
                description: "Upload files to editable tasks.",
            },
            {
                name: "kanban.notification.view",
                guard: "web",
                group: "kanban",
                description: "View personal Kanban notifications.",
            },
            {
                name: "pos.sell",
                guard: "web",
                group: "pos",
                description: "Create sales/orders from the POS.",
            },
            {
                name: "sales.products",
                guard: "web",
                group: "pos",
                description: "Load products for employee selling screen.",
            },
            {
                name: "orders.create",
                guard: "web",
                group: "orders",
                description: "Create customer orders.",
            },
            {
                name: "orders.view",
                guard: "web",
                group: "orders",
                description: "View orders, order details, and receipts.",
            },
            {
                name: "orders.void",
                guard: "web",
                group: "orders",
                description: "Void/cancel orders and restore stock.",
            },
            {
                name: "products.view",
                guard: "web",
                group: "products",
                description: "View products.",
            },
            {
                name: "products.manage",
                guard: "web",
                group: "products",
                description: "Create, edit, delete, upload media, and update product stock.",
            },
            {
                name: "categories.manage",
                guard: "web",
                group: "categories",
                description: "Create, edit, disable, delete, and upload category media.",
            },
            {
                name: "users.manage",
                guard: "web",
                group: "users",
                description: "Create, edit, verify, disable, and delete users.",
            },
            {
                name: "dashboard.basic",
                guard: "web",
                group: "dashboards",
                description: "View the basic business dashboard.",
            },
            {
                name: "dashboard.analytics",
                guard: "web",
                group: "dashboards",
                description: "View analytics, CRM, and logistics dashboards.",
            },
            {
                name: "faq.view",
                guard: "web",
                group: "faq",
                description: "View employee FAQ/help pages.",
            },
            {
                name: "faq.manage",
                guard: "web",
                group: "faq",
                description: "Create, update, and delete FAQ entries.",
            },
            {
                name: "settings.manage",
                guard: "web",
                group: "system",
                description: "Manage application settings and system configuration.",
            },

            // Calendar

            {
                name: "calendar.view",
                guard: "web",
                group: "calendar",
                description: "View calendars and authorized events.",
            },
            {
                name: "calendar.create",
                guard: "web",
                group: "calendar",
                description: "Create personal, team, shared, or public calendars.",
            },
            {
                name: "calendar.manage",
                guard: "web",
                group: "calendar",
                description: "Manage owned or delegated calendars and members.",
            },
            {
                name: "calendar.event.create",
                guard: "web",
                group: "calendar",
                description: "Create events on authorized calendars.",
            },
            {
                name: "calendar.event.update",
                guard: "web",
                group: "calendar",
                description: "Update authorized calendar events.",
            },
            {
                name: "calendar.event.delete",
                guard: "web",
                group: "calendar",
                description: "Cancel/delete authorized calendar events.",
            },
            {
                name: "calendar.invite",
                guard: "web",
                group: "calendar",
                description: "Invite users to calendars and events.",
            },
            {
                name: "calendar.reminder.dispatch",
                guard: "web",
                group: "calendar",
                description: "Dispatch pending calendar reminders.",
            },
            { role: "admin", permission: "calendar.**", effect: "allow", guard: "web" },

            { role: "staff", permission: "calendar.view", effect: "allow", guard: "web" },
            { role: "staff", permission: "calendar.create", effect: "allow", guard: "web" },
            { role: "staff", permission: "calendar.event.create", effect: "allow", guard: "web" },
            { role: "staff", permission: "calendar.event.update", effect: "allow", guard: "web" },
            { role: "staff", permission: "calendar.invite", effect: "allow", guard: "web" },
        ],

        rolePermissions: [
            {
  role: 'admin',
  permission: 'invoice.**',
  effect: 'allow',
  guard: 'web',
},
{
  role: 'staff',
  permission: 'invoice.view',
  effect: 'allow',
  guard: 'web',
},
            { role: 'admin', permission: 'mail.**', effect: 'allow', guard: 'web' },

{ role: 'staff', permission: 'mail.view', effect: 'allow', guard: 'web' },
{ role: 'staff', permission: 'mail.send', effect: 'allow', guard: 'web' },
{ role: 'staff', permission: 'mail.draft', effect: 'allow', guard: 'web' },
{ role: 'staff', permission: 'mail.label', effect: 'allow', guard: 'web' },
{ role: 'staff', permission: 'mail.attachment', effect: 'allow', guard: 'web' },
            { role: "admin", permission: "kanban.**", effect: "allow", guard: "web" },

            { role: "staff", permission: "kanban.view", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.board.create", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.task.create", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.task.update", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.task.archive", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.task.assign", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.comment", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.attachment.upload", effect: "allow", guard: "web" },
            { role: "staff", permission: "kanban.notification.view", effect: "allow", guard: "web" },
            // Super admin can do everything.
            { role: "super-admin", permission: "system.**", effect: "allow", guard: "web" },

            // Admin can manage the business app.
            { role: "admin", permission: "pos.sell", effect: "allow", guard: "web" },
            { role: "admin", permission: "sales.products", effect: "allow", guard: "web" },
            { role: "admin", permission: "orders.**", effect: "allow", guard: "web" },
            { role: "admin", permission: "products.**", effect: "allow", guard: "web" },
            { role: "admin", permission: "categories.**", effect: "allow", guard: "web" },
            { role: "admin", permission: "users.**", effect: "allow", guard: "web" },
            { role: "admin", permission: "dashboard.**", effect: "allow", guard: "web" },
            { role: "admin", permission: "faq.**", effect: "allow", guard: "web" },

            // Staff can sell and view only what they need for operations.
            { role: "staff", permission: "pos.sell", effect: "allow", guard: "web" },
            { role: "staff", permission: "sales.products", effect: "allow", guard: "web" },
            { role: "staff", permission: "orders.create", effect: "allow", guard: "web" },
            { role: "staff", permission: "orders.view", effect: "allow", guard: "web" },
            { role: "staff", permission: "products.view", effect: "allow", guard: "web" },
            { role: "staff", permission: "faq.view", effect: "allow", guard: "web" },

            // Customers intentionally receive no internal app/admin/POS permissions.
        ],
    },
};
