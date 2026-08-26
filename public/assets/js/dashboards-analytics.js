/**
 * Dashboard Analytics - RawMongo backed Mama Africa analytics
 */
'use strict';

(function () {
  const page = document.getElementById('mama-africa-analytics-dashboard');
  if (!page) return;

  const analyticsUrl = page.dataset.analyticsUrl || '/admin/analytics/summary';
  const alertEl = document.getElementById('analytics-dashboard-alert');
  const refreshBtn = document.getElementById('btn-refresh-analytics');
  const generatedEl = document.getElementById('analytics-generated-at');

  const colors = window.config?.colors || {};
  const labelColors = window.config?.colors_label || {};
  const charts = new Map();

  function escapeHtml(value) {
    return String(value ?? '').replace(/[<>&"]/g, function (c) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
    });
  }

  function showAlert(type, message) {
    if (!alertEl) return;
    alertEl.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlert() {
    if (alertEl) alertEl.innerHTML = '';
  }

  function withCacheBust(url) {
    try {
      const u = new URL(url, window.location.origin);
      u.searchParams.set('_', Date.now().toString(36));
      return u.pathname + u.search;
    } catch {
      return `${url}${url.includes('?') ? '&' : '?'}_=${Date.now().toString(36)}`;
    }
  }

  async function getJSON(url) {
    const response = await fetch(withCacheBust(url), {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      credentials: 'same-origin',
      cache: 'no-store',
    });

    const type = response.headers.get('content-type') || '';
    const result = type.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 240) };

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Analytics request failed (${response.status})`), { response, result });
    }

    return result;
  }

  function setText(selector, value) {
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value == null || value === '' ? '—' : String(value);
    });
  }

  function setCard(name, value) {
    setText(`[data-card="${name}"]`, value);
  }

  function setCardChange(name, value) {
    const numeric = Number(String(value || '').replace('%', ''));
    document.querySelectorAll(`[data-card-change="${name}"]`).forEach((el) => {
      el.textContent = value == null || value === '' ? '0.0%' : String(value);
      el.classList.remove('text-success', 'text-danger', 'text-muted');
      el.classList.add(Number.isFinite(numeric) ? (numeric >= 0 ? 'text-success' : 'text-danger') : 'text-muted');
    });
  }

  function chartOptions(base) {
    return {
      chart: { toolbar: { show: false }, parentHeightOffset: 0, ...base.chart },
      dataLabels: { enabled: false, ...(base.dataLabels || {}) },
      stroke: { width: 2, curve: 'smooth', ...(base.stroke || {}) },
      grid: { borderColor: colors.borderColor || '#e7e7e8', strokeDashArray: 4, ...(base.grid || {}) },
      legend: { show: true, position: 'top', horizontalAlign: 'left', ...(base.legend || {}) },
      tooltip: { theme: document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'dark' : 'light', ...(base.tooltip || {}) },
      ...base,
    };
  }

  function renderChart(id, options) {
    const el = document.getElementById(id);
    if (!el || !window.ApexCharts) return;
    const existing = charts.get(id);
    if (existing) existing.destroy();
    const chart = new ApexCharts(el, options);
    charts.set(id, chart);
    chart.render();
  }

  function emptyRow(cols, message) {
    return `<tr><td colspan="${cols}" class="text-center text-muted py-5">${escapeHtml(message)}</td></tr>`;
  }

  function renderRecentOrders(rows) {
    const body = document.getElementById('analytics-recent-orders-body');
    if (!body) return;
    if (!rows?.length) {
      body.innerHTML = emptyRow(6, 'No recent orders yet.');
      return;
    }
    body.innerHTML = rows.map((order) => `
      <tr>
        <td><a href="${escapeHtml(order.details_url || '#')}" class="fw-medium">${escapeHtml(order.order_number)}</a></td>
        <td>${escapeHtml(order.customer_name || 'Walk-in customer')}</td>
        <td>${escapeHtml(order.employee_name || 'Staff')}</td>
        <td><span class="badge bg-label-info text-uppercase">${escapeHtml(order.payment_method || 'cash')}</span></td>
        <td class="text-end fw-medium">${escapeHtml(order.displayTotal || order.total || 'RWF 0')}</td>
        <td><span class="badge bg-label-${order.status === 'completed' ? 'success' : order.status === 'voided' ? 'secondary' : 'warning'}">${escapeHtml(order.status || 'completed')}</span></td>
      </tr>
    `).join('');
  }

  function renderTopProducts(rows) {
    const body = document.getElementById('analytics-top-products-body');
    if (!body) return;
    if (!rows?.length) {
      body.innerHTML = emptyRow(3, 'No product sales yet.');
      return;
    }
    body.innerHTML = rows.slice(0, 8).map((row) => `
      <tr>
        <td>
          <div class="fw-medium">${escapeHtml(row.name)}</div>
          <small class="text-muted">${escapeHtml(row.sku || row.productId || '')}</small>
        </td>
        <td class="text-end">${Number(row.quantity || 0).toLocaleString()}</td>
        <td class="text-end fw-medium">${escapeHtml(row.displayRevenue || row.revenue || '')}</td>
      </tr>
    `).join('');
  }

  function renderTopCategories(rows) {
    const body = document.getElementById('analytics-top-categories-body');
    if (!body) return;
    if (!rows?.length) {
      body.innerHTML = emptyRow(3, 'No category revenue yet.');
      return;
    }
    body.innerHTML = rows.slice(0, 8).map((row) => `
      <tr>
        <td>${escapeHtml(row.label || 'Uncategorized')}</td>
        <td class="text-end">${Number(row.products || 0).toLocaleString()}</td>
        <td class="text-end fw-medium">${escapeHtml(row.displayRevenue || row.revenue || '')}</td>
      </tr>
    `).join('');
  }

  function renderLowStock(rows) {
    const list = document.getElementById('analytics-low-stock-list');
    if (!list) return;
    if (!rows?.length) {
      list.innerHTML = '<div class="list-group-item text-center text-muted py-5">No low-stock products.</div>';
      return;
    }
    list.innerHTML = rows.slice(0, 8).map((row) => `
      <a href="/app-ecommerce-product-add?id=${encodeURIComponent(row.id)}" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center">
        <span>
          <span class="fw-medium d-block">${escapeHtml(row.name)}</span>
          <small class="text-muted">${escapeHtml(row.sku || '')}</small>
        </span>
        <span class="badge bg-label-${Number(row.stock || 0) <= 0 ? 'danger' : 'warning'}">${Number(row.stock || 0)} left</span>
      </a>
    `).join('');
  }

  function renderEmployees(rows) {
    const list = document.getElementById('analytics-employee-list');
    if (!list) return;
    if (!rows?.length) {
      list.innerHTML = '<div class="list-group-item text-center text-muted py-5">No employee sales yet.</div>';
      return;
    }
    list.innerHTML = rows.slice(0, 8).map((row) => `
      <div class="list-group-item d-flex justify-content-between align-items-center">
        <span>
          <span class="fw-medium d-block">${escapeHtml(row.name || 'Unknown employee')}</span>
          <small class="text-muted">${Number(row.orders || 0)} orders · avg ${escapeHtml(row.displayAvgOrder || '')}</small>
        </span>
        <span class="fw-medium">${escapeHtml(row.displayRevenue || '')}</span>
      </div>
    `).join('');
  }

  function renderInsights(rows) {
    const list = document.getElementById('analytics-insights-list');
    if (!list) return;
    if (!rows?.length) {
      list.innerHTML = '<div class="list-group-item text-center text-muted py-5">No insights yet.</div>';
      return;
    }
    const icon = { revenue: 'tabler-chart-bar', traffic: 'tabler-clock', product: 'tabler-bottle', stock: 'tabler-alert-triangle', cashflow: 'tabler-cash' };
    list.innerHTML = rows.map((row) => `
      <div class="list-group-item">
        <div class="d-flex gap-3">
          <span class="avatar avatar-sm rounded bg-label-primary"><i class="icon-base ti ${icon[row.type] || 'tabler-bulb'}"></i></span>
          <div>
            <div class="fw-medium">${escapeHtml(row.title || '')}</div>
            <small class="text-muted">${escapeHtml(row.body || '')}</small>
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderCharts(data) {
    const daily = data.charts?.daily || [];
    const monthly = data.charts?.monthly || [];
    const payment = data.charts?.paymentMethods || [];
    const statuses = data.charts?.orderStatuses || [];
    const hourly = data.charts?.hourly || [];

    renderChart('analyticsRevenueTrendChart', chartOptions({
      chart: { type: 'area', height: 340 },
      colors: [colors.primary || '#7367f0', colors.warning || '#ff9f43', colors.info || '#00cfe8'],
      fill: { type: 'gradient', gradient: { opacityFrom: 0.35, opacityTo: 0.05 } },
      series: [
        { name: 'Revenue', data: daily.map((row) => row.revenue || 0) },
        { name: 'Balance Due', data: daily.map((row) => row.balanceDue || 0) },
      ],
      xaxis: { categories: daily.map((row) => row.label), labels: { rotate: -45 } },
      yaxis: { labels: { formatter: (v) => Number(v || 0).toLocaleString() } },
    }));

    renderChart('analyticsMonthlyRevenueChart', chartOptions({
      chart: { type: 'bar', height: 300 },
      colors: [colors.success || '#28c76f'],
      plotOptions: { bar: { borderRadius: 6, columnWidth: '45%' } },
      series: [{ name: 'Revenue', data: monthly.map((row) => row.revenue || 0) }],
      xaxis: { categories: monthly.map((row) => row.label) },
      yaxis: { labels: { formatter: (v) => Number(v || 0).toLocaleString() } },
    }));

    renderChart('analyticsPaymentMethodChart', chartOptions({
      chart: { type: 'donut', height: 300 },
      colors: [colors.primary || '#7367f0', colors.success || '#28c76f', colors.info || '#00cfe8', colors.warning || '#ff9f43', colors.danger || '#ea5455'],
      labels: payment.map((row) => row.label || row.key),
      series: payment.map((row) => row.revenue || 0),
      legend: { position: 'bottom' },
    }));

    renderChart('analyticsOrderStatusChart', chartOptions({
      chart: { type: 'radialBar', height: 260 },
      labels: ['Paid / Active'],
      series: [data.cards?.paidOrders?.value || 0],
      plotOptions: {
        radialBar: {
          hollow: { size: '60%' },
          dataLabels: {
            value: { formatter: () => `${data.cards?.paidOrders?.display || '0'} orders` },
          },
        },
      },
      colors: [colors.success || '#28c76f'],
    }));

    renderChart('analyticsHourlyOrdersChart', chartOptions({
      chart: { type: 'bar', height: 300 },
      colors: [colors.primary || '#7367f0'],
      plotOptions: { bar: { borderRadius: 4, columnWidth: '55%' } },
      series: [{ name: 'Orders', data: hourly.map((row) => row.orders || 0) }],
      xaxis: { categories: hourly.map((row) => row.hour), tickAmount: 12 },
      yaxis: { labels: { formatter: (v) => Number(v || 0).toLocaleString() } },
    }));
  }

  function applyCards(data) {
    const cards = data.cards || {};
    for (const [key, card] of Object.entries(cards)) {
      setCard(key, card?.display ?? card?.value ?? '—');
      if (card?.changeDisplay) setCardChange(key, card.changeDisplay);
    }
  }

  async function loadAnalytics() {
    clearAlert();
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const data = await getJSON(analyticsUrl);
      applyCards(data);
      renderCharts(data);
      renderRecentOrders(data.lists?.recentOrders || []);
      renderTopProducts(data.lists?.topProducts || []);
      renderTopCategories(data.lists?.topCategories || []);
      renderLowStock(data.lists?.lowStockProducts || []);
      renderEmployees(data.lists?.employeePerformance || []);
      renderInsights(data.insights || []);

      if (generatedEl && data.generatedAt) {
        generatedEl.textContent = `Updated ${new Date(data.generatedAt).toLocaleTimeString()}`;
      }

      if (data.warnings?.length) {
        console.warn('[Mama Africa Analytics] warnings:', data.warnings);
      }
    } catch (err) {
      console.error('[Mama Africa Analytics] failed:', err.result || err);
      const status = err.response ? ` (HTTP ${err.response.status})` : '';
      showAlert('danger', `${err.message || 'Could not load analytics data.'}${status}`);
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  refreshBtn?.addEventListener('click', loadAnalytics);
  window.addEventListener('online', loadAnalytics);
  document.addEventListener('mav:orders-synced', loadAnalytics);

  loadAnalytics();
})();