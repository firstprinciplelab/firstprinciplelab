/**
 * App eCommerce Category List - RawMongo backed
 */
'use strict';

(function () {
  const page = document.querySelector('#category-list-page') || document.querySelector('.app-ecommerce-category');
  const tableEl = document.querySelector('.datatables-category-list');
  const form = document.getElementById('eCommerceCategoryListForm');
  const offcanvasEl = document.getElementById('offcanvasEcommerceCategoryList');
  const alertEl = document.getElementById('category-list-alert');
  const formAlertEl = document.getElementById('category-form-alert');
  const titleEl = document.getElementById('ecommerce-category-title');
  const slugEl = document.getElementById('ecommerce-category-slug');
  const fileEl = document.getElementById('ecommerce-category-image');
  const imageUrlEl = document.getElementById('ecommerce-category-image-url');
  const parentEl = document.getElementById('ecommerce-category-parent-category');
  const statusEl = document.getElementById('ecommerce-category-status');
  const categoryIdEl = document.getElementById('ecommerce-category-id');

  const categoriesUrl = page?.dataset.categoriesUrl || '/admin/categories/datatable';
  const storeUrl = page?.dataset.storeUrl || '/admin/categories';
  const showTemplate = page?.dataset.showUrl || '/admin/categories/:id';
  const updateTemplate = page?.dataset.updateUrl || '/admin/categories/:id';
  const statusTemplate = page?.dataset.statusUrl || '/admin/categories/:id/status';
  const deleteTemplate = page?.dataset.deleteUrl || '/admin/categories/:id';
  const uploadUrl = page?.dataset.uploadUrl || '/admin/categories/media';

  let categoryEditor = null;
  let dtCategory = null;

  function route(template, id) {
    return String(template).replace(':id', encodeURIComponent(id));
  }

  const checkPermission  = user => user && (user.role !=='staff' && user.role !=='customer');

  function escapeHtml(value) {
    return String(value ?? '').replace(/[<>&"]/g, function (c) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
    });
  }

  function stripHtml(value) {
    const div = document.createElement('div');
    div.innerHTML = String(value || '');
    return (div.textContent || div.innerText || '').trim();
  }

  function slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function categoryInitials(name) {
    return String(name || 'Category')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'CA';
  }

  function imageUrl(value) {
    const img = String(value || '').trim();
    if (!img) return '';
    if (/^https?:\/\//i.test(img) || img.startsWith('/')) return img;
    return `${window.assetsPath || '/assets/'}img/ecommerce-images/${img}`;
  }

  function renderAlert(target, type, message) {
    if (!target) return;

    target.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function showAlert(type, message, options = {}) {
    const formOnly = !!options.formOnly;
    const pageOnly = !!options.pageOnly;

    if (!formOnly) renderAlert(alertEl, type, message);
    if (!pageOnly) renderAlert(formAlertEl, type, message);
  }

  function clearAlert() {
    if (alertEl) alertEl.innerHTML = '';
    if (formAlertEl) formAlertEl.innerHTML = '';
  }

  function parseJsonMaybe(value) {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try { return JSON.parse(String(value)); } catch { return {}; }
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.headers || {})
      },
      ...options
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      const err = new Error(result.message || `Request failed with ${response.status}`);
      err.response = response;
      err.result = result;
      throw err;
    }

    return result;
  }

  async function uploadImageIfNeeded() {
    if (!fileEl || !fileEl.files || !fileEl.files.length) return imageUrlEl?.value || '';

    const formData = new FormData();
    formData.append('file', fileEl.files[0]);

    const response = await fetch(uploadUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: formData
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      throw new Error(result.message || 'Category image upload failed.');
    }

    const url = result.url || result.location || result.data?.url || result.file?.url || '';
    if (!url) throw new Error('Category image uploaded, but the server did not return a URL.');

    if (imageUrlEl) imageUrlEl.value = url;
    return url;
  }

  function formPayload(statusOverride = null) {
    const status = statusOverride || (statusEl?.value || 'active');
    const name = titleEl?.value?.trim() || '';
    const description = categoryEditor ? categoryEditor.root.innerHTML : '';

    return {
      name,
      categoryTitle: name,
      slug: slugEl?.value?.trim() || slugify(name),
      description,
      status,
      active: ['active', 'publish', 'published'].includes(String(status).toLowerCase()),
      parent_category_id: parentEl?.value || '',
      image: imageUrlEl?.value || ''
    };
  }

  function resetForm() {
    if (!form) return;
    form.reset();
    if (categoryIdEl) categoryIdEl.value = '';
    if (imageUrlEl) imageUrlEl.value = '';
    if (categoryEditor) categoryEditor.setContents([]);
    if (statusEl) statusEl.value = 'active';
    if (window.$) $('.select2').trigger('change');
    const label = document.getElementById('offcanvasEcommerceCategoryListLabel');
    if (label) label.textContent = 'Add Category';
  }

  function setFormFromRow(row) {
    if (!row) return;
    if (categoryIdEl) categoryIdEl.value = row.id || '';
    if (titleEl) titleEl.value = row.name || row.categories || '';
    if (slugEl) slugEl.value = row.slug || slugify(row.name || row.categories || '');
    if (imageUrlEl) imageUrlEl.value = row.image || row.cat_image || '';
    if (parentEl) parentEl.value = row.parent_category_id || '';
    if (statusEl) statusEl.value = row.active ? 'active' : 'inactive';
    if (categoryEditor) categoryEditor.root.innerHTML = row.description || row.category_detail || '';
    if (window.$) $('.select2').trigger('change');
    const label = document.getElementById('offcanvasEcommerceCategoryListLabel');
    if (label) label.textContent = 'Edit Category';
  }

  function fillParentOptions(rows) {
    if (!parentEl) return;
    const current = parentEl.value;
    const options = ['<option value="">No parent category</option>'];
    for (const row of rows || []) {
      options.push(`<option value="${escapeHtml(row.id)}">${escapeHtml(row.name || row.categories)}</option>`);
    }
    parentEl.innerHTML = options.join('');
    parentEl.value = current;
    if (window.$) $(parentEl).trigger('change');
  }

  function renderCategoryCell(full) {
    const name = full.categories || full.name || 'Untitled Category';
    const detail = stripHtml(full.category_detail || full.description || 'No description yet.');
    const img = imageUrl(full.cat_image || full.image);
    const output = img
      ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(name)}" class="rounded">`
      : `<span class="avatar-initial rounded-2 bg-label-primary">${escapeHtml(categoryInitials(name))}</span>`;

    return `<div class="d-flex align-items-center">
      <div class="avatar-wrapper me-3 rounded-2 bg-label-secondary">
        <div class="avatar">${output}</div>
      </div>
      <div class="d-flex flex-column justify-content-center">
        <span class="text-heading text-wrap fw-medium">${escapeHtml(name)}</span>
        <span class="text-truncate mb-0 d-none d-sm-block"><small>${escapeHtml(detail)}</small></span>
      </div>
    </div>`;
  }

  function renderStatus(row) {
    const status = String(row.status || '').toLowerCase();
    if (row.active || status === 'active' || status === 'published') return '<span class="badge bg-label-success">Published</span>';
    if (status === 'scheduled') return '<span class="badge bg-label-warning">Scheduled</span>';
    return '<span class="badge bg-label-secondary">Inactive</span>';
  }

  function reloadTable() {
    if (dtCategory?.ajax?.reload) {
      dtCategory.ajax.reload(null, false);
      return;
    }

    if (dtCategory && typeof dtCategory.ajax === 'function' && typeof dtCategory.ajax.reload === 'function') {
      dtCategory.ajax.reload(null, false);
      return;
    }

    loadCategoriesFallback();
  }

  function initEditor() {
    const commentEditor = document.querySelector('.comment-editor');
    if (commentEditor && window.Quill) {
      categoryEditor = new Quill(commentEditor, {
        modules: { toolbar: '.comment-toolbar' },
        placeholder: 'Write a category description...',
        theme: 'snow'
      });
    }
  }

  function initSelect2() {
    if (!window.$) return;
    const select2 = $('.select2');
    if (select2.length) {
      select2.each(function () {
        const $this = $(this);
        if (!$this.parent().hasClass('position-relative')) {
          $this.wrap('<div class="position-relative"></div>');
        }
        $this.select2({ dropdownParent: $this.parent(), placeholder: $this.data('placeholder') });
      });
    }
  }

  function normalizeCategoryResponse(json) {
    if (Array.isArray(json)) return { ok: true, data: json, summary: {} };
    if (!json || typeof json !== 'object') return { ok: true, data: [], summary: {} };
    if (json.ok === false) throw new Error(json.message || 'Could not load categories.');

    const data =
      Array.isArray(json.data) ? json.data :
      Array.isArray(json.categories) ? json.categories :
      Array.isArray(json.rows) ? json.rows :
      Array.isArray(json.result) ? json.result :
      [];

    return {
      ...json,
      data,
      summary: json.summary || {},
    };
  }

  function applyCategoryResponse(json) {
    const normalized = normalizeCategoryResponse(json);
    fillParentOptions(normalized.data || []);
    updateSummary(normalized.summary || {});
    return normalized.data || [];
  }

  function renderCategoryActions(full) {
    const id = escapeHtml(full.id);
    const productCount = Number(full.total_products || 0);
    const toggleLabel = full.active ? 'Disable' : 'Publish';
    const toggleIcon = full.active ? 'tabler-eye-off' : 'tabler-world-upload';

    return checkPermission(user)?  `<div class="d-flex align-items-center justify-content-lg-center gap-2 category-row-actions">
      <button type="button" class="btn btn-sm btn-label-primary btn-edit-category" data-id="${id}" title="Edit category">
        <i class="icon-base ti tabler-edit me-1"></i><span class="d-none d-xl-inline">Edit</span>
      </button>
      <button type="button" class="btn btn-sm btn-label-danger btn-delete-category" data-id="${id}" data-products="${productCount}" title="Delete category">
        <i class="icon-base ti tabler-trash me-1"></i><span class="d-none d-xl-inline">Delete</span>
      </button>
      <button type="button" class="btn btn-sm btn-icon btn-text-secondary rounded-pill dropdown-toggle hide-arrow" data-bs-toggle="dropdown" aria-expanded="false" title="More actions">
        <i class="icon-base ti tabler-dots-vertical icon-20px"></i>
      </button>
      <div class="dropdown-menu dropdown-menu-end m-0">
        <a href="/app-ecommerce-product-list?category=${encodeURIComponent(full.id)}" class="dropdown-item">
          <i class="icon-base ti tabler-packages me-2"></i>View Products
        </a>
        <a href="javascript:void(0);" class="dropdown-item btn-toggle-category" data-id="${id}" data-active="${full.active ? '0' : '1'}">
          <i class="icon-base ti ${toggleIcon} me-2"></i>${toggleLabel}
        </a>
        <a href="javascript:void(0);" class="dropdown-item text-danger btn-force-delete-category" data-id="${id}" data-products="${productCount}">
          <i class="icon-base ti tabler-trash-x me-2"></i>Delete permanently
        </a>
      </div>
    </div>`: `<div class="d-flex align-items-center justify-content-lg-center gap-2 category-row-actions">
      <button type="button" class="btn btn-sm btn-label-primary btn-edit-category" data-id="${id}" title="Edit category" disabled>
        <i class="icon-base ti tabler-edit me-1"></i><span class="d-none d-xl-inline">Edit</span>
      </button>
      <button type="button" class="btn btn-sm btn-label-danger btn-delete-category" data-id="${id}" data-products="${productCount}" title="Delete category" disabled>
        <i class="icon-base ti tabler-trash me-1"></i><span class="d-none d-xl-inline">Delete</span>
      </button>
      <button type="button" class="btn btn-sm btn-icon btn-text-secondary rounded-pill dropdown-toggle hide-arrow" data-bs-toggle="dropdown" aria-expanded="false" title="More actions" disabled>
        <i class="icon-base ti tabler-dots-vertical icon-20px"></i>
      </button>
      
    </div>` ;
  }

  function renderFallbackRow(row) {
    return `<tr>
      <td></td>
      <td><input type="checkbox" class="dt-checkboxes form-check-input" value="${escapeHtml(row.id)}"></td>
      <td>${renderCategoryCell(row)}</td>
      <td class="text-sm-end">
        <div class="text-sm-end">
          <span class="fw-medium">${Number(row.total_products || 0).toLocaleString()}</span>
          <div class="small text-muted">Stock ${Number(row.total_stock || 0).toLocaleString()}</div>
        </div>
      </td>
      <td class="text-sm-end">
        <div class="text-sm-end">
          <span class="fw-medium">${escapeHtml(row.total_earnings || 'RWF 0')}</span>
          <div class="small text-muted">Inventory ${escapeHtml(row.inventory_value_label || 'RWF 0')}</div>
        </div>
      </td>
      <td>${renderStatus(row)}</td>
      <td>${renderCategoryActions(row)}</td>
    </tr>`;
  }

  function renderFallbackTable(rows) {
    if (!tableEl) return;

    let tbody = tableEl.querySelector('tbody');
    if (!tbody) {
      tbody = document.createElement('tbody');
      tableEl.appendChild(tbody);
    }

    if (!rows.length) {
      tbody.innerHTML = `<tr>
        <td colspan="7" class="text-center py-8">
          <div class="text-muted">No categories found yet.</div>
        </td>
      </tr>`;
      return;
    }

    tbody.innerHTML = rows.map(renderFallbackRow).join('');
  }

  async function loadCategoriesFallback() {
    if (!tableEl) return;

    try {
      const json = await requestJson(categoriesUrl, {
        method: 'GET',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache'
        }
      });
      const rows = applyCategoryResponse(json);
      renderFallbackTable(rows);
    } catch (err) {
      console.error('[RawNode Category] category fallback load failed:', err.result || err);
      renderFallbackTable([]);
      showAlert('danger', err.message || 'Could not load categories.');
    }
  }

  function categoryAjaxError(xhr, textStatus, errorThrown) {
    const message =
      xhr?.responseJSON?.message ||
      xhr?.responseText?.slice?.(0, 180) ||
      errorThrown ||
      textStatus ||
      'Could not load categories.';

    console.error('[RawNode Category] DataTable Ajax failed:', {
      status: xhr?.status,
      textStatus,
      errorThrown,
      message
    });

    showAlert('danger', `Could not load categories: ${message}`);
    loadCategoriesFallback();
  }

  function dataTableAjaxOptions() {
    return {
      url: categoriesUrl,
      cache: false,
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache'
      },
      dataSrc: function (json) {
        return applyCategoryResponse(json);
      },
      error: categoryAjaxError
    };
  }

  function initTable() {
    if (!tableEl) return;

    const hasV2Constructor = typeof window.DataTable === 'function';

    if (!hasV2Constructor && !(window.$ && $.fn && $.fn.DataTable)) {
      showAlert('warning', 'DataTables did not load. Showing a simple category table instead.');
      loadCategoriesFallback();
      return;
    }

    const commonColumnDefs = [
      {
        className: 'control',
        searchable: false,
        orderable: false,
        responsivePriority: 1,
        targets: 0,
        render: function () { return ''; }
      },
      {
        targets: 1,
        orderable: false,
        searchable: false,
        responsivePriority: 4,
        checkboxes: true,
        render: function () { return '<input type="checkbox" class="dt-checkboxes form-check-input">'; },
        checkboxes: { selectAllRender: '<input type="checkbox" class="form-check-input">' }
      },
      {
        targets: 2,
        responsivePriority: 2,
        render: function (data, type, full) { return renderCategoryCell(full); }
      },
      {
        targets: 3,
        responsivePriority: 3,
        render: function (data, type, full) {
          return `<div class="text-sm-end"><span class="fw-medium">${Number(full.total_products || 0).toLocaleString()}</span><div class="small text-muted">Stock ${Number(full.total_stock || 0).toLocaleString()}</div></div>`;
        }
      },
      {
        targets: 4,
        orderable: false,
        render: function (data, type, full) {
          return `<div class="text-sm-end"><span class="fw-medium">${escapeHtml(full.total_earnings || 'RWF 0')}</span><div class="small text-muted">Inventory ${escapeHtml(full.inventory_value_label || 'RWF 0')}</div></div>`;
        }
      },
      {
        targets: 5,
        render: function (data, type, full) { return renderStatus(full); }
      },
      {
        targets: -1,
        title: 'Actions',
        searchable: false,
        orderable: false,
        render: function (data, type, full) {
          return renderCategoryActions(full);
        }
      }
    ];

    const commonColumns = [
      { data: 'id' },
      { data: 'id', orderable: false },
      { data: 'categories' },
      { data: 'total_products' },
      { data: 'total_earnings' },
      { data: 'active' },
      { data: 'id' }
    ];

    if (hasV2Constructor) {
      dtCategory = new DataTable(tableEl, {
        ajax: dataTableAjaxOptions(),
        columns: commonColumns,
        columnDefs: commonColumnDefs,
        order: [[2, 'asc']],
        displayLength: 7,
        layout: {
          topStart: {
            rowClass: 'row m-3 my-0 justify-content-between',
            features: [{ search: { placeholder: 'Search Category', text: '_INPUT_' } }]
          },
          topEnd: {
            rowClass: 'row m-3 my-0 justify-content-between',
            features: {
              pageLength: { menu: [7, 10, 25, 50, 100], text: '_MENU_' },
              buttons: [
                {
                  text: checkPermission(user) ? `<i class="icon-base ti tabler-plus icon-16px me-0 me-sm-2"></i><span class="d-none d-sm-inline-block">Add Category</span>`: '',
                  className: checkPermission(user) ? 'add-new btn btn-primary': 'd-none',
                  attr: { 'data-bs-toggle': 'offcanvas', 'data-bs-target': '#offcanvasEcommerceCategoryList' },
                  action: function () { resetForm(); clearAlert(); }
                }
              ]
            }
          },
          bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
          bottomEnd: 'paging'
        },
        language: {
          paginate: {
            next: '<i class="icon-base ti tabler-chevron-right scaleX-n1-rtl icon-18px"></i>',
            previous: '<i class="icon-base ti tabler-chevron-left scaleX-n1-rtl icon-18px"></i>',
            first: '<i class="icon-base ti tabler-chevrons-left scaleX-n1-rtl icon-18px"></i>',
            last: '<i class="icon-base ti tabler-chevrons-right scaleX-n1-rtl icon-18px"></i>'
          }
        },
        responsive: window.DataTable?.Responsive ? {
          details: {
            display: window.DataTable.Responsive.display.modal({
              header: function (row) { return 'Details of ' + (row.data().categories || row.data().name || 'Category'); }
            }),
            type: 'column',
            renderer: function (api, rowIdx, columns) {
              const data = columns.map(function (col) {
                return col.title !== '' ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>` : '';
              }).join('');
              if (!data) return false;
              const div = document.createElement('div');
              div.classList.add('table-responsive');
              const table = document.createElement('table');
              table.classList.add('table');
              table.innerHTML = `<tbody>${data}</tbody>`;
              div.appendChild(table);
              return div;
            }
          }
        } : undefined
      });
    } else {
      dtCategory = $(tableEl).DataTable({
        ajax: dataTableAjaxOptions(),
        columns: commonColumns,
        columnDefs: commonColumnDefs,
        order: [[2, 'asc']],
        pageLength: 7,
        lengthMenu: [7, 10, 25, 50, 100],
        dom: '<"row m-3 my-0 justify-content-between"<"col-md-6"f><"col-md-6 text-md-end"B>>t<"row mx-3 justify-content-between"<"col-md-6"i><"col-md-6"p>>',
        buttons: [
          {
            text: `<i class="icon-base ti tabler-plus icon-16px me-0 me-sm-2"></i><span class="d-none d-sm-inline-block">Add Category</span>`,
            className: 'add-new btn btn-primary',
            action: function () {
              resetForm();
              clearAlert();
              window.bootstrap?.Offcanvas?.getOrCreateInstance(offcanvasEl)?.show();
            }
          }
        ],
        language: {
          search: '',
          searchPlaceholder: 'Search Category'
        }
      });
    }

    setTimeout(cleanupDataTableClasses, 100);
  }

  function updateSummary(summary) {
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    set('category-summary-total', Number(summary.total || 0).toLocaleString());
    set('category-summary-active', Number(summary.active || 0).toLocaleString());
    set('category-summary-products', Number(summary.products || 0).toLocaleString());
    set('category-summary-revenue', new Intl.NumberFormat('en-RW', { style: 'currency', currency: 'RWF', maximumFractionDigits: 0 }).format(Number(summary.revenue || 0)));
  }

  function cleanupDataTableClasses() {
    const elementsToModify = [
      { selector: '.dt-buttons .btn', classToRemove: 'btn-secondary' },
      { selector: '.dt-buttons.btn-group', classToAdd: 'mb-md-0 mb-6' },
      { selector: '.dt-search .form-control', classToRemove: 'form-control-sm', classToAdd: 'ms-0' },
      { selector: '.dt-search', classToAdd: 'mb-0 mb-md-6' },
      { selector: '.dt-length .form-select', classToRemove: 'form-select-sm' },
      { selector: '.dt-layout-table', classToRemove: 'row mt-2', classToAdd: 'border-top' },
      { selector: '.dt-layout-end', classToAdd: 'gap-md-2 gap-0 mt-0' },
      { selector: '.dt-layout-start', classToAdd: 'mt-0' },
      { selector: '.dt-layout-full', classToRemove: 'col-md col-12', classToAdd: 'table-responsive' }
    ];

    elementsToModify.forEach(({ selector, classToRemove, classToAdd }) => {
      document.querySelectorAll(selector).forEach(element => {
        if (classToRemove) classToRemove.split(' ').forEach(className => element.classList.remove(className));
        if (classToAdd) classToAdd.split(' ').forEach(className => element.classList.add(className));
      });
    });
  }

  async function openCategoryEditor(id) {
    if (!id) return;

    try {
      const result = await requestJson(route(showTemplate, id));
      setFormFromRow(result.row || result.category);
      clearAlert();
      window.bootstrap?.Offcanvas?.getOrCreateInstance(offcanvasEl)?.show();
    } catch (err) {
      console.error('[RawNode Category] load for edit failed:', err.result || err);
      showAlert('danger', err.message || 'Could not load category for editing.');
    }
  }

  async function disableCategory(id) {
    if (!id) return;
    if (!window.confirm('Disable this category? Products stay untouched.')) return;

    try {
      await requestJson(route(statusTemplate, id), { method: 'PATCH', body: JSON.stringify({ active: false }) });
      showAlert('success', 'Category disabled.');
      reloadTable();
    } catch (err) {
      console.error('[RawNode Category] disable failed:', err.result || err);
      showAlert('danger', err.message || 'Could not disable category.');
    }
  }

  async function deleteCategoryPermanently(id, productCount = 0) {
    if (!id) return;

    const count = Number(productCount || 0);
    const warning = count > 0
      ? `This category has ${count.toLocaleString()} product(s). Permanent deletion may be blocked until products are moved. Continue?`
      : 'Permanently delete this category? This cannot be undone.';

    if (!window.confirm(warning)) return;

    try {
      await requestJson(`${route(deleteTemplate, id)}?force=1`, { method: 'DELETE' });
      showAlert('success', 'Category deleted.');
      reloadTable();
    } catch (err) {
      console.error('[RawNode Category] permanent delete failed:', err.result || err);
      showAlert('danger', err.message || 'Could not permanently delete category. If products still use it, move those products first.');
    }
  }

  function bindActions() {
    document.addEventListener('click', async function (event) {
      const edit = event.target.closest('.btn-edit-category');
      const toggle = event.target.closest('.btn-toggle-category');
      const del = event.target.closest('.btn-delete-category');
      const forceDel = event.target.closest('.btn-force-delete-category');

      if (edit) {
        event.preventDefault();
        await openCategoryEditor(edit.dataset.id);
        return;
      }

      if (toggle) {
        event.preventDefault();
        const id = toggle.dataset.id;
        const active = toggle.dataset.active === '1';
        try {
          await requestJson(route(statusTemplate, id), { method: 'PATCH', body: JSON.stringify({ active }) });
          showAlert('success', active ? 'Category published.' : 'Category disabled.');
          reloadTable();
        } catch (err) {
          console.error('[RawNode Category] status update failed:', err.result || err);
          showAlert('danger', err.message || 'Could not update category.');
        }
        return;
      }

      if (forceDel) {
        event.preventDefault();
        await deleteCategoryPermanently(forceDel.dataset.id, forceDel.dataset.products);
        return;
      }

      if (del) {
        event.preventDefault();
        await disableCategory(del.dataset.id);
        return;
      }
    });

    if (titleEl && slugEl) {
      titleEl.addEventListener('input', function () {
        if (!slugEl.value || slugEl.dataset.touched !== '1') slugEl.value = slugify(titleEl.value);
      });
      slugEl.addEventListener('input', function () {
        slugEl.dataset.touched = '1';
        slugEl.value = slugify(slugEl.value);
      });
    }
  }

  function clearInlineErrors() {
    if (!form) return;
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('[data-category-error]').forEach((el) => el.remove());
  }

  function showInlineError(input, message) {
    if (!input) return;

    input.classList.add('is-invalid');

    const error = document.createElement('div');
    error.className = 'invalid-feedback d-block';
    error.dataset.categoryError = '1';
    error.textContent = message;

    const parent = input.closest('.form-control-validation') || input.closest('.mb-6') || input.parentNode;
    parent?.appendChild(error);
  }

  function validateCategoryFormBasic() {
    clearInlineErrors();

    let valid = true;

    if (!titleEl?.value?.trim()) {
      valid = false;
      showInlineError(titleEl, 'Please enter category title');
    }

    if (!slugEl?.value?.trim()) {
      if (titleEl?.value?.trim()) slugEl.value = slugify(titleEl.value);
    }

    if (!slugEl?.value?.trim()) {
      valid = false;
      showInlineError(slugEl, 'Please enter slug');
    }

    return valid ? 'Valid' : 'Invalid';
  }

  async function submitCategoryForm(event, fv = null) {
    event.preventDefault();
    event.stopPropagation();
    clearAlert();

    const status = fv ? await fv.validate() : validateCategoryFormBasic();
    if (status !== 'Valid') return;

    const submit = form.querySelector('[type="submit"]');
    const original = submit?.innerHTML;
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = 'Saving...';
    }

    try {
      const image = await uploadImageIfNeeded();
      if (imageUrlEl) imageUrlEl.value = image;

      const id = categoryIdEl?.value || '';
      const url = id ? route(updateTemplate, id) : storeUrl;
      const method = id ? 'PATCH' : 'POST';
      const payload = formPayload();

      console.info('[RawNode Category] saving', { method, url, payload });

      const result = await requestJson(url, { method, body: JSON.stringify(payload) });

      showAlert('success', result.message || (id ? 'Category updated.' : 'Category created.'));
      window.bootstrap?.Offcanvas?.getOrCreateInstance(offcanvasEl)?.hide();
      resetForm();
      reloadTable();
    } catch (err) {
      console.error('[RawNode Category] save failed:', err.result || err);
      showAlert('danger', err.message || 'Could not save category. Check the browser console/network tab for details.');
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = original;
      }
    }
  }

  function initValidation() {
    if (!form) return;

    // Always bind a native submit handler. FormValidation is optional DX sugar,
    // not a dependency for saving the category.
    let fv = null;

    if (window.FormValidation) {
      try {
        fv = FormValidation.formValidation(form, {
          fields: {
            categoryTitle: { validators: { notEmpty: { message: 'Please enter category title' } } },
            slug: { validators: { notEmpty: { message: 'Please enter slug' } } }
          },
          plugins: {
            trigger: new FormValidation.plugins.Trigger(),
            bootstrap5: new FormValidation.plugins.Bootstrap5({
              eleValidClass: 'is-valid',
              rowSelector: function () { return '.form-control-validation'; }
            }),
            autoFocus: new FormValidation.plugins.AutoFocus()
          }
        });
      } catch (err) {
        console.warn('[RawNode Category] FormValidation unavailable/faulted. Falling back to native validation.', err);
        fv = null;
      }
    }

    form.addEventListener('submit', function (event) {
      submitCategoryForm(event, fv);
    });

    // Defensive: some Vuexy/FormValidation/Button integrations swallow submit.
    // This ensures the actual Save button always triggers our handler.
    const saveButton = document.getElementById('btn-save-category') || form.querySelector('.data-submit');
    saveButton?.addEventListener('click', function (event) {
      event.preventDefault();
      form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initEditor();
    initSelect2();
    initTable();
    bindActions();
    initValidation();
  });
})();