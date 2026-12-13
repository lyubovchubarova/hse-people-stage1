import { useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowLeft, Check } from "lucide-react";
import {
  type Props,
  type Row,
  useData,
  formatDate,
  money,
  iso,
  addDays,
  kindLabel,
  Heading,
  Status,
  Field,
  ErrorNotice,
  Loading,
} from "./shared";
export default function RequestDetail({
  api,
  id,
  data,
  reload,
  notify,
}: Props & { id: string; data: Row; reload: () => Promise<void> }) {
  const resource = useData(
    api,
    "/workplace/requests/" + encodeURIComponent(id),
  );
  const [action, setAction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const r = resource.data?.request;
  const actions: Row[] = r?.actions || [];
  const selected = actions.find((a) => a.id === action);
  const refresh = async () => {
    setAction("");
    setError(null);
    await resource.reload();
    await reload();
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!r || !selected) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    setBusy(true);
    setError(null);
    try {
      await api("/workplace/requests/" + encodeURIComponent(id) + "/actions", {
        action: selected.id,
        version: r.version,
        ...Object.fromEntries(
          Object.entries(values).filter(([, v]) => v !== ""),
        ),
      });
      await refresh();
      notify("Изменения сохранены");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const displayFields: Record<string, string> = {
    start_date: "Начало",
    end_date: "Окончание",
    city: "Город",
    purpose: "Цель",
    budget_kopecks: "Плановый бюджет",
    reason: "Комментарий",
    note: "Комментарий для HR",
    certificate_type: "Тип справки",
    equipment_type: "Оборудование",
    course_id: "Курс",
    deputy_id: "Замещающий сотрудник",
    asset_id: "Выданное устройство",
  };
  const humanValue = (key: string, value: unknown) =>
    key.endsWith("_date")
      ? formatDate(String(value))
      : key === "budget_kopecks"
        ? money(Number(value))
        : key === "certificate_type"
          ? value === "income"
            ? "О доходах"
            : "О трудоустройстве"
          : key === "equipment_type"
            ? (
                {
                  laptop: "Ноутбук",
                  monitor: "Монитор",
                  headset: "Гарнитура",
                } as Row
              )[String(value)] || String(value)
            : key === "course_id"
              ? data.courses?.find((c: Row) => c.id === value)?.title ||
                String(value)
              : key === "asset_id"
                ? data.assets?.find((a: Row) => a.id === value)?.name ||
                  String(value)
                : String(value);
  return (
    <>
      <a className="back-link" href="#workplace">
        <ArrowLeft size={15} />
        Сервисы сотрудника
      </a>
      <ErrorNotice error={resource.error} retry={resource.reload} />
      {resource.loading && !r ? (
        <Loading />
      ) : (
        r && (
          <>
            <Heading
              title={kindLabel(r.kind)}
              description={r.id + " · " + r.employee_name}
            >
              <Status request={r} />
              {r.can_download && (
                <a
                  className="button primary"
                  href={
                    "/api/workplace/requests/" +
                    encodeURIComponent(r.id) +
                    "/document"
                  }
                  download
                >
                  <ArrowDownToLine size={16} />
                  Скачать DEMO PDF
                </a>
              )}
            </Heading>
            <div className="workplace-detail-layout">
              <div>
                <section className="section">
                  <div className="section-head">
                    <h2>Данные заявки</h2>
                    <span className="quiet">Версия {r.version}</span>
                  </div>
                  <dl className="details-grid">
                    <div>
                      <dt>Сотрудник</dt>
                      <dd>{r.employee_name}</dd>
                    </div>
                    <div>
                      <dt>Подразделение</dt>
                      <dd>{r.department || "—"}</dd>
                    </div>
                    {Object.entries(r.fields || {})
                      .filter(
                        ([key, value]) => displayFields[key] && value !== "",
                      )
                      .map(([key, value]) => (
                        <div key={key}>
                          <dt>{displayFields[key]}</dt>
                          <dd>{humanValue(key, value)}</dd>
                        </div>
                      ))}
                  </dl>
                </section>
                {r.kind === "certificate" && (
                  <p className="workplace-note">
                    Справка — вымышленный учебный образец с маркировкой DEMO.
                    PDF доступен после подготовки HR.
                  </p>
                )}
                {r.kind === "sick_leave" && (
                  <p className="workplace-note">
                    Личные сведения доступны только владельцу и назначенному HR.
                    Команда видит общий факт отсутствия.
                  </p>
                )}
                <section className="section">
                  <div className="section-head">
                    <h2>История заявки</h2>
                  </div>
                  <ol className="workplace-history">
                    {(r.history || []).map((h: Row, i: number) => (
                      <li key={i}>
                        <span
                          className="workplace-history-mark"
                          aria-hidden="true"
                        >
                          <Check size={12} />
                        </span>
                        <div>
                          <strong>
                            {h.action_label ||
                              (
                                {
                                  create: "Заявка создана",
                                  approve: "Согласовано",
                                  reject: "Отклонено",
                                  cancel: "Отменено сотрудником",
                                  prepare: "HR начал подготовку",
                                  ready: "Справка готова",
                                  issue: "Устройство выдано",
                                  request_return: "Запрошен возврат",
                                  receive_return: "Устройство возвращено",
                                  extend: "Период продлён",
                                  close: "Больничный закрыт",
                                } as Record<string, string>
                              )[h.action] ||
                              h.action}
                          </strong>
                          <p>
                            {typeof h.actor === "object"
                              ? h.actor.name
                              : h.actor || h.actor_id}
                          </p>
                          {h.comment && (
                            <p className="workplace-history-comment">
                              {h.comment}
                            </p>
                          )}
                          <time dateTime={h.at}>
                            {h.at
                              ? new Date(h.at).toLocaleString("ru-RU")
                              : "—"}
                          </time>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
              <aside className="workplace-actions">
                <h2>
                  {actions.length
                    ? "Доступные действия"
                    : "Действий не требуется"}
                </h2>
                <p>
                  {actions.length
                    ? "Действия определены вашей ролью и текущим этапом заявки."
                    : "После изменения этапа здесь появятся доступные вам действия."}
                </p>
                <ErrorNotice error={error} retry={() => void refresh()} />
                {actions.length > 0 && (
                  <form onSubmit={submit}>
                    <Field label="Действие">
                      <select
                        value={action}
                        onChange={(e) => {
                          setAction(e.target.value);
                          setError(null);
                        }}
                        required
                      >
                        <option value="" disabled>
                          Выберите действие
                        </option>
                        {actions.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {selected && (
                      <div className="workplace-action-fields" key={action}>
                        {action === "issue" && (
                          <Field label="Доступное устройство *">
                            <select name="asset_id" required defaultValue="">
                              <option value="" disabled>
                                Выберите устройство
                              </option>
                              {(data.assets || [])
                                .filter(
                                  (a: Row) =>
                                    a.status === "available" &&
                                    a.type === r.fields.equipment_type,
                                )
                                .map((a: Row) => (
                                  <option value={a.id} key={a.id}>
                                    {a.name} · {a.serial}
                                  </option>
                                ))}
                            </select>
                          </Field>
                        )}
                        {action === "extend" && (
                          <Field label="Новая дата окончания *">
                            <input
                              type="date"
                              name="end_date"
                              min={iso(
                                addDays(
                                  new Date(r.fields.end_date + "T12:00:00"),
                                  1,
                                ),
                              )}
                              required
                            />
                          </Field>
                        )}
                        <Field
                          label={
                            selected.requires_comment || action === "reject"
                              ? "Причина решения *"
                              : "Комментарий к действию"
                          }
                        >
                          <textarea
                            name="comment"
                            required={
                              selected.requires_comment || action === "reject"
                            }
                            rows={3}
                            maxLength={1000}
                          />
                        </Field>
                        <button
                          className={
                            "button " +
                            (action === "reject" || action === "cancel"
                              ? ""
                              : "primary")
                          }
                          disabled={busy}
                        >
                          {busy ? "Сохраняем…" : selected.label}
                        </button>
                      </div>
                    )}
                  </form>
                )}
              </aside>
            </div>
          </>
        )
      )}
    </>
  );
}
