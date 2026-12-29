#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Tries ../try-the-light.sh with a stand-in for the loader and every kind of trouble we thought of. It never calls the real loader and needs no console.
#   sh trials.sh          about 45 seconds. It works in a temporary folder and removes it on exit
here=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d) || exit 1
trap 'rm -rf "$T"' EXIT
trap 'rm -rf "$T"; exit 129' HUP
trap 'rm -rf "$T"; exit 130' INT
trap 'rm -rf "$T"; exit 143' TERM
mkdir "$T/bin"; cp "$here/stand-in-loader.sh" "$T/bin/openFPGALoader"
printf '#!/bin/sh\necho "${SYSTEM:-Darwin}"\n' > "$T/bin/uname"; chmod +x "$T/bin/openFPGALoader" "$T/bin/uname"
script="$here/../try-the-light.sh"; FILE=$(sed -n 's/^FILE=//p' "$script"); SUM=$(sed -n 's/^SUM=//p' "$script")
# without the stand-in, the script would find a real loader and use it. So look before every trial
mkdir "$T/few"; for x in sh bash dirname mktemp cp rm rmdir cat grep sleep; do ln -s "$(command -v "$x")" "$T/few/$x"; done; tools=$PATH   # for a computer without checksum tools
safe() { [ "$(PATH="$T/bin:$PATH"; command -v openFPGALoader)" = "$T/bin/openFPGALoader" ] && [ -x "$T/bin/openFPGALoader" ] && cmp -s "$here/stand-in-loader.sh" "$T/bin/openFPGALoader" || { echo "The stand-in isn't in place. Stopping, nothing more was run."; exit 1; }; }
forbidden() { grep -Eic 'never happen|flash' "$1"; }
# self-test the forbidden-call regex with this system's grep (POSIX -E, not GNU BRE \|)
printf '%s\n' '--list-cables' '--cable gwu2x --detect' "--cable gwu2x --write-sram $FILE" "loaded $SUM" > "$T/selftest-ok"
printf '%s\n' "--cable gwu2x --write-flash $FILE" 'flash' 'a call that should never happen' > "$T/selftest-bad"
if [ "$(forbidden "$T/selftest-ok")" != 0 ] || [ "$(forbidden "$T/selftest-bad")" != 3 ]; then
  echo "The forbidden-call check didn't work with this grep. Stopping, nothing more was run."; exit 1
fi
export CALLS TROUBLE SYSTEM; good=0; bad=0; n=0

# Exercise only the fixture. A single argument with spaces must not be read as several.
reject_args() {
  CALLS="$T/selftest-arguments"; : > "$CALLS"; status=0
  TROUBLE= bash "$here/stand-in-loader.sh" "$@" > /dev/null 2>&1 || status=$?
  if [ "$status" != 99 ] || [ "$(grep -Fxc 'a call that should never happen' "$CALLS")" != 1 ]; then
    echo "The stand-in failed to reject an unexpected argument list. Stopping."; exit 1
  fi
}
reject_args '--cable gwu2x --detect'
reject_args --cable gwu2x --detect extra
reject_args --cable gwu2x --write-sram extra "$here/../$FILE"

# The real script passes a bare filename. Exercise a path directly in the stand-in.
mkdir "$T/Flash drive" || exit 1
printf 'loader fixture\n' > "$T/Flash drive/$FILE" || exit 1
fixture_sum=206c7557ce859a78d1e328d47f1ae0fe0ce6df78e49bb3662b072997b08c5617
CALLS="$T/selftest-path"
if ! TROUBLE= bash "$here/stand-in-loader.sh" --cable gwu2x --write-sram "$T/Flash drive/$FILE" > /dev/null 2>&1 ||
   [ "$(forbidden "$CALLS")" != 0 ] || [ "$(grep '^loaded ' "$CALLS")" != "loaded $fixture_sum" ]; then
  echo "The stand-in failed its directory-name check. Stopping."; exit 1
fi
CALLS="$T/selftest-missing"
if TROUBLE= bash "$here/stand-in-loader.sh" --cable gwu2x --write-sram "$T/missing.fs" > /dev/null 2>&1 ||
   grep -q '^loaded ' "$CALLS"; then
  echo "The stand-in accepted a missing file. Stopping."; exit 1
fi

