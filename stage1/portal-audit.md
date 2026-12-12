# Фактологическая сверка People v2 для этапа 1

Дата сверки: 12 декабря 2026. Источник истины о текущем поведении — `server/*.mjs`, API adapter, схема, `app/client.tsx`, существующие backend-тесты. Документы — отдельный нормативный слой, который ниже сопоставлен с реализацией. Приложение не изменялось, LMS, публикация, сеть и файлы секретов не использовались.

Проверка: `node --test tests/*.test.mjs` из корня проекта, `login:false`; exit code 0, **22/22 pass**, 0 skipped, 0 failed, duration 206.626875 ms. В `package.json:7` нет test script; команда прямо документирована в `tests/BACKEND.md:3`. Проверка выполняет реальный код API над Node SQLite с D1-подобным адаптером (`tests/d1.mjs:5`), бинарные файлы проверяет через in-memory R2 double (`tests/BACKEND.md:3`). Это не проверка доверенного Sites dispatch, опубликованной среды или настоящих D1/R2.

## Реализовано: факты для 15 требований EARS

Нумерация A01–A15 здесь — навигация аудита, не новое утверждение согласованных требований. Каждая формулировка описывает доступное сейчас проверяемое поведение; исключения и пробелы перечислены отдельно ниже. Пути относительно `/Users/lyubachuba/Projects/hse-people`; `file:line` указывает начало соответствующего участка.

