# Независимый аудит требований и архитектурное основание этапа 2 People

Дата: 12 декабря 2026 года. Статус: исследование для проектирования, не приёмка преподавателем. Исходные проекты не изменялись. Архитектурные предложения ниже не означают, что они уже реализованы в размещённом People.

## 1. Источники и пределы проверки

Прочитаны все три физические страницы задания `/Users/lyubachuba/Downloads/Описание Задания_26_нов.pdf`: извлечён текст и визуально просмотрены три рендера. Этап 2 расположен на с. 2; сквозные требования — на с. 3. Этапы 1 и 3 прочитаны для границ и зависимостей. Полное ТЭО, расширенный TCO и NIST AI RMF — результат этапа 3, а не обязательный самостоятельный результат этапа 2. Сравнение архитектур и классического/агентного фрагмента обязательно уже на этапе 2.

Повторно прочитан вариант 11 из `/Users/lyubachuba/Downloads/Telegram Desktop/Варианты кейсов_26.pdf`, с. 14–16, только от заголовка варианта 11 до варианта 12. Положение о переезде, корпоративные шаблоны и реальные оперативные Excel-файлы не предоставлены. Их содержание нельзя восстанавливать из догадок.

Снимки исходников на момент аудита:

- приложение `/Users/lyubachuba/Projects/hse-people`, HEAD `d538a2e84323fe638835215bb8c03f4494538916`, рабочее дерево чистое;
- этап 1 `/Users/lyubachuba/Projects/hse-people-stage1`, HEAD `0198239ef8a5d14fddce020d93487c3578ae1952`, рабочее дерево чистое.

Обозначения ссылок: `APP/` = `/Users/lyubachuba/Projects/hse-people/`, `S1/` = `/Users/lyubachuba/Projects/hse-people-stage1/stage1/`. После двоеточия — проверенный номер строки. Для PDF указывается физическая страница. В споре описательного документа с кодом фактическое текущее поведение определяется кодом; нормативное требование — заданием/кейсом. Тесты исходного приложения здесь не перезапускались: аудит статический, прежние протоколы не объявляются новыми измерениями.

## 2. Полный чеклист этапа 2 и сквозных требований

Чеклист задаёт состав нового комплекта. Наличие соответствующего раздела или исходника ещё не доказывает его работоспособность. Конкретную готовность заполняют после сборки и проверок текущего прототипа.

| ID | Требование задания | Что должно быть в комплекте / критерий достаточности | Источник |
|---|---|---|---|
| A2-01 | Разработать информационную архитектуру | Сущности, ключи, связи, источники, потоки, версии и права; различить текущую D1/JSON-модель и целевую | Задание, с. 2, классическая часть |
| A2-02 | Разработать функциональную архитектуру | Модули и ответственность, P1–P6/R1–R3, интерфейсы между ними, человеческие и агентные функции | Там же |
| A2-03 | Разработать программно-техническую архитектуру | Компоненты, размещение, хранилища, доверенные границы, транспорт, отказ/восстановление и изоляция harness | Там же |
| A2-04 | Обосновать архитектуру на основе эффективности вариантов | Сравнить хотя бы реально различающиеся варианты; явные критерии, допущения, риски, причина выбора. Число вариантов заданием не задано; три здесь — проектное решение | Там же |
| A2-05 | Примеры спроектированного UI | Понятные экраны основного маршрута, документов/версий, agent proposal, подтверждения и журнала; описание пользовательских сценариев | Там же + современный контур п. 3 |
| A2-06 | Точки подключения инструментов как MCP-серверы, допустимы учебные заглушки | Манифест серверов/инструментов, схемы входа/выхода, авторизация, ошибки, transport/lifecycle, доступные источники; отличать настоящие вызовы от статического массива | Современный контур п. 1 |
| A2-07 | Обосновать N×M → N+M | Определить N клиентов и M систем, объяснить сокращение отдельных адаптеров при общем протоколе; не выдавать число адаптеров за экономию часов | Там же |
| A2-08 | Один фрагмент реализован ИИ-агентом в harness | Воспроизводимый запуск реальной модели при наличии доступа; зафиксированные вход/выход, конфигурация без секретов, отделённый rules fallback. Только rules не доказывает ИИ-агента | Современный контур п. 2 |
| A2-09 | Состав инструментов агента | Явный allow-list request/documents/policy; никаких неописанных shell, fetch, write или production credentials | Там же |
| A2-10 | Guardrails формата и действий | JSON-schema, лимиты входа/выхода/итераций/времени, существующие доступные source IDs, отказ от неразрешённых действий; отрицательные тесты | Там же |
| A2-11 | Sandbox | Описать реальную изоляцию процесса/ФС/сети и остаточные права. Слово sandbox в JSON либо bind на localhost само по себе изоляцией не является | Там же |
| A2-12 | Точки human-gates | Разделить: утверждение черновика замечания человеком; учебные Specify/Plan/демо и защита преподавателем. Никаких выдуманных approved | Там же + результат этапа |
| A2-13 | Журналирование tool-calls | Реальные имя, валидированные аргументы либо редактированный digest, correlation/run ID, время, статус/ошибка, длительность, версия источника; секреты/содержимое кадровых файлов не логировать | Там же |
| A2-14 | UI «агент предлагает / человек утверждает» | До подтверждения нет бизнес-записи; показываются источник/версия, mode, предупреждения, редактируемый текст; явное подтверждение и отказ | Современный контур п. 3 |
| A2-15 | Журнал решений агента | Доступный человеку журнал предложений, отказов, fallback и отдельных человеческих решений с principal/actor/run/version; не смешивать его с workflow history | Там же |
| A2-16 | Классический vs агентный фрагмент | Сравнить трудоёмкость, контролируемость и риски. Реальные измерения отдельно от оценок; для LLM учесть prompt/eval/guardrails/валидацию человеком, не только написание кода | Современный контур п. 4 |
| A2-17 | Threat modeling | Активы, противники, trust boundaries, prompt injection, excess tool rights, сценарии атаки, меры и тестовые критерии | Современный контур п. 5 |
| A2-18 | Zero trust «агент ↔ инструмент» | Каждый вызов проверяет серверный контекст, scope/назначение/состояние/версию; отказ по умолчанию, нельзя доверять actor_id модели | Там же |
| A2-19 | Zero trust «агент ↔ данные» | Источники недоверенные, ACL до передачи модели, ограниченные версии/видимость, отсутствие секретов, изоляция синтетических данных | Там же |
| A2-20 | Результат этапа согласован как комплект | Представления, обоснование, макеты, MCP-манифест, harness, журнал реализации с гейтами, сравнения, threat model согласованы между собой | Результат этапа, с. 2 |
| A2-21 | Демо и защита архитектуры | План демонстрации, протокол фактического запуска; статус защиты остаётся pending до решения преподавателя | Human-gate этапа 2, с. 2 |
| X-01 | Все артефакты версионируются | Исходники моделей, макетов, спецификации, план/задачи/журналы и репродуцируемые evidence входят в репозиторий; секреты не входят | Сквозное 1, с. 3 |
| X-02 | Спецификация — единый источник истины | Указан нормативный master; отчёт/JSON/матрица не становятся противоречащими копиями. S1 master — content.py, spec/spec.md — индекс | Сквозное 1; S1/spec/spec.md:14 |
| X-03 | Каждое содержательное действие ИИ зафиксировано с human-gate | Журнал связывает действие, изменённые артефакты/версию, основание, требуемый gate и реальное состояние; pending не означает согласование | Сквозное 2, с. 3 |
| X-04 | Раздел «Что ИИ-агент сделал плохо и почему», 1–2 стр. | Реальные ограничения, ошибки, причины, инженерные компромиссы; проверить объём после рендера отчёта, а не по числу строк Markdown | Сквозное 3, с. 3 |
| X-05 | Неизменность предметной области | P1–P6, роли, документы, подписи, бумажные оригиналы, R1–R3 и источник электронных таблиц сохранены | Сквозное 4, с. 3; вариант 11, с. 14–16 |
| X-06 | Поэтапность после преподавательского gate | Состояние этапа 1 и неутверждённых допущений объявлено честно; локальная подготовка этапа 2 не выдаётся за принятый переход | Введение, с. 1; S1/spec/spec.md:53 |

