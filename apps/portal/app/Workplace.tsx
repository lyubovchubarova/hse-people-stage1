"use client";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  FileText,
  GraduationCap,
} from "lucide-react";
import {
  type Props,
  useData,
  Heading,
  ErrorNotice,
  Loading,
  Empty,
  LeaveBalance,
  kinds,
} from "./workplace/shared";
import { RequestList, Equipment } from "./workplace/Requests";
import RequestForm from "./workplace/RequestForm";
import RequestDetail from "./workplace/RequestDetail";
import WorkplaceCalendar from "./workplace/Calendar";
import Learning from "./workplace/Learning";
export default function EmployeeServices(props: Props) {
  const [year, setYear] = useState(new Date().getFullYear());
  const resource = useData(props.api, "/workplace?year=" + year);
  const reload = async () => {
    await resource.reload();
    await props.refresh();
  };
  const data = resource.data;
  const segment = props.route.split("/")[1];
  const title =
    props.mode === "calendar"
      ? "Календарь"
      : props.mode === "learning"
        ? "Обучение"
        : "Сервисы сотрудника";
  return (
    <div className="workplace">
      <ErrorNotice error={resource.error} retry={resource.reload} />
      {resource.loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <p className="workplace-demo">
            <ShieldNote />
            Учебные сервисы · синтетические данные
          </p>
          {props.mode === "calendar" ? (
            <WorkplaceCalendar api={props.api} />
          ) : props.mode === "learning" ? (
            <Learning
              {...props}
              data={data}
              reload={reload}
              selectedId={segment}
            />
          ) : segment === "new" ? (
            <RequestForm
              {...props}
              data={data}
              reload={reload}
              kind={props.route.split("/")[2] || "vacation"}
              onYearChange={setYear}
            />
          ) : segment ? (
            <RequestDetail
              {...props}
              id={decodeURIComponent(segment)}
              data={data}
              reload={reload}
            />
          ) : (
            <>
              <Heading
                title={title}
                description="Заявки, согласования и рабочие планы в одном месте"
              >
                <a className="button" href="#services">
                  <FileText size={16} />
                  Обращения в HR
                </a>
              </Heading>
              <div className="workplace-overview">
                <div>
                  <h2>Планируйте отсутствие и рабочие дела</h2>
                  <p>
                    Создайте заявку — она попадёт нужному руководителю или
                    специалисту HR. Статус и история останутся здесь.
                  </p>
                  <div className="workplace-shortcuts">
                    <a href="#calendar">
                      <CalendarDays size={16} />
                      Открыть календарь
                      <ArrowRight size={14} />
                    </a>
                    <a href="#learning">
                      <BookOpen size={16} />
                      Каталог обучения
                      <ArrowRight size={14} />
                    </a>
                  </div>
                </div>
                <LeaveBalance
                  balance={data.leave_balance}
                  onYearChange={setYear}
                />
              </div>
              {!data.routing?.configured && (
                <div className="workplace-note">
                  Маршрут согласования настроен не полностью. При отправке
                  заявки сервер подскажет, каких назначений не хватает.
                </div>
              )}
              <section className="section">
                <div className="section-head">
                  <h2>Что нужно оформить?</h2>
                </div>
                <div className="workplace-service-list">
                  {[
                    ...kinds
                      .filter((k) => !["day_off", "training"].includes(k.id))
                      .map((k) =>
                        k.id === "remote_work"
                          ? {
                              ...k,
                              label: "Удалёнка и отгул",
                              description:
                                "Согласуйте формат работы или день отсутствия",
                            }
                          : k,
                      ),
                    {
                      id: "calendar",
                      label: "Календарь",
                      description: "Мои планы и доступность команды",
                      icon: CalendarDays,
                    },
                    {
                      id: "learning",
                      label: "Обучение",
                      description: "Курсы, занятия и личный прогресс",
                      icon: GraduationCap,
                    },
                  ].map(({ id, label, description, icon: Icon }) => (
                    <a
                      key={id}
                      href={
                        ["calendar", "learning"].includes(id)
                          ? "#" + id
                          : "#workplace/new/" + id
                      }
                      className="workplace-service"
                    >
                      <Icon size={20} />
                      <div>
                        <strong>{label}</strong>
                        <p>{description}</p>
                      </div>
                      <ChevronRight size={17} />
                    </a>
                  ))}
                </div>
              </section>
              <RequestList data={data} query={props.query} />
              <Equipment assets={data.assets || []} />
            </>
          )}
        </>
      ) : (
        !resource.loading && (
          <Empty title="Сервисы недоступны">
            Обновите данные или повторите попытку позже.
          </Empty>
        )
      )}
    </div>
  );
}
function ShieldNote() {
  return <span className="workplace-demo-dot" aria-hidden="true" />;
}
