"use client";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  CalendarDays,
  GraduationCap,
  Copy,
  FileText,
  FolderOpen,
  HelpCircle,
  LayoutGrid,
  LoaderCircle,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import Login from "./Login";
import AgentPanel from "./AgentPanel";
import EmployeeServices from "./Workplace";
// The server is the authority for membership, scoped records and available actions.
// API records have heterogeneous, versioned domain fields. Validate writes on the server.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type AppState = Row & {
  user: Row;
  permissions: Row;
  requests: Row[];
  tasks: Row[];
  users: Row[];
  notifications: Row[];
  tickets: Row[];
  onboarding: Row[];
};
class APIError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
let csrfToken = "";
async function api(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<Row> {
  const mutation = !["GET", "HEAD"].includes(method);
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      headers: mutation
        ? { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }
        : { Accept: "application/json" },
      ...(mutation ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  } catch {
    throw new APIError(
      "Сервер недоступен. Проверьте подключение и повторите попытку.",
      0,
    );
  }
  const data = (await response.json().catch(() => ({}))) as Row;
  if (typeof data.csrf_token === "string") csrfToken = data.csrf_token;
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("people:unauthorized"));
    throw new APIError(
      typeof data.error === "string"
        ? data.error
        : data.error?.message ||
            "Не удалось выполнить запрос. Повторите попытку.",
      response.status,
    );
  }
  return data;
}
const date = (value?: string) =>
  value
    ? new Date(
        value.length === 10 ? value + "T12:00:00" : value,
      ).toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Не указан";
const stamp = (value?: string) =>
  value
    ? new Date(value).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const money = (value: number) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format((value || 0) / 100);
const initials = (name = "") =>
  name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("");
