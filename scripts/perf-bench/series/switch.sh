#!/bin/zsh
# Tab switching (and the sidebar change, which also shows a page again on the desk), only while the screen is unlocked:
# a locked screen occludes every window and a shown page then waits ~1 s for its first frame in every browser.
PERF=${BENCH_PERF:-${0:A:h:h}}
APP=${APP:-${PERF:h:h}/apps/desktop}
cd $PERF/bench
node run.mjs --app $APP --arm pistachio:pistachio --arm electron:electron --arm chrome:chrome --runs ${RUNS:-5} --when-unlocked \
  --scenarios switch --out-dir $PERF/results/scoreboard/switch "$@"