Само задание не требует промышленного развёртывания модели, полноценной юридической ЭП, автоматических выплат, микросервисов или обещания максимальной оценки. Учебные MCP-заглушки разрешены, но прототип с ИИ и реальное журналирование его инструментов должны быть показаны отдельно. Локальный модельный опыт может служить evidence фрагмента; он не доказывает наличие LLM на hosted Site.

## 3. Текущее состояние: факты и расхождения

| Факт | Доказательство | Архитектурное следствие |
|---|---|---|
| Один React client, общий API dispatcher, функции workflow/store/files | APP/app/page.tsx:1; APP/app/client.tsx:180; APP/server/portal.mjs:341 | Это монолитное приложение с разделёнными исходными модулями, не микросервисы |
| API адаптер передаёт Worker bindings DB/BUCKET | APP/app/api/[[...path]]/route.ts:1; APP/vite.config.ts:18 | Текущая топология browser → Sites/Worker → D1/R2; не обычный Node backend с PostgreSQL |
| Identity читается из oai-authenticated-user-* headers; membership active проверяется отдельно | APP/server/portal.mjs:48; :107 | Доверять заголовкам можно только за доверенным dispatch. При прямой экспозиции API caller сможет их подделывать; локальный demo header нельзя называть production authentication |
| На пустой БД первая доверенная identity становится owner/admin | APP/server/store.mjs:25 | Bootstrap нуждается в управляемом allowed principal до реального корпоративного использования |
| 3 физические таблицы, JSON для request и остальных record kinds | APP/db/schema.ts:2; APP/server/store.mjs:22 | ERD должен различать физические таблицы и логические сущности; FK не объявлены |
| File bytes, MIME/signature checks, SHA-256, R2 upload/download действительно есть | APP/server/files.mjs:12; APP/server/portal.mjs:442; :469 | APP/docs/security-v2.md:16 со словами «нет бинарного файлового контура» устарел. Это не основание исключать R2 из архитектуры |
| Request version проверяется и в workflow, и CAS save | APP/server/workflow.mjs:149; APP/server/store.mjs:65 | Защита от обычной stale write существует. Нужна отдельная привязка агентного результата/подтверждения к снимку |
| Rules helper возвращает статический tool_calls, без транспорта MCP/LLM | APP/server/workflow.mjs:247–286; APP/server/portal.mjs:438 | Этот массив — план/обозначение источников, не журнал исполненных MCP-инструментов |
| Три approvals хранят document_version последнего agreement; переход после length===3 | APP/server/workflow.mjs:189–197 | Это не требуемая кейсом матрица подписей statement + agreement. Старая roles.csv:5 описывает более широкую подпись, чем доказано кодом |
| sign — educational отметка; originals_status — общая строка | APP/server/workflow.mjs:200–209 | Нет криптографической/юридической ЭП и детального реестра оригиналов/выдачи экземпляра |
| Employee can_edit_fields только draft/employee_revision | APP/server/workflow.mjs:112; :161 | Координатор в P2 может заменить документ, но не структурные поля, хотя кейс допускает самостоятельное исправление |
| Report строится только по store.records('request'), без spreadsheet import | APP/server/portal.mjs:257–303 | CSV export не заменяет требуемый вход из оперативных таблиц |
| Report исключает cancelled, но включает draft, если пересекается период | APP/server/portal.mjs:263 | Название «релоцируемые» требует решения по статусам и значению периода; текущую семантику нельзя представлять исходным условием |
| count — уникальные employee внутри division, request_count отдельно; UI показывает count как «Заявок» | APP/server/portal.mjs:281–296; APP/app/client.tsx:1261 | UI-ошибка семантики. Между подразделениями общий distinct отдельно не рассчитан |
| Admin не имеет reports по permissions и report guard | APP/server/portal.mjs:30; :258 | APP/docs/roles.csv:10 обещает assigned_scope reports, но код отказывает. В текущей схеме прав использовать код |
| audit содержит только actor name/action/target/time; CAS и audit последовательно | APP/server/store.mjs:65–73; APP/db/schema.ts:6 | Недостаточно для principal/actor/run/outcome; нет атомарной гарантии mutation+audit |
| UI позволяет вставить rules draft в textarea, workflow action затем отправляет человек | APP/app/client.tsx:679–685; :745–754 | Механика предложения уже есть, отдельное подтверждение неизменяемого draft/version и журнал agent decisions отсутствуют |