trial() { # name, answer, what the end has to be (done, fail or stop), how many loads, [shell]
  n=$((n + 1)); D="$T/a folder with spaces $n"; mkdir "$D"; CALLS="$T/calls $n"; : > "$CALLS"
  case $1 in *stuck*) sed 's/^ask 20 /ask 2 /; s/^ask 120 /ask 2 /' "$script" > "$D/try-the-light.sh" ;;
    "no checksum tool") sed '/^PATH=/d' "$script" > "$D/try-the-light.sh" ;;   # that line looks in Homebrew's folders too, and a Mac can have sha256sum there
    *) cp "$script" "$D/" ;; esac
  case $1 in "missing file") ;; "damaged file") (cat "$here/../$FILE"; printf x) > "$D/$FILE" ;; *) ln -s "$here/../$FILE" "$D/$FILE" ;; esac
  safe; out=$(printf "$2" | (cd /; PATH="$T/bin:$tools" ${5:-sh} "$D/try-the-light.sh" 2>&1)); end=$?
  loads=$(grep -c '^loaded' "$CALLS"); right=$(grep -c "^loaded $SUM" "$CALLS"); never=$(forbidden "$CALLS"); left=$(printf '%s\n' "$out" | grep -c 'BACK TO NORMAL')
  case $3 in done) want=0; word='^DONE\.' ;; fail) want=1; word="DIDN'T FINISH" ;; *) want=1; word='^STOPPED:' ;; esac
  if [ $end = $want ] && printf '%s\n' "$out" | grep -q "$word" && [ "$loads" = "$4" ] && [ "$right" = "$4" ] && [ "$never" = 0 ] && { [ "$3" = stop ] || [ "$left" = 1 ]; }
  then good=$((good + 1)); echo "ok   $1"
  else bad=$((bad + 1)); echo "BAD  $1 (end $end, loads $loads, never $never)"; printf '%s\n' "$out" | tail -5; fi
}

TROUBLE=; SYSTEM=Darwin
trial "all is well" 'empty\n' done 1; trial "all is well, bash" 'empty\n' done 1 bash; trial "typed in capitals" 'EMPTY\n' done 1
trial "answer: yes" 'yes\n' stop 0; trial "answer: not empty" 'not empty\n' stop 0; trial "just Return" '\n' stop 0; trial "no answer" '' stop 0
trial "damaged file" 'empty\n' stop 0; trial "missing file" 'empty\n' stop 0
for x in old nocable nodevice other two; do TROUBLE=$x; trial "loader or console: $x" 'empty\n' stop 0; done
for x in erase pulled notdone cut parseonly; do TROUBLE=$x; trial "broken load: $x" 'empty\n' fail 1; done
TROUBLE=stuck; trial "stuck load" 'empty\n' fail 0; TROUBLE=stuckdetect; trial "stuck search" 'empty\n' stop 0
TROUBLE=stubborn; trial "stuck load that won't stop when asked" 'empty\n' fail 0; TROUBLE=usberror; trial "broken load: an error in the middle, then DONE" 'empty\n' fail 1
TROUBLE=; SYSTEM=Linux; trial "Linux" 'empty\n' done 1; SYSTEM=MINGW64_NT; trial "Windows" 'empty\n' stop 0; SYSTEM=Darwin
export TMPDIR="$T/Flash drive FAIL Error: x"; mkdir "$TMPDIR"; trial "a temporary folder with Flash, FAIL and Error in its name" 'empty\n' done 1; unset TMPDIR
tools=$T/few; trial "no checksum tool" 'empty\n' stop 0; tools=$PATH; printf '%s\n' "$out" | grep -q 'Neither shasum nor sha256sum' || { bad=$((bad + 1)); echo "BAD  no checksum tool: another reason was given"; }

# stopped by the person in the middle of a load: the loader has to go too, and the way back has to be shown
n=$((n + 1)); D="$T/stopped"; mkdir "$D"; cp "$script" "$D/"; ln -s "$here/../$FILE" "$D/$FILE"; CALLS="$T/calls $n"; : > "$CALLS"; TROUBLE=stuck; safe; echo empty > "$D/answer"
PATH="$T/bin:$PATH" sh "$D/try-the-light.sh" < "$D/answer" > "$D/out" 2>&1 & running=$!
for x in 1 2 3 4 5 6 7 8 9 10; do grep -q write-sram "$CALLS" && break; sleep 1; done; sleep 1; child=$(ps -A -o pid= -o ppid= -o args= | awk -v p=$running '$2 == p && /sleep 1000$/ {print $1}'); kill -TERM $running; wait $running; end=$?
left=0; for x in $child; do kill -0 "$x" 2> /dev/null && left=$((left + 1)); done; never=$(forbidden "$CALLS")
if [ $end = 1 ] && [ "$never" = 0 ] && grep -q 'because you asked' "$D/out" && grep -q 'BACK TO NORMAL' "$D/out" && [ -n "$child" ] && [ $left = 0 ]; then good=$((good + 1)); echo "ok   stopped in the middle of a load"
else bad=$((bad + 1)); echo "BAD  stopped in the middle of a load (end $end, never $never, still running $left)"; cat "$D/out"; fi
echo "$good good, $bad bad. sh is $(sh -c 'echo "${BASH_VERSION:+bash }${BASH_VERSION:-no bash}"') on $(command uname -sr)"; [ $bad = 0 ]
