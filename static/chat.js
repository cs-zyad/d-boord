(function () {
  const toggle = document.getElementById('chat-toggle');
  const panel = document.getElementById('chat-panel');
  const messagesEl = document.getElementById('chat-messages');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');

  const STORE_HISTORY = 'dashboardChat.history';
  const STORE_POS = 'dashboardChat.bubblePos';
  const DRAG_THRESHOLD = 6; // px of movement before a press counts as a drag, not a click
  const GAP = 12; // space kept between the bubble and the panel

  let history = []; // [{role: 'user'|'assistant', content: '...'}]
  let dragState = null; // {startX, startY, startLeft, startTop, moved}

  // ---------- persistence ----------
  function loadStoredHistory() {
    try {
      const raw = localStorage.getItem(STORE_HISTORY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      return [];
    }
  }

  function persistHistory() {
    try { localStorage.setItem(STORE_HISTORY, JSON.stringify(history)); }
    catch (err) { /* storage unavailable — chat still works, just won't survive a reload */ }
  }

  function loadStoredPos() {
    try {
      const raw = localStorage.getItem(STORE_POS);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function persistPos(left, top) {
    try { localStorage.setItem(STORE_POS, JSON.stringify({ left, top })); }
    catch (err) { /* ignore */ }
  }

  // ---------- messages ----------
  function renderEmptyState() {
    if (history.length === 0) {
      messagesEl.innerHTML = '<p class="chat-empty">Ask anything about the departments, projects, tasks, or budgets in this workbook.</p>';
    }
  }

  function addMessage(role, text) {
    const empty = messagesEl.querySelector('.chat-empty');
    if (empty) empty.remove();
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  // ---------- bubble dragging ----------
  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  function applyBubblePosition(left, top) {
    const rect = toggle.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width - 8;
    const maxTop = window.innerHeight - rect.height - 8;
    left = clamp(left, 8, Math.max(8, maxLeft));
    top = clamp(top, 8, Math.max(8, maxTop));
    toggle.style.left = `${left}px`;
    toggle.style.top = `${top}px`;
    toggle.style.right = 'auto';
    toggle.style.bottom = 'auto';
  }

  function restoreBubblePosition() {
    const pos = loadStoredPos();
    if (pos) applyBubblePosition(pos.left, pos.top);
  }

  toggle.addEventListener('pointerdown', (e) => {
    const rect = toggle.getBoundingClientRect();
    dragState = {
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      moved: false,
    };
    toggle.setPointerCapture(e.pointerId);
  });

  toggle.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    dragState.moved = true;
    toggle.classList.add('dragging');
    applyBubblePosition(dragState.startLeft + dx, dragState.startTop + dy);
    if (!panel.hidden) positionPanel();
  });

  toggle.addEventListener('pointerup', (e) => {
    if (!dragState) return;
    const wasDrag = dragState.moved;
    toggle.classList.remove('dragging');
    if (wasDrag) {
      const rect = toggle.getBoundingClientRect();
      persistPos(rect.left, rect.top);
    } else {
      if (panel.hidden) openPanel(); else closePanel();
    }
    dragState = null;
  });

  // ---------- panel open/close/position ----------
  function positionPanel() {
    const rect = toggle.getBoundingClientRect();
    const panelW = panel.offsetWidth || 360;
    const panelH = panel.offsetHeight || 500;
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;

    let top;
    if (spaceAbove > panelH + GAP || spaceAbove > spaceBelow) {
      top = rect.top - panelH - GAP; // open upward, anchored above the bubble
    } else {
      top = rect.bottom + GAP; // not enough room above — open downward instead
    }
    top = clamp(top, 8, Math.max(8, window.innerHeight - panelH - 8));

    let left = rect.left + rect.width / 2 - panelW / 2;
    left = clamp(left, 8, Math.max(8, window.innerWidth - panelW - 8));

    panel.style.top = `${top}px`;
    panel.style.left = `${left}px`;
  }

  function openPanel() {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    positionPanel();
    input.focus();
  }

  function closePanel() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('#chat-close')) {
      closePanel();
      return;
    }
    if (e.target.closest('#chat-toggle')) return; // handled by pointerup above
    if (!panel.hidden && !e.target.closest('#chat-panel')) closePanel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) closePanel();
  });
  window.addEventListener('resize', () => {
    const rect = toggle.getBoundingClientRect();
    applyBubblePosition(rect.left, rect.top);
    if (!panel.hidden) positionPanel();
  });

  // ---------- form ----------
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question) return;

    addMessage('user', question);
    input.value = '';
    input.disabled = true;
    const pending = addMessage('pending', 'Thinking…');

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: question, history }),
      });
      const data = await res.json();
      pending.remove();

      if (!res.ok) {
        addMessage('error', data.error || 'Something went wrong.');
      } else {
        addMessage('assistant', data.reply);
        history.push({ role: 'user', content: question });
        history.push({ role: 'assistant', content: data.reply });
        persistHistory();
      }
    } catch (err) {
      pending.remove();
      addMessage('error', 'Could not reach the assistant. Is the server running?');
      console.error(err);
    } finally {
      input.disabled = false;
      input.focus();
    }
  });

  // ---------- init ----------
  // The panel always starts closed on a fresh load — only the bubble (and,
  // wherever you last dragged it to) is visible until you click it.
  history = loadStoredHistory();
  renderEmptyState();
  history.forEach(turn => addMessage(turn.role === 'assistant' ? 'assistant' : 'user', turn.content));
  restoreBubblePosition();
})();
