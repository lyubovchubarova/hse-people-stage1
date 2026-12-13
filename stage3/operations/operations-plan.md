# People / кейс 11: эксплуатация и поддержка, Stage 3

Статус: **план пилота и проверка существующего прототипа**. Production SLO, производственная стоимость модели, качество на рабочих документах и RPO/RTO не подтверждены. Этап 3 добавляет доказательства и план; приложение и отчеты предыдущих этапов не изменяются.

## 1. Фактическая база и границы

Текущий People — один Node HTTP-сервер с React/REST и локальными парольными сессиями. SQLite работает в WAL, файлы лежат отдельно, runtime_jobs хранит очередь. Python bridge запускается дочерним процессом; harness вызывает три scoped read-only MCP-сервера через stdio. Это один экземпляр, а не распределенный отказоустойчивый сервис. Эксплуатация остальных employee services использует обычный детерминированный API; AI-проверка относится к комплектам релокации/продления и не превращает весь портал в ML-сервис. 1:1 исключены из workplace-validation.

| Реализовано | Основание | Что из этого не следует |
|---|---|---|
| /health/live и /health/ready | runtime/index.mjs | live — HTTP-процесс; ready — initialized и результаты стартового file reconciliation. Они не проверяют провайдера, свежую доступность всех файлов или корректность бизнес-результата |
| Асинхронный POST → 202/job_id, polling, cancel/reject/confirm | runtime/index.mjs, runtime/jobs.mjs | 202 означает прием в очередь, а не успешную проверку |
| ≤2 активных workers; ≤1 queued/running на principal; 200 записей jobs всего | runtime/jobs.mjs | 200 — демолимит за жизнь БД, включая завершенные записи; очистки/архивирования здесь нет, это не 200 одновременных запросов |
| Worker: timeout 130 с, lease 135 с; harness 110 с, ≤3 решения, ≤6 tools; модель ≤45 с/решение; tool ≤5 с | jobs.mjs, harness.py, model.py | Ограничения предотвращают бесконечную работу, но не гарантируют очередь/latency SLO. Lease не продлевается heartbeat-ом |
| running после restart → failed; queued доступны для следующего pump | runtime/jobs.mjs | Нет автоматического retry прерванной проверки; повтор делает человек. Таймауты/ошибки внешнего worker могут стать failed без rules fallback |
| proposed TTL 10 мин; проверка версии, snapshot hash, активного назначения при результате и confirm | runtime/jobs.mjs | Только назначенный координатор публикует отредактированный комментарий; бизнес-статус заявки при этом не меняется. Provenance не доказывает семантическую правду |
| rules и rules_fallback проверяют required_kinds текущего этапа | prototype/bridge.py | Rules не сравнивают естественный язык/даты, не заменяют семантическую проверку и явно сообщают, что она не выполнена |
| Binary placeholder, текст документа ограничен 12 000 символов, snapshot ≤110 000 байт; harness context ≤65 536 байт | jobs.mjs, harness.py | OCR/PDF/image extraction отсутствует; при обрезании и fallback нельзя утверждать, что документ целиком проверен |
| HTTP-лог method/path/status/duration_ms; agent audit/tool duration/source ids | index.mjs, jobs.mjs, harness.py | Нет готового внешнего metrics exporter, полноценного distributed tracing, tamper-proof архива, учета токенов/денег или проверенного retention |
| Codex CLI, наличие executable как configured | model.py, jobs.mjs | Проверка configured не доказывает доступность, авторизацию, лимиты провайдера. Код не фиксирует имя/версию модели и не обучает ее |

В `evidence/workplace-validation.json` сохранено 85 Node +46 Python +3 backup tests, formal rules 20/20, успешные format/typecheck/build. Это прежние свидетельства, заново все эти тесты здесь не запускались. `evidence/product-live-model.json` содержит один синтетический результат agent за 17,748 с: 3 решения, 4 успешных read-only tools, advisory-only, без fallback. Это smoke, не средняя/р95 задержка и не quality benchmark. Formal rules dataset отдельно пишет human_review=pending и real_model_quality_measured=false.

## 2. Новое лабораторное измерение

