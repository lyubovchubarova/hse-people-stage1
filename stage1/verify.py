"""Validate requirement coverage, cross references and final artifact integrity."""
from pathlib import Path
import sys,json,csv,hashlib,re,ast,zipfile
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
log=(B/'backend-regression.txt').read_text();check('fresh 22 tests 0 fail',bool(re.search(r'(?:#|ℹ)\s+pass 22\b',log) and re.search(r'(?:#|ℹ)\s+fail 0\b',log)))
pdf=O/'People-Этап1-v2.1.pdf';docx=O/'People-Этап1-v2.1.docx';check('PDF exists',pdf.is_file());check('DOCX exists',docx.is_file())
r=PdfReader(pdf);texts=[p.extract_text() for p in r.pages];check('35 pages',len(r.pages)==35)
check('critique starts page32','21 Что ИИ агент сделал плохо и почему' in texts[31]);check('critique continuation page33','21 Ограничения проверки и принятые компромиссы' in texts[32]);check('next section page34','22 Проверка по полному заданию' in texts[33])
check('no empty or orphan text pages',all(len(t)>500 or i+1 in [6,7,8,9,11,12] for i,t in enumerate(texts)))
with zipfile.ZipFile(docx) as z:check('DOCX package valid',z.testzip() is None and 'word/document.xml' in z.namelist())
result={'passed':len(checks),'failed':0,'checks':checks,'pages':len(r.pages),'source_version':c.VERSION,'human_gates':'pending','implementation_gaps':[x[0] for x in c.GAPS]}
(B/'verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='checks'},ensure_ascii=False))
