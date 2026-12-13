# People: исполняемая реализация второго этапа

Пользователь расширил этап2: нужен код полноценного демо по спецификации этапа1, понятный единый публичный GitHub вместе с первым этапом, тесты и эксплуатационная обвязка. Просил максимум самостоятельности. Отчёт и схемы следуют реализованному коду; LMS не трогаем. Существующий Site и сданный этап1 не меняем.

## Подход

Сравнены Frappe HR (GPL3, полноценная HRMS/ERPNext), Horilla (LGPL2.1, Django/self-hosted HRMS) и развитие собственного People. Выбран последний: текущие React и доменное ядро уже описывают кейс11; импорт чужой HRMS добавляет нерелевантные payroll/recruitment и вторую модель процессов. Чужой код не копируется, первичные источники фиксируются как инженерные ориентиры.

## Состав

- apps/portal/app: существующий React UI, standalone Vite entry, собственная страница входа и интегрированный агентный сценарий.
- apps/portal/server: существующее бизнес-ядро, уточнённое по Stage1 EARS/кейсу11.
- apps/portal/runtime: Node24 HTTP adapter, SQLite WAL, filesystem binary storage, password sessions/CSRF. Same-origin browser API. Никакого доверия к входным identity headers.
- prototype/engine: существующий Python read-only MCP/harness. apps/portal/runtime jobs вызывает prototype/bridge.py с серверным snapshot на stdin. В браузер не передаются секреты/CLI auth. Автономных write tools нет.
- SQLite хранит бизнес-состояние, сессии, audit, agent jobs/results. Единый web process для демо; максимум2 дочерних agent workers и1 на principal; очередь имеет capacity и leases. Долгий LLM не блокирует HTTP. Данные и файлы сохраняются при перезапуске.
- Docker multi-stage Node24/Python3.12+, compose один app с volumes, non-root, healthcheck, no Docker socket. Образ без Codex CLI запускает honest rules fallback. Live model локально использует уже установленный Codex CLI с read-only sandbox. Container/model API provider — следующий проектный шаг, не ложное доказательство deployment.
- Миграции, backup/restore commands, readiness/liveness, JSON request logs без bodies/secrets, GitHub Actions build/tests/container smoke.

## Функциональные границы

Все P1–P6,8 business roles+admin; сотрудники, приглашения/активация, задачи, файлы, возвраты, документные подписи/оригиналы, расходы,3 отчёта. Агент читает текущую заявку/документы/политику, выдаёт proposal; человек редактирует/confirm только замечание. Снимок hash,version,actor,TTL,one-time проверяются заново. Юридическая ЭП/выплата/реальный email не имитируются.

## Вход

Demo credentials синтетические и явно маркированы; demo initialization только явной CLI-командой до запуска. На production первый admin создаётся CLI, не первым посетителем. Password scrypt, random sessions hash-at-rest, expiry, server revocation, strict origin+CSRF, rate limits, secure cookie в HTTPS. Новый сотрудник: admin/HR создаёт membership и invitation, activation связывает новый password account с email одноразово. Демороли не служат реальным логином.

## Критерии готовности

Тесты отрицательных RBAC, stale writes, документной матрицы, загрузки/скачивания bytes, auth/CSRF/header spoof, invitation/revoke, persistence/restart, queued worker limits, agent snapshot/confirm. Full workflow integration, built React browser check desktop/mobile, backup restore test, Docker smoke где доступен daemon. Отдельно реальные model experiments и ограничения качества. Публичный репозиторий только synthetic source/evidence, без локальных данных/паролей пользователя.
