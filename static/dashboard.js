const SVGNS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

function labelEl(x, y, text, anchor) {
  const t = svgEl('text', { class: 'axis-label', x, y, 'text-anchor': anchor || 'start' });
  t.textContent = text;
  return t;
}

function fmtM(n) { return (n / 1e6).toFixed(2) + 'M'; }
function fmtInt(n) { return Number(n).toLocaleString('en-US'); }

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const RISK_COLOR = {
  Low: 'var(--good)',
  Medium: 'var(--warning)',
  High: 'var(--serious)',
  Critical: 'var(--critical)',
};

function renderKpis(k) {
  const wrap = document.getElementById('kpi-row');
  const tiles = [];

  tiles.push(`
    <div class="kpi-tile">
      <p class="kpi-label">Workforce</p>
      <p class="kpi-value">${fmtInt(k.workforce.total)}</p>
      <p class="kpi-sub">${fmtInt(k.workforce.active)} Active &middot; ${fmtInt(k.workforce.contractor)} Contractor &middot; ${fmtInt(k.workforce.on_leave)} On Leave</p>
    </div>`);

  tiles.push(`
    <div class="kpi-tile ${k.projects.at_risk > 0 ? 'flag' : ''}">
      <p class="kpi-label">Project Portfolio</p>
      <p class="kpi-value">${fmtInt(k.projects.total)}</p>
      <p class="kpi-sub">${fmtInt(k.projects.in_progress)} In Progress</p>
      ${k.projects.at_risk > 0 ? `<span class="pill critical"><span class="dot"></span>${fmtInt(k.projects.at_risk)} At Risk</span>` : ''}
    </div>`);

  tiles.push(`
    <div class="kpi-tile">
      <p class="kpi-label">Budget Utilization</p>
      <p class="kpi-value">${k.budget.utilization}%</p>
      <p class="kpi-sub">SAR ${fmtM(k.budget.spent)} spent of SAR ${fmtM(k.budget.total)}</p>
    </div>`);

  tiles.push(`
    <div class="kpi-tile">
      <p class="kpi-label">Avg. Portfolio Progress</p>
      <p class="kpi-value">${k.avg_progress}%</p>
      <p class="kpi-sub">across ${fmtInt(k.projects.total)} active initiatives</p>
    </div>`);

  tiles.push(`
    <div class="kpi-tile ${k.tasks.blocked > 0 ? 'flag' : ''}">
      <p class="kpi-label">Open Tasks</p>
      <p class="kpi-value">${fmtInt(k.tasks.open)}</p>
      <p class="kpi-sub">${fmtInt(k.tasks.overdue)} overdue</p>
      ${k.tasks.blocked > 0 ? `<span class="pill critical"><span class="dot"></span>${fmtInt(k.tasks.blocked)} Blocked</span>` : ''}
    </div>`);

  wrap.innerHTML = tiles.join('');
}

function emptyNote(text) {
  return `<p class="empty-note">${escapeHtml(text)}</p>`;
}

function renderWeeklyHealth(weekly) {
  const svg = document.getElementById('health-chart');
  const wrap = svg.parentElement;
  const existingNote = wrap.querySelector('.empty-note');
  if (existingNote) existingNote.remove();
  svg.innerHTML = '';
  svg.style.display = '';

  if (!weekly.length) {
    svg.style.display = 'none';
    wrap.insertAdjacentHTML('beforeend', emptyNote('No weekly health reports for this selection.'));
    document.getElementById('health-latest').textContent = '';
    document.getElementById('health-sub').textContent = 'Share of active projects reporting Green / Amber / Red each week';
    return;
  }

  const x0 = 40, x1 = 980, yTop = 30, yBase = 230;
  const plotW = x1 - x0, plotH = yBase - yTop;
  const n = weekly.length;
  const gap = 6;
  const barw = (plotW - (n - 1) * gap) / n;

  [0, 25, 50, 75, 100].forEach(pct => {
    const y = yBase - (pct / 100) * plotH;
    svg.appendChild(svgEl('line', { class: 'grid-h', x1: x0, y1: y, x2: x1, y2: y, 'stroke-width': pct === 0 ? 1.5 : 1 }));
    svg.appendChild(labelEl(x0 - 6, y + 3, pct + '%', 'end'));
  });

  const seenMonths = new Set();
  weekly.forEach((w, i) => {
    const x = x0 + i * (barw + gap);
    const gh = (w.green_pct / 100) * plotH;
    const ah = (w.amber_pct / 100) * plotH;
    const rh = (w.red_pct / 100) * plotH;
    const gy = yBase - gh, ay = gy - ah, ry = ay - rh;

    const g = svgEl('g', { class: 'bar-group' });
    const title = document.createElementNS(SVGNS, 'title');
    title.textContent = `Week of ${w.week}: ${w.green_pct}% Green, ${w.amber_pct}% Amber, ${w.red_pct}% Red (${w.total} reports)`;
    g.appendChild(title);
    if (gh > 0.05) g.appendChild(svgEl('rect', { class: 'bar-seg', x, y: gy, width: barw, height: gh, fill: 'var(--health-good)' }));
    if (ah > 0.05) g.appendChild(svgEl('rect', { class: 'bar-seg', x, y: ay, width: barw, height: ah, fill: 'var(--health-warning)' }));
    if (rh > 0.05) g.appendChild(svgEl('rect', { class: 'bar-seg', x, y: ry, width: barw, height: rh, fill: 'var(--health-critical)' }));
    svg.appendChild(g);

    const month = w.week.slice(0, 7);
    if (!seenMonths.has(month)) {
      seenMonths.add(month);
      const cx = x + barw / 2;
      const monthName = new Date(w.week + 'T00:00:00').toLocaleString('en-US', { month: 'short' });
      svg.appendChild(labelEl(cx, 248, monthName, 'middle'));
    }
  });

  const last = weekly[weekly.length - 1];
  document.getElementById('health-latest').innerHTML =
    `Latest &middot; week of ${last.week}: <b>${last.green_pct}%</b> Green &middot; <b>${last.amber_pct}%</b> Amber &middot; <b>${last.red_pct}%</b> Red`;
  document.getElementById('health-sub').textContent =
    `Share of active projects reporting Green / Amber / Red each week · ${weekly[0].week} – ${last.week}`;
}

