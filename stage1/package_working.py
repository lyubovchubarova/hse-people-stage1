"""Package editorial Stage 1 edition 2.3, preserving the previous release."""
from pathlib import Path
import hashlib,json,zipfile
B=Path(__file__).parent;R=B.parent;O=R/'outputs/stage1-v2'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files=[p for p in B.rglob('*') if p.is_file() and '__pycache__' not in p.parts and not p.name.startswith('manifest')]
files += [O/'People-Этап1-v2.3.pdf',O/'People-Этап1-v2.3.docx']
records=[{'file':str(p.relative_to(R)),'bytes':p.stat().st_size,'sha256':sha(p)} for p in sorted(files)]
m=B/'manifest-working.json'
m.write_text(json.dumps({'version':'2.3','date':'2026-12-12','editorial_basis_commit':'767eee1','human_gates':'pending','lms_changed':False,'files':records,'note':'Historical v2.1 QA evidence is retained under original filenames; working-* records describe edition 2.3. Manifest and ZIP do not hash themselves.'},ensure_ascii=False,indent=2)+'\n')
z=O/'People-Этап1-v2.3-комплект.zip'
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as out:
 for p in files+[m]:out.write(p,str(p.relative_to(R)))
 out.write(m,'manifest.json')
with zipfile.ZipFile(z) as f:
 assert f.testzip() is None
 assert not any('/node_modules/' in n or '__pycache__' in n or '/.env' in n for n in f.namelist())
release={'archive':z.name,'bytes':z.stat().st_size,'sha256':sha(z),'manifest':'stage1-v2/manifest-working.json','lms_changed':False}
(O/'release-working.json').write_text(json.dumps(release,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(release,ensure_ascii=False))
