"""Match files to clean tables and checks. Run from the project folder: .venv/bin/python src/build.py"""
import collections, datetime as dt, json, re
from pathlib import Path
import duckdb, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw", ROOT / "data/processed"
LAST = "2025-26"                       # last finished season in the source
MIN_MATCHES = 19                       # half a season; shorter spells are flagged, not ranked
MONTH = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
DAY = re.compile(r"^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})[ /](\d+)(?:\s+(\d{4}))?\s*$")
WITH_V = re.compile(r"^\s+(?:\d{1,2}[:.]\d\d\s+)?(.+?)\s+v\s+(.+?)\s{2,}(\d+)-(\d+)")
NO_V = re.compile(r"^\s+(?:\d{1,2}[:.]\d\d\s+)?(\S.*?)\s{2,}(\d+)-(\d+)\s*(?:\([^)]*\))?\s+(\S.*?)\s*$")
SAME = {"Bradford": "Bradford City", "Coventry": "Coventry City", "Derby": "Derby County", "Leeds": "Leeds United", "Leicester": "Leicester City",
        "Newcastle Utd": "Newcastle United", "Sheffield Wed": "Sheffield Wednesday", "Tottenham": "Tottenham Hotspur", "West Ham": "West Ham United"}
# Points taken off by the league, needed for final positions only.
TAKEN = {("1996-97", "Middlesbrough"): 3, ("2009-10", "Portsmouth"): 9, ("2023-24", "Everton"): 8, ("2023-24", "Nottingham Forest"): 4}
CHAMPIONS = {"1992-93": "Manchester United", "1994-95": "Blackburn Rovers", "1997-98": "Arsenal", "2003-04": "Arsenal", "2004-05": "Chelsea", "2005-06": "Chelsea",
             "2009-10": "Chelsea", "2011-12": "Manchester City", "2014-15": "Chelsea", "2015-16": "Leicester City", "2016-17": "Chelsea", "2019-20": "Liverpool", "2024-25": "Liverpool"}

def club(name):
    name = re.sub(r"^AFC | (A?FC)$", "", name.strip())
    return SAME.get(name, name)

def read_matches():
    rows = []
    for path in sorted(RAW.glob("[12]*.txt")):
        season = path.stem
        if season > LAST and season[:2] == "20": continue
        year, day = int(season[:4]), None
        for line in path.read_text().splitlines():
            if m := DAY.match(line):
                month = MONTH[m[1]]
                day = dt.date(int(m[3]) if m[3] else year + (month < 7), month, int(m[2]))   # 2019/20 ended in July, handled below
            elif m := WITH_V.match(line): rows.append((season, day, club(m[1]), club(m[2]), int(m[3]), int(m[4])))
            elif m := NO_V.match(line): rows.append((season, day, club(m[1]), club(m[4]), int(m[2]), int(m[3])))
    df = pd.DataFrame(rows, columns=["season", "match_date", "home", "away", "home_goals", "away_goals"])
    df["match_date"] = pd.to_datetime(df.match_date)
    # Matches in July 2020 belong to a season that began in 2019.
    late = (df.season == "2019-20") & (df.match_date.dt.year == 2019) & (df.match_date.dt.month == 7)
    df.loc[late, "match_date"] += pd.DateOffset(years=1)
    return df.sort_values(["match_date", "home"], kind="stable").reset_index(drop=True)

def add_elo(df, k=20, home=60, keep=0.8):
    """Team strength from results only. Between seasons, clubs move a little back to the average; new clubs start low."""
    elo, before, season, last = {}, [], None, set()
    for r in df.itertuples():
        if r.season != season:
            season = r.season
            now = set(df.home[df.season == season])
            low = np.mean(sorted(elo[c] for c in last)[:3]) if last else 1500
            elo = {c: (1500 + keep * (elo[c] - 1500)) if c in last else (low if last else 1500) for c in now}
            last = now
        h, a = elo[r.home], elo[r.away]
        before.append((h, a))
        want = 1 / (1 + 10 ** ((a - h - home) / 400))
        got = 1 if r.home_goals > r.away_goals else 0.5 if r.home_goals == r.away_goals else 0
        move = k * np.log1p(abs(r.home_goals - r.away_goals) + 1) * (got - want)
        elo[r.home] += move; elo[r.away] -= move
    df[["home_elo", "away_elo"]] = before
    return df

