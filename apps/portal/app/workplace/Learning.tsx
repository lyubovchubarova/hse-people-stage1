import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clock3,
  GraduationCap,
} from "lucide-react";
import {
  type Props,
  type Row,
  formatDate,
  money,
  Heading,
  ErrorNotice,
  Empty,
} from "./shared";
export default function Learning({
  data,
  api,
  reload,
  notify,
  selectedId,
  query,
}: Props & { data: Row; reload: () => Promise<void>; selectedId?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [tab, setTab] = useState("all");
  const [lessonId, setLessonId] = useState("");
  const courses: Row[] = data.courses || [];
  const enrollments: Row[] = data.enrollments || [];
  const course = courses.find((c) => c.id === selectedId);
  const enrollment =
    course && enrollments.find((e) => e.course_id === course.id);
  const lessons: Row[] = course?.lessons || [];
  const lesson = lessons.find((l) => l.id === lessonId) || lessons[0];
  const completed: string[] = enrollment?.completed_lesson_ids || [];
  const enroll = async () => {
    if (!course) return;
    setBusy(true);
    setError(null);
    try {
      await api(
        "/workplace/courses/" + encodeURIComponent(course.id) + "/enroll",
        {},
      );
      await reload();
      notify("Вы записаны на курс");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const finishLesson = async () => {
    if (!enrollment || !lesson) return;
    setBusy(true);
    setError(null);
    try {
      await api(
        "/workplace/enrollments/" +
          encodeURIComponent(enrollment.id) +
          "/progress",
        {
          version: enrollment.version,
          completed_lesson_ids: [...new Set([...completed, lesson.id])],
        },
      );
      await reload();
      notify("Прогресс сохранён");
      const next = lessons.find(
        (l) => !completed.includes(l.id) && l.id !== lesson.id,
      );
      if (next) setLessonId(next.id);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  if (selectedId && !course)
    return (
      <>
        <a className="back-link" href="#learning">
          <ArrowLeft size={15} />
          Каталог обучения
        </a>
        <Empty title="Курс не найден">
          Вернитесь в каталог и выберите доступный курс.
        </Empty>
      </>
    );
  if (course)
    return (
      <>
        <a className="back-link" href="#learning">
          <ArrowLeft size={15} />
          Каталог обучения
        </a>
        <Heading title={course.title} description={course.description} />
        <div className="workplace-course-meta">
          <span>
            <Clock3 size={15} />
            {course.duration_minutes} мин.
          </span>
          <span>{course.category}</span>
          <strong>
            {course.paid ? money(course.price_kopecks) : "Бесплатно"}
          </strong>
          {course.start_date && (
            <span>Начало {formatDate(course.start_date)}</span>
          )}
        </div>
        <ErrorNotice
          error={error}
          retry={() => {
            setError(null);
            void reload();
          }}
        />
        {!enrollment ? (
          <section className="section workplace-course-start">
            <h2>Начните обучение</h2>
            <p>
              {course.paid
                ? "Для этого курса требуется согласованная заявка на обучение. После согласования вы сможете записаться и открыть уроки."
                : "Запишитесь, чтобы читать уроки и сохранять свой прогресс."}
            </p>
            <div className="head-actions">
              {course.paid && (
                <a className="button" href="#workplace/new/training">
                  Согласовать обучение
                </a>
              )}
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void enroll()}
              >
                {busy ? "Записываем…" : "Записаться на курс"}
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="workplace-progress">
              <label htmlFor="course-progress">
                {enrollment.status === "completed"
                  ? "Курс завершён"
                  : "Ваш прогресс"}{" "}
                · {completed.length} из {lessons.length} уроков
              </label>
              <progress
                id="course-progress"
                max={lessons.length || 1}
                value={completed.length}
              />
            </div>
            <div className="workplace-learning-layout">
              <nav aria-label="Уроки курса" className="workplace-lessons">
                {lessons.map((l, i) => (
                  <button
                    key={l.id}
                    className={lesson?.id === l.id ? "selected" : ""}
                    aria-current={lesson?.id === l.id ? "step" : undefined}
                    onClick={() => setLessonId(l.id)}
                  >
                    <span className="workplace-lesson-number">
                      {completed.includes(l.id) ? (
                        <Check size={15} aria-label="Завершён" />
                      ) : (
                        i + 1
                      )}
                    </span>
                    <span>{l.title}</span>
                  </button>
                ))}
              </nav>
              {lesson && (
                <article className="workplace-lesson">
                  <h2>{lesson.title}</h2>
                  <div className="workplace-lesson-content">
                    {String(lesson.content || "")
                      .split(/\n\s*\n/)
                      .map((paragraph, i) => (
                        <p key={i}>{paragraph}</p>
                      ))}
                  </div>
                  <button
                    className="button primary"
                    disabled={busy || completed.includes(lesson.id)}
                    onClick={() => void finishLesson()}
                  >
                    {busy
                      ? "Сохраняем…"
                      : completed.includes(lesson.id)
                        ? "Урок пройден"
                        : "Отметить урок пройденным"}
                    {completed.includes(lesson.id) && <Check size={16} />}
                  </button>
                </article>
              )}
            </div>
          </>
        )}
      </>
    );
  const visible = courses.filter(
    (c) =>
      (tab === "all" || enrollments.some((e) => e.course_id === c.id)) &&
      JSON.stringify([c.title, c.description, c.category])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Обучение"
        description="Курсы для работы, новые навыки и ваш прогресс"
      >
        <a href="#workplace/new/training" className="button">
          <GraduationCap size={16} />
          Согласовать обучение
        </a>
      </Heading>
      <div className="tabs" aria-label="Каталог обучения">
        <button
          className={tab === "all" ? "selected" : ""}
          onClick={() => setTab("all")}
        >
          Все курсы<span>{courses.length}</span>
        </button>
        <button
          className={tab === "mine" ? "selected" : ""}
          onClick={() => setTab("mine")}
        >
          Моё обучение<span>{enrollments.length}</span>
        </button>
      </div>
      {visible.length ? (
        <div className="workplace-courses">
          {visible.map((c) => {
            const entry = enrollments.find((e) => e.course_id === c.id);
            return (
              <a
                className="workplace-course-row"
                key={c.id}
                href={"#learning/" + encodeURIComponent(c.id)}
              >
                <div className="workplace-course-symbol">
                  <BookOpen size={25} />
                </div>
                <div>
                  <span className="quiet">
                    {c.category} · {c.duration_minutes} мин.
                  </span>
                  <h2>{c.title}</h2>
                  <p>{c.description}</p>
                  {entry && (
                    <span className="workplace-course-progress">
                      {entry.status === "completed"
                        ? "Курс пройден"
                        : `Пройдено ${(entry.completed_lesson_ids || []).length} из ${c.lessons.length} уроков`}
                    </span>
                  )}
                </div>
                <div className="workplace-course-trailing">
                  <strong>
                    {c.paid ? money(c.price_kopecks) : "Бесплатно"}
                  </strong>
                  <span>
                    {entry ? "Продолжить" : "Открыть курс"}
                    <ArrowRight size={15} />
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      ) : (
        <Empty
          title={
            tab === "mine"
              ? "Вы ещё не записались на курсы"
              : "Курсы не найдены"
          }
        >
          {tab === "mine"
            ? "Откройте каталог и выберите курс для начала обучения."
            : "Попробуйте изменить поисковый запрос."}
        </Empty>
      )}
    </>
  );
}
