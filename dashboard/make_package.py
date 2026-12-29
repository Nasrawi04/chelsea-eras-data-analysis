"""Correct answers and the zip for the Windows laptop. Run: .venv/bin/python dashboard/make_package.py"""
import zipfile
from pathlib import Path
import duckdb, pandas as pd
HERE = Path(__file__).resolve().parent; DATA = HERE.parent / "data/processed"
con = duckdb.connect()
for f in DATA.glob("*.csv"): con.execute(f"CREATE TABLE {f.stem} AS SELECT * FROM read_csv('{f}')")
one = lambda sql: con.execute(sql).fetchall()[0][0]
J = "FROM fact_matches f JOIN dim_manager m USING (spell) JOIN dim_season s USING (season_id) JOIN dim_opponent o USING (opponent_id) "
rows = []
def add(check, measure, filters, sql, d=4): rows.append((check, measure, filters, round(one(sql), d)))
add("All matches", "Matches", "none", "SELECT count(*) " + J)
add("All points", "Points", "none", "SELECT sum(f.pts) " + J)
add("Points per match, all seasons", "Points per match", "none", "SELECT avg(f.pts) " + J)
add("Typical points per match, all", "Typical points per match", "none", "SELECT avg(typical_pts) " + J)
add("Win rate, all", "Win rate", "none", "SELECT avg((result='Win')::int) " + J)
add("Clean sheet rate, all", "Clean sheet rate", "none", "SELECT avg((f.ga=0)::int) " + J)
add("League titles", "Titles", "none", "SELECT count(*) FROM dim_season WHERE position=1")
add("Points 2004-05", "Season points", "season 2004-05", "SELECT pts FROM dim_season WHERE season='2004-05'")
add("Goals against per match 2004-05", "Goals against per match", "season 2004-05", "SELECT avg(f.ga) " + J + "WHERE s.season='2004-05'")
add("Position 1993-94", "League position", "season 1993-94", "SELECT position FROM dim_season WHERE season='1993-94'")
add("Points per match 2025-26", "Points per match", "season 2025-26", "SELECT avg(f.pts) " + J + "WHERE s.season='2025-26'")
add("Home points per match", "Points per match", "venue Home", "SELECT avg(f.pts) " + J + "WHERE venue='Home'")
add("Points per match against strong sides", "Points per match", "opp_group Strong", "SELECT avg(f.pts) " + J + "WHERE opp_group='Strong'")
add("Points per match against Arsenal", "Points per match", "opponent Arsenal", "SELECT avg(f.pts) " + J + "WHERE opponent='Arsenal'")
for n in ["José Mourinho (1)", "José Mourinho (2)", "Antonio Conte", "Thomas Tuchel", "Graham Potter", "Frank Lampard (1)", "Enzo Maresca"]:
    add(f"{n}: matches", "Matches", f"label {n}", "SELECT count(*) " + J + f"WHERE label='{n}'")
    add(f"{n}: above typical", "Points above typical", f"label {n}", "SELECT avg(f.pts-typical_pts) " + J + f"WHERE label='{n}'", 3)
add("Spells with enough matches", "count of dim_manager", "enough True", "SELECT count(*) FROM dim_manager WHERE enough")
add("Rolling 10 above typical at match 500", "Rolling 10 above typical", "match_id 500", "SELECT avg(pts-typical_pts) FROM fact_matches WHERE match_id BETWEEN 491 AND 500")
add("Running points 2016-17 at match 20", "Running points", "season 2016-17, match_no up to 20", "SELECT sum(f.pts) " + J + "WHERE s.season='2016-17' AND match_no<=20")
for w in ["Changed manager", "Kept manager"]:
    add(f"{w}: runs", "Bad runs", f"what_happened {w}", f"SELECT count(*) FROM bad_runs WHERE what_happened='{w}'")
    add(f"{w}: before", "Level before", f"what_happened {w}", f"SELECT avg(adj_before) FROM bad_runs WHERE what_happened='{w}'")
    add(f"{w}: after", "Level after", f"what_happened {w}", f"SELECT avg(adj_after) FROM bad_runs WHERE what_happened='{w}'")
e = pd.DataFrame(rows, columns=["check", "measure", "filters", "expected"]); e.to_csv(HERE / "expected.csv", index=False, encoding="utf-8-sig")
print(e.to_string())
with zipfile.ZipFile(HERE / "chelsea-power-bi.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(DATA.glob("*.csv")): z.write(f, f"chelsea/data/{f.name}")
    for n in ["START-HERE.md", "theme.json", "expected.csv", "dubai-look.png"]: z.write(HERE / n, f"chelsea/{n}")
print(zipfile.ZipFile(HERE / "chelsea-power-bi.zip").testzip() or "zip ok", len(z.namelist()), "files")
