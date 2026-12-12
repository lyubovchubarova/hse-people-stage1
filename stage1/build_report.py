"""Build the reviewed Stage 1 package from content.py and local UML sources."""
from pathlib import Path
import sys,json,csv,re,hashlib,subprocess,shutil
sys.path.insert(0,str(Path(__file__).parent))
import content as c
from formal_layout import HEADINGS,MAJORS,TERMS
from docx import Document
from docx.shared import Inches,Pt,RGBColor,Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH,WD_TAB_ALIGNMENT,WD_TAB_LEADER
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image
BASE=Path(__file__).parent;ROOT=BASE.parent;OUT=ROOT/'outputs/stage1-v2';OUT.mkdir(parents=True,exist_ok=True)
D=Document();s=D.sections[0];s.page_width=Cm(21);s.page_height=Cm(29.7)
s.top_margin=Cm(2);s.bottom_margin=Cm(2);s.left_margin=Cm(3);s.right_margin=Cm(1.5)
s.header_distance=Cm(1);s.footer_distance=Cm(1);s.different_first_page_header_footer=True
for name in ['Normal','Body Text','List Bullet','List Number']:
 t=D.styles[name];t.font.name='Times New Roman';t.font.size=Pt(12);t.font.color.rgb=RGBColor(0,0,0)
 t.paragraph_format.line_spacing=1.15;t.paragraph_format.space_after=Pt(6);t.paragraph_format.widow_control=True
 t.paragraph_format.alignment=WD_ALIGN_PARAGRAPH.JUSTIFY
 t.paragraph_format.first_line_indent=Cm(1.25)
for name,size in [('Title',16),('Subtitle',12),('Heading 1',14),('Heading 2',13),('Heading 3',12),('Caption',10.5)]:
 t=D.styles[name];t.font.name='Times New Roman';t.font.size=Pt(size);t.font.color.rgb=RGBColor(0,0,0)
 t.font.italic=False;t.font.bold=name not in ['Subtitle','Caption'];t.paragraph_format.first_line_indent=Cm(0)
 t.paragraph_format.keep_with_next=True;t.paragraph_format.space_before=Pt(10);t.paragraph_format.space_after=Pt(8)
for bb in list(D.styles.element.xpath('.//w:pBdr')):bb.getparent().remove(bb)
D.styles['Caption'].paragraph_format.keep_with_next=False
D.styles['Footer'].font.name='Times New Roman';D.styles['Footer'].font.size=Pt(10)
for styname in ['Normal','Title','Subtitle','Heading 1','Heading 2','Heading 3','Caption','Footer']:
 st=D.styles[styname];rp=st.element.get_or_add_rPr();rf=rp.find(qn('w:rFonts'))
 if rf is None:rf=OxmlElement('w:rFonts');rp.insert(0,rf)
 for key in list(rf.attrib):
  if key.endswith('Theme'):del rf.attrib[key]
 for key in ['ascii','hAnsi','eastAsia','cs']:rf.set(qn('w:'+key),'Times New Roman')

f=s.footer.paragraphs[0];f.alignment=WD_ALIGN_PARAGRAPH.CENTER;f.paragraph_format.first_line_indent=Cm(0)
fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');f._p.append(fld)
D.core_properties.author=c.AUTHOR;D.core_properties.title=c.TITLE;D.core_properties.subject='Кейс 11 Модель процессов и требования';D.core_properties.comments=''
for prop in list(D.core_properties._element):
 if prop.tag.rsplit('}',1)[-1] in {'created','modified','lastPrinted'}:D.core_properties._element.remove(prop)
PROSE=json.loads((BASE/'formal-prose.json').read_text())
TOC_ENTRIES=['Перечень сокращений и терминов']
for old,title in HEADINGS.items():
 key=title.split(' ',1)[0]
 if key in MAJORS and MAJORS[key] not in TOC_ENTRIES:TOC_ENTRIES.append(MAJORS[key])
 if title not in TOC_ENTRIES:TOC_ENTRIES.append(title)
BOOKMARKS={title:f'toc_{i:03d}' for i,title in enumerate(TOC_ENTRIES,1)}
TOC_PAGES=json.loads((BASE/'formal-toc.json').read_text()) if (BASE/'formal-toc.json').exists() else {}
SEEN=set();DRAWINGS=[];TABLES={}
MD=[]
def display_text(text):
 text=PROSE.get(str(text),str(text))
 def cite(match):
  ids=[int(x) for x in re.findall(r'S(\d+)',match.group())]
  retained=[n-5 for n in ids if n>5]
  return '['+'; '.join('S'+str(n) for n in retained)+']' if retained else ''
 text=re.sub(r'\[S\d+[^\]]*\]',cite,text)
 return re.sub(r' {2,}',' ',text).replace(' .','.').replace(' ,',',')
def p(text,style=None):
 text=display_text(text)
 MD.append(text+'\n');return D.add_paragraph(text,style)
def h(text,level=1):
 MD.append('#'*(level+2)+' '+text+'\n');return D.add_heading(text,min(level+1,3))
def bookmark(par,title):
 if title in SEEN:return
 SEEN.add(title);bid=list(BOOKMARKS).index(title)+1
 a=OxmlElement('w:bookmarkStart');a.set(qn('w:id'),str(bid));a.set(qn('w:name'),BOOKMARKS[title]);par._p.insert(0,a)
 z=OxmlElement('w:bookmarkEnd');z.set(qn('w:id'),str(bid));par._p.append(z)