def points(gf, ga): return np.where(gf > ga, 3, np.where(gf == ga, 1, 0))

def write_site(fact, opp, man, seasons, bad_runs):
    """One small file for the website. Matches are short lists to keep it light."""
    names = opp.set_index("opponent_id").opponent
    rows = lambda d: json.loads(d.round(4).to_json(orient="records", double_precision=6))
    site = {
        "match_columns": ["date", "season_id", "spell", "opponent", "home", "gf", "ga", "pts", "typical_pts"],
        "matches": [[f"{r.match_date:%Y-%m-%d}", int(r.season_id), int(r.spell), names[r.opponent_id], int(r.venue == "Home"), int(r.gf), int(r.ga), int(r.pts), round(float(r.typical_pts), 3)] for r in fact.itertuples()],
        "managers": rows(man[["spell", "label", "role", "years", "matches", "enough", "ppg", "above_typical", "low", "high", "won", "gf", "ga"]]),
        "seasons": rows(seasons), "bad_runs": rows(bad_runs)}
    path = ROOT / "site/data/site.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(site, ensure_ascii=False, separators=(",", ":")))
    print(f"site.json: {path.stat().st_size / 1024:.0f} KB")

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m = add_elo(read_matches())
    home = m.rename(columns={"home": "team", "away": "opponent", "home_goals": "gf", "away_goals": "ga", "home_elo": "elo", "away_elo": "opp_elo"}).assign(venue="Home")
    away = m.rename(columns={"away": "team", "home": "opponent", "away_goals": "gf", "home_goals": "ga", "away_elo": "elo", "home_elo": "opp_elo"}).assign(venue="Away")
    t = pd.concat([home, away], ignore_index=True)
    t["pts"] = points(t.gf, t.ga)

    # How many points a team of a given strength gets on average, learned from every match in the league.
    X = np.c_[(t.elo - t.opp_elo) / 100, t.venue == "Home"]
    model = LogisticRegression(max_iter=500).fit(X, t.pts)
    worth = lambda diff, at_home: model.predict_proba(np.c_[diff / 100, at_home]) @ model.classes_

    c = t[t.team == "Chelsea"].sort_values("match_date").reset_index(drop=True).copy()
    typical = c.elo.mean()
    c["typical_pts"] = worth(typical - c.opp_elo.values, (c.venue == "Home").values)      # a typical Chelsea side, same fixture
    managers = pd.read_csv(ROOT / "data/reference/managers.csv", parse_dates=["start", "end"])
    managers["end"] = managers["end"].fillna(pd.Timestamp("2100-01-01"))
    def spell(d):
        fit = managers[(managers.start <= d) & (managers.end >= d)]
        return int(fit.spell.iloc[-1]) if len(fit) else None
    c["spell"] = c.match_date.map(spell)
    c["match_no"] = c.groupby("season").cumcount() + 1
    c["opp_group"] = np.where(c.opp_elo >= 1600, "Strong", np.where(c.opp_elo >= 1450, "Middle", "Weaker"))

    # Final tables
    full = t.groupby(["season", "team"]).agg(played=("pts", "size"), pts=("pts", "sum"), gf=("gf", "sum"), ga=("ga", "sum")).reset_index()
    full["pts"] -= [TAKEN.get((s, n), 0) for s, n in zip(full.season, full.team)]
    full["gd"] = full.gf - full.ga
    full = full.sort_values(["season", "pts", "gd", "gf"], ascending=[True, False, False, False])
    full["position"] = full.groupby("season").cumcount() + 1

    # ---- checks: stop if one fails
    def check(ok, what):
        print(("ok    " if ok else "FAIL  ") + what)
        if not ok: raise SystemExit(1)
    n = m.groupby("season").size()
    check(len(n) == 34 and all(v == (462 if s < "1995-96" else 380) for s, v in n.items()), f"{len(n)} seasons, every season has all its matches")
    check(not m.duplicated(["season", "home", "away"]).any(), "no fixture appears twice")
    check(m.groupby("season").home.nunique().isin([20, 22]).all() and (t.groupby(["season", "team"]).size().groupby("season").nunique() == 1).all(), "every club played the same number of matches")
    check(m.match_date.notna().all() and all(pd.Timestamp(int(s[:4]), 7, 15) < d < pd.Timestamp(int(s[:4]) + 1, 8, 1) for s, d in zip(m.season, m.match_date)), "every date falls inside its season")
    top = full[full.position == 1].set_index("season").team
    check(all(top[s] == w for s, w in CHAMPIONS.items()), f"known champions match ({len(CHAMPIONS)} seasons)")
    check(c.spell.notna().all(), "every Chelsea match has a manager")
    edge = c[c.match_date.isin(managers.start) | c.match_date.isin(managers.end)]
    print("      matches on a handover date:", edge[["match_date", "opponent", "spell"]].values.tolist())

    s = c.groupby("spell").agg(matches=("pts", "size"), won=("pts", lambda x: (x == 3).sum()), drawn=("pts", lambda x: (x == 1).sum()), lost=("pts", lambda x: (x == 0).sum()),
        gf=("gf", "sum"), ga=("ga", "sum"), points=("pts", "sum"), typical_points=("typical_pts", "sum"), opp_elo=("opp_elo", "mean")).reset_index()
    s["ppg"], s["typical_ppg"] = s.points / s.matches, s.typical_points / s.matches
    s["above_typical"] = s.ppg - s.typical_ppg
    # Likely range: redraw each spell's matches at random 4,000 times and keep the middle 95%.
    rng = np.random.default_rng(7)
    ranges = {}
    for k, g in c.groupby("spell"):
        d = (g.pts - g.typical_pts).values
        ranges[k] = np.percentile(rng.choice(d, (4000, len(d))).mean(1), [2.5, 97.5]) if len(d) >= MIN_MATCHES else (np.nan, np.nan)
    s["low"], s["high"] = zip(*[ranges[k] for k in s.spell])
    s["enough"] = s.matches >= MIN_MATCHES
    s = managers.merge(s, on="spell")
    times = collections.Counter(s.manager); seen = collections.Counter(); names = []
    for x in s.manager:
        seen[x] += 1; names.append(f"{x} ({seen[x]})" if times[x] > 1 else x)
    s["label"] = names
    s["years"] = [f"{a.year}" if a.year == min(b.year, 2026) else f"{a.year} to {b.year}" for a, b in zip(s.start, s.end)]

    # Before and after a change in mid-season: up to 10 league matches each side, same season only.
    # Caretakers' few matches are left out, so the permanent or interim handover is what gets compared.
    rows = []
    main_spells = set(managers.spell[managers.role != "Caretaker"])
    cc = c[c.spell.isin(main_spells)].reset_index(drop=True)
    f2 = cc.groupby("spell").head(1)
    for i in f2.index[1:]:
        if cc.season[i] != cc.season[i - 1]: continue
        b = cc[max(0, i - 10):i]; a = cc[i:i + 10]
        b = b[b.season == cc.season[i]]; a = a[(a.season == cc.season[i]) & (a.spell == cc.spell[i])]
        rows.append((cc.season[i], int(cc.spell[i - 1]), int(cc.spell[i]), len(b), len(a), b.pts.mean(), a.pts.mean(), (b.pts - b.typical_pts).mean(), (a.pts - a.typical_pts).mean()))
    change = pd.DataFrame(rows, columns=["season", "spell_out", "spell_in", "n_before", "n_after", "ppg_before", "ppg_after", "adj_before", "adj_after"])
    lab = s.set_index("spell").label
    change["manager_out"], change["manager_in"] = change.spell_out.map(lab), change.spell_in.map(lab)
    change["enough"] = (change.n_before >= 6) & (change.n_after >= 6)

    # Do bad runs end by themselves? Runs of 10 matches at least 0.4 points a match below typical, then the next 10.
    runs = [(r.season, r.manager_out, "Changed manager", r.adj_before, r.adj_after) for r in change[change.enough & (change.adj_before <= -0.4)].itertuples()]
    for (season, k), g in c.groupby(["season", "spell"]):
        d, i = (g.pts - g.typical_pts).values, 10
        while i + 10 <= len(d):
            if d[i - 10:i].mean() <= -0.4: runs.append((season, lab[k], "Kept manager", d[i - 10:i].mean(), d[i:i + 10].mean())); i += 10
            else: i += 1
    bad_runs = pd.DataFrame(runs, columns=["season", "manager", "what_happened", "adj_before", "adj_after"])
    bad_runs.insert(0, "run_id", range(1, len(bad_runs) + 1))

    seasons = full[full.team == "Chelsea"].merge(c.groupby("season").agg(typical_points=("typical_pts", "sum"), elo_end=("elo", "last"), won=("pts", lambda x: (x == 3).sum()),
        drawn=("pts", lambda x: (x == 1).sum()), lost=("pts", lambda x: (x == 0).sum())).reset_index(), on="season")
    seasons["ppg"] = seasons.pts / seasons.played

    # Tables for the dashboard (star schema)
    c["result"] = np.where(c.pts == 3, "Win", np.where(c.pts == 1, "Draw", "Loss"))
    c["match_id"] = range(1, len(c) + 1)
    opp = pd.DataFrame({"opponent": sorted(c.opponent.unique())}); opp.insert(0, "opponent_id", range(1, len(opp) + 1))
    seasons.insert(0, "season_id", seasons.season.str[:4].astype(int))
    c["season_id"] = c.season.str[:4].astype(int)
    c = c.merge(opp, on="opponent")
    c = c.sort_values("match_id")
    fact = c[["match_id", "match_date", "season_id", "match_no", "spell", "opponent_id", "venue", "opp_group", "result", "gf", "ga", "pts", "typical_pts", "elo", "opp_elo"]]
    s["end"] = s["end"].where(s["end"] < "2100")
    man = s[["spell", "label", "manager", "role", "start", "end", "years", "matches", "enough", "typical_ppg", "above_typical", "low", "high"]].rename(columns={"start": "start_date", "end": "end_date"})
    dates = pd.DataFrame({"date": pd.date_range("1992-07-01", "2026-06-30")})
    dates["year"], dates["month_no"], dates["month"] = dates.date.dt.year, dates.date.dt.month, dates.date.dt.strftime("%b")
    dates["season_id"] = dates.year - (dates.month_no < 7)
    late = dates.date.between("2020-07-01", "2020-07-31"); dates.loc[late, "season_id"] = 2019
    dim_season = seasons[["season_id", "season", "position", "pts", "won", "drawn", "lost", "gf", "ga", "gd", "played", "typical_points"]]
    check(fact.match_id.is_unique and man.spell.is_unique and dim_season.season_id.is_unique and dates.date.is_unique, "every key is unique")
    check(fact.groupby("season_id").pts.sum().equals(dim_season.set_index("season_id").pts), "match points add up to the season totals")
    check(fact.notna().all().all(), "no gaps in the match table")
    for name, frame in {"fact_matches": fact, "dim_manager": man, "dim_season": dim_season, "dim_opponent": opp, "dim_date": dates, "manager_change": change, "bad_runs": bad_runs}.items():
        nums = frame.select_dtypes("number").columns
        frame = frame.copy(); frame[nums] = frame[nums].round(4)
        frame.to_csv(OUT / f"{name}.csv", index=False, date_format="%Y-%m-%d"); print(f"{name}.csv: {len(frame):,} rows")
    write_site(fact, opp, man.merge(s[["spell", "ppg", "won", "gf", "ga"]], on="spell"), dim_season, bad_runs)
    print(bad_runs.groupby("what_happened")[["adj_before", "adj_after"]].agg(["mean", "size"]).round(3))
    print("typical Chelsea strength", round(typical), "| expected vs real points, all teams:", round(worth((t.elo - t.opp_elo).values, (t.venue == "Home").values).mean(), 3), round(t.pts.mean(), 3))

main()
