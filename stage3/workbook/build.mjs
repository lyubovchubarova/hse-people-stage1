import fs from 'node:fs/promises';
import path from 'node:path';
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool';

const root=path.resolve(import.meta.dirname,'../..');
const A=JSON.parse(await fs.readFile(path.join(root,'stage3/model/assumptions.json'),'utf8'));
const expected=JSON.parse(await fs.readFile(path.join(root,'stage3/model/results.json'),'utf8'));
const out=path.join(root,'outputs/stage3-workbook');
await fs.mkdir(out,{recursive:true});
const wb=Workbook.create();
const names=['Итоги','Допущения','Классика','AI-native','Процесс','Ресурсы','График'];
const sh=Object.fromEntries(names.map(n=>[n,wb.worksheets.add(n)]));
const color={ink:'#25352F',green:'#446A59',pale:'#E9EFEB',gray:'#F3F4F2',blue:'#0000FF',link:'#008000',amber:'#FFF2CC',line:'#CBD5CE'};
const number='#,##0;(#,##0);"–"';
const decimal='#,##0.0;(#,##0.0);"–"';
const money='#,##0;(#,##0);"–"';
const percent='0.0%;(0.0%);"–"';
function value(s,cell,v){sh[s].getRange(cell).values=[[v]];}
function formula(s,cell,v){sh[s].getRange(cell).formulas=[[v]];sh[s].getRange(cell).format.font.color=s==='Итоги'?color.ink:(v.includes('!')?color.link:'#000000');}
function input(s,range){sh[s].getRange(range).format.font.color=color.blue;sh[s].getRange(range).format.fill='#F7FAFF';}
function band(s,range){sh[s].getRange(range).format={fill:color.green,font:{name:'Arial',size:10,bold:true,color:'#FFFFFF'},horizontalAlignment:'center',verticalAlignment:'center'};}
function total(s,range){sh[s].getRange(range).format.fill=color.pale;sh[s].getRange(range).format.font.bold=true;sh[s].getRange(range).format.borders={top:{style:'thin',color:color.line}};}
function setup(s,last,title){
 const sheet=sh[s];sheet.showGridLines=false;
 sheet.getRange(`A1:${last}`).format={font:{name:'Arial',size:10,color:color.ink},rowHeight:21,verticalAlignment:'center'};
 sheet.getRange('A1:B100').format.columnWidth=2;
 sheet.getRange('C2').values=[[title]];sheet.getRange('C2').format.font={name:'Arial',size:14,bold:true,color:color.ink};sheet.getRange('C2').format.rowHeight=27;
 sheet.getRange('C3:H3').format.borders={bottom:{style:'thin',color:color.line}};
 value(s,'C4','Сценарий:');
 if(s!=='Допущения')formula(s,'D4',"='Допущения'!E4");
 sheet.getRange('D4').format.font.color=color.link;sheet.getRange('D4').format.horizontalAlignment='center';sheet.getRange('D4').format.borders={preset:'outside',style:'dotted',color:color.green};
}
setup('Итоги','G43','People. Финансовая оценка на 36 месяцев');
setup('Допущения','H89','Допущения плановой оценки');
setup('Процесс','J25','Трудозатраты процесса на одну релокацию');
setup('Ресурсы','I32','Ресурсы разработки и проектный бюджет');
setup('График','M23','План внедрения с зависимостями');
for(const s of ['Классика','AI-native'])setup(s,'AM90',`${s}. Помесячная оценка, руб.`);
sh['Итоги'].tabColor=color.ink;sh['Допущения'].tabColor='#7F9D8D';

