#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 locke-explorations
# Builds core/lightcore.js (SameBoy with the light, for web pages) and ../play.html (the player with its scenes).
#   SAMEBOY=/path/to/SameBoy UCITY=/path/to/ucity.gbc ./build.sh        (needs emcc 4.0.9 and python3)
# SAMEBOY is a checkout of github.com/LIJI32/SameBoy at v1.0.5 with sameboy-1.0.5-light.patch applied, built once with
# "make lib bootroms build/bin/BootROMs/cgb_boot_fast.bin". UCITY is uCity 1.3, built from its source. Leave UCITY unset to build only lightcore.js.
set -e
: "${SAMEBOY:?set SAMEBOY to a patched, built checkout of SameBoy 1.0.5}"
cd "$(dirname "$0")"; mkdir -p build/obj
python3 -c 'import sys; b=open(sys.argv[1],"rb").read(); print("static const unsigned char cgb_boot[] = {"+",".join(map(str,b))+"};")' \
  "$SAMEBOY/build/bin/BootROMs/cgb_boot_fast.bin" > build/cgb_boot.h
# -ffile-prefix-map keeps the folder names of the building machine out of the result
flags='-O3 -msimd128 -std=gnu11 -Wno-multichar -Wno-missing-braces -D_GNU_SOURCE -DGB_VERSION="1.0.5"
  -DGB_DISABLE_DEBUGGER -DGB_DISABLE_CHEATS -DGB_DISABLE_CHEAT_SEARCH -DGB_DISABLE_REWIND'
for f in "$SAMEBOY"/Core/*.c; do
  name=$(basename "$f" .c)
  case $name in debugger|sm83_disassembler|symbol_hash|cheats|cheat_search|rewind) continue;; esac
  echo "$name"
done | xargs -P4 -I{} emcc $flags -DGB_INTERNAL -ffile-prefix-map="$SAMEBOY"=SameBoy -I"$SAMEBOY" -c "$SAMEBOY/Core/{}.c" -o "build/obj/{}.o"
emcc $flags -ffile-prefix-map="$SAMEBOY"=SameBoy -I"$SAMEBOY" -Ibuild -c web/glue.c -o build/obj/glue.o
emcc -O3 -msimd128 build/obj/*.o -o build/module.js -sMODULARIZE=1 -sEXPORT_NAME=createLightModule -sSINGLE_FILE=1 \
  -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=web,worker,node -sFILESYSTEM=0 -sEXPORTED_FUNCTIONS=_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPU32 -sINITIAL_MEMORY=33554432
python3 web/make_core.py build/module.js core/lightcore.js
[ -z "$UCITY" ] || python3 web/make_page.py "$UCITY" ../play.html