def named_heading(text,break_before=False):
 level=2 if re.match(r'^\d+\.',text) else 1
 q=D.add_heading(text,level);q.paragraph_format.page_break_before=break_before;bookmark(q,text)
 MD.append('#'*(level+1)+' '+text+'\n');return q
def page(text):
 continued=text.endswith(' продолжение') or text=='21 Ограничения проверки и принятые компромиссы'
 old=text.removesuffix(' продолжение');title=HEADINGS.get(old,old)
 key=title.split(' ',1)[0]
 if key in MAJORS and MAJORS[key] not in SEEN:
  named_heading(MAJORS[key],True);return named_heading(title)
 if title in SEEN or continued:
  q=D.add_paragraph(title+' Продолжение','Heading 2');q.paragraph_format.page_break_before=True;return q
 return named_heading(title,True)
def bullets(xs):
 for x in xs:p(x,'List Bullet')
def table(head,rows,widths=None,size=9.0):
 widths=widths or [6.8/len(head)]*len(head)
 widths=[w*6.49/6.8 for w in widths];size=max(size,10.5)
 titles={
 'Сокращение или термин':'Сокращения и термины','Шаг':'Этапы процесса релокации','Документ':'Состав подписантов и порядок передачи документов','Поток':'Информационные потоки','Вариант':'Сравнение нотаций моделирования','Модель':'Состав моделей процесса','Условие':'Возвраты и условия переходов','Роль':'Роли пользователей','Артефакт':'Состав документов спецификации','Gate':'Контрольные точки согласования'}
 if head[:2]==['ID','Процесс']:title='Функциональные требования'
 elif head[0]=='EARS':title='Матрица трассируемости требований'
 elif head[:2]==['ID','Требование и приёмка']:title='Требования к помощнику'
 elif head[:2]==['ID','Требование задания']:title='Матрица соответствия требованиям задания'
 else:title=titles.get(head[0],'Сводные сведения')
 cont=title in TABLES
 if not cont:TABLES[title]=len(TABLES)+1
 label=('Продолжение таблицы '+str(TABLES[title])) if cont else ('Таблица '+str(TABLES[title])+' — '+title)
 cap=p(label,'Caption');cap.paragraph_format.first_line_indent=Cm(0);cap.alignment=WD_ALIGN_PARAGRAPH.LEFT;cap.paragraph_format.keep_with_next=True

 MD.extend(['| '+' | '.join(head)+' |','|'+'|'.join(['---']*len(head))+'|']+['| '+' | '.join(str(x).replace('\n','<br>') for x in r)+' |' for r in rows]+[''])
 t=D.add_table(rows=1,cols=len(head));t.autofit=False;t.alignment=WD_TABLE_ALIGNMENT.CENTER
 for col,w in zip(t.columns,widths):col.width=Inches(w)
 for i,v in enumerate(head):t.rows[0].cells[i].text=v
 rep=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(rep)
 for r in rows:
  cells=t.add_row().cells
  for i,v in enumerate(r):cells[i].text=str(v)
 for ri,r in enumerate(t.rows):
  cant=OxmlElement('w:cantSplit');r._tr.get_or_add_trPr().append(cant)
  for i,cell in enumerate(r.cells):
   cell.width=Inches(widths[i]);cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
   pr=cell._tc.get_or_add_tcPr();bd=OxmlElement('w:tcBorders')
   for edge in ['top','left','bottom','right']:
    el=OxmlElement('w:'+edge);el.set(qn('w:val'),'single');el.set(qn('w:sz'),'4');el.set(qn('w:color'),'D9D9D9');bd.append(el)
   pr.append(bd)
   mar=OxmlElement('w:tcMar')
   for edge in ['top','left','bottom','right']:
    el=OxmlElement('w:'+edge);el.set(qn('w:w'),'65');el.set(qn('w:type'),'dxa');mar.append(el)
   pr.append(mar)
   if ri==0:
    sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'F1F3F2');pr.append(sh)
   for par in cell.paragraphs:
    par.paragraph_format.space_after=Pt(3);par.paragraph_format.space_before=Pt(2);par.paragraph_format.line_spacing=1.0;par.paragraph_format.first_line_indent=Cm(0);par.alignment=WD_ALIGN_PARAGRAPH.LEFT
    for run in par.runs:run.font.name='Times New Roman';run.font.size=Pt(size);run.bold=ri==0
 p('').paragraph_format.space_after=Pt(0)
 return t

def diagram(title,stem,caption,maxh=8.5):
 page(title);file=BASE/'models'/f'{stem}.png'
 im=Image.open(file);w,hh=im.size;scale=min(6.44/w,maxh/hh)
 pp=D.add_paragraph();pp.paragraph_format.first_line_indent=Cm(0);pp.alignment=WD_ALIGN_PARAGRAPH.CENTER;pp.add_run().add_picture(str(file),width=Inches(w*scale),height=Inches(hh*scale))
 p('Рисунок '+str(len(DRAWINGS)+1)+' — '+caption,'Caption');DRAWINGS.append({'source':stem,'heading':HEADINGS.get(title,title),'caption':caption});MD.append(f'![{title}](models/{stem}.png)\n')

# Обложка рабочего отчёта
for text,sty in [
 ('PEOPLE','Title'),
 ('Портал сотрудника и сопровождение релокации','Title'),
 ('Рабочий отчёт','Subtitle'),
 ('Этап 1 · Процессы и требования','Subtitle'),
 ('Кейс 11 · HR-администрирование релокации сотрудников',None)]:
 q=p(text,sty);q.alignment=WD_ALIGN_PARAGRAPH.LEFT;q.paragraph_format.first_line_indent=Cm(0)
 q.paragraph_format.space_after=Pt(14)
 if text=='PEOPLE':q.paragraph_format.space_before=Pt(62)
 if text=='Рабочий отчёт':q.paragraph_format.space_before=Pt(22)