| ID | Проверяемый факт текущей реализации | Код и точные подтверждающие тесты |
|---|---|---|
| A01 | Когда API получает identity, он берёт её из `oai-authenticated-user-id/email`, разрешает работу только связанному активному membership; anonymous `/me` возвращает `user:null`, бизнес-запрос без identity — 401, без membership/при suspended — 403. Исключение bootstrap описано ниже. | `server/portal.mjs:48`, `server/portal.mjs:107`, `server/portal.mjs:341`; T01, T04. |
| A02 | Когда HR создаёт сотрудника, backend допускает только employee/old_manager/new_manager своего подразделения; admin может создавать все девять ролей. Возвращается ссылка, а не утверждение отправки email. Проверяются email, обязательные поля, уникальность, активность/роль руководителя. | `server/portal.mjs:93`, `server/portal.mjs:133`; `app/client.tsx:1004`; T02, T03, T20. |
| A03 | Когда identity принимает приглашение, проверяются совпадение нормализованного email, срок, незаблокированный статус и отсутствие другого binding; атомарный UPDATE связывает subject, активирует membership и очищает token hash. Повтор — 409, чужой email — 403. | `server/portal.mjs:352`; T02, T13, T17. |
| A04 | Когда приглашение выпускается/перевыпускается, генерируются два UUID, в БД записываются SHA256 и `Date.now()+7 дней`, предыдущий hash заменяется; сырой token присутствует только в ссылке ответа. | `server/portal.mjs:69`, `server/portal.mjs:100`, `server/portal.mjs:404`; T02, T13. Конкурентное принятие двух запросов отдельным тестом не проверено. |
| A05 | Когда меняется membership, backend запрещает изменение собственной роли вообще; HR ограничен непривилегированными учётными записями своего отдела; нельзя деактивировать/понизить последнего active, non-demo, subject-bound admin. Новый manager должен быть active, допустимой руководящей роли и не равен самому сотруднику. | `server/portal.mjs:176`, особенно `:203`; T03, T04, T21, T22. Проверки manager есть в коде, отдельного теста self-manager/inactive-manager в текущем suite нет. |
| A06 | Когда admin principal включает preview, можно выбрать только active `is_demo` membership. Cookie лишь выбирает effective actor после повторной проверки настоящего активного admin; cookie HttpOnly/Secure/SameSite=Lax. Это административная песочница с возможностью бизнес-записи от синтетического actor. | `server/portal.mjs:107`, `server/portal.mjs:375`; `app/client.tsx:1309`; T04, T13. |
| A07 | Когда employee создаёт relocation/extension, backend назначает конкретных участников; три management-согласующих должны быть разными людьми. Extension разрешено только к собственной completed-заявке, начало строго позже конца parent; это повторно проверяется и после изменения полей/документов. | `server/portal.mjs:211`, `server/portal.mjs:447`; T05, T10. |
| A08 | Когда участник исполняет команду, backend проверяет назначение, текущее состояние, доступное действие и версию; после успешной записи version увеличивается, stale/concurrent запись получает 409 по SQL CAS. | `server/workflow.mjs:56`, `:69`, `:149`, `:158`; `server/store.mjs:65`; T05, T18. |
| A09 | Когда выполняется возврат/ответ, обязательный комментарий требуется на return_to_employee, return_to_coordinator, answer_questions, return_to_hr, return_to_review, return_expenses; пустой комментарий отклоняется. Поля employee редактирует только в draft/employee_revision. | `server/workflow.mjs:40`, `:112`, `:161`, `:173`; T09 проверяет return_to_employee и HR/coordinator question loop. Остальные ветки заданы кодом, не все отдельно проходят тестом. |
| A10 | Когда три назначенных management actor согласуют пакет, backend сохраняет actor/роль/версию последнего agreement и переводит к employee_signing только после третьего. Новая версия statement/agreement сбрасывает approvals; в management_approvals возвращает к coordinator_document_review. Cancel разрешён employee только в draft/employee_revision. | `server/workflow.mjs:40`, `:184`, `:189`, `:239`; T05, T09, T10. |
| A11 | Когда employee отмечает sign, сохраняется только educational отметка внешнего подписания. Затем coordinator должен приложить signed_statement и signed_agreement для register_signatures. Внешний учёт оригиналов — строка `Отдельный учёт вне портала`; это не юридическая подпись и не система управления оригиналами. | `server/workflow.mjs:175`, `:200`; `app/client.tsx:683`; T05. |
| A12 | Когда участник читает карточку/скачивает документ, backend проверяет конкретное участие и audience по **назначенной процессной роли**, независимо от текущей роли в справочнике. Administrator membership само по себе доступа к чужой релокации/файлам не даёт. | `server/workflow.mjs:32`, `:60`, `:64`, `:97`, `:101`; `server/portal.mjs:469`; T05, T06, T08, T12. |
| A13 | Когда загружается документ, backend проверяет разрешённый kind/этап/версию, сохраняет все версии. TXT inline — 1–32768 UTF-8 bytes; base64 PDF/PNG/JPEG/TXT — 1 byte–3 MiB, безопасное имя, MIME/extension, сигнатура, TXT UTF-8; agreement требует template_kind. R2 хранит оригинальные bytes, D1 — метаданные/SHA256/generated key. Скачивание — attachment, nosniff, private no-store. | `server/workflow.mjs:215`, `server/files.mjs:3`, `server/files.mjs:12`, `server/portal.mjs:439`, `:469`; T08, T09. |
| A14 | Когда coordinator/hr_head/accounting запрашивает отчёт, backend допускает только заявки, в которых его ID назначен одной из этих трёх reporting-ролей, исключает cancelled и берёт пересечение периода. Возвращает список заявок, distinct сотрудников по подразделениям + отдельное число заявок и планирование аренды с суммой. | `server/portal.mjs:257`; `server/workflow.mjs:289`; T06, T16, T19. Подробная семантика ниже. |
| A15 | Когда участник запрашивает помощника, backend проверяет object ACL/version и режим rules; выдаёт только детерминированные missing/issues, IDs источников и черновик комментария с advisory_only:true, не меняет заявку. Runtime LLM, модельный вызов и действующее agent tool execution отсутствуют в этой цепочке. | `server/workflow.mjs:247`, `server/portal.mjs:438`; `app/client.tsx:743`; T11. |

## Workflow и документы: точные границы

Основная цепочка (`server/workflow.mjs:40`): draft → coordinator_review → hr_preparation → coordinator_document_review → management_approvals → employee_signing → coordinator_signatures → expense_collection → advance_manager_review → accounting_review → employee_close → completed. Возвраты: coordinator_review → employee_revision → coordinator_review; hr_preparation → coordinator_questions → hr_preparation; coordinator_document_review → hr_preparation; management_approvals → coordinator_review; accounting_review → expense_collection. Отменённая заявка terminal, как и completed. Отмена после подачи без предварительного возврата employee_revision отсутствует. Произвольного переключателя состояния нет.

