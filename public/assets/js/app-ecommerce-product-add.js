/**
 * App eCommerce Add/Edit Product Script
 */
'use strict';

(function () {
  if (window.Dropzone) Dropzone.autoDiscover = false;

  const page = document.querySelector('#product-create-page') || document.querySelector('.app-ecommerce');
  if (!page) return;

  const storeUrl = page.dataset.storeUrl || '/admin/products';
  const uploadUrl = page.dataset.uploadUrl || '/admin/products/media';
  const indexUrl = page.dataset.indexUrl || '/app-ecommerce-product-list';
  const showUrlTemplate = page.dataset.showUrl || '/admin/products/:id';
  const updateUrlTemplate = page.dataset.updateUrl || '/admin/products/:id';
  const assetImageUrlPrefix = (page.dataset.imageUrlPrefix || page.dataset.assetImageUrlPrefix || '/assets/images').replace(/\/+$/, '');
  const storageUrlPrefix = (page.dataset.storageUrlPrefix || '/storage').replace(/\/+$/, '');

  const urlParams = new URLSearchParams(window.location.search);
  let editProductId = page.dataset.productId || urlParams.get('id') || urlParams.get('productId') || '';
  let descriptionEditor = null;
  let productDropzone = null;
  let productTagify = null;
  let currentProduct = null;
  let existingImages = [];

  const $ = (selector) => document.querySelector(selector);

  function endpoint(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function valueOf(selector, fallback = '') {
    const el = $(selector);
    return el ? String(el.value ?? '').trim() : fallback;
  }

  function checkedOf(selector, fallback = false) {
    const el = $(selector);
    return el ? !!el.checked : fallback;
  }

  function setValue(selector, value) {
    const el = $(selector);
    if (!el) return;
    el.value = value == null ? '' : String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setChecked(selector, value) {
    const el = $(selector);
    if (!el) return;
    el.checked = !!value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setSelectValue(selector, value, fallbackLabel = '') {
    const el = $(selector);
    if (!el) return;

    const v = value == null ? '' : String(value);
    if (v && !Array.from(el.options).some((option) => String(option.value) === v)) {
      const option = new Option(fallbackLabel || v, v, true, true);
      el.add(option);
    }

    el.value = v;

    if (window.jQuery && window.jQuery.fn?.select2) {
      window.jQuery(el).val(v).trigger('change');
    } else {
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function slugify(value, fallback = 'product') {
    const slug = String(value || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 38);

    return slug || fallback.toUpperCase();
  }

  function hashText(value) {
    const text = String(value || '');
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36).toUpperCase();
  }

  function numericSeed(value, length = 12) {
    const text = `${value || ''}:${Date.now()}:${Math.random()}`;
    let out = '';
    let h = 0x811c9dc5;
    for (let i = 0; out.length < length; i++) {
      const c = text.charCodeAt(i % text.length) || i;
      h ^= c;
      h = Math.imul(h, 16777619) >>> 0;
      out += String(h).replace(/\D+/g, '');
    }
    return out.slice(0, length).padEnd(length, '0');
  }

  function withEan13CheckDigit(first12) {
    const digits = String(first12 || '').replace(/\D+/g, '').padEnd(12, '0').slice(0, 12);
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
    return digits + ((10 - (sum % 10)) % 10);
  }

  function withUpcCheckDigit(first11) {
    const digits = String(first11 || '').replace(/\D+/g, '').padEnd(11, '0').slice(0, 11);
    let sum = 0;
    for (let i = 0; i < 11; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 3 : 1);
    return digits + ((10 - (sum % 10)) % 10);
  }

  function generatedSku(name) {
    const productName = name || valueOf('#ecommerce-product-name') || currentProduct?.name || 'Product';
    const stem = slugify(productName).slice(0, 42);
    const suffix = hashText(`${productName}:${editProductId || currentProduct?.id || 'new'}`).slice(0, 6);
    return `MAV-${stem}-${suffix}`.slice(0, 64);
  }

  function generatedBarcode(name) {
    const productName = name || valueOf('#ecommerce-product-name') || currentProduct?.name || 'Product';
    return withEan13CheckDigit(`250${numericSeed(productName, 9)}`);
  }

  function generatedProductId(type, name) {
    const productName = name || valueOf('#ecommerce-product-name') || currentProduct?.name || 'Product';
    const normalized = String(type || 'EAN').toUpperCase();
    if (normalized === 'UPC') return withUpcCheckDigit(numericSeed(productName, 11));
    if (normalized === 'JAN') return withEan13CheckDigit(`49${numericSeed(productName, 10)}`);
    if (normalized === 'ISBN') return withEan13CheckDigit(`978${numericSeed(productName, 9)}`);
    return withEan13CheckDigit(`250${numericSeed(productName, 9)}`);
  }

  function markGeneratedFieldsReadonly() {
    ['#ecommerce-product-sku', '#ecommerce-product-barcode', '#product-id-1'].forEach((selector) => {
      const el = $(selector);
      if (!el) return;
      el.readOnly = true;
      el.classList.add('bg-lighter', 'text-muted');
      el.setAttribute('aria-readonly', 'true');
      el.dataset.generated = 'true';
    });
  }

  function syncGeneratedIdentifiers(force = false) {
    const name = valueOf('#ecommerce-product-name') || currentProduct?.name || '';
    if (!name) return;

    const skuEl = $('#ecommerce-product-sku');
    const barcodeEl = $('#ecommerce-product-barcode');
    const productIdTypeEl = $('#product-id');
    const productIdEl = $('#product-id-1');
    const type = productIdTypeEl?.value || 'EAN';

    if (skuEl && (force || !skuEl.value || skuEl.dataset.generated === 'true')) {
      skuEl.value = generatedSku(name);
      skuEl.dataset.generated = 'true';
    }

    if (barcodeEl && (force || !barcodeEl.value || barcodeEl.dataset.generated === 'true')) {
      barcodeEl.value = generatedBarcode(name);
      barcodeEl.dataset.generated = 'true';
    }

    if (productIdEl && (force || !productIdEl.value || productIdEl.dataset.generated === 'true')) {
      productIdEl.value = generatedProductId(type, name);
      productIdEl.dataset.generated = 'true';
    }

    markGeneratedFieldsReadonly();
  }

  function variantInputConfig(type) {
    const t = String(type || '').toLowerCase();
    if (t === 'color') return { inputType: 'text', placeholder: 'Enter color (e.g. Red, Gold, Black)', inputmode: 'text' };
    if (t === 'weight') return { inputType: 'text', placeholder: 'Enter weight (e.g. 500ml, 1kg, 750g)', inputmode: 'text' };
    if (t === 'smell') return { inputType: 'text', placeholder: 'Enter scent/aroma (e.g. Vanilla, Citrus)', inputmode: 'text' };
    return { inputType: 'text', placeholder: 'Enter size (e.g. Small, Medium, Large, 500ml)', inputmode: 'text' };
  }

  function updateVariantInputForSelect(select) {
    if (!select) return;
    const row = select.closest('[data-repeater-item]') || select.closest('.row') || select.parentElement?.parentElement;
    const input = row?.querySelector('input.form-control');
    if (!input) return;

    const cfg = variantInputConfig(select.value);
    input.type = cfg.inputType;
    input.placeholder = cfg.placeholder;
    input.inputMode = cfg.inputmode;
    input.dataset.variantValue = '1';
  }

  function bindVariantInputs(root = document) {
    root.querySelectorAll('.form-repeater select').forEach((select) => {
      updateVariantInputForSelect(select);
      if (select.dataset.variantBound === '1') return;
      select.dataset.variantBound = '1';
      select.addEventListener('change', () => updateVariantInputForSelect(select));
    });
  }

  function getVariants() {
    return Array.from(document.querySelectorAll('.form-repeater [data-repeater-item]'))
      .map((item) => {
        const option = item.querySelector('select')?.value || '';
        const value = item.querySelector('input.form-control')?.value || '';
        return {
          option: String(option).trim().toLowerCase(),
          value: String(value).trim(),
        };
      })
      .filter((variant) => variant.option && variant.value);
  }

  const previewTemplate = `<div class="dz-preview dz-file-preview">
<div class="dz-details">
  <div class="dz-thumbnail">
    <img data-dz-thumbnail>
    <span class="dz-nopreview">No preview</span>
    <div class="dz-success-mark"></div>
    <div class="dz-error-mark"></div>
    <div class="dz-error-message"><span data-dz-errormessage></span></div>
    <div class="progress">
      <div class="progress-bar progress-bar-primary" role="progressbar" aria-valuemin="0" aria-valuemax="100" data-dz-uploadprogress></div>
    </div>
  </div>
  <div class="dz-filename" data-dz-name></div>
  <div class="dz-size" data-dz-size></div>
</div>
</div>`;

  function showAlert(type, message) {
    const slot = $('#product-create-alert');
    if (!slot) return;

    const klass = type === 'success' ? 'alert-success' : type === 'warning' ? 'alert-warning' : type === 'info' ? 'alert-info' : 'alert-danger';
    slot.innerHTML = `<div class="alert ${klass} alert-dismissible" role="alert">
      ${escapeHtml(message)}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function setLoading(button, loading) {
    if (!button) return;
    button.disabled = loading;
    if (loading) {
      button.dataset.originalText = button.innerHTML;
      button.innerHTML = '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Saving...';
    } else if (button.dataset.originalText) {
      button.innerHTML = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }

  function normalizeStatus(action) {
    if (action === 'draft') return 'draft';

    const selected = valueOf('#status-org').toLowerCase();
    if (selected === 'inactive' || selected === 'archived') return 'archived';
    if (selected === 'scheduled' || selected === 'draft') return 'draft';

    return 'active';
  }

  function getTags() {
    if (productTagify && Array.isArray(productTagify.value)) {
      return productTagify.value.map((item) => item.value).filter(Boolean);
    }

    return valueOf('#ecommerce-product-tags')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  function getNumber(selector) {
    const raw = valueOf(selector);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function buildPayload(action, images) {
    const basePrice = getNumber('#ecommerce-product-price');
    const discountedPrice = getNumber('#ecommerce-product-discount-price');

    return {
      name: valueOf('#ecommerce-product-name'),
      sku: valueOf('#ecommerce-product-sku'),
      barcode: valueOf('#ecommerce-product-barcode'),
      description: descriptionEditor ? descriptionEditor.root.innerHTML : '',

      // In this template, base price is the compare-at price when discounted price exists.
      price: discountedPrice ?? basePrice,
      basePrice,
      discountedPrice,
      compareAtPrice: discountedPrice !== null ? basePrice : null,
      currency: valueOf('#currency', currentProduct?.currency || 'RWF') || currentProduct?.currency || 'RWF',
      stock: getNumber('#ecommerce-product-stock') ?? 0,
      status: normalizeStatus(action),

      category_id: valueOf('#category-org'),
      vendor: valueOf('#vendor'),
      collection: valueOf('#collection'),
      chargeTax: checkedOf('#price-charge-tax', true),
      productDate: valueOf('#date-input'),
      productIdType: valueOf('#product-id'),
      productId: valueOf('#product-id-1'),

      tags: getTags(),
      images,
      variants: getVariants(),
      identifiers: {
        skuGenerated: $('#ecommerce-product-sku')?.dataset.generated === 'true',
        barcodeGenerated: $('#ecommerce-product-barcode')?.dataset.generated === 'true',
        productIdGenerated: $('#product-id-1')?.dataset.generated === 'true'
      },
      metadata: {
        source: editProductId ? 'admin-product-edit-view' : 'admin-product-add-view',
        variants: getVariants(),
        identifiers: {
          skuGenerated: $('#ecommerce-product-sku')?.dataset.generated === 'true',
          barcodeGenerated: $('#ecommerce-product-barcode')?.dataset.generated === 'true',
          productIdGenerated: $('#product-id-1')?.dataset.generated === 'true'
        }
      }
    };
  }

  function validatePayload(payload) {
    const errors = [];

    if (!payload.name) errors.push('Product name is required.');
    if (!payload.sku) errors.push('SKU is required.');
    if (payload.price === null || payload.price === undefined || Number.isNaN(Number(payload.price))) {
      errors.push('Base price or discounted price is required.');
    }

    return errors;
  }

  function parseJsonMaybe(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;

    try {
      return JSON.parse(String(value));
    } catch {
      return { message: String(value) };
    }
  }

  function headerOf(xhr, name) {
    try {
      return xhr && typeof xhr.getResponseHeader === 'function' ? xhr.getResponseHeader(name) : '';
    } catch {
      return '';
    }
  }

  function normalizeProductImageUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;

    // Older responses/records may contain /storage/products/foo.jpg.
    // This project exposes linked public storage through /assets/images, so
    // normalize browser-facing URLs to /assets/images/products/foo.jpg.
    if (raw.startsWith(`${storageUrlPrefix}/`)) {
      return `${assetImageUrlPrefix}/${raw.slice(storageUrlPrefix.length + 1).replace(/^\/+/, '')}`;
    }

    if (raw.startsWith(`${assetImageUrlPrefix}/`)) return raw;

    const clean = raw.replace(/^\/+/, '');
    if (clean.startsWith('storage/')) return `${assetImageUrlPrefix}/${clean.slice('storage/'.length)}`;
    if (clean.startsWith('assets/images/')) return `/${clean}`;

    // Most upload payloads return path: products/file.jpg.
    return `${assetImageUrlPrefix}/${clean}`;
  }

  function publicUrlFromPath(path) {
    return normalizeProductImageUrl(path);
  }

  function extractUploadUrl(response, xhr) {
    const payload = parseJsonMaybe(response);
    const xhrPayload = !payload.url && xhr?.responseText ? parseJsonMaybe(xhr.responseText) : {};
    const body = payload.url || Object.keys(payload).length ? payload : xhrPayload;

    const direct =
      body?.url ||
      body?.location ||
      body?.Location ||
      body?.data?.url ||
      body?.data?.location ||
      body?.file?.url ||
      body?.file?.location ||
      body?.image?.url ||
      body?.image?.location ||
      body?.files?.[0]?.url ||
      body?.files?.[0]?.location ||
      headerOf(xhr, 'Location') ||
      headerOf(xhr, 'X-File-Url');

    if (direct) return { url: normalizeProductImageUrl(direct), payload: body };

    const pathValue =
      body?.path ||
      body?.data?.path ||
      body?.file?.path ||
      body?.image?.path ||
      body?.files?.[0]?.path;

    return { url: publicUrlFromPath(pathValue), payload: body };
  }

  async function uploadQueuedImage() {
    if (!productDropzone) return [];

    const accepted = productDropzone.getAcceptedFiles();
    if (!accepted.length) return [];

    const file = accepted[0];
    if (file._rawnodeUploadedUrl) {
      return [{ url: file._rawnodeUploadedUrl, alt: valueOf('#ecommerce-product-name') || file.name }];
    }

    const form = new FormData();
    form.append('file', file, file.name || 'product-image');

    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'same-origin',
      body: form,
    });

    const contentType = response.headers.get('content-type') || '';
    let payload;

    if (contentType.includes('application/json')) {
      payload = await response.json().catch(() => ({}));
    } else {
      const text = await response.text().catch(() => '');
      payload = parseJsonMaybe(text);
    }

    if (!response.ok || payload?.ok === false) {
      throw new Error(payload?.message || `Image upload failed (${response.status}).`);
    }

    const { url, payload: normalizedPayload } = extractUploadUrl(payload, {
      getResponseHeader(name) {
        return response.headers.get(name) || '';
      }
    });

    if (!url) {
      console.warn('[RawNode Product Upload] Upload response did not include a usable URL:', payload);
      throw new Error('Image uploaded, but the server did not return a URL.');
    }

    file._rawnodeUploadedUrl = url;
    file._rawnodeUploadPayload = normalizedPayload || payload;

    return [{
      url,
      alt: valueOf('#ecommerce-product-name') || file.name,
      filename: payload?.filename || payload?.file?.filename || payload?.data?.filename || file.name,
      path: payload?.path || payload?.file?.path || payload?.data?.path || null,
      disk: payload?.disk || payload?.file?.disk || payload?.data?.disk || null,
      contentType: payload?.contentType || payload?.mime || file.type || null,
      size: payload?.size || file.size || null,
    }];
  }

  function inlineProductPayload() {
    const script = document.querySelector('#rawnode-product-json');
    if (!script) return null;

    try {
      return JSON.parse(script.textContent || 'null');
    } catch (err) {
      console.warn('[RawNode Product Edit] Could not parse inline product payload:', err);
      return null;
    }
  }

  function resetDropzonePreview(images) {
    if (!productDropzone || !Array.isArray(images) || !images.length) return;

    productDropzone.removeAllFiles(true);
    const first = images.find((image) => image && (image.url || image.location || image.path));
    if (!first) return;

    const url = normalizeProductImageUrl(first.url || first.location || first.publicUrl || first.assetUrl || '') || publicUrlFromPath(first.path);
    const mock = {
      name: first.filename || first.name || 'Current product image',
      size: first.size || 12345,
      accepted: true,
      _rawnodeUploadedUrl: url,
      _rawnodeUploadPayload: first,
    };

    productDropzone.emit('addedfile', mock);
    productDropzone.emit('thumbnail', mock, url);
    productDropzone.emit('complete', mock);
    productDropzone.files.push(mock);
  }

  function setPageMode(product) {
    const isEdit = !!product;
    page.dataset.mode = isEdit ? 'edit' : 'create';

    const title = document.querySelector('[data-product-page-title]') || document.querySelector('.app-ecommerce h4');
    if (title) title.textContent = isEdit ? `Edit Product${product?.name ? `: ${product.name}` : ''}` : 'Add a new Product';

    const subtitle = document.querySelector('[data-product-page-subtitle]') || document.querySelector('.app-ecommerce p');
    if (subtitle) subtitle.textContent = isEdit ? 'Update product details, price, stock, category, and status.' : 'Create a product for your store.';

    const publishButton = $('#btn-publish-product');
    if (publishButton) publishButton.textContent = isEdit ? 'Update product' : 'Publish product';

    const draftButton = $('#btn-save-draft');
    if (draftButton) draftButton.textContent = isEdit ? 'Save as draft' : 'Save draft';
  }

  function prefillProduct(product) {
    if (!product) return;

    currentProduct = product;
    editProductId = product.id || product._id || editProductId;
    existingImages = Array.isArray(product.images) ? product.images : [];
    setPageMode(product);

    setValue('#ecommerce-product-name', product.name || '');
    setValue('#ecommerce-product-sku', product.sku || '');
    setValue('#ecommerce-product-barcode', product.barcode || product.metadata?.barcode || '');

    const basePrice = product.basePrice ?? (product.compareAtPrice && Number(product.compareAtPrice) > Number(product.price) ? product.compareAtPrice : product.price);
    const discountedPrice = product.discountedPrice ?? (product.compareAtPrice && Number(product.compareAtPrice) > Number(product.price) ? product.price : '');
    setValue('#ecommerce-product-price', basePrice ?? '');
    setValue('#ecommerce-product-discount-price', discountedPrice ?? '');
    setValue('#ecommerce-product-stock', product.stock ?? 0);
    setValue('#date-input', product.productDate || product.metadata?.productDate || '');
    setValue('#product-id-1', product.productId || product.metadata?.productId || '');

    setChecked('#price-charge-tax', product.chargeTax ?? product.metadata?.chargeTax ?? true);
    markGeneratedFieldsReadonly();

    setSelectValue('#status-org', product.status || 'draft');
    setSelectValue('#category-org', product.category_id || '');
    setSelectValue('#vendor', product.vendor || product.metadata?.vendor || '');
    setSelectValue('#collection', product.collection || product.metadata?.collection || '');
    setSelectValue('#product-id', product.productIdType || product.metadata?.productIdType || 'EAN');

    if (!product.sku || !product.metadata?.barcode || !product.metadata?.productId) syncGeneratedIdentifiers(false);

    if (descriptionEditor) {
      descriptionEditor.root.innerHTML = product.description || '';
    }

    const tags = Array.isArray(product.tags) ? product.tags : [];
    if (productTagify) {
      productTagify.removeAllTags();
      productTagify.addTags(tags);
    } else {
      setValue('#ecommerce-product-tags', tags.join(','));
    }

    resetDropzonePreview(existingImages);
    bindVariantInputs();
  }

  async function loadProductForEdit() {
    const inline = inlineProductPayload();
    if (inline && (inline.id || inline._id)) {
      prefillProduct(inline);
      return;
    }

    if (!editProductId) {
      setPageMode(null);
      return;
    }

    try {
      showAlert('info', 'Loading product for editing...');
      const response = await fetch(endpoint(showUrlTemplate, editProductId), {
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        }
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false || !result.product) {
        throw new Error(result.message || 'Could not load product for editing.');
      }

      prefillProduct(result.product);
      showAlert('success', 'Product loaded. You can edit it now.');
    } catch (err) {
      showAlert('danger', err.message || 'Could not load product for editing.');
    }
  }

  async function submitProduct(action, button) {
    setLoading(button, true);

    try {
      const uploadedImages = await uploadQueuedImage();
      const images = uploadedImages.length ? uploadedImages : existingImages;
      const payload = buildPayload(action, images);
      const errors = validatePayload(payload);

      if (errors.length) {
        showAlert('danger', errors.join(' '));
        return;
      }

      const isEdit = !!editProductId;
      const requestUrl = isEdit ? endpoint(updateUrlTemplate, editProductId) : storeUrl;
      const response = await fetch(requestUrl, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify(payload)
      });

      let result = {};
      const text = await response.text();
      if (text) {
        try { result = JSON.parse(text); } catch { result = { message: text }; }
      }

      if (!response.ok || result.ok === false) {
        throw new Error(result.message || (isEdit ? 'Product could not be updated.' : 'Product could not be created.'));
      }

      showAlert('success', result.message || (isEdit ? 'Product updated successfully.' : 'Product created successfully.'));

      const returnedProduct = result.product || null;
      if (returnedProduct) {
        editProductId = returnedProduct.id || returnedProduct._id || editProductId;
      }

      const redirect = result.redirect || (editProductId ? `/app-ecommerce-product-add?id=${encodeURIComponent(editProductId)}` : indexUrl);
      if (redirect) {
        window.setTimeout(() => {
          window.location.href = redirect;
        }, 550);
      }
    } catch (err) {
      showAlert('danger', err.message || (editProductId ? 'Product could not be updated.' : 'Product could not be created.'));
    } finally {
      setLoading(button, false);
    }
  }

  const commentEditor = document.querySelector('.comment-editor');
  if (commentEditor && window.Quill) {
    descriptionEditor = new Quill(commentEditor, {
      modules: { toolbar: '.comment-toolbar' },
      placeholder: 'Product Description',
      theme: 'snow'
    });
  }

  const dropzoneBasic = document.querySelector('#dropzone-basic');
  if (dropzoneBasic && window.Dropzone) {
    productDropzone = new Dropzone(dropzoneBasic, {
      url: dropzoneBasic.dataset.uploadUrl || uploadUrl,
      paramName: 'file',
      previewTemplate,
      parallelUploads: 1,
      uploadMultiple: false,
      autoProcessQueue: false,
      maxFilesize: 5,
      acceptedFiles: '.jpg,.jpeg,.png,.gif,.webp',
      addRemoveLinks: true,
      maxFiles: 1,
      headers: { 'X-Requested-With': 'XMLHttpRequest' }
    });

    productDropzone.on('addedfile', (file) => {
      if (productDropzone.files.length > 1) {
        const previous = productDropzone.files.find((candidate) => candidate !== file);
        if (previous) productDropzone.removeFile(previous);
      }
    });
  }

  const tagifyBasicEl = document.querySelector('#ecommerce-product-tags');
  if (tagifyBasicEl && window.Tagify) productTagify = new Tagify(tagifyBasicEl);

  const productDate = document.querySelector('.product-date');
  if (productDate && productDate.flatpickr) {
    productDate.flatpickr({ monthSelectorType: 'static', defaultDate: new Date() });
  }

  markGeneratedFieldsReadonly();
  bindVariantInputs();

  document.querySelector('#ecommerce-product-name')?.addEventListener('input', () => syncGeneratedIdentifiers(false));
  document.querySelector('#product-id')?.addEventListener('change', () => syncGeneratedIdentifiers(true));

  document.querySelector('#btn-save-draft')?.addEventListener('click', (event) => {
    submitProduct('draft', event.currentTarget);
  });

  document.querySelector('#btn-publish-product')?.addEventListener('click', (event) => {
    submitProduct('publish', event.currentTarget);
  });

  document.querySelector('#btn-discard-product')?.addEventListener('click', () => {
    window.location.href = indexUrl;
  });

  loadProductForEdit().then(() => syncGeneratedIdentifiers(false));
})();

// jQuery to handle the e-commerce product add/edit page
$(function () {
  var select2 = $('.select2');
  if (select2.length) {
    select2.each(function () {
      var $this = $(this);
      if (!$this.parent().hasClass('position-relative')) {
        $this.wrap('<div class="position-relative"></div>');
      }
      $this.select2({
        dropdownParent: $this.parent(),
        placeholder: $this.data('placeholder')
      });
    });
  }

  var formRepeater = $('.form-repeater');
  if (formRepeater.length) {
    var row = 2;
    var col = 1;
    formRepeater.on('submit', function (e) {
      e.preventDefault();
    });
    formRepeater.repeater({
      show: function () {
        var fromControl = $(this).find('.form-control, .form-select');
        var formLabel = $(this).find('.form-label');

        fromControl.each(function (i) {
          var id = 'form-repeater-' + row + '-' + col;
          $(fromControl[i]).attr('id', id);
          $(formLabel[i]).attr('for', id);
          col++;
        });

        row++;
        $(this).slideDown();
        bindVariantInputs(this);
        $('.select2-container').remove();
        $('.select2.form-select').select2({ placeholder: 'Placeholder text' });
        $('.select2-container').css('width', '100%');
        $('.form-repeater:first .form-select').select2({
          dropdownParent: $(this).parent(),
          placeholder: 'Placeholder text'
        });
        $('.position-relative .select2').each(function () {
          $(this).select2({ dropdownParent: $(this).closest('.position-relative') });
        });
      }
    });
  }
});