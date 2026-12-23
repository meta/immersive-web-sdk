#!/usr/bin/env bash
# Copyright (c) Meta Platforms, Inc. and affiliates.
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

# Page-load cost on the Node runtime (agent time: a fresh child per load, boot to ready). Three `browser reload`s;
# prints wall ms per reload and the child boot wallMs per page.
#
#   packages/runtime-node/bench/reload.sh <app-dir>
#
# Stops any dev server of the app first and leaves it stopped.
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"
t() { local s=$(date +%s%N); "$@" > /dev/null 2>&1; echo $(( ($(date +%s%N) - s) / 1000000 )); }
npx @iwsdk/cli dev down >/dev/null 2>&1
timeout 300 npx @iwsdk/cli dev up --ai-mode agent --runtime node --raw > /dev/null 2>&1 || { echo "dev up failed" >&2; exit 1; }
A=(); for i in 1 2 3; do A+=($(t npx @iwsdk/cli browser reload --raw)); done
B=$(node -e "
const fs = require('fs');
const d = '.iwsdk/runtime/clock';
const runs = fs.readdirSync(d).filter((x) => /^run-\d+$/.test(x)).sort((a, b) => +a.split('-')[1] - +b.split('-')[1]);
const r = d + '/' + runs[runs.length - 1];
const out = [];
for (const p of fs.readdirSync(r).filter((x) => /^p\d+$/.test(x))) {
  try { out.push(JSON.parse(fs.readFileSync(r + '/' + p + '/advance-0.json')).cost.wallMs); } catch {}
}
console.log(out.join(' '));")
echo "reload wall ms: ${A[*]}  (child boot wallMs per page: $B)"
npx @iwsdk/cli dev down >/dev/null 2>&1