Для submit/resubmit нужен statement; для prepare_agreement нужен agreement; для approve_document — statement+agreement; для register_signatures — оба signed документа; для submit_expenses — expense_report+receipts и lease при аренде >0 (`server/workflow.mjs:175`). New manager подтверждает авансовый отчёт, accounting подтверждает **получение пакета**, затем employee завершает. Реальная выплата, платёжный статус, сумма фактически принятых расходов отсутствуют.

Изменение полей employee сбрасывает approvals (`server/workflow.mjs:161`). Документ не перезаписывается: добавляется новая запись с отдельным ID и увеличением версии данного kind (`server/workflow.mjs:223`). Все прежние версии доступны по тем же ACL. Нет отдельного флага «актуальный/архивный»: `.at(-1)`/max version используются для agreement. Новая версия statement/agreement сбрасывает согласования; в поздних состояниях редактирование таких документов не предлагается и запрещено сервером (`server/workflow.mjs:77`).

Audience: statement/agreement видят все назначенные бизнес-роли кроме accounting; signed_statement/signed_agreement — employee/coordinator/hr/accounting; расходы и lease/travel_ticket/voucher — employee/coordinator/new_manager/accounting; `other` — все бизнес-роли кроме admin (`server/workflow.mjs:32`). Для accounting-only участника история скрывает ранние этапы (`server/workflow.mjs:108`). Поля заявки, approvals и поздние комментарии не имеют детальной field-level классификации; `other` остаётся широким каналом доступа.

## Три отчёта, даты и «резерв»

Это один GET `/api/reports?from=...&to=...` и три блока UI (`server/portal.mjs:257`, `app/client.tsx:1229`):

1. `relocations` — заявки relocation **и extension** с пересечением периода. Используется не created_at и не дата окончательного согласования; start_date/end_date заявки. Возвращаемые даты остаются исходными полными датами заявки, хотя сумма рассчитывается только на пересечении.
2. `by_division` — `count` = число **уникальных employee ID** внутри подразделения; `request_count` = число попавших в отчёт заявок. Две заявки одного человека дают 1 и 2 соответственно.
3. `housing` и `total_housing_kopecks` — плановая аренда по заявкам и итог в целых копейках, `planning_only:true`. Оба конца дат включительны. В каждом календарном месяце берётся monthly × число включённых дней / дней этого месяца; точные BigInt дроби складываются, half-up округление выполняется один раз на заявку, затем округлённые суммы заявок складываются (`server/workflow.mjs:289`). Диапазон валидируется как YYYY-MM-DD, начало ≤ конец, длительность ≤3660 дней (`server/portal.mjs:259`).

Статусный фильтр исключает **только cancelled**, поэтому draft, возвращённые, согласуемые и completed попадают одинаково. Тест T16 специально создаёт два draft и ожидает сумму 630000 коп.; отмена одного уменьшает итог до 315000. «Резерв» допустим только как явно оговорённое название плановой потребности аренды. Отдельной сущности/операции резервирования бюджета, проверки лимита, ledger, платежей, travel costs, лимита/нормы аренды, вычитания уже оплаченного, дедупликации пересекающихся заявок одного человека нет. Даты здесь не подтверждают фактический переезд.

Report admission проверяет текущую роль coordinator/hr_head/accounting, а scope — назначение ID **любой** из этих трёх reporting-ролей (`server/portal.mjs:258`, `:263`). Это не расширение до всего подразделения. Admin получает 403. Смена directory role old_manager→accounting не раскрывает отчёты по ранее назначенной old_manager-заявке (T19).

## Граница UI и backend

UI получает permissions, actions, can_edit_fields, editable_document_kinds и checklist с сервера (`app/client.tsx:192`, `:268`, `:670`, `:687`, `:708`). UI скрывает недоступные разделы/кнопки, проверяет размер файла и обязательность комментария, подтверждает внешнюю подпись. Авторизация и инварианты повторно применяются backend; fetch всегда same-origin credentials (`app/client.tsx:22`).

Вызов mutation передаёт `r.version`; успешный ответ обновляет карточку и state, ошибка 409 показывается с возможностью перезагрузки (`app/client.tsx:637`). Приглашение принимается при загрузке страницы из query, после успеха token убирается из URL (`app/client.tsx:193`). UI не содержит собственных паролей/выбора login role; администратор открывает синтетические кабинеты в разделе «Управление». Бизнес-действия в preview разрешены effective actor, режим не read-only.

