---
id: "rawmongo-reference"
title: "Generated Reference"
description: "Reference the source-derived RawMongo contracts for Generated Reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "reference"
group: "reference"
pageType: "reference"
layer: "reference"
stability: "generated"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Generated Reference

The reference book records source-derived RawMongo and RawBSON contracts: public entrypoints, runtime exports, configuration, environment variables, service bindings, application helpers, commands, events, metrics, traces, errors, delivery states, topology capabilities, compatibility, and deprecations.

Use the Handbook, Cookbook, and Production books for behavioral decisions. Use this book to verify names, import paths, signatures, defaults, and drift against the recorded source revisions.

## Requirements and topology

A reference entry proves that a symbol or contract exists in the indexed source. It does not prove that the API is appropriate for a particular topology, profile, ownership boundary, or workload. Follow the owning guide’s capability, cleanup, failure, and production requirements before copying a signature into application code.

## Current indexed surfaces

The release manifest includes runtime-enumerated exports for the current RawMongo public entrypoints and the RawBSON subpaths used by RawMongo. It also includes source-derived command, environment, error, event, metric, source, route, search, sitemap, and coverage projections.

Reference generation should be rerun whenever any of these change:

- root or subpath exports;
- constructors, methods, options, result shapes, or aliases;
- service-provider bindings and application helpers;
- compatibility profiles and defaults;
- console command descriptors;
- environment-variable reads;
- event, metric, trace, health, and flight-record contracts;
- errors, codes, labels, and delivery states;
- Data Studio definitions and command families.

## Drift policy

Generated reference is release evidence, not a substitute for source control. CI should compare the current source projection with the committed reference manifest and fail on unexplained additions, removals, or signature changes. Compatibility aliases and deprecated paths should remain labeled; they should not silently become the preferred import in new examples.

## Start here

- [Public Import Map](/docs/1.x/rawmongo/reference/imports)
- [API by Class and Function](/docs/1.x/rawmongo/reference/api-by-class-and-function)
- [Configuration Reference](/docs/1.x/rawmongo/reference/configuration-reference)
- [CLI Command Reference](/docs/1.x/rawmongo/reference/cli-command-reference)
- [Error Code Reference](/docs/1.x/rawmongo/reference/error-code-reference)
- [Delivery State Reference](/docs/1.x/rawmongo/reference/delivery-state-reference)
- [Compatibility and Deprecation Reference](/docs/1.x/rawmongo/reference/compatibility-and-deprecation-reference)
