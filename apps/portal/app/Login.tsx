import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

type Row = Record<string, any>;
type Props = {
  session: Row | null;
  request: (path: string, body?: unknown, method?: string) => Promise<Row>;
  onAuthenticated: () => Promise<void>;
  logo: ReactNode;
  initialError?: Error | null;
};
const demoAccounts = [
  ["Сотрудник", "emp-1@example.test"],
  ["Координатор релокации", "coord-1@example.test"],
  ["Специалист HR", "hr-1@example.test"],
  ["Текущий руководитель", "mgr-old@example.test"],
  ["Новый руководитель", "mgr-new@example.test"],
  ["HR-руководитель", "hr-head@example.test"],
  ["Директор дивизиона", "director@example.test"],
  ["Бухгалтерия", "accounting@example.test"],
  ["Администратор", "admin@example.test"],
];
const demoPassword = "People-Demo-2027!";

export default function Login({
  session,
  request,
  onAuthenticated,
  logo,
  initialError,
}: Props) {
  const query = new URLSearchParams(location.search);
  const initialToken = query.get("invite") || query.get("token") || "";
  const [activation, setActivation] = useState(Boolean(initialToken));
  const [token, setToken] = useState(initialToken);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [filled, setFilled] = useState("");
  const [copied, setCopied] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (activation && password !== repeat) {
      setError(new Error("Пароли не совпадают. Проверьте повторный ввод."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await request(
        activation ? "/auth/activate" : "/auth/login",
        activation
          ? { token: token.trim(), email: email.trim(), password }
          : { email: email.trim(), password },
      );
      if (activation)
        history.replaceState(null, "", location.pathname + location.hash);
      await onAuthenticated();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const demo = session?.environment === "synthetic-local";
  return (
    <div className="standalone-login">
      <header className="standalone-login-top">
        {logo}
        <span className="demo-environment">
          <ShieldCheck size={14} />
          Учебная среда
        </span>
      </header>
      <main className="standalone-login-layout">
        <section
          className="standalone-login-form"
          aria-labelledby="login-title"
        >
          <div className="login-lock">
            <LockKeyhole size={23} />
          </div>
          <h1 id="login-title">
            {activation ? "Активировать приглашение" : "Войти в People"}
          </h1>
          <p>
            {activation
              ? "Укажите почту из приглашения и создайте пароль для своего кабинета."
              : "Личный кабинет, задачи и документы по релокации."}
          </p>
          {session?.initialized === false && (
            <div className="error-box" role="alert">
              <div>
                <strong>Среда ещё не подготовлена</strong>
                <p>
                  Администратор должен создать начальные учётные записи перед
                  входом.
                </p>
              </div>
            </div>
          )}
          <form onSubmit={submit}>
            {activation && (
              <label className="field">
                <span>Код приглашения</span>
                <input
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                  autoComplete="off"
                  disabled={busy}
                  maxLength={1024}
                />
              </label>
            )}
            <label className="field">
              <span>Электронная почта</span>
              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
                disabled={busy}
                maxLength={254}
                placeholder="name@company.ru"
              />
            </label>
            <label className="field">
              <span>{activation ? "Новый пароль" : "Пароль"}</span>
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={activation ? "new-password" : "current-password"}
                required
                minLength={activation ? 12 : 1}
                maxLength={256}
                disabled={busy}
              />
            </label>
            {activation && (
              <label className="field">
                <span>Повторите пароль</span>
                <input
                  type={showPassword ? "text" : "password"}
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={256}
                  disabled={busy}
                />
              </label>
            )}
            <label className="checkbox-row login-show">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              Показать пароль
            </label>
            {(error || initialError) && (
              <div className="error-box" role="alert">
                <div>
                  <strong>
                    {activation
                      ? "Не удалось активировать приглашение"
                      : "Не удалось войти"}
                  </strong>
                  <p>{(error || initialError)?.message}</p>
                  {initialError && (
                    <button
                      className="text-link"
                      type="button"
                      onClick={() => void onAuthenticated()}
                    >
                      Повторить подключение
                    </button>
                  )}
                </div>
              </div>
            )}
            <button
              type="submit"
              className="button primary standalone-login-submit"
              disabled={busy || session?.initialized === false}
            >
              {busy ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <ArrowRight size={17} />
              )}
              {busy
                ? "Проверяем…"
                : activation
                  ? "Активировать и войти"
                  : "Войти"}
            </button>
          </form>
          <button
            className="text-link login-mode-switch"
            type="button"
            disabled={busy}
            onClick={() => {
              setActivation(!activation);
              setError(null);
              setPassword("");
              setRepeat("");
            }}
          >
            {activation ? "Вернуться ко входу" : "У меня есть приглашение"}
          </button>
          <p className="standalone-login-note">
            <KeyRound size={15} />
            {activation
              ? "Приглашение одноразовое и привязано к почте. В учебной среде ссылку передают вручную."
              : "Доступ выдаёт HR или администратор. Пароль проверяется сервером, права определяются вашей учётной записью."}
          </p>
        </section>
        {demo && (
          <aside className="demo-access" aria-labelledby="demo-access-title">
            <div className="demo-access-head">
              <h2 id="demo-access-title">Кабинеты для знакомства</h2>
              <p>
                Девять ролей на вымышленных данных. Выберите учётную запись,
                затем нажмите «Войти».
              </p>
            </div>
            <div className="demo-password">
              <span>Общий учебный пароль</span>
              <div>
                <code>{demoPassword}</code>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Скопировать учебный пароль"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(demoPassword);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    } catch {
                      setError(
                        new Error(
                          "Не удалось скопировать. Выделите учебный пароль вручную.",
                        ),
                      );
                    }
                  }}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
            </div>
            <ul className="demo-account-list">
              {demoAccounts.map(([role, account]) => (
                <li key={account}>
                  <button
                    disabled={busy}
                    className={filled === account ? "chosen" : ""}
                    type="button"
                    onClick={() => {
                      setEmail(account);
                      setPassword(demoPassword);
                      setActivation(false);
                      setError(null);
                      setFilled(account);
                    }}
                    aria-label={`Заполнить данные входа — ${role}`}
                  >
                    <span>
                      <strong>{role}</strong>
                      <small>{account}</small>
                    </span>
                    {filled === account ? (
                      <Check size={16} />
                    ) : (
                      <ArrowRight size={16} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <p className="demo-access-note">
              Эти общедоступные данные подходят только для локального демо. Они
              не дают доступа к рабочим кадровым системам.
            </p>
          </aside>
        )}
      </main>
      <footer className="standalone-login-footer">
        People · Сопровождение релокации
        <span>Синтетические сотрудники и документы</span>
      </footer>
    </div>
  );
}
