// app/Http/Controllers/Admin/InvoiceController.js

import InvoiceService from '#app/Services/Invoice/InvoiceService.js';

function clean(value) {
  return String(value ?? '').trim();
}

function queryValue(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const value = req.input(key, undefined);
    if (value !== undefined) return value;
  }
  return fallback;
}

function paramValue(req, key, fallback = undefined) {
  return req?.params?.[key] ?? req?.param?.(key) ?? fallback;
}

function bodyValue(req, key, fallback = undefined) {
  return req?.body?.[key] ?? fallback;
}

function userId(req) {
  const user = req?.user || req?.authUser || req?.auth?.user || null;
  const id = user?.get?.('_id') ?? user?._id ?? user?.id ?? user?.get?.('id');
  try {
    if (typeof id?.toHexString === 'function') return id.toHexString();
  } catch {}
  return clean(id);
}

function responseStatus(error, fallback = 500) {
  const status = Number(error?.statusCode ?? error?.status ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function publicInvoice(service, invoice) {
  return invoice ? service.row(invoice) : null;
}

export default class InvoiceController {
  constructor(service = null) {
    this.invoices = service || new InvoiceService();
  }

  async index(req, res) {
    return res.render('app-invoice-list', {
      user: req?.user || req?.authUser || null,
      invoiceUrl: '/admin/invoices/datatable',
    });
  }

  async datatable(req, res) {
    const warnings = [];

    try {
      try {
        const sync = await this.invoices.maybeSyncOrders(userId(req));
        if (sync?.failed) warnings.push({ area: 'order_sync', ...sync });
      } catch (error) {
        warnings.push({ area: 'order_sync', message: error?.message || String(error) });
      }

      const page = Math.max(1, Number(queryValue(req, 'page', 1)) || 1);
      const perPage = Math.max(10, Math.min(100, Number(queryValue(req, 'per_page', 10)) || 10));

      const [result, summary] = await Promise.all([
        this.invoices.list({
          page,
          per_page: perPage,
          search: queryValue(req, 'search', ''),
          status: queryValue(req, 'status', ''),
          payment_status: queryValue(req, 'payment_status', ''),
          from: queryValue(req, 'from', ''),
          to: queryValue(req, 'to', ''),
          sort: queryValue(req, 'sort', 'issue_date'),
          direction: queryValue(req, 'direction', 'desc'),
        }),
        this.invoices.summary(),
      ]);

      return res.json({
        ok: true,
        data: result.data,
        invoices: result.data,
        meta: result.meta,
        recordsTotal: result.meta.total,
        recordsFiltered: result.meta.filtered,
        summary,
        warnings,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_LIST_FAILED',
        message: error?.message || 'Could not load invoices.',
        warnings,
      });
    }
  }

  async show(req, res) {
    try {
      const id = paramValue(req, 'id');
      const invoice = await this.invoices.find(id);

      if (!invoice) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }

      return res.json({
        ok: true,
        invoice: publicInvoice(this.invoices, invoice),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_SHOW_FAILED',
        message: error?.message || 'Could not load invoice.',
      });
    }
  }

  async syncOrders(req, res) {
    try {
      const limit = Math.max(1, Math.min(5000, Number(bodyValue(req, 'limit', 1000)) || 1000));
      const result = await this.invoices.syncRecentOrders({
        limit,
        actorId: userId(req),
      });

      return res.json({
        ok: true,
        message: `Order invoice sync completed: ${result.created} created, ${result.updated} updated.`,
        result,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_SYNC_FAILED',
        message: error?.message || 'Could not synchronize order invoices.',
      });
    }
  }

  async duplicate(req, res) {
    try {
      const invoice = await this.invoices.duplicate(paramValue(req, 'id'), userId(req));

      if (!invoice) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }

      return res.status(201).json({
        ok: true,
        message: 'Invoice duplicated as a draft.',
        invoice: publicInvoice(this.invoices, invoice),
        redirect: `/app-invoice-edit?id=${encodeURIComponent(invoice.get('_id'))}`,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_DUPLICATE_FAILED',
        message: error?.message || 'Could not duplicate invoice.',
      });
    }
  }

  async updateStatus(req, res) {
    try {
      const invoice = await this.invoices.setStatus(
        paramValue(req, 'id'),
        bodyValue(req, 'status', ''),
        userId(req),
      );

      if (!invoice) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }

      return res.json({
        ok: true,
        message: 'Invoice status updated.',
        invoice: publicInvoice(this.invoices, invoice),
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_STATUS_FAILED',
        message: error?.message || 'Could not update invoice status.',
      });
    }
  }

  async destroy(req, res) {
    try {
      const invoice = await this.invoices.archive(paramValue(req, 'id'), userId(req));

      if (!invoice) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }

      return res.json({
        ok: true,
        archived: true,
        message: 'Invoice archived successfully.',
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_ARCHIVE_FAILED',
        message: error?.message || 'Could not archive invoice.',
      });
    }
  }
}

export { InvoiceController };