; Fit the pen in pen holder v4 at the right height: tip 4 mm below the nozzle,
; the admin's default "Pen tip below nozzle".
; Bambu Lab A1. Nothing is extruded. The nozzle heats to 140 C for probing only.
;
; START WITH NO PEN FITTED, OR WITH THE PEN PARKED (park pin in):
; the nozzle touches the plate while homing and probing.
;
; 1. The printer homes, heats the nozzle to 140 C and probes the plate, the way Bambu's own
;    start G-code does it, then turns mesh compensation on and lets the nozzle cool.
; 2. The nozzle moves to the middle of the plate and goes down to Z4.
; 3. It then WAITS 90 SECONDS without moving (the screen counts down). Meanwhile:
;    loosen both clamp screws, pull the park pin so the sled sits at the bottom of the
;    tower, slide the pen down until its tip rests on the bare plate, tighten both screws.
;    The nozzle is still warm, so keep your fingers off it.
;    Don't press Pause or Stop: the printer's own pause lifts the head and parks it at
;    the filament chute.
; 4. After the wait the nozzle goes straight up 20 mm, then the bed comes forward.
;    Push the pen up and put the park pin back in.

; ===== start =====
M73 P0 R4
G392 S0 ; clog detection off (nothing is extruded)
M104 S0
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

; ===== level, as in Bambu's A1 start G-code =====
G90
G1 Z5 F1200
G29.2 S1 ; bed mesh compensation on
M109 S140 ; Bambu probes with the nozzle at 140 C (wait for it)
M106 S0 ; fan off while probing
; Area: the A5 paper area as the admin writes it (X20 Y48, 148 mm wide), but ending 10 mm
; before the plate's back edge instead of at Y256. Covers the nozzle (X128 Y128) and the
; pen tip (about X131 Y103 with the default pen offset).
G29 A1 X20 Y48 I148 J198
M400
M104 S0 ; nozzle heater off again
M106 S255 ; part fan on, cools the nozzle while you fit the pen
G1 Z11 F1200
M73 P60 R2

; ===== nozzle to the middle, down to Z4 =====
G1 X128 Y128 F9000
G1 Z4 F600
M400

; ===== fit the pen: 90 seconds, nothing moves =====
; >>> WAITING 90 s: let the pen tip rest on the plate and tighten both screws.
; 18 waits of 5 s: Bambu's own G-code never waits longer than 7 s in one M400 S,
; and one M400 S30 turned out much shorter than 30 s on the A1.
M400 S5
M400 S5
M73 P64 R2
M400 S5
M400 S5
M73 P69 R2
M400 S5
M400 S5
M73 P73 R1
M400 S5
M400 S5
M73 P77 R1
M400 S5
M400 S5
M73 P82 R1
M400 S5
M400 S5
M73 P86 R1
M400 S5
M400 S5
M73 P90 R1
M400 S5
M400 S5
M73 P95 R1
M400 S5
M400 S5
M73 P99 R0

; ===== end =====
G1 Z24 F600 ; straight up first, so the pen tip doesn't drag over the plate
G1 X128 Y236 F9000 ; bring the bed forward
M106 S0 ; fan off
M400
M73 P100 R0
; done - push the pen up and put the park pin back in
