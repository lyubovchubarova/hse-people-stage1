"""Create a portable hand-in ZIP with only the standalone repository materials."""
from pathlib import Path
import hashlib,json,subprocess,zipfile
R=Path(__file__).resolve().parents[1];D=R/'dist';D.mkdir(exist_ok=True)
files=sorted(set(subprocess.check_output(['git','ls-files','-z','--cached','--others','--exclude-standard'],cwd=R,text=True).split('\0'))- {''})
files=[n for n in files if (R/n).is_file() and not n.startswith(('.build/','dist/'))]
records=[{'path':n,'bytes':(R/n).stat().st_size,'sha256':hashlib.sha256((R/n).read_bytes()).hexdigest()} for n in files]
manifest={'files':records,'note':'Archive and manifest do not hash themselves. Git history is distributed separately or via the repository.'}
z=D/'People-Этап1-комплект.zip'
with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as out:
 for n in files:out.write(R/n,n)
 out.writestr('MANIFEST.json',json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
with zipfile.ZipFile(z) as out:assert out.testzip() is None
print(json.dumps({'archive':str(z),'files':len(files),'sha256':hashlib.sha256(z.read_bytes()).hexdigest()},ensure_ascii=False))
