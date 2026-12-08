// The driver's cabs and passenger rooms of the ground vehicles for site/cabs.mjs: per family the numbers its cab is
// built from and the builder that makes the geometry from them with site/cockpit-kit.mjs (the aircraft decks' kit,
// used as it is). Metres, in the vehicle's frame: x forward of the driver's eyes, y left, z up; the origin at the
// driver's eye (in a passenger room: at the passenger's eye). Studied from photos of the real cabs (docs/vehicles.md,
// "Cabs and passenger rooms") and laid over them at the same viewpoint; the outer sizes from the makers' data and the
// exterior models in site/vehicles.mjs (the windscreen's height and width, the body's width). Nothing is copied: no
// drawing, no model, no maker's art; the panels' legends are bars of light, never words.
// No DOM in here: the checks import it too.

// (each part asked for with this module's own version (?v=), as the aircraft's decks do)
const { R, clamp, mix, add, sub, mul, norm, cross, frame, at, col, Mesh } = await import(new URL("./cockpit-kit.mjs" + new URL(import.meta.url).search, import.meta.url).href);

/* ---------- which family each vehicle type of site/vehicles.mjs and site/trains.mjs has (a type not named: no cab
   of its own yet, the driver's view stays as it was) ---------- */
export const FAMILY_OF = {
  FLEX: "flexity", ULFA: "ulf", ULFB: "ulf", V: "ubahnV", X: "ubahnX", BUSG: "citaro", BUS12: "citaro", EBUS: "citaro",
  // (the trains of site/trains.mjs, named rl...: the Cityjet's units alone and coupled, the 4748 with four cars)
  rlCJ46: "cityjet", rlCJ46x2: "cityjet", rlCJ44: "cityjet", rlCJ44x2: "cityjet", rlCJ48: "cityjet",
  // (the Railjet ridden from its cab car in front; from its Taurus in front, the Railjet's room behind; the other
  // trains a Taurus pulls: its cab only. Not the new Railjet's cab car, the ComfortJet's Vectron, PKP's EU44 (an ES64U4,
  // another desk), the double-deck set's cab car)
  // (the Talent: the four-car 4024 alone and coupled, the three-car 4023)
  rlTAL4: "talent", rlTAL4x2: "talent", rlTAL3: "talent",
  // (the E2 with its trailer c5, Wien's own only)
  E2C5: "e2",
  rlRJp: "railjet", rlRJ: "taurusRj", rlRJNG: "taurusRj", rlNJ: "taurus", rlNJC: "taurus", rlIC: "taurus", rlDD: "taurus",
};
export const familyOf = (type) => FAMILY_OF[String(type || "").split("@")[0]] || null;

/* ---------- the families. Per family:
     eye        where the driver's eye is: back (metres behind the vehicle's front) and h (over the rail or road), the
                seat's middle across (right: metres right of the middle line)
     rail       the rail's (road's) height under the eye (z)
     rest       the look's rest in degrees, added to 6 degrees under the horizon (restUpright on an upright screen):
                from the cockpit camera's place (cam), the horizon at about 40 % of the free picture and the speed
                on screen above the folded card, landscape and upright (Bogen "Mitfahren: Fahrersicht und nur Aussicht")
     cam        where the camera sits against the driver's eye, as a driving game's cockpit camera: back and down in
                metres (default cabs.mjs CAM, 0.35 back and 0.08 down; the eye itself stays the measured one)
     floor      the cab floor's z; ceil the ceiling's z; wall the side walls' y (inside); rear the back wall's x
     ws         the windscreen: bottom and top edge at the middle [x, z], the half width at the bottom and the top,
                bow (how far the middle stands forward of the corners, plan), the pillars' width and depth
     side       the side windows, the same each side: [x0, x1, z0, z1] (x0 the front)
     mullions   upright bars in the side windows [x, width]
     parts      what makes this cab: the desk, its panels and screens, controls, seat, wiper, mirrors, in order,
                each [kind, ...] (see build)
     tiles      the painted panels' faces for the atlas [id, width px, height px, painter, seed]
     c          its colours (sRGB) ---------- */
export const FAMILIES = {};

// Flexity Wien (type D, Bombardier/Alstom, from 2018): one cab, the driver in the middle behind a wrap-round desk. The
// windscreen one large raked pane, slightly bowed, across the whole front (glass 1.08 to 2.95 m over the rail outside,
// 1.9 m wide at the front: site/vehicles.mjs FLEX_NOSE); the wiper parks upright left of the middle. On the desk: a
// raised hood with two screens a little left of the middle (the vehicle's screen with the speed, the second one with
// the doors and the cameras), right of them the grey panel with the on-board computer's display (line, route, stops,
// time), the emergency stop mushroom, lamps and the switches (indicators, warning lights, sand, horn, high beam,
// pantograph, cab light), far right the parking-brake box with its yellow-red button; the speed controller a
// joystick left of the seat, a box of six coloured buttons on the right armrest. Light grey walls and ceiling with a
// moulded visor over the windscreen, dark anthracite desk, grey pillars, a dark cloth seat; the fuse board on the left
// back wall, a column of switches beside the seat. Eye about 2.05 m over the rail (the cab floor raised; seen against
// the desk's top and the people outside in the photos)
FAMILIES.flexity = {
  name: "Flexity Wien",
  eye: { back: 1.75, h: 2.05, right: 0 },
  rail: -2.05, floor: -1.58, ceil: 0.68, wall: 1.08, rear: -1.2, rest: -2, restUpright: -8,
  ws: { bot: [1.3, -0.8], top: [1.02, 0.6], halfBot: 0.88, halfTop: 0.95, bow: 0.16, postD: 0.07 },
  side: [[null, -0.3, -0.64, 0.56]],
  mullions: [[0.36, 0.045]],
  c: { wall: "#C3C6C9", ceil: "#D8DADB", post: "#8F949A", seal: "#141619", floor: "#4B4F54", desk: "#33373D", deskTop: "#2A2D32", panel: "#5F646B",
    rim: "#A8ACB1", bezel: "#17191C", seat: "#2B2F37", visor: "#BFC2C5", trim: "#3E4248" },
  tiles: [["ibis", 512, 256, "ibisPanel", 3], ["fuse", 256, 384, "fuseBoard", 5], ["knobs", 192, 384, "knobColumn", 7], ["plate", 128, 128, "chequer", 9], ["park", 96, 160, "parkBox", 11]],
  parts: [
    // the desk: its body round the driver's knees (plan outline, from the floor up to its top), the top a little
    // darker, the front under the windscreen
    ["desk", { outline: [[1.1, 1.0], [1.22, 0.55], [1.27, 0], [1.22, -0.55], [1.1, -1.0], [0.36, -1.0], [0.34, -0.62], [0.46, -0.3], [0.42, 0.3], [0.36, 0.62], [0.42, 1.0]], z0: -1.58, z1: -0.8 }],
    // the screens' hood: a raised box on the desk's front, left of the middle, its face tilted back toward the eye,
    // the two screens in it (u across to the right, v up the face, from its middle)
    ["hood", { y: 0.23, w: 0.74, x: 0.66, z0: -0.82, z1: -0.55, tilt: 22, depth: 0.14,
      screens: [["speed", -0.135, 0.0, 0.235, 0.175], ["doors", 0.195, 0.0, 0.235, 0.175]] }],
    // the on-board computer's panel, right of the screens: painted, its display live, the emergency stop, lamps and
    // the rotary switches standing out of it (u, v on its face from its middle)
    ["panel", { tile: "ibis", y: -0.5, z: -0.7, x: 0.56, w: 0.5, h: 0.25, tilt: 38, frame: 0.012, items: [
      ["screen", -0.12, 0.045, "ibis", 0.15, 0.09], ["mushroom", 0.085, 0.06, 0.026, "#C8202A", "#E8C21C"],
      ["lamp", 0.16, 0.06, 0.013, "#FF6A2A"], ["lamp", 0.215, 0.06, 0.013, "#FF6A2A"],
      ["knob", -0.2, -0.075, 0.013], ["knob", 0.07, -0.02, 0.014], ["knob", 0.07, -0.09, 0.014], ["knob", 0.2, -0.03, 0.014],
      ["lamp", -0.12, -0.085, 0.011, "#C42A2A"], ["lamp", -0.06, -0.085, 0.011, "#E0A92A"], ["lamp", 0.0, -0.085, 0.011, "#2A63C4"],
      ["knob", 0.15, -0.095, 0.011], ["knob", 0.21, -0.095, 0.011]] }],
    // the parking-brake box at the desk's right end
    ["panel", { tile: "park", y: -0.93, z: -0.66, x: 0.6, w: 0.09, h: 0.15, tilt: 30, frame: 0.008, depth: 0.05, items: [["mushroom", 0, 0.03, 0.018, "#D7262B", "#E8C21C"], ["lamp", 0, -0.04, 0.012, "#E8C21C"]] }],
    // the speed controller left of the seat, the button box on the right armrest
    ["stick", { y: 0.42, x: 0.22, z: -0.8, len: 0.14, r: 0.012, knob: 0.02 }],
    ["armrest", { y: 0.34, x0: -0.25, x1: 0.18, z: -0.78 }],
    ["armrest", { y: -0.29, x0: -0.25, x1: 0.18, z: -0.77, box: true }],
    // the wiper parked upright left of the middle, the camera monitor at the top right
    ["wiper", { y: 0.27, z0: -0.78, z1: 0.3, gap: 0.05 }],
    ["monitor", { y: -0.88, x: 0.78, z: 0.42, w: 0.2, h: 0.13, d: 0.07 }],
    // the moulded visor over the windscreen and the cab's dome light
    ["visor", { x0: 0.62, x1: 0.95, z0: 0.52, half: 1.0 }],
    ["dome", { x: -0.35, y: 0, r: 0.12 }],
    // the left back wall: the fuse board; beside the seat the column of switches; the door to the passengers behind
    ["wallPanel", { tile: "fuse", side: 1, x0: -1.15, x1: -0.35, z0: -0.55, z1: 0.5 }],
    ["wallPanel", { tile: "knobs", side: 1, x0: -0.3, x1: 0.0, z0: -1.05, z1: -0.45, depth: 0.06 }],
    ["door", { y: -0.35, w: 0.7, z1: 0.42 }],
    ["seat", { x: -0.2, y: 0, z: -1.05, c: "#2B2F37" }],
  ],
  // the passenger room (the photos of D 302's room): a low floor 0.215 m over the rail, light grey walls and ceiling,
  // large windows, red seats with grey shells in facing bays, two abreast on the left and one on the right (the
  // doors' side), yellow poles at the bays and the doors and yellow rails along the ceiling, light strips over the
  // windows, the passenger displays hanging from the ceiling (line, destination, next stop, time), the doors
  // (double, 1.3 m, right only, as the exterior model: per module from its back) sliding open at the stops. The eye on
  // the right-hand single seat in the second module, looking ahead along the aisle through the bending joints
  inside: {
    eye: { part: 1, back: 4.0, right: 0.745, h: 1.42 },
    floor: 0.215, height: 2.3, wall: 1.1, win: [0.78, 2.02], aisle: 0.38,
    modules: [
      { doors: [5.0], seatsL: [[0.4, 4.3]], seatsR: [[0.4, 4.1]], front: 5.7, screen: 4.6 },
      { doors: [1.4, 5.0], seatsL: [[0.3, 6.0]], seatsR: [[2.2, 4.3]], screen: 3.2 },
      { doors: [], seatsL: [[0.3, 4.4]], seatsR: [[0.3, 4.4]] },
      { doors: [1.4, 5.0], seatsL: [[0.3, 6.0]], seatsR: [[2.2, 4.3]], screen: 3.2 },
      { doors: [1.5], seatsL: [[0.4, 6.8]], seatsR: [[2.3, 6.8]], screen: 4.5 },
    ],
    // (the joints' gangway through the portals' openings, 1.44 m wide and 2.05 m high, the grey bellows round it)
    gangway: { half: 0.72, h: 2.05, wall: "#55595E", ceil: "#55595E" },
    sample: { lengths: [7.3, 6.3, 4.7, 6.3, 7.3], gap: 0.5 },
    c: { wall: "#D3D6D8", ceil: "#E6E8E8", floor: "#5A5E63", seat: "#B5121B", shell: "#8C9196", pole: "#F2C21A", door: "#C9CCCF", portal: "#9A9FA4", strap: "#C3202A" },
  },
};

// ULF (Wien types A and B, Siemens/SGP, from 1995; A 24.21 m, B 35.47 m, 2.40 m wide, 3.615 m high, the floor 220 mm
// over the rail and the entry 197 mm, 100 % low floor, the modules hung between portals that carry the wheels: as
// the German Wikipedia's article gives them). The cab closed and raised over the passengers' floor; the setpoint
// controller and the most used keys in the armrests. Only Wien's own ULF (a tram of another city that runs as a
// ULF B in the model keeps the view of before). No photo from the driver's seat with a free licence was found: the
// cab is laid out from the exterior model (windscreen 1.0 to 2.75 m over the rail, 1.8 m wide, the rounded nose) and
// from a photo through its back window (Wikimedia Commons, Wien IMG 7342): the desk light warm grey, the panel with
// its displays and keys left of the driver, a roller blind half down over the windscreen's top, a mirror at the top
// right, a seat with a ring for a headrest. Estimated, not fitted: the eye (1.95 m over the rail), the cab's floor and
// ceiling, the desk's outline. The passenger room after the photos in Commons' "Interiors of ULF in Vienna", its
// portal opening estimated by eye from one of them (Zu Vienna Tram Type ULF A innen), not solved
FAMILIES.ulf = {
  name: "ULF",
  local: true,
  eye: { back: 1.75, h: 1.95, right: 0 },
  rail: -1.95, floor: -1.2, ceil: 0.95, wall: 1.08, rear: -0.8, rest: -2, restUpright: -10,
  ws: { bot: [1.3, -0.95], top: [0.95, 0.8], halfBot: 0.86, halfTop: 0.8, bow: 0.24, postD: 0.08 },
  side: [[null, -0.35, -0.6, 0.62]],
  mullions: [],
  c: { wall: "#C9CBCA", ceil: "#D9DAD9", post: "#8F9396", seal: "#141619", floor: "#3F4348", desk: "#A9A69F", deskTop: "#97948D", panel: "#4B5057",
    rim: "#8E9094", bezel: "#17191C", seat: "#3A3E45", visor: "#C4C5C4", trim: "#5A5D61" },
  tiles: [["ibis", 512, 256, "ibisPanel", 3], ["knobs", 192, 384, "knobColumn", 7], ["plate", 128, 128, "chequer", 9], ["park", 96, 160, "parkBox", 11]],
  parts: [
    // the desk round the knees: wide, its front following the rounded nose under the windscreen
    ["desk", { outline: [[1.18, 0.95], [1.28, 0.5], [1.31, 0], [1.28, -0.5], [1.18, -0.95], [0.42, -0.98], [0.38, -0.55], [0.5, -0.25], [0.5, 0.25], [0.38, 0.55], [0.42, 0.98]], z0: -1.2, z1: -0.93 }],
    // the panel left of the driver: its two displays (the on-board computer's and the vehicle's) at the top, the keys,
    // lamps and switches under them
    ["panel", { tile: "ibis", y: 0.46, z: -0.79, x: 0.62, w: 0.44, h: 0.22, tilt: 40, frame: 0.012, items: [
      ["screen", -0.105, 0.04, "ibis", 0.15, 0.09], ["screen", 0.1, 0.04, "speed", 0.12, 0.09],
      ["lamp", -0.17, -0.075, 0.011, "#C42A2A"], ["lamp", -0.12, -0.075, 0.011, "#2A63C4"], ["lamp", -0.07, -0.075, 0.011, "#E0A92A"],
      ["knob", 0.0, -0.07, 0.013], ["knob", 0.06, -0.07, 0.013], ["mushroom", 0.15, -0.06, 0.022, "#C8202A", "#E8C21C"]] }],
    ["panel", { tile: "park", y: -0.9, z: -0.86, x: 0.62, w: 0.09, h: 0.15, tilt: 30, frame: 0.008, depth: 0.05, items: [["mushroom", 0, 0.03, 0.018, "#D7262B", "#E8C21C"], ["lamp", 0, -0.04, 0.012, "#E8C21C"]] }],
    // the setpoint controller in the left armrest, the keys in the right one
    ["stick", { y: 0.33, x: 0.16, z: -0.84, len: 0.1, r: 0.011, knob: 0.022 }],
    ["armrest", { y: 0.33, x0: -0.3, x1: 0.12, z: -0.9 }],
    ["armrest", { y: -0.3, x0: -0.3, x1: 0.12, z: -0.9, box: true }],
    ["blind", { down: 0.32 }],
    ["mirror", { y: -0.62, x: 0.78, z: 0.55, w: 0.2, h: 0.1 }],
    ["dome", { x: -0.3, y: 0, r: 0.1 }],
    ["wallPanel", { tile: "knobs", side: -1, x0: -0.55, x1: -0.2, z0: -1.05, z1: -0.5, depth: 0.06 }],
    ["door", { y: 0.3, w: 0.66, z1: 0.62 }],
    ["seat", { x: -0.22, y: 0, z: -0.74, c: "#3A3E45", ring: true }],
  ],
  // the passenger room: light grey walls and ceiling, a light band along the ceiling's middle, dark floor, red seats
  // in facing bays (two abreast on the left, one on the right beside the doors), yellow poles, rails and grab loops;
  // the portals between the modules as blocks the full width with the keyhole opening, a pole at each side; one door
  // a module on the right (the exterior model's places). The eye on a single seat on the right of the second module,
  // behind its door, looking ahead through the portals
  inside: {
    eye: { part: 1, fromBack: 0.36, right: 0.8, h: 1.42 },
    floor: 0.22, height: 2.3, wall: 1.1, win: [0.78, 2.05], aisle: 0.16, aisleR: 0.58,
    // (the end modules 3.33 m, their door 1.12 m from the portal's end of them, the cab wall where the nose begins;
    // the middle ones 4.97 m, as the exterior model's after Siemens' drawing; their ends meet under the portals' shells)
    modules: (k, n, L) => k === 0 ? { doors: [1.12], seatsL: [[0.2, L - 1.55]], front: L - 1.45, screen: 0.12 }
      : k === n - 1 ? { doors: [L - 1.12], seatsL: [[0.15, L - 0.15]], seatsR: [[0.15, L - 1.85]], screen: L - 0.12 }
      : { doors: [L / 2], seatsL: [[0.15, L - 0.15]], seatsR: [[0.15, L / 2 - 0.72], [L / 2 + 0.72, L - 0.15]], screen: L - 0.12 },
    gangway: { profile: [[0, 0.46], [0.5, 0.46], [0.62, 0.62], [0.85, 0.76], [1.75, 0.78], [1.92, 0.68], [2.02, 0.5]], poles: [0.55, 2.0, 0.74] },
    sample: { lengths: [3.33, 4.97, 4.97, 4.97, 4.97, 4.97, 3.33], gap: 0.66 },
    c: { wall: "#DADBD8", ceil: "#E4E5E3", floor: "#3E4247", seat: "#B3121E", shell: "#C3C5C3", pole: "#E8C51A", door: "#C7C9CA", portal: "#C4C6C4", strap: "#E8C51A" },
  },
};

