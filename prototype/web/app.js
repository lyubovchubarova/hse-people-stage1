'use strict';

const app = document.getElementById('app');
const confirmDialog = document.getElementById('confirm-dialog');
const rejectDialog = document.getElementById('reject-dialog');
const state = {
  boot: null, bootError: null, selectedId: null, detail: null, detailError: null,
  detailLoading: false, view: 'requests', tab: 'documents', query: '',
  reviews: [], review: null, tools: [], draft: '', reviewError: null,
  reviewBusy: false, mutationBusy: false, busyMode: null, startedAt: 0,
  stale: false, success: '', mobileDetail: false, audit: null, auditLoading: false,
  auditError: null, sessionBusy: false, refreshBusy: false, modalBinding: null,
  detailGeneration: 0, auditGeneration: 0, inspectGeneration: 0,
};

const paths = {
  requests: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 9h6M9 13h6M9 17h4"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.4 7.1M3 4v7h7M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M5.2 7a8 8 0 0 1 13.2-2L20 7M4 17l1.6 2A8 8 0 0 0 18.8 17"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6z"/><path d="m8.5 12 2.3 2.3 4.7-5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M4 12h16m-5-5 5 5-5 5"/>',
  back: '<path d="M20 12H4m5 5-5-5 5-5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  warning: '<path d="m12 3 10 18H2zM12 9v5M12 17v.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.2"/>',
  empty: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  run: '<path d="m10 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3zM20 3v4M18 5h4"/>',
  rules: '<path d="m3 6 2 2 4-4M12 6h9M3 13l2 2 4-4M12 13h9M3 20l2 2 4-4M12 20h9"/>',
  comment: '<path d="M21 11a8 8 0 0 1-8 8H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/><path d="M7 8h10M7 12h7"/>',
};

function icon(name, size = 18, cls = '') {
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.info}</svg>`;
}
function esc(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function valueName(value) { return typeof value === 'object' && value !== null ? value.name || value.label || value.id || 'Не указан' : value || 'Не указан'; }
function employeeName(request) { return valueName(request?.employee); }
function department(request) { return typeof request?.employee === 'object' ? request.employee.department || '' : ''; }
function assigneeName(value) { return typeof value === 'string' ? state.boot.roles.find(role => role.id === value)?.label || value : valueName(value); }
function documentIndex(id) { return state.detail?.documents?.findIndex(doc => String(doc.id) === String(id) || `document:${doc.id}:v${doc.version}` === String(id)) ?? -1; }
function sourceLabel(id) {
  const index = documentIndex(id);
  if (index >= 0) { const doc = state.detail.documents[index]; return doc.label || doc.filename || id; }
  if (String(id).startsWith('request:')) return `Карточка заявки · ${String(id).split(':').at(-1)}`;
  if (String(id).startsWith('manifest:')) return `Комплект документов · ${String(id).split(':').at(-1)}`;
  if (String(id).startsWith('policy:')) return `Регламент · ${String(id).split(':').at(-1)}`;
  return id;
}
function date(value, options = {}) {
  if (!value) return 'Не указана';
  const d = new Date(String(value).length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('ru-RU', {day:'2-digit', month:'short', ...options});
}
function timestamp(value) {
  if (!value) return 'Время не указано';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString('ru-RU', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
}
function duration(ms) {
  if (ms === null || ms === undefined) return '—';
  return Number(ms) < 1000 ? `${Number(ms).toLocaleString('ru-RU')} мс` : `${(Number(ms)/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})} с`;
}
function modeLabel(mode) { return mode === 'agent' ? 'Проверка агентом' : 'Проверка по правилам'; }
function reviewStatus(status) { return ({proposed:'Предложено',confirmed:'Опубликовано',rejected:'Отклонено'})[status] || status || 'Не указан'; }
function kindLabel(kind) {
  return ({statement:'Заявление',application:'Заявление',relocation_application:'Заявление на релокацию',agreement:'Допсоглашение',expense_report:'Авансовый отчёт',receipts:'Подтверждения расходов',other:'Прочее',consent:'Согласие',expense:'Документы о расходах',expense_receipt:'Подтверждение расходов',ticket:'Билет',itinerary:'Маршрут',policy:'Правила релокации',relocation:'Релокация'})[kind] || kind;
}
function eventLabel(type) {
  return ({comment:'Комментарий',comment_published:'Замечание опубликовано',review_confirmed:'Замечание опубликовано',review_rejected:'Предложение отклонено',review_created:'Проверка выполнена',review_started:'Проверка запущена',tool_call:'Вызов инструмента',request_created:'Заявка создана',created:'Заявка создана',session_created:'Учебная сессия',access_denied:'Доступ запрещён'})[type] || type || 'Событие';
}
function statusLabel(status) { return ({ok:'Успешно',success:'Успешно',completed:'Выполнено',error:'Ошибка',failed:'Ошибка',denied:'Запрещено',forbidden:'Запрещено',running:'Выполняется',proposed:'Предложено',confirmed:'Опубликовано',rejected:'Отклонено'})[status] || status || '—'; }
function isFailure(status) { return /error|fail|denied|forbidden/.test(String(status)); }
function announce(message) { document.getElementById('announcer').textContent = message; }
let toastTimer;
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6500);
  announce(message);
}

class APIError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}
async function api(path, body) {
  let response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: body === undefined ? {Accept:'application/json'} : {
        Accept:'application/json', 'Content-Type':'application/json',
        ...(path === '/api/session' ? {} : {'X-CSRF-Token': state.boot?.csrf_token || ''}),
      },
      ...(body === undefined ? {} : {body:JSON.stringify(body)}),
    });
  } catch (_) { throw new APIError('Сервер недоступен. Проверьте подключение и повторите запрос.', 0, 'network'); }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = data?.error;
    throw new APIError(typeof raw === 'string' ? raw : raw?.message || 'Не удалось выполнить запрос.', response.status, raw?.code);
  }
  if (!data) throw new APIError('Сервер вернул ответ в неподдерживаемом формате. Обновите данные.', 502, 'invalid_response');
  return data;
}
function errorView(error, action = '') {
  if (!error) return '';
  const title = error.status === 403 ? 'Недостаточно прав' : error.status === 409 ? 'Данные уже изменились' : error.status === 401 ? 'Учебная сессия завершена' : error.status === 422 ? 'Проверьте данные' : 'Не удалось выполнить действие';
  const explanation = error.status === 409 ? 'Заявка или предложение уже изменились. Обновите карточку и запустите новую проверку перед публикацией.' : error.status === 403 ? 'Выбранная роль не имеет доступа к этим данным или действию. Обновите данные либо выберите другую учебную роль.' : error.status === 401 ? 'Обновите рабочее пространство, чтобы создать новую учебную сессию.' : error.message;
  return `<div class="notice error" role="alert">${icon(error.status === 403 ? 'lock' : 'warning',18)}<div><strong>${esc(title)}</strong><p>${esc(explanation)}</p>${action ? `<button class="button small" data-action="${esc(action)}">Обновить данные</button>` : ''}</div></div>`;
}
function empty(title, text, glyph = 'empty', action = '') {
  return `<div class="empty">${icon(glyph,28)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}