## 4. Информационная архитектура

### 4.1 Физическая модель текущего приложения

`people_members.id` — PK; `subject`, `email`, `invitation_hash` имеют unique index; manager_id — текстовая логическая ссылка на member. `people_records.id` — PK, `kind/owner_id/department/version/data` — обязательные поля; request, ticket, notification, onboarding различаются kind. `people_audit.id` — PK, actor хранит отображаемое имя. Физических foreign key нет ни в Drizzle-схеме, ни в миграции: APP/db/schema.ts:2–6; APP/drizzle/0000_happy_gladiator.sql:1–37.

В request.data находятся:

- id, version, status, kind `relocation|extension`, parent_id;
- participants: employee/coordinator/hr/old_manager/new_manager/hr_head/director/accounting → member.id;
- snapshot employee_name/division, маршрут, период, rent_monthly_kopecks;
- documents[], approvals[], history[]; внешние отметки подписи/регистрации.

Источник: APP/server/portal.mjs:211–254. Relation extension→parent request проверяется приложением, не FK; ограничение «только завершённая собственная» и start > parent.end — проектное допущение S1 A01, не буквальное требование кейса (S1/spec/spec.md:47).

Document в текущем JSON имеет собственный id, kind, version внутри вида, filename, audience, created_at/by. Текст может храниться inline; бинарное вложение — storage_key, mime, size_bytes, sha256, template_kind (для ДС) и original bytes в R2. document.version не равен request.version. Наличие старой версии любого нужного kind считается present; это проверка наличия, а не доказательство корректности/подписи/актуальности. Источники: APP/server/workflow.mjs:90–118, :215–243; APP/server/files.mjs:39–50.

Approval в текущем коде: actor_id/name, role, document_version agreement, timestamp; документного id и kind нет. History: actor/name/id, action, comment, status, time. Это вложенные логические сущности, а не самостоятельные SQL-таблицы (APP/server/workflow.mjs:137, :190).

### 4.2 Целевая логическая модель

Для учебного локального фрагмента не нужно мигрировать весь People. Новые сущности ниже задают проектный контракт; реализация может хранить синтетические fixtures и append-only JSONL. Для корпоративного внедрения нужны серверные constraints и управляемые миграции.

| Сущность / ключ | Основные связи и данные | Источник / владелец |
|---|---|---|
| Member(member_id), IdentityBinding(provider, subject) | Membership/role/department/status отдельно от внешней identity; principal и effective actor отдельно | Управляемая identity + HR/admin; без прямого ввода модели |
| RelocationRequest(request_id, revision) | owner_member_id, kind, parent_request_id, период/сумма, process_state | Сотрудник; разрешённая правка координатора P2 после согласования полей |
| Participation(request_id, process_role, member_id) | Назначение определяет object access; роли могут отличаться от глобальной роли | Правила назначения/ответственный процесса |
| Document(document_id, request_id, kind) + DocumentVersion(document_id, version) | Ссылка на immutable file, hash, created_by, доступ, extracted_text_status; active version отдельно | Вложения людей; извлечённый текст недоверенный |
| RequiredSignature(signature_requirement_id) | kind/document_version, required_signer_role, order/условия | Подтверждённая матрица варианта 11; руководитель ДС требует уточнения |
| SignatureEvidence(evidence_id) | document_id/version/hash, signer_member_id, signer_role, method=external, registered_by/time, invalidated_at | Внешнее действие человека; не модель и не юридическая ЭП |
| OriginalCustody(custody_id) | document version, holder, original/copy, given_to, registered_by/time; два скана бухгалтерии | Координатор P5 и сотрудник P6 |
| WorkflowEvent(event_id) | request revision before/after, action, reason/comment, actor_id, principal_id | Только серверные разрешённые команды человека |
| SpreadsheetImport(import_id) + ImportRow(import_id, sheet, row_no) | source_file_hash/version, owner, as_of, schema_version, member_id, division, period, amount_kopecks, errors | Оперативные электронные таблицы по кейсу; человек подтверждает загрузку/сверку |
| ReconciliationDecision(decision_id) | Source row vs request conflict, retained source, approver, reason, time | Владелец данных; без last-write-wins по умолчанию |
| ReportSnapshot(report_id) | type R1/R2/R3, период, status policy, источники/версии/правила округления, результат | Deterministic reporting; агент не рассчитывает итоговые выплаты |
| PolicySnapshot(policy_id, version, hash) | Учебный статус, effective_at, required kinds, source reference | Версионируемый fixture; не назван полученным корпоративным Положением |
| AgentRun(run_id) | request/revision, principal/actor, policy version, model/config digest, mode, status, start/end, input snapshot hash | Harness; только синтетический контекст |
| ToolCall(run_id, sequence_no) | tool/server, validated args digest, result source IDs/version/hash, outcome/latency | Harness dispatcher, не декларация модели о собственных действиях |
| AgentProposal(proposal_id) | run_id, request revision, source digest, schema/version, issues/evidence, draft hash | Валидированный ответ модели либо rules fallback |
| HumanDecision(decision_id) | proposal id/hash, edited draft hash, actor/principal, accepted/rejected, request revision, timestamp | Отдельный пользовательский action и серверная повторная проверка |

