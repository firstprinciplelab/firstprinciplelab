/**
 * App Kanban - RawNode/RawMongo backed
 */
'use strict';

(function () {
  const page = document.getElementById('kanban-page');
  if (!page) return;

  const endpoints = {
    data: page.dataset.kanbanUrl || '/admin/kanban/data',
    boardStore: page.dataset.boardStoreUrl || '/admin/kanban/boards',
    boardUpdate: page.dataset.boardUpdateUrl || '/admin/kanban/boards/:id',
    boardDelete: page.dataset.boardDeleteUrl || '/admin/kanban/boards/:id',
    taskStore: page.dataset.taskStoreUrl || '/admin/kanban/tasks',
    taskShow: page.dataset.taskShowUrl || '/admin/kanban/tasks/:id',
    taskUpdate: page.dataset.taskUpdateUrl || '/admin/kanban/tasks/:id',
    taskDelete: page.dataset.taskDeleteUrl || '/admin/kanban/tasks/:id',
    reorder: page.dataset.reorderUrl || '/admin/kanban/reorder',
  };

  const kanbanSidebar = document.querySelector('.kanban-update-item-sidebar');
  const kanbanWrapper = document.querySelector('.kanban-wrapper');
  const commentEditorEl = document.querySelector('.comment-editor');
  const kanbanAddNewBoard = document.querySelector('.kanban-add-new-board');
  const kanbanAddNewInput = Array.from(document.querySelectorAll('.kanban-add-board-input'));
  const kanbanAddBoardBtn = document.querySelector('.kanban-add-board-btn');
  const kanbanAddBoardText = document.querySelector('#kanban-add-board-input');
  const datePicker = document.querySelector('#due-date');
  const taskForm = document.querySelector('#kanban-task-form');
  const taskIdEl = document.querySelector('#kanban-task-id');
  const taskBoardIdEl = document.querySelector('#kanban-task-board-id');
  const taskTitleEl = document.querySelector('#title');
  const taskLabelEl = document.querySelector('#label');
  const taskPriorityEl = document.querySelector('#kanban-task-priority');
  const taskAssignedEl = document.querySelector('#kanban-task-assigned');
  const taskSaveBtn = document.querySelector('#btn-kanban-task-save');
  const taskDeleteBtn = document.querySelector('#btn-kanban-task-delete');
  const taskActivityEl = document.querySelector('#kanban-task-activity');
  const assetsPath = document.querySelector('html')?.getAttribute('data-assets-path') || '/assets/';

  let kanban = null;
  let commentEditor = null;
  let kanbanOffcanvas = null;
  let boardsCache = [];
  let tasksById = new Map();
  let booted = false;
  let reorderTimer = null;

  function route(template, id) {
    return String(template || '').replace(':id', encodeURIComponent(String(id || '')));
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  function clean(value) {
    return String(value ?? '').trim();
  }

  function number(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function arrayOf(value) {
    if (Array.isArray(value)) return value.map((item) => clean(item)).filter(Boolean);
    if (!value) return [];
    return String(value).split(',').map((item) => clean(item)).filter(Boolean);
  }

  function showAlert(type, message, targetId = 'kanban-page-alert') {
    const target = document.getElementById(targetId);
    if (!target) return;

    target.innerHTML = `<div class="alert alert-${escapeHtml(type)} alert-dismissible" role="alert">
      ${escapeHtml(message || '')}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>`;
  }

  function clearAlert(targetId = 'kanban-page-alert') {
    const target = document.getElementById(targetId);
    if (target) target.innerHTML = '';
  }

  async function requestJson(url, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.headers || {}),
    };

    const fetchOptions = {
      ...options,
      method,
      credentials: 'same-origin',
      headers,
    };

    if (options.body && !(options.body instanceof FormData) && typeof options.body !== 'string') {
      fetchOptions.body = JSON.stringify(options.body);
      fetchOptions.headers = {
        'Content-Type': 'application/json',
        ...headers,
      };
    }

    const response = await fetch(url, fetchOptions);
    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : { message: (await response.text().catch(() => '')).slice(0, 250) };

    if (!response.ok || result.ok === false) {
      const error = new Error(result.message || `Request failed with ${response.status}`);
      error.response = response;
      error.result = result;
      throw error;
    }

    return result;
  }

  function withCacheBust(url) {
    try {
      const u = new URL(url, window.location.origin);
      u.searchParams.set('_', Date.now().toString(36));
      return u.pathname + u.search;
    } catch {
      return url + (url.includes('?') ? '&' : '?') + '_=' + Date.now().toString(36);
    }
  }

  function initPlugins() {
    if (datePicker && datePicker.flatpickr && !datePicker.dataset.flatpickrReady) {
      datePicker.dataset.flatpickrReady = '1';
      datePicker.flatpickr({
        monthSelectorType: 'static',
        static: true,
        altInput: true,
        altFormat: 'j F, Y',
        dateFormat: 'Y-m-d',
      });
    }

    if (window.$ && $.fn?.select2) {
      const select2 = $('.select2');
      if (select2.length) {
        function renderLabels(option) {
          if (!option.id) return option.text;
          const color = $(option.element).data('color') || 'bg-label-primary';
          return `<div class="badge ${color}">${option.text}</div>`;
        }

        select2.each(function () {
          const $this = $(this);
          if ($this.data('select2')) return;
          $this.wrap("<div class='position-relative'></div>").select2({
            placeholder: 'Select Label',
            dropdownParent: $this.parent(),
            templateResult: renderLabels,
            templateSelection: renderLabels,
            escapeMarkup(es) { return es; },
          });
        });
      }
    }

    if (commentEditorEl && window.Quill && !commentEditor) {
      commentEditor = new Quill(commentEditorEl, {
        modules: { toolbar: '.comment-toolbar' },
        placeholder: 'Write a description or comment...',
        theme: 'snow',
      });
    }

    if (kanbanSidebar && window.bootstrap?.Offcanvas && !kanbanOffcanvas) {
      kanbanOffcanvas = window.bootstrap.Offcanvas.getOrCreateInstance
        ? window.bootstrap.Offcanvas.getOrCreateInstance(kanbanSidebar)
        : new window.bootstrap.Offcanvas(kanbanSidebar);
    }
  }

  function labelClass(task) {
    return task.label_class || `bg-label-${task.label_color || 'primary'}`;
  }

  function renderAvatar(names = []) {
    const list = Array.isArray(names) ? names : arrayOf(names);
    return list.slice(0, 4).map((name, index) => {
      const initials = clean(name).split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
      const tones = ['primary', 'success', 'warning', 'info', 'secondary'];
      return `<div class="avatar avatar-xs pull-up" data-bs-toggle="tooltip" title="${escapeHtml(name)}">
        <span class="avatar-initial rounded-circle bg-label-${tones[index % tones.length]}">${escapeHtml(initials)}</span>
      </div>`;
    }).join('');
  }

  function renderTaskDropdown() {
    return `<div class="dropdown kanban-tasks-item-dropdown">
      <i class="dropdown-toggle icon-base ti tabler-dots-vertical" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false"></i>
      <div class="dropdown-menu dropdown-menu-end">
        <a class="dropdown-item btn-edit-task" href="javascript:void(0)">Edit</a>
        <a class="dropdown-item delete-task" href="javascript:void(0)">Delete</a>
      </div>
    </div>`;
  }

  function renderBoardDropdown() {
    return `<div class="dropdown kanban-board-dropdown">
      <i class="dropdown-toggle icon-base ti tabler-dots-vertical cursor-pointer" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false"></i>
      <div class="dropdown-menu dropdown-menu-end">
        <a class="dropdown-item rename-board" href="javascript:void(0)">
          <i class="icon-base ti tabler-edit icon-xs me-1"></i> Rename
        </a>
        <a class="dropdown-item delete-board" href="javascript:void(0)">
          <i class="icon-base ti tabler-trash icon-xs me-1"></i> Archive
        </a>
      </div>
    </div>`;
  }

  function renderTaskHtml(task) {
    const assigned = Array.isArray(task.assigned_to) ? task.assigned_to : [];
    const description = clean(task.description || '').replace(/<[^>]*>/g, '');

    return `<div class="kanban-task-card" data-task-json="${escapeHtml(JSON.stringify(task))}">
      <div class="d-flex justify-content-between align-items-start mb-2">
        <div class="item-badges">
          <span class="badge ${escapeHtml(labelClass(task))}">${escapeHtml(task.label || 'General')}</span>
        </div>
        ${renderTaskDropdown()}
      </div>
      ${task.image ? `<img class="img-fluid rounded mb-2" src="${escapeHtml(task.image)}" alt="Task image">` : ''}
      <div class="kanban-task-title fw-medium mb-1">${escapeHtml(task.title || 'Untitled Task')}</div>
      ${description ? `<div class="kanban-task-description small text-body-secondary mb-2">${escapeHtml(description.slice(0, 120))}</div>` : ''}
      <div class="d-flex justify-content-between align-items-center flex-wrap mt-2">
        <div class="d-flex small text-body-secondary">
          <span class="d-flex align-items-center me-2"><i class="icon-base ti tabler-calendar me-1"></i>${escapeHtml(task.due_date_label || 'No due date')}</span>
          <span class="d-flex align-items-center ms-2"><i class="icon-base ti tabler-flag me-1"></i>${escapeHtml(task.priority || 'normal')}</span>
        </div>
        <div class="avatar-group d-flex align-items-center assigned-avatar">${renderAvatar(assigned)}</div>
      </div>
    </div>`;
  }

  function jKanbanBoards(boards) {
    return boards.map((board) => ({
      id: board.id,
      title: escapeHtml(board.title || 'Untitled Board'),
      class: board.class || `kanban-board-${board.color || 'primary'}`,
      item: (board.tasks || board.item || []).map((task) => {
        tasksById.set(task.id, task);
        return {
          id: task.id,
          title: renderTaskHtml(task),
        };
      }),
    }));
  }

  function decorateRenderedBoardHeaders() {
    document.querySelectorAll('.kanban-board').forEach((boardEl, index) => {
      const boardId = boardEl.getAttribute('data-id');
      const titleEl = boardEl.querySelector('.kanban-title-board');
      if (!titleEl || titleEl.dataset.decorated === '1') return;

      titleEl.dataset.decorated = '1';
      titleEl.setAttribute('contenteditable', 'true');
      titleEl.setAttribute('spellcheck', 'false');

      titleEl.addEventListener('blur', async () => {
        const title = clean(titleEl.textContent);
        if (!title) return loadKanban();

        try {
          await requestJson(route(endpoints.boardUpdate, boardId), { method: 'PATCH', body: { title, order: index + 1 } });
          clearAlert();
        } catch (err) {
          showAlert('danger', err.message || 'Could not rename board.');
          await loadKanban();
        }
      });

      titleEl.insertAdjacentHTML('afterend', renderBoardDropdown());
    });
  }

  function refreshTooltips() {
    if (!window.bootstrap?.Tooltip) return;
    document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => {
      window.bootstrap.Tooltip.getOrCreateInstance ? window.bootstrap.Tooltip.getOrCreateInstance(el) : new window.bootstrap.Tooltip(el);
    });
  }

  function renderFallback(boards) {
    if (!kanbanWrapper) return;
    kanbanWrapper.innerHTML = `<div class="d-flex gap-4 overflow-auto pb-4">
      ${boards.map((board) => `<div class="kanban-fallback-board p-3" data-board-id="${escapeHtml(board.id)}">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h6 class="mb-0">${escapeHtml(board.title)}</h6>
          <button type="button" class="btn btn-sm btn-icon btn-label-danger delete-board" data-board-id="${escapeHtml(board.id)}"><i class="icon-base ti tabler-trash"></i></button>
        </div>
        <div class="d-grid gap-2">
          ${(board.tasks || []).map((task) => `<div class="card shadow-none border kanban-item" data-eid="${escapeHtml(task.id)}">
            <div class="card-body p-3">${renderTaskHtml(task)}</div>
          </div>`).join('') || '<div class="text-body-secondary small">No tasks yet.</div>'}
        </div>
        <button type="button" class="btn btn-sm btn-primary mt-3 btn-add-task-fallback" data-board-id="${escapeHtml(board.id)}">+ Add Task</button>
      </div>`).join('')}
    </div>`;
  }

  async function loadKanban() {
    if (!kanbanWrapper) return;

    clearAlert();
    tasksById = new Map();

    try {
      const result = await requestJson(withCacheBust(endpoints.data), { method: 'GET', cache: 'no-store' });
      const boards = result.boards || result.data || [];
      boardsCache = boards;

      if (!window.jKanban) {
        showAlert('warning', 'Kanban plugin did not load. Showing a simple fallback board.');
        renderFallback(boards);
        return;
      }

      kanbanWrapper.innerHTML = '';
      kanban = new window.jKanban({
        element: '.kanban-wrapper',
        gutter: '12px',
        widthBoard: '280px',
        dragItems: true,
        dragBoards: true,
        boards: jKanbanBoards(boards),
        addItemButton: true,
        buttonContent: '+ Add Task',
        itemAddOptions: {
          enabled: true,
          content: '+ Add Task',
          class: 'kanban-title-button btn btn-default border-none',
          footer: false,
        },
        click: (el) => {
          if (el.closest('.kanban-tasks-item-dropdown')) return;
          const id = el.getAttribute('data-eid');
          openTaskEditor(id);
        },
        buttonClick: (el, boardId) => openNewTaskForm(boardId),
        dropEl: () => scheduleReorderSync(),
        dragendBoard: () => scheduleReorderSync(),
      });

      const kanbanContainer = document.querySelector('.kanban-container');
      if (kanbanContainer && kanbanAddNewBoard) kanbanContainer.append(kanbanAddNewBoard);

      decorateRenderedBoardHeaders();
      refreshTooltips();
    } catch (err) {
      console.error('[RawNode Kanban] load failed:', err.result || err);
      showAlert('danger', err.message || 'Could not load kanban board.');
    }
  }

  function toggleAddBoardForm(show = null) {
    kanbanAddNewInput.forEach((el) => {
      if (el instanceof HTMLInputElement) el.value = '';
      const shouldShow = show === null ? el.classList.contains('d-none') : show;
      el.classList.toggle('d-none', !shouldShow);
    });

    if (show !== false) setTimeout(() => kanbanAddBoardText?.focus?.(), 50);
  }

  async function createBoard(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    const title = clean(kanbanAddBoardText?.value || '');
    if (!title) return;

    try {
      await requestJson(endpoints.boardStore, { method: 'POST', body: { title } });
      toggleAddBoardForm(false);
      await loadKanban();
    } catch (err) {
      showAlert('danger', err.message || 'Could not add board.');
    }
  }

  function openNewTaskForm(boardId) {
    const boardEl = document.querySelector(`.kanban-board[data-id="${CSS.escape(boardId)}"]`);
    if (!boardEl) return;

    const existing = boardEl.querySelector('.new-item-form');
    if (existing) return existing.querySelector('textarea')?.focus?.();

    const addNewForm = document.createElement('form');
    addNewForm.className = 'new-item-form';
    addNewForm.setAttribute('data-no-sdspa', '');
    addNewForm.setAttribute('data-rn-ajax', '');
    addNewForm.innerHTML = `<div class="mb-4">
        <textarea class="form-control add-new-item" rows="2" placeholder="Add task" autofocus required></textarea>
      </div>
      <div class="mb-4">
        <button type="submit" class="btn btn-primary btn-sm me-3">Add</button>
        <button type="button" class="btn btn-label-secondary btn-sm cancel-add-item">Cancel</button>
      </div>`;

    const boardContent = boardEl.querySelector('.kanban-drag');
    boardContent?.appendChild(addNewForm);
    addNewForm.querySelector('textarea')?.focus?.();

    addNewForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = clean(addNewForm.querySelector('textarea')?.value || '');
      if (!title) return;

      try {
        await requestJson(endpoints.taskStore, { method: 'POST', body: { board_id: boardId, title } });
        addNewForm.remove();
        await loadKanban();
      } catch (err) {
        showAlert('danger', err.message || 'Could not add task.');
      }
    });

    addNewForm.querySelector('.cancel-add-item')?.addEventListener('click', () => addNewForm.remove());
  }

  async function openTaskEditor(id) {
    if (!id) return;

    clearAlert('kanban-form-alert');

    let task = tasksById.get(id);
    try {
      const result = await requestJson(route(endpoints.taskShow, id), { method: 'GET' });
      task = result.task || task;
    } catch {
      // cached task is enough for opening the editor
    }

    if (!task) return showAlert('danger', 'Task not found.');

    if (taskIdEl) taskIdEl.value = task.id || '';
    if (taskBoardIdEl) taskBoardIdEl.value = task.board_id || '';
    if (taskTitleEl) taskTitleEl.value = task.title || '';
    if (datePicker) datePicker.value = task.due_date || '';
    if (taskLabelEl) {
      taskLabelEl.value = task.label || 'General';
      if (window.$ && $.fn?.select2) $(taskLabelEl).val(task.label || 'General').trigger('change');
    }
    if (taskPriorityEl) taskPriorityEl.value = task.priority || 'normal';
    if (taskAssignedEl) taskAssignedEl.value = (task.assigned_to || []).join(', ');
    if (commentEditor) commentEditor.root.innerHTML = task.description || '';
    if (taskActivityEl) {
      taskActivityEl.innerHTML = `<div class="mb-3"><strong>Task:</strong> ${escapeHtml(task.title || '')}</div>
        <div class="mb-3"><strong>Label:</strong> ${escapeHtml(task.label || 'General')}</div>
        <div class="mb-3"><strong>Due:</strong> ${escapeHtml(task.due_date_label || 'No due date')}</div>
        <div class="text-body-secondary small">Created and updated timestamps are stored in RawMongo for audit/reporting.</div>`;
    }

    if (kanbanOffcanvas) kanbanOffcanvas.show();
    else {
      kanbanSidebar?.classList.add('show');
      if (kanbanSidebar) kanbanSidebar.style.visibility = 'visible';
    }
  }

  async function saveCurrentTask() {
    const id = clean(taskIdEl?.value || '');
    if (!id) return showAlert('danger', 'No task selected.', 'kanban-form-alert');

    const label = clean(taskLabelEl?.value || 'General') || 'General';
    const payload = {
      title: clean(taskTitleEl?.value || ''),
      board_id: clean(taskBoardIdEl?.value || ''),
      due_date: clean(datePicker?.value || ''),
      label,
      priority: clean(taskPriorityEl?.value || 'normal'),
      assigned_to: arrayOf(taskAssignedEl?.value || ''),
      description: commentEditor ? commentEditor.root.innerHTML : '',
    };

    if (!payload.title) return showAlert('danger', 'Task title is required.', 'kanban-form-alert');

    try {
      await requestJson(route(endpoints.taskUpdate, id), { method: 'PATCH', body: payload });
      if (kanbanOffcanvas) kanbanOffcanvas.hide();
      showAlert('success', 'Task updated successfully.');
      await loadKanban();
    } catch (err) {
      showAlert('danger', err.message || 'Could not update task.', 'kanban-form-alert');
    }
  }

  async function deleteCurrentTask() {
    const id = clean(taskIdEl?.value || '');
    if (!id) return;
    if (!confirm('Archive this task?')) return;

    try {
      await requestJson(route(endpoints.taskDelete, id), { method: 'DELETE' });
      if (kanbanOffcanvas) kanbanOffcanvas.hide();
      showAlert('success', 'Task archived successfully.');
      await loadKanban();
    } catch (err) {
      showAlert('danger', err.message || 'Could not archive task.', 'kanban-form-alert');
    }
  }

  async function deleteBoard(boardId) {
    if (!boardId || !confirm('Archive this board and its active tasks?')) return;

    try {
      await requestJson(route(endpoints.boardDelete, boardId), { method: 'DELETE' });
      showAlert('success', 'Board archived successfully.');
      await loadKanban();
    } catch (err) {
      showAlert('danger', err.message || 'Could not archive board.');
    }
  }

  async function renameBoard(boardId) {
    const board = boardsCache.find((item) => item.id === boardId);
    const title = prompt('Board title', board?.title || '');
    if (!title) return;

    try {
      await requestJson(route(endpoints.boardUpdate, boardId), { method: 'PATCH', body: { title } });
      await loadKanban();
    } catch (err) {
      showAlert('danger', err.message || 'Could not rename board.');
    }
  }

  function collectOrderPayload() {
    const boards = [];
    const tasks = [];

    document.querySelectorAll('.kanban-board').forEach((boardEl, boardIndex) => {
      const boardId = boardEl.getAttribute('data-id');
      if (!boardId) return;
      boards.push({ id: boardId, order: (boardIndex + 1) * 10 });

      boardEl.querySelectorAll('.kanban-item').forEach((taskEl, taskIndex) => {
        const taskId = taskEl.getAttribute('data-eid');
        if (!taskId) return;
        tasks.push({ id: taskId, board_id: boardId, position: (taskIndex + 1) * 10 });
      });
    });

    return { boards, tasks };
  }

  function scheduleReorderSync() {
    clearTimeout(reorderTimer);
    reorderTimer = setTimeout(async () => {
      try {
        await requestJson(endpoints.reorder, { method: 'POST', body: collectOrderPayload() });
      } catch (err) {
        showAlert('danger', err.message || 'Could not save kanban order.');
      }
    }, 350);
  }

  function bindEvents() {
    kanbanAddBoardBtn?.addEventListener('click', () => toggleAddBoardForm());
    kanbanAddNewBoard?.addEventListener('submit', createBoard);
    document.querySelector('.kanban-add-board-cancel-btn')?.addEventListener('click', () => toggleAddBoardForm(false));
    document.getElementById('btn-kanban-refresh')?.addEventListener('click', loadKanban);
    taskSaveBtn?.addEventListener('click', saveCurrentTask);
    taskDeleteBtn?.addEventListener('click', deleteCurrentTask);

    kanbanWrapper?.addEventListener('click', (event) => {
      const dropdown = event.target.closest('.kanban-tasks-item-dropdown, .kanban-board-dropdown');
      if (dropdown) event.stopPropagation();

      const addFallback = event.target.closest('.btn-add-task-fallback');
      if (addFallback) return openNewTaskForm(addFallback.dataset.boardId);

      const editTask = event.target.closest('.btn-edit-task');
      if (editTask) {
        event.preventDefault();
        const id = editTask.closest('.kanban-item')?.getAttribute('data-eid');
        return openTaskEditor(id);
      }

      const deleteTaskButton = event.target.closest('.delete-task');
      if (deleteTaskButton) {
        event.preventDefault();
        const id = deleteTaskButton.closest('.kanban-item')?.getAttribute('data-eid');
        if (!id || !confirm('Archive this task?')) return;
        requestJson(route(endpoints.taskDelete, id), { method: 'DELETE' })
          .then(() => loadKanban())
          .catch((err) => showAlert('danger', err.message || 'Could not archive task.'));
        return;
      }

      const deleteBoardButton = event.target.closest('.delete-board');
      if (deleteBoardButton) {
        event.preventDefault();
        const id = deleteBoardButton.dataset.boardId || deleteBoardButton.closest('.kanban-board')?.getAttribute('data-id');
        return deleteBoard(id);
      }

      const rename = event.target.closest('.rename-board');
      if (rename) {
        event.preventDefault();
        const id = rename.closest('.kanban-board')?.getAttribute('data-id');
        return renameBoard(id);
      }
    });
  }

  function boot() {
    if (booted) return;
    booted = true;

    try {
      initPlugins();
      bindEvents();
      loadKanban();
    } catch (err) {
      console.error('[RawNode Kanban] boot failed:', err);
      showAlert('danger', err.message || 'Could not initialize kanban.');
    }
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