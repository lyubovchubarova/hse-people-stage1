"""Validate requirement coverage, cross references and final artifact integrity."""
from pathlib import Path
import sys,json,csv,hashlib,re,ast,zipfile,subprocess
from decimal import Decimal,ROUND_HALF_UP
from fractions import Fraction
from pypdf import PdfReader
sys.path.insert(0,str(Path(__file__).parent));import content as c
B=Path(__file__).parent;R=B.parent;O=R/'outputs/stage1-v2'
checks=[]
def check(name,condition):
 checks.append({'name':name,'passed':bool(condition)})
 if not condition:raise AssertionError(name)
j=json.loads((B/'requirements.json').read_text());con=json.loads((B/'constitution.json').read_text());report=(B/'report.md').read_text()
check('15 EARS',len(c.EARS)==15)
check('5 EARS types',set(e['type'] for e in c.EARS)=={'Ubiquitous','Event-driven','State-driven','Optional','Unwanted behaviour'})
check('7 principles',len(con['principles'])==7)
check('23 FR and 12 NFR',len(c.FR)==23 and len(c.NFR)==12)
check('6 KPI and 5 AI',len(c.KPI)==6 and len(c.AI)==5)
check('EARS export exact',j['ears']==c.EARS)
check('FR export exact',j['fr']==[dict(zip(['id','process','text'],r)) for r in c.FR])
check('NFR export exact',j['nfr']==[dict(zip(['id','name','text','verification'],r)) for r in c.NFR])
check('AI export exact',j['ai']==[dict(zip(['id','text'],r)) for r in c.AI])
check('KPI export exact',j['kpi']==[dict(zip(['id','name','formula','source_owner','target_limit'],r)) for r in c.KPI])
check('Constitution exact',con['principles']==[dict(zip(['id','name','rule'],r)) for r in c.PRINCIPLES])
rows=list(csv.DictReader((B/'traceability.csv').open()));check('trace all EARS',{r['EARS'] for r in rows}=={e['id'] for e in c.EARS})
tests=(R/'tests/backend.test.mjs').read_text();frids={r[0] for r in c.FR}
for e in c.EARS:
 check(e['id']+' >=3 acceptance criteria',len(e['ac'])>=3)
 check(e['id']+' FR refs',set(e['fr'])<=frids)
 check(e['id']+' text in report',e['text'] in report)
 check(e['id']+' acceptance in report',all(x in report for x in e['ac']))
 check(e['id']+' exact evidence exists',all(t in tests for t in e['evidence']))
 tr=next(x for x in rows if x['EARS']==e['id'])
 check(e['id']+' trace status and AC exact',tr['status']==e['status'] and tr['acceptance_ids']==';'.join(f"{e['id']}.{i}" for i in range(1,len(e['ac'])+1)))
for f in ['spec/spec.md','spec/plan.md','spec/tasks.md','constitution.md','sdd-journal.csv','case-audit.md','portal-audit.md','final-review.md']:
 check('exists '+f,(B/f).is_file() and (B/f).stat().st_size>100)
for f in ['spec/spec.md','spec/plan.md','spec/tasks.md']:check('pending gate '+f,'pending' in (B/f).read_text())
check('human gates pending',all(x in report for x in ['G1-S','G1-P','G1','G2','pending']))
check('assignment coverage 14 rows',len(list(csv.DictReader((B/'assignment-coverage.csv').open())))==14)
# Independent rational examples, no workflow import.
def hup(f):return (2*f.numerator+f.denominator)//(2*f.denominator)
check('rent example 100 kopecks',hup(Fraction(100,31)+Fraction(100,28))==7)
check('rent example 1 kopeck',hup(Fraction(16,31)+Fraction(14,28))==1 and hup(Fraction(16,31))+hup(Fraction(14,28))==2)
log=(B/'backend-regression.txt').read_text();check('retained application baseline: 22 tests 0 fail',bool(re.search(r'(?:#|ℹ)\s+pass 22\b',log) and re.search(r'(?:#|ℹ)\s+fail 0\b',log)))
pdf=O/'People-Этап1.pdf';docx=O/'People-Этап1.docx';check('PDF exists',pdf.is_file());check('DOCX exists',docx.is_file())
r=PdfReader(pdf);texts=[p.extract_text() for p in r.pages];check('38 pages',len(r.pages)==38)
check('sources page38','Источники' in texts[37])
check('approved critique on page37','7 Что ИИ-агент сделал плохо и почему' in texts[36] and 'Агент слишком быстро перешёл' in texts[36] and 'риск развивать несогласованные решения' in texts[36])
check('no empty or orphan text pages',all(len(t)>500 or i+1 in [1,8,9,10,11,13,14] for i,t in enumerate(texts)))
with zipfile.ZipFile(docx) as z:check('DOCX package valid',z.testzip() is None and 'word/document.xml' in z.namelist())

