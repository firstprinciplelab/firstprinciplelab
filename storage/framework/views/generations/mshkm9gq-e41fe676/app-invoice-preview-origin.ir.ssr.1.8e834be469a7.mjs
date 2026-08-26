'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-invoice-preview-origin",
  "file": "app-invoice-preview-origin.rnv",
  "hash": "8e834be469a7fffdf455fb2c282c880d3ecb7854f5d4958b5cce80de63060ebe",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n  <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head  />\n\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head  />\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n <!-- Page CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-invoice.css'))));
_out += "\"";
_out += " data-rn-head  />\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div class=\"row invoice-preview\">\n    <!-- Invoice -->\n    <div class=\"col-xl-9 col-md-8 col-12 mb-md-0 mb-6\">\n        <div class=\"card invoice-preview-card p-sm-12 p-6\">\n            <div class=\"card-body invoice-preview-header rounded\">\n                <div\n                    class=\"d-flex justify-content-between flex-xl-row flex-md-column flex-sm-row flex-column align-items-xl-center align-items-md-start align-items-sm-center align-items-start\"\n                >\n                    <div class=\"mb-xl-0 mb-6 text-heading\">\n                        <div class=\"d-flex svg-illustration mb-6 gap-2 align-items-center\">\n                            <span class=\"app-brand-logo demo\">\n                                <span class=\"text-primary\">\n                                    <svg\n                                        width=\"32\"\n                                        height=\"22\"\n                                        viewBox=\"0 0 32 22\"\n                                        fill=\"none\"\n                                        xmlns=\"http://www.w3.org/2000/svg\"\n                                    >\n                                        <path\n                                            fill-rule=\"evenodd\"\n                                            clip-rule=\"evenodd\"\n                                            d=\"M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z\"\n                                            fill=\"currentColor\"\n                                        />\n                                        <path\n                                            opacity=\"0.06\"\n                                            fill-rule=\"evenodd\"\n                                            clip-rule=\"evenodd\"\n                                            d=\"M7.69824 16.4364L12.5199 3.23696L16.5541 7.25596L7.69824 16.4364Z\"\n                                            fill=\"#161616\"\n                                        />\n                                        <path\n                                            opacity=\"0.06\"\n                                            fill-rule=\"evenodd\"\n                                            clip-rule=\"evenodd\"\n                                            d=\"M8.07751 15.9175L13.9419 4.63989L16.5849 7.28475L8.07751 15.9175Z\"\n                                            fill=\"#161616\"\n                                        />\n                                        <path\n                                            fill-rule=\"evenodd\"\n                                            clip-rule=\"evenodd\"\n                                            d=\"M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z\"\n                                            fill=\"currentColor\"\n                                        />\n                                    </svg>\n                                </span>\n                            </span>\n                            <span class=\"app-brand-text fw-bold fs-4 ms-50\">Vuexy</span>\n                        </div>\n                        <p class=\"mb-2\">Office 149, 450 South Brand Brooklyn</p>\n                        <p class=\"mb-2\">San Diego County, CA 91905, USA</p>\n                        <p class=\"mb-0\">+1 (123) 456 7891, +44 (876) 543 2198</p>\n                    </div>\n                    <div>\n                        <h5 class=\"mb-6\">Invoice #86423</h5>\n                        <div class=\"mb-1 text-heading\">\n                            <span>Date Issues:</span>\n                            <span class=\"fw-medium\">April 25, 2021</span>\n                        </div>\n                        <div class=\"text-heading\">\n                            <span>Date Due:</span>\n                            <span class=\"fw-medium\">May 25, 2021</span>\n                        </div>\n                    </div>\n                </div>\n            </div>\n            <div class=\"card-body px-0\">\n                <div class=\"row\">\n                    <div class=\"col-xl-6 col-md-12 col-sm-5 col-12 mb-xl-0 mb-md-6 mb-sm-0 mb-6\">\n                        <h6>Invoice To:</h6>\n                        <p class=\"mb-1\">Thomas shelby</p>\n                        <p class=\"mb-1\">Shelby Company Limited</p>\n                        <p class=\"mb-1\">Small Heath, B10 0HF, UK</p>\n                        <p class=\"mb-1\">718-986-6062</p>\n                        <p class=\"mb-0\">peakyFBlinders";
_out += "@gmail";
_out += ".com</p>\n                    </div>\n                    <div class=\"col-xl-6 col-md-12 col-sm-7 col-12\">\n                        <h6>Bill To:</h6>\n                        <table>\n                            <tbody>\n                                <tr>\n                                    <td class=\"pe-4\">Total Due:</td>\n                                    <td class=\"fw-medium\">$12,110.55</td>\n                                </tr>\n                                <tr>\n                                    <td class=\"pe-4\">Bank name:</td>\n                                    <td>American Bank</td>\n                                </tr>\n                                <tr>\n                                    <td class=\"pe-4\">Country:</td>\n                                    <td>United States</td>\n                                </tr>\n                                <tr>\n                                    <td class=\"pe-4\">IBAN:</td>\n                                    <td>ETD95476213874685</td>\n                                </tr>\n                                <tr>\n                                    <td class=\"pe-4\">SWIFT code:</td>\n                                    <td>BR91905</td>\n                                </tr>\n                            </tbody>\n                        </table>\n                    </div>\n                </div>\n            </div>\n            <div class=\"table-responsive border border-bottom-0 border-top-0 rounded\">\n                <table class=\"table m-0\">\n                    <thead>\n                        <tr>\n                            <th>Item</th>\n                            <th>Description</th>\n                            <th>Cost</th>\n                            <th>Qty</th>\n                            <th>Price</th>\n                        </tr>\n                    </thead>\n                    <tbody>\n                        <tr>\n                            <td class=\"text-nowrap text-heading\">Vuexy Admin Template</td>\n                            <td class=\"text-nowrap\">HTML Admin Template</td>\n                            <td>$32</td>\n                            <td>1</td>\n                            <td>$32.00</td>\n                        </tr>\n                        <tr>\n                            <td class=\"text-nowrap text-heading\">Frest Admin Template</td>\n                            <td class=\"text-nowrap\">Angular Admin Template</td>\n                            <td>$22</td>\n                            <td>1</td>\n                            <td>$22.00</td>\n                        </tr>\n                        <tr>\n                            <td class=\"text-nowrap text-heading\">Apex Admin Template</td>\n                            <td class=\"text-nowrap\">HTML Admin Template</td>\n                            <td>$17</td>\n                            <td>2</td>\n                            <td>$34.00</td>\n                        </tr>\n                        <tr>\n                            <td class=\"text-nowrap text-heading\">Robust Admin Template</td>\n                            <td class=\"text-nowrap\">React Admin Template</td>\n                            <td>$66</td>\n                            <td>1</td>\n                            <td>$66.00</td>\n                        </tr>\n                    </tbody>\n                </table>\n            </div>\n            <div class=\"table-responsive\">\n                <table class=\"table m-0 table-borderless\">\n                    <tbody>\n                        <tr>\n                            <td class=\"align-top pe-6 ps-0 py-6 text-body\">\n                                <p class=\"mb-1\">\n                                    <span class=\"me-2 h6\">Salesperson:</span>\n                                    <span>Alfie Solomons</span>\n                                </p>\n                                <span>Thanks for your business</span>\n                            </td>\n                            <td class=\"px-0 py-6 w-px-100\">\n                                <p class=\"mb-2\">Subtotal:</p>\n                                <p class=\"mb-2\">Discount:</p>\n                                <p class=\"mb-2 border-bottom pb-2\">Tax:</p>\n                                <p class=\"mb-0\">Total:</p>\n                            </td>\n                            <td class=\"text-end px-0 py-6 w-px-100 fw-medium text-heading\">\n                                <p class=\"fw-medium mb-2\">$1800</p>\n                                <p class=\"fw-medium mb-2\">$28</p>\n                                <p class=\"fw-medium mb-2 border-bottom pb-2\">21%</p>\n                                <p class=\"fw-medium mb-0\">$1690</p>\n                            </td>\n                        </tr>\n                    </tbody>\n                </table>\n            </div>\n\n            <hr class=\"mt-0 mb-6\" />\n            <div class=\"card-body p-0\">\n                <div class=\"row\">\n                    <div class=\"col-12\">\n                        <span class=\"fw-medium text-heading\">Note:</span>\n                        <span\n                            >It was a pleasure working with you and your team. We hope you will keep us in mind for\n                            future freelance projects. Thank You!</span\n                        >\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n    <!-- /Invoice -->\n\n    <!-- Invoice Actions -->\n    <div class=\"col-xl-3 col-md-4 col-12 invoice-actions\">\n        <div class=\"card\">\n            <div class=\"card-body\">\n                <button\n                    class=\"btn btn-primary d-grid w-100 mb-4\"\n                    data-bs-toggle=\"offcanvas\"\n                    data-bs-target=\"#sendInvoiceOffcanvas\"\n                >\n                    <span class=\"d-flex align-items-center justify-content-center text-nowrap\"\n                        ><i class=\"icon-base ti tabler-send icon-xs me-2\"></i>Send Invoice</span\n                    >\n                </button>\n                <button class=\"btn btn-label-secondary d-grid w-100 mb-4\">Download</button>\n                <div class=\"d-flex mb-4\">\n                    <a\n                        class=\"btn btn-label-secondary d-grid w-100 me-4\"\n                        target=\"_blank\"\n                        href=\"./app-invoice-print\"\n                    >\n                        Print\n                    </a>\n                    <a href=\"./app-invoice-edit\" class=\"btn btn-label-secondary d-grid w-100\"> Edit </a>\n                </div>\n                <button\n                    class=\"btn btn-success d-grid w-100\"\n                    data-bs-toggle=\"offcanvas\"\n                    data-bs-target=\"#addPaymentOffcanvas\"\n                >\n                    <span class=\"d-flex align-items-center justify-content-center text-nowrap\"\n                        ><i class=\"icon-base ti tabler-currency-dollar icon-xs me-2\"></i>Add Payment</span\n                    >\n                </button>\n            </div>\n        </div>\n    </div>\n    <!-- /Invoice Actions -->\n</div>\n\n<!-- Offcanvas -->\n<!-- Send Invoice Sidebar -->\n<div class=\"offcanvas offcanvas-end\" id=\"sendInvoiceOffcanvas\" aria-hidden=\"true\">\n    <div class=\"offcanvas-header mb-6 border-bottom\">\n        <h5 class=\"offcanvas-title\">Send Invoice</h5>\n        <button type=\"button\" class=\"btn-close text-reset\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n    </div>\n    <div class=\"offcanvas-body pt-0 flex-grow-1\">\n        <form>\n            <div class=\"mb-6\">\n                <label for=\"invoice-from\" class=\"form-label\">From</label>\n                <input\n                    type=\"text\"\n                    class=\"form-control\"\n                    id=\"invoice-from\"\n                    value=\"shelbyComapny@email.com\"\n                    placeholder=\"company@email.com\"\n                />\n            </div>\n            <div class=\"mb-6\">\n                <label for=\"invoice-to\" class=\"form-label\">To</label>\n                <input\n                    type=\"text\"\n                    class=\"form-control\"\n                    id=\"invoice-to\"\n                    value=\"qConsolidated@email.com\"\n                    placeholder=\"company@email.com\"\n                />\n            </div>\n            <div class=\"mb-6\">\n                <label for=\"invoice-subject\" class=\"form-label\">Subject</label>\n                <input\n                    type=\"text\"\n                    class=\"form-control\"\n                    id=\"invoice-subject\"\n                    value=\"Invoice of purchased Admin Templates\"\n                    placeholder=\"Invoice regarding goods\"\n                />\n            </div>\n            <div class=\"mb-6\">\n                <label for=\"invoice-message\" class=\"form-label\">Message</label>\n                <textarea class=\"form-control\" name=\"invoice-message\" id=\"invoice-message\" cols=\"3\" rows=\"8\">\nDear Queen Consolidated,\n          Thank you for your business, always a pleasure to work with you!\n          We have generated a new invoice in the amount of $95.59\n          We would appreciate payment of this invoice by 05/11/2021</textarea\n                >\n            </div>\n            <div class=\"mb-6\">\n                <span class=\"badge bg-label-primary\">\n                    <i class=\"icon-base ti tabler-link icon-xs\"></i>\n                    <span class=\"align-middle\">Invoice Attached</span>\n                </span>\n            </div>\n            <div class=\"mb-6 d-flex flex-wrap\">\n                <button type=\"button\" class=\"btn btn-primary me-4\" data-bs-dismiss=\"offcanvas\">Send</button>\n                <button type=\"button\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"offcanvas\">Cancel</button>\n            </div>\n        </form>\n    </div>\n</div>\n<!-- /Send Invoice Sidebar -->\n\n<!-- Add Payment Sidebar -->\n<div class=\"offcanvas offcanvas-end\" id=\"addPaymentOffcanvas\" aria-modal=\"true\" role=\"dialog\"></div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/cleave-zen/cleave-zen.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n   <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/offcanvas-add-payment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/offcanvas-send-invoice.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildscript', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
