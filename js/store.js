/*
 * OtborPRO — persistence and demo data.
 * State lives in localStorage; every change is saved immediately.
 */
(function (global) {
  'use strict';

  const ENGINE = global.Engine;
  const STORAGE_KEY = 'otborpro_state_v2';
  let memoryState = null;

  function newId(prefix) { return ENGINE.uid(prefix); }

  function criterionSet(reqMap) {
    return ENGINE.CRITERIA.map(c => ({
      key: c.key,
      label: c.label,
      requirement: (reqMap && reqMap[c.key]) || c.defaultReq
    }));
  }

  const VACANCY_REQS = {
    sales: {
      education: 'Высшее профильное образование (продажи, маркетинг, менеджмент)',
      experience: 'Опыт от 3 лет в B2B-продажах, менеджер по продажам',
      management: 'Опыт руководства командой от 3 человек',
      tools: 'Excel, Bitrix24, 1С',
      languages: 'Английский язык уровня B1 и выше',
      ai: 'Практический опыт работы с нейросетями (ChatGPT, Midjourney)',
      additional: 'Профильные курсы по продажам или переговорам',
      location: 'Москва или Московская область',
      salary: 'до 150 000 ₽',
      schedule: 'Полный день, 5/2, офис / гибрид'
    },
    marketing: {
      education: 'Высшее образование: маркетинг, аналитика или экономика',
      experience: 'Опыт от 2 лет в маркетинге или аналитике',
      management: 'Опыт координации проектной команды',
      tools: 'Excel, SQL, Google Analytics, Power BI',
      languages: 'Английский язык уровня B2 и выше',
      ai: 'Опыт применения нейросетей в аналитике и маркетинге',
      additional: 'Курсы по аналитике, маркетингу или данным',
      location: 'Москва или Московская область',
      salary: 'до 180 000 ₽',
      schedule: 'Полный день, 5/2, гибрид'
    },
    hr: {
      education: 'Высшее образование: HR, психология или менеджмент',
      experience: 'Опыт от 2 лет в рекрутменте, IT-подбор',
      management: 'Опыт наставничества и координации команды',
      tools: 'Excel, Huntflow, LinkedIn, Telegram',
      languages: 'Английский язык уровня B1 и выше',
      ai: 'Использование нейросетей в подборе персонала',
      additional: 'Курсы по рекрутменту или HR-аналитике',
      location: 'Москва или Московская область',
      salary: 'до 130 000 ₽',
      schedule: 'Полный день, 5/2, офис'
    },
    accountant: {
      education: 'Высшее образование: бухгалтерия, финансы, экономика',
      experience: 'Опыт от 3 лет главным бухгалтером',
      management: 'Опыт руководства бухгалтерией',
      tools: '1С, Excel, Контур',
      languages: 'Английский язык уровня A2 и выше',
      ai: 'Использование нейросетей в работе',
      additional: 'Курсы повышения квалификации или аттестат',
      location: 'Москва или Московская область',
      salary: 'до 160 000 ₽',
      schedule: 'Полный день, 5/2, офис'
    },
    design: {
      education: 'Высшее образование: дизайн или смежное направление',
      experience: 'Опыт от 3 лет продуктовым или UI/UX-дизайнером',
      management: 'Опыт руководства дизайн-командой',
      tools: 'Figma, Photoshop, After Effects',
      languages: 'Английский язык уровня B2 и выше',
      ai: 'Опыт работы с Midjourney и другими AI-инструментами',
      additional: 'Курсы по продуктовому дизайну',
      location: 'Москва или удалённо',
      salary: 'до 200 000 ₽',
      schedule: 'Удалёнка или гибрид'
    }
  };

  const DETAILS = {
    sales: {
      education: 'высшее, РЭУ им. Плеханова, маркетинг и продажи',
      experience: '6 лет, менеджер по продажам B2B',
      management: 'руководил командой из 5 человек',
      tools: 'Excel, Bitrix24, 1С',
      languages: 'английский B2',
      ai: 'использую ChatGPT и Midjourney для подготовки КП',
      additional: 'курс «B2B-продажи и переговоры», 2024',
      salary: '140 000'
    },
    marketing: {
      education: 'высшее, НИУ ВШЭ, маркетинг и аналитика',
      experience: '4 года, маркетолог-аналитик',
      management: 'координировал проектную команду из 4 человек',
      tools: 'Excel, SQL, Google Analytics, Power BI',
      languages: 'английский B2',
      ai: 'применяю нейросети для анализа данных и гипотез',
      additional: 'курс «Продуктовая аналитика», 2025',
      salary: '170 000'
    },
    hr: {
      education: 'высшее, МГУ, психология и управление персоналом',
      experience: '3 года, IT-рекрутер',
      management: 'наставник для двух младших рекрутеров, координировал команду',
      tools: 'Excel, Huntflow, LinkedIn, Telegram',
      languages: 'английский B1',
      ai: 'использую нейросети для скрининга резюме',
      additional: 'курс «IT-рекрутмент», 2024',
      salary: '120 000'
    },
    accountant: {
      education: 'высшее, Финансовый университет, бухгалтерский учёт и финансы',
      experience: '6 лет, главный бухгалтер',
      management: 'руководил бухгалтерией из 4 человек',
      tools: '1С, Excel, Контур',
      languages: 'английский A2',
      ai: 'использую нейросети для проверки документов',
      additional: 'аттестат профессионального бухгалтера, 2023',
      salary: '150 000'
    },
    design: {
      education: 'высшее, Школа дизайна НИУ ВШЭ, дизайн',
      experience: '5 лет, продуктовый дизайнер',
      management: 'руководил дизайн-командой из 3 человек',
      tools: 'Figma, Photoshop, After Effects',
      languages: 'английский B2',
      ai: 'использую Midjourney для концептов',
      additional: 'курс «Продуктовый дизайн», 2024',
      salary: '190 000'
    }
  };

  /**
   * Build a readable resume text with the requested criteria matched.
   * Anything not in `match` becomes an explicit "no" or is omitted (unknown).
   */
  function makeResume(vacancyKey, p) {
    const detail = Object.assign({}, DETAILS[vacancyKey], p.detail || {});
    const match = p.match || [];
    const unknown = p.unknown || [];
    const has = k => match.includes(k);
    const skip = k => unknown.includes(k);
    const reqMap = VACANCY_REQS[vacancyKey] || {};
    const lines = ['Резюме', 'ФИО: ' + p.name];
    lines.push('Телефон: ' + (p.phone !== undefined ? p.phone : '+7 916 000-00-0' + (p.n || 1)));
    lines.push('Email: ' + (p.email !== undefined ? p.email : 'candidate' + (p.n || 1) + '@example.ru'));
    if (!skip('location')) lines.push('Город: ' + (has('location') ? 'Москва' : (p.cityNo || 'Санкт-Петербург')));
    if (!skip('salary')) lines.push('Зарплатные ожидания: ' + (has('salary') ? detail.salary : (p.salaryNo || '220 000')) + ' ₽');
    if (!skip('schedule')) lines.push('График: ' + (has('schedule') ? (detail.schedule || 'полный день, 5/2, офис') : (p.scheduleNo || 'только удалённо, свободный график')));
    lines.push('');
    if (!skip('education')) lines.push('Профильное образование: ' + (has('education') ? detail.education : (p.educationNo || 'среднее профессиональное, колледж связи')));
    if (!skip('experience')) lines.push('Опыт в подобной должности: ' + (has('experience') ? detail.experience : (p.experienceNo || '1 год, ассистент')));
    if (!skip('management')) lines.push('Опыт руководства коллективом: ' + (has('management') ? detail.management : (p.managementNo || 'нет опыта руководства')));
    if (!skip('tools')) lines.push('Владение проф. инструментами: ' + (has('tools') ? detail.tools : (p.toolsNo || 'Word, PowerPoint')));
    if (!skip('languages')) lines.push('Владение необходимыми языками: ' + (has('languages') ? detail.languages : (p.languagesNo || 'немецкий A2')));
    if (!skip('ai')) lines.push('Умение работы с нейросетями: ' + (has('ai') ? detail.ai : (p.aiNo || 'не использую нейросети')));
    if (!skip('additional')) lines.push('Дополнительное образование: ' + (has('additional') ? detail.additional : (p.additionalNo || 'дополнительного образования нет')));
    lines.push('');
    lines.push('Сопроводительное письмо: ' + (p.cover || 'Здравствуйте! Направляю резюме на вакансию «' + (p.vacancyTitle || '') + '». Буду рад обсудить детали.'));
    return lines.join('\n');
  }

  function at(daysAgo, hour) {
    // Demo chronology is anchored to the current week, not to "today", so the
    // previous Mon–Sun report always tells the same story (duplicates, spam,
    // a digest, "not a resume") on any day the demo is opened.
    const E = window.Engine;
    const now = new Date();
    const monday = E.weekStart(now);
    const prevMonday = E.addDays(monday, -7);
    let d;
    if (daysAgo >= 5 && daysAgo <= 10) {
      d = new Date(E.addDays(prevMonday, 10 - daysAgo)); // 10 = Mon … 5 = Sat
    } else if (daysAgo >= 0 && daysAgo < 5) {
      const todayIndex = Math.floor((E.startOfDay(now).getTime() - monday.getTime()) / 86400000);
      d = new Date(E.addDays(monday, Math.min(4 - daysAgo, Math.max(0, todayIndex))));
    } else {
      d = new Date(E.addDays(prevMonday, -(daysAgo - 10))); // older history
    }
    d.setHours(hour == null ? 10 : hour, 15, 0, 0);
    return d.toISOString();
  }

  function makeVacancy(title, dept, key, status, createdAt, extra) {
    return Object.assign({
      id: newId('vac'),
      title,
      department: dept,
      status,
      createdAt: createdAt || new Date().toISOString(),
      closedAt: status === 'closed' ? (extra && extra.closedAt) || new Date().toISOString() : null,
      criteria: criterionSet(VACANCY_REQS[key]),
      candidates: [],
      templateVersion: 1
    }, extra || {});
  }

  function seed() {
    const state = {
      version: 1,
      createdAt: new Date().toISOString(),
      settings: {
        company: 'ООО «Компания»',
        recruiterName: 'Рекрутер отдела подбора',
        recruiterEmail: 'hr@example.ru',
        reportEmail: 'director@example.ru',
        aiEnabled: false,
        aiEndpoint: 'https://api.openai.com/v1/chat/completions',
        aiModel: 'gpt-4o-mini',
        aiKey: '',
        lastReportWeek: null
      },
      vacancies: [],
      responses: []
    };

    const sales = makeVacancy('Менеджер по продажам', 'Отдел продаж', 'sales', 'open', at(24));
    const marketing = makeVacancy('Маркетолог-аналитик', 'Маркетинг', 'marketing', 'open', at(34));
    const hr = makeVacancy('HR-менеджер / Рекрутер', 'Отдел персонала', 'hr', 'open', at(29));
    const accountant = makeVacancy('Главный бухгалтер', 'Финансовый отдел', 'accountant', 'open', at(19));
    const design = makeVacancy('Продуктовый дизайнер', 'Продукт', 'design', 'closed', at(72), { closedAt: at(28) });
    state.vacancies = [sales, marketing, hr, accountant, design];

    const ingest = (vacancy, data) => {
      const result = ENGINE.processResponse(vacancy, {
        channel: data.channel,
        subject: data.subject || 'Отклик на вакансию «' + vacancy.title + '»',
        text: data.text,
        receivedAt: data.receivedAt,
        fileName: data.fileName || ''
      });
      state.responses.push(result.response);
      return result;
    };

    const resume = (vacancyKey, profile, vacancy) => {
      return makeResume(vacancyKey, Object.assign({ vacancyTitle: vacancy.title }, profile));
    };

    /* ---------------- Sales ---------------- */
    const ivanov = {
      name: 'Иванов Пётр Сергеевич', n: 1, phone: '+7 916 123-45-67', email: 'p.ivanov@example.ru',
      match: ['education', 'experience', 'management', 'tools', 'languages', 'ai', 'additional', 'location', 'salary', 'schedule'],
      cover: 'Более 6 лет в B2B-продажах, выстраивал отдел с нуля. Готов к выходу в ближайшее время.'
    };
    ingest(sales, { channel: 'site', receivedAt: at(10, 9), text: resume('sales', ivanov, sales) });
    ingest(sales, { channel: 'telegram', receivedAt: at(9, 14), text: resume('sales', ivanov, sales) });
    ingest(sales, {
      channel: 'email', receivedAt: at(8, 11),
      text: resume('sales', Object.assign({}, ivanov, { email: 'ivanov.p@corp.example.ru' }), sales),
      subject: 'Резюме — Иванов Пётр, менеджер по продажам'
    });

    ingest(sales, {
      channel: 'email', receivedAt: at(7, 10),
      text: resume('sales', {
        name: 'Смирнова Анна Викторовна', n: 2, phone: '+7 903 222-33-44', email: 'a.smirnova@example.ru',
        match: ['education', 'experience', 'tools', 'location', 'salary', 'schedule'],
        unknown: ['management', 'languages'],
        cover: 'Работала менеджером по продажам 4 года, сейчас ищу команду с сильным продуктом.'
      }, sales)
    });

    ingest(sales, {
      channel: 'site', receivedAt: at(6, 12),
      text: resume('sales', {
        name: 'Кузнецов Дмитрий Олегович', n: 3, phone: '+7 925 444-55-66', email: 'd.kuznetsov@example.ru',
        match: ['education', 'experience', 'location', 'salary', 'schedule'],
        cover: '1 год в продажах, быстро учусь и готов развиваться в B2B.'
      }, sales)
    });

    ingest(sales, {
      channel: 'email', receivedAt: at(5, 9), fileName: 'Orlova_Maria.pdf',
      text: resume('sales', {
        name: 'Орлова Мария Андреевна', n: 4, phone: '', email: 'm.orlova@example.ru',
        match: ['education', 'experience', 'management', 'tools', 'languages', 'location', 'salary', 'schedule'],
        unknown: ['ai', 'additional'],
        cover: 'Руководила отделом продаж 5 лет, готова к новым задачам. Телефон не указываю — свяжитесь по email.'
      }, sales)
    });

    ingest(sales, {
      channel: 'telegram', receivedAt: at(3, 16),
      text: resume('sales', {
        name: 'Соколов Илья Денисович', n: 5, phone: '+7 926 555-66-77', email: 'i.sokolov@example.ru',
        match: ['education', 'location', 'salary'],
        unknown: ['management'],
        cover: 'Ищу работу с гибким графиком, рассматриваю разные направления.'
      }, sales)
    });

    ingest(sales, {
      channel: 'site', receivedAt: at(1, 13),
      text: resume('sales', {
        name: 'Фёдоров Никита Павлович', n: 6, phone: '+7 909 777-88-99', email: 'n.fedorov@example.ru',
        match: ['education', 'experience', 'management', 'tools', 'location', 'salary', 'schedule'],
        unknown: ['languages', 'ai', 'additional'],
        cover: '5 лет в продажах, есть опыт управления командой из 4 человек.'
      }, sales)
    });

    ingest(sales, {
      channel: 'email', receivedAt: at(6, 8),
      subject: 'Дайджест вакансий недели: вебинар и скидки на курсы',
      text: 'Рассылка для подписчиков. В этом выпуске: новые вакансии недели, бесплатный вебинар «Как найти работу мечты» и скидки на наши курсы. Отписаться можно по ссылке внизу письма. Реклама. Не является офертой.'
    });
    ingest(sales, {
      channel: 'email', receivedAt: at(5, 18),
      subject: 'Гарантированный доход без опыта!',
      text: 'Заработок от 200 000 рублей уже завтра! Инвестиции в криптовалюту, пассивный доход и быстрый доход без вложений. Казино и ставки на спорт — только у нас. Пишите прямо сейчас!'
    });
    ingest(sales, {
      channel: 'site', receivedAt: at(0, 9),
      subject: 'Вопрос по вакансии',
      text: 'Здравствуйте! Подскажите, вакансия ещё открыта? Какие условия и можно ли работать удалённо?'
    });

    /* ---------------- Marketing ---------------- */
    ingest(marketing, {
      channel: 'site', receivedAt: at(9, 10),
      text: resume('marketing', {
        name: 'Белова Ольга Игоревна', n: 7, phone: '+7 917 111-22-33', email: 'o.belova@example.ru',
        match: ['education', 'experience', 'management', 'tools', 'languages', 'ai', 'additional', 'location', 'salary', 'schedule'],
        cover: '4 года в продуктовой аналитике и маркетинге, люблю данные и сильные гипотезы.'
      }, marketing)
    });

    ingest(marketing, {
      channel: 'email', receivedAt: at(8, 15),
      text: resume('marketing', {
        name: 'Тихонов Сергей Александрович', n: 8, phone: '+7 985 123-00-11', email: 's.tikhonov@example.ru',
        match: ['education', 'experience', 'tools', 'languages', 'location', 'salary', 'schedule'],
        unknown: ['management', 'ai', 'additional'],
        cover: 'Маркетолог-аналитик, 3 года опыта, уверенно работаю с SQL и дашбордами.'
      }, marketing)
    });

    ingest(marketing, {
      channel: 'telegram', receivedAt: at(6, 11),
      text: resume('marketing', {
        name: 'Морозов Артём Владимирович', n: 9, phone: '+7 962 222-44-66', email: 'a.morozov@example.ru',
        match: ['education', 'experience', 'location', 'schedule'],
        unknown: ['management', 'ai'],
        cover: 'Начинающий маркетолог, готов учиться и брать аналитические задачи.'
      }, marketing)
    });

    ingest(marketing, {
      channel: 'site', receivedAt: at(2, 17),
      text: resume('marketing', {
        name: 'Лебедева Ксения Сергеевна', n: 10, phone: '+7 999 333-55-77', email: 'k.lebedeva@example.ru',
        match: [],
        unknown: ['management', 'ai', 'additional'],
        educationNo: 'среднее общее',
        experienceNo: 'без опыта, студентка',
        cover: 'Студентка, ищу стажировку в маркетинге. Опыта пока нет, но очень хочу учиться.'
      }, marketing)
    });

    ingest(marketing, {
      channel: 'email', receivedAt: at(3, 9),
      subject: 'Коммерческое предложение: CRM со скидкой 50%',
      text: 'Коммерческое предложение для отдела подбора. Скидка 50% на CRM для рекрутинга, бесплатный вебинар и промокод. Реклама. Отписаться от рассылки можно по ссылке.'
    });

    /* ---------------- HR ---------------- */
    ingest(hr, {
      channel: 'email', receivedAt: at(10, 11),
      text: resume('hr', {
        name: 'Волкова Елена Михайловна', n: 11, phone: '+7 915 777-11-22', email: 'e.volkova@example.ru',
        match: ['education', 'experience', 'management', 'tools', 'languages', 'additional', 'location', 'salary', 'schedule'],
        unknown: ['ai'],
        cover: 'IT-рекрутер с 3-летним опытом, закрывала разработчиков и аналитиков.'
      }, hr)
    });

    ingest(hr, {
      channel: 'site', receivedAt: at(4, 14),
      text: resume('hr', {
        name: 'Зайцев Олег Игоревич', n: 12, phone: '+7 903 888-22-33', email: 'o.zaytsev@example.ru',
        match: ['education', 'experience', 'tools', 'languages', 'location', 'schedule'],
        unknown: ['management', 'ai', 'additional'],
        cover: 'Рекрутер, 2 года в массовом подборе, хочу перейти в IT.'
      }, hr)
    });

    ingest(hr, {
      channel: 'telegram', receivedAt: at(5, 16),
      text: resume('hr', {
        name: 'Никитина Дарья Алексеевна', n: 13, phone: '+7 926 999-33-44', email: 'd.nikitina@example.ru',
        match: ['education', 'experience', 'location', 'salary', 'schedule'],
        unknown: ['management', 'ai'],
        cover: 'HR-специалист, 2 года опыта, ищу новую команду.'
      }, hr)
    });

    /* ---------------- Accountant (vacancy without strong candidates) ---------------- */
    ingest(accountant, {
      channel: 'email', receivedAt: at(6, 10),
      text: resume('accountant', {
        name: 'Петрова Ирина Николаевна', n: 14, phone: '+7 910 444-11-22', email: 'i.petrova@example.ru',
        match: ['education', 'experience', 'location', 'schedule'],
        unknown: ['management', 'ai', 'additional'],
        cover: 'Бухгалтер с 5-летним опытом, ищу позицию с понятными задачами.'
      }, accountant)
    });

    ingest(accountant, {
      channel: 'site', receivedAt: at(3, 12),
      text: resume('accountant', {
        name: 'Григорьев Павел Олегович', n: 15, phone: '+7 962 555-22-33', email: 'p.grigoriev@example.ru',
        match: ['education', 'location', 'salary'],
        unknown: ['management', 'languages', 'ai'],
        scheduleNo: 'сменный график, 2/2',
        cover: 'Начинающий бухгалтер, готов работать с первичной документацией.'
      }, accountant)
    });

    ingest(accountant, {
      channel: 'telegram', receivedAt: at(6, 9),
      subject: 'Вакансия бухгалтера',
      text: 'Здравствуйте, а какая зарплата и график? Можно ли работать удалённо?'
    });

    /* ---------------- Design (closed) ---------------- */
    ingest(design, {
      channel: 'site', receivedAt: at(32, 10),
      text: resume('design', {
        name: 'Романова Вера Сергеевна', n: 16, phone: '+7 916 333-88-99', email: 'v.romanova@example.ru',
        match: ['education', 'experience', 'management', 'tools', 'location', 'salary', 'schedule'],
        unknown: ['languages', 'ai', 'additional'],
        cover: 'Продуктовый дизайнер, 5 лет опыта, работала над B2B-платформой.'
      }, design)
    });

    ingest(design, {
      channel: 'email', receivedAt: at(31, 15),
      text: resume('design', {
        name: 'Павлов Игорь Дмитриевич', n: 17, phone: '+7 985 444-99-00', email: 'i.pavlov@example.ru',
        match: ['education', 'experience', 'location', 'salary'],
        unknown: ['management', 'languages', 'ai', 'additional'],
        scheduleNo: 'сменный график, 2/2',
        cover: 'UI-дизайнер, 4 года опыта, ищу продуктовую команду.'
      }, design)
    });

    /* ---------------- Recruiter work on demo cards ---------------- */
    const byName = (vacancy, part) => {
      const found = (vacancy.candidates || []).find(c => c.fullName.includes(part));
      return found;
    };
    const setStatus = (vacancy, part, status, interviewDaysAgo) => {
      const c = byName(vacancy, part);
      if (!c) return;
      c.recruiter.status = status;
      if (status === 'Собеседование' && interviewDaysAgo != null) {
        c.recruiter.interviewAt = at(interviewDaysAgo, 15);
        c.recruiter.statusChangedAt = at(interviewDaysAgo, 15);
      }
    };
    const closeTask = (candidate, type) => {
      if (!candidate) return;
      candidate.tasks.forEach(t => { if (!type || t.type === type) t.status = 'done'; });
    };

    const ivanovC = byName(sales, 'Иванов');
    setStatus(sales, 'Иванов', 'Собеседование', 8);
    if (ivanovC) { closeTask(ivanovC); ivanovC.recruiter.notes = 'Контакт куплен на hh.ru. Собеседование назначено.'; }
    const smirnovaC = byName(sales, 'Смирнова');
    setStatus(sales, 'Смирнова', 'Связаться сегодня выполнено');
    if (smirnovaC) { closeTask(smirnovaC, 'contact_today'); smirnovaC.recruiter.notes = 'Созвонились, обещала прислать рекомендации.'; }
    const kuznetsovC = byName(sales, 'Кузнецов');
    setStatus(sales, 'Кузнецов', 'Проверить позже');
    if (kuznetsovC) { kuznetsovC.recruiter.notes = 'Слабый опыт, вернуться после 3 дней.'; }
    const orlovaC = byName(sales, 'Орлова');
    setStatus(sales, 'Орлова', 'Связаться сегодня выполнено');
    if (orlovaC) { closeTask(orlovaC, 'contact_today'); orlovaC.recruiter.notes = 'Телефона нет, написали на email. Ждём ответ.'; }
    const sokolovC = byName(sales, 'Соколов');
    setStatus(sales, 'Соколов', 'Отказ');
    if (sokolovC) { closeTask(sokolovC); sokolovC.recruiter.notes = 'Не подходит по профилю.'; }
    const fedorovC = byName(sales, 'Фёдоров');
    setStatus(sales, 'Фёдоров', 'Собеседование', 1);
    if (fedorovC) { closeTask(fedorovC); fedorovC.recruiter.notes = 'Собеседование назначено, сильный кандидат.'; }

    const belovaC = byName(marketing, 'Белова');
    setStatus(marketing, 'Белова', 'Собеседование', 6);
    if (belovaC) { closeTask(belovaC); belovaC.recruiter.notes = 'Собеседование прошло хорошо, ждём тестовое.'; }
    closeTask(byName(marketing, 'Тихонов'), 'contact_today');
    const morozovC = byName(marketing, 'Морозов');
    setStatus(marketing, 'Морозов', 'Проверить позже');
    if (morozovC) morozovC.recruiter.notes = 'Мало опыта, но есть потенциал.';
    const lebedevaC = byName(marketing, 'Лебедева');
    if (lebedevaC) lebedevaC.recruiter.notes = 'Студентка, нет опыта — в отказ после проверки.';

    const volkovaC = byName(hr, 'Волкова');
    setStatus(hr, 'Волкова', 'Собеседование', 7);
    if (volkovaC) { closeTask(volkovaC); volkovaC.recruiter.notes = 'Сильный IT-рекрутер, назначено собеседование.'; }
    const zaytsevC = byName(hr, 'Зайцев');
    setStatus(hr, 'Зайцев', 'Собеседование', 2);
    if (zaytsevC) { closeTask(zaytsevC); zaytsevC.recruiter.notes = 'Собеседование назначено.'; }
    const nikitinaC = byName(hr, 'Никитина');
    if (nikitinaC) nikitinaC.recruiter.notes = 'Проверить в течение 3 дней.';

    const petrovaC = byName(accountant, 'Петрова');
    if (petrovaC) petrovaC.recruiter.notes = 'Нет опыта руководства — уточнить на созвоне.';
    const grigorievC = byName(accountant, 'Григорьев');
    if (grigorievC) grigorievC.recruiter.notes = 'Начинающий, не подходит по требованиям.';

    const romanovaC = byName(design, 'Романова');
    setStatus(design, 'Романова', 'Собеседование', 29);
    if (romanovaC) closeTask(romanovaC);

    return state;
  }

  function isValid(state) {
    return state && Array.isArray(state.vacancies) && Array.isArray(state.responses) && state.settings;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValid(parsed)) { memoryState = parsed; return parsed; }
      }
    } catch (e) { /* localStorage may be unavailable on file:// */ }
    if (memoryState) return memoryState;
    memoryState = seed();
    save(memoryState);
    return memoryState;
  }

  function save(state) {
    memoryState = state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function resetDemo() {
    const state = seed();
    save(state);
    return state;
  }

  function clearAll() {
    const empty = {
      version: 1,
      createdAt: new Date().toISOString(),
      settings: {
        company: 'ООО «Компания»',
        recruiterName: 'Рекрутер отдела подбора',
        recruiterEmail: 'hr@example.ru',
        reportEmail: 'director@example.ru',
        aiEnabled: false,
        aiEndpoint: 'https://api.openai.com/v1/chat/completions',
        aiModel: 'gpt-4o-mini',
        aiKey: '',
        lastReportWeek: null
      },
      vacancies: [],
      responses: []
    };
    save(empty);
    return empty;
  }

  function sampleResponses() {
    const fakeVacancy = { title: 'Менеджер по продажам' };
    return [
      {
        id: 'strong', label: 'Сильное резюме',
        channel: 'site', subject: 'Отклик на вакансию «Менеджер по продажам»',
        text: makeResume('sales', {
          name: 'Новиков Алексей Петрович', n: 18, phone: '+7 999 101-20-30', email: 'a.novikov@example.ru',
          match: ['education', 'experience', 'management', 'tools', 'languages', 'ai', 'additional', 'location', 'salary', 'schedule'],
          vacancyTitle: fakeVacancy.title,
          cover: '7 лет в B2B-продажах, руководил командой из 6 человек. Буду рад обсудить вакансию.'
        })
      },
      {
        id: 'middle', label: 'Резюме на 50 баллов',
        channel: 'telegram', subject: 'Отклик из Telegram',
        text: makeResume('sales', {
          name: 'Егорова Светлана Игоревна', n: 19, phone: '+7 903 202-30-40', email: 's.egorova@example.ru',
          match: ['education', 'experience', 'location', 'salary', 'schedule'],
          unknown: ['management', 'ai'],
          vacancyTitle: fakeVacancy.title,
          cover: '2 года в продажах, ищу позицию с ростом и обучением.'
        })
      },
      {
        id: 'spam', label: 'Спам',
        channel: 'email', subject: 'Заработок без опыта',
        text: 'Заработок от 300 000 рублей! Криптовалюта, инвестиции, пассивный доход и быстрый доход. Казино, ставки на спорт. Пишите!'
      },
      {
        id: 'newsletter', label: 'Рассылка',
        channel: 'email', subject: 'Дайджест вакансий и вебинар',
        text: 'Рассылка для подписчиков: дайджест вакансий недели, бесплатный вебинар и скидки на курсы. Отписаться можно по ссылке. Реклама.'
      },
      {
        id: 'notresume', label: 'Не резюме',
        channel: 'site', subject: 'Вопрос',
        text: 'Здравствуйте! А вакансия ещё открыта? Подскажите условия.'
      },
      {
        id: 'duplicate', label: 'Дубль Иванова (телефон)',
        channel: 'telegram', subject: 'Резюме — Пётр Иванов',
        text: makeResume('sales', {
          name: 'Иванов Пётр Сергеевич', n: 1, phone: '+7 916 123-45-67', email: 'p.ivanov.new@example.ru',
          match: ['education', 'experience', 'management', 'tools', 'languages', 'ai', 'additional', 'location', 'salary', 'schedule'],
          vacancyTitle: fakeVacancy.title,
          cover: 'Повторно направляю резюме через Telegram.'
        })
      }
    ];
  }

  global.Store = { load, save, seed, resetDemo, clearAll, sampleResponses, STORAGE_KEY, makeResume, VACANCY_REQS };
})(window);
