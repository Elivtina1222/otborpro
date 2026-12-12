/*
 * OtborPRO — Excel export (SheetJS).
 * Produces the per-vacancy card, the Monday report and a JSON backup.
 */
(function (global) {
  'use strict';

  const E = global.Engine;

  function hasXLSX() { return typeof global.XLSX !== 'undefined'; }

  function sanitize(name) {
    return String(name || 'file').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 80);
  }

  function setCols(ws, widths) {
    ws['!cols'] = widths.map(w => ({ wch: w }));
  }

  function addSheet(wb, name, rows, widths) {
    const ws = global.XLSX.utils.aoa_to_sheet(rows);
    if (widths) setCols(ws, widths);
    ws['!autofilter'] = rows.length > 1 ? { ref: global.XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: Math.max(0, (rows[0] || []).length - 1), r: rows.length - 1 } }) } : undefined;
    global.XLSX.utils.book_append_sheet(wb, ws, name);
    return ws;
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
  }

  function writeWorkbook(wb, filename) {
    if (hasXLSX()) {
      global.XLSX.writeFile(wb, filename, { compression: true });
      return true;
    }
    return false;
  }

  function criteriaCell(candidate, key) {
    const item = (candidate.criteria || []).find(c => c.key === key);
    if (!item) return 'нет данных';
    const prefix = item.status === 'match' ? 'да' : item.status === 'no' ? 'нет' : 'нет данных';
    return prefix + ' — ' + item.detail;
  }

  function sourcesLabel(candidate) {
    return (candidate.sources || []).map(s => (E.SOURCES[s] || {}).label || s).join(', ');
  }

  function tasksLabel(candidate) {
    return (candidate.tasks || []).map(t => (E.TASKS[t.type] || {}).label || t.type).join('; ');
  }

  function tasksStatusLabel(candidate) {
    return (candidate.tasks || []).map(t => ((E.TASKS[t.type] || {}).label || t.type) + ' — ' + (t.status === 'done' ? 'выполнена' : 'открыта')).join('; ');
  }

  function exportVacancy(state, vacancy, options) {
    const opts = options || {};
    if (!hasXLSX()) {
      exportVacancyCsv(vacancy);
      return false;
    }
    const wb = global.XLSX.utils.book_new();
    const candidates = opts.template ? [] : (vacancy.candidates || []);

    const meta = [
      ['КАРТОЧКА ВАКАНСИИ', vacancy.title],
      ['Отдел', vacancy.department || ''],
      ['Статус вакансии', vacancy.status === 'open' ? 'Открыта' : 'Закрыта'],
      ['Дата открытия', E.formatDate(vacancy.createdAt)],
      ['Критериев в шаблоне', 10],
      ['Кандидатов в карточке', candidates.length],
      ['Сформировано', E.formatDateTime(new Date().toISOString())],
      [],
      ['№', 'Критерий скоринга', 'Требование вакансии', 'Вес, баллов']
    ];
    (vacancy.criteria || E.CRITERIA).forEach((c, i) => {
      meta.push([i + 1, c.label, c.requirement, 10]);
    });
    addSheet(wb, 'Вакансия', meta, [8, 34, 70, 14]);

    const header = ['№', 'ФИО', 'Телефон', 'Email', 'Город', 'Зарплатные ожидания', 'График',
      'Профильное образование', 'Опыт в подобной должности', 'Опыт руководства коллективом',
      'Владение проф. инструментами', 'Владение языками', 'Умение работы с нейросетями',
      'Дополнительное образование', 'Источник(и) отклика', 'Дата первого отклика',
      'Балл 0–100', 'Комментарий ИИ (10 критериев)', 'Тип задачи', 'Статус задачи',
      'Статус рекрутера', 'Заметки рекрутера', 'Купленные контакты', 'Недостающие контакты'];
    const rows = [header];
    candidates.forEach((c, i) => {
      rows.push([
        i + 1,
        c.fullName,
        c.phone || '—',
        c.email || '—',
        c.city || '—',
        c.salary ? E.formatMoney(c.salaryNumber || c.salary) : '—',
        c.schedule || '—',
        criteriaCell(c, 'education'),
        criteriaCell(c, 'experience'),
        criteriaCell(c, 'management'),
        criteriaCell(c, 'tools'),
        criteriaCell(c, 'languages'),
        criteriaCell(c, 'ai'),
        criteriaCell(c, 'additional'),
        sourcesLabel(c),
        E.formatDate(c.firstResponseAt),
        c.score,
        c.aiComment,
        tasksLabel(c) || '—',
        tasksStatusLabel(c) || '—',
        (c.recruiter && c.recruiter.status) || '—',
        (c.recruiter && c.recruiter.notes) || '',
        (c.recruiter && c.recruiter.purchasedContacts) || '',
        (c.missingContacts || []).join(', ') || '—'
      ]);
    });
    addSheet(wb, 'Кандидаты', rows, [5, 28, 18, 26, 16, 18, 24, 34, 34, 30, 32, 24, 28, 32, 20, 14, 10, 70, 34, 40, 26, 32, 26, 20]);

    const taskRows = [['Кандидат', 'Вакансия', 'Тип задачи', 'Дата создания', 'Срок', 'Статус', 'Приоритет', 'Недостающий контакт']];
    candidates.forEach(c => {
      (c.tasks || []).forEach(t => {
        taskRows.push([
          c.fullName, vacancy.title,
          (E.TASKS[t.type] || {}).label || t.type,
          E.formatDate(t.createdAt), E.formatDate(t.dueAt),
          t.status === 'done' ? 'Выполнена' : 'Открыта',
          t.priority === 1 ? 'Высокий' : 'Обычный',
          (t.missing || []).join(', ')
        ]);
      });
    });
    addSheet(wb, 'Задачи', taskRows, [28, 26, 34, 14, 14, 14, 12, 22]);

    const respRows = [['Дата', 'Канал', 'Тема', 'Результат', 'Причина / признак', 'Кандидат', 'Балл', 'Файл']];
    (state.responses || []).filter(r => r.vacancyId === vacancy.id).sort((a, b) => new Date(b.receivedAt) - new Date(a.receivedAt)).forEach(r => {
      respRows.push([
        E.formatDateTime(r.receivedAt), (E.SOURCES[r.channel] || {}).label || r.channel,
        r.subject, outcomeLabel(r.outcome), r.reason, r.candidateName || '—',
        r.score == null ? '' : r.score, r.fileName || ''
      ]);
    });
    addSheet(wb, 'Входящие', respRows, [18, 14, 46, 18, 70, 28, 8, 24]);

    const filename = 'Карточка_' + sanitize(vacancy.title) + (opts.template ? '_шаблон' : '') + '.xlsx';
    const ok = writeWorkbook(wb, filename);
    if (!ok) exportVacancyCsv(vacancy);
    return ok;
  }

  function outcomeLabel(outcome) {
    return {
      new: 'Новый кандидат',
      duplicate: 'Дубликат',
      spam: 'Спам',
      newsletter: 'Рассылка',
      not_resume: 'Не резюме'
    }[outcome] || outcome;
  }

  function exportVacancyCsv(vacancy) {
    const header = ['ФИО', 'Телефон', 'Email', 'Город', 'Балл', 'Статус рекрутера', 'Комментарий ИИ'];
    const rows = [header].concat((vacancy.candidates || []).map(c => [
      c.fullName, c.phone, c.email, c.city, c.score,
      (c.recruiter && c.recruiter.status) || '',
      (c.aiComment || '').replace(/\n/g, ' | ')
    ]));
    downloadCsv('Карточка_' + sanitize(vacancy.title) + '.csv', rows);
  }

  function downloadCsv(filename, rows) {
    const csv = '\uFEFF' + rows.map(row => row.map(cell => '"' + String(cell == null ? '' : cell).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
  }

  function exportReport(state, report) {
    if (!hasXLSX()) {
      const rows = [['Показатель', 'Значение']].concat(reportRows(report));
      downloadCsv('Отчёт_за_неделю.csv', rows);
      return false;
    }
    const wb = global.XLSX.utils.book_new();

    const rows = [
      ['ОТЧЁТ РУКОВОДИТЕЛЮ ПО ОТБОРУ КАНДИДАТОВ'],
      ['Период', report.period.label + ' (пн–вс включительно)'],
      ['Компания', state.settings.company || ''],
      ['Сформировано', E.formatDateTime(new Date().toISOString())],
      [],
      ['№', 'Показатель', 'Значение', 'Комментарий']
    ];
    reportRows(report).forEach((r, i) => rows.push([i + 1, r[0], r[1], r[2] || '']));
    rows.push([]);
    rows.push(['ОТСЕВ', '', '', '']);
    rows.push(['Спам', report.spam, '', 'Отсеян до скоринга и карточки']);
    rows.push(['Рассылки', report.newsletters, '', 'Отсеяны до скоринга и карточки']);
    rows.push(['Не резюме', report.notResume, '', 'Вопросы и сообщения без данных резюме']);
    rows.push(['Дубли', report.duplicates, '', 'Присоединены к существующим кандидатам']);
    addSheet(wb, 'Отчёт', rows, [6, 46, 16, 64]);

    const per = [['Вакансия', 'Статус', 'Откликов', 'Резюме', 'Новых', 'Дублей', 'Сильных (≥50)', 'Собеседований', 'Нехватка']];
    report.perVacancy.forEach(v => per.push([
      v.title, v.status === 'open' ? 'Открыта' : 'Закрыта', v.responses, v.resumes,
      v.newCandidates, v.duplicates, v.strong, v.interviews, v.shortage ? 'ДА' : 'нет'
    ]));
    addSheet(wb, 'По вакансиям', per, [34, 12, 10, 10, 10, 10, 14, 14, 12]);

    const interviews = [['Кандидат', 'Вакансия', 'Дата и время собеседования', 'Статус']];
    (report.interviewList || []).forEach(x => interviews.push([
      x.name, x.vacancy, x.at ? E.formatDateTime(x.at) : 'дата не назначена', 'Назначено'
    ]));
    addSheet(wb, 'Собеседования', interviews, [28, 30, 26, 14]);

    const src = [['Источник', 'Кандидатов', 'Собеседований', 'Конверсия, %']];
    report.conversions.forEach(s => src.push([s.label, s.candidates, s.interviews, s.rate]));
    addSheet(wb, 'Источники', src, [22, 14, 16, 16]);

    const all = [['Вакансия', 'Кандидат', 'Балл', 'Источники', 'Дата первого отклика', 'Статус рекрутера', 'Собеседование']];
    state.vacancies.forEach(v => (v.candidates || []).forEach(c => all.push([
      v.title, c.fullName, c.score, sourcesLabel(c), E.formatDate(c.firstResponseAt),
      (c.recruiter && c.recruiter.status) || '', c.recruiter && c.recruiter.interviewAt ? E.formatDateTime(c.recruiter.interviewAt) : ''
    ])));
    addSheet(wb, 'Кандидаты', all, [30, 28, 8, 20, 16, 28, 20]);

    const ok = writeWorkbook(wb, 'Отчёт_руководителю_' + E.isoDate(new Date(report.period.end)) + '.xlsx');
    if (!ok) downloadCsv('Отчёт_за_неделю.csv', [['Показатель', 'Значение']].concat(reportRows(report)));
    return ok;
  }

  function reportRows(report) {
    const byVac = (list) => list.filter(x => x.value).map(x => x.title + ': ' + x.value).join('; ') || '—';
    return [
      ['Открытых вакансий', report.openVacancies, ''],
      ['Резюме по вакансиям', report.resumes.total, byVac(report.resumes.byVacancy)],
      ['Новых кандидатов', report.newCandidates, 'Дублей: ' + report.duplicates],
      ['Сильных кандидатов (балл ≥ 50)', report.strong.total, byVac(report.strong.byVacancy)],
      ['Нехватка по вакансиям', report.shortages.length, report.shortages.length ? report.shortages.join('; ') : 'Нехватки нет'],
      ['Откликов по вакансиям', report.responses.total, byVac(report.responses.byVacancy)],
      ['Лучшая конверсия в «Собеседование»', report.bestSource ? report.bestSource.label + ' — ' + report.bestSource.rate + '%' : '—', report.conversions.map(c => c.label + ': ' + c.rate + '%').join('; ')],
      ['Собеседований назначено', report.interviews,
        (report.interviewList || []).map(x => x.name + ' — ' + (x.at ? E.formatDateTime(x.at) : 'дата не назначена') + ' (' + x.vacancy + ')').join('; ') || '—']
    ];
  }

  function exportArchive(responses, periodLabel) {
    const header = ['Дата и время', 'Канал', 'Тема', 'Кандидат', 'Вакансия', 'Результат', 'Балл', 'Причина', 'Файл'];
    const rows = [header].concat((responses || []).map(r => [
      E.formatDateTime(r.receivedAt),
      (E.SOURCES[r.channel] || {}).label || r.channel || '',
      r.subject || '',
      r.candidateName || '',
      r.vacancyTitle || '',
      outcomeLabel(r.outcome),
      r.score == null ? '' : r.score,
      r.reason || '',
      r.fileName || ''
    ]));
    const filename = 'Архив_откликов_' + sanitize(periodLabel || E.isoDate(new Date()));
    if (!hasXLSX()) {
      downloadCsv(filename + '.csv', rows);
      return false;
    }
    const wb = global.XLSX.utils.book_new();
    addSheet(wb, 'Архив откликов', rows, [20, 14, 42, 26, 30, 18, 8, 46, 22]);
    return writeWorkbook(wb, filename + '.xlsx');
  }

  function exportBackup(state) {
    const payload = JSON.stringify(state, null, 2);
    download(new Blob([payload], { type: 'application/json' }), 'otborpro_backup_' + E.isoDate(new Date()) + '.json');
  }

  function importBackup(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const state = JSON.parse(reader.result);
          if (!state || !Array.isArray(state.vacancies) || !Array.isArray(state.responses)) {
            throw new Error('Файл не похож на резервную копию OtborPRO');
          }
          resolve(state);
        } catch (e) { reject(e); }
      };
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.readAsText(file);
    });
  }

  global.Exporter = { exportVacancy, exportArchive, exportReport, exportBackup, importBackup, reportRows, downloadCsv, outcomeLabel, sourcesLabel, tasksLabel };
})(window);