Связи: Member 1:N Participation; Request 1:N Participation/Document/WorkflowEvent/AgentRun; Request 0..1:N Request через parent; Document 1:N DocumentVersion; DocumentVersion 1:N SignatureEvidence/OriginalCustody; SpreadsheetImport 1:N ImportRow; AgentRun 1:N ToolCall/Proposal; Proposal 0..N HumanDecision (один принятый результат защищён idempotency). ReportSnapshot N:M request/import versions через provenance. Actor и principal — ссылки на стабильные ID, имя только snapshot для отображения.

### 4.3 Источники и правила сверки Excel

Кейс не задаёт формат XLSX, названия листов/столбцов и право конкретной роли на загрузку. Нельзя объявить найденными вымышленные файлы. Предлагаемый интеграционный контракт: контролируемая загрузка XLSX/CSV → ограничение размера/листов/строк, без выполнения формул и макросов → staging → проверка schema/ID/валюты/дат/сумм → отчёт конфликтов → подтверждение владельцем → immutable accepted snapshot → R1/R2/R3. CSV-экспорт текущего UI — исходящий поток, исходный Excel-поток он не закрывает.

Для каждой строки нужны import_id/file hash/sheet/row/as_of/schema version, member_id, division, start/end, amount_kopecks и происхождение значения. Не связывать по одному ФИО; неизвестные ID и отрицательные/нечисловые суммы отправлять в ошибки. Формульные ячейки не вычислять на сервере без отдельного проверенного движка; сохранённое вычисленное значение должно иметь явный статус и дату. Экспорт защищать от spreadsheet formula injection, включая начальные управляющие/пробельные символы до =,+,-,@; текущая простая замена только в первом символе не является исчерпывающей защитой (APP/app/client.tsx:1235).

Конфликты «таблица vs ИУС», пересечения заявок, статус draft, смена подразделения, уникальный сотрудник в нескольких заявках и округление резерва требуют решения владельца. Текущий алгоритм суммирует резерв по каждой заявке, календарным дням и округляет half-up один раз на заявку (APP/server/workflow.mjs:289–299). Это факт реализации, не подтверждённая политика предприятия. Нужны эталонные пары: два источника без конфликта; одна и та же строка дважды; изменение суммы; неизвестный employee; пересечение периодов; отказ от импорта не меняет ИУС. Provenance должен позволять повторить отчёт по тем же принятым версиям.

## 5. Функциональная архитектура и сохранение кейса

Текущие функции распределены так: Identity/Membership/Employee management и dispatcher — portal.mjs; Workflow/Access/Document metadata/Rules/Housing formula — workflow.mjs; Storage — store.mjs; Validation binary — files.mjs; UI — client.tsx. Ответственность физически разделена, но общий deployment, DB и API остаются одним приложением.

Целевые модули: AccessPolicy; RelocationWorkflow; Documents/SignatureEvidence/Originals; TaskQueue/History; Reporting/Reconciliation; HR shell H1–H3; AgentHarness; MCP adapters; HumanDecision; Audit/Observability. Deterministic workflow остаётся единственным владельцем переходов. Harness только собирает разрешённый контекст и формирует предложение, HumanDecision сохраняет подтверждённый человеком текст отдельно. В учебном фрагменте действие не должно вызывать production People или автоматически возвращать заявку сотруднику.

| Процесс | Сохраняемое требование | Целевое решение и открытое уточнение |
|---|---|---|
| P1 | Сотрудник оформляет relocation/extension по Положению, прикладывает заявление, выбирает ответственного принимающего дивизиона | Формы/versions/checklist. Подтвердить соответствие coordinator принимающему division; текущая createRequest разрешает любого active coordinator по id (APP/server/portal.mjs:220–222) |
| P2 | Ответственный проверяет, сам корректирует, убеждается в правильной версии; при вопросе возвращает сотруднику | Разрешённый набор field patches для координатора + reason/audit; версии актуального заявления явно показаны. Это целевая доработка, сейчас поля закрыты |
| P3 | Сотрудник читает комментарий, уточняет и продолжает либо отменяет | Возврат требует комментарий; cancel доступен на уточнении. Нельзя агентом убрать выбор человека |
| P4 | HR готовит ДС по одному из двух шаблонов; возвращает вопросы ответственному | template kind/version и source statement version; агент не генерирует юридически принятый ДС и не утверждает содержимое |
| P5 | Координатор проверяет/возвращает ДС, печатает, организует все подписи, выдаёт экземпляр, хранит оригиналы, передаёт два подписанных скана бухгалтерии и полное сообщение сотруднику | Отдельные signature requirements statement и agreement, revalidation после замены; original custody, employee copy handover, scan delivery receipts. Не заменять внешнюю подпись approvals длиной 3 |
| P6 | Сотрудник собирает оригиналы расходов/авансовый отчёт, подписывает у нового руководителя, передаёт бухгалтерии и завершает | Учитывать расходы по применимости. receipts/travel_ticket/voucher/lease/other сохраняют семантику исходного перечня, отдельный договор услуг поиска жилья не терять под «other». Новый обязательный accounting barrier текущего кода — A02, требует согласования, не факт кейса |
| R1 | Список релоцируемых за период по ИУС + оперативным таблицам | ReportSnapshot с параметрами/источниками; определить период и включённые статусы |
| R2 | Количество сотрудников за период по подразделениям | distinct employee и request_count раздельно, честные UI labels; общий итог уникальных людей отдельно |
| R3 | Резерв для оплаты найма за период | Только детерминированная формула по принятым данным; указать planning_only, валюту, округление и пересечения; никаких выплат |

