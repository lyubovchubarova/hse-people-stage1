"""Package only Stage 1 deliverables and authored evidence, no environment or dependencies."""
from pathlib import Path
import hashlib,json,zipfile,subprocess
B=Path(__file__).parent;R=B.parent;O=R/'outputs/stage1-v2'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files=[p for p in B.rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.name!='manifest.json']
files += [O/'People-Этап1-v2.1.pdf',O/'People-Этап1-v2.1.docx']
records=[]
for p in sorted(files):
 name=str(p.relative_to(R)) if B in p.parents else p.name
 records.append({'file':name,'bytes':p.stat().st_size,'sha256':sha(p)})
manifest={'version':'2.1','date':'2026-12-12','application_basis_commit':'c8801328176f7d298cad55c0e2f8f6ee7a8bba52','human_gates':'pending','lms_changed':False,'files':records,'note':'Manifest excludes its own checksum and the enclosing ZIP to avoid recursion.'}
(B/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
z=O/'People-Этап1-v2.1-комплект.zip'
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as out:
 for p in files:
  name=str(p.relative_to(R)) if B in p.parents else p.name
  out.write(p,name)
 out.write(B/'manifest.json','manifest.json')
with zipfile.ZipFile(z) as f:
 assert f.testzip() is None
 assert not any('/node_modules/' in n or '__pycache__' in n or '/.env' in n or '/.npmrc' in n for n in f.namelist())
release={'archive':z.name,'bytes':z.stat().st_size,'sha256':sha(z),'manifest':'stage1-v2/manifest.json','human_gates':'pending','lms_changed':False}
(O/'release.json').write_text(json.dumps(release,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(release,ensure_ascii=False))
