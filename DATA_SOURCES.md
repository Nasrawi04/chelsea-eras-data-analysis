# Data sources

| Source | Used for | Licence | Downloaded |
|---|---|---|---|
| [openfootball/england](https://github.com/openfootball/england) | Every Premier League result, 1992/93 to 2025/26 | CC0, public domain | 2026-12-29, version in `data/raw/openfootball-commit.txt` |
| [Wikidata](https://www.wikidata.org/wiki/Q9616) | First list of Chelsea managers and dates | CC0 | 2026-12-29 |
| [Wikipedia: List of Chelsea F.C. managers](https://en.wikipedia.org/wiki/List_of_Chelsea_F.C._managers) | Second check, and dates Wikidata was missing | Facts only, no text copied | 2026-12-29 |
| [StatsBomb open data](https://github.com/statsbomb/open-data) | Premier League 2015/16: shots, player actions, minutes | [Their user agreement](https://github.com/statsbomb/open-data/blob/master/LICENSE.pdf) | 2026-12-30 |

**StatsBomb rules (read 2026-12-30):** published analysis must credit them and show their logo. No commercial use and no sharing the data, so `data/private/` stays off GitHub. They ask users to register, but the old sign-up page now leads to a sales page, and no free form was found. Nasser accepted the agreement on 2026-12-30.

How this project follows them (checked again 2026-12-30: agreement unchanged since October 2023, repo now at `hudl/open-data`, still public):
- Publish finished pictures and findings only. No shot list, no table of player stats, and no shot data inside the website's files.
- Every page and picture made from this data says "Data: StatsBomb" and shows their logo, taken from their own repo and not altered.
- No ads, sales or paid use of this part.
- Fair wording about players and clubs, and the findings are ours, not StatsBomb's.
- `src/fetch_shots.py` is code only. Anyone who runs it gets the data from StatsBomb under the same agreement.

- `data/reference/managers.csv` is a small list made by hand from Wikidata and Wikipedia.
- The 2026/27 file had only 60 results, so that season and Xabi Alonso are left out.
- League matches only: no cups and no European games.
- Independent project, not connected to Chelsea FC or the Premier League. No crest, photos or official fonts.
