# Pen spacer

> Only for the old rigid v1 holder. The current [pen holder v4](../pen-holder-v4/README.md) doesn't need it: its spring takes up height errors and the pen stays fitted.

Sets how far the pen sticks out of the [pen plotter v1](https://makerworld.com/en/models/3023537-pen-plotter-v1) holder, the same way every time. The admin's default pen depth (2.3 mm) was measured with this spacer, so a pen fitted with it draws without changing any settings.

## Print

Open **`pen-spacer-v1.3mf`** in Bambu Studio and print it as it comes, lying flat: PLA, 0.2 mm layers, no supports, no scaling. A difference of 0.5 mm in the part moves the pen too far, so don't resize it.

## Use

While the printer waits at the pause after homing:

1. Put the pen into the holder, screws loose.
2. Rest the spacer's **short head** on top of the edge of the pen holder.
3. Let the **long end** catch the pen tip: push the pen down until its tip sits on it.
4. Check that the spacer is straight, then tighten the screws.
5. Take the spacer off and press Resume.

The nozzle is warm (about 90 °C) during the pause, so don't touch it.

## Versions

`pen-spacer.FCStd` is the FreeCAD source. The only thing that changed between versions is the length of the block at the long end (`Sketch001`, the 9.5 / 10 mm horizontal distance):

| Version | Block length | Result |
| --- | --- | --- |
| v1 (this file) | 10 mm | Pen at the right height: use this one |
| v2 | 9 mm | Pen far too high |
| v3 | 9.5 mm | Pen a little too high |

The FreeCAD file is saved at v3 (9.5 mm). Set it back to 10 mm before exporting a new v1.
