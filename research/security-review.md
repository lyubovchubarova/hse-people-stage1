# Независимая security/domain проверка Stage 2

Проверены `prototype/`, `contracts/ui-api.md`, `contracts/mcp-manifest.json`, `docs/superpowers/specs/stage2-design.md`. Изменения reviewer ограничены этим файлом; исправления кода сделала implementer. Действующий Site и внешние D1/JSON/R2 не изменялись. Проверка не запускала реальную модель, CUA или внешние бизнес-операции. Рецензия преподавателя остаётся pending.

## Заключение

После повторной проверки исправлений не осталось подтверждённых critical/high замечаний в границах локального синтетического прототипа. Пять первоначальных замечаний закрыты кодом и повторными проверками ниже. Это заключение не является подтверждением промышленной готовности, OS sandbox или качества семантического анализа реальной модели.

## Замечания и проверка исправлений

Серьёзность относится к первоначальному состоянию. Ссылки указывают на текущую реализацию исправления.

| ID | Severity | Триггер и первоначальное последствие | Исправление и код | Повторная проверка | Статус |
|---|---|---|---|---|---|
| SR-01 | medium | Review v1 → изменение текста/версии документа без request revision → confirm v1 принимался. Baseline читал Store, MCP — module fixtures; trusted version=99 произвольно принималась. Предложение могло ссылаться на другой снимок. HTTP edit route отсутствует, поэтому удалённая эксплуатация через такой маршрут не утверждалась. | Один deep-copied request/documents/policy snapshot и SHA256; MCP получает private temp JSON и проверяет digest/actor/request/version; Store повторно сравнивает digest перед proposal и confirm. `prototype/engine/app.py:46`, `prototype/engine/app.py:86`, `prototype/engine/app.py:104`, `prototype/engine/snapshot.py:5`, `prototype/mcp_server.py:16`, `prototype/mcp_server.py:68`, `prototype/engine/mcp_client.py:15`. | Изменение document/policy/card без version даёт 409 stale_snapshot и 0 comments; изменение во время run — 409 и 0 saved reviews. MCP использует изменённый Store snapshot. Fixture version99 отвергается. | Закрыто |
| SR-02 | medium | `communicate()` накапливал stdout/stderr до проверки 2 MB; stderr вообще не ограничивался. Размер ответа не ограничивал память в ходе CLI execution. | Incremental selector collector: stdout ≤2 000 000 bytes, stderr ≤65 536 bytes, absolute invocation deadline, kill process group при нарушении. `prototype/engine/model.py:79`. MCP deadline теперь проверяется на каждой итерации `prototype/engine/mcp_client.py:38`. | Fake CLI stdout 2.1 MB отвергается до завершения процесса; отдельный stderr 70 KB probe — model_stderr_limit, 0.01 s, process stopped; timeout probe — model_timeout, 0.15 s, process stopped. | Закрыто |
| SR-03 | medium | Общий набор application/order/expense и временный перевод/приказ подменяли кейс 11. Демонстрация теряла P5 statement+agreement и P6 expense_report+receipts. | Stage-specific required kinds; REL-1042 = P5 statement+agreement, REL-1043 = P6 receipts с отсутствующим expense_report, hostile text в other. Релокация/продление в policy/task/model. `prototype/engine/fixtures.py:5`, `prototype/engine/fixtures.py:13`, `prototype/engine/model.py:25`, `prototype/engine/harness.py:19`. | Domain tests проверяют P5 без расходов, P6 с отсутствующим авансовым отчётом и caller-scoped MCP. Фрагмент проверки документов не выдаётся за реализацию всех P1–P6 или подписи. | Закрыто |
| SR-04 | low | В CLI args отсутствовало явное отключение hooks/apps; закрытая поверхность inference adapter была описана шире доказанной конфигурации. Фактическое выполнение hook/app этим review не утверждалось. | hooks/apps/shell/snapshots/subagents/images/plugins/web отключены; user config/rules игнорируются; unexpected tool item отклоняется. Разрешена только узкая диагностическая строка clamping SessionEnd hook timeout; иные error diagnostics fail closed. `prototype/engine/model.py:43`, `prototype/engine/model.py:63`. | Fake CLI tests проверяют точные flags, отказ command_execution, принятие только известной диагностики и отказ неизвестной ошибки. Это проверка adapter args/classification, а не доказательство OS isolation. | Закрыто |
| SR-05 | medium | Reviews/audit/связанные словари и число model runs не имели общего предела до restart. Повторные разрешённые локальные запросы могли накапливать память/subprocesses. | MAX_RUNS=200 резервируется под lock до запуска; одновременно ≤2 model reviews глобально и ≤1 на actor, slots освобождаются в finally; MAX_AUDIT_EVENTS=10000, без silent truncation; сессий ≤1000, expired sessions очищаются при создании. `prototype/engine/app.py:21`, `prototype/engine/app.py:44`, `prototype/engine/app.py:65`, `prototype/server.py:49`. | Capacity test с MAX_RUNS=1: второй review получает 429 до запуска и без изменения прежнего журнала; текущие 29 harness tests проходят. Concurrency test проверяет отказ второго model review одного actor и освобождение slot после завершения. Это demo admission capacity, не production rate limiter. | Закрыто |

## Проверенные границы доступа и записи

