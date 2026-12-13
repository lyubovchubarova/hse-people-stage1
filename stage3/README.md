# People — третий этап

Технико-экономическое обоснование пилота релокации/продления по кейсу11. Этапы1–2 и приложение сохранены; основные выгоды не включают дополнительные employee services.

## Читать
- [Рабочий отчёт](../report/People-Этап3.pdf), [редактируемый Word](../report/People-Этап3.docx).
- [Формульная книга](../report/People-Этап3-расчёты.xlsx): переключатель сценария, расчёты и отдельные денежные потоки.
- [Сценарий защиты и вопросы](defense.md).
- [Методики и реальные образцы](research/public-sources.md), [карта курса](research/course-materials.md).
- [Эксплуатация](operations/operations-plan.md), [риски NIST](operations/risk-register.csv), [SLI](operations/sli-catalog.json).
- [Спецификация](spec/spec.md), [план](spec/plan.md), [задачи](spec/tasks.md), [трассировка](traceability.csv), [журнал](sdd-journal.csv).

В базе классическая автоматизация имеет положительную экономическую NPV; AI-контур при одинаковом эффекте — отрицательную. Это ресурсная оценка плановых допущений, не доказанная экономия бюджета. Все денежные выгоды пока равны0. Human-gates и production показатели не подтверждены. Stage3 в LMS не отправлялся.

## Воспроизвести
Потребуются Python с python-docx/Pillow/lxml/pypdf/matplotlib и Node с @oai/artifact-tool для книги. В среде Codex используются bundled workspace dependencies, системный Office не нужен. Версии библиотек и конкретные проверки сохранены рядом с соответствующими артефактами.

```sh
python stage3/model/calculate.py
python stage3/verification/test_model.py
python stage3/report/charts.py
python stage3/report/prepare.py
python stage3/report/build_report.py --toc-pages stage3/report/toc-pages.json
```

Затем DOCX рендерится штатным render_docx.py с --emit_pdf; tools/finalize_stage2_pdf.py удаляет только генераторные даты из PDF. Сборка книги описана в workbook/. Измерения operations/measure-loopback.mjs запускаются только на временной синтетической базе; они не вызывают модель и не проверяют внешние системы.

Объёмы, ставки, время, модельный бюджет и вероятности редактируются в model/assumptions.json. Изменение JSON требует пересборки модели/книги/отчёта и повторной проверки; Excel формулы редактируются независимо, импорт Excel обратно в JSON не реализован. Курсовые PDF и данные авторизованной LMS не включены в публичный комплект.