Профиль позволяет PATCH только city (`server/portal.mjs:415`). Онбординг и read notification меняет только owner, сохраняются версия и аудит (`server/portal.mjs:500`). HR tickets видны автору, HR своего подразделения, admin всем; start/resolve — scoped HR/admin, reopen resolved — автор, всё с version (`server/portal.mjs:306`, `:512`). Уведомления сейчас seed-записи (`server/seed.mjs:103`); создание сотрудника добавляет два onboarding шага (`server/portal.mjs:162`), workflow transition не создаёт уведомления следующему участнику (`server/store.mjs:65`). Не следует обещать автоматическую доставку/email/уведомление при каждом переходе.

`assist.tool_calls` — статически сформированный массив `get_request/get_documents/get_policy`, не реальные вызовы инструментов. `policy:relocation-v1` — фиксированный ID, без чтения policy-документа или retrieval (`server/workflow.mjs:250`, `:275`). PDF text extraction и анализ содержания скана отсутствуют: проверяется сигнатура и metadata; бинарная дата/подпись семантически не проверяется. UI вставляет draft_comment только в поле комментария, затем человек отдельно исполняет действие (`app/client.tsx:754`).

## Несовпадения, дефекты и непроверенное

| Статус | Наблюдение и основание |
|---|---|
| Несовпадение UI/API | UI таблица «По подразделениям» называет колонку **«Заявок»**, но выводит `r.count` (distinct людей), игнорируя `request_count` (`app/client.tsx:1261`). Поэтому при 2 заявках одного человека показывает «1 заявка». T16 подтверждает семантику backend. |
| Несовпадение матрицы | `docs/roles.csv:10` обещает admin `reports:assigned_scope`; backend `server/portal.mjs:30`, `:258` отчёты admin запрещает. Admin membership не расширяет object access (T12). |
| Несовпадение матрицы/модели согласований | `docs/roles.csv:5` говорит old_manager «statement_and_agreement», `:8` director «approve_statement», а код всех трёх management actor исполняет одинаковый approve и хранит **только agreement document_version** (`server/workflow.mjs:189`). Отдельного approval statement или version binding на statement нет. Его новая версия сбрасывает все approvals, но это не два раздельных согласования. |
| Несовпадение документа безопасности | `docs/security-v2.md:16` утверждает отсутствие бинарного контура; текущий код и T08 подтверждают R2 binary contour. Malware scan/антивирус действительно отсутствует. |
| Несовпадение audit | `docs/addendum-v2.md:23` и `docs/security-v2.md:12` требуют audit principal+effective actor. Реальный `people_audit` хранит только actor name/action/target/timestamp (`db/schema.ts:6`, `server/store.mjs:72`); API выдаёт эти четыре поля (`server/portal.mjs:494`). История заявки имеет effective actor_id, но не principal (`server/workflow.mjs:137`). Установку preview пишет principal, последующие действия — effective actor, корреляция двух субъектов не сохраняется. |
| Условие безопасности bootstrap | При отсутствии membership `owner` **первая identity с обоими заголовками** автоматически становится active admin, вместе с seed данных (`server/store.mjs:25`). Allowlist владельца, отдельного bootstrap endpoint/операторского подтверждения и bootstrap audit нет. `tests/BACKEND.md:13` ограничивает допущение новым owner-private Site. Без проверки этой внешней границы нельзя писать «любой новый вошедший не может стать admin»: для пустой БД это исключение. |
| Внешняя доверенная граница не проверена | Backend сам не аутентифицирует происхождение oai-заголовков: просто читает их (`server/portal.mjs:48`), adapter передаёт Request (`app/api/[[...path]]/route.ts:4`). Тесты намеренно ставят эти заголовки сами (`tests/backend.test.mjs:26`). Защита от подделки должна обеспечиваться Sites dispatch; локальные unit/API тесты её не доказывают. |
| Документация DEV устарела/неточная | `docs/API.md:3` упоминает DEV identity injection в worker/index.ts. Текущий `worker/index.ts:10` содержит DEV connector binding, **не** identity injection; `tests/BACKEND.md:15` описывает identity официальным preview plugin. Production artifact здесь не собирался/не проверялся. |
| Пробел тестового покрытия | V2-PR04 требует конкурентного принятия приглашения (`docs/addendum-v2.md:30`); атомарный WHERE есть, но текущие 22 теста не запускают два accept параллельно. T18 — concurrent request writes, T20 — duplicate provisioning, это другие сценарии. |
| Пробел тестового покрытия | Нет отдельных проверок каждого возврата, self/inactive manager, logout preview audit, payload XSS render, production header stripping, реального platform auth, rate limiting, restore/recovery или R2 outage/CAS-cleanup failure. Отсутствие теста не доказывает дефект кода, но запрещает писать «всё проверено». |
| Текущие ограничения | JSON unsafe requests принимаются при отсутствии Origin (`server/portal.mjs:346`), поэтому точная формулировка — «несовпадающий присутствующий Origin отклоняется». API возвращает object metadata и raw inline text documents в карточке в пределах ACL; это не шифрование/редакция содержания. Audit и бизнес-save выполняются последовательно отдельными запросами, не единой транзакцией (`server/store.mjs:65`). |

