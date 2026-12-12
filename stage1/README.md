# People Этап 1 версия 2.3

12 декабря 2026. Обновление полного комплекта под People v2. Пользователь запретил отправку в LMS. Старые artifacts/stage-1.* в соседнем hse-relocation-portal сохранены как v1.

## Источник и границы

Единый источник содержания требований — `content.py`. `requirements.json`, `constitution.md/.json`, `report.md`, `traceability.csv` и `assignment-coverage.csv` генерируются `build_report.py`; не редактировать их раздельно. `spec/spec.md` — индекс Specify, `spec/plan.md` и `spec/tasks.md` — предварительные материалы до реальных human-gates. AI01–AI05 дополняются в `content.py`.

UML исходники и PNG/SVG в models. Модели as-is сохраняют кейс; to-be и State показывают текущий workflow, access — оболочку, reports — целевой поток с не подключёнными Excel-источниками. G01–G08 показывают неполную реализацию. Приложение, публикация и LMS этой работой не меняются.

Авторские решения этой подготовки — отдельная версия отчёта без стирания v1, сохранение UML/PlantUML и ручного SDD-аналога, синхронизация по текущему коду с открытыми разрывами. Замена только терминов стека оставила бы ошибки; отложить весь этап до исправления приложения не позволило бы показать требования пользователю сейчас. Решения по регламенту и гейтам не принимались за преподавателя.

## Повторение

Bundled Python: `/Users/lyubachuba/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3`.
Bundled LibreOffice: `/Users/lyubachuba/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/override/soffice`.
Использовать только этот bundled renderer, не установленный пользователем desktop LibreOffice.

1. Отрендерить models/*.puml через официальный PlantUML 1.2026.8 (`-tpng`, `-tsvg`).
2. Запустить `python stage1-v2/build_report.py` из корня проекта.
3. Запустить packaged `documents/render_docx.py outputs/stage1-v2/People-Этап1-v2.3.docx --output_dir outputs/stage1-v2/render --emit_pdf`.
4. Проверить каждую PNG-страницу; скопировать финальный PDF в outputs/stage1-v2.
5. Выполнить verify_formal.py и сверить независимую рецензию; собрать manifest/ZIP без секретов, зависимостей и QA-картинок.

Официальный native PlantUML archive SHA256: 6797141f947a40469dedbfcb46e66b8c8440b6d21f6b2bdde79edfe4591631ac. Его бинарник не включается в комплект.

## Редакция 2.2

Официальное оформление по запросу автора: титульный лист, отдельное связанное содержание на 29 пунктов, перечень сокращений, иерархия разделов, нумерация таблиц и рисунков, список источников. Удалены три отмеченных вводных блока. Содержательные требования и открытые вопросы сохранены; преподавательские проверки не подменены редакционной работой. Структурные ориентиры — официальные материалы МИЭМ НИУ ВШЭ и ТУСУР (S11–S12). Полное соответствие ГОСТ не заявляется.

Финальная проверка: `formal-verification.json`, `formal-final-qa.json`. Версия 2.1 PDF/DOCX/ZIP сохранена; прежние verification/manifest относятся к ней. Новая версия собирается `package_formal.py`.

## Рабочая редакция 2.3

По запросу автора сохранён визуальный стиль 2.2, упрощены обложка, названия разделов и поясняющие тексты. Нормативные требования сохранены. Актуальная проверка: `working-verification.json`, `working-final-qa.json`; сборка комплекта — `package_working.py`. Предыдущие PDF/DOCX/ZIP сохранены.
