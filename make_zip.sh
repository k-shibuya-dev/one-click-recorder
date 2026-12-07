#!/bin/sh
# 配布用 zip を作る。README は Windows でも開きやすいよう README.txt として同梱する
set -e
cd "$(dirname "$0")"
tmp=$(mktemp -d)
cp -R extension "$tmp/"
cp README.md "$tmp/README.txt"
rm -f one-click-recorder.zip
(cd "$tmp" && zip -rq "$OLDPWD/one-click-recorder.zip" extension README.txt -x '*.DS_Store')
rm -rf "$tmp"
echo "作成: one-click-recorder.zip"
