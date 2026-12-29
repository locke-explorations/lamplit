# Simulating the console's Game Boy core with the light part

`sim_top.v` joins the Game Boy core the Chromatic uses to the light part. `tb_gb.cpp` runs a cartridge on it and compares every lit picture with the
exact model, `../engine/uc.h`. It ends with an error if any pixel is wrong. A game may change its table while a picture is being drawn, as the lakeside walk does
44 times a picture: every pixel is judged by the table that held for it.

```sh
./run.sh /path/to/chromatix ../../scenes/test-garden/glow.gbc 60      # ChromatiX with ../patch applied, about a second a picture
KEYS=1:700:B ./run.sh /path/to/chromatix ../../scenes/lakeside-night/lakeside.gbc 700      # holds B from picture 1 to 699
```

`KEYS` presses buttons: first picture, the picture where the button is let go, name, several with commas between. The names are A, B, SELECT, START, UP, DOWN, LEFT and RIGHT.

[`slot/`](slot/README.md) does the same with the game in the cartridge slot.

[`runs/`](runs/README.md) has the logs and the chip's own pictures from the runs behind [TESTED.md](../../TESTED.md). The memory's delays in them are estimates.
