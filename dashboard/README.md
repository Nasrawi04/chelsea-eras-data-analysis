# Power BI dashboard

Built in Power BI Desktop on a star schema: one table of 1,304 matches linked to managers, seasons, opponents and dates.

| Seasons | Managers |
|---|---|
| ![Seasons](../docs/dashboard-seasons.jpg) | ![Managers](../docs/dashboard-managers.jpg) |
| **Changes** | **Season detail** |
| ![Changes](../docs/dashboard-changes.jpg) | ![Season detail](../docs/dashboard-season-detail.jpg) |

- `measures.md`: what each formula does. The DAX itself is in `project/chelsea.SemanticModel/definition/tables/_Measures.tmdl`.
- `checks.csv`: 37 answers worked out in Python and compared with Power BI. All match.
- `project/`: the report as text files. Open `chelsea.pbip`, then set the `DataFolder` parameter to your copy of `data/processed`.
