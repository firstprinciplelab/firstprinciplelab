/**
 * Mama Africa VIP - Kanban Enterprise v3
 * True boards/workspaces, workflow columns, direct task invitations and realtime refresh.
 */
'use strict';

(() => {
  const page = document.getElementById('kanban-v3-page');

  // The v3 browser runtime and v3 view are a matched pair. Older Kanban views
  // use #kanban-page and do not contain the v3 board/task fields. Failing
  // visibly here avoids a silent page where buttons appear but no handlers bind.
  if (!page) {
    const legacyPage = document.getElementById('kanban-page');
    if (legacyPage) {
      const message =
        'Kanban Enterprise v3 UI mismatch: the browser loaded the v3 script with the legacy Kanban view. ' +
        'Replace resources/views/app-kanban.rnv with the v3 view.';
      console.error('[Mama Africa Kanban]', message);
      const alert = legacyPage.querySelector('#kanban-alert');
      if (alert) {
        alert.innerHTML = `<div class="alert alert-danger mb-0" role="alert">${message}</div>`;
      }
    }
    return;
  }

  window.__mavKanbanV3?.destroy?.();

  const aborter = new AbortController();
  const signal = aborter.signal;
  const state = {
    bootstrap: null,
    users: [],
    boards: [],
    selectedBoardId: '',
    selectedView: 'board',
    detail: null,
    currentTask: null,
    kanban: null,
    nextCursor: null,
    socket: null,
    pollTimer: null,
    refreshTimer: null,
    clientRequestId: '',
    boardClientRequestId: '',
    boardDetails: new Map(),
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  }[character]));
  const title = (value) => String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const stripHtml = (value) => {
    const node = document.createElement('div');
    node.innerHTML = String(value || '');
    return (node.textContent || node.innerText || '').trim();
  };
  const value = (selector) => $(selector)?.value?.trim?.() ?? '';
  const selectedValues = (selector) => $$(selector + ' option:checked').map((option) => option.value).filter(Boolean);
  const unique = (items) => [...new Set(items.filter(Boolean).map(String))];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function endpoint(template, replacements = {}) {
    let result = String(template || '');
    for (const [key, current] of Object.entries(replacements)) {
      result = result.replaceAll(`:${key}`, encodeURIComponent(String(current ?? '')));
    }
    return result;
  }

  function debounce(fn, wait = 250) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  function queryString(params = {}) {
    const search = new URLSearchParams();
    for (const [key, current] of Object.entries(params)) {
      if (current !== undefined && current !== null && current !== '') search.set(key, String(current));
    }
    return search.toString();
  }

  async function request(url, options = {}) {
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };
    const body = options.body;
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const response = await fetch(url, {
      credentials: 'same-origin',
      cache: options.cache || 'no-store',
      ...options,
      headers,
      body: body !== undefined && !isForm && typeof body !== 'string' ? JSON.stringify(body) : body,
      signal,
    });

    const type = response.headers.get('content-type') || '';
    const result = type.includes('json') ? await response.json().catch(() => ({})) : { message: await response.text().catch(() => '') };
    if (!response.ok || result.ok === false) {
      const error = new Error(result.message || `Request failed (${response.status})`);
      error.code = result.code || 'REQUEST_FAILED';
      error.details = result.details || null;
      error.status = response.status;
      error.result = result;
      throw error;
    }
    return result;
  }

  function alertBox(type = '', message = '', target = '#kanban-alert') {
    const element = $(target);
    if (!element) return;
    element.innerHTML = message ? `<div class="alert alert-${esc(type)} mb-0">${esc(message)}</div>` : '';
  }

  function modal(id) {
    const element = document.getElementById(id);
    if (!element) {
      console.error(`[Mama Africa Kanban] Modal element #${id} was not found.`);
      return null;
    }
    if (!window.bootstrap?.Modal) {
      console.error('[Mama Africa Kanban] Bootstrap Modal is unavailable. Confirm bootstrap.js loads before app-kanban.js.');
      alertBox('danger', 'The dialog component is unavailable. Reload the page or check Bootstrap JS.');
      return null;
    }
    return window.bootstrap.Modal.getOrCreateInstance
      ? window.bootstrap.Modal.getOrCreateInstance(element)
      : new window.bootstrap.Modal(element);
  }

  function offcanvas(id) {
    const element = document.getElementById(id);
    if (!element) {
      console.error(`[Mama Africa Kanban] Offcanvas element #${id} was not found.`);
      return null;
    }
    if (!window.bootstrap?.Offcanvas) {
      console.error('[Mama Africa Kanban] Bootstrap Offcanvas is unavailable. Confirm bootstrap.js loads before app-kanban.js.');
      alertBox('danger', 'The task editor component is unavailable. Reload the page or check Bootstrap JS.');
      return null;
    }
    return window.bootstrap.Offcanvas.getOrCreateInstance
      ? window.bootstrap.Offcanvas.getOrCreateInstance(element)
      : new window.bootstrap.Offcanvas(element);
  }

  function buttonBusy(button, busy, text = 'Saving...') {
    if (!button) return;
    if (busy) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${esc(text)}`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }

  function setLoading(loading) {
    $('#kanban-loading')?.classList.toggle('d-none', !loading);
    $('#kanban-workspace')?.classList.toggle('d-none', loading || !state.detail);
    if (loading) $('#kanban-empty')?.classList.add('d-none');
  }

  function boardById(id) {
    return state.boards.find((board) => String(board.id) === String(id)) || null;
  }

  function currentBoard() {
    return state.detail?.board || boardById(state.selectedBoardId);
  }

  function currentUser() {
    return state.bootstrap?.current_user || {};
  }

  function statusTone(status) {
    return ({ done: 'success', blocked: 'danger', review: 'warning', in_progress: 'primary', todo: 'secondary' })[status] || 'secondary';
  }

  function priorityTone(priority) {
    return ({ urgent: 'danger', high: 'warning', low: 'info', normal: 'secondary' })[priority] || 'secondary';
  }

  function visibilityMeta(visibility) {
    return ({
      private: ['danger', 'tabler-lock', 'Private'],
      participants: ['info', 'tabler-users', 'Participants'],
      board: ['primary', 'tabler-layout-kanban', 'Board'],
      shared: ['info', 'tabler-user-share', 'Invited'],
      staff: ['warning', 'tabler-building-store', 'Staff'],
      public: ['success', 'tabler-world', 'Public'],
      admin: ['dark', 'tabler-shield-lock', 'Admin'],
    })[visibility] || ['secondary', 'tabler-eye', title(visibility || 'Unknown')];
  }

  function formatDate(date) {
    if (!date) return '';
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function dateInput(date) {
    if (!date) return '';
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return '';
    const offset = parsed.getTimezoneOffset();
    return new Date(parsed.getTime() - offset * 60_000).toISOString().slice(0, 16);
  }

  function dueMeta(task) {
    if (!task.due_date) return { label: 'No due date', tone: 'secondary', icon: 'tabler-calendar' };
    const due = new Date(task.due_date);
    if (Number.isNaN(due.getTime())) return { label: 'Invalid date', tone: 'secondary', icon: 'tabler-calendar-question' };
    const complete = task.status === 'done';
    const overdue = due.getTime() < Date.now() && !complete;
    return { label: formatDate(due), tone: overdue ? 'danger' : 'secondary', icon: overdue ? 'tabler-alert-circle' : 'tabler-calendar-event' };
  }

  function checklistProgress(task) {
    const total = Number(task.checklist_total || 0);
    const done = Number(task.checklist_done || 0);
    return total ? Math.max(0, Math.min(100, Math.round(done / total * 100))) : 0;
  }

  function avatarStack(task) {
    const assignments = (task.assignments || []).filter((row) => row.status === 'accepted' && ['assignee', 'collaborator'].includes(row.role));
    if (!assignments.length) return '<span class="badge bg-label-secondary">Unassigned</span>';
    const avatars = assignments.slice(0, 4).map((row, index) => {
      const name = row.user?.name || row.user?.email || row.user_id || '?';
      const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
      const tones = ['primary', 'success', 'warning', 'info'];
      return `<span class="avatar avatar-xs" title="${esc(name)}"><span class="avatar-initial rounded-circle bg-label-${tones[index % tones.length]}">${esc(initials)}</span></span>`;
    }).join('');
    const extra = assignments.length > 4 ? `<span class="badge rounded-pill bg-label-secondary ms-1">+${assignments.length - 4}</span>` : '';
    return `<div class="d-flex kb-avatar-stack">${avatars}${extra}</div>`;
  }

  function taskCard(task) {
    const due = dueMeta(task);
    const description = stripHtml(task.description || '').slice(0, 150);
    const progress = checklistProgress(task);
    const visibility = visibilityMeta(task.visibility);
    const pending = (task.assignments || []).some((row) => row.user_id === currentUser().id && row.status === 'pending');
    return `<article class="kb-task-card" data-task-id="${esc(task.id)}">
      <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
        <div class="d-flex flex-wrap gap-1">
          <span class="badge bg-label-${statusTone(task.status)}">${esc(title(task.status || 'todo'))}</span>
          <span class="badge bg-label-${priorityTone(task.priority)}">${esc(title(task.priority || 'normal'))}</span>
        </div>
        <span class="badge bg-label-${visibility[0]}" title="${esc(visibility[2])}"><i class="icon-base ti ${visibility[1]} icon-12px"></i></span>
      </div>
      <div class="kb-task-title mb-2">${esc(task.title || 'Untitled task')}</div>
      ${(task.labels || []).length ? `<div class="d-flex flex-wrap gap-1 mb-2">${task.labels.slice(0, 4).map((label) => `<span class="badge bg-label-${esc(label.color || 'primary')}">${esc(label.name)}</span>`).join('')}</div>` : ''}
      ${description ? `<div class="kb-task-description small text-body-secondary mb-3">${esc(description)}</div>` : ''}
      <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
        <span class="badge bg-label-${due.tone}"><i class="icon-base ti ${due.icon} icon-12px me-1"></i>${esc(due.label)}</span>
        ${avatarStack(task)}
      </div>
      ${Number(task.checklist_total || 0) ? `<div class="mb-3"><div class="d-flex justify-content-between small text-body-secondary mb-1"><span>Checklist</span><span>${Number(task.checklist_done || 0)}/${Number(task.checklist_total || 0)}</span></div><div class="kb-progress"><span style="width:${progress}%"></span></div></div>` : ''}
      <div class="d-flex align-items-center justify-content-between small text-body-secondary">
        <div class="d-flex gap-3"><span><i class="icon-base ti tabler-message-circle icon-14px me-1"></i>${Number(task.comment_count || 0)}</span><span><i class="icon-base ti tabler-paperclip icon-14px me-1"></i>${Number(task.attachment_count || 0)}</span></div>
        ${pending ? '<span class="badge bg-warning text-dark">Invitation</span>' : `<span>#${esc(String(task.id).slice(-6))}</span>`}
      </div>
    </article>`;
  }

  function groupBoards(label, boards, icon) {
    if (!boards?.length) return '';
    return `<div class="mb-3" data-board-group><small class="text-uppercase text-body-secondary fw-semibold">${esc(label)}</small><div class="d-grid gap-1 mt-2">${boards.map((board) => {
      const meta = visibilityMeta(board.visibility);
      return `<button type="button" class="kb-board-link ${String(board.id) === String(state.selectedBoardId) && state.selectedView === 'board' ? 'active' : ''}" data-board-id="${esc(board.id)}" data-board-name="${esc(String(board.title || '').toLowerCase())}"><i class="icon-base ti ${esc(board.icon || icon)} text-${meta[0]}"></i><span class="kb-board-name flex-grow-1">${esc(board.title)}</span>${board.system_key ? '<i class="icon-base ti tabler-pin icon-14px"></i>' : ''}</button>`;
    }).join('')}</div></div>`;
  }

  function renderBoardNavigation() {
    const groups = state.bootstrap?.groups || {};
    $('#kanban-board-navigation').innerHTML = [
      groupBoards('My boards', groups.owned || [], 'tabler-user'),
      groupBoards('Shared with me', groups.shared || [], 'tabler-user-share'),
      groupBoards('Staff boards', groups.staff || [], 'tabler-building-store'),
      groupBoards('Public boards', groups.public || [], 'tabler-world'),
    ].join('') || '<p class="small text-body-secondary">No boards yet.</p>';
    $$('[data-virtual-view]').forEach((button) => button.classList.toggle('active', button.dataset.virtualView === state.selectedView));
  }

  function renderInvitationCount() {
    const boardCount = state.bootstrap?.board_invitations?.length || 0;
    const taskCount = state.bootstrap?.task_invitations?.length || 0;
    const total = boardCount + taskCount;
    const badge = $('#kanban-invitation-count');
    badge.textContent = String(total);
    badge.classList.toggle('d-none', !total);
  }

  function renderInvitations() {
    const boards = state.bootstrap?.board_invitations || [];
    const tasks = state.bootstrap?.task_invitations || [];
    const rows = [];
    for (const item of boards) {
      rows.push(`<div class="card shadow-none border mb-3"><div class="card-body d-flex flex-column flex-md-row justify-content-between gap-3"><div><span class="badge bg-label-primary mb-2">Board invitation</span><h6 class="mb-1">${esc(item.board?.title || 'Board')}</h6><p class="text-body-secondary mb-0">Role: ${esc(title(item.membership?.role || 'member'))}</p></div><div class="d-flex align-items-center gap-2"><button class="btn btn-sm btn-success" data-board-invite-response="accepted" data-board-id="${esc(item.board?.id)}">Accept</button><button class="btn btn-sm btn-label-danger" data-board-invite-response="declined" data-board-id="${esc(item.board?.id)}">Decline</button></div></div></div>`);
    }
    for (const item of tasks) {
      rows.push(`<div class="card shadow-none border mb-3"><div class="card-body d-flex flex-column flex-md-row justify-content-between gap-3"><div><span class="badge bg-label-info mb-2">Task invitation</span><h6 class="mb-1">${esc(item.task?.title || 'Task')}</h6><p class="text-body-secondary mb-0">${item.board?.accessible ? `Board: ${esc(item.board?.title || '')}` : 'Task-only access · Parent board remains private'}</p></div><div class="d-flex align-items-center gap-2"><button class="btn btn-sm btn-label-primary" data-open-task="${esc(item.task?.id)}">View</button><button class="btn btn-sm btn-success" data-task-invite-response="accepted" data-task-id="${esc(item.task?.id)}">Accept</button><button class="btn btn-sm btn-label-danger" data-task-invite-response="declined" data-task-id="${esc(item.task?.id)}">Decline</button></div></div></div>`);
    }
    $('#kanban-invitation-list').innerHTML = rows.join('') || '<div class="kb-empty"><i class="icon-base ti tabler-mail-check fs-2 mb-2"></i><h6>No pending invitations</h6><p class="mb-0">You are all caught up.</p></div>';
  }

  function renderHero(board, tasks = []) {
    const visibility = visibilityMeta(board?.visibility);
    $('#kanban-board-title').textContent = board?.title || (state.selectedView === 'my-tasks' ? 'My Tasks' : state.selectedView === 'shared-tasks' ? 'Shared With Me' : 'Choose a board');
    $('#kanban-board-description').textContent = board?.description || (state.selectedView === 'board' ? 'Select a board from the sidebar or create one.' : 'A secure cross-board view of tasks available to you.');
    $('#kanban-board-owner').textContent = board?.owner_id ? `Owner: ${state.users.find((user) => user.id === board.owner_id)?.name || board.owner_id}` : '';
    const visibilityBadge = $('#kanban-board-visibility');
    visibilityBadge.className = `badge bg-label-${visibility[0]}`;
    visibilityBadge.innerHTML = `<i class="icon-base ti ${visibility[1]} icon-12px me-1"></i>${esc(board ? visibility[2] : 'Smart view')}`;
    const icon = $('#kanban-board-icon .avatar-initial');
    if (icon) icon.innerHTML = `<i class="icon-base ti ${esc(board?.icon || (state.selectedView === 'board' ? 'tabler-layout-kanban' : 'tabler-list-check'))}"></i>`;

    $('#btn-manage-members').classList.toggle('d-none', !board?.permissions?.can_manage);
    $('#btn-manage-board').classList.toggle('d-none', !board?.permissions?.can_edit);
    $('#btn-add-task').classList.toggle('d-none', state.selectedView === 'board' && board && !board.permissions?.can_create_task);
    const publicLink = $('#kanban-public-link');
    publicLink.classList.toggle('d-none', !board?.public_url);
    if (board?.public_url) publicLink.href = board.public_url;

    const now = Date.now();
    const dueSoon = tasks.filter((task) => task.due_date && new Date(task.due_date).getTime() >= now && new Date(task.due_date).getTime() <= now + 48 * 3600_000 && task.status !== 'done').length;
    const overdue = tasks.filter((task) => task.due_date && new Date(task.due_date).getTime() < now && task.status !== 'done').length;
    $('#kb-stat-tasks').textContent = tasks.length.toLocaleString();
    $('#kb-stat-due').textContent = dueSoon.toLocaleString();
    $('#kb-stat-overdue').textContent = overdue.toLocaleString();
    $('#kb-stat-done').textContent = tasks.filter((task) => task.status === 'done').length.toLocaleString();
  }

  function renderColumns(columns, tasks, { draggable = true } = {}) {
    const root = $('#kanban-board-root');
    const tasksByColumn = new Map();
    for (const task of tasks) {
      const key = String(task.column_id || task.status || 'todo');
      if (!tasksByColumn.has(key)) tasksByColumn.set(key, []);
      tasksByColumn.get(key).push(task);
    }

    if (!window.jKanban) {
      root.innerHTML = `<div class="kanban-container">${columns.map((column) => `<section class="kb-column-fallback" data-id="${esc(column.id)}"><header class="kb-column-header d-flex justify-content-between align-items-center"><div><h6 class="mb-0">${esc(column.title)}</h6><small class="text-body-secondary">${(tasksByColumn.get(String(column.id)) || []).length} tasks</small></div></header><div class="kb-column-body">${(tasksByColumn.get(String(column.id)) || []).map((task) => `<div class="kanban-item" data-eid="${esc(task.id)}">${taskCard(task)}</div>`).join('') || '<div class="kb-empty py-3">No tasks</div>'}</div></section>`).join('')}</div>`;
      return;
    }

    root.innerHTML = '';
    state.kanban = new window.jKanban({
      element: '#kanban-board-root',
      gutter: '16px',
      widthBoard: '100%',
      dragItems: draggable,
      dragBoards: draggable,
      boards: columns.map((column) => ({
        id: String(column.id),
        title: column.title,
        class: `kanban-column-${column.color || 'secondary'}`,
        item: (tasksByColumn.get(String(column.id)) || []).map((task) => ({ id: String(task.id), title: taskCard(task) })),
      })),
      click: (element) => openTask(element.getAttribute('data-eid')),
      dropEl: draggable ? scheduleReorder : undefined,
      dragendBoard: draggable ? scheduleReorder : undefined,
    });

    $$('.kanban-board').forEach((boardElement) => {
      const column = columns.find((item) => String(item.id) === String(boardElement.getAttribute('data-id')));
      const header = $('.kanban-board-header', boardElement);
      const count = $$('.kanban-item', boardElement).length;
      if (header && !$('.kb-column-count', header)) header.insertAdjacentHTML('beforeend', `<span class="badge bg-label-${esc(column?.color || 'secondary')} kb-column-count">${count}</span>`);
      const titleNode = $('.kanban-title-board', boardElement);
      if (titleNode) titleNode.classList.add('fw-bold');
    });
  }

  function renderVirtualView(kind) {
    state.detail = null;
    state.selectedView = kind;
    state.selectedBoardId = '';
    renderBoardNavigation();
    const entries = kind === 'my-tasks' ? state.bootstrap?.my_tasks || [] : state.bootstrap?.shared_tasks || [];
    const tasks = entries.map((entry) => ({ ...entry.task, board_summary: entry.board }));
    const columns = [
      { id: 'todo', title: 'To Do', color: 'secondary' },
      { id: 'in_progress', title: 'In Progress', color: 'primary' },
      { id: 'review', title: 'Review', color: 'warning' },
      { id: 'blocked', title: 'Blocked', color: 'danger' },
      { id: 'done', title: 'Done', color: 'success' },
    ];
    for (const task of tasks) task.column_id = task.status || 'todo';
    renderHero(null, tasks);
    $('#kanban-loading').classList.add('d-none');
    $('#kanban-workspace').classList.toggle('d-none', !tasks.length);
    $('#kanban-empty').classList.toggle('d-none', !!tasks.length);
    $('#kanban-load-more-wrap').classList.add('d-none');
    if (tasks.length) renderColumns(columns, tasks, { draggable: false });
    history.replaceState(history.state, '', `${location.pathname}?view=${encodeURIComponent(kind)}`);
  }

  function filterParams(cursor = '') {
    return {
      q: value('#kanban-filter-search'),
      assigned_to: value('#kanban-filter-assignee'),
      status: value('#kanban-filter-status'),
      priority: value('#kanban-filter-priority'),
      due: value('#kanban-filter-due'),
      cursor,
      limit: 150,
    };
  }

  async function loadBoard(boardId, { append = false, focusTask = '' } = {}) {
    if (!boardId) return;
    state.selectedView = 'board';
    state.selectedBoardId = String(boardId);
    renderBoardNavigation();
    if (!append) setLoading(true);
    try {
      const url = endpoint(page.dataset.boardShowUrl, { id: boardId });
      const cursor = append ? state.nextCursor : '';
      const result = await request(`${url}?${queryString(filterParams(cursor))}`);
      if (append && state.detail) {
        const existing = new Map(state.detail.tasks.map((task) => [String(task.id), task]));
        for (const task of result.tasks || []) existing.set(String(task.id), task);
        state.detail = { ...result, tasks: [...existing.values()] };
      } else {
        state.detail = result;
      state.boardDetails.set(String(result.board?.id || boardId), result);
      }
      state.nextCursor = result.pagination?.next_cursor || null;
      renderHero(state.detail.board, state.detail.tasks || []);
      renderColumns(state.detail.columns || [], state.detail.tasks || [], { draggable: !!state.detail.board?.permissions?.can_edit });
      $('#kanban-loading').classList.add('d-none');
      $('#kanban-workspace').classList.remove('d-none');
      $('#kanban-empty').classList.toggle('d-none', !!(state.detail.columns?.length));
      $('#kanban-load-more-wrap').classList.toggle('d-none', !state.nextCursor);
      history.replaceState(history.state, '', `${location.pathname}?board=${encodeURIComponent(boardId)}${focusTask ? `&task=${encodeURIComponent(focusTask)}` : ''}`);
      subscribeRealtime([boardId]);
      if (focusTask) await openTask(focusTask);
    } catch (error) {
      setLoading(false);
      alertBox('danger', error.message || 'Could not load board.');
    }
  }

  async function loadBootstrap({ preserveSelection = true } = {}) {
    try {
      const result = await request(page.dataset.bootstrapUrl);
      const previousBoard = preserveSelection ? state.selectedBoardId : '';
      state.bootstrap = result;
      state.users = result.users || [];
      state.boards = result.boards || [];
      renderBoardNavigation();
      renderInvitationCount();
      renderInvitations();
      populateUserSelects();

      const params = new URLSearchParams(location.search);
      const requestedView = params.get('view');
      const requestedBoard = params.get('board') || previousBoard;
      const requestedTask = params.get('task') || '';
      if (requestedView === 'my-tasks' || requestedView === 'shared-tasks') return renderVirtualView(requestedView);
      const fallback = requestedBoard && boardById(requestedBoard)
        ? requestedBoard
        : (result.groups?.owned || [])[0]?.id || result.boards?.[0]?.id || '';
      if (fallback) await loadBoard(fallback, { focusTask: requestedTask });
      else {
        setLoading(false);
        $('#kanban-empty').classList.remove('d-none');
        renderHero(null, []);
      }
    } catch (error) {
      setLoading(false);
      alertBox('danger', error.message || 'Could not initialize Kanban.');
    }
  }

  function populateUserSelects() {
    const options = state.users.map((user) => `<option value="${esc(user.id)}">${esc(user.name || user.email || user.id)} · ${esc(title(user.role || 'user'))}</option>`).join('');
    for (const selector of ['#kanban-filter-assignee', '#kanban-board-owner-input', '#kanban-task-owner', '#kanban-member-user']) {
      const select = $(selector);
      if (!select) continue;
      const first = selector === '#kanban-filter-assignee' ? '<option value="">Everyone</option>' : '<option value="">Select a user</option>';
      select.innerHTML = first + options;
    }
    $('#kanban-board-initial-members').innerHTML = options;
    const admin = !!currentUser().is_admin;
    $('#kanban-board-owner-wrap').classList.toggle('d-none', !admin);
    $('#kanban-task-owner-wrap').classList.toggle('d-none', !admin);
  }

  function boardModalFill(board = null) {
    $('#kanbanBoardModalTitle').textContent = board ? 'Manage Board' : 'Create Board';
    state.boardClientRequestId = board?.client_request_id || (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`);
    $('#kanban-board-id').value = board?.id || '';
    $('#kanban-board-version').value = board?.version || '';
    $('#kanban-board-name').value = board?.title || '';
    $('#kanban-board-description-input').value = board?.description || '';
    $('#kanban-board-color').value = board?.color || 'primary';
    $('#kanban-board-visibility-input').value = board?.visibility || 'private';
    $('#kanban-board-kind').value = board?.kind || 'project';
    $('#kanban-board-task-visibility').value = board?.default_task_visibility || (board?.visibility === 'private' ? 'private' : 'board');
    $('#kanban-board-owner-input').value = board?.owner_id || currentUser().id || '';
    $$('#kanban-board-initial-members option').forEach((option) => { option.selected = false; });
    $('#kanban-board-initial-members').closest('.col-md-6')?.classList.toggle('d-none', !!board);
    $('#btn-archive-board').classList.toggle('d-none', !board || !!board.system_key || !board.permissions?.can_manage);
    alertBox('', '', '#kanban-board-form-alert');
  }

  async function saveBoard() {
    const button = $('#btn-save-board');
    const id = value('#kanban-board-id');
    const payload = {
      title: value('#kanban-board-name'),
      description: value('#kanban-board-description-input'),
      color: value('#kanban-board-color'),
      visibility: value('#kanban-board-visibility-input'),
      kind: value('#kanban-board-kind'),
      default_task_visibility: value('#kanban-board-task-visibility'),
      owner_id: value('#kanban-board-owner-input'),
      member_ids: selectedValues('#kanban-board-initial-members'),
      version: value('#kanban-board-version'),
      client_request_id: state.boardClientRequestId,
    };
    if (!payload.title) return alertBox('danger', 'Board name is required.', '#kanban-board-form-alert');
    buttonBusy(button, true, 'Saving...');
    try {
      const result = await request(id ? endpoint(page.dataset.boardUpdateUrl, { id }) : page.dataset.boardStoreUrl, { method: id ? 'PATCH' : 'POST', body: payload });
      modal('kanbanBoardModal')?.hide();
      alertBox('success', result.message || 'Board saved.');
      await loadBootstrap({ preserveSelection: false });
      if (result.board?.id) await loadBoard(result.board.id);
    } catch (error) {
      alertBox('danger', error.message || 'Could not save board.', '#kanban-board-form-alert');
      if (error.status === 409) await loadBootstrap();
    } finally { buttonBusy(button, false); }
  }

  async function archiveBoard() {
    const board = currentBoard();
    if (!board || !confirm(`Archive “${board.title}”? Tasks remain stored but the board disappears from active views.`)) return;
    try {
      await request(endpoint(page.dataset.boardDeleteUrl, { id: board.id }), { method: 'DELETE' });
      modal('kanbanBoardModal')?.hide();
      alertBox('success', 'Board archived.');
      state.selectedBoardId = '';
      await loadBootstrap({ preserveSelection: false });
    } catch (error) { alertBox('danger', error.message || 'Could not archive board.', '#kanban-board-form-alert'); }
  }

  function renderMembersAndColumns() {
    const board = currentBoard();
    const members = state.detail?.members || [];
    $('#kanban-member-list').innerHTML = members.map((member) => `<div class="d-flex flex-column flex-md-row align-items-md-center gap-2 border rounded p-3 mb-2"><div class="avatar avatar-sm"><span class="avatar-initial rounded-circle bg-label-primary">${esc((member.user?.name || '?').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase())}</span></div><div class="flex-grow-1 min-w-0"><div class="fw-medium text-truncate">${esc(member.user?.name || member.user_id)}</div><small class="text-body-secondary">${esc(member.user?.email || '')} · ${esc(title(member.status))}</small></div><select class="form-select form-select-sm kb-member-role" style="width:9rem" data-member-user="${esc(member.user_id)}" ${member.role === 'owner' ? 'disabled' : ''}><option value="manager" ${member.role === 'manager' ? 'selected' : ''}>Manager</option><option value="editor" ${member.role === 'editor' ? 'selected' : ''}>Editor</option><option value="member" ${member.role === 'member' ? 'selected' : ''}>Member</option><option value="viewer" ${member.role === 'viewer' ? 'selected' : ''}>Viewer</option><option value="owner" ${member.role === 'owner' ? 'selected' : ''}>Owner</option></select>${member.role !== 'owner' ? `<button type="button" class="btn btn-sm btn-label-danger" data-remove-member="${esc(member.user_id)}">Remove</button>` : '<span class="badge bg-label-primary">Owner</span>'}</div>`).join('') || '<p class="text-body-secondary">No members.</p>';

    const columns = state.detail?.columns || [];
    $('#kanban-column-list').innerHTML = columns.map((column) => `<div class="d-flex align-items-center gap-2 border rounded p-2 mb-2"><span class="badge bg-${esc(column.color || 'secondary')} p-1">&nbsp;</span><input class="form-control form-control-sm kb-column-title-input" value="${esc(column.title)}" data-column-id="${esc(column.id)}" /><span class="badge bg-label-secondary">${Number(column.position || 0)}</span>${columns.length > 1 ? `<button type="button" class="btn btn-sm btn-icon btn-label-danger" data-delete-column="${esc(column.id)}"><i class="icon-base ti tabler-trash"></i></button>` : ''}</div>`).join('');
    const labels = state.detail?.labels || [];
    $('#kanban-label-list').innerHTML = labels.map((label) => `<div class="d-flex align-items-center gap-2 border rounded p-2 mb-2"><span class="badge bg-label-${esc(label.color || 'primary')} flex-grow-1 text-start">${esc(label.name)}</span><button type="button" class="btn btn-sm btn-icon btn-label-danger" data-delete-label="${esc(label.id)}"><i class="icon-base ti tabler-trash"></i></button></div>`).join('') || '<small class="text-body-secondary">No labels yet.</small>';
    $('#kanban-member-user').innerHTML = '<option value="">Select a user</option>' + state.users.filter((user) => !members.some((member) => member.user_id === user.id)).map((user) => `<option value="${esc(user.id)}">${esc(user.name)} · ${esc(title(user.role))}</option>`).join('');
    alertBox('', '', '#kanban-members-alert');
    $('#kanbanMembersModal .modal-title').textContent = `Access & Workflow · ${board?.title || ''}`;
  }

  async function inviteMember() {
    const board = currentBoard();
    const userId = value('#kanban-member-user');
    if (!board || !userId) return alertBox('danger', 'Choose a user to invite.', '#kanban-members-alert');
    try {
      await request(endpoint(page.dataset.boardMembersUrl, { id: board.id }), { method: 'POST', body: { user_id: userId, role: value('#kanban-member-role') || 'member' } });
      alertBox('success', 'Invitation sent.', '#kanban-members-alert');
      await loadBoard(board.id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function updateMemberRole(userId, role) {
    const board = currentBoard();
    try {
      await request(endpoint(page.dataset.boardMemberUrl, { id: board.id, userId }), { method: 'PATCH', body: { role } });
      await loadBoard(board.id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function removeMember(userId) {
    const board = currentBoard();
    if (!confirm('Remove this user from the board? Direct task invitations remain separately controlled.')) return;
    try {
      await request(endpoint(page.dataset.boardMemberUrl, { id: board.id, userId }), { method: 'DELETE' });
      await loadBoard(board.id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function addColumn() {
    const board = currentBoard();
    const columnTitle = value('#kanban-column-title');
    if (!board || !columnTitle) return alertBox('danger', 'Column title is required.', '#kanban-members-alert');
    try {
      await request(endpoint(page.dataset.columnStoreUrl, { id: board.id }), { method: 'POST', body: { title: columnTitle, color: value('#kanban-column-color') || 'secondary' } });
      $('#kanban-column-title').value = '';
      await loadBoard(board.id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function updateColumn(columnId, columnTitle) {
    if (!columnTitle) return;
    try {
      await request(endpoint(page.dataset.columnUpdateUrl, { columnId }), { method: 'PATCH', body: { title: columnTitle } });
      await loadBoard(currentBoard().id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function deleteColumn(columnId) {
    if (!confirm('Archive this empty column?')) return;
    try {
      await request(endpoint(page.dataset.columnDeleteUrl, { columnId }), { method: 'DELETE' });
      await loadBoard(currentBoard().id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function addLabel() {
    const board = currentBoard();
    const name = value('#kanban-label-name');
    if (!board || !name) return alertBox('danger', 'Label name is required.', '#kanban-members-alert');
    try {
      await request(endpoint(page.dataset.labelStoreUrl, { id: board.id }), { method: 'POST', body: { name, color: value('#kanban-label-color') || 'primary' } });
      $('#kanban-label-name').value = '';
      await loadBoard(board.id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  async function deleteLabel(labelId) {
    if (!confirm('Archive this label? Existing tasks keep their historical label ID until edited.')) return;
    try {
      await request(endpoint(page.dataset.labelDeleteUrl, { labelId }), { method: 'DELETE' });
      await loadBoard(currentBoard().id);
      renderMembersAndColumns();
    } catch (error) { alertBox('danger', error.message, '#kanban-members-alert'); }
  }

  function ensureTaskBoardOptions(task = null) {
    const selectable = state.boards.filter((board) => board.permissions?.can_create_task || String(board.id) === String(task?.board_id));
    const select = $('#kanban-task-board');
    select.innerHTML = selectable.map((board) => `<option value="${esc(board.id)}">${esc(board.title)}</option>`).join('');
    if (task?.board_id && !selectable.some((board) => String(board.id) === String(task.board_id))) select.insertAdjacentHTML('beforeend', `<option value="${esc(task.board_id)}">Private parent board</option>`);
  }

  function taskColumnsFor(boardId) {
    if (String(state.detail?.board?.id) === String(boardId)) return state.detail.columns || [];
    return state.boardDetails.get(String(boardId))?.columns || [];
  }

  async function ensureTaskBoardDetail(boardId) {
    if (!boardId || state.boardDetails.has(String(boardId))) return state.boardDetails.get(String(boardId)) || null;
    try {
      const result = await request(`${endpoint(page.dataset.boardShowUrl, { id: boardId })}?limit=20`);
      state.boardDetails.set(String(boardId), result);
      return result;
    } catch { return null; }
  }

  function setTaskColumnOptions(boardId, selected = '') {
    const select = $('#kanban-task-column');
    if (!select) return '';

    const columns = taskColumnsFor(boardId);
    if (!columns.length) {
      select.innerHTML = '<option value="">No active columns are available</option>';
      select.value = '';
      select.disabled = true;
      return '';
    }

    select.disabled = false;
    select.innerHTML = columns
      .map((column) => `<option value="${esc(column.id)}">${esc(column.title)}</option>`)
      .join('');

    if (selected && !columns.some((column) => String(column.id) === String(selected))) {
      select.insertAdjacentHTML('beforeend', `<option value="${esc(selected)}">Current column</option>`);
    }

    select.value = selected || columns[0]?.id || '';
    return select.value;
  }

  function taskLabelsFor(boardId) {
    if (String(state.detail?.board?.id) === String(boardId)) return state.detail.labels || [];
    return state.boardDetails.get(String(boardId))?.labels || [];
  }

  function taskBoardCanCreateLabels(boardId) {
    const detail = String(state.detail?.board?.id) === String(boardId)
      ? state.detail
      : state.boardDetails.get(String(boardId));
    return !!(detail?.board?.permissions?.can_edit || currentUser().is_admin);
  }

  function destroyTaskLabelPicker() {
    const select = $('#kanban-task-labels');
    const jq = window.jQuery;
    if (!select || !jq?.fn?.select2) return;

    try {
      const instance = jq(select).data('select2');
      if (instance) jq(select).select2('destroy');
    } catch {}
  }

  function decodeNewLabelToken(token) {
    const raw = String(token || '');
    if (!raw.startsWith('__new__:')) return '';
    try { return decodeURIComponent(raw.slice('__new__:'.length)).trim(); }
    catch { return raw.slice('__new__:'.length).trim(); }
  }

  function setTaskLabelOptions(boardId, selected = []) {
    const labels = taskLabelsFor(boardId);
    const selectedSet = new Set((selected || []).map(String));
    const select = $('#kanban-task-labels');
    const fallback = $('#kanban-task-new-labels');
    const help = $('#kanban-task-label-help');
    if (!select) return;

    destroyTaskLabelPicker();

    select.innerHTML = labels.map((label) => (
      `<option value="${esc(label.id)}" ${selectedSet.has(String(label.id)) ? 'selected' : ''}>${esc(label.name)}</option>`
    )).join('');

    const canCreate = taskBoardCanCreateLabels(boardId);
    const jq = window.jQuery;

    if (jq?.fn?.select2) {
      const $select = jq(select);
      $select.select2({
        width: '100%',
        dropdownParent: jq('#kanbanTaskCanvas'),
        placeholder: canCreate ? 'Select existing labels or type a new label' : 'Select existing board labels',
        closeOnSelect: false,
        tags: canCreate,
        tokenSeparators: [','],
        createTag: canCreate
          ? (params) => {
              const term = String(params.term || '').trim();
              if (!term) return null;
              const duplicate = labels.some((label) => String(label.name || '').trim().toLowerCase() === term.toLowerCase());
              if (duplicate) return null;
              return { id: `__new__:${encodeURIComponent(term)}`, text: term, newTag: true };
            }
          : undefined,
      });
      $select.val([...selectedSet]).trigger('change.select2');
      fallback?.classList.add('d-none');
    } else {
      fallback?.classList.toggle('d-none', !canCreate);
    }

    if (help) {
      if (canCreate) {
        help.textContent = 'Choose existing labels, or type a new label and press Enter. Separate multiple new labels with commas.';
      } else if (labels.length) {
        help.textContent = 'Choose from labels created by the board owner or manager.';
      } else {
        help.textContent = 'This board has no labels yet. Ask a board owner, manager, editor, or admin to create one.';
      }
    }
  }

  function taskFormLabels() {
    const ids = [];
    const names = [];

    for (const token of selectedValues('#kanban-task-labels')) {
      const newName = decodeNewLabelToken(token);
      if (newName) names.push(newName);
      else ids.push(token);
    }

    const fallback = value('#kanban-task-new-labels');
    if (fallback) {
      names.push(...fallback.split(',').map((item) => item.trim()).filter(Boolean));
    }

    return {
      label_ids: unique(ids),
      label_names: unique(names),
    };
  }

  function assignmentRow(assignment = {}) {
    const row = document.createElement('div');
    row.className = 'row g-2 align-items-center kb-assignment-row';
    const userId = assignment.user_id || assignment.id || '';
    row.innerHTML = `<div class="col-md-7"><select class="form-select kb-assignment-user"><option value="">Select a user</option>${state.users.map((user) => `<option value="${esc(user.id)}" ${String(user.id) === String(userId) ? 'selected' : ''}>${esc(user.name || user.email)} · ${esc(title(user.role))}</option>`).join('')}</select></div><div class="col-md-4"><select class="form-select kb-assignment-role"><option value="assignee" ${assignment.role === 'assignee' || !assignment.role ? 'selected' : ''}>Assignee</option><option value="collaborator" ${assignment.role === 'collaborator' ? 'selected' : ''}>Collaborator</option><option value="watcher" ${assignment.role === 'watcher' ? 'selected' : ''}>Watcher</option></select></div><div class="col-md-1"><button type="button" class="btn btn-icon btn-label-danger kb-remove-assignment"><i class="icon-base ti tabler-x"></i></button></div>${assignment.status ? `<div class="col-12"><small class="text-body-secondary">Invitation: ${esc(title(assignment.status))}</small></div>` : ''}`;
    $('.kb-remove-assignment', row).addEventListener('click', () => row.remove(), { signal });
    return row;
  }

  function renderAssignmentRows(assignments = []) {
    const root = $('#kanban-task-assignment-rows');
    root.innerHTML = '';
    const relevant = assignments.filter((row) => ['pending', 'accepted'].includes(row.status));
    for (const assignment of relevant) root.appendChild(assignmentRow(assignment));
    if (!relevant.length) root.appendChild(assignmentRow());
  }

  function taskFormAssignments() {
    return $$('.kb-assignment-row').map((row) => ({
      user_id: $('.kb-assignment-user', row)?.value || '',
      role: $('.kb-assignment-role', row)?.value || 'assignee',
    })).filter((row) => row.user_id);
  }

  function taskFormPayload() {
    const labels = taskFormLabels();
    return {
      board_id: value('#kanban-task-board'),
      column_id: value('#kanban-task-column'),
      title: value('#kanban-task-title'),
      description: value('#kanban-task-description'),
      priority: value('#kanban-task-priority') || 'normal',
      status: value('#kanban-task-status') || 'todo',
      visibility: value('#kanban-task-visibility') || 'board',
      owner_id: value('#kanban-task-owner'),
      start_date: value('#kanban-task-start') || null,
      due_date: value('#kanban-task-due') || null,
      assignments: taskFormAssignments(),
      ...labels,
      version: value('#kanban-task-version'),
      client_request_id: state.clientRequestId,
    };
  }

  function setTaskFormDisabled(disabled) {
    $$('#kanban-task-form input, #kanban-task-form textarea, #kanban-task-form select, #btn-add-assignment-row').forEach((element) => { element.disabled = disabled; });
    $('#btn-save-task').classList.toggle('d-none', disabled);

    const jq = window.jQuery;
    if (jq?.fn?.select2 && $('#kanban-task-labels')) {
      try { jq('#kanban-task-labels').prop('disabled', disabled).trigger('change.select2'); } catch {}
    }
  }

  function clearTaskDetails() {
    $('#kanban-task-detail-sections').classList.add('d-none');
    $('#kanban-comments').innerHTML = '';
    $('#kanban-attachments').innerHTML = '';
    $('#kanban-checklist').innerHTML = '';
    $('#kanban-activity').innerHTML = '';
  }

  async function fillTaskForm(task = null, preferredBoardId = '') {
    state.currentTask = task;
    state.clientRequestId = task?.client_request_id || (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`);
    const boardId = task?.board_id || preferredBoardId || state.selectedBoardId || state.boards[0]?.id || '';

    ensureTaskBoardOptions(task);
    $('#kanban-task-board').value = boardId;

    const boardDetail = await ensureTaskBoardDetail(boardId);
    const formBoard = boardDetail?.board || boardById(boardId) || currentBoard();

    $('#kanbanTaskTitle').textContent = task ? 'Task Details' : 'New Task';
    $('#kanbanTaskSubtitle').textContent = task
      ? `Version ${task.version || 1} · ${title(task.visibility || 'board')}`
      : 'Create and optionally invite collaborators.';
    $('#kanban-task-id').value = task?.id || '';
    $('#kanban-task-version').value = task?.version || '';
    $('#kanban-task-title').value = task?.title || '';
    $('#kanban-task-description').value = task?.description || '';
    $('#kanban-task-priority').value = task?.priority || 'normal';
    $('#kanban-task-status').value = task?.status || 'todo';
    $('#kanban-task-visibility').value = task?.visibility || formBoard?.default_task_visibility || 'board';

    const columnId = setTaskColumnOptions(boardId, task?.column_id || '');
    setTaskLabelOptions(boardId, task?.label_ids || (task?.labels || []).map((label) => label.id));
    if ($('#kanban-task-new-labels')) $('#kanban-task-new-labels').value = '';

    $('#kanban-task-owner').value = task?.owner_id || currentUser().id || '';
    $('#kanban-task-start').value = dateInput(task?.start_date);
    $('#kanban-task-due').value = dateInput(task?.due_date);
    renderAssignmentRows(task?.assignments || []);
    $('#btn-delete-task').classList.toggle('d-none', !task?.id || !task?.permissions?.can_archive);
    $('#kanban-task-detail-sections').classList.toggle('d-none', !task?.id);
    const ownAssignment = (task?.assignments || []).find((row) => row.user_id === currentUser().id && row.status === 'pending');
    $('#kanban-task-invite-actions').classList.toggle('d-none', !ownAssignment);
    setTaskFormDisabled(!!task && !task.permissions?.can_edit);
    alertBox('', '', '#kanban-task-alert');

    if (!boardDetail) {
      alertBox('danger', 'The selected board could not be loaded. Close this panel and try again.', '#kanban-task-alert');
    } else if (!columnId) {
      alertBox('warning', 'This board has no active workflow columns. Add a column before creating a task.', '#kanban-task-alert');
    }

    if (task) renderTaskDetails(task);
    else clearTaskDetails();
  }

  async function openTask(taskId) {
    if (!taskId) return;
    try {
      const result = await request(endpoint(page.dataset.taskShowUrl, { id: taskId }));
      await fillTaskForm(result.task);
      offcanvas('kanbanTaskCanvas')?.show();
      history.replaceState(history.state, '', `${location.pathname}?${result.task.board_id ? `board=${encodeURIComponent(result.task.board_id)}&` : ''}task=${encodeURIComponent(taskId)}`);
    } catch (error) { alertBox('danger', error.message || 'Could not load task.'); }
  }

  async function openNewTask(boardId = '') {
    const target = boardId || state.selectedBoardId || state.boards.find((board) => board.permissions?.can_create_task)?.id || '';
    if (!target) return alertBox('warning', 'Create or select a board first.');

    const panel = offcanvas('kanbanTaskCanvas');
    panel?.show();
    alertBox('info', 'Loading board columns and labels...', '#kanban-task-alert');

    try {
      await ensureTaskBoardDetail(target);
      await fillTaskForm(null, target);
      setTimeout(() => $('#kanban-task-title')?.focus?.(), 80);
    } catch (error) {
      alertBox('danger', error.message || 'Could not prepare the new task form.', '#kanban-task-alert');
    }
  }

  async function saveTask() {
    const boardId = value('#kanban-task-board');
    const button = $('#btn-save-task');

    if (!boardId) return alertBox('danger', 'Choose a board.', '#kanban-task-alert');

    buttonBusy(button, true, 'Validating...');
    try {
      const detail = await ensureTaskBoardDetail(boardId);
      const columns = detail?.columns || taskColumnsFor(boardId);
      let columnId = value('#kanban-task-column');

      if (!columns.some((column) => String(column.id) === String(columnId))) {
        columnId = setTaskColumnOptions(boardId, '');
      }

      if (!columnId) {
        return alertBox('danger', 'This board has no valid active column. Add a workflow column before creating the task.', '#kanban-task-alert');
      }

      const payload = taskFormPayload();
      payload.column_id = columnId;

      if (!payload.title) return alertBox('danger', 'Task title is required.', '#kanban-task-alert');

      const id = value('#kanban-task-id');
      buttonBusy(button, true, 'Saving...');
      const result = await request(
        id ? endpoint(page.dataset.taskUpdateUrl, { id }) : page.dataset.taskStoreUrl,
        { method: id ? 'PATCH' : 'POST', body: payload },
      );

      state.currentTask = result.task;
      state.boardDetails.delete(String(result.task?.board_id || boardId));
      alertBox('success', result.message || 'Task saved.', '#kanban-task-alert');
      await loadBootstrap();

      if (result.task?.board_id && boardById(result.task.board_id)) {
        await loadBoard(result.task.board_id, { focusTask: result.task.id });
      } else {
        await fillTaskForm(result.task);
      }
    } catch (error) {
      alertBox('danger', error.message || 'Could not save task.', '#kanban-task-alert');
      const id = value('#kanban-task-id');
      if (error.status === 409 && id) await openTask(id);
    } finally {
      buttonBusy(button, false);
    }
  }

  async function archiveTask() {
    const task = state.currentTask;
    if (!task || !confirm(`Archive “${task.title}”?`)) return;
    try {
      await request(endpoint(page.dataset.taskDeleteUrl, { id: task.id }), { method: 'DELETE' });
      offcanvas('kanbanTaskCanvas')?.hide();
      alertBox('success', 'Task archived.');
      await loadBootstrap();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
  }

  function renderTaskDetails(task) {
    $('#kb-comment-count').textContent = String(task.comments_list?.length || 0);
    $('#kb-file-count').textContent = String(task.attachments_list?.length || 0);
    $('#kanban-comments').innerHTML = (task.comments_list || []).map((comment) => `<div class="border rounded p-3 mb-2"><div class="d-flex justify-content-between gap-2 mb-1"><strong>${esc(comment.author?.name || comment.created_by || 'User')}</strong><small class="text-body-secondary">${esc(formatDate(comment.createdAt))}</small></div><div>${esc(comment.body)}</div></div>`).join('') || '<p class="text-body-secondary">No comments yet.</p>';
    $('#kanban-attachments').innerHTML = (task.attachments_list || []).map((attachment) => `<div class="d-flex align-items-center gap-2 border rounded p-3 mb-2"><i class="icon-base ti ${attachment.kind === 'image' ? 'tabler-photo' : 'tabler-file'} fs-4 text-primary"></i><div class="flex-grow-1 min-w-0"><a class="fw-medium text-truncate d-block" href="${esc(attachment.download_url)}" target="_blank" rel="noopener">${esc(attachment.original_name)}</a><small class="text-body-secondary">${Math.ceil(Number(attachment.size || 0) / 1024).toLocaleString()} KB</small></div>${task.permissions?.can_upload ? `<button type="button" class="btn btn-sm btn-icon btn-label-danger" data-delete-attachment="${esc(attachment.id)}"><i class="icon-base ti tabler-trash"></i></button>` : ''}</div>`).join('') || '<p class="text-body-secondary">No attachments yet.</p>';
    $('#kanban-checklist').innerHTML = (task.checklist || []).map((item) => `<label class="d-flex align-items-start gap-2 border rounded p-3 mb-2"><input type="checkbox" class="form-check-input mt-1" data-checklist-id="${esc(item.id)}" ${item.done ? 'checked' : ''} ${task.permissions?.can_edit ? '' : 'disabled'} /><span class="flex-grow-1 ${item.done ? 'text-decoration-line-through text-body-secondary' : ''}">${esc(item.title)}</span>${item.due_date ? `<small class="text-body-secondary">${esc(formatDate(item.due_date))}</small>` : ''}</label>`).join('') || '<p class="text-body-secondary">No checklist items yet.</p>';
    $('#kanban-activity').innerHTML = (task.activity || []).map((entry) => `<div class="kb-activity-line mb-3"><div class="fw-medium">${esc(entry.message || title(entry.action))}</div><small class="text-body-secondary">${esc(entry.actor_name || 'System')} · ${esc(formatDate(entry.createdAt))}</small></div>`).join('') || '<p class="text-body-secondary">No activity yet.</p>';
    $('#btn-add-comment').disabled = !task.permissions?.can_comment;
    $('#btn-add-checklist').disabled = !task.permissions?.can_edit;
    $('#btn-upload-attachment').disabled = !task.permissions?.can_upload;
  }

  async function refreshCurrentTask() {
    if (state.currentTask?.id) await openTask(state.currentTask.id);
  }

  async function addComment() {
    const body = value('#kanban-new-comment');
    if (!body || !state.currentTask) return;
    try {
      await request(endpoint(page.dataset.commentUrl, { id: state.currentTask.id }), { method: 'POST', body: { body } });
      $('#kanban-new-comment').value = '';
      await refreshCurrentTask();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
  }

  async function addChecklist() {
    const itemTitle = value('#kanban-new-checklist');
    if (!itemTitle || !state.currentTask) return;
    try {
      await request(endpoint(page.dataset.checklistUrl, { id: state.currentTask.id }), { method: 'POST', body: { title: itemTitle } });
      $('#kanban-new-checklist').value = '';
      await refreshCurrentTask();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
  }

  async function toggleChecklist(itemId) {
    try {
      await request(endpoint(page.dataset.checklistToggleUrl, { id: state.currentTask.id, itemId }), { method: 'PATCH', body: {} });
      await refreshCurrentTask();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
  }

  async function uploadAttachments() {
    const input = $('#kanban-attachment-file');
    const files = Array.from(input?.files || []);
    if (!state.currentTask || !files.length) return;
    const form = new FormData();
    for (const file of files) form.append('file', file, file.name);
    const button = $('#btn-upload-attachment');
    buttonBusy(button, true, 'Uploading...');
    try {
      await request(endpoint(page.dataset.attachmentUrl, { id: state.currentTask.id }), { method: 'POST', body: form });
      input.value = '';
      await refreshCurrentTask();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
    finally { buttonBusy(button, false); }
  }

  async function deleteAttachment(attachmentId) {
    if (!confirm('Delete this attachment?')) return;
    try {
      await request(endpoint(page.dataset.attachmentDeleteUrl, { id: attachmentId }), { method: 'DELETE' });
      await refreshCurrentTask();
    } catch (error) { alertBox('danger', error.message, '#kanban-task-alert'); }
  }

  async function respondBoardInvite(boardId, response) {
    try {
      await request(endpoint(page.dataset.boardRespondUrl, { id: boardId }), { method: 'POST', body: { response } });
      await loadBootstrap({ preserveSelection: false });
      renderInvitations();
    } catch (error) { alertBox('danger', error.message); }
  }

  async function respondTaskInvite(taskId, response) {
    try {
      await request(endpoint(page.dataset.taskRespondUrl, { id: taskId }), { method: 'POST', body: { response } });
      await loadBootstrap();
      if (state.currentTask?.id === taskId) await openTask(taskId).catch(() => offcanvas('kanbanTaskCanvas')?.hide());
    } catch (error) { alertBox('danger', error.message, state.currentTask ? '#kanban-task-alert' : '#kanban-alert'); }
  }

  function reorderPayload() {
    const board = currentBoard();
    if (!board) return null;
    const columns = $$('.kanban-board').map((column, index) => ({ id: column.getAttribute('data-id'), position: (index + 1) * 10 }));
    const tasks = [];
    for (const column of $$('.kanban-board')) {
      const columnId = column.getAttribute('data-id');
      $$('.kanban-item', column).forEach((task, index) => tasks.push({ id: task.getAttribute('data-eid'), column_id: columnId, position: (index + 1) * 10 }));
    }
    return { board_id: board.id, version: board.version, columns, tasks };
  }

  async function persistReorder() {
    const payload = reorderPayload();
    if (!payload) return;
    try {
      const result = await request(page.dataset.reorderUrl, { method: 'POST', body: payload });
      if (state.detail?.board && result.board?.version) state.detail.board.version = result.board.version;
    } catch (error) {
      alertBox('warning', error.message || 'The board changed. Reloading latest order.');
      await loadBoard(payload.board_id);
    }
  }
  const scheduleReorder = debounce(persistReorder, 300);

  function createRawSocket(url, options) {
    if (typeof window.rawnodeSocket === 'function') return window.rawnodeSocket(url, options);
    if (typeof window.RawSocketClient === 'function') return new window.RawSocketClient(url, options);
    return null;
  }

  async function connectRealtime() {
    if (page.dataset.realtime === 'false') return startPolling();
    if (typeof window.rawnodeSocket !== 'function' && typeof window.RawSocketClient !== 'function') return startPolling();
    try {
      const ticketResult = await request(page.dataset.realtimeTicketUrl);
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${location.host}/ws`;
      const socket = createRawSocket(url, { namespace: '/kanban', query: { ticket: ticketResult.ticket }, authTransport: 'none', reconnection: true, offlineQueue: true });
      if (!socket) return startPolling();
      state.socket = socket;
      const refresh = debounce(() => {
        if (state.selectedView === 'board' && state.selectedBoardId) loadBoard(state.selectedBoardId);
        else loadBootstrap();
      }, 350);
      socket.on?.('connect', () => subscribeRealtime(state.selectedBoardId ? [state.selectedBoardId] : []));
      socket.on?.('connection', () => subscribeRealtime(state.selectedBoardId ? [state.selectedBoardId] : []));
      socket.on?.('kanban:changed', refresh);
      socket.on?.('kanban:notification.created', () => loadBootstrap());
      socket.on?.('error', () => startPolling());
      socket.connect?.();
      clearInterval(state.pollTimer);
      state.pollTimer = setInterval(() => loadBootstrap(), 120_000);
    } catch { startPolling(); }
  }

  function subscribeRealtime(boardIds = []) {
    if (!state.socket?.emit) return;
    try { state.socket.emit('kanban:subscribe', { board_ids: unique(boardIds) }); } catch {}
  }

  function startPolling() {
    if (state.pollTimer) return;
    state.pollTimer = setInterval(() => {
      if (document.hidden) return;
      if (state.selectedView === 'board' && state.selectedBoardId) loadBoard(state.selectedBoardId);
      else loadBootstrap();
    }, 60_000);
  }

  async function markNotificationRead(notificationId) {
    try { await request(endpoint(page.dataset.notificationReadUrl, { id: notificationId }), { method: 'PATCH', body: {} }); }
    catch {}
  }

  function bind() {
    $('#btn-add-board')?.addEventListener('click', () => { boardModalFill(null); modal('kanbanBoardModal')?.show(); }, { signal });
    $('#btn-sidebar-new-board')?.addEventListener('click', () => { boardModalFill(null); modal('kanbanBoardModal')?.show(); }, { signal });
    $('#btn-save-board')?.addEventListener('click', saveBoard, { signal });
    $('#btn-archive-board')?.addEventListener('click', archiveBoard, { signal });
    $('#btn-manage-board')?.addEventListener('click', () => { boardModalFill(currentBoard()); modal('kanbanBoardModal')?.show(); }, { signal });
    $('#btn-manage-members')?.addEventListener('click', () => { renderMembersAndColumns(); modal('kanbanMembersModal')?.show(); }, { signal });
    $('#btn-invite-member')?.addEventListener('click', inviteMember, { signal });
    $('#btn-add-column')?.addEventListener('click', addColumn, { signal });
    $('#btn-add-label')?.addEventListener('click', addLabel, { signal });
    $('#btn-open-invitations')?.addEventListener('click', () => { renderInvitations(); modal('kanbanInvitationsModal')?.show(); }, { signal });
    $('#btn-add-task')?.addEventListener('click', () => openNewTask(), { signal });
    $('#btn-save-task')?.addEventListener('click', saveTask, { signal });
    $('#btn-delete-task')?.addEventListener('click', archiveTask, { signal });
    $('#btn-add-assignment-row')?.addEventListener('click', () => $('#kanban-task-assignment-rows').appendChild(assignmentRow()), { signal });
    $('#kanban-task-board')?.addEventListener('change', async (event) => {
      const boardId = event.target.value;
      alertBox('info', 'Loading board columns and labels...', '#kanban-task-alert');
      const detail = await ensureTaskBoardDetail(boardId);
      setTaskColumnOptions(boardId);
      setTaskLabelOptions(boardId, []);
      alertBox(
        detail ? '' : 'danger',
        detail ? '' : 'The selected board could not be loaded.',
        '#kanban-task-alert',
      );
    }, { signal });
    $('#btn-add-comment')?.addEventListener('click', addComment, { signal });
    $('#btn-add-checklist')?.addEventListener('click', addChecklist, { signal });
    $('#btn-upload-attachment')?.addEventListener('click', uploadAttachments, { signal });
    $('#btn-kanban-load-more')?.addEventListener('click', () => loadBoard(state.selectedBoardId, { append: true }), { signal });

    const reloadFilters = debounce(() => {
      if (state.selectedView === 'board' && state.selectedBoardId) loadBoard(state.selectedBoardId);
    }, 300);
    for (const selector of ['#kanban-filter-search', '#kanban-filter-assignee', '#kanban-filter-status', '#kanban-filter-priority', '#kanban-filter-due']) {
      $(selector)?.addEventListener(selector.includes('search') ? 'input' : 'change', reloadFilters, { signal });
    }

    $('#kanban-board-search')?.addEventListener('input', (event) => {
      const needle = event.target.value.trim().toLowerCase();
      $$('.kb-board-link[data-board-id]').forEach((button) => button.classList.toggle('d-none', needle && !button.dataset.boardName.includes(needle)));
      $$('[data-board-group]').forEach((group) => group.classList.toggle('d-none', !$$('.kb-board-link[data-board-id]:not(.d-none)', group).length));
    }, { signal });

    document.addEventListener('click', (event) => {
      const boardButton = event.target.closest('[data-board-id].kb-board-link');
      if (boardButton) return loadBoard(boardButton.dataset.boardId);
      const virtual = event.target.closest('[data-virtual-view]');
      if (virtual) return renderVirtualView(virtual.dataset.virtualView);
      const open = event.target.closest('[data-open-task]');
      if (open) return openTask(open.dataset.openTask);
      const boardResponse = event.target.closest('[data-board-invite-response]');
      if (boardResponse) return respondBoardInvite(boardResponse.dataset.boardId, boardResponse.dataset.boardInviteResponse);
      const taskResponse = event.target.closest('[data-task-invite-response]');
      if (taskResponse) return respondTaskInvite(taskResponse.dataset.taskId, taskResponse.dataset.taskInviteResponse);
      const offcanvasResponse = event.target.closest('[data-task-response]');
      if (offcanvasResponse && state.currentTask) return respondTaskInvite(state.currentTask.id, offcanvasResponse.dataset.taskResponse);
      const remove = event.target.closest('[data-remove-member]');
      if (remove) return removeMember(remove.dataset.removeMember);
      const deleteColumnButton = event.target.closest('[data-delete-column]');
      if (deleteColumnButton) return deleteColumn(deleteColumnButton.dataset.deleteColumn);
      const deleteAttachmentButton = event.target.closest('[data-delete-attachment]');
      if (deleteAttachmentButton) return deleteAttachment(deleteAttachmentButton.dataset.deleteAttachment);
      const deleteLabelButton = event.target.closest('[data-delete-label]');
      if (deleteLabelButton) return deleteLabel(deleteLabelButton.dataset.deleteLabel);
    }, { signal });

    document.addEventListener('change', (event) => {
      const memberRole = event.target.closest('.kb-member-role');
      if (memberRole) return updateMemberRole(memberRole.dataset.memberUser, memberRole.value);
      const columnTitle = event.target.closest('.kb-column-title-input');
      if (columnTitle) return updateColumn(columnTitle.dataset.columnId, columnTitle.value.trim());
      const checklist = event.target.closest('[data-checklist-id]');
      if (checklist) return toggleChecklist(checklist.dataset.checklistId);
    }, { signal });

    document.addEventListener('shown.bs.offcanvas', (event) => {
      if (event.target.id === 'kanbanTaskCanvas') $('#kanban-task-title')?.focus();
    }, { signal });
  }

  function destroy() {
    aborter.abort();
    clearInterval(state.pollTimer);
    clearTimeout(state.refreshTimer);
    try { state.socket?.disconnect?.(); } catch {}
    try { state.socket?.close?.(); } catch {}
    window.__mavKanbanV3 = null;
  }

  async function boot() {
    if (page.dataset.booted === '1') return;
    page.dataset.booted = '1';

    try {
      bind();
      await loadBootstrap({ preserveSelection: false });
      connectRealtime();
    } catch (error) {
      page.dataset.booted = '0';
      console.error('[Mama Africa Kanban] initialization failed:', error);
      alertBox('danger', error?.message || 'Could not initialize Kanban. Check the browser console.');
    }
  }

  window.__mavKanbanV3 = { destroy, reload: loadBootstrap };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true, signal });
  else queueMicrotask(boot);
})();