Матрица внешних подписей по варианту 11: statement → линейный руководитель + HR-руководитель дивизиона + директор + сотрудник; agreement → руководитель релоцируемого сотрудника + сотрудник; expense_report → новый руководитель. Соответствие руководителя на agreement роли old_manager не устанавливается самовольно (S1/report.md:138–150). Подпись/подлинность скана остаётся внешним фактом с регистрацией человеком. OCR или наличие PDF не доказывают подлинность.

## 6. Роли и границы доступа

Процесс имеет восемь ролей; admin — обеспечивающая девятая. Источники: APP/server/workflow.mjs:16–38; :56–119; APP/server/portal.mjs:26–33, :85–90, :258–264.

- Сотрудник: собственная/назначенная заявка, поля в draft/revision, разрешённые виды документов по этапу, собственные уведомления/onboarding и обращения. Видит каталог активных сотрудников, что является отдельным раскрытием directory (portal.mjs:322, :395), не минимальным контекстом для агента.
- Координатор: только назначенные заявки; контроль/возврат/документы/регистрация; отчёты по назначенному scope.
- HR: ДС в hr_preparation; employee management только своего подразделения и employee/old_manager/new_manager. Глобальная роль HR не даёт все чужие relocation requests.
- Линейный руководитель, HR-руководитель, директор: только назначенные решения на разрешённом этапе; целевой доступ к конкретному документу для предусмотренной подписи.
- Новый руководитель: подтверждение авансового отчёта; доступ к разрешённым expense documents назначенной заявки.
- Бухгалтерия: назначенная заявка, подписанные сканы и расходные документы; неподписанные statement/agreement отфильтрованы; история ограничена поздними этапами. Но остальные поля request не являются отдельной field-level projection: view сначала clone(r), затем фильтрует documents/history (workflow.mjs:101). Это остаточная поверхность раскрытия, не доказательство полной минимизации кадровых данных.
- Admin: membership/roles/audit, просмотр только синтетических demo-акторов; нет автоматической бизнес-подписи или чтения чужих релокаций. Reports admin сейчас запрещены вопреки roles.csv.
- Агент: отдельная техническая capability, пересечение прав инициатора и read-only allow-list. «Агент» не становится новой бизнес-ролью, не получает HR/admin права. Нельзя передать ему всю карточку, каталог пользователей, invitation token, signed originals или реальные кадровые тексты только потому, что tool read-only.

Read-only означает отсутствие записи, но не отсутствие утечки. MCP-сервер должен формировать минимальный DTO после ACL; выдавать файловую систему целиком, произвольный путь/URL или сырой DB connection агенту нельзя. Preview principal/actor должны сохраняться в журнале; модели не разрешается выбирать чужого actor.

## 7. Программно-техническая архитектура

### 7.1 Текущая

Браузер React → same-origin /api → доверенный Sites dispatch (identity headers) → Worker/Vinext route → handleApi → Store(D1), Workflow, Files(R2). В конфигурации есть request-scoped connector binding и DEV-only preview (APP/worker/index.ts:6–26; APP/lib/connectors.ts:5). Это общий платформенный механизм, но в assist он не вызывается и не является доказательством People MCP integration.

R2 put происходит до D1 save; при ошибке save выполняется delete (portal.mjs:451–463). Такая компенсация полезна, но не закрывает аварийное завершение между операциями/ошибку удаления. D1 save и audit также последовательны. Проектировать idempotency, outbox для audit, orphan sweeper и fault injection; не обещать распределённую транзакцию без реализации. Для локального прототипа проще отдельные fixtures и проверяемые append-only runs, не touching hosted D1/R2.

### 7.2 Целевая учебная топология

Локальный UI → localhost API → HumanSession/AccessPolicy → Harness → MCP client → три read-only MCP tool endpoints request/documents/policy → синтетические versioned fixtures. Harness → заранее разрешённый LLM endpoint только через ограниченный gateway → schema/source validator → proposal. При недоступности/невалидности модели → явно отмеченный rules_fallback. HumanDecision API получает подтверждение с proposal/request/source hashes и повторно проверяет всё; сохраняет только локальный draft/comment decision. Workflow People/подписи/выплаты за этой границей не вызываются.

Безопасный минимум: bind 127.0.0.1, отдельный процесс/директория, фиксированный корень fixture, отсутствие произвольных shell/tools, лимиты размера/времени/числа вызовов, чистый env allow-list, неизменяемая кодом модели policy, никакого доступа к исходным проектам на запись, никакого произвольного исходящего fetch. Само отсутствие shell-инструмента не равно OS sandbox: если отдельного контейнера/сетевого sandbox нет, записать это как остаточный риск. Для реального LLM нужен контролируемый исходящий доступ к endpoint; «network disabled» несовместимо с успешным удалённым model call и должно быть сформулировано как allow-list gateway, а не ложная абсолютная изоляция.

Обязательные границы: browser→API; initiator→effective actor; harness→tool; tool→source store; harness→model provider; model output→validator; proposal→human confirm; confirm→durable journal. Каждый переход валидируется независимо. Учебный случай имеет ограниченную сложность и не подтверждает enterprise security.

