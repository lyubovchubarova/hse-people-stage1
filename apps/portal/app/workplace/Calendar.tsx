import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  type Row,
  type RequestAPI,
  useData,
  iso,
  addDays,
  formatDate,
  Heading,
  ErrorNotice,
  Loading,
  Empty,
} from "./shared";
export default function WorkplaceCalendar({ api }: { api: RequestAPI }) {
  const [scope, setScope] = useState("personal");
  const [view, setView] = useState("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const first =
    view === "month"
      ? new Date(anchor.getFullYear(), anchor.getMonth(), 1)
      : addDays(anchor, -((anchor.getDay() + 6) % 7));
  const from =
    view === "month" ? addDays(first, -((first.getDay() + 6) % 7)) : first;
  const last =
    view === "month"
      ? new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
      : addDays(first, 6);
  const to =
    view === "month" ? addDays(last, 6 - ((last.getDay() + 6) % 7)) : last;
  const resource = useData(
    api,
    "/workplace/calendar?" +
      new URLSearchParams({ from: iso(from), to: iso(to), scope }),
  );
  const events: Row[] = resource.data?.events || [];
  const days: Date[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const shift = (n: number) =>
    setAnchor(
      view === "month"
        ? new Date(anchor.getFullYear(), anchor.getMonth() + n, 1)
        : addDays(anchor, 7 * n),
    );
  return (
    <>
      <Heading
        title="Календарь"
        description="Подтверждённые отсутствия, поездки и занятия"
      >
        <a className="button primary" href="#workplace">
          <Plus size={16} />
          Запланировать
        </a>
      </Heading>
      <div className="workplace-calendar-toolbar">
        <div className="tabs" aria-label="Календарь сотрудника или команды">
          {[
            ["personal", "Мой календарь"],
            ["team", "Команда"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={scope === id ? "selected" : ""}
              aria-pressed={scope === id}
              onClick={() => setScope(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="workplace-view-switch" aria-label="Период календаря">
          {[
            ["month", "Месяц"],
            ["week", "Неделя"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={view === id ? "selected" : ""}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="workplace-calendar-heading">
        <div>
          <button
            className="icon-button"
            aria-label="Предыдущий период"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <h2 aria-live="polite">
            {view === "month"
              ? anchor.toLocaleDateString("ru-RU", {
                  month: "long",
                  year: "numeric",
                })
              : `${formatDate(iso(first))} — ${formatDate(iso(last))}`}
          </h2>
          <button
            className="icon-button"
            aria-label="Следующий период"
            onClick={() => shift(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <button
          className="button small-button"
          onClick={() => setAnchor(new Date())}
        >
          Сегодня
        </button>
      </div>
      <ErrorNotice error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Loading />
      ) : (
        resource.data && (
          <>
            <div className="workplace-calendar-scroll">
              <div
                className={
                  "workplace-calendar-grid " +
                  (view === "week" ? "is-week" : "")
                }
                role="table"
                aria-label={
                  scope === "team" ? "Календарь команды" : "Личный календарь"
                }
              >
                <div className="workplace-calendar-weekdays" role="row">
                  {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => (
                    <div role="columnheader" key={day}>
                      {day}
                    </div>
                  ))}
                </div>
                {Array.from({ length: days.length / 7 }, (_, week) => (
                  <div
                    className="workplace-calendar-week"
                    role="row"
                    key={week}
                  >
                    {days.slice(week * 7, week * 7 + 7).map((day) => {
                      const date = iso(day);
                      const items = events.filter(
                        (e) => e.start_date <= date && e.end_date >= date,
                      );
                      const working = day.getDay() !== 0 && day.getDay() !== 6;
                      return (
                        <div
                          key={date}
                          role="cell"
                          className={
                            "workplace-calendar-day" +
                            (day.getMonth() !== anchor.getMonth() &&
                            view === "month"
                              ? " outside"
                              : "") +
                            (date === iso(new Date()) ? " today" : "")
                          }
                        >
                          <time dateTime={date} aria-label={formatDate(date)}>
                            {day.getDate()}
                          </time>
                          {items.length ? (
                            items.map((event) => (
                              <div
                                className={
                                  "workplace-calendar-event " +
                                  (event.type === "remote_work"
                                    ? "is-remote"
                                    : event.type === "training" ||
                                        event.type === "learning"
                                      ? "is-learning"
                                      : "")
                                }
                                key={event.id}
                              >
                                <strong>{event.label}</strong>
                                {scope === "team" && (
                                  <span>{event.employee_name}</span>
                                )}
                                {event.source_id && event.own && (
                                  <a
                                    href={
                                      "#workplace/" +
                                      encodeURIComponent(event.source_id)
                                    }
                                    aria-label={
                                      "Открыть заявку: " + event.label
                                    }
                                  >
                                    Заявка
                                    <ArrowRight size={11} />
                                  </a>
                                )}
                              </div>
                            ))
                          ) : (
                            <span className="workplace-office">
                              {scope === "personal"
                                ? working
                                  ? "Офис"
                                  : "Выходной"
                                : "Нет событий"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="workplace-calendar-footer">
              <p>
                Будние дни без событий обозначены как офисные. Это учебный
                график без производственного календаря.
              </p>
              <p>
                В календаре команды медицинские причины скрыты: отображается
                только «Отсутствует».
              </p>
              {scope === "team" && (
                <p>
                  Участники:{" "}
                  {(resource.data.members || [])
                    .map((m: Row) => m.name)
                    .join(", ") || "Нет доступных участников"}
                </p>
              )}
            </div>
            <section className="section workplace-calendar-agenda">
              <div className="section-head">
                <h2>События за период</h2>
              </div>
              {events.length ? (
                <ul>
                  {events.map((e) => (
                    <li key={e.id}>
                      <div>
                        <strong>{e.label}</strong>
                        <p>{e.employee_name}</p>
                      </div>
                      <span>
                        {formatDate(e.start_date)} — {formatDate(e.end_date)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title="Нет событий за этот период">
                  Согласованные заявки и занятия появятся здесь автоматически.
                </Empty>
              )}
            </section>
          </>
        )
      )}
    </>
  );
}
