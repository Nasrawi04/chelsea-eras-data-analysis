# What went wrong in 2015/16? Needs r/xg_model.R to have run. Run from the project folder: Rscript r/season.R
suppressPackageStartupMessages(library(tidyverse))
source("r/look.R")

shots   <- read_csv("data/private/shots_with_xg.csv", show_col_types = FALSE)
results <- read_csv("data/private/matches_2015_16.csv", show_col_types = FALSE)

# One row per club per match, with goals and expected goals both ways
made <- shots |> summarise(xg = sum(xg), shot_goals = sum(goal), shots = n(), .by = c(match_id, team))
both <- bind_rows(
  results |> transmute(match_id, match_date, team = home, opponent = away, gf = home_goals, ga = away_goals),
  results |> transmute(match_id, match_date, team = away, opponent = home, gf = away_goals, ga = home_goals)) |>
  left_join(made, by = c("match_id", "team")) |>
  left_join(made |> rename(opponent = team, xga = xg, shot_goals_against = shot_goals, shots_against = shots), by = c("match_id", "opponent")) |>
  mutate(across(where(is.numeric), \(v) coalesce(v, 0)), pts = case_when(gf > ga ~ 3, gf == ga ~ 1, .default = 0))
league <- both |> summarise(pts = sum(pts), xg = sum(xg), xga = sum(xga), .by = team) |> mutate(diff = xg - xga, chance_rank = rank(-diff))

chelsea <- both |> filter(team == "Chelsea") |> arrange(match_date) |>
  mutate(manager = case_when(match_date <= as.Date("2015-12-17") ~ "Mourinho", match_date <= as.Date("2015-12-19") ~ "Holland", .default = "Hiddink"))
stopifnot(sum(chelsea$pts) == 50, sum(chelsea$manager == "Mourinho") == 16, sum(chelsea$manager == "Hiddink") == 21)
spells <- chelsea |> summarise(matches = n(), across(c(pts, gf, ga, shot_goals, shot_goals_against, xg, xga, shots, shots_against), sum), .by = manager)

# Replay every match 10,000 times: each shot goes in with its own chance
set.seed(7); N <- 10000
replay <- function(id, who) { p <- shots$xg[shots$match_id == id & (shots$team == "Chelsea") == who]; if (!length(p)) return(integer(N)); colSums(matrix(runif(length(p) * N), length(p)) < p) }
sim <- map(chelsea$match_id, \(id) { f <- replay(id, TRUE); a <- replay(id, FALSE); ifelse(f > a, 3, ifelse(f == a, 1, 0)) })
expected <- map_dfr(c("Mourinho", "Hiddink"), \(m) { t <- reduce(sim[chelsea$manager == m], `+`); real <- spells$pts[spells$manager == m]; tibble(manager = m, real, typical = mean(t), low = quantile(t, .025), high = quantile(t, .975), this_low = mean(t <= real)) })

# Shot maps: half a pitch, goal at the top
arc <- tibble(a = seq(0, 2 * pi, length.out = 200), x = 108 + 10 * cos(a), y = 40 + 10 * sin(a)) |> filter(x < 102)
pitch <- list(
  annotate("rect", xmin = 0, xmax = 80, ymin = 76, ymax = 120, fill = NA, colour = "#5a73a8"), annotate("rect", xmin = 18, xmax = 62, ymin = 102, ymax = 120, fill = NA, colour = "#5a73a8"),
  annotate("rect", xmin = 30, xmax = 50, ymin = 114, ymax = 120, fill = NA, colour = "#5a73a8"), annotate("rect", xmin = 36, xmax = 44, ymin = 120, ymax = 121.6, fill = NA, colour = TEXT, linewidth = .9),
  geom_path(data = arc, aes(y, x), colour = "#5a73a8", inherit.aes = FALSE), annotate("point", x = 40, y = 108, colour = "#5a73a8", size = 1))
shot_map <- function(d, colour) ggplot(d |> filter(x >= 76) |> arrange(goal), aes(y, x)) + pitch +
  geom_point(aes(size = xg, fill = factor(goal), alpha = factor(goal)), shape = 21, colour = TEXT, stroke = .35) +
  scale_size_area(max_size = 13, limits = c(0, 1)) + scale_fill_manual(values = c("0" = "#6f83a8", "1" = colour)) + scale_alpha_manual(values = c("0" = .38, "1" = 1)) +
  coord_fixed(xlim = c(0, 80), ylim = c(76, 122)) + labs(caption = credit) + look + theme(axis.text = element_blank(), axis.title = element_blank(), panel.grid.major = element_blank(), plot.margin = margin(4, 4, 6, 4))