// U-Bahn type V (Siemens, from 2002; six cars, 111 m, 2.85 m wide, the floor about 1 m over the rail). The cab fitted
// to three photos from behind the driver's seat (Wikimedia Commons, "Metroveturigista kajuto de la tipo V-v 2", "6" and
// "7", Tokfo, CC0; Canon EOS 500D at 18 mm): the three cameras and the desk solved together from 57 picked points (the
// panels' corners, the speedometer's square, 14 push buttons, the rails at 1.5 m between their middles, the dead man's
// pedal and the controller's knob seen twice), each focal length held near its photo's own (within 6 %), 5.4, 6.5 and
// 8.8 px rms on 1280. The scale rests on the pedal's width taken as 0.10 m: with it the floor comes out 1.03 m over the
// rail (the V's is about 1 m), without it the rails alone put the pedal 0.6 m under the floor. What that gives: the
// middle panel 0.545 x 0.242 m, its middle 1.87 m over the rail, leaning back 30 degrees, the speedometer's square
// 0.116 m; the right panel 0.364 x 0.253 m turned 23 degrees toward the driver; the controller's knob left of the seat;
// the cameras 2.15 to 2.36 m over the rail. Estimated: the driver's eye (2.30 m over the rail, seated, 0.5 m behind the
// middle panel), the left panel as the right one mirrored (its display and plate placed by the overlay on photo 6), the windscreen's top,
// the ceiling, the cab's back wall. The desk: three anthracite panels on a bordeaux body, the analogue speedometer in
// the middle, the illuminated push buttons in rows with their orange legend plates (bars here), the vehicle's display
// on the left, the train radio's display with the line table and the emergency stop on the right, two goosenecks, the
// controller low on the left, two pedals; bordeaux cabinets on the walls and the back wall, light grey above
FAMILIES.ubahnV = {
  name: "U-Bahn V",
  local: true,
  eye: { back: 1.35, h: 2.3, right: 0 },
  rail: -2.3, floor: -1.27, ceil: 0.85, wall: 1.28, rear: -1.45, rest: -2, restUpright: -8,
  ws: { bot: [0.92, -0.42], top: [0.5, 0.74], halfBot: 1.08, halfTop: 1.02, bow: 0.12, postD: 0.08 },
  side: [[null, -0.95, -0.3, 0.6]],
  mullions: [],
  c: { wall: "#C6C9CB", ceil: "#D3D5D6", post: "#34363A", seal: "#141619", floor: "#3C3F43", desk: "#6B1B27", deskTop: "#2B2D31", panel: "#2A2C30",
    rim: "#26282B", bezel: "#141518", seat: "#3A3D42", visor: "#BFC2C4", trim: "#2A2C30" },
  tiles: [["ubMid", 512, 224, "ubMid", 3], ["ubLeft", 384, 256, "ubLeft", 5], ["ubRight", 384, 272, "ubRight", 7], ["plate", 128, 128, "chequer", 9]],
  parts: [
    // the desk: its top (anthracite) from the panels' top edges to the windscreen, the bordeaux body under it
    ["desk", { outline: [[0.98, 1.26], [0.3, 1.26], [0.34, 0.72], [0.52, 0.37], [0.57, 0.34], [0.57, -0.21], [0.52, -0.23], [0.35, -0.61], [0.3, -1.26], [0.98, -1.26]], z0: -0.56, z1: -0.3, bevel: 0.02 }],
    ["desk", { outline: [[0.98, 1.26], [0.22, 1.26], [0.22, 0.7], [0.5, 0.4], [0.55, 0.28], [0.55, -0.28], [0.5, -0.4], [0.22, -0.7], [0.22, -1.26], [0.98, -1.26]], z0: -1.27, z1: -0.56, top: "desk", bevel: 0.01 }],
    // the middle panel: painted, the speedometer live, the push buttons that stand out (positions from photo 7)
    ["panel", { tile: "ubMid", x: 0.5, y: 0.066, z: -0.426, w: 0.545, h: 0.242, tilt: 29.6, frame: 0.022, depth: 0.16, rim: "deskTop", side: "deskTop", items: [
      ["screen", -0.005, 0.005, "dial", 0.096, 0.096],
      ["button", -0.18, 0.073, 0.01, "#C9CCCF"], ["button", -0.14, 0.074, 0.01, "#B3262B"], ["button", -0.1, 0.074, 0.01, "#B3262B"], ["button", -0.05, 0.084, 0.01, "#3FD8F0"],
      ["button", -0.008, 0.084, 0.01, "#3FD8F0"], ["button", 0.034, 0.085, 0.01, "#2C64C8"], ["button", 0.085, 0.077, 0.01, "#C9CCCF"], ["button", 0.127, 0.077, 0.01, "#D6B21E"],
      ["knob", 0.17, 0.079, 0.011], ["button", 0.217, 0.079, 0.01, "#D6B21E"],
      ["button", -0.202, 0.011, 0.01, "#2E9A48"], ["button", -0.101, 0.02, 0.01, "#FF8A2A"], ["button", 0.195, 0.016, 0.01, "#2E9A48"],
      ["button", -0.204, -0.039, 0.01, "#FF8A2A"], ["button", -0.167, -0.063, 0.01, "#3FD8F0"], ["button", -0.205, -0.088, 0.01, "#2C64C8"],
      ["knob", -0.102, -0.035, 0.011], ["button", -0.102, -0.089, 0.01, "#C9CCCF"], ["button", -0.051, -0.089, 0.01, "#D6B21E"], ["button", -0.007, -0.089, 0.01, "#B3262B"],
      ["button", 0.036, -0.089, 0.01, "#D6B21E"], ["button", 0.088, -0.089, 0.01, "#2C64C8"], ["knob", 0.086, 0.022, 0.011], ["knob", 0.087, -0.034, 0.011],
      ["button", 0.158, -0.063, 0.01, "#2C64C8"], ["button", 0.197, -0.037, 0.01, "#B3262B"], ["button", 0.198, -0.088, 0.01, "#2C64C8"]] }],
    // the right panel (photo 2): the train radio's display under its line table, the emergency stop, rotary switches
    ["panel", { tile: "ubRight", x: 0.429, y: -0.396, z: -0.426, w: 0.364, h: 0.253, tilt: 12, turn: -23.1, frame: 0.022, depth: 0.16, rim: "deskTop", side: "deskTop", items: [
      ["screen", 0.0, 0.027, "ubAtc", 0.13, 0.068], ["mushroom", -0.12, 0.076, 0.02, "#C8202A", "#1A1B1D"],
      ["knob", -0.146, 0.0, 0.012], ["knob", -0.16, -0.068, 0.012], ["knob", -0.029, -0.088, 0.012], ["knob", 0.138, 0.051, 0.013], ["knob", 0.127, -0.013, 0.013], ["knob", 0.116, -0.076, 0.013]] }],
    // the left panel: the vehicle's display among its keys, the instruction plate under it, the dimmer
    ["panel", { tile: "ubLeft", x: 0.429, y: 0.528, z: -0.426, w: 0.37, h: 0.25, tilt: 20, turn: 23, frame: 0.022, depth: 0.16, rim: "deskTop", side: "deskTop", items: [
      ["screen", -0.02, 0.045, "ubDiag", 0.17, 0.11], ["knob", 0.15, -0.045, 0.012]] }],
    // the controller low on the left on its box, two pedals, the goosenecks, the wiper parked on the right
    ["armrest", { y: 0.4, x0: 0.2, x1: 0.5, z: -0.79 }],
    ["stick", { y: 0.39, x: 0.37, z: -0.74, len: 0.13, r: 0.012, knob: 0.026 }],
    ["pedal", { x: 0.92, y: -0.14, w: 0.1 }], ["pedal", { x: 0.92, y: 0.24, w: 0.1 }],
    ["rod", { path: [[0.6, 0.45, -0.3], [0.62, 0.38, -0.27], [0.61, 0.25, -0.265]], r: 0.007, tip: 0.04 }],
    ["rod", { path: [[0.62, -0.1, -0.3], [0.61, -0.18, -0.27], [0.57, -0.27, -0.265]], r: 0.007, tip: 0.04 }],
    ["rod", { path: [[0.88, -0.3, -0.36], [0.6, -0.98, 0.08]], r: 0.006, c: "#101214" }],
    // the bordeaux cabinets along the lower walls and up the back wall
    ["lining", { sides: [1, -1], x0: -1.45, x1: 0.2, z0: -1.27, z1: -0.33, back: true, backTop: 0.5 }],
    ["dome", { x: -0.6, y: 0, r: 0.1 }],
    ["seat", { x: -0.18, y: 0, z: -0.79, c: "#3A3D42" }],
  ],
  // the passenger room (photos "U-Bahn Wien Typ V, Innenraum Wagen 3888-3889", RealKaiserschmarren, CC BY-SA 4.0, and
  // "Innenraum U-Bahn Wien Typ V", My Friend, CC BY-SA 3.0): light grey walls, a grey ceiling with light strips over
  // the windows, red seats in facing bays two abreast both sides of the aisle, yellow poles and rails with yellow
  // hand loops, three double doors (1.4 m) a car each side, walk-through gangways between the cars. The doors after
  // the exterior model (site/vehicles.mjs ubCar). The eye on an aisle seat on the right in the second car, looking
  // ahead through the gangway into the first
  inside: {
    eye: { part: 1, fromBack: 4.45, right: 0.6, h: 2.22 },
    floor: 1.02, height: 2.2, wall: 1.3, win: [0.78, 1.88], aisle: 0.36, aisleR: 0.36, doorsBoth: true, doorW: 1.4,
    modules: (k, n, L) => k === 0 ? { doors: [3.7, 9.35, 14.82], seatsL: [[0.25, 2.95], [4.45, 8.6], [10.1, 14.07]], seatsR: [[0.25, 2.95], [4.45, 8.6], [10.1, 14.07]], front: 16.35, screen: 11.0 }
      : k === n - 1 ? { doors: [L - 3.7, L - 9.35, L - 14.82], seatsL: [[L - 14.07, L - 10.1], [L - 8.6, L - 4.45], [L - 2.95, L - 0.25]], seatsR: [[L - 14.07, L - 10.1], [L - 8.6, L - 4.45], [L - 2.95, L - 0.25]], back: L - 16.35, screen: L - 11.0 }
      : { doors: [3.4, L / 2, L - 3.4], seatsL: [[0.25, 2.65], [4.15, L / 2 - 0.75], [L / 2 + 0.75, L - 4.15], [L - 2.65, L - 0.25]], seatsR: [[0.25, 2.65], [4.15, L / 2 - 0.75], [L / 2 + 0.75, L - 4.15], [L - 2.65, L - 0.25]], screen: L / 2 + 1.4 },
    gangway: { half: 0.6, h: 1.95, wall: "#8E9398", ceil: "#8E9398" },
    sample: { lengths: [18.7, 17.85, 17.85, 17.85, 17.85, 18.7], gap: 0.5 },
    c: { wall: "#D5D8DA", ceil: "#C9CCCE", floor: "#4A4D52", seat: "#C8321E", shell: "#9AA0A6", pole: "#F2C21A", door: "#BFC3C6", portal: "#B5B9BD", strap: "#F2C21A" },
  },
};

// U-Bahn type X (Siemens, from 2023 on the U3 and U2, later driverless on the U5): six cars as the V, a cab at each end
// behind the black mask. No photo of its cab with a free licence was found on Wikimedia Commons (its category holds
// the outside and the passenger room only): the cab is estimated, not fitted. From the exterior model (the mask's
// windscreen, wider and taller than the V's) and the V's solved desk height and eye; one wrap-round anthracite desk
// with a hood of two screens (the vehicle's speed, the train radio's line and stops), the display of the doors to the
// right, the controller on the left armrest, light grey walls. The passenger room after "Wiener Linien X 3711
// Innenraum" (Tobias b köhler, CC BY-SA 4.0) and "X-Wagen Sitze" (Linie29, CC BY-SA 4.0): red seats, light grey walls,
// red door frames, yellow poles, wide open gangways between the cars
FAMILIES.ubahnX = {
  name: "U-Bahn X",
  local: true,
  eye: { back: 1.45, h: 2.3, right: 0 },
  rail: -2.3, floor: -1.28, ceil: 0.85, wall: 1.28, rear: -1.45, rest: -2, restUpright: -8,
  ws: { bot: [0.98, -0.45], top: [0.45, 0.8], halfBot: 1.12, halfTop: 1.06, bow: 0.16, postD: 0.08 },
  side: [[null, -0.95, -0.3, 0.62]],
  mullions: [],
  c: { wall: "#CDD0D2", ceil: "#DADCDD", post: "#1C1D20", seal: "#111214", floor: "#3A3C40", desk: "#45484D", deskTop: "#2A2C30", panel: "#33363B",
    rim: "#26282B", bezel: "#121315", seat: "#2F3236", visor: "#C4C6C8", trim: "#2A2C30" },
  tiles: [["xPanel", 384, 192, "xPanel", 3], ["knobs", 192, 384, "knobColumn", 7], ["plate", 128, 128, "chequer", 9]],
  parts: [
    ["desk", { outline: [[1.0, 1.26], [0.36, 1.26], [0.36, 0.7], [0.46, 0.36], [0.48, 0], [0.46, -0.36], [0.36, -0.7], [0.36, -1.26], [1.0, -1.26]], z0: -1.28, z1: -0.42 }],
    ["hood", { y: 0.0, w: 0.82, x: 0.6, z0: -0.44, z1: -0.24, tilt: 24, depth: 0.14,
      screens: [["speed", -0.2, 0.0, 0.3, 0.17], ["ubAtc", 0.2, 0.0, 0.3, 0.17]] }],
    ["panel", { tile: "xPanel", x: 0.5, y: -0.66, z: -0.44, w: 0.36, h: 0.18, tilt: 40, turn: -20, frame: 0.014, depth: 0.05, items: [
      ["screen", -0.06, 0.02, "ubDiag", 0.16, 0.1], ["mushroom", 0.12, 0.03, 0.022, "#C8202A", "#E8C21C"], ["knob", 0.12, -0.05, 0.012]] }],
    ["armrest", { y: 0.33, x0: -0.3, x1: 0.16, z: -0.78 }],
    ["stick", { y: 0.33, x: 0.12, z: -0.74, len: 0.12, r: 0.012, knob: 0.024 }],
    ["armrest", { y: -0.3, x0: -0.3, x1: 0.16, z: -0.78, box: true }],
    ["pedal", { x: 0.75, y: -0.12, w: 0.1 }],
    ["rod", { path: [[0.96, -0.08, -0.36], [0.7, -0.95, 0.24]], r: 0.006, c: "#101214" }],
    ["wallPanel", { tile: "knobs", side: -1, x0: -0.75, x1: -0.35, z0: -1.0, z1: -0.4, depth: 0.06 }],
    ["dome", { x: -0.6, y: 0, r: 0.1 }],
    ["seat", { x: -0.2, y: 0, z: -0.8, c: "#2F3236" }],
  ],
  inside: {
    eye: { part: 1, fromBack: 4.45, right: 0.6, h: 2.22 },
    floor: 1.02, height: 2.22, wall: 1.32, win: [0.8, 1.9], aisle: 0.36, aisleR: 0.36, doorsBoth: true, doorW: 1.4,
    modules: FAMILIES.ubahnV.inside.modules,
    gangway: { half: 0.78, h: 2.0, wall: "#5B5F64", ceil: "#5B5F64" },
    sample: { lengths: [18.7, 17.85, 17.85, 17.85, 17.85, 18.7], gap: 0.5 },
    c: { wall: "#D9DBDC", ceil: "#E2E3E4", floor: "#3E4145", seat: "#D3202A", shell: "#C9CCCE", pole: "#F2C21A", door: "#C8102E", portal: "#CDD0D2", strap: "#F2C21A" },
  },
};

