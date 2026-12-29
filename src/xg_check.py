"""The same xG model in Python, to check the R one. Run after r/xg_model.R: .venv/bin/python src/xg_check.py"""
from pathlib import Path
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parent.parent
s = pd.read_csv(ROOT / "data/private/shots_with_xg.csv"); s = s[s.kind != "Penalty"].reset_index(drop=True)
d = np.log(s.distance); head, free = (s.kind == "Header").astype(int), (s.kind == "Free kick").astype(int)
X = np.c_[d, s.angle, head, free, s.in_way, s.pressure, s.first_time, s.keeper_away, d * head, d * free]
p = np.zeros(len(s))
for train, test in GroupKFold(6).split(X, s.goal, s.match_id):
    p[test] = LogisticRegression(alpha=0, solver="newton-cholesky", max_iter=500).fit(X[train], s.goal[train]).predict_proba(X[test])[:, 1]
print(f"Python: log loss {log_loss(s.goal, p):.4f}, Brier {brier_score_loss(s.goal, p):.4f}")
print(f"R:      log loss {log_loss(s.goal, s.p_full):.4f}, Brier {brier_score_loss(s.goal, s.p_full):.4f}")
print(f"Correlation between the two, shot by shot: {np.corrcoef(p, s.p_full)[0, 1]:.4f}")
