// Pen holder v4 for the Bambu Lab A1, made for a hands-off end-to-end demo.
// Mount: the v1 clip-on backplate (proven fit on our A1), pen rings replaced.
//
// What makes it forgiving:
//  - soft printed zigzag spring, ~0.45 N/mm and ~20 mm travel: pen depth and
//    bed unevenness can be off by +-2 mm and the line still looks the same
//  - the pen is fitted ONCE and never taken out. A park pin holds it 12 mm up
//    while the printer homes and probes with the nozzle; at the existing
//    "fit the pen" pause you just pull the pin, after the job push the pen up
//    and put the pin back. Pen depth can't drift between jobs.
//  - V-block clamp for 7-13 mm pens: two M3 screws come down through bridges
//    over the V and press the pen into both V walls (self-centring)
//  - all parts print without supports
//
// Parts (part = ...): "tower" (merged into the v1 plate by build_v4.py),
// "sled" (spring + carriage + clamp, printed flat), "pin" (park pin),
// "assembly" (preview).
//
// Frame: a = along the pen towards the paper, b = away from the plate,
// c = sideways along the plate.

part        = "assembly";
tip_plus_x  = false;  // pen tip towards the dotted grip (grip is at the bottom when mounted)

/* [Tower] */
wall   = 2.4;
ch_b   = 14;      // channel depth (b)
ch_c   = 16;      // channel width (c)
slot_w = 8;       // slot in the outer (c) wall for the clamp arm
x0     = 150;     // tower start on the v1 plate (plate spans x 140.8 - 214.8)
pin_d  = 2.1;

/* [Spring] */
legs   = 10;      // more legs = softer and longer
leg_t  = 0.8;     // 2 perimeters with a 0.4 nozzle
gap    = 2.2;
spring_c = 6;     // spring thickness; thinner = softer
preload  = 1.5;

/* [Carriage and clamp] */
carr_a = 28;      // long carriage: must be clearly longer than the pen's offset from it, or it jams
park   = 12;      // park pin hole position in the tower (fixed: holder already printed)
park_lift = 8;    // how far you push the pen up to park it (slot in the carriage)
park_d = 3.0;     // park pin hole, square (pin is 2.6 mm square: 0.2 mm play per side)
park_p = 2.6;     // park pin bar size
pin_gap = 8;      // distance between the two spring pins
clr    = 0.2;     // sliding clearance per side
clamp_a = 30;     // clamp length along the pen
clamp_b = 18;     // 2 mm posts beside the V opening (narrow keeps the pen close to the guide)
bridge_a = 9;     // bridge length along the pen
clamp_h  = 9;     // V block height (V is 7 deep)
bridge_t = 5;     // bridge thickness (screw thread length)
plate_gap = 1;    // clearance between clamp and backplate
v_half  = 7;      // V-groove half diagonal: opening 14 mm
pen_max = 13;     // largest pen the bridges clear
screw_d = 2.8;

$fn = 40;
plate_y = 144.1;

spring_len = legs * (leg_t + gap) - gap;
pin_a   = 3;
pad_a   = 3;
T       = pin_a + pin_d/2 + pad_a + spring_len - preload + carr_a + wall;   // tower length
rest_a0 = T - wall - carr_a;                                       // carriage at rest
outer_b = ch_b + 2*wall;
park_a  = T - wall - park + park_d/2 + 0.2;   // just below the raised carriage
outer_c = ch_c + 2*wall;
mid_b   = wall + ch_b/2;
clamp_c0 = outer_c + 1;          // clamp starts 1 mm above the tower
flare_h  = (clamp_a - carr_a)/2; // 45 degree flare from arm to clamp

// ---------- tower (a,b,c frame) ----------
module tower() {
    difference() {
        cube([T, outer_b, outer_c]);
        // channel, open at the top end (a = 0)
        translate([-1, wall, wall]) cube([T - wall + 1, ch_b, ch_c]);
        // slot in the c-wall for the clamp arm, open at the top end
        translate([-1, mid_b - slot_w/2, outer_c - wall - 1]) cube([T - wall + 1, slot_w, wall + 2]);
        // spring pin and park pin: through the front wall, blind into the back wall
        // two spring pins side by side (1.75 mm filament), the end pad rests on both
        for (dc = [-pin_gap/2, pin_gap/2])
            translate([pin_a, wall - 1.5, wall + ch_c/2 + dc]) rotate([-90, 0, 0]) cylinder(d = pin_d, h = outer_b);
        // square park pin hole (the top is a 3 mm bridge, prints fine)
        translate([park_a - park_d/2, wall - 1.5, wall + ch_c/2 - park_d/2]) cube([park_d, outer_b, park_d]);
    }
}