// Mercedes-Benz Citaro C2 (Wien's buses: the articulated Citaro G, NG 265, 230 of them, and the CapaCity drawn as one;
// the 12 m Citaro and the eCitaro have the same driver's place). The driver sits on the left, 0.75 m left of the
// bus's middle (mid), on a platform over the low floor, behind the VDV dash: the wheel tilted flat, the cluster's two
// dials seen through its upper half, the switch panel turned toward the driver on the right, the round air vents at
// both ends, the left console with its keys along the wall; the glass partition behind the seat; the front double door
// on the right. No photo from a Wiener Linien bus's driver's seat with a free licence was found: the dash is fitted to
// three Citaro C2 photos of other operators on Wikimedia Commons (Kev22, CC BY-SA 4.0: "Mercedes-Benz Citaro C2 demo
// (poste de conduite) - STAR", Canon EOS 1100D at 18 mm; "... n°406 - TUB - Poste de conduite"; "... n°410 - TUB - Poste
// de conduite"): the three cameras and the dash unit solved together from 10 points picked 28 times, the wheel's rim
// seen in each as a circle and the posts as uprights: 2.8 px rms on 1280 for the points, 4.6 and 9.6 px for the rims.
// Forward assumed the way the wheel faces (the side window's long lines disagree by 27 degrees, cause not found: the
// overlay checks the dash unit, the side wall's place (mid) is the least sure figure, -0.6 to -0.75). The scale rests
// on the wheel's outer diameter taken as 0.45 m (a bus or truck wheel's usual size; not found for the Citaro in a
// written source); the round door buttons' rings then come out 27 mm across, about a 22 mm panel button's. What it gives (from
// the wheel's middle): the wheel 29 degrees from level, the dials 0.30 m ahead and 0.12 m under it and 0.27 m apart,
// the switch panel's round buttons 0.32 to 0.43 m right, the panel tilted back 40 degrees and turned 31 toward the
// driver, the right vent 0.50 m right and 0.07 m ahead, the left one 0.27 m left and 0.23 m ahead, the side window's
// post 0.43 m left. Estimated: the eye (0.55 m behind and 0.52 m over the wheel's middle, 1.90 m over the road, 1.80 m
// behind the front), the platform (0.58 m over the road, the low floor 0.34), the windscreen and ceiling from the
// exterior model, the partition, the console, the mirrors' heads from the exterior model's
FAMILIES.citaro = {
  name: "Citaro C2",
  local: true,
  eye: { back: 1.8, h: 1.9, right: -0.75 },
  mid: -0.75,
  rail: -1.9, floor: -1.56, ceil: 0.74, wall: 1.2, rear: -2.6, rest: -2, restUpright: -8,
  // (the cockpit camera nearer and lower than in the trams: the dials seen large through the wheel's upper half, as a
  // driver sees them, not small behind its rim)
  cam: { back: 0.2, down: 0.14 },
  ws: { bot: [1.5, -0.9], top: [1.4, 0.62], halfBot: 1.12, halfTop: 1.1, bow: 0.24, postD: 0.08 },
  // (left: the driver's window back past the partition; right: the front door's glass leaves, then a window)
  side: [[null, -2.5, -0.78, 0.55, 1], [null, 0.02, -1.5, 0.62, -1], [-0.1, -2.5, -0.78, 0.55, -1]],
  mullions: [[0.87, 0.07, 1], [-0.62, 0.07, 1], [0.645, 0.05, -1]],
  c: { wall: "#C9CCCF", ceil: "#D6D8D9", post: "#1B1D20", seal: "#141619", floor: "#4C5159", desk: "#3A3D42", deskTop: "#2D3034", panel: "#5A5E64",
    rim: "#8E9297", bezel: "#17191C", seat: "#2F3237", visor: "#C4C6C8", trim: "#505459" },
  tiles: [["cRight", 384, 340, "citaroRight", 3], ["cLeft", 384, 96, "citaroKeys", 5], ["ibis", 512, 256, "ibisPanel", 7], ["plate", 128, 128, "chequer", 9]],
  parts: [
    // the platform the driver's place stands on, over the low floor
    ["box", { x: [-0.9, 1.45], y: [0.45, -0.62], z: [-1.56, -1.32], c: "floor" }],
    // the dash: its upper block from the cluster's hood and the panels to the windscreen, the lower one round the
    // footwell
    ["desk", { outline: [[1.45, 0.45], [0.62, 0.45], [0.6, 0.2], [0.7, 0.17], [0.95, 0.17], [0.95, -0.31], [0.66, -0.31], [0.47, -0.52], [0.5, -0.66], [1.45, -0.66]], z0: -0.8, z1: -0.47, bevel: 0.03 }],
    ["desk", { outline: [[1.45, 0.45], [0.55, 0.45], [0.62, 0.24], [1.22, 0.24], [1.22, -0.28], [0.62, -0.3], [0.5, -0.52], [0.52, -0.66], [1.45, -0.66]], z0: -1.32, z1: -0.8, top: "desk", bevel: 0.01 }],
    // the cluster under its hood: the speedometer on the left, the second dial on the right, the small display between
    ["box", { x: [0.72, 0.97], y: [0.17, -0.31], z: [-0.52, -0.47], c: "deskTop" }],
    ["hood", { y: -0.077, w: 0.48, x: 0.86, z0: -0.75, z1: -0.52, tilt: 37, depth: 0.1,
      screens: [["busSpeed", -0.134, 0.0, 0.105, 0.105], ["busRev", 0.132, 0.0, 0.105, 0.105], ["busMid", 0, -0.004, 0.085, 0.062]] }],
    // the switch panel (positions on it from photo 5 through the solved camera): the rocker switches' strip, the
    // drive's keys, the hazard key, the four round door buttons, the vent
    ["panel", { tile: "cRight", x: 0.607, y: -0.401, z: -0.586, w: 0.36, h: 0.32, tilt: 39.7, turn: -30.6, frame: 0.014, depth: 0.12, rim: "trim", side: "desk", items: [
      ["push", -0.07, -0.071, 0.014, "#5E6268"], ["button", -0.028, -0.068, 0.013, "#D42A2A"], ["button", 0.016, -0.064, 0.013, "#D42A2A"], ["push", 0.061, -0.062, 0.014, "#5E6268"],
      ["key", -0.005, -0.021, 0.036, 0.02, "#D93A2E", true], ["key", -0.096, -0.025, 0.018, 0.03, "#1E2024"], ["key", -0.07, -0.028, 0.018, 0.03, "#1E2024"], ["key", 0.014, -0.02, 0.018, 0.03, "#1E2024"], ["key", 0.051, -0.019, 0.018, 0.03, "#1E2024"],
      ["key", -0.06, 0.02, 0.026, 0.022, "#1E2024"], ["key", -0.03, 0.022, 0.026, 0.022, "#1E2024"], ["key", 0.0, 0.024, 0.026, 0.022, "#1E2024"],
      ["vent", 0.079, 0.096, 0.055]] }],
    // the left vent on the dash's left end, the wheel and its column
    ["vent", { at: [0.777, 0.268, -0.51], r: 0.05 }],
    ["wheel", { c: [0.55, 0, -0.52], n: [-0.479, 0, 0.878], r: 0.225, t: 0.017 }],
    // the left console along the wall with its keys, the trim under the window, the window's sliding pane's bar
    // (the keypad where camera 5's rays meet the console's middle, 0.36 m left: from 0.25 to 0.64 m ahead, 0.73 m
    // under the eye)
    ["box", { x: [0.1, 0.7], y: [0.45, 0.28], z: [-1.32, -0.77], c: "desk" }],
    ["panel", { tile: "cLeft", x: 0.43, y: 0.36, z: -0.755, w: 0.44, h: 0.13, tilt: 78, turn: 90, frame: 0.008, depth: 0.02, rim: "trim", side: "desk" }],
    ["lining", { sides: [1], x0: -0.62, x1: 1.2, z0: -1.32, z1: -0.8, c: "trim" }],
    ["rail", { side: 1, x0: -0.62, x1: 0.87, z: -0.47, h: 0.05 }],
    ["pedal", { x: 1.08, y: -0.13, w: 0.12, z: -1.32 }], ["pedal", { x: 1.08, y: 0.1, w: 0.1, z: -1.32 }],
    ["seat", { x: -0.22, y: 0, z: -0.86, c: "#2F3237" }],
    // the partition behind the seat: a light lower panel, glass above in a black frame
    ["box", { x: [-0.66, -0.62], y: [0.45, -0.5], z: [-1.32, -0.5], c: "wall" }],
    ["box", { x: [-0.65, -0.63], y: [0.45, -0.5], z: [-0.5, 0.3], glass: true }],
    ["box", { x: [-0.67, -0.61], y: [0.45, -0.5], z: [0.3, 0.34], c: "post" }], ["box", { x: [-0.67, -0.61], y: [-0.47, -0.53], z: [-1.32, 0.34], c: "post" }],
    // the on-board computer's terminal over the dash's right end, its display live
    ["panel", { tile: "ibis", x: 0.6, y: -0.84, z: -0.44, w: 0.22, h: 0.15, tilt: 68, turn: -60, frame: 0.012, depth: 0.07, rim: "bezel", side: "bezel", items: [["screen", 0, 0.01, "ibis", 0.165, 0.1]] }],
    // the destination display's box over the windscreen, the dome light, the ticket validator by the front door
    ["visor", { x0: 1.0, x1: 1.42, z0: 0.6, half: 1.18 }],
    ["dome", { x: -0.2, y: 0, r: 0.1 }],
    ["validator", { x: -0.15, y: -1.45, z: -0.42 }],
    // the outside mirrors on their arms from the roof's front corners (the exterior model's: heads 2.10 to 2.55 m
    // over the road, 0.33 m ahead of the front)
    ["extMirror", { x: 2.13, y: 0.62, z0: 0.2, z1: 0.65, root: [1.72, 0.47, 1.0] }],
    ["extMirror", { x: 2.13, y: -2.11, z0: 0.2, z1: 0.65, root: [1.72, -1.97, 1.0] }],
  ],
  // the passenger room (Wiener Linien's NG 265, the photos in Commons' "Interiors of Wiener Linien Mercedes-Benz Citaro
  // C2 G" by Linie29, CC BY-SA 3.0 and CC BY 4.0: Innenansicht NG265, Sitzgruppe NG265, Innenanzeige NG265,
  // Haltewunschtaste NG265): light grey walls with a red band under the ceiling, red seat shells with grey patterned
  // cushions facing forward, yellow poles with red hand loops, the stop buttons (dark red) on the poles, the blue
  // validators by the doors, the display under the ceiling (light, the line and destination, the next three stops,
  // the red field that lights when a stop is asked for); the low floor 0.34 m over the road; doors on the right (the
  // exterior model's places); the joint's turntable and black bellows. Laid out by eye from those photos, not solved.
  // The eye on a left-hand seat of the rear section looking ahead through the joint (a 12 m bus: at its back)
  inside: {
    eye: { part: 1, fromBack: 2.3, right: -0.56, h: 1.56 },
    floor: 0.34, height: 2.3, wall: 1.2, win: [0.72, 2.12], aisle: 0.36, aisleR: 0.36, doorW: 1.25, facing: "forward", pitch: 0.8,
    page: "busPax", stopButtons: true,
    modules: (k, n, L) => n === 1 ? { doors: [L - 1.15, L - 6.0, L - 10.85], seatsL: [[0.4, 4.6], [6.9, 9.6]], seatsR: [[2.0, 5.3], [6.7, 10.0]], front: L - 0.35, cab: true, screen: L - 2.6, validators: true }
      : k === 0 ? { doors: [L - 1.15, L - 6.0], seatsL: [[0.4, 3.6], [6.1, 8.6]], seatsR: [[0.5, 4.0], [5.4, 8.8]], front: L - 0.35, cab: true, screen: L - 2.6, validators: true }
      : { doors: [L - 1.2, L - 5.85], seatsL: [[0.3, 4.9]], seatsR: [[1.7, 4.9]], screen: L - 0.6, validators: true },
    // (the joint: a turntable on the floor and the black bellows, half of it with each section, so that a sharp bend
    // leaves no gap)
    gangway: { half: 1.12, h: 2.25, wall: "#26282B", ceil: "#2E3034", halves: true, turntable: "#6C7075" },
    sample: { lengths: [10.6, 6.72], gap: 0.8 },
    c: { wall: "#D3D6D8", upper: "#B3202A", ceil: "#E3E5E6", floor: "#4F555D", seat: "#625E68", shell: "#C1262E", pole: "#F2C21A", door: "#C9CCCF", portal: "#C9CCCF", strap: "#C3202A" },
  },
};

// Cityjet (Siemens Desiro ML, ÖBB 4744, 4746 and the four-car 4748): the driver in the middle behind a blue wrap-round
// desk under a short, steeply raked windscreen between broad light pillars, the destination display's box over it.
// Fitted to "Lokführer im Führerstand" (Raaberbahn AG, CC BY-SA 4.0, Wikimedia Commons: GySEV 4744 303, a Desiro ML
// of the same series, Canon EOS R5 at 24 mm) and its close-up "Detailaufnahme aus einem Führerstand des
// Ventus-Zuges" (the same): no photo from an ÖBB Cityjet's cab with a free licence was found. The camera's turn from
// the symmetric pairs (the glass's top corners, the display box's corners) and the own track's vanishing point (both
// on the cab's middle line, x 591 and 592 on 1280): 2.6 degrees right, 16.0 down, no roll; its height from the own
// track's spread (gauge: the heads' middles 1.507 m apart), unsure because the track runs into a switch (2.3 to 3.3 m
// from the pairs tried, 2.6 taken; about 5 px rms). The scale rests on the ETCS DMI's screen taken as a 10.4 inch 4:3 panel
// (0.211 x 0.158 m, ERA's usual size; the dark blue face seen whole on its left side): a rectangle of that size through
// its left corners and along its edges (six readings for five unknowns) puts it 1.48 m ahead of the camera, tilted
// back 15 degrees; checked by the
// driver's head (its back 165 px wide, 0.155 m taken: 0.80 m ahead of the camera, so the DMI 0.68 m ahead of the
// back of his head). The overlay cannot test the size (it looks the same at any scale about the camera). What that gives (from the driver's eye, 2.40 m over the rail: his ears 0.2 m under the camera): the DMI's
// middle 0.56 m ahead, 0.17 m left and 0.31 m under the eye; the desk's lip 0.17 m under the eye, 0.6 m ahead; the
// windscreen's black edges meet the lip 0.62 m either side of the middle; the second screen 0.25 m right of the
// middle; on the left, turned toward the driver, the key matrix, the round buttons and the radio, the second display
// lower down; on the right the large screen and the rotary switch's panel, the emergency stop on the lower desk; the
// side panels' turn (32 degrees) estimated, the items placed by the photo's rays meeting them. Not fitted: the
// windscreen's top (only its rays are seen; its rake taken from the exterior model's nose, 0.47 m back per metre up,
// which puts it 0.29 m over the eye), the walls (the body's 2.82 m less the nose's taper and the lining, 1.1 m from
// the middle), the side windows (seen in exterior photos behind the nose), the floor (1.2 m under the eye), the
// ceiling, the seat
FAMILIES.cityjet = {
  name: "Cityjet (Desiro ML)",
  vmax: 160,
  eye: { back: 1.3, h: 2.4, right: 0 },
  rail: -2.4, floor: -1.2, ceil: 0.64, wall: 1.1, rear: -1.35, rest: -2, restUpright: -8, cam: { back: 0.2, down: 0.08 },
  ws: { bot: [0.74, -0.17], top: [0.52, 0.29], halfBot: 0.63, halfTop: 0.64, bow: 0.06, postD: 0.08, postBack: 0.02 },
  side: [[-0.15, -1.05, -0.42, 0.4]],
  mullions: [],
  c: { wall: "#D8DAD9", ceil: "#E4E5E4", post: "#CDD0CF", seal: "#141619", floor: "#3A3D42", desk: "#2C82C9", deskTop: "#2C82C9", panel: "#2C82C9",
    rim: "#C3C7CA", bezel: "#18191C", seat: "#26335E", visor: "#D3D5D4", trim: "#C3C7CA", unit: "#1D1F23" },
  tiles: [["cjMid", 512, 160, "cjMid", 3], ["cjLeft", 384, 224, "cjLeft", 5], ["cjRight", 384, 224, "cjRight", 7], ["cjLow", 256, 128, "cjLow", 11], ["plate", 128, 128, "chequer", 9]],
  parts: [
    // the desk: its upper block from the panels' faces to the glass (the lip's height), wrapping back at the sides;
    // under it the lower desk with the levers on the left and the emergency stop on the right, the footwell between
    ["desk", { outline: [[0.95, 1.1], [0.95, -1.1], [0.05, -1.1], [0.18, -0.88], [0.44, -0.7], [0.6, -0.5], [0.63, 0], [0.6, 0.5], [0.44, 0.7], [0.18, 0.88], [0.05, 1.1]], z0: -0.47, z1: -0.17, top: "trim", bevel: 0.02 }],
    ["desk", { outline: [[0.95, 1.1], [-0.1, 1.1], [-0.05, 0.82], [0.12, 0.55], [0.3, 0.36], [0.5, 0.3], [0.5, -0.3], [0.3, -0.36], [0.12, -0.55], [-0.05, -0.82], [-0.1, -1.1], [0.95, -1.1]], z0: -1.2, z1: -0.53, bevel: 0.02 }],
    // (the lip: a light grey rounded bar along the upper block's front edge)
    ["rod", { path: [[0.2, 0.86, -0.2], [0.3, 0.8, -0.18], [0.44, 0.7, -0.165], [0.6, 0.5, -0.16], [0.63, 0, -0.16], [0.6, -0.5, -0.16], [0.44, -0.7, -0.165], [0.3, -0.8, -0.18], [0.2, -0.86, -0.2]], r: 0.028, c: "#C3C7CA" }],
    // the middle panel (the DMI's plane: tilted back 15 degrees): the ETCS DMI on the left of the middle in its
    // housing with the keys over and under the screen, the column of round buttons left of it, the vehicle's display
    // right of the middle, the red button and the brake gauge further right
    ["panel", { tile: "cjMid", x: 0.58, y: 0.0, z: -0.32, w: 1.0, h: 0.29, tilt: 14.6, frame: 0.0, depth: 0.04, rim: "desk", side: "desk", items: [
      ["screen", -0.174, 0.0, "etcs", 0.211, 0.158], ["screen", 0.245, 0.045, "cjTrain", 0.19, 0.12],
      ["push", -0.355, 0.085, 0.011, "#D9DCDF"], ["push", -0.355, 0.045, 0.011, "#D9DCDF"], ["push", -0.355, 0.005, 0.011, "#D9DCDF"], ["push", -0.355, -0.04, 0.011, "#D9DCDF"],
      ["mushroom", 0.367, 0.09, 0.014, "#D7262B", "#3A3C40"], ["screen", 0.46, 0.075, "cjGauge", 0.06, 0.06]] }],
    // the left panel turned toward the driver: the radio's unit, the round buttons, the key matrix (its coloured keys
    // painted); the second display under it on the slope to the lower desk
    ["panel", { tile: "cjLeft", x: 0.39, y: 0.64, z: -0.29, w: 0.56, h: 0.26, tilt: 30, turn: 32, frame: 0.0, depth: 0.04, rim: "desk", side: "desk", items: [
      ["screen", -0.16, -0.01, "gsmr", 0.085, 0.045], ["push", 0.0, 0.07, 0.013, "#E9EBEC"], ["push", 0.035, 0.07, 0.013, "#C8202A"], ["push", 0.0, 0.03, 0.013, "#E9EBEC"], ["push", 0.035, 0.03, 0.013, "#C8202A"]] }],
    ["panel", { tile: "cjLow", x: 0.31, y: 0.7, z: -0.415, w: 0.34, h: 0.2, tilt: 50, turn: 32, frame: 0.0, depth: 0.03, rim: "desk", side: "desk", items: [["screen", -0.01, 0.015, "cjInfo", 0.23, 0.12]] }],
    // the right panel: the large screen (the cameras' picture) and the rotary switch's dark panel with its knob
    ["panel", { tile: "cjRight", x: 0.29, y: -0.66, z: -0.33, w: 0.46, h: 0.28, tilt: 22, turn: -32, frame: 0.0, depth: 0.04, rim: "desk", side: "desk", items: [
      ["screen", -0.06, 0.0, "mirror", 0.2, 0.16], ["knob", 0.13, -0.01, 0.016], ["push", 0.11, -0.085, 0.011, "#E8C21C"], ["push", 0.15, -0.085, 0.011, "#E9EBEC"]] }],
    // the lower desk: the levers on the left (the driver's hand on the main one in the photo), the emergency stop on
    // the right in its yellow ring
    ["stick", { y: 0.5, x: 0.27, z: -0.53, len: 0.12, r: 0.012, knob: 0.022 }],
    ["stick", { y: 0.62, x: 0.17, z: -0.53, len: 0.1, r: 0.01, knob: 0.018 }],
    ["stick", { y: 0.4, x: 0.37, z: -0.53, len: 0.08, r: 0.009, knob: 0.016 }],
    ["panel", { tile: "cjLow", x: 0.22, y: -0.68, z: -0.528, w: 0.07, h: 0.07, tilt: 85, frame: 0.004, depth: 0.01, items: [["mushroom", 0, 0, 0.02, "#D7262B", "#E8C21C"]] }],
    // the wiper parked on the left of the glass, the destination display's dark box over the windscreen
    ["wiper", { y: 0.33, z0: -0.15, z1: 0.26, gap: 0.04 }],
    ["box", { x: [0.36, 0.5], y: [0.65, -0.65], z: [0.32, 0.385], c: "#55585C" }],
    ["dome", { x: -0.45, y: 0, r: 0.1 }],
    ["door", { y: 0, w: 0.72, z1: 0.6 }],
    ["seat", { x: 0.06, y: -0.08, z: -0.9, c: "#26335E" }],
  ],
  // the passenger room (the photos in Commons' "Train interiors of ÖBB 4746": "ÖBB 4746 S-bahn interior 2026",
  // "Innenansicht ÖBB cityjet", "Cityjet ÖBB Wien 2318", "2322", "2325" and others): light grey walls, a darker middle
  // band in the ceiling between the light strips, red seats with dark lower shells two abreast each side in facing
  // bays, red poles at the doors, the blue screens with the line, destination and next stops under the ceiling; the
  // doors (1.5 m, both sides) where the exterior model has them (the 4746's: 8.1 and 17.3 m from the nose in an end
  // car, 7.3 m from a middle car's ends; the 4744's single door of an end car not told apart); the floor taken level
  // at 0.6 m over the rail (the raised parts over the bogies not drawn). Laid out by eye, not solved. Coupled units:
  // a car whose neighbour is another unit's end car ends at its cab's bulkhead
  inside: {
    // (standing by the second car's first doors, looking ahead along the aisle over the seats)
    eye: { part: 1, fromBack: 7.6, right: 0.35, h: 2.2 },
    floor: 0.6, height: 2.2, wall: 1.3, win: [0.7, 1.9], aisle: 0.32, aisleR: 0.32, doorsBoth: true, doorW: 1.5,
    page: "cjPax",
    modules: (k, n, L, parts) => {
      const end = (i) => parts && parts[i] && parts[i].len < 24.8, cabFront = end(k) && (k === 0 || end(k - 1)), cabBack = end(k) && (k === n - 1 || end(k + 1));
      if (cabFront) return { doors: [L - 8.1, L - 17.3], seatsL: [[0.4, L - 18.25], [L - 16.35, L - 9.05], [L - 7.15, L - 3.8]], seatsR: [[0.4, L - 18.25], [L - 16.35, L - 9.05], [L - 7.15, L - 3.8]], front: L - 3.6, screen: L - 5.0 };
      if (cabBack) return { doors: [8.1, 17.3], seatsL: [[3.8, 7.15], [9.05, 16.35], [18.25, L - 0.4]], seatsR: [[3.8, 7.15], [9.05, 16.35], [18.25, L - 0.4]], back: 3.6, screen: 5.0 };
      return { doors: [7.3, L - 7.3], seatsL: [[0.4, 6.35], [8.25, L - 8.25], [L - 6.35, L - 0.4]], seatsR: [[0.4, 6.35], [8.25, L - 8.25], [L - 6.35, L - 0.4]], screen: L / 2 };
    },
    gangway: { half: 0.62, h: 2.0, wall: "#5C6065", ceil: "#5C6065" },
    sample: { lengths: [24.3, 25.4, 24.3], gap: 0.6 },
    c: { wall: "#DCDDDB", ceil: "#9EA2A6", floor: "#3B3E43", seat: "#D21F26", shell: "#2B2D31", pole: "#C8102E", door: "#BCC0C4", portal: "#C9CCCE", strap: "#C8102E" },
  },
};

