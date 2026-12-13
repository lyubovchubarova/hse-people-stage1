import { useState } from "react";
import { ChevronRight, Laptop } from "lucide-react";
import { type Row, kindLabel, period, Status, Empty } from "./shared";
export function RequestList({ data, query }: { data: Row; query: string }) {
  const [tab, setTab] = useState(data.tasks?.length ? "tasks" : "mine");
  const [status, setStatus] = useState("");
  const requests: Row[] = data.requests || [];
  const tasks: Row[] = data.tasks || [];
  const source =
    tab === "tasks"
      ? tasks
      : requests.filter((r) => r.employee_id === data.user.id);
  const rows = source.filter(
    (r) =>
      (!status || r.status === status) &&
      JSON.stringify([r.id, r.employee_name, kindLabel(r.kind), r.status_label])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <section className="section">
      <div className="section-head">
        <h2>Заявки и согласования</h2>
      </div>
      <div className="tabs" aria-label="Заявки сотрудника">
        <button
          className={tab === "mine" ? "selected" : ""}
          onClick={() => setTab("mine")}
        >
          Мои заявки
          <span>
            {requests.filter((r) => r.employee_id === data.user.id).length}
          </span>
        </button>
        <button
          className={tab === "tasks" ? "selected" : ""}
          onClick={() => setTab("tasks")}
        >
          Требуют моего действия<span>{tasks.length}</span>
        </button>
      </div>
      <div className="table-toolbar">
        <label className="filter-label">
          Статус
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Все статусы</option>
            {Array.from(
              new Map(source.map((r) => [r.status, r.status_label])).entries(),
            ).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <span className="result-count">{rows.length} в списке</span>
      </div>
      {rows.length ? (
        <div className="table-scroll">
          <table className="workplace-table">
            <caption className="sr-only">
              {tab === "mine" ? "Мои заявки" : "Заявки на согласование"}
            </caption>
            <thead>
              <tr>
                <th>Заявка</th>
                <th>Сотрудник / период</th>
                <th>Статус</th>
                <th>
                  <span className="sr-only">Открыть</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <a
                      className="record-link"
                      href={"#workplace/" + encodeURIComponent(r.id)}
                    >
                      <strong>{kindLabel(r.kind)}</strong>
                      <small>{r.id}</small>
                    </a>
                  </td>
                  <td>
                    {r.employee_name}
                    <small className="block">{period(r)}</small>
                  </td>
                  <td>
                    <Status request={r} />
                  </td>
                  <td>
                    <a
                      className="icon-button"
                      href={"#workplace/" + encodeURIComponent(r.id)}
                      aria-label={"Открыть заявку " + r.id}
                    >
                      <ChevronRight size={18} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title={
            query || status
              ? "Заявок по фильтру нет"
              : tab === "tasks"
                ? "Все действия выполнены"
                : "Заявок пока нет"
          }
        >
          {query || status
            ? "Измените поисковый запрос или статус."
            : tab === "tasks"
              ? "Назначенные вам согласования и кадровые задачи появятся здесь."
              : "Выберите сервис выше, чтобы создать первую заявку."}
        </Empty>
      )}
    </section>
  );
}
export function Equipment({ assets }: { assets: Row[] }) {
  const issued = assets.filter((a) => a.status === "issued");
  if (!issued.length) return null;
  return (
    <section className="section">
      <div className="section-head">
        <h2>Выданное оборудование</h2>
        <a className="text-link" href="#workplace/new/equipment">
          Запросить технику
        </a>
      </div>
      <div className="workplace-asset-list">
        {issued.map((a) => (
          <div key={a.id}>
            <Laptop size={19} />
            <div>
              <strong>{a.name}</strong>
              <small className="block">
                Инвентарный номер: {a.serial || a.id}
              </small>
            </div>
            <span className="quiet">Выдано</span>
          </div>
        ))}
      </div>
      <p className="field-help">
        Для возврата откройте заявку на оборудование и выберите «Запросить
        возврат».
      </p>
    </section>
  );
}
