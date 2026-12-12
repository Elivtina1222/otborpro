/*
 * OtborPRO — engine of the candidate screening automation.
 * Pure functions: parsing, spam filtering, deduplication, scoring, tasks, reports.
 * Works in the browser and is deliberately dependency-free.
 */
(function (global) {
  'use strict';

  const CRITERIA = [
    { key: 'education',  label: 'Профильное образование',      short: 'Образование',
      defaultReq: 'Высшее профильное образование (маркетинг / продажи / менеджмент)' },
    { key: 'experience', label: 'Опыт в подобной должности',     short: 'Опыт',
      defaultReq: 'Опыт от 3 лет в аналогичной должности, B2B-продажи' },
    { key: 'management', label: 'Опыт руководства коллективом',  short: 'Руководство',
      defaultReq: 'Опыт руководства командой от 3 человек' },
    { key: 'tools',      label: 'Владение проф. инструментами',  short: 'Инструменты',
      defaultReq: 'Excel, Bitrix24, 1С' },
    { key: 'languages',  label: 'Владение необходимыми языками', short: 'Языки',
      defaultReq: 'Английский язык уровня B1 и выше' },
    { key: 'ai',         label: 'Умение работы с нейросетями',   short: 'Нейросети',
      defaultReq: 'Практический опыт работы с нейросетями (ChatGPT, Midjourney)' },
    { key: 'additional', label: 'Дополнительное образование',    short: 'Доп. образование',
      defaultReq: 'Профильные курсы или дополнительное образование' },
    { key: 'location',   label: 'Место проживания',              short: 'Локация',
      defaultReq: 'Москва или Московская область' },
    { key: 'salary',     label: 'Зарплатные ожидания',           short: 'Зарплата',
      defaultReq: 'до 150 000 ₽' },
    { key: 'schedule',   label: 'Готовность к графику',          short: 'График',
      defaultReq: 'Полный день, 5/2, офис / гибрид' }
  ];

  const CRITERIA_MAP = CRITERIA.reduce((m, c) => (m[c.key] = c, m), {});

  const SOURCES = {
    site:     { label: 'Сайт',     channel: 'Сайт (Tilda)' },
    telegram: { label: 'Telegram', channel: 'Telegram' },
    email:    { label: 'Почта',    channel: 'Корпоративная почта' }
  };

  const TASKS = {
    contact_today:   { label: 'Связаться сегодня',         short: 'Связаться сегодня',   order: 1 },
    check_later:     { label: 'Проверить позже',            short: 'Проверить позже',      order: 2 },
    request_contact: { label: 'Запросить недостающий контакт', short: 'Запросить контакт', order: 3 }
  };

  const RECRUITER_STATUSES = [
    'Не рассмотрен',
    'Связаться сегодня выполнено',
    'Проверить позже',
    'Собеседование',
    'Пригласить',
    'Отказ'
  ];

  const STATUS_LABELS = {
    match: 'совпало',
    no: 'не совпало',
    unknown: 'данных нет'
  };

  /* ------------------------------------------------------------------ */
  /* Common helpers                                                      */
  /* ------------------------------------------------------------------ */

  const uid = (prefix) => (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  const normalize = (value) => String(value == null ? '' : value)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»“”„]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanField = (value) => {
    if (!value) return '';
    const v = String(value).trim().replace(/^[-—–:\s]+|[-—–:\s]+$/g, '');
    if (/^(нет|нет данных|не указано|не указан|—|-|n\/a)$/i.test(v)) return '';
    return v;
  };

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  const parseNumber = (value) => {
    if (value == null) return null;
    const clean = String(value).replace(/[^\d]/g, '');
    if (!clean) return null;
    const n = parseInt(clean, 10);
    return Number.isFinite(n) ? n : null;
  };

  const formatDate = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const formatDateTime = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d)) return '—';
    return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const formatMoney = (value) => {
    const n = parseNumber(value);
    return n == null ? '—' : n.toLocaleString('ru-RU') + ' ₽';
  };

  const isoDate = (d) => {
    const dt = new Date(d);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  };

  const startOfDay = (value) => {
    const d = new Date(value || Date.now());
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const endOfDay = (value) => {
    const d = new Date(value || Date.now());
    d.setHours(23, 59, 59, 999);
    return d;
  };

  const addDays = (value, days) => {
    const d = new Date(value || Date.now());
    d.setDate(d.getDate() + days);
    return d;
  };

  /* ------------------------------------------------------------------ */
  /* Resume parsing                                                      */
  /* ------------------------------------------------------------------ */

  const CITY_LIST = [
    'Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск', 'Нижний Новгород',
    'Челябинск', 'Самара', 'Омск', 'Ростов-на-Дону', 'Уфа', 'Красноярск', 'Воронеж', 'Пермь',
    'Волгоград', 'Краснодар', 'Саратов', 'Тюмень', 'Тольятти', 'Ижевск', 'Барнаул', 'Ульяновск',
    'Иркутск', 'Хабаровск', 'Ярославль', 'Владивосток', 'Махачкала', 'Томск', 'Оренбург', 'Кемерово',
    'Новокузнецк', 'Рязань', 'Астрахань', 'Набережные Челны', 'Пенза', 'Липецк', 'Киров', 'Чебоксары',
    'Тула', 'Калининград', 'Балашиха', 'Курск', 'Севастополь', 'Сочи', 'Ставрополь', 'Улан-Удэ',
    'Тверь', 'Магнитогорск', 'Иваново', 'Брянск', 'Симферополь', 'Белгород', 'Сургут', 'Владимир',
    'Нижний Тагил', 'Архангельск', 'Чита', 'Калуга', 'Смоленск', 'Волжский', 'Череповец', 'Орёл',
    'Вологда', 'Мурманск', 'Якутск', 'Тамбов', 'Стерлитамак', 'Грозный', 'Кострома', 'Петрозаводск',
    'Нижневартовск', 'Новороссийск', 'Йошкар-Ола', 'Химки', 'Подольск', 'Королёв', 'Мытищи',
    'Люберцы', 'Красногорск', 'Одинцово', 'Домодедово', 'Серпухов'
  ];

  const MOSCOW_REGION_CITIES = ['Химки', 'Подольск', 'Королёв', 'Мытищи', 'Люберцы', 'Красногорск', 'Одинцово', 'Домодедово', 'Балашиха', 'Серпухов', 'Красногорск'];

  const TOOL_NAMES = [
    'Excel', '1С', 'Bitrix24', 'amoCRM', 'Google Analytics', 'Яндекс.Директ', 'Яндекс Метрика',
    'SQL', 'Python', 'Power BI', 'Tableau', 'Figma', 'Photoshop', 'Illustrator', 'After Effects',
    'Jira', 'Confluence', 'Huntflow', 'LinkedIn', 'Telegram', 'Notion', 'Trello', 'SAP', 'Контур',
    'Docker', 'Git', 'HTML', 'CSS', 'JavaScript', 'React', 'Node.js', 'PostgreSQL', 'MySQL',
    'MongoDB', 'Kafka', 'Airflow', 'Spark', 'Hadoop', 'Machine Learning', 'Google Ads', 'Google Sheets',
    'Word', 'PowerPoint', 'Canva', 'Tilda', 'WordPress', 'Miro'
  ];

  const LANGUAGE_ROOTS = {
    en: ['английск', 'english'],
    de: ['немецк', 'german', 'deutsch'],
    fr: ['французск', 'french', 'français'],
    es: ['испанск', 'spanish'],
    zh: ['китайск', 'chinese'],
    it: ['итальянск', 'italian'],
    tr: ['турецк', 'turkish'],
    ar: ['арабск', 'arabic'],
    ru: ['русск', 'russian']
  };

  const LANGUAGE_LABELS = { en: 'английский', de: 'немецкий', fr: 'французский', es: 'испанский', zh: 'китайский', it: 'итальянский', tr: 'турецкий', ar: 'арабский', ru: 'русский' };

  const EDUCATION_FIELDS = [
    { root: 'маркет',     label: 'маркетинг' },
    { root: 'продаж',     label: 'продажи' },
    { root: 'сбыт',       label: 'сбыт' },
    { root: 'менеджмент', label: 'менеджмент' },
    { root: 'управлен',   label: 'управление' },
    { root: 'эконом',     label: 'экономика' },
    { root: 'финанс',     label: 'финансы' },
    { root: 'бухгалт',    label: 'бухгалтерия' },
    { root: 'персонал',   label: 'управление персоналом' },
    { root: 'кадр',       label: 'кадры' },
    { root: 'рекрут',     label: 'рекрутмент' },
    { root: 'психолог',   label: 'психология' },
    { root: 'дизайн',     label: 'дизайн' },
    { root: 'информат',   label: 'информатика' },
    { root: 'программ',   label: 'программирование' },
    { root: 'аналит',     label: 'аналитика' },
    { root: 'журнал',     label: 'журналистика' },
    { root: 'реклам',     label: 'реклама' },
    { root: 'pr',         label: 'PR' },
    { root: 'логистик',   label: 'логистика' }
  ];

  function field(text, labels) {
    for (const label of labels) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const re = new RegExp('^[ \\t>*•-]*' + escaped + '[ \\t]*[:\\-—][ \\t]*(.+)$', 'im');
      const m = text.match(re);
      if (m && cleanField(m[1])) return cleanField(m[1]);
    }
    return '';
  }

  function splitName(fullName) {
    const parts = String(fullName || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (parts.length >= 3) return { last: parts[0], first: parts[1], middle: parts.slice(2).join(' ') };
    if (parts.length === 2) {
      const surname = /(ов|ев|ёв|ин|ын|ский|ская|цкий|цкая|ко|ук|юк|ич|ова|ева|ина|ая|ян|ан)$/i;
      if (surname.test(parts[1]) && !surname.test(parts[0])) return { last: parts[1], first: parts[0] };
      return { last: parts[0], first: parts[1] };
    }
    return { last: parts[0] || '', first: '' };
  }

  function detectName(text) {
    let value = field(text, ['ФИО', 'Ф.И.О.', 'Имя и фамилия', 'Кандидат', 'Имя']);
    if (value) return value;
    const m = text.match(/меня\s+зовут\s+([А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ][а-яё-]+){0,2})/i);
    if (m) return m[1];
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const line of lines.slice(0, 8)) {
      if (/[:@\d]/.test(line)) continue;
      if (/^(резюме|анкета|кандидат|сопроводительное письмо|отклик)/i.test(line)) continue;
      const words = line.split(/\s+/);
      if (words.length >= 2 && words.length <= 3 && words.every(w => /^[А-ЯЁ][а-яё-]+$/.test(w))) return line;
    }
    return '';
  }

  function detectPhone(text) {
    const m = text.match(/(?:\+7|8)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}/)
      || text.match(/\+\d{1,3}[\s\-()]*\d{2,4}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}/)
      || text.match(/\b\d{10,11}\b/);
    return m ? m[0].trim() : '';
  }

  function detectEmail(text) {
    const m = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    return m ? m[0].trim() : '';
  }

  function detectCity(text, cityField) {
    if (cityField) return cityField;
    const found = CITY_LIST.find(city => new RegExp('(^|[^а-яёa-z])' + city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^а-яёa-z])', 'i').test(text));
    return found || '';
  }

  function detectSalary(text, salaryField) {
    if (salaryField) {
      const n = parseNumber(salaryField);
      if (n) return n;
    }
    const m = text.match(/(?:зарплат\w*|ожидан\w*|доход\w*|оклад\w*)[^\d]{0,30}(\d[\d\s.]{3,})/i);
    if (m) return parseNumber(m[1]);
    return null;
  }

  function detectYears(text) {
    const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:год|года|лет)/i);
    if (!m) return null;
    return parseFloat(m[1].replace(',', '.'));
  }

  function detectEducation(text, eduField) {
    if (!eduField) return '';
    return eduField;
  }

  function detectManagement(text, mgmtField) {
    const source = normalize(mgmtField || text);
    if (/(нет опыта руководства|не руководил|без подчиненных|нет подчиненных|не было подчиненных|руководства нет)/.test(source)) return false;
    if (/(руковод|в подчинении|подчинени|команд[аоыу]? из|командой|начальник|директор|тимлид|team lead|teamlead|менеджер команды|управлял)/.test(source)) return true;
    if (!mgmtField) return null;
    return null;
  }

  function detectAI(text, aiField) {
    const source = normalize(aiField || text);
    if (/(не использую|не работал|нет опыта|не владею|не применяю)/.test(source) && /(нейросет|chatgpt|midjourney|промпт|\bии\b|\bai\b)/.test(source)) return false;
    if (/(нейросет|chatgpt|gpt|midjourney|stable diffusion|промпт|нейронн|\bии\b|\bai\b|copilot)/.test(source)) return true;
    if (!aiField) return null;
    return null;
  }

  function detectTools(text, toolsField) {
    const source = String(toolsField || '') + ' ' + String(text || '');
    const found = [];
    for (const tool of TOOL_NAMES) {
      const re = new RegExp('(^|[^a-zа-яё0-9])' + tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-zа-яё0-9])', 'i');
      if (re.test(source) && !found.some(t => normalize(t) === normalize(tool))) found.push(tool);
    }
    return found;
  }

  function parseLanguages(text, langField) {
    const source = String(langField || '') + ' ' + String(text || '');
    const result = [];
    const levelMatch = source.match(/\b([ABC][12])\b/i);
    const genericLevel = levelMatch ? levelMatch[1].toUpperCase() : '';
    for (const code of Object.keys(LANGUAGE_ROOTS)) {
      const roots = LANGUAGE_ROOTS[code];
      if (roots.some(root => normalize(source).includes(root))) {
        let level = '';
        for (const root of roots) {
          const re = new RegExp(root + '[^.,;\\n]{0,30}?\\b([ABC][12])\\b', 'i');
          const m = source.match(re);
          if (m) { level = m[1].toUpperCase(); break; }
        }
        if (!level) level = genericLevel;
        result.push({ code, name: LANGUAGE_LABELS[code], level });
      }
    }
    return result;
  }

  function detectAdditional(text, addField) {
    if (addField) {
      if (/(нет|отсутств|не имеется)/i.test(normalize(addField))) return { value: '', explicit: true };
      return { value: addField, explicit: true };
    }
    const m = text.match(/(?:курс\w*|сертификат\w*|повышение квалификации|дополнительное образование)[^\n]{0,120}/i);
    if (m) return { value: m[0].trim(), explicit: true };
    return { value: '', explicit: false };
  }

  function normalizePhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return digits.slice(1);
    if (digits.length > 10) return digits.slice(-10);
    return digits;
  }

  function nameKey(fullName) {
    const { last, first } = splitName(fullName);
    if (!last || !first) return '';
    return normalize(last + ' ' + first);
  }

  /**
   * Extract structured candidate data from a letter / resume body.
   */
  function parseResume(rawText, subject) {
    const text = String(rawText || '').replace(/\r\n/g, '\n');
    const fullText = text + '\n' + String(subject || '');
    const fullName = detectName(text);
    const nameParts = splitName(fullName);

    const education = detectEducation(text, field(text, ['Профильное образование', 'Образование', 'Высшее образование']));
    const experienceText = field(text, ['Опыт в подобной должности', 'Опыт работы', 'Опыт']);
    const managementField = field(text, ['Опыт руководства коллективом', 'Опыт руководства', 'Управление коллективом', 'Руководство коллективом']);
    const toolsField = field(text, ['Владение проф. инструментами', 'Профессиональные инструменты', 'Инструменты', 'Навыки']);
    const languagesField = field(text, ['Владение необходимыми языками', 'Владение языками', 'Языки']);
    const aiField = field(text, ['Умение работы с нейросетями', 'Работа с нейросетями', 'Нейросети', 'AI']);
    const additionalField = field(text, ['Дополнительное образование', 'Курсы', 'Дополнительное обучение']);
    const additional = detectAdditional(text, additionalField);

    const cityField = field(text, ['Город проживания', 'Место проживания', 'Город', 'Локация']);
    const salaryField = field(text, ['Зарплатные ожидания', 'Ожидания по зарплате', 'Желаемая зарплата', 'Зарплата']);
    const scheduleField = field(text, ['Готовность к графику', 'График работы', 'График', 'Формат работы']);

    const parsed = {
      fullName,
      firstName: nameParts.first,
      lastName: nameParts.last,
      phone: detectPhone(text),
      email: detectEmail(text),
      city: detectCity(text, cityField),
      salary: salaryField,
      salaryNumber: detectSalary(text, salaryField),
      schedule: scheduleField,
      education,
      experienceText,
      experienceYears: detectYears(experienceText || text),
      management: detectManagement(text, managementField),
      managementField,
      tools: detectTools(fullText, toolsField),
      toolsField,
      languages: parseLanguages(fullText, languagesField),
      languagesField,
      ai: detectAI(text, aiField),
      aiField,
      additionalEducation: additional.value,
      additionalExplicit: additional.explicit,
      text
    };
    return parsed;
  }

  /* ------------------------------------------------------------------ */
  /* Incoming classification: spam / newsletter / not a resume           */
  /* ------------------------------------------------------------------ */

  const NEWSLETTER_MARKERS = ['рассылк', 'отписат', 'дайджест', 'вебинар', 'акция', 'скидк', 'промокод',
    'коммерческое предложение', 'реклама', 'подписк', 'новост', 'не является офертой', 'открытый урок',
    'приглашаем на', 'бесплатный вебинар', 'распродаж', 'спецпредложение'];
  const SPAM_MARKERS = ['казино', 'кредит', 'займ', 'заработок', 'инвестиц', 'криптовалют', 'быстрый доход',
    'выиграл', 'биткоин', 'трейдинг', 'ставки на спорт', '18+', 'млм', 'пассивный доход', 'гарантированный доход'];
  const RESUME_MARKERS = ['резюме', 'опыт работы', 'образование', 'ваканси', 'отклик', 'должност',
    'навык', 'зарплат', 'телефон', 'email', 'почта', 'кандидат', 'сопроводительное письмо', 'рассмотрите'];

  function classifyIncoming(text, subject) {
    const body = String(text || '');
    const combined = normalize(String(subject || '') + ' ' + body);
    const bodyNorm = normalize(body);
    const newsletterHits = NEWSLETTER_MARKERS.filter(w => combined.includes(w));
    const spamHits = SPAM_MARKERS.filter(w => combined.includes(w));
    const markers = RESUME_MARKERS.filter(w => bodyNorm.includes(w));
    const hasContact = !!detectEmail(body) || !!detectPhone(body);
    const length = body.trim().length;

    if (newsletterHits.length >= 2) {
      return { outcome: 'newsletter', reason: 'Признаки рассылки: ' + newsletterHits.join(', '), hits: newsletterHits };
    }
    if (spamHits.length >= 2) {
      return { outcome: 'spam', reason: 'Признаки спама: ' + spamHits.join(', '), hits: spamHits };
    }
    if (newsletterHits.length === 1 && !hasContact && markers.length < 3) {
      return { outcome: 'newsletter', reason: 'Рекламная рассылка без резюме: ' + newsletterHits[0], hits: newsletterHits };
    }
    if (spamHits.length === 1 && !hasContact && markers.length < 2) {
      return { outcome: 'spam', reason: 'Спам-сообщение: ' + spamHits[0], hits: spamHits };
    }
    if (length < 220 && markers.length < 2) {
      return { outcome: 'not_resume', reason: 'Короткое сообщение без данных резюме (вопрос или уточнение)', hits: [] };
    }
    if (!hasContact && markers.length < 2) {
      return { outcome: 'not_resume', reason: 'Нет контактов и признаков резюме', hits: [] };
    }
    if (markers.length === 0 && length < 500) {
      return { outcome: 'not_resume', reason: 'Текст не похож на резюме', hits: [] };
    }
    return { outcome: 'resume', reason: '', hits: [] };
  }

  /* ------------------------------------------------------------------ */
  /* Deduplication                                                       */
  /* ------------------------------------------------------------------ */

  function findDuplicate(vacancy, parsed) {
    const candidates = vacancy.candidates || [];
    const email = normalize(parsed.email);
    if (email) {
      const found = candidates.find(c => normalize(c.email) === email);
      if (found) return { candidate: found, matchedBy: 'email' };
    }
    const phone = normalizePhone(parsed.phone);
    if (phone) {
      const found = candidates.find(c => normalizePhone(c.phone) === phone);
      if (found) return { candidate: found, matchedBy: 'phone' };
    }
    const nk = nameKey(parsed.fullName);
    if (nk) {
      const found = candidates.find(c => nameKey(c.fullName) === nk);
      if (found) return { candidate: found, matchedBy: 'name' };
    }
    return null;
  }

  const MATCH_LABELS = {
    email: 'email',
    phone: 'телефон',
    name: 'имя + фамилия'
  };

  /* ------------------------------------------------------------------ */
  /* Scoring: 10 criteria × 10 points                                    */
  /* ------------------------------------------------------------------ */

  const textHas = (source, root) => normalize(source).includes(root);

  function reqEducationFields(req) {
    return EDUCATION_FIELDS.filter(f => textHas(req, f.root)).map(f => f.root);
  }

  function evalEducation(parsed, req) {
    if (!parsed.education) {
      return { status: 'unknown', detail: 'в резюме не указано образование' };
    }
    const edu = normalize(parsed.education);
    const higher = /(высшее|бакалавр|магистр|специалист|аспирант)/.test(edu);
    const levelRequired = /(высшее|бакалавр|магистр|специалист)/.test(normalize(req));
    if (levelRequired && !higher) {
      return { status: 'no', detail: 'образование «' + parsed.education + '», требуется высшее' };
    }
    const roots = reqEducationFields(req);
    if (roots.length && !roots.some(root => edu.includes(root))) {
      return { status: 'no', detail: 'образование «' + parsed.education + '» не по требуемому профилю' };
    }
    return { status: 'match', detail: parsed.education };
  }

  function evalExperience(parsed, req) {
    if (!parsed.experienceText && parsed.experienceYears == null) {
      return { status: 'unknown', detail: 'в резюме не указан опыт работы' };
    }
    const reqYearsMatch = normalize(req).match(/(?:от|более|минимум)\s*(\d+(?:[.,]\d+)?)/);
    const reqYears = reqYearsMatch ? parseFloat(reqYearsMatch[1].replace(',', '.')) : null;
    if (reqYears != null && parsed.experienceYears != null && parsed.experienceYears < reqYears) {
      return { status: 'no', detail: 'опыт ' + parsed.experienceYears + ' лет, требуется от ' + reqYears };
    }
    const roleRoots = ['продаж', 'маркет', 'рекрут', 'кадр', 'персонал', 'дизайн', 'аналит', 'бухгалт', 'финанс', 'логист']
      .filter(root => textHas(req, root));
    if (roleRoots.length && parsed.experienceText && !roleRoots.some(root => textHas(parsed.experienceText, root))) {
      return { status: 'no', detail: 'опыт «' + parsed.experienceText + '» не в требуемой сфере' };
    }
    if (reqYears != null && parsed.experienceYears == null) {
      return { status: 'unknown', detail: 'не указан стаж, требуется от ' + reqYears + ' лет' };
    }
    return { status: 'match', detail: parsed.experienceText || (parsed.experienceYears + ' лет опыта') };
  }

  function evalManagement(parsed) {
    if (parsed.management === true) {
      return { status: 'match', detail: parsed.managementField || 'опыт руководства указан' };
    }
    if (parsed.management === false) {
      return { status: 'no', detail: parsed.managementField || 'нет опыта руководства' };
    }
    return { status: 'unknown', detail: 'в резюме нет данных об опыте руководства' };
  }

  function reqTools(req) {
    return TOOL_NAMES.filter(tool => {
      const re = new RegExp('(^|[^a-zа-яё0-9])' + tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-zа-яё0-9])', 'i');
      return re.test(req);
    });
  }

  function evalTools(parsed, req) {
    const required = reqTools(req);
    if (!parsed.tools.length) {
      return { status: 'unknown', detail: 'в резюме не перечислены профессиональные инструменты' };
    }
    if (!required.length) {
      return { status: 'match', detail: parsed.tools.join(', ') };
    }
    // Совпадение — когда всё, что требует вакансия, входит в список
    // инструментов из резюме. Лишние инструменты кандидата не мешают.
    const missing = required.filter(tool => !parsed.tools.some(t => normalize(t) === normalize(tool)));
    if (!missing.length) return { status: 'match', detail: 'владеет: ' + required.join(', ') };
    return { status: 'no', detail: 'указаны ' + parsed.tools.join(', ') + ', требуются ' + required.join(', ') };
  }

  const LEVEL_RANK = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

  function evalLanguages(parsed, req) {
    if (!parsed.languages.length) {
      return { status: 'unknown', detail: 'в резюме не указано владение языками' };
    }
    const requiredCodes = Object.keys(LANGUAGE_ROOTS).filter(code => {
      if (code === 'ru') return false;
      return LANGUAGE_ROOTS[code].some(root => normalize(req).includes(root));
    });
    if (!requiredCodes.length) {
      return { status: 'match', detail: parsed.languages.map(l => l.name + (l.level ? ' ' + l.level : '')).join(', ') };
    }
    const reqLevelMatch = normalize(req).match(/\b([abc][12])\b/i);
    const reqLevel = reqLevelMatch ? reqLevelMatch[1].toUpperCase() : '';
    for (const code of requiredCodes) {
      const lang = parsed.languages.find(l => l.code === code);
      if (lang) {
        if (reqLevel && lang.level && LEVEL_RANK[lang.level] < LEVEL_RANK[reqLevel]) {
          return { status: 'no', detail: lang.name + ' ' + lang.level + ', требуется ' + reqLevel };
        }
        return { status: 'match', detail: lang.name + (lang.level ? ' ' + lang.level : '') };
      }
    }
    return { status: 'no', detail: 'указаны ' + parsed.languages.map(l => l.name).join(', ') + ', требуется ' + requiredCodes.map(c => LANGUAGE_LABELS[c]).join(', ') };
  }

  function evalAI(parsed) {
    if (parsed.ai === true) return { status: 'match', detail: parsed.aiField || 'есть опыт работы с нейросетями' };
    if (parsed.ai === false) return { status: 'no', detail: parsed.aiField || 'опыта работы с нейросетями нет' };
    return { status: 'unknown', detail: 'в резюме нет данных о работе с нейросетями' };
  }

  function evalAdditional(parsed) {
    if (parsed.additionalEducation) {
      return { status: 'match', detail: parsed.additionalEducation };
    }
    if (parsed.additionalExplicit) {
      return { status: 'no', detail: 'дополнительного образования нет' };
    }
    return { status: 'unknown', detail: 'в резюме не указано дополнительное образование' };
  }

  function evalLocation(parsed, req) {
    if (!parsed.city) return { status: 'unknown', detail: 'в резюме не указан город' };
    const reqNorm = normalize(req);
    const cityNorm = normalize(parsed.city);
    if (reqNorm.includes('москв')) {
      const allowed = parsed.city === 'Москва' || MOSCOW_REGION_CITIES.includes(parsed.city);
      return allowed
        ? { status: 'match', detail: parsed.city }
        : { status: 'no', detail: 'город ' + parsed.city + ', требуется Москва или Московская область' };
    }
    if (reqNorm.includes('санкт-петербург') || reqNorm.includes('спб')) {
      return /санкт-петербург|спб/.test(cityNorm)
        ? { status: 'match', detail: parsed.city }
        : { status: 'no', detail: 'город ' + parsed.city + ', требуется Санкт-Петербург' };
    }
    const reqCity = CITY_LIST.find(city => reqNorm.includes(normalize(city)));
    if (reqCity) {
      return normalize(reqCity) === cityNorm
        ? { status: 'match', detail: parsed.city }
        : { status: 'no', detail: 'город ' + parsed.city + ', требуется ' + reqCity };
    }
    return { status: 'match', detail: parsed.city };
  }

  function evalSalary(parsed, req) {
    if (parsed.salaryNumber == null) {
      return { status: 'unknown', detail: 'в резюме не указаны зарплатные ожидания' };
    }
    const maxMatch = normalize(req).match(/(?:до|не более|максимум)\s*([\d\s]{4,})/);
    if (!maxMatch) {
      const digits = req.match(/([\d\s]{4,})/);
      if (!digits) return { status: 'unknown', detail: 'в требованиях не указан диапазон зарплаты' };
    }
    const max = maxMatch ? parseNumber(maxMatch[1]) : parseNumber((req.match(/([\d\s]{4,})/) || [])[1]);
    if (!max) return { status: 'unknown', detail: 'в требованиях не указан диапазон зарплаты' };
    if (parsed.salaryNumber <= max) {
      return { status: 'match', detail: formatMoney(parsed.salaryNumber) + ' (в пределах ' + formatMoney(max) + ')' };
    }
    return { status: 'no', detail: formatMoney(parsed.salaryNumber) + ', бюджет до ' + formatMoney(max) };
  }

  function evalSchedule(parsed, req) {
    if (!parsed.schedule) return { status: 'unknown', detail: 'в резюме не указан график' };
    const schedule = normalize(parsed.schedule);
    const requirement = normalize(req);
    const remoteCandidate = /(удален|удалён|remote)/.test(schedule);
    const officeRequired = /(офис|полный день|5\/2)/.test(requirement);
    const remoteAllowed = /(удален|удалён|remote|гибрид)/.test(requirement);
    if (remoteCandidate && officeRequired && !remoteAllowed) {
      return { status: 'no', detail: parsed.schedule + ', требуется ' + req };
    }
    const tokens = ['полный день', 'полный', '5/2', '2/2', 'сменн', 'гибрид', 'удален', 'офис', 'свободн', 'частичн'];
    const reqTokens = tokens.filter(t => requirement.includes(t));
    const candTokens = tokens.filter(t => schedule.includes(t));
    if (reqTokens.length && candTokens.length && !reqTokens.some(t => candTokens.includes(t))) {
      return { status: 'no', detail: parsed.schedule + ', требуется ' + req };
    }
    return { status: 'match', detail: parsed.schedule };
  }

  function evaluateCriterion(key, parsed, req) {
    switch (key) {
      case 'education':  return evalEducation(parsed, req);
      case 'experience': return evalExperience(parsed, req);
      case 'management': return evalManagement(parsed);
      case 'tools':      return evalTools(parsed, req);
      case 'languages':  return evalLanguages(parsed, req);
      case 'ai':         return evalAI(parsed);
      case 'additional': return evalAdditional(parsed);
      case 'location':   return evalLocation(parsed, req);
      case 'salary':     return evalSalary(parsed, req);
      case 'schedule':   return evalSchedule(parsed, req);
      default:           return { status: 'unknown', detail: 'нет правила оценки' };
    }
  }

  /**
   * Score a parsed candidate against the vacancy's 10 fixed criteria.
   * @returns {{score:number, criteria:Array, matches:number, aiComment:string}}
   */
  function scoreCandidate(parsed, vacancy) {
    const criteria = (vacancy.criteria || CRITERIA).map((criterion, index) => {
      const req = criterion.requirement || criterion.defaultReq || '';
      const result = evaluateCriterion(criterion.key, parsed, req);
      return {
        key: criterion.key,
        label: criterion.label || (CRITERIA_MAP[criterion.key] || {}).label || criterion.key,
        index: index + 1,
        status: result.status,
        detail: result.detail,
        requirement: req,
        comment: STATUS_LABELS[result.status] + ' — ' + result.detail
      };
    });
    const matches = criteria.filter(c => c.status === 'match').length;
    return {
      score: clamp(matches * 10, 0, 100),
      matches,
      criteria,
      aiComment: criteria.map(c => c.index + '. ' + c.label + ': ' + c.comment).join('\n')
    };
  }

  /* ------------------------------------------------------------------ */
  /* Tasks                                                               */
  /* ------------------------------------------------------------------ */

  function buildTasks(score, missingContacts, now) {
    const createdAt = new Date(now || Date.now()).toISOString();
    const tasks = [];
    if (score >= 50) {
      tasks.push({
        id: uid('task'), type: 'contact_today', createdAt,
        dueAt: endOfDay(now).toISOString(), status: 'open',
        priority: 1
      });
    } else {
      tasks.push({
        id: uid('task'), type: 'check_later', createdAt,
        dueAt: endOfDay(addDays(now, 3)).toISOString(), status: 'open',
        priority: 1
      });
    }
    if (missingContacts.length) {
      tasks.push({
        id: uid('task'), type: 'request_contact', createdAt,
        dueAt: endOfDay(addDays(now, 3)).toISOString(), status: 'open',
        priority: score >= 50 ? 2 : 1,
        missing: missingContacts.slice()
      });
    }
    return tasks.sort((a, b) => a.priority - b.priority);
  }

  /* ------------------------------------------------------------------ */
  /* Pipeline                                                            */
  /* ------------------------------------------------------------------ */

  function candidateFromParsed(parsed, scoring, channel, now, aiExtracted) {
    const merged = Object.assign({}, parsed, aiExtracted || {});
    const missing = [];
    if (!merged.phone) missing.push('телефон');
    if (!merged.email) missing.push('email');
    return {
      id: uid('cand'),
      fullName: merged.fullName || 'Без имени',
      firstName: merged.firstName || '',
      lastName: merged.lastName || '',
      phone: merged.phone || '',
      email: merged.email || '',
      city: merged.city || '',
      salary: merged.salary || '',
      salaryNumber: merged.salaryNumber == null ? null : merged.salaryNumber,
      schedule: merged.schedule || '',
      education: merged.education || '',
      additionalEducation: merged.additionalEducation || '',
      experienceText: merged.experienceText || '',
      experienceYears: merged.experienceYears == null ? null : merged.experienceYears,
      management: merged.management == null ? null : merged.management,
      tools: Array.isArray(merged.tools) ? merged.tools.slice() : [],
      languages: Array.isArray(merged.languages) ? merged.languages.slice() : [],
      ai: merged.ai == null ? null : merged.ai,
      sources: [channel],
      firstResponseAt: new Date(now).toISOString(),
      lastResponseAt: new Date(now).toISOString(),
      score: scoring.score,
      criteria: scoring.criteria,
      aiComment: scoring.aiComment,
      missingContacts: missing,
      tasks: buildTasks(scoring.score, missing, now),
      recruiter: {
        status: 'Не рассмотрен',
        notes: '',
        purchasedContacts: '',
        interviewAt: null,
        statusChangedAt: new Date(now).toISOString()
      },
      updatedAt: new Date(now).toISOString()
    };
  }

  function mergeNonEmpty(candidate, parsed) {
    const writable = ['fullName', 'firstName', 'lastName', 'phone', 'email', 'city', 'salary', 'schedule',
      'education', 'additionalEducation', 'experienceText'];
    for (const key of writable) {
      if (!candidate[key] && parsed[key]) candidate[key] = parsed[key];
    }
    if (candidate.salaryNumber == null && parsed.salaryNumber != null) candidate.salaryNumber = parsed.salaryNumber;
    if (candidate.experienceYears == null && parsed.experienceYears != null) candidate.experienceYears = parsed.experienceYears;
    if (candidate.management == null && parsed.management != null) candidate.management = parsed.management;
    if (candidate.ai == null && parsed.ai != null) candidate.ai = parsed.ai;
    if ((!candidate.tools || !candidate.tools.length) && parsed.tools && parsed.tools.length) candidate.tools = parsed.tools.slice();
    if ((!candidate.languages || !candidate.languages.length) && parsed.languages && parsed.languages.length) candidate.languages = parsed.languages.slice();
    candidate.missingContacts = [];
    if (!candidate.phone) candidate.missingContacts.push('телефон');
    if (!candidate.email) candidate.missingContacts.push('email');
  }

  function addSource(candidate, channel) {
    if (!candidate.sources.includes(channel)) candidate.sources.push(channel);
  }

  /**
   * Run one incoming response through the whole pipeline.
   * Mutates vacancy (candidates) and returns a response record.
   *
   * @param {object} vacancy target vacancy card
   * @param {object} payload { channel, subject, text, receivedAt, fileName, vacancyId }
   * @param {object} [options] { aiResult } optional pre-computed AI scoring result
   */
  function processResponse(vacancy, payload, options) {
    const opts = options || {};
    const channel = SOURCES[payload.channel] ? payload.channel : 'email';
    const receivedAt = new Date(payload.receivedAt || Date.now()).toISOString();
    const text = String(payload.text || '');
    const subject = String(payload.subject || '');
    const classification = classifyIncoming(text, subject);
    const response = {
      id: uid('resp'),
      vacancyId: vacancy.id,
      vacancyTitle: vacancy.title,
      receivedAt,
      channel,
      subject: subject || '(без темы)',
      rawText: text,
      outcome: classification.outcome,
      reason: classification.reason,
      candidateId: null,
      candidateName: '',
      score: null,
      matchedBy: '',
      fileName: payload.fileName || ''
    };

    if (classification.outcome !== 'resume') {
      // A short follow-up from an existing candidate (for example just
      // "Резюме. ФИО … Телефон …") must still deduplicate instead of being
      // thrown away as "not a resume". Spam and newsletters stay filtered.
      if (classification.outcome === 'not_resume') {
        const shortParsed = parseResume(text, subject);
        const shortDup = findDuplicate(vacancy, shortParsed);
        if (shortDup) {
          const candidate = shortDup.candidate;
          addSource(candidate, channel);
          candidate.lastResponseAt = receivedAt;
          mergeNonEmpty(candidate, shortParsed);
          candidate.updatedAt = new Date().toISOString();
          response.outcome = 'duplicate';
          response.candidateId = candidate.id;
          response.candidateName = candidate.fullName;
          response.score = candidate.score;
          response.matchedBy = shortDup.matchedBy;
          response.reason = 'Повторный отклик распознан как дубль по признаку «' + MATCH_LABELS[shortDup.matchedBy] + '»: ' + candidate.fullName;
          return { response, candidate, classification, duplicate: true };
        }
      }
      response.reason = classification.reason;
      return { response, candidate: null, classification };
    }

    const parsed = parseResume(text, subject);
    if (opts.aiResult && opts.aiResult.parsed) {
      const aiParsed = opts.aiResult.parsed;
      Object.keys(aiParsed).forEach(key => {
        const value = aiParsed[key];
        if (value === '' || value == null) return;
        if (Array.isArray(value) && !value.length) return;
        parsed[key] = value;
      });
      if (aiParsed.fullName) {
        const parts = splitName(aiParsed.fullName);
        parsed.firstName = parts.first;
        parsed.lastName = parts.last;
      }
    }

    const duplicate = findDuplicate(vacancy, parsed);
    if (duplicate) {
      const candidate = duplicate.candidate;
      addSource(candidate, channel);
      candidate.lastResponseAt = receivedAt;
      mergeNonEmpty(candidate, parsed);
      candidate.updatedAt = new Date().toISOString();
      response.outcome = 'duplicate';
      response.candidateId = candidate.id;
      response.candidateName = candidate.fullName;
      response.score = candidate.score;
      response.matchedBy = duplicate.matchedBy;
      response.reason = 'Тот же кандидат по признаку «' + MATCH_LABELS[duplicate.matchedBy] + '»: ' + candidate.fullName;
      return { response, candidate, classification, duplicate: true };
    }

    const scoring = opts.aiResult && opts.aiResult.criteria
      ? scoreFromAICriteria(opts.aiResult.criteria, vacancy)
      : scoreCandidate(parsed, vacancy);

    const candidate = candidateFromParsed(parsed, scoring, channel, receivedAt, opts.aiResult && opts.aiResult.parsed);
    vacancy.candidates = vacancy.candidates || [];
    vacancy.candidates.push(candidate);

    response.candidateId = candidate.id;
    response.candidateName = candidate.fullName;
    response.score = candidate.score;
    response.outcome = 'new';
    response.reason = 'Новый кандидат: ' + candidate.fullName;
    return { response, candidate, classification, duplicate: false };
  }

  function scoreFromAICriteria(aiCriteria, vacancy) {
    const list = (vacancy.criteria || CRITERIA).map((criterion, index) => {
      const found = (aiCriteria || []).find(c => c.key === criterion.key);
      const status = found && ['match', 'no', 'unknown'].includes(found.status) ? found.status : 'unknown';
      const detail = found && found.comment ? found.comment : 'нет оценки';
      return {
        key: criterion.key,
        label: criterion.label,
        index: index + 1,
        status,
        detail,
        requirement: criterion.requirement || criterion.defaultReq || '',
        comment: STATUS_LABELS[status] + ' — ' + detail
      };
    });
    const matches = list.filter(c => c.status === 'match').length;
    return {
      score: clamp(matches * 10, 0, 100),
      matches,
      criteria: list,
      aiComment: list.map(c => c.index + '. ' + c.label + ': ' + c.comment).join('\n')
    };
  }

  /* ------------------------------------------------------------------ */
  /* Weekly report                                                       */
  /* ------------------------------------------------------------------ */

  function weekStart(value) {
    const d = startOfDay(value || Date.now());
    const day = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - day);
    return d;
  }

  function preferredReportWeek(now) {
    // The report covers the previous completed Mon–Sun week.
    return weekStart(addDays(now || Date.now(), -7));
  }

  function reportForWeek(state, weekStartValue) {
    const start = weekStart(weekStartValue || preferredReportWeek());
    const end = endOfDay(addDays(start, 6));
    const inPeriod = (value) => {
      if (!value) return false;
      const t = new Date(value).getTime();
      return t >= start.getTime() && t <= end.getTime();
    };

    const responses = (state.responses || []).filter(r => inPeriod(r.receivedAt));
    const openVacancies = (state.vacancies || []).filter(v => v.status === 'open');

    const perVacancy = (state.vacancies || []).map(v => {
      const vResponses = responses.filter(r => r.vacancyId === v.id);
      const newCount = vResponses.filter(r => r.outcome === 'new').length;
      const duplicateCount = vResponses.filter(r => r.outcome === 'duplicate').length;
      const strong = (v.candidates || []).filter(c => c.score >= 50);
      const interviewList = (v.candidates || []).filter(c => c.recruiter && c.recruiter.status === 'Собеседование' && inPeriod(c.recruiter.interviewAt || c.recruiter.statusChangedAt))
        .map(c => ({
          id: c.id,
          name: c.fullName,
          vacancy: v.title,
          at: c.recruiter.interviewAt || null,
          changedAt: c.recruiter.statusChangedAt || null
        }));
      return {
        id: v.id,
        title: v.title,
        status: v.status,
        responses: vResponses.length,
        resumes: newCount + duplicateCount,
        newCandidates: newCount,
        duplicates: duplicateCount,
        candidates: (v.candidates || []).length,
        strong: strong.length,
        strongCandidates: strong,
        shortage: strong.length === 0,
        interviews: interviewList.length,
        interviewList
      };
    });

    const interviewsTotal = perVacancy.reduce((sum, v) => sum + v.interviews, 0);
    const interviewList = perVacancy.reduce((list, v) => list.concat(v.interviewList), [])
      .sort((a, b) => new Date(a.at || a.changedAt || 0) - new Date(b.at || b.changedAt || 0));
    const newCandidates = responses.filter(r => r.outcome === 'new').length;
    const duplicates = responses.filter(r => r.outcome === 'duplicate').length;
    const spam = responses.filter(r => r.outcome === 'spam').length;
    const newsletters = responses.filter(r => r.outcome === 'newsletter').length;
    const notResume = responses.filter(r => r.outcome === 'not_resume').length;

    const sourceStats = {};
    Object.keys(SOURCES).forEach(code => {
      sourceStats[code] = { code, label: SOURCES[code].label, candidates: 0, interviews: 0, rate: 0 };
    });
    for (const v of state.vacancies || []) {
      for (const c of v.candidates || []) {
        if (!inPeriod(c.firstResponseAt)) continue;
        const interviewed = c.recruiter && c.recruiter.status === 'Собеседование';
        const source = (c.sources || [])[0];
        if (!source || !sourceStats[source]) continue;
        sourceStats[source].candidates += 1;
        if (interviewed) sourceStats[source].interviews += 1;
      }
    }
    const conversions = Object.values(sourceStats).map(s => {
      s.rate = s.candidates ? Math.round((s.interviews / s.candidates) * 100) : 0;
      return s;
    });
    const bestSource = conversions.slice().sort((a, b) => (b.rate - a.rate) || (b.interviews - a.interviews))[0] || null;

    const strongTotal = perVacancy.reduce((sum, v) => sum + v.strong, 0);
    const resumesTotal = perVacancy.reduce((sum, v) => sum + v.resumes, 0);
    const responsesTotal = perVacancy.reduce((sum, v) => sum + v.responses, 0);
    const shortages = perVacancy.filter(v => v.shortage && v.status === 'open');

    return {
      period: {
        start: start.toISOString(),
        end: end.toISOString(),
        label: 'с ' + formatDate(start) + ' по ' + formatDate(end)
      },
      openVacancies: openVacancies.length,
      resumes: { total: resumesTotal, byVacancy: perVacancy.map(v => ({ title: v.title, value: v.resumes })) },
      newCandidates,
      duplicates,
      strong: { total: strongTotal, byVacancy: perVacancy.map(v => ({ title: v.title, value: v.strong })) },
      shortages: shortages.map(v => v.title),
      shortageAll: perVacancy.filter(v => v.shortage).map(v => v.title),
      responses: { total: responsesTotal, byVacancy: perVacancy.map(v => ({ title: v.title, value: v.responses })) },
      conversions,
      bestSource,
      interviews: interviewsTotal,
      interviewList,
      spam,
      newsletters,
      notResume,
      perVacancy,
      totals: {
        incoming: responses.length,
        resumes: resumesTotal,
        newCandidates,
        duplicates,
        spam,
        newsletters,
        notResume,
        strong: strongTotal,
        interviews: interviewsTotal
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Optional AI scoring (OpenAI-compatible endpoint)                    */
  /* ------------------------------------------------------------------ */

  function aiPrompt(vacancy) {
    return 'Ты — ассистент рекрутера. Разбери текст отклика/резюме и оцени кандидата строго по 10 критериям вакансии. ' +
      'Верни ТОЛЬКО JSON без markdown: {"parsed": {"fullName": "", "phone": "", "email": "", "city": "", "salaryNumber": 0, "schedule": "", "education": "", "experienceText": "", "experienceYears": 0, "management": true/false/null, "tools": [], "languages": [{"code":"en","name":"английский","level":"B2"}], "ai": true/false/null, "additionalEducation": ""}, "criteria": [{"key":"education","status":"match|no|unknown","comment":"что именно совпало или не совпало"}]}. ' +
      'Критерии: ' + (vacancy.criteria || CRITERIA).map(c => c.key + ' — ' + (c.requirement || c.defaultReq)).join('; ') + '. ' +
      'Правило: ровно 10 критериев, status=match только при подтверждении в тексте, unknown если данных нет.';
  }

  async function aiScore(vacancy, text, settings) {
    const cfg = settings || {};
    if (!cfg.aiEndpoint || !cfg.aiKey) throw new Error('ИИ не настроен: укажите endpoint и API-ключ в настройках');
    const res = await fetch(cfg.aiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.aiKey
      },
      body: JSON.stringify({
        model: cfg.aiModel || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: aiPrompt(vacancy) },
          { role: 'user', content: 'Вакансия: ' + vacancy.title + '\n\nТекст отклика:\n' + text }
        ]
      })
    });
    if (!res.ok) throw new Error('ИИ вернул HTTP ' + res.status);
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) throw new Error('Пустой ответ ИИ');
    let parsed;
    try { parsed = JSON.parse(content); } catch (e) { throw new Error('ИИ вернул не JSON'); }
    if (!Array.isArray(parsed.criteria) || parsed.criteria.length !== 10) {
      throw new Error('ИИ вернул не 10 критериев');
    }
    return {
      parsed: parsed.parsed || {},
      criteria: parsed.criteria
    };
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  global.Engine = {
    CRITERIA, CRITERIA_MAP, SOURCES, TASKS, RECRUITER_STATUSES, STATUS_LABELS,
    uid, normalize, clamp, parseNumber, formatDate, formatDateTime, formatMoney,
    isoDate, startOfDay, endOfDay, addDays, weekStart, preferredReportWeek,
    splitName, nameKey, normalizePhone,
    parseResume, classifyIncoming, findDuplicate,
    scoreCandidate, scoreFromAICriteria, buildTasks,
    processResponse, reportForWeek,
    aiScore,
    field
  };
})(window);
