#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 locke-explorations
# Tries ../try-the-light.sh with a stand-in for the loader and every kind of trouble we thought of. It never calls the real loader and needs no console.
#   bash trials.sh        about 30 seconds. It works in a new temporary folder, which it leaves there
here=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); mkdir "$T/bin"; cp "$here/stand-in-loader.sh" "$T/bin/openFPGALoader"
printf '#!/bin/sh\necho "${SYSTEM:-Darwin}"\n' > "$T/bin/uname"; chmod +x "$T/bin/openFPGALoader" "$T/bin/uname"
script="$here/../try-the-light.sh"; FILE=$(sed -n 's/^FILE=//p' "$script"); SUM=$(sed -n 's/^SUM=//p' "$script")
# without the stand-in, the script would find a real loader and use it. So look before every trial
safe() { [ "$(PATH="$T/bin:$PATH"; command -v openFPGALoader)" = "$T/bin/openFPGALoader" ] && [ -x "$T/bin/openFPGALoader" ] && cmp -s "$here/stand-in-loader.sh" "$T/bin/openFPGALoader" || { echo "The stand-in isn't in place. Stopping, nothing more was run."; exit 1; }; }
export CALLS TROUBLE SYSTEM; good=0; bad=0; n=0

trial() { # name, answer, what the end has to be (done, fail or stop), how many loads, [shell]
  n=$((n + 1)); D="$T/a folder with spaces $n"; mkdir "$D"; CALLS="$T/calls $n"; : > "$CALLS"
  case $1 in stuck*) sed 's/^ask 20 /ask 2 /; s/^ask 120 /ask 2 /' "$script" > "$D/try-the-light.sh" ;; *) cp "$script" "$D/" ;; esac
  case $1 in "missing file") ;; "damaged file") (cat "$here/../$FILE"; printf x) > "$D/$FILE" ;; *) ln -s "$here/../$FILE" "$D/$FILE" ;; esac
  safe; out=$(printf "$2" | (cd /; PATH="$T/bin:$PATH" ${5:-sh} "$D/try-the-light.sh" 2>&1)); end=$?
  loads=$(grep -c '^loaded' "$CALLS"); right=$(grep -c "^loaded $SUM" "$CALLS"); never=$(grep -c 'never happen\|flash' "$CALLS"); left=$(printf '%s\n' "$out" | grep -c 'BACK TO NORMAL')
  case $3 in done) want=0; word='^DONE\.' ;; fail) want=1; word="DIDN'T FINISH" ;; *) want=1; word='^STOPPED:' ;; esac
  if [ $end = $want ] && printf '%s\n' "$out" | grep -q "$word" && [ "$loads" = "$4" ] && [ "$right" = "$4" ] && [ "$never" = 0 ] && { [ "$3" = stop ] || [ "$left" = 1 ]; }
  then good=$((good + 1)); echo "ok   $1"
  else bad=$((bad + 1)); echo "BAD  $1 (end $end, loads $loads)"; printf '%s\n' "$out" | tail -5; fi
}

TROUBLE=; SYSTEM=Darwin
trial "all is well" 'empty\n' done 1; trial "all is well, bash" 'empty\n' done 1 bash; trial "typed in capitals" 'EMPTY\n' done 1
trial "answer: yes" 'yes\n' stop 0; trial "answer: not empty" 'not empty\n' stop 0; trial "just Return" '\n' stop 0; trial "no answer" '' stop 0
trial "damaged file" 'empty\n' stop 0; trial "missing file" 'empty\n' stop 0
for x in old nocable nodevice other two; do TROUBLE=$x; trial "loader or console: $x" 'empty\n' stop 0; done
for x in erase pulled notdone cut parseonly; do TROUBLE=$x; trial "broken load: $x" 'empty\n' fail 1; done
TROUBLE=stuck; trial "stuck load" 'empty\n' fail 0; TROUBLE=stuckdetect; trial "stuck search" 'empty\n' stop 0
TROUBLE=; SYSTEM=Linux; trial "Linux" 'empty\n' done 1; SYSTEM=MINGW64_NT; trial "Windows" 'empty\n' stop 0
echo "$good good, $bad bad. sh is $(sh -c 'echo "${BASH_VERSION:+bash }${BASH_VERSION:-no bash}"') on $(command uname -sr)"; [ $bad = 0 ]