// The Taurus (Siemens ES64U2, ÖBB 1016 and 1116, from 2000): the driver in the middle behind a blue desk, a grey
// ledge across under the windscreen, the instrument panel under it with two dials (the traction force in kN left, the
// speed right), the distance bar between them and two rows of coloured lamp buttons; the large display turned
// toward the driver on the right, the brake's levers on the left of the desk, the drive's on the right. Fitted to "FST
// Taurus" (S. Terfloth, CC BY-SA 2.0 de, Wikimedia Commons: an ÖBB Taurus's cab, 1016 or 1116 (the file does not say), Canon EOS 350D at 18 mm, f 811 px on 1000):
// the camera's turn from the rails' vanishing point (faint, overexposed) and the two dials as a symmetric pair, the
// display's place and turn from its glass's corners (2.6 px rms) taken as a 10.4 inch 4:3 panel (the Cityjet's
// assumption, ERA's usual size); then the middle panel through the display housing's corner, facing the camera (its
// dials look round), the desk top through its foot, the ledge through its top, the levers' plates on the desk top. A
// plausibility check, not an independent one (both scale with the assumed panel): the dials' faces come out 90 mm
// across, a usual 100 mm instrument's, and the camera 0.50 m over the desk top, a seated eye's height (the eye is the
// camera's place). What that gives (from the eye): the middle panel 0.73 m ahead,
// 0.48 m wide, leaning back 30 degrees, the desk top 0.50 m under the eye, the ledge 0.35 m under it and the
// windscreen's foot 0.95 m ahead, the display 0.69 m ahead and 0.37 m right, turned 10 degrees toward the driver.
// Estimated: the eye's height over the rail (2.80 m: the glass's foot at the exterior model's 2.42 m; the rails' spread
// in the photo said 3.4 to 4.1 m, too unsure to use), the windscreen's top and rake (the exterior model's), walls,
// ceiling, the cab's back, the seat. The photo is of 2005: the ETCS DMI the 1116 has had since is placed left, mirroring
// the large display (where it really sits was not found)
const TAURUS_DESK = [
  // the desk: its blue top round the knees, the light grey body under it; the upper block under the windscreen with
  // the grey ledge on top, wrapping back at the sides over the side panels
  ["desk", { outline: [[0.96, 1.36], [0.96, -1.36], [0.2, -1.36], [0.26, -0.62], [0.33, -0.4], [0.34, 0], [0.33, 0.4], [0.26, 0.62], [0.2, 1.36]], z0: -1.15, z1: -0.5, top: "deskTop", side: "trim", bevel: 0.02 }],
  ["desk", { outline: [[0.96, 1.36], [0.96, -1.36], [0.5, -1.36], [0.56, -0.56], [0.74, -0.26], [0.77, 0], [0.74, 0.26], [0.56, 0.56], [0.5, 1.36]], z0: -0.5, z1: -0.345, top: "visor", side: "panel", bevel: 0.02 }],
  // the instrument panel: its two dials live (force, speed), the distance bar, the lamp buttons painted
  ["panel", { tile: "tMid", x: 0.728, y: 0.006, z: -0.421, w: 0.48, h: 0.175, tilt: 30, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [
    ["screen", -0.093, 0.031, "tForce", 0.09, 0.09], ["screen", 0.082, 0.033, "tSpeed", 0.09, 0.09], ["screen", -0.006, 0.02, "tLzb", 0.022, 0.1]] }],
  // the large display turned toward the driver on the right, the ETCS DMI as its mirror on the left
  ["panel", { tile: "tDisp", x: 0.689, y: -0.372, z: -0.437, w: 0.3, h: 0.24, tilt: 32.9, turn: -10.2, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [["screen", 0, 0.0, "tDiag", 0.211, 0.158]] }],
  ["panel", { tile: "tDisp", x: 0.689, y: 0.372, z: -0.437, w: 0.3, h: 0.24, tilt: 32.9, turn: 10.2, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [["screen", 0, 0.0, "etcs", 0.211, 0.158]] }],
  // the levers' plates on the desk top (the brake's on the left, the drive's on the right) and the switches by the panel
  ["panel", { tile: "tLev", x: 0.45, y: 0.226, z: -0.495, w: 0.17, h: 0.13, tilt: 88, frame: 0.0, depth: 0.012, rim: "bezel", side: "bezel" }],
  ["panel", { tile: "tLev", x: 0.458, y: -0.257, z: -0.495, w: 0.13, h: 0.115, tilt: 88, frame: 0.0, depth: 0.012, rim: "bezel", side: "bezel" }],
  ["stick", { y: 0.27, x: 0.44, z: -0.49, len: 0.06, r: 0.007, knob: 0.016 }],
  ["stick", { y: 0.18, x: 0.43, z: -0.49, len: 0.06, r: 0.007, knob: 0.016 }],
  ["stick", { y: -0.215, x: 0.47, z: -0.49, len: 0.14, r: 0.007, knob: 0.02 }],
  ["stick", { y: -0.31, x: 0.47, z: -0.49, len: 0.12, r: 0.007, knob: 0.014 }],
  ["panel", { tile: "tLev", x: 0.59, y: 0.0, z: -0.494, w: 0.34, h: 0.06, tilt: 86, frame: 0.0, depth: 0.01, rim: "bezel", side: "bezel", items: [
    ["key", -0.14, 0, 0.012, 0.03, "#1E2024"], ["key", -0.09, 0, 0.012, 0.03, "#1E2024"], ["knob", -0.03, 0, 0.012], ["knob", 0.03, 0, 0.012], ["key", 0.09, 0, 0.012, 0.03, "#1E2024"], ["key", 0.14, 0, 0.012, 0.03, "#1E2024"]] }],
  ["panel", { tile: "tLev", x: 0.55, y: 0.214, z: -0.494, w: 0.06, h: 0.06, tilt: 88, frame: 0.0, depth: 0.01, rim: "bezel", side: "bezel", items: [["knob", 0, 0, 0.016]] }],
  // the microphone's gooseneck on the left, the wiper parked on the left of the glass, the sun blind
  ["rod", { path: [[0.7, 0.62, -0.34], [0.62, 0.55, -0.2], [0.52, 0.44, -0.16]], r: 0.008, tip: 0.05 }],
  ["wiper", { y: 0.62, z0: -0.33, z1: 0.12, gap: 0.05 }],
  ["blind", { down: 0.18 }],
  ["dome", { x: -0.5, y: 0, r: 0.1 }],
  ["door", { y: 0, w: 0.7, z1: 0.6 }],
  ["seat", { x: -0.25, y: 0, z: -0.62, c: "#2E3A66" }],
];
const TAURUS_C = { wall: "#D9DCDD", ceil: "#E4E6E6", post: "#D0D3D5", seal: "#141619", floor: "#4A4E54", desk: "#2F72C2", deskTop: "#2F72C2", panel: "#2B2D31",
  rim: "#A9AFB5", bezel: "#17191C", seat: "#2E3A66", visor: "#A9AFB5", trim: "#C4C8CC" };
const TAURUS_TILES = [["tMid", 512, 192, "taurusMid", 3], ["tDisp", 384, 304, "taurusDisp", 5], ["tLev", 256, 192, "taurusLev", 7], ["plate", 128, 128, "chequer", 9]];
FAMILIES.taurus = {
  name: "Taurus (1116)",
  vmax: 230,
  eye: { back: 2.0, h: 2.8, right: 0 },
  rail: -2.8, floor: -1.15, ceil: 0.75, wall: 1.38, rear: -1.35, rest: -2, restUpright: -8,
  ws: { bot: [0.97, -0.345], top: [0.56, 0.58], halfBot: 1.05, halfTop: 0.95, bow: 0.14, postD: 0.08 },
  side: [[-0.2, -0.95, -0.25, 0.5]],
  mullions: [],
  c: TAURUS_C, tiles: TAURUS_TILES, parts: TAURUS_DESK,
};

// The Railjet's passenger room (ÖBB's first generation, Siemens Viaggio Railjet: car width 2.825 m, the floor 1.25 m
// over the rail, single 850 mm doors near the car ends, the gangways' doors 1.10 m wide and 1.96 m high, as de.wikipedia
// "Railjet 1. Generation" gives them; the order from the locomotive: the end car with the bicycles, the Economy cars,
// the restaurant car, First, the cab car with First and Business). After the photos in Commons' "Interiors of ÖBB
// Railjet" ("ÖBB railjet - Economy class (2nd class)", Kecko, CC BY 2.0; "RailJet Coach", Clay Gilliland, CC BY-SA 2.0):
// light grey walls, a white ceiling with its light bands, dark green-grey seats with light grey head covers, two and
// two in rows (tables at the bays), the luggage racks over the windows, the display at the car's end over the glass
// door. First and Business: dark seats one and two. Laid out by eye, not solved. A locomotive has no room: its section
// is left empty and the car beside it ends at its wall
const rjRoom = (k, n, L, parts) => {
  const loco = parts ? parts.findIndex((p) => p.len < 20) : -1, isLoco = (i) => parts?.[i]?.len < 20, isCab = (i) => parts?.[i]?.len > 26.1;
  if (isLoco(k)) return { none: true };
  // (the cars counted from the cab car: 0 the cab car, 1 First, 2 the restaurant, the rest Economy)
  const cab = parts ? parts.findIndex((p, i) => isCab(i)) : 0, fromCab = Math.abs(k - cab);
  // (which end is toward the cab car's nose, the train's front or its back: the cab car in front (k 0) or at the back)
  const cabFront = cab === 0, wall = isLoco(k - 1) ? { front: L } : isLoco(k + 1) ? { back: 0 } : {};
  const eco = { seatsL: [[2.9, L - 2.9]], seatsR: [[2.9, L - 2.9]] };
  if (isCab(k)) {
    // (the cab: 2.6 m behind the nose; doors 1.9 m from the inner end and 5.65 m from the nose. Business behind the
    // nose's door: its six compartments (two of four seats, two of three, two single ones: de.wikipedia, 16 seats),
    // their order and lengths estimated (2.05 m for four or three, 1.3 m for one), the corridor on the right as seen
    // from the nose; then First 2 + 1 (11 seats of the car's 27: four rows), the space by the inner door left free)
    const order = [4, 4, 3, 3, 1, 1], comps = [];
    let a = 6.6;
    for (const n of order) { const l = n === 1 ? 1.3 : 2.05; comps.push(cabFront ? [L - a - l, L - a, n] : [a, a + l, n]); a += l; }
    const firstRun = cabFront ? [[L - a - 4.0, L - a - 0.2]] : [[a + 0.2, a + 4.0]];
    return cabFront ? { doors: [1.9, L - 5.65], seatsL: firstRun, seatsR: firstRun, compartments: comps, corridor: -1, front: L - 2.6, screen: L - 2.75, first: true }
      : { doors: [L - 1.9, 5.65], seatsL: firstRun, seatsR: firstRun, compartments: comps, corridor: 1, back: 2.6, screen: 2.75, first: true, ...wall };
  }
  if (fromCab === 1) return { doors: [1.9, L - 1.9], ...eco, first: true, screen: cabFront ? L - 2.75 : 2.75, ...wall };
  if (fromCab === 2) return { doors: [1.9, L - 1.9], seatsL: [[12.6, L - 2.9]], seatsR: [[12.6, L - 2.9]], facing: "bays", tables: true, bar: [3.2, 11.6], screen: cabFront ? L - 2.75 : 2.75, ...wall };
  // (the end car beside the locomotive: one door, at its end away from it; the bicycles by it)
  if (loco >= 0 && Math.abs(k - loco) === 1) return isLoco(k - 1) ? { doors: [1.9], seatsL: [[2.9, L - 2.9]], seatsR: [[6.0, L - 2.9]], screen: L - 2.75, ...wall } : { doors: [L - 1.9], seatsL: [[2.9, L - 2.9]], seatsR: [[2.9, L - 6.0]], screen: 2.75, ...wall };
  return { doors: [1.9, L - 1.9], ...eco, screen: cabFront ? L - 2.75 : 2.75, ...wall };
};
const RJ_INSIDE = {
  floor: 1.25, height: 2.3, wall: 1.33, win: [0.68, 1.73], aisle: 0.28, aisleR: 0.28, doorsBoth: true, doorW: 0.85,
  facing: "forward", pitch: 0.95, poles: false, straps: false, racks: [1.82, 0.42], page: "rjPax",
  modules: rjRoom,
  backTop: 1.2,
  gangway: { half: 0.55, h: 1.96, wall: "#B9BEC2", ceil: "#B9BEC2", fit: true },
  sample: { lengths: [26.25, 25.9, 25.9, 25.9, 25.9, 25.9, 25.85, 19.0], gap: 0.6 },
  c: { wall: "#DADCDB", ceil: "#EEEFEE", floor: "#4B4E52", seat: "#3A4A47", shell: "#2C3533", head: "#CFD2CC", pole: "#B9BEC2", door: "#C9CCCE", portal: "#D5D8D8", strap: "#B9BEC2",
    seat1: "#2A2C2F", shell1: "#202224", table: "#C9CDD0" },
};
FAMILIES.taurusRj = { ...FAMILIES.taurus, name: "Taurus (1116) with a Railjet",
  inside: { ...RJ_INSIDE, eye: { part: 2, fromBack: 7.0, right: 0, h: 2.8 }, sample: { lengths: [19.0, 25.85, 25.9, 25.9, 25.9, 25.9, 25.9, 26.25], gap: 0.6 } } };

// The Railjet's cab car (Afmpz 80-90.7): its front after the Taurus's (de.wikipedia, Railjet 1. Generation: "Front des
// Steuerwagens den Siemens-Baureihen ES64U2 und ES64U4 nachempfunden"). No photo from its cab with a free licence was
// found on Wikimedia Commons: its desk is the Taurus's as fitted above, not fitted itself; the ETCS DMI placed left
// as on the Taurus (estimated). The eye from the exterior model's glass (2.5 to 3.5 m over the rail): 2.85 m
FAMILIES.railjet = { ...FAMILIES.taurus, name: "Railjet cab car (80-90.7)",
  eye: { back: 1.85, h: 2.85, right: 0 }, rail: -2.85,
  // (standing in the aisle of the fourth car, Economy, looking ahead through the restaurant and First to the cab car)
  inside: { ...RJ_INSIDE, eye: { part: 3, fromBack: 7.0, right: 0, h: 2.8 } } };

