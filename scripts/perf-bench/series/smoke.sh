#!/bin/zsh
# One lock hold: prime the Shields seed, then one short round of every scenario in all three arms.
PERF=${BENCH_PERF:-${0:A:h:h}}
APP=${APP:-${PERF:h:h}/apps/desktop}
cd $PERF/bench
node run.mjs --no-lock --app $APP --arm pistachio:pistachio --arm electron:electron --arm chrome:chrome --runs 1 \
  --pages feed,light --switch-tabs 2,4 --switch-count 3 --out-dir $PERF/results/scoreboard/smoke1 "$@"