function renderBudgetBars(depts) {
  const wrap = document.getElementById('budget-bars');
  const note = document.getElementById('budget-note');
  if (!depts.length) {
    wrap.innerHTML = emptyNote('No projects (and therefore no budget) for this selection.');
    note.textContent = '';
    return;
  }
  const maxBudget = Math.max(...depts.map(d => d.budget));
  const trackMax = 300;

  wrap.innerHTML = depts.map(d => {
    const tw = maxBudget ? (d.budget / maxBudget) * trackMax : 0;
    const sw = maxBudget ? (d.spend / maxBudget) * trackMax : 0;
    const name = d.name === 'Other Departments' ? 'Other Departmentsʳ' : d.name;
    return `
    <div class="bullet-row">
      <span class="lbl">${escapeHtml(name)}</span>
      <div class="bullet-track-outer">
        <div class="bullet-track" style="width:${tw.toFixed(1)}px">
          <div class="bullet-spend" style="width:${sw.toFixed(1)}px"></div>
          <div class="bullet-budget" style="left:${tw.toFixed(1)}px"></div>
        </div>
      </div>
      <span class="bullet-val">${d.utilization}% &middot; ${fmtM(d.budget)}</span>
    </div>`;
  }).join('');

  const other = depts.find(d => d.name === 'Other Departments');
  note.textContent = (other && other.folded)
    ? `ʳ ${other.folded.join(', ')} combined (${other.count} projects, SAR ${fmtM(other.budget)} budget)`
    : '';
}

function renderStatusBars(containerId, items, highlightSet) {
  const wrap = document.getElementById(containerId);
  if (!items.length) { wrap.innerHTML = emptyNote('No data for this selection.'); return; }
  const max = Math.max(...items.map(i => i.count));

  wrap.innerHTML = items.map(it => {
    const w = max ? (it.count / max) * 260 : 0;
    const isHi = highlightSet.has(it.status);
    return `
    <div class="hbar-row">
      <span class="lbl">${isHi ? '<span class="status-dot critical"></span>' : ''}${escapeHtml(it.status)}</span>
      <div class="hbar-track"><div class="hbar-fill" style="width:${w.toFixed(1)}px;${isHi ? 'background:var(--critical)' : ''}"></div></div>
      <span class="hbar-val">${fmtInt(it.count)}</span>
    </div>`;
  }).join('');
}

function renderHeadcount(list) {
  const wrap = document.getElementById('headcount-bars');
  if (!list.length) { wrap.innerHTML = emptyNote('No employees for this selection.'); return; }
  const max = Math.max(...list.map(i => i.count));

  wrap.innerHTML = list.map(it => {
    const w = max ? (it.count / max) * 260 : 0;
    return `
    <div class="hbar-row">
      <span class="lbl">${escapeHtml(it.name)}</span>
      <div class="hbar-track"><div class="hbar-fill navy" style="width:${w.toFixed(1)}px"></div></div>
      <span class="hbar-val">${fmtInt(it.count)}</span>
    </div>`;
  }).join('');
}