// Talent (Bombardier, ÖBB 4024 / 4124, and the three-car 4023): the driver right of the middle behind a blue desk
// under the large rounded windscreen; on the desk's upper part the dark instrument band (the speed and two brake
// gauges, the row of coloured lamp buttons) running into the vehicle's display on the right, turned toward the
// driver; left of the middle the radio's unit with its handset, the big grey console with the emergency stop and the
// fire alarm's yellow button, the second display low on the left; the levers on the desk top, the drive's right of the
// driver; the camera monitor at the top right. Fitted to "Cockpit of an ÖBB 4024 at Mödling, Austria" (Florian
// Prischl, CC BY-SA 3.0, Wikimedia Commons; Sony DSLR-A100 at 18 mm, 27 mm in 35 mm terms, f 960 px on 1280): the
// camera's tilt from the straight tracks' vanishing point on the right (the own track curves), its turn and the cab's
// middle from the windscreen's foot between the pillars taken as the exterior model's glass width (2.10 m; the glass
// itself runs on behind the pillars' feet to 1.18 m either side of the middle), the
// display's place from its glass's corners taken as a 10.4 inch 4:3 panel (0.6 px rms; the Cityjet's and the
// Taurus's assumption). The two scales are not checked against each other by the photo (each fits exactly); the
// display then stands 0.47 m behind the windscreen's foot and 0.05 m under it, as it does in the photo. The photographer
// stood: the desk's near edge 1.04 m ahead of the camera, the camera 0.67 m right of the cab's middle (the driver's side:
// the drive's levers and the display are there; the least sure figure: it rests on the picks of the windscreen's foot at
// the pillars, and the seat's edge at the photo's right border says the driver may sit further right) and 0.63 m over
// the desk top. Estimated: the seated driver's eye 0.70 m
// ahead of and 0.13 m under the camera, its height over the rail (2.15 m; the glass's foot then 1.78 m, the exterior
// model has 1.32 m), the windscreen's top and rake, walls, ceiling, the seat, the second display's housing
FAMILIES.talent = {
  name: "Talent (4024)",
  vmax: 140, gauge: 160,
  eye: { back: 2.0, h: 2.15, right: 0.67 },
  mid: 0.673,
  rail: -2.15, floor: -1.15, ceil: 0.85, wall: 1.38, rear: -1.2, rest: -2, restUpright: -8,
  ws: { bot: [1.41, -0.367], top: [0.78, 0.82], halfBot: 1.18, halfTop: 1.1, bow: 0.26, postD: 0.08 },
  side: [[-0.15, -0.9, -0.3, 0.55]],
  mullions: [],
  c: { wall: "#D6D9DA", ceil: "#E2E4E4", post: "#B9BEC2", seal: "#141619", floor: "#3E4247", desk: "#2F5FA8", deskTop: "#3166B4", panel: "#2A2C30",
    rim: "#8E959C", bezel: "#17191C", seat: "#3A4B78", visor: "#C9CCCE", trim: "#8E959C" },
  tiles: [["tlBand", 512, 176, "talentBand", 3], ["tDisp", 384, 304, "taurusDisp", 5], ["tLev", 256, 192, "taurusLev", 7], ["tlLeft", 256, 192, "talentLeft", 9], ["plate", 128, 128, "chequer", 11]],
  parts: [
    // the desk round the knees (blue), its upper part under the glass with the grey console on the left
    ["desk", { outline: [[1.42, 2.05], [1.42, -0.71], [0.22, -0.71], [0.3, -0.45], [0.35, -0.2], [0.36, 0.3], [0.45, 0.7], [0.72, 1.1], [0.82, 2.05]], z0: -1.15, z1: -0.5, top: "deskTop", side: "desk", bevel: 0.02 }],
    ["desk", { outline: [[1.42, 2.05], [1.42, -0.71], [1.02, -0.71], [1.02, -0.2], [1.1, -0.15], [1.12, 0.55], [1.04, 0.62], [1.04, 2.05]], z0: -0.5, z1: -0.33, top: "panel", side: "panel", bevel: 0.02 }],
    ["box", { x: [1.04, 1.42], y: [1.55, 0.62], z: [-0.5, -0.36], c: "trim" }],
    // the instrument band: the speed and two brake gauges live, the lamp buttons painted
    ["panel", { tile: "tlBand", x: 1.024, y: 0.18, z: -0.426, w: 0.74, h: 0.24, tilt: 34, turn: -10.1, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [
      ["screen", -0.051, 0.047, "tSpeed", 0.08, 0.08], ["screen", 0.085, 0.062, "cjGauge", 0.066, 0.066], ["screen", 0.188, 0.067, "cjGauge", 0.066, 0.066]] }],
    // the vehicle's display on the right, turned toward the driver
    ["panel", { tile: "tDisp", x: 0.941, y: -0.328, z: -0.417, w: 0.27, h: 0.21, tilt: 34, turn: -10.1, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [["screen", 0, 0.0, "tDiag", 0.211, 0.158]] }],
    // the grey console's face: the emergency stop, the fire alarm's button; the radio's unit by it
    ["panel", { tile: "tlLeft", x: 1.0, y: 1.1, z: -0.44, w: 0.4, h: 0.16, tilt: 40, turn: 25, frame: 0.0, depth: 0.04, rim: "trim", side: "trim", items: [
      ["mushroom", -0.06, 0.0, 0.03, "#D7262B", "#3A3C40"], ["mushroom", 0.1, 0.01, 0.022, "#E8C21C", "#3A3C40"]] }],
    ["panel", { tile: "tDisp", x: 1.0, y: 0.75, z: -0.43, w: 0.16, h: 0.12, tilt: 40, turn: 12, frame: 0.0, depth: 0.04, rim: "panel", side: "panel", items: [["screen", 0, 0.02, "gsmr", 0.09, 0.045], ["push", 0.05, -0.035, 0.009, "#D7262B"]] }],
    ["rod", { path: [[0.98, 0.66, -0.35], [0.92, 0.62, -0.22], [0.82, 0.56, -0.24]], r: 0.008, tip: 0.05 }],
    // the second display low on the left, on its sloped housing
    ["panel", { tile: "tDisp", x: 0.56, y: 0.81, z: -0.47, w: 0.24, h: 0.17, tilt: 55, turn: 30, frame: 0.0, depth: 0.06, rim: "panel", side: "panel", items: [["screen", 0, 0.0, "cjInfo", 0.16, 0.1]] }],
    // the switches' plate and the levers: the brake's left of the book, the drive's right of the driver
    ["panel", { tile: "tLev", x: 0.67, y: 0.28, z: -0.495, w: 0.46, h: 0.22, tilt: 86, turn: 0, frame: 0.0, depth: 0.012, rim: "desk", side: "desk", items: [
      ["key", -0.16, 0.05, 0.012, 0.03, "#1E2024"], ["key", -0.12, 0.05, 0.012, 0.03, "#1E2024"], ["knob", 0.0, 0.06, 0.012], ["key", 0.1, 0.06, 0.012, 0.03, "#1E2024"], ["key", 0.14, 0.06, 0.012, 0.03, "#1E2024"]] }],
    ["stick", { y: 0.52, x: 0.6, z: -0.49, len: 0.07, r: 0.008, knob: 0.016 }], ["stick", { y: 0.44, x: 0.6, z: -0.49, len: 0.07, r: 0.008, knob: 0.016 }],
    ["stick", { y: -0.214, x: 0.785, z: -0.49, len: 0.14, r: 0.008, knob: 0.022 }],
    ["stick", { y: -0.553, x: 0.836, z: -0.49, len: 0.14, r: 0.008, knob: 0.018 }],
    // the camera monitor at the top right, the wiper on the left of the glass, the dome light, the door behind
    ["monitor", { y: -0.47, x: 0.75, z: -0.05, w: 0.4, h: 0.28, d: 0.08 }],
    ["wiper", { y: 1.3, z0: -0.35, z1: 0.3, gap: 0.05 }],
    ["dome", { x: -0.45, y: 0.67, r: 0.1 }],
    ["door", { y: 0.67, w: 0.7, z1: 0.62 }],
    ["seat", { x: -0.25, y: 0, z: -0.62, c: "#3A4B78" }],
  ],
  // the passenger room, as refitted in the Cityjet's colours (the model's livery): after "Mürzzuschlag - interior of
  // Bombardier Talent 4024 047 unit" (Andrzej Otrębski, CC BY-SA 4.0), "Bahnhof Payerbach-Reichenau" 023 (Bybbisch94,
  // Christian Gebhardt, CC BY-SA 4.0) and "Interior of S1 Vorarlberg" (JIP, CC BY-SA 4.0), Wikimedia Commons: red seats
  // with high backs over dark grey, two abreast each side in facing bays, light grey walls and a grey ceiling with
  // its light bands, the luggage racks over the windows with their red edge, orange-red poles at the doors only (none
  // at the seats, no straps), the display with the clock and the date over each car's end. The cars as the exterior
  // model has them (site/trains.mjs: the end cars 18.53 m, a door each side 6.5 m from the joint; the middle cars
  // 14.45 m, the doors 4.5 m from each end, on shared bogies); the cab's bulkhead 3.3 m behind the nose (estimated);
  // the floor taken level at 0.59 m over the rail (the raised parts over the bogies not drawn). Laid out by eye, not
  // solved. Coupled units: a car whose neighbour is another unit's end car ends at its cab's bulkhead
  inside: {
    // (standing by the second car's back doors, looking ahead along the aisle to the cab's bulkhead)
    eye: { part: 1, fromBack: 4.5, right: 0.3, h: 2.2 },
    floor: 0.59, height: 2.2, wall: 1.33, win: [0.72, 1.78], aisle: 0.3, aisleR: 0.3, doorsBoth: true, doorW: 1.3,
    poles: "doors", straps: false, racks: [1.86, 0.4], backTop: 1.22, page: "cjPax",
    modules: (k, n, L, parts) => {
      // (the end cars are the long ones; one with its nose in front, or behind, by its neighbours)
      const end = (i) => parts && parts[i] && parts[i].len > 16.5, cabFront = end(k) && (k === 0 || end(k - 1)), cabBack = end(k) && (k === n - 1 || end(k + 1));
      if (cabFront) return { doors: [6.5], seatsL: [[0.4, 5.6], [7.4, L - 3.5]], seatsR: [[0.4, 5.6], [7.4, L - 3.5]], front: L - 3.3, screen: L - 3.45 };
      if (cabBack) return { doors: [L - 6.5], seatsL: [[3.5, L - 7.4], [L - 5.6, L - 0.4]], seatsR: [[3.5, L - 7.4], [L - 5.6, L - 0.4]], back: 3.3, screen: 3.45 };
      return { doors: [4.5, L - 4.5], seatsL: [[0.4, 3.6], [5.4, L - 5.4], [L - 3.6, L - 0.4]], seatsR: [[0.4, 3.6], [5.4, L - 5.4], [L - 3.6, L - 0.4]], screen: L - 0.3 };
    },
    gangway: { half: 0.6, h: 2.0, wall: "#B9BEC2", ceil: "#B9BEC2", fit: true },
    sample: { lengths: [18.53, 14.45, 14.45, 18.53], gap: 0.3 },
    c: { wall: "#DCDEDE", ceil: "#C3C7CA", floor: "#585C61", seat: "#D3212B", shell: "#3C3F45", pole: "#EE4A22", door: "#C2C6CA", portal: "#D2D5D6", strap: "#EE4A22",
      rack: "#C9CDD0", rackEdge: "#D8402A" },
  },
};

// E2 (SGP after Duewag's Mannheim type, Wien from 1978, with its trailer c5; high floor, 2.20 m wide): the driver
// on the left behind a beige desk, a closed cab whose right wall is an orange partition with glass over it; the right
// half of the front open to the passengers by the first door. No photo from the E2's driver's seat with a free
// licence was found on Wikimedia Commons (the files the category "Driving cabs of trams in Austria" offers are other
// types: two of Graz's, the E1, a school car). One photo shows the E2's cab from behind: "Rigardo el tramveturista
// fenestro" (Tokfo, CC0; E2 4052 on line 60, Canon EOS 500D at 28 mm, f about 1,640 px on 1280), taken standing by
// the first door, over the partition's right: the right pane of the windscreen with its rounded corner, the grey
// ledge under it with the fan and the round housing, the small box with its red button, the large convex mirror
// hanging in the middle, the orange partition. From it: the camera's turn and tilt from the own track's vanishing
// point (about (447, 364): 6.7 degrees right, 1.7 down), 0.28 m right of the track's middle by the two rails' lines
// (gauge 1.435 m); its height from the glass (the rails' spread says 2.6 m over the track ahead; a grade there in the
// cutting would explain the difference, not checked, so the size rests on the glass's assumed heights): the foot 0.205 and the top 0.106 of the focal length under and over the horizon, with the
// foot taken at 1.75 m and the top at 2.6 m over the rail, put it 2.3 m over the rail and 2.7 m behind the glass, in
// the doorway. Laid over the photo from there, the items of the right half were placed where the photo has them
// (docs/vehicles.md gives the scripts/cabs.html line). The driver's desk itself is not in it: laid out after
// the E1's ("E1 47xx Fahrerplatz", Linie29, CC BY-SA 4.0: another type of the same operator, taken as the pattern):
// a black panel of lamp buttons and switches tilted toward the driver (the battery's voltmeter, the doors' lamps,
// the dead man's amber lamp), the IBIS keypad with its display on a bracket over it, the gooseneck microphone on
// the left, the controller's lever on the right. Estimated: the eye (2.10 m over the rail, seated, 0.45 m left of
// the middle, 1.40 m behind the front), the floor (0.90 m over the rail), the windscreen (its foot 1.75 m over the
// rail, its top 2.6 m: the exterior model's white band at 1.25 to 1.38 m would put the foot under the desk), the
// walls, the ceiling, the partition. Wien's own only (local)
FAMILIES.e2 = {
  name: "E2",
  local: true,
  eye: { back: 1.4, h: 2.1, right: -0.45 },
  mid: -0.45,
  // (the shell reaches back past the first door, 3.0 m behind the front, the driver's own back wall across the left
  // half at -0.9; on the right the door's glazed leaves, 1.25 m, from 1.7 m behind the front)
  rail: -2.1, floor: -1.2, ceil: 0.95, wall: 1.04, rear: -1.6, rest: -2, restUpright: -8,
  ws: { bot: [1.32, -0.35], top: [1.12, 0.5], halfBot: 0.82, halfTop: 0.78, bow: 0.22, postD: 0.07 },
  side: [[null, -0.7, -0.33, 0.45, 1], [null, -0.25, -0.33, 0.45, -1], [-0.3, -1.52, -1.1, 0.72, -1]],
  mullions: [],
  c: { wall: "#DCD3B8", ceil: "#E6E0CC", post: "#C9C1A8", seal: "#1A1A18", floor: "#55534E", desk: "#D6A632", deskTop: "#A9AEA6", panel: "#1C1D1F",
    rim: "#B9BDC0", bezel: "#151618", seat: "#5A3A28", visor: "#B4B8AF", trim: "#D6A632", orange: "#E2812C" },
  tiles: [["e2Panel", 512, 192, "e2Panel", 3], ["e2Key", 256, 160, "e2Keypad", 5], ["plate", 128, 128, "chequer", 7]],
  parts: [
    // the driver's desk round the knees (beige-yellow, its top light grey), the grey ledge under the glass the whole
    // width, the right half's lower front under it (the passengers' side)
    ["desk", { outline: [[1.32, 0.59], [1.32, -0.42], [0.47, -0.42], [0.42, 0.0], [0.46, 0.38], [0.62, 0.59]], z0: -1.2, z1: -0.55, top: "deskTop", side: "desk", bevel: 0.02 }],
    ["desk", { outline: [[1.32, 0.59], [1.32, -1.49], [1.04, -1.49], [1.04, 0.59]], z0: -0.55, z1: -0.38, top: "visor", side: "visor", bevel: 0.015 }],
    ["desk", { outline: [[1.32, -0.42], [1.32, -1.49], [1.0, -1.49], [1.0, -0.42]], z0: -1.2, z1: -0.55, top: "visor", side: "desk", bevel: 0.015 }],
    // the black panel of lamp buttons tilted toward the driver (the E1's pattern): the doors' lamps (green, blue,
    // red), the signal and release keys, the rotary switch, the dead man's lamp
    ["panel", { tile: "e2Panel", x: 0.74, y: 0.02, z: -0.49, w: 0.62, h: 0.22, tilt: 40, frame: 0.0, depth: 0.04, rim: "rim", side: "desk", items: [
      ["lamp", -0.12, 0.05, 0.016, "#2E8C5A"], ["lamp", -0.07, 0.05, 0.016, "#2E8C5A"], ["lamp", 0.0, 0.05, 0.016, "#2F66C9"], ["lamp", 0.05, 0.05, 0.016, "#2F66C9"],
      ["lamp", 0.12, 0.05, 0.016, "#D7262B"], ["lamp", 0.17, 0.05, 0.016, "#D7262B"], ["lamp", 0.24, 0.0, 0.013, "#D7262B"],
      ["push", -0.14, -0.04, 0.01, "#3FA45A"], ["push", -0.08, -0.04, 0.01, "#3FA45A"], ["push", -0.02, -0.04, 0.01, "#D7262B"], ["push", 0.04, -0.04, 0.01, "#2F66C9"], ["push", 0.1, -0.04, 0.01, "#B9BDC0"],
      ["knob", -0.24, -0.03, 0.018], ["lamp", 0.16, -0.06, 0.012, "#F0A020"], ["push", 0.2, 0.06, 0.012, "#E8C21C"]] }],
    // the IBIS keypad on its bracket over the panel: its display live (line, route, stops), the keys painted
    ["panel", { tile: "e2Key", x: 0.98, y: 0.1, z: -0.28, w: 0.26, h: 0.16, tilt: 14, frame: 0.0, depth: 0.05, rim: "panel", side: "panel", items: [["screen", -0.045, 0.045, "ibis", 0.1, 0.045]] }],
    ["rod", { path: [[0.98, 0.1, -0.38], [0.98, 0.1, -0.36]], r: 0.02 }],
    // the controller's lever on the right, the microphone's gooseneck on the left
    ["stick", { y: -0.3, x: 0.52, z: -0.55, len: 0.16, r: 0.012, knob: 0.026 }],
    ["rod", { path: [[1.05, 0.42, -0.38], [1.0, 0.42, -0.12], [0.92, 0.36, -0.08]], r: 0.009, tip: 0.04 }],
    // the partition on the driver's right: orange to the shoulder, glass over it; its front post
    ["box", { x: [-0.9, 0.44], y: [-0.4, -0.44], z: [-1.2, -0.15], c: "orange" }],
    ["box", { x: [-0.9, 0.44], y: [-0.41, -0.43], z: [-0.15, 0.95], glass: true }],
    ["box", { x: [0.42, 0.47], y: [-0.39, -0.45], z: [-1.2, 0.95], c: "post" }],
    ["box", { x: [-0.93, -0.9], y: [0.59, -0.44], z: [-1.2, 0.95], c: "wall" }],
    // on the ledge of the right half: the fan, the round housing, the small box with its red button (the photo)
    ["vent", { at: [1.1, -0.95, -0.27], r: 0.07 }],
    ["vent", { at: [1.12, -1.14, -0.25], r: 0.065 }],
    ["box", { x: [1.06, 1.14], y: [-1.0, -1.1], z: [-0.38, -0.31], c: "visor" }],
    // the convex mirror hanging in the middle, the wiper, the dome light, the seat
    ["mirror", { x: 1.0, y: -0.9, z: 0.36, w: 0.34, h: 0.17 }],
    ["wiper", { y: 0.3, z0: -0.33, z1: 0.3, gap: 0.05 }],
    ["dome", { x: -0.4, y: 0.05, r: 0.09 }],
    ["seat", { x: -0.25, y: 0, z: -0.67, c: "#5A3A28" }],
  ],
  // the passenger room (the E2 and its c5): after "Wien WL: Das Innere des Gelenktriebwagens E2 4313" (Vorderteil
  // and hinterer Teil, Kurt Rasmussen, attribution), "Wenen traminterieur 2016" (Smiley.toerist, CC BY-SA 4.0) and
  // "Innenraum c5" (My Friend, CC BY-SA 3.0), Wikimedia Commons: ochre lower walls, cream over the windows and on the
  // ceiling, brown seats in tan plywood shells facing ahead, two abreast on the left and one on the right (the
  // doors' side), light grey poles at every second row and at the doors, orange loops on the ceiling's rails, blue
  // validators by the doors. The E2's two halves joined by their wide joint; the c5 a car of its own behind (no way
  // through: the E2's back and the c5's front are walls). Doors as the exterior model (site/vehicles.mjs: folding,
  // 1.25 m, on the right). Floor 0.90 m over the rail (estimated). Laid out by eye, not solved
  inside: {
    // (standing in the aisle of the E2's rear half, looking ahead through the joint to the driver's partition)
    eye: { part: 1, fromBack: 3.6, right: 0.2, h: 2.5 },
    floor: 0.9, height: 2.15, wall: 1.03, win: [0.78, 1.9], aisle: 0.14, aisleR: 0.55,
    facing: "forward", pitch: 0.82, stopButtons: false, backTop: 0.95,
    modules: (k, n, L) => k === 0 ? { doors: [1.4, 7.6], seatsL: [[0.4, 7.8]], seatsR: [[2.1, 6.9]], front: L - 1.6, screen: L - 1.75 }
      : k === 1 ? { doors: [2.0, 8.2], seatsL: [[0.4, 9.2]], seatsR: [[2.7, 7.5]], back: 0 }
      : { doors: [1.6, 7.3, 13.0], seatsL: [[0.4, 14.2]], seatsR: [[2.3, 6.6], [8.0, 12.3]], front: L, validators: true },
    gangway: { half: 0.82, h: 2.0, wall: "#3B3A37", ceil: "#3B3A37" },
    sample: { lengths: [9.9, 9.4, 14.6], gap: 0.5 },
    c: { wall: "#DDB043", upper: "#E8E1CB", winPost: "#E2DAC2", ceil: "#ECE6D3", floor: "#6B6D6E", seat: "#7A4426", shell: "#B07644", pole: "#AEB3B6", door: "#CFC8B2", portal: "#E4DCC4", strap: "#E5571F" },
  },
};