function skeleton() { return '<div class="skeleton" aria-busy="true" aria-label="Загрузка карточки"><div></div><div></div><div></div><div></div><div></div></div>'; }
function disabled() { return state.reviewBusy || state.mutationBusy || state.sessionBusy || state.refreshBusy; }

function header() {
  const user = state.boot?.user;
  return `<header class="topbar">
    <a class="logo" href="#requests" aria-label="People — заявки"><svg width="27" height="29" viewBox="0 0 29 29" aria-hidden="true"><path fill="currentColor" d="M4 6h9.5a8.5 8.5 0 0 1 0 17H10v6H4zm6 6v5h3.5a2.5 2.5 0 0 0 0-5z"/><circle cx="24" cy="5" r="4" fill="#91b593"/></svg><span>people</span></a>
    <nav class="topnav" aria-label="Основная навигация"><button class="nav-button ${state.view === 'requests' ? 'active' : ''}" data-action="nav-requests" ${state.view === 'requests' ? 'aria-current="page"' : ''}>${icon('requests',17)}Заявки на релокацию</button><button class="nav-button ${state.view === 'audit' ? 'active' : ''}" data-action="nav-audit" ${state.view === 'audit' ? 'aria-current="page"' : ''}>${icon('history',17)}Журнал действий</button></nav>
    <div class="session"><span class="environment">${icon('shield',13)}Учебная среда</span>${user ? `<div class="role-control"><span class="avatar" aria-hidden="true">${esc(String(user.name || '').split(' ').slice(0,2).map(s => s[0]).join(''))}</span><label><span class="session-name">${esc(user.name)}</span><select id="role-select" class="role-select" aria-label="Демонстрационная роль — учебная среда" ${disabled() ? 'disabled' : ''}>${(state.boot.roles || []).map(role => `<option value="${esc(role.id)}" ${role.id === user.role ? 'selected' : ''}>${esc(role.label)}</option>`).join('')}</select><span class="mobile-environment">Учебная среда</span></label></div>` : ''}</div>
  </header>`;
}
function render() {
  document.title = `${state.view === 'audit' ? 'Журнал действий' : 'Проверка заявок'} · People`;
  if (!state.boot) {
    app.innerHTML = `${header()}<main id="main" class="initial-state">${state.bootError ? errorView(state.bootError,'refresh') : `<p class="loading-line">Загружаем рабочее пространство…</p>${skeleton()}`}</main>`;
    return;
  }
  const audit = state.view === 'audit';
  app.innerHTML = `${header()}<main id="main" class="page">
    <div class="page-head"><div><h1>${audit ? 'Журнал действий' : 'Проверка заявок'}</h1><p>${audit ? 'Решения человека и реальные обращения к инструментам в вашей области доступа.' : 'Документы, проверка и замечания по заявкам на релокацию.'}</p></div><div class="head-meta">${!audit ? `<span class="provider-label">${icon(state.boot.provider?.configured ? 'run' : 'rules',15)}${state.boot.provider?.configured ? 'Агент подключён' : 'Доступна проверка по правилам'}</span>` : ''}<button class="button" data-action="refresh" ${disabled() || state.detailLoading || state.auditLoading ? 'disabled' : ''} aria-label="Обновить данные">${icon('refresh',16)}Обновить</button></div></div>
    ${errorView(state.bootError,'refresh')}
    ${audit ? auditView() : `<div class="workspace ${state.mobileDetail ? 'mobile-detail' : ''}"><aside class="queue" aria-label="Очередь заявок">${queueView()}</aside><section class="detail" aria-label="Выбранная заявка">${detailView()}</section></div>`}
  </main>`;
}
function queueView() {
  return `<div class="queue-head"><div class="queue-title"><h2>Доступные заявки</h2><span class="count">${state.boot.requests.length}</span></div><label class="search-wrap"><span class="sr-only">Поиск по заявкам</span>${icon('search',15)}<input id="request-search" class="search-input" type="search" value="${esc(state.query)}" placeholder="Имя или номер заявки" autocomplete="off"></label></div><div id="queue-results">${queueResults()}</div><div class="queue-foot">${icon('lock',13)}<span>Область доступа определяется вашей ролью и назначением.</span></div>`;
}
function queueResults() {
  const query = state.query.toLocaleLowerCase('ru');
  const requests = state.boot.requests.filter(r => [r.id,employeeName(r),r.from_city,r.to_city].join(' ').toLocaleLowerCase('ru').includes(query));
  if (!requests.length) return empty(query ? 'Ничего не найдено' : 'Нет доступных заявок', query ? 'Попробуйте другое имя или номер.' : 'Назначенные вам заявки появятся в этой очереди. Журнал доступен в верхнем меню.');
  return `<ul class="queue-list">${requests.map(r => `<li><button class="request-button ${r.id === state.selectedId ? 'selected' : ''}" data-action="select-request" data-id="${esc(r.id)}" ${disabled() ? 'disabled' : ''} ${r.id === state.selectedId ? 'aria-current="true"' : ''}><span class="request-top"><span class="request-id">${esc(r.id)}</span>${r.id === state.selectedId ? icon('chevron',13) : ''}</span><span class="request-name">${esc(employeeName(r))}</span><span class="request-route">${esc(r.from_city)}${icon('arrow',13)}${esc(r.to_city)}</span><span class="request-dates">${esc(date(r.start_date))} — ${esc(date(r.end_date,{year:'numeric'}))}</span><span class="request-status-wrap"><span class="request-status">${esc(r.status_label || r.status)}</span></span></button></li>`).join('')}</ul>`;
}
function detailView() {
  if (state.detailLoading) return skeleton();
  if (state.detailError) return `<div class="sources-pane"><button class="mobile-back" data-action="back-list">${icon('back',16)}К списку заявок</button>${errorView(state.detailError,'refresh-detail')}</div>`;
  if (!state.detail) return `<div class="scope-state">${empty(state.boot.user.role === 'admin' ? 'Кадровые документы закрыты' : 'Выберите заявку', state.boot.user.role === 'admin' ? 'Роль администратора не предоставляет доступ к кадровым документам. Откройте журнал, чтобы увидеть доступные технические события.' : 'Откройте доступную заявку слева, чтобы прочитать документы и результаты проверок.', state.boot.user.role === 'admin' ? 'lock' : 'requests', state.boot.user.role === 'admin' ? '<button class="button" data-action="nav-audit">Перейти в журнал</button>' : '')}</div>`;
  const r = state.detail.request;
  return `<div class="detail-head"><button class="mobile-back" data-action="back-list">${icon('back',16)}К списку заявок</button><div class="detail-title-row"><div><div class="request-id">${icon('requests',15)}${esc(r.id)}<span class="fact-sub">Версия ${esc(r.version)}</span></div><h2>${esc(employeeName(r))}</h2>${department(r) ? `<p class="department">${esc(department(r))}</p>` : ''}</div><span class="badge">${esc(r.status_label || r.status)}</span></div><dl class="request-facts"><div><dt>Маршрут</dt><dd class="fact-main">${esc(r.from_city)}${icon('arrow',14)}${esc(r.to_city)}</dd></div><div><dt>Период релокации</dt><dd class="fact-main">${esc(date(r.start_date))} — ${esc(date(r.end_date,{year:'numeric'}))}</dd></div><div><dt>Ответственный</dt><dd>${esc(assigneeName(r.assigned_to))}<span class="fact-sub">${esc(kindLabel(r.kind) || 'Заявка на релокацию')}</span></dd></div></dl></div>
    <nav class="detail-tabs" aria-label="Разделы заявки"><button class="tab ${state.tab === 'documents' ? 'active' : ''}" data-action="tab-documents" ${state.tab === 'documents' ? 'aria-current="page"' : ''}>Документы и проверка<span class="count">${state.detail.documents.length}</span></button><button class="tab ${state.tab === 'history' ? 'active' : ''}" data-action="tab-history" ${state.tab === 'history' ? 'aria-current="page"' : ''}>История решений</button></nav>
    ${state.tab === 'history' ? historyView() : `<div class="detail-body"><section class="sources-pane" aria-labelledby="sources-title">${documentsView()}</section><section class="review-pane" aria-labelledby="review-title" aria-busy="${state.reviewBusy}">${reviewView()}</section></div>`}`;
}
function documentsView() {
  const documents = state.detail.documents || [];
  return `<div class="section-title"><h3 id="sources-title">Документы и источники</h3></div><p class="section-note">Откройте документ, чтобы сверить факты с результатом проверки.</p>${documents.length ? `<div class="source-list">${documents.map((doc,index) => `<details class="source" id="source-${index}"><summary>${icon('file',18,'file-icon')}<span><span class="source-title">${esc(doc.label || kindLabel(doc.kind) || doc.filename)}</span><span class="source-meta">${esc(doc.filename || doc.id)} · версия ${esc(doc.version ?? '—')}</span></span>${icon('chevron',15,'chevron')}</summary><div class="source-content"><p>Содержимое источника</p><div class="document-text" tabindex="0" aria-label="Содержимое: ${esc(doc.label || doc.filename)}">${esc(typeof doc.content === 'string' ? doc.content : JSON.stringify(doc.content,null,2))}</div><span class="document-id">Источник: ${esc(doc.id)}</span></div></details>`).join('')}</div>` : empty('Документов пока нет','Приложенные документы появятся здесь. Проверка может выявить неполный комплект.','file')}${state.detail.required_kinds?.length ? `<div class="required-note"><strong>Необходимый комплект</strong>${state.detail.required_kinds.map(kind => esc(kindLabel(kind))).join(' · ')}</div>` : ''}`;
}
function sourceLinks(ids) {
  if (!Array.isArray(ids) || !ids.length) return '';
  return `<div class="source-links">${ids.map(id => {
    const index = documentIndex(id);
    return index >= 0 ? `<button class="source-link" data-action="source" data-id="${esc(id)}" title="${esc(id)}">${icon('file',11)}${esc(sourceLabel(id))}</button>` : `<span class="source-link" title="${esc(id)}">${icon('file',11)}${esc(sourceLabel(id))}</span>`;
  }).join('')}</div>`;
}
function reviewView() {
  const allowed = state.detail.can_review === true;
  const provider = state.boot.provider?.configured === true;
  const r = state.review;
  const canAct = state.detail.can_comment === true && r?.status === 'proposed';
  return `<div class="review-title"><h3 id="review-title">${icon('shield',18)}Проверка заявки</h3>${r ? `<span class="badge ${r.status === 'confirmed' ? 'success' : 'muted'}">${esc(reviewStatus(r.status))}</span>` : ''}</div><p class="section-note">Проверка находит расхождения и готовит замечание. Решение остаётся за человеком.</p>
    ${allowed ? `<div class="review-actions">${provider ? `<button class="button primary" data-action="run-agent" ${disabled() ? 'disabled' : ''}>${icon('run',16)}${r ? 'Проверить заново агентом' : 'Проверить агентом'}</button><button class="button" data-action="run-rules" ${disabled() ? 'disabled' : ''}>${icon('rules',16)}Проверить по правилам</button>` : `<button class="button primary" data-action="run-rules" ${disabled() ? 'disabled' : ''}>${icon('rules',16)}${r ? 'Проверить заново по правилам' : 'Проверить по правилам'}</button><p class="field-note">Модель не подключена. Доступна локальная проверка по правилам.</p>`}</div>` : `<div class="notice">${icon('lock',16)}<div><strong>Просмотр в рамках вашей роли</strong><p>Запуск проверки и публикация замечаний доступны назначенному координатору.</p></div></div>`}
    <div class="advisory">${icon('info',14)}<span>Проверка носит рекомендательный характер. Агент не согласует заявку.</span></div>
    ${state.reviewBusy ? `<div class="review-loading" role="status"><div class="loading-label"><span class="spinner" aria-hidden="true"></span>${state.busyMode === 'agent' ? 'Агент проверяет документы' : 'Проверяем по правилам'}</div><p class="loading-description">${state.busyMode === 'agent' ? 'Обычно это занимает 20–90 секунд. Результат появится здесь после ответа модели. Дождитесь завершения запроса.' : 'Сверяем комплект документов и данные заявки. Результат появится после ответа сервера.'}</p><p class="elapsed" id="review-elapsed">Прошло 0 с</p></div>` : ''}
    ${errorView(state.reviewError, state.reviewError?.status === 409 ? 'refresh-detail' : '')}
    ${state.stale && !state.reviewError ? `<div class="notice warning">${icon('warning',16)}<div><strong>Проверка относится к другой версии</strong><p>Запустите новую проверку актуальной заявки перед публикацией замечания.</p></div></div>` : ''}
    ${state.success ? `<div class="notice success" role="status">${icon('checkCircle',18)}<div><strong>${esc(state.success)}</strong><p>Бизнес-статус заявки не менялся. Запись доступна в истории решений.</p><button class="text-button" data-action="tab-history">Открыть историю</button></div></div>` : ''}
    ${r ? `<div class="review-result"><div class="review-mode"><span>${esc(modeLabel(r.mode))}</span><time datetime="${esc(r.created_at)}">${esc(timestamp(r.created_at))}</time></div>${r.mode === 'rules_fallback' ? `<div class="notice warning">${icon('warning',16)}<div><strong>Использована проверка по правилам</strong><p>${esc(r.fallback_reason || 'Модель не вернула доступный результат. Сервер выполнил проверку по правилам.')}</p></div></div>` : ''}<p class="review-summary">${esc(r.summary)}</p>
    ${(r.missing || []).length ? `<div class="notice warning">${icon('warning',16)}<div><strong>Неполный комплект</strong><p>${r.missing.map(item => esc(kindLabel(item))).join(', ')}</p></div></div>` : ''}
    ${(r.issues || []).length ? `<ul class="issue-list">${r.issues.map(issue => `<li class="issue-item"><div class="issue-heading">${icon('warning',13)}Расхождение</div><p>${esc(issue.text)}</p>${sourceLinks(issue.source_ids)}</li>`).join('')}</ul>` : '<p class="field-note">Проверка не вернула отдельных расхождений.</p>'}
    ${canAct ? `<label class="field" for="draft-comment"><span>Черновик замечания<span class="optional">Можно отредактировать</span></span><textarea id="draft-comment" rows="6" maxlength="4000" ${disabled() ? 'disabled' : ''} aria-describedby="draft-help">${esc(state.draft)}</textarea></label><p class="field-note" id="draft-help">Проверьте текст и источники. Публикация потребует отдельного подтверждения.</p><div class="draft-actions"><button class="button primary" id="confirm-open-button" data-action="confirm-open" ${disabled() || state.stale || !state.draft.trim() ? 'disabled' : ''}>${icon('comment',16)}Опубликовать замечание</button><button class="button" data-action="reject-open" ${disabled() ? 'disabled' : ''}>Отклонить предложение</button></div>` : r.status === 'confirmed' ? `<div class="field"><span>Текст предложения</span><div class="document-text">${esc(r.draft_comment)}</div></div><p class="field-note">Опубликованный человеком текст хранится в истории решений.</p><button class="text-button" data-action="tab-history">Открыть опубликованное замечание</button>` : r.status === 'rejected' ? '<p class="field-note">Предложение отклонено. Комментарий по нему не публиковался.</p>' : '<p class="field-note">В вашей роли публикация замечания недоступна.</p>'}
    ${toolCallsView(state.tools)}<div class="review-footer">Проверка ${esc(r.id)} · версия заявки ${esc(r.request_version)}${r.source_ids?.length ? `<div>Источники проверки</div>${sourceLinks(r.source_ids)}` : ''}</div></div>` : !state.reviewBusy ? `<div class="review-empty"><h4>Что проверяем</h4><ul><li>Полноту комплекта документов</li><li>Согласованность дат и условий</li><li>Основания для замечания по источникам</li></ul></div>` : ''}`;
}
function toolCallsView(tools) {
  return `<section class="tool-section" aria-label="Вызовы инструментов"><h4>Обращения к инструментам</h4><p class="section-note">Только вызовы, выполненные сервером.</p>${tools?.length ? tools.map(t => `<div class="tool-row"><div class="tool-heading"><div><span class="tool-name">${esc(t.name)}</span><span class="tool-server">${esc(t.server)}</span></div><span class="tool-status ${isFailure(t.status) ? 'failed' : ''}">${esc(statusLabel(t.status))}<span class="duration">${esc(duration(t.duration_ms))}</span></span></div>${sourceLinks(t.source_ids)}</div>`).join('') : '<p class="field-note">Сервер не вернул вызовов инструментов для этой проверки.</p>'}</section>`;
}
function historyView() {
  const history = state.detail.history || [];
  return `<div class="history-pane"><div class="history-layout"><section aria-labelledby="decision-history-title"><h3 id="decision-history-title">История заявки</h3><p class="section-note">Зафиксированные события и комментарии.</p>${history.length ? `<ol class="timeline">${history.map(event => `<li class="timeline-item"><div class="timeline-meta"><time datetime="${esc(event.at)}">${esc(timestamp(event.at))}</time><span>${esc(valueName(event.actor))}</span></div><div class="timeline-title">${esc(eventLabel(event.type))}</div><p class="timeline-text">${esc(event.text)}</p></li>`).join('')}</ol>` : empty('История пока пуста','Здесь появятся комментарии и события, сохранённые сервером.','history')}</section><section aria-labelledby="reviews-history-title"><h3 id="reviews-history-title">Проверки и решения</h3><p class="section-note">Каждая проверка привязана к версии заявки.</p>${state.reviews.length ? state.reviews.map(review => `<article class="history-review"><div class="history-review-head"><span>${esc(modeLabel(review.mode))}</span><span class="badge ${review.status === 'confirmed' ? 'success' : 'muted'}">${esc(reviewStatus(review.status))}</span></div><p>${esc(review.summary)}</p><div class="history-review-meta"><time datetime="${esc(review.created_at)}">${esc(timestamp(review.created_at))}</time><span>Версия ${esc(review.request_version)}</span></div><button class="text-button" data-action="open-review" data-id="${esc(review.id)}" ${disabled() ? 'disabled' : ''}>Открыть проверку и вызовы</button></article>`).join('') : empty('Проверок пока нет','После первой проверки здесь появится её результат.','shield')}<button class="text-button" data-action="nav-audit">Перейти в журнал действий</button></section></div></div>`;
}
function auditView() {
  if (state.auditLoading) return `<section class="audit-panel">${skeleton()}</section>`;
  if (state.auditError) return errorView(state.auditError,'refresh-audit');
  const events = state.audit || [];
  return `<section class="audit-panel" aria-label="Журнал событий"><div class="audit-toolbar"><p>${state.boot.user.role === 'admin' ? 'Обезличенный технический журнал. Содержимое кадровых документов недоступно.' : 'Показаны только события в вашей области доступа.'}</p><span class="badge muted">${icon('lock',12)}${events.length} ${events.length === 1 ? 'событие' : events.length > 1 && events.length < 5 ? 'события' : 'событий'}</span></div>${events.length ? `<div class="table-scroll" tabindex="0" aria-label="Прокручиваемая таблица журнала"><table class="audit-table"><thead><tr><th scope="col">Время</th><th scope="col">Событие</th><th scope="col">Инициатор</th><th scope="col">Инструмент / сервер</th><th scope="col">Результат</th><th scope="col">Длительность</th></tr></thead><tbody>${events.map(event => `<tr><td><time datetime="${esc(event.at)}">${esc(timestamp(event.at))}</time>${event.request_id ? `<span class="audit-secondary">${esc(event.request_id)}</span>` : ''}</td><td><span class="audit-type">${esc(eventLabel(event.type))}</span>${event.detail ? `<p class="audit-detail">${esc(typeof event.detail === 'string' ? event.detail : JSON.stringify(event.detail))}</p>` : ''}${event.run_id ? `<span class="audit-secondary">Проверка: ${esc(event.run_id)}</span>` : ''}</td><td>${esc(valueName(event.actor))}${event.principal ? `<span class="audit-secondary">${esc(valueName(event.principal))}</span>` : ''}</td><td>${esc(event.tool || '—')}${event.server ? `<span class="audit-secondary">${esc(event.server)}</span>` : ''}</td><td><span class="badge ${isFailure(event.status) ? 'warning' : 'muted'}">${esc(statusLabel(event.status))}</span></td><td class="audit-duration">${esc(duration(event.duration_ms))}</td></tr>`).join('')}</tbody></table></div>` : empty('Событий пока нет','Запустите доступную проверку или опубликуйте замечание. Сервер сохранит выполненные действия в журнале.','history')}</section>`;
}

