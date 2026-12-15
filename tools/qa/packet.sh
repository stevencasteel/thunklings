#!/usr/bin/env bash
# Build a blind-judge packet: rubric + unmodified round screenshots + telemetry, nothing else.
#   tools/qa/packet.sh <captureDir> <packetDir>
set -euo pipefail
src="$1"; dst="$2"
mkdir -p "$dst"
cp "$(dirname "$0")/RUBRIC.md" "$dst/RUBRIC.md"
cp "$src"/*.png "$src/telemetry.json" "$dst/"
ls "$dst"