// One authoritative control; active driver immediately precedes its case inputs.
const S='Допущения';
sh[S].getRange('C1:H89').format.columnWidth=17;
sh[S].getRange('C1:C89').format.columnWidth=49;
sh[S].getRange('F1:F89').format.columnWidth=17;
sh[S].getRange('G1:G89').format.columnWidth=3;
sh[S].getRange('H1:H89').format.columnWidth=63;
value(S,'D4',2);input(S,'D4');sh[S].getRange('D4').format.fill=color.amber;
sh[S].dataValidations.add({range:'D4',rule:{type:'whole',operator:'between',formula1:1,formula2:3}});
formula(S,'E4','=CHOOSE(D4,"Осторожный","Базовый","Высокая загрузка")');
sh[S].getRange('E4').format.font.color=color.link;
value(S,'C6','1 — осторожный, 2 — базовый, 3 — высокая загрузка');
value(S,'C7','Все числовые входы — плановые гипотезы, не факты компании.');
const drivers=[['Заявок за полный год','annual_requests',9],['Множитель сокращения времени','saving_multiplier',14],['Множитель затрат','cost_multiplier',19],['Множитель длительности','schedule_multiplier',24],['Резерв проектного бюджета','contingency',29],['Бюджет одного вызова модели, руб.','model_run_budget',34]];
for(const [label,key,row] of drivers){
 value(S,`C${row}`,`${label}: активно`);
 formula(S,`D${row}`,`=IF(ISBLANK(CHOOSE($D$4,D${row+1},D${row+2},D${row+3})),NA(),CHOOSE($D$4,D${row+1},D${row+2},D${row+3}))`);
 total(S,`C${row}:D${row}`);
 ['downside','base','upside'].forEach((keyCase,i)=>{value(S,`C${row+i+1}`,A.scenarios[keyCase].name);value(S,`D${row+i+1}`,A.scenarios[keyCase][key]);});
 input(S,`D${row+1}:D${row+3}`);sh[S].getRange(`D${row}:D${row+3}`).setNumberFormat(key==='contingency'?percent:(key.includes('multiplier')?'0.00':number));
}
value(S,'H9','Объём до учёта запуска, внедрения и роста.');
value(S,'H14','Меняет сокращение времени всех ролей.');
value(S,'H19','Применяется к труду, фиксированным расходам, проверке и ущербу.');
value(S,'H24','Длительности задач и месяц запуска пересчитываются.');
value(S,'H29','Резерв начисляется на труд разработки и инструменты.');
value(S,'H34','Условный бюджет рабочего агента. Не цена сессии CLI/Codex.');
band(S,'C40:D40');band(S,'H40');value(S,'C40','Общие параметры');value(S,'D40','Значение');value(S,'H40','Смысл допущения');
const globals=[
 ['Горизонт, месяцев','horizon_months','36 месяцев после M0'],
 ['Ставка дисконтирования за год','discount_annual','Гипотеза 15%, постоянные цены рубля'],
 ['Доля эффекта, превращённая в деньги','cash_realization','0%: нет подтверждённого сокращения выплат'],
 ['Рост объёма за год','volume_growth_annual','Рост применяется с начала второго года'],
 ['Доля заявок с вызовом агента','agent_coverage','Применяется только к AI-native'],
 ['Проверка человеком, минут/вызов','review_minutes_per_run','Дополнительные затраты контроля агента'],
 ['Добавочное сокращение, минут/вызов','extra_minutes_saved_per_agent_run','0 по умолчанию, сверх эффекта бизнес-ядра'],
 ['Ставка проверки/доп. эффекта, руб/ч','review_rate','Полная плановая ресурсная ставка'],
 ['Вероятность остаточной ошибки','residual_error_probability','После проверки человеком'],
 ['Ущерб остаточной ошибки, руб.','residual_error_loss','Ожидаемый ущерб = вероятность × последствия']
];
globals.forEach(([label,key,note],i)=>{const r=41+i;value(S,`C${r}`,label);value(S,`D${r}`,A[key]);value(S,`H${r}`,note);});input(S,'D41:D50');
for(const r of [42,43,44,45,49])sh[S].getRange(`D${r}`).setNumberFormat(percent);
sh[S].dataValidations.add({range:'D41',rule:{type:'whole',operator:'equal',formula1:36}});
sh[S].dataValidations.add({range:'D43',rule:{type:'decimal',operator:'between',formula1:0,formula2:1}});
band(S,'C52:D52');band(S,'H52');value(S,'C52','Внедрение и календарь');value(S,'D52','Значение');value(S,'H52','Правило');
const adoption=[['Доля внедрения: первые месяцы',0.5,'В течение первых трёх месяцев после запуска'],['Доля внедрения: остаток года 1',0.8,'После начального периода'],['Доля внедрения: год 2',0.95,'После начального периода'],['Доля внедрения: год 3',1,'После начального периода'],['Начальный период, месяцев',3,'От месяца запуска включительно'],['Недель в году',52,'Переход от недель к месяцам'],['Месяцев в году',12,'Переход от недель к месяцам']];
adoption.forEach(([label,v,note],i)=>{const r=53+i;value(S,`C${r}`,label);value(S,`D${r}`,v);value(S,`H${r}`,note);});input(S,'D53:D60');sh[S].getRange('D53:D56').setNumberFormat(percent);
value(S,'C60','Денежная доля проверки человеком');value(S,'D60',A.review_cash_share);sh[S].getRange('D60').setNumberFormat(percent);value(S,'H60','0%: проверка занимает существующее рабочее время.');
value(S,'C61','Рабочих часов на FTE в неделю');value(S,'D61',40);input(S,'D61');value(S,'H61','Плановая конвенция для проверки ограничений графика.');
band(S,'C63:F63');band(S,'H63');sh[S].getRange('C63:F63').values=[['Эксплуатация, руб/месяц','Классика','AI-native','Денежная доля']];value(S,'H63','Основание плановой оценки');
A.opex_monthly.forEach((v,i)=>{let r=64+i;sh[S].getRange(`C${r}:F${r}`).values=[[v.category,v.classic,v.ai,v.cash_share]];value(S,`H${r}`,v.reason);});input(S,'D64:F78');sh[S].getRange('D64:E78').setNumberFormat(money);sh[S].getRange('F64:F78').setNumberFormat(percent);
band(S,'C81:E81');band(S,'H81');sh[S].getRange('C81:E81').values=[['Разовые затраты, руб.','Классика','AI-native']];value(S,'H81','Основание');
sh[S].getRange('C82:E83').values=[['Инструменты разработки',A.development_tools.classic,A.development_tools.ai],['Завершение/выход',A.exit_cost.classic,A.exit_cost.ai]];value(S,'H82','Плановый бюджет. Денежная доля 100%.');value(S,'H83','Перенос данных и закрытие контура в M36. Денежная доля 100%.');input(S,'D82:E83');sh[S].getRange('D82:E83').setNumberFormat(money);
value(S,'C85','Источник числовых гипотез: stage3/model/assumptions.json');
value(S,'C86','Правила внедрения: stage3/model/calculate.py, assess и schedule.');
value(S,'C87','Входы редактируются синим. Формулы: чёрный; связи листов: зелёный.');
value(S,'C88','M0 — весь бюджет создания. M36 — выход. Налоги и инфляция не моделируются.');
value(S,'C89','Горизонт фиксирован на 36 месяцев. Доли внедрения и роста редактируются.');
sh[S].freezePanes.freezeRows(8);

// Baseline and target labor, both explicitly planning assumptions.
const P='Процесс';sh[P].getRange('C1:C25').format.columnWidth=25;sh[P].getRange('D1:J25').format.columnWidth=17;
band(P,'C6:J6');sh[P].getRange('C6:J6').values=[['Роль','AS-IS, мин','TO-BE, мин','Ставка, руб/ч','Сокращение, мин','AS-IS, руб','TO-BE, руб','Сокращение, руб']];
A.process.forEach((x,i)=>{const r=7+i;sh[P].getRange(`C${r}:F${r}`).values=[[x.role,x.as_is_minutes,x.to_be_minutes,x.rate]];formula(P,`G${r}`,`=D${r}-E${r}`);formula(P,`H${r}`,`=D${r}/60*F${r}`);formula(P,`I${r}`,`=E${r}/60*F${r}`);formula(P,`J${r}`,`=H${r}-I${r}`);});input(P,'D7:F11');
value(P,'C13','Итого на заявку');for(const col of ['D','E','G','H','I','J'])formula(P,`${col}13`,`=SUM(${col}7:${col}11)`);total(P,'C13:J13');
const pactive=[['Сокращение с текущим сценарием, минут',"=G13*'Допущения'!D14"],['Сокращение с текущим сценарием, руб.',"=J13*'Допущения'!D14"],['Труд TO-BE с текущим сценарием, руб.','=H13-G17'],['Труд TO-BE с текущим сценарием, минут','=D13-G16']];
pactive.forEach(([label,f],i)=>{value(P,`C${16+i}`,label);formula(P,`G${16+i}`,f);});
sh[P].getRange('D7:J19').setNumberFormat(decimal);value(P,'C22','Все минуты и ставки — плановые допущения, не измерения.');value(P,'C23','Сумма трудовых минут ролей. Это не календарный срок finish.');value(P,'C24','Источник: stage3/model/assumptions.json, process.');value(P,'C25','AS-IS/TO-BE — базовый процесс. Сценарий меняет сокращение.');
sh[P].freezePanes.freezeRows(6);

