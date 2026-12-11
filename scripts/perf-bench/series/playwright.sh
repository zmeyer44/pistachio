#!/bin/zsh
# What Playwright's presence does: the same Pistachio build and mode, launched plainly and through Playwright's _electron
# (attached to main and every page, as the e2e suite is), interleaved.
PERF=${BENCH_PERF:-${0:A:h:h}}
APP=${APP:-${PERF:h:h}/apps/desktop}
cd $PERF/bench
node run.mjs --app $APP --arm plain:pistachio --arm playwright:pistachio:BENCH_PLAYWRIGHT=1 --runs ${RUNS:-4} \
  --scenarios nav,back,scroll --pages feed,light --out-dir $PERF/results/scoreboard/playwright "$@"
