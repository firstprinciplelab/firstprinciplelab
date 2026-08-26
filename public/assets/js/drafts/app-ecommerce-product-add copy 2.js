/**
 * App eCommerce Add Product Script
 */
'use strict';

(function () {
  if (window.Dropzone) Dropzone.autoDiscover = false;

  const page = document.querySelector('#product-create-page') || document.querySelector('.app-ecommerce');
  if (!page) return;

  const storeUrl = page.dataset.storeUrl || '/admin/products';
  const uploadUrl = page.dataset.uploadUrl || '/admin/products/media';
  const indexUrl = page.dataset.indexUrl || '/admin/products';

  let descriptionEditor = null;
  let productDropzone = null;
  let productTagify = null;

  const $ = (selector) => document.querySelector(selector);
  const valueOf = (selector, fallback = '') => {
    const el = $(selector);
    return el ? String(el.value ?? '').trim() : fallback;
  };

  const checkedOf = (selector, fallback = false) => {
    const el = $(selector);
    return el ? !!el.checked : fallback;
  };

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

    const klass = type === 'success' ? 'alert-success' : type === 'warning' ? 'alert-warning' : 'alert-danger';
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

      // In the template, base price is the compare-at price when discounted price exists.
      price: discountedPrice ?? basePrice,
      basePrice,
      discountedPrice,
      compareAtPrice: discountedPrice !== null ? basePrice : null,
      currency: valueOf('#currency', 'USD') || 'USD',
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
      metadata: {
        source: 'admin-product-add-view'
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

  function publicUrlFromPath(path) {
    const clean = String(path || '').replace(/^\/+/, '');
    if (!clean) return '';
    if (/^https?:\/\//i.test(clean) || clean.startsWith('/')) return clean;
    return `/storage/${clean}`;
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

    if (direct) return { url: String(direct), payload: body };

    const pathValue =
      body?.path ||
      body?.data?.path ||
      body?.file?.path ||
      body?.image?.path ||
      body?.files?.[0]?.path;

    return { url: publicUrlFromPath(pathValue), payload: body };
  }

  function uploadQueuedImage() {
    if (!productDropzone) return Promise.resolve([]);

    const accepted = productDropzone.getAcceptedFiles();
    if (!accepted.length) return Promise.resolve([]);

    const file = accepted[0];
    if (file._rawnodeUploadedUrl) {
      return Promise.resolve([{ url: file._rawnodeUploadedUrl, alt: valueOf('#ecommerce-product-name') || file.name }]);
    }

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        if (typeof productDropzone.off === 'function') {
          productDropzone.off('success', onSuccess);
          productDropzone.off('error', onError);
        }
      };

      const onSuccess = (uploadedFile, response) => {
        if (uploadedFile !== file) return;
        cleanup();

        const xhr = uploadedFile.xhr || file.xhr || null;
        const { url, payload } = extractUploadUrl(response, xhr);

        if (!url) {
          console.warn('[RawNode Product Upload] Upload response did not include a usable URL:', response, xhr?.responseText);
          reject(new Error('Image uploaded, but the server did not return a URL.'));
          return;
        }

        file._rawnodeUploadedUrl = url;
        file._rawnodeUploadPayload = payload;

        resolve([{
          url,
          alt: valueOf('#ecommerce-product-name') || file.name,
          filename: payload?.filename || payload?.file?.filename || file.name,
          path: payload?.path || payload?.file?.path || null,
          disk: payload?.disk || payload?.file?.disk || null,
          contentType: payload?.contentType || file.type || null,
          size: payload?.size || file.size || null
        }]);
      };

      const onError = (uploadedFile, message, xhr) => {
        if (uploadedFile !== file) return;
        cleanup();

        let detail = message;
        if (xhr && xhr.responseText) {
          try { detail = JSON.parse(xhr.responseText).message || detail; } catch { detail = xhr.responseText; }
        }

        reject(new Error(detail || 'Image upload failed.'));
      };

      productDropzone.on('success', onSuccess);
      productDropzone.on('error', onError);
      productDropzone.processFile(file);
    });
  }

  async function submitProduct(action, button) {
    setLoading(button, true);

    try {
      const images = await uploadQueuedImage();
      const payload = buildPayload(action, images);
      const errors = validatePayload(payload);

      if (errors.length) {
        showAlert('danger', errors.join(' '));
        return;
      }

      const response = await fetch(storeUrl, {
        method: 'POST',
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
        throw new Error(result.message || 'Product could not be created.');
      }

      showAlert('success', result.message || 'Product created successfully.');

      const redirect = result.redirect || indexUrl;
      if (redirect) {
        window.setTimeout(() => {
          window.location.href = redirect;
        }, 550);
      }
    } catch (err) {
      showAlert('danger', err.message || 'Product could not be created.');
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
  }

  const tagifyBasicEl = document.querySelector('#ecommerce-product-tags');
  if (tagifyBasicEl && window.Tagify) productTagify = new Tagify(tagifyBasicEl);

  const productDate = document.querySelector('.product-date');
  if (productDate && productDate.flatpickr) {
    productDate.flatpickr({ monthSelectorType: 'static', defaultDate: new Date() });
  }

  document.querySelector('#btn-save-draft')?.addEventListener('click', (event) => {
    submitProduct('draft', event.currentTarget);
  });

  document.querySelector('#btn-publish-product')?.addEventListener('click', (event) => {
    submitProduct('publish', event.currentTarget);
  });

  document.querySelector('#btn-discard-product')?.addEventListener('click', () => {
    window.location.href = indexUrl;
  });
})();

// jQuery to handle the e-commerce product add page
$(function () {
  var select2 = $('.select2');
  if (select2.length) {
    select2.each(function () {
      var $this = $(this);
      $this.wrap('<div class="position-relative"></div>').select2({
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