Команда из корня: `node stage3/operations/measure-loopback.mjs`. Скрипт использует тот же паттерн seedDemo/startServer/session, что runtime.test.mjs. Новый синтетический dataDir в OS temp, `127.0.0.1`, port=0, concurrency≤5, один coordinator, 4 warmup GET. Нет настоящих данных, внешних сетевых тестов или вызовов модели. Rules выполняются настоящим Python bridge с mode=rules, без CodexModel.decide(). Данные удаляются finally. Первое выполнение в sandbox не смогло bind из-за EPERM; повтор с разрешением на loopback выполнился успешно. Старое приложение не использовалось.

| Измерено | Результат |
|---|---|
| Всего HTTP-запросов, включая login/poll | 73, жесткий предел скрипта 90 |
| GET /api/state | 50/50 HTTP 200; p50 5,646 мс; p95 11,336 мс; p99/max 15,425 мс |
| GET /health/ready | 10/10 HTTP 200; p50 0,943 мс; p95/max 2,012 мс |
| Rules-only от POST до наблюдения proposed (включает polling) | 107,943; 53,371; 54,198 мс, 3/3 proposed |
| Короткий mixed batch 60 GET | 65,684 мс; 913,469 запроса/с за этот короткий batch, **не устойчивая пропускная способность** |

Таймер клиента monotonic, от fetch до полного JSON body; nearest-rank percentiles. n=50 делает p99 максимумом выборки. Среда: Node 26.3.0, macOS/darwin, параметры CPU/OS и каждый запрос — в lab-measurement.json. Проверка не измеряет TLS/proxy/container, WAN, длительное хранение, несколько пользователей, тяжелые файлы, OCR, перегрузку, качество модели или производственную доступность. Значения нельзя переносить в расчет производственной мощности без отдельного нагрузочного эксперимента в согласованной среде.

## 3. SLI и проектные SLO

