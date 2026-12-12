/* global Engine, Store, Exporter, ICONS */
(function () {
  'use strict';

  const E = window.Engine;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const App = {
    state: null,
    inboxQuery: '',
    inboxOutcome: 'all',
    inboxChannel: 'all',
    inboxDateFrom: '',
    inboxDateTo: '',
    vacancyFilter: 'all',
    reportWeek: null,
    modal: null,
    scheduleToastShown: false
  };

  /* ------------------------------------------------------------------ */
  /* Formatting helpers                                                  */
  /* ------------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function icon(name, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (window.ICONS[name] || '') + '</svg>';
  }

  function initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  function scoreClass(score) {
    return score >= 50 ? 'score-high' : score >= 30 ? 'score-mid' : 'score-low';
  }

  function scoreBadge(score) {
    if (score == null) return '<span class="badge b-gray">—</span>';
    return '<span class="score-badge ' + scoreClass(score) + '">' + score + '</span>';
  }

  function outcomeBadge(outcome) {
    const map = {
      new: ['b-green', 'Новый'],
      duplicate: ['b-violet', 'Дубль'],
      spam: ['b-red', 'Спам'],
      newsletter: ['b-amber', 'Рассылка'],
      not_resume: ['b-gray', 'Не резюме']
    };
    const item = map[outcome] || ['b-gray', outcome];
    return '<span class="badge ' + item[0] + '">' + esc(item[1]) + '</span>';
  }

  function statusBadge(status) {
    const map = {
      'Не рассмотрен': 'b-gray',
      'Связаться сегодня выполнено': 'b-teal',
      'Проверить позже': 'b-amber',
      'Собеседование': 'b-blue',
      'Пригласить': 'b-green',
      'Отказ': 'b-red'
    };
    return '<span class="badge ' + (map[status] || 'b-gray') + '">' + esc(status || 'Не рассмотрен') + '</span>';
  }

  function channelLabel(code) {
    return (E.SOURCES[code] || {}).label || code;
  }

  function sourceBadge(code, withLabel) {
    return '<span class="badge b-gray" title="' + esc(channelLabel(code)) + '"><span class="source-dot source-' + esc(code) + '"></span>' + (withLabel ? esc(channelLabel(code)) : '') + '</span>';
  }

  function sourcesInline(candidate) {
    return (candidate.sources || []).map(s => sourceBadge(s, false)).join(' ');
  }

  function plural(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function sameDay(a, b) {
    const da = new Date(a), db = new Date(b);
    return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
  }

  function dayLabel(date) {
    return new Date(date).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function dateShort(value) {
    return value ? E.formatDate(value) : '—';
  }

  function dateTimeShort(value) {
    if (!value) return '—';
    const d = new Date(value);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function toLocalInput(value) {
    const d = value ? new Date(value) : new Date();
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function toDateInput(value) {
    if (!value) return '';
    return E.isoDate(new Date(value));
  }

  function taskLabel(type) {
    return (E.TASKS[type] || {}).label || type;
  }

  function taskClass(type) {
    return type === 'contact_today' ? 'primary' : type === 'check_later' ? 'amber' : 'teal';
  }

  function isOverdue(task) {
    return task.status !== 'done' && new Date(task.dueAt).getTime() < Date.now();
  }

  function isDueToday(task) {
    return task.status !== 'done' && sameDay(task.dueAt, new Date());
  }

  function timeAgo(value) {
    const diff = Date.now() - new Date(value).getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    const h = Math.floor(min / 60);
    if (h < 24) return h + ' ч назад';
    const d = Math.floor(h / 24);
    return d + ' ' + plural(d, 'день', 'дня', 'дней') + ' назад';
  }

  /* ------------------------------------------------------------------ */
  /* State queries                                                       */
  /* ------------------------------------------------------------------ */

  function findVacancy(id) {
    return (App.state.vacancies || []).find(v => v.id === id) || null;
  }

  function findCandidate(vacancy, candidateId) {
    return ((vacancy && vacancy.candidates) || []).find(c => c.id === candidateId) || null;
  }

  function vacancyStats(vacancy) {
    const candidates = vacancy.candidates || [];
    const strong = candidates.filter(c => c.score >= 50);
    const missing = candidates.filter(c => (c.missingContacts || []).length);
    const tasks = allTasks().filter(t => t.vacancy.id === vacancy.id);
    const open = tasks.filter(t => t.status === 'open');
    const avg = candidates.length ? Math.round(candidates.reduce((s, c) => s + c.score, 0) / candidates.length) : 0;
    const responses = (App.state.responses || []).filter(r => r.vacancyId === vacancy.id);
    return { candidates, strong, missing, tasks, open, avg, responses, shortage: strong.length === 0 };
  }

  function allTasks() {
    const list = [];
    (App.state.vacancies || []).forEach(vacancy => {
      (vacancy.candidates || []).forEach(candidate => {
        (candidate.tasks || []).forEach(task => list.push({ task, candidate, vacancy }));
      });
    });
    return list;
  }

  function openTasks() {
    return allTasks().filter(x => x.task.status === 'open');
  }

  function overdueTasks() {
    return openTasks().filter(x => isOverdue(x.task)).sort((a, b) => new Date(a.task.dueAt) - new Date(b.task.dueAt));
  }

  function reportDueWeek() {
    const now = new Date();
    const currentMonday = E.weekStart(now);
    const dueWeek = E.preferredReportWeek(now);
    const dueTime = new Date(currentMonday);
    dueTime.setHours(9, 0, 0, 0);
    const last = App.state.settings.lastReportWeek;
    if (now.getTime() >= dueTime.getTime() && last !== E.isoDate(dueWeek)) return dueWeek;
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Persistence, toasts, modal, loading                                 */
  /* ------------------------------------------------------------------ */

  function persist() {
    Store.save(App.state);
    const el = $('#save-state');
    if (el) el.textContent = 'Сохранено в ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function toast(title, text, kind) {
    const root = $('#toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = '<div class="t-ico">' + icon(kind === 'error' ? 'alert' : kind === 'warn' ? 'clock' : 'check') + '</div><div><strong>' + esc(title) + '</strong>' + (text ? '<span>' + esc(text) + '</span>' : '') + '</div>';
    root.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s ease, transform .25s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(() => el.remove(), 260);
    }, 4200);
  }

  function openModal(html, size) {
    const root = $('#modal-root');
    root.innerHTML = '<div class="modal-backdrop" data-backdrop="1"><div class="modal ' + (size || '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.style.overflow = 'hidden';
    App.modal = null;
  }

  function closeModal() {
    $('#modal-root').innerHTML = '';
    document.body.style.overflow = '';
    App.modal = null;
  }

  function showLoading(text) {
    const el = $('#loading-overlay');
    if (!el) return;
    $('#loading-text').textContent = text || 'Обрабатываем…';
    el.hidden = false;
  }

  function hideLoading() {
    const el = $('#loading-overlay');
    if (el) el.hidden = true;
  }

  /* ------------------------------------------------------------------ */
  /* Routing and chrome                                                  */
  /* ------------------------------------------------------------------ */

  function parseRoute() {
    const raw = (location.hash || '#/').replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean);
    if (!parts.length) return { view: 'overview', id: null };
    if (parts[0] === 'vacancy') return { view: 'vacancy', id: parts[1] || null };
    return { view: parts[0], id: parts[1] || null };
  }

  function renderChrome(route) {
    const titles = {
      overview: ['Обзор', dayLabel(new Date()) + ' · сводка по отбору'],
      inbox: ['Входящие', 'Единая очередь откликов из трёх каналов'],
      vacancies: ['Вакансии', 'Карточки вакансий: ровно 10 критериев скоринга'],
      tasks: ['Задачи рекрутеру', 'Создаются один раз на кандидата, а не на отклик'],
      report: ['Отчёт руководителю', 'Каждый понедельник в 9:00 · период пн–вс'],
      settings: ['Настройки', 'Правила отбора, получатели отчёта и данные']
    };
    let title = titles[route.view] || titles.overview;
    if (route.view === 'vacancy') {
      const v = findVacancy(route.id);
      title = v ? [v.title, (v.department || 'Вакансия') + ' · ' + (v.status === 'open' ? 'открыта' : 'закрыта')] : ['Вакансия не найдена', 'Проверьте ссылку'];
    }
    $('#page-title').textContent = title[0];
    $('#page-subtitle').textContent = title[1];

    $$('#main-nav a').forEach(a => {
      const nav = a.dataset.nav;
      const active = nav === route.view || (route.view === 'vacancy' && nav === 'vacancies');
      a.classList.toggle('active', active);
    });

    const tasks = openTasks();
    const taskBadge = $('#nav-tasks-badge');
    if (taskBadge) {
      taskBadge.textContent = tasks.length;
      taskBadge.classList.toggle('show', tasks.length > 0);
    }
    const todayResponses = (App.state.responses || []).filter(r => sameDay(r.receivedAt, new Date())).length;
    const inboxBadge = $('#nav-inbox-badge');
    if (inboxBadge) {
      inboxBadge.textContent = todayResponses;
      inboxBadge.classList.toggle('show', todayResponses > 0);
    }
    const mode = $('#engine-mode');
    if (mode) mode.textContent = App.state.settings.aiEnabled ? 'ИИ-скоринг включён' : 'Правила + ИИ опционально';
    const dot = $('#engine-card .engine-dot');
    if (dot) dot.classList.toggle('ai', !!App.state.settings.aiEnabled);

    $('#topbar-actions').innerHTML = topbarActions(route);
  }

  function topbarActions(route) {
    const add = '<button class="btn btn-primary" data-action="add-response"' + (route.view === 'vacancy' ? ' data-vacancy="' + esc(route.id) + '"' : '') + '>' + icon('plus') + '<span>Загрузить отклик</span></button>';
    if (route.view === 'overview') {
      return '<button class="btn btn-ghost" data-action="go-report">' + icon('chart') + '<span>Отчёт</span></button>' + add;
    }
    if (route.view === 'inbox') return add;
    if (route.view === 'vacancies') return '<button class="btn btn-primary" data-action="new-vacancy">' + icon('plus') + '<span>Новая вакансия</span></button>';
    if (route.view === 'vacancy') {
      return '<button class="btn btn-ghost" data-action="export-vacancy" data-id="' + esc(route.id) + '">' + icon('download') + '<span>Excel</span></button>' +
        '<button class="btn btn-ghost" data-action="toggle-vacancy" data-id="' + esc(route.id) + '">' + icon('refresh') + '<span>Статус</span></button>' + add;
    }
    if (route.view === 'tasks') return '<button class="btn btn-ghost" data-action="go-inbox">' + icon('inbox') + '<span>Входящие</span></button>';
    if (route.view === 'report') {
      return '<button class="btn btn-ghost" data-action="download-report">' + icon('download') + '<span>Excel</span></button>' +
        '<button class="btn btn-primary" data-action="send-report">' + icon('send') + '<span>Отправить</span></button>';
    }
    if (route.view === 'settings') return '<button class="btn btn-ghost" data-action="export-backup">' + icon('download') + '<span>Резервная копия</span></button>';
    return '';
  }

  function render() {
    const route = parseRoute();
    renderChrome(route);
    const view = $('#view');
    let html = '';
    if (route.view === 'overview') html = renderOverview();
    else if (route.view === 'inbox') html = renderInbox();
    else if (route.view === 'vacancies') html = renderVacancies();
    else if (route.view === 'vacancy') html = renderVacancyDetail(route.id);
    else if (route.view === 'tasks') html = renderTasks();
    else if (route.view === 'report') html = renderReport();
    else if (route.view === 'settings') html = renderSettings();
    else html = '<div class="card"><div class="empty"><div class="empty-ico">' + icon('alert') + '</div><h3>Страница не найдена</h3><p>Вернитесь на обзор и продолжите работу.</p><a class="btn btn-primary" href="#/">На обзор</a></div></div>';
    view.innerHTML = html;
  }

  /* ------------------------------------------------------------------ */
  /* Actions and forms — implemented below, dispatched from here          */
  /* ------------------------------------------------------------------ */

  function handleAction(action, el) {
    const id = el.dataset.id;
    switch (action) {
      case 'add-response': openResponseForm(el.dataset.vacancy || null); break;
      case 'new-vacancy': openVacancyForm(); break;
      case 'open-response': openResponseModal(id); break;
      case 'open-candidate': openCandidateModal(el.dataset.vacancy, el.dataset.candidate); break;
      case 'open-vacancy': location.hash = '#/vacancy/' + id; break;
      case 'go-report': location.hash = '#/report'; break;
      case 'go-inbox': location.hash = '#/inbox'; break;
      case 'export-vacancy': exportVacancy(id); break;
      case 'toggle-vacancy': toggleVacancyStatus(id); break;
      case 'download-report': downloadReport(); break;
      case 'send-report': sendReport(); break;
      case 'task-done': markTaskDone(el.dataset.vacancy, el.dataset.candidate, el.dataset.task); break;
      case 'task-open': openCandidateModal(el.dataset.vacancy, el.dataset.candidate); break;
      case 'close-modal': closeModal(); break;
      case 'confirm': confirmAction(el.dataset.kind); break;
      case 'reset-demo': openConfirm('Загрузить демо-данные?', 'Текущие карточки, отклики и задачи будут заменены демонстрационным набором.', 'Загрузить демо', 'reset-demo'); break;
      case 'clear-all': openConfirm('Очистить все данные?', 'Будут удалены все вакансии, кандидаты, отклики и задачи. Действие необратимо.', 'Очистить всё', 'clear-all', true); break;
      case 'export-backup': Exporter.exportBackup(App.state); toast('Резервная копия', 'Файл JSON сохранён'); break;
      case 'import-backup': $('#import-backup') && $('#import-backup').click(); break;
      case 'download-template': exportVacancy(el.dataset.id, true); break;
      case 'reset-inbox-filters': resetInboxFilters(); render(); break;
      case 'export-archive': exportArchive(); break;
      case 'sample-response': fillSample(el.dataset.sample); break;
      case 'open-response-candidate': {
        const resp = (App.state.responses || []).find(r => r.id === id);
        if (resp && resp.candidateId) openCandidateModal(resp.vacancyId, resp.candidateId);
        break;
      }
      case 'send-test-email': sendTestEmail(); break;
      default: break;
    }
  }

  function handleSubmit(form) {
    if (form.id === 'form-response') return submitResponse(form);
    if (form.id === 'form-vacancy') return submitVacancy(form);
    if (form.id === 'form-candidate') return submitCandidate(form);
    if (form.id === 'form-settings') return submitSettings(form);
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */

  function init() {
    App.state = Store.load();
    App.reportWeek = E.preferredReportWeek(new Date());

    // Replace data-icon placeholders with real SVGs.
    $$('[data-icon]').forEach(el => {
      el.innerHTML = icon(el.dataset.icon);
    });
    const mark = $('#brand-mark');
    if (mark) mark.innerHTML = icon('spark');

    window.addEventListener('hashchange', () => {
      document.body.classList.remove('nav-open');
      closeModal();
      render();
    });

    document.addEventListener('click', (event) => {
      const backdrop = event.target.closest('[data-backdrop]');
      if (backdrop && event.target === backdrop) { closeModal(); return; }
      const actionEl = event.target.closest('[data-action]');
      if (actionEl) {
        event.preventDefault();
        handleAction(actionEl.dataset.action, actionEl);
        return;
      }
      if (event.target.closest('#mobile-menu')) {
        document.body.classList.toggle('nav-open');
        return;
      }
      if (event.target.closest('#main-nav a')) document.body.classList.remove('nav-open');
      const outcomeBtn = event.target.closest('[data-inbox-outcome]');
      if (outcomeBtn) {
        App.inboxOutcome = outcomeBtn.dataset.inboxOutcome;
        render();
      }
      const rangeBtn = event.target.closest('[data-inbox-range]');
      if (rangeBtn) {
        const preset = inboxPresetRange(rangeBtn.dataset.inboxRange);
        App.inboxDateFrom = preset[0];
        App.inboxDateTo = preset[1];
        render();
      }
      const vacancyBtn = event.target.closest('[data-vacancy-filter]');
      if (vacancyBtn) {
        App.vacancyFilter = vacancyBtn.dataset.vacancyFilter;
        render();
      }
      const weekBtn = event.target.closest('[data-week-offset]');
      if (weekBtn) {
        const offset = parseInt(weekBtn.dataset.weekOffset, 10);
        App.reportWeek = E.addDays(App.reportWeek || E.preferredReportWeek(new Date()), offset * 7);
        render();
      }
      if (event.target.closest('[data-week-reset]')) {
        App.reportWeek = E.preferredReportWeek(new Date());
        render();
      }
    });

    document.addEventListener('submit', (event) => {
      const form = event.target;
      if (!/^form-(response|vacancy|candidate|settings)$/.test(form.id)) return;
      event.preventDefault();
      const result = handleSubmit(form);
      if (result && typeof result.catch === 'function') {
        result.catch(err => {
          console.error(err);
          hideLoading();
          toast('Ошибка', err.message || 'Не удалось выполнить действие', 'error');
        });
      }
    });

    document.addEventListener('input', (event) => {
      if (event.target.id === 'inbox-search') {
        App.inboxQuery = event.target.value;
        render();
        const el = $('#inbox-search');
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      }
    });

    document.addEventListener('change', (event) => {
      if (event.target.id === 'inbox-channel') {
        App.inboxChannel = event.target.value;
        render();
      }
      if (event.target.id === 'inbox-date-from') {
        App.inboxDateFrom = event.target.value;
        render();
      }
      if (event.target.id === 'inbox-date-to') {
        App.inboxDateTo = event.target.value;
        render();
      }
      if (event.target.id === 'resume-file') {
        loadFileIntoTextarea(event.target);
      }
      if (event.target.id === 'import-backup') {
        importBackupFile(event.target.files[0]);
        event.target.value = '';
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeModal();
    });

    setupScheduler();
    render();
  }

  /* ------------------------------------------------------------------ */
  /* Scheduler / report due notification                                 */
  /* ------------------------------------------------------------------ */

  function setupScheduler() {
    const check = () => {
      const due = reportDueWeek();
      if (due && !App.scheduleToastShown) {
        App.scheduleToastShown = true;
        toast('Пора отправить отчёт', 'Отчёт за прошлую неделю готов к формированию', 'warn');
      }
    };
    check();
    setInterval(check, 60000);
  }

  /* ------------------------------------------------------------------ */
  /* Views and forms are defined below                                   */
  /* ------------------------------------------------------------------ */

  window.__OTBOR_APP__ = App;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ------------------------------------------------------------------ */
  /* Overview                                                            */
  /* ------------------------------------------------------------------ */

  function renderOverview() {
    const now = new Date();
    const openVacancies = App.state.vacancies.filter(v => v.status === 'open');
    const weekStart = E.weekStart(now);
    const weekResponses = App.state.responses.filter(r => new Date(r.receivedAt) >= weekStart);
    const weekNew = weekResponses.filter(r => r.outcome === 'new').length;
    const weekDup = weekResponses.filter(r => r.outcome === 'duplicate').length;
    const tasks = openTasks();
    const overdue = overdueTasks();
    const dueToday = tasks.filter(x => isDueToday(x.task) && !isOverdue(x.task));
    const shortages = openVacancies.filter(v => !(v.candidates || []).some(c => c.score >= 50));
    const strongAll = [];
    App.state.vacancies.forEach(v => (v.candidates || []).forEach(c => { if (c.score >= 50) strongAll.push({ c, v }); }));
    const duplicates = App.state.responses.filter(r => r.outcome === 'duplicate').length;
    const spam = App.state.responses.filter(r => r.outcome === 'spam' || r.outcome === 'newsletter').length;
    const recent = App.state.responses.slice().sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt)).slice(0, 7);
    const strongTop = strongAll.sort((a, b) => b.c.score - a.c.score).slice(0, 5);

    const heroTitle = shortages.length
      ? 'Без сильных кандидатов: ' + shortages.length + ' ' + plural(shortages.length, 'вакансия', 'вакансии', 'вакансий')
      : 'Сильные кандидаты есть по каждой открытой вакансии';

    return '<section class="hero">' +
      '<div>' +
        '<div class="hero-kicker"><span class="dot"></span>' + esc(dayLabel(now)) + ' · ' + openVacancies.length + ' ' + plural(openVacancies.length, 'открытая вакансия', 'открытые вакансии', 'открытых вакансий') + '</div>' +
        '<h2>' + esc(heroTitle) + '</h2>' +
        '<p>Отклики с сайта, Telegram и почты собираются в одну очередь. Спам и дубли отсеиваются до карточки, кандидат получает балл 0–100 и комментарий по каждому из 10 критериев.</p>' +
        '<div class="hero-actions">' +
          '<button class="btn btn-primary" data-action="add-response">' + icon('plus') + 'Загрузить отклик</button>' +
          '<button class="btn btn-ghost" data-action="go-report">' + icon('chart') + 'Открыть отчёт</button>' +
        '</div>' +
      '</div>' +
      '<div class="hero-side">' +
        '<div class="hero-metric"><span class="hero-ico">' + icon('users') + '</span><div><strong>' + strongAll.length + '</strong><span>сильных кандидатов (балл ≥ 50)</span></div></div>' +
        '<div class="hero-metric"><span class="hero-ico">' + icon('filter') + '</span><div><strong>' + duplicates + '</strong><span>дублей поймано до карточки</span></div></div>' +
        '<div class="hero-metric"><span class="hero-ico">' + icon('alert') + '</span><div><strong>' + spam + '</strong><span>спам и рассылки отсеяны</span></div></div>' +
      '</div>' +
    '</section>' +

    '<div class="stats-grid mt-16">' +
      statCard('briefcase', 'primary', openVacancies.length, 'Открытых вакансий', 'из ' + App.state.vacancies.length + ' карточек') +
      statCard('inbox', 'teal', weekResponses.length, 'Откликов за неделю', weekNew + ' новых · ' + weekDup + ' дублей') +
      statCard('user', 'violet', weekNew, 'Новых кандидатов', 'за текущую неделю') +
      statCard('spark', 'green', strongAll.length, 'Сильных кандидатов', 'порог «≥ 50» для задачи') +
      statCard('clock', 'red', overdue.length, 'Просроченных задач', tasks.length + ' открыто всего', overdue.length > 0) +
    '</div>' +

    '<div class="overview-grid mt-16">' +
      '<div class="card">' +
        '<div class="card-head pad"><div><h3 class="card-title">Последние отклики</h3><p class="card-sub">Все каналы в одной очереди</p></div><div class="spacer"></div><a class="btn btn-ghost btn-sm" href="#/inbox">Все входящие ' + icon('arrow') + '</a></div>' +
        '<div class="table-wrap">' + recentResponsesTable(recent) + '</div>' +
      '</div>' +
      '<div class="grid" style="gap:16px">' +
        attentionCard(overdue, shortages, dueToday) +
        strongCandidatesCard(strongTop) +
      '</div>' +
    '</div>';
  }

  function statCard(ico, color, value, label, foot, alert) {
    return '<div class="stat">' +
      '<div class="stat-top"><span class="stat-label">' + esc(label) + '</span><span class="stat-ico ' + color + '">' + icon(ico) + '</span></div>' +
      '<div class="stat-value">' + value + '</div>' +
      '<div class="stat-foot">' + (alert ? '<span class="warn">●</span> ' : '') + esc(foot) + '</div>' +
    '</div>';
  }

  function recentResponsesTable(recent) {
    if (!recent.length) {
      return '<div class="table-empty">Пока нет откликов. Загрузите первый — система проверит спам, дубли и посчитает балл.</div>';
    }
    return '<table class="data"><thead><tr><th>Отклик</th><th>Вакансия</th><th>Результат</th><th>Балл</th><th class="text-right">Получен</th></tr></thead><tbody>' +
      recent.map(r => {
        const title = r.candidateName || r.subject;
        const sub = r.candidateName ? r.subject : (E.SOURCES[r.channel] || {}).label;
        return '<tr class="clickable" data-action="open-response" data-id="' + esc(r.id) + '">' +
          '<td><div class="cell-main"><span class="source-dot source-' + esc(r.channel) + '"></span><div style="min-width:0"><div class="truncate" style="max-width:280px">' + esc(title) + '</div><div class="cell-sub truncate" style="max-width:280px">' + esc(sub) + '</div></div></div></td>' +
          '<td><div class="truncate" style="max-width:170px">' + esc(r.vacancyTitle) + '</div></td>' +
          '<td>' + outcomeBadge(r.outcome) + '</td>' +
          '<td>' + (r.score == null ? '<span class="muted">—</span>' : scoreBadge(r.score)) + '</td>' +
          '<td class="text-right muted small nowrap">' + dateTimeShort(r.receivedAt) + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table>';
  }

  function attentionCard(overdue, shortages, dueToday) {
    let body = '';
    if (!overdue.length && !shortages.length) {
      body = '<div class="alert green">' + icon('check') + '<div><strong>Всё под контролем.</strong> Просроченных задач нет, по каждой открытой вакансии есть сильные кандидаты.</div></div>';
    } else {
      if (overdue.length) {
        body += '<div class="row" style="justify-content:space-between;margin-bottom:8px"><span class="section-label" style="margin:0">Просроченные задачи</span><span class="badge b-red">' + overdue.length + '</span></div>';
        body += '<div class="task-list">' + overdue.slice(0, 4).map(x => compactTask(x)).join('') + '</div>';
      }
      if (shortages.length) {
        body += '<div class="row" style="justify-content:space-between;margin:14px 0 8px"><span class="section-label" style="margin:0">Нехватка по вакансиям</span><span class="badge b-amber">' + shortages.length + '</span></div>';
        body += '<div class="task-list">' + shortages.map(v =>
          '<div class="task-card" data-action="open-vacancy" data-id="' + esc(v.id) + '"><div class="task-card-top"><div class="avatar" style="width:30px;height:30px;font-size:11px">' + esc(initials(v.title)) + '</div><div style="min-width:0"><div class="task-name">' + esc(v.title) + '</div><div class="task-vac">0 кандидатов с баллом ≥ 50</div></div><span class="badge b-amber" style="margin-left:auto">нехватка</span></div></div>'
        ).join('') + '</div>';
      }
      if (dueToday.length) {
        body += '<div class="small muted mt-12">Сегодня по сроку: ' + dueToday.length + ' ' + plural(dueToday.length, 'задача', 'задачи', 'задач') + '</div>';
      }
    }
    return '<div class="card"><div class="card-head pad"><div><h3 class="card-title">Требует внимания</h3><p class="card-sub">Просрочки и вакансии без сильных кандидатов</p></div></div><div class="card-pad" style="padding-top:0">' + body + '</div></div>';
  }

  function compactTask(x) {
    const overdue = isOverdue(x.task);
    return '<div class="task-card' + (overdue ? ' overdue' : '') + '" data-action="task-open" data-vacancy="' + esc(x.vacancy.id) + '" data-candidate="' + esc(x.candidate.id) + '">' +
      '<div class="task-card-top"><div class="avatar" style="width:30px;height:30px;font-size:11px">' + esc(initials(x.candidate.fullName)) + '</div><div style="min-width:0"><div class="task-name">' + esc(x.candidate.fullName) + '</div><div class="task-vac">' + esc(taskLabel(x.task.type)) + ' · ' + esc(x.vacancy.title) + '</div></div>' + scoreBadge(x.candidate.score) + '</div>' +
      '<div class="task-meta"><span class="task-due ' + (overdue ? 'overdue' : '') + '">' + icon('clock') + 'срок ' + dateShort(x.task.dueAt) + '</span></div>' +
    '</div>';
  }

  function strongCandidatesCard(list) {
    return '<div class="card"><div class="card-head pad"><div><h3 class="card-title">Сильные кандидаты</h3><p class="card-sub">Балл 50 и более — задача «Связаться сегодня»</p></div></div>' +
      (list.length ? '<div class="table-wrap"><table class="data"><tbody>' + list.map(x =>
        '<tr class="clickable" data-action="open-candidate" data-vacancy="' + esc(x.v.id) + '" data-candidate="' + esc(x.c.id) + '">' +
          '<td style="width:42px"><div class="avatar">' + esc(initials(x.c.fullName)) + '</div></td>' +
          '<td><div class="cell-main"><div><div class="truncate" style="max-width:190px">' + esc(x.c.fullName) + '</div><div class="cell-sub truncate" style="max-width:190px">' + esc(x.v.title) + '</div></div></div></td>' +
          '<td>' + scoreBadge(x.c.score) + '</td>' +
          '<td class="text-right">' + statusBadge((x.c.recruiter || {}).status) + '</td>' +
        '</tr>'
      ).join('') + '</tbody></table></div>' : '<div class="table-empty">Пока нет кандидатов с баллом ≥ 50.</div>') +
    '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Inbox                                                               */
  /* ------------------------------------------------------------------ */

  function inboxPresetRange(range) {
    const today = E.isoDate(new Date());
    if (range === 'today') return [today, today];
    if (range === '7') return [E.isoDate(E.addDays(new Date(), -6)), today];
    if (range === '30') return [E.isoDate(E.addDays(new Date(), -29)), today];
    return ['', ''];
  }

  function inboxActivePreset() {
    for (const range of ['today', '7', '30', 'all']) {
      const preset = inboxPresetRange(range);
      if (App.inboxDateFrom === preset[0] && App.inboxDateTo === preset[1]) return range;
    }
    return 'custom';
  }

  // Дата отклика сравнивается по локальному календарному дню (ISO-строка),
  // поэтому границы периода не зависят от часового пояса и времени отправки.
  function inboxDateFiltered() {
    return App.state.responses.filter(r => {
      const day = E.isoDate(new Date(r.receivedAt));
      if (App.inboxDateFrom && day < App.inboxDateFrom) return false;
      if (App.inboxDateTo && day > App.inboxDateTo) return false;
      return true;
    });
  }

  function filteredResponses() {
    const query = E.normalize(App.inboxQuery);
    return inboxDateFiltered()
      .filter(r => App.inboxOutcome === 'all' || r.outcome === App.inboxOutcome)
      .filter(r => App.inboxChannel === 'all' || r.channel === App.inboxChannel)
      .filter(r => {
        if (!query) return true;
        return E.normalize([r.subject, r.candidateName, r.reason, r.vacancyTitle, r.receivedAt].join(' ')).includes(query);
      })
      .sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt));
  }

  function resetInboxFilters() {
    App.inboxQuery = '';
    App.inboxOutcome = 'all';
    App.inboxChannel = 'all';
    App.inboxDateFrom = '';
    App.inboxDateTo = '';
  }

  function renderInbox() {
    const base = inboxDateFiltered();
    const list = filteredResponses();
    const counts = {
      all: base.length,
      new: base.filter(r => r.outcome === 'new').length,
      duplicate: base.filter(r => r.outcome === 'duplicate').length,
      spam: base.filter(r => r.outcome === 'spam').length,
      newsletter: base.filter(r => r.outcome === 'newsletter').length,
      not_resume: base.filter(r => r.outcome === 'not_resume').length
    };
    const filters = [
      ['all', 'Все', counts.all],
      ['new', 'Новые', counts.new],
      ['duplicate', 'Дубли', counts.duplicate],
      ['spam', 'Спам', counts.spam],
      ['newsletter', 'Рассылки', counts.newsletter],
      ['not_resume', 'Не резюме', counts.not_resume]
    ];
    const preset = inboxActivePreset();
    const presets = [['today', 'Сегодня'], ['7', '7 дней'], ['30', '30 дней'], ['all', 'Всё время']];
    const invalidRange = !!(App.inboxDateFrom && App.inboxDateTo && App.inboxDateFrom > App.inboxDateTo);
    const dayLabel = value => E.formatDate(new Date(value + 'T00:00:00'));
    const periodLabel = App.inboxDateFrom || App.inboxDateTo
      ? (App.inboxDateFrom ? 'с ' + dayLabel(App.inboxDateFrom) : 'с начала') + (App.inboxDateTo ? ' по ' + dayLabel(App.inboxDateTo) : ' по сегодня')
      : 'всё время';
    const scopeLabel = (App.inboxDateFrom || App.inboxDateTo) ? 'Откликов в периоде' : 'Всего откликов';

    return '<div class="toolbar">' +
      '<div class="search">' + icon('search') + '<input class="input" id="inbox-search" placeholder="Поиск по теме, кандидату, вакансии…" value="' + esc(App.inboxQuery) + '"></div>' +
      '<div class="segmented">' + filters.map(f => '<button class="' + (App.inboxOutcome === f[0] ? 'active' : '') + '" data-inbox-outcome="' + f[0] + '">' + f[1] + ' <span class="muted">' + f[2] + '</span></button>').join('') + '</div>' +
      '<select class="input" id="inbox-channel" style="width:auto;min-width:150px"><option value="all">Все каналы</option>' + Object.keys(E.SOURCES).map(code => '<option value="' + code + '"' + (App.inboxChannel === code ? ' selected' : '') + '>' + esc(channelLabel(code)) + '</option>').join('') + '</select>' +
      '<div class="spacer"></div>' +
      '<span class="badge b-gray">' + list.length + ' из ' + base.length + '</span>' +
    '</div>' +

    '<div class="toolbar archive-toolbar">' +
      '<div class="segmented">' + presets.map(p => '<button class="' + (preset === p[0] ? 'active' : '') + '" data-inbox-range="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>' +
      '<label class="date-field"><span>с</span><input class="input" type="date" id="inbox-date-from" value="' + esc(App.inboxDateFrom) + '"></label>' +
      '<label class="date-field"><span>по</span><input class="input" type="date" id="inbox-date-to" value="' + esc(App.inboxDateTo) + '"></label>' +
      '<div class="spacer"></div>' +
      '<span class="badge b-blue">' + esc(periodLabel) + '</span>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="reset-inbox-filters">Сбросить</button>' +
    '</div>' +

    (invalidRange ? '<div class="alert amber mt-12">' + icon('alert') + '<div><strong>Некорректный период.</strong> Дата «с» позже даты «по» — измените границы, чтобы увидеть отклики.</div></div>' : '') +

    '<div class="grid grid-4" style="gap:12px;margin-bottom:16px">' +
      miniStat(scopeLabel, counts.all, 'inbox') +
      miniStat('Новые кандидаты', counts.new, 'user') +
      miniStat('Дубли', counts.duplicate, 'users') +
      miniStat('Отсеяно', counts.spam + counts.newsletter + counts.not_resume, 'filter') +
    '</div>' +

    '<div class="card">' +
      '<div class="card-head pad"><div><h3 class="card-title">Архив входящих откликов</h3><p class="card-sub">Все отклики из трёх каналов: очередь, отсев и дубли. Отбор по датам, каналу и результату</p></div><div class="spacer"></div>' +
        '<button class="btn btn-ghost btn-sm" data-action="export-archive">' + icon('download') + 'Скачать выборку</button>' +
        '<button class="btn btn-soft btn-sm" data-action="add-response">' + icon('plus') + 'Добавить отклик</button></div>' +
      (list.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Дата</th><th>Канал</th><th>Отклик</th><th>Вакансия</th><th>Результат</th><th>Балл</th><th></th></tr></thead><tbody>' +
        list.map(r => '<tr class="clickable" data-action="open-response" data-id="' + esc(r.id) + '">' +
          '<td class="muted small nowrap">' + dateTimeShort(r.receivedAt) + '</td>' +
          '<td>' + sourceBadge(r.channel, true) + '</td>' +
          '<td><div style="min-width:150px"><div class="strong truncate" style="max-width:330px">' + esc(r.candidateName || r.subject) + '</div><div class="cell-sub truncate" style="max-width:330px">' + esc(r.candidateName ? r.subject : (r.reason || '—')) + '</div></div></td>' +
          '<td class="truncate" style="max-width:180px">' + esc(r.vacancyTitle) + '</td>' +
          '<td>' + outcomeBadge(r.outcome) + '</td>' +
          '<td>' + (r.score == null ? '<span class="muted">—</span>' : scoreBadge(r.score)) + '</td>' +
          '<td class="text-right">' + (r.candidateId ? '<button class="btn btn-ghost btn-xs" data-action="open-response-candidate" data-id="' + esc(r.id) + '">Карточка</button>' : '') + '</td>' +
        '</tr>').join('') +
        '</tbody></table></div>' :
        '<div class="empty"><div class="empty-ico">' + icon('inbox') + '</div><h3>' + (invalidRange ? 'Проверьте период' : 'Ничего не найдено') + '</h3><p>' + (App.state.responses.length ? 'Измените период, фильтр или поисковый запрос — или сбросьте условия отбора.' : 'Загрузите отклик — система сама проверит спам, дубли и оценит кандидата.') + '</p><button class="btn btn-primary" data-action="add-response">' + icon('plus') + 'Загрузить отклик</button></div>') +
    '</div>';
  }

  function miniStat(label, value, ico) {
    return '<div class="card" style="padding:12px 14px;display:flex;align-items:center;gap:11px"><span class="stat-ico violet" style="flex:0 0 auto">' + icon(ico) + '</span><div><div class="stat-value" style="font-size:22px;margin:0">' + value + '</div><div class="muted tiny">' + esc(label) + '</div></div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* Vacancies                                                           */
  /* ------------------------------------------------------------------ */

  function renderVacancies() {
    const filter = App.vacancyFilter;
    const all = App.state.vacancies.slice().sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    const list = all.filter(v => filter === 'all' || v.status === filter);
    const openCount = all.filter(v => v.status === 'open').length;

    return '<div class="toolbar">' +
      '<div class="segmented">' +
        '<button class="' + (filter === 'all' ? 'active' : '') + '" data-vacancy-filter="all">Все <span class="muted">' + all.length + '</span></button>' +
        '<button class="' + (filter === 'open' ? 'active' : '') + '" data-vacancy-filter="open">Открытые <span class="muted">' + openCount + '</span></button>' +
        '<button class="' + (filter === 'closed' ? 'active' : '') + '" data-vacancy-filter="closed">Закрытые <span class="muted">' + (all.length - openCount) + '</span></button>' +
      '</div>' +
      '<div class="spacer"></div>' +
      '<span class="badge b-blue">' + openCount + ' ' + plural(openCount, 'вакансия в работе', 'вакансии в работе', 'вакансий в работе') + '</span>' +
    '</div>' +

    (list.length ? '<div class="vacancy-grid">' + list.map(v => vacancyCard(v)).join('') + '</div>' :
      '<div class="card"><div class="empty"><div class="empty-ico">' + icon('briefcase') + '</div><h3>Вакансий пока нет</h3><p>Создайте карточку вакансии по шаблону: ровно 10 полей-критериев, которые фиксируются при открытии.</p><button class="btn btn-primary" data-action="new-vacancy">' + icon('plus') + 'Создать вакансию</button></div></div>');
  }

  function vacancyCard(v) {
    const s = vacancyStats(v);
    const ratio = s.candidates.length ? Math.round((s.strong.length / s.candidates.length) * 100) : 0;
    const openTasksCount = s.open.length;
    return '<div class="vacancy-card' + (v.status === 'closed' ? ' closed' : '') + '">' +
      '<div class="vacancy-top">' +
        '<div class="stat-ico ' + (v.status === 'open' ? 'violet' : '') + '" style="width:38px;height:38px;border-radius:11px;flex:0 0 auto">' + icon('briefcase') + '</div>' +
        '<div style="min-width:0"><h3 class="vacancy-title">' + esc(v.title) + '</h3><div class="vacancy-dept">' + esc(v.department || 'Без отдела') + ' · 10 критериев</div></div>' +
        '<span class="badge ' + (v.status === 'open' ? 'b-green' : 'b-gray') + '" style="margin-left:auto">' + (v.status === 'open' ? 'Открыта' : 'Закрыта') + '</span>' +
      '</div>' +
      '<div class="vacancy-metrics">' +
        '<div class="vm"><strong>' + s.candidates.length + '</strong><span>кандидатов</span></div>' +
        '<div class="vm"><strong style="color:' + (s.strong.length ? '#087443' : '#b42318') + '">' + s.strong.length + '</strong><span>сильных</span></div>' +
        '<div class="vm"><strong>' + s.responses.length + '</strong><span>откликов</span></div>' +
      '</div>' +
      (s.shortage && v.status === 'open' ? '<div class="shortage-note">' + icon('alert') + '<span>Нехватка: 0 кандидатов с баллом 50 и более</span></div>' : '') +
      '<div><div class="row" style="justify-content:space-between;margin-bottom:6px"><span class="tiny muted">Сильные кандидаты</span><span class="tiny strong">' + ratio + '%</span></div><div class="progress ' + (ratio >= 50 ? 'teal' : ratio > 0 ? 'amber' : '') + '"><i style="width:' + ratio + '%"></i></div></div>' +
      '<div class="vacancy-foot">' +
        '<button class="btn btn-soft btn-sm" data-action="open-vacancy" data-id="' + esc(v.id) + '">Открыть карточку ' + icon('arrow') + '</button>' +
        (openTasksCount ? '<span class="badge ' + (s.open.some(x => isOverdue(x.task)) ? 'b-red' : 'b-amber') + '">' + openTasksCount + ' ' + plural(openTasksCount, 'задача', 'задачи', 'задач') + '</span>' : '') +
        '<div class="spacer"></div>' +
        '<button class="icon-btn" title="Скачать Excel" data-action="export-vacancy" data-id="' + esc(v.id) + '">' + icon('download') + '</button>' +
      '</div>' +
    '</div>';
  }

  function renderVacancyDetail(id) {
    const vacancy = findVacancy(id);
    if (!vacancy) {
      return '<div class="card"><div class="empty"><div class="empty-ico">' + icon('alert') + '</div><h3>Вакансия не найдена</h3><p>Возможно, карточка была удалена или ссылка устарела.</p><a class="btn btn-primary" href="#/vacancies">К списку вакансий</a></div></div>';
    }
    const s = vacancyStats(vacancy);
    const candidates = (vacancy.candidates || []).slice().sort((a, b) => b.score - a.score);
    const responses = App.state.responses.filter(r => r.vacancyId === vacancy.id).sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt));
    const missing = s.missing.length;

    return '<div class="page-head">' +
      '<a class="back" href="#/vacancies" title="Назад">' + icon('back') + '</a>' +
      '<div><h2>' + esc(vacancy.title) + '</h2><div class="sub">' +
        '<span class="badge ' + (vacancy.status === 'open' ? 'b-green' : 'b-gray') + '">' + (vacancy.status === 'open' ? 'Открыта' : 'Закрыта') + '</span>' +
        '<span>' + esc(vacancy.department || 'Без отдела') + '</span><span>·</span><span>открыта ' + dateShort(vacancy.createdAt) + '</span><span>·</span><span>10 критериев</span>' +
      '</div></div>' +
      '<div class="page-head-actions">' +
        '<button class="btn btn-ghost btn-sm" data-action="download-template" data-id="' + esc(vacancy.id) + '">' + icon('file') + 'Шаблон Excel</button>' +
        '<button class="btn btn-primary btn-sm" data-action="add-response" data-vacancy="' + esc(vacancy.id) + '">' + icon('plus') + 'Добавить отклик</button>' +
      '</div>' +
    '</div>' +

    '<div class="detail-grid">' +
      '<div class="grid" style="gap:16px">' +
        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Кандидаты в карточке</h3><p class="card-sub">Одна строка — один кандидат, а не отклик</p></div><div class="spacer"></div><span class="badge b-gray">' + candidates.length + '</span></div>' +
          (candidates.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Кандидат</th><th>Балл</th><th>Контакты</th><th>Источники</th><th>Задачи</th><th>Статус</th><th class="text-right">Первый отклик</th></tr></thead><tbody>' +
            candidates.map(c => {
              const openC = (c.tasks || []).filter(t => t.status === 'open');
              const over = openC.some(t => isOverdue(t));
              return '<tr class="clickable" data-action="open-candidate" data-vacancy="' + esc(vacancy.id) + '" data-candidate="' + esc(c.id) + '">' +
                '<td><div class="cell-main"><div class="avatar">' + esc(initials(c.fullName)) + '</div><div style="min-width:0"><div class="truncate" style="max-width:210px">' + esc(c.fullName) + '</div><div class="cell-sub truncate" style="max-width:210px">' + esc(c.city || 'город не указан') + ' · ' + esc(c.schedule || 'график не указан') + '</div></div></div></td>' +
                '<td>' + scoreBadge(c.score) + '</td>' +
                '<td><div class="cell-contact">' + (c.phone ? esc(c.phone) : '<span class="miss">нет телефона</span>') + (c.email ? '<br>' + esc(c.email) : '<br><span class="miss">нет email</span>') + '</div></td>' +
                '<td><div class="pill-list">' + sourcesInline(c) + '</div></td>' +
                '<td>' + (openC.length ? '<span class="badge ' + (over ? 'b-red' : 'b-amber') + '">' + openC.length + ' откр.</span>' : '<span class="badge b-green">закрыты</span>') + '</td>' +
                '<td>' + statusBadge((c.recruiter || {}).status) + '</td>' +
                '<td class="text-right muted small nowrap">' + dateShort(c.firstResponseAt) + '</td>' +
              '</tr>';
            }).join('') + '</tbody></table></div>' :
            '<div class="empty" style="padding:36px 20px"><div class="empty-ico">' + icon('users') + '</div><h3>Кандидатов пока нет</h3><p>Добавьте отклик — он пройдёт фильтр спама, дедупликацию и скоринг по 10 критериям.</p><button class="btn btn-primary btn-sm" data-action="add-response" data-vacancy="' + esc(vacancy.id) + '">' + icon('plus') + 'Добавить отклик</button></div>') +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Входящие по вакансии</h3><p class="card-sub">Все отклики, включая отсеянные</p></div><div class="spacer"></div><span class="badge b-gray">' + responses.length + '</span></div>' +
          (responses.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Дата</th><th>Канал</th><th>Отклик</th><th>Результат</th><th>Балл</th></tr></thead><tbody>' +
            responses.slice(0, 25).map(r => '<tr class="clickable" data-action="open-response" data-id="' + esc(r.id) + '">' +
              '<td class="muted small nowrap">' + dateTimeShort(r.receivedAt) + '</td>' +
              '<td>' + sourceBadge(r.channel, true) + '</td>' +
              '<td><div class="truncate" style="max-width:280px">' + esc(r.candidateName || r.subject) + '</div><div class="cell-sub truncate" style="max-width:280px">' + esc(r.reason || '') + '</div></td>' +
              '<td>' + outcomeBadge(r.outcome) + '</td>' +
              '<td>' + (r.score == null ? '<span class="muted">—</span>' : scoreBadge(r.score)) + '</td>' +
            '</tr>').join('') + '</tbody></table></div>' : '<div class="table-empty">Откликов по этой вакансии ещё не было.</div>') +
        '</div>' +
      '</div>' +

      '<div class="grid" style="gap:16px">' +
        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Сводка</h3><p class="card-sub">Текущее состояние карточки</p></div></div>' +
          '<div class="card-pad" style="padding-top:0">' +
            '<div class="info-list">' +
              infoLine('Кандидатов', s.candidates.length) +
              infoLine('Сильных (≥ 50)', s.strong.length) +
              infoLine('Средний балл', s.candidates.length ? s.avg + ' / 100' : '—') +
              infoLine('Откликов всего', s.responses.length) +
              infoLine('Без контакта', missing) +
              infoLine('Открытых задач', s.open.length) +
            '</div>' +
            (s.shortage && vacancy.status === 'open' ? '<div class="shortage-note mt-12">' + icon('alert') + '<span>Нехватка по вакансии: 0 кандидатов с баллом ≥ 50.</span></div>' : '') +
            '<div class="criteria-note mt-12">Поля рекрутера (статус, заметки, купленные контакты) ИИ не перезаписывает.</div>' +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Критерии скоринга</h3><p class="card-sub">Ровно 10 полей, зафиксированы при открытии</p></div></div>' +
          '<div class="card-pad" style="padding-top:0"><div class="criteria-list">' +
            (vacancy.criteria || E.CRITERIA).map((c, i) => '<div class="criterion-row"><span class="criterion-num">' + (i + 1) + '</span><div class="criterion-body"><strong>' + esc(c.label) + '</strong><span>' + esc(c.requirement) + '</span></div></div>').join('') +
          '</div><div class="criteria-note">Балл = число совпадений × 10. Максимум — 100.</div></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function infoLine(label, value) {
    return '<div class="info-line"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
  }

  /* ------------------------------------------------------------------ */
  /* Tasks                                                               */
  /* ------------------------------------------------------------------ */

  function renderTasks() {
    const open = openTasks();
    const overdue = open.filter(x => isOverdue(x.task));
    const today = open.filter(x => isDueToday(x.task) && !isOverdue(x.task));
    const done = allTasks().filter(x => x.task.status === 'done').sort((a, b) => new Date(b.task.dueAt) - new Date(a.task.dueAt)).slice(0, 10);
    const types = ['contact_today', 'check_later', 'request_contact'];

    return '<div class="grid grid-3" style="gap:12px;margin-bottom:16px">' +
      miniStat('Просрочено', overdue.length, 'alert') +
      miniStat('Срок сегодня', today.length, 'clock') +
      miniStat('Открытых задач', open.length, 'check') +
    '</div>' +

    '<div class="alert blue" style="margin-bottom:16px">' + icon('spark') +
      '<div><strong>Правило создания:</strong> задача создаётся один раз на кандидата, а не на каждый отклик. Балл ≥ 50 — «Связаться сегодня»; балл < 50 — «Проверить позже» (+3 дня); нет телефона или email — «Запросить недостающий контакт».</div>' +
    '</div>' +

    '<div class="task-board">' + types.map(type => {
      const list = open.filter(x => x.task.type === type).sort((a, b) => {
        const ao = isOverdue(a.task) ? 0 : 1;
        const bo = isOverdue(b.task) ? 0 : 1;
        if (ao !== bo) return ao - bo;
        return new Date(a.task.dueAt) - new Date(b.task.dueAt);
      });
      return '<div class="task-col">' +
        '<div class="task-col-head"><span class="stat-ico ' + (type === 'contact_today' ? 'green' : type === 'check_later' ? 'amber' : 'violet') + '" style="width:26px;height:26px;border-radius:7px">' + icon(type === 'request_contact' ? 'phone' : 'clock') + '</span><h3>' + esc(taskLabel(type)) + '</h3><span class="count">' + list.length + '</span></div>' +
        '<div class="task-list">' + (list.length ? list.map(x => taskCard(x)).join('') : '<div class="task-empty">Задач нет</div>') + '</div>' +
      '</div>';
    }).join('') + '</div>' +

    '<div class="card mt-16">' +
      '<div class="card-head pad"><div><h3 class="card-title">Выполненные задачи</h3><p class="card-sub">Последние закрытые задачи рекрутера</p></div></div>' +
      (done.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Кандидат</th><th>Вакансия</th><th>Тип задачи</th><th>Срок был</th><th class="text-right">Статус</th></tr></thead><tbody>' +
        done.map(x => '<tr class="clickable" data-action="task-open" data-vacancy="' + esc(x.vacancy.id) + '" data-candidate="' + esc(x.candidate.id) + '">' +
          '<td><div class="cell-main"><div class="avatar" style="width:28px;height:28px;font-size:10px">' + esc(initials(x.candidate.fullName)) + '</div><div>' + esc(x.candidate.fullName) + '</div></div></td>' +
          '<td class="truncate" style="max-width:220px">' + esc(x.vacancy.title) + '</td>' +
          '<td>' + esc(taskLabel(x.task.type)) + '</td>' +
          '<td class="muted small">' + dateShort(x.task.dueAt) + '</td>' +
          '<td class="text-right"><span class="badge b-green">выполнена</span></td>' +
        '</tr>').join('') + '</tbody></table></div>' : '<div class="table-empty">Выполненных задач пока нет.</div>') +
    '</div>';
  }

  function taskCard(x) {
    const over = isOverdue(x.task);
    const dueToday = isDueToday(x.task);
    return '<div class="task-card' + (over ? ' overdue' : '') + '" data-action="task-open" data-vacancy="' + esc(x.vacancy.id) + '" data-candidate="' + esc(x.candidate.id) + '">' +
      '<div class="task-card-top"><div class="avatar" style="width:30px;height:30px;font-size:11px">' + esc(initials(x.candidate.fullName)) + '</div><div style="min-width:0"><div class="task-name">' + esc(x.candidate.fullName) + '</div><div class="task-vac truncate">' + esc(x.vacancy.title) + '</div></div>' + scoreBadge(x.candidate.score) + '</div>' +
      '<div class="task-meta">' +
        '<span class="task-due ' + (over ? 'overdue' : '') + '">' + icon('clock') + (over ? 'просрочено · ' : 'срок ') + dateShort(x.task.dueAt) + '</span>' +
        (dueToday ? '<span class="badge b-amber">сегодня</span>' : '') +
        (x.task.priority === 2 ? '<span class="badge b-violet">приоритет 2</span>' : '') +
      '</div>' +
      '<div class="task-actions">' +
        '<button class="btn btn-soft btn-xs" data-action="task-done" data-vacancy="' + esc(x.vacancy.id) + '" data-candidate="' + esc(x.candidate.id) + '" data-task="' + esc(x.task.id) + '">' + icon('check') + 'Выполнено</button>' +
        '<button class="btn btn-ghost btn-xs" data-action="task-open" data-vacancy="' + esc(x.vacancy.id) + '" data-candidate="' + esc(x.candidate.id) + '">Карточка</button>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Weekly report                                                       */
  /* ------------------------------------------------------------------ */

  function buildReport() {
    return E.reportForWeek(App.state, App.reportWeek || E.preferredReportWeek(new Date()));
  }

  function renderReport() {
    const report = buildReport();
    const pending = reportDueWeek();
    const showPending = pending && E.isoDate(pending) === E.isoDate(new Date(report.period.start));
    const rows = Exporter.reportRows(report);
    const allCandidates = App.state.vacancies.reduce((sum, v) => sum + (v.candidates || []).length, 0);
    const best = report.bestSource;

    return '<div class="report-hero">' +
      '<div><h2>Отчёт за период ' + esc(report.period.label) + '</h2>' +
        '<p>Понедельник–воскресенье включительно · строится по карточкам и задачам, а не по письмам</p>' +
        '<div class="row mt-12"><button class="btn btn-ghost btn-sm" data-week-offset="-1">' + icon('back') + 'Предыдущая</button>' +
        '<button class="btn btn-ghost btn-sm" data-week-reset>Прошлая неделя</button>' +
        '<button class="btn btn-ghost btn-sm" data-week-offset="1">Следующая' + icon('arrow') + '</button></div>' +
      '</div>' +
      '<div class="report-actions">' +
        '<button class="btn btn-ghost" data-action="download-report">' + icon('download') + 'Скачать Excel</button>' +
        '<button class="btn btn-primary" data-action="send-report">' + icon('send') + 'Отправить руководителю</button>' +
      '</div>' +
    '</div>' +

    (showPending ? '<div class="alert amber mt-16">' + icon('clock') + '<div><strong>Отчёт ожидает отправки.</strong> Понедельник, 9:00 уже наступил. Скачайте Excel или отправьте отчёт получателю: ' + esc(App.state.settings.reportEmail || 'получатель не указан') + '.</div></div>' : '') +

    '<div class="report-grid mt-16">' +
      reportTile('Открытых вакансий', report.openVacancies, App.state.vacancies.length + ' карточек всего') +
      reportTile('Резюме по вакансиям', report.resumes.total, report.resumes.total ? 'новые + дубли' : 'за период нет') +
      reportTile('Новых кандидатов', report.newCandidates, 'Дублей: ' + report.duplicates) +
      reportTile('Сильных (балл ≥ 50)', report.strong.total, 'из ' + allCandidates + ' кандидатов в карточках', report.strong.total > 0 ? 'good' : '') +
      reportTile('Нехватка по вакансиям', report.shortages.length, report.shortages.length ? report.shortages.join('; ') : 'Нехватки нет', report.shortages.length ? 'alert' : 'good', 'sm') +
      reportTile('Откликов по вакансиям', report.responses.total, report.responses.total ? 'за период' : 'за период нет') +
      reportTile('Лучшая конверсия', best ? best.label : '—', best ? best.rate + '% в «Собеседование»' : 'нет данных', best ? 'good' : '', 'sm') +
      reportTile('Собеседований назначено', report.interviews, report.interviewList.length ? report.interviewList.map(x => x.at ? E.formatDateTime(x.at) : 'дата не назначена').join(' · ') : 'за период', report.interviews ? 'good' : '') +
    '</div>' +

    '<div class="grid grid-2 mt-16">' +
      '<div class="card">' +
        '<div class="card-head pad"><div><h3 class="card-title">Все 8 строк отчёта</h3><p class="card-sub">Ровно те показатели, которые запросил руководитель</p></div></div>' +
        '<div class="table-wrap"><table class="data report-table"><thead><tr><th>№</th><th>Показатель</th><th>Значение</th><th>Расшифровка</th></tr></thead><tbody>' +
          rows.map((r, i) => '<tr><td class="muted">' + (i + 1) + '</td><td>' + esc(r[0]) + '</td><td class="strong">' + esc(r[1]) + '</td><td class="muted small">' + esc(r[2] || '—') + '</td></tr>').join('') +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head pad"><div><h3 class="card-title">Отсев до карточки</h3><p class="card-sub">Спам, рассылки и дубли — отдельными строками</p></div></div>' +
        '<div class="card-pad" style="padding-top:0">' +
          '<div class="grid grid-2" style="gap:9px">' +
            smallCounter('Спам', report.spam, 'b-red') +
            smallCounter('Рассылки', report.newsletters, 'b-amber') +
            smallCounter('Не резюме', report.notResume, 'b-gray') +
            smallCounter('Дубли', report.duplicates, 'b-violet') +
          '</div>' +
          '<div class="criteria-note mt-12">Дубли присоединяются к существующему кандидату: 1 новый кандидат и N дублей, а не N кандидатов. Признаки проверяются в порядке email → телефон → имя + фамилия.</div>' +
          '<div class="alert blue mt-12">' + icon('clock') + '<div><strong>Следующий отчёт:</strong> ' + esc(nextMondayLabel()) + ', 9:00. Получатель: ' + esc(App.state.settings.reportEmail || 'не указан') + '.</div></div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="grid grid-2 mt-16">' +
      '<div class="card">' +
        '<div class="card-head pad"><div><h3 class="card-title">По вакансиям</h3><p class="card-sub">Отклики, резюме, сильные кандидаты и нехватка</p></div></div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Вакансия</th><th>Откликов</th><th>Резюме</th><th>Новых</th><th>Дублей</th><th>Сильных</th><th>Собеседований</th><th>Нехватка</th></tr></thead><tbody>' +
          report.perVacancy.map(v => '<tr><td><div class="strong truncate" style="max-width:220px">' + esc(v.title) + '</div><div class="cell-sub">' + (v.status === 'open' ? 'открыта' : 'закрыта') + '</div></td>' +
            '<td>' + v.responses + '</td><td>' + v.resumes + '</td><td>' + v.newCandidates + '</td><td>' + v.duplicates + '</td>' +
            '<td>' + (v.strong ? '<span class="badge b-green">' + v.strong + '</span>' : '<span class="badge b-red">0</span>') + '</td>' +
            '<td>' + v.interviews + '</td>' +
            '<td>' + (v.shortage ? '<span class="badge b-amber">ДА</span>' : '<span class="badge b-gray">нет</span>') + '</td></tr>').join('') +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head pad"><div><h3 class="card-title">Конверсия источников</h3><p class="card-sub">Сайт / Telegram / почта → «Собеседование»</p></div></div>' +
        '<div class="card-pad" style="padding-top:0">' +
          report.conversions.map(s => '<div style="padding:9px 0;border-bottom:1px solid #eef1f6">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:6px"><span class="row" style="gap:6px"><span class="source-dot source-' + esc(s.code) + '"></span><strong class="small">' + esc(s.label) + '</strong></span><span class="small"><strong>' + s.rate + '%</strong> <span class="muted">· ' + s.interviews + ' из ' + s.candidates + '</span></span></div>' +
            '<div class="conversion-bar"><span class="bar"><i style="width:' + Math.max(2, s.rate) + '%"></i></span></div>' +
          '</div>').join('') +
          '<div class="criteria-note mt-12">Считаются кандидаты с первым откликом в выбранном периоде; источник фиксируется у кандидата, а не у письма.</div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    (report.interviewList.length ? '<div class="card mt-16">' +
      '<div class="card-head pad"><div><h3 class="card-title">Назначенные собеседования</h3><p class="card-sub">Дата и время из карточек кандидатов за выбранный период</p></div></div>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Дата и время</th><th>Кандидат</th><th>Вакансия</th><th>Статус</th></tr></thead><tbody>' +
        report.interviewList.map(x => '<tr><td class="strong">' + esc(x.at ? E.formatDateTime(x.at) : 'дата не назначена') + '</td><td>' + esc(x.name) + '</td><td>' + esc(x.vacancy) + '</td><td><span class="badge b-blue">Собеседование</span></td></tr>').join('') +
      '</tbody></table></div>' +
    '</div>' : '');
  }

  function reportTile(label, value, sub, kind, size) {
    return '<div class="report-tile ' + (kind || '') + '"><div class="label">' + esc(label) + '</div><div class="value ' + (size || '') + '">' + esc(value) + '</div><div class="sub">' + esc(sub || '') + '</div></div>';
  }

  function smallCounter(label, value, badge) {
    return '<div class="data-pill" style="background:#fff"><span>' + esc(label) + '</span><strong><span class="badge ' + badge + '">' + value + '</span></strong></div>';
  }

  function nextMondayLabel() {
    const d = E.weekStart(new Date());
    d.setDate(d.getDate() + 7);
    return d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  function renderSettings() {
    const s = App.state.settings;
    const totalCandidates = App.state.vacancies.reduce((sum, v) => sum + (v.candidates || []).length, 0);
    return '<div class="settings-grid">' +
      '<form class="card" id="form-settings">' +
        '<div class="card-head pad"><div><h3 class="card-title">Параметры системы</h3><p class="card-sub">Получатели отчёта и необязательный ИИ-скоринг</p></div><div class="spacer"></div><span class="badge b-gray">локально</span></div>' +
        '<div class="card-pad" style="padding-top:14px">' +
          '<div class="form-grid">' +
            '<div class="field full"><label>Компания</label><input class="input" name="company" value="' + esc(s.company) + '"></div>' +
            '<div class="field"><label>Имя рекрутера</label><input class="input" name="recruiterName" value="' + esc(s.recruiterName) + '"></div>' +
            '<div class="field"><label>Email рекрутера</label><input class="input" type="email" name="recruiterEmail" value="' + esc(s.recruiterEmail) + '"></div>' +
            '<div class="field full"><label>Email руководителя для отчёта</label><input class="input" type="email" name="reportEmail" value="' + esc(s.reportEmail) + '"></div>' +
          '</div>' +
          '<div class="form-section">' +
            '<div class="form-section-title">ИИ-скоринг (опционально)</div>' +
            '<div class="checkline"><input type="checkbox" id="ai-enabled" name="aiEnabled"' + (s.aiEnabled ? ' checked' : '') + '><span><strong>Использовать ИИ при обработке отклика.</strong> Если выключено или ключ не задан, работает прозрачный движок правил: те же 10 критериев × 10 баллов.</span></div>' +
            '<div class="form-grid mt-12">' +
              '<div class="field"><label>Endpoint (OpenAI-compatible)</label><input class="input" name="aiEndpoint" value="' + esc(s.aiEndpoint) + '" placeholder="https://api.openai.com/v1/chat/completions"></div>' +
              '<div class="field"><label>Модель</label><input class="input" name="aiModel" value="' + esc(s.aiModel) + '" placeholder="gpt-4o-mini"></div>' +
              '<div class="field full"><label>API-ключ</label><input class="input" type="password" name="aiKey" value="' + esc(s.aiKey) + '" placeholder="sk-…"><div class="hint">Ключ хранится только в localStorage этого браузера и отправляется напрямую в выбранный endpoint.</div></div>' +
            '</div>' +
          '</div>' +
          '<div class="form-section row" style="justify-content:flex-end;padding-top:16px">' +
            '<button class="btn btn-primary" type="submit">' + icon('check') + 'Сохранить настройки</button>' +
          '</div>' +
        '</div>' +
      '</form>' +

      '<div class="grid" style="gap:16px">' +
        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Правила системы</h3><p class="card-sub">Зафиксированы по ТЗ</p></div></div>' +
          '<div class="card-pad" style="padding-top:0">' +
            ruleRow('Шаблон вакансии', 'Ровно 10 полей-критериев. Создаётся рекрутером при открытии, критерии не меняются.') +
            ruleRow('Скоринг', '0–100: сумма совпадений × 10. Комментарий по каждому из 10 критериев.') +
            ruleRow('Дедупликация', 'email → телефон → имя + фамилия. Первый совпавший признак — тот же кандидат.') +
            ruleRow('Задачи', '≥ 50 — «Связаться сегодня»; < 50 — «Проверить позже» (+3 дня); нет контакта — «Запросить контакт».') +
            ruleRow('Отчёт', 'Понедельник, 9:00. Период пн–вс. 8 строк + спам, рассылки и дубли.') +
            ruleRow('Контроль рекрутера', 'ИИ не перезаписывает статусы, заметки и купленные контакты.') +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head pad"><div><h3 class="card-title">Данные</h3><p class="card-sub">' + App.state.vacancies.length + ' вакансий · ' + totalCandidates + ' кандидатов · ' + App.state.responses.length + ' откликов</p></div></div>' +
          '<div class="card-pad" style="padding-top:0">' +
            '<div class="row wrap" style="gap:8px">' +
              '<button class="btn btn-ghost btn-sm" data-action="export-backup">' + icon('download') + 'Экспорт JSON</button>' +
              '<button class="btn btn-ghost btn-sm" data-action="import-backup">' + icon('upload') + 'Импорт JSON</button>' +
              '<button class="btn btn-ghost btn-sm" data-action="reset-demo">' + icon('refresh') + 'Демо-данные</button>' +
              '<button class="btn btn-danger btn-sm" data-action="clear-all">' + icon('trash') + 'Очистить всё</button>' +
            '</div>' +
            '<input type="file" id="import-backup" accept="application/json,.json" hidden>' +
            '<div class="criteria-note mt-12">Данные хранятся в localStorage браузера. Для переноса на другой компьютер используйте экспорт JSON.</div>' +
            '<div class="criteria-note mt-12"><strong>Отправка отчёта.</strong> В этой версии Excel скачивается, а затем открывается письмо в почтовом клиенте с темой и сводкой — файл нужно прикрепить. Для автоматической отправки на SMTP нужен серверный шлюз.</div>' +
            '<div class="row wrap mt-12" style="gap:8px"><button type="button" class="btn btn-ghost btn-sm" data-action="send-test-email">' + icon('mail') + 'Проверить письмо</button></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function ruleRow(title, text) {
    return '<div class="setting-row"><div class="s-main"><strong>' + esc(title) + '</strong><span>' + esc(text) + '</span></div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* Response form                                                       */
  /* ------------------------------------------------------------------ */

  function openResponseForm(vacancyId) {
    const vacancies = App.state.vacancies || [];
    if (!vacancies.length) {
      toast('Сначала создайте вакансию', 'Отклик некуда положить: карточек вакансий ещё нет', 'warn');
      return;
    }
    const preferred = vacancies.find(v => v.id === vacancyId) || vacancies.find(v => v.status === 'open') || vacancies[0];
    const samples = Store.sampleResponses();
    const html =
      '<div class="modal-head"><div><h2>Новый входящий отклик</h2><p>Один отклик проходит фильтр → дедупликацию → скоринг → задачу</p></div><button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      '<form id="form-response">' +
        '<div class="modal-body">' +
          '<div class="form-grid">' +
            '<div class="field"><label>Вакансия</label><select class="input" name="vacancyId">' +
              vacancies.map(v => '<option value="' + esc(v.id) + '"' + (v.id === preferred.id ? ' selected' : '') + '>' + esc(v.title) + (v.status === 'closed' ? ' (закрыта)' : '') + '</option>').join('') +
            '</select></div>' +
            '<div class="field"><label>Канал</label><select class="input" name="channel">' +
              Object.keys(E.SOURCES).map(code => '<option value="' + code + '"' + (code === 'site' ? ' selected' : '') + '>' + esc(channelLabel(code)) + '</option>').join('') +
            '</select></div>' +
            '<div class="field"><label>Получен</label><input class="input" type="datetime-local" name="receivedAt" value="' + toLocalInput(new Date()) + '"></div>' +
            '<div class="field"><label>Файл резюме (PDF, TXT, EML)</label><label class="file-drop" style="cursor:pointer;padding:9px"><strong>' + icon('upload') + ' Выбрать файл</strong><span>PDF / TXT / EML — текст подставится ниже</span><input type="file" id="resume-file" accept=".pdf,.txt,.md,.eml,.csv"></label></div>' +
            '<div class="field full"><label>Тема письма / сообщения</label><input class="input" name="subject" value="Отклик на вакансию «' + esc(preferred.title) + '»"></div>' +
            '<div class="field full"><label>Текст отклика или резюме</label><textarea class="input" id="resume-text" name="text" rows="10" placeholder="Вставьте текст письма или резюме. Контакты, опыт, инструменты и языки распознаются автоматически."></textarea><div class="hint">Минимум один контакт (телефон или email) и признаки резюме — иначе сообщение будет отсеяно как «Не резюме».</div></div>' +
          '</div>' +
          '<div class="form-section">' +
            '<div class="form-section-title">Проверить на примерах</div>' +
            '<div class="row wrap" style="gap:6px">' +
              samples.map(s => '<button type="button" class="btn btn-ghost btn-xs" data-action="sample-response" data-sample="' + esc(s.id) + '">' + esc(s.label) + '</button>').join('') +
            '</div>' +
            '<div class="criteria-note mt-12">Примеры используют первую открытую вакансию. Дубль проверяется по email → телефону → имени и фамилии.</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-foot"><span class="tiny muted">' + icon('spark') + ' Спам и рассылки отсеиваются до создания карточки</span><div class="spacer"></div>' +
          '<button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button>' +
          '<button type="submit" class="btn btn-primary">' + icon('check') + 'Обработать отклик</button>' +
        '</div>' +
      '</form>';
    openModal(html, 'lg');
    const text = $('#resume-text');
    if (text) text.focus();
  }

  async function submitResponse(form) {
    const fd = new FormData(form);
    const vacancy = findVacancy(fd.get('vacancyId'));
    if (!vacancy) { toast('Вакансия не найдена', 'Выберите вакансию из списка', 'error'); return; }
    const text = String(fd.get('text') || '').trim();
    if (!text) { toast('Нет текста отклика', 'Вставьте текст резюме или письма', 'warn'); return; }
    const channel = String(fd.get('channel') || 'email');
    const subject = String(fd.get('subject') || '');
    const receivedAt = fd.get('receivedAt') ? new Date(String(fd.get('receivedAt'))).toISOString() : new Date().toISOString();

    let aiResult = null;
    if (App.state.settings.aiEnabled && App.state.settings.aiKey) {
      showLoading('ИИ оценивает резюме по 10 критериям…');
      try {
        aiResult = await E.aiScore(vacancy, text, App.state.settings);
      } catch (err) {
        toast('ИИ недоступен', err.message + '. Применены правила.', 'warn');
      } finally {
        hideLoading();
      }
    }

    const fileName = form.dataset.fileName || '';
    const result = E.processResponse(vacancy, {
      channel, subject, text, receivedAt, fileName
    }, { aiResult });
    App.state.responses.push(result.response);
    persist();
    render();
    openResponseResult(result, vacancy);
  }

  function openResponseResult(result, vacancy) {
    const r = result.response;
    const c = result.candidate;
    const outcome = r.outcome;
    const stopped = outcome !== 'new' && outcome !== 'duplicate';
    const kind = outcome === 'new' ? 'green' : outcome === 'duplicate' ? 'blue' : outcome === 'spam' ? 'red' : outcome === 'newsletter' ? 'amber' : 'blue';
    const title = {
      new: 'Новый кандидат создан',
      duplicate: 'Дубликат: карточка не создана',
      spam: 'Спам отсеян',
      newsletter: 'Рассылка отсеяна',
      not_resume: 'Это не резюме'
    }[outcome] || 'Обработано';
    const subtitle = {
      new: 'Кандидат добавлен в карточку «' + vacancy.title + '» с баллом ' + r.score + ' из 100.',
      duplicate: 'Отклик присоединён к существующему кандидату: ' + r.candidateName + '. Новая карточка и новые задачи не создавались.',
      spam: 'Сообщение отсеяно до скоринга и до карточки: ' + r.reason,
      newsletter: 'Сообщение отсеяно до скоринга и до карточки: ' + r.reason,
      not_resume: 'Сообщение не содержит данных резюме, карточка кандидата не создана: ' + r.reason
    }[outcome] || '';

    const step = (num, state, head, text) =>
      '<div class="p-step ' + state + '"><span class="p-num">' + num + '</span><div class="p-body"><strong>' + esc(head) + '</strong><span>' + esc(text) + '</span></div></div>';

    let steps = step(1, 'blue', 'Отклик получен', channelLabel(r.channel) + ' · ' + E.formatDateTime(r.receivedAt));
    if (outcome === 'spam' || outcome === 'newsletter' || outcome === 'not_resume') {
      steps += step(2, 'red', 'Фильтр входящих: остановлено', r.reason) +
        step(3, '', 'Дедупликация не требуется', 'Карточка кандидата не создавалась') +
        step(4, '', 'Скоринг не запускался', 'Экономия обработки: отсеяно до 10 критериев') +
        step(5, '', 'Задачи не создавались', 'Рекрутер не получает задачу по мусорному отклику');
    } else if (outcome === 'duplicate') {
      const shortReply = result.classification && result.classification.outcome === 'not_resume';
      steps += step(2, 'green', shortReply ? 'Фильтр: короткий повторный отклик' : 'Фильтр входящих: это резюме', shortReply ? 'Данных для новой карточки мало, но контакт совпал с существующим кандидатом' : 'Есть контакты и признаки резюме') +
        step(3, 'blue', 'Найден дубль по признаку «' + esc(({ email: 'email', phone: 'телефон', name: 'имя + фамилия' })[r.matchedBy] || r.matchedBy) + '»', 'Источник «' + channelLabel(r.channel) + '» добавлен к существующему кандидату') +
        step(4, 'green', 'Балл сохранён', 'Балл кандидата: ' + r.score + ' / 100. Повторный скоринг не создаёт новую строку.') +
        step(5, 'blue', 'Задача не дублируется', 'У кандидата один набор задач, а не по задаче на каждый отклик');
    } else {
      const taskText = (c && c.tasks || []).map(t => taskLabel(t.type) + ' (до ' + E.formatDate(t.dueAt) + ')').join('; ');
      const crit = c ? c.criteria : [];
      steps += step(2, 'green', 'Фильтр входящих: это резюме', 'Есть контакты и признаки резюме') +
        step(3, 'green', 'Дублей не найдено', 'Создана одна карточка кандидата') +
        step(4, 'green', 'Скоринг по 10 критериям: ' + r.score + ' / 100', crit.filter(x => x.status === 'match').length + ' совпадений, ' + crit.filter(x => x.status === 'no').length + ' несовпадений, ' + crit.filter(x => x.status === 'unknown').length + ' без данных') +
        step(5, 'green', 'Задачи созданы', taskText || 'Задачи не требуются') +
        (c && c.missingContacts && c.missingContacts.length ? step(6, 'amber', 'Не хватает контакта: ' + c.missingContacts.join(', '), 'Добавлена задача «Запросить недостающий контакт»') : '');
    }

    const html =
      '<div class="modal-head"><div><h2>Результат обработки</h2><p>' + esc(vacancy.title) + '</p></div><button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
        '<div class="result-banner ' + kind + '">' +
          '<div class="result-ico">' + icon(outcome === 'new' ? 'check' : outcome === 'duplicate' ? 'users' : 'filter') + '</div>' +
          '<div><h3>' + esc(title) + '</h3><p>' + esc(subtitle) + '</p></div>' +
        '</div>' +
        '<div class="pipeline-steps">' + steps + '</div>' +
        (c ? '<div class="criteria-note">' + esc(c.fullName) + ' · балл ' + c.score + '/100 · источники: ' + esc(Exporter.sourcesLabel(c)) + '</div>' : '') +
      '</div>' +
      '<div class="modal-foot">' +
        '<button class="btn btn-ghost" data-action="close-modal">Закрыть</button>' +
        '<div class="spacer"></div>' +
        (c ? '<button class="btn btn-primary" data-action="open-candidate" data-vacancy="' + esc(vacancy.id) + '" data-candidate="' + esc(c.id) + '">Открыть карточку кандидата ' + icon('arrow') + '</button>' : '') +
      '</div>';
    openModal(html, 'lg');
  }

  /* ------------------------------------------------------------------ */
  /* Vacancy form                                                        */
  /* ------------------------------------------------------------------ */

  function openVacancyForm() {
    const templates = App.state.vacancies || [];
    const defaults = E.CRITERIA.map(c => ({ key: c.key, label: c.label, requirement: c.defaultReq }));
    const html =
      '<div class="modal-head"><div><h2>Новая вакансия</h2><p>Ровно 10 критериев. После создания карточки состав критериев фиксируется</p></div><button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      '<form id="form-vacancy">' +
        '<div class="modal-body">' +
          '<div class="form-grid">' +
            '<div class="field"><label>Название вакансии</label><input class="input" name="title" required placeholder="Например, Менеджер по продажам"></div>' +
            '<div class="field"><label>Отдел</label><input class="input" name="department" placeholder="Отдел продаж"></div>' +
            (templates.length ? '<div class="field full"><label>Скопировать критерии из существующей вакансии</label><select class="input" id="criteria-source"><option value="">— начать с шаблона по умолчанию —</option>' +
              templates.map(v => '<option value="' + esc(v.id) + '">' + esc(v.title) + '</option>').join('') + '</select><div class="hint">Требования можно отредактировать ниже под новую вакансию.</div></div>' : '') +
          '</div>' +
          '<div class="form-section">' +
            '<div class="form-section-title">10 критериев скоринга · по 10 баллов каждый</div>' +
            '<div class="criteria-form" id="criteria-form">' +
              defaults.map((c, i) => '<div class="criteria-input"><div class="c-name"><span class="c-num">' + (i + 1) + '</span>' + esc(c.label) + '</div>' +
                '<textarea name="criterion_' + i + '" data-key="' + esc(c.key) + '" required>' + esc(c.requirement) + '</textarea></div>').join('') +
            '</div>' +
            '<div class="criteria-note mt-12">Совпадение = 10 баллов, несовпадение = 0, нет данных = 0. Максимальный балл — 100. Комментарий формируется по каждому критерию отдельно.</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button><div class="spacer"></div>' +
          '<button type="submit" class="btn btn-primary">' + icon('plus') + 'Создать карточку</button></div>' +
      '</form>';
    openModal(html, 'lg');
    const source = $('#criteria-source');
    if (source) {
      source.addEventListener('change', () => {
        const v = findVacancy(source.value);
        const list = v ? v.criteria : defaults;
        $$('#criteria-form textarea').forEach((ta, i) => {
          const item = list[i];
          if (item) ta.value = item.requirement || item.defaultReq || '';
        });
      });
    }
  }

  function submitVacancy(form) {
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    if (!title) { toast('Укажите название', 'Название вакансии обязательно', 'warn'); return; }
    const criteria = E.CRITERIA.map((c, i) => ({
      key: c.key,
      label: c.label,
      requirement: String(fd.get('criterion_' + i) || c.defaultReq).trim()
    }));
    const vacancy = {
      id: E.uid('vac'),
      title,
      department: String(fd.get('department') || '').trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
      closedAt: null,
      criteria,
      candidates: [],
      templateVersion: 1
    };
    App.state.vacancies.push(vacancy);
    persist();
    closeModal();
    location.hash = '#/vacancy/' + vacancy.id;
    render();
    toast('Вакансия создана', title + ' · 10 критериев зафиксированы', 'success');
  }

  /* ------------------------------------------------------------------ */
  /* Candidate card                                                      */
  /* ------------------------------------------------------------------ */

  function openCandidateModal(vacancyId, candidateId) {
    const vacancy = findVacancy(vacancyId);
    const c = findCandidate(vacancy, candidateId);
    if (!vacancy || !c) { toast('Кандидат не найден', 'Возможно, карточка была изменена', 'error'); return; }
    const score = c.score || 0;
    const ring = score >= 50 ? '#12a150' : score >= 30 ? '#d97706' : '#d92d20';
    const status = (c.recruiter || {}).status || 'Не рассмотрен';
    const tasks = c.tasks || [];
    const open = tasks.filter(t => t.status === 'open');

    const critRows = (c.criteria || []).map(x => {
      const sym = x.status === 'match' ? '✓' : x.status === 'no' ? '✕' : '?';
      const txtCls = x.status === 'match' ? 'match-txt' : x.status === 'no' ? 'no-txt' : '';
      return '<div class="cr-item"><span class="cr-status ' + esc(x.status) + '">' + sym + '</span><div class="cr-body"><strong>' + esc(x.label) + '</strong><span class="' + txtCls + '">' + esc(x.comment) + '</span><span>Требование: ' + esc(x.requirement) + '</span></div></div>';
    }).join('');

    const taskRows = tasks.map(t => {
      const over = t.status === 'open' && isOverdue(t);
      return '<div class="task-chip' + (t.status === 'done' ? ' done' : '') + (over ? ' overdue' : '') + '">' +
        '<span class="t-type">' + esc(taskLabel(t.type)) + '</span>' +
        '<span class="badge ' + (t.status === 'done' ? 'b-green' : over ? 'b-red' : 'b-amber') + '">' + (t.status === 'done' ? 'выполнена' : over ? 'просрочена' : 'открыта') + '</span>' +
        '<span class="t-due">до ' + dateShort(t.dueAt) + '</span>' +
        (t.status === 'open' ? '<button class="btn btn-soft btn-xs" type="button" data-action="task-done" data-vacancy="' + esc(vacancy.id) + '" data-candidate="' + esc(c.id) + '" data-task="' + esc(t.id) + '">' + icon('check') + '</button>' : '') +
      '</div>';
    }).join('');

    const html =
      '<div class="modal-head" style="padding:0;border:0"><div class="candidate-head" style="flex:1;border-bottom:1px solid var(--line)">' +
        '<div class="avatar lg">' + esc(initials(c.fullName)) + '</div>' +
        '<div><h2>' + esc(c.fullName) + '</h2><div class="sub">' +
          '<span class="badge b-gray">' + esc(vacancy.title) + '</span>' +
          statusBadge(status) +
          (c.missingContacts && c.missingContacts.length ? '<span class="badge b-red">нет: ' + esc(c.missingContacts.join(', ')) + '</span>' : '') +
        '</div></div>' +
        '<div class="candidate-score"><div class="score-donut" style="--p:' + score + ';--ring-color:' + ring + '"><div><strong>' + score + '</strong><span>из 100</span></div></div></div>' +
        '<button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button>' +
      '</div></div>' +
      '<form id="form-candidate">' +
        '<input type="hidden" name="vacancyId" value="' + esc(vacancy.id) + '">' +
        '<input type="hidden" name="candidateId" value="' + esc(c.id) + '">' +
        '<div class="modal-body">' +
          '<div class="candidate-layout">' +
            '<div>' +
              '<h4 class="section-label">Комментарий по 10 критериям</h4>' +
              '<div class="criteria-results">' + critRows + '</div>' +
              '<div class="criteria-note mt-12">Балл = число совпадений × 10. Нет данных — 0 баллов, но кандидат не отсеивается автоматически.</div>' +
            '</div>' +
            '<div class="grid" style="gap:16px">' +
              '<div><h4 class="section-label">Данные кандидата</h4><div class="data-pills">' +
                dataPill('Телефон', c.phone || 'не указан') +
                dataPill('Email', c.email || 'не указан') +
                dataPill('Город', c.city || '—') +
                dataPill('Зарплата', c.salaryNumber ? E.formatMoney(c.salaryNumber) : (c.salary || '—')) +
                dataPill('График', c.schedule || '—') +
                dataPill('Опыт', c.experienceText || (c.experienceYears != null ? c.experienceYears + ' лет' : '—')) +
                dataPill('Источники', Exporter.sourcesLabel(c) || '—') +
                dataPill('Первый отклик', E.formatDate(c.firstResponseAt)) +
              '</div></div>' +
              '<div><h4 class="section-label">Задачи кандидата</h4><div class="task-chip-list">' + (taskRows || '<div class="task-empty" style="padding:14px">Задач нет</div>') + '</div>' +
                (open.length ? '<div class="tiny muted mt-8">Открытых задач: ' + open.length + '</div>' : '') + '</div>' +
              '<div class="criteria-note">Поля ниже — зона рекрутера. ИИ и повторные отклики их не перезаписывают.</div>' +
            '</div>' +
          '</div>' +
          '<div class="form-section">' +
            '<div class="form-section-title">Решение рекрутера</div>' +
            '<div class="form-grid">' +
              '<div class="field"><label>Статус</label><select class="input" name="status">' +
                E.RECRUITER_STATUSES.map(s => '<option value="' + esc(s) + '"' + (s === status ? ' selected' : '') + '>' + esc(s) + '</option>').join('') +
              '</select></div>' +
              '<div class="field"><label>Собеседование</label><input class="input" type="datetime-local" name="interviewAt" value="' + (c.recruiter && c.recruiter.interviewAt ? toLocalInput(c.recruiter.interviewAt) : '') + '"></div>' +
              '<div class="field full"><label>Купленные контакты</label><input class="input" name="purchasedContacts" value="' + esc((c.recruiter && c.recruiter.purchasedContacts) || '') + '" placeholder="Например, телефон с hh.ru: +7 …"></div>' +
              '<div class="field full"><label>Заметки рекрутера</label><textarea class="input" name="notes" rows="3" placeholder="Итог звонка, договорённости, следующий шаг…">' + esc((c.recruiter && c.recruiter.notes) || '') + '</textarea></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-foot">' +
          '<button type="button" class="btn btn-ghost" data-action="close-modal">Отмена</button>' +
          '<div class="spacer"></div>' +
          '<button type="submit" class="btn btn-primary">' + icon('check') + 'Сохранить карточку</button>' +
        '</div>' +
      '</form>';
    openModal(html, 'xl');
    App.modal = 'candidate';
  }

  function dataPill(label, value) {
    return '<div class="data-pill"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
  }

  function submitCandidate(form) {
    const fd = new FormData(form);
    const vacancy = findVacancy(fd.get('vacancyId'));
    const c = findCandidate(vacancy, fd.get('candidateId'));
    if (!vacancy || !c) { toast('Кандидат не найден', 'Обновите страницу', 'error'); return; }
    c.recruiter = c.recruiter || {};
    const status = String(fd.get('status') || 'Не рассмотрен');
    if (c.recruiter.status !== status) {
      c.recruiter.status = status;
      c.recruiter.statusChangedAt = new Date().toISOString();
    }
    const interview = String(fd.get('interviewAt') || '');
    c.recruiter.interviewAt = interview ? new Date(interview).toISOString() : null;
    c.recruiter.purchasedContacts = String(fd.get('purchasedContacts') || '').trim();
    c.recruiter.notes = String(fd.get('notes') || '').trim();
    c.updatedAt = new Date().toISOString();
    persist();
    closeModal();
    render();
    toast('Карточка сохранена', c.fullName + ' · статус «' + status + '»', 'success');
  }

  /* ------------------------------------------------------------------ */
  /* Actions: export, statuses, tasks, report, confirm                   */
  /* ------------------------------------------------------------------ */

  function openResponseModal(responseId) {
    const r = (App.state.responses || []).find(x => x.id === responseId);
    if (!r) { toast('Отклик не найден', 'Возможно, данные были сброшены', 'error'); return; }
    const vacancy = findVacancy(r.vacancyId);
    const candidate = findCandidate(vacancy, r.candidateId);
    const kind = r.outcome === 'new' ? 'green' : r.outcome === 'duplicate' ? 'blue' : r.outcome === 'spam' ? 'red' : r.outcome === 'newsletter' ? 'amber' : 'blue';
    const html =
      '<div class="modal-head"><div><h2>' + esc(r.subject || 'Входящий отклик') + '</h2><p>' + esc(r.vacancyTitle) + ' · ' + esc(E.formatDateTime(r.receivedAt)) + '</p></div><button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' +
        '<div class="row wrap" style="gap:6px;margin-bottom:12px">' +
          sourceBadge(r.channel, true) + outcomeBadge(r.outcome) +
          (r.score == null ? '' : scoreBadge(r.score)) +
          (r.fileName ? '<span class="badge b-gray">' + esc(r.fileName) + '</span>' : '') +
        '</div>' +
        (r.reason ? '<div class="result-banner ' + kind + '" style="margin-bottom:14px"><div class="result-ico">' + icon('filter') + '</div><div><h3>' + esc(Exporter.outcomeLabel(r.outcome)) + '</h3><p>' + esc(r.reason) + '</p></div></div>' : '') +
        '<h4 class="section-label">Текст отклика</h4>' +
        '<pre style="margin:0;white-space:pre-wrap;word-break:break-word;background:#fbfcfe;border:1px solid var(--line);border-radius:10px;padding:14px;font-family:inherit;font-size:12px;line-height:1.55;max-height:380px;overflow:auto">' + esc(r.rawText || '—') + '</pre>' +
        (candidate ? '<div class="criteria-note mt-12">Кандидат в карточке: <strong>' + esc(candidate.fullName) + '</strong> · балл ' + candidate.score + ' / 100 · источники: ' + esc(Exporter.sourcesLabel(candidate)) + '</div>' :
          '<div class="criteria-note mt-12">Карточка кандидата не создавалась: отклик отсеян до скоринга.</div>') +
      '</div>' +
      '<div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">Закрыть</button><div class="spacer"></div>' +
        (candidate ? '<button class="btn btn-primary" data-action="open-candidate" data-vacancy="' + esc(r.vacancyId) + '" data-candidate="' + esc(candidate.id) + '">Карточка кандидата ' + icon('arrow') + '</button>' : '') +
      '</div>';
    openModal(html, 'lg');
  }

  function exportVacancy(vacancyId, template) {    const vacancy = findVacancy(vacancyId);
    if (!vacancy) { toast('Вакансия не найдена', 'Не удалось сформировать Excel', 'error'); return; }
    const ok = Exporter.exportVacancy(App.state, vacancy, { template: !!template });
    if (ok) toast(template ? 'Шаблон скачан' : 'Карточка выгружена', template ? 'Пустой шаблон с 10 критериями' : vacancy.title + ' · Excel', 'success');
    else toast('Excel недоступен', 'Библиотека SheetJS не загрузилась — выгружен CSV', 'warn');
  }

  function exportArchive() {
    const list = filteredResponses();
    if (!list.length) {
      toast('В выборке нет откликов', 'Измените период или условия отбора', 'warn');
      return;
    }
    const from = App.inboxDateFrom || 'all';
    const to = App.inboxDateTo || E.isoDate(new Date());
    const ok = Exporter.exportArchive(list, from + '_' + to);
    toast(ok ? 'Архив выгружен' : 'Архив сохранён как CSV', list.length + ' откликов · ' + (App.inboxDateFrom || App.inboxDateTo ? 'выбранный период' : 'всё время'), ok ? 'success' : 'warn');
  }

  function toggleVacancyStatus(vacancyId) {
    const vacancy = findVacancy(vacancyId);
    if (!vacancy) return;
    if (vacancy.status === 'open') {
      vacancy.status = 'closed';
      vacancy.closedAt = new Date().toISOString();
      toast('Вакансия закрыта', vacancy.title, 'success');
    } else {
      vacancy.status = 'open';
      vacancy.closedAt = null;
      toast('Вакансия открыта', vacancy.title, 'success');
    }
    persist();
    render();
  }

  function markTaskDone(vacancyId, candidateId, taskId) {
    const vacancy = findVacancy(vacancyId);
    const c = findCandidate(vacancy, candidateId);
    if (!c) return;
    const task = (c.tasks || []).find(t => t.id === taskId);
    if (!task) return;
    task.status = 'done';
    task.doneAt = new Date().toISOString();
    persist();
    render();
    if (App.modal === 'candidate') openCandidateModal(vacancyId, candidateId);
    toast('Задача выполнена', taskLabel(task.type) + ' · ' + c.fullName, 'success');
  }

  function downloadReport() {
    const report = buildReport();
    const ok = Exporter.exportReport(App.state, report);
    App.state.settings.lastReportWeek = E.isoDate(new Date(report.period.start));
    persist();
    toast(ok ? 'Отчёт скачан' : 'Отчёт сохранён как CSV', (ok ? 'Excel' : 'CSV') + ' · период ' + report.period.label, ok ? 'success' : 'warn');
    return report;
  }

  function sendReport() {
    const report = downloadReport();
    const rows = Exporter.reportRows(report);
    const body = [
      'Здравствуйте!',
      '',
      'Отчёт по отбору кандидатов за период ' + report.period.label + '.',
      '',
      rows.map((r, i) => (i + 1) + '. ' + r[0] + ': ' + r[1] + (r[2] ? ' (' + r[2] + ')' : '')).join('\n'),
      '',
      'Отсев: спам — ' + report.spam + ', рассылки — ' + report.newsletters + ', не резюме — ' + report.notResume + ', дубли — ' + report.duplicates + '.',
      '',
      'Excel-файл приложен к письму (скачан автоматически).',
      '',
      App.state.settings.recruiterName || ''
    ].join('\n');
    const subject = 'Отчёт по отбору кандидатов · ' + report.period.label;
    const mailto = 'mailto:' + (App.state.settings.reportEmail || '') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    try { window.location.href = mailto; } catch (e) { /* ignore */ }
    toast('Письмо сформировано', 'Excel скачан. Прикрепите файл в почтовом клиенте.', 'success');
  }

  function sendTestEmail() {
    const mailto = 'mailto:' + (App.state.settings.reportEmail || '') + '?subject=' + encodeURIComponent('OtborPRO: проверка связи') + '&body=' + encodeURIComponent('Тестовое письмо из OtborPRO. Автоматическая отправка через SMTP в этой версии не подключена.');
    window.location.href = mailto;
  }

  function openConfirm(title, text, label, kind, danger) {
    const html =
      '<div class="modal-head"><div><h2>' + esc(title) + '</h2><p>Подтвердите действие</p></div><button class="icon-btn close" data-action="close-modal" aria-label="Закрыть">' + icon('close') + '</button></div>' +
      '<div class="modal-body"><p style="margin:0;font-size:13px">' + esc(text) + '</p></div>' +
      '<div class="modal-foot"><button class="btn btn-ghost" data-action="close-modal">Отмена</button><div class="spacer"></div>' +
        '<button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-action="confirm" data-kind="' + esc(kind) + '">' + esc(label) + '</button></div>';
    openModal(html);
  }

  function confirmAction(kind) {
    if (kind === 'reset-demo') {
      App.state = Store.resetDemo();
      App.scheduleToastShown = false;
      closeModal();
      location.hash = '#/';
      App.reportWeek = E.preferredReportWeek(new Date());
      render();
      toast('Демо-данные загружены', 'Обработано через реальный конвейер отбора', 'success');
    } else if (kind === 'clear-all') {
      App.state = Store.clearAll();
      closeModal();
      location.hash = '#/';
      render();
      toast('Все данные очищены', 'Можно начать с пустой системы', 'success');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Files, samples, settings                                            */
  /* ------------------------------------------------------------------ */

  function fillSample(sampleId) {
    const sample = Store.sampleResponses().find(s => s.id === sampleId);
    if (!sample) return;
    const form = $('#form-response');
    if (!form) return;
    const channel = form.querySelector('[name="channel"]');
    const subject = form.querySelector('[name="subject"]');
    const text = $('#resume-text');
    if (channel) channel.value = sample.channel;
    if (subject) subject.value = sample.subject;
    if (text) { text.value = sample.text; text.focus(); }
    form.dataset.fileName = '';
    toast('Пример подставлен', sample.label, 'success');
  }

  function loadFileIntoTextarea(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const form = input.closest('form');
    if (form) form.dataset.fileName = file.name;
    const name = file.name.toLowerCase();
    const textarea = $('#resume-text');
    if (!textarea) return;

    if (name.endsWith('.pdf')) {
      readPdf(file).then(text => {
        textarea.value = text;
        toast('PDF распознан', file.name + ' · ' + text.length + ' символов', 'success');
      }).catch(err => {
        toast('Не удалось прочитать PDF', err.message, 'error');
      });
      return;
    }
    if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.eml') || name.endsWith('.csv')) {
      const reader = new FileReader();
      reader.onload = () => {
        let text = String(reader.result || '');
        if (name.endsWith('.eml')) {
          const split = text.indexOf('\n\n');
          if (split > 0) text = text.slice(split).trim();
          text = decodeMime(text);
        }
        textarea.value = text;
        toast('Файл прочитан', file.name, 'success');
      };
      reader.onerror = () => toast('Ошибка чтения', file.name, 'error');
      reader.readAsText(file, 'utf-8');
      return;
    }
    toast('Формат не поддерживается', 'Загрузите PDF, TXT или EML. DOCX сохраните как PDF.', 'warn');
  }

  function decodeMime(text) {
    return text
      .replace(/=\r?\n/g, '')
      .replace(/=D0=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt('D0' + h, 16)))
      .replace(/=D1=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt('D1' + h, 16)))
      .replace(/=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
  }

  function readPdf(file) {
    return new Promise((resolve, reject) => {
      const pdfjs = window.pdfjsLib;
      if (!pdfjs) { reject(new Error('Библиотека PDF.js не загрузилась')); return; }
      try { pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; } catch (e) { /* ignore */ }
      showLoading('Извлекаем текст из PDF…');
      const reader = new FileReader();
      reader.onload = () => {
        const task = pdfjs.getDocument({ data: new Uint8Array(reader.result) });
        task.promise.then(async pdf => {
          let out = '';
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            out += content.items.map(item => item.str).join(' ') + '\n';
          }
          hideLoading();
          resolve(out.trim());
        }).catch(err => {
          hideLoading();
          reject(err);
        });
      };
      reader.onerror = () => { hideLoading(); reject(new Error('Не удалось прочитать файл')); };
      reader.readAsArrayBuffer(file);
    });
  }

  function importBackupFile(file) {
    if (!file) return;
    Exporter.importBackup(file).then(state => {
      App.state = state;
      Store.save(App.state);
      App.reportWeek = E.preferredReportWeek(new Date());
      render();
      toast('Резервная копия загружена', 'Вакансий: ' + App.state.vacancies.length + ' · откликов: ' + App.state.responses.length, 'success');
    }).catch(err => toast('Импорт не удался', err.message, 'error'));
  }

  function submitSettings(form) {    const fd = new FormData(form);
    const s = App.state.settings;
    s.company = String(fd.get('company') || '').trim();
    s.recruiterName = String(fd.get('recruiterName') || '').trim();
    s.recruiterEmail = String(fd.get('recruiterEmail') || '').trim();
    s.reportEmail = String(fd.get('reportEmail') || '').trim();
    s.aiEnabled = form.querySelector('#ai-enabled').checked;
    s.aiEndpoint = String(fd.get('aiEndpoint') || '').trim();
    s.aiModel = String(fd.get('aiModel') || '').trim();
    s.aiKey = String(fd.get('aiKey') || '').trim();
    persist();
    render();
    toast('Настройки сохранены', s.aiEnabled && s.aiKey ? 'ИИ-скоринг включён' : 'Работает движок правил', 'success');
  }

})();
