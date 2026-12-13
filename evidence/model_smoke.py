"""Synthetic provider connectivity check; never stores credentials or raw reasoning."""
from pathlib import Path
import subprocess,tempfile,json,time
R=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='people-model-smoke-') as td:
 p=Path(td);schema=p/'schema.json';out=p/'answer.json'
 schema.write_text(json.dumps({'type':'object','properties':{'ok':{'type':'boolean'}},'required':['ok'],'additionalProperties':False}))
 args=['codex','exec','--ignore-user-config','--ephemeral','--sandbox','read-only','--skip-git-repo-check','--cd',td,'--json','--output-schema',str(schema),'--output-last-message',str(out),'--disable','shell_tool','--disable','multi_agent','--disable','view_image','--disable','plugins','--disable','shell_snapshot','-c','web_search="disabled"','-c','project_doc_max_bytes=0','-']
 start=time.monotonic()
 try:
  x=subprocess.run(args,input='Return only JSON {"ok":true}. Do not use any tools. This is a synthetic connectivity check.',text=True,capture_output=True,timeout=70)
  events=[];diagnostics=[]
  for line in x.stdout.splitlines():
   try:e=json.loads(line)
   except ValueError:continue
   if e.get('item',{}).get('type'):events.append(e['item']['type'])
   if e.get('item',{}).get('type')=='error':
    msg=str(e['item'].get('message',''))[:300];msg=__import__('re').sub(r'(?:sk-[A-Za-z0-9_-]{15,}|gh[pousr]_[A-Za-z0-9]{20,})','[redacted]',msg);diagnostics.append(msg)
  answer=json.loads(out.read_text()) if out.exists() else None
  result={'exit_code':x.returncode,'seconds':round(time.monotonic()-start,3),'answer':answer,'event_types':events,'nonfatal_diagnostics':diagnostics,'success':x.returncode==0 and answer=={'ok':True},'stderr_class':'present' if x.stderr else 'empty','diagnostic':__import__('re').sub(r'(?i)(token|secret|password|api[_-]?key)\s*[=:]\s*[^\s]+',r'\1=[redacted]',x.stderr[:700]),'raw_stdout_retained':False}
 except subprocess.TimeoutExpired:result={'success':False,'failure':'timeout','seconds':round(time.monotonic()-start,3)}
(R/'evidence/provider-smoke.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False))