q=p(c.AUTHOR+'\nГруппа '+c.GROUP);q.alignment=WD_ALIGN_PARAGRAPH.LEFT;q.paragraph_format.first_line_indent=Cm(0);q.paragraph_format.space_before=Pt(58)
q=p('Проектирование информационно-управляющих систем\nМИЭМ НИУ ВШЭ · 2026');q.alignment=WD_ALIGN_PARAGRAPH.LEFT;q.paragraph_format.first_line_indent=Cm(0);q.paragraph_format.space_before=Pt(20)
# Содержание с проверенными номерами страниц и внутренними ссылками
q=D.add_paragraph('Содержание','Title');q.paragraph_format.page_break_before=True;q.alignment=WD_ALIGN_PARAGRAPH.CENTER
for title in TOC_ENTRIES:
 q=D.add_paragraph();q.paragraph_format.first_line_indent=Cm(0);q.paragraph_format.space_after=Pt(4);q.paragraph_format.line_spacing=1
 q.paragraph_format.tab_stops.add_tab_stop(Inches(6.43),WD_TAB_ALIGNMENT.RIGHT,WD_TAB_LEADER.DOTS)
 if re.match(r'^\d+\.',title):q.paragraph_format.left_indent=Cm(.6)
 link=OxmlElement('w:hyperlink');link.set(qn('w:anchor'),BOOKMARKS[title])
 rr=OxmlElement('w:r');rp=OxmlElement('w:rPr');ff=OxmlElement('w:rFonts');ff.set(qn('w:ascii'),'Times New Roman');ff.set(qn('w:hAnsi'),'Times New Roman');rp.append(ff)
 sz=OxmlElement('w:sz');sz.set(qn('w:val'),'23');rp.append(sz);rr.append(rp)
 t=OxmlElement('w:t');t.text=title;rr.append(t);rr.append(OxmlElement('w:tab'));n=OxmlElement('w:t');n.text=str(TOC_PAGES.get(title,'00'));rr.append(n);link.append(rr);q._p.append(link)
 MD.append(f'{title} — {TOC_PAGES.get(title,"00")}\n')
named_heading('Перечень сокращений и терминов',True)
table(['Сокращение или термин','Определение'],TERMS,[1.55,5.25],10.5)

page('1 Постановка задачи и границы')
p('Объект автоматизации — администрирование сопровождения релокации сотрудника либо продления срока переезда. Решение о самом переезде принято до начала процесса. Владелец — Группа Оплаты труда Центра HR-сервиса [S2, с. 14].')
p('Разрабатываемая система предназначена для сопровождения релокации в составе корпоративного портала сотрудника People. Сотрудник оформляет и уточняет заявку; ответственный принимающего дивизиона проверяет её и организует документы; HR готовит ДС; руководители выполняют предусмотренные подписи; сотрудник передаёт расходы бухгалтерии. Каждому участнику нужны свои задачи и доступ к актуальному комплекту.')
p('Проблема для проектирования — согласованность маршрута, текущей версии вложения и полномочий участников. В кейсе прямо требуется убедиться в корректной версии заявления [S2, с. 15]. Потери документов, фактические задержки и затраты предприятия не измерялись; это гипотезы для обследования, а не установленные результаты.')
h('Входы и выходы',2)
p('Входы — заявка на релокацию или продление, вложенное заявление, данные сотрудника и выбранного ответственного. Основание — упомянутое Положение о переезде работника; сам текст положения и действующие шаблоны не предоставлены. Выходы — дополнительное соглашение, авансовый отчёт и отчёт запрашиваемого вида и параметров [S2, с. 14].')
h('Объём версии',2)
p('Ядро — P1–P6 и R1–R3 исходного кейса. H1 предоставляет доступ и приглашения; H2 включает профиль, адаптацию и уведомления; H3 — HR-обращения. Это обеспечивающие сервисы оболочки по запросу пользователя, а не замена предметной области. Девятая роль admin администрирует членство и не получает кадровые подписи.')
p('Текущий контур: React/Vinext, Workers, D1 и R2; доверенная identity ChatGPT Sites сопоставляется сервером с membership. Это размещённая тестовая среда с синтетическими данными. Корпоративный OIDC/HRIS, email-рассылка, юридическая ЭП, выплаты и промышленная эксплуатация не реализованы [S3–S5].')
p('Граница этапа 1 — модель процессов и спецификация. Модули в матрице трассируемости являются будущими архитектурными элементами; архитектурная защита и агентный прототип относятся к этапу 2. ТЭО не заменяет проверку требований.')

page('2 Исходный процесс и документы')
table(['Шаг','Участник и результат'],[
 ['P1','Сотрудник заполняет заявление, вкладывает его, выбирает ответственного принимающего дивизиона и завершает оформление.'],
 ['P2','Ответственный проверяет и при необходимости исправляет заявку, возвращает вопросы сотруднику, прикладывает корректную версию и передаёт в HR. Сюда возвращаются вопросы HR.'],
 ['P3','Сотрудник читает комментарий, уточняет данные и продолжает либо отменяет заявку на этом шаге.'],
 ['P4','Сервисный центр готовит ДС по шаблону переезда или продления, задаёт вопросы ответственному и прикладывает заполненный документ.'],
 ['P5','Ответственный проверяет ДС, организует печать и нужные подписи, выдаёт экземпляр ДС сотруднику, хранит оригиналы и передаёт два подписанных скана бухгалтерии.'],
 ['P6','Сотрудник собирает оригиналы расходов, заполняет авансовый отчёт, подписывает его у нового руководителя, передаёт пакет бухгалтерии и завершает заявку.']],[.5,6.3],9.5)
