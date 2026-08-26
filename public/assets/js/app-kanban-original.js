/**
 * Mama Africa Enterprise Kanban
 */
'use strict';

(function () {
  const page = document.getElementById('kanban-page');
  if (!page) return;

  const endpoint = (tpl, id, extra = {}) => {
    let out = String(tpl || '').replace(':id', encodeURIComponent(id || '')).replace(':itemId', encodeURIComponent(extra.itemId || ''));
    return out;
  };
  const qs = (obj) => Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const text = (sel) => document.querySelector(sel)?.value?.trim() || '';
  const val = text;
  const multi = (sel) => Array.from(document.querySelector(sel)?.selectedOptions || []).map((o) => o.value).filter(Boolean);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
  const show = (type, msg) => { const el = document.getElementById('kanban-alert'); if (el) el.innerHTML = `<div class="alert alert-${type}">${esc(msg)}</div>`; };

  let kanban = null;
  let boards = [];
  let users = [];
  let currentTask = null;

  async function request(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(options.headers || {}) },
      ...options,
      body: options.body && typeof options.body !== 'string' && !(options.body instanceof FormData) ? JSON.stringify(options.body) : options.body,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) throw Object.assign(new Error(result.message || `Request failed (${response.status})`), { response, result });
    return result;
  }

  function toTitle(value) {
    return String(value || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function toneForPriority(priority) {
    const value = String(priority || 'normal').toLowerCase();
    if (value === 'urgent') return 'danger';
    if (value === 'high') return 'warning';
    if (value === 'low') return 'info';
    return 'secondary';
  }

  function toneForStatus(status) {
    const value = String(status || 'todo').toLowerCase();
    if (value === 'done' || value === 'completed') return 'success';
    if (value === 'blocked') return 'danger';
    if (value === 'review') return 'warning';
    if (value === 'in_progress') return 'primary';
    return 'secondary';
  }

  function stripHtml(value) {
    const div = document.createElement('div');
    div.innerHTML = String(value || '');
    return div.textContent || div.innerText || '';
  }

  function dueMeta(task) {
    if (!task.due_date) return { label: 'No due date', tone: 'secondary', icon: 'tabler-calendar' };

    const due = new Date(task.due_date);
    if (Number.isNaN(due.getTime())) return { label: 'Invalid due date', tone: 'secondary', icon: 'tabler-calendar-question' };

    const now = new Date();
    const isDone = ['done', 'completed'].includes(String(task.status || '').toLowerCase());
    const overdue = due.getTime() < now.getTime() && !isDone;

    return {
      label: `Due ${due.toLocaleDateString([], { month: 'short', day: 'numeric' })}${due.getFullYear() !== now.getFullYear() ? ' ' + due.getFullYear() : ''}`,
      tone: overdue ? 'danger' : 'secondary',
      icon: overdue ? 'tabler-alert-circle' : 'tabler-calendar-event',
    };
  }

  function checklistPercent(task) {
    const total = Number(task.checklist_total || 0);
    const done = Number(task.checklist_done || 0);
    if (!total) return 0;
    return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  }

  function renderAssignees(task) {
    const names = Array.isArray(task.assignee_names)
      ? task.assignee_names
      : Array.isArray(task.assigned_users)
        ? task.assigned_users.map((u) => u.name || u.email || u.id)
        : [];

    if (!names.length) {
      return `<span class="badge bg-label-secondary"><i class="icon-base ti tabler-user-off icon-12px me-1"></i>Unassigned</span>`;
    }

    const visible = names.slice(0, 3).map((name, index) => {
      const initials = String(name || '?').trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
      const tones = ['primary', 'success', 'warning'];
      return `<span class="avatar avatar-xs pull-up" title="${esc(name)}"><span class="avatar-initial rounded-circle bg-label-${tones[index % tones.length]}">${esc(initials)}</span></span>`;
    }).join('');

    const extra = names.length > 3 ? `<span class="badge rounded-pill bg-label-secondary ms-1">+${names.length - 3}</span>` : '';
    return `<div class="d-flex align-items-center avatar-group">${visible}${extra}</div>`;
  }

  function taskHtml(task) {
    const statusTone = toneForStatus(task.status || task.label);
    const priorityTone = toneForPriority(task.priority);
    const due = dueMeta(task);
    const description = stripHtml(task.description || task.excerpt || '').trim();
    const comments = Number(task.comments || task.comment_count || 0);
    const attachments = Number(task.attachments || task.attachment_count || 0);
    const checklistDone = Number(task.checklist_done || 0);
    const checklistTotal = Number(task.checklist_total || 0);
    const progress = checklistPercent(task);

    return `<article class="mav-kanban-task" data-task-id="${esc(task.id)}">
      <div class="d-flex align-items-start justify-content-between gap-2 mb-3">
        <span class="badge bg-label-${statusTone}">${esc(task.label || toTitle(task.status || 'Task'))}</span>
        <span class="badge bg-label-${priorityTone}">${esc(toTitle(task.priority || 'normal'))}</span>
      </div>

      <div class="mav-kanban-task-title mb-2">${esc(task.title || 'Untitled task')}</div>
      ${description ? `<div class="mav-kanban-task-description small text-body-secondary mb-3">${esc(description)}</div>` : ''}

      <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
        <span class="badge bg-label-${due.tone}"><i class="icon-base ti ${due.icon} icon-12px me-1"></i>${esc(due.label)}</span>
        ${renderAssignees(task)}
      </div>

      ${checklistTotal ? `<div class="mb-3"><div class="d-flex justify-content-between small text-body-secondary mb-1"><span>Checklist</span><span>${checklistDone}/${checklistTotal}</span></div><div class="mav-kanban-progress"><span style="width:${progress}%"></span></div></div>` : ''}

      <div class="d-flex flex-wrap align-items-center gap-3 mav-kanban-meta">
        <span><i class="icon-base ti tabler-message-circle icon-14px me-1"></i>${comments}</span>
        <span><i class="icon-base ti tabler-paperclip icon-14px me-1"></i>${attachments}</span>
        <span><i class="icon-base ti tabler-list-check icon-14px me-1"></i>${checklistDone}/${checklistTotal}</span>
      </div>
    </article>`;
  }

  function renderFallback() {
    const root = document.getElementById('kanban-board-root');
    if (!root) return;

    root.innerHTML = `<div class="kanban-container mav-kanban-grid-fallback">
      ${boards.map((board) => `<section class="kanban-board kanban-fallback-board" data-id="${esc(board.id)}">
        <header class="kanban-board-header d-flex align-items-center justify-content-between gap-2">
          <div>
            <h6 class="kanban-title-board mb-0">${esc(board.title || 'Untitled Board')}</h6>
            <small class="text-body-secondary">${Number((board.tasks || []).length).toLocaleString()} tasks</small>
          </div>
          <button type="button" class="btn btn-sm btn-icon btn-label-danger delete-board" data-board-id="${esc(board.id)}"><i class="icon-base ti tabler-trash"></i></button>
        </header>
        <div class="kanban-drag">
          ${(board.tasks || []).map((task) => `<div class="kanban-item" data-eid="${esc(task.id)}">${taskHtml(task)}</div>`).join('') || '<div class="mav-kanban-empty">No tasks yet.</div>'}
          <button type="button" class="btn btn-sm btn-label-primary w-100 mt-2 btn-add-task-fallback" data-board-id="${esc(board.id)}">+ Add Task</button>
        </div>
      </section>`).join('')}
    </div>`;
  }

  function decorateKanbanDom() {
    const root = document.getElementById('kanban-board-root');
    if (!root) return;

    root.classList.add('mav-kanban-ready');

    document.querySelectorAll('#kanban-board-root .kanban-board').forEach((boardEl) => {
      const boardId = boardEl.getAttribute('data-id') || '';
      const titleEl = boardEl.querySelector('.kanban-title-board');
      const taskCount = boardEl.querySelectorAll('.kanban-item').length;

      if (titleEl && titleEl.dataset.mavStyled !== '1') {
        titleEl.dataset.mavStyled = '1';
        titleEl.innerHTML = `<span class="d-inline-flex align-items-center gap-2"><i class="icon-base ti tabler-layout-kanban icon-18px text-primary"></i><span>${esc(titleEl.textContent || 'Untitled Board')}</span></span>`;
      }

      const header = boardEl.querySelector('.kanban-board-header, header');
      if (header && !header.querySelector('.mav-kanban-board-count')) {
        header.insertAdjacentHTML('beforeend', `<span class="badge bg-label-secondary mav-kanban-board-count">${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}</span>`);
      }

      boardEl.querySelectorAll('.kanban-title-button').forEach((button) => {
        button.classList.add('btn-label-primary');
        button.classList.remove('btn-default');
      });

      if (boardId) boardEl.dataset.boardId = boardId;
    });
  }

  function renderKanban() {
    const root = document.getElementById('kanban-board-root');
    if (!root) return;
    if (!window.jKanban) return renderFallback();
    root.innerHTML = '';
    kanban = new jKanban({
      element: '#kanban-board-root',
      gutter: '16px',
      widthBoard: '100%',
      dragItems: true,
      boards: boards.map((b) => ({ id: b.id, title: b.title, class: `kanban-board-${b.color || 'primary'}`, item: (b.tasks || []).map((t) => ({ id: t.id, title: taskHtml(t) })) })),
      click: (el) => openTask(el.dataset.eid || el.getAttribute('data-eid')),
      dropEl: persistReorder,
      dragendBoard: persistReorder,
    });
    decorateKanbanDom();
  }

  async function loadUsers() {
    try {
      const result = await request(page.dataset.usersUrl || '/admin/kanban/users');
      users = result.users || [];
      const opts = users.map((u) => `<option value="${esc(u.id)}">${esc(u.name || u.email || u.id)}</option>`).join('');
      document.getElementById('kanban-task-assignees').innerHTML = opts;
      document.getElementById('kanban-filter-assignee').innerHTML = '<option value="">All assignees</option>' + opts;
    } catch (err) { console.warn('[kanban] user load failed', err); }
  }

  function filterPayload() { return { q: val('#kanban-filter-search'), assigned_to: val('#kanban-filter-assignee'), status: val('#kanban-filter-status'), priority: val('#kanban-filter-priority'), due: val('#kanban-filter-due') }; }

  async function loadBoard() {
    try {
      const url = (page.dataset.kanbanUrl || '/admin/kanban/data') + '?' + qs(filterPayload());
      const result = await request(url, { method: 'GET' });
      boards = result.boards || result.data || [];
      document.getElementById('kanban-task-board').innerHTML = boards.map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join('');
      renderKanban();
    } catch (err) { show('danger', err.message || 'Could not load board.'); }
  }

  async function openTask(id) {
    if (!id) return;
    try {
      const result = await request(endpoint(page.dataset.taskShowUrl, id), { method: 'GET' });
      currentTask = result.task;
      fillTask(currentTask);
      bootstrap?.Offcanvas?.getOrCreateInstance(document.getElementById('kanbanTaskCanvas')).show();
    } catch (err) { show('danger', err.message || 'Could not load task.'); }
  }

  function fillTask(t = {}) {
    document.getElementById('kanbanTaskTitle').textContent = t.id ? 'Edit Task' : 'Add Task';
    document.getElementById('kanban-task-id').value = t.id || '';
    document.getElementById('kanban-task-title').value = t.title || '';
    document.getElementById('kanban-task-description').value = t.description || '';
    document.getElementById('kanban-task-board').value = t.board_id || boards[0]?.id || '';
    document.getElementById('kanban-task-status').value = t.status || 'todo';
    document.getElementById('kanban-task-priority').value = t.priority || 'normal';
    document.getElementById('kanban-task-due').value = t.due_date ? String(t.due_date).slice(0, 16) : '';
    setSelectValues(document.getElementById('kanban-task-assignees'), t.assigned_to || []);
    document.getElementById('btn-delete-task').classList.toggle('d-none', !t.id);
    renderDetails(t);
  }

  function renderDetails(t) {
    document.getElementById('kanban-comments').innerHTML = (t.comments_list || []).map((c) => `<div class="border rounded p-2 mb-2"><div>${esc(c.body)}</div><small class="text-muted">${esc(c.created_by || '')}</small></div>`).join('') || '<p class="text-muted">No comments yet.</p>';
    document.getElementById('kanban-attachments').innerHTML = (t.attachments_list || []).map((a) => `<div class="d-flex justify-content-between border rounded p-2 mb-2"><a href="${esc(a.url)}" target="_blank">${esc(a.name)}</a><button class="btn btn-sm btn-label-danger" data-delete-attachment="${esc(a.id)}">Delete</button></div>`).join('') || '<p class="text-muted">No files yet.</p>';
    document.getElementById('kanban-checklist').innerHTML = (t.checklist || []).map((i) => `<label class="form-check mb-2"><input class="form-check-input" type="checkbox" data-checklist-id="${esc(i.id)}" ${i.done ? 'checked' : ''}> <span class="form-check-label ${i.done ? 'text-decoration-line-through' : ''}">${esc(i.title)}</span></label>`).join('') || '<p class="text-muted">No checklist items.</p>';
    document.getElementById('kanban-activity').innerHTML = (t.activity || []).map((a) => `<div class="mb-2"><strong>${esc(a.actor_name || a.actor_id || 'System')}</strong> ${esc(a.message || a.action)}</div>`).join('') || '<p class="text-muted">No activity yet.</p>';
  }

  function setSelectValues(select, values = []) {
    if (!select) return;
    const selected = new Set(Array.isArray(values) ? values : []);
    Array.from(select.options || []).forEach((option) => {
      option.selected = selected.has(option.value);
    });
  }

  function boardModalInstance() {
    const modalEl = document.getElementById('kanbanBoardModal');
    if (!modalEl || !window.bootstrap?.Modal) return null;
    return window.bootstrap.Modal.getOrCreateInstance
      ? window.bootstrap.Modal.getOrCreateInstance(modalEl)
      : new window.bootstrap.Modal(modalEl);
  }

  function boardFormAlert(type, message) {
    const el = document.getElementById('kanban-board-form-alert');
    if (!el) return;
    el.innerHTML = message ? `<div class="alert alert-${type} mb-0">${esc(message)}</div>` : '';
  }

  function openBoardModal() {
    boardFormAlert('', '');
    const title = document.getElementById('kanban-board-title');
    const description = document.getElementById('kanban-board-description');
    const visibility = document.getElementById('kanban-board-visibility');
    const color = document.getElementById('kanban-board-color');

    if (title) title.value = '';
    if (description) description.value = '';
    if (visibility) visibility.value = 'staff';
    if (color) color.value = 'primary';

    const instance = boardModalInstance();
    if (instance) instance.show();
    else document.getElementById('kanbanBoardModal')?.classList.add('show');

    setTimeout(() => title?.focus?.(), 100);
  }

  function hideBoardModal() {
    const instance = boardModalInstance();
    if (instance) instance.hide();
    else document.getElementById('kanbanBoardModal')?.classList.remove('show');
  }

  async function saveBoard(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();

    const title = val('#kanban-board-title');
    const description = val('#kanban-board-description');
    const visibility = val('#kanban-board-visibility') || 'staff';
    const color = val('#kanban-board-color') || 'primary';

    if (!title) {
      boardFormAlert('danger', 'Board title is required.');
      return;
    }

    const button = document.getElementById('btn-save-board');
    const original = button?.innerHTML;

    try {
      if (button) {
        button.disabled = true;
        button.innerHTML = 'Saving...';
      }

      const result = await request(page.dataset.boardStoreUrl, {
        method: 'POST',
        body: { title, description, visibility, color },
      });

      hideBoardModal();
      show('success', result.message || 'Board created.');
      await loadBoard();
    } catch (err) {
      boardFormAlert('danger', err.message || 'Could not add board.');
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = original || 'Save Board';
      }
    }
  }

  function taskPayload() { return { title: val('#kanban-task-title'), description: val('#kanban-task-description'), board_id: val('#kanban-task-board'), status: val('#kanban-task-status'), priority: val('#kanban-task-priority'), due_date: val('#kanban-task-due'), assigned_to: multi('#kanban-task-assignees') }; }

  async function saveTask() {
    try {
      const id = val('#kanban-task-id');
      const result = await request(id ? endpoint(page.dataset.taskUpdateUrl, id) : page.dataset.taskStoreUrl, { method: id ? 'PATCH' : 'POST', body: taskPayload() });
      currentTask = result.task;
      show('success', result.message || 'Task saved.');
      await loadBoard();
      if (currentTask?.id) await openTask(currentTask.id);
    } catch (err) { show('danger', err.message || 'Could not save task.'); }
  }

  async function deleteTask() {
    const id = val('#kanban-task-id'); if (!id || !confirm('Archive this task?')) return;
    try { await request(endpoint(page.dataset.taskDeleteUrl, id), { method: 'DELETE' }); bootstrap?.Offcanvas?.getOrCreateInstance(document.getElementById('kanbanTaskCanvas')).hide(); await loadBoard(); } catch (err) { show('danger', err.message || 'Could not archive task.'); }
  }

  async function addComment() { const id = val('#kanban-task-id'); const body = val('#kanban-comment-body'); if (!id || !body) return; await request(endpoint(page.dataset.commentUrl, id), { method: 'POST', body: { body } }); document.getElementById('kanban-comment-body').value = ''; await openTask(id); await loadBoard(); }
  async function addChecklist() { const id = val('#kanban-task-id'); const title = val('#kanban-checklist-title'); if (!id || !title) return; await request(endpoint(page.dataset.checklistUrl, id), { method: 'POST', body: { title } }); document.getElementById('kanban-checklist-title').value = ''; await openTask(id); }
  async function uploadAttachment() { const id = val('#kanban-task-id'); const input = document.getElementById('kanban-attachment-file'); if (!id || !input.files.length) return; const fd = new FormData(); Array.from(input.files).forEach((f) => fd.append('file', f)); const response = await fetch(endpoint(page.dataset.attachmentUrl, id), { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: fd }); const result = await response.json().catch(() => ({})); if (!response.ok || result.ok === false) throw new Error(result.message || 'Upload failed.'); input.value = ''; await openTask(id); await loadBoard(); }
  async function persistReorder() { if (!kanban) return; const tasks = []; document.querySelectorAll('.kanban-board').forEach((boardEl) => { const boardId = boardEl.dataset.id || boardEl.getAttribute('data-id'); boardEl.querySelectorAll('.kanban-item').forEach((item, index) => tasks.push({ id: item.dataset.eid || item.getAttribute('data-eid'), board_id: boardId, position: index + 1 })); }); try { await request(page.dataset.reorderUrl, { method: 'POST', body: { tasks } }); } catch (err) { console.warn('[kanban] reorder failed', err); } }

  function bind() {
    document.getElementById('btn-kanban-filter')?.addEventListener('click', loadBoard);
    document.getElementById('btn-add-task')?.addEventListener('click', () => { currentTask = null; fillTask({ board_id: boards[0]?.id || '' }); bootstrap?.Offcanvas?.getOrCreateInstance(document.getElementById('kanbanTaskCanvas')).show(); });
    document.getElementById('btn-add-board')?.addEventListener('click', (event) => { event.preventDefault(); openBoardModal(); });
    document.getElementById('btn-save-board')?.addEventListener('click', saveBoard);
    document.getElementById('kanban-board-form')?.addEventListener('submit', saveBoard);
    document.getElementById('btn-save-task')?.addEventListener('click', saveTask);
    document.getElementById('btn-delete-task')?.addEventListener('click', deleteTask);
    document.getElementById('btn-add-comment')?.addEventListener('click', () => addComment().catch((e) => show('danger', e.message)));
    document.getElementById('btn-add-checklist')?.addEventListener('click', () => addChecklist().catch((e) => show('danger', e.message)));
    document.getElementById('btn-upload-attachment')?.addEventListener('click', () => uploadAttachment().catch((e) => show('danger', e.message)));
    document.addEventListener('click', async (e) => { const del = e.target.closest('[data-delete-attachment]'); if (del && confirm('Delete this file?')) { await request(endpoint(page.dataset.attachmentDeleteUrl, del.dataset.deleteAttachment), { method: 'DELETE' }); await openTask(val('#kanban-task-id')); } });
    document.addEventListener('change', async (e) => { const item = e.target.closest('[data-checklist-id]'); if (item) { await request(endpoint(page.dataset.checklistToggleUrl, val('#kanban-task-id'), { itemId: item.dataset.checklistId }), { method: 'PATCH' }); await openTask(val('#kanban-task-id')); await loadBoard(); } });
    window.addEventListener('kanban:changed', loadBoard);
  }

  async function boot() { if (page.dataset.booted === '1') return; page.dataset.booted = '1'; bind(); await loadUsers(); await loadBoard(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else queueMicrotask(boot);
  document.addEventListener('raw:page', boot);
  document.addEventListener('raw:updated', boot);
})();