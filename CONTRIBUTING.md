# Help make Lamplit better

Glad you're here. The light works and glows on a real console. The next step is to make it something everyone can use, and if you know more than we do about any part of it, that could be you.
Know chips? No engineer has looked at this one yet. Beginners are welcome too: trying something and telling us what happened is real help.

If you got stuck, [find the right guide or report a problem](SUPPORT.md) using a built-in example.

## Good places to start

| What | Where things stand | Start here |
|---|---|---|
| **An easier way to try the Chromatic demo** | The current Mac script has been tested with stand-ins. The [browser test](https://locke-explorations.github.io/lamplit/chromatic/usb-test.html) sends detection messages to check the chip ID. We have no recorded console trial for the web page. | [Read the safety steps](chromatic/README.md) and [look at the script](chromatic/try-the-light.sh) |
| **Windows and Linux** | We have no console results on either platform. The shell script does not support Windows. The browser test only checks communication. | [Read the platform notes](chromatic/README.md) and [issue 3](https://github.com/locke-explorations/lamplit/issues/3) |
| **More consoles** | One Chromatic so far. No Game Boy Color made by Nintendo has run any of the cartridges, as far as we know | [All the cartridges](scenes/README.md) and [the demo for the Chromatic](chromatic/README.md) |
| **Light a real game** | We lit our own small scenes and, without changing it, [uCity](https://codeberg.org/SkyLyrac/ucity). A game people love would show much more | [`kit/`](kit/README.md) for live light, [`baked/`](baked/README.md) for ordinary cartridges |
| **Play cartridges with the live light** | The demo has its game built in. A chip design that reads cartridges is simulated, but no console has run it | [`chip/`](chip/README.md) |
| **Read the chip design with an expert's eye** | Made with free tools and checked by an AI, by simulation and on one console | [`chip/engine/`](chip/engine), and [what was checked](chromatic/README.md#what-was-checked-and-what-we-dont-know) |
| **Extend the automated checks** | Pull requests and pushes to `main` check the files and packages, exercise the Maker, player and editor in Chromium, simulate lighting and run the loader with a stand-in. Full cartridge rebuilds, a GB Studio export and whole-core simulation remain separate. | [Workflow](.github/workflows/ci.yml) and [test record](TESTED.md) |
| **Corrections** | We surely missed someone who did this before, or got something wrong | [EARLIER-WORK.md](EARLIER-WORK.md) |

## How

- **Tried something?** [Open an issue](https://github.com/locke-explorations/lamplit/issues/new/choose) with the version, platform, steps and result. Issues are public. Leave out names, serial numbers, private paths, save files and unlicensed games. Crop any optional photo first. Never post credentials or sensitive details.
- **Changed something?** Open a small pull request. Give the Git commit or release you tested, the exact check and result, anything you couldn't run and any AI assistance. For generated pages, edit the source template and check its generated HTML too. Keep chip files matched to tested source.
- **Want a small download?** A whole clone is about 165 MB, most of it films. `--depth 1` alone still gives 140. This one leaves the films out and is about 65:

  ```sh
  git clone --depth 1 --filter=blob:none --no-checkout https://github.com/locke-explorations/lamplit
  cd lamplit
  git sparse-checkout set --no-cone '/*' '!*.mp4'
  git checkout
  ```

  This checkout leaves out the films and older commits. For the full repository check, run `git sparse-checkout disable` and, if you used `--depth 1`, `git fetch --unshallow origin`. The checker compares the Chromatic download with its exact historical revision.
- **Want to check it first?** Run `python3 tools/check_repo.py` from a complete checkout to check links, checksums, copies and license information. See the [workflow](.github/workflows/ci.yml) for setup and the other tests.
- **Changed a page or tool?** Run the relevant script from the project root. The browser checks need Playwright and Chromium; the [workflow](.github/workflows/ci.yml) lists the versions and setup.

  | What | Check |
  |---|---|
  | Scene maker (browser) | `node baked/page/test.js` |
  | Scene maker CLI and PNG reader | `node baked/test_cli.js` |
  | Player (browser) | `node emulator/web/test.js` |
  | Light editor (browser) | `node kit/editor/test.js` and `node kit/editor/test_editor.js` |
  | USB detection with a simulated device (browser) | `node chromatic/test/usb_page.js` |
  | Music composer | `python3 music/test_composer.py` |

  To run one Maker case, set `ONLY` to part of its name, with matching capitalization. Omit it to run the full suite. If a check is cancelled, inspect the job on the affected commit. A new manual workflow can pass while the original push still shows a cancellation.
- **Changed a download?** Run `python3 tools/test_packaging.py` with the synthetic examples. For the GB Studio starter, review the [file list](baked/player/gbstudio/starter-files.txt) when an example file changes name or is added or removed. Run `python3 baked/player/gbstudio/pack.py check` to compare with the stored ZIP.
- **Not sure?** Ask in an issue. There are no silly questions here.

## Three things to keep

1. **People's consoles come first.** Please don't share a chip file or a tool that writes the Chromatic's permanent memory here. Use temporary memory only and follow the guide’s shutdown steps. The owner confirmed a return to normal operation once with an earlier build.
2. **Say what was really tested.** "In an emulator", "simulated" and "on a console" are different things on every page here.
3. **Licenses.** Check the file’s license header or its entry in `REUSE.toml`. [CREDITS.md](CREDITS.md) lists exceptions, including files with different licenses in the same folder. Share only material you have permission to contribute. Include the source, credits and notices its license requires.
