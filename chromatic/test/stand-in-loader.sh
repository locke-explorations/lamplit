#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Not the real loader. It says what openFPGALoader 1.2.0 says, never touches USB, and writes every call to $CALLS. $TROUBLE picks what goes wrong.
sum() { if command -v shasum > /dev/null; then shasum -a 256; else sha256sum; fi; }
# A joined command string cannot distinguish one quoted argument from several.
unexpected() { printf '%s\n' "$*" 'a call that should never happen' >> "$CALLS"; exit 99; }
if [ "$#" = 1 ] && [ "$1" = --list-cables ]; then
  printf '%s\n' "$1" >> "$CALLS"
  [ "$TROUBLE" = old ] || echo "gwu2x              0x33aa:0x0120"
  echo "ft232 0x0403:0x6014"
  exit 0
fi
[ "$1" = --cable ] && [ "$2" = gwu2x ] || unexpected "$@"
case "$3" in
  --detect)
    [ "$#" = 3 ] || unexpected "$@"
    printf '%s\n' "$*" >> "$CALLS"
    case $TROUBLE in nocable) echo "unable to open device" >&2; exit 1 ;; nodevice) exit 0 ;; stuckdetect) exec sleep 1000 ;; esac
    model=GW5A-25; [ "$TROUBLE" = other ] && model=GW2A-18
    printf 'index 0:\n\tidcode 0x1281b\n\tmanufacturer Gowin\n\tfamily GW5A\n\tmodel  %s\n\tirlength 8\n' $model
    [ "$TROUBLE" = two ] && printf 'index 1:\n\tidcode 0x1281b\n\tmanufacturer Gowin\n\tfamily GW5A\n\tmodel  GW5A-25\n\tirlength 8\n'
    exit 0 ;;
  --write-sram)
    [ "$#" = 4 ] || unexpected "$@"
    case "$4" in *.fs) ;; *) unexpected "$@" ;; esac
    # The temporary directory name is not a loader option.
    printf '%s\n' "$1 $2 $3 ${4##*/}" >> "$CALLS"
    [ "$TROUBLE" = stuck ] && exec sleep 1000
    [ "$TROUBLE" = stubborn ] && { trap '' TERM; exec sleep 1000; }
    digest=$(sum < "$4") || exit 1
    printf 'loaded %.64s\n' "$digest" >> "$CALLS"
    printf 'write to ram\nUser requested: 6000000 real frequency is 6000000\nParse file Parse %s: \nDone\nDONE\n' "$4"
    [ "$TROUBLE" = parseonly ] && exit 0
    printf 'Erase SRAM '
    [ "$TROUBLE" = erase ] && { echo FAIL >&2; exit 0; }
    [ "$TROUBLE" = pulled ] && { echo "Error: usb write failed" >&2; exit 1; }
    printf 'Load SRAM Load SRAM: [==========================                    ] 63.53%%\rLoad SRAM: [==================================================] 100.00%%\n\nDone\n'
    [ "$TROUBLE" = usberror ] && echo "Write failed with error -4" >&2
    [ "$TROUBLE" = notdone ] && { echo FAIL; exit 0; }
    [ "$TROUBLE" = cut ] && exit 0
    echo DONE ;;
  *) unexpected "$@" ;;
esac
