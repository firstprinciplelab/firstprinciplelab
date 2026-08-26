/**
 * app-ecommerce-product-list
 * RawNode + RawMongo backed Vuexy product list.
 */
'use strict';

(function () {
  document.addEventListener('DOMContentLoaded', function () {
   
    const page = document.querySelector('#product-list-page');
    const tableEl = document.querySelector('.datatables-products');

    if (!tableEl || typeof DataTable === 'undefined') return;

    const productsUrl = page?.dataset.productsUrl || '/admin/products/datatable';
    const createUrl = page?.dataset.createUrl || '/app-ecommerce-product-add';

    const cfg = window.config || { colors: {} };
    const borderColor = cfg.colors?.borderColor || '#e5e7eb';
    const bodyBg = cfg.colors?.bodyBg || '#fff';
    const headingColor = cfg.colors?.headingColor || '#111827';

    const statusObj = {
      active: { title: 'Published', class: 'bg-label-success' },
      draft: { title: 'Scheduled', class: 'bg-label-warning' },
      archived: { title: 'Inactive', class: 'bg-label-danger' }
    };

    const stockObj = {
      in_stock: { title: 'In Stock', class: 'text-success' },
      out_of_stock: { title: 'Out of Stock', class: 'text-danger' }
    };

    const categoryIconObj = {
      Household: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-warning me-4"><i class="icon-base ti tabler-home-2 icon-18px"></i></span>',
      Office: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-info me-4"><i class="icon-base ti tabler-briefcase icon-18px"></i></span>',
      Electronics: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-danger me-4"><i class="icon-base ti tabler-device-mobile icon-18px"></i></span>',
      Shoes: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-success me-4"><i class="icon-base ti tabler-shoe icon-18px"></i></span>',
      Accessories: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-secondary me-4"><i class="icon-base ti tabler-device-watch icon-18px"></i></span>',
      Game: '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-primary me-4"><i class="icon-base ti tabler-device-gamepad-2 icon-18px"></i></span>'
    };


     const checkPermission  = user => user && (user.role !=='staff' && user.role !=='customer');

    function escapeHtml(value) {
      return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    function productInitials(name) {
      const text = String(name || 'Product').trim();
      const matches = text.match(/\b\w/g) || [];
      return matches.slice(0, 2).join('').toUpperCase() || 'P';
    }

    function safeImageUrl(url) {
      const value = String(url || '').trim();
      if (!value) return '';
      if (/^(https?:)?\/\//i.test(value) || value.startsWith('/') || value.startsWith('data:image/')) return value;
      return `/${value.replace(/^\/+/, '')}`;
    }

    function updateText(selector, value) {
      const el = document.querySelector(selector);
      if (el) el.textContent = Number(value || 0).toLocaleString();
    }

    function updateSummary(summary) {
      updateText('#products-total-count', summary?.total);
      updateText('#products-active-count', summary?.active);
      updateText('#products-draft-count', summary?.draft);
      updateText('#products-out-count', summary?.outOfStock);
    }

    function parseResponseJson(response) {
      if (!response.ok) {
        return response.text().then(text => {
          let message = text || `Request failed (${response.status})`;
          try { message = JSON.parse(text).message || message; } catch {}
          throw new Error(message);
        });
      }
      return response.json();
    }

    async function patchJson(url, payload) {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify(payload || {})
      });

      return parseResponseJson(response);
    }

    async function deleteJson(url) {
      const response = await fetch(url, {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        }
      });

      return parseResponseJson(response);
    }

    const dt_products = new DataTable(tableEl, {
      ajax: {
        url: productsUrl,
        dataSrc: function (json) {
          updateSummary(json.summary || {});
          return Array.isArray(json.data) ? json.data : [];
        }
      },
      columns: [
        { data: 'id' },
        { data: 'id', orderable: false, render: DataTable.render.select() },
        { data: 'product_name' },
        { data: 'category' },
        { data: 'stock_label' },
        { data: 'sku' },
        { data: 'price' },
        { data: 'qty' },
        { data: 'status_label' },
        { data: 'id' }
      ],
      columnDefs: [
        {
          className: 'control',
          searchable: false,
          orderable: false,
          responsivePriority: 2,
          targets: 0,
          render: function () { return ''; }
        },
        {
          targets: 1,
          orderable: false,
          searchable: false,
          responsivePriority: 3,
          checkboxes: true,
          render: function () {
            return '<input type="checkbox" class="dt-checkboxes form-check-input">';
          },
          checkboxes: {
            selectAllRender: '<input type="checkbox" class="form-check-input">'
          }
        },
        {
          targets: 2,
          responsivePriority: 1,
          render: function (data, type, full) {
            const name = escapeHtml(full.product_name || 'Untitled Product');
            const brand = escapeHtml(full.product_brand || 'Mama Africa VIP');
            const image = safeImageUrl(full.image_url || full.image);

            let output;
            if (image) {
              output = `<img src="${escapeHtml(image)}" alt="${name}" class="rounded" loading="lazy">`;
            } else {
              output = `<span class="avatar-initial rounded-2 bg-label-primary">${escapeHtml(productInitials(name))}</span>`;
            }

            return `
              <div class="d-flex justify-content-start align-items-center product-name">
                <div class="avatar-wrapper">
                  <div class="avatar avatar me-2 me-sm-4 rounded-2 bg-label-secondary">${output}</div>
                </div>
                <div class="d-flex flex-column">
                  <h6 class="text-nowrap mb-0">${name}</h6>
                  <small class="text-truncate d-none d-sm-block">${brand}</small>
                </div>
              </div>
            `;
          }
        },
        {
          targets: 3,
          responsivePriority: 5,
          render: function (data, type, full) {
            const category = full.category || 'Uncategorized';
            if (type !== 'display') return category;
            const icon = categoryIconObj[category] || '<span class="w-px-30 h-px-30 rounded-circle d-flex justify-content-center align-items-center bg-label-secondary me-4"><i class="icon-base ti tabler-category icon-18px"></i></span>';
            return `<span class="text-truncate d-flex align-items-center text-heading">${icon}${escapeHtml(category)}</span>`;
          }
        },
        {
          targets: 4,
          orderable: false,
          responsivePriority: 3,
          render: function (data, type, full) {
            const stockKey = full.stock === 'in_stock' || full.in_stock ? 'in_stock' : 'out_of_stock';
            const checked = stockKey === 'in_stock' ? 'checked' : '';
            const label = stockObj[stockKey].title;

            if (type !== 'display') return label;

            return checkPermission(user) ?`
              <span class="text-truncate d-flex align-items-center gap-2">
                <label class="switch switch-primary switch-sm mb-0">
                  <input type="checkbox" class="switch-input js-product-stock" data-id="${escapeHtml(full.id)}" ${checked}>
                  <span class="switch-toggle-slider">
                    <span class="switch-on"></span>
                    <span class="switch-off"></span>
                  </span>
                </label>
                <span class="d-none">${label}</span>
              </span>`: `<span class="text-truncate d-flex align-items-center gap-2">
                <label class="switch switch-primary switch-sm mb-0">
                  <input type="checkbox" class="switch-input js-product-stock" data-id="${escapeHtml(full.id)}" ${checked} disabled>
                  <span class="switch-toggle-slider">
                    <span class="switch-on"></span>
                    <span class="switch-off"></span>
                  </span>
                </label>
                <span class="d-none">${label}</span>
              </span>`;
          }
        },
        {
          targets: 5,
          render: function (data, type, full) {
            return `<span>${escapeHtml(full.sku || '')}</span>`;
          }
        },
        {
          targets: 6,
          render: function (data, type, full) {
            return `<span>${escapeHtml(full.price || '')}</span>`;
          }
        },
        {
          targets: 7,
          responsivePriority: 4,
          render: function (data, type, full) {
            return `<span>${Number(full.qty || 0).toLocaleString()}</span>`;
          }
        },
        {
          targets: -2,
          render: function (data, type, full) {
            const status = full.status || 'draft';
            const meta = statusObj[status] || statusObj.draft;
            if (type !== 'display') return meta.title;
            return `<span class="badge ${meta.class} text-capitalized">${meta.title}</span>`;
          }
        },
        {
          targets: -1,
          title: 'Actions',
          searchable: false,
          orderable: false,
          render: function (data, type, full) {
            const id = escapeHtml(full.id);
            return checkPermission(user) ? `
              <div class="d-inline-block text-nowrap">
                <a href="/app-ecommerce-product-add?id=${id}" class="btn btn-text-secondary rounded-pill waves-effect btn-icon" title="Edit">
                  <i class="icon-base ti tabler-edit icon-22px"></i>
                </a>
                <button type="button" class="btn btn-text-secondary rounded-pill waves-effect btn-icon dropdown-toggle hide-arrow" data-bs-toggle="dropdown">
                  <i class="icon-base ti tabler-dots-vertical icon-22px"></i>
                </button>
                <div class="dropdown-menu dropdown-menu-end m-0">
                  <a href="javascript:void(0);" class="dropdown-item js-product-view" data-id="${id}" >View</a>
                  <a href="javascript:void(0);" class="dropdown-item js-product-delete text-danger" data-id="${id}">Delete</a>
                </div>
              </div>`: `<div class="d-inline-block text-nowrap">
                <button type="button" class="btn btn-text-secondary rounded-pill waves-effect btn-icon dropdown-toggle hide-arrow" data-bs-toggle="dropdown" disabled>
                  <i class="icon-base ti tabler-dots-vertical icon-22px"></i>
                </button>
              </div>`;
          }
        }
      ],
      select: {
        style: 'multi',
        selector: 'td:nth-child(2)'
      },
      order: [2, 'asc'],
      displayLength: 7,
      layout: {
        topStart: {
          rowClass: 'card-header d-flex border-top rounded-0 flex-wrap py-0 flex-column flex-md-row align-items-start',
          features: [
            {
              search: {
                className: 'me-5 ms-n4 pe-5 mb-n6 mb-md-0',
                placeholder: 'Search Product',
                text: '_INPUT_'
              }
            }
          ]
        },
        topEnd: {
          rowClass: 'row m-3 my-0 justify-content-between',
          features: [
            {
              pageLength: { menu: [7, 10, 25, 50, 100], text: '_MENU_' },
              buttons: [
                {
                  extend: 'collection',
                  className:checkPermission(user) ? 'btn btn-label-secondary dropdown-toggle me-4': 'd-none',
                  text: checkPermission(user) ? '<span class="d-flex align-items-center gap-1"><i class="icon-base ti tabler-upload icon-xs"></i> <span class="d-none d-sm-inline-block">Export</span></span>': '',
                  buttons: checkPermission(user) ? [
                    { extend: 'print', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-printer me-1"></i>Print</span>', exportOptions: { columns: [2, 3, 5, 6, 7, 8] } },
                    { extend: 'csv', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-file me-1"></i>Csv</span>', exportOptions: { columns: [2, 3, 5, 6, 7, 8] } },
                    { extend: 'excel', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-upload me-1"></i>Excel</span>', exportOptions: { columns: [2, 3, 5, 6, 7, 8] } },
                    { extend: 'pdf', text: '<span class="d-flex align-items-center"><i class="icon-base ti tabler-file-text me-1"></i>Pdf</span>', exportOptions: { columns: [2, 3, 5, 6, 7, 8] } },
                    { extend: 'copy', text: '<i class="icon-base ti tabler-copy me-1"></i>Copy', exportOptions: { columns: [2, 3, 5, 6, 7, 8] } }
                  ]: ''
                },
                {
                  text: checkPermission(user) ? '<i class="icon-base ti tabler-plus me-0 me-sm-1 icon-16px"></i><span class="d-none d-sm-inline-block">Add Product</span>': '',
                  className: checkPermission(user) ? 'add-new btn btn-primary': 'd-none',
                  action: function () { window.location.href = createUrl; }
                }
              ]
            }
          ]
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
      responsive: {
        details: {
          display: DataTable.Responsive.display.modal({
            header: function (row) {
              const data = row.data();
              return 'Details of ' + (data.product_name || 'Product');
            }
          }),
          type: 'column',
          renderer: function (api, rowIdx, columns) {
            const data = columns
              .map(function (col) {
                return col.title !== ''
                  ? `<tr data-dt-row="${col.rowIndex}" data-dt-column="${col.columnIndex}"><td>${col.title}:</td><td>${col.data}</td></tr>`
                  : '';
              })
              .join('');

            if (!data) return false;
            const div = document.createElement('div');
            div.classList.add('table-responsive');
            const table = document.createElement('table');
            table.classList.add('table');
            const tbody = document.createElement('tbody');
            tbody.innerHTML = data;
            table.appendChild(tbody);
            div.appendChild(table);
            return div;
          }
        }
      },
      initComplete: function () {
        const api = this.api();

        function addColumnFilter(columnIndex, containerSelector, id, label) {
          const container = document.querySelector(containerSelector);
          if (!container) return;

          const column = api.column(columnIndex);
          const select = document.createElement('select');
          select.id = id;
          select.className = 'form-select text-capitalize';
          select.innerHTML = `<option value="">${label}</option>`;
          container.innerHTML = '';
          container.appendChild(select);

          const values = new Set();
          column.data().each(function (d) {
            const value = String(d || '').trim();
            if (value) values.add(value);
          });

          [...values].sort().forEach(function (value) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
          });

          select.addEventListener('change', function () {
            const escaped = select.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const val = select.value ? `^${escaped}$` : '';
            column.search(val, true, false).draw();
          });
        }

        addColumnFilter(8, '.product_status', 'ProductStatus', 'Status');
        addColumnFilter(3, '.product_category', 'ProductCategory', 'Category');
        addColumnFilter(4, '.product_stock', 'ProductStock', 'Stock');
      }
    });

    document.addEventListener('change', async function (event) {
      const input = event.target.closest('.js-product-stock');
      if (!input) return;

      const id = input.dataset.id;
      const checked = input.checked;
      input.disabled = true;

      try {
        await patchJson(`/admin/products/${encodeURIComponent(id)}/stock`, { inStock: checked });
        dt_products.ajax.reload(null, false);
      } catch (err) {
        input.checked = !checked;
        alert(err.message || 'Could not update stock.');
      } finally {
        input.disabled = false;
      }
    });

    document.addEventListener('click', async function (event) {
      const viewBtn = event.target.closest('.js-product-view');
      if (viewBtn) {
        const id = viewBtn.dataset.id;
        if (id) window.location.href = `/app-ecommerce-product-add?id=${encodeURIComponent(id)}`;
        return;
      }

      const deleteBtn = event.target.closest('.js-product-delete');
      if (!deleteBtn) return;

      const id = deleteBtn.dataset.id;
      if (!id) return;

      if (!confirm('Delete this product? It will be soft-deleted and can be restored later.')) return;

      try {
        await deleteJson(`/admin/products/${encodeURIComponent(id)}`);
        dt_products.ajax.reload(null, false);
      } catch (err) {
        alert(err.message || 'Could not delete product.');
      }
    });

    setTimeout(() => {
      const elementsToModify = [
        { selector: '.dt-buttons .btn', classToRemove: 'btn-secondary' },
        { selector: '.dt-buttons.btn-group', classToAdd: 'mb-md-0 mb-6' },
        { selector: '.dt-search .form-control', classToRemove: 'form-control-sm', classToAdd: 'ms-0' },
        { selector: '.dt-search', classToAdd: 'mb-0 mb-md-6' },
        { selector: '.dt-length .form-select', classToRemove: 'form-select-sm' },
        { selector: '.dt-layout-end', classToAdd: 'gap-md-2 gap-0 mt-0' },
        { selector: '.dt-layout-start', classToAdd: 'mt-0' },
        { selector: '.dt-layout-table', classToRemove: 'row mt-2' },
        { selector: '.dt-layout-full', classToRemove: 'col-md col-12', classToAdd: 'table-responsive' }
      ];

      elementsToModify.forEach(({ selector, classToRemove, classToAdd }) => {
        document.querySelectorAll(selector).forEach(element => {
          if (classToRemove) classToRemove.split(' ').forEach(className => element.classList.remove(className));
          if (classToAdd) classToAdd.split(' ').forEach(className => element.classList.add(className));
        });
      });
    }, 100);
  });
})();