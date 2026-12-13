# API учебных сервисов сотрудника

Базовый путь — `/api/workplace`. Используется существующая сессия; изменения требуют корректные `Origin` и CSRF-токен. Сервер определяет автора, руководителя, HR и доступные действия. Передать роль, владельца или желаемый статус нельзя. Неизвестные поля отклоняются.

## Сводка и сущности

`GET /api/workplace?year=YYYY` возвращает:

```text
{
  environment: "synthetic-demo" | "local",
  kinds: [{id, label, description}],
  requests: ServiceRequest[], tasks: ServiceRequest[],
  leave_balance: {
    year, total: 28, reserved, used, available,
    unit: "calendar_days", educational: true
  },
  courses: Course[], enrollments: Enrollment[], assets: Asset[],
  can_manage: boolean, user: {id, name, role},
  routing: {manager_id, hr_id, configured: boolean}
}
```

`year` необязателен: по умолчанию используется текущий год UTC. Проверка отпуска всегда использует год периода заявки. Отпуск через границу календарного года в учебной модели отклоняется с `422`.

`ServiceRequest` содержит `id`, `kind`, `kind_label`, `employee_id`, `employee_name`, `department`, `manager_id`, `hr_id`, `status`, `status_label`, `version`, `fields`, `history`, `created_at`, `updated_at`, `actions`, `can_download`. История содержит автора, действие, комментарий и время. Каждое доступное действие имеет `id`, `label` и при необходимости `requires_comment`.

`tasks` содержит полные заявки, требующие действия назначенного согласующего. Собственная возможность отмены не создаёт задачу согласования. Доступные заявки и оборудование ограничиваются серверными правами.

## Создание и действия

- `POST /api/workplace/requests` с `{kind, fields}` → `201 {request}`.
- `GET /api/workplace/requests/:id` → `{request}`.
- `POST /api/workplace/requests/:id/actions` с `{action, version, comment?, asset_id?, end_date?}` → `{request}`.

| `kind` | Обязательные поля `fields` | Необязательные поля |
| --- | --- | --- |
| `vacation` | `start_date`, `end_date` | `reason`, `deputy_id` |
| `sick_leave` | `start_date`, `end_date` | `reason`, `note` |
| `remote_work`, `day_off` | `start_date`, `end_date` | `reason` |
| `business_trip` | `start_date`, `end_date`, `city`, `purpose`, `budget_kopecks` | `reason` |
| `certificate` | `certificate_type: employment или income` | `purpose` |
| `equipment` | `equipment_type: laptop, monitor или headset`, `reason` | — |
| `training` | `course_id`, `reason` | — |

Даты имеют формат `YYYY-MM-DD`; начало не позже окончания, период не длиннее 366 дней. Текст ограничен 1000 символами, `note` — 500. Бюджет — неотрицательное безопасное целое число копеек. Комментарий к действию ограничен 1000 символами; отказ требует непустой комментарий. Поля `asset_id` и `end_date` допускаются только для соответствующих действий.

## Переходы состояний

| Тип | Основная последовательность |
| --- | --- |
| `vacation`, `business_trip`, `training` | `pending_manager → pending_hr → approved` |
| `remote_work`, `day_off` | `pending_manager → approved` |
| `certificate` | `pending_hr → preparing → ready` |
| `equipment` | `pending_manager → pending_hr → issued → return_requested → returned` |
| `sick_leave` | `reported → closed`; продление возможно в `reported` |

Действия: `approve`, `reject`, `cancel`, `prepare`, `ready`, `issue`, `request_return`, `receive_return`, `extend`, `close`. Их допустимость вычисляет сервер. Автор может отменить незавершённую заявку в `pending_manager`, `pending_hr` или `preparing`. Согласованные и исполненные заявки окончательны; больничный поддерживает продление вместо отмены. HR может принять оборудование и без предварительного запроса возврата.

Руководитель работает только с назначенными заявками; HR — с назначенными заявками своего подразделения. Автор не согласует свою заявку, администратор не заменяет HR. Версия проверяется при каждом изменении. Выдача/возврат оборудования и аудит выполняются одной транзакцией с проверкой версии оборудования.

## Календарь и приватность

`GET /api/workplace/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD&scope=personal|team` → `{events, members, from, to, scope}`.

Событие содержит `id`, `employee_id`, `employee_name`, `start_date`, `end_date`, `type`, `label`, `status`, `own` и при допустимости `source_id`. Участник содержит `id`, `name`. Неделя и месяц — варианты представления интерфейса.

В календарь попадают подтверждённые отсутствия/поездки, сообщённые больничные и занятия курсов с указанной датой. Командное событие больничного имеет непрозрачный производный ID, тип `absence`, подпись «Отсутствует» и статус `confirmed`. Оно не раскрывает тип заявки, комментарий и `source_id`; руководитель получает только общую доступность и даты. Детали больничного и справки доступны автору и назначенному HR. Будни без событий обозначаются интерфейсом как офисные условно, без производственного календаря.

## Справка

`GET /api/workplace/requests/:id/document` возвращает `application/pdf` с `Content-Disposition: attachment`, когда справка имеет статус `ready` и пользователь — автор или назначенный HR. До готовности возвращается `409`. PDF — вымышленный образец с видимой маркировкой DEMO; он не подтверждает занятость, доход или право на выплату.

## Обучение и оборудование

- `POST /api/workplace/courses/:id/enroll` с `{}` → `{enrollment}`.
- `POST /api/workplace/enrollments/:id/progress` с `{version, completed_lesson_ids: string[]}` → `{enrollment}`.

Бесплатная запись самостоятельная; для платного курса требуется согласованная заявка на этот курс. После согласования сотрудник записывается явно. Повторная запись идемпотентна по сотруднику и курсу. Прогресс может менять только владелец, с актуальной версией. Принимаются уникальные ID уроков из каталога; завершённые уроки нельзя удалить из прогресса.

`Course`: `id`, `title`, `description`, `category`, `paid`, `price_kopecks`, `lessons: [{id, title, content}]`, `duration_minutes`, `start_date?`. `Enrollment`: `id`, `course_id`, `employee_id`, `version`, `completed_lesson_ids`, `progress`, `status`, `created_at`. `Asset`: `id`, `name`, `type`, `serial`, `status: available|issued`, `owner_id?`; запись также содержит версию и данные выдачи. Сотрудник видит свою выданную технику, HR — каталог подразделения, включая доступные единицы для выдачи.

## Уведомления и заполнение каталога

Существующий `GET /api/state` дополнен `workplace_tasks: [{id, request_id, title, status_label, action_label, href}]`. Сервисы не создают фиктивных задач релокации. Уведомления хранят совместимые `text`, `href`, `read`, `created_at`, `version` и дополнительные `title`, `body`; пути `/workplace/:id`, `/calendar`, `/learning` преобразуются оболочкой в hash-маршруты.

`seedWorkplace(db)` заполняет только явно отмеченное окружение `synthetic-demo`, атомарно и идемпотентно. Каталоги: `COURSE-SECURITY`, `COURSE-DATA`, `COURSE-PRODUCT`; оборудование: `ASSET-LAPTOP-1`, `ASSET-MONITOR-1`, `ASSET-HEADSET-1`. Существующие участники и данные не изменяются; заявления не добавляются автоматически.

## Ошибки

JSON-ошибка имеет вид `{error: string, code?}`. Коды: `400` — схема или значения; `403` — запрещённое действие; `404` — недоступная сущность/маршрут; `409` — конфликт версии, состояния или пересечение периодов; `422` — ограничение предметной области, например баланс или неполный маршрут. Проверка сессии выполняется общим runtime до маршрутизации.
