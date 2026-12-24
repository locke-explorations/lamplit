# Does it fit?

Counts from yosys for the whole console design on a GW5A-25 (23,040 logic cells, 56 memory blocks). They are from an earlier version of the light part,
before the final table format, which needs about the same:

| File | Version |
|---|---|
| `count-stock.txt` | Today, without the light |
| `count-with-light-everything.txt` | With the light, keeping everything. Too big |
| `count-with-light-no-usb-capture.txt` | Without screen and sound capture over USB. All 56 memory blocks used |
| `count-with-light-no-usb.txt` | Without USB |

The demo build's count is in [`../layout/cells.txt`](../layout/cells.txt).
