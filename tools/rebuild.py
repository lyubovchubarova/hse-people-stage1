"""Rebuild the approved report using a supplied Documents renderer."""
from pathlib import Path
import argparse,subprocess,sys
P=argparse.ArgumentParser();P.add_argument('--renderer',required=True,type=Path);a=P.parse_args();renderer=a.renderer.resolve();assert renderer.is_file(),renderer
R=Path(__file__).resolve().parents[1];B=R/'stage1';py=sys.executable
run=lambda *args:subprocess.run([py,*map(str,args)],cwd=R,check=True)
run(B/'build_report.py')
run(renderer,R/'report/People-Этап1.docx','--output_dir',R/'.build/pass1','--emit_pdf')
run(B/'update_formal_toc.py',R/'.build/pass1/People-Этап1.pdf')
run(B/'build_report.py')
run(renderer,R/'report/People-Этап1.docx','--output_dir',R/'.build/render','--emit_pdf')
run(B/'finalize_pdf.py',R/'.build/render/People-Этап1.pdf',R/'report/People-Этап1.pdf')
run(R/'tools/verify.py','--render-dir',R/'.build/render')