const localHref = (href?: string) =>
  !href || href === "/"
    ? "#home"
    : href.startsWith("/") && !href.startsWith("/api/")
      ? "#" + href.slice(1).replace(/^requests\//, "request/")
      : href;
const go = (route: string) => {
  window.location.hash = route;
};
const categories: Row = {
  hr_question: "Вопрос в HR",
  certificate: "Справка",
  equipment: "Оборудование",
  profile_change: "Изменение данных",
};
const roles: Row = {
  employee: "Сотрудник",
  coordinator: "Координатор релокации",
  hr: "Специалист HR",
  old_manager: "Линейный руководитель",
  new_manager: "Новый руководитель",
  hr_head: "HR-руководитель",
  director: "Директор дивизиона",
  accounting: "Бухгалтерия",
  admin: "Администратор",
};
const statuses: Row = {
  active: "Работает",
  invited: "Приглашён",
  suspended: "Доступ приостановлен",
  open: "Новое",
  in_progress: "В работе",
  resolved: "Решено",
};
const routeSteps = [
  ["draft", "Черновик"],
  ["coordinator_review", "Проверка координатором"],
  ["hr_preparation", "Подготовка HR"],
  ["coordinator_document_review", "Проверка документов"],
  ["management_approvals", "Согласования"],
  ["employee_signing", "Подпись сотрудника"],
  ["coordinator_signatures", "Получение подписей"],
  ["expense_collection", "Сбор расходов"],
  ["advance_manager_review", "Согласование расходов"],
  ["accounting_review", "Проверка бухгалтерией"],
  ["employee_close", "Завершение"],
  ["completed", "Заявка завершена"],
];
const roleQueue: Row = {
  employee: "Мои задачи",
  coordinator: "Координация релокации",
  hr: "Кадровые задачи",
  old_manager: "На согласовании",
  new_manager: "Проверка расходов",
  hr_head: "Задачи дивизиона",
  director: "На согласовании",
  accounting: "Пакеты расходов",
  admin: "Рабочая очередь",
};
function Avatar({ user, small = false }: { user?: Row; small?: boolean }) {
  return (
    <span className={"avatar" + (small ? " small" : "")} aria-hidden="true">
      {initials(user?.name)}
    </span>
  );
}
function Badge({ status, label }: { status?: string; label?: string }) {
  return (
    <span
      className={
        "badge " +
        (/completed|resolved|active/.test(status || "")
          ? "success"
          : /revision|questions|invited|draft|open/.test(status || "")
            ? "warning"
            : /suspended|cancelled/.test(status || "")
              ? "muted"
              : "")
      }
    >
      <i />
      {label || statuses[status || ""] || status}
    </span>
  );
}
function Head({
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
function Empty({
  title = "Здесь пока нет записей",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <FolderOpen size={24} />
      <h3>{title}</h3>
      <p>
        {children ||
          "Новые записи появятся здесь, когда потребуется ваше участие."}
      </p>
    </div>
  );
}
function ErrorView({
  error,
  retry,
}: {
  error: Error | null;
  retry?: () => void;
}) {
  if (!error) return null;
  return (
    <div className="error-box" role="alert">
      <div>
        <strong>
          {(error as APIError).status === 403
            ? "Недостаточно прав"
            : (error as APIError).status === 409
              ? "Данные уже изменились"
              : "Не удалось сохранить изменения"}
        </strong>
        <p>
          {(error as APIError).status === 409
            ? "Обновите данные, проверьте актуальную версию и повторите действие."
            : error.message}
        </p>
      </div>
      {retry && (
        <button className="button" onClick={retry}>
          Обновить данные
        </button>
      )}
    </div>
  );
}
function Skeleton() {
  return (
    <div className="skeleton-content" aria-label="Загрузка данных">
      <div />
      <div />
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} />
      ))}
    </div>
  );
}
function Field({
  label,
  name,
  value,
  type = "text",
  required,
  children,
  full,
  ...props
}: {
  label: string;
  name: string;
  value?: string | number;
  type?: string;
  required?: boolean;
  children?: ReactNode;
  full?: boolean;
  [key: string]: unknown;
}) {
  return (
    <label className={"field" + (full ? " full" : "")}>
      <span>
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {children ? (
        <select name={name} defaultValue={value} required={required} {...props}>
          {children}
        </select>
      ) : type === "textarea" ? (
        <textarea
          name={name}
          defaultValue={value}
          required={required}
          rows={4}
          {...props}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={value}
          required={required}
          {...props}
        />
      )}
    </label>
  );
}
function Table({
  headers,
  children,
  label,
}: {
  headers: string[];
  children: ReactNode;
  label: string;
}) {
  return (
    <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function FormActions({
  busy,
  label = "Сохранить",
  cancel,
}: {
  busy: boolean;
  label?: string;
  cancel?: () => void;
}) {
  return (
    <div className="form-actions">
      <button className="button primary" type="submit" disabled={busy}>
        {busy && <LoaderCircle size={16} className="spin" />}
        {busy ? "Сохраняем…" : label}
      </button>
      {cancel && (
        <button type="button" className="button" onClick={cancel}>
          Отмена
        </button>
      )}
    </div>
  );
}
function Sheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", key);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = old;
    };
  }, [close]);
  return (
    <div className="sheet-backdrop" onClick={close}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const nodes = Array.from(
            e.currentTarget.querySelectorAll(
              "button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled)",
            ),
          ) as unknown as HTMLElement[];
          const first = nodes[0],
            last = nodes[nodes.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Закрыть"
            autoFocus
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}
function readForm(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries());
}
function useResource(path: string) {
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
  }, [path]);
  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);
  return { data, setData, error, setError, loading, reload };
}
export default function People() {
  const [session, setSession] = useState<Row | null>(null);
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [route, setRoute] = useState("home");
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  const [mobile, setMobile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [previewBusy, setPreviewBusy] = useState(false);
  const pendingSearch = useRef<string | null>(null);
  const notify = useCallback((message: string) => setToast(message), []);
  const refresh = useCallback(async () => {
    const data = await api("/state");
    setState({
      ...data,
      user: data.user,
      permissions: { ...(data.permissions || {}), preview: false },
      requests: data.requests || [],
      tasks: data.tasks || [],
      users: data.users || [],
      notifications: data.notifications || [],
      tickets: data.tickets || [],
      onboarding: data.onboarding || [],
    });
  }, []);
  const initialize = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await api("/auth/session");
      setSession(me);
      const activation =
        new URLSearchParams(location.search).has("token") ||
        new URLSearchParams(location.search).has("invite");
      if (me.authenticated && me.user && !activation) await refresh();
      else setState(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [refresh]);
  useEffect(() => {
    const hash = () => {
      setRoute(location.hash.slice(1) || "home");
      setMobile(false);
      setQuery(pendingSearch.current || "");
      pendingSearch.current = null;
    };
    queueMicrotask(() => {
      hash();
      void initialize();
    });
    window.addEventListener("hashchange", hash);
    return () => window.removeEventListener("hashchange", hash);
  }, [initialize]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const expired = () => {
      setState(null);
      void initialize();
    };
    window.addEventListener("people:unauthorized", expired);
    return () => window.removeEventListener("people:unauthorized", expired);
  }, [initialize]);
  const logout = async () => {
    if (previewBusy) return;
    setPreviewBusy(true);
    try {
      const anonymous = await api("/auth/logout", {});
      setState(null);
      setSession(anonymous);
      go("home");
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setPreviewBusy(false);
    }
  };
  const exitPreview = async () => {
    setPreviewBusy(true);
    try {
      await api("/preview", undefined, "DELETE");
      await refresh();
      go("admin");
      notify("Возврат в кабинет администратора");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setPreviewBusy(false);
    }
  };
  if (loading)
    return (
      <div className="boot">
        <Logo />
        <Skeleton />
      </div>
    );
  if (!state?.user)
    return (
      <Login
        session={session}
        request={api}
        onAuthenticated={initialize}
        logo={<Logo />}
        initialError={error}
      />
    );
  const user = state.user;
  const permissions = state.permissions || {};
  const active = route.split("/")[0];
  const unread = state.notifications.filter((n) => !n.read).length;
  const nav = [
    {
      label: "Работа",
      items: [
        ["home", "Мой кабинет", LayoutGrid],
        ["tasks", "Мои задачи", ClipboardList],
        ["relocation", "Релокация", BriefcaseBusiness],
        ["workplace", "Сервисы", HelpCircle],
        ["calendar", "Календарь", CalendarDays],
        ["learning", "Обучение", GraduationCap],
      ],
    },
    {
      label: "Компания",
      items: [
        ["employees", "Сотрудники", UsersRound],
        ["documents", "Документы", FolderOpen],
        ...(permissions.view_reports
          ? [["reports", "Отчёты", SlidersHorizontal]]
          : []),
      ],
    },
    {
      label: "Личное",
      items: [
        ["profile", "Мой профиль", UserRound],
        ["notifications", "Уведомления", Bell],
        ...(permissions.manage_employees ||
        permissions.view_audit ||
        permissions.preview
          ? [["admin", "Управление", Settings2]]
          : []),
      ],
    },
  ];
  const context = { state, refresh, notify, query };
  return (
    <div className="app-shell">
      <aside className={"sidebar" + (mobile ? " open" : "")}>
        <Logo />
        <div className="workspace-name">
          <span className="workspace-symbol">p</span>
          <div>
            <strong>Рабочая среда</strong>
            <small>Корпоративный портал</small>
          </div>
        </div>
        <nav aria-label="Основная навигация">
          {nav.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>
              {group.items.map(([id, label, Icon]) => {
                const I = Icon as typeof LayoutGrid;
                return (
                  <a
                    key={id as string}
                    href={"#" + id}
                    className={"nav-link" + (active === id ? " active" : "")}
                    aria-current={active === id ? "page" : undefined}
                  >
                    <I size={18} />
                    <span>{label as string}</span>
                    {id === "tasks" &&
                      state.tasks.length +
                        (state.workplace_tasks?.length || 0) >
                        0 && (
                        <b>
                          {state.tasks.length +
                            (state.workplace_tasks?.length || 0)}
                        </b>
                      )}
                    {id === "notifications" && unread > 0 && (
                      <i className="nav-dot" />
                    )}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a href="#profile" className="sidebar-person">
            <Avatar user={user} small />
            <div>
              <strong>{user.name}</strong>
              <small>{user.role_label || roles[user.role]}</small>
            </div>
            <ChevronRight size={14} />
          </a>
          <span className="sandbox-label">
            Песочница · синтетические данные
          </span>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Закрыть меню"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button menu-button"
            aria-label="Открыть меню"
            onClick={() => setMobile(!mobile)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumb">
            Рабочая среда <ChevronRight size={14} />
            <strong>
              {(nav
                .flatMap((g) => g.items)
                .find((i) => i[0] === active)?.[1] as string) ||
                (active === "services" ? "Обращения в HR" : "Релокация")}
            </strong>
          </div>
          <form
            className="global-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                ![
                  "employees",
                  "relocation",
                  "home",
                  "tasks",
                  "documents",
                  "services",
                  "workplace",
                  "learning",
                ].includes(active)
              ) {
                pendingSearch.current = query;
                go("employees");
              }
            }}
          >
            <Search size={17} />
            <input
              aria-label="Поиск в текущем разделе"
              placeholder={
                active === "employees" ? "Найти сотрудника" : "Поиск в разделе"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>↵</kbd>
          </form>
          <a
            className="icon-button notification-button"
            href="#notifications"
            aria-label={`Уведомления${unread ? ", непрочитанных: " + unread : ""}`}
          >
            <Bell size={20} />
            {unread > 0 && <i />}
          </a>
          <a href="#profile" className="top-account" aria-label="Мой профиль">
            <Avatar user={user} small />
            <ChevronDown size={14} />
          </a>
          <button
            className="icon-button"
            onClick={logout}
            disabled={previewBusy}
            aria-label="Выйти из учётной записи"
            title="Выйти"
          >
            <LogOut size={18} />
          </button>
        </header>
        <div className="compact-environment">
          Песочница · вымышленные сотрудники
        </div>
        {state.preview_actor && (
          <div className="preview-bar">
            <ShieldCheck size={16} />
            <span>
              Просмотр кабинета: <strong>{user.name}</strong> ·{" "}
              {user.role_label || roles[user.role]}
            </span>
            <button disabled={previewBusy} onClick={exitPreview}>
              Завершить просмотр <X size={14} />
            </button>
          </div>
        )}
        <main className="workspace" id="main-content">
          <ErrorView error={error} retry={initialize} />
          {active === "home" && user.role === "admin" ? (
            <AdminHome {...context} />
          ) : (
            (active === "home" ||
              active === "tasks" ||
              active === "relocation") && <Queue {...context} page={active} />
          )}
          {active === "request" && (
            <RequestPage
              key={route}
              {...context}
              id={decodeURIComponent(route.split("/")[1] || "")}
            />
          )}
          {active === "new" && <NewRequest {...context} />}
          {["workplace", "calendar", "learning"].includes(active) && (
            <EmployeeServices
              key={route}
              mode={active as "workplace" | "calendar" | "learning"}
              route={route}
              api={api}
              refresh={refresh}
              notify={notify}
              query={query}
              users={state.users}
            />
          )}
          {active === "services" && (
            <Services {...context} selectedId={route.split("/")[1]} />
          )}
          {active === "employees" && (
            <Employees {...context} selectedId={route.split("/")[1]} />
          )}
          {active === "documents" && <Documents {...context} />}
          {active === "profile" && <Profile {...context} />}
          {active === "notifications" && <Notifications {...context} />}
          {active === "reports" && <Reports {...context} />}
          {active === "admin" && <Administration {...context} />}
          {![
            "home",
            "tasks",
            "relocation",
            "request",
            "new",
            "services",
            "workplace",
            "calendar",
            "learning",
            "employees",
            "documents",
            "profile",
            "notifications",
            "reports",
            "admin",
          ].includes(active) && (
            <Empty title="Раздел не найден">
              <a href="#home">Вернуться в мой кабинет</a>
            </Empty>
          )}
        </main>
        <footer className="workspace-footer">
          <span>people</span>
          <a href="#workplace">Сервисы сотрудника</a>
        </footer>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CircleCheck size={18} />
          {toast}
          <button aria-label="Закрыть уведомление" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
function Logo() {
  return (
    <a className="logo" href="#home" aria-label="people — главная">
      <svg width="27" height="29" viewBox="0 0 29 29" aria-hidden="true">
        <path
          fill="currentColor"
          d="M4 6h9.5a8.5 8.5 0 0 1 0 17H10v6H4zm6 6v5h3.5a2.5 2.5 0 0 0 0-5z"
        />
        <circle cx="24" cy="5" r="4" fill="#91b593" />
      </svg>
      <span>people</span>
    </a>
  );
}
type Context = {
  state: AppState;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  query: string;
};
function AdminHome({ state, query }: Context) {
  const [filter, setFilter] = useState("active");
  const tickets = state.tickets.filter(
    (t) =>
      (filter === "all" || filter === "active"
        ? filter !== "active" || t.status !== "resolved"
        : t.status === "resolved") &&
      JSON.stringify([t.id, t.subject, t.employee_name, t.description])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <Head
        title="Рабочая среда"
        description="HR-обращения и доступ сотрудников"
      >
        <a className="button primary" href="#employees/new">
          <Plus size={17} />
          Добавить сотрудника
        </a>
      </Head>
      <div className="admin-home-grid">
        <div className="queue-main">
          <div className="tabs" role="tablist" aria-label="HR-обращения">
            <button
              role="tab"
              aria-selected={filter === "active"}
              className={filter === "active" ? "selected" : ""}
              onClick={() => setFilter("active")}
            >
              Открытые обращения
              <span>
                {state.tickets.filter((t) => t.status !== "resolved").length}
              </span>
            </button>
            <button
              role="tab"
              aria-selected={filter === "all"}
              className={filter === "all" ? "selected" : ""}
              onClick={() => setFilter("all")}
            >
              Все<span>{state.tickets.length}</span>
            </button>
            <button
              role="tab"
              aria-selected={filter === "resolved"}
              className={filter === "resolved" ? "selected" : ""}
              onClick={() => setFilter("resolved")}
            >
              Решённые
              <span>
                {state.tickets.filter((t) => t.status === "resolved").length}
              </span>
            </button>
          </div>
          <div className="table-toolbar">
            <span className="queue-caption">Очередь HR-сервиса</span>
            <a className="text-link" href="#services">
              Все обращения <ArrowRight size={14} />
            </a>
          </div>
          {tickets.length ? (
            <Table
              headers={[
                "Обращение",
                "Сотрудник",
                "Категория",
                "Статус",
                "Создано",
                "",
              ]}
              label="Открытые HR-обращения"
            >
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td>
                    <a className="record-link" href={"#services/" + t.id}>
                      <span className="record-id">{t.id}</span>
                      <strong>{t.subject}</strong>
                    </a>
                  </td>
                  <td>{t.employee_name}</td>
                  <td>{categories[t.category]}</td>
                  <td>
                    <Badge status={t.status} label={t.status_label} />
                  </td>
                  <td className="nowrap">{date(t.created_at)}</td>
                  <td>
                    <a
                      className="icon-button"
                      href={"#services/" + t.id}
                      aria-label={"Открыть обращение " + t.id}
                    >
                      <ChevronRight size={18} />
                    </a>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="Открытых обращений нет">
              Новые вопросы сотрудников появятся в этой очереди.
            </Empty>
          )}
          <div className="table-footer">
            <span>Обращения всех подразделений</span>
            <span>Показаны все доступные записи</span>
          </div>
        </div>
        <aside className="admin-home-aside">
          <section>
            <h2>Сотрудники и доступ</h2>
            <a href="#employees" className="admin-shortcut">
              <UsersRound size={18} />
              <div>
                <strong>Каталог сотрудников</strong>
                <small>Профили, приглашения и статусы</small>
              </div>
              <ChevronRight size={15} />
            </a>
            <a href="#admin" className="admin-shortcut">
              <ShieldCheck size={18} />
              <div>
                <strong>Права доступа</strong>
                <small>Роли и возможности кабинета</small>
              </div>
              <ChevronRight size={15} />
            </a>
            <p className="field-help">
              Для другого учебного кабинета выйдите и войдите под отдельной
              учётной записью.
            </p>
          </section>
          <section className="aside-section">
            <div className="aside-title">
              <h2>Последние события</h2>
              <a href="#notifications" aria-label="Все уведомления">
                <ArrowRight size={15} />
              </a>
            </div>
            {state.notifications.slice(0, 3).map((n) => (
              <a className="mini-notice" href={localHref(n.href)} key={n.id}>
                <i className={n.read ? "read" : ""} />
                <div>
                  <p>{n.text}</p>
                  <small>{stamp(n.created_at)}</small>
                </div>
              </a>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
function Queue({
  state,
  page,
  query,
}: Context & {
  page: string;
}) {
  const [tab, setTab] = useState(
    page === "relocation" || !state.tasks.length ? "all" : "mine",
  );
  const [status, setStatus] = useState("");
  useEffect(() => {
    queueMicrotask(() => {
      setTab(page === "relocation" || !state.tasks.length ? "all" : "mine");
      setStatus("");
    });
  }, [page, state.tasks.length]);
  const myIds = new Set(state.tasks.map((t) => t.request_id));
  const matched = state.requests.filter(
    (r) =>
      (tab === "all" || tab === "closed"
        ? tab !== "closed" || /completed|cancelled/.test(r.status)
        : myIds.has(r.id)) &&
      (!status || r.status === status) &&
      JSON.stringify([
        r.id,
        r.employee_name,
        r.title,
        r.to_city,
        r.status_label,
      ])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const title =
    page === "relocation"
      ? "Релокация"
      : page === "tasks"
        ? "Мои задачи"
        : roleQueue[state.user.role] || "Мой кабинет";
  const canCreate = state.user.role === "employee";
  const incomplete = state.onboarding.filter(
    (o) => !o.completed && o.status !== "completed",
  );
  return (
    <>
      <Head
        title={title}
        description={
          page === "relocation"
            ? "Заявки на переезд и продление релокации"
            : "Заявки и согласования, которые требуют вашего участия"
        }
      >
        {canCreate && (
          <a className="button primary" href="#new">
            <Plus size={17} />
            Новая заявка
          </a>
        )}
      </Head>
      {page !== "relocation" && (state.workplace_tasks || []).length > 0 && (
        <section
          className="workplace-task-bridge"
          aria-label="Задачи по сервисам сотрудника"
        >
          <h2>Сервисы сотрудника · требуют действия</h2>
          {(state.workplace_tasks || []).map((task: Row) => (
            <a
              key={task.id}
              href={localHref(task.href || "/workplace/" + task.request_id)}
            >
              <div>
                <strong>{task.title}</strong>
                <small>{task.employee_name || task.status_label}</small>
              </div>
              <ArrowRight size={17} />
            </a>
          ))}
        </section>
      )}
      <div className={page === "home" ? "home-grid" : ""}>
        <div className="queue-main">
          <div className="tabs" role="tablist" aria-label="Очередь заявок">
            {[
              ["mine", "Требуют действия", state.tasks.length],
              ["all", "Все заявки", state.requests.length],
              [
                "closed",
                "Завершённые",
                state.requests.filter((r) =>
                  /completed|cancelled/.test(r.status),
                ).length,
              ],
            ].map(([id, name, count]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? "selected" : ""}
                onClick={() => setTab(String(id))}
              >
                {name}
                <span>{count}</span>
              </button>
            ))}
          </div>
          <div className="table-toolbar">
            <div className="filter-label">
              <SlidersHorizontal size={15} />
              <select
                aria-label="Фильтр по статусу"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Все статусы</option>
                {Array.from(
                  new Map(
                    state.requests.map((r) => [r.status, r.status_label]),
                  ).entries(),
                ).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <span className="result-count">{matched.length} в списке</span>
          </div>
          {matched.length ? (
            <Table
              headers={[
                "Заявка / сотрудник",
                "Тип",
                "Статус",
                "Ответственный",
                "Период",
                "",
              ]}
              label="Реестр заявок на релокацию"
            >
              {matched.map((r) => (
                <tr key={r.id}>
                  <td>
                    <a
                      className="record-link"
                      href={"#request/" + encodeURIComponent(r.id)}
                    >
                      <span className="record-id">{r.id}</span>
                      <strong>{r.employee_name || r.title}</strong>
                      <small>
                        {r.from_city} <span>→</span> {r.to_city}
                      </small>
                    </a>
                  </td>
                  <td>
                    <span className="type-label">
                      {r.kind === "extension" ? "Продление" : "Переезд"}
                    </span>
                  </td>
                  <td>
                    <Badge status={r.status} label={r.status_label} />
                  </td>
                  <td>
                    <span className="cell-secondary">
                      {r.next_actor_label || "Действий не требуется"}
                    </span>
                  </td>
                  <td>
                    <div className="date-range">
                      <span>{date(r.start_date)}</span>
                      <small>до {date(r.end_date)}</small>
                    </div>
                  </td>
                  <td>
                    <a
                      className="icon-button row-open"
                      href={"#request/" + encodeURIComponent(r.id)}
                      aria-label={"Открыть " + r.id}
                    >
                      <ChevronRight size={18} />
                    </a>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title={
                query || status
                  ? "По вашему запросу ничего не найдено"
                  : tab === "mine"
                    ? "Нет задач, требующих действия"
                    : "Заявок пока нет"
              }
            >
              {query || status ? (
                "Попробуйте изменить поисковый запрос или статус."
              ) : canCreate ? (
                <a href="#new">Создайте заявку на переезд</a>
              ) : (
                "Когда заявка перейдёт на ваш этап, она появится в этой очереди."
              )}
            </Empty>
          )}
          <div className="table-footer">
            <span>Показаны все доступные заявки</span>
            <span>Обновлено в этом сеансе</span>
          </div>
        </div>
        {page === "home" && (
          <aside className="home-aside">
            <section className="my-context">
              <div className="context-person">
                <Avatar user={state.user} />
                <div>
                  <h2>{state.user.name}</h2>
                  <p>
                    {state.user.title ||
                      state.user.role_label ||
                      roles[state.user.role]}
                  </p>
                </div>
              </div>
              <dl>
                <div>
                  <dt>Подразделение</dt>
                  <dd>{state.user.department || "Не указано"}</dd>
                </div>
                <div>
                  <dt>Город</dt>
                  <dd>{state.user.city || "Не указан"}</dd>
                </div>
              </dl>
              <a className="text-link" href="#profile">
                Мой профиль <ArrowRight size={14} />
              </a>
            </section>
            {incomplete.length > 0 && (
              <section className="aside-section">
                <h2>
                  Первые шаги <span>{incomplete.length}</span>
                </h2>
                {incomplete.slice(0, 3).map((o) => (
                  <a className="onboarding-link" href="#profile" key={o.id}>
                    <span className="outline-check" />
                    <div>
                      <strong>{o.title}</strong>
                      <small>{o.description}</small>
                    </div>
                    <ChevronRight size={14} />
                  </a>
                ))}
              </section>
            )}
            <section className="aside-section">
              <div className="aside-title">
                <h2>Последние события</h2>
                <a href="#notifications" aria-label="Все уведомления">
                  <ArrowRight size={16} />
                </a>
              </div>
              {state.notifications.length ? (
                state.notifications.slice(0, 4).map((n) => (
                  <a
                    className="mini-notice"
                    href={localHref(n.href)}
                    key={n.id}
                  >
                    <i className={n.read ? "read" : ""} />
                    <div>
                      <p>{n.text}</p>
                      <small>{stamp(n.created_at)}</small>
                    </div>
                  </a>
                ))
              ) : (
                <p className="quiet">Новые события появятся здесь.</p>
              )}
            </section>
          </aside>
        )}
      </div>
    </>
  );
}
function RelocationFields({
  state,
  request = {},
  create = false,
}: {
  state: AppState;
  request?: Row;
  create?: boolean;
}) {
  const f = request.fields || request;
  const [kind, setKind] = useState(f.kind || "relocation");
  return (
    <div className="form-grid">
      {create && (
        <>
          <Field
            label="Тип заявки"
            name="kind"
            value={kind}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              setKind(e.target.value)
            }
          >
            <option value="relocation">Переезд</option>
            <option value="extension">Продление</option>
          </Field>
          <Field
            label="Координатор релокации"
            name="coordinator_id"
            required
            value={
              f.coordinator_id ||
              state.users.find((u) => u.role === "coordinator")?.id
            }
          >
            {state.users
              .filter((u) => u.role === "coordinator")
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </Field>
          {kind === "extension" && (
            <Field label="Исходная заявка" name="parent_id" required full>
              <option value="">Выберите завершённую заявку</option>
              {state.requests
                .filter((r) => r.status === "completed")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.from_city} → {r.to_city}
                  </option>
                ))}
            </Field>
          )}
        </>
      )}
      <Field
        label="Город отправления"
        name="from_city"
        required
        value={f.from_city}
        maxLength={100}
      />
      <Field
        label="Город назначения"
        name="to_city"
        required
        value={f.to_city}
        maxLength={100}
      />
      <Field
        label="Начало периода"
        name="start_date"
        type="date"
        required
        value={f.start_date}
      />
      <Field
        label="Окончание периода"
        name="end_date"
        type="date"
        required
        value={f.end_date}
      />
      <Field
        label="Аренда в месяц, ₽"
        name="rent_monthly"
        type="number"
        required
        value={
          f.rent_monthly_kopecks == null ? "" : f.rent_monthly_kopecks / 100
        }
        min="0"
        step="0.01"
      />
      {create && (
        <Field
          label="Комментарий"
          name="comment"
          type="textarea"
          full
          maxLength={4000}
        />
      )}
    </div>
  );
}
function relocationPayload(form: Row) {
  return {
    ...form,
    rent_monthly_kopecks: Math.round(Number(form.rent_monthly) * 100),
    parent_id: form.parent_id || undefined,
  };
}
function NewRequest({ state, refresh, notify }: Context) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const form = readForm(e);
    setBusy(true);
    setError(null);
    try {
      const r = await api("/requests", relocationPayload(form));
      await refresh();
      go("request/" + r.id);
      notify("Черновик заявки создан");
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <a className="back-link" href="#relocation">
        <ArrowLeft size={15} />
        Все заявки
      </a>
      <Head
        title="Новая заявка на релокацию"
        description="Сначала создайте черновик, затем добавьте документы и направьте координатору."
      />
      {state.user.role !== "employee" ? (
        <Empty title="Создание заявки недоступно">
          Заявку на релокацию создаёт сотрудник в своём кабинете.
        </Empty>
      ) : (
        <section className="form-section">
          <h2>Условия переезда</h2>
          <form onSubmit={submit}>
            <RelocationFields state={state} create />
            <ErrorView error={error} />
            <FormActions
              busy={busy}
              label="Создать черновик"
              cancel={() => go("relocation")}
            />
          </form>
        </section>
      )}
    </>
  );
}
function RequestPage({
  state,
  refresh,
  notify,
  id,
}: Context & {
  id: string;
}) {
  const resource = useResource("/requests/" + encodeURIComponent(id));
  const r = resource.data;
  const [tab, setTab] = useState("details");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [addingDocument, setAddingDocument] = useState(false);
  const [upload, setUpload] = useState<File | null>(null);
  const [documentMode, setDocumentMode] = useState("file");
  const uploadDocument = async (e: FormEvent<HTMLFormElement>) => {
    const form = readForm(e);
    if (documentMode === "text") {
      void mutate("/documents", { ...form, template_kind: r?.kind });
      return;
    }
    if (!upload) {
      setError(new Error("Выберите файл для загрузки."));
      return;
    }
    if (upload.size > 3 * 1024 * 1024) {
      setError(new Error("Файл больше 3 МБ. Выберите файл меньшего размера."));
      return;
    }
    try {
      const bytes = new Uint8Array(await upload.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i++)
        binary += String.fromCharCode(bytes[i]);
      await mutate("/documents", {
        kind: form.kind,
        filename: upload.name,
        content_base64: btoa(binary),
        mime: upload.type || "text/plain",
        template_kind: r?.kind,
      });
    } catch (e) {
      setError(e as Error);
    }
  };
  const mutate = async (suffix: string, body: Row) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api(
        "/requests/" + encodeURIComponent(id) + suffix,
        { ...body, version: r?.version },
      );
      resource.setData(updated);
      await refresh();
      notify("Изменения сохранены");
      setComment("");
      setEditing(false);
      setAddingDocument(false);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  if (resource.loading) return <Skeleton />;
  if (resource.error || !r)
    return <ErrorView error={resource.error} retry={resource.reload} />;
  const f = r.fields || r;
  const kindLabel = (id: string) =>
    state.document_kinds?.find((k: Row) => k.id === id)?.label || id;
  const step = routeSteps.findIndex(
    (s) =>
      s[0] ===
        (
          {
            employee_revision: "coordinator_review",
            coordinator_questions: "hr_preparation",
          } as Row
        )[r.status] || s[0] === r.status,
  );
  return (
    <>
      <a className="back-link" href="#relocation">
        <ArrowLeft size={15} />
        Все заявки
      </a>
      <Head
        title={`${f.from_city} → ${f.to_city}`}
        description={`${r.id} · ${r.employee_name || f.employee_name} · ${r.kind === "extension" ? "Продление релокации" : "Переезд"}`}
      >
        <Badge status={r.status} label={r.status_label} />
        <button className="button" onClick={resource.reload}>
          Обновить
        </button>
      </Head>
      <ErrorView
        error={error}
        retry={async () => {
          setError(null);
          await resource.reload();
        }}
      />
      <div className="request-layout">
        <div className="request-main">
          {r.actions?.length > 0 && (
            <section className="action-section">
              <div className="action-heading">
                <CircleCheck size={18} />
                <h2>Ваше действие</h2>
              </div>
              <label className="field">
                <span>Комментарий к решению</span>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Укажите решение или причину возврата"
                  maxLength={4000}
                />
              </label>
              <div className="action-buttons">
                {r.actions.map((a: Row, i: number) => (
                  <button
                    className={"button" + (i === 0 ? " primary" : "")}
                    key={a.id}
                    disabled={busy}
                    onClick={() => {
                      if (a.requires_comment && !comment.trim()) {
                        setError(
                          new Error("Для этого действия нужен комментарий."),
                        );
                        return;
                      }
                      if (
                        /sign|signature/.test(a.id) &&
                        !window.confirm(
                          "Подтвердите, что документ уже подписан вне портала. Эта отметка не создаёт электронную подпись.",
                        )
                      )
                        return;
                      void mutate("/actions", { action: a.id, comment });
                    }}
                  >
                    {busy && i === 0 ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : null}
                    {a.label}
                  </button>
                ))}
              </div>
            </section>
          )}
          <div
            className="tabs detail-tabs"
            role="tablist"
            aria-label="Разделы заявки"
          >
            {[
              ["details", "Сведения"],
              ["documents", `Документы ${r.documents?.length || 0}`],
              ["agent", "ИИ-проверка"],
              ["history", "История"],
            ].map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? "selected" : ""}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "details" && (
            <>
              <Section
                title="Условия релокации"
                action={
                  r.can_edit_fields && (
                    <button
                      className="text-link"
                      onClick={() => setEditing(!editing)}
                    >
                      {editing ? "Отменить" : "Изменить"}
                    </button>
                  )
                }
              >
                {editing ? (
                  <form
                    className="section-body"
                    onSubmit={(e) => {
                      const data = readForm(e);
                      void mutate("/actions", {
                        action: "update_fields",
                        fields: relocationPayload(data),
                        comment: data.change_comment,
                      });
                    }}
                  >
                    <RelocationFields state={state} request={r} />
                    <Field
                      label="Причина изменения"
                      name="change_comment"
                      type="textarea"
                      required
                      full
                      rows={2}
                      maxLength={4000}
                    />
                    <FormActions busy={busy} />
                  </form>
                ) : (
                  <dl className="details-grid">
                    {[
                      ["Сотрудник", r.employee_name || f.employee_name],
                      [
                        "Тип заявки",
                        f.kind === "extension" ? "Продление" : "Переезд",
                      ],
                      ["Город отправления", f.from_city],
                      ["Город назначения", f.to_city],
                      ["Начало периода", date(f.start_date)],
                      ["Окончание периода", date(f.end_date)],
                      ["Аренда в месяц", money(f.rent_monthly_kopecks)],
                      [
                        "Подразделение",
                        f.division || r.division || state.user.department,
                      ],
                    ].map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{value || "Не указано"}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Section>
              <Section title="Комплектность документов">
                <ul className="checklist">
                  {r.checklist?.map((item: Row) => (
                    <li key={item.kind}>
                      {item.present ? (
                        <CircleCheck size={17} className="green" />
                      ) : (
                        <span className="outline-check" />
                      )}
                      <span>{item.label || kindLabel(item.kind)}</span>
                      <small>{item.present ? "Добавлен" : "Не добавлен"}</small>
                    </li>
                  ))}
                </ul>
                <div className="section-bottom">
                  <button
                    className="text-link"
                    onClick={() => setTab("documents")}
                  >
                    Открыть документы <ArrowRight size={14} />
                  </button>
                </div>
              </Section>
              {r.signature_requirements?.length > 0 && (
                <Section title="Подписи документов">
                  <div className="signature-matrix">
                    <p className="field-help">
                      Фиксируются внешние подписи конкретного документа и
                      версии. Отметка в People не создаёт юридическую
                      электронную подпись.
                    </p>
                    <Table
                      headers={["Документ", "Подписант", "Состояние", ""]}
                      label="Матрица подписей документов"
                    >
                      {r.signature_requirements.map((signature: Row) => (
                        <tr
                          key={
                            signature.document_id + ":" + signature.signer_role
                          }
                        >
                          <td>
                            {kindLabel(signature.document_kind)}
                            <small className="block">
                              Версия {signature.document_version}
                            </small>
                          </td>
                          <td>
                            {roles[signature.signer_role] ||
                              signature.signer_role}
                            <small className="block">
                              {state.users.find(
                                (person: Row) =>
                                  person.id === signature.signer_id,
                              )?.name || signature.signer_id}
                            </small>
                          </td>
                          <td>
                            {signature.present ? (
                              <span className="permission-yes">
                                <Check size={14} />
                                Зафиксирована
                              </span>
                            ) : (
                              <span className="quiet">Ожидается</span>
                            )}
                          </td>
                          <td>
                            {signature.can_register && !signature.present && (
                              <button
                                className="button small-button"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Подтвердите, что документ «${kindLabel(signature.document_kind)}» версии ${signature.document_version} уже подписан вами вне портала. Будет сохранён факт внешней подписи, без создания электронной подписи.`,
                                    )
                                  )
                                    void mutate("/actions", {
                                      action: "register_document_signature",
                                      document_id: signature.document_id,
                                      signer_role: signature.signer_role,
                                      comment,
                                    });
                                }}
                              >
                                Зафиксировать подпись
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                </Section>
              )}
              {(r.original_custody || r.can_register_originals) && (
                <Section title="Оригиналы и передача документов">
                  {r.original_custody && (
                    <>
                      <ul className="checklist">
                        {[
                          [
                            "originals_retained",
                            "Оригиналы сохранены у ответственного",
                          ],
                          [
                            "employee_copy_delivered",
                            "Экземпляр допсоглашения передан сотруднику",
                          ],
                          [
                            "scans_sent_to_accounting",
                            "Подписанные сканы переданы бухгалтерии",
                          ],
                        ].map(([key, title]) => (
                          <li key={key}>
                            {r.original_custody[key] ? (
                              <CircleCheck size={17} className="green" />
                            ) : (
                              <span className="outline-check" />
                            )}
                            <span>{title}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="field-help">
                        Зарегистрировал:{" "}
                        {state.users.find(
                          (person: Row) =>
                            person.id === r.original_custody.registered_by,
                        )?.name || r.original_custody.registered_by}{" "}
                        · {stamp(r.original_custody.timestamp)}
                      </p>
                    </>
                  )}
                  {r.can_register_originals && (
                    <form
                      className="originals-form"
                      key={r.version}
                      onSubmit={(event) => {
                        const values = readForm(event);
                        void mutate("/actions", {
                          action: "register_originals",
                          custody: {
                            originals_retained:
                              values.originals_retained === "on",
                            employee_copy_delivered:
                              values.employee_copy_delivered === "on",
                            scans_sent_to_accounting:
                              values.scans_sent_to_accounting === "on",
                          },
                          comment: values.custody_comment,
                        });
                      }}
                    >
                      <p className="field-help">
                        Отметьте фактически выполненные действия. Сначала
                        приложите актуальные подписанные сканы заявления и
                        допсоглашения.
                      </p>
                      {[
                        [
                          "originals_retained",
                          "Оригиналы заявления и допсоглашения находятся у меня",
                        ],
                        [
                          "employee_copy_delivered",
                          "Экземпляр допсоглашения выдан сотруднику",
                        ],
                        [
                          "scans_sent_to_accounting",
                          "Оба подписанных скана направлены бухгалтерии",
                        ],
                      ].map(([key, title]) => (
                        <label className="checkbox-row" key={key}>
                          <input
                            name={key}
                            type="checkbox"
                            required
                            defaultChecked={r.original_custody?.[key] === true}
                            disabled={busy}
                          />
                          <span>{title}</span>
                        </label>
                      ))}
                      <Field
                        label="Основание или сведения о передаче"
                        name="custody_comment"
                        type="textarea"
                        required
                        rows={2}
                        maxLength={4000}
                      />
                      <FormActions
                        busy={busy}
                        label="Зарегистрировать передачу"
                      />
                    </form>
                  )}
                </Section>
              )}
              {r.approvals?.length > 0 && (
                <Section title="Решения по маршруту">
                  <ul className="checklist">
                    {r.approvals.map((a: Row, i: number) => (
                      <li key={i}>
                        <CircleCheck size={17} className="green" />
                        <span>
                          {a.actor_name || a.name || a.actor_id || a.role}
                        </span>
                        <small>
                          {a.action_label || a.action || "Согласовано"}
                        </small>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </>
          )}
          {tab === "documents" && (
            <Section
              title="Документы и версии"
              action={
                r.editable_document_kinds?.length > 0 && (
                  <button
                    className="button"
                    onClick={() => setAddingDocument(true)}
                  >
                    <Plus size={16} />
                    Добавить документ
                  </button>
                )
              }
            >
              {r.documents?.length ? (
                <div className="document-list">
                  {r.documents.map((d: Row) => (
                    <div className="document-row" key={d.id}>
                      <span className="file-icon">
                        <FileText size={20} />
                      </span>
                      <div>
                        <strong>{d.kind_label || kindLabel(d.kind)}</strong>
                        <small>
                          {d.filename}
                          {d.size_bytes
                            ? ` · ${Math.ceil(d.size_bytes / 1024)} КБ`
                            : ""}{" "}
                          · версия {d.version} · {date(d.created_at)}
                        </small>
                      </div>
                      <a
                        className="icon-button"
                        href={"/api/documents/" + encodeURIComponent(d.id)}
                        download={d.filename}
                        aria-label={"Скачать " + d.filename}
                      >
                        <ArrowDownToLine size={18} />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="Документы ещё не добавлены">
                  Добавьте первую версию документа для передачи заявки на
                  следующий этап.
                </Empty>
              )}
            </Section>
          )}
          {tab === "agent" && (
            <AgentPanel
              request={r}
              user={state.user}
              api={api}
              reload={async () => {
                await Promise.all([resource.reload(), refresh()]);
              }}
              notify={notify}
            />
          )}
          {tab === "history" && (
            <Section title="История заявки">
              {r.history?.length ? (
                <ol className="history-list">
                  {[...r.history].reverse().map((h: Row, i: number) => (
                    <li key={i}>
                      <span className="history-dot" />
                      <div>
                        <div className="history-meta">
                          <strong>
                            {typeof h.actor === "object"
                              ? h.actor.name
                              : h.actor_name || h.actor || "Система"}
                          </strong>
                          <time>
                            {stamp(h.timestamp || h.created_at || h.at)}
                          </time>
                        </div>
                        <p>
                          {h.action_label ||
                            h.action ||
                            (h.type === "comment" ? "Комментарий" : h.type)}
                        </p>
                        {(h.comment || h.text) && (
                          <blockquote>{h.comment || h.text}</blockquote>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty title="История пуста" />
              )}
            </Section>
          )}
        </div>
        <aside className="request-aside">
          <section className="route-section">
            <h2>Маршрут заявки</h2>
            <p className="next-owner">
              Следующий участник
              <strong>{r.next_actor_label || "Процесс завершён"}</strong>
            </p>
            <ol className="route-list">
              {routeSteps.map(([id, title], index) => (
                <li
                  className={
                    index === step ? "current" : index < step ? "done" : ""
                  }
                  key={id}
                  aria-current={index === step ? "step" : undefined}
                >
                  <span>{index < step ? <Check size={12} /> : index + 1}</span>
                  {title}
                </li>
              ))}
            </ol>
          </section>
          <section className="assist-section">
            <div className="aside-title">
              <h2>Проверка документов</h2>
              <ShieldCheck size={17} />
            </div>
            <p>
              Источники, результат агента и отдельное подтверждение замечания.
            </p>
            <button className="button" onClick={() => setTab("agent")}>
              Открыть ИИ-проверку <ArrowRight size={14} />
            </button>
            <small className="field-help">
              Агент не согласует и не подписывает документы.
            </small>
          </section>
          <span className="version-label">Версия заявки {r.version}</span>
        </aside>
      </div>
      {addingDocument && (
        <Sheet title="Добавить документ" close={() => setAddingDocument(false)}>
          <form onSubmit={uploadDocument}>
            <div className="form-grid">
              <Field label="Тип документа" name="kind" required full>
                {r.editable_document_kinds.map((k: string) => (
                  <option key={k} value={k}>
                    {kindLabel(k)}
                  </option>
                ))}
              </Field>
              <Field
                label="Способ добавления"
                name="mode"
                value={documentMode}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setDocumentMode(e.target.value)
                }
                full
              >
                <option value="file">Загрузить файл</option>
                <option value="text">Создать текстовый документ</option>
              </Field>
              {documentMode === "file" ? (
                <label className="field full">
                  <span>Файл</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.txt"
                    required
                    onChange={(e) => setUpload(e.target.files?.[0] || null)}
                  />
                  {upload && (
                    <small className="field-help">
                      {upload.name} · {(upload.size / 1024).toFixed(0)} КБ
                    </small>
                  )}
                </label>
              ) : (
                <>
                  <Field
                    label="Имя файла"
                    name="filename"
                    value="document.txt"
                    required
                    full
                    maxLength={150}
                  />
                  <Field
                    label="Содержимое документа"
                    name="content"
                    type="textarea"
                    required
                    full
                    rows={12}
                    maxLength={30000}
                  />
                </>
              )}
            </div>
            <p className="field-help">
              PDF, изображения и текстовые файлы до 3 МБ. Каждая загрузка
              сохраняется как новая версия документа.
            </p>
            <ErrorView error={error} retry={resource.reload} />
            <FormActions
              busy={busy}
              label="Добавить версию"
              cancel={() => setAddingDocument(false)}
            />
          </form>
        </Sheet>
      )}
    </>
  );
}
function Services({
  state,
  refresh,
  notify,
  query,
  selectedId,
}: Context & {
  selectedId?: string;
}) {
  const resource = useResource("/tickets");
  const [category, setCategory] = useState("hr_question");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    if (selectedId && resource.data?.tickets) {
      const found = resource.data.tickets.find((t: Row) => t.id === selectedId);
      if (found) queueMicrotask(() => setSelected(found));
    }
  }, [selectedId, resource.data]);
  const tickets = (resource.data?.tickets || []).filter(
    (t: Row) =>
      (filter === "all" || t.status === filter) &&
      JSON.stringify([t.id, t.subject, t.employee_name, t.description])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const canManage =
    state.permissions.manage_employees ||
    ["hr", "admin"].includes(state.user.role);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const body = readForm(e);
    setBusy(true);
    setError(null);
    try {
      await api("/tickets", body);
      await Promise.all([resource.reload(), refresh()]);
      setCreating(false);
      notify("Обращение отправлено");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const action = async (action: string, comment: string) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api("/tickets/" + selected.id + "/actions", {
        action,
        version: selected.version,
        comment,
      });
      setSelected(data.ticket);
      await Promise.all([resource.reload(), refresh()]);
      notify("Обращение обновлено");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <a className="back-link" href="#workplace">
        <ArrowLeft size={15} />
        Сервисы сотрудника
      </a>
      <Head
        title="Обращения в HR"
        description={
          canManage
            ? "Обращения сотрудников вашего подразделения"
            : "Кадровые вопросы и поддержка сотрудников"
        }
      >
        <button
          className="button primary"
          onClick={() => {
            setError(null);
            setCreating(true);
          }}
        >
          <Plus size={17} />
          Новое обращение
        </button>
      </Head>
      <div className="service-directory">
        {Object.entries(categories).map(([id, title]) => (
          <button
            key={id}
            onClick={() => {
              setError(null);
              setCategory(id);
              setCreating(true);
            }}
          >
            <span className="service-icon">
              {id === "certificate" ? (
                <FileText size={20} />
              ) : id === "equipment" ? (
                <BriefcaseBusiness size={20} />
              ) : id === "profile_change" ? (
                <UserRound size={20} />
              ) : (
                <HelpCircle size={20} />
              )}
            </span>
            <div>
              <strong>{String(title)}</strong>
              <small>
                {
                  (
                    {
                      hr_question: "Условия работы и кадровые вопросы",
                      certificate: "Запросить справку с места работы",
                      equipment: "Запросить рабочее оборудование",
                      profile_change: "Уточнить кадровые сведения",
                    } as Row
                  )[id]
                }
              </small>
            </div>
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
      <div className="section-head standalone">
        <h2>{canManage ? "Очередь обращений" : "Мои обращения"}</h2>
        <select
          aria-label="Статус обращения"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Все статусы</option>
          <option value="open">Новые</option>
          <option value="in_progress">В работе</option>
          <option value="resolved">Решённые</option>
        </select>
      </div>
      <ErrorView error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Skeleton />
      ) : tickets.length ? (
        <Table
          headers={[
            "Обращение",
            "Категория",
            "Статус",
            "Сотрудник",
            "Создано",
            "",
          ]}
          label="HR-обращения"
        >
          {tickets.map((t: Row) => (
            <tr key={t.id}>
              <td>
                <button
                  className="record-link"
                  onClick={() => {
                    setError(null);
                    setSelected(t);
                  }}
                >
                  <span className="record-id">{t.id}</span>
                  <strong>{t.subject}</strong>
                </button>
              </td>
              <td>{categories[t.category] || t.category}</td>
              <td>
                <Badge status={t.status} label={t.status_label} />
              </td>
              <td>
                {t.employee_name ||
                  t.creator_name ||
                  state.users.find(
                    (u) => u.id === (t.creator_id || t.employee_id),
                  )?.name ||
                  "Сотрудник"}
              </td>
              <td>{date(t.created_at)}</td>
              <td>
                <button
                  className="icon-button"
                  aria-label={"Открыть обращение " + t.id}
                  onClick={() => {
                    setError(null);
                    setSelected(t);
                  }}
                >
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="Обращений пока нет">
          Выберите сервис или создайте новое обращение. Ответ и статус будут
          доступны здесь.
        </Empty>
      )}
      {creating && (
        <Sheet title="Новое обращение" close={() => setCreating(false)}>
          <form onSubmit={submit}>
            <div className="form-grid">
              <Field
                name="category"
                label="Сервис"
                value={category}
                required
                full
              >
                {Object.entries(categories).map(([id, name]) => (
                  <option key={id} value={id}>
                    {String(name)}
                  </option>
                ))}
              </Field>
              <Field
                label="Тема"
                name="subject"
                required
                full
                maxLength={180}
                placeholder="Кратко опишите, что нужно"
              />
              <Field
                label="Описание"
                name="description"
                type="textarea"
                required
                full
                rows={7}
                maxLength={4000}
                placeholder="Добавьте детали, которые помогут решить вопрос"
              />
            </div>
            <ErrorView error={error} />
            <FormActions
              busy={busy}
              label="Отправить обращение"
              cancel={() => setCreating(false)}
            />
          </form>
        </Sheet>
      )}
      {selected && (
        <Sheet title={selected.subject} close={() => setSelected(null)}>
          <div className="ticket-meta">
            <span className="record-id">{selected.id}</span>
            <Badge status={selected.status} label={selected.status_label} />
          </div>
          <dl className="details-grid compact">
            <div>
              <dt>Сервис</dt>
              <dd>{categories[selected.category]}</dd>
            </div>
            <div>
              <dt>Создано</dt>
              <dd>{date(selected.created_at)}</dd>
            </div>
          </dl>
          <div className="ticket-description">{selected.description}</div>
          {selected.resolution_comment && (
            <div className="ticket-reply">
              <strong>Ответ HR</strong>
              <p>{selected.resolution_comment}</p>
            </div>
          )}
          {selected.history?.length > 0 && (
            <div className="ticket-history">
              {selected.history.map((h: Row, i: number) => (
                <div key={i}>
                  <strong>{h.actor_name || h.actor}</strong>
                  <p>{h.comment || h.action}</p>
                  <small>{stamp(h.timestamp || h.created_at)}</small>
                </div>
              ))}
            </div>
          )}
          <ErrorView
            error={error}
            retry={async () => {
              await resource.reload();
              setSelected(null);
            }}
          />
          {canManage && selected.status !== "resolved" && (
            <form
              onSubmit={(e) => {
                const form = readForm(e);
                void action(
                  selected.status === "open" ? "start" : "resolve",
                  String(form.comment || ""),
                );
              }}
            >
              <Field
                label={
                  selected.status === "open"
                    ? "Комментарий сотруднику"
                    : "Решение"
                }
                name="comment"
                type="textarea"
                required={selected.status !== "open"}
                full
              />
              <FormActions
                busy={busy}
                label={
                  selected.status === "open"
                    ? "Взять в работу"
                    : "Решить обращение"
                }
              />
            </form>
          )}
          {selected.status === "resolved" &&
            (selected.creator_id === state.user.id ||
              selected.employee_id === state.user.id ||
              selected.user_id === state.user.id) && (
              <button
                className="button"
                disabled={busy}
                onClick={() => void action("reopen", "")}
              >
                Открыть повторно
              </button>
            )}
        </Sheet>
      )}
    </>
  );
}
function Employees({
  state,
  refresh,
  notify,
  query,
  selectedId,
}: Context & {
  selectedId?: string;
}) {
  const resource = useResource("/employees");
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [department, setDepartment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [invitation, setInvitation] = useState("");
  useEffect(() => {
    if (selectedId === "new")
      queueMicrotask(() => {
        setCreating(true);
        setInvitation("");
        setEditing(null);
      });
  }, [selectedId]);
  const employees: Row[] = resource.data?.employees || [];
  const selected = employees.find((e) => e.id === selectedId);
  const canManage = state.permissions.manage_employees;
  const canEdit = (employee: Row) =>
    canManage &&
    (state.permissions.manage_roles ||
      (employee.department === state.user.department &&
        ["employee", "old_manager", "new_manager"].includes(employee.role)));
  const filtered = employees.filter(
    (e) =>
      (!department || e.department === department) &&
      [e.name, e.email, e.title, e.department, e.city]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const save = async (e: FormEvent<HTMLFormElement>) => {
    const form = readForm(e);
    if (editing && form.status === "invited") delete form.status;
    if (
      form.status === "suspended" &&
      !window.confirm("Приостановить доступ сотрудника к рабочей среде?")
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const data = await api(
        editing ? "/employees/" + editing.id : "/employees",
        { ...form, manager_id: form.manager_id || null },
        editing ? "PATCH" : "POST",
      );
      if (data.invitation_url) setInvitation(data.invitation_url);
      await Promise.all([resource.reload(), refresh()]);
      setEditing(null);
      if (!data.invitation_url) setCreating(false);
      notify(
        editing
          ? "Профиль сотрудника обновлён"
          : "Сотрудник добавлен. Передайте ему ссылку-приглашение.",
      );
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const invite = async (e: Row) => {
    setBusy(true);
    setError(null);
    try {
      const data = await api("/employees/" + e.id + "/invitation", {});
      setInvitation(data.invitation_url);
      setCreating(true);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const roleOptions: Row[] = Array.isArray(resource.data?.roles)
    ? resource.data.roles.map((r: string | Row) =>
        typeof r === "string"
          ? { id: r, label: roles[r] || r }
          : { id: r.id || r.role, label: r.label || r.role_label },
      )
    : Object.entries(resource.data?.roles || roles).map(([id, label]) => ({
        id,
        label,
      }));
  const allowedRoles = state.permissions.manage_roles
    ? roleOptions
    : roleOptions.filter((r) =>
        ["employee", "old_manager", "new_manager"].includes(r.id),
      );
  return (
    <>
      <Head title="Сотрудники" description="Контакты и структура команды">
        {canManage && (
          <button
            className="button primary"
            onClick={() => {
              setInvitation("");
              setEditing(null);
              setError(null);
              setCreating(true);
            }}
          >
            <Plus size={17} />
            Добавить сотрудника
          </button>
        )}
      </Head>
      <div className="table-toolbar directory-toolbar">
        <span className="result-count">{filtered.length} сотрудников</span>
        <select
          aria-label="Подразделение"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        >
          <option value="">Все подразделения</option>
          {Array.from(
            new Set(employees.map((e) => e.department).filter(Boolean)),
          ).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <ErrorView
        error={resource.error || (!creating ? error : null)}
        retry={resource.reload}
      />
      {resource.loading ? (
        <Skeleton />
      ) : filtered.length ? (
        <Table
          headers={[
            "Сотрудник",
            "Должность",
            "Подразделение",
            "Город",
            "Статус",
            "",
          ]}
          label="Каталог сотрудников"
        >
          {filtered.map((e) => (
            <tr key={e.id}>
              <td>
                <a
                  className="person-cell"
                  href={"#employees/" + encodeURIComponent(e.id)}
                >
                  <Avatar user={e} small />
                  <div>
                    <strong>{e.name}</strong>
                    <small>{e.email}</small>
                  </div>
                </a>
              </td>
              <td>{e.title || e.role_label || roles[e.role]}</td>
              <td>{e.department || "—"}</td>
              <td>{e.city || "—"}</td>
              <td>
                <Badge status={e.status || "active"} />
              </td>
              <td>
                <a
                  className="icon-button"
                  href={"#employees/" + encodeURIComponent(e.id)}
                  aria-label={"Профиль " + e.name}
                >
                  <ChevronRight size={18} />
                </a>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="Сотрудники не найдены">
          Измените поисковый запрос или выберите другое подразделение.
        </Empty>
      )}
      {selected && !creating && !editing && (
        <Sheet title="Профиль сотрудника" close={() => go("employees")}>
          <div className="employee-hero">
            <Avatar user={selected} />
            <div>
              <h2>{selected.name}</h2>
              <p>
                {selected.title || selected.role_label || roles[selected.role]}
              </p>
              <Badge status={selected.status || "active"} />
            </div>
          </div>
          <dl className="profile-details">
            {[
              [
                "Электронная почта",
                <a key="mail" href={"mailto:" + selected.email}>
                  {selected.email}
                </a>,
              ],
              ["Подразделение", selected.department],
              ["Город", selected.city],
              [
                "Руководитель",
                employees.find((e) => e.id === selected.manager_id)?.name ||
                  "Не указан",
              ],
              [
                "Дата выхода",
                selected.start_date ? date(selected.start_date) : "Не указана",
              ],
              ["Роль в портале", selected.role_label || roles[selected.role]],
            ].map(([label, value], i) => (
              <div key={i}>
                <dt>{label}</dt>
                <dd>{value || "Не указано"}</dd>
              </div>
            ))}
          </dl>
          {canEdit(selected) && (
            <div className="form-actions">
              <button
                className="button primary"
                onClick={() => {
                  setError(null);
                  setEditing(selected);
                }}
              >
                Изменить профиль
              </button>
              {selected.status === "invited" && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void invite(selected)}
                >
                  Обновить приглашение
                </button>
              )}
            </div>
          )}
          <ErrorView error={error} />
        </Sheet>
      )}
      {(creating || editing) && (
        <Sheet
          title={
            invitation
              ? "Приглашение готово"
              : editing
                ? "Изменить профиль"
                : "Новый сотрудник"
          }
          close={() => {
            setCreating(false);
            setEditing(null);
            setInvitation("");
          }}
        >
          <div>
            {invitation ? (
              <div className="invitation-result">
                <div className="success-mark">
                  <Check size={24} />
                </div>
                <h3>Передайте ссылку сотруднику</h3>
                <p>
                  Приглашение действует 7 дней и привязано к указанной почте.
                  Сотрудник активирует его и создаёт пароль. Письмо
                  автоматически не отправляется.
                </p>
                <label className="field">
                  <span>Ссылка-приглашение</span>
                  <input
                    readOnly
                    value={invitation}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button
                  className="button primary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(invitation);
                      notify("Ссылка скопирована");
                    } catch {
                      notify("Выделите ссылку и скопируйте её вручную.");
                    }
                  }}
                >
                  <Copy size={16} />
                  Скопировать ссылку
                </button>
              </div>
            ) : (
              <form onSubmit={save} key={editing?.id || "new"}>
                <div className="form-grid">
                  <Field
                    label="Имя и фамилия"
                    name="name"
                    value={editing?.name}
                    required
                    full
                    maxLength={150}
                  />
                  {!editing && (
                    <Field
                      label="Рабочая почта"
                      name="email"
                      type="email"
                      required
                      full
                      maxLength={254}
                    />
                  )}
                  <Field
                    label="Должность"
                    name="title"
                    value={editing?.title}
                    required
                    full
                    maxLength={150}
                  />
                  <Field
                    label="Подразделение"
                    name="department"
                    value={
                      editing?.department ||
                      (!state.permissions.manage_roles
                        ? state.user.department
                        : "")
                    }
                    required
                    readOnly={!state.permissions.manage_roles}
                    maxLength={150}
                  />
                  <Field
                    label="Город"
                    name="city"
                    value={editing?.city}
                    required
                    maxLength={100}
                  />
                  <Field
                    label="Роль в портале"
                    name="role"
                    value={editing?.role || "employee"}
                    required
                    disabled={
                      editing?.id === state.user.id ||
                      (!state.permissions.manage_roles &&
                        editing &&
                        !allowedRoles.some((r) => r.id === editing.role))
                    }
                  >
                    {allowedRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </Field>
                  <Field
                    label="Руководитель"
                    name="manager_id"
                    value={editing?.manager_id || ""}
                  >
                    <option value="">Не назначен</option>
                    {employees
                      .filter(
                        (e) =>
                          e.id !== editing?.id &&
                          e.status === "active" &&
                          [
                            "old_manager",
                            "new_manager",
                            "hr_head",
                            "director",
                            "admin",
                          ].includes(e.role),
                      )
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                  </Field>
                  {!editing && (
                    <Field label="Дата выхода" name="start_date" type="date" />
                  )}
                  {editing && (
                    <Field
                      label="Статус доступа"
                      name="status"
                      value={editing.status}
                      disabled={editing.id === state.user.id}
                    >
                      {editing.status !== "invited" && (
                        <option value="active">Работает</option>
                      )}
                      {editing.status === "invited" && (
                        <option value="invited">Приглашён</option>
                      )}
                      <option value="suspended">Доступ приостановлен</option>
                    </Field>
                  )}
                </div>
                <ErrorView error={error} retry={resource.reload} />
                <FormActions
                  busy={busy}
                  label={
                    editing ? "Сохранить изменения" : "Создать приглашение"
                  }
                  cancel={() => {
                    setCreating(false);
                    setEditing(null);
                  }}
                />
              </form>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
function Profile({ state, refresh, notify }: Context) {
  const resource = useResource("/profile");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [editing, setEditing] = useState(false);
  const user = resource.data?.user || state.user;
  const onboarding: Row[] = resource.data?.onboarding || state.onboarding;
  const complete = async (id: string) => {
    setBusy(true);
    try {
      await api("/onboarding/" + id + "/complete", {});
      await Promise.all([resource.reload(), refresh()]);
      notify("Шаг выполнен");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Head
        title="Мой профиль"
        description="Личные данные и первые шаги в компании"
      >
        <a className="button" href="/signout-with-chatgpt?return_to=%2F">
          <LogOut size={16} />
          Выйти
        </a>
      </Head>
      <ErrorView error={resource.error || error} retry={resource.reload} />
      <div className="profile-layout">
        <div>
          <section className="profile-section">
            <div className="employee-hero">
              <Avatar user={user} />
              <div>
                <h2>{user.name}</h2>
                <p>{user.title || user.role_label || roles[user.role]}</p>
                <span className="quiet">{user.department}</span>
              </div>
            </div>
            <dl className="details-grid">
              <div>
                <dt>Рабочая почта</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Роль в портале</dt>
                <dd>{user.role_label || roles[user.role]}</dd>
              </div>
              <div>
                <dt>Город</dt>
                <dd>{user.city || "Не указан"}</dd>
              </div>
              <div>
                <dt>Руководитель</dt>
                <dd>
                  {state.users.find((u) => u.id === user.manager_id)?.name ||
                    "Не назначен"}
                </dd>
              </div>
            </dl>
            <div className="section-bottom">
              <button
                className="text-link"
                onClick={() => setEditing(!editing)}
              >
                Изменить данные
              </button>
            </div>
            {editing && (
              <form
                className="inline-form"
                onSubmit={async (e) => {
                  const form = readForm(e);
                  setBusy(true);
                  setError(null);
                  try {
                    await api("/profile", form, "PATCH");
                    await Promise.all([resource.reload(), refresh()]);
                    setEditing(false);
                    notify("Профиль обновлён");
                  } catch (e) {
                    setError(e as Error);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field
                  label="Город"
                  name="city"
                  value={user.city}
                  required
                  maxLength={100}
                />
                <FormActions busy={busy} cancel={() => setEditing(false)} />
              </form>
            )}
          </section>
          <div className="profile-note">
            <HelpCircle size={18} />
            <p>
              Чтобы изменить должность, подразделение или рабочую почту,{" "}
              <a href="#services">создайте обращение в HR</a>.
            </p>
          </div>
        </div>
        <Section title="Первые шаги">
          {onboarding.length ? (
            <div className="onboarding-list">
              {onboarding.map((o) => {
                const done = o.completed || o.status === "completed";
                return (
                  <div key={o.id} className={done ? "done" : ""}>
                    <span className={"task-check" + (done ? " checked" : "")}>
                      {done && <Check size={15} />}
                    </span>
                    <div>
                      <strong>{o.title}</strong>
                      <p>{o.description}</p>
                      {o.href && !done && (
                        <a className="text-link" href={localHref(o.href)}>
                          Открыть <ArrowRight size={13} />
                        </a>
                      )}
                    </div>
                    {!done && (
                      <button
                        className="button small-button"
                        disabled={busy}
                        onClick={() => void complete(o.id)}
                      >
                        Готово
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty title="Все первые шаги пройдены">
              Персональные задачи будут доступны в вашем кабинете.
            </Empty>
          )}
        </Section>
      </div>
    </>
  );
}
function Notifications({ state, refresh, notify }: Context) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const notifications = state.notifications.filter(
    (n) => !unreadOnly || !n.read,
  );
  const mark = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await api("/notifications/" + id + "/read", {});
      await refresh();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Head
        title="Уведомления"
        description="Обновления заявок, обращений и вашего профиля"
      >
        <button
          className="button"
          disabled={!!busy || !state.notifications.some((n) => !n.read)}
          onClick={async () => {
            setBusy("all");
            try {
              for (const n of state.notifications.filter((n) => !n.read))
                await api("/notifications/" + n.id + "/read", {});
              await refresh();
              notify("Все уведомления прочитаны");
            } catch (e) {
              setError(e as Error);
            } finally {
              setBusy(null);
            }
          }}
        >
          <CheckCheck size={17} />
          Прочитать все
        </button>
      </Head>
      <div className="tabs">
        <button
          className={!unreadOnly ? "selected" : ""}
          onClick={() => setUnreadOnly(false)}
        >
          Все<span>{state.notifications.length}</span>
        </button>
        <button
          className={unreadOnly ? "selected" : ""}
          onClick={() => setUnreadOnly(true)}
        >
          Непрочитанные
          <span>{state.notifications.filter((n) => !n.read).length}</span>
        </button>
      </div>
      <ErrorView error={error} />
      {notifications.length ? (
        <div className="notifications-list">
          {notifications.map((n) => (
            <div key={n.id} className={n.read ? "read" : ""}>
              <span className="notice-icon">
                <Bell size={18} />
              </span>
              <div>
                <a
                  href={localHref(n.href)}
                  onClick={() => {
                    if (!n.read) void mark(n.id);
                  }}
                >
                  {n.text}
                </a>
                <time>{stamp(n.created_at)}</time>
              </div>
              {!n.read && (
                <button
                  className="icon-button"
                  title="Отметить прочитанным"
                  aria-label="Отметить прочитанным"
                  disabled={!!busy}
                  onClick={() => void mark(n.id)}
                >
                  <Check size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty title={unreadOnly ? "Всё прочитано" : "Уведомлений пока нет"}>
          Здесь появятся обновления ваших заявок и обращений.
        </Empty>
      )}
    </>
  );
}
function Documents({ state, query }: Context) {
  const [documents, setDocuments] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [kind, setKind] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const requests = await Promise.all(
        state.requests.map((r) => api("/requests/" + encodeURIComponent(r.id))),
      );
      setDocuments(
        requests.flatMap((r) =>
          (r.documents || []).map((d: Row) => ({
            ...d,
            request_id: r.id,
            employee_name: r.employee_name,
          })),
        ),
      );
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [state.requests]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const filtered = documents.filter(
    (d) =>
      (!kind || d.kind === kind) &&
      JSON.stringify([d.filename, d.kind_label, d.request_id, d.employee_name])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <Head
        title="Документы"
        description="Файлы из доступных вам заявок на релокацию"
      />
      <div className="table-toolbar">
        <select
          aria-label="Тип документа"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">Все типы документов</option>
          {state.document_kinds?.map((k: Row) => (
            <option value={k.id} key={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <span className="result-count">{filtered.length} документов</span>
      </div>
      <ErrorView error={error} retry={load} />
      {loading ? (
        <Skeleton />
      ) : filtered.length ? (
        <Table
          headers={[
            "Документ",
            "Заявка",
            "Сотрудник",
            "Версия",
            "Добавлен",
            "",
          ]}
          label="Доступные документы"
        >
          {filtered.map((d) => (
            <tr key={d.id}>
              <td>
                <div className="document-cell">
                  <FileText size={20} />
                  <div>
                    <strong>
                      {d.kind_label ||
                        state.document_kinds?.find((k: Row) => k.id === d.kind)
                          ?.label ||
                        d.kind}
                    </strong>
                    <small>{d.filename}</small>
                  </div>
                </div>
              </td>
              <td>
                <a href={"#request/" + d.request_id}>{d.request_id}</a>
              </td>
              <td>{d.employee_name}</td>
              <td>{d.version}</td>
              <td>{date(d.created_at)}</td>
              <td>
                <a
                  className="icon-button"
                  href={"/api/documents/" + encodeURIComponent(d.id)}
                  download={d.filename}
                  aria-label={"Скачать " + d.filename}
                >
                  <ArrowDownToLine size={18} />
                </a>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty
          title={kind || query ? "Документы не найдены" : "Документов пока нет"}
        >
          Документы появятся после добавления в заявку. Доступ зависит от вашего
          участия в процессе.
        </Empty>
      )}
    </>
  );
}
function ReportImports({
  onAccepted,
  notify,
}: {
  onAccepted: () => Promise<void>;
  notify: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));
  const [imports, setImports] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const lock = useRef(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setImports((await api("/report-imports")).imports || []);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const stage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lock.current) return;
    if (!file) {
      setError(new Error("Выберите оперативную таблицу в формате CSV."));
      return;
    }
    if (file.size > 256 * 1024) {
      setError(new Error("Размер CSV не должен превышать 256 КиБ."));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await api("/report-imports", {
        filename: file.name,
        as_of: asOf,
        csv: await file.text(),
      });
      if (!data.import?.id)
        throw new Error(
          "Сервер не подтвердил создание промежуточного импорта.",
        );
      setSelected(data.import);
      setDecisions({});
      setImports((previous) => [
        data.import,
        ...previous.filter((item) => item.id !== data.import.id),
      ]);
      notify("CSV проверен и помещён на сверку. Отчёт пока не изменён.");
    } catch (e) {
      setError(e as Error);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const accept = async () => {
    if (lock.current || !selected || selected.errors?.length) return;
    const conflicts = selected.conflicts || [];
    if (conflicts.some((conflict: Row) => !decisions[String(conflict.row)])) {
      setError(new Error("Выберите источник для каждого конфликта."));
      return;
    }
    if (
      !window.confirm(
        "Применить результаты сверки к отчётам? Сами заявки и их документы не изменятся.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await api(
        `/report-imports/${encodeURIComponent(selected.id)}/accept`,
        {
          version: selected.version,
          decisions: conflicts.map((conflict: Row) => ({
            row: conflict.row,
            resolution: decisions[String(conflict.row)],
          })),
        },
      );
      if (data.import?.status !== "accepted")
        throw new Error("Сервер не подтвердил принятие импорта.");
      setSelected(data.import);
      setImports((previous) =>
        previous.map((item) =>
          item.id === data.import.id ? data.import : item,
        ),
      );
      await onAccepted();
      notify("Сверка принята. Отчёты обновлены с указанием источника.");
    } catch (e) {
      setError(e as Error);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const fieldLabel = (key: string) =>
    (
      ({
        start_date: "Начало периода",
        end_date: "Окончание периода",
        rent_monthly_kopecks: "Аренда в месяц",
      }) as Row
    )[key] || key;
  const fieldValue = (key: string, value: string | number) =>
    key === "rent_monthly_kopecks" ? money(Number(value)) : date(String(value));
  return (
    <section
      className="section report-import-section"
      aria-labelledby="report-import-title"
    >
      <div className="section-head">
        <h2 id="report-import-title">Оперативная таблица и сверка</h2>
      </div>
      <p className="report-provenance">
        CSV сначала проходит проверку и ручную сверку расхождений. Принятые
        значения влияют только на отчётность; карточки заявок не
        перезаписываются.
      </p>
      <details className="csv-format">
        <summary>Формат файла</summary>
        <p>
          UTF-8, разделитель — запятая, до 2000 строк и 256 КиБ. Порядок
          столбцов фиксирован; сумма аренды указывается целым числом копеек.
        </p>
        <code>
          request_id,employee_id,division,start_date,end_date,rent_monthly_kopecks
        </code>
        <p>
          Используйте идентификаторы существующих заявок и сотрудников из своей
          области доступа. Включайте только строки, которые нужно сверить.
        </p>
      </details>
      <form className="report-import-form" onSubmit={stage}>
        <label className="field">
          <span>Оперативная таблица CSV</span>
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            required
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
          {file && (
            <small className="field-help">
              {file.name} · {(file.size / 1024).toFixed(1)} КиБ
            </small>
          )}
        </label>
        <Field
          label="Данные по состоянию на"
          name="as_of"
          type="date"
          value={asOf}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setAsOf(event.target.value)
          }
          required
          disabled={busy}
        />
        <button className="button" disabled={busy || !file} type="submit">
          {busy && <LoaderCircle size={15} className="spin" />}
          {busy ? "Проверяем…" : "Загрузить на сверку"}
        </button>
      </form>
      <ErrorView error={error} retry={load} />
      {selected && (
        <div className="report-import-result">
          <div className="report-import-status">
            <div>
              <strong>{selected.filename}</strong>
              <small className="block">
                {selected.id} · версия {selected.version} · на{" "}
                {date(selected.as_of)}
              </small>
            </div>
            <Badge
              status={selected.status === "accepted" ? "active" : "draft"}
              label={
                selected.status === "accepted" ? "Сверка принята" : "На сверке"
              }
            />
          </div>
          <p className="field-help">
            Корректных строк: {selected.rows?.length || 0}. Ошибок:{" "}
            {selected.errors?.length || 0}. Расхождений:{" "}
            {selected.conflicts?.length || 0}.
          </p>
          {selected.errors?.length > 0 && (
            <div className="error-box" role="alert">
              <div>
                <strong>Исправьте файл и загрузите заново</strong>
                <ul>
                  {selected.errors.map((item: Row) => (
                    <li key={item.row}>
                      Строка {item.row}: {item.message}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {selected.conflicts?.map((conflict: Row) => (
            <div className="report-import-conflict" key={conflict.row}>
              <strong>
                Строка {conflict.row} · {conflict.request_id}
              </strong>
              <Table
                headers={["Поле", "В системе", "В оперативной таблице"]}
                label={`Расхождения строки ${conflict.row}`}
              >
                {conflict.fields.map((key: string) => (
                  <tr key={key}>
                    <td>{fieldLabel(key)}</td>
                    <td>{fieldValue(key, conflict.system[key])}</td>
                    <td>{fieldValue(key, conflict.operational[key])}</td>
                  </tr>
                ))}
              </Table>
              {selected.status === "staged" && (
                <fieldset className="csv-resolution" disabled={busy}>
                  <legend>Источник для отчёта по этой строке</legend>
                  <label className="radio-row">
                    <input
                      type="radio"
                      name={"resolution-" + conflict.row}
                      value="system"
                      checked={decisions[String(conflict.row)] === "system"}
                      onChange={() =>
                        setDecisions((previous) => ({
                          ...previous,
                          [String(conflict.row)]: "system",
                        }))
                      }
                    />
                    Оставить данные системы
                  </label>
                  <label className="radio-row">
                    <input
                      type="radio"
                      name={"resolution-" + conflict.row}
                      value="operational"
                      checked={
                        decisions[String(conflict.row)] === "operational"
                      }
                      onChange={() =>
                        setDecisions((previous) => ({
                          ...previous,
                          [String(conflict.row)]: "operational",
                        }))
                      }
                    />
                    Использовать оперативную таблицу
                  </label>
                </fieldset>
              )}
              {selected.status === "accepted" && (
                <p className="field-help">
                  Принято:{" "}
                  {selected.rows?.find((row: Row) => row.row === conflict.row)
                    ?.resolution === "operational"
                    ? "оперативная таблица"
                    : "данные системы"}
                  .
                </p>
              )}
            </div>
          ))}
          {selected.status === "staged" && (
            <div className="form-actions">
              <button
                className="button primary"
                disabled={
                  busy ||
                  selected.errors?.length > 0 ||
                  (selected.conflicts || []).some(
                    (conflict: Row) => !decisions[String(conflict.row)],
                  )
                }
                onClick={() => void accept()}
              >
                {busy ? "Применяем…" : "Принять результаты сверки"}
              </button>
            </div>
          )}
        </div>
      )}
      {loading ? (
        <p className="field-help" role="status">
          Загружаем историю импортов…
        </p>
      ) : (
        imports.length > 0 && (
          <details className="csv-import-history">
            <summary>История ваших импортов · {imports.length}</summary>
            <Table
              headers={["Файл", "Дата данных", "Состояние", ""]}
              label="История оперативных импортов"
            >
              {[...imports]
                .sort((a, b) =>
                  String(b.created_at).localeCompare(String(a.created_at)),
                )
                .map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.filename}
                      <small className="block">{item.id}</small>
                    </td>
                    <td>{date(item.as_of)}</td>
                    <td>
                      {item.status === "accepted" ? "Принят" : "На сверке"}
                    </td>
                    <td>
                      <button
                        className="text-link"
                        disabled={busy}
                        onClick={() => {
                          setSelected(item);
                          setDecisions({});
                          setError(null);
                        }}
                      >
                        Открыть
                      </button>
                    </td>
                  </tr>
                ))}
            </Table>
          </details>
        )
      )}
    </section>
  );
}
function Reports({ state, notify }: Context) {
  const [period, setPeriod] = useState({
    from: new Date().getFullYear() + "-01-01",
    to: new Date().getFullYear() + "-12-31",
  });
  const resource = useResource("/reports?" + new URLSearchParams(period));
  const data = resource.data;
  const csv = () => {
    if (!data) return;
    const values = [
      [
        "Заявка",
        "Сотрудник",
        "Подразделение",
        "Город отправления",
        "Город назначения",
        "Начало",
        "Окончание",
      ],
      ...(data.relocations || []).map((r: Row) => [
        r.id || r.request_id,
        r.employee_name || r.employee,
        r.division,
        r.from_city,
        r.to_city,
        r.start_date,
        r.end_date,
      ]),
    ];
    const text =
      "\ufeff" +
      values
        .map((r) =>
          r
            .map(
              (v: unknown) =>
                '"' +
                String(v ?? "")
                  .replaceAll('"', '""')
                  .replace(/^[=+@-]/, "'$&") +
                '"',
            )
            .join(";"),
        )
        .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `people-relocations-${period.from}-${period.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!state.permissions.view_reports)
    return (
      <Empty title="Отчёты недоступны">
        Обратитесь к администратору, если доступ необходим для вашей работы.
      </Empty>
    );
  return (
    <>
      <Head
        title="Отчёты"
        description="Релокация и планирование расходов на аренду"
      >
        <button
          className="button"
          disabled={!data || resource.loading}
          onClick={csv}
        >
          <ArrowDownToLine size={16} />
          Скачать CSV
        </button>
      </Head>
      <form
        className="report-filters"
        onSubmit={(e) => {
          const form = readForm(e);
          setPeriod({ from: String(form.from), to: String(form.to) });
        }}
      >
        <Field
          label="Период с"
          name="from"
          type="date"
          value={period.from}
          required
        />
        <Field label="по" name="to" type="date" value={period.to} required />
        <button className="button primary" disabled={resource.loading}>
          Сформировать
        </button>
      </form>
      <ErrorView error={resource.error} retry={resource.reload} />
      {resource.loading ? (
        <Skeleton />
      ) : (
        data && (
          <>
            <p className="report-provenance">
              Уникальных сотрудников: {data.people_count ?? "—"}. Заявок:{" "}
              {data.request_count ?? "—"}. Отчёт предназначен для планирования и
              включает черновики; отменённые заявки исключены.
            </p>
            {data.source_warnings?.length > 0 && (
              <div className="error-box" role="alert">
                <div>
                  <strong>Оперативные данные требуют повторной сверки</strong>
                  <p>
                    {data.source_warnings
                      .map(
                        (warning: Row) =>
                          `${warning.request_id} (${warning.import_id})`,
                      )
                      .join(", ")}
                    . Заявки изменились после импорта; для этих строк
                    использованы актуальные данные системы.
                  </p>
                </div>
              </div>
            )}
            {data.overlap_warnings?.length > 0 && (
              <div className="report-overlap-note">
                <strong>Периоды заявок пересекаются</strong>
                <p>
                  {data.overlap_warnings
                    .map((warning: Row) => warning.request_ids.join(" / "))
                    .join("; ")}
                  . Плановая аренда суммируется по заявкам; итог не исключает
                  двойной учёт пересекающихся периодов.
                </p>
              </div>
            )}
            <Section title="Переезды за период">
              {data.relocations?.length ? (
                <Table
                  headers={[
                    "Заявка",
                    "Сотрудник",
                    "Подразделение",
                    "Маршрут",
                    "Период",
                    "Источник",
                  ]}
                  label="Переезды за период"
                >
                  {data.relocations.map((r: Row) => (
                    <tr key={r.id || r.request_id}>
                      <td>
                        <a href={"#request/" + (r.id || r.request_id)}>
                          {r.id || r.request_id}
                        </a>
                      </td>
                      <td>{r.employee_name || r.employee}</td>
                      <td>{r.division}</td>
                      <td>
                        {r.from_city} → {r.to_city}
                      </td>
                      <td>
                        {date(r.start_date)} — {date(r.end_date)}
                      </td>
                      <td>
                        {r.source?.type === "operational_csv"
                          ? "Оперативная таблица"
                          : r.source?.type === "system_reconciled"
                            ? "Система после сверки"
                            : "Система"}
                        {r.source?.import_id && (
                          <small className="block">
                            {r.source.import_id} · строка {r.source.row}
                            <br />
                            На {date(r.source.as_of)}
                          </small>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty title="За этот период заявок нет">
                  Выберите другой период для отчёта.
                </Empty>
              )}
            </Section>
            <div className="report-grid">
              <Section title="По подразделениям">
                <Table
                  headers={["Подразделение", "Сотрудников", "Заявок"]}
                  label="Сотрудники и заявки по подразделениям"
                >
                  {data.by_division?.map((r: Row, i: number) => (
                    <tr key={i}>
                      <td>{r.division}</td>
                      <td>{r.count}</td>
                      <td>{r.request_count}</td>
                    </tr>
                  ))}
                </Table>
              </Section>
              <Section title="Планирование аренды">
                <Table
                  headers={["Сотрудник / заявка", "Сумма за период"]}
                  label="Планирование расходов на аренду"
                >
                  {data.housing?.map((r: Row, i: number) => (
                    <tr key={i}>
                      <td>
                        {r.employee || r.employee_name}
                        <small className="block">{r.request_id}</small>
                      </td>
                      <td>{money(r.amount_kopecks)}</td>
                    </tr>
                  ))}
                </Table>
                <div className="report-total">
                  <strong>Всего за период</strong>
                  <strong>{money(data.total_housing_kopecks)}</strong>
                </div>
                <p className="field-help report-note">
                  Плановая сумма по каждой заявке с учётом доли календарного
                  месяца. Фактические выплаты и понесённые расходы здесь не
                  рассчитываются.
                </p>
              </Section>
            </div>
          </>
        )
      )}
      <ReportImports onAccepted={resource.reload} notify={notify} />
    </>
  );
}
function Administration({ state, refresh, notify }: Context) {
  const [tab, setTab] = useState(
    state.permissions.manage_employees ? "access" : "audit",
  );
  const [events, setEvents] = useState<Row[]>([]);
  const [actors, setActors] = useState<Row[]>(state.users);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const listener = () => {
      if (location.hash === "#admin/preview") setTab("preview");
    };
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "audit" && state.permissions.view_audit)
        setEvents((await api("/audit")).events || []);
      if (tab === "preview" && state.permissions.preview)
        setActors((await api("/employees")).employees || []);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, [tab, state.permissions.view_audit, state.permissions.preview]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const preview = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await api("/preview", { user_id: id });
      await refresh();
      go("home");
      notify("Кабинет участника открыт в режиме просмотра");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(null);
    }
  };
  if (
    !(
      state.permissions.manage_employees ||
      state.permissions.view_audit ||
      state.permissions.preview
    )
  )
    return (
      <Empty title="Управление недоступно">
        Этот раздел предназначен для HR и администратора.
      </Empty>
    );
  return (
    <>
      <Head
        title="Управление"
        description="Сотрудники, права доступа и история изменений"
      />
      <div className="tabs">
        {state.permissions.manage_employees && (
          <button
            className={tab === "access" ? "selected" : ""}
            onClick={() => setTab("access")}
          >
            Доступ и роли
          </button>
        )}
        {state.permissions.view_audit && (
          <button
            className={tab === "audit" ? "selected" : ""}
            onClick={() => setTab("audit")}
          >
            Журнал действий
          </button>
        )}
        {state.permissions.preview && (
          <button
            className={tab === "preview" ? "selected" : ""}
            onClick={() => setTab("preview")}
          >
            Кабинеты песочницы
          </button>
        )}
      </div>
      <ErrorView error={error} retry={load} />
      {tab === "access" && (
        <>
          <div className="access-heading">
            <div>
              <h2>Управление сотрудниками</h2>
              <p>
                Добавляйте сотрудников, выдавайте приглашения и меняйте доступ в
                каталоге.
              </p>
            </div>
            <a className="button primary" href="#employees">
              Открыть сотрудников <ArrowRight size={16} />
            </a>
          </div>
          <Section title="Права текущего кабинета">
            <Table
              headers={["Возможность", "Доступ"]}
              label="Права текущего пользователя"
            >
              {[
                ["Просмотр сотрудников", true],
                [
                  "Создание и изменение сотрудников",
                  state.permissions.manage_employees,
                ],
                ["Назначение всех ролей", state.permissions.manage_roles],
                ["Отчёты по релокации", state.permissions.view_reports],
                ["Журнал действий", state.permissions.view_audit],
                ["Просмотр синтетических кабинетов", state.permissions.preview],
              ].map(([label, allowed], i) => (
                <tr key={i}>
                  <td>{label as string}</td>
                  <td>
                    {allowed ? (
                      <span className="permission-yes">
                        <Check size={15} />
                        Разрешено
                      </span>
                    ) : (
                      <span className="quiet">Не предоставлен</span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
          <p className="field-help access-note">
            Доступ сотрудника определяется его ролью, подразделением и участием
            в заявке. Приглашение привязано к рабочей почте.
          </p>
        </>
      )}
      {tab === "audit" &&
        (loading ? (
          <Skeleton />
        ) : events.length ? (
          <Table
            headers={["Дата и время", "Участник", "Действие", "Объект"]}
            label="Журнал действий"
          >
            {events.map((e, i) => (
              <tr key={e.id || i}>
                <td>{stamp(e.timestamp)}</td>
                <td>{typeof e.actor === "object" ? e.actor.name : e.actor}</td>
                <td>{e.action_label || e.action}</td>
                <td>
                  {typeof e.target === "object"
                    ? e.target.name || e.target.id
                    : e.target}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="Журнал пока пуст">
            Здесь будут записаны изменения сотрудников и выполненные действия.
          </Empty>
        ))}
      {tab === "preview" && (
        <>
          <div className="access-heading">
            <div>
              <h2>Кабинеты участников</h2>
              <p>
                Откройте рабочее пространство вымышленного сотрудника, чтобы
                проверить его задачи и доступные действия.
              </p>
            </div>
          </div>
          {loading ? (
            <Skeleton />
          ) : (
            <Table
              headers={["Сотрудник", "Роль", "Подразделение", ""]}
              label="Синтетические участники песочницы"
            >
              {actors
                .filter((u) => u.is_demo && u.status !== "suspended")
                .map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="person-cell">
                        <Avatar user={u} small />
                        <div>
                          <strong>{u.name}</strong>
                          <small>{u.title || u.email}</small>
                        </div>
                      </div>
                    </td>
                    <td>{u.role_label || roles[u.role]}</td>
                    <td>{u.department || "—"}</td>
                    <td>
                      <button
                        className="button small-button"
                        disabled={!!busy}
                        onClick={() => void preview(u.id)}
                      >
                        {busy === u.id ? "Открываем…" : "Открыть кабинет"}
                        <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
            </Table>
          )}
        </>
      )}
    </>
  );
}
