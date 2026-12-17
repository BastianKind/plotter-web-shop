# Pen holder v4

A spring-loaded pen holder for the Bambu Lab A1. It clips onto the toolhead with the backplate of [pen plotter v1](https://makerworld.com/en/models/3023537-pen-plotter-v1). The rigid v1 pen rings are replaced by a guide tower with a printed zigzag spring.

![Holder with the sled fitted](preview.png)

- **Forgiving height:** the spring gives about 18 mm of travel at roughly 0.6 N per mm (estimated). A pen depth that is off by 1–2 mm still draws the same line.
- **Pen stays in:** a park pin holds the pen 8 mm up while the printer homes and probes. At the pause you pull the pin; after the job you push the pen up and put the pin back.
- **Pens 7–13 mm:** a V-block clamp with two M3 screws from the top, through bridges over the V. Round and hexagonal barrels both centre themselves.

## Parts

| File | What | Print |
| --- | --- | --- |
| `pen-holder-v4.stl` | Backplate + tower. **Not in this repo** (see below) | Same orientation as v1, no supports |
| [`pen-holder-v4-sled.stl`](pen-holder-v4-sled.stl) | Spring, carriage and pen clamp in one piece | As it comes, flat, no supports |
| [`pen-holder-v4-pin.stl`](pen-holder-v4-pin.stl) | Park pin | Flat, no supports |

PLA or PETG, 0.2 mm layers, 0.4 mm nozzle. The spring legs are 0.8 mm, so two perimeters.

Also needed: 2 × M3 × 12 mm screws (they cut their own thread) and 2 pieces of 1.75 mm filament, about 25 mm long, as spring pins.

### Building the holder STL

The backplate is the designer's v1 part. Its licence doesn't allow sharing the file here, so the holder is built locally:

1. Download pen plotter v1 from [MakerWorld](https://makerworld.com/en/models/3023537-pen-plotter-v1) and export the main part (not the thumb screws) as `obj_3_Assembly.stl` into this folder.
2. Install [OpenSCAD](https://openscad.org) and `pip install trimesh manifold3d scipy networkx`.
3. Run `python build_v4.py`. Pass the STL path as an argument if it lives elsewhere, and set `OPENSCAD` if OpenSCAD isn't in the default Windows location.

It cuts off the v1 pen rings and adds the tower. It also rebuilds the sled and pin from [`pen-holder-v4.scad`](pen-holder-v4.scad), where all sizes are parameters.

## Assemble

1. Slide the sled into the tower's open top end (the end away from the dotted grip), carriage first, with the clamp arm in the slot.
2. Push it down about 2 mm and put both filament pins through the two small holes near the top. The spring's end pad rests on them.
3. Clip the holder onto the toolhead like v1. The dotted grip sits at the bottom right.

## Fit the pen (once)

[`fit-pen-z4.gcode`](fit-pen-z4.gcode) does steps 1 and 2 for you, offline: it homes, heats the nozzle to 140 °C and probes the plate like Bambu's own start G-code, moves the nozzle to the middle at Z4 and waits 90 seconds without moving. Fit the pen during the wait (steps 3–4), keeping your fingers off the still-warm nozzle. Don't press Pause: the printer's pause lifts the head and parks it at the filament chute. After the wait the nozzle rises; then park the pen (step 5).

1. Home the printer with no pen fitted (or parked).
2. On the printer's screen, raise Z to **4 mm**.
3. The sled rests at the bottom of the tower (park pin out). Thread the pen through both bridges, tip down, until the tip just rests on the bare plate.
4. Tighten both screws. The tip now sits 4 mm below the nozzle: the admin's default "Pen tip below nozzle".
5. Push the pen up about 8 mm, until the park pin slides through the slot in the carriage, and insert it.

3–5 mm works too, as long as the admin setting is the same number. Stay below about 6 mm: parked, the pen is only 8 mm higher, and its tip must stay above the nozzle while the printer homes.

## Every job

Start with the pen parked. At the pause after homing, pull the park pin (the pen drops), then press Resume. After the job, push the pen up and put the pin back.