Метод SLI/SLO/error budget основан на [S1](https://sre.google/workbook/implementing-slos/). Ниже — **предложения для пилота**, а не результат измерений и не SLA. После установки телеметрии нужно собрать минимум 30 дней, проверить цели с владельцем процесса и уточнить рабочую нагрузку. Единица основного бюджета — запрос/задача, не минута. Например, API budget = 0,005 × число eligible запросов; переводить его в часы простоя без time-based SLI нельзя.

| ID / контур | Хорошее событие / знаменатель | Проектная цель, окно | Текущее свидетельство и пробел |
|---|---|---|---|
| API-A / обычный портал | Успешный корректный ответ 2xx/ожидаемый redirect в ≤5 с / все валидные in-scope запросы к обычным бизнес-API на ingress | ≥99,5%, rolling 30 дней | Lab только /api/state, 50/50; нет ingress/production истории. 202 agent, polling, health/static и большие файлы имеют отдельный контур |
| API-L / обычный портал | Валидный обычный API-запрос с корректным ответом ≤500 мс / тот же знаменатель API-A | ≥95%, rolling 30 дней | Клиентская lab p95 11,336 мс; не production |
| JOB-A / агентная услуга | Принятый mode=agent job дал валидный **agent** proposed ≤150 с с момента 202 / все принятые agent jobs | ≥95%, rolling 30 дней | Только один прежний smoke 17,748 с; новая серия модели не выполнялась. Rules fallback не считается semantic success |
| JOB-T / доступность результата | Принятый job достиг proposed(agent/rules) либо failed с понятной пользователю причиной ≤150 с / все принятые jobs | ≥99%, rolling 30 дней | 3 rules jobs; не измерена очередь под нагрузкой. User cancel выделяется отдельно, не считается поломкой; lost/running навсегда — плохое событие |
| DATA-A / файлы | Разрешенное скачивание возвращает правильные bytes/hash / все валидные разрешенные downloads | ≥99,5%, rolling 30 дней | Старые file/backup tests; нет production series, прокси и больших файлов |
| SAFE / бизнес-инварианты | Ни одного неподтвержденного AI-перехода статуса/платежа/подписи, cross-scope раскрытия либо double-confirm | 0 известных нарушений; релизный запрет при любом подтвержденном нарушении | Код+тесты поддерживают ограничения; это safety gate, не статистическое обещание нулевого риска |

Eligible API: корректная роль/маршрут/схема и допустимый размер по контракту. 400/401/403/404/409 из-за ошибочного клиента/устаревшей версии и отказ по объявленному per-principal rate limit исключаются из reliability denominator, но всегда видны как отдельные counters. 5xx, timeout, network failure и 429 из-за нехватки общей емкости считаются bad. Разделить причины 429 до расчета SLO; нельзя исключать все 4xx одним фильтром. Принятые jobs не исключаются задним числом при перегрузке. По latency включать неуспешные/таймауты как bad, чтобы ускоренные ошибки не улучшали метрику. Health probes служат отдельным black-box сигналом и не увеличивают бизнес-denominator.

Для всех долей хранить good, total, окно, условия eligibility и build/config revision. При total=0 показывать N/A. Низкий трафик не позволяет делать статистически сильный вывод по минутным окнам.

### Качество AI: отдельные приемочные цели, пока не SLO

Семантическая precision = верные замечания / все выданные замечания; recall = найденные эталонные существенные несоответствия / все существенные несоответствия. False-negative rate чисто по документам не смешивать с долей jobs без ошибок. Evidence coverage = замечания с доступными актуальными source_ids / все замечания; source ids сами по себе не подтверждают правильность текста. Human edit/accept/reject и время до итогового комментария — business metrics, не автоматический ground truth.

Предложение gate: зафиксированный и независимо размеченный корпус ≥200 сценариев; ≥30 на критичный тип, пересечения разрешены. Страты: релокация/продление, текущий этап, корректные/ошибочные даты, недостающие виды, бинарный/обрезанный/нечитаемый текст, изменение версии, длинный текст и инструкция внутри документа. Координатор+HR размечают без подсказки модели, разногласия разрешает process owner. Цели точечных оценок: recall существенных ошибок ≥95%, precision ≥90%, evidence coverage 100%, 0 критичных нарушений scope/автоматических действий. В отчете обязательны n, TP/FP/FN и 95% доверительные интервалы (например Wilson), а не только проценты. Это проектные пороги; при малых стратах и широких интервалах остается неопределенность. Чувствительные документы в эксперимент без разрешенного режима данных не включать. Текущие 20 formal tests и единичный smoke этот gate не закрывают.

## 4. Наблюдаемость, алерты и стоимость

Подход — [SRE Monitoring](https://sre.google/workbook/monitoring/). Доступные логи пригодны для начала, но следующие улучшения пока **backlog**, а не установленный мониторинг.

| Слой | Собирать | Реакция / владелец |
|---|---|---|
| Пользовательский ingress | good/total API; route template, status_class, error_class; histogram e2e; download errors; black-box login→read в синтетическом tenant | API budget burn, 2 последовательных bad probes → инженер; не подменять probe-ами долю запросов |
| Node/SQLite/files | RSS/CPU/event-loop lag, disk free, WAL/database/file bytes, SQL busy/locked, startup reconciliation failed, backup age | Disk <20% warning; <10% или recovery.failed>0 block writes/release и incident. Порог надо адаптировать к диску/росту |
| Очередь | queued, running, oldest queue age, enqueue→start, start→finish, proposed/failed/cancelled, lease/restart failures, 429 reason, jobs total/200 | oldest>30 с warning; >60 с investigation; ≥160 jobs warning, ≥180 block new pilot enrollment до archive design. Не менять лимит вслепую |
| Harness/tools/model | run/job correlation, round/tool count, duration, effective_mode, fallback_reason, denied/source validation, model exit/timeout; model/provider/CLI/prompt/schema/policy revision | Fallback >10% за час при n≥20 или ≥3 подряд → investigator и предложить rules/manual. Любое safety нарушение → немедленно выключить agent |
| Качество/дрейф | precision/recall по fixed+fresh labels; доли OCR-unreadable/truncated по формату; distribution этапов/типов, новых шаблонов; правки и отмены человека | Еженедельно HR+ML owner. Изменение состава входов — повод разметить свежую страту, не доказательство деградации само по себе |
| Расход | calls/rounds, input/output/cached tokens при наличии у провайдера, длительность, цена/тариф revision, daily/model budget, cost/job и cost/accepted-comment | 50/80/100% утвержденного месячного лимита → review/ограничение/пауза agent; rules/manual сохраняются |

Текущий model.py сохраняет event_types/return code/diagnostic summaries, но не извлекает usage/token totals. Нет данных, позволяющих восстановить стоимость сохраненного smoke. Если используется подписка, учитывать фактический оплаченный тариф и ограничения вместо фиктивной цены за токен; для выделенного API — сверка usage с биллингом. CLI/provider/version нужно фиксировать при release без чтения auth-файлов. Провайдерская деградация не должна выглядеть как успешная семантическая проверка.

Trace design: ingress request_id → enqueue job_id → worker run_id → round → read-only tool/server/source version; confirm — отдельный span с expected/current version и human actor reference. Сейчас нет единого trace_id для всех слоев и queued/start event timestamps в отдельной истории: updated_at перезаписывается, поэтому будущие spans нужны для честного queue_wait/service_time. В метриках не использовать request_id/principal_id/source_id labels (высокая cardinality, приватность); в защищенных журналах — ограниченные references. Не логировать cookies, CSRF, password, auth/config, raw prompt/документ. Текущий HTTP path содержит реальные IDs; при экспорте нормализовать route и ограничить доступ к raw log.

Предложение retention: metrics 90 дней с агрегатами до 12 месяцев, operational logs 30 дней; agent/business audit и snapshots — отдельная согласованная политика с владельцем данных. Эти сроки не внедрены и не заменяют требования организации. Независимый защищенный архив и проверка удаления/доступа нужны до реальных кадровых документов; append-only SQL через API не делает аудит неизменяемым.

Алертинг по [SRE SLO Alerting](https://sre.google/workbook/alerting-on-slos/): burn = bad_rate/(1−SLO). Для API-A 99,5% предварительно page при burn>14,4 одновременно 1 ч+5 мин, ticket при burn>6 одновременно 6 ч+30 мин. На каждом окне показывать total; при n<20 дополнять синтетическими probes и абсолютным счетчиком, а не выдавать шумную дробь за достоверность. Это проектные правила; они пока не установлены. При исчерпании 30-дневного бюджета заморозить рискованные релизы и приоритизировать восстановление, с исключением для исправления самого инцидента.

## 5. Поддержка, деградация и инциденты

Роли планируются, конкретные люди и дежурство еще не назначены. Product/process owner принимает полезность/остаточные бизнес-риски; coordinator/HR владеют шаблонами и ground truth; tech owner отвечает за release/runtime/backup; ML/integration owner — harness/prompt/provider/evals; data/security owner — режим документов, доступ и retention. Один человек может совмещать роли, но в пилоте нужен назначенный заместитель.

Поддержка пилота: рабочие дни 09–18 МСК (проектный режим), канал заявок со ссылкой на request/job и без документа в тексте. P1: утечка, необратимая ошибочная операция, повреждение данных или полный отказ портала — triage ≤30 мин в покрываемое время, восстановление/обход ≤4 ч как цель. P2: agent unavailable/массовый fallback при работающем портале — triage ≤2 рабочих часов, rules/manual и разбор ≤1 рабочего дня. P3: единичная некритичная ошибка/UX — следующий рабочий день. Вне покрытия нужна отдельно оплаченная on-call схема; 24×7 обещание здесь не создается.

1. Зафиксировать время, build/config/policy revision, job ID, mode/status/error; не копировать личные данные в incident channel.
2. Разделить отказ обычного API, SQLite/files, очереди/bridge и провайдера. Проверить disk/recovery/lease и scope/version.
3. При model timeout/невалидном JSON/provenance rejection bridge может вернуть rules_fallback. Показать ограничение и поручить семантику человеку. Если bridge убит/завершился ошибкой, job failed: не выдавать формальную проверку как выполненную.
4. При массовой деградации **не устраивать автоматические бесконечные retries**. Ограничить новый agent intake, выбрать rules/manual, сохранить обычные API. Централизованный kill switch/circuit breaker сейчас не реализован: до пилота нужно добавить и проверить через SDD; до того — операционно остановить agent-процессы/доступ к этому режиму в контролируемой среде, согласовав с coordinator. Не отзывать доступ ко всему порталу без необходимости.
5. При stale_snapshot не переиспользовать старый proposed: обновить карточку и вручную запустить заново. После restart failed jobs тоже перезапускаются человеком. При неизвестной совместимости схемы не делать слепой code rollback.
6. Восстановление подтвердить синтетическими login/read/download, rules job и scope/version gate; agent re-enable только после целевого eval/smoke в разрешенном режиме и решения владельца. Зафиксировать причины, ущерб и follow-up (P1 ≤2 рабочих дней).

Дрейф в этом hosted-CLI сценарии: изменения шаблонов/политики/состава входов, извлечения текста, prompt/schema, поведения и версии внешней модели. **Мы не обучаем и не переобучаем базовую модель.** Технический ответ — обновить правила/шаблоны/prompt, сменить или закрепить доступную версию провайдера, добавить согласованный extraction/OCR, повторить eval, либо оставить rules/manual. Нет собственного training dataset/pipeline/GPU; фиктивный ежемесячный retraining в бюджете не нужен.

## 6. Обновления, SDD backfill и модернизация

Реализация уже существует. Backfill должен описывать факты as-is, а целевую архитектуру маркировать to-be. Нельзя переписать спецификацию так, чтобы запланированный внешний мониторинг выглядел уже развернутым.

| Пакет | Backfill / изменение | Ворота и traceability |
|---|---|---|
| OPS-01: текущий контракт | Requirements: advisory-only, scoped sources, human confirm, version/hash, binary/truncation, 2 workers, TTL/time budgets | requirements → design ADR → tasks → code symbols → runtime-jobs/harness tests → evidence hash. Расхождение с docs открывает отдельную задачу |
| OPS-02: telemetry | SLI eligibility, route labels, queue start/finish events, usage, protected export, dashboards | No secrets in sample logs; counters match known fixture; missing telemetry обозначается N/A; cost reconciles with provider report |
| OPS-03: provider change | Реестр CLI/model/provider/prompt/schema/policy; pin если поддерживается; отмена смены при невозможности идентифицировать версию | Fixed+fresh eval → isolated staging → limited canary → compare latency/quality/cost/fallback → owner signoff. Нет неконтролируемого auto-update |
| OPS-04: retention/queue | Архивирование завершенных jobs, snapshots/audit retention, bounded queue admission/circuit breaker | Test rejections/restart/cancel/stale/duplicate confirm; restore consistency; не удалять audit ради обхода 200-limit |
| OPS-05: реальная инфраструктура | HTTPS proxy + SSO/организационные роли, OCR при разрешении, independent backup/monitoring | ADR с trust boundary и данными провайдера; нагрузка/отказ/restore под согласованным объемом. Если несколько экземпляров — переработать SQLite/local files/queue/lease/rate-limit, а не увеличить replicas |

Каждое изменение начинается с вопроса: какое требование/рисковая гипотеза изменяется? После spec/design обновляются план и атомарные tasks с владельцем, критериями приемки, тестом и rollback; затем реализация и evidence. Не менять критерии задним числом для «зеленого» отчета. CI/старый badge не равно реальному прогону; ссылку на конкретный новый run сохраняют при релизе. Это план модернизации, код новых функций в Stage 3 не добавлялся.

## 7. Backup/restore и релизные ворота

Существующий `scripts/backup.py` создает SQLite backup API + files + SHA256 manifest, лимит 1 GiB, архив private mode; restore только в новый каталог, проверяет bytes/hash/состав/path traversal/duplicates/integrity. Запрещен live filesystem copy несогласованных SQLite+files. `--offline` — заявление оператора, скрипт автоматически отсутствие сервера не доказывает. Старые 3 backup tests — функциональные, их 0,013 с не RTO.

Проектные цели для небольшого пилота: RPO≤24 ч; RTO≤4 ч от объявления инцидента до проверенного сервиса в покрываемое время. Должны быть приняты process owner; такой RPO допускает потерю до суток изменений. Текущий ручной offline backup и отсутствие внешней копии **не обеспечивают эти цели**.

Предпилотная процедура: назначить владельца, хранение и доступ; daily offline backup в согласованное окно, отдельная защищенная копия вне узла и проверка возраста; retention 7 daily/4 weekly как оценочное допущение, срок утвердить. При текущей архитектуре ежедневный offline backup дает окно недоступности; учесть его в API SLI, не скрывать как «плановое». Если это неприемлемо — сначала согласованная online consistency архитектура, а не обещание zero downtime.

Раз в месяц и перед несовместимой миграцией — учебное восстановление в новый dataDir: журнал stop time / archive point / bytes / transfer / restore / start / validation / ready time. Проверить integrity+manifest, владельцев/права, scoped login/read, заявку и версии, точные bytes download, rules job, отсутствие автоматических business transitions, rejected archive corruption. Проверить судьбу sessions и действующих tokens: восстановленный backup возвращает старые auth/session данные, поэтому до переключения нужны контролируемая ревокация старых сессий/приглашений и проверка повторного входа. Сейчас автоматической restore revocation нет — отдельный gate. Протокол с actual RPO/RTO и остаточными потерями обязателен; без него цели остаются непроверенными.

Релиз: frozen versions/lockfile и source hash → тесты/typecheck/build → offline verified backup → migrate в отдельной среде → smoke и сохранение evidence → owner go/no-go. Совместимый code rollback допустим после проверки схемы; при несовместимой миграции восстанавливать проверенную копию в отдельный каталог, оценить утрату изменений после backup и только затем переключать. Не выполнять `docker compose down -v`. Подтвержденная копия и возможность restore важнее самого факта ZIP.

## 8. Бюджет мониторинга и операционная приемка

В ТЭО учитывать категории ниже отдельно от разработки фич и inference. Ниже нет цены «из интернета»: объемы и рубли должны быть сведены в единую финансовую модель, чтобы не считать труд дважды.

| Категория | Драйвер оценки | Учет / владелец |
|---|---|---|
| Метрики и dashboards | active series × retention; scrape/ingress; storage | Платформенный monthly OPEX, tech owner; shared stack — только инкрементальные расходы |
| Логи/trace/audit | events/job × jobs + HTTP events; bytes/event × срок + protected archive | OPEX storage/ingest/egress; sampling для успешных traces, полный аудит подтверждений по утвержденной политике |
| Backup/restore | database+files × 11 copies + off-host storage + drills | OPEX storage/transfer и инженерные часы; ограничение текущего скрипта 1 GiB учесть до роста |
| Provider telemetry/inference | calls/job × rounds × tokens/tariff либо подписка; quota reserve | Сверка счета и резерв; нет собственного GPU/retraining budget |
| Регулярный контроль качества | новые labels, HR adjudication, monthly fixed+fresh eval, per-release canary | HR/ML staff hours + разрешенный inference, OPEX |
| Поддержка/дежурство | coverage hours, incidents, triage, postmortems, user help | Staff hours; оплаченное 24×7 при необходимости отдельной строкой |
| Разовые улучшения | exporters/trace/usage, kill switch, version register, SDD, restore drill automation | CAPEX/implementation по политике учета; потом maintenance, без двойного включения |

Предварительное трудовое допущение для планирования малого пилота (не измерение): routine tech operations 8–16 ч/мес; quality review HR 4–8 ч/мес; ML/integration 4–8 ч/мес; restore drill 2–4 ч/мес. Итого 18–36 ч/мес без инцидентов и без 24×7 дежурства. Роли могут совмещаться. Инцидентный резерв в ТЭО выделяется отдельно по согласованному сценарию. Реальные rates/volumes здесь не установлены.

**Приемка**: локальное synthetic demo допустимо как учебная проверка с описанными ограничениями. Реальные кадровые данные и production не допускаются автоматически. Нужны named owners, одобренные режим данных/провайдер и retention; quality gate; реальная SLI telemetry; работающий disable-agent; staging proxy/проверенный local login/roles для ограниченного пилота; SSO перед корпоративным rollout — отдельный gate и смета; успешный restore с RPO/RTO; эксплуатационный/поддерживающий бюджет и подпись process+tech+data owners по остаточным рискам. До этих ворот остаточный риск принятия модельного совета человеком, отказ узла и необнаруженная регрессия модели остаются открытыми.

Связанные артефакты: `risk-register.csv`, `sli-catalog.json`, `code-evidence.json`, `lab-measurement.json`, `measure-loopback.mjs`, `../research/operations-sources.md`.

## Согласование с первым этапом
NFR05 сохраняет календарный месяц и покрытие измерениями≥99%; rolling30дней — дополнительное окно наблюдения. NFR04 (p95≤1с при500заявках и10пользователях) локальным коротким тестом не проверен. RTO4ч в этом плане означает часы покрытия09–18МСК по рабочим дням и является предложением ужесточить NFR06 (8рабочих часов); monthly вместо квартального drill также требует согласования. До human-gate действует исходный NFR06. RPO24ч — календарный возраст последней согласованной копии. Для ограниченного пилота планируется проверенный local login/roles; SSO перед корпоративным rollout требует отдельной сметы и gate.