/* ---------- the builder: the cab's mesh, its screens (where each page is drawn) and its lights. One mesh for all
   (the screens last, so their range is known); the atlas's tiles placed by the renderer and handed in as uv
   rectangles (tiles[id] = [u0, v0, u1, v1]) ---------- */
export function build(F, { tiles = {} } = {}) {
  const m = new Mesh(), C = (k) => col(F.c[k] || k), screens = [], lights = [];
  const { floor, ceil, wall, rear, ws } = F;
  // (M: the vehicle's middle line across, y; 0 where the driver sits in the middle, negative where the middle is to
  // the driver's right (a bus: the driver on the left))
  const M = F.mid || 0;
  // (where the windscreen's bottom and top edges are at a distance y across: bowed forward in the middle)
  const wsAt = (y, top) => {
    const h = top ? ws.halfTop : ws.halfBot, k = clamp(Math.abs(y - M) / h, 0, 1), e = top ? ws.top : ws.bot;
    return [e[0] - ws.bow * k * k, y, e[1]];
  };
  /* the shell: floor, ceiling, rear wall */
  m.face([[ws.bot[0], M + wall, floor], [rear, M + wall, floor], [rear, M - wall, floor], [ws.bot[0], M - wall, floor]], C("floor"), { n: [0, 0, 1], occ: 0.35, uv: tiles.plate && [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [mix(tiles.plate[0], tiles.plate[2], u), mix(tiles.plate[1], tiles.plate[3], v)]), m: tiles.plate ? 1 : 0 });
  m.face([[ws.top[0] - 0.02, M - wall, ceil], [rear, M - wall, ceil], [rear, M + wall, ceil], [ws.top[0] - 0.02, M + wall, ceil]], C("ceil"), { n: [0, 0, -1], occ: 0.6 });
  m.face([[rear, M + wall, floor], [rear, M + wall, ceil], [rear, M - wall, ceil], [rear, M - wall, floor]], C("wall"), { n: [1, 0, 0], occ: 0.45 });
  /* the windscreen: the glass (only its faint reflection is drawn), the pillars at its corners from the glass's edge
     out to the side walls (bars with depth, their outer edge on the wall), the header over the glass up to the
     ceiling, the nose's inside under it */
  const steps = 8, botL = [], topL = [];
  for (let i = 0; i <= steps; i++) { botL.push(wsAt(M + mix(ws.halfBot, -ws.halfBot, i / steps), false)); topL.push(wsAt(M + mix(ws.halfTop, -ws.halfTop, i / steps), true)); }
  for (let i = 0; i < steps; i++) m.face([botL[i], botL[i + 1], topL[i + 1], topL[i]], [0, 0, 0], { m: 3 });
  for (let i = 0; i < steps; i++) { const a = topL[i], b = topL[i + 1]; m.face([a, [a[0] - 0.08, a[1], ceil], [b[0] - 0.08, b[1], ceil], b], C("visor"), { occ: 0.55 }); }
  for (let i = 0; i < steps; i++) { const a = botL[i], b = botL[i + 1]; m.face([[a[0], a[1], floor], a, b, [b[0], b[1], floor]], C("desk"), { occ: 0.3 }); }
  // (the pillar's outer edge on the wall: where a side window's front edge runs, x at a height z)
  const back = ws.postBack ?? 0.05, B = [ws.bot[0] - ws.bow - back, ws.bot[1]], T = [ws.top[0] - ws.bow - back, ws.top[1]];
  const pillarX = (z) => mix(B[0], T[0], clamp((z - B[1]) / (T[1] - B[1]), 0, 1));
  for (const s of [1, -1]) {
    const ib = wsAt(M + s * ws.halfBot, false), it = wsAt(M + s * ws.halfTop, true), ob = [B[0], M + s * wall, B[1]], ot = [T[0], M + s * wall, T[1]], d = ws.postD;
    const toward = (p) => [p[0] - d, p[1] - s * d * 0.4, p[2]];
    // (its face toward the cab, a dark seal along the glass, its side toward the windscreen)
    m.face([toward(ib), toward(it), toward(ot), toward(ob)], C("post"), { occ: 0.55 });
    m.face([ib, it, toward(it), toward(ib)], C("seal"), { occ: 0.5 });
    m.face([ob, ot, toward(ot), toward(ob)], C("post"), { occ: 0.5 });
    // (above and below it, the corner between the glass's edge and the wall)
    m.face([it, ot, [T[0] - 0.08, M + s * wall, ceil], [it[0] - 0.08, it[1], ceil]], C("visor"), { occ: 0.55 });
    m.face([ib, ob, [B[0], M + s * wall, floor], [ib[0], ib[1], floor]], C("desk"), { occ: 0.3 });
  }
  /* the side walls: in bands of height, each band the wall from the pillar back to the rear wall less the windows
     (a window's front edge on the pillar when it starts there: x0 null), the windows' reveals, mullions and glass */
  const zs0 = [...new Set([floor, ceil, B[1], T[1], ...F.side.flatMap((w) => [w[2], w[3]])].filter((z) => z >= floor && z <= ceil))].sort((a, b) => a - b);
  const front = (z) => (z <= B[1] ? B[0] : pillarX(z));
  for (const s of [1, -1]) {
    // (a window given for one side only: w[4] 1 the left, -1 the right; a mullion's m[2] likewise)
    const sideW = F.side.filter((w) => w[4] == null || w[4] === s), zs = zs0;
    const y = M + s * wall, n = [0, -s, 0], yo = y + s * 0.06;
    const quad = (xa0, xb0, za, xa1, xb1, zb, c = C("wall")) => { if (xa0 - xb0 > 1e-4 || xa1 - xb1 > 1e-4) m.face([[xa0, y, za], [xa1, y, zb], [xb1, y, zb], [xb0, y, za]], c, { n, occ: 0.6 }); };
    for (let i = 0; i + 1 < zs.length; i++) {
      const za = zs[i], zb = zs[i + 1], zm = (za + zb) / 2;
      const wins = sideW.filter((w) => w[2] <= zm && w[3] >= zm).map((w) => [w[0] == null ? front : () => w[0], w[1]]).sort((p, q) => q[0](zm) - p[0](zm));
      let xa = front(za), xb = front(zb);
      for (const [x0, x1] of wins) { quad(xa, x0(za), za, xb, x0(zb), zb); xa = x1; xb = x1; }
      quad(xa, rear, za, xb, rear, zb);
    }
    for (const w of sideW) {
      const x0 = (z) => (w[0] == null ? front(z) : w[0]), P = [[x0(w[2]), w[2]], [x0(w[3]), w[3]], [w[1], w[3]], [w[1], w[2]]];
      // (the reveal: the wall's thickness round the opening, dark; the glass at its outer side)
      for (let k = 0; k < 4; k++) { const [a, b] = [P[k], P[(k + 1) % 4]]; m.face([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], yo, b[1]], [a[0], yo, a[1]]], C("seal"), { occ: 0.5 }); }
      m.face(P.map(([x, z]) => [x, yo, z]), [0, 0, 0], { n, m: 3 });
      for (const [mx, mw, ms] of F.mullions || []) if ((ms == null || ms === s) && mx < x0((w[2] + w[3]) / 2) && mx > w[1]) m.box(frame([mx, y + s * 0.03, (w[2] + w[3]) / 2], [1, 0, 0], [0, 0, 1], [0, -s, 0]), 0, 0, 0, mw / 2, (w[3] - w[2]) / 2, 0.03, C("seal"), { occ: 0.6, bevel: 0.004 });
    }
  }

  /* the parts */
  for (const [kind, o] of F.parts) PARTS[kind]?.(m, o, { F, C, tiles, screens, lights });
  return { mesh: m, screens, lights };
}

