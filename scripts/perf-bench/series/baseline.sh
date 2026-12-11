#!/bin/zsh
# The baseline: Pistachio (real Shields lists, pointer watch on) vs bare Electron vs Chrome, interleaved rounds, each
# round one --solo turn on the machine's queue (the Shields seed, if missing, is fetched first in a shared turn).
PERF=${BENCH_PERF:-${0:A:h:h}}
APP=${APP:-${PERF:h:h}/apps/desktop}
cd $PERF/bench
node run.mjs --solo --app $APP --arm pistachio:pistachio --arm electron:electron --arm chrome:chrome --runs ${RUNS:-5} \
  --scenarios nav,back,resize,sidebar,scroll,switch --switch-tabs 2,4 --switch-count 4 \
  --out-dir $PERF/results/scoreboard/baseline "$@"
