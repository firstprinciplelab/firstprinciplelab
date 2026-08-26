/**
 * Mama Africa VIP Calendar - RawMongo backed
 */
'use strict';

(function () {
  const page = document.getElementById('calendar-page');
  if (!page) return;

  const eventsUrl = page.dataset.eventsUrl || '/admin/calendar/events';
  const storeUrl = page.dataset.storeUrl || '/admin/calendar/events';
  const showUrlTemplate = page.dataset.showUrl || '/admin/calendar/events/:id';
  const updateUrlTemplate = page.dataset.updateUrl || '/admin/calendar/events/:id';
  const deleteUrlTemplate = page.dataset.deleteUrl || '/admin/calendar/events/:id';

  let calendar = null;
  let startPicker = null;
  let endPicker = null;
  let inlinePicker = null;
  let currentEvent = null;
  let booted = false;

  const calendarColors = {
    Business: 'primary',
    Personal: 'danger',
    Family: 'warning',
    Holiday: 'success',
    ETC: 'info',
  };

  function $(selector) {
    return window.jQuery ? window.jQuery(selector) : null;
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
    return String(template || '').replace(':id', encodeURIComponent(id));
  }

  function element(id) {
    return document.getElementById(id);
  }

  function showAlert(type, message, target = element('calendar-alert')) {
    if (!target) return;
    target.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlerts() {
    const pageAlert = element('calendar-alert');
    const formAlert = element('calendar-form-alert');
    if (pageAlert) pageAlert.innerHTML = '';
    if (formAlert) formAlert.innerHTML = '';
  }

  function requestHeaders(extra = {}) {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
      ...extra,
    };
  }

  async function requestJson(url, options = {}) {
    const headers = requestHeaders(options.headers || {});
    const response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers,
    });

    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 260) };

    if (!response.ok || result.ok === false) {
      throw Object.assign(new Error(result.message || `Request failed with ${response.status}`), { response, result });
    }

    return result;
  }

  function selectedCalendars() {
    const checked = Array.from(document.querySelectorAll('.input-filter:checked'));
    return checked.map((input) => String(input.dataset.value || '').toLowerCase()).filter(Boolean);
  }

  function buildEventsUrl(info) {
    const url = new URL(eventsUrl, window.location.origin);
    if (info?.startStr) url.searchParams.set('start', info.startStr);
    if (info?.endStr) url.searchParams.set('end', info.endStr);
    url.searchParams.set('calendars', selectedCalendars().join(','));
    url.searchParams.set('_', Date.now().toString(36));
    return url.pathname + url.search;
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
      extendedProps: {
        calendar: event.extendedProps?.calendar || event.calendar || 'Business',
        location: event.extendedProps?.location || event.location || '',
        guests: event.extendedProps?.guests || event.guests || [],
        description: event.extendedProps?.description || event.description || '',
        status: event.extendedProps?.status || event.status || 'active',
      },
    };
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
    if (!plugins.length && window.FullCalendar) return undefined;
    return plugins;
  }

  function direction() {
    return window.isRtl ? 'rtl' : 'ltr';
  }

  function calendarEventClass(info) {
    const calendarName = info.event.extendedProps?.calendar || 'Business';
    const color = calendarColors[calendarName] || 'primary';
    return [`bg-label-${color}`];
  }

  function formatDateForInput(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function showOffcanvas() {
    const offcanvasEl = element('addEventSidebar');
    if (!offcanvasEl) return;

    const Offcanvas = window.bootstrap?.Offcanvas;
    if (Offcanvas) {
      Offcanvas.getOrCreateInstance(offcanvasEl).show();
      return;
    }

    offcanvasEl.classList.add('show');
    offcanvasEl.style.visibility = 'visible';
    document.body.classList.add('modal-open');
  }

  function hideOffcanvas() {
    const offcanvasEl = element('addEventSidebar');
    if (!offcanvasEl) return;

    const Offcanvas = window.bootstrap?.Offcanvas;
    if (Offcanvas) {
      Offcanvas.getOrCreateInstance(offcanvasEl).hide();
      return;
    }

    offcanvasEl.classList.remove('show');
    offcanvasEl.style.visibility = 'hidden';
    document.body.classList.remove('modal-open');
  }

  function setSelectValue(selector, value) {
    const el = document.querySelector(selector);
    if (!el) return;
    el.value = value || '';
    if (window.jQuery && window.jQuery.fn?.select2) window.jQuery(el).val(value || '').trigger('change');
  }

  function getSelectValue(selector) {
    const el = document.querySelector(selector);
    if (!el) return '';
    if (window.jQuery && window.jQuery.fn?.select2) return window.jQuery(el).val();
    return el.value;
  }

  function clearFormErrors() {
    document.querySelectorAll('.event-form .is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    document.querySelectorAll('[data-calendar-error]').forEach((el) => el.remove());
  }

  function showFieldError(input, message) {
    if (!input) return;
    input.classList.add('is-invalid');

    const error = document.createElement('div');
    error.className = 'invalid-feedback d-block';
    error.dataset.calendarError = '1';
    error.textContent = message;

    const parent = input.closest('.form-control-validation') || input.closest('.mb-5') || input.parentNode;
    parent?.appendChild(error);
  }

  function resetForm(startDate = null, endDate = null) {
    clearAlerts();
    clearFormErrors();
    currentEvent = null;

    const form = element('eventForm');
    form?.reset?.();

    element('eventId').value = '';
    element('eventTitle').value = '';
    element('eventURL').value = '';
    element('eventLocation').value = '';
    element('eventDescription').value = '';
    element('allDaySwitch').checked = false;

    setSelectValue('#eventLabel', 'Business');
    setSelectValue('#eventGuests', []);

    const now = startDate || new Date();
    const later = endDate || new Date(now.getTime() + 60 * 60 * 1000);

    if (startPicker) startPicker.setDate(now, true);
    else element('eventStartDate').value = formatDateForInput(now);

    if (endPicker) endPicker.setDate(later, true);
    else element('eventEndDate').value = formatDateForInput(later);

    element('addEventSidebarLabel').textContent = 'Add Event';
    element('calendar-event-mode-text').textContent = 'Create a schedule item.';
    element('addEventBtn').textContent = 'Add';
    element('addEventBtn').classList.add('btn-add-event');
    element('addEventBtn').classList.remove('btn-update-event');
    document.querySelector('.btn-delete-event')?.classList.add('d-none');
  }

  function fillFormFromEvent(fcEvent) {
    clearAlerts();
    clearFormErrors();
    currentEvent = fcEvent;

    element('eventId').value = fcEvent.id || '';
    element('eventTitle').value = fcEvent.title || '';
    element('eventURL').value = fcEvent.url || '';
    element('eventLocation').value = fcEvent.extendedProps?.location || '';
    element('eventDescription').value = fcEvent.extendedProps?.description || '';
    element('allDaySwitch').checked = !!fcEvent.allDay;

    setSelectValue('#eventLabel', fcEvent.extendedProps?.calendar || 'Business');
    setSelectValue('#eventGuests', fcEvent.extendedProps?.guests || []);

    if (startPicker) startPicker.setDate(fcEvent.start || new Date(), true);
    else element('eventStartDate').value = formatDateForInput(fcEvent.start);

    if (endPicker) endPicker.setDate(fcEvent.end || fcEvent.start || new Date(), true);
    else element('eventEndDate').value = formatDateForInput(fcEvent.end || fcEvent.start);

    element('addEventSidebarLabel').textContent = 'Update Event';
    element('calendar-event-mode-text').textContent = `Editing ${fcEvent.title || 'event'}`;
    element('addEventBtn').textContent = 'Update';
    element('addEventBtn').classList.remove('btn-add-event');
    element('addEventBtn').classList.add('btn-update-event');
    document.querySelector('.btn-delete-event')?.classList.remove('d-none');
  }

  function readFormPayload() {
    return {
      title: element('eventTitle')?.value?.trim() || '',
      calendar: getSelectValue('#eventLabel') || 'Business',
      start: element('eventStartDate')?.value || '',
      end: element('eventEndDate')?.value || '',
      allDay: !!element('allDaySwitch')?.checked,
      url: element('eventURL')?.value?.trim() || '',
      location: element('eventLocation')?.value?.trim() || '',
      guests: getSelectValue('#eventGuests') || [],
      description: element('eventDescription')?.value?.trim() || '',
    };
  }

  function validatePayload(payload) {
    clearFormErrors();
    const errors = {};

    if (!payload.title) errors.title = 'Event title is required.';
    if (!payload.start) errors.start = 'Start date is required.';

    if (payload.start && payload.end && new Date(payload.end).getTime() < new Date(payload.start).getTime()) {
      errors.end = 'End date must be after start date.';
    }

    if (errors.title) showFieldError(element('eventTitle'), errors.title);
    if (errors.start) showFieldError(element('eventStartDate'), errors.start);
    if (errors.end) showFieldError(element('eventEndDate'), errors.end);

    return Object.keys(errors).length === 0;
  }

  async function submitEvent() {
    const payload = readFormPayload();
    if (!validatePayload(payload)) return;

    const id = element('eventId')?.value?.trim();
    const submit = element('addEventBtn');
    const original = submit?.textContent || 'Save';

    if (submit) {
      submit.disabled = true;
      submit.textContent = id ? 'Updating...' : 'Adding...';
    }

    try {
      const result = await requestJson(id ? endpoint(updateUrlTemplate, id) : storeUrl, {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });

      const saved = normalizeEvent(result.event || result);

      if (id) {
        const existing = calendar?.getEventById(id);
        if (existing) existing.remove();
      }

      calendar?.addEvent(saved);
      calendar?.refetchEvents();
      hideOffcanvas();
      showAlert('success', result.message || (id ? 'Event updated.' : 'Event created.'));
    } catch (err) {
      console.error('[RawNode Calendar] save failed:', err.result || err);
      const formAlert = element('calendar-form-alert');
      showAlert('danger', err.message || 'Could not save event.', formAlert);
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.textContent = original;
      }
    }
  }

  async function deleteEvent() {
    const id = element('eventId')?.value?.trim();
    if (!id) return;
    if (!confirm('Delete this event?')) return;

    try {
      await requestJson(endpoint(deleteUrlTemplate, id), { method: 'DELETE' });
      calendar?.getEventById(id)?.remove();
      calendar?.refetchEvents();
      hideOffcanvas();
      showAlert('success', 'Event deleted.');
    } catch (err) {
      console.error('[RawNode Calendar] delete failed:', err.result || err);
      showAlert('danger', err.message || 'Could not delete event.', element('calendar-form-alert'));
    }
  }

  async function patchEventDates(info) {
    const event = info.event;
    try {
      await requestJson(endpoint(updateUrlTemplate, event.id), {
        method: 'PATCH',
        body: JSON.stringify({
          title: event.title,
          calendar: event.extendedProps?.calendar || 'Business',
          start: event.start ? event.start.toISOString() : null,
          end: event.end ? event.end.toISOString() : null,
          allDay: !!event.allDay,
          url: event.url || '',
          location: event.extendedProps?.location || '',
          guests: event.extendedProps?.guests || [],
          description: event.extendedProps?.description || '',
        }),
      });
    } catch (err) {
      console.error('[RawNode Calendar] date patch failed:', err.result || err);
      info.revert?.();
      showAlert('danger', err.message || 'Could not update event date.');
    }
  }

  function initSelect2() {
    if (!window.jQuery || !window.jQuery.fn?.select2) return;

    const eventLabel = window.jQuery('#eventLabel');
    if (eventLabel.length && !eventLabel.data('select2')) {
      function renderBadges(option) {
        if (!option.id) return option.text;
        const label = window.jQuery(option.element).data('label') || 'primary';
        return `<span class='badge badge-dot bg-${label} me-2'></span>${option.text}`;
      }

      eventLabel.wrap('<div class="position-relative"></div>').select2({
        placeholder: 'Select value',
        dropdownParent: eventLabel.parent(),
        templateResult: renderBadges,
        templateSelection: renderBadges,
        minimumResultsForSearch: -1,
        escapeMarkup: (html) => html,
      });
    }

    const eventGuests = window.jQuery('#eventGuests');
    if (eventGuests.length && !eventGuests.data('select2')) {
      function renderGuestAvatar(option) {
        if (!option.id) return option.text;
        return `<div class='d-flex flex-wrap align-items-center'>
          <div class='avatar avatar-xs me-2'>
            <img src='${window.assetsPath || '/assets/'}img/avatars/${window.jQuery(option.element).data('avatar')}' alt='avatar' class='rounded-circle' />
          </div>
          ${option.text}
        </div>`;
      }

      eventGuests.wrap('<div class="position-relative"></div>').select2({
        placeholder: 'Select guests',
        dropdownParent: eventGuests.parent(),
        closeOnSelect: false,
        templateResult: renderGuestAvatar,
        templateSelection: renderGuestAvatar,
        escapeMarkup: (html) => html,
      });
    }
  }

  function initPickers() {
    const startEl = element('eventStartDate');
    const endEl = element('eventEndDate');
    const inlineEl = document.querySelector('.inline-calendar');

    const pickerOptions = {
      monthSelectorType: 'static',
      static: true,
      enableTime: true,
      dateFormat: 'Y-m-d H:i',
      onReady(selectedDates, dateStr, instance) {
        if (instance.isMobile) instance.mobileInput.setAttribute('step', null);
      },
    };

    if (startEl && !startEl._flatpickr && window.flatpickr) startPicker = startEl.flatpickr(pickerOptions);
    else startPicker = startEl?._flatpickr || null;

    if (endEl && !endEl._flatpickr && window.flatpickr) endPicker = endEl.flatpickr(pickerOptions);
    else endPicker = endEl?._flatpickr || null;

    if (inlineEl && !inlineEl._flatpickr && window.flatpickr) {
      inlinePicker = inlineEl.flatpickr({
        monthSelectorType: 'static',
        static: true,
        inline: true,
        onChange(dateList) {
          if (dateList && dateList[0] && calendar) {
            calendar.changeView(calendar.view.type, dateList[0]);
          }
        },
      });
    }
  }

  function initCalendar() {
    const calendarEl = element('calendar');
    const Calendar = getCalendarConstructor();
    if (!calendarEl || !Calendar) {
      showAlert('danger', 'FullCalendar did not load. Please check vendor scripts.');
      return;
    }

    if (calendar) {
      calendar.destroy();
      calendar = null;
    }

    const options = {
      initialView: 'dayGridMonth',
      plugins: getPlugins(),
      editable: true,
      dragScroll: true,
      dayMaxEvents: 2,
      eventResizableFromStart: true,
      direction: direction(),
      initialDate: new Date(),
      navLinks: true,
      customButtons: {
        sidebarToggle: { text: 'Sidebar' },
      },
      headerToolbar: {
        start: 'sidebarToggle, prev,next, title',
        end: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
      },
      events(info, successCallback, failureCallback) {
        requestJson(buildEventsUrl(info), { method: 'GET' })
          .then((result) => successCallback((result.events || result.data || []).map(normalizeEvent)))
          .catch((err) => {
            console.error('[RawNode Calendar] load failed:', err.result || err);
            showAlert('danger', err.message || 'Could not load calendar events.');
            failureCallback?.(err);
          });
      },
      eventClassNames: calendarEventClass,
      dateClick(info) {
        const start = info.date || new Date();
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        resetForm(start, end);
        showOffcanvas();
      },
      eventClick(info) {
        if (info.event.url) {
          info.jsEvent.preventDefault();
        }
        fillFormFromEvent(info.event);
        showOffcanvas();
      },
      eventDrop: patchEventDates,
      eventResize: patchEventDates,
      datesSet() {
        const fcSidebarToggleButton = document.querySelector('.fc-sidebarToggle-button');
        if (fcSidebarToggleButton) {
          fcSidebarToggleButton.classList.remove('fc-button-primary');
          fcSidebarToggleButton.classList.add('d-lg-none', 'd-inline-block', 'ps-0');
          fcSidebarToggleButton.innerHTML = '<i class="icon-base ti tabler-menu-2 icon-lg text-heading"></i>';
          fcSidebarToggleButton.setAttribute('data-bs-toggle', 'sidebar');
          fcSidebarToggleButton.setAttribute('data-overlay', '');
          fcSidebarToggleButton.setAttribute('data-target', '#app-calendar-sidebar');
        }
      },
    };

    if (!options.plugins) delete options.plugins;

    calendar = new Calendar(calendarEl, options);
    calendar.render();
  }

  function bindActions() {
    element('addEventBtn')?.addEventListener('click', (event) => {
      event.preventDefault();
      submitEvent();
    });

    document.querySelector('.btn-delete-event')?.addEventListener('click', (event) => {
      event.preventDefault();
      deleteEvent();
    });

    document.querySelectorAll('[data-calendar-add], .btn-toggle-sidebar').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        resetForm(new Date(), new Date(Date.now() + 60 * 60 * 1000));
        showOffcanvas();
      });
    });

    document.querySelector('.btn-cancel')?.addEventListener('click', (event) => {
      event.preventDefault();
      hideOffcanvas();
    });

    element('selectAll')?.addEventListener('click', (event) => {
      document.querySelectorAll('.input-filter').forEach((input) => {
        input.checked = !!event.currentTarget.checked;
      });
      calendar?.refetchEvents();
    });

    document.querySelectorAll('.input-filter').forEach((input) => {
      input.addEventListener('click', () => {
        const all = Array.from(document.querySelectorAll('.input-filter'));
        const checked = all.filter((item) => item.checked);
        const selectAll = element('selectAll');
        if (selectAll) selectAll.checked = checked.length === all.length;
        calendar?.refetchEvents();
      });
    });

    element('addEventSidebar')?.addEventListener('hidden.bs.offcanvas', () => resetForm());
  }

  function boot() {
    if (booted) return;
    booted = true;

    initSelect2();
    initPickers();
    bindActions();
    initCalendar();
  }

  function scheduleBoot() {
    if (typeof queueMicrotask === 'function') queueMicrotask(boot);
    else setTimeout(boot, 0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleBoot, { once: true });
  } else {
    scheduleBoot();
  }

  document.addEventListener('raw:page', scheduleBoot);
  document.addEventListener('raw:updated', scheduleBoot);
})();