// a panel's frame on the desk: its middle at (x, y, z), facing the driver, tilted back from upright by tilt degrees;
// u to the right as the driver sees it (-y), v up along the panel, w toward the driver
// (turn: the panel turned about the upright by that many degrees, its face toward the driver: a side panel of a
// wrap-round desk, negative on the right)
function deskFrame(x, y, z, tilt, turn = 0) {
  const t = tilt * R, b = turn * R, cb = Math.cos(b), sb = Math.sin(b);
  const w = [-Math.cos(t) * cb, -Math.cos(t) * sb, Math.sin(t)], u = [sb, -cb, 0], v = norm(cross(w, u));
  return frame([x, y, z], u, v, w);
}
const uvRect = (r) => r && [r[0], r[1], r[2], r[3]];
// a round air vent in a frame (w out of it): the bright ring, the dark bowl, its slats across
function vent(m, F, r) {
  m.cyl(F, 0, 0, 0, 0.012, r, r * 0.97, col("#C9CDD2"), { occ: 0.85, seg: 24, m: 5 });
  m.cyl(F, 0, 0, 0.012, 0.014, r * 0.84, r * 0.84, col("#121315"), { occ: 0.5, seg: 24 });
  for (let i = -2; i <= 2; i++) m.box(F, 0, i * r * 0.28, 0.016, r * 0.8 * Math.sqrt(1 - (i * 0.28) ** 2), 0.003, 0.003, col("#2A2C30"), { occ: 0.6 });
}
const PARTS = {
  desk(m, o, { C }) {
    // (the outline is in plan (x, y); built in a frame whose u is x, v is y, w up)
    const Fd = frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    // (top and side colours by key: the desk's own unless given, as for a desk of two blocks)
    m.prism(Fd, o.outline.map(([x, y]) => [x, y]), o.z0, o.z1, C(o.top || "deskTop"), { side: C(o.side || "desk"), bevel: o.bevel ?? 0.025, occ: 0.6 });
  },
  hood(m, o, { C, screens, lights }) {
    const F = deskFrame(o.x, o.y, (o.z0 + o.z1) / 2, o.tilt), hh = (o.z1 - o.z0) / 2 / Math.cos(o.tilt * R);
    // (its face as a slab, the bezel dark; its top a cover sloping forward to the windscreen; the screens in its face)
    m.box(F, 0, 0, -o.depth / 2, o.w / 2, hh, o.depth / 2, C("bezel"), { side: C("desk"), bevel: 0.015, occ: 0.6, r: 0.03 });
    const t = at(F, 0, hh, 0);
    m.face([[t[0], o.y + o.w / 2, t[2]], [t[0], o.y - o.w / 2, t[2]], [t[0] + o.depth, o.y - o.w / 2, t[2] - 0.03], [t[0] + o.depth, o.y + o.w / 2, t[2] - 0.03]], C("desk"), { n: [0.08, 0, 1], occ: 0.65 });
    for (const [page, u, v, w, h] of o.screens || []) { screens.push({ page, F, x: u, y: v, z: 0.002, w, h }); lights.push([...at(F, u, v, 0.08), 0.6]); }
  },
  panel(m, o, { C, tiles, screens, lights }) {
    const F = deskFrame(o.x, o.y, o.z, o.tilt, o.turn), d = o.depth || 0.03;
    // (the grey face painted from the atlas, a light metal rim round it (or, rim given, the desk's own console: a deep
    // block in that colour); on it its display and controls)
    m.box(F, 0, 0, -d / 2 - 0.004, o.w / 2 + o.frame, o.h / 2 + o.frame, d / 2, C(o.rim || "rim"), { side: C(o.side || "desk"), occ: 0.6, m: o.rim ? 0 : 5, bevel: o.rim ? 0.012 : 0.004, r: 0.02 });
    m.box(F, 0, 0, 0, o.w / 2, o.h / 2, 0.002, C("panel"), { uv: uvRect(tiles[o.tile]), occ: 0.7, bevel: 0.001, r: 0.012 });
    for (const [kind, u, v, ...a] of o.items || []) {
      const Fi = frame(at(F, u, v, 0.002), F.u, F.v, F.w);
      if (kind === "screen") {
        const [page, w, h] = a;
        m.box(Fi, 0, 0, 0.002, w / 2 + 0.012, h / 2 + 0.012, 0.004, C("bezel"), { occ: 0.7, bevel: 0.002 });
        screens.push({ page, F: Fi, x: 0, y: 0, z: 0.0065, w, h }); lights.push([...at(Fi, 0, 0, 0.06), 0.4]);
      } else if (kind === "mushroom") {
        const [r, c, ring] = a;
        m.cyl(Fi, 0, 0, 0.0, 0.006, r * 1.6, r * 1.6, col(ring), { occ: 0.8, seg: 16 });
        m.cyl(Fi, 0, 0, 0.006, 0.02, r * 0.55, r * 0.55, C("bezel"), { occ: 0.8, seg: 10 });
        m.cyl(Fi, 0, 0, 0.02, 0.036, r, r * 0.85, col(c), { occ: 0.85, seg: 16, m: 5 });
      } else if (kind === "lamp") {
        const [r, c] = a;
        m.cyl(Fi, 0, 0, 0, 0.008, r * 1.35, r * 1.35, C("bezel"), { occ: 0.8, seg: 12 });
        m.cyl(Fi, 0, 0, 0.008, 0.012, r, r, col(c), { occ: 1, seg: 12, m: 4 });
      } else if (kind === "button") {
        // (an illuminated push button: its chrome ring, the lit cap)
        const [r, c] = a;
        m.cyl(Fi, 0, 0, 0, 0.006, r * 1.3, r * 1.3, col("#B9BDC2"), { occ: 0.8, seg: 12, m: 5 });
        m.cyl(Fi, 0, 0, 0.006, 0.01, r, r, col(c), { occ: 1, seg: 12, m: 4 });
      } else if (kind === "push") {
        // (an unlit round push button in its ring)
        const [r, c] = a;
        m.cyl(Fi, 0, 0, 0, 0.005, r * 1.35, r * 1.35, C("bezel"), { occ: 0.8, seg: 14 });
        m.cyl(Fi, 0, 0, 0.005, 0.011, r, r * 0.95, col(c), { occ: 0.9, seg: 14 });
      } else if (kind === "key") {
        // (a square key standing out of the panel, w by h, its cap lit or not)
        const [w, h, c, lit] = a;
        m.box(Fi, 0, 0, 0.005, w / 2 + 0.003, h / 2 + 0.003, 0.005, C("bezel"), { occ: 0.8, bevel: 0.002 });
        m.box(Fi, 0, 0, 0.012, w / 2, h / 2, 0.003, col(c), { occ: 0.9, bevel: 0.002, m: lit ? 4 : 0 });
      } else if (kind === "vent") {
        vent(m, Fi, a[0]);
      } else if (kind === "knob") {
        const [r] = a;
        m.cyl(Fi, 0, 0, 0, 0.004, r * 1.9, r * 1.9, col("#C9CCD0"), { occ: 0.8, seg: 14 });
        m.cyl(Fi, 0, 0, 0.004, 0.024, r, r * 0.9, C("bezel"), { occ: 0.8, seg: 12 });
        m.box(Fi, 0, 0, 0.026, r * 0.25, r * 0.95, 0.004, col("#E4E6E8"), { occ: 0.9 });
      }
    }
  },
  stick(m, o, { C }) {
    const b = [o.x, o.y, o.z], t = [o.x + 0.01, o.y, o.z + o.len];
    m.cyl(frame(b, [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, -0.02, 0.012, 0.035, 0.03, C("bezel"), { occ: 0.6, seg: 12 });
    m.tube([b, t], o.r, C("bezel"), { occ: 0.7, seg: 8 });
    m.cyl(frame(t, [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, -0.01, 0.03, o.knob, o.knob * 0.8, C("bezel"), { occ: 0.75, seg: 12, m: 5 });
  },
  armrest(m, o, { C }) {
    const F = frame([(o.x0 + o.x1) / 2, o.y, o.z], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    m.box(F, 0, 0, 0, (o.x1 - o.x0) / 2, 0.05, 0.035, C("trim"), { r: 0.03, bevel: 0.015, occ: 0.6 });
    if (o.box) {
      // (the button box at its front: six coloured buttons in two rows)
      const Fb = frame([o.x1 + 0.06, o.y, o.z + 0.04], [0, -1, 0], [1, 0, 0], [0, 0, 1]);
      m.box(Fb, 0, 0, -0.05, 0.065, 0.05, 0.05, C("bezel"), { r: 0.012, bevel: 0.006, occ: 0.6 });
      m.box(Fb, 0, 0, 0.0, 0.06, 0.045, 0.004, col("#B9BDC1"), { occ: 0.7, m: 5 });
      ["#EBD36A", "#E39AA5", "#9DD2E6", "#9EDB9B", "#E4B0D6", "#E6E2D2"].forEach((c, i) => m.cyl(Fb, (i % 3 - 1) * 0.036, (i < 3 ? 0.018 : -0.018), 0.004, 0.009, 0.011, 0.011, col(c), { occ: 0.85, seg: 12 }));
    }
  },
  wiper(m, o, { F }) {
    // (upright against the glass: two thin parallel arms and the blade beside them)
    const ws = F.ws, xAt = (z) => mix(ws.bot[0], ws.top[0], (z - ws.bot[1]) / (ws.top[1] - ws.bot[1])) + 0.035;
    for (const dy of [0, o.gap]) m.tube([[xAt(o.z0), o.y + dy, o.z0], [xAt(o.z1), o.y + dy, o.z1]], 0.0035, col("#101214"), { occ: 0.6, seg: 5 });
  },
  monitor(m, o, { C, screens }) {
    const F = frame([o.x, o.y, o.z], [0, -1, 0], [0, 0, 1], [-1, 0, 0]);
    m.box(F, 0, 0, 0, o.w / 2, o.h / 2, o.d / 2, C("bezel"), { r: 0.015, bevel: 0.008, occ: 0.6 });
    screens.push({ page: "mirror", F, x: 0, y: 0, z: o.d / 2 + 0.002, w: o.w * 0.86, h: o.h * 0.8 });
  },
  visor(m, o, { C, F }) {
    // (the moulded cover over the windscreen's top: a deep box across, its lower face darker)
    const Fv = frame([(o.x0 + o.x1) / 2, F.mid || 0, (o.z0 + F.ceil) / 2], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    m.box(Fv, 0, 0, 0, (o.x1 - o.x0) / 2, o.half, (F.ceil - o.z0) / 2, C("visor"), { side: C("visor"), bevel: 0.03, occ: 0.6, back: true });
    const Mv = F.mid || 0;
    m.face([[o.x1 - 0.02, Mv + o.half, o.z0 - 0.001], [o.x0 + 0.02, Mv + o.half, o.z0 - 0.001], [o.x0 + 0.02, Mv - o.half, o.z0 - 0.001], [o.x1 - 0.02, Mv - o.half, o.z0 - 0.001]], col("#7C8186"), { n: [0, 0, -1], occ: 0.5 });
  },
  dome(m, o, { F, lights }) {
    m.cyl(frame([o.x, o.y, F.ceil - 0.001], [1, 0, 0], [0, 1, 0], [0, 0, -1]), 0, 0, 0, 0.015, o.r, o.r * 0.9, col("#EEF0F0"), { occ: 1, seg: 18, m: 4 });
    lights.push([o.x, o.y, F.ceil - 0.05, 0.3]);
  },
  blind(m, o, { F }) {
    // (the roller blind half down over the windscreen's top: its box under the ceiling, the dark mesh a hand's breadth
    // inside the glass, following the glass's rake and bow)
    const ws = F.ws, steps = 6;
    const xAt = (y, z) => {
      const kb = clamp(Math.abs(y) / ws.halfBot, 0, 1), kt = clamp(Math.abs(y) / ws.halfTop, 0, 1), f = (z - ws.bot[1]) / (ws.top[1] - ws.bot[1]);
      return mix(ws.bot[0] - ws.bow * kb * kb, ws.top[0] - ws.bow * kt * kt, f) - 0.06;
    };
    const z1 = ws.top[1] - 0.02, z0 = z1 - o.down, half = ws.halfTop - 0.04;
    for (let i = 0; i < steps; i++) {
      const ya = mix(half, -half, i / steps), yb = mix(half, -half, (i + 1) / steps);
      m.face([[xAt(ya, z0), ya, z0], [xAt(yb, z0), yb, z0], [xAt(yb, z1), yb, z1], [xAt(ya, z1), ya, z1]], col("#34373B"), { occ: 0.6 });
    }
    m.box(frame([xAt(0, z1) - 0.03, 0, z1 + 0.03], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, 0, 0.04, half + 0.02, 0.035, col("#5C5F63"), { r: 0.03, bevel: 0.01, occ: 0.6 });
    m.box(frame([xAt(0, z0) - 0.005, 0, z0], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, 0, 0.012, half, 0.01, col("#202225"), { occ: 0.6 });
  },
  mirror(m, o, { C }) {
    // (the mirror at the windscreen's top corner: a dark rounded frame, its glass a pale grey)
    const F = frame([o.x, o.y, o.z], [0, -1, 0], [0, 0, 1], [-1, 0.25, 0]);
    m.box(F, 0, 0, 0, o.w / 2, o.h / 2, 0.015, C("bezel"), { r: 0.04, bevel: 0.008, occ: 0.6 });
    m.box(F, 0, 0, 0.016, o.w / 2 - 0.01, o.h / 2 - 0.01, 0.002, col("#8D949B"), { r: 0.035, occ: 0.8, m: 5 });
    m.tube([at(F, o.w * 0.3, o.h / 2, 0), [o.x + 0.06, o.y - o.w * 0.3, o.z + 0.16]], 0.008, C("bezel"), { occ: 0.6, seg: 5 });
  },
  wallPanel(m, o, { C, tiles, F }) {
    const y = (F.mid || 0) + o.side * F.wall, s = o.side, d = o.depth || 0.015;
    const Fw = frame([(o.x0 + o.x1) / 2, y - s * d, (o.z0 + o.z1) / 2], [s > 0 ? -1 : 1, 0, 0], [0, 0, 1], [0, -s, 0]);
    m.box(Fw, 0, 0, -d / 2, (o.x0 - o.x1) / 2 * -1, (o.z1 - o.z0) / 2, d / 2, C("panel"), { uv: uvRect(tiles[o.tile]), side: C("trim"), occ: 0.55, bevel: 0.004 });
  },
  door(m, o, { C, F }) {
    // (the door to the passengers in the back wall: a frame, its panel a little darker, a small window)
    const x = F.rear + 0.005, y0 = o.y + o.w / 2, y1 = o.y - o.w / 2;
    m.face([[x, y0, F.floor], [x, y0, o.z1], [x, y1, o.z1], [x, y1, F.floor]], col("#AEB2B6"), { n: [1, 0, 0], occ: 0.45 });
    m.face([[x + 0.002, y0 - 0.15, 0.0], [x + 0.002, y0 - 0.15, 0.3], [x + 0.002, y1 + 0.15, 0.3], [x + 0.002, y1 + 0.15, 0.0]], C("seal"), { n: [1, 0, 0], occ: 0.4 });
    m.box(frame([x + 0.03, y1 + 0.08, -0.45], [0, -1, 0], [0, 0, 1], [1, 0, 0]), 0, 0, 0, 0.012, 0.08, 0.02, col("#8A8F94"), { m: 5, occ: 0.6 });
  },
  // a lining: the lower walls (and the back wall) panelled in the desk's colour, a block standing out from the wall
  lining(m, o, { C, F }) {
    const c = C(o.c || "desk"), d = o.depth || 0.03;
    for (const s of o.sides || []) m.box(frame([(o.x0 + o.x1) / 2, (F.mid || 0) + s * (F.wall - d / 2), (o.z0 + o.z1) / 2], [1, 0, 0], [0, 0, 1], [0, -s, 0]), 0, 0, 0, (o.x1 - o.x0) / 2, (o.z1 - o.z0) / 2, d / 2, c, { occ: 0.5, bevel: 0.006 });
    if (o.back) m.box(frame([F.rear + d / 2, F.mid || 0, (F.floor + o.backTop) / 2], [0, -1, 0], [0, 0, 1], [1, 0, 0]), 0, 0, 0, F.wall, (o.backTop - F.floor) / 2, d / 2, c, { occ: 0.45, bevel: 0.006 });
  },
  // a block in the cab's own frame: x, y, z its ranges, c its colour (a key of the family's), or glass
  box(m, o, { C }) {
    const [x0, x1] = o.x, [y0, y1] = o.y, [z0, z1] = o.z, F = frame([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    m.box(F, 0, 0, 0, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2, o.glass ? [0, 0, 0] : C(o.c || "wall"), o.glass ? { m: 3 } : { occ: o.occ ?? 0.55, bevel: o.bevel ?? 0.004 });
  },
  // a round air vent standing alone, facing the eye
  vent(m, o) {
    const w = norm(mul(o.at, -1)), u = norm(cross(w, [0, 0, 1])), v = cross(w, u);
    vent(m, frame(o.at, u, v, w), o.r);
  },
  // the steering wheel: its rim a ring of the given outer radius r round the middle c in the plane whose normal is n
  // (toward the driver), four spokes (two across, two down in a V), the hub's padded cover, the column under it
  wheel(m, o) {
    const n = norm(o.n), u = norm(cross([0, 0, 1], n)), v = cross(n, u), Fw = frame(o.c, u, v, n), rc = o.r - o.t, ring = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * 2 * Math.PI; ring.push(at(Fw, Math.cos(a) * rc, Math.sin(a) * rc, 0)); }
    const dark = col("#1C1D20");
    m.tube(ring, o.t, dark, { occ: 0.7, seg: 8 });
    for (const a of [0, 180, 235, 305]) {
      const c = Math.cos(a * R), s = Math.sin(a * R);
      m.tube([at(Fw, c * 0.06, s * 0.06, -0.03), at(Fw, c * (rc - 0.01), s * (rc - 0.01), 0)], a < 200 ? 0.016 : 0.012, dark, { occ: 0.65, seg: 6 });
    }
    // (the hub: a padded cover a little below the rim's plane, button pads either side of it)
    m.box(Fw, 0, -0.01, -0.035, 0.085, 0.075, 0.03, col("#202124"), { r: 0.05, bevel: 0.02, occ: 0.6 });
    for (const sx of [1, -1]) m.box(Fw, sx * 0.12, 0.005, -0.01, 0.035, 0.03, 0.008, col("#2B2D31"), { r: 0.012, bevel: 0.004, occ: 0.7 });
    // (the column: from under the hub down and forward into the dash)
    const c0 = at(Fw, 0, 0, -0.07), c1 = add(c0, mul(n, -0.42));
    m.tube([c0, c1], 0.045, col("#25272B"), { occ: 0.5, seg: 10 });
  },
  // a bar along a side wall (the sliding pane's frame), at height z, h high
  rail(m, o, { F, C }) {
    const y = (F.mid || 0) + o.side * (F.wall - 0.02);
    m.box(frame([(o.x0 + o.x1) / 2, y, o.z], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, 0, (o.x1 - o.x0) / 2, 0.025, o.h / 2, C("post"), { occ: 0.6, bevel: 0.004 });
  },
  // the ticket validator on its yellow pole: a blue box, its slot and a green lamp
  validator(m, o, { F }) {
    m.tube([[o.x, o.y, F.floor], [o.x, o.y, F.ceil]], 0.018, col("#F2C21A"), { occ: 0.85, m: 5, seg: 8 });
    const Fv = frame([o.x + 0.06, o.y, o.z], [0, 1, 0], [0, 0, 1], [1, 0, 0]);
    m.box(Fv, 0, 0, 0, 0.06, 0.1, 0.045, col("#1F4FA8"), { r: 0.02, bevel: 0.008, occ: 0.6 });
    m.box(Fv, 0, -0.03, 0.046, 0.035, 0.004, 0.002, col("#0C0D0F"), { occ: 0.6 });
    m.cyl(Fv, 0, 0.055, 0.045, 0.05, 0.008, 0.008, col("#3CD070"), { occ: 1, seg: 10, m: 4 });
  },
  // an outside mirror: its arm from the roof's corner, the dark head, the glass toward the driver showing the street
  // behind (the camera monitor's soft picture)
  extMirror(m, o, { screens }) {
    const top = [o.x, o.y, o.z1], dark = col("#141517");
    m.tube([o.root, [mix(o.root[0], o.x, 0.6), mix(o.root[1], o.y, 0.6), o.root[2] + 0.04], top], 0.022, dark, { occ: 0.6, seg: 6 });
    const F = frame([o.x, o.y, (o.z0 + o.z1) / 2], [0, -1, 0], [0, 0, 1], [-1, 0, 0]), hw = 0.11, hh = (o.z1 - o.z0) / 2;
    m.box(F, 0, 0, 0.04, hw + 0.015, hh + 0.015, 0.05, dark, { r: 0.03, bevel: 0.01, occ: 0.6 });
    screens.push({ page: "mirror", F, x: 0, y: 0, z: 0.092, w: hw * 2, h: hh * 2 });
  },
  // a pedal on the floor (the dead man's pedal): a ribbed grey plate, raised at its back
  pedal(m, o, { F }) {
    const t = 18 * R, Fp = frame([o.x, o.y, (o.z ?? F.floor) + 0.05], [Math.cos(t), 0, -Math.sin(t)], [0, 1, 0], [Math.sin(t), 0, Math.cos(t)]);
    m.box(Fp, 0, 0, 0, 0.13, o.w / 2, 0.02, col("#8C9095"), { occ: 0.4, bevel: 0.006, m: 5 });
    for (let i = -3; i <= 3; i++) m.box(Fp, i * 0.034, 0, 0.022, 0.006, o.w / 2 - 0.01, 0.004, col("#6E7378"), { occ: 0.4 });
  },
  // a bar or a lead along points (a wiper's arm, a microphone's gooseneck with its head)
  rod(m, o) {
    const c = col(o.c || "#151618"), p = o.path;
    m.tube(p, o.r, c, { occ: 0.6, seg: 6 });
    if (o.tip) m.tube([p.at(-1), add(p.at(-1), mul(norm(sub(p.at(-1), p.at(-2))), o.tip))], o.r * 2.2, c, { occ: 0.6, seg: 8 });
  },
  seat(m, o) {
    const c = col(o.c), Fs = frame([o.x, o.y, o.z], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    // (cushion, backrest leaning back, headrest; the column under it)
    m.box(Fs, 0.05, 0, 0, 0.25, 0.25, 0.06, c, { r: 0.06, bevel: 0.03, occ: 0.5, m: 6 });
    const lean = 12 * R, Fb = frame([o.x - 0.2, o.y, o.z + 0.36], [Math.cos(lean), 0, Math.sin(lean)], [0, 1, 0], [-Math.sin(lean), 0, Math.cos(lean)]);
    m.box(frame(Fb.o, Fb.w, Fb.v, Fb.u), 0, 0, 0, 0.3, 0.24, 0.06, c, { r: 0.08, bevel: 0.03, occ: 0.5, m: 6 });
    // (the headrest a cushion, or (ULF) an upright ring over the backrest, open in its middle)
    if (o.ring) { const hc = at(Fb, -0.02, 0, 0.47), ring = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * 2 * Math.PI; ring.push([hc[0], hc[1] + Math.cos(a) * 0.09, hc[2] + Math.sin(a) * 0.15]); } m.tube(ring, 0.02, col("#7E8186"), { occ: 0.6, seg: 6 }); }
    else m.box(frame(at(Fb, -0.08, 0, 0.42), Fb.w, Fb.v, Fb.u), 0, 0, 0, 0.11, 0.15, 0.05, c, { r: 0.05, bevel: 0.025, occ: 0.5, m: 6 });
    m.cyl(frame([o.x, o.y, o.z - 0.06], [1, 0, 0], [0, 1, 0], [0, 0, -1]), 0, 0, 0, 0.4, 0.05, 0.06, col("#1C1E21"), { occ: 0.3, seg: 10 });
  },
};

/* ---------- the passenger room: every module of the vehicle its own section, built in its own frame (x forward from
   the module's middle, y left, z up from the floor), so that each can be turned and placed as the vehicle bends (see
   site/cabs.mjs). Per section its range of the triangles. The door leaves are material 7: the shader slides them by
   the doors' opening along x by their texture's u (metres, open). The displays' pages placed by uvOf(page) ---------- */
export function buildRoom(F, parts, { uvOf }) {
  const I = F.inside, m = new Mesh(), C = (k) => col(I.c[k] || k), sections = [];
  const W = I.wall, Hc = I.height, [w0, w1] = I.win, A = I.aisle;
  const box = (x0, x1, y0, y1, z0, z1, c, o = {}) => m.box(frame([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, 0, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2, c, { bevel: 0, occ: 0.8, ...o });
  const pole = (x, y, z0 = 0, z1 = Hc) => m.tube([[x, y, z0], [x, y, z1]], 0.018, C("pole"), { occ: 0.9, m: 5, seg: 6 });
  parts.forEach((pt, k) => {
    // (a module's layout: by its place in the list, or, where the family has several lengths (the ULF A and B), by
    // its role: the first, the middle ones, the last)
    const M = typeof I.modules === "function" ? I.modules(k, parts.length, pt.len, parts) : I.modules[Math.min(k, I.modules.length - 1)], L = pt.len, h = L / 2, first = m.ix.length;
    // (a locomotive: no room, its section empty)
    if (M.none) { sections.push({ first, count: 0, len: L }); return; }
    const ax = (a) => a - h;   // (a module's distance from its back to x from its middle)
    const front = M.front != null ? ax(M.front) : h, back = M.back != null ? ax(M.back) : -h;   // (a cab at the module's back end too: the last car of a train turned round)
    // (floor and ceiling, the light strips over the windows)
    m.face([[front, W, 0], [back, W, 0], [back, -W, 0], [front, -W, 0]], C("floor"), { n: [0, 0, 1], occ: 0.5 });
    m.face([[front, -W, Hc], [back, -W, Hc], [back, W, Hc], [front, W, Hc]], C("ceil"), { n: [0, 0, -1], occ: 0.7 });
    for (const s of [1, -1]) m.face([[front, s * 0.62, Hc - 0.005], [back, s * 0.62, Hc - 0.005], [back, s * 0.5, Hc - 0.005], [front, s * 0.5, Hc - 0.005]], col("#FFFFFF"), { n: [0, 0, -1], m: 4 });
    // (the walls: under and over the window band, the posts between the panes every 1.6 m or so; on the right the
    // doors' openings the full height, their leaves sliding apart)
    // (the doors: on the right, or on both sides (I.doorsBoth: the U-Bahn, whose platforms lie either side); I.doorW wide)
    const dw = (I.doorW ?? 1.3) / 2, doors = (M.doors || []).map((a) => [ax(a) - dw, ax(a) + dw]);
    for (const s of [1, -1]) {
      const y = s * W, ds = s < 0 || I.doorsBoth ? doors : [];
      const xs = [back, ...ds.flat(), front].sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1], isDoor = ds.some(([d0, d1]) => Math.abs(d0 - a) < 1e-6 && Math.abs(d1 - b) < 1e-6);
        if (isDoor) {
          // (the door: its frame over it, two leaves, each a panel below and a glazed frame above)
          m.face([[a, y, 2.1], [b, y, 2.1], [b, y, Hc], [a, y, Hc]], C("wall"), { n: [0, -s, 0], occ: 0.6 });
          for (const [l0, l1, dir] of [[a, (a + b) / 2, -1], [(a + b) / 2, b, 1]]) {
            const u = dir * (dw - 0.03), yy = y - s * 0.02;
            const leaf = (x0, x1, z0, z1) => m.face([[x0, yy, z0], [x1, yy, z0], [x1, yy, z1], [x0, yy, z1]], C("door"), { n: [0, -s, 0], occ: 0.7, m: 7, uv: [[u, 0], [u, 0], [u, 0], [u, 0]] });
            leaf(l0, l1, 0, 0.95); leaf(l0, l0 + 0.06, 0.95, 2.1); leaf(l1 - 0.06, l1, 0.95, 2.1); leaf(l0, l1, 2.04, 2.1);
          }
          continue;
        }
        m.face([[a, y, 0], [b, y, 0], [b, y, w0], [a, y, w0]], C("wall"), { n: [0, -s, 0], occ: 0.6 });
        m.face([[a, y, w1], [b, y, w1], [b, y, Hc], [a, y, Hc]], C(I.c.upper ? "upper" : "wall"), { n: [0, -s, 0], occ: 0.7 });
        const n = Math.max(1, Math.round((b - a) / 1.6));
        // (the posts and the sill in the wall's colour, or c.winPost where the family has one: the E2's cream posts over ochre walls)
        const pc = C(I.c.winPost ? "winPost" : "wall");
        for (let j = 0; j <= n; j++) { const x = a + ((b - a) * j) / n; box(x - 0.05, x + 0.05, y, y - s * 0.05, w0, w1, pc, { occ: 0.6 }); }
        box(a, b, y, y - s * 0.07, w0 - 0.03, w0, pc, { occ: 0.7 });
      }
    }
    // (the seats: bays of two rows facing each other, about 1.7 m long, two abreast on the left and one on the right;
    // a yellow pole at each bay's aisle side; I.poles "doors": the poles at the doors only)
    // (First class (M.first): the family's seat1 and shell1, one abreast on the left; a head cover (c.head) on the
    // backrest's top; long-distance seats' backs higher (I.backTop))
    const seatRow = (x, y0, y1, facing) => {
      const c = C(M.first && I.c.seat1 ? "seat1" : "seat"), sh = C(M.first && I.c.shell1 ? "shell1" : "shell"), e = 0.02 * Math.sign(y1 - y0), xb = x - facing * 0.22, bt = I.backTop ?? 1.08;
      box(x - 0.22, x + 0.22, y0, y1, 0.0, 0.38, sh, { occ: 0.4 });
      box(x - 0.23, x + 0.23, y0 + e, y1 - e, 0.38, 0.46, c, { occ: 0.8, m: 6 });
      box(xb - 0.04, xb + 0.04, y0, y1, 0.46, bt, sh, { occ: 0.6 });
      box(xb + facing * 0.04, xb + facing * 0.08, y0 + e, y1 - e, 0.5, bt - 0.06, c, { occ: 0.8, m: 6 });
      if (I.c.head) box(xb + facing * 0.08, xb + facing * 0.095, y0 + 3 * e, y1 - 3 * e, bt - 0.3, bt - 0.08, C("head"), { occ: 0.85, m: 6 });
    };
    // (the stop button on a pole, at hand height toward the aisle: a dark red oval)
    const stopBtn = (x, y) => { if (I.stopButtons) m.box(frame([x, y - Math.sign(y) * 0.03, 1.25], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 0, 0, 0, 0.035, 0.03, 0.05, col("#6E1418"), { r: 0.025, bevel: 0.01, occ: 0.8 }); };
    const facing = M.facing ?? I.facing;
    for (const [list, y0, y1] of [[M.seatsL, W - 0.05, M.first ? W - 0.62 : A], [M.seatsR, -W + 0.05, -(I.aisleR ?? A + 0.06)]]) for (const [a0, a1] of list || []) {
      const x0 = ax(a0), x1 = ax(a1);
      if (facing === "forward") {
        // (rows one behind the other, all facing forward, a pole at every second row's aisle side)
        const n = Math.max(1, Math.floor((x1 - x0) / I.pitch));
        for (let j = 0; j < n; j++) {
          const xr = x0 + (j + 0.5) * ((x1 - x0) / n);
          seatRow(xr, y0, y1, 1);
          if (j % 2 === 0 && I.poles !== false && I.poles !== "doors") { const py = y1 - Math.sign(y1) * 0.04; pole(xr - 0.3, py); stopBtn(xr - 0.3, py); }
        }
        continue;
      }
      const n = Math.max(1, Math.floor((x1 - x0) / 1.7)), bay = (x1 - x0) / n;
      for (let j = 0; j < n; j++) {
        const b0 = x0 + j * bay, b1 = b0 + bay;
        // (a run too short for a facing pair (under 1.5 m): one row, facing forward)
        seatRow(b0 + 0.3, y0, y1, 1); if (bay >= 1.5) seatRow(b1 - 0.3, y0, y1, -1);
        // (a table between the two rows (M.tables), else a pole at the aisle)
        if (M.tables && bay >= 1.5) box(b0 + 0.62, b1 - 0.62, y0 - Math.sign(y0) * 0.02, y1, 0.7, 0.74, C("table"), { occ: 0.8 });
        else if (I.poles !== false && I.poles !== "doors") pole((b0 + b1) / 2, y1 - Math.sign(y1) * 0.04);
      }
    }
    for (const [d0, d1] of doors) for (const s of I.doorsBoth ? [1, -1] : [-1]) {
      if (I.poles !== false) { pole(d0 - 0.08, s * (W - 0.12)); pole(d1 + 0.08, s * (W - 0.12)); stopBtn(d0 - 0.08, s * (W - 0.12)); }
      // (a ticket validator on the door's front pole: a blue box, a green lamp)
      if (M.validators) { const Fv = frame([d1 + 0.08, s * (W - 0.12) + s * 0.07, 1.2], [1, 0, 0], [0, 0, 1], [0, s, 0]); m.box(Fv, 0, 0, 0, 0.06, 0.1, 0.045, col("#1F4FA8"), { r: 0.02, bevel: 0.008, occ: 0.7 }); m.cyl(Fv, 0, 0.055, -0.05, -0.045, 0.008, 0.008, col("#3CD070"), { occ: 1, seg: 10, m: 4 }); }
    }
    // (the rails along the ceiling, a hand strap every 0.6 m)
    if (I.straps !== false) for (const s of [1, -1]) {
      m.tube([[back, s * 0.42, Hc - 0.12], [front, s * 0.42, Hc - 0.12]], 0.016, C("pole"), { occ: 0.9, m: 5, seg: 6 });
      for (let x = back + 0.3; x < front - 0.2; x += 0.6) box(x - 0.015, x + 0.015, s * 0.42 - 0.012, s * 0.42 + 0.012, Hc - 0.36, Hc - 0.13, C("strap"), { occ: 0.8 });
    }
    // (the luggage racks over the windows, I.racks [height, depth]: a shelf along each wall where the seats are, its
    // glass front edge a light bar; the shelf c.rack (else the poles' colour), its edge c.rackEdge where the family has one)
    if (I.racks) for (const s of [1, -1]) for (const [a0, a1] of (s > 0 ? M.seatsL : M.seatsR) || []) {
      const [rz, rd] = I.racks;
      box(ax(a0), ax(a1), s * W, s * (W - rd), rz, rz + 0.025, C(I.c.rack ? "rack" : "pole"), { occ: 0.8 });
      box(ax(a0), ax(a1), s * (W - rd), s * (W - rd - 0.02), rz + 0.025, rz + 0.1, col(I.c.rackEdge || "#E8EEF0"), { occ: 0.9, m: I.c.rackEdge ? 0 : 5 });
    }
    // (a bar's counter along the left (the restaurant car), M.bar [from, to])
    if (M.bar) box(ax(M.bar[0]), ax(M.bar[1]), W, W - 0.6, 0, 1.05, C("shell"), { occ: 0.6 });
    // (compartments along one wall, the corridor along the other (M.compartments [[from, to, seats], ...], M.corridor
    // 1 left or -1 right, I.corridor its width): a glass wall to the corridor with its sliding door's opening, glass
    // partitions over a low panel between them, the seats over a table: four (two facing two), three (two facing one
    // at the window), one (at the window, facing the table). The partitions' glass is material 3, their frames dark)
    if (M.compartments) {
      const s = M.corridor || -1, cw = I.corridor ?? 0.75, yW = -s * W, yc = s * (W - cw), Y = (t) => yW + (yc - yW) * t, fr = col("#3A3D41");
      const ends = new Set();
      for (const [a0, a1, n] of M.compartments) {
        const x0 = ax(a0), x1 = ax(a1);
        // (the seats: a row at each end facing the middle; the single one's at the back only)
        const row = (x, f, two) => { if (two) { seatRow(x, Y(0.03), Y(0.48), f); seatRow(x, Y(0.52), Y(0.97), f); } else seatRow(x, Y(0.03), Y(0.5), f); };
        row(x0 + 0.3, 1, n >= 3);
        if (n >= 3) row(x1 - 0.3, -1, n === 4);
        box(n === 1 ? x0 + 0.6 : x0 + 0.62, n === 1 ? x1 - 0.12 : x1 - 0.62, Y(0.01), Y(n === 4 ? 0.9 : 0.55), 0.7, 0.74, C("table"), { occ: 0.8 });
        // (the wall to the corridor: frames at its ends and either side of the door (0.65 m, at the compartment's middle),
        // glass between them, a panel over 2.05 m)
        const dm = (x0 + x1) / 2, d0 = dm - 0.33, d1 = dm + 0.33;
        for (const x of [x0, d0, d1, x1]) box(x - 0.025, x + 0.025, yc - 0.025, yc + 0.025, 0, 2.05, fr, { occ: 0.7 });
        box(x0, x1, yc - 0.02, yc + 0.02, 2.05, Hc, C("portal"), { occ: 0.6 });
        for (const [g0, g1] of [[x0, d0], [d1, x1]]) {
          box(g0, g1, yc - 0.015, yc + 0.015, 0, 0.12, fr, { occ: 0.6 });
          m.face([[g0, yc, 0.12], [g1, yc, 0.12], [g1, yc, 2.05], [g0, yc, 2.05]], [0, 0, 0], { n: [0, s, 0], m: 3 });
        }
        // (the partitions: at both ends, once each where two compartments meet)
        for (const x of [x0, x1]) {
          const kx = Math.round(x * 100);
          if (ends.has(kx)) continue; ends.add(kx);
          box(x - 0.03, x + 0.03, yW, yc, 0, 0.9, C("shell1"), { occ: 0.55 });
          box(x - 0.02, x + 0.02, yW, yc, 2.05, Hc, C("portal"), { occ: 0.6 });
          box(x - 0.025, x + 0.025, yW, yc, 0.9, 0.95, fr, { occ: 0.7 });
          m.face([[x, yW, 0.95], [x, yc, 0.95], [x, yc, 2.05], [x, yW, 2.05]], [0, 0, 0], { n: [1, 0, 0], m: 3 });
        }
      }
    }
    // (the ends: the cab's bulkhead with its door's window at the front of the first, the back wall of the last;
    // between two modules the joint's portal, a frame round the gangway)
    if (M.front != null && M.cab) {
      // (a bus: the windscreen open over the dash, the destination display's box over it, the driver's place behind
      // its partition on the left, the dash across)
      box(front - 0.55, front, -W, W, 0, 0.72, col("#3A3D42"), { occ: 0.5 });
      box(front - 0.4, front, -W, W, 2.0, Hc, C("ceil"), { occ: 0.6 });
      box(front - 2.18, front - 2.14, 0.05, W, 0, 1.1, C("portal"), { occ: 0.55 });
      box(front - 2.17, front - 2.15, 0.05, W, 1.1, 1.9, [0, 0, 0], { m: 3 });
      box(front - 2.2, front - 2.12, 0.02, 0.08, 0, 1.94, col("#1B1D20"), { occ: 0.6 });
      box(front - 1.6, front - 1.0, 0.15, 0.9, 0.3, 0.86, col("#2F3237"), { occ: 0.5 });
    } else if (M.front != null) { m.face([[front, W, 0], [front, -W, 0], [front, -W, Hc], [front, W, Hc]], C("portal"), { n: [-1, 0, 0], occ: 0.5 }); box(front - 0.02, front, -0.25, 0.25, 0.95, 1.7, col("#1C2024"), { occ: 0.5 }); }
    // (the last module's back wall, or a cab's bulkhead at its back: a unit coupled to another ends there)
    if (k === parts.length - 1 || M.back != null) m.face([[back, W, 0], [back, W, Hc], [back, -W, Hc], [back, -W, 0]], C("portal"), { n: [1, 0, 0], occ: 0.5 });
    // (the frame's opening: 1.44 by 2.05 m, or the gangway's own where it says so (fit))
    const fh = I.gangway?.fit ? I.gangway.half : 0.72, fz = I.gangway?.fit ? I.gangway.h : 2.05;
    for (const [x, end] of [[back, k > 0 && (M.back == null || k === parts.length - 1) && !I.gangway?.halves], [front, k < parts.length - 1 && M.front == null && !I.gangway?.halves]]) if (end) {
      box(x - 0.04, x + 0.04, fh, W, 0, Hc, C("portal"), { occ: 0.5 }); box(x - 0.04, x + 0.04, -W, -fh, 0, Hc, C("portal"), { occ: 0.5 });
      box(x - 0.04, x + 0.04, -fh, fh, fz, Hc, C("portal"), { occ: 0.5 });
    }
    // (the gangway behind it to the next module, over the gap the exterior model leaves (Flexity 0.5 m, the ULF's
    // 0.66 m between its modules' ends): floor, walls and ceiling across it, so the street does not show through the
    // joint. A ULF's portal is a block the full width: its opening narrow over the wheel housings at the foot, wide at the
    // shoulders, rounded into the lintel (profile: [z, half width] from the floor up), its end faces out to the walls
    // with a dark rubber edge round the opening and a yellow pole at each side
    const G = I.gangway, gap = pt.gap || 0, gapF = k > 0 ? parts[k - 1].gap || 0 : 0;
    if (G?.halves) {
      // (behind this module the half toward the next, before it the half toward the one in front; each 0.35 m longer
      // than half the gap, so that in a bend they overlap instead of opening)
      const half = G.half ?? W, top = G.h ?? Hc, wc = C(G.wall || "wall");
      for (const [x0, x1, on, g] of [[back - gap / 2 - 0.35, back + 0.02, k < parts.length - 1, gap], [front - 0.02, front + gapF / 2 + 0.35, k > 0, gapF]]) {
        if (!on || g < 0.05) continue;
        m.face([[x1, half, 0.005], [x0, half, 0.005], [x0, -half, 0.005], [x1, -half, 0.005]], col(G.turntable || "#6C7075"), { n: [0, 0, 1], occ: 0.5 });
        m.face([[x1, -half, top], [x0, -half, top], [x0, half, top], [x1, half, top]], C(G.ceil || "ceil"), { n: [0, 0, -1], occ: 0.5 });
        for (const s of [1, -1]) {
          m.face([[x0, s * half, 0], [x1, s * half, 0], [x1, s * half, top], [x0, s * half, top]], wc, { n: [0, -s, 0], occ: 0.5 });
          // (the bellows' folds: dark ribs across the wall and the ceiling)
          for (let x = x0 + 0.06; x < x1; x += 0.12) box(x - 0.015, x + 0.015, s * half, s * (half - 0.03), 0, top, col("#141517"), { occ: 0.5 });
        }
        // (the ends of the sections round the opening: the wall from the bellows out to the side walls and down from
        // the ceiling)
        const xe = x0 > back - 0.1 ? x0 : x1;
        if (W > half + 0.01) for (const s of [1, -1]) box(xe - 0.03, xe + 0.03, s * half, s * W, 0, Hc, C("portal"), { occ: 0.5 });
        if (Hc > top + 0.01) box(xe - 0.03, xe + 0.03, -W, W, top, Hc, C("portal"), { occ: 0.5 });
      }
    } else if (G && k < parts.length - 1 && gap > 0.05 && M.back == null) {
      const g0 = back - gap - 0.02, g1 = back + 0.02, prof = G.profile || [[0, G.half ?? W], [G.h ?? Hc, G.half ?? W]];
      const [top, ht] = prof[prof.length - 1], wc = C(G.wall || "wall");
      m.face([[g1, prof[0][1], 0], [g0, prof[0][1], 0], [g0, -prof[0][1], 0], [g1, -prof[0][1], 0]], C("floor"), { n: [0, 0, 1], occ: 0.45 });
      m.face([[g1, -ht, top], [g0, -ht, top], [g0, ht, top], [g1, ht, top]], C(G.ceil || "ceil"), { n: [0, 0, -1], occ: 0.6 });
      for (const s of [1, -1]) for (let i = 0; i + 1 < prof.length; i++) {
        const [za, ha] = prof[i], [zb, hb] = prof[i + 1];
        m.face([[g0, s * ha, za], [g1, s * ha, za], [g1, s * hb, zb], [g0, s * hb, zb]], wc, { n: norm([0, -s, (ha - hb) * s * s / Math.max(0.05, zb - za)]), occ: 0.55 });
        if (G.profile) for (const x of [g0, g1]) m.face([[x, s * ha, za], [x, s * W, za], [x, s * W, zb], [x, s * hb, zb]], wc, { n: [x === g0 ? -1 : 1, 0, 0], occ: 0.6 });
      }
      if (G.profile) for (const x of [g0, g1]) {
        const out = x === g0 ? -1 : 1;
        m.face([[x, W, top], [x, -W, top], [x, -W, Hc], [x, W, Hc]], wc, { n: [out, 0, 0], occ: 0.6 });
        for (let i = 0; i + 1 < prof.length; i++) for (const s of [1, -1]) m.tube([[x + out * 0.005, s * prof[i][1], prof[i][0]], [x + out * 0.005, s * prof[i + 1][1], prof[i + 1][0]]], 0.014, col("#1E2023"), { occ: 0.6, seg: 4 });
        if (G.poles) for (const s of [1, -1]) pole(x + out * 0.05, s * G.poles[2], G.poles[0], G.poles[1]);
      }
      // (a single seat against the right-hand side of the portal, facing forward into the module in front)
      if (G.seat) { const sx = g1 + 0.24; box(sx - 0.22, sx + 0.22, -W + 0.05, -W + 0.5, 0, 0.42, C("shell"), { occ: 0.45 }); box(sx - 0.23, sx + 0.21, -W + 0.07, -W + 0.48, 0.42, 0.49, C("seat"), { occ: 0.8, m: 6 }); box(g1, g1 + 0.06, -W + 0.07, -W + 0.48, 0.49, 1.05, C("seat"), { occ: 0.8, m: 6 }); }
    }
    // (the passenger display hanging from the ceiling: both faces show the page)
    if (M.screen != null) {
      const x = ax(M.screen), uv = uvOf(I.page || "pax");
      box(x - 0.03, x + 0.03, -0.36, 0.36, Hc - 0.32, Hc - 0.08, col("#2A2E33"), { occ: 0.6 });
      for (const s of [1, -1]) m.face([[x + s * 0.032, -s * 0.33, Hc - 0.3], [x + s * 0.032, s * 0.33, Hc - 0.3], [x + s * 0.032, s * 0.33, Hc - 0.1], [x + s * 0.032, -s * 0.33, Hc - 0.1]], [0, 0, 0], { n: [s, 0, 0], m: 2, uv: [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] });
    }
    sections.push({ first, count: m.ix.length - first, len: L });
  });
  return { mesh: m, sections };
}
