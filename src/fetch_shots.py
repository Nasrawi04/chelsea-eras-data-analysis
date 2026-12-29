"""StatsBomb open data, Premier League 2015/16: keep shots, player actions and minutes. Run once: .venv/bin/python src/fetch_shots.py
Their agreement does not allow sharing the data, so everything goes to data/private/, which is not on GitHub."""
import collections, json, math, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import pandas as pd

BASE = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"
OUT = Path(__file__).resolve().parent.parent / "data/private"

def get(path):
    out = subprocess.run(["curl", "-sSfL", "--compressed", "--retry", "4", "--retry-all-errors", "-m", "120", f"{BASE}/{path}"], capture_output=True, check=True).stdout
    return json.loads(out)

to_goal = lambda p: math.hypot(120 - p[0], 40 - p[1])

def between(ball, p):
    """Is a player inside the triangle from the ball to the two posts?"""
    side = lambda a, b, c: (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1])
    d = [side(p, ball, (120, 36)), side(p, (120, 36), (120, 44)), side(p, (120, 44), ball)]
    return not (min(d) < 0 < max(d))

def one_match(m):
    mid, events = m["match_id"], get(f"events/{m['match_id']}.json")
    end = max((e["minute"] + e["second"] / 60 for e in events if e["type"]["name"] == "Half End"), default=90)
    on, off, info, act, shots = {}, {}, {}, collections.defaultdict(collections.Counter), []
    for e in events:
        kind, team, now = e["type"]["name"], e["team"]["name"], e["minute"] + e["second"] / 60
        if kind == "Starting XI":
            for p in e["tactics"]["lineup"]: on[p["player"]["id"]] = 0; info[p["player"]["id"]] = (p["player"]["name"], team)
        if "player" not in e: continue
        pid = e["player"]["id"]; a = act[pid]; info.setdefault(pid, (e["player"]["name"], team))
        if e.get("position"): a["pos:" + e["position"]["name"]] += 1
        if kind == "Substitution":
            off[pid] = now; new = e["substitution"]["replacement"]; on[new["id"]] = now; info[new["id"]] = (new["name"], team)
        card = (e.get("bad_behaviour") or e.get("foul_committed") or {}).get("card", {}).get("name", "")
        if card in ("Red Card", "Second Yellow"): off[pid] = now
        at = e.get("location")
        if kind == "Pass":
            p = e["pass"]; done = "outcome" not in p; a["passes"] += 1; a["passes_done"] += done
            a["key_passes"] += bool(p.get("shot_assist") or p.get("goal_assist")); a["assists"] += bool(p.get("goal_assist")); a["crosses"] += bool(p.get("cross"))
            a["long_passes"] += p["length"] >= 35
            a["forward_passes"] += done and to_goal(p["end_location"]) <= .75 * to_goal(at)
        elif kind == "Carry": a["forward_carries"] += to_goal(e["carry"]["end_location"]) <= .75 * to_goal(at) and to_goal(at) - to_goal(e["carry"]["end_location"]) >= 5
        elif kind == "Dribble": a["dribbles"] += e["dribble"]["outcome"]["name"] == "Complete"
        elif kind == "Duel" and e["duel"]["type"]["name"] == "Tackle": a["tackles"] += 1
        elif kind in ("Interception", "Clearance", "Block", "Pressure", "Ball Recovery", "Foul Won"): a[kind.lower().replace(" ", "_") + "s"] += 1
        if any(e.get(k, {}).get("aerial_won") for k in ("pass", "shot", "clearance", "miscontrol")): a["aerials_won"] += 1
        if at and at[0] >= 102 and 18 <= at[1] <= 62 and kind in ("Pass", "Shot", "Dribble", "Ball Receipt*", "Carry"): a["box_actions"] += kind != "Carry"
        if kind == "Shot":
            s = e["shot"]; frame = s.get("freeze_frame") or []; foes = [f for f in frame if not f["teammate"]]
            keeper = next((f["location"] for f in foes if f["position"]["name"] == "Goalkeeper"), None)
            goal = s["outcome"]["name"] == "Goal"; pen = s["type"]["name"] == "Penalty"
            if not pen: a["shots"] += 1; a["goals"] += goal
            shots.append(dict(match_id=mid, match_date=m["match_date"], home=m["home_team"]["home_team_name"], away=m["away_team"]["away_team_name"], period=e["period"], minute=e["minute"], team=team,
                player=e["player"]["name"], x=at[0], y=at[1], outcome=s["outcome"]["name"], goal=int(goal), type=s["type"]["name"], body=s["body_part"]["name"], technique=s["technique"]["name"],
                pattern=e["play_pattern"]["name"], pressure=int(e.get("under_pressure", False)), first_time=int(s.get("first_time", False)), has_frame=int(bool(frame)),
                in_way=sum(between(at, f["location"]) for f in foes if f["position"]["name"] != "Goalkeeper"), keeper_x=keeper and keeper[0], keeper_y=keeper and keeper[1], statsbomb_xg=s["statsbomb_xg"]))
        other = m["away_team"]["away_team_name"] if team == m["home_team"]["home_team_name"] else m["home_team"]["home_team_name"]   # an own goal counts for them
        if kind == "Own Goal Against": shots.append(dict(match_id=mid, match_date=m["match_date"], home=m["home_team"]["home_team_name"], away=m["away_team"]["away_team_name"], period=e["period"], minute=e["minute"], team=other, player=e["player"]["name"], outcome="Own goal", goal=0, type="Own goal"))
    players = [dict(match_id=mid, player_id=k, player=info[k][0], team=info[k][1], minutes=max(0, off.get(k, end) - t), **act[k]) for k, t in on.items()]
    return shots, players

def names(m):
    return {p["player_id"]: p["player_nickname"] or p["player_name"] for t in get(f"lineups/{m['match_id']}.json") for p in t["lineup"]}

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    matches = get("matches/2/27.json")
    with ThreadPoolExecutor(10) as pool: done = list(pool.map(one_match, matches))
    pd.DataFrame([dict(match_id=m["match_id"], match_date=m["match_date"], home=m["home_team"]["home_team_name"], away=m["away_team"]["away_team_name"], home_goals=m["home_score"], away_goals=m["away_score"]) for m in matches]).to_csv(OUT / "matches_2015_16.csv", index=False)
    shots = pd.DataFrame([s for d in done for s in d[0]]); shots.to_csv(OUT / "shots_2015_16.csv", index=False)
    players = pd.DataFrame([p for d in done for p in d[1]]).fillna(0); players.to_csv(OUT / "players_2015_16.csv", index=False)
    with ThreadPoolExecutor(10) as pool: short = {k: v for d in pool.map(names, matches) for k, v in d.items()}
    pd.DataFrame(short.items(), columns=["player_id", "short_name"]).to_csv(OUT / "names_2015_16.csv", index=False)
    print(len(matches), "matches,", len(shots), "shots,", players.player_id.nunique(), "players")

main()