p('As-is восстановлен по тексту кейса, без обследования предприятия. Кейс уже содержит заявку и кнопки процесса; утверждать, что всё ведётся по почте, оснований нет. M01–M02 сохраняют исходный маршрут [S2, с. 14–16].')
h('Матрица внешних подписей',2)
table(['Документ','Подписанты по кейсу','Фиксация и граница'],[
 ['Заявление','Линейный руководитель; HR-руководитель дивизиона; директор; сотрудник.','Ответственный организует подписи, сохраняет оригинал и передаёт подписанный скан бухгалтерии.'],
 ['Допсоглашение','Руководитель релоцируемого сотрудника; сотрудник.','Один экземпляр сотруднику; оригинал у ответственного; подписанный скан бухгалтерии.'],
 ['Авансовый отчёт','Новый руководитель.','Сотрудник передаёт подписанный отчёт и оригиналы подтверждений бухгалтерии.']],[1.25,2.4,3.15],9)
p('Совпадение руководителя сотрудника с old_manager требует уточнения. Три общих approvals текущего портала привязаны к версии agreement и не доказывают эту документную матрицу — G08. Электронные отметки отражают внешние действия и не создают юридической ЭП.')

page('3 Состав комплекта и информационные потоки')
p('Подтверждения расходов сохраняют исходный перечень: авиабилеты с посадочным талоном, железнодорожные билеты с посадочным купоном и другие проездные документы; фискальные чеки; подтверждения бронирования, включая ваучеры гостиницы и трансфера; договор найма; договор услуг поиска жилья; иные документы; заполненный авансовый отчёт. Конкретный состав зависит от понесённых расходов и неизвестного положения [S2, с. 15–16].')
p('В P5 ответственный сообщает сотруднику, что заявление и ДС направлены в бухгалтерию, и перечисляет документы, которые осталось передать. Текущий прототип не обеспечивает отдельный структурированный реестр оригиналов и обязательное полное сообщение по кейсу; это входит в G05 и приёмку FR07–FR08.')
table(['Поток','Откуда и куда','Реализация People v2'],[
 ['Заявление и ДС','Сотрудник → координатор → HR → участники подписания','Версии документов, stage ACL; общие approvals, документная матрица неполна.'],
 ['Подписанные сканы','Координатор → бухгалтерия','R2-вложения; файлы доступны по назначению и audience.'],
 ['Бумажные оригиналы','Координатор хранит; сотрудник передаёт расходы бухгалтерии','Внешние действия; общей educational-отметки недостаточно для реестра хранения.'],
 ['Оперативные таблицы','Владелец таблиц → сверка с данными ИУС → R1–R3','Требуются кейсом; импорт и правила сверки пока не реализованы — G04.'],
 ['Задачи и замечания','Текущее состояние → назначенный участник','Очередь и история; полный SLA/due_at пока требует настройки.']],[1.2,2.45,3.15],9)
p('Для Excel-потока целевой контракт должен установить владельца и версию файла, дату актуальности, employee_id, подразделение, период и сумму аренды, происхождение строки и правило разрешения конфликтов. Это проектируемый контракт, не содержимое полученной реальной таблицы. Ошибочные строки не должны молча заменять данные ИУС; необходимы протокол ошибок и решение ответственного.')
p('Резерв найма — расчёт планирования. Он не означает перечисление денег, одобрение выплаты или фактический расход. На пересечениях независимых заявок возможен двойной плановый учёт; правило требует рецензии G04.')

page('4 Выбор UML и CASE средства')
p('Выбрана UML 2.5.1: Activity показывает исполнителей, вопросы, исправления и документы; State уточняет допустимый порядок серверных действий. Нотация соответствует требованию UML/ARIS задания. Диаграммы поддерживаются текстовыми исходниками PlantUML, которые хранятся вместе со спецификацией [S1; S6; S7].')
table(['Вариант','Сильная сторона','Оценка для проекта'],[
 ['UML Activity и State','Процессные развилки вместе с явными состояниями приложения.','Выбран: понятен маршрут P1–P6 и непосредственно проверяется соответствие переходам.'],
 ['ARIS и EPC','Организационные и функциональные связи в общем репозитории моделей.','Допустимая альтернатива задания; для ограниченного кейса организационный репозиторий не требуется.'],
 ['BPMN','Сильная нотация сообщений, событий и процессов.','Полезная альтернатива, но результат задания явно указан как UML/ARIS; в комплекте используется UML.']],[1.45,2.45,2.9],9.5)
p('PlantUML выбран как текстовое CASE-средство: один исходник даёт PNG/SVG, виден diff, ID действия сохраняется в модели и матрице. Использована фиксированная версия 1.2026.8; PNG/SVG получены локально. Полноценная проверка бизнес-семантики и совместная работа владельцев слабее специализированного BPM-репозитория: успешная компиляция диаграммы не подтверждает правильность регламента.')
table(['Модель','Содержание и статус'],[
 ['M01 M02','As-is P1–P4 и P5–P6 строго по варианту 11; разделены для читаемости.'],
 ['M03 M04','Activity текущего People v2; исходники и отдельные рендеры в models, проектные дополнительные барьеры помечены.'],
 ['M05','State текущего маршрута, включая возвраты и терминальные исходы.'],
 ['M06','Обеспечивающий процесс доступа, приглашения и активации.'],
 ['M07','Целевой поток R1–R3 с обоими источниками данных; нереализованный Excel-поток явно обозначен.']],[1.1,5.7],9.5)
