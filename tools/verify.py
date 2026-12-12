"""Validate the standalone Stage 1 package without application source or services."""
from pathlib import Path
import argparse,csv,hashlib,json,re,subprocess,sys,zipfile
from pypdf import PdfReader
from lxml import etree
P=argparse.ArgumentParser();P.add_argument('--render-dir',type=Path);args=P.parse_args()
R=Path(__file__).resolve().parents[1];B=R/'stage1';sys.path.insert(0,str(B));import content as c
checks=[]
def check(name,condition):
 checks.append({'name':name,'passed':bool(condition)})
 if not condition:raise AssertionError(name)
j=json.loads((B/'requirements.json').read_text());con=json.loads((B/'constitution.json').read_text());md=(B/'report.md').read_text();log=(B/'backend-regression.txt').read_text()
check('FR23 NFR12 KPI6 AI5 C7 EARS15',tuple(map(len,[c.FR,c.NFR,c.KPI,c.AI,c.PRINCIPLES,c.EARS]))==(23,12,6,5,7,15))
check('five EARS templates',{e['type'] for e in c.EARS}=={'Ubiquitous','Event-driven','State-driven','Optional','Unwanted behaviour'})
for key,value,fields in [('fr',c.FR,['id','process','text']),('nfr',c.NFR,['id','name','text','verification']),('ai',c.AI,['id','text']),('kpi',c.KPI,['id','name','formula','source_owner','target_limit']),('gaps',c.GAPS,['id','name','issue','requirements','next_action'])]:
 check(key+' export exact',j[key]==[dict(zip(fields,x)) for x in value])
check('EARS export exact',j['ears']==c.EARS)
check('constitution export exact',con['principles']==[dict(zip(['id','name','rule'],x)) for x in c.PRINCIPLES])
rows=list(csv.DictReader((B/'traceability.csv').open()));check('all EARS traced',{r['EARS'] for r in rows}=={e['id'] for e in c.EARS})
for e in c.EARS:
 check(e['id']+' acceptance criteria',len(e['ac'])>=3 and all(a in md for a in e['ac']))
 check(e['id']+' requirement in report',e['text'] in md)
 check(e['id']+' FR references',set(e['fr'])<={x[0] for x in c.FR})
 row=next(x for x in rows if x['EARS']==e['id'])
 check(e['id']+' trace node/module/status',bool(row['process_node']) and row['architecture']==e['architecture'] and row['status']==e['status'])
 check(e['id']+' recorded historical test evidence',all(t in log for t in e['evidence']))
for name in ['spec/spec.md','spec/plan.md','spec/tasks.md','constitution.md','sdd-journal.csv']:
 check('file '+name,(B/name).is_file())
for name in ['spec/spec.md','spec/plan.md','spec/tasks.md']:check('pending gate '+name,'pending' in (B/name).read_text())
check('14 assignment coverage rows',len(list(csv.DictReader((B/'assignment-coverage.csv').open())))==14)
check('retained baseline log: 22 pass 0 fail',bool(re.search(r'(?:#|ℹ)\s+pass 22\b',log) and re.search(r'(?:#|ℹ)\s+fail 0\b',log)))
# Compare normative data with the first specification commit after history extraction.
first=subprocess.check_output(['git','log','--reverse','--format=%H','--','stage1/content.py'],cwd=R,text=True).splitlines()[0]
base={};exec(subprocess.check_output(['git','show',first+':stage1/content.py'],cwd=R,text=True),base)
for name in ['FR','EARS','NFR','AI','KPI','PRINCIPLES','GAPS']:check('normative invariant '+name,getattr(c,name)==base[name])
check('application and other stages excluded',not any((R/n).exists() for n in ['app','server','worker','node_modules','stage2','stage3']))
models=list((B/'models').glob('*.puml'));check('nine UML model sources',len(models)==9)
for p in models:check('model render '+p.stem,p.with_suffix('.png').is_file() and p.with_suffix('.svg').is_file())
pdf=R/'report/People-Этап1.pdf';docx=R/'report/People-Этап1.docx';r=PdfReader(pdf);texts=[p.extract_text() for p in r.pages];whole='\n'.join(texts)
check('38 pages',len(texts)==38);check('approved short critique page37','7 Что ИИ-агент сделал плохо и почему' in texts[36] and 'Агент слишком быстро перешёл' in texts[36]);check('sources page38','Источники' in texts[37])
check('no PDF info dates',not any(k in r.metadata for k in ['/CreationDate','/ModDate']))
if '/Metadata' in r.trailer['/Root']:
 xmp=etree.fromstring(r.trailer['/Root']['/Metadata'].get_data());check('no PDF XMP dates',not any(etree.QName(x).localname.lower().endswith('date') for x in xmp.iter()))
with zipfile.ZipFile(docx) as z:
 check('valid DOCX package',z.testzip() is None)
 core=etree.fromstring(z.read('docProps/core.xml'));check('no DOCX timestamps',not any(etree.QName(x).localname in ['created','modified','lastPrinted'] for x in core))
 root=etree.fromstring(z.read('word/document.xml'));ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
 anchors=root.xpath('//w:hyperlink/@w:anchor',namespaces=ns);names=root.xpath('//w:bookmarkStart/@w:name',namespaces=ns);check('28 valid DOCX contents links',len(anchors)==28 and set(anchors)<=set(names))
entries=json.loads((B/'formal-toc-entries.json').read_text());toc=json.loads((B/'formal-toc.json').read_text());actual={};norm=lambda t:re.sub(r'\s+',' ',t).strip()
def walk(items):
 for x in items:
  if isinstance(x,list):walk(x)
  elif hasattr(x,'title'):
   for e in entries:
    if norm(e)==norm(x.title) and e not in actual:actual[e]=r.get_destination_page_number(x)+1
walk(r.outline);check('28 TOC destinations exact',len(entries)==28 and actual==toc);check('28 PDF contents links',len(r.pages[1].get('/Annots',[]))==28)
check('seven sources',set(re.findall(r'\[S(\d+)\]',texts[-1]))==set(str(i) for i in range(1,8)))
check('no discarded cover/date/appendix wording',not any(t in whole for t in ['Отчёт обновлён по текущим исходникам','Приложение А Проверка по заданию','Дата обращения к публичным','12 декабря','подготовки этой версии']))
check('no version label in report',not re.search(r'[Вв]ерси[яи]\s+2\.3',whole))
if args.render_dir:
 qa=json.loads((R/'evidence/visual-review.json').read_text())
 for x in qa['pages']:
  p=args.render_dir/f"page-{x['page']}.png";check('unchanged approved visual page '+str(x['page']),p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest()==x['sha256'])
result={'passed':len(checks),'failed':0,'pages':len(texts),'human_gates':'pending','application_tests_executed':False,'visual_pixel_comparison':bool(args.render_dir),'checks':checks}
(R/'.build').mkdir(exist_ok=True);(R/'.build/verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='checks'},ensure_ascii=False))
