#!/bin/sh
# Everything in R, in order. Run from the project folder: sh r/build.sh
set -e
export LC_ALL=en_US.UTF-8   # keeps names like Matić right
Rscript r/xg_model.R > /dev/null
Rscript r/season.R > /dev/null
Rscript r/players.R > /dev/null
# Quarto writes next to the .qmd, then the page moves to the site (its --output-dir once overwrote the home page)
quarto render r/report.qmd --quiet
mkdir -p site/report && mv r/report.html site/report/index.html
cp r/report.css site/report/report.css
rm -rf r/report_files
echo "R part done"