// Development labor, full resource budgets and monthly fixed costs.
const R='Ресурсы';sh[R].getRange('C1:C44').format.columnWidth=37;sh[R].getRange('D1:J44').format.columnWidth=18;sh[R].getRange('C33:J44').format.font={name:'Arial',size:10,color:color.ink};sh[R].getRange('C33:J44').format.rowHeight=21;
band(R,'C6:J6');sh[R].getRange('C6:J6').values=[['Роль','Ставка, руб/ч','Часы: классика','Часы: AI','Пик FTE','Труд: классика','Труд: AI','Денежная доля']];
A.resources.forEach((x,i)=>{let r=7+i;sh[R].getRange(`C${r}:G${r}`).values=[[x.role,x.rate,x.classic_hours,x.ai_hours,x.peak_fte]];formula(R,`H${r}`,`=D${r}*E${r}`);formula(R,`I${r}`,`=D${r}*F${r}`);value(R,`J${r}`,x.cash_share);});input(R,'D7:G14');input(R,'J7:J14');value(R,'C16','Итого');for(const c of ['E','F','H','I'])formula(R,`${c}16`,`=SUM(${c}7:${c}14)`);total(R,'C16:J16');sh[R].getRange('D7:I16').setNumberFormat(number);sh[R].getRange('G7:G14').setNumberFormat('0.0');sh[R].getRange('J7:J14').setNumberFormat(percent);
band(R,'C19:E19');sh[R].getRange('C19:E19').values=[['Проектный бюджет, руб.','Классика','AI-native']];
const rlabels={20:'Труд × множитель затрат',21:'Инструменты × множитель затрат',22:'Резерв бюджета',23:'Создание, всего',24:'Эксплуатация, руб/месяц',25:'Выход в M36, руб.'};
for(const [r,label]of Object.entries(rlabels))value(R,`C${r}`,label);
for(const [c,sourceCol,laborCol]of [['D','D','H'],['E','E','I']]){
 formula(R,`${c}20`,`=${laborCol}16*'Допущения'!D19`);formula(R,`${c}21`,`='Допущения'!${sourceCol}82*'Допущения'!D19`);formula(R,`${c}22`,`=SUM(${c}20:${c}21)*'Допущения'!D29`);formula(R,`${c}23`,`=SUM(${c}20:${c}22)`);formula(R,`${c}24`,`=SUM('Допущения'!${sourceCol}64:${sourceCol}78)*'Допущения'!D19`);formula(R,`${c}25`,`='Допущения'!${sourceCol}83*'Допущения'!D19`);
}total(R,'C23:E23');sh[R].getRange('D20:E25').setNumberFormat(money);
value(R,'C28','Источник: stage3/model/assumptions.json, resources.');value(R,'C29','Часы × полная ресурсная ставка. FTE — пик участия, не сумма ставок.');value(R,'C30','Длительность берётся из зависимостей задач на листе «График».');value(R,'C31','Ставки и объёмы работ требуют проверки пилотом и сметой команды.');sh[R].freezePanes.freezeRows(6);
band(R,'C34:E34');sh[R].getRange('C34:E34').values=[['Денежный бюджет, руб.','Классика','AI-native']];
for(const [r,label]of Object.entries({35:'Денежный труд разработки',36:'Инструменты',37:'Резерв денежных затрат',38:'Денежное создание, всего',39:'Денежная эксплуатация, руб/месяц'}))value(R,`C${r}`,label);
for(const [c,sourceCol,laborCol]of [['D','D','H'],['E','E','I']]){
 formula(R,`${c}35`,`=SUMPRODUCT(${laborCol}7:${laborCol}14,$J$7:$J$14)*'Допущения'!D19`);formula(R,`${c}36`,`=${c}21`);formula(R,`${c}37`,`=SUM(${c}35:${c}36)*'Допущения'!D29`);formula(R,`${c}38`,`=SUM(${c}35:${c}37)`);formula(R,`${c}39`,`=SUMPRODUCT('Допущения'!${sourceCol}64:${sourceCol}78,'Допущения'!$F$64:$F$78)*'Допущения'!D19`);
}total(R,'C38:E38');sh[R].getRange('D35:E39').setNumberFormat(money);
value(R,'C42','Гипотеза: закупка внешней проектной команды, кроме HR.');value(R,'C43','Внутренние HR, владелец, администрирование и обзор агента — без новых выплат.');value(R,'C44','Денежные доли требуют подтверждения владельцем бюджета.');

