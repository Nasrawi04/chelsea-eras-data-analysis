# My turn: goals Chelsea let in by season
library(tidyverse)

# 1. Load a table (like pd.read_csv)
seasons <- read_csv("data/processed/dim_season.csv", show_col_types = FALSE)

# 2. Clean it. |> means "then": take seasons, then keep..., then add...
chart_data <- seasons |>
  filter(played == 38) |>                       # keep only 38-game seasons, so points compare fairly
  mutate(champions = position == 1)             # add a TRUE/FALSE column

# 3. Draw it. aes() says which column goes where, and + adds each layer
first_chart <- ggplot(chart_data, aes(x = season_id + 1, y = ga, fill = champions)) +
  geom_col() +
  scale_fill_manual(values = c("TRUE" = "#1f5fd0", "FALSE" = "#a9b8d6"), guide = "none") +
  labs(
    title = "Since 1992, every Chelsea title came with 33 or fewer let in",
    subtitle = "Goals let in by the year each season ended. Blue: champions",
    x = NULL, y = "Goals let in", caption = "Results: openfootball"
  ) +
  theme_minimal(base_size = 14) +
  theme(panel.grid.major.x = element_blank(), panel.grid.minor = element_blank(), plot.title = element_text(face = "bold"))

# 4. Save it as a picture
ggsave("r/goals-let-in.png", first_chart, width = 9, height = 5, bg = "white")
