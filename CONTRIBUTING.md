# Help make Lamplit better

Glad you're here. The light works and glows on a real console. The next step is to make it something everyone can use, and if you know more than we do about any part of it, that could be you.
Know chips? No engineer has looked at this one yet. Beginners are welcome too: trying something and telling us what happened is real help.

## Good places to start

| What | Where things stand | Start here |
|---|---|---|
| **An easy installer for the Chromatic demo** | On a Mac it takes Homebrew and a line in Terminal. An app to double-click would be better. A web page might work too, if the browser can talk to the console's USB chip (`33aa:0120`). [This test page](https://locke-explorations.github.io/lamplit/chromatic/usb-test.html) finds out. It only reads the chip's name, and nobody has tried it with a console yet | [`chromatic/try-the-light.sh`](chromatic/try-the-light.sh), 100 lines |
| **Windows and Linux** | Never tried with a console. On Linux it may only need a USB rule | [Five steps](chromatic/README.md), then tell us what you had to change |
| **More consoles** | One Chromatic so far. No Game Boy Color made by Nintendo has run any of the cartridges, as far as we know | [All the cartridges](scenes/README.md) and [the demo for the Chromatic](chromatic/README.md) |
| **Light a real game** | We lit our own small scenes and, without changing it, [uCity](https://codeberg.org/SkyLyrac/ucity). A game people love would show much more | [`kit/`](kit/README.md) for live light, [`baked/`](baked/README.md) for ordinary cartridges |
| **Play cartridges with the live light** | The demo has its game built in. A chip design that reads cartridges is simulated, but no console has run it | [`chip/`](chip/README.md) |
| **Read the chip design with an expert's eye** | Made with free tools and checked by an AI, by simulation and on one console | [`chip/engine/`](chip/engine), and [what was checked](chromatic/README.md#what-was-checked-and-what-we-dont-know) |
| **More tests that run by themselves** | GitHub now checks the light, the chip part, the Chromatic script, the scene maker, the player's touch buttons, the links and the licenses with every change. Still by hand: rebuilding the cartridges, the light editor, a build with GB Studio, and the simulation of the whole Game Boy core. Nobody has built the project on a Mac or on Windows | [`ci.yml`](.github/workflows/ci.yml), [TESTED.md](TESTED.md) |
| **Corrections** | We surely missed someone who did this before, or got something wrong | [EARLIER-WORK.md](EARLIER-WORK.md) |

## How

- **Tried something?** [Open an issue](https://github.com/locke-explorations/lamplit/issues/new/choose). Say which console, which file and what you saw. A photo helps a lot.
- **Changed something?** Open a pull request. Small ones are easiest to take. Say how you checked it, or that you couldn't. If you made it with AI, that's fine, just say so.
- **Want a small download?** A whole clone is about 165 MB, most of it films. `--depth 1` alone still gives 140. This one leaves the films out and is about 65:

  ```sh
  git clone --depth 1 --filter=blob:none --no-checkout https://github.com/locke-explorations/lamplit
  cd lamplit
  git sparse-checkout set --no-cone '/*' '!*.mp4'
  git checkout
  ```

  `tools/check_repo.py` will then miss the films. `git sparse-checkout disable` fetches them.
- **Want to check it first?** `python3 tools/check_repo.py` looks at links, checksums, copies and licenses in a second. The other checks are one line each in [`ci.yml`](.github/workflows/ci.yml).
- **Not sure?** Ask in an issue. There are no silly questions here.

## Three things to keep

1. **People's consoles come first.** Please don't share a chip file or a tool that writes the Chromatic's permanent memory here. Loading for the moment is enough to test everything, and it's always undone by switching off and unplugging.
2. **Say what was really tested.** "In an emulator", "simulated" and "on a console" are different things on every page here.
3. **Licenses.** What you add goes under the license of the folder it's in: MIT in `kit/`, `music/`, the maker in `baked/` and the light in `emulator/`, GPL-3.0 everywhere else. [CREDITS.md](CREDITS.md) says it exactly. Only add things you may share.
