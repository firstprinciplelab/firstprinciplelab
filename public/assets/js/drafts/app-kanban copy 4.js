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

  function taskHtml(task) {
    return `<div class="kanban-task-card" data-task-id="${esc(task.id)}">
      <div class="d-flex justify-content-between mb-1"><span class="badge bg-label-${esc(task.label_color || 'primary')}">${esc(task.label || task.status || 'Task')}</span><span class="badge bg-label-${task.priority === 'urgent' ? 'danger' : task.priority === 'high' ? 'warning' : 'secondary'}">${esc(task.priority)}</span></div>
      <div class="fw-medium mb-1">${esc(task.title)}</div>
      <div class="small text-muted">${task.due_date ? 'Due ' + esc(new Date(task.due_date).toLocaleString()) : 'No due date'}</div>
      <div class="small mt-2">${Number(task.comments || 0)} comments · ${Number(task.attachments || 0)} files · ${Number(task.checklist_done || 0)}/${Number(task.checklist_total || 0)} checklist</div>
    </div>`;
  }

  function renderFallback() {
    const root = document.getElementById('kanban-board-root');
    root.innerHTML = `<div class="row g-4">${boards.map((b) => `<div class="col-md-6 col-xl-3"><div class="card h-100"><div class="card-header"><h5>${esc(b.title)}</h5></div><div class="card-body">${(b.tasks || []).map(taskHtml).join('') || '<p class="text-muted">No tasks</p>'}</div></div></div>`).join('')}</div>`;
  }

  function renderKanban() {
    const root = document.getElementById('kanban-board-root');
    if (!window.jKanban) return renderFallback();
    root.innerHTML = '';
    kanban = new jKanban({
      element: '#kanban-board-root',
      gutter: '16px',
      widthBoard: '320px',
      dragItems: true,
      boards: boards.map((b) => ({ id: b.id, title: b.title, class: `kanban-board-${b.color || 'primary'}`, item: (b.tasks || []).map((t) => ({ id: t.id, title: taskHtml(t) })) })),
      click: (el) => openTask(el.dataset.eid || el.getAttribute('data-eid')),
      dropEl: persistReorder,
      dragendBoard: persistReorder,
    });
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
    const assigned = new Set(t.assigned_to || []);
    Array.from(document.getElementById('kanban-task-assignees').options).forEach((o) => { o.selected = assigned.has(o.value); });
    document.getElementById('btn-delete-task').classList.toggle('d-none', !t.id);
    renderDetails(t);
  }

  function renderDetails(t) {
    document.getElementById('kanban-comments').innerHTML = (t.comments_list || []).map((c) => `<div class="border rounded p-2 mb-2"><div>${esc(c.body)}</div><small class="text-muted">${esc(c.created_by || '')}</small></div>`).join('') || '<p class="text-muted">No comments yet.</p>';
    document.getElementById('kanban-attachments').innerHTML = (t.attachments_list || []).map((a) => `<div class="d-flex justify-content-between border rounded p-2 mb-2"><a href="${esc(a.url)}" target="_blank">${esc(a.name)}</a><button class="btn btn-sm btn-label-danger" data-delete-attachment="${esc(a.id)}">Delete</button></div>`).join('') || '<p class="text-muted">No files yet.</p>';
    document.getElementById('kanban-checklist').innerHTML = (t.checklist || []).map((i) => `<label class="form-check mb-2"><input class="form-check-input" type="checkbox" data-checklist-id="${esc(i.id)}" ${i.done ? 'checked' : ''}> <span class="form-check-label ${i.done ? 'text-decoration-line-through' : ''}">${esc(i.title)}</span></label>`).join('') || '<p class="text-muted">No checklist items.</p>';
    document.getElementById('kanban-activity').innerHTML = (t.activity || []).map((a) => `<div class="mb-2"><strong>${esc(a.actor_name || a.actor_id || 'System')}</strong> ${esc(a.message || a.action)}</div>`).join('') || '<p class="text-muted">No activity yet.</p>';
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
    document.getElementById('btn-add-board')?.addEventListener('click', async () => { const title = prompt('Board title'); if (!title) return; await request(page.dataset.boardStoreUrl, { method: 'POST', body: { title, visibility: 'staff' } }); await loadBoard(); });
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