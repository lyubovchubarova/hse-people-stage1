import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import {
  type Props,
  type Row,
  kinds,
  kindLabel,
  money,
  Heading,
  Field,
  ErrorNotice,
  LeaveBalance,
} from "./shared";
export default function RequestForm({
  api,
  data,
  reload,
  notify,
  kind: initialKind,
  users,
  onYearChange,
}: Props & {
  data: Row;
  reload: () => Promise<void>;
  kind: string;
  onYearChange: (year: number) => void;
}) {
  const kind = kinds.some((k) => k.id === initialKind)
    ? initialKind
    : "vacation";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const timed = [
    "vacation",
    "sick_leave",
    "remote_work",
    "day_off",
    "business_trip",
  ].includes(kind);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget).entries());
    const fields: Row = Object.fromEntries(
      Object.entries(form).filter(
        ([key, value]) => key !== "budget_rubles" && value !== "",
      ),
    );
    if (kind === "business_trip")
      fields.budget_kopecks = Math.round(Number(form.budget_rubles) * 100);
    setBusy(true);
    setError(null);
    try {
      const result = await api("/workplace/requests", { kind, fields });
      await reload();
      notify(
        kind === "sick_leave"
          ? "Отсутствие зарегистрировано"
          : "Заявка отправлена",
      );
      location.hash = "workplace/" + encodeURIComponent(result.request.id);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const days =
    start && end
      ? Math.floor(
          (new Date(end + "T12:00:00").getTime() -
            new Date(start + "T12:00:00").getTime()) /
            86400000,
        ) + 1
      : 0;
  return (
    <>
      <a className="back-link" href="#workplace">
        <ArrowLeft size={15} />
        Все сервисы
      </a>
      <Heading
        title={kindLabel(kind)}
        description={
          kind === "sick_leave"
            ? "Сообщите период отсутствия. Диагноз и медицинские документы не нужны."
            : "Заполните данные — маршрут согласования определится автоматически."
        }
      />
      <div className="workplace-form-layout">
        <form className="form-section" onSubmit={submit} key={kind}>
          <h2>Данные заявки</h2>
          <div className="form-grid">
            {["remote_work", "day_off"].includes(kind) && (
              <Field label="Что нужно оформить">
                <select
                  value={kind}
                  onChange={(e) => {
                    location.hash = "workplace/new/" + e.target.value;
                  }}
                >
                  <option value="remote_work">Удалённая работа</option>
                  <option value="day_off">Отгул</option>
                </select>
              </Field>
            )}
            {timed && (
              <>
                <Field label="Дата начала *">
                  <input
                    required
                    name="start_date"
                    type="date"
                    value={start}
                    onChange={(e) => {
                      setStart(e.target.value);
                      if (kind === "vacation" && /^\d{4}-/.test(e.target.value))
                        onYearChange(Number(e.target.value.slice(0, 4)));
                    }}
                  />
                </Field>
                <Field label="Дата окончания *">
                  <input
                    required
                    name="end_date"
                    type="date"
                    min={start || undefined}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </Field>
              </>
            )}
            {kind === "vacation" && (
              <Field label="Замещающий сотрудник">
                <select name="deputy_id" defaultValue="">
                  <option value="">Не назначен</option>
                  {users
                    .filter(
                      (u) => u.id !== data.user.id && u.status !== "suspended",
                    )
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {kind === "business_trip" && (
              <>
                <Field label="Город назначения *">
                  <input name="city" required maxLength={120} />
                </Field>
                <Field label="Плановый бюджет, ₽ *">
                  <input
                    name="budget_rubles"
                    type="number"
                    required
                    min="0"
                    step="0.01"
                  />
                </Field>
                <Field label="Цель командировки *">
                  <textarea name="purpose" required maxLength={1000} rows={3} />
                </Field>
              </>
            )}
            {kind === "certificate" && (
              <>
                <Field label="Тип справки *">
                  <select
                    name="certificate_type"
                    required
                    defaultValue="employment"
                  >
                    <option value="employment">О трудоустройстве</option>
                    <option value="income">О доходах</option>
                  </select>
                </Field>
                <Field label="Для чего нужна справка">
                  <input name="purpose" maxLength={1000} />
                </Field>
              </>
            )}
            {kind === "equipment" && (
              <Field label="Оборудование *">
                <select name="equipment_type" required defaultValue="laptop">
                  <option value="laptop">Ноутбук</option>
                  <option value="monitor">Монитор</option>
                  <option value="headset">Гарнитура</option>
                </select>
              </Field>
            )}
            {kind === "training" && (
              <Field label="Курс *">
                <select name="course_id" required defaultValue="">
                  <option value="" disabled>
                    Выберите курс
                  </option>
                  {(data.courses || []).map((c: Row) => (
                    <option value={c.id} key={c.id}>
                      {c.title} ·{" "}
                      {c.paid ? money(c.price_kopecks) : "Бесплатно"}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {kind === "sick_leave" ? (
              <Field label="Комментарий для HR (необязательно)">
                <textarea
                  name="note"
                  rows={3}
                  maxLength={500}
                  placeholder="Без диагноза и медицинских сведений"
                />
              </Field>
            ) : (
              kind !== "certificate" && (
                <Field
                  label={
                    ["equipment", "training"].includes(kind)
                      ? "Обоснование *"
                      : "Комментарий"
                  }
                >
                  <textarea
                    name="reason"
                    required={["equipment", "training"].includes(kind)}
                    rows={3}
                    maxLength={1000}
                  />
                </Field>
              )
            )}
          </div>
          {kind === "vacation" && days > 0 && (
            <p className="workplace-note">
              Выбрано календарных дней: <strong>{days}</strong>. После отправки
              дни резервируются до завершения рассмотрения.
            </p>
          )}
          {kind === "sick_leave" && (
            <p className="field-help">
              Комментарий видите только вы и назначенный HR. Для команды и
              руководителя в календаре отображается «Отсутствует».
            </p>
          )}
          <ErrorNotice error={error} retry={() => void reload()} />
          <div className="form-actions">
            <button className="button primary" disabled={busy}>
              {busy
                ? "Отправляем…"
                : kind === "sick_leave"
                  ? "Сообщить об отсутствии"
                  : "Отправить заявку"}
            </button>
            <a className="button" href="#workplace">
              Отмена
            </a>
          </div>
        </form>
        <aside className="workplace-form-aside">
          {kind === "vacation" ? (
            <LeaveBalance balance={data.leave_balance} />
          ) : (
            <>
              <h2>Что произойдёт дальше</h2>
              <p>
                {kind === "sick_leave"
                  ? "Период появится в календаре сразу. Его можно продлить; закрывает больничный специалист HR."
                  : kind === "certificate"
                    ? "HR подготовит справку. После готовности в заявке появится скачивание учебного PDF."
                    : kind === "equipment"
                      ? "После согласования HR назначит конкретное доступное устройство. Выдача и возврат сохраняются в истории."
                      : "Заявка попадёт вашему руководителю. Если требуется, следующий шаг выполнит HR."}
              </p>
              <p>Все изменения сохраняются в истории заявки.</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
