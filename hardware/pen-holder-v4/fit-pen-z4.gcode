; Fit the pen in pen holder v4 at the right height: tip 4 mm below the nozzle,
; the admin's default "Pen tip below nozzle".
; Bambu Lab A1. Nothing is extruded and nothing heats.
;
; START WITH NO PEN FITTED, OR WITH THE PEN PARKED (park pin in):
; the nozzle touches the plate while homing and probing.
;
; 1. The printer homes, then probes the plate under the A5 paper area and turns mesh
;    compensation on. These are the same commands and the same area the admin writes for
;    an A5 job with "Level the plate" ticked.
; 2. The nozzle moves to the middle of the plate and goes down to Z4.
; 3. It then WAITS 5 MINUTES without moving (the screen counts down). Meanwhile:
;    loosen both clamp screws, pull the park pin so the sled sits at the bottom of the
;    tower, slide the pen down until its tip rests on the bare plate, tighten both screws.
;    Don't press Pause or Stop: the printer's own pause lifts the head and parks it at
;    the filament chute.
; 4. After the wait the nozzle goes straight up 20 mm, then the bed comes forward.
;    Push the pen up and put the park pin back in.

; ===== start =====
M73 P0 R7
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
G1 Z11 F1200

; ===== level: same as the admin's A5 export =====
G29.2 S1 ; bed mesh compensation on
G29 A1 X20 Y48 I148 J208 ; probe the plate under the A5 paper area (nozzle, no pen yet)
M400
G1 Z11 F1200

; ===== nozzle to the middle, down to Z4 =====
; Inside the probed area, and so is the pen tip (about X131 Y103 with the default pen offset).
G1 X128 Y128 F9000
G1 Z4 F600
M400
M73 P20 R5

; ===== fit the pen: 5 minutes, nothing moves =====
; >>> WAITING 5 min: let the pen tip rest on the plate and tighten both screws.
M400 S60
M73 P35 R4
M400 S60
M73 P50 R3
M400 S60
M73 P65 R2
M400 S60
M73 P80 R1
M400 S60
M73 P95 R0

; ===== end =====
G1 Z24 F600 ; straight up first, so the pen tip doesn't drag over the plate
G1 X128 Y236 F9000 ; bring the bed forward
M400
M73 P100 R0
; done - push the pen up and put the park pin back in