p('ID P1.1–P6.5 на M03/M04, H1.1–H1.8 на M06, R0.1–R3.1 на M07 и T.version на M05 связывают проверяемые действия с EARS. Исходные и целевые диаграммы не используются как свидетельство фактического внедрения.')

diagram('5 Исходная модель подачи и подготовки','as-is-entry','M01. Вариант 11, P1–P4. Возврат HR ведёт к проверке ответственным; исправление сотрудником и отмена сохраняются.',8.8)
diagram('6 Исходная модель подписей и передачи расходов','as-is-completion','M02. Вариант 11, P5–P6. Подписи различаются по документам. Дополнительного обязательного accounting approval в источнике нет [S2, с. 15–16].',8.8)
diagram('7 Машина состояний подачи и подготовки','state-entry','M05a. Из server/workflow.mjs. Подписи рёбер обозначают действия; точные ID команд и участники раскрыты в UML-исходнике и разделе 3.6. T.version действует для всех записей.',8.65)
diagram('7 Машина состояний согласований и расходов','state-completion','M05b. Продолжение M05a. Три согласования — разные назначенные участники; матрица подписей G08 открыта. Условия документов заданы E06–E08.',8.65)

page('8 Возвраты и отличия целевого выполнения')
p('Основная цепочка People v2: draft → coordinator_review → hr_preparation → coordinator_document_review → management_approvals → employee_signing → coordinator_signatures → expense_collection → advance_manager_review → accounting_review → employee_close → completed. Employee_revision и coordinator_questions обеспечивают уточнения; cancelled и completed терминальны.')
table(['Условие','Переход и участник','Источник или статус'],[
 ['Нужны сведения','coordinator_review → employee_revision → coordinator_review; координатор и сотрудник.','P2–P3 кейса. Отмена сотрудником в employee_revision.'],
 ['Вопрос HR','hr_preparation → coordinator_questions → hr_preparation; HR и координатор.','P4→P2 кейса; в прототипе выделен отдельный шаг ответа.'],
 ['Исправить ДС','coordinator_document_review → hr_preparation; координатор и HR.','P5→P4 кейса.'],
 ['Замечание руководителя','management_approvals → coordinator_review.','Проектная ветвь; обязательный комментарий.'],
 ['Новая версия заявления или ДС','Сброс approvals; из management_approvals → coordinator_document_review.','Проектный контроль целостности; позднее редактирование этих видов запрещено.'],
 ['Замечание бухгалтерии','accounting_review → expense_collection → advance_manager_review → accounting_review.','A02: дополнительный барьер подтверждения, отсутствующий в тексте P6.'],
 ['Продление','Собственный completed parent; новый период строго позже родителя.','A01: проектное условие; сам кейс его не задаёт.']],[1.45,3.1,2.25],9)
p('A01–A02 предлагаются для рецензии, а не объявляются согласованными изменениями предметной области. Для буквального соответствия кейсу требуется решение владельца: принять уточнения либо изменить серверный маршрут. Отмена в draft — дополнительное удобство прототипа; исходный кейс явно задаёт её в P3.')
p('Каждая бизнес-команда повторно проверяется сервером. Management approvals собираются независимо, переход открывается после третьего. Физические подписи, выдача экземпляра и оригиналы остаются человеческими действиями; корректность содержимого PDF не определяется по одному наличию файла.')

diagram('9 Предоставление доступа участникам','access','M06. H1–H3 — сервисы общей оболочки. Одна ссылка приглашения не предоставляет платформенный доступ к приватному Site. G01 и G02 остаются открыты.',8.5)
diagram('10 Формирование обязательной отчётности','reports','M07. R1–R3 сохраняют исходные отчёты. Внешняя оперативная таблица требуется кейсом; в текущей реализации этот поток отсутствует и включён в G04.',8.5)

page('11 Роли и персональные кабинеты')
table(['Роль','Рабочее место и полномочия'],[
 ['employee','Свои заявки, вопросы, документы и расходы; личные уведомления, адаптация, профиль и HR-обращения.'],
 ['coordinator','Назначенные заявки: проверка, вопросы, передача в HR, документы и сканы; отчёты только по назначенной области.'],
 ['hr','Назначенные заявки с подготовкой ДС; сотрудники и HR-обращения своего подразделения; выдача трёх разрешённых непривилегированных ролей.'],
 ['old_manager','Согласование назначенного комплекта; точная подпись ДС отдельно от заявления требует G08.'],
 ['new_manager','Подтверждение внешнего авансового отчёта только в назначенной заявке.'],
 ['hr_head','Назначенные согласования и отчёты в области своих reporting-назначений.'],
 ['director','Назначенное согласование заявления; сам по себе не имеет финансового отчёта.'],
 ['accounting','Назначенные подписанные сканы и расходы; получение пакета и возврат замечаний; отчёты по reporting-назначениям.'],
 ['admin','Членство, роли, аудит, обращения и маркированная песочница. Нет автоматического доступа к чужой релокации, файлам и /reports.']],[1.25,5.55],9.5)
