import { formatDubaiDateTime as when, filterAndSortLeads, isOverdue } from './crm-utils.js';

const path = '/api/admin/leads?crm=workflow';
const stages = [
  'new',
  'contacted',
  'qualified',
  'meeting_scheduled',
  'site_visit_scheduled',
  'negotiation',
  'booked',
  'converted',
  'lost',
];
const label = (s) =>
  s === 'converted' ? 'Closed won' : s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
export const local = (value) => new Date(+new Date(value) + 14400000).toISOString().slice(0, 16);
const day = (value) => local(value).slice(0, 10);
const add = (date, n) => day(Date.parse(date) + 86400000 * n);
export function days(view, date) {
  if (view === 'day') return [date];
  const start =
    view === 'month'
      ? date.slice(0, 8) + '01'
      : view === 'week'
        ? add(date, -((new Date(date).getUTCDay() + 6) % 7))
        : date;
  const count =
    view === 'month' ? new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate() : 7;
  return Array.from({ length: count }, (_, i) => add(start, i));
}
export function phone(value) {
  const n = String(value || '')
    .replace(/[\s().-]/g, '')
    .replace(/^00/, '+')
    .replace(/^0([2-79]\d{7,8})$/, '971$1')
    .replace(/^\+/, '');
  return /^[1-9]\d{7,14}$/.test(n) ? n : '';
}
async function request(body, suffix = '') {
  const r = await fetch(
    path + suffix,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'Unable to load workflow.');
  return data;
}
let generation = 0,
  view = 'month',
  date = day(Date.now()),
  bucket = 'Open';