async function loadDetail(id, {preserveReview = false, preserveSuccess = false} = {}) {
  const generation = ++state.detailGeneration;
  state.selectedId = id;
  state.detailLoading = true;
  state.detailError = null;
  state.reviewError = null;
  if (!preserveSuccess) state.success = '';
  if (!preserveReview) { state.detail = null; state.reviews = []; state.review = null; state.tools = []; state.draft = ''; state.stale = false; }
  render();
  try {
    const detail = await api(`/api/requests/${encodeURIComponent(id)}`);
    if (generation !== state.detailGeneration) return;
    state.detail = detail;
    const result = await api(`/api/requests/${encodeURIComponent(id)}/reviews`);
    if (generation !== state.detailGeneration) return;
    state.reviews = result.reviews || [];
    if (!preserveReview && state.reviews.length) {
      const latest = [...state.reviews].sort((a,b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      const full = await api(`/api/reviews/${encodeURIComponent(latest.id)}`);
      if (generation !== state.detailGeneration) return;
      state.review = full.review; state.tools = full.tool_calls || []; state.draft = full.review.draft_comment || '';
      state.stale = full.review.request_version !== detail.request.version && full.review.status === 'proposed';
    }
    announce(`Открыта заявка ${id}`);
  } catch (error) {
    if (generation !== state.detailGeneration) return;
    if (state.detail) state.reviewError = error;
    else state.detailError = error;
  } finally {
    if (generation === state.detailGeneration) { state.detailLoading = false; render(); }
  }
}
async function refresh() {
  if (disabled()) return;
  state.refreshBusy = true;
  state.bootError = null;
  render();
  try {
    const boot = await api('/api/bootstrap');
    state.boot = {...boot, requests:boot.requests || []};
    if (state.view === 'audit') { render(); await loadAudit(); return; }
    const selected = boot.requests.find(r => r.id === state.selectedId)?.id || boot.requests[0]?.id;
    if (selected) await loadDetail(selected);
    else { state.selectedId = null; state.detail = null; state.review = null; state.reviews = []; render(); }
  } catch (error) { state.bootError = error; }
  finally { state.refreshBusy = false; render(); }
}
async function switchRole(role) {
  if (disabled() || role === state.boot.user.role) return;
  state.detailGeneration++; state.auditGeneration++; state.inspectGeneration++;
  state.auditLoading = false; state.detailLoading = false;
  state.sessionBusy = true; render();
  try {
    const boot = await api('/api/session',{role});
    state.boot = {...boot,requests:boot.requests || []};
    state.bootError = null; state.detail = null; state.detailError = null; state.selectedId = null;
    state.reviews = []; state.review = null; state.tools = []; state.draft = ''; state.query = '';
    state.audit = null; state.success = ''; state.stale = false; state.reviewError = null;
    state.mobileDetail = false;
    state.detailGeneration++;
    state.sessionBusy = false;
    render();
    announce(`Выбрана учебная роль: ${boot.user.role_label}`);
    if (state.view === 'audit') await loadAudit();
    else if (boot.requests[0]) await loadDetail(boot.requests[0].id);
  } catch (error) { state.bootError = error; state.sessionBusy = false; render(); }
}
async function loadAudit() {
  if (state.auditLoading) return;
  const generation = ++state.auditGeneration;
  state.auditLoading = true; state.auditError = null; render();
  try { const result = await api('/api/audit'); if (generation === state.auditGeneration) state.audit = result.events || []; }
  catch (error) { if (generation === state.auditGeneration) state.auditError = error; }
  finally { if (generation === state.auditGeneration) { state.auditLoading = false; render(); } }
}
async function runReview(mode) {
  if (disabled() || !state.detail?.can_review || state.detailLoading) return;
  state.reviewBusy = true; state.busyMode = mode; state.startedAt = Date.now(); state.reviewError = null;
  state.success = ''; state.tab = 'documents'; state.stale = false; render();
  announce(mode === 'agent' ? 'Агент начал проверку документов. Обычно это занимает 20–90 секунд.' : 'Начата проверка по правилам.');
  const request = state.detail.request;
  try {
    const result = await api(`/api/requests/${encodeURIComponent(request.id)}/reviews`,{expected_version:request.version,mode});
    state.review = result.review; state.tools = result.tool_calls || []; state.draft = result.review.draft_comment || '';
    state.reviews = [result.review,...state.reviews.filter(r => r.id !== result.review.id)];
    state.audit = null;
    announce(`${modeLabel(result.review.mode)} завершена. Результат готов к проверке человеком.`);
  } catch (error) { state.reviewError = error; if (error.status === 409) state.stale = true; }
  finally { state.reviewBusy = false; state.busyMode = null; render(); }
}
function openConfirm() {
  if (disabled() || !state.review || state.review.status !== 'proposed' || !state.detail?.can_comment || !state.draft.trim() || state.stale) return;
  state.modalBinding = {reviewId:state.review.id,requestId:state.selectedId,version:state.review.request_version,comment:state.draft.trim()};
  document.getElementById('confirm-preview').textContent = state.modalBinding.comment;
  document.getElementById('confirm-context').innerHTML = `<div><dt>Заявка</dt><dd>${esc(state.selectedId)} · версия ${esc(state.review.request_version)}</dd></div><div><dt>Автор комментария</dt><dd>${esc(state.boot.user.name)}</dd></div>`;
  document.getElementById('confirm-error').innerHTML = '';
  setModalBusy(confirmDialog,false);
  document.getElementById('publish-button').disabled = false;
  document.getElementById('publish-button').textContent = 'Опубликовать замечание';
  confirmDialog.showModal();
  confirmDialog.querySelector('[data-action="close-dialog"]').focus();
}
async function publish() {
  const binding = state.modalBinding;
  if (state.mutationBusy || !binding || binding.reviewId !== state.review?.id || binding.requestId !== state.selectedId) return;
  state.mutationBusy = true;
  setModalBusy(confirmDialog,true);
  const publishButton = document.getElementById('publish-button');
  publishButton.textContent = 'Публикуем…';
  try {
    const result = await api(`/api/reviews/${encodeURIComponent(binding.reviewId)}/confirm`,{expected_version:binding.version,comment:binding.comment});
    if (result.review?.status !== 'confirmed' || !result.comment) throw new APIError('Сервер не подтвердил публикацию. Обновите карточку и проверьте историю.',502,'unconfirmed');
    state.review = result.review; state.draft = result.comment.text; state.success = 'Замечание опубликовано';
    state.reviews = state.reviews.map(r => r.id === result.review.id ? result.review : r);
    state.audit = null;
    state.modalBinding = null;
    confirmDialog.close();
    state.mutationBusy = false;
    toast('Замечание опубликовано в истории заявки.');
    try { const boot = await api('/api/bootstrap'); state.boot = {...boot,requests:boot.requests || []}; }
    catch (error) { state.bootError = error; }
    await loadDetail(binding.requestId,{preserveReview:true,preserveSuccess:true});
  } catch (error) {
    document.getElementById('confirm-error').innerHTML = errorView(error);
    if (error.status === 409) { state.stale = true; state.reviewError = error; }
    setModalBusy(confirmDialog,false);
    publishButton.disabled = error.status === 409 || error.status === 403;
    publishButton.textContent = 'Опубликовать замечание';
  } finally { state.mutationBusy = false; render(); }
}
function setModalBusy(dialog,busy) { dialog.querySelectorAll('button,textarea').forEach(el => { el.disabled = busy; }); }
function openReject() {
  if (disabled() || !state.detail?.can_comment || state.review?.status !== 'proposed') return;
  state.modalBinding = {reviewId:state.review.id,requestId:state.selectedId};
  document.getElementById('reject-reason').value = '';
  document.getElementById('reject-error').innerHTML = '';
  document.getElementById('reject-button').textContent = 'Отклонить предложение';
  setModalBusy(rejectDialog,false);
  rejectDialog.showModal();
}
async function submitReject() {
  const binding = state.modalBinding;
  if (state.mutationBusy || !binding || binding.reviewId !== state.review?.id) return;
  const reason = document.getElementById('reject-reason').value.trim();
  if (!reason) {
    document.getElementById('reject-error').innerHTML = errorView(new APIError('Укажите причину отклонения предложения.',422,'reason_required'));
    document.getElementById('reject-reason').focus(); return;
  }
  state.mutationBusy = true; setModalBusy(rejectDialog,true);
  document.getElementById('reject-button').textContent = 'Отклоняем…';
  try {
    const result = await api(`/api/reviews/${encodeURIComponent(binding.reviewId)}/reject`,{reason});
    if (result.review?.status !== 'rejected') throw new APIError('Сервер не подтвердил отклонение. Обновите карточку.',502,'unconfirmed');
    state.review = result.review; state.reviews = state.reviews.map(r => r.id === result.review.id ? result.review : r);
    state.modalBinding = null; state.audit = null; rejectDialog.close(); state.mutationBusy = false;
    toast('Предложение отклонено. Комментарий не опубликован.');
    await loadDetail(binding.requestId,{preserveReview:true});
  } catch (error) { document.getElementById('reject-error').innerHTML = errorView(error); setModalBusy(rejectDialog,false); document.getElementById('reject-button').textContent = 'Отклонить предложение'; }
  finally { state.mutationBusy = false; render(); }
}
async function openReview(id) {
  if (disabled()) return;
  const generation = ++state.inspectGeneration;
  const requestId = state.selectedId;
  state.reviewError = null;
  try {
    const result = await api(`/api/reviews/${encodeURIComponent(id)}`);
    if (generation !== state.inspectGeneration || requestId !== state.selectedId) return;
    state.review = result.review; state.tools = result.tool_calls || []; state.draft = result.review.draft_comment || '';
    state.stale = result.review.request_version !== state.detail.request.version;
    state.success = ''; state.tab = 'documents'; render();
    document.getElementById('review-title')?.scrollIntoView({block:'start'});
    announce('Результат проверки открыт.');
  } catch (error) { if (generation === state.inspectGeneration && requestId === state.selectedId) { state.reviewError = error; state.tab = 'documents'; render(); } }
}
function openSource(id) {
  const index = documentIndex(id);
  if (index < 0 || index === undefined) return;
  if (state.tab !== 'documents') { state.tab = 'documents'; render(); }
  const element = document.getElementById(`source-${index}`);
  element.open = true; element.classList.add('highlight');
  element.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  element.querySelector('summary').focus({preventScroll:true});
  setTimeout(() => element.classList.remove('highlight'),1800);
}
function closeDialog(dialog) {
  if (state.mutationBusy) return;
  dialog.close(); state.modalBinding = null;
}

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  const action = target.dataset.action;
  if (action === 'select-request') { state.mobileDetail = true; state.tab = 'documents'; await loadDetail(target.dataset.id); }
  else if (action === 'back-list') { state.mobileDetail = false; render(); document.getElementById('request-search')?.focus(); }
  else if (action === 'nav-requests') { state.view = 'requests'; render(); }
  else if (action === 'nav-audit') { state.view = 'audit'; render(); await loadAudit(); }
  else if (action === 'refresh') await refresh();
  else if (action === 'refresh-detail' && !disabled()) await loadDetail(state.selectedId);
  else if (action === 'refresh-audit') await loadAudit();
  else if (action === 'tab-documents') { state.tab = 'documents'; render(); }
  else if (action === 'tab-history') { state.tab = 'history'; render(); }
  else if (action === 'run-agent') await runReview('agent');
  else if (action === 'run-rules') await runReview('rules');
  else if (action === 'source') openSource(target.dataset.id);
  else if (action === 'confirm-open') openConfirm();
  else if (action === 'close-dialog') closeDialog(confirmDialog);
  else if (action === 'publish') await publish();
  else if (action === 'reject-open') openReject();
  else if (action === 'close-reject') closeDialog(rejectDialog);
  else if (action === 'reject-submit') await submitReject();
  else if (action === 'open-review') await openReview(target.dataset.id);
});
document.addEventListener('change', event => { if (event.target.id === 'role-select') switchRole(event.target.value); });
document.addEventListener('input', event => {
  if (event.target.id === 'request-search') { state.query = event.target.value; document.getElementById('queue-results').innerHTML = queueResults(); }
  if (event.target.id === 'draft-comment') {
    state.draft = event.target.value;
    const button = document.getElementById('confirm-open-button');
    if (button) button.disabled = disabled() || state.stale || !state.draft.trim();
  }
});
confirmDialog.addEventListener('cancel', event => { if (state.mutationBusy) event.preventDefault(); else state.modalBinding = null; });
rejectDialog.addEventListener('cancel', event => { if (state.mutationBusy) event.preventDefault(); else state.modalBinding = null; });
window.addEventListener('hashchange', () => {
  if (location.hash === '#requests') { state.view = 'requests'; render(); }
});
setInterval(() => {
  const el = document.getElementById('review-elapsed');
  if (state.reviewBusy && el) el.textContent = `Прошло ${Math.floor((Date.now() - state.startedAt)/1000)} с`;
},1000);

render();
refresh();
