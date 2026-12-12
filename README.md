# People — первый этап

Проектирование системы сопровождения релокации сотрудников. Кейс 11.

## Отчёт

- [PDF для просмотра](report/People-Этап1.pdf)
- [Word для замечаний и правок](report/People-Этап1.docx)

Отчёт содержит модели процессов, обоснование UML и PlantUML, функциональные и нефункциональные требования, EARS с критериями приёмки, требования к помощнику, KPI, трассируемость, принципы проекта и краткий анализ ошибок ИИ.

## Исходные материалы

| Материал | Файлы |
|---|---|
| Модели процессов | [UML/PlantUML и изображения](stage1/models/) |
| Требования | [requirements.json](stage1/requirements.json), [единый источник](stage1/content.py) |
| Принципы проекта | [constitution.md](stage1/constitution.md), [JSON](stage1/constitution.json) |
| SDD | [Specify](stage1/spec/spec.md), [Plan](stage1/spec/plan.md), [Tasks](stage1/spec/tasks.md) |
| Трассируемость | [traceability.csv](stage1/traceability.csv) |
| Журнал | [sdd-journal.csv](stage1/sdd-journal.csv) |
| Проверка покрытия задания | [assignment-coverage.csv](stage1/assignment-coverage.csv) |

Проектные допущения A01–A02 и открытые вопросы G01–G08 отражены в отчёте. Plan и Tasks предварительные; рецензия преподавателя не пройдена. Работающий модельный агент относится ко второму этапу.

## Проверка и сборка

Для просмотра ничего устанавливать не нужно. Для проверки и пересборки нужен Python 3.12 и зависимости из `requirements-build.txt`.

```sh
python -m pip install -r requirements-build.txt
python tools/verify.py
```

PDF/DOCX собираются из `stage1/content.py`, макета и сохранённых изображений моделей. Укажите путь к поставляемому с инструментами Documents скрипту `render_docx.py`:

```sh
python tools/rebuild.py --renderer /path/to/documents/render_docx.py
python tools/package.py
```

При работе через Codex используется только bundled LibreOffice, связанный с renderer; установленный desktop LibreOffice не используется. Пересборка не требует приложения, базы данных, сети, паролей или токенов. Повторный рендер UML нужен только при изменении `.puml`: используется PlantUML 1.2026.8; PNG/SVG включены в репозиторий.

`tools/verify.py` проверяет требования, связи, файлы и структуру отчёта. Журнал локальных тестов приложения сохранён как историческое подтверждение; тесты приложения здесь не запускаются. Подробности и ограничения — в [аудите](stage1/portal-audit.md).

## История и состав

История материалов первого этапа выделена из репозитория приложения. При фильтрации изменились идентификаторы коммитов; соответствие сохранено в [provenance.json](evidence/provenance.json). Исходный код приложения, другие этапы, секреты и зависимости в репозиторий не включены. Включение материалов в этот репозиторий не является сдачей в LMS.