const filters = {};
export async function showSales(route, e) {
  const token = ++generation;
  const root = document.querySelector('#sales'),
    modal = document.querySelector('#sales-detail');
  modal.close();
  if (!['pipeline', 'calendar', 'tasks'].includes(route)) return;
  root.textContent = 'Loading sales workflow…';
  let data;
  try {
    data = await request();
  } catch (err) {
    if (token === generation) root.textContent = err.message;
    return;
  }
  if (token !== generation) return;
  const { leads, users, edit, assign, create, modify } = data;
  const clients = new Map(leads.map((l) => [l.id, l]));
  const agent = (id) => users.find((u) => u.id === id)?.display_name;
  const options = (list, value) =>
    list
      .map((x) => `<option value="${e(x)}" ${x === value ? 'selected' : ''}>${e(label(x))}</option>`)
      .join('');
  const people = (value) =>
    users
      .map((u) => `<option value="${u.id}" ${value === u.id ? 'selected' : ''}>${e(u.display_name)}</option>`)
      .join('');
  const today = day(Date.now());
  const items = data.tasks.filter((t) => clients.has(t.lead_id));
  for (const l of leads)
    for (const [type, due] of Object.entries({
      follow_up: l.next_follow_up_at,
      meeting: l.meeting_at,
      site_visit: l.site_visit_at,
    })) {
      if (due)
        items.push({
          lead_id: l.id,
          task_type: type,
          title: label(type),
          due_at: due,
          assignee_id: l.owner_id,
          legacy: true,
          priority: l.follow_priority || 'normal',
        });
    }
  items.sort((a, b) => Date.parse(a.due_at || '9999') - Date.parse(b.due_at || '9999'));
  const heading = { pipeline: 'Sales Pipeline', calendar: 'Calendar', tasks: 'Tasks & Follow-ups' }[route];
  root.innerHTML = `<small>FINDING STORIES · DUBAI TIME</small><h2>${heading}</h2>
 ${data.limited ? 'Showing up to 500 newest leads and their activities within the first 1,000 tasks.' : ''}
 <div class="sales-tools" id="sales-tools"></div><div id="sales-results"></div>`;
  const tools = root.querySelector('#sales-tools'),
    results = root.querySelector('#sales-results');
  const button = create && leads.length ? '<button id="sales-new">+ New activity</button>' : '';
  function open(html) {
    modal.innerHTML = `<button class="secondary" id="dismiss">Close</button><p role="alert" class="error"></p>${html}`;
    modal.querySelector('#dismiss').onclick = () => modal.close();
    if (!modal.open) modal.showModal();
  }
  async function save(body) {
    try {
      await request(body);
      if (token === generation) await showSales(route, e);
    } catch (err) {
      if (modal.open) modal.querySelector('[role=alert]').textContent = err.message;
      else {
        window.alert(err.message);
        board();
      }
    }
  }
  function move(l, status) {
    if (!edit || l.status === status) return;
    const reason = status === 'lost' ? window.prompt('Reason for losing this lead')?.trim() : '';
    if (status === 'lost' && !reason) return board();
    return save({ lead: l.id, action: 'move', status, from: l.status, reason });
  }
  function board() {
    const rows = filterAndSortLeads(leads, filters);
    results.innerHTML = `<small>${rows.length} matching leads · Scroll across stages or use the stage selector</small>
  <div class="sales-board">${[...new Set([...stages, ...rows.map((l) => l.status)])]
    .map((s) => {
      const group = rows.filter((l) => l.status === s);
      return `<div class="sales-lane" data-lane="${e(s)}"><h3>${e(label(s))} · ${group.length}</h3>${
        group
          .map(
            (l) => `
   <article class="sales-card" draggable="${edit}" data-client="${l.id}">
   <small>${e(l.temperature)} · AI ${e(l.lead_score)}/100</small>
   <button class="sales-link" data-detail="${l.id}">${e(l.name)}</button>
   ${e(l.budget || 'Budget pending')}<br>${e(l.property_type || l.preferred_areas || 'Preference pending')}
   <small>${e(agent(l.owner_id) || l.assigned_to || 'Unassigned')}</small>
   <small class="${isOverdue(l.next_follow_up_at) ? 'late' : ''}">${isOverdue(l.next_follow_up_at) ? 'Overdue · ' : ''}${when(l.next_follow_up_at)}</small>
   ${edit ? `<select aria-label="Stage for ${e(l.name)}">${options(stages.includes(s) ? stages : [s, ...stages], s)}</select>` : ''}</article>`,
          )
          .join('') || '<small>No leads</small>'
      }</div>`;
    })
    .join('')}</div>`;
    for (const card of results.querySelectorAll('[data-client]')) {
      card.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', card.dataset.client);
      if (edit)
        card.querySelector('select').onchange = (ev) =>
          move(clients.get(card.dataset.client), ev.target.value);
    }
    for (const lane of results.querySelectorAll('[data-lane]'))
      if (edit && stages.includes(lane.dataset.lane)) {
        lane.ondragover = (ev) => ev.preventDefault();
        lane.ondrop = (ev) => {
          ev.preventDefault();
          const l = clients.get(ev.dataTransfer.getData('text/plain'));
          if (l) move(l, lane.dataset.lane);
        };
      }
  }
  const itemLink = (
    t,
  ) => `<button class="sales-link" data-item="${items.indexOf(t)}">${e(t.title)} · ${e(clients.get(t.lead_id).name)}</button>
 <small class="${!t.completed_at && isOverdue(t.due_at) ? 'late' : ''}">${when(t.due_at)} · ${e(agent(t.assignee_id) || 'Unassigned')} · ${e(t.priority)}</small>`;
  function tasks() {
    const group = items.filter((t) => {
      if (t.completed_at) return bucket === 'Completed';
      const d = t.due_at && day(t.due_at);
      return {
        Open: true,
        Today: d === today,
        Tomorrow: d === add(today, 1),
        Upcoming: d > add(today, 1),
        Overdue: isOverdue(t.due_at),
        'High priority': ['high', 'urgent'].includes(t.priority),
      }[bucket];
    });
    results.innerHTML =
      group.map((t) => `<div class="sales-card">${itemLink(t)}</div>`).join('') ||
      '<p>No matching tasks.</p>';
  }
  function calendar() {
    const active = items.filter((t) => !t.completed_at && t.due_at);
    if (view === 'agenda') {
      results.innerHTML = active.map(itemLink).join('') || 'No scheduled activities.';
      return;
    }
    const range = days(view, date);
    results.innerHTML = `<div class="${view === 'day' ? '' : 'sales-grid'}">${view === 'month' ? '<div class="sales-day"></div>'.repeat((new Date(range[0]).getUTCDay() + 6) % 7) : ''}${range
      .map(
        (d) =>
          `<div class="sales-day ${d === today ? 'today' : ''}"><b>${new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</b>${active
            .filter((t) => day(t.due_at) === d)
            .map(itemLink)
            .join('')}</div>`,
      )
      .join('')}</div>`;
  }
  function activity(t = {}, lead = t.lead_id || leads[0].id) {
    const l = clients.get(lead);
    const can = t.legacy ? edit : t.id ? modify : create;
    open(`<h3>${e(t.title || 'New activity')}</h3>
   <form><label>Client<select name="lead" ${t.lead_id ? 'disabled' : ''}>${leads.map((x) => `<option value="${x.id}" ${x.id === lead ? 'selected' : ''}>${e(x.name)} · ${e(x.phone)}</option>`).join('')}</select></label>
   <label>Dubai time<input name="due" type="datetime-local" required value="${local(t.due_at || Date.now() + 3600000)}"></label>
   ${
     t.legacy
       ? `<p>Lead schedule · ${e(agent(l.owner_id) || l.assigned_to || 'Unassigned')}</p>`
       : `
   <label>Title<input name="title" required maxlength="200" value="${e(t.title)}"></label>
   <label>Activity<select name="type">${options(['follow_up', 'meeting', 'site_visit', 'reminder'], t.task_type)}</select></label>
   <label>Assigned agent<select name="assignee" required>${people(t.assignee_id || l.owner_id)}</select></label>
   <label>Priority<select name="priority">${options(['low', 'normal', 'high', 'urgent'], t.priority || l.follow_priority || 'normal')}</select></label>
   <label>Project or developer<input name="project" maxlength="200" value="${e(t.project)}"></label>
   <label>Location<input name="location" maxlength="200" value="${e(t.location)}"></label>
   <label>Notes<textarea name="notes" maxlength="2000">${e(t.notes)}</textarea></label>
   ${t.id ? `<label>State<select name="state">${options(['open', 'completed', 'cancelled'], t.completed_at ? 'completed' : 'open')}</select></label>` : ''}`
   }
   ${can ? '<button>Save activity</button>' : ''}</form>
   ${t.legacy && edit ? '<button id="clear">Cancel schedule</button>' : ''}`);
    const form = modal.querySelector('form');
    const schedule = (due) => save({ action: 'schedule', type: t.task_type, lead, due });
    if (t.legacy && edit) modal.querySelector('#clear').onclick = () => schedule(null);
    if (t.legacy && edit && modify && t.task_type === 'follow_up') {
      const finish = document.createElement('button');
      finish.textContent = 'Complete follow-up';
      finish.onclick = () => save({ action: 'finish', lead, due: t.due_at });
      modal.append(finish);
    }
    if (!can) for (const input of form.elements) input.disabled = true;
    form.elements.lead.onchange = (ev) => {
      const client = clients.get(ev.target.value);
      form.elements.assignee.value = client.owner_id || users[0]?.id;
      form.elements.priority.value = client.follow_priority || 'normal';
    };
    form.onsubmit = (ev) => {
      ev.preventDefault();
      if (!can) return;
      const values = Object.fromEntries(new FormData(form)),
        due = values.due + ':00+04:00';
      if (t.legacy) return schedule(due);
      save({ action: 'task', id: t.id, state: 'open', lead, ...values, due });
    };
  }
  async function detail(lead) {
    const l = clients.get(lead),
      number = phone(l.phone);
    open(`<h2>${e(l.name)}</h2><p>${e(l.phone)} · ${e(l.property_type)}</p>
  ${number ? `<a href="tel:+${number}">Call</a><a id="wa" href="https://wa.me/${number}" target="_blank" rel="noopener noreferrer">Open WhatsApp</a>` : ''}
  ${assign ? `<form id="owner"><label>Lead owner<select required name="assignee">${people(l.owner_id)}</select></label><button>Assign lead</button></form>` : ''}
  ${create ? '<button id="add">New activity</button>' : ''}
  ${
    edit
      ? `<form id="log"><label>Record<select name="type">${options(['note', 'call'])}</select></label><textarea aria-label="Activity notes" name="text" required maxlength="2000"></textarea><button>Log activity</button></form>
  <form id="follow"><label>Next follow-up · Dubai<input type="datetime-local" required name="due" value="${l.next_follow_up_at ? local(l.next_follow_up_at) : ''}"></label><button>Schedule follow-up</button></form>`
      : ''
  }
  <h3>Activity timeline</h3><div id="history">Loading…</div>`);
    if (create) modal.querySelector('#add').onclick = () => activity({}, lead);
    if (edit && number)
      modal.querySelector('#wa').onclick = () =>
        request({
          action: 'log',
          lead,
          type: 'whatsapp_link_opened',
          text: 'WhatsApp link clicked · delivery unknown',
        }).catch(() => {
          modal.querySelector('[role=alert]').textContent = 'Link activity could not be recorded.';
        });
    for (const form of modal.querySelectorAll('form'))
      form.onsubmit = (ev) => {
        ev.preventDefault();
        const values = Object.fromEntries(new FormData(form));
        if (form.id === 'follow')
          return save({ lead, action: 'schedule', type: 'follow_up', due: values.due + ':00+04:00' });
        save({ lead, action: form.id === 'owner' ? 'assign' : 'log', ...values });
      };
    const history = modal.querySelector('#history');
    try {
      const data = await request(null, '&lead=' + lead);
      history.innerHTML =
        data.history
          .map(
            (h) =>
              `<div class="sales-card"><small>${when(h.occurred_at)} · ${e(h.display_name || 'System / unattributed')}</small><b>${e(label(h.activity_type))}</b> · ${e(h.subject)} ${e(h.state)} ${h.due ? when(h.due) : ''}</div>`,
          )
          .join('') || 'No recorded activity.';
    } catch (err) {
      history.textContent = err.message;
    }
  }
  results.onclick = (ev) => {
    const b = ev.target.closest('button');
    if (b?.dataset.detail) detail(b.dataset.detail);
    if (b?.dataset.item) activity(items[b.dataset.item]);
  };
  if (route === 'pipeline') {
    tools.innerHTML = `<input name="query" type="search" aria-label="Search leads" placeholder="Name or phone" value="${e(filters.query)}">
  <select name="temperature" aria-label="Temperature"><option value="">All temperatures</option>${options(['Hot', 'Warm', 'Cold'], filters.temperature)}</select>
  <select name="agent" aria-label="Agent"><option value="">All agents</option>${options([...new Set(leads.map((l) => l.assigned_to).filter(Boolean))], filters.agent)}</select>
  <select name="sort" aria-label="Sort">${options(['newest', 'score', 'follow_up'], filters.sort)}</select>${button}`;
    tools.oninput = (ev) => {
      filters[ev.target.name] = ev.target.value;
      board();
    };
    board();
  } else if (route === 'tasks') {
    tools.innerHTML = `<select aria-label="Task group">${options(['Open', 'Today', 'Tomorrow', 'Upcoming', 'Overdue', 'Completed', 'High priority'], bucket)}</select>${button}`;
    tools.onchange = (ev) => {
      bucket = ev.target.value;
      tasks();
    };
    tasks();
  } else {
    tools.innerHTML = `<select aria-label="Calendar view">${options(['month', 'week', 'day', 'agenda'], view)}</select><input aria-label="Calendar date" type="date" value="${date}">${button}`;
    tools.onchange = () => {
      view = tools.querySelector('select').value;
      date = tools.querySelector('input').value || today;
      calendar();
    };
    calendar();
  }
  if (tools.querySelector('button')) tools.querySelector('button').onclick = () => activity();
}