p('Центр HR-сервиса источника соответствует hr и владельцу процесса; менеджер по управлению персоналом — организационное обозначение, не однозначная техническая роль. Его совмещение с coordinator/hr_head требуется уточнить. old_manager и «руководитель сотрудника» могут совпадать, но это допущение, а не дополнительная роль кейса.')
p('Общая роль членства определяет полномочия администрирования; доступ к релокации и документам определяется назначением в конкретной заявке. Administrator не становится подписантом из-за административной роли. Текущая roles.csv по reports для admin ошибочна; для этой версии приоритет имеет явно указанное фактическое правило, G04.')
p('Audience: неподписанные statement/agreement недоступны accounting; signed_statement/signed_agreement — employee/coordinator/hr/accounting; расходы — employee/coordinator/new_manager/accounting. Вид other доступен широкому кругу бизнес-участников; нужна классификация G05. API не раскрывает токены или auth subject через справочник.')

for i,items in enumerate([c.FR[:12],c.FR[12:]],1):
 page('12 Функциональные требования'+(' продолжение' if i==2 else ''))
 table(['ID','Процесс','Требование'],items,[.6,.8,5.4],9.2)
 p('FR описывают требуемое поведение. Наличие формулировки не означает её полную реализацию; статус задаётся EARS, реестром G и проверками. Процессы P1–P6/R1–R3 взяты из кейса; H1–H3 — из требований к порталу и его текущих контрактов.','Caption')

for start,end in [(0,2),(2,4),(4,6),(6,8),(8,10),(10,12),(12,15)]:
 page('13 EARS и критерии приёмки'+(' продолжение' if start else ''))
 if start==0:p('15 ключевых требований охватывают все пять шаблонов EARS. Ubiquitous — постоянное правило; Event-driven — событие; State-driven — состояние; Optional — наличие функции; Unwanted behaviour — нежелательное условие [S8]. Optional означает область продукта, а не существующий feature flag. Критерии обязательны, статус реализации дан отдельно.')
 for e in c.EARS[start:end]:
  h(e['id']+' '+e['type'],2);p(e['text'])
  for j,ac in enumerate(e['ac'],1):p(f"{e['id']}.{j} {ac}")
  p('Связь: '+', '.join(e['fr'])+'. Статус: '+e['status']+'.','Caption')

for i in [0,4,8]:
 page('14 Нефункциональные требования'+(' продолжение' if i else ''))
 if not i:p('Численные пороги ниже — проектные цели для согласования. Они не являются измеренными свойствами опубликованного портала. Результат локальных тестов прототипа: 22/22; Node SQLite с D1-подобным адаптером и in-memory R2 double [S4].')
 for ident,name,req,check in c.NFR[i:i+4]:
  h(ident+' '+name,2);p(req);p('Проверка: '+check)

page('15 Требования к помощнику и данным')
p('В текущем People v2 помощник — детерминированная функция assist с mode=rules и advisory_only=true. Она читает доступную карточку, checklist и метаданные документов. JSON tool_calls описывает три логических источника; это не подтверждение действующего MCP execution или модельного вызова. Семантический ИИ-компонент предусмотрен как отдельный фрагмент этапа 2, его требования задаются сейчас [S1; S4].')
table(['ID','Требование и приёмка'],c.AI,[.6,6.2],9.3)
p('Вход: минимальные разрешённые поля, status/version, IDs и виды доступных документов; для бинарных файлов — метаданные, без извлечения текста. Выход: mode, summary, missing, issues с source_ids, draft_comment и advisory_only. Для семантической модели текст может передаваться только после отдельного решения о данных; токены, реальные кадровые данные и недоступные документы не передаются.')
p('Текущий rules-помощник проверяет наличие видов и некоторые метаданные. Он не распознаёт сканы, не проверяет расходы по праву и не удостоверяет подлинность подписи. Отдельные прошлые model runs v1 не переносятся как доказательство качества v2. G06 открыт.')

page('16 KPI процессов и план измерения')
p('Владелец KPI — Группа Оплаты труда Центра HR-сервиса совместно с указанными ответственными. Все baseline неизвестны. Для сравнения фиксируются тип релокации, подразделение, состав расходов и период; изменения состава когорты отмечаются. После baseline выбираются достижимые цели и нужная выборка.')
for ident,name,formula,source,target in c.KPI[:3]:
 h(ident+' '+name,2);p(formula);p('Источник и владелец: '+source);p('Цель и ограничение: '+target)
page('16 KPI процессов продолжение')
for ident,name,formula,source,target in c.KPI[3:]:
 h(ident+' '+name,2);p(formula);p('Источник и владелец: '+source);p('Цель и ограничение: '+target)
p('Корректность резерва — отдельная контрольная метрика, а не KPI экономии: сумма отчёта должна совпадать с ручным эталоном до копейки. На каждый месяц берётся monthly_kopecks × days_overlap/month_days, затем дробные суммы месяцев одной заявки округляются half-up; итог — сумма по заявкам. Границы включительны [S4].')
p('Пример: 100 коп./месяц за 31 января–1 февраля 2027: 100/31 + 100/28 = 6,797… коп.; итог заявки 7 коп. Округление каждого месяца отдельно дало бы 3+4=7 в этом примере, но не является общим алгоритмом. Для 1 коп./месяц за 16 января–14 февраля: 16/31 +14/28=1,016… коп.; итог 1 коп., тогда как раздельное округление дало бы 2 коп. Эталоны и тест должны сохранять точный порядок округления.')
p('R1 — строки relocation и extension с пересечением периода. R2 — distinct employee_id внутри подразделения, отдельно request_count. R3 — плановый резерв. Сейчас draft включён, cancelled исключён, внешние таблицы не участвуют. Это параметры прототипа, требующие G04, а не подтверждённое число фактически переехавших людей.')

