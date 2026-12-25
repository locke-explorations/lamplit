#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Shows the light demo on a ModRetro Chromatic, until you switch it off. Unofficial, at your own risk. README.md has the steps with pictures.
#   In Terminal:  sh try-the-light.sh
#
# It gives the loader two commands only: --detect, which reads the chip's name, and --write-sram, which fills memory that forgets without power.
# Nothing in here can write the console's permanent memory. Please keep it that way.

FILE=light-demo-12.fs
SUM=c5159aaf19092a0bad14cc00394d38c6aca33c78ac5631c90317d3b4ecef968e

say() { printf '%s\n' "$@"; }
stop() { say "" "STOPPED: $1" "The console wasn't changed."; exit 1; }
back() {
    say "" "BACK TO NORMAL, whenever you like:" \
        "  1. Switch the console off." \
        "  2. UNPLUG the USB cable. With it in, the demo can stay." \
        "  3. Wait a few seconds and switch it on. The normal start-up screen is back." \
        "  4. To play a cartridge, switch it off again first, then put it in."
}

# runs the loader, keeps its words in $told and ends it if it hangs. ask <seconds> <what the loader should do>
# It runs inside the temporary folder and gets the file's bare name: the loader repeats that name, and a folder called "mirror" would look like an error
ask() {
    limit=$1; shift
    (cd "$tmp" && exec openFPGALoader "$@") > "$tmp/told" 2>&1 < /dev/null & loader=$!
    while kill -0 "$loader" 2>/dev/null && [ "$limit" -gt 0 ]; do sleep 1; limit=$((limit - 1)); done
    hung=
    if kill -0 "$loader" 2>/dev/null; then
        hung=yes; kill -TERM "$loader" 2>/dev/null; sleep 1
        kill -0 "$loader" 2>/dev/null && kill -9 "$loader" 2>/dev/null
    fi
    wait "$loader" 2>/dev/null; code=$?; loader=
    [ -z "$hung" ] || code=124
    told=$(cat "$tmp/told")
}

cd "$(dirname "$0")" || stop "I can't open my own folder."
PATH=$PATH:/opt/homebrew/bin:/usr/local/bin
tmp=$(mktemp -d) || stop "I can't make a temporary folder."
trap 'rm -f "$tmp/told" "$tmp/$FILE"; rmdir "$tmp"' EXIT
loader=
trap '[ -n "$loader" ] && kill -9 "$loader" 2>/dev/null; say "" "STOPPED, because you asked. The screen may stay dark until you go back to normal."; back; exit 1' HUP INT TERM

say "The light demo for the ModRetro Chromatic" \
    "An unofficial experiment, at your own risk. It is gone when the power is." ""

case $(uname -s) in
    Darwin) ;;
    Linux) say "Nobody has tried this on Linux yet. Your system may need a USB rule for device 33aa:0120." "" ;;
    *) stop "This was made for a Mac. Nobody has tried it on Windows." ;;
esac

# the file: exactly the one that was checked. A copy of its own, so that nothing can change it between the check and the load
[ -r "$FILE" ] || stop "I can't read $FILE. It has to be in the same folder as this script. If your Mac asked whether Terminal may open that folder, say OK and start again."
cp "$FILE" "$tmp/$FILE" || stop "I can't copy $FILE. Is the disk full?"
if command -v shasum >/dev/null 2>&1; then got=$(shasum -a 256 < "$tmp/$FILE")
elif command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum < "$tmp/$FILE")
else stop "Neither shasum nor sha256sum is installed, so I can't check $FILE."; fi
[ "${got%% *}" = "$SUM" ] || stop "$FILE isn't the file that was checked. It may be damaged. Download it again."
say "OK  $FILE is the file that was checked."

# the loader
if ! command -v openFPGALoader >/dev/null 2>&1; then
    command -v brew >/dev/null 2>&1 || stop "The free loader openFPGALoader is missing. Get Homebrew from https://brew.sh, then type: brew install openfpgaloader"
    stop "The free loader openFPGALoader is missing. Type: brew install openfpgaloader   Then start me again."
fi
openFPGALoader --list-cables 2>/dev/null | grep -q gwu2x || stop "Your openFPGALoader is too old for the Chromatic. Type: brew upgrade openfpgaloader"
say "OK  The loader is there." ""

say "Now, on the console:" \
    "  1. SWITCH OFF, THEN REMOVE THE CARTRIDGE. With one in, its game and its save may be lost." \
    "  2. Switch the console on and connect it to this computer with the USB cable." \
    "  3. Close ModRetro's updater if it is open, and unplug other boards with an FPGA. I can't tell them apart." ""
printf 'Is the cartridge slot empty? Then type  empty  and press Return: '
read -r answer
case $answer in
    empty|Empty|EMPTY) ;;
    *) stop "You didn't type empty." ;;
esac

# the console: one chip, and the right one
ask 20 --cable gwu2x --detect
[ "$code" = 0 ] || stop "I can't find the console. Is it switched on? Does the cable carry data? Some only charge."
[ "$(say "$told" | grep -c idcode)" = 1 ] || stop "I can't find the console, or there is more than one board."
say "$told" | grep -q 'model *GW5A-25' || stop "Something answered, but it doesn't have a Chromatic's chip."
say "" "OK  A chip like the Chromatic's answered. Loading takes a few seconds." ""

ask 120 --cable gwu2x --write-sram "$FILE"
say "$told"
# the loader can end without an error although the load went wrong, so look at its words too: the last DONE is the chip's own answer
case $code$told in
    0*FAIL*|0*rror*) ;;
    0*"Load SRAM"*DONE*)
        say "" "DONE. The screen stays black for about five seconds, then the lake appears." \
            "Touch nothing and watch a whole night in 30 seconds. SELECT switches the light off and on."
        back; exit 0 ;;
esac
say "" "THE LOAD DIDN'T FINISH. Nothing permanent was changed. Go back to normal, then try once more."
back
exit 1