function renderComposition(comp) {
  const total = comp.active + comp.contractor + comp.on_leave;
  const segs = [
    { label: 'Active', count: comp.active, color: 'var(--navy)' },
    { label: 'Contractor', count: comp.contractor, color: 'var(--blue)' },
    { label: 'On Leave', count: comp.on_leave, color: 'var(--muted)' },
  ];
  document.getElementById('comp-strip').innerHTML = segs.map(s => {
    const pct = total ? (s.count / total) * 100 : 0;
    return `<div class="comp-seg" style="width:${pct.toFixed(1)}%;background:${s.color}">${pct > 10 ? `<span>${s.label} &middot; ${fmtInt(s.count)}</span>` : ''}</div>`;
  }).join('');
  document.getElementById('comp-legend').innerHTML = segs.map(s =>
    `<span class="k"><span class="sw" style="background:${s.color}"></span>${s.label} &middot; ${fmtInt(s.count)}</span>`
  ).join('');
}

function renderAttentionTable(list) {
  const rows = document.getElementById('attention-rows');
  if (!list.length) {
    rows.innerHTML = `<tr><td colspan="7" class="empty-note">No "At Risk" projects for this selection.</td></tr>`;
    return;
  }
  rows.innerHTML = list.map(p => `
    <tr>
      <td><span class="proj-name">${escapeHtml(p.name)}</span><span class="proj-owner">Owner: ${escapeHtml(p.owner || '—')}</span></td>
      <td>${escapeHtml(p.department || '—')}</td>
      <td><span class="risk-chip"><span class="status-dot" style="background:${RISK_COLOR[p.risk] || 'var(--muted)'}"></span>${escapeHtml(p.risk || '—')}</span></td>
      <td><span class="progress-mini"><i style="width:${p.progress || 0}%"></i></span>${p.progress || 0}%</td>
      <td class="num">${fmtM(p.budget)}</td>
      <td class="num">${fmtM(p.spend)}</td>
      <td class="num">${p.utilization}%</td>
    </tr>`).join('');
}

function renderAll(data) {
  document.getElementById('generated-at').textContent = data.generated_at;
  renderKpis(data.kpis);
  renderWeeklyHealth(data.weekly_health);
  renderBudgetBars(data.budget_by_dept);
  renderStatusBars('project-status-bars', data.project_status, new Set(['At Risk']));
  renderStatusBars('task-status-bars', data.task_status, new Set(['Blocked']));
  renderHeadcount(data.headcount);
  renderComposition(data.composition);
  renderAttentionTable(data.attention_projects);

  const scope = data.selected_department ? `for ${data.selected_department}` : 'across the portfolio';
  document.getElementById('project-status-sub').textContent =
    `${fmtInt(data.kpis.projects.total)} project(s) ${scope}`;
  document.getElementById('task-status-sub').textContent =
    `${fmtInt(data.kpis.tasks.total)} task(s) tracked · ${fmtInt(data.kpis.tasks.overdue)} currently overdue`;
  document.getElementById('headcount-sub').textContent = data.selected_department
    ? `${fmtInt(data.kpis.workforce.total)} employee(s) in ${data.selected_department}`
    : `${fmtInt(data.kpis.workforce.total)} employees across ${fmtInt(data.headcount.length)} departments`;
  document.getElementById('composition-sub').textContent =
    `Employment status across ${fmtInt(data.kpis.workforce.total)} record(s)${data.selected_department ? ` in ${data.selected_department}` : ''}`;
  document.getElementById('attention-sub').textContent =
    `${data.attention_projects.length} project(s) currently flagged "At Risk"${data.selected_department ? ` in ${data.selected_department}` : ''}, ranked by spend committed`;
  document.getElementById('filter-hint').textContent = data.selected_department
    ? `Showing ${data.selected_department} only`
    : `Showing all ${fmtInt(data.counts.departments)} departments`;
  document.getElementById('footer-note').textContent =
    `Built from sample_data.xlsx (Departments, Employees, Projects, Tasks, Meetings, Weekly Updates, Activity Log) · ` +
    `${fmtInt(data.counts.departments)} departments, ${fmtInt(data.counts.employees)} employees, ${fmtInt(data.counts.projects)} projects, ` +
    `${fmtInt(data.counts.tasks)} tasks, ${fmtInt(data.counts.weekly_reports)} weekly health reports`;
}

function populateFilter(departmentsList) {
  const select = document.getElementById('department-filter');
  departmentsList.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  });
  select.addEventListener('change', async () => {
    select.disabled = true;
    try {
      const url = select.value
        ? `/api/data?department=${encodeURIComponent(select.value)}`
        : '/api/data';
      const res = await fetch(url);
      const data = await res.json();
      renderAll(data);
    } catch (err) {
      document.getElementById('filter-hint').textContent = 'Could not load that department — please try again.';
      console.error(err);
    } finally {
      select.disabled = false;
    }
  });
}

function main() {
  const data = JSON.parse(document.getElementById('dashboard-data').textContent);
  populateFilter(data.departments_list);
  renderAll(data);
}

document.addEventListener('DOMContentLoaded', main);