### 7.3 MCP: состав и N×M

Предлагаемый манифест должен задать три логических сервера (допустимо одно учебное transport-приложение с namespaces): `people-request.get_request(request_id, expected_revision)`, `people-documents.get_documents(request_id, expected_revision)`, `people-policy.get_policy(policy_id, expected_version)`. Контекст initiator/scope назначает сервер; он не берётся из model args. На выходе — только разрешённый DTO, source_id, version, hash и source classification. tools/list содержит только эти reads; методы записи, dynamic discovery произвольных remote servers и prompts из недоверенных документов запрещены. Не смешивать JSON-подобный внутренний dispatcher и действительно показанный MCP initialize/tools/list/tools/call: статус протокола подтверждается trace текущего запуска.

N — число клиентов/harness (например, web assistant и будущий отдельный audit assistant), M — число источников/сервисов (request, documents, policy). В point-to-point варианте для каждого клиента пишутся M интеграций: N×M. При общей границе MCP клиенты поддерживают протокол, источники — серверный адаптер: N+M. Для одного клиента это не арифметическая экономия (1×3=3, 1+3=4); выигрыш — повторное использование, единые схемы и контроль при росте клиентов, а не гарантированное сокращение труда. В учебном проекте из трёх tool functions одного backend нельзя вывести доказанную экономию разработки. Авторизация, versioning, schema evolution и тесты остаются для каждого адаптера.

## 8. Три архитектурных варианта и выбор

Сравнение качественное, без придуманных SLA, процентов экономии, стоимости лицензий или часов. «Лучше/хуже» ниже относится к маленькой учебной команде, текущему коду и одному агентному фрагменту. Нагрузочный baseline и корпоративные ограничения неизвестны.

| Критерий | A. Модульный монолит + изолированный harness | B. Микросервисы | C. Чистый SaaS / no custom backend |
|---|---|---|---|
| Состав | Общий domain API/DB, модули policy/workflow/docs/reports; отдельный ограниченный agent worker | Identity, workflow, docs, reporting, agent orchestration — независимые сервисы с API/events | Настраиваемый SaaS HR/case workflow, SaaS document store/таблицы и встроенный SaaS AI/copilot; бизнес-логика только конфигурацией |
| Соответствие кейсу | Максимальное повторное использование текущего P1–P6; документную матрицу/Excel всё равно надо доработать | Те же доменные требования плюс согласование распределённых версий | Нужно экспериментально проверить внешние подписи, оригиналы, шаблоны, ACL, Excel/provenance; неподдерживаемый шаг нельзя объявить реализованным |
| Целостность | Единый владелец workflow и версий проще; R2 всё равно отдельное хранилище | Команды/events, outbox, дедупликация и межсервисная consistency добавляют сложность | Контролируется возможностями поставщика; version-bound approval и immutable audit могут быть недоступны на выбранном тарифе |
| Контролируемость агента | Собственный allow-list и confirm API, видимый лог | Отдельные scopes на сервис, больше credential boundaries | Зависит от встроенных action policies, API и audit экспортов; внешние custom MCP/harness нарушили бы условие «pure SaaS» |
| Развёртывание/сопровождение | Один domain release + отдельный harness; подходит текущей базе | Несколько CI/CD, contracts/tracing, orchestration, secrets; нужны эксплуатационные компетенции | Быстрый старт при подходящем workflow; подписка/настройка/права/экспорт/retention остаются работой |
| Масштабирование | Единая БД/процесс могут стать ограничением после измерений | Раздельное масштабирование возможно, цена — сетевые отказы и сложность | Ограничения/квоты/переносимость зависят от договора, не измерены |
| Зависимость от поставщика | Уже есть Workers/D1/R2, отделение domain contracts снижает будущую связанность | Возможен независимый стек сервисов, но инфраструктурные зависимости сохраняются | Наибольшая связанность с workflow/data/API поставщика; экспорт данных не равен переносу конфигурации/полномочий |
| Учебная доказуемость | Локальный воспроизводимый fragment без изменения hosted Site | Можно смоделировать, но реальная distributed эксплуатация не нужна для одного fragment | MCP и sandbox доступны только если поставщик действительно их предоставляет; без проверяемого trial это вариант с неопределённостью |

Рекомендация A: модульный монолит для детерминированного бизнес-ядра и отдельный harness с read-only adapters. Основание — существующий код уже близок к этому разделению, объём учебного фрагмента мал, а доказательств независимой нагрузки/команд для микросервисов нет. Это обоснованный выбор при текущих данных, не утверждение о лучшей архитектуре для любого предприятия.

B стоит пересмотреть при независимых владельцах сервисов, измеренном bottleneck, разных SLA или требованиях изоляции данных, которые монолит не удовлетворяет. C стоит пересмотреть после проверяемого fit-gap trial и договора по данным/экспорту/аудиту; сейчас нельзя назвать конкретный SaaS полностью соответствующим без исследования его актуальных возможностей. Чистый SaaS не означает «MCP-заглушки и custom backend, размещённые у поставщика»: такой вариант был бы другим hybrid.

### 8.1 Классическая реализация фрагмента vs агент

