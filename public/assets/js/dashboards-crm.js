/**
 * Mama Africa CRM Dashboard - RawMongo backed
 */
'use strict';

(function () {
  const page = document.getElementById('mama-africa-crm-dashboard');
  if (!page) return;

  const crmUrl = page.dataset.crmUrl || '/admin/crm/summary';
  const refreshBtn = document.getElementById('btn-refresh-crm');
  const alertEl = document.getElementById('crm-dashboard-alert');

  const chartState = Object.create(null);
  const chartColors = {
    primary: config.colors.primary,
    success: config.colors.success,
    warning: config.colors.warning,
    info: config.colors.info,
    danger: config.colors.danger,
    secondary: config.colors.secondary,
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
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value == null ? '' : String(value);
    });
  }

  function setStat(name, value) {
    document.querySelectorAll(`[data-crm-stat="${name}"]`).forEach((el) => {
      el.textContent = value == null ? '' : String(value);
    });
  }

  function changeBadge(name, value) {
    const n = Number(value || 0);
    const label = `${n > 0 ? '+' : ''}${n}%`;
    document.querySelectorAll(`[data-crm-change="${name}"]`).forEach((el) => {
      el.textContent = label;
      el.classList.remove('bg-label-success', 'bg-label-danger', 'bg-label-secondary');
      el.classList.add(n > 0 ? 'bg-label-success' : n < 0 ? 'bg-label-danger' : 'bg-label-secondary');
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

    const contentType = response.headers.get('content-type') || '';
    let result = {};
    if (contentType.includes('application/json')) result = await response.json().catch(() => ({}));
    else {
      const text = await response.text().catch(() => '');
      result = { message: text ? text.slice(0, 240) : '' };
    }

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `CRM request failed (${response.status})`), { response, result });
    }

    return result;
  }

  function renderChart(id, options) {
    const el = document.querySelector(`#${id}`);
    if (!el || !window.ApexCharts) return;

    if (chartState[id]) {
      chartState[id].updateOptions(options, true, true);
      return;
    }

    chartState[id] = new ApexCharts(el, options);
    chartState[id].render();
  }

  function emptyList(label) {
    return `<li class="text-center text-body-secondary py-4">${escapeHtml(label)}</li>`;
  }

  function initials(name) {
    return String(name || '?')
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  function badgeClass(status) {
    const value = String(status || '').toLowerCase();
    if (['paid', 'completed', 'active', 'success'].includes(value)) return 'bg-label-success';
    if (['partial', 'open', 'pending'].includes(value)) return 'bg-label-warning';
    if (['voided', 'cancelled', 'refunded', 'disabled', 'unpaid'].includes(value)) return 'bg-label-danger';
    return 'bg-label-secondary';
  }

  function renderCards(data) {
    const cards = data.cards || {};
    setStat('todayRevenue', cards.todayRevenue?.display || money(0, data.currency));
    setStat('customers', cards.customers?.display || '0');
    setStat('repeatRate', cards.repeatRate?.display || '0%');
    setStat('repeatCustomers', cards.repeatRate?.repeatCustomers || 0);
    setStat('balanceDue', cards.balanceDue?.display || money(0, data.currency));
    setStat('balanceDueCustomers', cards.balanceDue?.customers || 0);
    setStat('monthRevenue', cards.monthRevenue?.display || money(0, data.currency));

    changeBadge('todayRevenue', cards.todayRevenue?.change || 0);
    changeBadge('customers', cards.customers?.change || 0);

    const updated = data.generatedAt
      ? new Intl.DateTimeFormat('en-RW', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.generatedAt))
      : 'just now';
    text('[data-crm-updated]', `Updated ${updated}`);
  }

  function renderRevenueChart(data, currency) {
    const rows = data?.charts?.revenue || [];
    renderChart('crmRevenueTrend', {
      chart: { type: 'area', height: 360, toolbar: { show: false }, parentHeightOffset: 0 },
      series: [
        { name: 'Revenue', data: rows.map((row) => Number(row.revenue || 0)) },
        { name: 'Customers', data: rows.map((row) => Number(row.customers || 0)) },
      ],
      colors: [chartColors.primary, chartColors.info],
      stroke: { curve: 'smooth', width: [3, 2] },
      fill: { type: 'gradient', gradient: { opacityFrom: 0.35, opacityTo: 0.05 } },
      dataLabels: { enabled: false },
      grid: { borderColor: config.colors.borderColor },
      xaxis: { categories: rows.map((row) => row.label), labels: { style: { colors: config.colors.textMuted } } },
      yaxis: [
        { labels: { formatter: (value) => money(value, currency), style: { colors: config.colors.textMuted } } },
        { opposite: true, labels: { formatter: (value) => Math.round(value), style: { colors: config.colors.textMuted } } },
      ],
      tooltip: { y: [{ formatter: (value) => money(value, currency) }, { formatter: (value) => `${Math.round(value)} customers` }] },
      legend: { labels: { colors: config.colors.bodyColor } },
    });
  }

  function renderOrdersLastWeek(data) {
    const rows = data?.charts?.daily || [];
    renderChart('crmOrdersLastWeek', {
      chart: { type: 'bar', height: 240, toolbar: { show: false }, parentHeightOffset: 0 },
      series: [{ name: 'Orders', data: rows.map((row) => Number(row.orders || 0)) }],
      colors: [chartColors.primary],
      plotOptions: { bar: { borderRadius: 6, columnWidth: '45%' } },
      dataLabels: { enabled: false },
      grid: { show: false },
      xaxis: { categories: rows.map((row) => row.label), labels: { style: { colors: config.colors.textMuted } } },
      yaxis: { labels: { style: { colors: config.colors.textMuted } } },
      tooltip: { y: { formatter: (value) => `${Math.round(value)} orders` } },
    });
  }

  function renderHourlyOrders(data, currency) {
    const allRows = data?.charts?.hourly || [];
    const rows = allRows.filter((_, idx) => idx % 2 === 0);
    renderChart('crmHourlyOrders', {
      chart: { type: 'line', height: 240, toolbar: { show: false }, parentHeightOffset: 0 },
      series: [{ name: 'Revenue', data: rows.map((row) => Number(row.revenue || 0)) }],
      colors: [chartColors.warning],
      stroke: { curve: 'smooth', width: 3 },
      markers: { size: 3 },
      dataLabels: { enabled: false },
      grid: { borderColor: config.colors.borderColor },
      xaxis: { categories: rows.map((row) => row.label), labels: { style: { colors: config.colors.textMuted } } },
      yaxis: { labels: { formatter: (value) => money(value, currency), style: { colors: config.colors.textMuted } } },
      tooltip: { y: { formatter: (value) => money(value, currency) } },
    });
  }

  function renderPaymentMethods(data, currency) {
    const rows = data?.charts?.payments || [];
    renderChart('crmPaymentMethods', {
      chart: { type: 'donut', height: 250 },
      labels: rows.length ? rows.map((row) => row.label || row.method) : ['No payments'],
      series: rows.length ? rows.map((row) => Number(row.revenue || 0)) : [1],
      colors: [chartColors.primary, chartColors.success, chartColors.warning, chartColors.info, chartColors.secondary],
      stroke: { width: 0 },
      dataLabels: { enabled: false },
      legend: { position: 'bottom', labels: { colors: config.colors.bodyColor } },
      tooltip: { y: { formatter: (value) => rows.length ? money(value, currency) : 'No data' } },
      plotOptions: { pie: { donut: { size: '70%' } } },
    });
  }

  function renderSegments(data) {
    const rows = data?.charts?.segments || [];
    const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
    renderChart('crmCustomerSegments', {
      chart: { type: 'radialBar', height: 245, toolbar: { show: false } },
      series: rows.length ? rows.map((row) => total ? Number(((Number(row.count || 0) / total) * 100).toFixed(1)) : 0) : [0],
      labels: rows.length ? rows.map((row) => row.label) : ['No data'],
      colors: [chartColors.primary, chartColors.success, chartColors.warning, chartColors.info],
      plotOptions: { radialBar: { hollow: { size: '30%' }, dataLabels: { total: { show: true, label: 'Segments' } } } },
      legend: { show: false },
    });

    const legend = document.getElementById('crm-segment-legend');
    if (legend) {
      legend.innerHTML = rows.map((row) => `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="text-body-secondary">${escapeHtml(row.label)}</span>
          <span class="fw-medium">${Number(row.count || 0).toLocaleString()}</span>
        </div>
      `).join('') || '<p class="text-body-secondary mb-0">No customer segments yet.</p>';
    }
  }

  function renderTopCustomers(data) {
    const target = document.getElementById('crm-top-customers');
    const rows = data?.lists?.topCustomers || [];
    if (!target) return;
    if (!rows.length) {
      target.innerHTML = emptyList('No known customers yet. Record orders with customer name or phone to build CRM insights.');
      return;
    }

    target.innerHTML = rows.map((row) => `
      <li class="d-flex align-items-center justify-content-between mb-4">
        <div class="d-flex align-items-center">
          <div class="avatar me-3"><span class="avatar-initial rounded bg-label-primary">${escapeHtml(initials(row.name))}</span></div>
          <div>
            <h6 class="mb-0">${escapeHtml(row.name)}</h6>
            <small class="text-body-secondary">${escapeHtml(row.phone || 'No phone')} · ${Number(row.orders || 0).toLocaleString()} orders</small>
          </div>
        </div>
        <div class="text-end">
          <div class="fw-medium">${escapeHtml(row.displayRevenue)}</div>
          <a href="${escapeHtml(row.details_url || '#')}" class="small">Last order</a>
        </div>
      </li>
    `).join('');
  }

  function renderStaffPerformance(data) {
    const target = document.getElementById('crm-staff-performance');
    const rows = data?.lists?.staffPerformance || [];
    if (!target) return;
    if (!rows.length) {
      target.innerHTML = emptyList('No employee sales yet.');
      return;
    }

    target.innerHTML = rows.map((row) => `
      <li class="d-flex align-items-center justify-content-between mb-4">
        <div class="d-flex align-items-center">
          <div class="avatar me-3"><span class="avatar-initial rounded bg-label-success">${escapeHtml(initials(row.name))}</span></div>
          <div>
            <h6 class="mb-0">${escapeHtml(row.name)}</h6>
            <small class="text-body-secondary">${Number(row.orders || 0).toLocaleString()} orders · ${Number(row.items || 0).toLocaleString()} items</small>
          </div>
        </div>
        <div class="text-end">
          <div class="fw-medium">${escapeHtml(row.displayRevenue)}</div>
          <small class="text-body-secondary">${escapeHtml(row.displayLastSaleAt || '')}</small>
        </div>
      </li>
    `).join('');
  }

  function renderUnpaidOrders(data) {
    const target = document.getElementById('crm-unpaid-orders');
    const rows = data?.lists?.unpaidOrders || [];
    if (!target) return;
    if (!rows.length) {
      target.innerHTML = emptyList('No outstanding balances.');
      return;
    }

    target.innerHTML = rows.map((row) => `
      <li class="d-flex align-items-center justify-content-between mb-4">
        <div>
          <h6 class="mb-0">${escapeHtml(row.customer_name)}</h6>
          <small class="text-body-secondary">${escapeHtml(row.order_number)} · ${escapeHtml(row.displayDate || '')}</small>
        </div>
        <div class="text-end">
          <span class="badge bg-label-warning">${escapeHtml(row.displayBalanceDue)}</span>
          <div><a href="${escapeHtml(row.details_url)}" class="small">Details</a></div>
        </div>
      </li>
    `).join('');
  }

  function renderRecentOrders(data) {
    const tbody = document.getElementById('crm-recent-orders-body');
    const rows = data?.lists?.recentOrders || [];
    if (!tbody) return;

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-body-secondary py-5">No CRM activity yet. Place an order to populate this dashboard.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((row) => `
      <tr>
        <td>
          <a href="${escapeHtml(row.details_url)}" class="fw-medium">${escapeHtml(row.order_number)}</a>
          <div class="text-body-secondary small">${escapeHtml(row.table_number || '')}</div>
        </td>
        <td>
          <div>${escapeHtml(row.customer_name || 'Walk-in customer')}</div>
          <small class="text-body-secondary">${escapeHtml(row.customer_phone || '')}</small>
        </td>
        <td>${escapeHtml(row.employee_name || 'Unassigned')}</td>
        <td>
          <span class="text-capitalize">${escapeHtml(row.payment_method || 'cash')}</span>
          <div><span class="badge ${badgeClass(row.payment_status)} text-capitalize">${escapeHtml(row.payment_status || '')}</span></div>
        </td>
        <td class="fw-medium">${escapeHtml(row.displayTotal || '')}</td>
        <td>${escapeHtml(row.displayDate || '')}</td>
        <td class="text-end">
          <a href="${escapeHtml(row.details_url)}" class="btn btn-sm btn-label-primary">Details</a>
          <a href="${escapeHtml(row.receipt_url)}" target="_blank" class="btn btn-sm btn-label-secondary">Receipt</a>
        </td>
      </tr>
    `).join('');
  }

  function render(data) {
    const currency = data.currency || 'RWF';
    renderCards(data);
    renderRevenueChart(data, currency);
    renderOrdersLastWeek(data);
    renderHourlyOrders(data, currency);
    renderPaymentMethods(data, currency);
    renderSegments(data);
    renderTopCustomers(data);
    renderStaffPerformance(data);
    renderUnpaidOrders(data);
    renderRecentOrders(data);
  }

  async function loadCrm() {
    clearAlert();
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const data = await getJSON(crmUrl);
      render(data);
      if (Array.isArray(data.warnings) && data.warnings.length) {
        console.warn('[Mama Africa CRM] warnings:', data.warnings);
      }
    } catch (err) {
      console.error('[Mama Africa CRM] failed:', err.result || err);
      const status = err.response ? ` (HTTP ${err.response.status})` : '';
      showAlert('danger', `${err.message || 'Could not load CRM dashboard data.'}${status}`);
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  refreshBtn?.addEventListener('click', loadCrm);
  document.addEventListener('mav:orders-synced', loadCrm);
  window.addEventListener('online', loadCrm);

  loadCrm();
})();