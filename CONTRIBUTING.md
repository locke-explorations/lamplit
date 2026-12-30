# Help make Lamplit better

Glad you're here. The light has glowed on one real console. The next step is to make it something everyone can use, and if you know more than we do about any part of it, that could be you.
Know chips? Help check the timing questions in [issue 6](https://github.com/locke-explorations/lamplit/issues/6). Beginners are welcome too: trying something and telling us what happened is real help.

If you got stuck, [find the right guide or report a problem](SUPPORT.md) using a built-in example.

## Good places to start

| What | Where things stand | Start here |
|---|---|---|
| **An easier way to try the Chromatic demo** | The current Mac script has been tested with stand-ins. The [browser test](https://locke-explorations.github.io/lamplit/chromatic/usb-test.html) sends detection messages to check the chip ID. We have no recorded console trial for the web page. | [Read the safety steps](chromatic/README.md) and [look at the script](chromatic/try-the-light.sh) |
| **Windows and Linux** | We have no console results on either platform. The shell script does not support Windows. The browser test only checks communication. | [Read the platform notes](chromatic/README.md) and [issue 3](https://github.com/locke-explorations/lamplit/issues/3) |
| **More consoles** | One Chromatic so far. No Game Boy Color made by Nintendo has run any of the cartridges, as far as we know | [All the cartridges](scenes/README.md) and [the demo for the Chromatic](chromatic/README.md) |
| **Light a real game** | We lit our own small scenes and, without changing it, [uCity](https://codeberg.org/SkyLyrac/ucity). A game people love would show much more | [`kit/`](kit/README.md) for live light, [`baked/`](baked/README.md) for ordinary cartridges |
| **Play cartridges with the live light** | The demo has its game built in. A chip design that reads cartridges has run [on one console, with two games, once each](TESTED.md#has-it-run-from-a-real-cartridge) | [`chip/`](chip/README.md) |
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

  This checkout leaves out the films and older commits. For the full repository check, run `git sparse-checkout disable` and, if you used `--depth 1`, `git fetch --unshallow origin`. The checker compares both the Chromatic download and the GB Studio starter with their exact historical revisions.
- **Want to check it first?** Run `python3 tools/check_repo.py` from a complete checkout to check links, checksums, copies and license information. See the [workflow](.github/workflows/ci.yml) for setup and the other tests.
- **Changed a page or tool?** Run the relevant script from the project root. For browser checks, follow the `pages` job in the [workflow](.github/workflows/ci.yml) to install Playwright and Chromium. Keep Playwright outside the checkout because the license check scans untracked JavaScript files too. Set `PLAYWRIGHT` to the full path of the Playwright module directory.

  | What | Check |
  |---|---|
  | Scene maker (browser) | `node baked/page/test.js` |
  | Scene maker CLI, PNG reader and lighting helpers | `node baked/test_cli.js` |
  | Lanterns scene in the emulator | `node baked/check.js` |
  | Player scene list and companion files | `python3 tools/check_player.py` |
  | Web emulator API with a stand-in for WebAssembly | `node emulator/web/test_api.js` |
  | Player (browser) | `node emulator/web/test.js` |
  | Light editor (browser) | `node kit/editor/test.js` and `node kit/editor/test_editor.js` |
  | The kit's evening, built for both toolkits (RGBDS and GBDK) | `RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_evening.js` |
  | Lights that move, from the editor to a built game, for both toolkits | `RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_moving_light.js` |
  | The five scenes and the moving lights | `node kit/scenes/test_scenes.js` and `node kit/test_effects.js`. With `RGBDS` and `GBDK_HOME` set they build them too |
  | First page (browser) | `node tools/test_front_page.js` |
  | "Only this object", from the editor to a built game, for both toolkits | `RGBDS=/path/to/rgbds/ GBDK_HOME=/path/to/gbdk node kit/test_only_this.js` |
  | Command-line tool and light table presets | `node kit/test_lamplit.js`, `node kit/test_dev.js` and `python3 kit/presets/test_presets.py` |
  | The developer kit download, unpacked and tried | `python3 tools/test_dev_kit.py`, with `GBDK_HOME=/path/to/gbdk RGBDS=/path/to/rgbds/` in front to build its games too |
  | USB detection with a simulated device (browser) | `node chromatic/test/usb_page.js` |
  | Chromatic instructions and script with a stand-in loader | `python3 chromatic/test/wording.py` and `sh chromatic/test/trials.sh` |
  | Music composer, builder and engine | `python3 music/test_composer.py`, `python3 music/test_build.py` and `python3 music/test_engine.py` |
  | Repository checks and page generators with test data | `python3 tools/test_checks.py` |
  | Frame counts and checksums of both chip recordings | `python3 tools/check_recordings.py` |
  | Light engine simulation (Verilator 5, g++ and Python 3 with NumPy) | `chip/engine/test.sh` |

  The CLI suite tests each supported lighting helper present in your checkout. For just those tests, run `node baked/test_helpers.js`. Check the printed list for the helpers you changed.

  To filter the Maker browser tests, set `ONLY` to part of a test name, with matching capitalization. Omit it to run the full suite.

  To compare the recordings with the C model and try the planted faults, follow the `light` job in the workflow.
- **Check failed or cancelled?** Look at the latest run for the branch or pull request. Retrying an older run of the same event can cancel a newer one. If GitHub says no runner picked up the job and no steps ran, ask a maintainer to retry that job in the original run. A separate manual run won't update it. If a test failed, include the first failing step in your report.
- **Changed a download?** Run `python3 tools/test_packaging.py` with the synthetic examples. For the GB Studio starter, review the [file list](baked/player/gbstudio/starter-files.txt) when an example file changes name or is added or removed. Run `python3 baked/player/gbstudio/pack.py check` to compare with the stored ZIP. The developer kit in `kit/download/` belongs to its release and stays as it is. For the next one, raise the version in `tools/package_kit.py` and run `python3 tools/package_kit.py kit/download`.
- **Not sure?** Ask in an issue. There are no silly questions here.

## When a pull request is ready

Say what decision you need from the reviewer. Name the target branch, any PR that must land first and which parts can be reviewed independently. If the change is an experiment, say what would show it works. Keep unfinished work in draft.

For a page, try a keyboard alone, a narrow screen and enlarged text. For a file format, reopen an export in the next tool and check that rejecting a bad file preserves your edits. Describe any case you could not test.

Before merging, check the latest commit and its base. If another PR changed the same workflow, preserve both sets of checks and test them together. After merging into main, check the [push run](https://github.com/locke-explorations/lamplit/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush) and the [Pages deployment](https://github.com/locke-explorations/lamplit/actions/workflows/pages/pages-build-deployment) for the new commit.

## Three things to keep

1. **People's consoles come first.** Please don't share a chip file or a tool that writes the Chromatic's permanent memory here. Use temporary memory only and follow the guide’s shutdown steps. The owner confirmed a return to normal operation once with an earlier build.
2. **Say what was really tested.** "In an emulator", "simulated" and "on a console" are different things on every page here.
3. **Licenses.** Check the file’s license header or its entry in `REUSE.toml`. [CREDITS.md](CREDITS.md) lists exceptions, including files with different licenses in the same folder. Share only material you have permission to contribute. Include the source, credits and notices its license requires.