// ---------- sled (a,b,c frame, at rest position) ----------
module spring2d() {
    b0 = wall + clr; b1 = wall + ch_b - clr;
    for (i = [0 : legs - 1]) {
        a = rest_a0 - spring_len + i * (leg_t + gap) + 0.01;
        translate([a, b0]) square([leg_t, b1 - b0]);
        if (i < legs - 1) {
            bs = (i % 2 == 0) ? b1 - leg_t : b0;
            translate([a, bs]) square([2*leg_t + gap, leg_t]);
        }
    }
    // the last leg sits directly on the carriage
}

module sled() {
    c0 = wall + clr;
    // spring
    translate([0, 0, c0]) linear_extrude(spring_c) spring2d();
    // end pad: full channel width, so it bears on the spring pin (the spring
    // itself is only spring_c thick and would slip past the pin)
    translate([rest_a0 - spring_len - pad_a + 0.02, wall + clr, c0]) cube([pad_a, ch_b - 2*clr, ch_c - 2*clr]);
    // carriage, with a cross slot for the park pin: the pin (hole fixed in the
    // tower, 12 mm above the rest position) catches the carriage after only
    // park_lift of travel, so the spring isn't squeezed as far.
    arm_b = slot_w - 2*clr;
    difference() {
        union() {
            translate([rest_a0, wall + clr, c0]) cube([carr_a, ch_b - 2*clr, ch_c - 2*clr]);
            // arm through the slot
            translate([rest_a0, mid_b - arm_b/2, c0 + 1]) cube([carr_a, arm_b, clamp_c0 - c0 - 1 + 0.01]);
        }
        translate([park_a + park_lift - (park_d + 0.4)/2, -1, wall + ch_c/2 - (park_d + 0.4)/2])
            cube([park_d + 0.4, outer_b + 2, park_d + 0.4]);
    }
    // flare and V-block clamp. The clamp sits further out than the arm so its
    // back stays plate_gap clear of the backplate (the plate front is at b = 0.3).
    cm  = max(mid_b, 0.3 + plate_gap + clamp_b/2);          // clamp centre line (b)
    fh  = max(flare_h, (cm + clamp_b/2) - (mid_b + arm_b/2)); // flare height: no overhang steeper than 45 deg
    a0  = rest_a0 - flare_h;
    top = clamp_c0 + fh + clamp_h;                              // top of the V block
    br0 = top - v_half + (pen_max/2) * (sqrt(2) + 1) + 0.5; // bridge underside clears the largest pen
    difference() {
        union() {
            hull() {
                translate([rest_a0, mid_b - arm_b/2, clamp_c0]) cube([carr_a, arm_b, 0.01]);
                translate([a0, cm - clamp_b/2, clamp_c0 + fh]) cube([clamp_a, clamp_b, 0.01]);
            }
            translate([a0, cm - clamp_b/2, clamp_c0 + fh]) cube([clamp_a, clamp_b, clamp_h]);
            // two bridges over the V, each standing on two posts
            for (a = [a0, a0 + clamp_a - bridge_a])
                translate([a, cm - clamp_b/2, top - 0.01]) cube([bridge_a, clamp_b, br0 - top + bridge_t]);
        }
        // V-groove along the pen axis
        translate([a0 - 1, cm, top]) rotate([45, 0, 0])
            translate([0, -v_half/sqrt(2), -v_half/sqrt(2)]) cube([clamp_a + 2, v_half*sqrt(2), v_half*sqrt(2)]);
        // window between the posts, under the bridges, so the pen slides through
        translate([a0 - 1, cm - v_half, top - 0.02]) cube([clamp_a + 2, 2*v_half, br0 - top + 0.02]);
        // screws straight down the middle of the V, pressing the pen into both walls
        for (a = [a0, a0 + clamp_a - bridge_a])
            translate([a + bridge_a/2, cm, top - v_half]) cylinder(d = screw_d, h = 40);
    }
}

// park pin: square bar that fits the square hole, with a pull ring, printed flat
module park_pin() {
    len = outer_b + 1.5 - 0.5;
    translate([0, -park_p/2, 0]) cube([len, park_p, park_p]);
    translate([len + 6, 0, 0]) difference() { cylinder(r = 8, h = park_p); translate([0,0,-1]) cylinder(r = 5.5, h = 5); }
}

// ---------- placement ----------
module to_v1() {
    if (tip_plus_x) translate([x0, plate_y - 0.3, 0]) children();
    else translate([x0 + T, plate_y - 0.3, 0]) mirror([1, 0, 0]) children();
}

if (part == "tower") to_v1() tower();
else if (part == "pin") park_pin();
else if (part == "sled") translate([0, 0, -(wall + clr)]) if (tip_plus_x) sled(); else mirror([1, 0, 0]) sled();   // mirrored like the tower, so it fits the real part
else { to_v1() tower(); color("tomato") to_v1() sled(); }