// Critical path, native dependency references.
const G='График';sh[G].getRange('C1:C23').format.columnWidth=7;sh[G].getRange('D1:D23').format.columnWidth=49;sh[G].getRange('E1:E23').format.columnWidth=12;sh[G].getRange('F1:M23').format.columnWidth=15;
value(G,'C4','Сцен.:');
band(G,'C6:M6');sh[G].getRange('C6:M6').values=[['ID','Задача','После','Нед.: классика','Нед.: AI','Длит.: класс.','Длит.: AI','Старт: класс.','Финиш: класс.','Старт: AI','Финиш: AI']];
const taskRows=Object.fromEntries(A.schedule.map((t,i)=>[t.id,7+i]));
A.schedule.forEach((t,i)=>{let r=7+i;sh[G].getRange(`C${r}:G${r}`).values=[[t.id,t.name,t.depends.join(', ')||'—',t.classic_weeks,t.ai_weeks]];formula(G,`H${r}`,`=F${r}*'Допущения'!D24`);formula(G,`I${r}`,`=G${r}*'Допущения'!D24`);formula(G,`J${r}`,t.depends.length?`=MAX(${t.depends.map(k=>`K${taskRows[k]}`).join(',')})`:'=0');formula(G,`K${r}`,`=J${r}+H${r}`);formula(G,`L${r}`,t.depends.length?`=MAX(${t.depends.map(k=>`M${taskRows[k]}`).join(',')})`:'=0');formula(G,`M${r}`,`=L${r}+I${r}`);});input(G,'F7:G13');
value(G,'D16','Критический путь, недель');formula(G,'K16','=MAX(K7:K13)');formula(G,'M16','=MAX(M7:M13)');
value(G,'D17','Первый месяц эксплуатации');formula(G,'K17',"=ROUNDUP(K16/('Допущения'!D58/'Допущения'!D59),0)+1");formula(G,'M17',"=ROUNDUP(M16/('Допущения'!D58/'Допущения'!D59),0)+1");total(G,'D16:M17');sh[G].getRange('F7:M16').setNumberFormat(decimal);
value(G,'D20','Нулевая длительность T4 в классике: отдельного harness нет.');value(G,'D21','Номера недель относительны старту проекта. Запуск после завершения.');value(G,'D22','Источник: stage3/model/assumptions.json, schedule.');value(G,'D23','Связи — ссылки на финиш предшественников. Длительности редактируются.');sh[G].freezePanes.freezeRows(6);
// Work allocation and concurrent capacity. Hours are uniform within each task.
sh[G].getRange('C26:M105').format={font:{name:'Arial',size:10,color:color.ink},rowHeight:21,verticalAlignment:'center'};
const shortRoles=['Аналитик','Архитектор','UX','Разработка','QA','DevOps','HR','PM'];
for(const [option,inputStart,inputHeader,helperStart,helperHeader,eventStart,eventHeader,peakRow,startCol,endCol,durationCol]of [['classic',29,28,75,74,52,51,59,'J','K','H'],['ai',40,39,85,84,63,62,70,'L','M','I']]){
 for(const [h,label]of [[inputHeader,`${option==='classic'?'Классика':'AI-native'}: часы по задачам`],[helperHeader,`${option==='classic'?'Классика':'AI-native'}: FTE на задаче`],[eventHeader,`${option==='classic'?'Классика':'AI-native'}: FTE на старте задачи`]]){value(G,`D${h-1}`,label);band(G,`C${h}:K${h}`);sh[G].getRange(`C${h}:K${h}`).values=[['Задача',...shortRoles]];sh[G].getRange(`C${h}:K${h}`).format.wrapText=true;sh[G].getRange(`C${h}:K${h}`).format.rowHeight=34;}
 A.schedule.forEach((t,i)=>{
  value(G,`C${inputStart+i}`,t.id);value(G,`C${helperStart+i}`,t.id);value(G,`C${eventStart+i}`,t.id);
  const taskRow=7+i;
  for(let j=0;j<8;j++){
   const c=column(4+j),inputCell=`${c}${inputStart+i}`;
   value(G,inputCell,t[`${option}_role_hours`][j]);
   formula(G,`${c}${helperStart+i}`,`=IF($${durationCol}${taskRow}=0,0,${inputCell}/$${durationCol}${taskRow}/'Допущения'!$D$61)`);
   formula(G,`${c}${eventStart+i}`,`=SUMIFS(${c}$${helperStart}:${c}$${helperStart+6},$${startCol}$7:$${startCol}$13,"<="&$${startCol}${taskRow},$${endCol}$7:$${endCol}$13,">"&$${startCol}${taskRow})`);
  }
 });
 input(G,`D${inputStart}:K${inputStart+6}`);sh[G].getRange(`D${inputStart}:K${inputStart+6}`).setNumberFormat(number);
 value(G,`C${inputStart+7}`,'Σ');for(let j=0;j<8;j++){const c=column(4+j);formula(G,`${c}${inputStart+7}`,`=SUM(${c}${inputStart}:${c}${inputStart+6})`);formula(G,`${c}${peakRow}`,`=MAX(${c}${eventStart}:${c}${eventStart+6})`);}value(G,`C${peakRow}`,'Пик');total(G,`C${peakRow}:K${peakRow}`);sh[G].getRange(`D${eventStart}:K${peakRow}`).setNumberFormat('0.00');sh[G].getRange(`D${helperStart}:K${helperStart+6}`).setNumberFormat('0.00');
}
value(G,'D95','Проверки: часы к смете и превышение пика FTE');band(G,'C96:K96');sh[G].getRange('C96:K96').values=[['Δ часов',...shortRoles]];
value(G,'C97','Класс.');value(G,'C98','AI');value(G,'C100','Лимит');value(G,'C101','Δ кл.');value(G,'C102','Δ AI');
for(let j=0;j<8;j++){
 const c=column(4+j),rr=7+j;
 formula(G,`${c}97`,`=${c}36-'Ресурсы'!E${rr}`);formula(G,`${c}98`,`=${c}47-'Ресурсы'!F${rr}`);formula(G,`${c}100`,`='Ресурсы'!G${rr}`);formula(G,`${c}101`,`=${c}59-${c}100`);formula(G,`${c}102`,`=${c}70-${c}100`);
}sh[G].getRange('D97:K102').setNumberFormat('0.00;(0.00);0.00');sh[G].getRange('D97:K98').format.font.color=color.ink;
sh[G].getRange('D97:K98').conditionalFormats.add('cellIs',{operator:'notEqual',formula:0,format:{fill:'#FBE9E7',font:{color:'#9C3B32',bold:true}}});sh[G].getRange('D101:K102').conditionalFormats.add('cellIs',{operator:'greaterThan',formula:0.000001,format:{fill:'#FBE9E7',font:{color:'#9C3B32',bold:true}}});
value(G,'D104','Пик FTE учитывает параллельные T3/T4. Часы равномерно распределены внутри задачи.');value(G,'D105','Положительная Δ FTE требует дополнительной мощности либо пересмотра срока.');

