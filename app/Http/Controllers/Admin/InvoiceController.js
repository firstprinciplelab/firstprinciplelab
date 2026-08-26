// app/Http/Controllers/Admin/InvoiceController.js

import InvoiceService from '#app/Services/Invoice/InvoiceService.js';
import InvoicePreviewService from '#app/Services/Invoice/InvoicePreviewService.js';
import InvoiceEditService from '#app/Services/Invoice/InvoiceEditService.js';
import InvoiceCreateService from '#app/Services/Invoice/InvoiceCreateService.js';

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

function currentUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

function userId(req) {
  const user = currentUser(req);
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

function appOf(req) {
  return req?.app || req?.raw?.app || req?.application || null;
}

function resolveAppService(req, key) {
  const app = appOf(req);
  try {
    return app?.resolve?.(key) || app?.container?.resolve?.(key) || null;
  } catch {
    return null;
  }
}

function resolveMail(req) {
  return (
    resolveAppService(req, 'mail.manager') ||
    resolveAppService(req, 'mail') ||
    resolveAppService(req, 'mailer') ||
    resolveAppService(req, 'mail.center')?.mail ||
    null
  );
}

function setHeader(res, name, value) {
  if (typeof res?.header === 'function') res.header(name, value);
  else if (typeof res?.setHeader === 'function') res.setHeader(name, value);
  else if (res?.raw?.setHeader) res.raw.setHeader(name, value);
}

function sendBinary(res, buffer, { contentType, disposition, cacheControl = 'private, no-store' } = {}) {
  setHeader(res, 'Content-Type', contentType || 'application/octet-stream');
  setHeader(res, 'Content-Length', String(buffer.length));
  setHeader(res, 'Cache-Control', cacheControl);
  if (disposition) setHeader(res, 'Content-Disposition', disposition);

  if (typeof res?.status === 'function') res.status(200);
  if (typeof res?.send === 'function') return res.send(buffer);
  const raw = res?.raw || res;
  raw.statusCode = 200;
  return raw.end(buffer);
}

export default class InvoiceController {
  constructor(service = null, previewService = null, editService = null, createService = null) {
    this.invoices = service || new InvoiceService();
    this.previewInvoices = previewService || new InvoicePreviewService({ invoices: this.invoices });
    this.editInvoices = editService || new InvoiceEditService({
      invoices: this.invoices,
      preview: this.previewInvoices,
    });
    this.createInvoices = createService || new InvoiceCreateService({
      invoices: this.invoices,
      preview: this.previewInvoices,
      editor: this.editInvoices,
    });
  }

  async index(req, res) {
    return res.render('app-invoice-list', {
      user: currentUser(req),
      invoiceUrl: '/admin/invoices/datatable',
    });
  }

  async addPage(req, res) {
    return res.render('app-invoice-add', {
      user: currentUser(req),
    });
  }

  async createBootstrap(req, res) {
    try {
      const detail = await this.createInvoices.bootstrap({
        actor: currentUser(req),
      });

      return res.json({
        ok: true,
        ...detail,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_CREATE_BOOTSTRAP_FAILED',
        message: error?.message || 'Could not initialize the invoice creator.',
        details: error?.details || null,
      });
    }
  }

  async store(req, res) {
    try {
      const created = await this.createInvoices.create(
        req.body || {},
        {
          actor: currentUser(req),
          req,
        },
      );

      let invoice = created.invoice;
      let delivery = null;
      let provider = null;

      if (created.action === 'send') {
        try {
          const sendResult = await this.previewInvoices.sendInvoice(
            invoice.get?.('_id') || invoice._id,
            {
              to: req.body?.send_to || req.body?.client_email,
              subject: req.body?.email_subject,
              message: req.body?.email_message,
              idempotency_key: `${req.body?.client_request_id || invoice.get?.('client_request_id') || 'invoice'}:send`,
            },
            {
              actor: currentUser(req),
              req,
              mail: resolveMail(req),
            },
          );

          invoice = sendResult?.invoice || invoice;
          delivery = sendResult?.delivery?.toJSON?.() || sendResult?.delivery || null;
          provider = sendResult?.provider_result
            ? {
                id: sendResult.provider_result.id,
                provider: sendResult.provider_result.provider,
                status: sendResult.provider_result.status,
                statusCode: sendResult.provider_result.statusCode,
                accepted: sendResult.provider_result.accepted || [],
                rejected: sendResult.provider_result.rejected || [],
              }
            : null;
        } catch (sendError) {
          const invoiceId = clean(invoice?.get?.('_id') || invoice?._id || '');
          return res.status(responseStatus(sendError, 502)).json({
            ok: false,
            invoice_created: true,
            code: sendError?.code || 'INVOICE_CREATED_SEND_FAILED',
            message: 'The invoice was created, but the email could not be sent.',
            send_error: sendError?.message || 'Could not send invoice email.',
            invoice: this.invoices.row(invoice),
            redirect: `/app-invoice-preview?id=${encodeURIComponent(invoiceId)}`,
          });
        }
      }

      const row = this.invoices.row(invoice);
      const redirect = created.action === 'draft'
        ? `/app-invoice-edit?id=${encodeURIComponent(row.id)}`
        : `/app-invoice-preview?id=${encodeURIComponent(row.id)}`;

      return res.status(created.duplicate ? 200 : 201).json({
        ok: true,
        duplicate: created.duplicate,
        sent: created.action === 'send',
        action: created.action,
        message: created.duplicate
          ? 'This invoice request was already processed.'
          : (created.action === 'send'
              ? 'Invoice created and sent successfully.'
              : created.action === 'issue'
                ? 'Invoice created successfully.'
                : 'Invoice draft saved successfully.'),
        invoice: row,
        delivery,
        provider,
        redirect,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_CREATE_FAILED',
        message: error?.message || 'Could not create invoice.',
        details: error?.details || null,
      });
    }
  }

  async previewPage(req, res) {
    return res.render('app-invoice-preview', {
      user: currentUser(req),
      invoiceId: queryValue(req, 'id', ''),
    });
  }

  async editPage(req, res) {
    return res.render('app-invoice-edit', {
      user: currentUser(req),
      invoiceId: queryValue(req, 'id', paramValue(req, 'id', '')),
    });
  }

  async edit(req, res) {
    try {
      const detail = await this.editInvoices.details(paramValue(req, 'id'));
      if (!detail) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }
      return res.json({ ok: true, ...detail });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_EDIT_LOAD_FAILED',
        message: error?.message || 'Could not load invoice editor.',
        details: error?.details || null,
      });
    }
  }

  async latestEdit(req, res) {
    try {
      const invoice = await this.editInvoices.latest();
      if (!invoice) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'No invoices are available yet.',
        });
      }
      const detail = await this.editInvoices.details(invoice);
      return res.json({ ok: true, ...detail });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_EDIT_LOAD_FAILED',
        message: error?.message || 'Could not load the latest invoice.',
        details: error?.details || null,
      });
    }
  }

  async update(req, res) {
    try {
      const detail = await this.editInvoices.update(
        paramValue(req, 'id'),
        req.body || {},
        { actor: currentUser(req), req },
      );

      if (!detail) {
        return res.status(404).json({
          ok: false,
          code: 'INVOICE_NOT_FOUND',
          message: 'Invoice not found.',
        });
      }

      return res.json({
        ok: true,
        message: 'Invoice updated successfully.',
        ...detail,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_UPDATE_FAILED',
        message: error?.message || 'Could not update invoice.',
        details: error?.details || null,
      });
    }
  }

  async products(req, res) {
    try {
      const data = await this.editInvoices.productCatalog({
        q: queryValue(req, 'q', ''),
        limit: queryValue(req, 'limit', undefined),
      });
      return res.json({ ok: true, data, products: data });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_PRODUCTS_FAILED',
        message: error?.message || 'Could not load invoice products.',
      });
    }
  }

  async customers(req, res) {
    try {
      const data = await this.editInvoices.customerCatalog({
        q: queryValue(req, 'q', ''),
        limit: queryValue(req, 'limit', undefined),
      });
      return res.json({ ok: true, data, customers: data });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_CUSTOMERS_FAILED',
        message: error?.message || 'Could not load invoice customers.',
      });
    }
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

  async preview(req, res) {
    try {
      const detail = await this.previewInvoices.details(paramValue(req, 'id'));
      if (!detail) {
        return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      }
      return res.json({ ok: true, ...detail });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_PREVIEW_FAILED',
        message: error?.message || 'Could not load invoice preview.',
      });
    }
  }

  async latestPreview(req, res) {
    try {
      const invoice = await this.previewInvoices.latest();
      if (!invoice) {
        return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'No invoices are available yet.' });
      }
      const detail = await this.previewInvoices.details(invoice);
      return res.json({ ok: true, ...detail });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_PREVIEW_FAILED',
        message: error?.message || 'Could not load the latest invoice.',
      });
    }
  }

  async recordPayment(req, res) {
    try {
      const result = await this.previewInvoices.recordPayment(
        paramValue(req, 'id'),
        req.body || {},
        { actor: currentUser(req), req },
      );

      if (!result) {
        return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      }

      const detail = await this.previewInvoices.details(result.invoice);
      return res.status(result.duplicate ? 200 : 201).json({
        ok: true,
        duplicate: result.duplicate,
        message: result.duplicate ? 'This payment was already recorded.' : 'Payment recorded successfully.',
        payment: result.payment?.toJSON?.() || result.payment,
        ...detail,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_PAYMENT_FAILED',
        message: error?.message || 'Could not record payment.',
        details: error?.details || null,
      });
    }
  }

  async sendInvoice(req, res) {
    try {
      const result = await this.previewInvoices.sendInvoice(
        paramValue(req, 'id'),
        req.body || {},
        { actor: currentUser(req), req, mail: resolveMail(req) },
      );

      if (!result) {
        return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      }

      const detail = await this.previewInvoices.details(result.invoice);
      return res.json({
        ok: true,
        duplicate: result.duplicate,
        message: result.duplicate ? 'This invoice email was already sent.' : 'Invoice sent successfully.',
        delivery: result.delivery?.toJSON?.() || result.delivery,
        provider: result.provider_result ? {
          id: result.provider_result.id,
          provider: result.provider_result.provider,
          status: result.provider_result.status,
          statusCode: result.provider_result.statusCode,
          accepted: result.provider_result.accepted || [],
          rejected: result.provider_result.rejected || [],
        } : null,
        ...detail,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_SEND_FAILED',
        message: error?.message || 'Could not send invoice.',
      });
    }
  }

  async print(req, res) {
    try {
      const detail = await this.previewInvoices.details(paramValue(req, 'id'));
      if (!detail) return res.status(404).send('Invoice not found.');
      await this.previewInvoices.recordAccess(paramValue(req, 'id'), 'printed', { actor: currentUser(req), req });
      setHeader(res, 'Content-Type', 'text/html; charset=utf-8');
      setHeader(res, 'Cache-Control', 'private, no-store');
      return res.status(200).send(this.previewInvoices.printableHtml(detail));
    } catch (error) {
      return res.status(responseStatus(error)).send(error?.message || 'Could not render invoice.');
    }
  }

  async download(req, res) {
    try {
      const result = await this.previewInvoices.pdfFor(paramValue(req, 'id'));
      if (!result) return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      await this.previewInvoices.recordAccess(paramValue(req, 'id'), 'downloaded', { actor: currentUser(req), req });
      const filename = `${clean(result.detail.invoice.invoice_number || 'invoice').replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;
      return sendBinary(res, result.buffer, {
        contentType: 'application/pdf',
        disposition: `attachment; filename="${filename}"`,
      });
    } catch (error) {
      return res.status(responseStatus(error)).json({
        ok: false,
        code: error?.code || 'INVOICE_DOWNLOAD_FAILED',
        message: error?.message || 'Could not download invoice.',
      });
    }
  }

  async payments(req, res) {
    try {
      const detail = await this.previewInvoices.details(paramValue(req, 'id'));
      if (!detail) return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      return res.json({ ok: true, data: detail.payments, payments: detail.payments });
    } catch (error) {
      return res.status(responseStatus(error)).json({ ok: false, code: 'INVOICE_PAYMENTS_FAILED', message: error?.message || 'Could not load payments.' });
    }
  }

  async activity(req, res) {
    try {
      const detail = await this.previewInvoices.details(paramValue(req, 'id'));
      if (!detail) return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
      return res.json({ ok: true, data: detail.activity, activity: detail.activity, deliveries: detail.deliveries });
    } catch (error) {
      return res.status(responseStatus(error)).json({ ok: false, code: 'INVOICE_ACTIVITY_FAILED', message: error?.message || 'Could not load invoice activity.' });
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