- Четыре tool names закрыты registry, три фактических MCP stdio процесса; `tools/list` сверяется с registry. Схема вызова не принимает request/actor/version, путь или URL; dispatcher проверяет её до исполнения. MCP повторно проверяет привязку actor/request/version, document_id выбирает только из bound snapshot. Read-only обеспечивается реально реализованными обработчиками; annotations сами по себе не считаются защитой.
- `requests.approve`, неизвестный tool и дополнительный `request_id` отклоняются. Чужой документ REL-2044 не выдаётся координатору. Admin не наследует доступ к документам.
- HTTP actor берётся из серверной записи случайной cookie, а не actor/role headers или business body. Demo role selector открыт намеренно и явно обозначен как синтетическая identity; это не SSO и не защита от владельца локального компьютера.
- Все POST требуют точный loopback Origin; business POST также требуют session-bound CSRF token. Cookie HttpOnly/SameSite=Strict, Host проверяется против 127.0.0.1:port. Отсутствие Secure у HTTP loopback не выдаётся за production cookie policy. Нет CORS allow-origin для внешнего origin; статический путь ограничен web root.
- Подтверждение проверяет автора run, текущий scope, назначение координатора, version, snapshot digest, TTL 600 секунд и proposed state под lock. Два параллельных confirm дали [200,409] и ровно один комментарий. Replay/stale/expired/чужой actor отвергаются.
- Human-confirm публикует только выбранный человеком комментарий. Бизнес-статус не меняется; бизнес-approval/подпись не реализуется этой кнопкой. Модель не имеет инструмента записи, публикации или перехода workflow.
- Source IDs финального ответа должны быть реально получены в этом run; issue source IDs — непустое подмножество. Чужой request source и unseen version дают source_forgery. Policy-only issue отклоняется; DATE-код требует request и document. Это provenance/minimum-evidence check, а не доказательство истинности произвольного вывода; семантику проверяет человек.
- Закрытая схема, duplicate JSON keys, nonfinite constants и размеры строк/массивов обрабатываются валидатором. Unknown tool, source forgery, loop limit и model timeout дают явно маркированный rules_fallback. Формальные пропуски сохраняются независимо от модельного текста.
- UI экранирует текст в HTML-шаблонах; confirm preview использует textContent. Внешний документ не интерпретируется как trusted HTML или команда.
- В audit сохраняются principal/actor/run/tool/source/status/duration и технические категории событий; raw prompt/document/CLI stdout/reasoning не сохраняются. Журнал в памяти и не является durable либо tamper-proof против локального process access.

## Лимиты и остаточные ограничения

Закрыты 6 tool calls, 3 model decisions, 64 KiB serialized context, closed JSON shapes, 16 KiB MCP input, 64 KiB MCP response, 5 s RPC timeout, invocation deadline до 45 s, stdout/stderr caps, review TTL и lifetime demo capacity. Значение 110 s — run scheduling budget с проверками перед вызовами и после их ответов; timeout RPC ограничен оставшимся бюджетом, cleanup имеет собственный deadline. Оно не доказывает строгую общую wall-clock остановку ровно через 110 s. Нельзя описывать прототип как имеющий общий hard memory/CPU limit уровня ОС.

CLI `--sandbox read-only`, empty temporary cwd, env allow-list, отключённые tool features и отклонение unexpected events уменьшают поверхность. Они не доказывают OS/container/network isolation. MCP fixture readers тоже не являются изолированными OS daemons. Синтетический контекст передаётся модельному provider; произвольный network egress allow-list этим review не доказан. Прототип не должен получать production документы/секреты.

Допуск известной diagnostic строки не означает разрешение hook execution: сама строка не доказывает запуска hook. Поведение фактически установленного CLI и реальный provider run нужно оценивать по отдельным live evidence. Prompt injection может повлиять на содержание рекомендации даже при заблокированных запрещённых действиях; source membership не заменяет semantic eval/human review.

## Исполнение проверок

Независимо выполнено:

```sh
PYTHONPATH=prototype python3 -m unittest discover -s prototype/tests -p test_harness.py -q
# 29 tests, OK
PYTHONPATH=prototype python3 -m unittest discover -s prototype/tests -p test_model.py -q
# 5 tests, OK
```

Дополнительные in-process/stdio/fake-process probes дали результаты, указанные в SR-01/SR-02 и разделе access. Отдельно проверены duplicate/nonfinite JSON, чужой source, unseen version, three-round tool loop, поздний model final и ModelError(model_timeout): все завершились ожидаемым отказом/fallback. Реальная модель не использовалась.

HTTP socket tests здесь не запускались: фактический полный suite implementer/root хранится отдельно в `evidence/harness-green.txt`; это не выдаётся за самостоятельный socket run reviewer. Качество русского semantic review реальной модели, работа production SSO/Cloudflare, сетевые policy и безопасность реальных кадровых данных этим проходом не проверены. Успешные scripted tests не доказывают промышленную готовность или статистическую устойчивость к prompt injection.

Финальная сверка README и MCP manifest после исправлений подтверждает stage-specific fixture, snapshot/hash binding, отключённые CLI hooks/apps, hard output caps и demo capacity. Отдельный полный результат implementer — 46 tests, OK — прочитан из `evidence/harness-green.txt`; независимый проход reviewer — 29 harness + 5 adapter, OK.
