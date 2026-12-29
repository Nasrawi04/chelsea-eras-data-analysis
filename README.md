# Chelsea Eras

A data analysis project with Python, R, Power BI, machine learning and D3.

**Which managers did better than a typical Chelsea side, and does changing the manager help?**

1. **Four spells were clearly better than typical.** José Mourinho's first (+0.55 points a match), Avram Grant (+0.52), Antonio Conte (+0.36) and Carlo Ancelotti (+0.27, only just). Glenn Hoddle and Graham Potter were clearly below. The other 15 can't be told apart from a typical side.
2. **After a bad run, results ended up about the same either way.** −0.17 points a match against typical with a new manager, −0.18 without. That is 17 runs, so it is a pattern, not proof.
3. **All five league titles since 1992 came between 2005 and 2017.** The best season was 2004-05: 95 points and 15 goals let in.
4. **In 2015/16 the chances were even, the goals weren't.** Over Mourinho's 16 league matches both sides' shots were worth 19.7 goals. Chelsea scored 15 of theirs and let in 26.

![A stadium where every seat is one league match](docs/site.jpg)

## Power BI dashboard
![Managers page](docs/dashboard-managers.jpg)

Three pages and a season page you open by right-clicking a season. See [every page and formula](dashboard/README.md).

## The 2015/16 report, in R
![Chelsea's shots in Mourinho's 16 league matches](site/img/shots-for.png)

An expected goals model, 10,000 replays of each match, and a map of which players played alike. Source: [r/report.qmd](r/report.qmd).

| Model | Log loss (lower is better) |
|---|---|
| Same chance for every shot | 0.310 |
| Distance and angle only | 0.279 |
| My model | 0.266 |
| StatsBomb's own model | 0.253 |

Each shot was scored by a version of the model that had never seen its match. The same model in Python scored 0.266 too.

## The data
1,304 Chelsea league matches from 1992/93 to 2025/26, from [openfootball](https://github.com/openfootball/england) (public domain). Shots and player actions for 2015/16 are from [StatsBomb open data](https://github.com/statsbomb/open-data), used under their agreement and not included here. Details: [DATA_SOURCES.md](DATA_SOURCES.md).

## Run it
Put openfootball's Premier League files for each season into `data/raw/`, named like `2004-05.txt`, then:

```bash
python -m venv .venv && .venv/bin/pip install -r requirements.txt
```
```bash
.venv/bin/python src/build.py
```
```bash
node serve.mjs
```

For the R report you also need R (tidyverse, ggrepel) and Quarto. Read StatsBomb's agreement first, because the first command downloads their data.

```bash
.venv/bin/python src/fetch_shots.py
```
```bash
sh r/build.sh
```
```bash
.venv/bin/python src/xg_check.py
```

`build.py` reads the results, runs its checks and stops if one fails, then writes the dashboard tables and the website file.

## How the numbers work
- **Strength:** every club gets an Elo rating from results only. It moves after each match, more when the result is a surprise.
- **Typical Chelsea side:** Chelsea's average rating over all 34 seasons. A logistic regression, trained on every league match, gives the points a side of that strength gets on average from each fixture.
- **Points above typical:** the points Chelsea won, minus that average. It adjusts for how hard the fixtures were.
- **Likely range:** each spell's matches are redrawn at random 4,000 times (a bootstrap), keeping the middle 95% of results.
- **Bad run:** 10 league matches at least 0.4 points a match below typical.

## Limits
- The numbers describe the club's results during a spell, not the manager alone. Players, injuries and spending matter too.
- League matches only, so cups and the Champions League don't count.
- Spells under 19 league matches are not ranked. Guus Hiddink's first spell was higher than any (+0.87), but over 13 matches.
- The runs that ended in a new manager were worse to begin with, and a few runs overlap.
- The R report covers one season. Expected goals ignore how good the shooter and the keeper are, and similar numbers between players show style, not quality.
- The 2026/27 season is left out because the source was missing most of its results.

Data for the R report: StatsBomb

<img src="site/img/statsbomb-logo.png" alt="StatsBomb" width="220">

Licences for each file: [LICENSES.md](LICENSES.md). Independent, and not connected to Chelsea FC or the Premier League.
