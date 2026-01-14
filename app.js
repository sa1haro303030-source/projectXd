const STORAGE_KEY = 'recipes_v1';

function nowIso() {
  return new Date().toISOString();
}

function fmtDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function loadRecipes() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(x => x && typeof x.text === 'string');
  } catch {
    return [];
  }
}

function saveRecipes(recipes) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(recipes));
}

function createId() {
  // good enough for local storage
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function getTitle(text) {
  const firstLine = (text || '').split('\n').map(s => s.trim()).find(Boolean) || 'Без названия';
  return firstLine.length > 60 ? firstLine.slice(0, 60) + '…' : firstLine;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function setupInstallPrompt() {
  const btn = document.getElementById('installBtn');
  let deferred = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });

  btn.addEventListener('click', async () => {
    if (!deferred) return;
    btn.hidden = true;
    deferred.prompt();
    try {
      await deferred.userChoice;
    } finally {
      deferred = null;
    }
  });
}

function main() {
  const recipeText = document.getElementById('recipeText');
  const addBtn = document.getElementById('addBtn');
  const clearBtn = document.getElementById('clearBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const list = document.getElementById('list');
  const empty = document.getElementById('empty');
  const count = document.getElementById('count');
  const search = document.getElementById('search');
  const formError = document.getElementById('formError');

  let recipes = loadRecipes();
  let query = '';
  let editingId = null;

  function setEditing(id) {
    editingId = id;
    if (editingId) {
      addBtn.textContent = 'Сохранить изменения';
      cancelEditBtn.hidden = false;
    } else {
      addBtn.textContent = 'Сохранить';
      cancelEditBtn.hidden = true;
    }
  }

  function setError(msg) {
    if (!msg) {
      formError.hidden = true;
      formError.textContent = '';
      return;
    }
    formError.hidden = false;
    formError.textContent = msg;
  }

  function filteredRecipes() {
    const q = query.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(r => (r.text || '').toLowerCase().includes(q));
  }

  function render() {
    const items = filteredRecipes();

    count.textContent = `${recipes.length}`;
    empty.hidden = recipes.length !== 0;

    if (items.length === 0) {
      list.innerHTML = '';
      if (recipes.length !== 0) {
        empty.hidden = false;
        empty.textContent = 'Ничего не найдено по поиску.';
      } else {
        empty.textContent = 'Здесь пока нет рецептов.';
      }
      return;
    }

    list.innerHTML = items.map(r => {
      const title = escapeHtml(getTitle(r.text));
      const body = escapeHtml(r.text);
      const date = r.createdAt ? fmtDate(r.createdAt) : '';
      return `
        <li class="item" data-id="${escapeHtml(r.id)}">
          <div class="item__body">${body}</div>
          <div class="item__foot">
            <div>
              <div style="font-weight:700">${title}</div>
              <div class="small">${escapeHtml(date)}</div>
            </div>
            <div class="row" style="gap:8px">
              <button class="btn btn--ghost" type="button" data-action="edit">Редактировать</button>
              <button class="btn btn--danger" type="button" data-action="delete">Удалить</button>
            </div>
          </div>
        </li>
      `.trim();
    }).join('');
  }

  function persist() {
    saveRecipes(recipes);
    render();
  }

  addBtn.addEventListener('click', () => {
    setError('');
    const text = (recipeText.value || '').trim();
    if (!text) {
      setError('Введите текст рецепта.');
      recipeText.focus();
      return;
    }

    if (editingId) {
      const idx = recipes.findIndex(r => r.id === editingId);
      if (idx === -1) {
        setEditing(null);
      } else {
        const prev = recipes[idx];
        recipes[idx] = {
          ...prev,
          text,
          updatedAt: nowIso(),
        };
      }

      recipeText.value = '';
      setEditing(null);
      persist();
      return;
    }

    const recipe = {
      id: createId(),
      text,
      createdAt: nowIso(),
    };

    recipes = [recipe, ...recipes];
    recipeText.value = '';
    persist();
  });

  clearBtn.addEventListener('click', () => {
    setError('');
    recipeText.value = '';
    recipeText.focus();
  });

  cancelEditBtn.addEventListener('click', () => {
    setError('');
    recipeText.value = '';
    setEditing(null);
    recipeText.focus();
  });

  clearAllBtn.addEventListener('click', () => {
    setError('');
    if (recipes.length === 0) return;
    const ok = confirm('Удалить все рецепты?');
    if (!ok) return;
    setEditing(null);
    recipes = [];
    persist();
  });

  list.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const li = btn.closest('li[data-id]');
    if (!li) return;
    const id = li.getAttribute('data-id');

    if (action === 'delete') {
      if (editingId === id) {
        setEditing(null);
        recipeText.value = '';
      }
      recipes = recipes.filter(r => r.id !== id);
      persist();
      return;
    }

    if (action === 'edit') {
      const recipe = recipes.find(r => r.id === id);
      if (!recipe) return;
      setEditing(id);
      recipeText.value = recipe.text || '';
      recipeText.focus();
      return;
    }
  });

  search.addEventListener('input', () => {
    query = search.value || '';
    render();
  });

  // initial
  render();
}

registerServiceWorker();
setupInstallPrompt();
main();
