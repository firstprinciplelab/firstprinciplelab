/**
 * RawNode VIP Enterprise Event Calendar
 * FullCalendar + RawNode REST + RawNode WebSocket rooms.
 */
'use strict';

(function () {
  const page = document.getElementById('calendar-page');
  if (!page) return;

  const urls = {
    bootstrap: page.dataset.bootstrapUrl || '/admin/calendar/bootstrap',
    users: page.dataset.usersUrl || '/admin/calendar/users',
    events: page.dataset.eventsUrl || '/admin/calendar/events',
    eventStore: page.dataset.eventStoreUrl || '/admin/calendar/events',
    eventShow: page.dataset.eventShowUrl || '/admin/calendar/events/:id',
    eventUpdate: page.dataset.eventUpdateUrl || '/admin/calendar/events/:id',
    eventDelete: page.dataset.eventDeleteUrl || '/admin/calendar/events/:id',
    eventRespond: page.dataset.eventRespondUrl || '/admin/calendar/events/:id/respond',
    eventActivity: page.dataset.eventActivityUrl || '/admin/calendar/events/:id/activity',
    calendars: page.dataset.calendarsUrl || '/admin/calendar/calendars',
    calendarShow: page.dataset.calendarShowUrl || '/admin/calendar/calendars/:id',
    calendarUpdate: page.dataset.calendarUpdateUrl || '/admin/calendar/calendars/:id',
    calendarDelete: page.dataset.calendarDeleteUrl || '/admin/calendar/calendars/:id',
    calendarInvite: page.dataset.calendarInviteUrl || '/admin/calendar/calendars/:id/members',
    calendarMembers: page.dataset.calendarMembersUrl || '/admin/calendar/calendars/:id/members',
    calendarMemberUpdate: page.dataset.calendarMemberUpdateUrl || '/admin/calendar/calendars/:id/members/:userId',
    calendarMemberDelete: page.dataset.calendarMemberDeleteUrl || '/admin/calendar/calendars/:id/members/:userId',
    calendarRespond: page.dataset.calendarRespondUrl || '/admin/calendar/calendars/:id/respond',
    notifications: page.dataset.notificationsUrl || '/admin/calendar/notifications',
  };

  const state = {
    booted: false,
    calendar: null,
    calendars: [],
    users: [],
    pendingInvitations: [],
    selectedCalendarIds: new Set(),
    currentEvent: null,
    currentCalendar: null,
    startPicker: null,
    endPicker: null,
    recurrenceUntilPicker: null,
    inlinePicker: null,
    socket: null,
    pollTimer: null,
    loading: 0,
  };

  const colorMap = {
    primary: 'primary',
    success: 'success',
    danger: 'danger',
    warning: 'warning',
    info: 'info',
    secondary: 'secondary',
    dark: 'dark',
  };

  function element(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#039;',
      '"': '&quot;',
    }[char]));
  }

  function endpoint(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function memberEndpoint(template, calendarId, userId) {
    return String(template || '')
      .replace(':id', encodeURIComponent(String(calendarId || '')))
      .replace(':userId', encodeURIComponent(String(userId || '')));
  }

  function showAlert(type, message, target = element('calendar-alert')) {
    if (!target) return;
    target.innerHTML = message ? `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message)}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>` : '';
  }

  function clearAlerts() {
    showAlert('', '', element('calendar-alert'));
    showAlert('', '', element('calendar-form-alert'));
    showAlert('', '', element('calendar-manager-alert'));
  }

  function setLoading(active) {
    state.loading += active ? 1 : -1;
    state.loading = Math.max(0, state.loading);
    element('calendar-loading')?.classList.toggle('d-none', state.loading === 0);
  }

  async function requestJson(url, options = {}) {
    setLoading(true);
    try {
      const headers = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
        ...(options.headers || {}),
      };
      if (options.body !== undefined && !(options.body instanceof FormData)) {
        headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      }

      const response = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...options,
        headers,
      });

      const contentType = response.headers.get('content-type') || '';
      const result = contentType.includes('application/json')
        ? await response.json().catch(() => ({}))
        : { message: (await response.text().catch(() => '')).slice(0, 500) };

      if (!response.ok || result.ok === false) {
        const error = result.error || {};
        throw Object.assign(
          new Error(error.message || result.message || `Request failed with ${response.status}`),
          { response, result, code: error.code, details: error.details },
        );
      }

      return result;
    } finally {
      setLoading(false);
    }
  }

  function currentScopes() {
    return Array.from(document.querySelectorAll('.calendar-scope:checked')).map((input) => input.value);
  }

  function selectedCalendarIds() {
    return [...state.selectedCalendarIds];
  }

  function setNativeSelect(id, value) {
    const select = element(id);
    if (!select) return;
    select.value = value == null ? '' : String(value);
    if (window.jQuery?.fn?.select2 && window.jQuery(select).data('select2')) {
      window.jQuery(select).val(value == null ? '' : value).trigger('change');
    }
  }

  function setMultiSelect(id, values = []) {
    const select = element(id);
    if (!select) return;
    const selected = new Set((Array.isArray(values) ? values : []).map(String));
    Array.from(select.options).forEach((option) => { option.selected = selected.has(option.value); });
    if (window.jQuery?.fn?.select2 && window.jQuery(select).data('select2')) {
      window.jQuery(select).val([...selected]).trigger('change');
    }
  }

  function getMultiSelect(id) {
    const select = element(id);
    if (!select) return [];
    if (window.jQuery?.fn?.select2 && window.jQuery(select).data('select2')) {
      return (window.jQuery(select).val() || []).map(String);
    }
    return Array.from(select.selectedOptions).map((option) => option.value);
  }

  function formatForInput(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function parseDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function calendarById(id) {
    return state.calendars.find((calendar) => String(calendar.id) === String(id)) || null;
  }

  function canCreateCalendar(calendar) {
    return !!calendar?.permissions?.canCreate;
  }

  function canManageCalendar(calendar) {
    return !!calendar?.permissions?.canManage;
  }

  function renderCalendarList() {
    const container = element('calendar-list');
    if (!container) return;

    element('calendar-list-empty')?.classList.toggle('d-none', state.calendars.length > 0);
    element('calendar-summary-text').textContent = `${state.calendars.length} accessible · ${state.pendingInvitations.length} pending`;

    container.innerHTML = state.calendars.map((calendar) => {
      const checked = state.selectedCalendarIds.has(String(calendar.id));
      const visibilityIcon = calendar.visibility === 'public'
        ? 'tabler-world'
        : calendar.visibility === 'team'
          ? 'tabler-users'
          : calendar.visibility === 'shared'
            ? 'tabler-user-share'
            : 'tabler-lock';
      const management = canManageCalendar(calendar)
        ? `<button type="button" class="btn btn-sm btn-icon btn-text-secondary" data-calendar-manage="${escapeHtml(calendar.id)}" title="Manage calendar"><i class="icon-base ti tabler-settings"></i></button>`
        : '';

      return `<div class="mav-calendar-item d-flex align-items-center gap-2" data-calendar-row="${escapeHtml(calendar.id)}">
        <input class="form-check-input calendar-checkbox mt-0" type="checkbox" value="${escapeHtml(calendar.id)}" id="calendar-${escapeHtml(calendar.id)}" ${checked ? 'checked' : ''}>
        <span class="mav-calendar-dot bg-${escapeHtml(colorMap[calendar.color] || 'primary')}"></span>
        <label class="flex-grow-1 min-w-0 mb-0" for="calendar-${escapeHtml(calendar.id)}">
          <span class="d-block text-heading text-truncate fw-medium">${escapeHtml(calendar.name)}</span>
          <small class="text-body-secondary d-flex align-items-center gap-1"><i class="icon-base ti ${visibilityIcon} icon-xs"></i>${escapeHtml(calendar.visibility)}</small>
        </label>
        ${calendar.public_url ? `<a class="btn btn-sm btn-icon btn-text-secondary" href="${escapeHtml(calendar.public_url)}" target="_blank" data-rn-no-sdspa title="Open public calendar"><i class="icon-base ti tabler-external-link"></i></a>` : ''}
        ${management}
      </div>`;
    }).join('');

    const selectAll = element('calendar-select-all');
    if (selectAll) selectAll.checked = state.calendars.length > 0 && state.selectedCalendarIds.size === state.calendars.length;
  }

  function renderPendingInvitations() {
    const container = element('pending-calendar-invitations');
    if (!container) return;

    if (!state.pendingInvitations.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = `<h6 class="mb-3">Calendar Invitations</h6>${state.pendingInvitations.map((invite) => `
      <div class="border rounded p-3 mb-2">
        <div class="d-flex align-items-start gap-2 mb-2">
          <span class="mav-calendar-dot bg-${escapeHtml(invite.color || 'primary')} mt-1"></span>
          <div class="min-w-0">
            <div class="fw-medium text-truncate">${escapeHtml(invite.name)}</div>
            <small class="text-body-secondary">Invited as ${escapeHtml(invite.role)}</small>
          </div>
        </div>
        <div class="btn-group btn-group-sm w-100">
          <button type="button" class="btn btn-label-success" data-calendar-invite-response="accepted" data-calendar-id="${escapeHtml(invite.calendar_id)}">Accept</button>
          <button type="button" class="btn btn-label-danger" data-calendar-invite-response="declined" data-calendar-id="${escapeHtml(invite.calendar_id)}">Decline</button>
        </div>
      </div>`).join('')}`;
  }

  function populateCalendarSelects() {
    const eventSelect = element('eventCalendar');
    if (eventSelect) {
      const current = eventSelect.value;
      const writable = state.calendars.filter(canCreateCalendar);
      eventSelect.innerHTML = writable.map((calendar) => `<option value="${escapeHtml(calendar.id)}">${escapeHtml(calendar.name)}</option>`).join('');
      if (writable.some((calendar) => String(calendar.id) === current)) eventSelect.value = current;
    }

    const userOptions = state.users.map((user) => `<option value="${escapeHtml(user.id)}" data-role="${escapeHtml(user.role || '')}" data-avatar="${escapeHtml(user.avatar || '')}">${escapeHtml(user.name)}${user.email ? ` · ${escapeHtml(user.email)}` : ''}</option>`).join('');
    for (const id of ['eventGuests', 'calendarManagerMembers']) {
      const select = element(id);
      if (select) select.innerHTML = userOptions;
    }
  }

  function initSelect2() {
    if (!window.jQuery?.fn?.select2) return;

    const eventGuests = window.jQuery('#eventGuests');
    if (eventGuests.length && !eventGuests.data('select2')) {
      eventGuests.select2({
        placeholder: 'Invite users',
        dropdownParent: eventGuests.closest('.offcanvas-body'),
        closeOnSelect: false,
      });
    }

    const reminders = window.jQuery('#eventReminders');
    if (reminders.length && !reminders.data('select2')) {
      reminders.select2({
        placeholder: 'Select reminders',
        dropdownParent: reminders.closest('.offcanvas-body'),
        closeOnSelect: false,
        minimumResultsForSearch: -1,
      });
    }

    const members = window.jQuery('#calendarManagerMembers');
    if (members.length && !members.data('select2')) {
      members.select2({
        placeholder: 'Select initial members',
        dropdownParent: window.jQuery('#calendarManagerModal'),
        closeOnSelect: false,
      });
    }
  }

  function initPickers() {
    const pickerOptions = {
      monthSelectorType: 'static',
      static: true,
      enableTime: true,
      dateFormat: 'Y-m-d H:i',
      time_24hr: true,
    };

    const startEl = element('eventStartDate');
    const endEl = element('eventEndDate');
    const recurrenceUntilEl = element('eventRecurrenceUntil');
    const inlineEl = document.querySelector('.inline-calendar');

    if (startEl && window.flatpickr && !startEl._flatpickr) state.startPicker = window.flatpickr(startEl, pickerOptions);
    else state.startPicker = startEl?._flatpickr || null;

    if (endEl && window.flatpickr && !endEl._flatpickr) state.endPicker = window.flatpickr(endEl, pickerOptions);
    else state.endPicker = endEl?._flatpickr || null;

    if (recurrenceUntilEl && window.flatpickr && !recurrenceUntilEl._flatpickr) {
      state.recurrenceUntilPicker = window.flatpickr(recurrenceUntilEl, {
        monthSelectorType: 'static',
        static: true,
        enableTime: false,
        dateFormat: 'Y-m-d',
      });
    } else state.recurrenceUntilPicker = recurrenceUntilEl?._flatpickr || null;

    if (inlineEl && window.flatpickr && !inlineEl._flatpickr) {
      state.inlinePicker = window.flatpickr(inlineEl, {
        monthSelectorType: 'static',
        static: true,
        inline: true,
        onChange(dates) {
          if (dates?.[0] && state.calendar) state.calendar.gotoDate(dates[0]);
        },
      });
    } else state.inlinePicker = inlineEl?._flatpickr || null;
  }

  function recurrencePayload() {
    return {
      frequency: element('eventRecurrenceFrequency')?.value || 'none',
      interval: Math.max(1, Number(element('eventRecurrenceInterval')?.value || 1) || 1),
      by_weekday: Array.from(document.querySelectorAll('.recurrence-weekday:checked')).map((input) => input.value),
      until: element('eventRecurrenceUntil')?.value || null,
      count: null,
    };
  }

  function updateRecurrenceUI() {
    const frequency = element('eventRecurrenceFrequency')?.value || 'none';
    document.querySelectorAll('.recurrence-field').forEach((field) => field.classList.toggle('d-none', frequency === 'none'));
    document.querySelectorAll('.recurrence-weekly-field').forEach((field) => field.classList.toggle('d-none', frequency !== 'weekly'));
    element('recurrence-summary').textContent = frequency === 'none'
      ? 'Does not repeat'
      : `${frequency.charAt(0).toUpperCase()}${frequency.slice(1)} recurrence`;
  }

  function setRecurrence(recurrence = {}) {
    element('eventRecurrenceFrequency').value = recurrence.frequency || 'none';
    element('eventRecurrenceInterval').value = recurrence.interval || 1;
    if (state.recurrenceUntilPicker) state.recurrenceUntilPicker.setDate(recurrence.until || '', false);
    else element('eventRecurrenceUntil').value = recurrence.until ? String(recurrence.until).slice(0, 10) : '';
    const weekdays = new Set((recurrence.by_weekday || recurrence.byWeekday || []).map(String));
    document.querySelectorAll('.recurrence-weekday').forEach((input) => { input.checked = weekdays.has(input.value); });
    updateRecurrenceUI();
  }

  function clearFormErrors() {
    document.querySelectorAll('#eventForm .is-invalid').forEach((input) => input.classList.remove('is-invalid'));
    document.querySelectorAll('[data-calendar-error]').forEach((error) => error.remove());
  }

  function fieldError(input, message) {
    if (!input) return;
    input.classList.add('is-invalid');
    const error = document.createElement('div');
    error.className = 'invalid-feedback d-block';
    error.dataset.calendarError = '1';
    error.textContent = message;
    (input.closest('.form-control-validation') || input.parentNode)?.appendChild(error);
  }

  function firstWritableCalendar() {
    return state.calendars.find(canCreateCalendar) || null;
  }

  function resetEventForm(start = new Date(), end = new Date(Date.now() + 60 * 60 * 1000)) {
    clearAlerts();
    clearFormErrors();
    state.currentEvent = null;
    state.currentCalendar = null;

    element('eventForm')?.reset?.();
    element('eventId').value = '';
    element('eventVersion').value = '';
    element('eventTitle').value = '';
    element('eventType').value = 'meeting';
    element('eventStatus').value = 'confirmed';
    element('eventTimezone').value = page.dataset.timezone || 'Africa/Kigali';
    element('eventLocation').value = '';
    element('eventURL').value = '';
    element('eventDescription').value = '';
    element('allDaySwitch').checked = false;

    const targetCalendar = firstWritableCalendar();
    if (targetCalendar) {
      setNativeSelect('eventCalendar', targetCalendar.id);
      element('eventVisibility').value = targetCalendar.default_event_visibility || (targetCalendar.visibility === 'public' ? 'public' : 'calendar');
    }

    setMultiSelect('eventGuests', []);
    setMultiSelect('eventReminders', ['15']);
    setRecurrence({ frequency: 'none', interval: 1, by_weekday: [] });

    if (state.startPicker) state.startPicker.setDate(start, true);
    else element('eventStartDate').value = formatForInput(start);
    if (state.endPicker) state.endPicker.setDate(end, true);
    else element('eventEndDate').value = formatForInput(end);

    element('addEventSidebarLabel').textContent = 'Add Event';
    element('calendar-event-mode-text').textContent = 'Create a private, shared, or public event.';
    element('addEventBtn').textContent = 'Save Event';
    element('addEventBtn').disabled = false;
    document.querySelector('.btn-delete-event')?.classList.add('d-none');
    element('event-invitation-response')?.classList.add('d-none');
    element('event-activity').innerHTML = '';
    element('event-activity-empty')?.classList.remove('d-none');
  }

  function showEventOffcanvas() {
    const offcanvas = element('addEventSidebar');
    if (!offcanvas) return;
    if (window.bootstrap?.Offcanvas) {
      window.bootstrap.Offcanvas.getOrCreateInstance(offcanvas).show();
    } else {
      offcanvas.classList.add('show');
      offcanvas.style.visibility = 'visible';
      document.body.classList.add('modal-open');
    }
  }

  function hideEventOffcanvas() {
    const offcanvas = element('addEventSidebar');
    if (!offcanvas) return;
    if (window.bootstrap?.Offcanvas) window.bootstrap.Offcanvas.getOrCreateInstance(offcanvas).hide();
    else {
      offcanvas.classList.remove('show');
      offcanvas.style.visibility = 'hidden';
      document.body.classList.remove('modal-open');
    }
  }

  function calendarModal() {
    const modal = element('calendarManagerModal');
    if (!modal || !window.bootstrap?.Modal) return null;
    return window.bootstrap.Modal.getOrCreateInstance(modal);
  }

  async function renderCalendarMembers(calendarId) {
    const section = element('calendar-existing-members-section');
    const container = element('calendar-existing-members');
    if (!section || !container) return;

    if (!calendarId) {
      section.classList.add('d-none');
      container.innerHTML = '';
      const inviteSelect = element('calendarManagerMembers');
      if (inviteSelect) Array.from(inviteSelect.options).forEach((option) => { option.disabled = false; });
      return;
    }

    section.classList.remove('d-none');
    container.innerHTML = '<div class="text-body-secondary small">Loading members…</div>';

    try {
      const result = await requestJson(endpoint(urls.calendarMembers, calendarId), { method: 'GET' });
      const members = result.members || result.data || [];
      element('calendar-members-count').textContent = `${members.length} member${members.length === 1 ? '' : 's'}`;

      const existingUserIds = new Set(members.map((member) => String(member.user_id)));
      const inviteSelect = element('calendarManagerMembers');
      if (inviteSelect) {
        Array.from(inviteSelect.options).forEach((option) => {
          option.disabled = existingUserIds.has(String(option.value));
          if (option.disabled) option.selected = false;
        });
        if (window.jQuery?.fn?.select2 && window.jQuery(inviteSelect).data('select2')) {
          window.jQuery(inviteSelect).val([]).trigger('change');
        }
      }

      container.innerHTML = members.length ? members.map((member) => `
        <div class="border rounded p-3 d-flex flex-column flex-md-row align-items-md-center gap-3" data-calendar-member-row="${escapeHtml(member.user_id)}">
          <div class="flex-grow-1 min-w-0">
            <div class="fw-medium text-truncate">${escapeHtml(member.name)}</div>
            <small class="text-body-secondary">${escapeHtml(member.email || '')} · ${escapeHtml(member.status)}</small>
          </div>
          <select class="form-select form-select-sm calendar-member-role" data-calendar-member-user="${escapeHtml(member.user_id)}" ${member.is_owner ? 'disabled' : ''} style="max-width:9rem">
            <option value="owner" ${member.role === 'owner' ? 'selected' : ''}>Owner</option>
            <option value="manager" ${member.role === 'manager' ? 'selected' : ''}>Manager</option>
            <option value="editor" ${member.role === 'editor' ? 'selected' : ''}>Editor</option>
            <option value="viewer" ${member.role === 'viewer' ? 'selected' : ''}>Viewer</option>
          </select>
          ${member.is_owner ? '<span class="badge bg-label-primary">Owner</span>' : `<button type="button" class="btn btn-sm btn-label-danger" data-calendar-member-remove="${escapeHtml(member.user_id)}">Remove</button>`}
        </div>`).join('') : '<div class="text-body-secondary small">No members yet.</div>';
    } catch (error) {
      container.innerHTML = `<div class="text-danger small">${escapeHtml(error.message || 'Could not load members.')}</div>`;
    }
  }

  async function openCalendarModal(calendar = null) {
    showAlert('', '', element('calendar-manager-alert'));
    state.currentCalendar = calendar;
    element('calendarManagerId').value = calendar?.id || '';
    element('calendarManagerName').value = calendar?.name || '';
    element('calendarManagerVisibility').value = calendar?.visibility || 'private';
    element('calendarManagerColor').value = calendar?.color || 'primary';
    element('calendarManagerTimezone').value = calendar?.timezone || page.dataset.timezone || 'Africa/Kigali';
    element('calendarManagerEventVisibility').value = calendar?.default_event_visibility || 'calendar';
    element('calendarManagerMemberRole').value = 'viewer';
    element('calendarManagerDescription').value = calendar?.description || '';
    setMultiSelect('calendarManagerMembers', []);
    element('calendarManagerModalTitle').textContent = calendar ? 'Manage Calendar' : 'Add Calendar';
    element('btn-save-calendar').textContent = calendar ? 'Update Calendar' : 'Save Calendar';
    calendarModal()?.show();
    renderCalendarMembers(calendar?.id || '');
    setTimeout(() => element('calendarManagerName')?.focus?.(), 120);
  }

  function normalizeEvent(payload) {
    const event = payload?.event || payload?.data || payload || {};
    return {
      id: String(event.id || event._id || ''),
      title: event.title || '',
      start: event.start || null,
      end: event.end || null,
      allDay: !!event.allDay,
      url: event.url || '',
      display: event.display || 'block',
      className: event.className || '',
      editable: event.editable !== false,
      startEditable: event.startEditable !== false,
      durationEditable: event.durationEditable !== false,
      extendedProps: {
        ...(event.extendedProps || {}),
        series_id: event.series_id || event.extendedProps?.series_id || String(event.id || event._id || '').split('::')[0],
      },
    };
  }

  function buildEventsUrl(info) {
    const url = new URL(urls.events, window.location.origin);
    if (info?.startStr) url.searchParams.set('start', info.startStr);
    if (info?.endStr) url.searchParams.set('end', info.endStr);
    url.searchParams.set('calendar_ids', selectedCalendarIds().join(','));
    url.searchParams.set('scope', currentScopes().join(','));
    const type = element('calendar-type-filter')?.value || '';
    const status = element('calendar-status-filter')?.value || '';
    if (type) url.searchParams.set('type', type);
    if (status) url.searchParams.set('status', status);
    url.searchParams.set('_', Date.now().toString(36));
    return url.pathname + url.search;
  }

  function getCalendarConstructor() {
    return window.Calendar || window.FullCalendar?.Calendar || null;
  }

  function getPlugins() {
    const plugins = [];
    if (window.dayGridPlugin) plugins.push(window.dayGridPlugin);
    if (window.interactionPlugin) plugins.push(window.interactionPlugin);
    if (window.listPlugin) plugins.push(window.listPlugin);
    if (window.timegridPlugin) plugins.push(window.timegridPlugin);
    return plugins.length ? plugins : undefined;
  }

  function eventMatchesSearch(event) {
    const term = element('calendar-search')?.value?.trim().toLowerCase() || '';
    if (!term) return true;
    const haystack = [
      event.title,
      event.extendedProps?.location,
      event.extendedProps?.description,
      event.extendedProps?.calendar_name,
      event.extendedProps?.type,
    ].join(' ').toLowerCase();
    return haystack.includes(term);
  }

  function initFullCalendar() {
    const root = element('calendar');
    const Calendar = getCalendarConstructor();
    if (!root || !Calendar) {
      showAlert('danger', 'FullCalendar did not load. Check the vendor calendar script.');
      return;
    }

    state.calendar?.destroy?.();
    const options = {
      initialView: 'dayGridMonth',
      plugins: getPlugins(),
      editable: true,
      dragScroll: true,
      dayMaxEvents: 3,
      eventResizableFromStart: true,
      navLinks: true,
      nowIndicator: true,
      direction: window.isRtl ? 'rtl' : 'ltr',
      headerToolbar: {
        start: 'sidebarToggle,prev,next today',
        center: 'title',
        end: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
      },
      customButtons: { sidebarToggle: { text: 'Sidebar' } },
      events(info, success, failure) {
        requestJson(buildEventsUrl(info), { method: 'GET' })
          .then((result) => {
            const events = (result.events || result.data || []).map(normalizeEvent).filter(eventMatchesSearch);
            success(events);
          })
          .catch((error) => {
            console.error('[Calendar] load failed', error.result || error);
            showAlert('danger', error.message || 'Could not load calendar events.');
            failure?.(error);
          });
      },
      dateClick(info) {
        const start = info.date || new Date();
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        resetEventForm(start, end);
        showEventOffcanvas();
      },
      eventClick(info) {
        info.jsEvent?.preventDefault?.();
        loadEventDetails(info.event.extendedProps?.series_id || info.event.id);
      },
      eventDrop: patchEventDates,
      eventResize: patchEventDates,
      eventDidMount(info) {
        const props = info.event.extendedProps || {};
        info.el.title = `${info.event.title}${props.location ? ` · ${props.location}` : ''}`;
      },
      datesSet() {
        const toggle = document.querySelector('.fc-sidebarToggle-button');
        if (toggle) {
          toggle.classList.remove('fc-button-primary');
          toggle.classList.add('d-lg-none', 'd-inline-block', 'ps-0');
          toggle.innerHTML = '<i class="icon-base ti tabler-menu-2 icon-lg text-heading"></i>';
          toggle.dataset.bsToggle = 'sidebar';
          toggle.dataset.target = '#app-calendar-sidebar';
        }
      },
    };
    if (!options.plugins) delete options.plugins;

    state.calendar = new Calendar(root, options);
    state.calendar.render();
  }

  async function loadBootstrap({ preserveSelection = true } = {}) {
    const previous = new Set(state.selectedCalendarIds);
    const result = await requestJson(urls.bootstrap, { method: 'GET' });
    state.calendars = result.calendars || [];
    state.users = result.users || [];
    state.pendingInvitations = result.pendingInvitations || [];

    const available = new Set(state.calendars.map((calendar) => String(calendar.id)));
    if (preserveSelection && previous.size) {
      state.selectedCalendarIds = new Set([...previous].filter((id) => available.has(id)));
    }
    if (!state.selectedCalendarIds.size) state.selectedCalendarIds = new Set(available);

    renderCalendarList();
    renderPendingInvitations();
    populateCalendarSelects();
    initSelect2();
    subscribeRealtimeRooms();
    return result;
  }

  async function loadEventDetails(eventId) {
    try {
      const result = await requestJson(endpoint(urls.eventShow, eventId), { method: 'GET' });
      const event = result.event || result;
      state.currentEvent = event;

      element('eventId').value = event.series_id || event.id || '';
      element('eventVersion').value = event.extendedProps?.version || '';
      element('eventTitle').value = event.title || '';
      setNativeSelect('eventCalendar', event.extendedProps?.calendar_id || event.calendar?.id || '');
      element('eventType').value = event.extendedProps?.type || 'meeting';
      element('eventVisibility').value = event.extendedProps?.visibility || 'calendar';
      element('eventStatus').value = event.extendedProps?.status || 'confirmed';
      element('eventTimezone').value = event.extendedProps?.timezone || page.dataset.timezone || 'Africa/Kigali';
      element('eventLocation').value = event.extendedProps?.location || '';
      element('eventURL').value = event.url || '';
      element('eventDescription').value = event.extendedProps?.description || '';
      element('allDaySwitch').checked = !!event.allDay;
      setMultiSelect('eventGuests', event.extendedProps?.attendee_ids || []);
      setMultiSelect('eventReminders', (event.extendedProps?.reminders || []).map(String));
      setRecurrence(event.extendedProps?.recurrence || { frequency: 'none' });

      const start = parseDate(event.start);
      const end = parseDate(event.end) || start;
      if (state.startPicker) state.startPicker.setDate(start || '', true);
      else element('eventStartDate').value = formatForInput(start);
      if (state.endPicker) state.endPicker.setDate(end || '', true);
      else element('eventEndDate').value = formatForInput(end);

      const permissions = event.extendedProps?.permissions || {};
      element('addEventSidebarLabel').textContent = permissions.canEdit ? 'Update Event' : 'Event Details';
      element('calendar-event-mode-text').textContent = `${event.extendedProps?.calendar_name || 'Calendar'} · ${event.extendedProps?.visibility || 'calendar'} visibility`;
      element('addEventBtn').classList.toggle('d-none', !permissions.canEdit);
      document.querySelector('.btn-delete-event')?.classList.toggle('d-none', !permissions.canDelete);

      const responsePanel = element('event-invitation-response');
      responsePanel?.classList.toggle('d-none', !permissions.canRespond);
      element('event-attendee-status-text').textContent = event.extendedProps?.attendee_status || 'pending';

      setFormDisabled(!permissions.canEdit);
      await loadEventActivity();
      showEventOffcanvas();
    } catch (error) {
      showAlert('danger', error.message || 'Could not load event.');
    }
  }

  function setFormDisabled(disabled) {
    document.querySelectorAll('#eventForm input:not([type="hidden"]), #eventForm select, #eventForm textarea').forEach((control) => {
      if (control.closest('#event-invitation-response')) return;
      control.disabled = !!disabled;
    });
    document.querySelectorAll('#event-invitation-response button').forEach((button) => { button.disabled = false; });
  }

  function readEventPayload() {
    return {
      calendar_id: element('eventCalendar')?.value || '',
      title: element('eventTitle')?.value?.trim() || '',
      type: element('eventType')?.value || 'meeting',
      visibility: element('eventVisibility')?.value || 'calendar',
      status: element('eventStatus')?.value || 'confirmed',
      start: element('eventStartDate')?.value || '',
      end: element('eventEndDate')?.value || '',
      allDay: !!element('allDaySwitch')?.checked,
      timezone: element('eventTimezone')?.value?.trim() || 'Africa/Kigali',
      location: element('eventLocation')?.value?.trim() || '',
      url: element('eventURL')?.value?.trim() || '',
      description: element('eventDescription')?.value?.trim() || '',
      attendee_ids: getMultiSelect('eventGuests'),
      reminders: getMultiSelect('eventReminders').map(Number),
      recurrence: recurrencePayload(),
      version: element('eventVersion')?.value || undefined,
    };
  }

  function validateEvent(payload) {
    clearFormErrors();
    let valid = true;
    if (!payload.title) {
      fieldError(element('eventTitle'), 'Event title is required.');
      valid = false;
    }
    if (!payload.calendar_id) {
      showAlert('danger', 'Select a calendar.', element('calendar-form-alert'));
      valid = false;
    }
    if (!payload.start) {
      fieldError(element('eventStartDate'), 'Start date is required.');
      valid = false;
    }
    if (payload.start && payload.end && new Date(payload.end).getTime() < new Date(payload.start).getTime()) {
      fieldError(element('eventEndDate'), 'End date must be after start date.');
      valid = false;
    }
    return valid;
  }

  async function saveEvent() {
    const payload = readEventPayload();
    if (!validateEvent(payload)) return;

    const eventId = element('eventId')?.value || '';
    const button = element('addEventBtn');
    const original = button?.textContent || 'Save Event';
    try {
      if (button) { button.disabled = true; button.textContent = eventId ? 'Updating…' : 'Saving…'; }
      const result = await requestJson(eventId ? endpoint(urls.eventUpdate, eventId) : urls.eventStore, {
        method: eventId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      hideEventOffcanvas();
      showAlert('success', result.message || (eventId ? 'Event updated.' : 'Event created.'));
      state.calendar?.refetchEvents();
      await loadBootstrap();
    } catch (error) {
      if (error.response?.status === 409) state.calendar?.refetchEvents();
      showAlert('danger', error.message || 'Could not save event.', element('calendar-form-alert'));
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  async function cancelEvent() {
    const eventId = element('eventId')?.value || '';
    if (!eventId || !window.confirm('Cancel this event for all attendees?')) return;
    try {
      await requestJson(endpoint(urls.eventDelete, eventId), { method: 'DELETE' });
      hideEventOffcanvas();
      showAlert('success', 'Event cancelled.');
      state.calendar?.refetchEvents();
    } catch (error) {
      showAlert('danger', error.message || 'Could not cancel event.', element('calendar-form-alert'));
    }
  }

  async function respondToEvent(response) {
    const eventId = element('eventId')?.value || '';
    if (!eventId) return;
    try {
      const result = await requestJson(endpoint(urls.eventRespond, eventId), {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
      element('event-attendee-status-text').textContent = result.response || response;
      showAlert('success', result.message || `Invitation ${response}.`, element('calendar-form-alert'));
      state.calendar?.refetchEvents();
    } catch (error) {
      showAlert('danger', error.message || 'Could not respond to invitation.', element('calendar-form-alert'));
    }
  }

  async function loadEventActivity() {
    const eventId = element('eventId')?.value || '';
    const container = element('event-activity');
    if (!container) return;
    if (!eventId) {
      container.innerHTML = '';
      element('event-activity-empty')?.classList.remove('d-none');
      return;
    }

    element('event-activity-loading')?.classList.remove('d-none');
    try {
      const result = await requestJson(endpoint(urls.eventActivity, eventId), { method: 'GET' });
      const rows = result.activity || result.data || [];
      element('event-activity-empty')?.classList.toggle('d-none', rows.length > 0);
      container.innerHTML = rows.map((row) => `<div class="mav-activity-item">
        <div class="fw-medium">${escapeHtml(row.summary || row.action)}</div>
        <small class="text-body-secondary">${escapeHtml(row.actor_name || 'User')} · ${escapeHtml(row.created_at ? new Date(row.created_at).toLocaleString() : '')}</small>
      </div>`).join('');
    } catch (error) {
      container.innerHTML = `<div class="text-danger small">${escapeHtml(error.message || 'Could not load activity.')}</div>`;
    } finally {
      element('event-activity-loading')?.classList.add('d-none');
    }
  }

  async function patchEventDates(info) {
    const event = info.event;
    const props = event.extendedProps || {};
    if (!props.permissions?.canEdit || props.recurring) {
      info.revert?.();
      showAlert('warning', props.recurring ? 'Recurring event dates must be edited from the event form.' : 'You cannot move this event.');
      return;
    }

    try {
      await requestJson(endpoint(urls.eventUpdate, props.series_id || event.id), {
        method: 'PATCH',
        body: JSON.stringify({
          calendar_id: props.calendar_id,
          title: event.title,
          type: props.type,
          visibility: props.visibility,
          status: props.status,
          start: event.start?.toISOString?.() || null,
          end: event.end?.toISOString?.() || null,
          allDay: !!event.allDay,
          timezone: props.timezone,
          location: props.location,
          url: event.url || '',
          description: props.description,
          version: props.version,
        }),
      });
      state.calendar?.refetchEvents();
    } catch (error) {
      info.revert?.();
      showAlert('danger', error.message || 'Could not move event.');
    }
  }

  async function saveCalendar() {
    const id = element('calendarManagerId')?.value || '';
    const payload = {
      name: element('calendarManagerName')?.value?.trim() || '',
      visibility: element('calendarManagerVisibility')?.value || 'private',
      color: element('calendarManagerColor')?.value || 'primary',
      timezone: element('calendarManagerTimezone')?.value?.trim() || 'Africa/Kigali',
      default_event_visibility: element('calendarManagerEventVisibility')?.value || 'calendar',
      member_ids: getMultiSelect('calendarManagerMembers'),
      member_role: element('calendarManagerMemberRole')?.value || 'viewer',
      description: element('calendarManagerDescription')?.value?.trim() || '',
    };
    if (!payload.name) {
      showAlert('danger', 'Calendar name is required.', element('calendar-manager-alert'));
      return;
    }

    const button = element('btn-save-calendar');
    const original = button?.textContent || 'Save Calendar';
    try {
      if (button) { button.disabled = true; button.textContent = 'Saving…'; }
      const result = await requestJson(id ? endpoint(urls.calendarUpdate, id) : urls.calendars, {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });

      if (id && payload.member_ids.length) {
        for (const userId of payload.member_ids) {
          await requestJson(endpoint(urls.calendarInvite, id), {
            method: 'POST',
            body: JSON.stringify({ user_id: userId, role: payload.member_role }),
          });
        }
      }

      calendarModal()?.hide();
      showAlert('success', result.message || 'Calendar saved.');
      await loadBootstrap({ preserveSelection: false });
      state.calendar?.refetchEvents();
    } catch (error) {
      showAlert('danger', error.message || 'Could not save calendar.', element('calendar-manager-alert'));
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  async function respondToCalendarInvitation(calendarId, response) {
    try {
      const result = await requestJson(endpoint(urls.calendarRespond, calendarId), {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
      showAlert('success', result.message || `Calendar invitation ${response}.`);
      await loadBootstrap({ preserveSelection: false });
      state.calendar?.refetchEvents();
    } catch (error) {
      showAlert('danger', error.message || 'Could not respond to calendar invitation.');
    }
  }

  function subscribeRealtimeRooms() {
    if (!state.socket?.connected) return;
    state.socket.emit?.('calendar:subscribe', {
      calendarIds: state.calendars.map((calendar) => String(calendar.id)),
    });
  }

  function initRealtime() {
    if (state.socket || page.dataset.realtime === 'false') return;
    try {
      const factory = window.io || window.RawNode?.io || window.RawNode?.ws;
      if (typeof factory !== 'function') throw new Error('RawNode WebSocket client is unavailable.');
      const socket = factory('/calendar');
      state.socket = socket;
      socket.on?.('connect', subscribeRealtimeRooms);
      socket.on?.('calendar:changed', () => {
        loadBootstrap().catch(() => {});
        state.calendar?.refetchEvents();
      });
      socket.on?.('calendar:event:reminder', (payload) => {
        showAlert('info', payload?.message || 'Calendar reminder.');
      });
      socket.on?.('disconnect', () => startPolling());
    } catch {
      startPolling();
    }
  }

  function startPolling() {
    if (state.pollTimer) return;
    const interval = Math.max(15_000, Number(page.dataset.pollMs || 60_000) || 60_000);
    state.pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        state.calendar?.refetchEvents();
      }
    }, interval);
  }

  function bindActions() {
    element('btn-refresh-calendar')?.addEventListener('click', async () => {
      await loadBootstrap();
      state.calendar?.refetchEvents();
    });

    element('btn-add-calendar')?.addEventListener('click', () => openCalendarModal());
    element('btn-save-calendar')?.addEventListener('click', saveCalendar);
    element('calendar-manager-form')?.addEventListener('submit', (event) => { event.preventDefault(); saveCalendar(); });

    document.querySelectorAll('[data-calendar-add]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        resetEventForm();
        showEventOffcanvas();
      });
    });

    element('addEventBtn')?.addEventListener('click', saveEvent);
    document.querySelector('.btn-delete-event')?.addEventListener('click', cancelEvent);
    document.querySelector('.btn-cancel')?.addEventListener('click', hideEventOffcanvas);
    element('btn-refresh-event-activity')?.addEventListener('click', loadEventActivity);

    element('eventRecurrenceFrequency')?.addEventListener('change', updateRecurrenceUI);
    element('eventCalendar')?.addEventListener('change', (event) => {
      const calendar = calendarById(event.target.value);
      if (!state.currentEvent && calendar) element('eventVisibility').value = calendar.default_event_visibility || 'calendar';
    });

    element('calendar-select-all')?.addEventListener('change', (event) => {
      state.selectedCalendarIds = event.target.checked
        ? new Set(state.calendars.map((calendar) => String(calendar.id)))
        : new Set();
      renderCalendarList();
      state.calendar?.refetchEvents();
    });

    for (const id of ['calendar-search', 'calendar-type-filter', 'calendar-status-filter']) {
      element(id)?.addEventListener(id === 'calendar-search' ? 'input' : 'change', () => state.calendar?.refetchEvents());
    }
    document.querySelectorAll('.calendar-scope').forEach((input) => input.addEventListener('change', () => state.calendar?.refetchEvents()));

    page.addEventListener('change', (event) => {
      const memberRole = event.target.closest('.calendar-member-role');
      if (memberRole) {
        const calendarId = element('calendarManagerId')?.value || '';
        const memberUserId = memberRole.dataset.calendarMemberUser;
        requestJson(memberEndpoint(urls.calendarMemberUpdate, calendarId, memberUserId), {
          method: 'PATCH',
          body: JSON.stringify({ role: memberRole.value }),
        }).catch((error) => showAlert('danger', error.message || 'Could not update member.', element('calendar-manager-alert')));
        return;
      }

      const checkbox = event.target.closest('.calendar-checkbox');
      if (!checkbox) return;
      if (checkbox.checked) state.selectedCalendarIds.add(String(checkbox.value));
      else state.selectedCalendarIds.delete(String(checkbox.value));
      renderCalendarList();
      subscribeRealtimeRooms();
      state.calendar?.refetchEvents();
    });

    page.addEventListener('click', (event) => {
      const manage = event.target.closest('[data-calendar-manage]');
      if (manage) {
        event.preventDefault();
        openCalendarModal(calendarById(manage.dataset.calendarManage));
        return;
      }

      const calendarResponse = event.target.closest('[data-calendar-invite-response]');
      if (calendarResponse) {
        event.preventDefault();
        respondToCalendarInvitation(calendarResponse.dataset.calendarId, calendarResponse.dataset.calendarInviteResponse);
        return;
      }

      const removeMember = event.target.closest('[data-calendar-member-remove]');
      if (removeMember) {
        event.preventDefault();
        const calendarId = element('calendarManagerId')?.value || '';
        const memberUserId = removeMember.dataset.calendarMemberRemove;
        if (calendarId && memberUserId && window.confirm('Remove this member from the calendar?')) {
          requestJson(memberEndpoint(urls.calendarMemberDelete, calendarId, memberUserId), { method: 'DELETE' })
            .then(() => renderCalendarMembers(calendarId))
            .then(() => loadBootstrap())
            .catch((error) => showAlert('danger', error.message || 'Could not remove member.', element('calendar-manager-alert')));
        }
        return;
      }

      const eventResponse = event.target.closest('[data-event-response]');
      if (eventResponse) {
        event.preventDefault();
        respondToEvent(eventResponse.dataset.eventResponse);
      }
    });

    element('addEventSidebar')?.addEventListener('hidden.bs.offcanvas', () => {
      setFormDisabled(false);
      resetEventForm();
    });

    window.addEventListener('online', () => {
      loadBootstrap().catch(() => {});
      state.calendar?.refetchEvents();
    });
  }

  async function boot() {
    if (state.booted) return;
    state.booted = true;

    try {
      await loadBootstrap({ preserveSelection: false });
      initPickers();
      initSelect2();
      bindActions();
      initFullCalendar();
      initRealtime();
    } catch (error) {
      state.booted = false;
      console.error('[Calendar] boot failed', error);
      showAlert('danger', error.message || 'Could not initialize the calendar.');
    }
  }

  function scheduleBoot() {
    if (typeof queueMicrotask === 'function') queueMicrotask(boot);
    else setTimeout(boot, 0);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
  else scheduleBoot();

  document.addEventListener('raw:page', scheduleBoot);
  document.addEventListener('raw:updated', scheduleBoot);
})();