page('17 Матрица трассируемости')
p('Матрица связывает каждый EARS с конкретным действием модели и будущим модулем. Имена модулей — логические обязанности, а не требование микросервисов. Полные точные имена тестов и статусы сохранены в traceability.csv; ссылки на код — в portal-audit.md.')
node_map={
'E01':'M05 T.version; M06 H1.7','E02':'M05 T.version; M06 H1.2','E03':'M06 H1.1–H1.6','E04':'M03 P1.1–P1.2','E05':'M03 P2.2 P3.1–P3.3','E06':'M03 P4.1–P4.4; M04 P5.1–P5.2','E07':'M04 P5.3–P5.5','E08':'M04 P5.6–P6.5','E09':'M06 H1.1 H1.2 H1.7','E10':'M03 P1.1','E11':'M04 A1','E12':'M07 R0.1–R3.1','E13':'M05 T.version','E14':'M03 P1.1 P4.4; M04 P5.6 P6.1','E15':'M06 H1.5–H1.8 H2.1 H3.1'}
for start in [0,8]:
 if start:page('17 Матрица трассируемости продолжение')
 table(['EARS','Элемент процесса и модели','Будущий модуль','Состояние проверки'],[[e['id'],node_map[e['id']],e['architecture'].replace(' ','\n'),e['status']] for e in c.EARS[start:start+8]],[.6,1.55,2.15,2.5],8.9)
 p('Технический тест подтверждает только собственные assertions. Часть требований остаётся целевой из-за G01–G08. Успешный прогон не означает полную приёмку EARS и не заменяет рецензию.','Caption')

page('18 Constitution проекта')
p('Семь принципов и ограничений зафиксированы в constitution.md с YAML front matter и массивом principles; дополнительно экспортированы в constitution.json. Статус — proposed. Изменение принципа требует обновить затронутые требования, модели, проверки и журнал, затем получить решение на human-gate.')
for ident,name,text in c.PRINCIPLES:h(ident+' '+name,2);p(text)

page('19 SDD цикл и версии артефактов')
p('Работа со спецификацией строится по схеме Specify → согласование → Plan → согласование → Tasks. Используется ручной аналог GitHub Spec Kit, без запуска CLI [S1; S9].')
p('Требования хранятся в content.py. Из него собираются requirements.json, отчёт и матрица трассируемости. Файл spec/spec.md связывает требования с моделями. Чтобы документы не расходились, изменения сначала вносятся в общий источник.')
table(['Артефакт','Содержание и роль'],[
 ['spec/spec.md','Specify: границы, истории, допущения, ссылки на точные FR/EARS/NFR/KPI и модели; определения требований.'],
 ['spec/plan.md','Предварительный Plan: порядок согласования и устранения G, связь со следующей архитектурной работой.'],
 ['spec/tasks.md','Предварительные Tasks: ID, зависимости, EARS, проверяемый результат, состояние.'],
 ['sdd-journal.csv','Журнал решений и изменений: операция, исполнитель, затронутые артефакты, основание и статус согласования.'],
 ['traceability.csv','EARS → конкретный узел → модуль → тест и точный статус, без автоматического признания требования выполненным.']],[1.55,5.25],9.5)
table(['Gate','Требуемое решение','Текущий статус'],[
 ['G1-S','Рецензия спецификации после Specify.','Решение преподавателя не зафиксировано.'],
 ['G1-P','Рецензия Plan после G1-S.','Ожидает согласования; план предварительный.'],
 ['G1','Приёмка полного первого этапа.','Ожидает рецензирования.'],
 ['G2','Демо и защита архитектуры этапа 2.','Ожидает защиты на этапе 2.']],[.65,3.45,2.7],9)
p('Документы Plan/Tasks подготовлены до рецензирования спецификации и сохраняют предварительный статус. Следующая контрольная точка — согласование Specify.')

for start in [0,4]:
 page('20 Открытые вопросы и разрывы реализации'+(' продолжение' if start else ''))
 for ident,name,issue,req,action in c.GAPS[start:start+4]:
  h(ident+' '+name,2);p(issue);p('Связь: '+req+'. Следующее действие: '+action)
 if start==4:p('Неизвестны сроки обработки, правила замещения, хранение и удаление кадровых данных, корпоративные лимиты, допустимые шаблоны и порядок отзыва внешней подписи. Решения по ним должен дать владелец процесса и преподаватель; отсутствие ответа не является разрешением на произвольное правило.')

