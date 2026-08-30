# ADR-015 — Studio Engagement Workflow and Client Portal

## Status

Accepted for implementation as First Principle Lab v0.12.0.

## Context

First Principle Lab now has durable institutional identity, invitations, multi-factor step-up,
reviewer assignment, explicit workflows, notifications, audit, and recovery controls. Studio
engagements must reuse those authorities rather than introduce a separate client identity system,
workflow engine, or notification stack.

The Studio has two audiences:

1. internal institutional actors who need complete operational context; and
2. client actors who may see only an explicitly approved projection of their own organization’s
   engagement.

A client must never become an unwilling research subject. Research inputs may be created only
after delivery, retrospective, confidentiality review, sanitization, and an explicit institutional
decision.

## Decision

Implement an application-level Studio bounded context with:

- one versioned engagement state machine;
- one durable engagement repository;
- one internal operational projection;
- one strict client projection;
- organization-bound access;
- server-authoritative client actions;
- explicit sanitization and research-input transitions;
- normal HTTP correctness with optional later realtime enhancement.

The private Studio workspace and Client Portal are two projections of the same engagement
authority.

## Consequences

- No duplicate client database or authentication system.
- No client-visible internal risk, reviewer comments, governance exceptions, or research
  deliberation.
- No open client registration.
- No automatic research reuse.
- Client approvals remain revision- and organization-bound.
- Studio records may later feed sanitized Research records without exposing client identity.
