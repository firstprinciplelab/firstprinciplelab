/**
 * Mama Africa Logistics Dashboard - RawMongo backed
 */
'use strict';

(function () {
  const DEFAULT_CURRENCY = 'RWF';
  const page = document.getElementById('mama-africa-logistics-dashboard');
  if (!page) return;

  const logisticsUrl = page.dataset.logisticsUrl || '/admin/logistics/summary';
  const sellUrl = page.dataset.sellUrl || '/app-sales-create';
  const ordersUrl = page.dataset.ordersUrl || '/app-ecommerce-order-list';
  const productsUrl = page.dataset.productsUrl || '/app-ecommerce-product-list';

  let shipmentChart = null;
  let exceptionsChart = null;
  let orderTypeChart = null;
  let routeTable = null;

  const chartColors = {
    primary: config?.colors?.primary || '#7367f0',
    success: config?.colors?.success || '#28c76f',
    warning: config?.colors?.warning || '#ff9f43',
    danger: config?.colors?.danger || '#ea5455',
    info: config?.colors?.info || '#00cfe8',
    cardColor: config?.colors?.cardColor || '#fff',
    headingColor: config?.colors?.headingColor || '#444',
    labelColor: config?.colors?.textMuted || '#999',
    borderColor: config?.colors?.borderColor || '#e9ecef',
    bodyColor: config?.colors?.bodyColor || '#6f6b7d',
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;'
    })[ch]);
  }

  function number(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function money(value, currency = DEFAULT_CURRENCY) {
    const n = number(value, 0);
    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency,
        maximumFractionDigits: currency === 'RWF' ? 0 : 2,
      }).format(n);
    } catch {
      return `${currency} ${Math.round(n).toLocaleString()}`;
    }
  }

  function endpoint(url) {
    const u = new URL(url, window.location.origin);
    u.searchParams.set('_', Date.now().toString(36));
    return u.pathname + u.search;
  }

  async function getJSON(url) {
    const response = await fetch(endpoint(url), {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      cache: 'no-store',
      credentials: 'same-origin',
    });

    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 240) };

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Logistics request failed (${response.status})`), { response, result });
    }

    return result;
  }

  function setText(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function showAlert(type, message) {
    const el = document.getElementById('logistics-dashboard-alert');
    if (!el) return;
    el.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlert() {
    const el = document.getElementById('logistics-dashboard-alert');
    if (el) el.innerHTML = '';
  }

  function updateCards(data) {
    const cards = data.cards || {};

    setText('[data-log-card="onRoute"]', cards.onRoute?.value ?? 0);
    setText('[data-log-card-trend="onRoute"]', cards.onRoute?.trend || '0 completed');

    setText('[data-log-card="exceptions"]', cards.exceptions?.value ?? 0);
    setText('[data-log-card-trend="exceptions"]', cards.exceptions?.trend || 'No active warnings');

    setText('[data-log-card="deviated"]', cards.deviated?.value ?? 0);
    setText('[data-log-card-trend="deviated"]', cards.deviated?.trend || '0 out of stock');

    setText('[data-log-card="late"]', cards.late?.value ?? 0);
    setText('[data-log-card-trend="late"]', cards.late?.trend || 'No late orders');

    setText('[data-log-card="todayRevenue"]', cards.todayRevenue?.display || money(0, data.currency || DEFAULT_CURRENCY));
    setText('[data-log-card="inventoryValue"]', cards.inventoryValue?.display || money(0, data.currency || DEFAULT_CURRENCY));
    setText('[data-log-card="balanceDue"]', cards.balanceDue?.display || money(0, data.currency || DEFAULT_CURRENCY));
  }

  function flowToneClass(item, fallback = 'bg-primary') {
    const className = String(item?.className || fallback);
    if (className.includes('warning')) return 'bg-warning';
    if (className.includes('danger')) return 'bg-danger';
    if (className.includes('info')) return 'bg-info';
    if (className.includes('success')) return 'bg-success';
    if (className.includes('secondary')) return 'bg-secondary';
    return 'bg-primary';
  }

  function flowLabelToneClass(item) {
    return flowToneClass(item).replace('bg-', 'bg-label-');
  }

  function updateOverview(data) {
    const rawItems = Array.isArray(data.overview) ? data.overview : [];
    const items = rawItems
      .map((item) => ({
        ...item,
        value: number(item.value, 0),
        percent: Math.max(0, number(item.percent, 0)),
      }))
      .filter((item) => item.label);

    const labels = document.getElementById('logistics-overview-labels');
    const progress = document.getElementById('logistics-overview-progress');
    const legend = document.getElementById('logistics-overview-legend');
    const totalBadge = document.getElementById('logistics-overview-total');
    const total = items.reduce((sum, item) => sum + item.value, 0);

    if (totalBadge) {
      totalBadge.textContent = `${total.toLocaleString()} ${total === 1 ? 'order' : 'orders'} today`;
    }

    if (labels) {
      labels.innerHTML = items.length ? items.map((item) => `
        <div class="mav-flow-summary-item">
          <div class="d-flex align-items-center justify-content-between mb-2 gap-2">
            <span class="mav-flow-label">${escapeHtml(item.label)}</span>
            <span class="badge ${escapeHtml(flowLabelToneClass(item))}">${escapeHtml(item.percent)}%</span>
          </div>
          <div class="mav-flow-value">${escapeHtml(item.value)}</div>
        </div>
      `).join('') : `
        <div class="mav-flow-summary-item">
          <div class="mav-flow-label mb-2">No order flow yet</div>
          <div class="mav-flow-value">0</div>
        </div>
      `;
    }

    if (progress) {
      const visibleItems = items.filter((item) => item.percent > 0 && item.value > 0);

      if (!visibleItems.length) {
        progress.innerHTML = '<div class="mav-flow-empty">No POS orders recorded today yet.</div>';
      } else {
        const visibleTotal = visibleItems.reduce((sum, item) => sum + item.percent, 0) || 100;

        progress.innerHTML = visibleItems.map((item) => {
          const width = Math.max(4, (item.percent / visibleTotal) * 100);
          const title = `${item.label}: ${item.value} orders (${item.percent}%)`;

          return `
            <div
              class="mav-flow-segment ${escapeHtml(flowToneClass(item))}"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow="${escapeHtml(item.percent)}"
              title="${escapeHtml(title)}"
              style="width: ${width}%"
            >
              <span class="mav-flow-segment-content">${escapeHtml(item.value)}</span>
            </div>
          `;
        }).join('');
      }
    }

    if (legend) {
      legend.innerHTML = items.map((item) => `
        <div class="col-sm-6 col-xl-3">
          <div class="mav-flow-legend-card">
            <div class="d-flex align-items-start gap-2">
              <span class="mav-flow-dot ${escapeHtml(flowToneClass(item))} mt-1"></span>
              <div class="min-w-0">
                <div class="fw-medium text-truncate">${escapeHtml(item.label)}</div>
                <small class="text-body-secondary">
                  ${escapeHtml(item.value)} ${item.value === 1 ? 'order' : 'orders'} · ${escapeHtml(item.percent)}%
                </small>
              </div>
            </div>
          </div>
        </div>
      `).join('');
    }
  }

  function renderShipmentChart(data) {
    const el = document.querySelector('#shipmentStatisticsChart');
    if (!el || typeof ApexCharts === 'undefined') return;

    const shipment = data.charts?.shipment || { categories: [], orders: [], completed: [] };

    if (shipmentChart) shipmentChart.destroy();
    shipmentChart = new ApexCharts(el, {
      series: [
        { name: 'Orders', type: 'column', data: shipment.orders || [] },
        { name: 'Completed', type: 'line', data: shipment.completed || [] },
      ],
      chart: { height: 320, type: 'line', stacked: false, toolbar: { show: false }, zoom: { enabled: false } },
      stroke: { curve: 'smooth', width: [0, 3], lineCap: 'round' },
      markers: { size: 4, colors: ['#fff'], strokeColors: chartColors.primary },
      colors: [chartColors.warning, chartColors.primary],
      plotOptions: { bar: { columnWidth: '35%', borderRadius: 4 } },
      dataLabels: { enabled: false },
      legend: { show: true, position: 'bottom', labels: { colors: chartColors.headingColor } },
      grid: { strokeDashArray: 8, borderColor: chartColors.borderColor },
      xaxis: { categories: shipment.categories || [], labels: { style: { colors: chartColors.labelColor } } },
      yaxis: { labels: { style: { colors: chartColors.labelColor }, formatter: (val) => Math.round(val) } },
    });
    shipmentChart.render();
  }

  function renderExceptionsChart(data) {
    const el = document.querySelector('#deliveryExceptionsChart');
    if (!el || typeof ApexCharts === 'undefined') return;

    const exceptions = data.charts?.exceptions || { labels: [], series: [] };
    const series = (exceptions.series || []).map((n) => number(n, 0));

    if (exceptionsChart) exceptionsChart.destroy();
    exceptionsChart = new ApexCharts(el, {
      chart: { height: 365, type: 'donut' },
      labels: exceptions.labels || [],
      series,
      colors: [chartColors.warning, chartColors.danger, chartColors.info, chartColors.primary, chartColors.success],
      stroke: { width: 0 },
      dataLabels: { enabled: false },
      legend: { show: true, position: 'bottom', labels: { colors: chartColors.bodyColor } },
      plotOptions: {
        pie: {
          donut: {
            size: '75%',
            labels: {
              show: true,
              total: {
                show: true,
                label: 'Warnings',
                formatter: () => String(series.reduce((sum, n) => sum + n, 0)),
              },
            },
          },
        },
      },
    });
    exceptionsChart.render();
  }

  function renderOrderTypeChart(data) {
    const el = document.querySelector('#orderTypeChart');
    if (!el || typeof ApexCharts === 'undefined') return;

    const typeSplit = data.charts?.typeSplit || [];
    const labels = typeSplit.map((item) => item.label);
    const series = typeSplit.map((item) => number(item.value, 0));

    if (orderTypeChart) orderTypeChart.destroy();
    orderTypeChart = new ApexCharts(el, {
      chart: { height: 245, type: 'radialBar' },
      labels,
      series: series.length ? series.map((value) => Math.max(1, value)) : [1],
      colors: [chartColors.primary, chartColors.success, chartColors.warning, chartColors.info],
      plotOptions: { radialBar: { dataLabels: { value: { formatter: (val) => Math.round(val) } } } },
      legend: { show: true, position: 'bottom' },
    });
    orderTypeChart.render();
  }

  function warningBadge(code) {
    const map = {
      1: { title: 'No warnings', cls: 'bg-label-success' },
      2: { title: 'Payment follow-up', cls: 'bg-label-warning' },
      3: { title: 'Late open order', cls: 'bg-label-danger' },
      4: { title: 'Delivery / takeaway', cls: 'bg-label-info' },
      5: { title: 'Voided / cancelled', cls: 'bg-label-secondary' },
    };
    const item = map[code] || map[1];
    return `<span class="badge rounded ${item.cls}">${item.title}</span>`;
  }

  function initTable(data) {
    const tableEl = document.querySelector('.dt-route-vehicles');
    if (!tableEl || typeof DataTable === 'undefined') return;

    const rows = data.lists?.tableRows || [];

    if (routeTable) {
      routeTable.clear();
      routeTable.rows.add(rows).draw();
      return;
    }

    routeTable = new DataTable(tableEl, {
      data: rows,
      columns: [
        { data: 'id' },
        { data: 'id', orderable: false, render: DataTable.render.select() },
        { data: 'location' },
        { data: 'start_city' },
        { data: 'end_city' },
        { data: 'warnings' },
        { data: 'progress' },
      ],
      columnDefs: [
        { className: 'control', orderable: false, searchable: false, targets: 0, render: () => '' },
        {
          targets: 1,
          orderable: false,
          searchable: false,
          render: () => '<input type="checkbox" class="dt-checkboxes form-check-input">',
          checkboxes: { selectAllRender: '<input type="checkbox" class="form-check-input">' },
        },
        {
          targets: 2,
          responsivePriority: 1,
          render: (data, type, full) => `
            <div class="d-flex justify-content-start align-items-center">
              <div class="avatar me-4"><span class="avatar-initial rounded-circle bg-label-secondary"><i class="icon-base ti tabler-receipt icon-lg"></i></span></div>
              <div class="d-flex flex-column">
                <a class="text-heading text-nowrap fw-medium" href="${escapeHtml(full.details_url || '#')}">${escapeHtml(full.order_number || full.location)}</a>
                <small class="text-body-secondary">${escapeHtml(full.item_summary || '')} · ${escapeHtml(full.total_display || '')}</small>
              </div>
            </div>`,
        },
        {
          targets: 3,
          render: (data, type, full) => `
            <div class="text-body fw-medium">${escapeHtml(full.start_city || 'Mama Africa VIP')}</div>
            <small class="text-body-secondary">${escapeHtml(full.start_country || 'Employee')}</small>`,
        },
        {
          targets: 4,
          render: (data, type, full) => `
            <div class="text-body fw-medium">${escapeHtml(full.end_city || 'Walk-in')}</div>
            <small class="text-body-secondary">${escapeHtml(full.end_country || '')}</small>`,
        },
        { targets: -2, render: (data) => warningBadge(data) },
        {
          targets: -1,
          render: (data) => {
            const progress = Math.max(0, Math.min(100, number(data, 0)));
            return `<div class="d-flex align-items-center">
              <div class="progress w-100" style="height: 8px;"><div class="progress-bar" role="progressbar" style="width: ${progress}%"></div></div>
              <div class="text-body ms-3">${progress}%</div>
            </div>`;
          },
        },
      ],
      select: { style: 'multi', selector: 'td:nth-child(2)' },
      order: [[2, 'desc']],
      lengthMenu: [5],
      layout: {
        topStart: { rowClass: '', features: [] },
        topEnd: {},
        bottomStart: { rowClass: 'row mx-3 justify-content-between', features: ['info'] },
        bottomEnd: 'paging',
      },
      language: {
        paginate: {
          next: '<i class="icon-base ti tabler-chevron-right scaleX-n1-rtl icon-18px"></i>',
          previous: '<i class="icon-base ti tabler-chevron-left scaleX-n1-rtl icon-18px"></i>',
          first: '<i class="icon-base ti tabler-chevrons-left scaleX-n1-rtl icon-18px"></i>',
          last: '<i class="icon-base ti tabler-chevrons-right scaleX-n1-rtl icon-18px"></i>',
        },
      },
      responsive: true,
    });
  }

  function renderLists(data) {
    const products = data.lists?.lowStockProducts || [];
    const movements = data.lists?.productMovements || [];
    const timeline = data.lists?.timeline || [];

    const lowStockEl = document.getElementById('logistics-low-stock-list');
    if (lowStockEl) {
      lowStockEl.innerHTML = products.length ? products.map((product) => `
        <li class="d-flex align-items-center mb-4">
          <div class="avatar me-3"><span class="avatar-initial rounded bg-label-danger"><i class="icon-base ti tabler-alert-triangle"></i></span></div>
          <div class="flex-grow-1">
            <div class="fw-medium">${escapeHtml(product.name)}</div>
            <small class="text-body-secondary">${escapeHtml(product.sku || '')} · ${escapeHtml(product.category || 'Uncategorized')}</small>
          </div>
          <span class="badge bg-label-danger">${escapeHtml(product.stock)} left</span>
        </li>
      `).join('') : '<li class="text-body-secondary">No low-stock products right now.</li>';
    }

    const movementEl = document.getElementById('logistics-product-movement-list');
    if (movementEl) {
      movementEl.innerHTML = movements.length ? movements.map((item) => `
        <li class="d-flex justify-content-between align-items-center mb-4">
          <div>
            <div class="fw-medium">${escapeHtml(item.name)}</div>
            <small class="text-body-secondary">${escapeHtml(item.quantity)} items sold</small>
          </div>
          <span class="fw-medium">${money(item.revenue, data.currency || DEFAULT_CURRENCY)}</span>
        </li>
      `).join('') : '<li class="text-body-secondary">No movement data yet.</li>';
    }

    const timelineEl = document.getElementById('logistics-timeline');
    if (timelineEl) {
      timelineEl.innerHTML = timeline.length ? timeline.map((item, index) => `
        <li class="timeline-item ps-6 ${index === timeline.length - 1 ? 'border-transparent' : 'border-dashed'}">
          <span class="timeline-indicator-advanced timeline-indicator-${escapeHtml(item.tone || 'primary')} border-0 shadow-none">
            <i class="icon-base ti ${escapeHtml(item.icon || 'tabler-circle-check')}"></i>
          </span>
          <div class="timeline-event ps-1">
            <div class="timeline-header"><small class="text-${escapeHtml(item.tone || 'primary')} text-uppercase">${escapeHtml(item.label)}</small></div>
            <h6 class="my-50">${escapeHtml(item.title)}</h6>
            <p class="text-body mb-0">${escapeHtml(item.text)}</p>
          </div>
        </li>
      `).join('') : '<li class="text-body-secondary">No recent logistics activity.</li>';
    }
  }

  async function loadLogistics() {
    clearAlert();
    try {
      const data = await getJSON(logisticsUrl);
      updateCards(data);
      updateOverview(data);
      renderShipmentChart(data);
      renderExceptionsChart(data);
      renderOrderTypeChart(data);
      renderLists(data);
      initTable(data);
      if (data.warnings?.length) console.warn('[Mama Africa Logistics] warnings:', data.warnings);
    } catch (err) {
      console.error('[Mama Africa Logistics] failed:', err.result || err);
      const status = err.response ? ` (HTTP ${err.response.status})` : '';
      showAlert('danger', `${err.message || 'Could not load logistics dashboard data.'}${status}`);
    }
  }

  document.querySelectorAll('[data-logistics-refresh]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      loadLogistics();
    });
  });

  document.querySelectorAll('[data-logistics-sell]').forEach((button) => {
    button.setAttribute('href', sellUrl);
  });
  document.querySelectorAll('[data-logistics-orders]').forEach((button) => {
    button.setAttribute('href', ordersUrl);
  });
  document.querySelectorAll('[data-logistics-products]').forEach((button) => {
    button.setAttribute('href', productsUrl);
  });

  window.addEventListener('online', loadLogistics);
  document.addEventListener('mav:orders-synced', loadLogistics);

  loadLogistics();
})();