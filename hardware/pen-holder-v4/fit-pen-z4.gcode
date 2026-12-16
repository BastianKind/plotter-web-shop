; Fit the pen in pen holder v4 at the right height: tip 4 mm below the nozzle,
; the admin's default "Pen tip below nozzle".
; Bambu Lab A1. Nothing is extruded and the bed stays cold.
;
; START WITH NO PEN FITTED, OR WITH THE PEN PARKED (park pin in):
; the nozzle touches the plate while homing and probing.
;
; 1. The printer homes, probes the middle of the plate and turns mesh compensation on.
; 2. The nozzle moves to the middle of the plate at Z4 and the printer pauses.
; 3. At the pause: loosen both clamp screws, pull the park pin so the sled sits at
;    the bottom of the tower, slide the pen down until its tip rests on the bare
;    plate, then tighten both screws.
;    The pause warms the nozzle to about 90 C (printer firmware), so keep your fingers off it.
; 4. Press Resume. The nozzle goes straight up 20 mm, then the bed comes forward.
;    Push the pen up and put the park pin back in.

; ===== start =====
M73 P0 R3
G392 S0 ; clog detection off (nothing is extruded)
M104 S0 ; nozzle stays cold
M140 S0 ; bed stays cold
M106 S0
M106 P2 S0
M106 P3 S0
M960 S5 P1 ; logo lamp on
M204 S6000
M220 S100
M221 S100
G90 ; absolute XYZ
M83 ; relative E (never used)
G28 ; home all axes - no pen below the nozzle now
G1 Z10 F1200

; ===== level =====
; Same as the plot jobs: mesh compensation on, then probe the middle 100 x 100 mm of the plate.
; That covers the nozzle (X128 Y128) and the pen tip (about X131 Y103 with the default pen offset).
G29.2 S1 ; bed mesh compensation on
G29 A1 X78 Y78 I100 J100 ; probe the plate (nozzle, no pen)
M400
G1 Z10 F1200

; ===== nozzle to the middle at Z4 =====
G1 X128 Y128 F9000
G1 Z4 F600
M400
M73 P50 R1

; ===== fit the pen =====
M104 S90 ; the pause heats the nozzle to 90 anyway; with this target Resume needn't wait for it to cool
; >>> PAUSED: let the pen tip rest on the plate and tighten both screws, then press Resume.
M400 U1
M104 S0 ; nozzle off again

; ===== end =====
G1 Z24 F600 ; straight up first, so the pen tip doesn't drag over the plate
G1 X128 Y236 F9000 ; bring the bed forward
M400
M73 P100 R0
; done - push the pen up and put the park pin back in
