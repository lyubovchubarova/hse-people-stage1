import fs from 'node:fs/promises';
import path from 'node:path';
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool';

const root=path.resolve(import.meta.dirname,'../..');
const dir=path.join(root,'stage3/workbook');
const A=JSON.parse(await fs.readFile(path.join(root,'stage3/model/assumptions.json'),'utf8'));
const prices=JSON.parse(await fs.readFile(path.join(root,'stage3/research/rollout-pricing.json'),'utf8'));
const expected=JSON.parse(await fs.readFile(path.join(dir,'expected.json'),'utf8'));
const wb=Workbook.create();
const names=['Итоги','Допущения','Параметры','Выгоды','Месяцы','Сравнение','Потоки сравнения','Работы','Эксплуатация','Проверки'];
const sh=Object.fromEntries(names.map(n=>[n,wb.worksheets.add(n)]));
const C={ink:'#253443',header:'#354F66',pale:'#ECF1F5',blue:'#0000FF',green:'#008000',amber:'#FFF2CC',line:'#CBD5DF',red:'#9C2020'};
const num='#,##0;(#,##0);"–"',dec='#,##0.0;(#,##0.0);"–"',pct='0.0%;(0.0%);"–"';
const col=n=>{let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
const val=(s,c,v)=>sh[s].getRange(c).values=[[v]];
const form=(s,c,f)=>{sh[s].getRange(c).formulas=[[f]];sh[s].getRange(c).format.font.color=s==='Итоги'||s==='Сравнение'?C.ink:f.includes('!')?C.green:'#000000';};
function input(s,r){sh[s].getRange(r).format.font.color=C.blue;sh[s].getRange(r).format.fill=C.amber;}
function header(s,r){sh[s].getRange(r).format={fill:C.header,font:{name:'Arial',size:10,color:'#FFFFFF',bold:true},horizontalAlignment:'center',verticalAlignment:'center',wrapText:true,rowHeight:38};}
function setup(s,last,title){
 const sheet=sh[s];sheet.showGridLines=false;
 sheet.getRange(`A1:${last}`).format={font:{name:'Arial',size:10,color:C.ink},rowHeight:22,verticalAlignment:'center'};
 sheet.getRange(`A1:B${last.match(/[0-9]+/)[0]}`).format.columnWidth=2;
 sheet.getRange(`C1:${last}`).format.columnWidth=17;
 val(s,'C2',title);sheet.getRange('C2').format.font={name:'Arial',size:15,bold:true,color:C.ink};sheet.getRange('C2').format.rowHeight=29;
 sheet.getRange('C3:L3').format.borders={bottom:{style:'thin',color:C.line}};
 if(s!=='Допущения'){val(s,'C4','Сценарий:');form(s,'D4',"='Допущения'!F4");sheet.getRange('D4').format.font.color=C.green;}
 sheet.freezePanes.freezeRows(6);
}
setup('Итоги','M47','People. Полное внедрение');
setup('Допущения','O85','Редактируемые допущения и переключатели');
setup('Параметры','S52','Параметры выбранного внедрения');
setup('Выгоды','P35','Выгоды по операциям и ролям');
setup('Месяцы','AQ69','Помесячный расчёт M0–M60, руб.');
setup('Сравнение','Q35','Четыре масштаба. Горизонты 36 и 60 месяцев');
setup('Потоки сравнения','AQ800','Месячные потоки вариантов, 60 месяцев');
setup('Работы','Y140','WBS, зависимости, труд и денежная доля');
setup('Эксплуатация','N700','Ресурсы и распределённые затраты');
setup('Проверки','J30','Контроль расчётных связей');
sh['Итоги'].tabColor=C.ink;sh['Допущения'].tabColor='#7F9DB3';

// One authoritative selector set. Scenario text is also the comparison scenario.
const S='Допущения';
sh[S].getRange('C1:C85').format.columnWidth=43;
sh[S].getRange('D1:D85').format.columnWidth=19;
val(S,'C4','Штат');val(S,'D4',450);val(S,'E4','Сценарий');val(S,'F4','base');val(S,'G4','Вариант');val(S,'H4','reuse');val(S,'I4','Месяцы');val(S,'J4',60);
for(const cell of ['D4','F4','H4','J4'])input(S,cell);
for(const [cell,values] of [['D4',['450','1000','5000','10000']],['F4',['downside','base','upside']],['H4',['classic','ai','reuse']],['J4',['36','60']]])sh[S].getRange(cell).dataValidation={rule:{type:'list',values}};
val(S,'C6','Синие значения редактируются. Зелёные — связи листов.');
val(S,'C7','Все объёмы и времена — гипотезы до baseline.');
header(S,'C9:E9');sh[S].getRange('C9:E9').values=[['Глобальный параметр','Значение','Единица']];
const gl=[
 ['discount_annual','Реальная ставка дисконтирования','доля'],['cash_realization','Денежная реализация ёмкости','доля'],
 ['review_minutes_per_run','Проверка человеком на запуск','мин'],['review_rate','Ставка проверяющего','руб/ч'],
 ['agent_coverage','Доля релокаций с агентом','доля'],['extra_agent_minutes_saved','Дополнительная выгода агента','мин/запуск'],
 ['model_run_budget','Бюджет модели на запуск','руб'],['residual_error_probability','Вероятность остаточной ошибки','доля'],
 ['residual_error_loss','Ущерб одной ошибки','руб'],['employee_training_minutes','Обучение сотрудника','мин'],
 ['manager_training_minutes','Обучение руководителя','мин'],['manager_share','Доля руководителей','доля'],
 ['transition_employee_minutes','Переход сотрудника','мин'],['annual_joiner_share','Новые сотрудники ежегодно','доля'],
 ['training_cash_share','Денежная доля обучения/перехода','доля']];
const gr={};gl.forEach(([key,label,unit],i)=>{const r=10+i;gr[key]=r;sh[S].getRange(`C${r}:E${r}`).values=[[label,A[key],unit]];input(S,`D${r}`);sh[S].getRange(`D${r}`).setNumberFormat(unit==='доля'?pct:dec);});
const G=key=>`'Допущения'!$D$${gr[key]}`;
header(S,'H9:L9');sh[S].getRange('H9:L9').values=[['Драйвер','Активно','downside','base','upside']];
const sc=[['benefit_factor','Множитель выгоды'],['cost_factor','Множитель затрат'],['duration_factor','Множитель срока'],['contingency','Резерв'],['relocation_case_rate','Релокаций на сотрудника в год']];
const sr={};sc.forEach(([key,label],i)=>{const r=10+i;sr[key]=r;val(S,`H${r}`,label);form(S,`I${r}`,`=IF(ISNUMBER(INDEX(J${r}:L${r},1,MATCH($F$4,$J$9:$L$9,0))),INDEX(J${r}:L${r},1,MATCH($F$4,$J$9:$L$9,0)),NA())`);sh[S].getRange(`J${r}:L${r}`).values=[Object.values(A.scenarios).map(c=>c[key])];input(S,`J${r}:L${r}`);sh[S].getRange(`I${r}:L${r}`).setNumberFormat(key==='contingency'||key==='relocation_case_rate'?pct:'0.00');});
sh[S].getRange('H1:H85').format.columnWidth=35;
const SC=key=>`'Допущения'!$I$${sr[key]}`;
header(S,'H18:J18');sh[S].getRange('H18:J18').values=[['Роль','Полная ставка, руб/ч','Денежная доля']];
const roles=Object.keys(A.role_rates),rr={};roles.forEach((role,i)=>{const r=19+i;rr[role]=r;sh[S].getRange(`H${r}:J${r}`).values=[[role,A.role_rates[role],A.role_cash_shares[role]]];input(S,`I${r}:J${r}`);sh[S].getRange(`I${r}`).setNumberFormat(num);sh[S].getRange(`J${r}`).setNumberFormat(pct);});
header(S,'C28:D28');sh[S].getRange('C28:D28').values=[['Ставки выгод, руб/ч','Значение']];
const br={};Object.entries(A.benefit_role_rates).forEach(([role,rate],i)=>{const r=29+i;br[role]=r;sh[S].getRange(`C${r}:D${r}`).values=[[role,rate]];input(S,`D${r}`);});
const BR=role=>`'Допущения'!$D$${br[role]}`;
const pkeys=['oncall_readiness','oncall_night_premium','licenses_monthly','external_upfront','prelaunch_cloud_fraction','expected_general_incident_loss_monthly','exit_external','ai_extra_cloud_monthly','reuse.weeks','reuse.cloud_share','reuse.platform_license_monthly','reuse.external_upfront','reuse.annual_external_and_major_update','reuse.oncall_share','reuse.exit_factor'];
const plabel=['Готовность on-call, руб/мес','Доплата ночью, руб/мес','Лицензии, руб/мес','Внешние работы, руб/M0','Облако до запуска, доля','Остаточный ущерб, руб/мес','Выход: услуги, руб','AI: extra cloud, руб/мес','A3: длительность, нед','A3: распределение cloud','A3: лицензия, руб/мес','A3: внешние работы, руб','A3: annual services, руб','A3: распределение on-call','A3: доля затрат выхода'];
header(S,'H34:L34');sh[S].getRange('H34:L34').values=[['Параметр масштаба',450,1000,5000,10000]];
const pr={};pkeys.forEach((key,i)=>{const r=35+i;pr[key]=r;val(S,`H${r}`,plabel[i]);Object.keys(A.profiles).forEach((n,j)=>{const v=key.startsWith('reuse.')?A.profiles[n].reuse[key.slice(6)]:A.profiles[n][key];val(S,`${col(9+j)}${r}`,v);input(S,`${col(9+j)}${r}`);});});
const P=(n,key)=>`'Допущения'!$${col(9+Object.keys(A.profiles).indexOf(String(n)))}$${pr[key]}`;
val(S,'C35','Конвенции модели');
const convention=[['Месяцев в году',12],['Недель в году',52],['Минут в часе',60],['OCR страниц на запуск',6],['OCR бюджет, руб/страница',1],['Adoption M1–M3 live',0.5],['Adoption M4–M12 live',0.8],['Adoption M13–M24 live',0.95],['Adoption после M24 live',1]];
convention.forEach(([label,v],i)=>{const r=36+i;sh[S].getRange(`C${r}:D${r}`).values=[[label,v]];input(S,`D${r}`);});
const K=i=>`'Допущения'!$D$${36+i}`;
val(S,'C48','A3 условен: оплаченная платформа и fit-gap.');
val(S,'C49','Лицензии, cloud и support распределены в TCO.');
val(S,'C50','Ёмкость сотрудников не равна денежной экономии.');
val(S,'C52','M0 — весь бюджет проекта с резервом.');
val(S,'C53','Годовые затраты — после каждых 12 live-месяцев.');
val(S,'C54','Выход начисляется ровно в M36 или M60.');
val(S,'C56','Источник: stage3/model/assumptions.json');
val(S,'C57','Тарифы: stage3/research/rollout-pricing.json');
val(S,'C58','WBS: stage3/operations/rollout-workloads.json');
val(S,'C60','Налоги/возврат НДС и инфляция не моделируются.');
val(S,'C61','Облако: цены с НДС; объёмы ресурсов — гипотезы.');
val(S,'C62','OCR и модель: отдельный бюджет per-run.');
val(S,'C63','Они исключены из базовой cloud-корзины.');

// Benefits preserve source events, role boundaries and editable time assumptions.
const B='Выгоды';sh[B].getRange('C1:C35').format.columnWidth=30;
header(B,'C6:N6');sh[B].getRange('C6:N6').values=[['Сервис','Событий/сотр/год','Сотр, мин/событие','HR, мин/событие','Рук, мин/событие','Сотр, мин/год','HR, мин/год','Рук, мин/год','Выгода, руб/год','Граница','Статус','Источник']];
A.workplace_services.forEach((x,i)=>{const r=7+i;sh[B].getRange(`C${r}:G${r}`).values=[[x.service,x.events_employee_year,x.employee_minutes_saved_event,x.hr_minutes_saved_event,x.manager_minutes_saved_event]];input(B,`D${r}:G${r}`);form(B,`H${r}`,`=D${r}*E${r}`);form(B,`I${r}`,`=D${r}*F${r}`);form(B,`J${r}`,`=D${r}*G${r}`);form(B,`K${r}`,`=(H${r}*${BR('employee')}+I${r}*${BR('hr')}+J${r}*${BR('manager')})/${K(2)}`);sh[B].getRange(`L${r}:N${r}`).values=[[x.boundary,'Гипотеза до baseline','assumptions.json / workplace_services']];});
val(B,'C16','Итого на сотрудника в год');for(const c of ['D','H','I','J','K'])form(B,`${c}16`,`=SUM(${c}7:${c}14)`);
header(B,'C20:H20');sh[B].getRange('C20:H20').values=[['Роль релокации','AS-IS, мин','TO-BE, мин','Ставка, руб/ч','Сэкономлено, мин','Выгода, руб/кейс']];
A.process.forEach((x,i)=>{const r=21+i;sh[B].getRange(`C${r}:F${r}`).values=[[x.role,x.as_is_minutes,x.to_be_minutes,x.rate]];input(B,`D${r}:F${r}`);form(B,`G${r}`,`=D${r}-E${r}`);form(B,`H${r}`,`=G${r}/${K(2)}*F${r}`);});
val(B,'C27','Итого на релокацию');form(B,'G27','=SUM(G21:G25)');form(B,'H27','=SUM(H21:H25)');
val(B,'C30','Суммируются рабочие минуты ролей, не календарное ожидание.');val(B,'C31','Учебное время и эффект полученного навыка не входят в выгоду.');val(B,'C33','Источник: assumptions.json / process, workplace_services.');
sh[B].getRange('L1:L35').format.columnWidth=60;sh[B].getRange('M1:N35').format.columnWidth=30;sh[B].getRange('L7:N14').format.wrapText=true;sh[B].getRange('C7:N14').format.rowHeight=54;
sh[B].getRange('D7:K16').setNumberFormat(dec);sh[B].getRange('D21:H27').setNumberFormat(dec);

// Raw project tasks: all hours, rates and CPM relations remain native formulas.
const W='Работы';header(W,'C6:X6');sh[W].getRange('C6:X6').values=[['Штат','ID','Scope','Работа','Недели','Зависимости','Старт, нед','Финиш, нед',...roles,'Часы','Ресурс, руб','Деньги, руб']];
const wrows={},wrecords=[];let wr=7;
for(const [n,p] of Object.entries(A.profiles)){
 const byid={};wrows[n]=[];
 for(const t of [...p.project_tasks,{id:'RALL',scope:'reuse',name:'Fit-gap, конфигурация, UAT, rollout',weeks:p.reuse.weeks,depends:[],role_hours:p.reuse.project_role_hours}]){
  const r=wr++;byid[t.id]=r;wrows[n].push({r,scope:t.scope});wrecords.push({n,t,r});
  const taskName=Number(n)<=1000&&t.id==='C04'?'Production/staging, контейнеры, single-instance Postgres, CI/CD':t.name;
  sh[W].getRange(`C${r}:H${r}`).values=[[Number(n),t.id,t.scope,taskName,t.weeks,t.depends.join(', ')]];
  if(t.scope==='reuse')form(W,`G${r}`,`=${P(n,'reuse.weeks')}`);else input(W,`G${r}`);
  form(W,`I${r}`,t.depends.length?`=MAX(${t.depends.map(id=>`J${byid[id]}`).join(',')})`:'=0');form(W,`J${r}`,`=I${r}+G${r}`);
  sh[W].getRange(`K${r}:U${r}`).values=[roles.map(role=>t.role_hours[role]||0)];input(W,`K${r}:U${r}`);
  form(W,`V${r}`,`=SUM(K${r}:U${r})`);
  form(W,`W${r}`,`=${roles.map((role,i)=>`${col(11+i)}${r}*'Допущения'!$I$${rr[role]}`).join('+')}`);
  form(W,`X${r}`,`=${roles.map((role,i)=>`${col(11+i)}${r}*'Допущения'!$I$${rr[role]}*'Допущения'!$J$${rr[role]}`).join('+')}`);
 }
}
sh[W].getRange(`F1:F${wr}`).format.columnWidth=48;sh[W].getRange(`F7:F${wr-1}`).format.wrapText=true;sh[W].getRange(`C7:X${wr-1}`).format.rowHeight=40;sh[W].getRange(`K7:X${wr-1}`).setNumberFormat(num);val(W,`C${wr+2}`,'Источник: assumptions.json / profiles / project_tasks; полные ставки — допущения.');sh[W].freezePanes.freezeColumns(6);

// Operations are editable quantity × full rate × scale and separate cash shares.
const O='Эксплуатация';header(O,'C6:L6');sh[O].getRange('C6:L6').values=[['Штат','Группа','Ресурс / роль','Часы либо бюджет, руб','Руб/ч либо 1','Cash доля','Масштаб','Ресурс, руб','Деньги, руб','Основание']];
let or=7;const orecords=[];
function op(n,group,label,qty,role=null,scale=1,note='Сценарный объём'){
 const r=or++;orecords.push({n,group,label,r});sh[O].getRange(`C${r}:F${r}`).values=[[Number(n),group,label,qty]];input(O,`F${r}`);
 if(role){form(O,`G${r}`,`='Допущения'!$I$${rr[role]}`);form(O,`H${r}`,`='Допущения'!$J$${rr[role]}`);}else{val(O,`G${r}`,1);val(O,`H${r}`,1);input(O,`G${r}:H${r}`);}
 val(O,`I${r}`,scale);input(O,`I${r}`);form(O,`J${r}`,`=F${r}*G${r}*I${r}`);form(O,`K${r}`,`=J${r}*H${r}`);val(O,`L${r}`,note);return r;
}
for(const [n,p] of Object.entries(A.profiles)){
 for(const [key,v] of Object.entries(p.cloud_components))op(n,'cloud',key,v,null,1,'Тариф проверен; объём — гипотеза; цены с НДС');
 for(const [key,group] of [['monthly_core_role_hours','core'],['monthly_workplace_role_hours','workplace'],['monthly_ai_role_hours','ai']])for(const [role,h] of Object.entries(p[key]))op(n,group,role,h,role);
 for(const [role,h] of Object.entries(p.reuse.monthly_role_hours))op(n,'reuse',role,h,role,1,'Оплаченная распределённая доля платформы');
 for(const e of p.annual_events){const group=e.scope==='ai_increment'?'annual_ai':'annual';for(const [role,h] of Object.entries(e.role_hours))op(n,group,e.id+' '+role,h,role,e.scale_factor,e.name);if(e.cash_allowance_rub)op(n,group,e.id+' услуги',e.cash_allowance_rub,null,e.scale_factor,e.name);}
 for(const [role,h] of Object.entries(p.exit_role_hours))op(n,'exit',role,h,role);
 for(const [role,h] of Object.entries({developer:16,qa:12,devops:8,security:8}))op(n,'exit_ai',role,h,role);
}
sh[O].getRange(`D1:D${or}`).format.columnWidth=18;sh[O].getRange(`E1:E${or}`).format.columnWidth=32;sh[O].getRange(`L1:L${or}`).format.columnWidth=72;sh[O].getRange(`F7:K${or-1}`).setNumberFormat(dec);sh[O].getRange(`H7:H${or-1}`).setNumberFormat(pct);val(O,`C${or+2}`,'Источник: assumptions.json / profiles. Cash доли внутреннего труда не означают сокращение зарплат.');
val(O,`C${or+3}`,'Cloud строки — месячный бюджет из тарифной корзины, а не физические единицы. Трудовые строки — часы.');
header(O,`E${or+5}:H${or+5}`);sh[O].getRange(`E${or+5}:H${or+5}`).values=[['Публичный тариф','Цена, руб','Единица','Первичный источник']];
Object.entries(prices.unit_prices).forEach(([key,p],i)=>{const r=or+6+i;sh[O].getRange(`E${r}:H${r}`).values=[[key,p.amount,p.unit,p.url]];sh[O].getRange(`G${r}`).format.wrapText=true;sh[O].getRange(`E${r}:H${r}`).format.rowHeight=66;sh[O].getRange(`F${r}`).setNumberFormat('0.00000');});
const OS=(n,groups,cash=false)=>groups.map(group=>`SUMIFS('Эксплуатация'!$${cash?'K':'J'}$7:$${cash?'K':'J'}$${or-1},'Эксплуатация'!$C$7:$C$${or-1},${n},'Эксплуатация'!$D$7:$D$${or-1},"${group}")`).join('+');

// Coefficients built once for each scale/option; same active scenario everywhere.
const Q='Параметры';sh[Q].getRange('C1:C52').format.columnWidth=41;sh[Q].getRange('D1:D52').format.columnWidth=21;sh[Q].getRange('G1:G52').format.columnWidth=41;
const metrics=[['employees','Штат'],['is_ai','Применяется агент'],['weeks_base','CPM до сценария, недель'],['weeks','CPM с учётом сценария, недель'],['launch_month','Первый live-месяц'],['hours','Труд проекта, часов'],['labor_cost','Создание: ресурс труда, руб'],['cash_labor','Создание: cash труда, руб'],['external_upfront','Внешние работы M0, руб'],['employee_training_cost','Обучение участников: ресурс, руб'],['transition_cost','Переход участников: ресурс, руб'],['capex','Инвестиции M0: ресурс, руб'],['cash_capex','Инвестиции M0: cash, руб'],['cloud_monthly','Cloud live, руб/мес'],['licenses_monthly','Лицензии, руб/мес'],['oncall_monthly','Готовность on-call, руб/мес'],['support_monthly','Поддержка: ресурс, руб/мес'],['cash_support','Поддержка: cash, руб/мес'],['general_risk','Остаточный ущерб, руб/мес'],['annual_cost','Годовые работы: ресурс, руб'],['cash_annual','Годовые работы: cash, руб'],['exit_cost','Выход: ресурс, руб'],['cash_exit','Выход: cash, руб'],['workplace_value','8 HR-сервисов, руб/сотр/год'],['relocation_value','Релокация, руб/кейс'],['events','HR-событий на сотр/год'],['benefit_factor','Сценарный множитель выгоды'],['relocation_rate','Релокаций на сотр/год'],['prelaunch_fraction','Доля cloud до запуска'],['fixed_monthly','Ресурс fixed, руб/мес']];
const mr=Object.fromEntries(metrics.map(([key],i)=>[key,8+i]));
const profile=[];for(const n of Object.keys(A.profiles))for(const option of Object.keys(A.options))profile.push({n,option,c:col(8+profile.length)});
header(Q,'C6:D6');sh[Q].getRange('C6:D6').values=[['Выбранный параметр','Значение']];val(Q,'G6','Все масштабы и варианты');
metrics.forEach(([key,label])=>{val(Q,`C${mr[key]}`,label);val(Q,`G${mr[key]}`,label);form(Q,`D${mr[key]}`,`=INDEX(H${mr[key]}:S${mr[key]},1,MATCH('Допущения'!$D$4&'Допущения'!$H$4,$H$7:$S$7,0))`);});
for(const p of profile){const {n,option,c}=p;val(Q,`${c}7`,n+option);const f=key=>`${c}${mr[key]}`;const reuse=option==='reuse',ai=option==='ai';const selected=wrows[n].filter(x=>reuse?x.scope==='reuse':x.scope!=='reuse'&&(ai||x.scope!=='ai_increment'));
 const formulas={
 employees:`=${n}`,is_ai:`=${ai?1:0}`,weeks_base:`=MAX(${selected.map(x=>`'Работы'!J${x.r}`).join(',')})`,weeks:`=${f('weeks_base')}*${SC('duration_factor')}`,launch_month:`=ROUNDUP(${f('weeks')}/(${K(1)}/${K(0)}),0)+1`,hours:`=SUM(${selected.map(x=>`'Работы'!V${x.r}`).join(',')})`,
 labor_cost:`=SUM(${selected.map(x=>`'Работы'!W${x.r}`).join(',')})*${SC('cost_factor')}`,cash_labor:`=SUM(${selected.map(x=>`'Работы'!X${x.r}`).join(',')})*${SC('cost_factor')}`,external_upfront:`=${P(n,reuse?'reuse.external_upfront':'external_upfront')}*${SC('cost_factor')}`,
 employee_training_cost:`=${f('employees')}*(${G('employee_training_minutes')}/${K(2)}*${BR('employee')}+${G('manager_share')}*${G('manager_training_minutes')}/${K(2)}*${BR('manager')})`,transition_cost:`=${f('employees')}*${G('transition_employee_minutes')}/${K(2)}*${BR('employee')}`,
 capex:`=SUM(${f('labor_cost')},${f('external_upfront')},${f('employee_training_cost')},${f('transition_cost')})*(1+${SC('contingency')})`,cash_capex:`=(${f('cash_labor')}+${f('external_upfront')}+SUM(${f('employee_training_cost')},${f('transition_cost')})*${G('training_cash_share')})*(1+${SC('contingency')})`,
 cloud_monthly:`=(${OS(n,['cloud'])})*${reuse?P(n,'reuse.cloud_share'):1}*${SC('cost_factor')}${ai?'+'+P(n,'ai_extra_cloud_monthly')+'*'+SC('cost_factor'):''}`,licenses_monthly:`=(${P(n,'licenses_monthly')}${reuse?'+'+P(n,'reuse.platform_license_monthly'):''})*${SC('cost_factor')}`,oncall_monthly:`=(${P(n,'oncall_readiness')}+${P(n,'oncall_night_premium')})*${reuse?P(n,'reuse.oncall_share'):1}*${SC('cost_factor')}`,
 support_monthly:`=(${OS(n,reuse?['reuse']:['core','workplace',...(ai?['ai']:[])])})*${SC('cost_factor')}`,cash_support:`=(${OS(n,reuse?['reuse']:['core','workplace',...(ai?['ai']:[])],true)})*${SC('cost_factor')}`,general_risk:`=${P(n,'expected_general_incident_loss_monthly')}*${SC('cost_factor')}`,
 annual_cost:`=(${reuse?P(n,'reuse.annual_external_and_major_update'):OS(n,['annual',...(ai?['annual_ai']:[])])})*${SC('cost_factor')}+${f('employee_training_cost')}*${G('annual_joiner_share')}`,cash_annual:`=(${reuse?P(n,'reuse.annual_external_and_major_update'):OS(n,['annual',...(ai?['annual_ai']:[])],true)})*${SC('cost_factor')}+${f('employee_training_cost')}*${G('annual_joiner_share')}*${G('training_cash_share')}`,
 exit_cost:`=((${OS(n,['exit',...(ai?['exit_ai']:[])])})+${P(n,'exit_external')})*${reuse?P(n,'reuse.exit_factor'):1}*${SC('cost_factor')}`,cash_exit:`=((${OS(n,['exit',...(ai?['exit_ai']:[])],true)})+${P(n,'exit_external')})*${reuse?P(n,'reuse.exit_factor'):1}*${SC('cost_factor')}`,
 workplace_value:"='Выгоды'!K16",relocation_value:"='Выгоды'!H27",events:"='Выгоды'!D16",benefit_factor:`=${SC('benefit_factor')}`,relocation_rate:`=${SC('relocation_case_rate')}`,prelaunch_fraction:`=${P(n,'prelaunch_cloud_fraction')}`,fixed_monthly:`=SUM(${f('cloud_monthly')},${f('licenses_monthly')},${f('oncall_monthly')},${f('support_monthly')},${f('general_risk')})`};
 for(const [key,v] of Object.entries(formulas))form(Q,f(key),v);
}
sh[Q].getRange('D8:S37').setNumberFormat(num);
for(const r of [10,11,34]){sh[Q].getRange(`D${r}`).setNumberFormat('0.00');sh[Q].getRange(`H${r}:S${r}`).setNumberFormat('0.00');}
for(const r of [35,36]){sh[Q].getRange(`D${r}`).setNumberFormat(pct);sh[Q].getRange(`H${r}:S${r}`).setNumberFormat(pct);}
val(Q,'C40','A3 требует fit-gap восьми сервисов, ролей и документов.');val(Q,'C41','Весь распределённый труд, cloud и лицензии включены.');val(Q,'C43','Первый live-месяц = ROUNDUP(CPM / 4.333, 0) + 1.');

// All monthly fields match source model. Cash review is existing staff capacity.
const fields=['month','adoption','employee_months','relocations','workplace_operations','runs','benefit','cash_benefit','capex','cloud','licenses','support','oncall','prelaunch','annual_cost','general_risk','model_cost','ocr_cost','review_cost','ai_risk','exit_cost','cost','cash_cost','economic_cf','financial_cf','discount_factor','economic_pv','financial_pv','cost_pv','benefit_pv','cum_economic','cum_economic_pv','cum_financial','future_min_economic','future_min_pv','future_min_financial','cash_cost_pv','pb_economic','pb_pv','pb_cash'];
const labels=['Месяц','Внедрение','Сотр-месяцы','Релокации','HR-операции','AI-запуски','Выгода ресурс','Выгода cash','M0 ресурс','Cloud','Лицензии','Support ресурс','On-call','До запуска','Годовые ресурс','Ущерб общий','Модель','OCR','Review ресурс','Ущерб AI','Выход ресурс','Затраты ресурс','Затраты cash','CF ресурс','CF cash','DF','PV ресурс','PV cash','PV затрат','PV выгод','Накоплено ресурс','Накоплено PV','Накоплено cash','Мин. далее ресурс','Мин. далее PV','Мин. далее cash','PV cash затрат','Payback ресурс','Payback PV','Payback cash'];
const fc=Object.fromEntries(fields.map((f,i)=>[f,col(3+i)]));
const R=(s,field,r)=>`'${s}'!${fc[field]}${r}`;
function flow(s,start,pc,horizon){
 const p=key=>`'Параметры'!$${pc}$${mr[key]}`,end=start+60;let formulas=[];
 for(let m=0;m<=60;m++){
  const r=start+m,x=field=>`${fc[field]}${r}`,prev=field=>`${fc[field]}${r-1}`;
  const live=`AND(${x('month')}>=${p('launch_month')},${x('month')}<=${horizon})`,age=`(${x('month')}-${p('launch_month')}+1)`,active=`${x('month')}<=${horizon}`;
  const f={month:`=${m}`,adoption:`=IF(${live},IF(${age}<=3,${K(5)},IF(${age}<=12,${K(6)},IF(${age}<=24,${K(7)},${K(8)}))),0)`,employee_months:`=${p('employees')}*${x('adoption')}`,relocations:`=${x('employee_months')}*${p('relocation_rate')}/${K(0)}`,workplace_operations:`=${x('employee_months')}*${p('events')}/${K(0)}`,runs:`=${x('relocations')}*${G('agent_coverage')}*${p('is_ai')}`,
  benefit:`=(${x('employee_months')}*${p('workplace_value')}/${K(0)}+${x('relocations')}*${p('relocation_value')})*${p('benefit_factor')}+${x('runs')}*${G('extra_agent_minutes_saved')}*${G('review_rate')}/${K(2)}`,cash_benefit:`=${x('benefit')}*${G('cash_realization')}`,capex:m===0?`=${p('capex')}`:'=0',
  cloud:`=IF(${live},${p('cloud_monthly')},0)`,licenses:`=IF(${live},${p('licenses_monthly')},0)`,support:`=IF(${live},${p('support_monthly')},0)`,oncall:`=IF(${live},${p('oncall_monthly')},0)`,prelaunch:m===0?'=0':`=IF(AND(${x('month')}<${p('launch_month')},${active}),${p('cloud_monthly')}*${p('prelaunch_fraction')}+${p('licenses_monthly')},0)`,annual_cost:`=IF(AND(${live},MOD(${age},${K(0)})=0),${p('annual_cost')},0)`,general_risk:`=IF(${live},${p('general_risk')},0)`,model_cost:`=${x('runs')}*${G('model_run_budget')}`,ocr_cost:`=${x('runs')}*${K(3)}*${K(4)}`,review_cost:`=${x('runs')}*${G('review_minutes_per_run')}/${K(2)}*${G('review_rate')}`,ai_risk:`=${x('runs')}*${G('residual_error_probability')}*${G('residual_error_loss')}`,exit_cost:`=IF(${x('month')}=${horizon},${p('exit_cost')},0)`,cost:`=SUM(${x('capex')},${fc['cloud']}${r}:${fc['exit_cost']}${r})`,
  cash_cost:m===0?`=${p('cash_capex')}`:`=${x('prelaunch')}+IF(${live},SUM(${p('cloud_monthly')},${p('licenses_monthly')},${p('cash_support')},${p('oncall_monthly')},${p('general_risk')}),0)+IF(AND(${live},MOD(${age},${K(0)})=0),${p('cash_annual')},0)+SUM(${x('model_cost')},${x('ocr_cost')},${x('ai_risk')})+IF(${x('month')}=${horizon},${p('cash_exit')},0)`,economic_cf:`=${x('benefit')}-${x('cost')}`,financial_cf:`=${x('cash_benefit')}-${x('cash_cost')}`,discount_factor:`=(1+${G('discount_annual')})^(-${x('month')}/${K(0)})`,economic_pv:`=${x('economic_cf')}*${x('discount_factor')}`,financial_pv:`=${x('financial_cf')}*${x('discount_factor')}`,cost_pv:`=${x('cost')}*${x('discount_factor')}`,benefit_pv:`=${x('benefit')}*${x('discount_factor')}`,
  cum_economic:m===0?`=${x('economic_cf')}`:`=${prev('cum_economic')}+${x('economic_cf')}`,cum_economic_pv:m===0?`=${x('economic_pv')}`:`=${prev('cum_economic_pv')}+${x('economic_pv')}`,cum_financial:m===0?`=${x('financial_cf')}`:`=${prev('cum_financial')}+${x('financial_cf')}`,future_min_economic:`=MIN(${x('cum_economic')}:${fc.cum_economic}${end})`,future_min_pv:`=MIN(${x('cum_economic_pv')}:${fc.cum_economic_pv}${end})`,future_min_financial:`=MIN(${x('cum_financial')}:${fc.cum_financial}${end})`,cash_cost_pv:`=${x('cash_cost')}*${x('discount_factor')}`};
  for(const [key,cf,cum,future] of [['pb_economic','economic_cf','cum_economic','future_min_economic'],['pb_pv','economic_pv','cum_economic_pv','future_min_pv'],['pb_cash','financial_cf','cum_financial','future_min_financial']])f[key]=m===0?`=IF(${x(future)}>=0,0,"n.a.")`:`=IF(AND(${x(future)}>=0,${prev(cum)}<0),${x('month')}-1-${prev(cum)}/${x(cf)},"n.a.")`;
  if(m===0)for(const key of ['adoption','employee_months','relocations','workplace_operations','runs','benefit','cash_benefit','cloud','licenses','support','oncall','annual_cost','general_risk','model_cost','ocr_cost','review_cost','ai_risk','exit_cost'])f[key]='=0';
  formulas.push(fields.map(key=>f[key]));
 }
 sh[s].getRange(`C${start}:${col(2+fields.length)}${end}`).formulas=formulas;
 sh[s].getRange(`C${start}:${col(2+fields.length)}${end}`).setNumberFormat(num);sh[s].getRange(`C${start}:C${end}`).setNumberFormat('"M"0');sh[s].getRange(`D${start}:D${end}`).setNumberFormat(pct);sh[s].getRange(`E${start}:H${end}`).setNumberFormat(dec);sh[s].getRange(`${fc.discount_factor}${start}:${fc.discount_factor}${end}`).setNumberFormat('0.0000');sh[s].getRange(`${fc.pb_economic}${start}:${fc.pb_cash}${end}`).setNumberFormat(dec);
 return {s,start,end,pc,horizon};
}
header('Месяцы',`C6:${col(2+fields.length)}6`);sh['Месяцы'].getRange(`C6:${col(2+fields.length)}6`).values=[labels];
const active=flow('Месяцы',7,'D',"'Допущения'!$J$4");
const comparisons=[];
for(const [i,p] of profile.entries()){
 const start=8+i*65;val('Потоки сравнения',`C${start-2}`,`${p.n} сотрудников. ${p.option}. M0–M60.`);header('Потоки сравнения',`C${start-1}:${col(2+fields.length)}${start-1}`);sh['Потоки сравнения'].getRange(`C${start-1}:${col(2+fields.length)}${start-1}`).values=[labels];comparisons.push({...p,...flow('Потоки сравнения',start,p.c,'60')});
}

// Summaries use complete native monthly cash flows with exit at each horizon.
function summaryFormulas(schedule,horizon,pc,adjust=false){
 const {s,start}=schedule,end=start+horizon,p=key=>`'Параметры'!$${pc}$${mr[key]}`,sum=key=>`SUM('${s}'!${fc[key]}${start}:${fc[key]}${end})`,exit=adjust?`+${p('exit_cost')}`:'',cashexit=adjust?`+${p('cash_exit')}`:'',pvexit=adjust?`+${p('exit_cost')}*(1+${G('discount_annual')})^(-${horizon}/${K(0)})`:'',pvcashexit=adjust?`+${p('cash_exit')}*(1+${G('discount_annual')})^(-${horizon}/${K(0)})`:'';
 const tc=`(${sum('cost')}${exit})`,cc=`(${sum('cash_cost')}${cashexit})`,pvc=`(${sum('cost_pv')}${pvexit})`,pvcc=`(${sum('cash_cost_pv')}${pvcashexit})`,pvb=sum('benefit_pv'),benefit=sum('benefit');
 return {tco:`=${tc}`,cash_tco:`=${cc}`,benefit:`=${benefit}`,cash_benefit:`=${sum('cash_benefit')}`,economic_npv:`=${pvb}-${pvc}`,financial_npv:`=${sum('cash_benefit')}*0+${sum('financial_pv')}${adjust?'-'+pvcc+'+'+sum('cash_cost_pv'):''}`,economic_roi:`=(${benefit}-${tc})/${tc}`,economic_bcr:`=IF(${pvc}=0,"n.a.",${pvb}/${pvc})`,cost_per_employee_month:`=IF(${sum('employee_months')}=0,"n.a.",${tc}/${sum('employee_months')})`,cost_per_operation:`=IF((${sum('relocations')}+${sum('workplace_operations')})=0,"n.a.",${tc}/(${sum('relocations')}+${sum('workplace_operations')}))`,break_even_benefit_factor:`=IF(${pvb}=0,"n.a.",${pvc}/${pvb}*${p('benefit_factor')})`,cash_realization_to_break_even:`=IF(${pvb}=0,"n.a.",${pvcc}/${pvb})`};
}
const summaryKeys=['tco','cash_tco','benefit','economic_npv','financial_npv','economic_roi','economic_bcr','break_even_benefit_factor','cash_realization_to_break_even','cost_per_employee_month','cost_per_operation'];
const T='Сравнение';header(T,'C6:P6');sh[T].getRange('C6:P6').values=[['Штат','Вариант','Горизонт, мес','TCO ресурс, руб','TCO cash, руб','Выгоды ресурс, руб','NPV ресурс, руб','NPV cash, руб','ROI ресурс','BCR ресурс','Порог benefit factor','Порог cash realization','Руб/сотр-месяц','Руб/операцию']];
let tr=7;for(const schedule of comparisons)for(const h of [36,60]){const r=tr++;sh[T].getRange(`C${r}:E${r}`).values=[[Number(schedule.n),schedule.option,h]];const sf=summaryFormulas(schedule,h,schedule.c,h===36);summaryKeys.forEach((k,i)=>form(T,`${col(6+i)}${r}`,sf[k]));}
sh[T].getRange('F7:J30').setNumberFormat(num);sh[T].getRange('K7:K30').setNumberFormat(pct);sh[T].getRange('L7:M30').setNumberFormat('0.00');sh[T].getRange('N7:N30').setNumberFormat(pct);sh[T].getRange('O7:P30').setNumberFormat(dec);
for(const area of ['I7:J30'])sh[T].getRange(area).conditionalFormats.add('cellIs',{operator:'lessThan',formula:0,format:{font:{color:C.red}}});
val(T,'C33','A3: существующая оплаченная платформа + fit-gap. Расходы распределены полностью.');val(T,'C34','Порог cash realization >100% означает: одной монетизации текущей ёмкости недостаточно.');

// Active selected output. Numeric headline fields stay numeric.
const V='Итоги';sh[V].getRange('C1:C47').format.columnWidth=43;sh[V].getRange('D1:E47').format.columnWidth=21;
val(V,'C6','Выбранный контур');form(V,'D6',"='Допущения'!D4");form(V,'E6',"='Допущения'!H4");form(V,'F6',"='Допущения'!J4");val(V,'G6','месяцев от решения');
const outRows={capex:9,cash_capex:10,weeks:11,launch_month:12,tco:15,cash_tco:16,benefit:17,cash_benefit:18,economic_npv:21,financial_npv:22,economic_roi:23,economic_bcr:24,economic_payback_months:25,discounted_payback_months:26,financial_payback_months:27,break_even_benefit_factor:30,cash_realization_to_break_even:31,cost_per_employee_month:32,cost_per_operation:33};
const ol={capex:'Создание M0: ресурс, руб',cash_capex:'Создание M0: cash, руб',weeks:'План внедрения, недель',launch_month:'Первый live-месяц',tco:'Полный TCO: ресурс, руб',cash_tco:'Полный TCO: cash, руб',benefit:'Высвобождаемая ёмкость, руб',cash_benefit:'Подтверждённая cash-выгода, руб',economic_npv:'Экономический NPV, руб',financial_npv:'Финансовый NPV, руб',economic_roi:'Экономический ROI',economic_bcr:'Экономический BCR',economic_payback_months:'Устойчивая окупаемость, мес',discounted_payback_months:'Устойчивая PV-окупаемость, мес',financial_payback_months:'Устойчивая cash-окупаемость, мес',break_even_benefit_factor:'Порог множителя выгоды',cash_realization_to_break_even:'Доля cash для NPV=0',cost_per_employee_month:'Стоимость сотр-месяца, руб',cost_per_operation:'Стоимость операции, руб'};
// Dynamic horizon sums use INDEX to retain the selected native forecast.
const af=summaryFormulas(active,60,'D'); // inactive months beyond the selected horizon are zero
for(const [key,r] of Object.entries(outRows)){val(V,`C${r}`,ol[key]);if(mr[key])form(V,`D${r}`,`='Параметры'!D${mr[key]}`);else if(af[key])form(V,`D${r}`,af[key]);}
for(const [key,field] of [['economic_payback_months','pb_economic'],['discounted_payback_months','pb_pv'],['financial_payback_months','pb_cash']]){
 const range=`'Месяцы'!${fc[field]}7:${fc[field]}67`;
 form(V,`D${outRows[key]}`,`=IF(COUNT(${range})=0,"n.a.",MIN(${range}))`);
}
sh[V].getRange('D9:D33').setNumberFormat(num);for(const r of [11,25,26,27,32,33])sh[V].getRange(`D${r}`).setNumberFormat(dec);for(const r of [23,31])sh[V].getRange(`D${r}`).setNumberFormat(pct);sh[V].getRange('D24').setNumberFormat('0.00');sh[V].getRange('D30').setNumberFormat('0.00');
for(const r of [15,21,22,30,31]){sh[V].getRange(`C${r}:D${r}`).format.fill=C.pale;sh[V].getRange(`C${r}:D${r}`).format.font.bold=true;}
header(V,'H8:K8');sh[V].getRange('H8:K8').values=[['Горизонт','TCO ресурс','NPV ресурс','NPV cash']];
for(const [i,h] of [36,60].entries()){const r=9+i;val(V,`H${r}`,h);for(const [j,key] of ['tco','economic_npv','financial_npv'].entries()){const scCol=col(6+summaryKeys.indexOf(key));form(V,`${col(9+j)}${r}`,`=SUMIFS('Сравнение'!$${scCol}$7:$${scCol}$30,'Сравнение'!$C$7:$C$30,'Допущения'!$D$4,'Сравнение'!$D$7:$D$30,'Допущения'!$H$4,'Сравнение'!$E$7:$E$30,H${r})`);}}
sh[V].getRange('I9:K10').setNumberFormat(num);
val(V,'H13','Экономический NPV оценивает ёмкость.');val(V,'H14','Финансовый NPV учитывает только cash.');val(V,'H16','A3 — условный вариант.');val(V,'H17','Оплаченная платформа и 8 HR-сервисов');val(V,'H18','должны пройти fit-gap и договор.');val(V,'H20','36 и 60 месяцев включают свой выход.');
val(V,'C36','Принятие решения');form(V,'D36','=IF(D21>0,"Ресурсная выгода положительна","Ресурсный эффект не покрывает TCO")');
form(V,'D37','=IF(D22>0,"Cash NPV положителен","Cash NPV отрицателен")');
val(V,'C39','Порог выгоды — гипотеза для baseline, не цель для подгонки.');val(V,'C40','Зарплаты не превращаются в cash без подтверждённого отказа от расходов.');val(V,'C42','450/1000: 8x5. 5000/10000: оплаченная готовность P1, условия договора.');val(V,'C43','Удельные затраты: IT TCO / adopted сотр-месяцы или mixed операции.');val(V,'C44','Это не полная себестоимость бизнес-работы и не затраты AS-IS.');
sh[V].getRange('H1:H47').format.columnWidth=28;sh[V].freezePanes.unfreeze();

// Terminal checks: no upstream sheet depends on this tab.
const KSH='Проверки';sh[KSH].getRange('C1:C30').format.columnWidth=62;header(KSH,'C6:E6');sh[KSH].getRange('C6:E6').values=[['Проверка','Отклонение, руб','Допуск']];
const checks=[['TCO = сумма месяцев',"='Итоги'!D15-SUM('Месяцы'!X7:X67)"],['Экономический NPV = сумма PV',`='Итоги'!D21-SUM('Месяцы'!${fc.economic_pv}7:${fc.economic_pv}67)`],['Cash NPV = сумма PV',`='Итоги'!D22-SUM('Месяцы'!${fc.financial_pv}7:${fc.financial_pv}67)`],['Выход на выбранном горизонте',`=SUM('Месяцы'!${fc.exit_cost}7:${fc.exit_cost}67)-'Параметры'!D${mr.exit_cost}`],['M0 равен инвестициям',`='Месяцы'!${fc.capex}7-'Параметры'!D${mr.capex}`],['Cash-выгода = ресурс × cash realization',`=SUM('Месяцы'!${fc.cash_benefit}7:${fc.cash_benefit}67)-SUM('Месяцы'!${fc.benefit}7:${fc.benefit}67)*${G('cash_realization')}`]];
checks.forEach(([label,f],i)=>{let r=7+i;val(KSH,`C${r}`,label);form(KSH,`D${r}`,f);val(KSH,`E${r}`,0.01);});sh[KSH].getRange('D7:E12').setNumberFormat('0.00');sh[KSH].getRange('D7:D12').conditionalFormats.addCustom('ABS(D7)>E7',{fill:'#FCE8E6',font:{color:C.red,bold:true}});
sh[KSH].getRange('D7:D12').format.font.color=C.ink;
val(KSH,'C16','72 комбинации и месячные строки сверяются отдельно с Python.');val(KSH,'C17','Input tests выполняются с изменением ячеек и восстановлением входов.');val(KSH,'C19','В Excel используются обычные формулы. Нет макросов и внешних связей.');

// Recalculate and verify using the authoring engine; retain machine-readable evidence.
wb.recalculate();
console.log('BUILD_COMPLETE',names.length,'sheets',wr-7,'WBS rows',or-7,'operations rows');
const proof={schema:'4 scales x 3 scenarios x 3 options x 2 horizons',engine:'@oai/artifact-tool',cases:[],inputTests:[],renders:[],errors:[],maxAbsDifference:0};
function read(s,c){return sh[s].getRange(c).values[0][0];}
function compare(actual,want,label,tol=0.01){
 if(want===null){if(actual!=='n.a.'&&actual!==null)throw new Error(`${label}: expected n.a., got ${actual}`);return;}
 if(typeof actual!=='number'||!Number.isFinite(actual))throw new Error(`${label}: nonnumeric ${actual}`);
 const diff=Math.abs(actual-want);proof.maxAbsDifference=Math.max(proof.maxAbsDifference,diff);if(diff>tol)throw new Error(`${label}: ${actual} vs ${want}, diff ${diff}`);
}
function verifyCase(x){
 const key=[x.employees,x.scenario,x.option,x.horizon_months].join('/');
 for(const [metric,r] of Object.entries(outRows))compare(read(V,`D${r}`),x[metric],`${key} ${metric}`);
 let coefficients=0;for(const [metric,r] of Object.entries(mr))if(typeof x[metric]==='number'){compare(read(Q,`D${r}`),x[metric],`${key} coefficient ${metric}`);coefficients++;}
 const rows=sh['Месяцы'].getRange(`C7:${col(2+fields.length)}${7+x.horizon_months}`).values;
 for(let i=0;i<rows.length;i++)for(let j=0;j<30;j++)compare(rows[i][j],x.monthly[i][fields[j]],`${key} M${i} ${fields[j]}`);
 return {key,headlines:Object.keys(outRows).length,coefficients,monthlyRows:rows.length,monthlyFields:30,economicNpv:read(V,'D21'),financialNpv:read(V,'D22')};
}
for(const x of expected.cases){val(S,'D4',x.employees);val(S,'F4',x.scenario);val(S,'H4',x.option);val(S,'J4',x.horizon_months);proof.cases.push(verifyCase(x));}
console.log('VERIFIED_CASES',proof.cases.length);
val(S,'D4',450);val(S,'F4','base');val(S,'J4',60);
for(const test of expected.tests){
 val(S,'H4',test.result.option);let changes=[];
 if(test.key==='exit_zero'){
  for(const rec of orecords.filter(x=>x.n==='450'&&x.group==='exit'))changes.push([O,`F${rec.r}`,0]);changes.push([S,`${col(9)}${pr.exit_external}`,0]);
 }else if(test.key)changes.push([S,`D${gr[test.key]}`,test.value]);
 if(test.scenario_key)changes.push([S,`K${sr[test.scenario_key]}`,test.scenario_value]);
 const prior=changes.map(([s,c])=>read(s,c));changes.forEach(([s,c,v])=>val(s,c,v));
 proof.inputTests.push({name:test.name,...verifyCase(test.result)});changes.forEach(([s,c],i)=>val(s,c,prior[i]));
}
console.log('VERIFIED_INPUT_TESTS',proof.inputTests.length);
// Missing scenario drivers remain visible, while an unselected blank is harmless.
val(S,'H4','reuse');const originalDownside=read(S,'J10');sh[S].getRange('J10').clear({applyTo:'contents'});verifyCase(expected.cases.find(x=>x.employees===450&&x.scenario==='base'&&x.option==='reuse'&&x.horizon_months===60));val(S,'F4','downside');
const missingDriver=read(S,'I10');if(String(missingDriver)!=='#N/A')throw new Error('Blank active driver must be unavailable: '+missingDriver);
val(S,'J10',originalDownside);val(S,'F4','base');proof.inputBoundaries={unselectedBlank:'valid base unchanged',selectedBlank:'exposed #N/A',zeroBenefitFactor:'valid zero, no false division'};
// Required comparison table is recalculated, not a result snapshot.
for(const scenario of Object.keys(A.scenarios)){
 val(S,'F4',scenario);
 for(let i=0;i<comparisons.length;i++)for(const [j,h] of [36,60].entries()){
  const p=comparisons[i],x=expected.cases.find(x=>x.employees===Number(p.n)&&x.scenario===scenario&&x.option===p.option&&x.horizon_months===h),r=7+i*2+j;
  summaryKeys.forEach((key,k)=>compare(read(T,`${col(6+k)}${r}`),x[key],`Comparison ${p.n}/${scenario}/${p.option}/${h} ${key}`));
 }
}
val(S,'D4',450);val(S,'F4','base');val(S,'H4','reuse');val(S,'J4',60);wb.recalculate();
const inspection=await wb.inspect({kind:'table',range:'Итоги!C6:K33',include:'values,formulas',tableMaxRows:28,tableMaxCols:9,maxChars:7500});
await fs.writeFile(path.join(dir,'inspection.ndjson'),inspection.ndjson);
const errors=await wb.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:300},summary:'final formula error scan',maxChars:12000});
proof.errorScan=errors.ndjson;
if(/"value":"#|"text":"#/.test(errors.ndjson))throw new Error('Formula error scan failed: '+errors.ndjson);
const ranges={'Итоги':'C2:K43','Допущения':'C2:L31','Параметры':'C2:D43','Выгоды':'C2:K31','Месяцы':'C2:P23','Сравнение':'C2:N30','Потоки сравнения':'C2:P24','Работы':'C2:J23','Эксплуатация':'C2:K25','Проверки':'C2:E20'};
for(const [i,name] of names.entries()){
 const filename=`preview-${String(i+1).padStart(2,'0')}.png`,blob=await wb.render({sheetName:name,range:ranges[name],scale:1.5,format:'png'});
 await fs.writeFile(path.join(dir,filename),new Uint8Array(await blob.arrayBuffer()));proof.renders.push({sheet:name,range:ranges[name],file:filename});console.log('RENDERED',name);
}
const output=path.join(root,'report/People-Этап3-расчёты.xlsx');await fs.mkdir(path.dirname(output),{recursive:true});const book=await SpreadsheetFile.exportXlsx(wb);await book.save(output);
proof.output=output;proof.default={employees:450,scenario:'base',option:'reuse',horizon:60,economicNpv:read(V,'D21'),financialNpv:read(V,'D22')};
await fs.writeFile(path.join(dir,'verification.json'),JSON.stringify(proof,null,2));
console.log('EXPORTED',output,JSON.stringify(proof.default));
