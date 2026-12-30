# Get help with Lamplit

**Start with an example.** That keeps your files private and gives someone else a way to repeat your steps.

| What you’re trying | Where to start |
| --- | --- |
| Play a scene | [Open Lakeside at night](https://locke-explorations.github.io/lamplit/play.html#lakeside-night). For a slow download, leave full screen to see **Retry** after 30 seconds. If the problem continues, say which scene was playing and which one you chose. |
| Make a cartridge | [Open the scene maker](https://locke-explorations.github.io/lamplit/maker.html) and try the lanterns example. For GB Studio, see the [starter kit instructions](baked/player/gbstudio/README.md). |
| Add live light | [Open the light editor](https://locke-explorations.github.io/lamplit/kit/editor.html) and choose **Examples**, then **Garden**. The [editor guide](kit/README.md) explains what the controls do. |
| Understand a console result | Read the [Chromatic guide](chromatic/README.md) and [test record](TESTED.md). A successful chip ID read confirms communication. Loading a demo is a separate step. |

You can report what you already observed. There’s no need to write a cartridge, load a demo or change permissions to file a report.

## Compare a console result

**Lanterns by a pond ([#2](https://github.com/locke-explorations/lamplit/issues/2)).** If you already have the scene running, the file in the [cartridge collection](scenes/README.md) is `lanterns-by-a-pond.gbc`. In the repository it's `baked/pond/pond.gbc`. The shorter `lanterns.gbc` has no pond.

Start with the walker still. Wait for the lanterns to finish fading between taps.

| Step | Expected result |
| --- | --- |
| Start | Two of three lanterns are lit. |
| Tap **B** | All three light up. |
| Tap **A** | The nearest lantern goes out. |
| Tap **Down** | The walker skips a stone. |

Report the first difference you saw, if any. Include the console and cartridge type. Label any emulator comparison separately.

**Chromatic ([#3](https://github.com/locke-explorations/lamplit/issues/3) and [#4](https://github.com/locke-explorations/lamplit/issues/4)).** A browser check stops at the chip ID. For an existing observation, say whether the console appeared in the picker, whether you could select it and what result you saw. If the check stopped early, give the last step you reached. Leave drivers and access rules unchanged. Read any local report before sharing it.

## Where to report it

[Look for an existing issue](https://github.com/locke-explorations/lamplit/issues) about the same thing. Existing issues cover [a Nintendo Game Boy Color](https://github.com/locke-explorations/lamplit/issues/2), [Linux or Windows](https://github.com/locke-explorations/lamplit/issues/3) and [the Chromatic installer and browser detection](https://github.com/locke-explorations/lamplit/issues/4). Otherwise [open a new issue](https://github.com/locke-explorations/lamplit/issues/new/choose).

**Issues and attachments are public.** Share the release or commit if known, whether you used the website or a saved copy, your platform, the steps, and what you expected and saw. A short report might read “In [browser and OS], I opened [example], chose [control] and expected [result]. I saw [what happened] instead.”

Leave out private links, file paths, serial numbers, raw logs, ROMs, saves and personal photos. If a report could expose private information, leave it out of the public issue tracker.
