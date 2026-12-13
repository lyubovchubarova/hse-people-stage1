from pathlib import Path
import json, os

os.environ.setdefault("MPLCONFIGDIR", "/tmp/people-stage3-mpl")
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
r = json.loads((ROOT / "stage3/model/results.json").read_text())
folder = ROOT / "stage3/report/figures"
folder.mkdir(exist_ok=True)
plt.rcParams.update(
    {
        "font.family": "DejaVu Sans",
        "font.size": 10,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.titleweight": "bold",
        "savefig.dpi": 180,
    }
)
fig, ax = plt.subplots(figsize=(8, 4.4))
for opt, label, color in [
    ("classic", "Классический портал", "#274e62"),
    ("ai", "Портал с агентом", "#a76038"),
]:
    f = r["results"]["base"][opt]["monthly"]
    c = np.cumsum([x["economic_cf"] for x in f]) / 1e6
    ax.plot([x["month"] for x in f], c, label=label, lw=2.2, color=color)
ax.axhline(0, color="#707070", lw=0.8)
ax.set(
    xlabel="Месяц после инвестиционного решения",
    ylabel="Накопленный ресурсный поток, млн ₽",
    title="Окупаемость зависит от полного потока затрат",
)
ax.grid(axis="y", alpha=0.15)
ax.legend(frameon=False, loc="upper left")
fig.tight_layout()
fig.savefig(folder / "cashflow.png")
plt.close(fig)
fig, axes = plt.subplots(1, 2, figsize=(9, 4), sharey=True)
qs = [600, 1000, 1500, 2000, 2400, 3000]
ms = [0.6, 0.8, 1, 1.2]
for ax, opt, label in zip(
    axes, ["classic", "ai"], ["Классический портал", "Портал с агентом"]
):
    a = np.array(
        [
            [
                next(
                    x[opt] / 1e6
                    for x in r["sensitivity"]
                    if x["annual_requests"] == q and x["saving_multiplier"] == m
                )
                for q in qs
            ]
            for m in ms
        ]
    )
    im = ax.imshow(a, cmap="RdYlGn", vmin=-8, vmax=11, aspect="auto")
    ax.set_xticks(range(len(qs)), [str(q) for q in qs], rotation=45)
    ax.set_yticks(range(4), ["60%", "80%", "100%", "120%"])
    ax.set_title(label)
    ax.set_xlabel("Кейсов в год")
    for y in range(4):
        for x in range(6):
            ax.text(
                x,
                y,
                f"{a[y,x]:.1f}",
                ha="center",
                va="center",
                fontsize=8,
                color="#222",
            )
axes[0].set_ylabel("Доля базового сокращения времени")
fig.suptitle("Экономическая NPV, млн ₽", fontweight="bold")
fig.tight_layout()
fig.savefig(folder / "sensitivity.png")
plt.close(fig)
print("2 figures created")
