# Which players played alike in 2015/16? Run from the project folder: Rscript r/players.R
suppressPackageStartupMessages(library(tidyverse))
source("r/look.R")
MIN_MINUTES <- 900   # ten full matches; below that, one good game can bend the numbers

raw   <- read_csv("data/private/players_2015_16.csv", show_col_types = FALSE)
names <- read_csv("data/private/names_2015_16.csv", show_col_types = FALSE)
position <- raw |> select(player_id, starts_with("pos:")) |> summarise(across(everything(), sum), .by = player_id) |>
  pivot_longer(-player_id, names_to = "position", names_prefix = "pos:") |> slice_max(value, n = 1, by = player_id, with_ties = FALSE) |> select(-value)
totals <- raw |> select(-match_id, -starts_with("pos:"), -player) |> summarise(across(where(is.numeric), sum), team = last(team), .by = player_id) |>
  left_join(position, by = "player_id") |> left_join(names, by = "player_id") |>
  filter(minutes >= MIN_MINUTES, position != "Goalkeeper") |>
  mutate(role = case_when(str_detect(position, "Center Back") ~ "Centre-back", str_detect(position, "Back") ~ "Full-back", str_detect(position, "Forward") ~ "Striker",
    str_detect(position, "Wing|Left Midfield|Right Midfield|Attacking") ~ "Winger or attacking midfielder", .default = "Central midfielder"))

# Per 90 minutes, so players with different playing time can be compared
stats <- c("shots", "goals", "key_passes", "assists", "crosses", "dribbles", "box_actions", "forward_passes", "forward_carries", "long_passes", "passes",
           "tackles", "interceptions", "clearances", "blocks", "pressures", "ball_recoverys", "aerials_won", "foul_wons")
per90 <- totals |> mutate(across(all_of(stats), \(v) v / minutes * 90), pass_success = passes_done / (passes * minutes / 90))
m <- per90 |> select(all_of(stats), pass_success) |> scale()   # same scale, so passes don't drown out goals

# PCA squeezes 20 numbers into a few that keep most of the differences
pca  <- prcomp(m); share <- pca$sdev^2 / sum(pca$sdev^2); keep <- which(cumsum(share) >= .8)[1]
space <- pca$x[, 1:keep]

# k-means puts players into groups. Silhouette: 1 is well separated, 0 is no real groups.
d <- as.matrix(dist(space))
silhouette <- function(g) mean(sapply(seq_along(g), \(i) { own <- g == g[i]; own[i] <- FALSE; if (!any(own)) return(0); a <- mean(d[i, own]); b <- min(tapply(d[i, g != g[i]], g[g != g[i]], mean)); (b - a) / max(a, b) }))
set.seed(7)
fits <- map(2:8, \(k) kmeans(space, k, nstart = 50)); quality <- map_dbl(fits, \(f) silhouette(f$cluster))
best <- fits[[which.max(quality)]]; per90$group <- best$cluster

# Closest five players to each one
diag(d) <- Inf
near <- map_dfr(seq_len(nrow(d)), \(i) { o <- order(d[i, ])[1:5]; tibble(player = per90$short_name[i], team = per90$team[i], role = per90$role[i], rank = 1:5, match = per90$short_name[o], match_team = per90$team[o], match_role = per90$role[o], distance = d[i, o]) })
hit <- mean(near$role[near$rank == 1] == near$match_role[near$rank == 1]); base <- sum((table(per90$role) / nrow(per90))^2)
# Picture: the first two parts of the PCA, with Chelsea's players named
dots <- tibble(player = per90$short_name, team = per90$team, role = per90$role, a = pca$x[, 1], b = pca$x[, 2])
draw_players <- function() {
  ours <- filter(dots, team == "Chelsea"); set.seed(3)
  ggplot(dots, aes(a, b)) + geom_vline(xintercept = 0, colour = "#2c4373") + geom_hline(yintercept = 0, colour = "#2c4373") +
    geom_point(data = filter(dots, team != "Chelsea"), colour = "#6f83a8", alpha = .55, size = 2.2) + geom_point(data = ours, colour = BLUE, size = 4) +
    ggrepel::geom_text_repel(data = ours, aes(label = str_replace(player, "^.* (?=\\S+$)", "")), colour = TEXT, size = 4.3, family = "Helvetica Neue", fontface = "bold", bg.color = NAVY, bg.r = .15, segment.colour = SOFT, min.segment.length = .4, box.padding = .45) +
    labs(x = "Defends  \u2190   \u2192  Attacks", y = "On the ball more  \u2190   \u2192  In the air and the box more", caption = credit) + look + theme(axis.text = element_blank(), panel.grid.major = element_blank())
}
if (sys.nframe() == 0) {
  cat(nrow(per90), "players;", keep, "parts keep", round(sum(share[1:keep]) * 100), "%; first two", round(share[1:2] * 100), "\n"); print(round(setNames(quality, 2:8), 3)); print(table(per90$role, per90$group))
  cat("closest player has the same role:", round(hit * 100), "% ; by chance", round(base * 100), "%\n")
  print(round(pca$rotation[, 1:2], 2)); print(near |> filter(team == "Chelsea") |> mutate(x = paste0(match, " (", match_team, ")")) |> select(player, rank, x) |> pivot_wider(names_from = rank, values_from = x), width = 250)
  save("players", draw_players(), 8, 6)
}
