"""Повторный рендер версионируемых DOT-исходников; без сетевых обращений."""
from pathlib import Path
import subprocess, struct, json, shutil, os
BASE=Path(__file__).parent
DOT=os.environ.get('GRAPHVIZ_DOT') or shutil.which('dot')
if not DOT: raise SystemExit('Install Graphviz or set GRAPHVIZ_DOT')
meta={}
for p in sorted(BASE.glob('A*.dot')):
    for fmt in ['svg','png']:
        subprocess.run([DOT,'-T'+fmt,str(p),'-o',str(p.with_suffix('.'+fmt))],check=True)
    width,height=struct.unpack('>II',p.with_suffix('.png').read_bytes()[16:24])
    meta[p.stem]={'width_px':width,'height_px':height}
print(json.dumps(meta,ensure_ascii=False,indent=2))
