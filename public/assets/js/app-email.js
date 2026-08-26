/**
 * Mama Africa VIP Mail Center
 * REST + RawNode Reactive + RawNode WebSocket. The server remains authoritative.
 */
'use strict';

(async () => {
  const root = document.getElementById('mail-center-page');
  if (!root) return;

  if (typeof window.__mavMailCenterCleanup === 'function') {
    try { window.__mavMailCenterCleanup(); } catch {}
  }

  const abort = new AbortController();
  const signalOption = { signal: abort.signal };
  const disposers = [];
  let socket = null;
  let pollTimer = null;
  let searchTimer = null;
  let draftTimer = null;
  let composeEditor = null;
  let replyEditor = null;
  let composeModal = null;
  let labelModal = null;
  let composeDirty = false;
  let composeAttachments = [];

  // RawNode Reactive when available; dependency-free fallback otherwise.
  let activeEffect = null;
  function fallbackSignal(initial) {
    let current = initial;
    const subscribers = new Set();
    function read() {
      if (activeEffect) subscribers.add(activeEffect);
      return current;
    }
    read.set = (next) => {
      const value = typeof next === 'function' ? next(current) : next;
      if (Object.is(value, current)) return;
      current = value;
      for (const subscriber of [...subscribers]) subscriber();
    };
    return read;
  }
  function fallbackEffect(fn) {
    const run = () => {
      activeEffect = run;
      try { fn(); } finally { activeEffect = null; }
    };
    run();
    return () => {};
  }
  let signal = fallbackSignal;
  let effect = fallbackEffect;
  let batch = (fn) => fn();
  try {
    const reactive = await import('/assets/js/reactive/libs/reactivity.js');
    signal = reactive.signal || signal;
    effect = reactive.effect || effect;
    batch = reactive.batch || batch;
  } catch (error) {
    console.debug('[Mail Center] RawNode Reactive unavailable; using local signals.', error?.message || error);
  }

  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => [...context.querySelectorAll(selector)];
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]);
  const endpoint = (template, id) => String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  const debounce = (fn, delay = 250) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  };

  const state = {
    folder: signal('inbox'),
    label: signal(''),
    query: signal(''),
    page: signal(1),
    meta: signal({ total: 0, per_page: 30, current_page: 1, last_page: 1, from: 0, to: 0 }),
    messages: signal([]),
    selected: signal(new Set()),
    current: signal(null),
    counts: signal({}),
    labels: signal([]),
    aliases: signal([]),
    contacts: signal([]),
    provider: signal(null),
    config: signal({ per_page: 30, poll_ms: 60000, realtime: true }),
    loading: signal(false),
    detailLoading: signal(false),
  };

  async function request(url, options = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };
    const init = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      cache: options.cache || 'no-store',
      headers,
      signal: abort.signal,
    };
    if (options.body !== undefined) {
      if (options.body instanceof FormData) init.body = options.body;
      else {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(options.body);
      }
    }
    const response = await fetch(url, init);
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 500) };
    if (!response.ok || payload.ok === false) {
      const error = new Error(payload.message || `Request failed (${response.status}).`);
      error.status = response.status;
      error.code = payload.code;
      error.details = payload.details;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  function showAlert(type, message, timeout = 5000) {
    const target = $('#mail-center-alert');
    if (!target) return;
    target.innerHTML = `<div class="alert alert-${esc(type)} alert-dismissible shadow" role="alert">${esc(message)}<button type="button" class="btn-close" data-bs-dismiss="alert"></button></div>`;
    if (timeout) setTimeout(() => { if (target.textContent.includes(message)) target.innerHTML = ''; }, timeout);
  }

  function formAlert(targetSelector, type = '', message = '') {
    const target = $(targetSelector);
    if (!target) return;
    target.innerHTML = message ? `<div class="alert alert-${esc(type)} mb-0" role="alert">${esc(message)}</div>` : '';
  }

  function relativeDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const diff = Date.now() - date.getTime();
    const minute = 60_000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (Math.abs(diff) < minute) return 'Now';
    if (diff < hour) return `${Math.max(1, Math.floor(diff / minute))}m`;
    if (diff < day) return `${Math.floor(diff / hour)}h`;
    if (diff < 7 * day) return date.toLocaleDateString(undefined, { weekday: 'short' });
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function bytes(value) {
    const size = Number(value || 0);
    if (size < 1024) return `${size} B`;
    if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / 1024 ** 2).toFixed(1)} MB`;
  }

  function initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

  function safeHtml(value) {
    const parser = new DOMParser();
    const documentValue = parser.parseFromString(String(value || ''), 'text/html');
    documentValue.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select,meta,link,base').forEach((node) => node.remove());
    documentValue.querySelectorAll('*').forEach((node) => {
      for (const attribute of [...node.attributes]) {
        const name = attribute.name.toLowerCase();
        const valueText = attribute.value.trim().toLowerCase();
        if (name.startsWith('on') || name === 'style') node.removeAttribute(attribute.name);
        if ((name === 'href' || name === 'src') && /^(javascript:|vbscript:|data:text\/html)/i.test(valueText)) node.setAttribute(attribute.name, '#');
      }
      if (node.tagName === 'A') node.setAttribute('rel', 'noopener noreferrer');
    });
    return documentValue.body.innerHTML;
  }

  function modal(id) {
    const element = document.getElementById(id);
    if (!element || !window.bootstrap?.Modal) return null;
    return window.bootstrap.Modal.getOrCreateInstance
      ? window.bootstrap.Modal.getOrCreateInstance(element)
      : new window.bootstrap.Modal(element);
  }

  function setButtonLoading(button, loading, text = 'Working…') {
    if (!button) return;
    if (loading) {
      if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${esc(text)}`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    }
  }

  function initScrollbars() {
    if (typeof window.PerfectScrollbar !== 'function') return;
    for (const selector of ['#mail-sidebar-scroll', '#mail-message-scroll', '#mail-detail-scroll']) {
      const element = $(selector);
      if (!element || element.dataset.psReady === '1') continue;
      element.dataset.psReady = '1';
      try { new window.PerfectScrollbar(element, { wheelPropagation: false, suppressScrollX: true }); } catch {}
    }
  }

  function initEditors() {
    if (typeof window.Quill !== 'function') return;
    const compose = $('#mail-compose-editor');
    if (compose && !composeEditor) {
      composeEditor = new window.Quill(compose, {
        modules: { toolbar: '#mail-compose-toolbar' },
        placeholder: 'Write your message…',
        theme: 'snow',
      });
      composeEditor.on('text-change', () => markComposeDirty());
    }
    const reply = $('#mailReplyEditor');
    if (reply && !replyEditor) {
      replyEditor = new window.Quill(reply, { modules: { toolbar: [['bold', 'italic', 'underline'], [{ list: 'ordered' }, { list: 'bullet' }], ['link']] }, placeholder: 'Write a reply…', theme: 'snow' });
    }
  }

  function normalizeRecipientValues(raw) {
    if (raw == null || raw === '') return [];

    const values = Array.isArray(raw)
      ? raw
      : typeof raw === 'string'
        ? raw.split(/[;,]/)
        : [raw];

    return [...new Set(values
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          return String(item.id || item.value || item.text || '').trim();
        }
        return String(item || '').trim();
      })
      .filter(Boolean))];
  }

  function commitPendingRecipientTag(element) {
    if (!element || !window.jQuery?.fn?.select2) return;

    const jq = window.jQuery(element);
    const instance = jq.data('select2');

    if (!instance?.$container?.hasClass?.('select2-container--open')) return;

    const search =
      instance?.dropdown?.$search?.val?.() ??
      instance?.selection?.$search?.val?.() ??
      '';

    const email = String(search || '').trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;

    if (![...element.options].some((option) => option.value === email)) {
      element.add(new Option(email, email, true, true));
    }

    const current = normalizeRecipientValues(jq.val());
    jq.val([...new Set([...current, email])]).trigger('change.select2');
  }

  function selectValues(element) {
    if (!element) return [];

    commitPendingRecipientTag(element);

    try {
      if (
        window.jQuery?.fn?.select2 &&
        window.jQuery(element).data('select2')
      ) {
        return normalizeRecipientValues(window.jQuery(element).val());
      }
    } catch (error) {
      console.warn(
        '[Mail Center] Could not read Select2 recipients; using native values.',
        error
      );
    }

    try {
      return normalizeRecipientValues(
        [...(element.selectedOptions || [])].map((option) => option.value)
      );
    } catch {
      return normalizeRecipientValues(element.value);
    }
  }

  function setSelectValues(element, values = []) {
    if (!element) return;
    const list = [...new Set((Array.isArray(values) ? values : [values]).map(String).filter(Boolean))];
    for (const value of list) {
      if (![...element.options].some((option) => option.value === value)) element.add(new Option(value, value, true, true));
    }
    if (window.jQuery?.fn?.select2) {
      window.jQuery(element).val(list).trigger('change.select2');
    } else {
      [...element.options].forEach((option) => { option.selected = list.includes(option.value); });
    }
  }

  function initRecipientSelects() {
    if (!window.jQuery?.fn?.select2) return;
    for (const selector of ['#mail-compose-to', '#mail-compose-cc', '#mail-compose-bcc']) {
      const element = $(selector);
      if (!element || window.jQuery(element).data('select2')) continue;
      window.jQuery(element).select2({
        tags: true,
        width: '100%',
        dropdownParent: window.jQuery('#mailComposeModal'),
        tokenSeparators: [',', ';'],
        placeholder: element.dataset.placeholder || 'Email addresses',
        createTag(params) {
          const term = String(params.term || '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(term)) return null;
          return { id: term, text: term, newTag: true };
        },
      });
      window.jQuery(element).on('change', markComposeDirty);
    }
  }

  function renderCounts() {
    const counts = state.counts() || {};
    $$('[data-count]').forEach((element) => {
      const key = element.dataset.count;
      element.textContent = Number(counts[key] || 0).toLocaleString();
      element.classList.toggle('d-none', Number(counts[key] || 0) === 0 && !['inbox', 'sent'].includes(key));
    });
  }

  function renderFolders() {
    const folder = state.folder();
    const label = state.label();
    $$('[data-mail-folder]').forEach((element) => element.classList.toggle('active', !label && element.dataset.mailFolder === folder));
  }

  function renderLabels() {
    const target = $('#mail-label-list');
    if (!target) return;
    const labels = state.labels() || [];
    const active = state.label();
    target.innerHTML = labels.map((label) => `
      <button type="button" class="btn mail-label-link d-flex align-items-center text-start ${active === label.slug ? 'active' : ''}" data-mail-label="${esc(label.slug)}">
        <span class="badge badge-dot bg-${esc(label.color || 'primary')} me-2"></span>
        <span class="flex-grow-1 text-truncate">${esc(label.name)}</span>
        ${label.system ? '' : `<span class="mail-label-delete text-danger ms-2" data-label-id="${esc(label.id)}" title="Delete"><i class="icon-base ti tabler-x icon-xs"></i></span>`}
      </button>
    `).join('');
  }

  function renderProvider() {
    const provider = state.provider();
    const status = $('#mail-provider-status');
    if (status) {
      const ready = provider?.ready || provider?.status === 'ok';
      status.className = `badge rounded-pill ${ready ? 'bg-label-success' : 'bg-label-warning'}`;
      status.textContent = ready ? (provider.default || 'Ready') : 'Unavailable';
    }
    const primary = (state.aliases() || []).find((alias) => alias.primary) || state.aliases()?.[0];
    if ($('#mail-primary-address')) $('#mail-primary-address').textContent = primary?.address || 'No sender alias';
  }

  function rowAvatar(message) {
    const person = message.counterpart || message.from || {};
    const name = person.name || person.address || 'Unknown';
    return `<div class="avatar avatar-sm"><span class="avatar-initial rounded-circle bg-label-primary">${esc(initials(name))}</span></div>`;
  }

  function renderMessages() {
    const target = $('#mail-message-list');
    const loading = $('#mail-list-loading');
    const empty = $('#mail-list-empty');
    const messages = state.messages() || [];
    const selected = state.selected();
    const currentId = state.current()?.message?.id || '';
    if (loading) loading.classList.toggle('d-none', !state.loading());
    if (!target) return;
    target.classList.toggle('d-none', state.loading());
    empty?.classList.toggle('d-none', state.loading() || messages.length > 0);

    target.innerHTML = messages.map((message) => {
      const person = message.counterpart || message.from || {};
      const name = person.name || person.address || 'Unknown';
      const checked = selected.has(message.id);
      return `<article class="mail-message-row ${message.unread ? 'is-unread' : ''} ${currentId === message.id ? 'is-selected' : ''}" data-message-id="${esc(message.id)}">
        <div class="form-check mb-0" data-stop-row><input class="form-check-input mail-row-check" type="checkbox" value="${esc(message.id)}" ${checked ? 'checked' : ''} aria-label="Select message"></div>
        <button type="button" class="btn btn-sm btn-icon btn-text-${message.starred ? 'warning' : 'secondary'} mail-row-star" data-stop-row title="${message.starred ? 'Unstar' : 'Star'}"><i class="icon-base ti tabler-star${message.starred ? '-filled' : ''}"></i></button>
        <div class="d-flex align-items-center gap-2 min-w-0 mail-row-name">${rowAvatar(message)}<span class="text-truncate">${esc(name)}</span></div>
        <div class="mail-row-summary"><span class="mail-row-subject">${esc(message.subject || '(No subject)')}</span><span class="text-body-secondary">—</span><span class="mail-row-snippet text-body-secondary">${esc(message.snippet || '')}</span></div>
        <div class="text-end text-nowrap small text-body-secondary">${message.has_attachments ? '<i class="icon-base ti tabler-paperclip me-1"></i>' : ''}${esc(relativeDate(message.occurred_at))}</div>
      </article>`;
    }).join('');

    const meta = state.meta() || {};
    if ($('#mail-list-range')) $('#mail-list-range').textContent = `${Number(meta.from || 0)}–${Number(meta.to || 0)} of ${Number(meta.total || 0)}`;
    const prev = $('#btn-mail-prev');
    const next = $('#btn-mail-next');
    if (prev) prev.disabled = Number(meta.current_page || 1) <= 1;
    if (next) next.disabled = Number(meta.current_page || 1) >= Number(meta.last_page || 1);
    const all = $('#mail-select-all');
    if (all) {
      const count = messages.filter((message) => selected.has(message.id)).length;
      all.checked = messages.length > 0 && count === messages.length;
      all.indeterminate = count > 0 && count < messages.length;
    }
  }

  function addressList(items = []) {
    return (items || []).map((item) => item?.name ? `${item.name} <${item.address}>` : item?.address).filter(Boolean).join(', ');
  }

  function attachmentHtml(attachment) {
    return `<div class="mail-attachment-card d-flex align-items-center gap-2">
      <div class="avatar avatar-sm bg-label-primary rounded"><span class="avatar-initial"><i class="icon-base ti tabler-paperclip"></i></span></div>
      <div class="min-w-0 flex-grow-1"><div class="fw-medium text-truncate">${esc(attachment.filename)}</div><small class="text-body-secondary">${esc(bytes(attachment.size))}</small></div>
      <a class="btn btn-sm btn-icon btn-text-primary" href="${esc(attachment.download_url)}" data-rn-no-sdspa title="Download"><i class="icon-base ti tabler-download"></i></a>
    </div>`;
  }

  function threadMessageHtml(message, expanded = false) {
    const from = message.from || {};
    const name = from.name || from.address || 'Unknown';
    const recipients = addressList(message.to || []);
    const body = message.html ? safeHtml(message.html) : `<p>${esc(message.text || '').replace(/\n/g, '<br>')}</p>`;
    return `<article class="mail-thread-message p-3" data-thread-message-id="${esc(message.id)}">
      <header class="d-flex align-items-start gap-3 mb-3">
        <div class="avatar"><span class="avatar-initial rounded-circle bg-label-primary">${esc(initials(name))}</span></div>
        <div class="min-w-0 flex-grow-1"><div class="d-flex flex-wrap justify-content-between gap-2"><div><h6 class="mb-0">${esc(name)}</h6><small class="text-body-secondary">to ${esc(recipients || 'me')}</small></div><small class="text-body-secondary">${esc(message.sent_at ? new Date(message.sent_at).toLocaleString() : message.received_at ? new Date(message.received_at).toLocaleString() : '')}</small></div></div>
      </header>
      <div class="mail-thread-message-body">${body}</div>
      ${(message.attachments || []).length ? `<div class="row g-2 mt-3">${message.attachments.map((item) => `<div class="col-md-6">${attachmentHtml(item)}</div>`).join('')}</div>` : ''}
    </article>`;
  }

  function renderDetail() {
    const result = state.current();
    const empty = $('#mail-detail-empty');
    const content = $('#mail-detail-content');
    const panel = $('#mail-detail-panel');
    if (!result?.message) {
      empty?.classList.remove('d-none');
      content?.classList.add('d-none');
      return;
    }
    empty?.classList.add('d-none');
    content?.classList.remove('d-none');
    panel?.classList.add('show');
    const message = result.message;
    if ($('#mail-detail-subject')) $('#mail-detail-subject').textContent = message.subject || '(No subject)';
    if ($('#mail-detail-status')) $('#mail-detail-status').textContent = `${message.status || ''}${message.folder ? ` · ${message.folder}` : ''}`;
    const star = $('#btn-mail-star');
    if (star) star.innerHTML = `<i class="icon-base ti tabler-star${message.starred ? '-filled text-warning' : ''}"></i>`;
    const thread = result.thread?.length ? result.thread : [message];
    if ($('#mail-thread-list')) $('#mail-thread-list').innerHTML = thread.map((item) => threadMessageHtml(item)).join('');
    const replyTo = message.from?.name || message.from?.address || '';
    if ($('#mail-reply-to-label')) $('#mail-reply-to-label').textContent = replyTo ? `Replying to ${replyTo}` : '';
    const replyCard = $('#mail-reply-card');
    replyCard?.classList.toggle('d-none', message.status === 'draft');
    if (message.status === 'draft') {
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'btn btn-primary mt-3';
      editButton.id = 'btn-mail-edit-draft';
      editButton.innerHTML = '<i class="icon-base ti tabler-edit me-1"></i>Edit Draft';
      $('#mail-thread-list')?.appendChild(editButton);
    }
  }

  effect(renderCounts);
  effect(renderFolders);
  effect(renderLabels);
  effect(renderProvider);
  effect(renderMessages);
  effect(renderDetail);

  async function loadBootstrap() {
    const result = await request(root.dataset.bootstrapUrl);
    batch(() => {
      state.counts.set(result.counts || {});
      state.labels.set(result.labels || []);
      state.aliases.set(result.aliases || []);
      state.provider.set(result.provider || null);
      state.config.set(result.config || state.config());
    });
    populateAliases();
    await loadContacts();
  }

  async function loadContacts(term = '') {
    const url = new URL(root.dataset.contactsUrl, location.origin);
    if (term) url.searchParams.set('q', term);
    url.searchParams.set('limit', '150');
    const result = await request(url.pathname + url.search);
    state.contacts.set(result.data || []);
    populateContacts();
  }

  function populateAliases() {
    const select = $('#mail-compose-from');
    if (!select) return;
    const aliases = state.aliases() || [];
    select.innerHTML = aliases.map((alias) => `<option value="${esc(alias.address)}" ${alias.primary ? 'selected' : ''}>${esc(alias.display_name ? `${alias.display_name} <${alias.address}>` : alias.address)}</option>`).join('');
  }

  function populateContacts() {
    const contacts = state.contacts() || [];
    for (const selector of ['#mail-compose-to', '#mail-compose-cc', '#mail-compose-bcc']) {
      const select = $(selector);
      if (!select) continue;
      const existing = new Set([...select.options].map((option) => option.value));
      for (const contact of contacts) {
        if (!contact.email || existing.has(contact.email)) continue;
        select.add(new Option(contact.name ? `${contact.name} <${contact.email}>` : contact.email, contact.email));
        existing.add(contact.email);
      }
    }
    initRecipientSelects();
  }

  async function loadMessages({ resetPage = false } = {}) {
    if (resetPage) state.page.set(1);
    state.loading.set(true);
    try {
      const url = new URL(root.dataset.messagesUrl, location.origin);
      url.searchParams.set('folder', state.folder());
      url.searchParams.set('page', String(state.page()));
      if (state.query()) url.searchParams.set('q', state.query());
      if (state.label()) url.searchParams.set('label', state.label());
      const result = await request(url.pathname + url.search);
      batch(() => {
        state.messages.set(result.data || []);
        state.meta.set(result.meta || {});
        state.counts.set(result.counts || state.counts());
        state.selected.set(new Set());
      });
    } catch (error) {
      showAlert('danger', error.message || 'Could not load mailbox.');
    } finally {
      state.loading.set(false);
    }
  }

  async function openMessage(id) {
    if (!id) return;
    state.detailLoading.set(true);
    try {
      const result = await request(endpoint(root.dataset.messageUrl, id));
      batch(() => {
        state.current.set(result);
        state.counts.set(result.counts || state.counts());
        state.messages.set((state.messages() || []).map((message) => message.id === id ? { ...message, unread: false } : message));
      });
    } catch (error) {
      showAlert('danger', error.message || 'Could not open message.');
    } finally {
      state.detailLoading.set(false);
    }
  }

  async function changeMessageState(id, action, extra = {}) {
    if (!id) return;
    const result = await request(endpoint(root.dataset.stateUrl, id), { method: 'PATCH', body: { action, ...extra } });
    state.counts.set(result.counts || state.counts());
    if (['archive', 'trash', 'spam', 'restore', 'inbox', 'delete-permanently'].includes(action)) {
      state.current.set(null);
      await loadMessages();
      return;
    }
    state.messages.set((state.messages() || []).map((message) => message.id === id ? {
      ...message,
      unread: action === 'read' ? false : action === 'unread' ? true : message.unread,
      starred: action === 'star' ? true : action === 'unstar' ? false : message.starred,
    } : message));
    const current = state.current();
    if (current?.message?.id === id) state.current.set({ ...current, message: { ...current.message, starred: action === 'star' ? true : action === 'unstar' ? false : current.message.starred } });
  }

  async function bulkAction(action) {
    const ids = [...state.selected()];
    if (!ids.length) return showAlert('warning', 'Select at least one email.');
    try {
      const result = await request(root.dataset.bulkUrl, { method: 'POST', body: { action, message_ids: ids } });
      state.counts.set(result.counts || state.counts());
      state.current.set(null);
      await loadMessages();
    } catch (error) {
      showAlert('danger', error.message || 'Bulk action failed.');
    }
  }

  function newDraftToken() {
    return `draft_${window.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`;
  }

  function editorPayload(editor, selector) {
    const editorRoot =
      editor?.root ||
      $(selector)?.querySelector?.('.ql-editor') ||
      $(selector);

    const html = String(editorRoot?.innerHTML || '').trim();
    const text = String(
      editor?.getText?.() ??
      editorRoot?.textContent ??
      ''
    ).trim();

    const meaningfulHtml = html
      .replace(/<p><br><\/p>/gi, '')
      .replace(/<br\s*\/?>/gi, '')
      .trim();

    return {
      html: meaningfulHtml ? html : '',
      text,
    };
  }

  function composePayload() {
    const content = editorPayload(composeEditor, '#mail-compose-editor');
    const tokenInput = $('#mail-compose-draft-token');
    const draftToken = tokenInput?.value || newDraftToken();

    if (tokenInput && !tokenInput.value) tokenInput.value = draftToken;

    const messageId = $('#mail-compose-message-id')?.value || '';

    return {
      message_id: messageId,
      thread_id: $('#mail-compose-thread-id')?.value || '',
      in_reply_to: $('#mail-compose-in-reply-to')?.value || '',
      draft_token: draftToken,
      from: $('#mail-compose-from')?.value || '',
      to: selectValues($('#mail-compose-to')),
      cc: selectValues($('#mail-compose-cc')),
      bcc: selectValues($('#mail-compose-bcc')),
      subject: String($('#mail-compose-subject')?.value || '').trim(),
      html: content.html,
      text: content.text,
      priority: $('#mail-compose-priority')?.value || 'normal',
      scheduled_at: $('#mail-compose-schedule')?.value || null,
      client_request_id: messageId || draftToken,
    };
  }

  function composeIsEmpty(payload) {
    return !payload.subject
      && !payload.text
      && !payload.html
      && !payload.to.length
      && !payload.cc.length
      && !payload.bcc.length
      && composeAttachments.length === 0;
  }

  function validateComposeForSend(payload) {
    if (!payload.to.length && !payload.cc.length && !payload.bcc.length) {
      throw Object.assign(
        new Error(
          'Add at least one recipient. Type an email address and press Enter.'
        ),
        { code: 'MAIL_RECIPIENT_REQUIRED' }
      );
    }

    if (
      !payload.subject &&
      !payload.text &&
      !payload.html &&
      composeAttachments.length === 0
    ) {
      throw Object.assign(
        new Error('Add a subject, message, or attachment before sending.'),
        { code: 'MAIL_CONTENT_REQUIRED' }
      );
    }
  }

  function markComposeDirty() {
    composeDirty = true;
    const status = $('#mail-compose-save-status');
    if (status) status.textContent = 'Unsaved changes';
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      const modalElement = $('#mailComposeModal');
      if (composeDirty && modalElement?.classList.contains('show')) saveDraft({ silent: true });
    }, 4500);
  }

  function resetCompose() {
    $('#mail-compose-form')?.reset();
    for (const id of ['#mail-compose-message-id', '#mail-compose-thread-id', '#mail-compose-in-reply-to']) if ($(id)) $(id).value = '';
    if ($('#mail-compose-draft-token')) $('#mail-compose-draft-token').value = newDraftToken();
    setSelectValues($('#mail-compose-to'), []);
    setSelectValues($('#mail-compose-cc'), []);
    setSelectValues($('#mail-compose-bcc'), []);
    composeEditor?.setContents?.([]);
    composeAttachments = [];
    renderComposeAttachments();
    composeDirty = false;
    if ($('#mailComposeTitle')) $('#mailComposeTitle').textContent = 'New Message';
    if ($('#mail-compose-save-status')) $('#mail-compose-save-status').textContent = 'Draft not saved';
    formAlert('#mail-compose-alert');
  }

  function openCompose(prefill = null) {
    resetCompose();
    if (prefill) {
      $('#mail-compose-message-id').value = prefill.id || '';
      $('#mail-compose-thread-id').value = prefill.thread_id || '';
      $('#mail-compose-in-reply-to').value = prefill.in_reply_to || '';
      $('#mail-compose-subject').value = prefill.subject || '';
      setSelectValues($('#mail-compose-to'), (prefill.to || []).map((item) => item.address || item));
      setSelectValues($('#mail-compose-cc'), (prefill.cc || []).map((item) => item.address || item));
      setSelectValues($('#mail-compose-bcc'), (prefill.bcc || []).map((item) => item.address || item));
      composeEditor?.clipboard?.dangerouslyPasteHTML?.(prefill.html || esc(prefill.text || ''));
      composeAttachments = prefill.attachments || [];
      renderComposeAttachments();
      $('#mailComposeTitle').textContent = prefill.status === 'draft' ? 'Edit Draft' : 'Compose';
      $('#mail-compose-save-status').textContent = prefill.status || 'Draft';
    }
    composeDirty = false;
    composeModal = composeModal || modal('mailComposeModal');
    composeModal?.show();
  }

  function renderComposeAttachments() {
    const target = $('#mail-compose-attachment-list');
    if (!target) return;
    target.innerHTML = composeAttachments.map((attachment) => `<div class="mail-attachment-card d-flex align-items-center gap-2">
      <i class="icon-base ti tabler-paperclip text-primary"></i><div class="min-w-0 flex-grow-1"><div class="text-truncate fw-medium">${esc(attachment.filename)}</div><small class="text-body-secondary">${esc(bytes(attachment.size))}</small></div>
      <button type="button" class="btn btn-sm btn-icon btn-text-danger mail-compose-attachment-delete" data-id="${esc(attachment.id)}"><i class="icon-base ti tabler-x"></i></button>
    </div>`).join('');
  }

  async function uploadComposeFiles(files) {
    if (!files?.length) return;
    const input = $('#mail-compose-files');
    const draftToken = $('#mail-compose-draft-token')?.value || newDraftToken();
    $('#mail-compose-draft-token').value = draftToken;
    const form = new FormData();
    form.append('draft_token', draftToken);
    const messageId = $('#mail-compose-message-id')?.value || '';
    if (messageId) form.append('message_id', messageId);
    for (const file of [...files]) form.append('file', file, file.name);
    try {
      if (input) input.disabled = true;
      const result = await request(root.dataset.attachmentUrl, { method: 'POST', body: form });
      composeAttachments = [...composeAttachments, ...(result.attachments || [])];
      renderComposeAttachments();
      markComposeDirty();
    } catch (error) {
      formAlert('#mail-compose-alert', 'danger', error.message || 'Attachment upload failed.');
    } finally {
      if (input) { input.disabled = false; input.value = ''; }
    }
  }

  async function deleteComposeAttachment(id) {
    if (!id) return;
    try {
      await request(endpoint(root.dataset.attachmentDeleteUrl, id), { method: 'DELETE' });
      composeAttachments = composeAttachments.filter((attachment) => attachment.id !== id);
      renderComposeAttachments();
    } catch (error) {
      formAlert('#mail-compose-alert', 'danger', error.message || 'Could not delete attachment.');
    }
  }

  async function saveDraft({ silent = false } = {}) {
    const button = $('#btn-mail-save-draft');

    try {
      const payload = composePayload();

      if (composeIsEmpty(payload)) {
        if (!silent) {
          formAlert(
            '#mail-compose-alert',
            'warning',
            'Add a recipient, subject, message, or attachment before saving a draft.'
          );
        }
        return null;
      }

      if (!silent) {
        formAlert('#mail-compose-alert', 'info', 'Saving draft…');
        setButtonLoading(button, true, 'Saving…');
      }

      const url = payload.message_id
        ? endpoint(root.dataset.draftUpdateUrl, payload.message_id)
        : root.dataset.draftUrl;

      if (!url) {
        throw new Error(
          'Draft endpoint is not configured on the Mail Center page.'
        );
      }

      const result = await request(url, {
        method: payload.message_id ? 'PATCH' : 'POST',
        body: payload,
      });

      const draft = result.draft || {};

      if (draft.id && $('#mail-compose-message-id')) {
        $('#mail-compose-message-id').value = draft.id;
      }

      if (result.draft_token && $('#mail-compose-draft-token')) {
        $('#mail-compose-draft-token').value = result.draft_token;
      }

      composeAttachments = draft.attachments || composeAttachments;
      renderComposeAttachments();
      state.counts.set(result.counts || state.counts());
      composeDirty = false;

      if ($('#mail-compose-save-status')) {
        $('#mail-compose-save-status').textContent =
          `Saved ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`;
      }

      formAlert('#mail-compose-alert');

      if (!silent) {
        showAlert('success', result.message || 'Draft saved.');
      }

      return result;
    } catch (error) {
      console.error('[Mail Center] Draft save failed', error);
      formAlert(
        '#mail-compose-alert',
        'danger',
        error.message || 'Could not save draft.'
      );
      return null;
    } finally {
      if (!silent) setButtonLoading(button, false);
    }
  }

  async function sendCompose() {
    const button = $('#btn-mail-send');

    try {
      const payload = composePayload();
      validateComposeForSend(payload);

      if (!root.dataset.sendUrl) {
        throw new Error(
          'Send endpoint is not configured on the Mail Center page.'
        );
      }

      formAlert(
        '#mail-compose-alert',
        'info',
        payload.scheduled_at ? 'Scheduling message…' : 'Sending message…'
      );

      setButtonLoading(
        button,
        true,
        payload.scheduled_at ? 'Scheduling…' : 'Sending…'
      );

      const result = await request(root.dataset.sendUrl, {
        method: 'POST',
        body: payload,
      });

      state.counts.set(result.counts || state.counts());
      composeDirty = false;
      composeModal?.hide();

      showAlert(
        'success',
        result.message ||
          (result.scheduled ? 'Email scheduled.' : 'Email sent.')
      );

      resetCompose();
      await loadMessages({ resetPage: true });
      return result;
    } catch (error) {
      console.error('[Mail Center] Send failed', error);
      formAlert(
        '#mail-compose-alert',
        'danger',
        error.message || 'Could not send email.'
      );
      return null;
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function sendReply() {
    const current = state.current();
    const message = current?.message;
    if (!message) return;
    const html = replyEditor?.root?.innerHTML || '';
    const text = replyEditor?.getText?.().trim() || '';
    if (!text && !html.replace(/<[^>]+>/g, '').trim()) return showAlert('warning', 'Write a reply first.');
    const button = $('#btn-mail-reply');
    try {
      setButtonLoading(button, true, 'Sending…');
      const result = await request(endpoint(root.dataset.replyUrl, message.id), { method: 'POST', body: { html, text } });
      replyEditor?.setContents?.([]);
      showAlert('success', result.message || 'Reply sent.');
      await openMessage(message.id);
    } catch (error) {
      showAlert('danger', error.message || 'Could not send reply.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function createLabel() {
    const name = $('#mail-label-name')?.value.trim();
    const color = $('#mail-label-color')?.value || 'primary';
    if (!name) return formAlert('#mail-label-alert', 'danger', 'Label name is required.');
    const button = $('#btn-mail-label-save');
    try {
      setButtonLoading(button, true, 'Saving…');
      const result = await request(root.dataset.labelsUrl, { method: 'POST', body: { name, color } });
      state.labels.set([...(state.labels() || []).filter((label) => label.slug !== result.label.slug), result.label]);
      labelModal?.hide();
      $('#mail-label-form')?.reset();
    } catch (error) {
      formAlert('#mail-label-alert', 'danger', error.message || 'Could not create label.');
    } finally {
      setButtonLoading(button, false);
    }
  }

  async function deleteLabel(id) {
    if (!id || !confirm('Delete this label? Messages will remain in their folders.')) return;
    try {
      await request(`${root.dataset.labelsUrl}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.labels.set((state.labels() || []).filter((label) => label.id !== id));
      if (state.label()) { state.label.set(''); await loadMessages({ resetPage: true }); }
    } catch (error) {
      showAlert('danger', error.message || 'Could not delete label.');
    }
  }

  function bind() {
    $('#btn-mail-compose')?.addEventListener('click', () => openCompose(), signalOption);
    $('#btn-mail-add-label')?.addEventListener('click', () => { formAlert('#mail-label-alert'); labelModal = labelModal || modal('mailLabelModal'); labelModal?.show(); }, signalOption);
    $('#btn-mail-label-save')?.addEventListener('click', createLabel, signalOption);

    const composeForm = $('#mail-compose-form');

    composeForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void sendCompose();
    }, signalOption);

    document.addEventListener('click', (event) => {
      const actionButton = event.target.closest?.(
        '[data-mail-compose-action]'
      );

      if (!actionButton || actionButton.disabled) return;

      event.preventDefault();
      event.stopPropagation();

      const action = actionButton.dataset.mailComposeAction;

      if (action === 'draft') {
        void saveDraft();
      } else if (action === 'send') {
        void sendCompose();
      }
    }, signalOption);

    $('#btn-mail-reply')?.addEventListener('click', sendReply, signalOption);
    $('#btn-mail-toggle-cc')?.addEventListener('click', () => $('#mail-compose-cc-row')?.classList.toggle('d-none'), signalOption);
    $('#btn-mail-toggle-bcc')?.addEventListener('click', () => $('#mail-compose-bcc-row')?.classList.toggle('d-none'), signalOption);
    $('#mail-compose-files')?.addEventListener('change', (event) => uploadComposeFiles(event.target.files), signalOption);
    $('#mail-compose-subject')?.addEventListener('input', markComposeDirty, signalOption);
    $('#mail-compose-schedule')?.addEventListener('change', markComposeDirty, signalOption);
    $('#mail-compose-priority')?.addEventListener('change', markComposeDirty, signalOption);

    $('#mail-compose-form')?.addEventListener('input', (event) => {
      if (event.target?.matches?.('input, textarea')) markComposeDirty();
    }, signalOption);

    $('#mail-compose-form')?.addEventListener('change', (event) => {
      if (event.target?.matches?.('select, input')) markComposeDirty();
    }, signalOption);

    $('#mailComposeModal')?.addEventListener('hide.bs.modal', () => {
      if (composeDirty) void saveDraft({ silent: true });
    }, signalOption);

    $('#mail-folder-list')?.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-mail-folder]');
      if (!button) return;
      state.folder.set(button.dataset.mailFolder);
      state.label.set('');
      state.current.set(null);
      await loadMessages({ resetPage: true });
    }, signalOption);

    $('#mail-label-list')?.addEventListener('click', async (event) => {
      const deleteButton = event.target.closest('.mail-label-delete');
      if (deleteButton) { event.stopPropagation(); return deleteLabel(deleteButton.dataset.labelId); }
      const button = event.target.closest('[data-mail-label]');
      if (!button) return;
      state.label.set(button.dataset.mailLabel);
      state.folder.set('inbox');
      state.current.set(null);
      await loadMessages({ resetPage: true });
    }, signalOption);

    $('#mail-message-list')?.addEventListener('click', async (event) => {
      const row = event.target.closest('[data-message-id]');
      if (!row) return;
      const id = row.dataset.messageId;
      if (event.target.closest('.mail-row-check')) {
        const next = new Set(state.selected());
        event.target.checked ? next.add(id) : next.delete(id);
        return state.selected.set(next);
      }
      if (event.target.closest('.mail-row-star')) {
        event.stopPropagation();
        const message = (state.messages() || []).find((item) => item.id === id);
        return changeMessageState(id, message?.starred ? 'unstar' : 'star');
      }
      await openMessage(id);
    }, signalOption);

    $('#mail-select-all')?.addEventListener('change', (event) => {
      state.selected.set(event.target.checked ? new Set((state.messages() || []).map((message) => message.id)) : new Set());
    }, signalOption);

    $$('[data-mail-bulk]').forEach((button) => button.addEventListener('click', () => bulkAction(button.dataset.mailBulk), signalOption));
    $('#btn-mail-refresh')?.addEventListener('click', () => loadMessages(), signalOption);
    $('#btn-mail-prev')?.addEventListener('click', async () => { if (state.page() > 1) { state.page.set(state.page() - 1); await loadMessages(); } }, signalOption);
    $('#btn-mail-next')?.addEventListener('click', async () => { const meta = state.meta(); if (state.page() < Number(meta.last_page || 1)) { state.page.set(state.page() + 1); await loadMessages(); } }, signalOption);
    $('#mail-search-input')?.addEventListener('input', (event) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => { state.query.set(event.target.value.trim()); await loadMessages({ resetPage: true }); }, 350);
    }, signalOption);

    $('#btn-mail-detail-back')?.addEventListener('click', () => $('#mail-detail-panel')?.classList.remove('show'), signalOption);
    $('#btn-mail-star')?.addEventListener('click', () => { const message = state.current()?.message; if (message) changeMessageState(message.id, message.starred ? 'unstar' : 'star'); }, signalOption);
    $('#btn-mail-archive')?.addEventListener('click', () => { const message = state.current()?.message; if (message) changeMessageState(message.id, 'archive'); }, signalOption);
    $('#btn-mail-trash')?.addEventListener('click', () => { const message = state.current()?.message; if (message) changeMessageState(message.id, message.folder === 'trash' ? 'delete-permanently' : 'trash'); }, signalOption);
    $('#mail-detail-panel')?.addEventListener('click', (event) => {
      if (event.target.closest('#btn-mail-edit-draft')) openCompose(state.current()?.message);
    }, signalOption);

    $('#mail-compose-attachment-list')?.addEventListener('click', (event) => {
      const button = event.target.closest('.mail-compose-attachment-delete');
      if (button) deleteComposeAttachment(button.dataset.id);
    }, signalOption);
  }

  function createRawSocket(url, options) {
    if (typeof window.rawnodeSocket === 'function') return window.rawnodeSocket(url, options);
    if (typeof window.RawSocketClient === 'function') return new window.RawSocketClient(url, options);
    return null;
  }

  function startPolling(interval = 60_000) {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (!document.hidden) loadMessages().catch(() => {});
    }, Math.max(15_000, interval));
  }

  async function connectRealtime(pollMs = 60_000) {
    if (typeof window.rawnodeSocket !== 'function' && typeof window.RawSocketClient !== 'function') return startPolling(pollMs);
    try {
      const ticket = await request(root.dataset.ticketUrl);
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = createRawSocket(`${protocol}//${location.host}/ws`, { namespace: ticket.namespace || '/mail', query: { ticket: ticket.ticket }, authTransport: 'none', reconnection: true, offlineQueue: true });
      if (!socket) return startPolling(pollMs);
      const refresh = debounce(() => loadMessages().catch(() => {}), 300);
      for (const name of ['mail:message:received', 'mail:message:sent', 'mail:message:failed', 'mail:message:scheduled', 'mail:mailbox:changed', 'mail:delivery:event']) socket.on?.(name, refresh);
      socket.on?.('error', () => startPolling(pollMs));
      socket.connect?.();
      pollTimer = setInterval(() => { if (!document.hidden) loadMessages().catch(() => {}); }, Math.max(60_000, pollMs * 2));
    } catch {
      startPolling(pollMs);
    }
  }

  async function boot() {
    if (root.dataset.booted === '1') return;
    root.dataset.booted = '1';
    bind();
    initScrollbars();
    initEditors();
    initRecipientSelects();
    try {
      await loadBootstrap();
      await loadMessages({ resetPage: true });
      const config = state.config();
      if (config?.realtime === false) startPolling(Number(config?.poll_ms || 60_000));
      else await connectRealtime(Number(config?.poll_ms || 60_000));
    } catch (error) {
      showAlert('danger', error.message || 'Mail Center could not start.');
      console.error('[Mail Center] boot failed', error);
    }
    window.__mavMailCenter = {
      state,
      loadMessages,
      openCompose,
      request,
      composePayload,
      saveDraft,
      sendCompose,
    };
  }

  function cleanup() {
    abort.abort();
    clearInterval(pollTimer);
    clearTimeout(searchTimer);
    clearTimeout(draftTimer);
    try { socket?.disconnect?.(); } catch {}
    for (const dispose of disposers) try { dispose?.(); } catch {}
    root.dataset.booted = '0';
    delete window.__mavMailCenter;
  }

  window.__mavMailCenterCleanup = cleanup;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true, signal: abort.signal });
  else queueMicrotask(boot);
  document.addEventListener('raw:before-navigate', cleanup, { once: true, signal: abort.signal });
})();