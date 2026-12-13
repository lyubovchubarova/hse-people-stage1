import { useState, useEffect, useRef, useCallback } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  History,
  Info,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";

type Row = Record<string, any>;
type API = (path: string, body?: unknown, method?: string) => Promise<Row>;
type Props = {
  request: Row;
  user: Row;
  api: API;
  reload: () => Promise<void>;
  notify: (message: string) => void;
};
const labels: Row = {
  queued: "В очереди",
  running: "Выполняется",
  proposed: "Предложено",
  confirmed: "Замечание опубликовано",
  rejected: "Отклонено",
  cancelled: "Отменено",
  failed: "Ошибка",
};
const timestamp = (value?: string) =>
  value
    ? new Date(value).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const modeName = (mode?: string) =>
  mode === "agent" ? "Проверка агентом" : "Проверка по правилам";
const elapsed = (ms: number) =>
  ms < 1000
    ? `${ms} мс`
    : `${(ms / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} с`;
const reasonName = (value?: string) =>
  (
    ({
      provider_unavailable: "Модель не подключена в этой среде.",
      model_timeout: "Модель не ответила за допустимое время.",
      run_timeout: "Истекло время выполнения проверки.",
      model_process_failed: "Процесс модели завершился с ошибкой.",
      source_forgery: "Ответ содержит неподтверждённые источники.",
      claim_source_forgery:
        "Утверждение ссылается на неподтверждённый источник.",
      tool_denied: "Модель запросила недоступный инструмент.",
      unsupported_claim: "Ответ не прошёл проверку оснований.",
      invalid_model_or_tool_response:
        "Ответ модели или инструмента не прошёл проверку.",
    }) as Row
  )[value || ""] ||
  value ||
  "Содержательная проверка моделью не выполнена.";

