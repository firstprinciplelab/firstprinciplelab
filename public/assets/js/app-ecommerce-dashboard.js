/**
 * Mama Africa VIP Dashboard - RawMongo backed
 */
'use strict';

(function () {
  const page = document.getElementById('mama-africa-dashboard');
  if (!page) return;

  const dashboardUrl = page.dataset.dashboardUrl || '/admin/dashboard/summary';
  const alertEl = document.getElementById('dashboard-alert');
  const refreshBtn = document.getElementById('dashboard-refresh-btn');

  const charts = {
    revenue: null,
    payment: null,
    daily: null,
  };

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

  function text(selector, value) {
    const el = document.querySelector(selector);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function setStat(name, value) {
    document.querySelectorAll(`[data-stat="${name}"]`).forEach((el) => {
      el.textContent = value == null ? '' : String(value);
    });
  }

  function changeBadge(name, value) {
    document.querySelectorAll(`[data-change="${name}"]`).forEach((el) => {
      const n = Number(value || 0);
      el.textContent = `${n > 0 ? '+' : ''}${n}%`;
      el.classList.remove('bg-label-success', 'bg-label-danger', 'bg-label-secondary', 'text-success', 'text-danger');
      el.classList.add(n >= 0 ? 'bg-label-success' : 'bg-label-danger');
    });
  }

  function money(value, currency = 'RWF') {
    const n = Number(value || 0);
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

  function badgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'paid' || s === 'completed' || s === 'open') return 'bg-label-success';
    if (s === 'partial') return 'bg-label-warning';
    if (s === 'unpaid') return 'bg-label-danger';
    if (s === 'voided' || s === 'cancelled' || s === 'refunded') return 'bg-label-secondary';
    return 'bg-label-primary';
  }

  async function getJSON(url) {
    if (window.MAVOfflineAPI) {
      return window.MAVOfflineAPI.getJSON(url);
    }

    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'same-origin',
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || 'Could not load dashboard data.'), { result, response });
    }

    return result;
  }

  function chartColors() {
    const cfg = window.config || {};
    const colors = cfg.colors || {};
    return {
      primary: colors.primary || '#7367f0',
      success: colors.success || '#28c76f',
      warning: colors.warning || '#ff9f43',
      danger: colors.danger || '#ea5455',
      info: colors.info || '#00cfe8',
      card: colors.cardColor || '#fff',
      body: colors.bodyColor || '#6f6b7d',
      border: colors.borderColor || '#dbdade',
    };
  }

  function destroyChart(key) {
    if (charts[key]) {
      try { charts[key].destroy(); } catch { /* ignore */ }
      charts[key] = null;
    }
  }

  function renderRevenueChart(data, currency) {
    const el = document.getElementById('dashboardRevenueChart');
    if (!el || !window.ApexCharts) return;

    destroyChart('revenue');
    const colors = chartColors();
    const rows = data?.charts?.revenue || [];

    charts.revenue = new ApexCharts(el, {
      chart: {
        type: 'bar',
        height: 320,
        toolbar: { show: false },
      },
      series: [
        {
          name: 'Revenue',
          data: rows.map((row) => Number(row.revenue || 0)),
        },
        {
          name: 'Orders',
          type: 'line',
          data: rows.map((row) => Number(row.orders || 0)),
        },
      ],
      colors: [colors.primary, colors.success],
      plotOptions: {
        bar: { borderRadius: 6, columnWidth: '42%' },
      },
      stroke: { width: [0, 3], curve: 'smooth' },
      dataLabels: { enabled: false },
      grid: { borderColor: colors.border, strokeDashArray: 6 },
      xaxis: { categories: rows.map((row) => row.label), labels: { style: { colors: colors.body } } },
      yaxis: [
        { labels: { formatter: (v) => money(v, currency), style: { colors: colors.body } } },
        { opposite: true, labels: { formatter: (v) => Math.round(v), style: { colors: colors.body } } },
      ],
      tooltip: {
        y: [
          { formatter: (v) => money(v, currency) },
          { formatter: (v) => `${Math.round(v)} orders` },
        ],
      },
    });

    charts.revenue.render();
  }

  function renderDailyChart(data, currency) {
    const el = document.getElementById('dashboardDailyChart');
    if (!el || !window.ApexCharts) return;

    destroyChart('daily');
    const colors = chartColors();
    const rows = data?.charts?.daily || [];

    charts.daily = new ApexCharts(el, {
      chart: { type: 'area', height: 260, sparkline: { enabled: false }, toolbar: { show: false } },
      series: [{ name: 'Revenue', data: rows.map((row) => Number(row.revenue || 0)) }],
      colors: [colors.info],
      fill: { type: 'gradient', gradient: { shadeIntensity: 0.8, opacityFrom: 0.35, opacityTo: 0.05 } },
      stroke: { curve: 'smooth', width: 3 },
      dataLabels: { enabled: false },
      grid: { borderColor: colors.border, strokeDashArray: 6 },
      xaxis: { categories: rows.map((row) => row.label), labels: { style: { colors: colors.body } } },
      yaxis: { labels: { formatter: (v) => money(v, currency), style: { colors: colors.body } } },
      tooltip: { y: { formatter: (v) => money(v, currency) } },
    });

    charts.daily.render();
  }

  function renderPaymentChart(data, currency) {
    const el = document.getElementById('dashboardPaymentChart');
    const list = document.getElementById('payment-method-list');
    const rows = data?.charts?.paymentMethods || [];
    const colors = chartColors();

    if (list) {
      if (!rows.length) {
        list.innerHTML = '<div class="text-body-secondary text-center">No payment data yet.</div>';
      } else {
        list.innerHTML = rows.map((row) => `
          <div class="d-flex align-items-center justify-content-between mb-2">
            <span class="text-capitalize">${escapeHtml(row.method)}</span>
            <span class="fw-medium">${escapeHtml(money(row.revenue, currency))}</span>
          </div>
        `).join('');
      }
    }

    if (!el || !window.ApexCharts) return;

    destroyChart('payment');

    charts.payment = new ApexCharts(el, {
      chart: { type: 'donut', height: 280 },
      series: rows.length ? rows.map((row) => Number(row.revenue || 0)) : [1],
      labels: rows.length ? rows.map((row) => String(row.method || '').toUpperCase()) : ['No Data'],
      colors: [colors.success, colors.primary, colors.warning, colors.info, colors.danger],
      stroke: { width: 0 },
      dataLabels: { enabled: false },
      legend: { position: 'bottom' },
      tooltip: { y: { formatter: (v) => rows.length ? money(v, currency) : 'No data' } },
      plotOptions: {
        pie: {
          donut: {
            size: '70%',
            labels: {
              show: true,
              total: {
                show: true,
                label: 'Total',
                formatter: () => money(rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0), currency),
              },
            },
          },
        },
      },
    });

    charts.payment.render();
  }

  function renderTopProducts(data) {
    const list = document.getElementById('top-products-list');
    const rows = data?.lists?.topProducts || [];
    if (!list) return;

    if (!rows.length) {
      list.innerHTML = '<li class="text-body-secondary">No product sales yet.</li>';
      return;
    }

    list.innerHTML = rows.map((row, index) => `
      <li class="d-flex align-items-center mb-4">
        <div class="avatar avatar-sm me-3">
          <span class="avatar-initial rounded bg-label-primary">${index + 1}</span>
        </div>
        <div class="d-flex w-100 flex-wrap align-items-center justify-content-between gap-2">
          <div class="me-2">
            <h6 class="mb-0">${escapeHtml(row.name)}</h6>
            <small class="text-body-secondary">${escapeHtml(row.sku || '')} · ${Number(row.quantity || 0).toLocaleString()} sold</small>
          </div>
          <div class="user-progress">
            <h6 class="mb-0">${escapeHtml(row.displayRevenue || '')}</h6>
          </div>
        </div>
      </li>
    `).join('');
  }

  function renderLowStock(data) {
    const list = document.getElementById('low-stock-list');
    const rows = data?.lists?.lowStockProducts || [];
    if (!list) return;

    setStat('lowStock', rows.length.toLocaleString());

    if (!rows.length) {
      list.innerHTML = '<li class="text-body-secondary">All products are stocked.</li>';
      return;
    }

    list.innerHTML = rows.map((row) => `
      <li class="d-flex align-items-center mb-4">
        <div class="badge bg-label-warning me-3 rounded p-2">
          <i class="icon-base ti tabler-alert-triangle icon-md"></i>
        </div>
        <div class="d-flex w-100 flex-wrap align-items-center justify-content-between gap-2">
          <div class="me-2">
            <h6 class="mb-0">${escapeHtml(row.name)}</h6>
            <small class="text-body-secondary">${escapeHtml(row.sku || '')} · ${escapeHtml(row.displayPrice || '')}</small>
          </div>
          <div class="text-end">
            <span class="badge bg-label-danger">${Number(row.stock || 0)} left</span>
            <div><a class="small" href="${escapeHtml(row.edit_url || '#')}">Edit</a></div>
          </div>
        </div>
      </li>
    `).join('');
  }

  function renderRecentOrders(data) {
    const tbody = document.getElementById('recent-orders-body');
    const rows = data?.lists?.recentOrders || [];
    if (!tbody) return;

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-body-secondary py-5">No orders yet. Use Sell / Place Order to record the first sale.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((row) => `
      <tr>
        <td>
          <a href="${escapeHtml(row.details_url)}" class="fw-medium">${escapeHtml(row.order_number)}</a>
          <div class="text-body-secondary small">${escapeHtml(row.employee_name || '')}</div>
        </td>
        <td>
          <div>${escapeHtml(row.customer_name || 'Walk-in customer')}</div>
          <small class="text-body-secondary">${escapeHtml(row.table_number || '')}</small>
        </td>
        <td>
          <span class="text-capitalize">${escapeHtml(row.payment_method || 'cash')}</span>
          <div><span class="badge ${badgeClass(row.payment_status)} text-capitalize">${escapeHtml(row.payment_status)}</span></div>
        </td>
        <td><span class="badge ${badgeClass(row.status)} text-capitalize">${escapeHtml(row.status)}</span></td>
        <td class="fw-medium">${escapeHtml(row.displayTotal)}</td>
        <td>${escapeHtml(row.displayDate || '')}</td>
        <td class="text-end">
          <a href="${escapeHtml(row.details_url)}" class="btn btn-sm btn-label-primary">Details</a>
          <a href="${escapeHtml(row.receipt_url)}" target="_blank" class="btn btn-sm btn-label-secondary">Receipt</a>
        </td>
      </tr>
    `).join('');
  }

  function renderCards(data) {
    const cards = data.cards || {};
    setStat('todayRevenue', cards.todayRevenue?.display || money(0, data.currency));
    setStat('todayOrders', cards.todayOrders?.display || '0');
    setStat('monthRevenue', cards.monthRevenue?.display || money(0, data.currency));
    setStat('monthOrders', cards.monthOrders?.display || '0');
    setStat('products', cards.products?.display || '0');
    setStat('users', cards.users?.display || '0');
    setStat('balanceDue', cards.balanceDue?.display || money(0, data.currency));
    setStat('unpaidOrders', cards.balanceDue?.unpaidOrders || 0);

    changeBadge('monthRevenue', cards.monthRevenue?.change || 0);
    changeBadge('monthOrders', cards.monthOrders?.change || 0);

    if (data.bestSeller) {
      text('[data-best-seller-revenue]', data.bestSeller.displayRevenue || money(data.bestSeller.revenue, data.currency));
      text('[data-best-seller-name]', `${data.bestSeller.name} · ${Number(data.bestSeller.quantity || 0).toLocaleString()} sold`);
    } else {
      text('[data-best-seller-revenue]', money(0, data.currency));
      text('[data-best-seller-name]', 'No sales yet');
    }

    const updated = data.generatedAt
      ? new Intl.DateTimeFormat('en-RW', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.generatedAt))
      : 'Updated just now';
    text('[data-dashboard-updated]', `Updated ${updated}`);
  }

  function render(data) {
    const currency = data.currency || 'RWF';
    renderCards(data);
    renderRevenueChart(data, currency);
    renderDailyChart(data, currency);
    renderPaymentChart(data, currency);
    renderTopProducts(data);
    renderLowStock(data);
    renderRecentOrders(data);
  }

  async function loadDashboard() {
    clearAlert();
    if (refreshBtn) refreshBtn.disabled = true;

    try {
      const data = await getJSON(dashboardUrl);
      render(data);
    } catch (err) {
      console.error('[Mama Africa Dashboard] failed:', err.result || err);
      showAlert('danger', err.message || 'Could not load dashboard data.');
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  refreshBtn?.addEventListener('click', loadDashboard);
  document.addEventListener('mav:orders-synced', loadDashboard);
  window.addEventListener('online', loadDashboard);

  loadDashboard();
})();