# Institutional Runtime Acceptance Matrix

| Area | Required proof | Blocking |
|---|---|---:|
| Configuration | RawMongo drivers, required RawNode services, unique secrets | Yes |
| Service bindings | Database, Hash, Session, Auth, and Access capabilities | Yes |
| Migrations | Critical identity and workflow collections exist | Yes |
| Identity | Real owner and active organization membership | Yes |
| Authentication | Live sign-in, cookie rotation, authenticated workspace | Production |
| Authorization | Anonymous denial and server-side workspace grant | Production |
| Workflow | Durable publication instance and exact revision | Yes |
| Projection | Canonical payload hash matches | Yes |
| Restart | Owner and workflow snapshot unchanged after full restart | Production |
| Recovery | Integrity-verified isolated restore | Production |
| Audit | Workflow and institutional chains verify | Production |
| Privacy | No secrets or internal review data in reports/projections | Yes |

A blocked required check is a failed acceptance gate. Optional checks may be
blocked only in local development.
