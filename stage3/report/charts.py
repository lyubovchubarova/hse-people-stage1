"""Scientific plots from the same frozen full-rollout result matrix."""
from pathlib import Path
import json, os
os.environ.setdefault('MPLCONFIGDIR','/tmp/people-stage3-mpl')
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
R=json.loads((ROOT/'stage3/model/results.json').read_text())['results']
folder=ROOT/'stage3/report/figures'
folder.mkdir(exist_ok=True)
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':9,'axes.spines.top':False,'axes.spines.right':False,'axes.titleweight':'normal','savefig.dpi':200})
scales=[450,1000,5000,10000]
opts=[('classic','A1 Самостоятельный','#315b70'),('ai','A2 С агентом','#b56b38'),('reuse','A3 Платформа условно','#527957')]
fig,axes=plt.subplots(1,2,figsize=(9,3.55),sharey=True)
x=np.arange(4); width=.23
for ax,h in zip(axes,['36','60']):
 for i,(key,label,color) in enumerate(opts):
  vals=[R[str(s)]['base'][key][h]['economic_npv']/1e6 for s in scales]
  ax.bar(x+(i-1)*width, vals,width,label=label,color=color,alpha=.94)
 ax.axhline(0,color='#444444',lw=.8)
 ax.set_xticks(x,[f'{s:,}'.replace(',',' ') for s in scales])
 ax.set_xlabel('Сотрудников')
 ax.set_title(f'Горизонт {h} месяцев')
 ax.grid(axis='y',alpha=.18);ax.set_axisbelow(True)
axes[0].set_ylabel('Ресурсная NPV, млн ₽')
fig.legend(*axes[0].get_legend_handles_labels(),loc='lower center',ncol=3,frameon=False,bbox_to_anchor=(.5,-.01))
fig.tight_layout(rect=(0,.08,1,1))
fig.savefig(folder/'npv-scales.png',bbox_inches='tight');plt.close(fig)
fig,ax=plt.subplots(figsize=(9,3.2))
for h,color,style in [('36','#b56b38','--'),('60','#315b70','-')]:
 data=R['450']['base']['reuse'][h]['monthly']
 cum=np.cumsum([v['economic_cf'] for v in data])/1e6
 ax.plot([v['month'] for v in data],cum,label=f'{h} месяцев с выходом',color=color,ls=style,lw=2)
 ax.plot(int(h),cum[-1],'o',color=color,ms=4)
ax.axhline(0,color='#444444',lw=.8)
ax.set(xlabel='Месяц после инвестиционного решения',ylabel='Накопленный ресурсный поток, млн ₽')
ax.grid(axis='y',alpha=.18);ax.legend(frameon=False,loc='upper left')
fig.tight_layout();fig.savefig(folder/'reuse-cashflow.png',bbox_inches='tight');plt.close(fig)
for old in ['cashflow.png','sensitivity.png']:
 (folder/old).unlink(missing_ok=True)
print('2 full-rollout figures created')
