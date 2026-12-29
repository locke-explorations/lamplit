# Glowing scenes in GB Studio

[GB Studio](https://www.gbstudio.dev/) makes Game Boy games without code. This plugin shows a scene from the [maker](https://locke-explorations.github.io/lamplit/maker.html) in such a game: you hang the
lamps in the maker, and a block in a script sets them while the game runs.

![The example: walk under a lamp and it lights up](example.png)

**In a hurry? [Get the starter kit](https://github.com/locke-explorations/lamplit/raw/5681efc331e9d80001a81dafc3a129b7c637f2b5/baked/player/gbstudio/lamplit-gb-studio-starter-1.1.0.zip)** (0.2 MB). It includes a finished project and a guide to replacing the picture.

Made for and tried with **GB Studio 4.3.3**. It changes GB Studio's engine, so another version may need a new plugin. **Emulators only so far, no console.**

## The clicks

Start with **Example: lanterns** or a picture without moving water. The maker hides the plugin button when a scene has moving water. You can still play that scene as a cartridge.

1. [Open the scene maker](https://locke-explorations.github.io/lamplit/maker.html), make your scene, press **Make the cartridge**, give it a name and press **Plugin for GB Studio (.zip)**.
2. Close your project in GB Studio. Open the folder `plugins` in the .zip and copy the two folders in it into the folder `plugins` of your project (make one if
   there is none). If one of the two is there already, replace only that one. Don't replace the whole folder `plugins`, or you lose the other plugins in it. Then open the project again.
3. Click an empty place beside your scenes and tick **Enable Color Mode** on the right. In a blank project it's off, and then nothing can glow.
4. Add a scene (the **+** beside Scenes, then **Scene**) and choose yours as its **Background**. The editor shows it in few and wrong colors. That's normal, the light is only in the game.
5. Under **On Init** press **Add Event**, type `Lamplit` and choose your scene's block. Lamp 1 comes first in the maker's list. Zero turns a lamp off. **Full brightness is 3 with one to three lamps, or 2 with four lamps.** Check the range in the exported `README.txt`.
6. Press **Play**.
7. For a cartridge file, choose **Game**, **Export As**, **Export ROM**. It lands in your project's folder, under `build/rom`, and ends in `.gb`. That's fine, it still has all its colors on a
   Game Boy Color. Writing it to a rewritable cartridge replaces the game on it and may erase its save.

![The block in GB Studio 4.3.3, and Play](gb-studio.png)

The Play window makes all colors duller, like an old screen. That's GB Studio's **Color Correction**, under **More Settings**, where you can switch it off.

To switch a lamp during the game, use the same block again: in a character's script, on a button, in a trigger. It always sets all lamps, and every field takes a
variable. Keep one variable per lamp. To brighten it gradually, use a short **Wait** between steps. Stop at 3 for up to three lamps or at 2 for a four-lamp scene.

If your game saves: put the block into **On Load** of the **Game Data Save** event too, because a loaded game doesn't run On Init.

A game can have as many glowing scenes as fit. Give each one its own name in the maker. All of them share the one folder `lamplit`.

## The example

[`example/`](example/) is a small project: open `project.gbsproj` in GB Studio, or play [`example.gbc`](example.gbc). Walk under a lamp and it lights up or goes
out. On the right is an ordinary scene, and when you come back the lamps are as you left them. Its scripts have comments.

## What works, and what doesn't

| GB Studio feature | Support and limits |
|---|---|
| Characters | Yes. At most two side by side on the same lines, and the player is one of them. With three some dots next to them go wrong, with four or more you see it. GB Studio's Play window doesn't show this fault, so look at your game in another emulator too, for example [SameBoy](https://sameboy.github.io/). Their colors don't change with the light |
| Text boxes | Yes, at the bottom and at the top |
| Menus | At the bottom (the dialogue layout): yes. At the side: a few squares beside the menu show wrong colors while it's open |
| Fades, white and black | Yes |
| Music and sound | Yes |
| Every scene type | Yes: Top Down 2D, Platformer, Adventure, Shoot Em' Up, Point and Click, Logo |
| Several glowing scenes, saved games | Yes |
| Scrolling | No. The scene is one screen, 160 x 144 |
| Changing background palettes or tiles there | No, the light needs all of them |
| The moving water of the maker | Not yet |
| Other engine plugins | Not tried. One that changes `fade_manager.c`, the line interrupt or the background tiles will not get along with it. About 300 bytes of the fixed bank are left |

A scene takes 6 KB plus 1.2 KB for each state of its lamps: 80 KB for three lamps with four levels. A game step with seven moving characters and music still ran 60 times a second.

## What was checked

GB Studio 4.3.3 built every game below, most with its command line. Each picture was read from an emulator and compared, dot by dot, with the tiles and colors in the plugin.

| What | Result |
|---|---|
| A test game with text, both kinds of menu, music, saving, two glowing scenes and an ordinary one, random buttons for 3 x 6,000 refreshes, in SameBoy, Gambatte, mGBA and binjgb (GB Studio's own player) | Every picture of the glowing scenes is right, at every step of a fade. When you leave a scene, the white after its fade begins in the middle of one picture |
| The example, with a scene made in the browser page, built by the GB Studio app, 6,000 refreshes, the same four | The same |
| The clicks above, done one by one in the GB Studio app for Linux, starting with a blank project | It glows in the Play window. 1,500 refreshes in SameBoy, Gambatte and binjgb: every picture is right |
| The same by another Claude, which hadn't worked on the plugin and followed only this page, with a drawing of its own, two characters who switch the lamps and talk, and a door to a second glowing scene and back | Every click worked at the first try, and it looks right in SameBoy. The example, built in the app, was `example.gbc` byte for byte |
| All six scene types, Color Only, and fades to black, 3,000 refreshes each, SameBoy and binjgb | The same |
| The plugin as one folder, the way GB Studio's plugin registry wants it (`python3 pack.py registry FOLDER`), put where the Plugin Manager would put it | Built with GB Studio's command line. 1,400 refreshes with the same buttons, SameBoy: every picture is the same as in `example.gbc`. A second scene from the maker glows beside it |
| Monochrome, and the game on a Game Boy without color | The four-shade picture, nothing glows |

GB Studio doesn't always write the same file: the same project, built five times with its command line, came out up to 6 bytes different each time.

The comparison with the plugin covers lines 0 to 87, above the text box and most of the characters. The lower part was checked by eye.

## From the command line

```
node make.js lanterns/scene.json out --gbstudio
```

run in [`baked/`](../..), writes `out/plugins/`. It also works with your own lit pictures: `node make.js day1.png day2.png out --gbstudio`. Then the block has one field,
the number of the picture.

## How it works

`lamplit/` is an engine plugin. The scene's 360 tiles go where GB Studio doesn't keep characters, letters or the text frame, and GB Studio draws the map itself. An
interrupt at every fourth line replaces 16 of the 32 background colors. `glow.c` plans each picture (text box, menu, fade), `glow_line.s` is the interrupt, and
a patch of two lines keeps GB Studio's fade away from the background colors while a scene glows.

## License

The plugin and what the maker writes are MIT, so you can use them in games you sell. Each folder has the whole license in it. Your picture stays yours. The example's fonts, frame and settings come from GB Studio, see
[LICENSE-GB-Studio.txt](LICENSE-GB-Studio.txt).
