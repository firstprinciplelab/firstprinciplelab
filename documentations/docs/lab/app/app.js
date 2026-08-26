(function () {
  const form = document.getElementById('todo-form');
  const input = document.getElementById('todo-input');
  const list = document.getElementById('todo-list');
  const countEl = document.getElementById('todo-count');
  const filterBtns = document.querySelectorAll('.filter-btn');

  let todos = [];
  let currentFilter = 'all';

  // --- API helpers ---
  async function api(method, url, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    return res.json();
  }

  async function loadTodos() {
    todos = await api('GET', '/api/todos');
    render();
  }

  async function addTodo(title) {
    const todo = await api('POST', '/api/todos', { title });
    if (todo.error) return alert(todo.error);
    todos.push(todo);
    render();
  }

  async function toggleTodo(id, completed) {
    const updated = await api('PUT', '/api/todos/' + id, { completed });
    const idx = todos.findIndex(function (t) { return t.id === id; });
    if (idx !== -1) todos[idx] = updated;
    render();
  }

  async function deleteTodo(id) {
    await api('DELETE', '/api/todos/' + id);
    todos = todos.filter(function (t) { return t.id !== id; });
    render();
  }

  // --- Rendering ---
  function render() {
    var filtered = todos;
    if (currentFilter === 'active') {
      filtered = todos.filter(function (t) { return !t.completed; });
    } else if (currentFilter === 'completed') {
      filtered = todos.filter(function (t) { return t.completed; });
    }

    list.innerHTML = '';
    filtered.forEach(function (todo) {
      var li = document.createElement('li');
      li.className = 'todo-item' + (todo.completed ? ' completed' : '');

      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'todo-checkbox';
      checkbox.checked = todo.completed;
      checkbox.addEventListener('change', function () {
        toggleTodo(todo.id, !todo.completed);
      });

      var title = document.createElement('span');
      title.className = 'todo-title';
      title.textContent = todo.title;

      var deleteBtn = document.createElement('button');
      deleteBtn.className = 'todo-delete';
      deleteBtn.textContent = '\u00D7';
      deleteBtn.title = 'Delete';
      deleteBtn.addEventListener('click', function () {
        deleteTodo(todo.id);
      });

      li.appendChild(checkbox);
      li.appendChild(title);
      li.appendChild(deleteBtn);
      list.appendChild(li);
    });

    var activeCount = todos.filter(function (t) { return !t.completed; }).length;
    countEl.textContent = activeCount + ' item' + (activeCount !== 1 ? 's' : '') + ' remaining';
  }

  // --- Events ---
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var title = input.value.trim();
    if (!title) return;
    addTodo(title);
    input.value = '';
  });

  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      filterBtns.forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      render();
    });
  });

  // Load on startup
  loadTodos();
})();