CHECKS=[
('A01','Модель UML/ARIS','M01–M07, .puml и PNG/SVG','Подготовлена; бизнес-согласование pending'),
('A02','Выбор нотации и CASE','Раздел 3.1\nUML и PlantUML\n1.2026.8','Обоснован; синтаксис моделей проверяется сборкой'),
('A03','Функциональные требования','FR01–FR23','Подготовлены; G01–G08 показывают неполную реализацию'),
('A04','KPI и нефункциональные требования','K1–K6, NFR01–NFR12','Формулы и проверки заданы; baseline и цели не измерены'),
('A05','10–15 EARS и приёмка','E01–E15, пять типов, критерии E##.#','15; критерии связаны с моделью и тестами'),
('A06','Требования к ИИ','AI01–AI05, данные, качество и fallback','Контракт задан; runtime LLM v2 отсутствует'),
('A07','5–7 принципов constitution','C1–C7, .md и JSON','7; машиночитаемые представления'),
('A08','Specify Plan Tasks','spec/spec.md plan.md tasks.md','Ручной аналог; Plan/Tasks preliminary'),
('A09','Матрица трассируемости','traceability.csv и раздел 6.1','EARS → узел → модуль → проверка'),
('A10','Рецензия спецификации','G1-S G1-P G1','pending; не подменена техническим тестом'),
('A11','Версионирование и источник истины','content.py, README, manifest','Локальный комплект версионируется; v1 сохранён'),
('A12','Журнал влияющих действий агента','sdd-journal.csv','Текущая подготовка фиксируется; старые события не выдумываются'),
('A13','Анализ ошибок ИИ 1–2 стр','Раздел 7','Краткий текст согласован автором; одна страница'),
('A14','Сохранение предметной области','P1–P6 и подписи\nДокументы и Excel\nR1–R3','В спецификации сохранены; G04/G08 требуют реализации/решения')]
page('21 Что ИИ агент сделал плохо и почему')
p('Агент слишком быстро перешёл от описания задачи к реализации и пропустил часть деталей. Например, объединил разные подписи документов в общее согласование и не учёл электронные таблицы как источник отчётности. Эти требования восстановлены в документации, но приложение ещё нужно доработать.')
p('Некоторые удобные для разработки ограничения агент добавил самостоятельно. Например, подтверждение бухгалтерии перед закрытием заявки. В кейсе такого условия нет, поэтому его нужно согласовать.')
p('Документация также отстала от приложения: портал уже изменился, а отчёт ещё описывал старый прототип. Пришлось заново сверить требования с кодом.')
p('Наконец, агент переоценил готовность результата. Успешные локальные тесты не подтверждают работу всей системы, а помощник по правилам ещё не является ИИ-агентом. План и прототип были подготовлены до рецензии преподавателя — это ускорило работу, но повысило риск развивать несогласованные решения.')

page('23 Источники и воспроизводимость')
SOURCES=[
('S6','OMG UML 2.5.1','https://www.omg.org/spec/UML/2.5.1/ — выбранная спецификация нотации.'),
('S7','PlantUML','https://plantuml.com/activity-diagram-beta и /state-diagram; релиз github.com/plantuml/plantuml/releases/tag/v1.2026.8. Локальный renderer 1.2026.8.'),
('S8','Alistair Mavin EARS','https://alistairmavin.com/ears/ — пять шаблонов формулировки требований.'),
('S9','GitHub Spec Kit','https://github.com/github/spec-kit — ориентир SDD. Использован ручной аналог без запуска CLI.'),
('S10','Требования к порталу сотрудника','Личные кабинеты участников, ролевая модель, создание и приглашение сотрудников. Дополнительные требования к общей оболочке системы.'),
('S11','МИЭМ НИУ ВШЭ Представление проекта','https://miem.hse.ru/project_office/presentation — рекомендации к структуре технического задания.'),
('S12','Силич М П Моделирование и анализ бизнес процессов','ТУСУР, 2018. https://edu.tusur.ru/publications/10317/download — структура учебного отчёта и оформление титульного листа.')
]
for sid,name,usage in SOURCES:
 q=p('['+sid+'] '+name+'. '+usage);q.paragraph_format.left_indent=Cm(.8);q.paragraph_format.first_line_indent=Cm(-.8);q.paragraph_format.line_spacing=1.05

(BASE/'formal-toc-entries.json').write_text(json.dumps(TOC_ENTRIES,ensure_ascii=False,indent=2)+'\n')
D.save(OUT/'People-Этап1.docx')
(BASE/'report.md').write_text('\n'.join(MD).rstrip()+'\n')
# Export machine-readable specifications and traceability from same definitions.
data={'version':c.VERSION,'date':'2026-12-12','status':'proposed','fr':[dict(zip(['id','process','text'],r)) for r in c.FR],'ears':c.EARS,'nfr':[dict(zip(['id','name','text','verification'],r)) for r in c.NFR],'ai':[dict(zip(['id','text'],r)) for r in c.AI],'kpi':[dict(zip(['id','name','formula','source_owner','target_limit'],r)) for r in c.KPI],'gaps':[dict(zip(['id','name','issue','requirements','next_action'],r)) for r in c.GAPS]}
(BASE/'requirements.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
constitution={'version':c.VERSION,'status':'proposed','principles':[dict(zip(['id','name','rule'],r)) for r in c.PRINCIPLES]}
(BASE/'constitution.json').write_text(json.dumps(constitution,ensure_ascii=False,indent=2)+'\n')
constitution_md='---\nversion: "2.3"\nstatus: proposed\nprinciples:\n'+''.join(f'  - id: {i}\n    name: "{n}"\n    rule: "{t}"\n' for i,n,t in c.PRINCIPLES)+'---\n\n# Constitution People\n\n'+'\n\n'.join(f'## {i} {n}\n\n{t}' for i,n,t in c.PRINCIPLES)+'\n'
(BASE/'constitution.md').write_text(constitution_md)
with (BASE/'traceability.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator="\n");w.writerow(['EARS','FR','process_node','architecture','acceptance_ids','exact_test_names','status'])
 for e in c.EARS:w.writerow([e['id'],';'.join(e['fr']),node_map[e['id']],e['architecture'],';'.join(f"{e['id']}.{i}" for i in range(1,len(e['ac'])+1)),';'.join(e['evidence']),e['status']])
with (BASE/'assignment-coverage.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator="\n");w.writerow(['ID','assignment_requirement','artifact','status']);w.writerows(CHECKS)
print(json.dumps({'docx':str(OUT/'People-Этап1.docx'),'ears':len(c.EARS),'fr':len(c.FR),'nfr':len(c.NFR),'principles':len(c.PRINCIPLES)},ensure_ascii=False))
