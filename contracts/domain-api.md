# Доменный API исполняемого People

Контракт дополнений к прежним `/api/requests`, `/api/reports`, `/api/employees`. Бизнес-ядро — `apps/portal/server/`; runtime выполняет настоящую аутентификацию и переводит доверенный principal. Внешним клиентским identity headers доверять нельзя. Все примеры относятся к синтетическому демо; юридическая ЭП и выплаты не выполняются.

## Карточка и корректировка P2

`GET /api/requests/:id` сохраняет старые поля и добавляет:

- `signature_requirements:[{document_id,document_kind,document_version,signer_role,signer_id,present,can_register}]` — только актуальные версии доступных документов; разрешение вычисляется сервером.
- `signature_evidence:[{id,document_id,document_kind,document_version,signer_role,signer_id,registered_by,timestamp,method:'external',educational:true,invalidated_at?}]` — зарегистрированные внешние факты по доступным документам.
- `original_custody:null|{originals_retained,employee_copy_delivered,scans_sent_to_accounting,registered_by,timestamp,document_ids,original_holder_id,employee_copy_holder_id,accounting_recipient_id,educational:true}`.
- `can_register_originals:boolean` — true только назначенному coordinator на `coordinator_signatures`.
- `policy_metadata` — учебная политика, источник кейса, два шаблона и явная отметка отсутствующего корпоративного Положения.

`can_edit_fields` теперь true также назначенному координатору на `coordinator_review` и при возврате вопроса HR на `coordinator_questions`. Существующий `POST /api/requests/:id/actions` с `{action:'update_fields',version,fields,comment}` допускает только `from_city,to_city,start_date,end_date,rent_monthly_kopecks`. Для координатора нужен непустой комментарий; права не действуют вне P2. Изменение полей аннулирует прежние подписи заявления/ДС. Возврат на повторную проверку также аннулирует прежние подписи без удаления истории.

## Подписи по документам

`POST /api/requests/:id/actions`:

```json
{"action":"register_document_signature","version":1,"document_id":"DOC-…","signer_role":"old_manager","comment":"Подписано вне портала"}
```

Сервер проверяет назначенного подписанта, этап и актуальный document ID/version; пользователь регистрирует собственный внешний факт, координатор не подменяет подписанта. Неверный участник/этап/повтор — 403; неактуальная версия документа — 409.

Матрица кейса 11:

| Документ | Подписанты |
|---|---|
| `statement` | `old_manager`, `hr_head`, `director`, `employee` |
| `agreement` | `old_manager`, `employee` |
| `expense_report` | `new_manager` |

Сопоставление руководителя на ДС с `old_manager` — явная настройка демо, требующая корпоративного согласования. После четырёх нужных фактов руководителей открывается `employee_signing`; после двух employee facts — `coordinator_signatures`; после подписи авансового отчёта новым руководителем — `accounting_review`. Это учёт внешних подписей, не создание ЭП.

Для совместимости старые действия `approve`, `sign`, `approve_expenses` сохранены. Они регистрируют те же конкретные подписи документов данного участника: `approve` линейного руководителя — заявление и ДС, HR-руководителя/директора — заявление; `sign` сотрудника — заявление и ДС. Переход больше не основан на длине generic approvals. Замена документа аннулирует относящиеся к его виду evidence с сохранением `invalidated_at`; замена заявления/ДС сбрасывает generic approvals и возвращает управленческое согласование на проверку документа.

## Оригиналы, экземпляр и сканы

До `register_signatures` координатор загружает `signed_statement` и `signed_agreement`, затем отдельно регистрирует внешнюю передачу:

```json
{"action":"register_originals","version":7,"custody":{"originals_retained":true,"employee_copy_delivered":true,"scans_sent_to_accounting":true},"comment":"Оригиналы у координатора; экземпляр выдан; сканы направлены"}
```

Все три флага должны быть true, comment непустой. ID последних сканов, координатора, сотрудника и бухгалтерии сервер записывает сам. Новая версия любого скана сбрасывает реестр. `register_signatures` требует полную матрицу подписей заявления/ДС, два скана и реестр. В историю записывается сообщение P5 о передаче бухгалтерии и составе предстоящего расходного пакета. Физическая передача/подлинность подтверждаются человеком; система не доказывает их независимо.

`GET /api/policy -> {policy}`: доступен аутентифицированному участнику, `educational:true`, `corporate_regulation_supplied:false`, два template kind `relocation|extension`.

## Оперативные CSV и сверка

Те же три глобальные роли, что имеют отчёты: coordinator/hr_head/accounting. `state.permissions.view_reports` подходит также для показа импорта. Строка должна соответствовать существующей заявке с назначенной отчётной ролью данного actor; admin не наследует это право. Собственный `GET /api/report-imports -> {imports:[...]}` возвращает промежуточные и принятые импорты автора.

