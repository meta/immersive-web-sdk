# Copyright (c) Meta Platforms, Inc. and affiliates.
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

# Sourced by the agent-time benchmarks: cd into the app given as $1 and keep local traffic off any proxy.
# The app must have @iwsdk/cli, @iwsdk/vite-plugin-dev and @iwsdk/runtime-node installed; set IWSDK_NATIVE_NODE_PATH
# (and VITE_IWSDK_EXAMPLE_ASSET_BASE_URL if the app loads example assets) in the caller's environment as needed.

if [ -z "${1:-}" ] || [ ! -f "$1/package.json" ]; then
  echo "usage: $(basename "$0") <app-dir>   (an IWSDK app with @iwsdk/runtime-node installed)" >&2
  exit 64
fi
cd "$1" || exit 64
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy NODE_USE_ENV_PROXY
export NO_PROXY=localhost,127.0.0.1,0.0.0.0,::1 no_proxy=localhost,127.0.0.1,0.0.0.0,::1
export NODE_OPTIONS="${NODE_OPTIONS:-} --dns-result-order=ipv4first"