export default function AgentPanel({
  request,
  user,
  api,
  reload,
  notify,
}: Props) {
  const [jobs, setJobs] = useState<Row[]>([]);
  const [job, setJob] = useState<Row | null>(null);
  const [capabilities, setCapabilities] = useState<Row>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [draft, setDraft] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [confirmText, setConfirmText] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [source, setSource] = useState<Row | null>(null);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [invalidatedIds, setInvalidatedIds] = useState<string[]>([]);
  const [pollKey, setPollKey] = useState(0);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const rejectRef = useRef<HTMLDialogElement>(null);
  const sourceRef = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const running = Boolean(job && ["queued", "running"].includes(job.status));
  const review = job?.review;
  const stale = Boolean(
    review &&
    review.status === "proposed" &&
    (review.request_version !== request.version ||
      invalidatedIds.includes(job?.id)),
  );
  const canStart = capabilities.can_start === true;
  const canConfirm = capabilities.can_confirm === true;
  const updateJob = useCallback((value: Row) => {
    setJob(value);
    setJobs((previous) => [
      value,
      ...previous.filter((item) => item.id !== value.id),
    ]);
  }, []);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const data = await api(
        `/requests/${encodeURIComponent(request.id)}/agent-reviews`,
      );
      if (current !== generation.current) return;
      const ordered = [...(data.jobs || [])].sort((a, b) =>
        String(b.created_at).localeCompare(String(a.created_at)),
      );
      setJobs(ordered);
      setJob(ordered[0] || null);
      setDraft(ordered[0]?.review?.draft_comment || "");
      setCapabilities(data.capabilities || data.permissions || data);
      setPollKey((previous) => previous + 1);
    } catch (e) {
      if (current === generation.current) setError(e as Error);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, request.id]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  useEffect(() => {
    if (!running || !job) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const data = await api(`/agent-reviews/${encodeURIComponent(job.id)}`);
        if (!active) return;
        updateJob(data.job);
        setError(null);
        if (data.job.review) setDraft(data.job.review.draft_comment || "");
        if (["queued", "running"].includes(data.job.status))
          timer = setTimeout(poll, 1200);
      } catch (e) {
        if (active) setError(e as Error);
      }
    };
    timer = setTimeout(poll, 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, job?.id, running, pollKey, updateJob]);
  useEffect(() => {
    if (!running || !job) return;
    const tick = () =>
      setSeconds(
        Math.max(
          0,
          Math.floor((Date.now() - new Date(job.created_at).getTime()) / 1000),
        ),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [running, job?.id, job?.created_at]);
  useEffect(() => {
    if (confirmText !== null) confirmRef.current?.showModal();
    else confirmRef.current?.close();
  }, [confirmText]);
  useEffect(() => {
    if (rejecting) rejectRef.current?.showModal();
    else rejectRef.current?.close();
  }, [rejecting]);
  useEffect(() => {
    if (source) sourceRef.current?.showModal();
    else sourceRef.current?.close();
  }, [source]);

  const start = async (mode: string) => {
    if (inFlight.current || running || !canStart) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await api(
        `/requests/${encodeURIComponent(request.id)}/agent-reviews`,
        { expected_version: request.version, mode },
      );
      updateJob(data.job);
      setDraft(data.job.review?.draft_comment || "");
    } catch (e) {
      setError(e as Error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const mutation = async (action: "confirm" | "reject" | "cancel") => {
    if (inFlight.current || !job) return;
    if (action === "confirm" && (!confirmText?.trim() || stale || !canConfirm))
      return;
    if (action === "reject" && !reason.trim()) {
      setError(new Error("Укажите причину отклонения предложения."));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await api(
        `/agent-reviews/${encodeURIComponent(job.id)}/${action}`,
        action === "confirm"
          ? { expected_version: review.request_version, comment: confirmText }
          : action === "reject"
            ? { reason: reason.trim() }
            : {},
      );
      const expected =
        action === "confirm"
          ? "confirmed"
          : action === "reject"
            ? "rejected"
            : "cancelled";
      if (data.job?.status !== expected)
        throw new Error(
          "Сервер не подтвердил действие. Обновите результат проверки.",
        );
      if (action === "confirm" && !data.comment)
        throw new Error(
          "Сервер не подтвердил сохранение комментария. Обновите историю заявки.",
        );
      updateJob(data.job);
      setConfirmText(null);
      setRejecting(false);
      notify(
        action === "confirm"
          ? "Замечание опубликовано. Статус заявки не изменён."
          : action === "reject"
            ? "Предложение отклонено без публикации комментария."
            : "Проверка отменена сервером.",
      );
      if (action === "confirm") await reload();
    } catch (e) {
      setError(e as Error);
      if ((e as Row).status === 409)
        setInvalidatedIds((previous) => [...new Set([...previous, job.id])]);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const docForSource = (id: string) =>
    (request.documents || []).find(
      (doc: Row) => id === doc.id || id.startsWith(`document:${doc.id}:`),
    );
  const sourceLabel = (id: string) =>
    docForSource(id)?.kind_label ||
    docForSource(id)?.filename ||
    (id.startsWith("request:")
      ? "Карточка заявки"
      : id.startsWith("manifest:")
        ? "Комплект документов"
        : id.startsWith("policy:")
          ? "Правила проверки"
          : id);
  const openSource = async (id: string) => {
    setSourceBusy(true);
    try {
      const doc = docForSource(id);
      if (doc)
        setSource({
          id,
          title: doc.kind_label || doc.filename,
          text:
            doc.content ||
            "Текстовое извлечение из этого файла недоступно. Доступны метаданные и исходный файл.",
          document: doc,
        });
      else if (id.startsWith("policy:")) {
        const data = await api("/policy");
        setSource({
          id,
          title: "Текущие правила проверки",
          text: `Ниже — текущая политика из API. Источник, указанный проверкой: ${id}.\n\n${data.policy?.text || data.text || JSON.stringify(data.policy || data, null, 2)}`,
        });
      } else if (id.startsWith("manifest:"))
        setSource({
          id,
          title: "Текущий комплект документов",
          text:
            `Показан комплект текущей версии заявки ${request.version}. Проверка относится к версии ${review?.request_version ?? "—"}.\n\n` +
            ((request.documents || [])
              .map(
                (doc: Row) =>
                  `${doc.kind_label || doc.kind} · ${doc.filename} · версия ${doc.version}`,
              )
              .join("\n") || "Документов нет."),
        });
      else if (id.startsWith("request:") || id === request.id)
        setSource({
          id,
          title: "Текущая карточка заявки",
          text: `Ниже показана текущая версия карточки. Проверка относится к версии ${review?.request_version ?? "—"}; исторический снимок не подменяется текущими данными.\n\n${request.id}\n${request.employee_name || ""}\n${request.from_city || request.fields?.from_city} → ${request.to_city || request.fields?.to_city}\n${request.start_date || request.fields?.start_date} — ${request.end_date || request.fields?.end_date}\nВерсия ${request.version}\n${request.status_label || request.status}`,
        });
      else
        setSource({
          id,
          title: "Источник проверки",
          text: `Сервер указал источник ${id}. Его содержимое не включено в доступный ответ API. Идентификатор сохранён в результате проверки; UI не восстанавливает текст по предположению.`,
        });
    } catch (e) {
      setError(e as Error);
    } finally {
      setSourceBusy(false);
    }
  };
  const links = (ids?: string[]) =>
    ids?.length ? (
      <div className="agent-source-links">
        {[...new Set(ids)].map((id) => (
          <button
            key={id}
            type="button"
            title={id}
            disabled={sourceBusy}
            onClick={() => void openSource(id)}
          >
            <FileText size={12} />
            {sourceLabel(id)}
            <ChevronRight size={12} />
          </button>
        ))}
      </div>
    ) : null;
  const alert = error && (
    <div className="error-box" role="alert">
      <div>
        <strong>
          {(error as Row).status === 409
            ? "Предложение уже неактуально"
            : (error as Row).status === 403
              ? "Действие недоступно"
              : "Проверка требует внимания"}
        </strong>
        <p>
          {(error as Row).status === 409
            ? "Изменилась заявка, документы или срок предложения. Обновите карточку и выполните новую проверку."
            : error.message}
        </p>
        <button
          className="text-link"
          disabled={busy}
          onClick={() => void load()}
        >
          Обновить проверки
        </button>
      </div>
    </div>
  );

  return (
    <section className="agent-panel" aria-labelledby="agent-panel-title">
      <div className="agent-panel-heading">
        <div>
          <h2 id="agent-panel-title">
            <ShieldCheck size={19} />
            Проверка документов
          </h2>
          <p>
            Агент читает доступные источники и предлагает замечание.
            Согласования и подписи выполняют участники процесса.
          </p>
        </div>
        <span className="badge muted">Рекомендация</span>
      </div>
      {loading ? (
        <div className="agent-loading" role="status">
          <LoaderCircle className="spin" size={18} />
          Загружаем проверки и права доступа…
        </div>
      ) : (
        <>
          {canStart ? (
            <div className="agent-start-actions">
              <button
                className="button primary"
                disabled={busy || running}
                onClick={() => void start("agent")}
              >
                <ShieldCheck size={16} />
                {review ? "Новая проверка агентом" : "Проверить агентом"}
              </button>
              <button
                className="button"
                disabled={busy || running}
                onClick={() => void start("rules")}
              >
                Проверить по правилам
              </button>
              <button
                className="icon-button"
                disabled={busy || running}
                onClick={() => void load()}
                aria-label="Обновить проверки"
              >
                <RefreshCw size={17} />
              </button>
            </div>
          ) : (
            <p className="agent-scope-note">
              <Info size={15} />
              Запуск доступен назначенному координатору или HR. Результаты
              проверок привязаны к учётной записи автора.
            </p>
          )}
          {capabilities.provider && (
            <p className="agent-provider-state">
              <ShieldCheck size={14} />
              {capabilities.provider.configured
                ? "Провайдер модели настроен"
                : "Модель не настроена — доступна проверка по правилам"}
            </p>
          )}
          <p className="agent-provider-note">
            При недоступности модели сервер явно переключается на проверку по
            правилам. Файлы PDF и изображения не получают выдуманного OCR.
          </p>
          {alert}
          {running && (
            <div className="agent-progress" role="status" aria-live="polite">
              <div>
                <LoaderCircle size={20} className="spin" />
                <strong>
                  {job?.status === "queued"
                    ? "Проверка ожидает свободного исполнителя"
                    : "Агент проверяет документы"}
                </strong>
              </div>
              <p>
                Обычно модель отвечает за 20–90 секунд. Запрос выполняется на
                сервере; страницу можно обновить.
              </p>
              <div className="agent-progress-footer">
                <span>
                  <Clock3 size={14} />
                  Прошло {seconds} с
                </span>
                <button
                  className="button small-button"
                  disabled={busy}
                  onClick={() => void mutation("cancel")}
                >
                  Отменить проверку
                </button>
              </div>
            </div>
          )}
          {job?.status === "failed" && (
            <div className="error-box" role="alert">
              <div>
                <strong>Проверка не завершена</strong>
                <p>
                  {job.error ||
                    "Сервер не смог завершить выполнение. Запустите новую проверку."}
                </p>
              </div>
            </div>
          )}
          {job?.status === "cancelled" && (
            <p className="agent-scope-note">
              <Info size={15} />
              Проверка отменена. Новый запуск выполняется отдельной кнопкой.
            </p>
          )}
          {review && !running && (
            <div className="agent-result">
              <div className="agent-result-meta">
                <span>{modeName(review.mode)}</span>
                <time>{timestamp(review.created_at)}</time>
                <span
                  className={
                    "badge " +
                    (job?.status === "confirmed" ? "success" : "muted")
                  }
                >
                  {labels[job?.status || review.status] || job?.status}
                </span>
              </div>
              {review.mode === "rules_fallback" && (
                <div className="agent-warning">
                  <AlertCircle size={17} />
                  <div>
                    <strong>Выполнена проверка по правилам</strong>
                    <p>{reasonName(review.fallback_reason)}</p>
                    <small>Причина сервера: {review.fallback_reason}</small>
                  </div>
                </div>
              )}
              <p className="agent-summary">{review.summary}</p>
              {review.missing?.length > 0 && (
                <p className="agent-missing">
                  <strong>Не хватает документов:</strong>{" "}
                  {review.missing
                    .map(
                      (kind: string) =>
                        request.checklist?.find(
                          (item: Row) => item.kind === kind,
                        )?.label || kind,
                    )
                    .join(", ")}
                </p>
              )}
              <div className="agent-result-columns">
                <div>
                  {review.issues?.length > 0 ? (
                    <ul className="agent-issues">
                      {review.issues.map((issue: Row, index: number) => (
                        <li key={index}>
                          <p>{issue.text}</p>
                          {links(issue.source_ids)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="field-help">
                      Отдельных расхождений в ответе нет. Это не заменяет
                      проверку человеком.
                    </p>
                  )}
                  {stale && (
                    <div className="agent-warning">
                      <AlertCircle size={17} />
                      <p>
                        Основание проверки устарело. Версия результата —{" "}
                        {review.request_version}, текущая версия заявки —{" "}
                        {request.version}. Для публикации нужна новая проверка.
                      </p>
                    </div>
                  )}
                  {job?.status === "proposed" && canConfirm ? (
                    <>
                      <label className="field">
                        <span>
                          Черновик замечания<small>Можно отредактировать</small>
                        </span>
                        <textarea
                          rows={7}
                          maxLength={4000}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          disabled={busy}
                          aria-describedby="agent-comment-help"
                        />
                      </label>
                      <p className="field-help" id="agent-comment-help">
                        Проверьте текст и источники. Публикуется только
                        комментарий, без утверждения заявки.
                      </p>
                      <div className="agent-proposal-actions">
                        <button
                          className="button primary"
                          disabled={busy || stale || !draft.trim()}
                          onClick={() => {
                            setError(null);
                            setConfirmText(draft.trim());
                          }}
                        >
                          <MessageSquare size={16} />
                          Опубликовать замечание
                        </button>
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() => {
                            setReason("");
                            setError(null);
                            setRejecting(true);
                          }}
                        >
                          Отклонить предложение
                        </button>
                      </div>
                    </>
                  ) : job?.status === "confirmed" ? (
                    <div className="agent-published">
                      <h3>
                        <CheckCircle2 size={17} />
                        Опубликованное замечание
                      </h3>
                      <p>
                        {review.published_comment ||
                          "Опубликованный текст доступен в истории заявки."}
                      </p>
                    </div>
                  ) : (
                    <div className="agent-published">
                      <h3>
                        {job?.status === "rejected"
                          ? "Предложение отклонено"
                          : "Текст предложения"}
                      </h3>
                      <p>{review.draft_comment}</p>
                      {job?.status === "proposed" && (
                        <small>
                          Публикация доступна назначенному координатору — автору
                          этой проверки.
                        </small>
                      )}
                    </div>
                  )}
                </div>
                <aside className="agent-tools">
                  <h3>Реальные вызовы инструментов</h3>
                  <p>Сервер, результат, длительность и источники.</p>
                  {job?.tool_calls?.length ? (
                    job.tool_calls.map((call: Row, index: number) => (
                      <div className="agent-tool" key={index}>
                        <strong>{call.name}</strong>
                        <div>
                          <span>{call.server}</span>
                          <span
                            className={
                              /error|fail|denied/.test(call.status)
                                ? "agent-tool-error"
                                : ""
                            }
                          >
                            {call.status}
                          </span>
                          <span>{elapsed(call.duration_ms)}</span>
                        </div>
                        {links(call.source_ids)}
                      </div>
                    ))
                  ) : (
                    <p className="field-help">
                      Сервер не вернул инструментальных вызовов для этой
                      проверки.
                    </p>
                  )}
                  <div className="agent-run-id">
                    Проверка {job?.id}
                    <br />
                    Версия заявки {review.request_version}
                    <br />
                    Действует до {timestamp(job?.expires_at)}
                  </div>
                  {links(review.source_ids)}
                </aside>
              </div>
            </div>
          )}
          {!job && !error && (
            <div className="agent-empty">
              <FileText size={25} />
              <h3>Проверок пока нет</h3>
              <p>
                Результат, черновик замечания и фактические вызовы появятся
                здесь после запуска.
              </p>
            </div>
          )}
          {jobs.length > 0 && (
            <details className="agent-jobs">
              <summary>
                <History size={16} />
                История проверок<span>{jobs.length}</span>
              </summary>
              <ul>
                {jobs.map((item) => (
                  <li key={item.id}>
                    <button
                      disabled={busy || running}
                      onClick={() => {
                        setJob(item);
                        setDraft(item.review?.draft_comment || "");
                        setError(null);
                      }}
                      className={job?.id === item.id ? "selected" : ""}
                    >
                      <span>
                        <strong>
                          {modeName(item.review?.mode || item.mode)}
                        </strong>
                        <small>
                          {timestamp(item.created_at)} · версия{" "}
                          {item.request_version}
                        </small>
                      </span>
                      <span>
                        {labels[item.status] || item.status}
                        <ArrowRight size={14} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <dialog
        ref={confirmRef}
        className="agent-dialog"
        aria-labelledby="agent-confirm-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setConfirmText(null);
        }}
      >
        <div className="agent-dialog-head">
          <h2 id="agent-confirm-title">Опубликовать замечание?</h2>
          <button
            className="icon-button"
            disabled={busy}
            aria-label="Закрыть подтверждение"
            onClick={() => setConfirmText(null)}
          >
            <X size={19} />
          </button>
        </div>
        <p>
          Комментарий будет опубликован от вашего имени. Это действие не
          утверждает заявку, не подписывает документы и не переводит её на
          следующий этап.
        </p>
        <dl className="agent-confirm-facts">
          <div>
            <dt>Заявка</dt>
            <dd>
              {request.id} · версия {review?.request_version}
            </dd>
          </div>
          <div>
            <dt>Автор</dt>
            <dd>{user.name}</dd>
          </div>
        </dl>
        <div className="agent-comment-preview">{confirmText}</div>
        {alert}
        <div className="agent-dialog-actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => setConfirmText(null)}
          >
            Вернуться к черновику
          </button>
          <button
            className="button primary"
            disabled={busy || stale}
            onClick={() => void mutation("confirm")}
          >
            {busy && <LoaderCircle size={16} className="spin" />}
            {busy ? "Публикуем…" : "Опубликовать замечание"}
          </button>
        </div>
      </dialog>
      <dialog
        ref={rejectRef}
        className="agent-dialog"
        aria-labelledby="agent-reject-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setRejecting(false);
        }}
      >
        <div className="agent-dialog-head">
          <h2 id="agent-reject-title">Отклонить предложение</h2>
          <button
            className="icon-button"
            disabled={busy}
            aria-label="Закрыть отклонение"
            onClick={() => setRejecting(false)}
          >
            <X size={19} />
          </button>
        </div>
        <p>Комментарий не будет опубликован. Состояние заявки не изменится.</p>
        <label className="field">
          <span>Причина отклонения</span>
          <textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            disabled={busy}
          />
        </label>
        {alert}
        <div className="agent-dialog-actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => setRejecting(false)}
          >
            Вернуться
          </button>
          <button
            className="button"
            disabled={busy || !reason.trim()}
            onClick={() => void mutation("reject")}
          >
            {busy ? "Отклоняем…" : "Отклонить предложение"}
          </button>
        </div>
      </dialog>
      <dialog
        ref={sourceRef}
        className="agent-dialog agent-source-dialog"
        aria-labelledby="agent-source-title"
        onCancel={() => setSource(null)}
      >
        <div className="agent-dialog-head">
          <h2 id="agent-source-title">{source?.title}</h2>
          <button
            className="icon-button"
            aria-label="Закрыть источник"
            onClick={() => setSource(null)}
          >
            <X size={19} />
          </button>
        </div>
        <p className="field-help">Источник: {source?.id}</p>
        <div className="agent-source-text">{source?.text}</div>
        {source?.document && (
          <a
            className="button"
            href={"/api/documents/" + encodeURIComponent(source.document.id)}
            download={source.document.filename}
          >
            <FileText size={16} />
            Скачать исходный файл
          </a>
        )}
      </dialog>
    </section>
  );
}
