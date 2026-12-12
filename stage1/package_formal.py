"""Package editorial Stage 1 edition 2.2, preserving the previous release."""
from pathlib import Path
import hashlib,json,zipfile
B=Path(__file__).parent;R=B.parent;O=R/'outputs/stage1-v2'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files=[p for p in B.rglob('*') if p.is_file() and '__pycache__' not in p.parts and not p.name.startswith('manifest')]
files += [O/'People-Этап1-v2.2.pdf',O/'People-Этап1-v2.2.docx']
records=[{'file':str(p.relative_to(R)),'bytes':p.stat().st_size,'sha256':sha(p)} for p in sorted(files)]
m=B/'manifest-formal.json'
m.write_text(json.dumps({'version':'2.2','date':'2026-12-12','editorial_basis_commit':'9d66b07','human_gates':'pending','lms_changed':False,'files':records,'note':'Historical v2.1 QA evidence is retained under original filenames; formal-* records describe edition 2.2. Manifest and ZIP do not hash themselves.'},ensure_ascii=False,indent=2)+'\n')
z=O/'People-Этап1-v2.2-комплект.zip'
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as out:
 for p in files+[m]:out.write(p,str(p.relative_to(R)))
with zipfile.ZipFile(z) as f:
 assert f.testzip() is None
 assert not any('/node_modules/' in n or '__pycache__' in n or '/.env' in n for n in f.namelist())
release={'archive':z.name,'bytes':z.stat().st_size,'sha256':sha(z),'manifest':'stage1-v2/manifest-formal.json','lms_changed':False}
(O/'release-formal.json').write_text(json.dumps(release,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(release,ensure_ascii=False))
