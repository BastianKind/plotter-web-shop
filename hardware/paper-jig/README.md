# Paper jig for the A1

Puts A4, A5 and business cards in the same spot on the Bambu Lab A1 plate every time, matching the paper positions the admin's G-code expects.

![Where the jig parts go](layout.png)

## Print

Open **`paper-jig-plate.stl`** in Bambu Studio and print it as it is: two edge bars and the A4 front stop, already oriented, no supports. Any PLA profile with 0.2 mm layers works. Turn on a brim for the A4 stop, which prints standing on its end.

You can also print the parts one at a time: `paper-jig-edge-bar.stl` (you need 2) and `paper-jig-a4-front-stop.stl`.

## Use

The flange of each part hooks over the plate's edge. Push it against the edge so it sits flush, and keep the parts in the middle of the edges, away from the corners.

- **A5 or business card:** one edge bar on the left plate edge, one on the front edge. Slide the paper into the corner the two fences make, hold it down with magnets right at the edges, then take both bars off.
- **A4:** an edge bar on the left plate edge and the A4 stop on the front edge. The sheet lies over the stop and hangs about 20 mm over the front edge. Slide it against the bar and the stop's wall, hold it down with magnets, then take both parts off.

Take the parts off before plotting. The pen holder hangs low and could catch on them. Keep the magnets within 10 mm of the paper edges: the designs stay that far in, and the admin warns when one doesn't.

## Calibrate once

The admin assumes the plate's left and front edges sit at bed X 0 / Y 0. Tick "Also draw an alignment frame" in the admin, place an A5 sheet with the jig, and plot any A5 order. The frame should be 10 mm from every paper edge. Measure the gaps and correct the pen offset as the admin explains. A4 uses the same edges, so the correction holds for every size.

## Change it

The dimensions are at the top of `make-jig.mjs`. If the flange sits on something under the plate edge, lower `DROP`. Regenerate the files with:

```bash
node hardware/paper-jig/make-jig.mjs
```

If you change `FENCE` or `A4_OVERHANG`, change `JIG` in `src/lib/plot/export.ts` to match.
