import { useState, useCallback, useEffect, type ReactNode } from "react";
import {
  CalendarDays,
  Clock3,
  FileText,
  GraduationCap,
  Home,
  Laptop,
  MapPin,
  Stethoscope,
  Sun,
} from "lucide-react";
// The workplace API owns permissions, routing, request versions and all transitions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type RequestAPI = (
  path: string,
  body?: unknown,
  method?: string,
) => Promise<Row>;
export type Props = {
  mode: "workplace" | "calendar" | "learning";
  route: string;
  api: RequestAPI;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  query: string;
  users: Row[];
};
export const kinds = [
  {
    id: "vacation",
    label: "Отпуск",
    description: "Выберите даты и отправьте на согласование",
    icon: Sun,
  },
  {
    id: "sick_leave",
    label: "Больничный",
    description: "Сообщите об отсутствии без медицинских данных",
    icon: Stethoscope,
  },
  {
    id: "remote_work",
    label: "Удалённая работа",
    description: "Согласуйте работу вне офиса",
    icon: Home,
  },
  {
    id: "day_off",
    label: "Отгул",
    description: "Запланируйте отсутствие с руководителем",
    icon: Clock3,
  },
  {
    id: "business_trip",
    label: "Командировка",
    description: "Маршрут, цель поездки и плановый бюджет",
    icon: MapPin,
  },
  {
    id: "certificate",
    label: "Справка",
    description: "Закажите справку и скачайте готовый образец",
    icon: FileText,
  },
  {
    id: "equipment",
    label: "Оборудование",
    description: "Запросите технику или оформите возврат",
    icon: Laptop,
  },
  {
    id: "training",
    label: "Обучение",
    description: "Согласуйте платный курс из каталога",
    icon: GraduationCap,
  },
];
export const kindLabel = (id: string) =>
  kinds.find((k) => k.id === id)?.label || id;
export const formatDate = (s?: string) =>
  s
    ? new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(
        "ru-RU",
        { day: "numeric", month: "short", year: "numeric" },
      )
    : "—";
export const money = (n: number) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 2,
  }).format((n || 0) / 100);
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, count: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + count);
export const period = (r: Row) =>
  r.fields?.start_date
    ? `${formatDate(r.fields.start_date)} — ${formatDate(r.fields.end_date)}`
    : r.kind === "certificate"
      ? r.fields.certificate_type === "income"
        ? "О доходах"
        : "О трудоустройстве"
      : r.kind === "equipment"
        ? (
            {
              laptop: "Ноутбук",
              monitor: "Монитор",
              headset: "Гарнитура",
            } as Record<string, string>
          )[r.fields.equipment_type]
        : "Курс из каталога";
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="head-actions">{children}</div>
    </div>
  );
}
export function ErrorNotice({
  error,
  retry,
}: {
  error: Error | null;
  retry?: () => void;
}) {
  if (!error) return null;
  const stale = (error as Error & { status?: number }).status === 409;
  return (
    <div className="error-box" role="alert">
      <div>
        <strong>
          {stale ? "Данные уже изменились" : "Не удалось выполнить действие"}
        </strong>
        <p>
          {stale
            ? `${error.message} Обновите данные и проверьте актуальное состояние перед повторным действием.`
            : error.message}
        </p>
      </div>
      {retry && (
        <button className="button" type="button" onClick={retry}>
          Обновить данные
        </button>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <div
      className="skeleton-content"
      role="status"
      aria-label="Загружаем сервисы"
    >
      <div />
      <div />
      <div />
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <CalendarDays size={24} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Status({ request }: { request: Row }) {
  return (
    <span
      className={
        "workplace-status " +
        (/approved|ready|returned|closed/.test(request.status)
          ? "is-complete"
          : /rejected|cancelled/.test(request.status)
            ? "is-closed"
            : "")
      }
    >
      {request.status_label || request.status}
    </span>
  );
}
export function useData(api: RequestAPI, path: string) {
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api(path));
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload };
}
export function LeaveBalance({
  balance,
  onYearChange,
}: {
  balance?: Row;
  onYearChange?: (year: number) => void;
}) {
  if (!balance) return null;
  return (
    <aside className="workplace-balance">
      <h2>Отпуск в {balance.year} году</h2>
      {onYearChange && (
        <label className="workplace-balance-year">
          Год расчёта
          <select
            value={balance.year}
            onChange={(e) => onYearChange(Number(e.target.value))}
          >
            {Array.from(
              new Set([
                new Date().getFullYear() - 1,
                new Date().getFullYear(),
                new Date().getFullYear() + 1,
                balance.year,
              ]),
            )
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
          </select>
        </label>
      )}
      <p>
        <strong>{balance.available}</strong> из {balance.total} дней доступно
      </p>
      <dl>
        <div>
          <dt>Использовано</dt>
          <dd>{balance.used}</dd>
        </div>
        <div>
          <dt>Зарезервировано</dt>
          <dd>{balance.reserved}</dd>
        </div>
      </dl>
      <small>
        Учебный баланс: 28 календарных дней в год. Не является кадровым
        расчётом.
      </small>
    </aside>
  );
}
