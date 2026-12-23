#!/usr/bin/env bash
# Check what Android will actually extract and execute from this APK.
set -euo pipefail
export LC_ALL=C
apk="${1:?expected an APK path}"
abi="${2:?expected an ABI}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

for program in libkbrain.so libgateway.so; do
  entry="lib/$abi/$program"
  unzip -p "$apk" "$entry" > "$tmp/program"
  readelf --wide --program-headers "$tmp/program" > "$tmp/headers"
  loads=0
  while read -r type offset address rest; do
    [[ "$type" == LOAD ]] || continue
    alignment="${rest##* }"
    # A sufficiently large p_align alone cannot fix a misaligned file offset.
    if (( alignment < 16384 || (address - offset) % 16384 != 0 )); then
      echo "$entry: incompatible LOAD segment (offset $offset, address $address, alignment $alignment)" >&2
      exit 1
    fi
    loads=$((loads + 1))
  done < "$tmp/headers"
  if (( loads == 0 )); then
    echo "$entry: no ELF LOAD segments found" >&2
    exit 1
  fi
  echo "$entry: $loads ELF LOAD segments aligned for 16 KiB pages"
done