base={};exec(subprocess.check_output(['git','show','9d66b07:stage1-v2/content.py'],cwd=R,text=True),base)
for name in ['FR','EARS','NFR','AI','KPI','PRINCIPLES','GAPS']:
 check('normative invariant '+name,getattr(c,name)==base[name])
check('no application changes',not subprocess.check_output(['git','diff','9d66b07','--','app','server','worker','tests'],cwd=R,text=True).strip())
entries=json.loads((B/'formal-toc-entries.json').read_text());toc=json.loads((B/'formal-toc.json').read_text());actual={}
def norm(t):return re.sub(r'\s+',' ',t).strip()
def walk(items):
 for x in items:
  if isinstance(x,list):walk(x)
  elif hasattr(x,'title'):
   for e in entries:
    if norm(e)==norm(x.title) and e not in actual:actual[e]=r.get_destination_page_number(x)+1
walk(r.outline)
check('28 TOC entries actual pages exact',len(entries)==28 and actual==toc)
check('TOC on separate page', 'СОДЕРЖАНИЕ' in texts[1].upper())
check('28 PDF contents links', len(r.pages[1].get('/Annots',[]))==28)
for forbidden in ['Отчёт обновлён по текущим исходникам','Содержание: постановка','Рецензия спецификации и последующие human-gates ожидаются','Пакет подготовлен для рецензирования']:
 check('deleted cover block '+forbidden,forbidden not in '\n'.join(texts))
with zipfile.ZipFile(docx) as z:
 from lxml import etree
 root=etree.fromstring(z.read('word/document.xml'));ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
 anchors=root.xpath('//w:hyperlink/@w:anchor',namespaces=ns)
 names=root.xpath('//w:bookmarkStart/@w:name',namespaces=ns)
 check('28 DOCX internal TOC links',len(anchors)==28 and set(anchors)<=set(names))
qa=json.loads((B/'current-final-qa.json').read_text())
check('all 38 pages visually approved',len(qa['pages'])==38 and all(x['visually_inspected'] and x['status']=='no_issue' for x in qa['pages']))
for x in qa['pages']:
 check('QA image hash '+str(x['page']),hashlib.sha256((Path(qa['render_directory'])/f"page-{x['page']}.png").read_bytes()).hexdigest()==x['sha256'])


whole='\n'.join(texts)
for removed in ['Приложение А Проверка по заданию','Матрица соответствия требованиям задания','Дата обращения к публичным','KTS использовался ранее','Электронное приложение к отчёту включает','Описание Задания_26_нов.pdf','Фактический путь — Downloads','Контракты People v2','Код и проверки People v2','Фактологические аудиты','12 декабря']:
 check('requested removal '+removed,removed not in whole)
check('no cover edition label',not re.search(r'[Вв]ерси[яи]\s+2\.3',whole))
check('seven renumbered sources',set(re.findall(r'\[S(\d+)\]',texts[-1]))==set(str(x) for x in range(1,8)))
check('no empty source attribution','Источник.' not in whole and '—,' not in whole)


check('no PDF info timestamps',not any(k in r.metadata for k in ['/CreationDate','/ModDate']))
with zipfile.ZipFile(docx) as z:
 core=etree.fromstring(z.read('docProps/core.xml'))
 check('no DOCX core timestamps',not any(etree.QName(x).localname in ['created','modified','lastPrinted'] for x in core))
if '/Metadata' in r.trailer['/Root']:
 xmp=etree.fromstring(r.trailer['/Root']['/Metadata'].get_data())
 check('no PDF XMP timestamps',not any(etree.QName(x).localname.lower().endswith('date') for x in xmp.iter()))
check('no statement of preparation today',not any(term in whole.lower() for term in ['сегодня','12 декабря','2026-12-12','подготовки этой версии']))

result={'passed':len(checks),'failed':0,'checks':checks,'pages':len(r.pages),'source_version':c.VERSION,'human_gates':'pending','implementation_gaps':[x[0] for x in c.GAPS]}
(B/'current-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='checks'},ensure_ascii=False))