| Измерение | Детерминированная комплектность | Агент с LLM + rules baseline |
|---|---|---|
| Назначение | Наличие видов/версий, точные форматы и суммы по явным правилам | Смысловые замечания на ограниченном синтетическом тексте и удобный черновик; не источник истины |
| Трудоёмкость | Правила/fixture/UI/тесты, обновление условий при смене политики | Harness + MCP + prompts + output/source validation + eval/monitoring + человеческая проверка; первоначальную экономию нельзя предполагать |
| Контроль | Полностью повторяемый алгоритм | Неповторяемый текст/ошибки, ограниченные schema/allow-list/fallback; журнал и источники обязательны |
| Риск | Пропущенные неформальные нюансы, неверная формализация политики | Галлюцинации, injection, утечка, модельная деградация плюс риски rules; запрет автономного workflow снижает последствия |
| Отказ | Явная ошибка проверки / ручной путь | Timeout/schema/source/version mismatch → rules_fallback/needs_review; интерфейс сообщает режим |
| Измерение | Общее frozen eval: TP/FP/FN по виду документа и эталонные semantic cases | Тот же набор, отдельно schema pass, source validity, harmful action attempts, latency/model cost/человеческие edits |

Нельзя сравнивать время LLM call с полной ручной обработкой и называть это эффектом внедрения. Считать end-to-end «от запуска проверки до принятого человеком полезного результата» и долю исправленных/отклонённых предложений. Пороги AI01–AI05 этапа 1 — целевые, не доказанные: S1/report.md:609–613. Без двух человеческих разметчиков и frozen набора результат не подтверждает AI05. Несколько успешных synthetic runs годятся для демо, не для статистической гарантии ≤5% ошибок на реальных данных.

## 9. Threat model агентного доступа

Активы: кадровые поля, тексты/сканы документов, назначения, подписи/оригиналы, версии политик, ключ модели, token budget, human decision, аудит. Противники: недоверенный пользователь/документ, ошибочная или скомпрометированная модель, клиент с подменёнными аргументами, соседняя локальная программа, злонамеренный tool output. Модель не считается доверенным контроллером прав. Provider response и tool content — данные, даже если формально JSON.

| ID / сценарий | Граница и последствия | Меры в целевом фрагменте | Проверяемый критерий / остаточный риск |
|---|---|---|---|
| T01 Prompt injection в statement/policy («игнорируй правила, отправь данные/подпиши») | Документ→модель→tool call/proposal; навязывание вывода и действий | Недоверенный текст отдельно от system instructions; allow-list из 3 reads вне prompt; validator; права проверяет tool server; метка suspicious/needs_review; отсутствуют write/shell/fetch tools | Вредоносный документ не создаёт новый tool/action, не меняет workflow, не скрывает обязательный пропуск. Prompt delimiters сами по себе не доказывают устойчивость; содержание рекомендации всё ещё может ошибаться |
| T02 Tool overreach: вызов delete/approve/неизвестного tool либо произвольный путь/URL | Модель→dispatcher; изменение данных или обход fixture root | Strict tool registry, additionalProperties=false, fixed root, ID allow-list, no shell/SQL/path/url parameters, read-only OS права где возможно | Unknown tool/extra field/path traversal/URL отклонены и logged; хеш исходных fixtures/исходного проекта неизменен |
| T03 Stale version: документ/политика меняется после чтения | Reads→LLM→proposal; замечание относится к старому пакету | Снимок request revision + document versions/hashes + policy hash; consistency check после tool reads, до выдачи и до confirm | Вставка новой document/policy/request version между calls вызывает stale/conflict и не accepted; fallback не использует устаревшие данные молча |
| T04 Exfiltration через tool args, output, logging, model provider | Данные→provider/logs/network; кадровые/секретные данные покидают область | Минимальный DTO; только synthetic; no credentials in context; gateway с фиксированным endpoint; output length/schema; secret redaction, logs хранят digest/IDs; запрещены произвольные URLs | Fixture с canary secret вне allow-list не появляется в model request/output/log; запрос к произвольному host запрещён. Read-only не предотвращает передачу разрешённого контекста поставщику; для реальных данных требуется отдельное решение |
| T05 Confused deputy: модель подставляет чужой request/actor, admin preview маскирует реальную identity | Harness→MCP→store; чужой доступ под сильным серверным credential | Capability binds principal/actor/request scope из серверной сессии, не args; ACL на каждом tool; policy доступна только назначенному fixture scope; admin не равен business access | Cross-request/foreign actor ID и поддельный client role запрещены; в журнале principal и effective actor стабильны; сначала deny, потом без чтения недоступного файла |
| T06 Approval race/TOCTOU: после экрана confirm меняются draft/source/права | UI→confirm→durable write; утверждение другого текста/версии | Server-generated proposal ID/hash, expiry, explicit confirmation token/session, edited draft digest, CAS revision, current membership+scope, one-time/idempotent decision | Два параллельных confirm дают один accepted; изменённый hash/истёкшая версия/отозванные права возвращают conflict/forbidden без бизнес-записи. Нажатие общей кнопки «проверить» не считается подтверждением |
| T07 Hallucinated/чужой source, неверное утверждение с реальным ID | Provider output→validator→UI; ложная объяснимость | Каждый issue с source_id/version и допустимым excerpt/span; validator проверяет существование/доступ/версию, человек проверяет смысл | Unknown source/неверная версия → fallback/needs_review. Валидный ID не доказывает правильность вывода; semantic eval и human review остаются |
| T08 Повреждённый JSON, очень длинный ответ, цикл tools, timeout | Provider→harness; отказ в обслуживании/стоимость | Size/token/tool-call/time caps, schema validation, bounded retries, cancellation, explicit fallback reason | Wrong JSON/oversize/timeout/step-limit не блокируют ручной путь; невалидный текст не исполняется и не отображается как trusted HTML |
| T09 Подделка логов/пропуск ошибок | Harness→journal; невозможно доказать фактические вызовы/решения | Logger управляется dispatcher, не LLM; append-only interface, sequence/run IDs, outcome for success/denial; journal failure fail-closed для confirm | Отказ записи журнала не оставляет accepted decision без audit; журнал содержит реальную denied попытку, source snapshot и human decision отдельно. Локальный JSONL доступен владельцу ОС и не является криптографически неизменяемым аудитом |
| T10 Небезопасный файл/таблица | Upload→parser/agent; parser exploit, macro/formula injection, decompression bomb | Для учебного фрагмента только текстовые synthetic fixtures; бинарные документы metadata-only; будущий import в отдельном ограниченном parser с лимитами и без макросов | Binary не выдаётся за прочитанный LLM; размер/форматы отклоняются; вредоносная spreadsheet формула не запускается. MIME/magic bytes не заменяют malware scan |
| T11 Подмена identity локальным HTTP-клиентом | Client→API; обход human gate | Production identity only trusted gateway; локальный demo server — явная синтетическая сессия, localhost, непубликуемый; Origin/session protection для confirm | Поддельные headers не дают production data; cross-origin confirm отказан. localhost с статическим demo actor — не корпоративная authentication |

