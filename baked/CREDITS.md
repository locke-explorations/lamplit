# Credits

| What | By | License | Where |
|---|---|---|---|
| Maker (`glow.js`, `scene.js`, `rom.js`, `png.js`, `make.js`, `tries.js`, `check.js`, `page/`), lake (`lake.js`, `water.js`, `lake-rom.js`) | locke-explorations, written with Claude | MIT | here |
| Player (`player/glow.asm`, `player/lake.asm`, `player/demo.asm`, `player/demo-lake.asm`), example games (`own-game/`, `gbdk/`) | the same | MIT | here, and in every cartridge you make |
| GB Studio plugin (`gbstudio.js`, `player/gbstudio/`) | the same. Its patch quotes a few lines of [GB Studio](https://github.com/chrismaltby/gb-studio)'s engine, and the example game contains that engine, its fonts, frame, palettes and settings, by Chris Maltby, Toxa and contributors | MIT, [GB Studio's too](player/gbstudio/LICENSE-GB-Studio.txt) | here, and in what the maker writes for GB Studio |
| Example drawings (`lanterns/`, `lake/`, `pond/`) | the same | MIT | here |
| Both sunsets, art and program (`sunset/`, `sunset-water/`) | the same | GPL-3.0, except the music, the splash, the wave code and `lakeside/light.c` and `light.h`: MIT | here |
| Music "Skyfire" (`sunset/program/music.s`) | the same | MIT | in both `sunset.gbc` |
| [SameBoy](https://github.com/LIJI32/SameBoy) 1.0.5, compiled | Lior Halphon | Expat (MIT) | inside `../maker.html`, with its license text |
| [GBDK-2020](https://github.com/gbdk-2020/gbdk-2020) 4.5.0 library parts | its authors | GPL-2.0 or later, with an exception that lets any program link to it | inside both `sunset.gbc`, `sunset/lakeside/lake.gbc`, `gbdk/game.gbc`, `player/gbstudio/example.gbc` and what you build with GBDK or GB Studio |

Used to build, not included: [RGBDS](https://rgbds.gbdev.io) (MIT), Node.js. The pages use the fonts of the device and load nothing from other sites.

No code was taken from the earlier work listed in [EARLIER-WORK.md](EARLIER-WORK.md).
