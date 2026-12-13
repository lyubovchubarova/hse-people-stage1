const COURSES = [
  {
    id: "COURSE-SECURITY",
    title: "Учебный курс: цифровая безопасность",
    description:
      "Два коротких урока о защите доступа и проверке подозрительных сообщений. Синтетический учебный материал.",
    category: "Безопасность",
    paid: false,
    price_kopecks: 0,
    duration_minutes: 20,
    lessons: [
      {
        id: "SECURITY-ACCESS",
        title: "Защита доступа",
        content:
          "Используйте уникальный пароль для каждого сервиса и менеджер паролей. Включайте многофакторную аутентификацию, если она доступна. Не передавайте коды подтверждения коллегам и не сохраняйте секреты в открытых документах. Практика: найдите настройки защиты в учебной учётной записи, не вводя настоящие пароли в этот портал.",
      },
      {
        id: "SECURITY-MESSAGES",
        title: "Проверка сообщений",
        content:
          "Перед переходом по ссылке проверьте адрес отправителя и домен назначения. Срочность и просьба раскрыть код доступа требуют дополнительной проверки через известный канал. Подозрительное вложение не открывайте; сообщите о нём через принятый в вашей организации канал. Практика: сравните вымышленные адреса help@example.test и help@examp1e.test.",
      },
    ],
  },
  {
    id: "COURSE-DATA",
    title: "Учебный курс: работа с данными",
    description:
      "Качество данных, интерпретация метрик и аккуратное распространение результатов на вымышленных примерах.",
    category: "Аналитика",
    paid: false,
    price_kopecks: 0,
    duration_minutes: 25,
    start_date: "2027-01-19",
    lessons: [
      {
        id: "DATA-QUALITY",
        title: "Проверка качества",
        content:
          "Начинайте анализ с вопроса и определения единицы наблюдения. Проверьте пропуски, дубликаты, период и единицы измерения. В учебной таблице из 10 строк две одинаковые записи не означают двух разных сотрудников. Практика: опишите, как изменится среднее время обработки, если одна заявка случайно продублирована.",
      },
      {
        id: "DATA-INTERPRETATION",
        title: "Выводы и ограничения",
        content:
          "Указывайте размер выборки и период рядом с метрикой. Совместное изменение двух показателей само по себе не доказывает причинную связь. Делитесь только необходимыми агрегатами и проверяйте права получателя. Практика: сформулируйте вывод по вымышленным 12 заявкам, отдельно назвав наблюдение и гипотезу о его причине.",
      },
    ],
  },
  {
    id: "COURSE-PRODUCT",
    title: "Учебный курс: продуктовый эксперимент",
    description:
      "Платный демонстрационный курс: доступ после согласования заявки на обучение. Оплата не проводится.",
    category: "Продукт",
    paid: true,
    price_kopecks: 1500000,
    duration_minutes: 40,
    lessons: [
      {
        id: "PRODUCT-HYPOTHESIS",
        title: "Проверяемая гипотеза",
        content:
          "Опишите потребность пользователя и ожидаемое изменение поведения. До эксперимента выберите основную метрику и ограничивающие показатели. Пример: более понятная форма может уменьшить число незавершённых учебных заявок. Практика: запишите критерий успеха и причину остановки эксперимента без использования реальных персональных данных.",
      },
      {
        id: "PRODUCT-RESULTS",
        title: "Решение по результату",
        content:
          "Сопоставляйте результат с заранее выбранным критерием, учитывайте неопределённость и нежелательные последствия. Изменение метрики на маленькой выборке может быть случайным. Практика: для вымышленного улучшения на 3 процента перечислите, что ещё нужно узнать перед запуском: объём выборки, период, распределение по группам и влияние на ошибки.",
      },
    ],
  },
];

const ASSETS = [
  {
    id: "ASSET-LAPTOP-1",
    name: "Учебный ноутбук",
    type: "laptop",
    serial: "DEMO-LAP-001",
  },
  {
    id: "ASSET-MONITOR-1",
    name: "Учебный монитор",
    type: "monitor",
    serial: "DEMO-MON-001",
  },
  {
    id: "ASSET-HEADSET-1",
    name: "Учебная гарнитура",
    type: "headset",
    serial: "DEMO-HS-001",
  },
];

/** Adds fictional catalogs only; never resets issued assets or existing data. */
export function seedWorkplace(db) {
  return db.transaction(() => {
    const initialized = db.sqlite
      .prepare("SELECT value FROM runtime_settings WHERE key='initialized'")
      .get();
    if (initialized?.value !== "synthetic-demo") return;
    const insert = db.sqlite.prepare(
      "INSERT OR IGNORE INTO people_records (id,kind,owner_id,department,version,data) VALUES (?,?,?,?,?,?)",
    );
    for (const course of COURSES) {
      const data = { ...course, version: 1, synthetic: true };
      insert.run(
        data.id,
        "workplace_course",
        "workplace-catalog",
        "Технологии",
        1,
        JSON.stringify(data),
      );
    }
    for (const asset of ASSETS) {
      const data = {
        ...asset,
        status: "available",
        department: "Технологии",
        version: 1,
        synthetic: true,
      };
      insert.run(
        data.id,
        "workplace_asset",
        "workplace-catalog",
        "Технологии",
        1,
        JSON.stringify(data),
      );
    }
  });
}
