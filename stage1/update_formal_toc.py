"""Resolve static linked TOC pages from actual rendered PDF destinations."""
from pathlib import Path
import sys,json,re
from pypdf import PdfReader
B=Path(__file__).parent
r=PdfReader(sys.argv[1]);entries=json.loads((B/'formal-toc-entries.json').read_text());pages={}
norm=lambda s:re.sub(r'\s+',' ',s).strip()
def walk(items):
 for x in items:
  if isinstance(x,list):walk(x)
  elif hasattr(x,'title'):
   title=norm(x.title)
   for e in entries:
    if norm(e)==title and e not in pages:pages[e]=r.get_destination_page_number(x)+1
walk(r.outline)
missing=[e for e in entries if e not in pages]
assert not missing,missing
(B/'formal-toc.json').write_text(json.dumps(pages,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'entries':len(pages),'pages':len(r.pages),'contents':pages},ensure_ascii=False))