## Целевые требования: не выдавать за подтверждённый факт

Нормативные формулировки `docs/addendum-v2.md:27`–`:34` и `docs/security-v2.md:7`–`:16` можно использовать как требования с отдельным статусом реализации/свидетельства. Уточнения для этапа 1: безопасный управляемый bootstrap с проверкой owner-private boundary; audit principal+effective actor; точные объекты/версии каждого управленческого согласования; исправная подпись UI count/request_count; конкурентная проверка accept; безопасность инфраструктурной identity; malware/content review; классификация `other`/комментариев; rate limiting; хранение/восстановление. Это не всё реализованные возможности.

Для будущего требования об отмене необходимо явно выбрать допустимые состояния: сейчас только draft/employee_revision. Для «резерва» нужно закрепить текущую planning-only семантику либо отдельно спроектировать резервирование. Для «трёх отчётов» нужно разделить логические представления и не обещать три независимых генератора/экспорта. CSV UI экспортирует только `relocations`, не by_division/housing (`app/client.tsx:1233`). Реальные кадровые интеграции, электронная подпись, выплаты и runtime LLM не входят в текущее решение (`docs/addendum-v2.md:7`).

## Индекс фактически выполненных тестов

Точное имя теста и строка его объявления в `tests/backend.test.mjs`:

| ID | Строка | Имя |
|---|---:|---|
| T01 | 113 | `anonymous identity does not bootstrap; first trusted owner is admin; later stranger cannot join` |
| T02 | 128 | `invitation binds matching email once and persists across service instances` |
| T03 | 161 | `HR cannot grant privileged roles, create cross-department, or change own role` |
| T04 | 179 | `suspension blocks identity and crafted preview cookie cannot confer admin` |
| T05 | 205 | `case11 full route requires three assigned approvals and complete expenses, with stale conflict` |
| T06 | 239 | `financial documents filtered by assigned participant role, not global role; report rounding exact` |
| T07 | 256 | `tickets, notification reads and onboarding ownership are durable and scoped` |
| T08 | 294 | `binary uploads validate MIME, size and assigned audience and download original bytes` |
| T09 | 367 | `return comments, document versions and three approvals are invalidated by corrected agreement` |
| T10 | 416 | `extension requires own completed parent and cannot overlap after field edit` |
| T11 | 447 | `rules assistant is read-only, scoped, source-cited and checks version` |
| T12 | 476 | `financial access follows assigned business role even after directory role changes` |
| T13 | 492 | `invitation expiration, reissue revocation and non-demo preview restrictions` |
| T14 | 525 | `cross-department HR tickets and inactive directory records remain scoped` |
| T15 | 546 | `same-origin mutation requirement and dates/amount validation reject bad writes` |
| T16 | 589 | `reports count people once, retain request counts, round multi-month amounts and exclude cancelled` |
| T17 | 604 | `D1 records survive closing and reopening durable SQLite storage` |
| T18 | 642 | `concurrent request writes use atomic version predicates` |
| T19 | 658 | `changing directory role cannot broaden report scope beyond assigned reporting responsibilities` |
| T20 | 660 | `concurrent duplicate provisioning returns conflict instead of a nonexistent employee invitation` |
| T21 | 662 | `synthetic or unbound invited admins cannot authorize suspension of the last real admin` |
| T22 | 663 | `a second active non-demo identity-bound admin permits safe owner suspension` |
