# Colours and chart style shared by the R charts
BLUE <- "#5b9bff"; GOLD <- "#f2c14e"; NAVY <- "#0a1633"; TEXT <- "#eef3fc"; SOFT <- "#a9b8d6"; LINE <- "#2c4373"
look <- theme_minimal(base_size = 15, base_family = "Helvetica Neue") + theme(
  plot.background = element_rect(fill = NAVY, colour = NA), panel.background = element_rect(fill = NAVY, colour = NA), text = element_text(colour = TEXT), axis.text = element_text(colour = SOFT, size = 13),
  panel.grid.major = element_line(colour = LINE, linewidth = .4), panel.grid.minor = element_blank(), axis.title = element_text(colour = SOFT, size = 13), plot.margin = margin(14, 18, 12, 12),
  legend.position = "none", plot.caption = element_text(colour = SOFT, size = 11))
credit <- "Data: StatsBomb"
save <- function(name, plot, w, h) ggsave(paste0("site/img/", name, ".png"), plot, width = w, height = h, dpi = 170, bg = NAVY)
