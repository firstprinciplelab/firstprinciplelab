# Studio Engagement Workflow v1

## Definition

- ID: `studio-engagement`
- Version: `1.0.0`
- Subject: `studio-engagement`
- Initial state: `INQUIRY_RECEIVED`

## Primary path

```text
INQUIRY_RECEIVED
→ QUALIFICATION
→ DISCOVERY
→ REQUIREMENTS
→ ARCHITECTURE
→ RISK_REVIEW
→ PROPOSAL
→ AGREEMENT
→ ENGINEERING
→ QUALITY_VALIDATION
→ CLIENT_REVIEW
→ PRODUCTION_APPROVAL
→ DELIVERY
→ SUPPORT
→ RETROSPECTIVE
→ SANITIZATION_REVIEW
→ RESEARCH_INPUT | CLOSED
```

## Alternate outcomes

```text
REJECTED
DEFERRED
REVISION_REQUIRED
CANCELLED
```

## Invariants

1. A client organization is distinct from First Principle Lab.
2. Internal and client projections are separate.
3. Client approval is performed by an actor from the engagement’s client organization.
4. Evidence requirements are checked before transitions.
5. Every mutation carries expected version and idempotency authority through the shared workflow
   engine.
6. Research input is optional and requires a sanitization decision.
7. Client-private information never becomes a public or Research projection automatically.