early <- chelsea$match_id[chelsea$manager == "Mourinho"]
ours <- shots |> filter(match_id %in% early, team == "Chelsea"); theirs <- shots |> filter(match_id %in% early, team != "Chelsea")
save("shots-for", shot_map(ours, BLUE), 7, 4.35); save("shots-against", shot_map(theirs, GOLD), 7, 4.35)

# Goals against expected goals
bars <- spells |> filter(manager != "Holland") |> transmute(manager = factor(paste0(manager, ", ", matches, " matches"), levels = c("Mourinho, 16 matches", "Hiddink, 21 matches")),
  `Scored_Expected` = xg, `Scored_Real` = shot_goals, `Let in_Expected` = xga, `Let in_Real` = shot_goals_against) |>
  pivot_longer(-manager, names_to = c("way", "kind"), names_sep = "_") |> mutate(way = factor(way, c("Scored", "Let in")), kind = factor(kind, c("Expected", "Real")), shade = if_else(kind == "Expected", "e", as.character(way)))
save("goals-expected", ggplot(bars, aes(way, value, fill = shade, group = kind)) + geom_col(position = position_dodge(.78), width = .7) +
  geom_text(aes(label = if_else(kind == "Expected", sprintf("%.1f\nexpected", value), sprintf("%.0f\nreal", value))), position = position_dodge(.78), vjust = -.25, colour = TEXT, size = 4.2, lineheight = .95, family = "Helvetica Neue") +
  facet_wrap(~manager) + scale_fill_manual(values = c(e = "#6f83a8", Scored = BLUE, `Let in` = GOLD)) + scale_y_continuous(limits = c(0, 46), breaks = NULL) + labs(x = NULL, y = NULL, caption = paste0("Own goals left out. ", credit)) +
  look + theme(panel.grid.major = element_blank(), strip.text = element_text(colour = TEXT, size = 15, face = "bold")), 8, 4.8)

# The league: chances against points
labels <- tribble(~team, ~label, ~side, "Chelsea", "Chelsea", 0, "Leicester City", "Leicester", 0, "Arsenal", "Arsenal", 1, "Manchester City", "Man City", 1, "Tottenham Hotspur", "Tottenham", -1,
  "Manchester United", "Man United", -1, "West Ham United", "West Ham", 1, "Southampton", "Southampton", 0, "Liverpool", "Liverpool", 1, "Aston Villa", "Aston Villa", 0) |> left_join(league, by = "team")
save("league", ggplot(league, aes(diff, pts)) + geom_vline(xintercept = 0, colour = SOFT) + geom_point(aes(colour = team == "Chelsea", size = team == "Chelsea")) +
  geom_text(data = labels, aes(x = diff + side * 1.1, label = label, hjust = (1 - side) / 2, vjust = if_else(side == 0, -1.1, .4), fontface = if_else(team == "Chelsea", "bold", "plain")), colour = TEXT, size = 4.3, family = "Helvetica Neue") +
  scale_colour_manual(values = c("#8ea0c6", BLUE)) + scale_size_manual(values = c(3, 6)) + scale_y_continuous(limits = c(14, 87)) + scale_x_continuous(limits = c(-30, 34), labels = \(v) sub("-", "\u2212", if_else(v > 0, paste0("+", v), as.character(v)))) +
  labs(x = "Expected goals made minus expected goals allowed", y = "Points", caption = credit) + look, 8, 5.2)

# How honest are the model's chances?
cal <- read_csv("data/processed/xg_calibration.csv", show_col_types = FALSE)
save("calibration", ggplot(cal, aes(predicted, actual)) + geom_abline(colour = SOFT, linetype = 2) + geom_point(colour = BLUE, size = 4) + scale_x_continuous(labels = scales::percent, limits = c(0, .37)) + scale_y_continuous(labels = scales::percent, limits = c(0, .37)) +
  annotate("text", x = .235, y = .205, label = "Perfect match", colour = SOFT, hjust = 0, size = 4.2, family = "Helvetica Neue") + labs(x = "Chance the model gave", y = "Shots that went in", caption = credit) + look, 7, 4.8)
if (sys.nframe() == 0) { print(spells, width = 200); print(expected); print(league |> arrange(chance_rank) |> filter(chance_rank < 10)) }