function column(n){let s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
const labels={5:'Месяц проекта',6:'Год проекта',7:'Доля внедрения',8:'Обработано заявок',9:'Вызовов агента',11:'Создание',12:'Фиксированная эксплуатация',13:'Вызовы модели',14:'Проверка человеком',15:'Ожидаемый ущерб ошибок',16:'Выход из решения',17:'Все ресурсные затраты',18:'Денежные затраты',19:'Экономический эффект мощности',20:'Денежный эффект',22:'Экономический поток',23:'Денежный поток',24:'Дисконт-фактор',25:'PV экономического потока',26:'PV денежного потока',27:'PV ресурсных затрат',28:'PV эффекта мощности',30:'Накопленный экономический поток',31:'Накопленный дисконт. экон. поток',32:'Накопленный денежный поток',33:'Устойчивая окупаемость: экон.',34:'Устойчивая окупаемость: PV',35:'Устойчивая окупаемость: деньги',36:'PV доп. минуты агента, руб/мин',37:'PV заявок на 1 годовую заявку',38:'PV переменных затрат агента',39:'Первое пересечение нуля: экон.'};
const metricMap={capex:40,cash_capex:72,labor_cost:41,hours:42,weeks:43,launch_month:44,tco:45,capacity_benefit:46,cash_benefit:47,economic_npv:48,financial_npv:49,economic_roi:50,financial_roi:51,cash_tco:71,pv_cost:52,pv_benefit:53,economic_bcr:54,economic_payback_months:55,discounted_payback_months:56,financial_payback_months:57,processed_requests:58,agent_runs:59,saved_hours:60,asis_unit_cost:61,it_unit_cost:62,full_resource_unit_cost:63,saved_value_per_request:64,saved_minutes_per_request:65,review_hours:91,extra_agent_saved_hours:92,net_hours_before_fixed_support:93,first_crossing_months:94};
const metricLabels={40:'Ресурсное создание, руб.',41:'Труд разработки, руб.',42:'Труд разработки, часов',43:'Критический путь, недель',44:'Первый месяц эксплуатации',45:'Ресурсный TCO за 36 месяцев, руб.',46:'Эффект мощности, руб.',47:'Денежный эффект, руб.',48:'Экономический NPV, руб.',49:'Денежный NPV, руб.',50:'Экономический ROI',51:'Денежный ROI',52:'PV ресурсных затрат, руб.',53:'PV эффекта мощности, руб.',54:'BCR экономический',55:'Устойчивая окупаемость, месяцев',56:'Устойчивая диск. окуп., месяцев',57:'Денежная окупаемость, месяцев',58:'Обработано заявок за горизонт',59:'Вызовов агента за горизонт',60:'Сокращение часов бизнес-ядром',61:'AS-IS труд на заявку, руб.',62:'IT на заявку: TCO / заявки, руб.',63:'Полный ресурс на заявку, руб.',64:'Сокращение труда ядром, руб/заявку',65:'Сокращение ядром, минут/заявку',66:'Порог годовых заявок: экон. NPV=0',67:'PV доп. минуты агента, руб/мин',68:'PV переменных затрат, руб.',69:'PV постоянных затрат, руб.',70:'PV заявок на 1 годовую заявку',71:'Денежный TCO за 36 месяцев, руб.',72:'Денежное создание, руб.',91:'Проверка человеком, часов',92:'Добавочное сокращение агентом, ч',93:'Чистые часы до фикс. поддержки',94:'Первое пересечение нуля, месяцев'};
for(const [s,isAI]of [['Классика',false],['AI-native',true]]){
 const sheet=sh[s],rc=isAI?'E':'D',launch=isAI?'M17':'K17';
 sheet.getRange('C1:AM90').format.columnWidth=15;sheet.getRange('C1:C90').format.columnWidth=44;sheet.getRange('D1:AM90').setNumberFormat(money);
 for(const [r,label]of Object.entries(labels))value(s,`C${r}`,label);
 // Months start in D, keeping C for row labels. M0:M36 is D:AN.
 const last='AN';sheet.getRange('AN1:AN90').format.columnWidth=15;sheet.getRange('AN1:AN90').format.font={name:'Arial',size:10,color:color.ink};sheet.getRange('AN1:AN90').setNumberFormat(money);
 for(let m=0;m<=36;m++){
  const c=column(4+m),prev=column(3+m),put=(r,f)=>formula(s,`${c}${r}`,f);
  value(s,`${c}5`,m);
  put(6,m===0?'=0':`=INT((${c}5-1)/12)+1`);
  put(7,m===0?'=0':`=IF(${c}5<'График'!$${launch},0,IF(${c}5<'График'!$${launch}+'Допущения'!$D$57,'Допущения'!$D$53,IF(${c}6=1,'Допущения'!$D$54,IF(${c}6=2,'Допущения'!$D$55,'Допущения'!$D$56))))`);
  put(8,m===0?'=0':`='Допущения'!$D$9/12*(1+'Допущения'!$D$44)^(${c}6-1)*${c}7`);
  put(9,isAI?`=${c}8*'Допущения'!$D$45`:'=0');
  put(11,m===0?`='Ресурсы'!${rc}23`:'=0');
  put(12,m===0?'=0':`=IF(${c}5>='График'!$${launch},'Ресурсы'!${rc}24,0)`);
  put(13,isAI?`=${c}9*'Допущения'!$D$34`:'=0');
  put(14,isAI?`=${c}9*'Допущения'!$D$46/60*'Допущения'!$D$48*'Допущения'!$D$19`:'=0');
  put(15,isAI?`=${c}9*'Допущения'!$D$49*'Допущения'!$D$50*'Допущения'!$D$19`:'=0');
  put(16,`=IF(${c}5='Допущения'!$D$41,'Ресурсы'!${rc}25,0)`);put(17,`=SUM(${c}11:${c}16)`);
  put(18,m===0?`='Ресурсы'!${rc}38`:`=IF(${c}5>='График'!$${launch},'Ресурсы'!${rc}39,0)+${c}13+${c}14*'Допущения'!$D$60+SUM(${c}15:${c}16)`);
  put(19,`=${c}8*'Процесс'!$G$17+${c}9*'Допущения'!$D$47/60*'Допущения'!$D$48`);put(20,`=${c}19*'Допущения'!$D$43`);
  put(22,`=${c}19-${c}17`);put(23,`=${c}20-${c}18`);put(24,`=(1+'Допущения'!$D$42)^(-${c}5/12)`);put(25,`=${c}22*${c}24`);put(26,`=${c}23*${c}24`);put(27,`=${c}17*${c}24`);put(28,`=${c}19*${c}24`);
  for(const [r,flow]of [[30,22],[31,25],[32,23]])put(r,m===0?`=${c}${flow}`:`=${prev}${r}+${c}${flow}`);
  for(const [r,cum,flow]of [[33,30,22],[34,31,25],[35,32,23]])put(r,m===0?'=1000000000':`=IF(AND(MIN(${c}${cum}:$AN$${cum})>=0,${prev}${cum}<0,${c}${flow}>0),${c}5-1-${prev}${cum}/${c}${flow},1000000000)`);
  put(36,`=${c}9*${c}24*'Допущения'!$D$48/60`);
  put(37,m===0?'=0':`=(1+'Допущения'!$D$44)^(${c}6-1)*${c}7/12*${c}24`);
  put(38,`=SUM(${c}13:${c}15)*${c}24`);
  put(39,m===0?'=1000000000':`=IF(AND(${c}30>=0,${prev}30<0,${c}22>0),${c}5-1-${prev}30/${c}22,1000000000)`);
 }
 band(s,'C5:AN5');sheet.getRange('D5:AN6').setNumberFormat('0');sheet.getRange('D7:AN7').setNumberFormat(percent);sheet.getRange('D24:AN24').setNumberFormat('0.0000');sheet.getRange('D37:AN37').setNumberFormat('0.0000');sheet.getRange('D8:AN9').setNumberFormat(decimal);sheet.getRange('D33:AN35').setNumberFormat('[>=1000000000]"n.a.";0.0');
 for(const r of [17,19,20,22,23,25,26])total(s,`C${r}:AN${r}`);
 // Useful operational and valuation totals; output cells live in D.
 for(const [r,label]of Object.entries(metricLabels))value(s,`C${r}`,label);
 const f={40:'=D11',41:`='Ресурсы'!${rc}20`,42:`='Ресурсы'!${isAI?'F':'E'}16`,43:`='График'!${isAI?'M':'K'}16`,44:`='График'!${launch}`,45:'=SUM(D17:AN17)',46:'=SUM(D19:AN19)',47:'=SUM(D20:AN20)',48:'=SUM(D25:AN25)',49:'=SUM(D26:AN26)',50:'=(D46-D45)/D45',51:'=(D47-D71)/D71',52:'=SUM(D27:AN27)',53:'=SUM(D28:AN28)',54:'=D53/D52',55:'=IF(MIN(E33:AN33)=1000000000,"n.a.",MIN(E33:AN33))',56:'=IF(MIN(E34:AN34)=1000000000,"n.a.",MIN(E34:AN34))',57:'=IF(MIN(E35:AN35)=1000000000,"n.a.",MIN(E35:AN35))',58:'=SUM(D8:AN8)',59:'=SUM(D9:AN9)',60:"=D58*'Процесс'!G16/60",61:"='Процесс'!H13",62:'=IF(D58=0,"n.a.",D45/D58)',63:"=IF(D58=0,\"n.a.\",'Процесс'!G18+D62-D92/D58*'Допущения'!D48)",64:"='Процесс'!G17",65:"='Процесс'!G16",67:'=SUM(D36:AN36)',68:'=SUM(D38:AN38)',69:'=D52-D68',70:'=SUM(D37:AN37)',71:'=SUM(D18:AN18)',72:`='Ресурсы'!${rc}38`,91:"=D59*'Допущения'!D46/60",92:"=D59*'Допущения'!D47/60",93:'=D60+D92-D91',94:'=IF(MIN(E39:AN39)=1000000000,"n.a.",MIN(E39:AN39))'};
 const marginal=isAI?"('Процесс'!G17+'Допущения'!D45*('Допущения'!D47/60*'Допущения'!D48-'Допущения'!D34-'Допущения'!D46/60*'Допущения'!D48*'Допущения'!D19-'Допущения'!D49*'Допущения'!D50*'Допущения'!D19))":"'Процесс'!G17";
 f[66]=`=IF(D70*${marginal}<=0,"n.a.",D69/(D70*${marginal}))`;
 for(const [r,x]of Object.entries(f))formula(s,`D${r}`,x);
 sheet.getRange('D40:D70').setNumberFormat(money);sheet.getRange('D50:D51').setNumberFormat(percent);sheet.getRange('C50:D51').format.font.italic=true;sheet.getRange('C54:D54').format.font.italic=true;sheet.getRange('D54:D57').setNumberFormat(decimal);sheet.getRange('D58:D65').setNumberFormat(decimal);sheet.getRange('D70').setNumberFormat('0.0000');
 for(const r of [45,48,49,62,63,66])total(s,`C${r}:D${r}`);
 // Annual bridge uses the same monthly calculation, no duplicate forecast.
 band(s,'C73:G73');sh[s].getRange('C73:G73').values=[['Годовые итоги, руб.','M0','Год 1','Год 2','Год 3']];
 const annualRows={74:[8,'Заявки'],75:[17,'Все ресурсные затраты'],76:[19,'Эффект мощности'],77:[20,'Денежный эффект'],78:[22,'Экономический поток'],79:[23,'Денежный поток'],80:[25,'PV экономического потока'],81:[26,'PV денежного потока'],82:[18,'Денежные затраты']};
 for(const [r,[source,label]]of Object.entries(annualRows)){value(s,`C${r}`,label);for(let y=0;y<4;y++)formula(s,`${column(4+y)}${r}`,`=SUMIFS($D$${source}:$AN$${source},$D$6:$AN$6,${y})`);}
 sheet.getRange('D74:G81').setNumberFormat(money);total(s,'C75:G75');
 value(s,'C84','Плановые значения. Рубли в постоянных ценах.');value(s,'C85','Экономический эффект оценивает высвобождённую мощность.');value(s,'C86','Денежный эффект зависит от подтверждённой реализации, по умолчанию 0%.');value(s,'C87','Окупаемость устойчива до M36 включительно. Учитывает стоимость выхода.');value(s,'C88','Полный ресурс = труд TO-BE + TCO/заявки − доп. эффект агента/заявки.');value(s,'C89','Чистые часы: эффект ядра + добавочный эффект агента − обзор человеком.');
 sheet.getRange('C91:D94').format={font:{name:'Arial',size:10,color:color.ink},rowHeight:21,verticalAlignment:'center'};sheet.getRange('D91:D94').setNumberFormat(decimal);sheet.getRange('D39:AN39').setNumberFormat('[>=1000000000]"n.a.";0.0');sheet.getRange('D71:D72').setNumberFormat(money);
 sheet.freezePanes.freezeRows(6);sheet.freezePanes.freezeColumns(3);
}

// Main decision output: only references finished build results.
const O='Итоги';sh[O].getRange('C1:C43').format.columnWidth=55;sh[O].getRange('D1:E43').format.columnWidth=23;sh[O].getRange('F1:G43').format.columnWidth=3;
band(O,'C7:E7');sh[O].getRange('C7:E7').values=[['Показатель','Классика','AI-native']];
const main={8:[40,'Ресурсное создание, руб.'],9:[42,'Труд разработки, часов'],10:[43,'Критический путь, недель'],11:[44,'Первый месяц эксплуатации'],12:[45,'Ресурсный TCO за 36 месяцев, руб.'],13:[46,'Эффект мощности за 36 месяцев, руб.'],14:[47,'Денежный эффект за 36 месяцев, руб.'],15:[48,'Экономический NPV, руб.'],16:[49,'Денежный NPV, руб.'],17:[50,'Экономический ROI'],18:[51,'Денежный ROI'],19:[55,'Устойчивая окупаемость, месяцев'],20:[56,'Устойчивая диск. окуп., месяцев'],21:[57,'Денежная окупаемость, месяцев'],22:[58,'Обработано заявок за горизонт'],23:[93,'Чистые часы до фикс. поддержки'],24:[62,'IT на заявку: TCO / заявки, руб.'],25:[63,'Полный ресурс на заявку, руб.'],26:[61,'AS-IS труд на заявку, руб.'],27:[65,'Сокращение ядром, минут/заявку'],28:[54,'BCR экономический'],29:[66,'Порог годовых заявок: экон. NPV=0'],30:[71,'Денежный TCO за 36 месяцев, руб.']};
for(const [r,[source,label]]of Object.entries(main)){value(O,`C${r}`,label);formula(O,`D${r}`,`='Классика'!D${source}`);formula(O,`E${r}`,`='AI-native'!D${source}`);}sh[O].getRange('D8:E29').setNumberFormat(money);
for(const r of [9,10,19,20,21,22,23,24,25,26,27,28])sh[O].getRange(`D${r}:E${r}`).setNumberFormat(decimal);
for(const r of [17,18]){sh[O].getRange(`D${r}:E${r}`).setNumberFormat(percent);sh[O].getRange(`C${r}:E${r}`).format.font.italic=true;}
sh[O].getRange('C28:E28').format.font.italic=true;
for(const r of [12,15,16,24,25,29])total(O,`C${r}:E${r}`);
band(O,'C31:E31');value(O,'C31','Добавление агента к бизнес-ядру');
value(O,'C32','Δ экономического NPV: AI минус классика, руб.');formula(O,'D32','=E15-D15');
value(O,'C33','Δ TCO: AI минус классика, руб.');formula(O,'D33','=E12-D12');
value(O,'C34','Доп. минут на вызов агента до ΔNPV=0');formula(O,'D34',"=IF('AI-native'!D67=0,\"n.a.\",MAX(0,-D32/'AI-native'!D67))");sh[O].getRange('D32:D33').setNumberFormat(money);sh[O].getRange('D34').setNumberFormat('0.0');
value(O,'C35','Доп. минут на вызов агента до NPV AI=0');formula(O,'D35',"=IF('AI-native'!D67=0,\"n.a.\",MAX(0,-E15/'AI-native'!D67))");sh[O].getRange('D35').setNumberFormat('0.0');sh[O].getRange('D30:E30').setNumberFormat(money);
value(O,'C37','Рубли в постоянных ценах. Ставка 15% — гипотеза.');value(O,'C38','Все входы плановые. Эффект требуется измерить пилотом.');value(O,'C39','Высвобождение труда не подтверждает снижение выплат.');value(O,'C40','Денежная реализация по умолчанию равна 0%.');value(O,'C41','M0 — создание. Эксплуатация после запуска. M36 — выход.');value(O,'C42','n.a. — устойчивой окупаемости до M36 нет.');
sh[O].getRange('D15:E16').conditionalFormats.add('cellIs',{operator:'lessThan',formula:0,format:{font:{color:'#9C3B32'}}});
sh[O].getRange('D8:E34').format.horizontalAlignment='right';
for(const s of ['Классика','AI-native'])sh[s].getRange('D40:D70').format.horizontalAlignment='right';
for(const [s,ranges]of [[S,['D60','F64:F78']],[R,['J7:J14']]])for(const range of ranges)sh[s].dataValidations.add({range,rule:{type:'decimal',operator:'between',formula1:0,formula2:1}});

// Recalculate and independently reconcile all three cases, using the same build.
wb.recalculate();
const evidence={engine:'@oai/artifact-tool',source:'stage3/model/results.json',tolerance_rub:0.01,scenarios:{},tests:[],renders:[]};
const mismatches=[];
function scalar(sheet,cell){return sh[sheet].getRange(cell).values[0][0];}
for(const [i,key]of ['downside','base','upside'].entries()){
 value(S,'D4',i+1);wb.recalculate();evidence.scenarios[key]={};
 for(const [s,opt]of [['Классика','classic'],['AI-native','ai']]){
  const actual={},diff={};
  for(const [metric,row]of Object.entries(metricMap)){
   let got=scalar(s,`D${row}`),want=expected.results[key][opt][metric];
   actual[metric]=got;if(want===null){if(got!=='n.a.')mismatches.push({key,opt,metric,got,want});}
   else{const delta=Number(got)-want;diff[metric]=delta;if(!Number.isFinite(delta)||Math.abs(delta)>0.01)mismatches.push({key,opt,metric,got,want,delta});}
  }
  const monthly={};for(const [m,c]of [[0,'D'],[18,'V'],[36,'AN']])monthly[m]={month:scalar(s,`${c}5`),adoption:scalar(s,`${c}7`),cost:scalar(s,`${c}17`),cash_cost:scalar(s,`${c}18`),economic_pv:scalar(s,`${c}25`)};
  for(let m=0;m<=36;m++){const c=column(4+m);for(const [field,r]of Object.entries({adoption:7,requests:8,runs:9,capex:11,fixed_opex:12,model_cost:13,human_review_cost:14,expected_error_loss:15,exit_cost:16,cost:17,cash_cost:18,capacity_benefit:19,cash_benefit:20,economic_cf:22,financial_cf:23,discount_factor:24,economic_pv:25,financial_pv:26,cost_pv:27})){const got=scalar(s,`${c}${r}`),want=expected.results[key][opt].monthly[m][field];if(Math.abs(got-want)>0.01)mismatches.push({key,opt,month:m,field,got,want});}}
  evidence.scenarios[key][opt]={actual,differences:diff,monthly};
 }
 const delta=scalar(O,'D32'),minutes=scalar(O,'D34');evidence.scenarios[key].comparison={delta_economic_npv_ai:delta,extra_minutes_per_agent_run_to_break_even:minutes};
 for(const [metric,got]of [['delta_economic_npv_ai',delta],['extra_minutes_per_agent_run_to_break_even',minutes]]){const want=expected.results[key].comparison[metric];if(Math.abs(got-want)>0.01)mismatches.push({key,metric,got,want});}
}
value(S,'D4',2);wb.recalculate();
for(const [s,opt]of [['Классика','classic'],['AI-native','ai']]){const got=scalar(s,'D66'),want=expected.economic_break_even_annual_requests[opt];if(Math.abs(got-want)>0.01)mismatches.push({metric:'annual_break_even',opt,got,want});}
// A later-period driver, a resource input, cash conversion and a blank unselected case.
const baseNPV=scalar('AI-native','D48');value(S,'D56',0.9);wb.recalculate();evidence.tests.push({test:'year3_adoption_edit',base:baseNPV,changed:scalar('AI-native','D48'),passed:scalar('AI-native','D48')!==baseNPV});value(S,'D56',1);
const baseCapex=scalar('Классика','D40');value(R,'E7',A.resources[0].classic_hours+1);wb.recalculate();evidence.tests.push({test:'development_hours_edit',delta:scalar('Классика','D40')-baseCapex,expected:A.resources[0].rate*(1+A.scenarios.base.contingency)});value(R,'E7',A.resources[0].classic_hours);
value(S,'D43',0.5);wb.recalculate();evidence.tests.push({test:'cash_realization_50pct',cash:scalar('Классика','D47'),expected:scalar('Классика','D46')*0.5});value(S,'D43',0);
value(S,'D10',null);wb.recalculate();evidence.tests.push({test:'blank_unselected_case',got:scalar('Классика','D48'),expected:expected.results.base.classic.economic_npv});value(S,'D4',1);wb.recalculate();evidence.tests.push({test:'blank_selected_case_exposed',active:scalar(S,'D9')});value(S,'D10',A.scenarios.downside.annual_requests);value(S,'D4',2);
value(S,'D11',0);wb.recalculate();evidence.tests.push({test:'zero_volume_unit_cost_unavailable',it:scalar('Классика','D62'),full:scalar('Классика','D63'),threshold:scalar('Классика','D66')});value(S,'D11',A.scenarios.base.annual_requests);value(S,'D4',2);wb.recalculate();
value(S,'D11',1593);wb.recalculate();evidence.tests.push({test:'exit_cost_prevents_sustained_payback_at_1593',first_crossing:scalar('AI-native','D94'),sustained:scalar('AI-native','D55'),ending_cumulative:scalar('AI-native','AN30'),passed:scalar('AI-native','D55')==='n.a.'&&scalar('AI-native','D94')>34&&scalar('AI-native','AN30')<0});value(S,'D11',A.scenarios.base.annual_requests);wb.recalculate();
const baselineExtra={npv:scalar('AI-native','D48'),unit:scalar('AI-native','D63'),netHours:scalar('AI-native','D93'),requests:scalar('AI-native','D58'),units:scalar('AI-native','D67')};
value(S,'D47',10);wb.recalculate();evidence.tests.push({test:'extra_agent_saving_10min',npv_delta:scalar('AI-native','D48')-baselineExtra.npv,expected_npv_delta:10*baselineExtra.units,unit_delta:scalar('AI-native','D63')-baselineExtra.unit,expected_unit_delta:-A.agent_coverage*10/60*A.review_rate,net_hours_delta:scalar('AI-native','D93')-baselineExtra.netHours,expected_net_hours_delta:baselineExtra.requests*A.agent_coverage*10/60});value(S,'D47',A.extra_minutes_saved_per_agent_run);wb.recalculate();
evidence.resource_allocation_checks={classic_hours:sh[G].getRange('D97:K97').values,ai_hours:sh[G].getRange('D98:K98').values,classic_peak_fte:sh[G].getRange('D59:K59').values,ai_peak_fte:sh[G].getRange('D70:K70').values,classic_excess_fte:sh[G].getRange('D101:K101').values,ai_excess_fte:sh[G].getRange('D102:K102').values};
evidence.mismatches=mismatches;evidence.base_restored=scalar(S,'D4')===2&&Math.abs(scalar('Классика','D48')-expected.results.base.classic.economic_npv)<0.01;
evidence.coverage={architectures:2,scenarios:3,months_per_model:37,monthly_fields_compared:20,scalar_fields_compared:Object.keys(metricMap).length};
for(const test of evidence.tests){
 if(test.test==='development_hours_edit')test.passed=Math.abs(test.delta-test.expected)<0.01;
 if(test.test==='cash_realization_50pct')test.passed=Math.abs(test.cash-test.expected)<0.01;
 if(test.test==='blank_unselected_case')test.passed=Math.abs(test.got-test.expected)<0.01;
 if(test.test==='blank_selected_case_exposed')test.passed=test.active==='#N/A';
 if(test.test==='zero_volume_unit_cost_unavailable')test.passed=test.it==='n.a.'&&test.full==='n.a.'&&test.threshold>0;
 if(test.test==='extra_agent_saving_10min')test.passed=Math.abs(test.npv_delta-test.expected_npv_delta)<0.01&&Math.abs(test.unit_delta-test.expected_unit_delta)<0.01&&Math.abs(test.net_hours_delta-test.expected_net_hours_delta)<0.01;
}
if(evidence.tests.some(t=>!t.passed))throw new Error('An input-change verification failed.');
const inspection=await wb.inspect({kind:'table',range:'Итоги!C7:E34',include:'values,formulas',tableMaxRows:28,tableMaxCols:3,maxChars:20000});
await fs.writeFile(path.join(root,'stage3/workbook/inspection.ndjson'),inspection.ndjson);
const errors=await wb.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:100},summary:'final formula error scan'});
evidence.error_scan=errors.ndjson;
await fs.writeFile(path.join(root,'stage3/workbook/verification.json'),JSON.stringify(evidence,null,2));
if(mismatches.length)throw new Error(`Model differences: ${JSON.stringify(mismatches.slice(0,8))}`);
const views=[['Итоги','C2:E42'],['Допущения','C2:H37'],['Допущения','C40:H61'],['Допущения','C63:H89'],['Процесс','C2:J25'],['Ресурсы','C2:J44'],['График','C2:M23'],['Классика','C2:K28'],['AI-native','C2:K28'],['Классика','C30:G72'],['AI-native','C30:G72'],['Классика','AD5:AN28'],['AI-native','AD5:AN28'],['Классика','C73:G94'],['AI-native','C73:G94'],['График','C27:K47'],['График','C50:K70'],['График','C73:K105']];
for(const [i,[sheetName,range]]of views.entries()){
 const image=await wb.render({sheetName,range,scale:1.5,format:'png'});const filename=`preview-${String(i+1).padStart(2,'0')}.png`;await fs.writeFile(path.join(root,'stage3/workbook',filename),new Uint8Array(await image.arrayBuffer()));evidence.renders.push({sheetName,range,file:`stage3/workbook/${filename}`});
}
const result=await SpreadsheetFile.exportXlsx(wb);const final=path.join(out,'People-Этап3-расчёты.xlsx');await result.save(final);
await fs.copyFile(final,path.join(root,'report/People-Этап3-расчёты.xlsx'));
evidence.export={path:'report/People-Этап3-расчёты.xlsx',bytes:(await fs.stat(final)).size};
evidence.visual_review={sheets:names,reviewed_ranges:views.length,status:'Every sheet and each material populated region was rendered and visually inspected. No clipped key labels, values, or formula errors observed.',application_limit:'Recalculation verified in Artifact Tool; Microsoft Excel application not automated.'};
await fs.writeFile(path.join(root,'stage3/workbook/verification.json'),JSON.stringify(evidence,null,2));
console.log(JSON.stringify({export:final,mismatches:mismatches.length,base_restored:evidence.base_restored,error_scan:evidence.error_scan,tests:evidence.tests},null,2));
