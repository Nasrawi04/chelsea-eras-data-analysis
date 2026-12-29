# Expected goals (xG): how likely is each shot to go in?
# Run from the project folder: Rscript r/xg_model.R
suppressPackageStartupMessages(library(tidyverse))

shots <- read_csv("data/private/shots_2015_16.csv", show_col_types = FALSE) |>
  filter(type != "Own goal") |>
  mutate(
    # The pitch is 120 by 80 yards. The goal is at x = 120, with posts at y = 36 and y = 44.
    distance = sqrt((120 - x)^2 + (40 - y)^2),
    angle    = abs(atan2(44 - y, 120 - x) - atan2(36 - y, 120 - x)),   # how much of the goal the shooter sees
    kind     = case_when(type == "Penalty" ~ "Penalty", type == "Free Kick" ~ "Free kick", body == "Head" ~ "Header", .default = "Foot"),
    keeper_away = coalesce(sqrt((keeper_x - 120)^2 + (keeper_y - 40)^2), 1)
  )
open_play <- shots |> filter(kind != "Penalty")

# Train on five matches out of six, test on the rest. Whole matches stay together, so nothing leaks across.
set.seed(7)
ids  <- sort(unique(shots$match_id))
fold <- tibble(match_id = ids, fold = sample(rep(1:6, length.out = length(ids))))
open_play <- open_play |> left_join(fold, by = "match_id")

simple <- goal ~ distance + angle
full   <- goal ~ log(distance) + angle + kind + in_way + pressure + first_time + keeper_away + log(distance):kind

log_loss <- function(goal, p) -mean(goal * log(p) + (1 - goal) * log(1 - p))
brier    <- function(goal, p) mean((goal - p)^2)

# Cross-validation: every shot is scored by a model that never saw its match
tested <- map_dfr(1:6, \(k) {
  train <- open_play |> filter(fold != k); test <- open_play |> filter(fold == k)
  test |> mutate(
    baseline = mean(train$goal),
    p_simple = predict(glm(simple, binomial, train), test, type = "response"),
    p_full   = predict(glm(full,   binomial, train), test, type = "response"))
})
scores <- tested |>
  select(goal, `Same chance for every shot` = baseline, `Distance and angle` = p_simple, `My full model` = p_full, `StatsBomb's own model` = statsbomb_xg) |>
  pivot_longer(-goal, names_to = "model", values_to = "p") |>
  summarise(log_loss = log_loss(goal, p), brier = brier(goal, p), goals = sum(goal), expected = sum(p), .by = model)

calibration <- tested |> mutate(group = ntile(p_full, 10)) |> summarise(predicted = mean(p_full), actual = mean(goal), shots = n(), .by = group) |> arrange(group)

# Each shot keeps the score from the model that never saw it. Penalties get the season's average.
pen_rate <- mean(shots$goal[shots$kind == "Penalty"])
xg <- shots |> left_join(tested |> select(match_id, minute, period, player, x, y, statsbomb_xg, p_full) |> distinct(), by = join_by(match_id, minute, period, player, x, y, statsbomb_xg)) |>
  mutate(xg = if_else(kind == "Penalty", pen_rate, p_full))
stopifnot(nrow(xg) == nrow(shots), !anyNA(xg$xg))
write_csv(xg, "data/private/shots_with_xg.csv")
write_csv(scores, "data/processed/xg_scores.csv"); write_csv(calibration, "data/processed/xg_calibration.csv")
if (sys.nframe() == 0) { print(scores); print(calibration); print(summary(glm(full, binomial, open_play))$coefficients |> round(3)) }
