# Usage

## Horizontal generation

Use a focused generator when adding one architectural primitive:

```bash
node raw make:frontend-controller Billing/Invoices
node raw make:frontend-model Billing/Invoice
node raw make:frontend-store Billing/Invoices
node raw make:frontend-component Billing/InvoiceCard
```

## Vertical feature generation

Use a feature slice when the concern should own its routes, controller, model, store, views, components and tests together:

```bash
node raw make:frontend-feature Billing/Invoices
```

## Component modes

```bash
# Lifecycle-owned class component
node raw make:frontend-component Counter

# Existing createComponent API
node raw make:frontend-create-component Counter

# Existing functional component API
node raw make:frontend-functional-component Counter

# Native Custom Element adapter
node raw make:frontend-web-component Counter

# Browser-owned realtime; no corresponding LiveComponent required
node raw make:frontend-realtime-component Presence --realtime=live
node raw make:frontend-realtime-component Presence --realtime=ws

# Distinct local companion for a server-authoritative LiveComponent
node raw make:frontend-companion KanbanBoard
```
