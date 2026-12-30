#!/usr/bin/env bash
# Copyright (c) Meta Platforms, Inc. and affiliates.
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

# The last check before an upload: <packed> holds one tarball for every public package of the changesets "fixed" group and
# nothing else, each complete and at this version. Moves them to <release>, numbered in dependency order: a package comes
# after the ones it needs.
#
#   scripts/check-npm-release.sh --names                 prints the names of these packages
#   VERSION=<version> scripts/check-npm-release.sh <packed> <release>
set -euo pipefail
fail() {
  echo "::error::$1" >&2
  exit 1
}
folder() { echo "packages/${1#@iwsdk/}"; }
tarball() { # <package name>
  local file=${1#@}
  echo "${file//\//-}-$VERSION.tgz"
}

# Private packages of the group, such as the reference corpus, get the version but do not go to npm.
names=$(jq -er '.fixed[0][]' .changeset/config.json | while read -r name; do
  jq -r --arg name "$name" 'if .name != $name then error("not \($name)") elif .private then empty else .name end' \
    "$(folder "$name")/package.json" || exit 1
done)
if [[ $1 == --names ]]; then
  echo "$names"
  exit
fi

packed=$1 release=$2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
group=$(jq -Rnc '[inputs]' <<< "$names")
while read -r name; do
  file=$(tarball "$name")
  echo "Checking $file"
  [[ -f $packed/$file ]] || fail "$file is missing"
  rm -rf "$tmp/package"
  tar -xzf "$packed/$file" -C "$tmp"
  manifest=$tmp/package/package.json
  problems=$(jq -r --arg name "$name" --arg version "$VERSION" --arg dir "$(folder "$name")" --argjson group "$group" '
    def problem(ok; text): if ok then empty else text end;
    ((.dependencies // {}) + (.optionalDependencies // {}) + (.peerDependencies // {}) | to_entries[] |
      select(.key | IN($group[])) | problem(.value == $version; "\(.key) is \(.value), not \($version)")),
    ((.dependencies, .devDependencies, .peerDependencies, .optionalDependencies) | . // {} | to_entries[] |
      problem(.value | test("^(workspace|file|link|portal):") | not; "\(.key) is \(.value)")),
    problem(.name == $name; "the name is \(.name)"),
    problem(.version == $version; "the version is \(.version)"),
    problem(.private != true; "the package is private"),
    problem(.repository.url == "git+https://github.com/meta/immersive-web-sdk.git"; "the repository is \(.repository.url)"),
    problem(.repository.directory == $dir; "the repository directory is \(.repository.directory), not \($dir)")
  ' "$manifest")
  # Every file that package.json names as an entry point.
  paths=$(jq -r '[.main, .module, .types, .typings, (.bin | if type == "object" then .[] else . end),
    (.exports | .. | strings)] | map(select(. != null and (contains("*") | not))) | unique[]' "$manifest")
  while read -r path; do
    [[ -z $path || -e $tmp/package/$path ]] || problems+="${problems:+$'\n'}$path is missing"
  done <<< "$paths"
  [[ -z $problems ]] || fail "$file: ${problems//$'\n'/; }"
  # For tsort: "<needed package> <package>"; a pair of equal names is a package without any.
  jq -r --argjson group "$group" '.name as $name | $name,
    ((.dependencies // {}) + (.optionalDependencies // {}) + (.peerDependencies // {}) | keys[] | select(IN($group[]))) |
    "\(.) \($name)"' "$manifest" >> "$tmp/needs"
done <<< "$names"

mkdir "$release"
order=$(tsort "$tmp/needs")
i=0
while read -r name; do
  file=$(tarball "$name")
  mv "$packed/$file" "$release/$(printf '%02d' "$i")-$file"
  i=$((i + 1))
done <<< "$order"
rmdir "$packed" || fail "a tarball in $packed is not a public package of the fixed group"