`POST /api/report-imports {filename:'operational.csv',as_of:'YYYY-MM-DD',csv:string}` создаёт промежуточный набор без изменения заявок. UTF-8 CSV с запятыми, допустим BOM/CRLF и quoted fields, до 256 КиБ и 2000 строк. Формулы не выполняются; сумма — целые неотрицательные копейки ≤1e9. Фиксированный заголовок:

```csv
request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks
REL-1002,emp-1,Технологии,2026-12-10,2027-03-09,9000000
```

Ответ `{import:{id,version:1,status:'staged',filename,as_of,file_hash,created_by,created_at,schema_version:1,rows,errors:[{row,message}],conflicts:[{row,request_id,fields,system,operational}]}}`. Нумерация строк начинается с 2. Неизвестный request/employee, чужой scope, несовпадение division/employee, повтор request_id, неверные даты/сумма становятся ошибками. Чужие заявки не раскрываются в error text. Строки сравниваются с версией заявки и полями дат/аренды. Реальные файлы и их формат не предоставлены — это реализованный контракт ввода, не утверждение о формате корпоративной таблицы.

`POST /api/report-imports/:id/accept {version,decisions:[{row:2,resolution:'system'|'operational'}]}`:

- подтверждает только автор; принятый импорт нельзя подтвердить дважды;
- ошибки блокируют принятие; каждый конфликт требует единственного явного решения;
- актуальные назначение и request version проверяются повторно;
- ошибки формата/неразрешённые решения — 400; чужой доступ — 403; stale/replay — 409;
- принятый `operational` заменяет даты/аренду только в отчётном представлении; исходная заявка не перезаписывается;
- `system` сохраняет данные ИУС с provenance решения;
- изменение request version после принятия исключает устаревшую строку из overrides и выводит warning; нужен новый импорт.

В текущем контракте CSV дополняет/сверяет существующие заявки; создание новой заявки из неизвестной строки не выполняется. Одновременный разбор нескольких файлов не создаёт дубликаты заявки в отчёте: используется одно значение на request_id.

## Отчёты

`GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD` сохраняет `relocations,by_division,housing,total_housing_kopecks,planning_only:true` и добавляет:

- `people_count` — уникальные стабильные member IDs в целом; `request_count` — число заявок;
- `by_division[].count` — уникальные люди; `request_count` — заявки; UI не должен подписывать count как «Заявок»;
- `relocations[].employee_id`, `source`; `housing[].source`;
- `source:{type:'system'|'operational_csv'|'system_reconciled',import_id?,file_hash?,row?,as_of?,resolution?,request_id?,version?}`;
- `sources:[import_id]`, `source_warnings:[{code:'stale_import',import_id,request_id}]`;
- `status_policy:'all_except_cancelled_including_drafts_planning'` — для совместимости плановые черновики включаются; это не отчёт только о состоявшихся переездах;
- `overlap_policy:'per_request_sum_with_overlap_warning'`, `overlap_warnings:[{code:'overlapping_requests',request_ids}]` — пересечения одного stable employee ID не скрываются. Сумма остаётся суммой резервов по заявкам; автоматическое решение о двойном резерве не выдумывается.

Период пересекается с периодом заявки; резерв рассчитывается детерминированно по календарным дням и округляется half-up один раз на заявку. Плановая сумма не является выплатой. Корпоративный выбор статусов, устранение пересечений и правила приоритета источников требуют принятой политики.

## Аудит и целостность

`GET /api/audit` (admin) сохраняет прежние поля и добавляет стабильные `actor_id,principal_id`, `version_before,version_after,outcome`. У записей до миграции outcome=`legacy`; новые успешные операции имеют `success`. Business history по-прежнему отдельна.

Store CAS+audit выполняется в одной `db.batch` транзакции. При сбое вставки аудита состояние откатывается; stale predicate не создаёт ложного успешного audit event. Изменение сотрудника, приглашения, профиля и принятие приглашения также используют transaction state+audit. Приложение не утверждает наличие неизменяемого внешнего аудита; неуспешные HTTP-попытки не становятся ложными success events.

Для файлов `people_file_intents` хранит pending put до сохранения state+audit; admit limit — 128 pending, отказ 503 до выделения blob. После успешного сохранения intent удаляется. При неуспешной компенсации остаётся durable intent. `reconcileFileIntents(db,bucket)` до начала HTTP-обслуживания разбирает не более 128 pending: сохраняет referenced blobs, удаляет только unreferenced, возвращает `{removed,retained,failed}`. Startup при `failed>0` должен не объявлять готовность. Это recoverable saga, не распределённая транзакция БД и filesystem. Миграции 0001/0002 обязательны.
