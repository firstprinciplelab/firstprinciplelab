'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-ecommerce-product-add",
  "file": "app-ecommerce-product-add.rnv",
  "hash": "449a14c05f8920c0c81fb6bbc3f3df1d87e77ba3d1fdeb825bb09d276e3cb41a",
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
    "bindings": [
      {
        "id": 11,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 15,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 16,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 18,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 26,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\nProduct Add\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/typography.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/editor.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/dropzone/dropzone.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/tagify/tagify.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n    class=\"app-ecommerce\"\n    id=\"product-create-page\"\n    data-store-url=\"/admin/products\"\n    data-show-url=\"/admin/products/:id\"\n    data-update-url=\"/admin/products/:id\"\n    data-upload-url=\"/admin/products/media\"\n    data-index-url=\"/app-ecommerce-product-list\"";
_out += "\n    data-product-id=\"";
_out += escape(__rv_u((data.productId || '')));
_out += "\"";
_out += "\n    data-mode=\"";
_out += escape(__rv_u((data.productMode || 'create')));
_out += "\"";
_out += "\n>\n    <!-- Add Product -->\n    <div\n        class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\"\n    >\n        <div class=\"d-flex flex-column justify-content-center\">\n            <h4 class=\"mb-1\" data-product-page-title>Add / Edit Product</h4>\n            <p class=\"mb-0\" data-product-page-subtitle>Create or update product details, price, stock, category, and status.</p>\n        </div>\n        <div class=\"d-flex align-content-center flex-wrap gap-4\">\n            <div class=\"d-flex gap-4\">\n                <button type=\"button\" class=\"btn btn-label-secondary\" id=\"btn-discard-product\">Discard</button>\n                <button type=\"button\" class=\"btn btn-label-primary\" id=\"btn-save-draft\">Save draft</button>\n            </div>\n            <button type=\"button\" class=\"btn btn-primary\" id=\"btn-publish-product\">Publish product</button>\n        </div>\n    </div>\n\n    <div id=\"product-create-alert\"></div>\n\n    <div class=\"row\">\n        <!-- First column-->\n        <div class=\"col-12 col-lg-8\">\n            <!-- Product Information -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-tile mb-0\">Product information</h5>\n                </div>\n                <div class=\"card-body\">\n                    <div class=\"mb-6\">\n                        <label class=\"form-label\" for=\"ecommerce-product-name\">Name</label>\n                        <input\n                            type=\"text\"\n                            class=\"form-control\"\n                            id=\"ecommerce-product-name\"";
_out += "\n                            placeholder=\"";
_out += escape(__rv_u((data.product.name || 'Product title')));
_out += "\"";
_out += "\n                            name=\"productTitle\"\n                            aria-label=\"Product title\"\n                        />\n                    </div>\n                    <div class=\"row mb-6\">\n                        <div class=\"col\">\n                            <label class=\"form-label\" for=\"ecommerce-product-sku\">SKU</label>\n                            <input\n                                type=\"text\"\n                                class=\"form-control bg-lighter text-muted\"\n                                id=\"ecommerce-product-sku\"\n                                placeholder=\"Auto-generated SKU\"\n                                name=\"productSku\"\n                                aria-label=\"Product SKU\"\n                                readonly\n                                aria-readonly=\"true\"\n                                data-generated=\"true\"\n                            />\n                        </div>\n                        <div class=\"col\">\n                            <label class=\"form-label\" for=\"ecommerce-product-barcode\">Barcode</label>\n                            <input\n                                type=\"text\"\n                                class=\"form-control bg-lighter text-muted\"\n                                id=\"ecommerce-product-barcode\"\n                                placeholder=\"Auto-generated barcode\"\n                                name=\"productBarcode\"\n                                aria-label=\"Product barcode\"\n                                readonly\n                                aria-readonly=\"true\"\n                                data-generated=\"true\"\n                            />\n                        </div>\n                    </div>\n                    <!-- Description -->\n                    <div>\n                        <label class=\"mb-1\">Description (Optional)</label>\n                        <div class=\"form-control p-0\">\n                            <div class=\"comment-toolbar border-0 border-bottom\">\n                                <div class=\"d-flex justify-content-start\">\n                                    <span class=\"ql-formats me-0\">\n                                        <button class=\"ql-bold\"></button>\n                                        <button class=\"ql-italic\"></button>\n                                        <button class=\"ql-underline\"></button>\n                                        <button class=\"ql-list\" value=\"ordered\"></button>\n                                        <button class=\"ql-list\" value=\"bullet\"></button>\n                                        <button class=\"ql-link\"></button>\n                                        <button class=\"ql-image\"></button>\n                                    </span>\n                                </div>\n                            </div>\n                            <div class=\"comment-editor border-0 pb-6\" id=\"ecommerce-category-description\" >";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((data.product.description || 'Enter product description here...')));
_out += "<!--/rv:t:11-->";
_out += "</div>\n                        </div>\n                    </div>\n                </div>\n            </div>\n            <!-- /Product Information -->\n            <!-- Media -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header d-flex justify-content-between align-items-center\">\n                    <h5 class=\"mb-0 card-title\">Product Image</h5>\n                    <a href=\"javascript:void(0);\" class=\"fw-medium\">Add media from URL</a>\n                </div>\n                <div class=\"card-body\">\n                    <form action=\"/admin/products/media\" class=\"dropzone needsclick p-0\" id=\"dropzone-basic\" data-upload-url=\"/admin/products/media\" data-no-sdspa data-rn-ajax>\n                        <div class=\"dz-message needsclick\">\n                            <p class=\"h4 needsclick pt-3 mb-2\">Drag and drop your image here</p>\n                            <p class=\"h6 text-body-secondary d-block fw-normal mb-2\">or</p>\n                            <span class=\"needsclick btn btn-sm btn-label-primary\" id=\"btnBrowse\">Browse image</span>\n                        </div>\n                        <div class=\"fallback\">\n                            <input name=\"file\" type=\"file\" />\n                        </div>\n                    </form>\n                </div>\n            </div>\n            <!-- /Media -->\n            <!-- Variants -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title mb-0\">Variants</h5>\n                </div>\n                <div class=\"card-body\">\n                    <form class=\"form-repeater\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n                        <div data-repeater-list=\"group-a\">\n                            <div data-repeater-item>\n                                <div class=\"row g-sm-6 mb-6\">\n                                    <div class=\"col-sm-4\">\n                                        <label class=\"form-label\" for=\"form-repeater-1-1\">Options</label>\n                                        <select\n                                            id=\"form-repeater-1-1\"\n                                            class=\"select2 form-select\"\n                                            data-placeholder=\"Size\"\n                                        >\n                                            <option value=\"\">Size</option>\n                                            <option value=\"size\">Size</option>\n                                            <option value=\"color\">Color</option>\n                                            <option value=\"weight\">Weight</option>\n                                            <option value=\"smell\">Smell</option>\n                                        </select>\n                                    </div>\n\n                                    <div class=\"col-sm-8\">\n                                        <label class=\"form-label invisible\" for=\"form-repeater-1-2\">Not visible</label>\n                                        <input\n                                            type=\"number\"\n                                            id=\"form-repeater-1-2\"\n                                            class=\"form-control\"\n                                            placeholder=\"Enter size\"\n                                        />\n                                    </div>\n                                </div>\n                            </div>\n                        </div>\n                        <div>\n                            <button type=\"button\" class=\"btn btn-primary\" data-repeater-create>\n                                <i class=\"icon-base ti tabler-plus icon-xs me-2\"></i>\n                                Add another option\n                            </button>\n                        </div>\n                    </form>\n                </div>\n            </div>\n            <!-- /Variants -->\n            <!-- Inventory -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title mb-0\">Inventory</h5>\n                </div>\n                <div class=\"card-body\">\n                    <div class=\"row\">\n                        <!-- Navigation -->\n                        <div class=\"col-12 col-md-4 col-xl-5 col-xxl-4 mx-auto card-separator\">\n                            <div class=\"d-flex justify-content-between flex-column mb-4 mb-md-0 pe-md-4\">\n                                <div class=\"nav-align-left\">\n                                    <ul class=\"nav nav-pills flex-column w-100\">\n                                        <li class=\"nav-item\">\n                                            <button\n                                                class=\"nav-link active\"\n                                                data-bs-toggle=\"tab\"\n                                                data-bs-target=\"#restock\"\n                                            >\n                                                <i class=\"icon-base ti tabler-box icon-sm me-1_5\"></i>\n                                                <span class=\"align-middle\">Restock</span>\n                                            </button>\n                                        </li>\n                                        <li class=\"nav-item\">\n                                            <button class=\"nav-link\" data-bs-toggle=\"tab\" data-bs-target=\"#shipping\">\n                                                <i class=\"icon-base ti tabler-car icon-sm me-1_5\"></i>\n                                                <span class=\"align-middle\">Shipping</span>\n                                            </button>\n                                        </li>\n                                        <li class=\"nav-item\">\n                                            <button\n                                                class=\"nav-link\"\n                                                data-bs-toggle=\"tab\"\n                                                data-bs-target=\"#global-delivery\"\n                                            >\n                                                <i class=\"icon-base ti tabler-world icon-sm me-1_5\"></i>\n                                                <span class=\"align-middle\">Global Delivery</span>\n                                            </button>\n                                        </li>\n                                        <li class=\"nav-item\">\n                                            <button class=\"nav-link\" data-bs-toggle=\"tab\" data-bs-target=\"#attributes\">\n                                                <i class=\"icon-base ti tabler-link icon-sm me-1_5\"></i>\n                                                <span class=\"align-middle\">Attributes</span>\n                                            </button>\n                                        </li>\n                                        <li class=\"nav-item\">\n                                            <button class=\"nav-link\" data-bs-toggle=\"tab\" data-bs-target=\"#advanced\">\n                                                <i class=\"icon-base ti tabler-lock icon-sm me-1_5\"></i>\n                                                <span class=\"align-middle\">Advanced</span>\n                                            </button>\n                                        </li>\n                                    </ul>\n                                </div>\n                            </div>\n                        </div>\n                        <!-- /Navigation -->\n                        <!-- Options -->\n                        <div class=\"col-12 col-md-8 col-xl-7 col-xxl-8 pt-6 pt-md-0\">\n                            <div class=\"tab-content p-0 ps-md-4\">\n                                <!-- Restock Tab -->\n                                <div class=\"tab-pane fade show active\" id=\"restock\" role=\"tabpanel\">\n                                    <h6 class=\"text-body\">Options</h6>\n                                    <label class=\"form-label\" for=\"ecommerce-product-stock\">Add to Stock</label>\n                                    <div class=\"row mb-4 g-4 pe-md-4\">\n                                        <div class=\"col-12 col-sm-9\">\n                                            <input\n                                                type=\"number\"\n                                                class=\"form-control\"\n                                                id=\"ecommerce-product-stock\"\n                                                placeholder=\"Quantity\"\n                                                name=\"quantity\"\n                                                aria-label=\"Quantity\"\n                                            />\n                                        </div>\n                                        <div class=\"col-12 col-sm-3\">\n                                            <button class=\"btn btn-primary\">Confirm</button>\n                                        </div>\n                                    </div>\n                                    <div>\n                                        <h6 class=\"mb-2 fw-normal\">Product in stock now: 54</h6>\n                                        <h6 class=\"mb-2 fw-normal\">Product in transit: 390</h6>\n                                        <h6 class=\"mb-2 fw-normal\">Last time restocked: 24th June, 2023</h6>\n                                        <h6 class=\"mb-0 fw-normal\">Total stock over lifetime: 2430</h6>\n                                    </div>\n                                </div>\n                                <!-- Shipping Tab -->\n                                <div class=\"tab-pane fade\" id=\"shipping\" role=\"tabpanel\">\n                                    <h6 class=\"mb-3 text-body\">Shipping Type</h6>\n                                    <div>\n                                        <div class=\"form-check mb-4\">\n                                            <input\n                                                class=\"form-check-input\"\n                                                type=\"radio\"\n                                                name=\"shippingType\"\n                                                id=\"seller\"\n                                            />\n                                            <label class=\"form-check-label\" for=\"seller\">\n                                                <span class=\"mb-1 h6\">Fulfilled by Seller</span><br />\n                                                <small\n                                                    >You'll be responsible for product delivery.<br />\n                                                    Any damage or delay during shipping may cost you a Damage\n                                                    fee.</small\n                                                >\n                                            </label>\n                                        </div>\n                                        <div class=\"form-check mb-6\">\n                                            <input\n                                                class=\"form-check-input\"\n                                                type=\"radio\"\n                                                name=\"shippingType\"\n                                                id=\"companyName\"\n                                                checked\n                                            />\n                                            <label class=\"form-check-label\" for=\"companyName\">\n                                                <span class=\"mb-1 h6\"\n                                                    >Fulfilled by Company name &nbsp;<span\n                                                        class=\"badge rounded-2 badge-warning bg-label-warning fs-tiny py-1\"\n                                                        >RECOMMENDED</span\n                                                    ></span\n                                                ><br />\n                                                <small\n                                                    >Your product, Our responsibility.<br />\n                                                    For a measly fee, we will handle the delivery process for\n                                                    you.</small\n                                                >\n                                            </label>\n                                        </div>\n                                        <p class=\"mb-0\">\n                                            See our <a href=\"javascript:void(0);\">Delivery terms and conditions</a> for\n                                            details\n                                        </p>\n                                    </div>\n                                </div>\n                                <!-- Global Delivery Tab -->\n                                <div class=\"tab-pane fade\" id=\"global-delivery\" role=\"tabpanel\">\n                                    <h6 class=\"mb-3 text-body\">Global Delivery</h6>\n                                    <!-- Worldwide delivery -->\n                                    <div class=\"form-check mb-4\">\n                                        <input class=\"form-check-input\" type=\"radio\" name=\"globalDel\" id=\"worldwide\" />\n                                        <label class=\"form-check-label\" for=\"worldwide\">\n                                            <span class=\"mb-1 h6\">Worldwide delivery</span><br />\n                                            <small\n                                                >Only available with Shipping method:\n                                                <a href=\"javascript:void(0);\">Fulfilled by Company name</a></small\n                                            >\n                                        </label>\n                                    </div>\n                                    <!-- Global delivery -->\n                                    <div class=\"form-check mb-4\">\n                                        <input class=\"form-check-input\" type=\"radio\" name=\"globalDel\" checked />\n                                        <label class=\"form-check-label w-75 pe-12\" for=\"country-selected\">\n                                            <span class=\"mb-2 h6\">Selected Countries</span>\n                                            <input\n                                                type=\"text\"\n                                                class=\"form-control\"\n                                                placeholder=\"Type Country name\"\n                                                id=\"country-selected\"\n                                            />\n                                        </label>\n                                    </div>\n                                    <!-- Local delivery -->\n                                    <div class=\"form-check\">\n                                        <input class=\"form-check-input\" type=\"radio\" name=\"globalDel\" id=\"local\" />\n                                        <label class=\"form-check-label\" for=\"local\">\n                                            <span class=\"mb-1 h6\">Local delivery</span><br />\n                                            <small\n                                                >Deliver to your country of residence :\n                                                <a href=\"javascript:void(0);\">Change profile address</a></small\n                                            >\n                                        </label>\n                                    </div>\n                                </div>\n                                <!-- Attributes Tab -->\n                                <div class=\"tab-pane fade\" id=\"attributes\" role=\"tabpanel\">\n                                    <h6 class=\"mb-2 text-body\">Attributes</h6>\n                                    <div>\n                                        <!-- Fragile Product -->\n                                        <div class=\"form-check mb-4\">\n                                            <input\n                                                class=\"form-check-input\"\n                                                type=\"checkbox\"\n                                                value=\"fragile\"\n                                                id=\"fragile\"\n                                            />\n                                            <label class=\"form-check-label\" for=\"fragile\">\n                                                <span class=\"fw-medium\">Fragile Product</span>\n                                            </label>\n                                        </div>\n                                        <!-- Biodegradable -->\n                                        <div class=\"form-check mb-4\">\n                                            <input\n                                                class=\"form-check-input\"\n                                                type=\"checkbox\"\n                                                value=\"biodegradable\"\n                                                id=\"biodegradable\"\n                                            />\n                                            <label class=\"form-check-label\" for=\"biodegradable\">\n                                                <span class=\"fw-medium\">Biodegradable</span>\n                                            </label>\n                                        </div>\n                                        <!-- Frozen Product -->\n                                        <div class=\"form-check mb-4\">\n                                            <input class=\"form-check-input\" type=\"checkbox\" value=\"frozen\" checked />\n                                            <label class=\"form-check-label w-75 pe-12\" for=\"frozen\">\n                                                <span class=\"mb-1 h6\">Frozen Product</span>\n                                                <input\n                                                    type=\"number\"\n                                                    class=\"form-control\"\n                                                    placeholder=\"Max. allowed Temperature\"\n                                                    id=\"frozen\"\n                                                />\n                                            </label>\n                                        </div>\n                                        <!-- Exp Date -->\n                                        <div class=\"form-check mb-6\">\n                                            <input\n                                                class=\"form-check-input\"\n                                                type=\"checkbox\"\n                                                value=\"expDate\"\n                                                id=\"expDate\"\n                                                checked\n                                            />\n                                            <label class=\"form-check-label w-75 pe-12\" for=\"date-input\">\n                                                <span class=\"mb-1 h6\">Expiry Date of Product</span>\n                                                <input type=\"date\" class=\"product-date form-control\" id=\"date-input\" />\n                                            </label>\n                                        </div>\n                                    </div>\n                                </div>\n                                <!-- /Attributes Tab -->\n                                <!-- Advanced Tab -->\n                                <div class=\"tab-pane fade\" id=\"advanced\" role=\"tabpanel\">\n                                    <h6 class=\"mb-3 text-body\">Advanced</h6>\n                                    <div class=\"row\">\n                                        <!-- Product Id Type -->\n                                        <div class=\"col\">\n                                            <label class=\"form-label\" for=\"product-id\">\n                                                <span class=\"mb-1 h6\">Product ID Type</span>\n                                            </label>\n                                            <select id=\"product-id\" class=\"select2 form-select\" data-placeholder=\"EAN\">\n                                                <option value=\"EAN\">EAN</option>\n                                                <option value=\"ISBN\">ISBN</option>\n                                                <option value=\"UPC\">UPC</option>\n                                                <option value=\"EAN\">EAN</option>\n                                                <option value=\"JAN\">JAN</option>\n                                            </select>\n                                        </div>\n                                        <!-- Product Id -->\n                                        <div class=\"col\">\n                                            <label class=\"form-label\" for=\"product-id-1\">\n                                                <span class=\"mb-1 h6\">Product ID</span>\n                                            </label>\n                                            <input\n                                                type=\"text\"\n                                                id=\"product-id-1\"\n                                                class=\"form-control bg-lighter text-muted\"\n                                                placeholder=\"Auto-generated Product ID\"\n                                                readonly\n                                                aria-readonly=\"true\"\n                                                data-generated=\"true\"\n                                            />\n                                        </div>\n                                    </div>\n                                </div>\n                                <!-- /Advanced Tab -->\n                            </div>\n                        </div>\n                        <!-- /Options-->\n                    </div>\n                </div>\n            </div>\n            <!-- /Inventory -->\n        </div>\n        <!-- /Second column -->\n\n        <!-- Second column -->\n        <div class=\"col-12 col-lg-4\">\n            <!-- Pricing Card -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title mb-0\">Pricing</h5>\n                </div>\n                <div class=\"card-body\">\n                    <!-- Base Price -->\n                    <div class=\"mb-6\">\n                        <label class=\"form-label\" for=\"ecommerce-product-price\">Base Price</label>\n                        <input\n                            type=\"number\"\n                            class=\"form-control\"\n                            id=\"ecommerce-product-price\"";
_out += "\n                            placeholder=\"";
_out += escape(__rv_u((data.product.price || 'Product price')));
_out += "\"";
_out += "\n                            name=\"productPrice\"\n                            aria-label=\"Product price\"\n                        />\n                    </div>\n                    <!-- Discounted Price -->\n                    <div class=\"mb-6\">\n                        <label class=\"form-label\" for=\"ecommerce-product-discount-price\">Discounted Price</label>\n                        <input\n                            type=\"number\"\n                            class=\"form-control\"\n                            id=\"ecommerce-product-discount-price\"";
_out += "\n                            placeholder=\"";
_out += escape(__rv_u((data.product.discountedPrice || 'Discounted Price')));
_out += "\"";
_out += "\n                            name=\"productDiscountedPrice\"\n                            aria-label=\"Product discounted price\"\n                        />\n                    </div>\n                    <!-- Charge tax check box -->\n                    <div class=\"form-check ms-2 mt-2 mb-4\">\n                        <input class=\"form-check-input\" type=\"checkbox\" value=\"\" id=\"price-charge-tax\" checked />\n                        <label class=\"switch-label\" for=\"price-charge-tax\"> Charge tax on this product </label>\n                    </div>\n                    <!-- Instock switch -->\n                    <div class=\"d-flex justify-content-between align-items-center border-top pt-2\">\n                        <span class=\"mb-0\">In stock</span>\n                        <div class=\"w-25 d-flex justify-content-end\">\n                            <div class=\"form-check form-switch me-n3\">\n                                <input type=\"checkbox\" class=\"form-check-input\" checked />\n                            </div>\n                        </div>\n                    </div>\n                </div>\n            </div>\n            <!-- /Pricing Card -->\n            <!-- Organize Card -->\n            <div class=\"card mb-6\">\n                <div class=\"card-header\">\n                    <h5 class=\"card-title mb-0\">Organize</h5>\n                </div>\n                <div class=\"card-body\">\n                    <!-- Vendor -->\n                    <div class=\"mb-6 col ecommerce-select2-dropdown\">\n                        <label class=\"form-label mb-1\" for=\"vendor\"> Vendor </label>\n                        <select id=\"vendor\" class=\"select2 form-select\" data-placeholder=\"Select Vendor\">\n                            <option value=\"\">Select Vendor</option>\n                            ";
if (data.product?.vendor) {
_out += "\n                                <option";
_out += " value=\"";
_out += escape(__rv_u((data.product?.vendor)));
_out += "\"";
_out += " selected>";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((data.product?.vendor)));
_out += "<!--/rv:t:15-->";
_out += "</option>\n                            ";
}
_out += "\n                            \n                            <option value=\"Kamo & Sons\">Kamo & Sons</option>\n                            <option value=\"Mama Africa Bar Kigali\">Mama Africa Bar Kigali</option>\n                            <option value=\"Mama Africa Restaurant Kigali\">Mama Africa Restaurant Kigali</option>\n                        </select>                    </div>\n                    <!-- Category -->\n                    <div class=\"d-flex justify-content-between align-items-center\">\n                        <div class=\"mb-6 col ecommerce-select2-dropdown\">\n                            <label class=\"form-label mb-1\" for=\"category-org\">\n                                <span>Category</span>\n                            </label>\n                            <select id=\"category-org\" class=\"select2 form-select\" data-placeholder=\"Select Category\">\n                                <option value=\"\">Select Category</option>\n                                ";
_out += "<!--rv:h:16-->";
_out += __rv_raw(__rv_u((data.categoryOptionsHtml ?? '')), "html");
_out += "<!--/rv:h:16-->";
_out += "\n                                <option value=\"Household\">Household</option>\n                                <option value=\"Management\">Management</option>\n                                <option value=\"Electronics\">Electronics</option>\n                                <option value=\"Office\">Office</option>\n                                <option value=\"Automotive\">Automotive</option>\n                            </select>\n                        </div>\n                        <a href=\"javascript:void(0);\" class=\"fw-medium btn btn-icon btn-label-primary ms-4\"\n                            ><i class=\"icon-base ti tabler-plus icon-md\"></i\n                        ></a>\n                    </div>\n                    <!-- Collection -->\n                    <div class=\"mb-6 col ecommerce-select2-dropdown\">\n                        <label class=\"form-label mb-1\" for=\"collection\">Collection </label>\n                        <select id=\"collection\" class=\"select2 form-select\" data-placeholder=\"Collection\">\n                            <option value=\"\">Collection</option>\n                            <option value=\"Mama Africa Bar Kigali\">Mama Africa Bar Kigali</option>\n                            <option value=\"Mama Africa Restaurant Kigali\">Mama Africa Restaurant Kigali</option>\n                        </select>\n                    </div>\n                    <!-- Status -->\n                    <div class=\"mb-6 col ecommerce-select2-dropdown\">\n                        <label class=\"form-label mb-1\" for=\"status-org\">Status </label>\n                        <select id=\"status-org\" class=\"select2 form-select\" data-placeholder=\"Published\">\n                        ";
if (data.product?.status) {
_out += "\n                            <option";
_out += " value=\"";
_out += escape(__rv_u((data.product?.status)));
_out += "\"";
_out += " selected>";
_out += "<!--rv:t:18-->";
_out += escape(__rv_u((data.product?.status)));
_out += "<!--/rv:t:18-->";
_out += "</option>\n                        ";
}
_out += "\n                            <option value=\"active\">Published</option>\n                            <option value=\"draft\">Scheduled / Draft</option>\n                            <option value=\"archived\">Inactive</option>\n                        </select>\n                    </div>\n                    <!-- Tags -->\n                    <div>\n                        <label for=\"ecommerce-product-tags\" class=\"form-label mb-1\">Tags</label>\n                        <input\n                            id=\"ecommerce-product-tags\"\n                            class=\"form-control\"\n                            name=\"ecommerce-product-tags\"\n                            value=\"Normal,Standard,Premium\"\n                            aria-label=\"Product Tags\"\n                        />\n                    </div>\n                </div>\n            </div>\n            <!-- /Organize Card -->\n        </div>\n        <!-- /Second column -->\n    </div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n   <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/quill.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/dropzone/dropzone.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery-repeater/jquery-repeater.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/tagify/tagify.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script type=\"application/json\" id=\"rawnode-product-json\">";
_out += "<!--rv:h:26-->";
_out += __rv_raw(__rv_u((data.productJson ?? 'null')), "html");
_out += "<!--/rv:h:26-->";
_out += "</script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-product-add.js'))));
_out += "?v=product-enterprise-fix-1";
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