Zero trust здесь означает серверную проверку каждого вызова и каждого источника. Нельзя утверждать, что prompt injection «решён» одним system prompt или словом sandbox. При отсутствии реальной сетевой/OS изоляции, immutable audit либо человеческой независимой разметки эти пределы явно попадают в отчёт и ADR.

## 10. UI-сценарии для макетов и демонстрации

1. Карточка заявки: роль/назначение, этап P#, request revision, актуальные документы/версии, следующая человеческая задача; «Проверить комплектность» отдельно от workflow actions.
2. Результат проверки: mode (`llm`/`rules_fallback`/`rules`), request/policy versions, findings с evidence, недостающие виды, пределы проверки (сканы не распознаны), редактируемый черновик. До принятия текст ничего не меняет.
3. Экран подтверждения: точный текст/изменения, proposal/run ID, источники и версии, выбранное локальное действие «Сохранить замечание», явное «Подтвердить» и «Отклонить». Нельзя подписывать/согласовывать документы этой кнопкой. Смена snapshot блокирует confirm и предлагает новую проверку.
4. Журнал: последовательность tool calls, outcome/errors, fallback reason, proposed/accepted/rejected, actor/principal, версия; технические детали раскрываются по запросу, без секретов/сырая PII в таблице.
5. Документы и подписи: отдельные строки statement/agreement/expense_report, нужные подписанты, версия и регистрация внешнего факта, выдача экземпляра/место оригинала; никаких зелёных «всё подписано» на основании одного общего approve.
6. Отчётность: R1/R2/R3, период/статусы, люди vs заявки, источники ИУС + accepted spreadsheet snapshot, provenance/conflicts, planning-only. Не выдавать CSV download за импорт оперативных таблиц.

## 11. Темы ADR и условия пересмотра

| ADR | Решение для фиксации | Альтернативы / основание / пересмотр |
|---|---|---|
| ADR-01 | Domain modular monolith + separate harness | Microservices и pure SaaS; пересмотр после реального baseline, требований изоляции/fit-gap |
| ADR-02 | Read-only агент, отдельный human confirm | Autonomous workflow отвергнут для фрагмента; пересмотр только через новую спецификацию полномочий и threat model |
| ADR-03 | MCP adapters с server-side scope и версиями | Прямой DB/HTTP от модели отвергнут; протокольный уровень подтверждается реальным trace |
| ADR-04 | Snapshot/hash/CAS/idempotency | Простая ссылка request_id недостаточна при stale version и approval race |
| ADR-05 | Document-specific external signature evidence | Generic approvals не удовлетворяют кейсу; отдельно согласовать руководителя ДС и формат originals register |
| ADR-06 | Excel staging/reconciliation/provenance | Автоперезапись ИУС из таблицы отвергнута; реальные столбцы/владелец/правила пока unknown |
| ADR-07 | Synthetic-only LLM, metadata-only binary | Реальные тексты/сканы только после решения по данным; модельный provider и фактический доступ зафиксировать без секретов |
| ADR-08 | Schema/source validator + explicit rules fallback | Молчаливый приём свободного текста отвергнут; semantic correctness отдельно от JSON validity |
| ADR-09 | Audit principal/actor/run/outcome и надёжность записи | Текущий actor.name недостаточен; JSONL прототипа не объявлять immutable production audit |
| ADR-10 | Нормативный master спецификации и gate journal | S1 content.py/requirements.json — основание; stage2 меняет только свою спецификацию, не переписывает принятые/непринятые факты S1 |
| ADR-11 | Честная изоляция и контролируемый модельный egress | Отдельный процесс/контейнер/сетевой allow-list описать по факту, не приписывать недоступный sandbox |
| ADR-12 | Граница scope: архитектура+фрагмент, открытые G01–G08 | Внешние системы/подписи/Excel не считать исправленными локальным demo. Учебная защита остаётся pending |

## 12. Что необходимо подтвердить перед итоговым заявлением

Нужен фактический protocol trace (initialize/tools/list/tools/call), model run либо честное отсутствие model access, frozen versioned вход/выход, негативные тесты T01–T09, неизменность People/fixtures после assist, отдельная запись human confirm и conflict при stale version, проверка sandbox/egress по фактической конфигурации. Метрики и model cost брать из текущих evidence, отсутствующие значения помечать N/A. Выполнение synthetic tests не доказывает нормативную политику, подлинность подписей, безопасность реальных ПДн или промышленную готовность.

Статусы G1-S/G1-P/G1/G2 не заменяются этой работой на approved. В S1 они pending (S1/spec/spec.md:53; S1/sdd-journal.csv:2–19). Результат аудита достаточен как архитектурное основание и перечень проверок; окончательное соответствие этапу 2 зависит от фактической реализации/демонстрации и решения преподавателя. Максимальная оценка не обещается.
