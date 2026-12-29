#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# Non-destructive build-environment verifier for rebuilding emulator/core/lightcore.js
# with Emscripten 4.0.9 on a Mac mini (or any host with SameBoy 1.0.5).
#
# Usage:
#   ./emulator/core/verify_build_env.sh                    # check emcc == 4.0.9 & print SHA-256 manifest
#   ./emulator/core/verify_build_env.sh --manifest         # print current SHA-256 manifest only (exit 0)
#   ./emulator/core/verify_build_env.sh --compare <sha256> # compare current lightcore.js SHA-256 to a saved "before" hash
set -eu

CORE_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$CORE_DIR/../.." && pwd)"
REQUIRED_EMCC="4.0.9"
SAMEBOY_COMMIT="ea667ad79aa28409f034b1fd6da7304e1844750d"

sha256_file() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{print $1}'
    elif command -v shasum >/dev/null 2>&1; then
        shasum -a 256 "$1" | awk '{print $1}'
    else
        python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$1"
    fi
}

print_manifest() {
    echo "SHA-256 manifest (current working tree, unmodified):"
    for rel in \
        emulator/core/lightcore.js \
        emulator/core/light.c \
        emulator/core/light.h \
        emulator/sameboy-1.0.5-light.patch \
        emulator/build.sh \
        emulator/web/glue.c \
        emulator/web/api.js
    do
        f="$REPO_ROOT/$rel"
        if [ -f "$f" ]; then
            printf "  %s  %s\n" "$(sha256_file "$f")" "$rel"
        else
            printf "  MISSING  %s\n" "$rel"
        fi
    done
}

print_rebuild_steps() {
    cat <<EOF

Mac mini rebuild steps (Emscripten ${REQUIRED_EMCC}):
  1. Record current lightcore.js SHA-256 (before):
       BEFORE=\$(./emulator/core/verify_build_env.sh --manifest | awk '/emulator\/core\/lightcore\.js/ {print \$1}')
       echo "before: \$BEFORE"
  2. Prepare SameBoy 1.0.5 at commit ${SAMEBOY_COMMIT}:
       git clone https://github.com/LIJI32/SameBoy.git /tmp/SameBoy
       git -C /tmp/SameBoy checkout ${SAMEBOY_COMMIT}
       git -C /tmp/SameBoy apply "$REPO_ROOT/emulator/sameboy-1.0.5-light.patch"
       make -C /tmp/SameBoy lib bootroms build/bin/BootROMs/cgb_boot_fast.bin
  3. Rebuild lightcore.js (leave UCITY unset to avoid touching play.html):
       SAMEBOY=/tmp/SameBoy "$REPO_ROOT/emulator/build.sh"
  4. Compare SHA-256 before/after and run verification checks:
       ./emulator/core/verify_build_env.sh --compare "\$BEFORE"
       python3 "$REPO_ROOT/emulator/tests/check_sameboy_patch.py"
       SAMEBOY=/tmp/SameBoy "$REPO_ROOT/emulator/tests/test.sh"
       node "$REPO_ROOT/emulator/web/test_api.js"
       python3 "$REPO_ROOT/tools/check_repo.py"
EOF
}

if [ "${1:-}" = "--manifest" ]; then
    print_manifest
    exit 0
fi

if [ "${1:-}" = "--compare" ]; then
    if [ -z "${2:-}" ]; then
        echo "usage: $0 --compare <before-sha256>" >&2
        exit 2
    fi
    BEFORE="$2"
    AFTER="$(sha256_file "$CORE_DIR/lightcore.js")"
    echo "lightcore.js before: $BEFORE"
    echo "lightcore.js after : $AFTER"
    if [ "$BEFORE" = "$AFTER" ]; then
        echo "result: UNCHANGED"
    else
        echo "result: UPDATED"
    fi
    exit 0
fi

if [ $# -ne 0 ]; then
    echo "usage: $0 [--manifest | --compare <before-sha256>]" >&2
    exit 2
fi

print_manifest

if ! command -v emcc >/dev/null 2>&1; then
    echo ""
    echo "ERROR: emcc not found in PATH (requires Emscripten ${REQUIRED_EMCC})."
    print_rebuild_steps
    exit 1
fi

EMCC_OUT="$(emcc --version 2>&1 | head -n 1)"
EMCC_VER="$(printf '%s\n' "$EMCC_OUT" | sed -n 's/.* \([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' | head -n 1)"
echo ""
echo "Found: $EMCC_OUT"
if [ "$EMCC_VER" != "$REQUIRED_EMCC" ]; then
    echo "ERROR: expected Emscripten ${REQUIRED_EMCC}, found '${EMCC_VER:-unknown}'."
    print_rebuild_steps
    exit 1
fi

echo "OK: Emscripten ${REQUIRED_EMCC} matches pinned build environment."
print_rebuild_steps
exit 0
