// Austria's trains as models (for site/vehicles.mjs, which hands its shape tools over: define()), at their real size
// after the makers' and ÖBB's data (docs/vehicles.md, "Trains": the sizes, door places, liveries and the sources; the
// design in Bogen, file "tiny vienna", page "Züge"). Built like the trams and the U-Bahn: per car its cross-section in
// bands of paint and glass swept along its length, its doors cut in, its noses, bogies, pantographs and roof gear.
// A car is drawn from its back (a = 0) to its front (a = its length), its length that over its couplers less the gap
// to the next car. Liveries are colour zones only, no logos: c1 the body, c2 the roof (and a light band), c3 the doors
// (and a third band); ÖBB's red is the shader's fixed red line colour (MT.REDL), so a white and red train keeps a
// grey roof.

export function define(K) {
  const { MT, rgb, shape, both, part, body, box, bogie, pantograph, joint, sideSign, tank } = K;
  const T = {};
  // between two cars the gangway's bellows; between a locomotive and its first car the buffers and coupling
  const GANG = shape("rlGang", (G) => joint(G, 0.6, 2.3, 1.0, 3.7));
  const GANG_LOW = shape("rlGangLow", (G) => joint(G, 0.6, 2.3, 0.55, 3.6));
  const GANG_DD = shape("rlGangDd", (G) => joint(G, 0.6, 2.3, 0.5, 4.3));
  const BUFFER = shape("rlBuf", (G) => { joint(G, 0.9, 1.0, 0.95, 1.25, MT.DARK); });
  const door = (a, w, z0, z1, m = MT.DOOR) => ({ a, w, z0, z1, m });
  // a car (o.len, o.w, o.H roof, o.zb bottom of the side, o.r shoulder, o.strips, o.doors, o.front / o.back noses,
  // o.roof boxes [a0, a1, half width, height], o.panto [a ...], o.bogies [a ...] with o.base axle distance and o.wr
  // wheel radius, o.sign the side display [a0, a1, z0, z1], o.skirt the dark skirt's top under the floor)
  const car = (name, o) => both(name, (G) => {
    body(G, { len: o.len, w: o.w, H: o.H, zb: o.zb, r: o.r ?? 0.42, camber: o.camber ?? 0.06, roof: MT.ROOF, shoulder: o.shoulder ?? MT.PAINT, strips: o.strips,
      doors: o.doors || [], pitch: o.pitch ?? 1.8, overDoor: o.overDoor ?? MT.PAINT, front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK, arc: 3 });
    for (const [a0, a1, hw, h, m] of o.roof || []) box(G, a0, a1, -hw, hw, o.H - 0.03, o.H + h, m ?? MT.METAL);
    if (o.sign) sideSign(G, ...o.sign, o.w / 2);
    for (const [a0, a1, s, z, r] of o.tanks || []) tank(G, a0, a1, s, z, r, MT.METAL);
    // the equipment under the floor between the bogies, set in from the side
    if (o.under) box(G, o.under[0], o.under[1], -o.w / 2 + 0.3, o.w / 2 - 0.3, o.under[2] ?? 0.5, o.zb + 0.02, MT.DARK, "b");
  }, (G) => {
    for (const a of o.bogies || []) bogie(G, a, o.base ?? 2.5, o.wr ?? 0.46, o.zb, 2.4);
    for (const a of o.panto || []) pantograph(G, a, o.H + (o.pantoZ ?? 0.05), o.up ?? 1.7);
  });
  // a nose: o.len how far it reaches from the full section, plan how much narrower at the front, drop and rake the
  // windscreen's slope, zw its waist (below it upright); items on its face [s0, s1, z0, z1, material, out]
  const nose = (o) => ({ pow: 2, curve: 1.3, mats: { [MT.WIN]: MT.GLASS }, cap: {}, ...o });
  const L = (h) => rgb(h);
  // the liveries: Cityjet white with ÖBB red below the black window band and silver-grey doors; the Railjet wine red
  // over a black window band, a thin bright red line and a dark grey lower body on a light grey sill; the Nightjet
  // night blue with a red line under its windows and light grey doors; the older red and light grey (CRD 2000) with
  // white doors; WESTbahn white with sky blue; the IC double-deck white with a red line; DB's ICE white with red
  const CJL = { c1: L("#F0F0EE"), c2: L("#C6CACC"), c3: L("#8A9096") };
  const RJL = { c1: L("#7E1A23"), c2: L("#BBBCC1"), c3: L("#5F636B") };
  const NJL = { c1: L("#0C1C4B"), c2: L("#AEB3B9"), c3: L("#C5C9CD") };
  const CRD = { c1: L("#C3141E"), c2: L("#D2D5D2"), c3: L("#F2F3F1") };
  const WBL = { c1: L("#F4F5F3"), c2: L("#C9CDCF"), c3: L("#6DBCDB") };
  const ICD = { c1: L("#F4F5F3"), c2: L("#C6CACC"), c3: L("#8A9096") };
  const ICEL = { c1: L("#F2F3F3"), c2: L("#CFD2D4"), c3: L("#CFD2D4") };

  /* ---------- the Cityjet (Siemens Desiro ML, ÖBB 4744 / 4746 / 4748): three cars (4748: four), 75.152 m over
     couplers (101.25 m), 2.82 m wide, 4.257 m high, floor 600 mm; end cars about 24.6 m, middle cars about 26.0 m;
     bogies 4.5 and 20.8 m from the nose, 3.5 m in from a middle car's ends; double doors 1.5 m wide, 4746: 8.1 and
     17.3 m from the nose and 7.3 m from a middle car's ends, 4744: 8.0 m and the middle car's two; the pantograph on
     the first end car 2.5 m from its inner end; the nose 2.6 m to the full section ---------- */
  const DML = { w: 2.82, H: 3.98, zb: 0.4, r: 0.46 };
  const dmlStrips = [[0.72, MT.DARK], [1.28, MT.REDL], [2.72, MT.WIN], [DML.H - DML.r, MT.PAINT]];
  const DML_NOSE = nose({ len: 2.6, plan: 0.22, drop: 0.24, rake: 1.25, zw: 1.3, chin: 0.18, curve: 1.2,
    mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL, [MT.PAINT]: MT.PAINT }, cap: { [MT.PAINT]: MT.MASK, [MT.WIN]: MT.GLASS },
    items: [[-1.02, 1.02, 1.42, 3.2, MT.GLASS, 0.012], [-0.8, 0.8, 2.98, 3.18, MT.SIGN, 0.03], [0.74, 1.12, 1.06, 1.2, MT.LAMP, 0.02], [-0.32, 0.32, 3.36, 3.48, MT.LAMP, 0.02], [-1.2, 1.2, 0.42, 0.78, MT.MASK, 0.05]] });
  const DML_END = 24.3, DML_MID = 25.4;   // (over couplers less the gangway's gap)
  const dmlDoor = (a) => door(a, 1.5, 0.62, 2.62, MT.DOORL);
  const dmlEnd = (name, doors, panto) => car(name, { ...DML, len: DML_END, strips: dmlStrips, front: DML_NOSE, doors: doors.map((d) => dmlDoor(DML_END - d)),
    sign: [DML_END - 6.6, DML_END - 5.1, 2.8, 3.02], roof: [[DML_END - 4.6, DML_END - 1.4, 0.95, 0.27], [2.0, 6.0, 0.9, 0.3], [9.0, 13.5, 0.85, 0.28]],
    bogies: [DML_END - 4.5, DML_END - 20.8], panto: panto ? [2.5] : [], under: [DML_END - 18.5, DML_END - 7.0, 0.55] });
  const dmlMid = (name, doors) => car(name, { ...DML, len: DML_MID, strips: dmlStrips, doors: doors.map(dmlDoor), roof: [[2.0, 6.5, 0.9, 0.3], [DML_MID - 6.5, DML_MID - 2.0, 0.9, 0.3]],
    bogies: [3.5, DML_MID - 3.5], under: [5.8, DML_MID - 5.8, 0.6] });
  const S_E1 = dmlEnd("rlDmlS1", [8.1, 17.3], true), S_E2 = dmlEnd("rlDmlS2", [8.1, 17.3], false), S_M = dmlMid("rlDmlSm", [7.3, DML_MID - 7.3]);
  const R_E1 = dmlEnd("rlDmlR1", [8.0], true), R_E2 = dmlEnd("rlDmlR2", [8.0], false), R_M = dmlMid("rlDmlRm", [7.3, DML_MID - 7.3]);
  const g = 0.6;
  // a unit: its cars from the front, the last turned round; coupled units: the cabs between them dark (inner)
  const unit = (cars, first, last, gapAfter) => cars.map(([mesh, len, o = {}], i) => part(mesh, len, {
    ...o, gap: i === cars.length - 1 ? gapAfter : (o.gap ?? g), joint: i ? (o.joint ?? GANG) : null,
    sign: i === 0 || i === cars.length - 1 ? true : o.sign, inner: (i === 0 && !first) || (i === cars.length - 1 && !last), rev: i === cars.length - 1 && cars.length > 1 ? true : o.rev }));
  const dml = (e1, m, e2, mids = 1) => (first, last, gapAfter) => unit([[e1, DML_END, { axle: 0.165 }], ...Array.from({ length: mids }, () => [m, DML_MID, { axle: 0.14, joint: GANG_LOW }]), [e2, DML_END, { axle: 0.165, joint: GANG_LOW }]], first, last, gapAfter);
  const dml4746 = dml(S_E1, S_M, S_E2), dml4744 = dml(R_E1, R_M, R_E2), dml4748 = dml(S_E1, S_M, S_E2, 2);
  T.CJ46 = { kind: "rail", label: "Cityjet 4746 (Desiro ML)", w: DML.w, h: DML.H + 0.5, parts: dml4746(true, true, 0), ...CJL };
  T.CJ46x2 = { kind: "rail", label: "Cityjet 4746, two units", w: DML.w, h: DML.H + 0.5, parts: [...dml4746(true, false, 1.0), ...dml4746(false, true, 0)], ...CJL };
  T.CJ44 = { kind: "rail", label: "Cityjet 4744 (Desiro ML)", w: DML.w, h: DML.H + 0.5, parts: dml4744(true, true, 0), ...CJL };
  T.CJ44x2 = { kind: "rail", label: "Cityjet 4744, two units", w: DML.w, h: DML.H + 0.5, parts: [...dml4744(true, false, 1.0), ...dml4744(false, true, 0)], ...CJL };
  T.CJ48 = { kind: "rail", label: "Cityjet 4748 (Desiro ML, four cars)", w: DML.w, h: DML.H + 0.5, parts: dml4748(true, true, 0), ...CJL };

  /* ---------- the Talent (Bombardier, ÖBB 4024 / 4124: four cars, 66.87 m; 4023: three, 52.12 m): end cars about
     18.69 m, middle cars 14.75 m on shared (Jakobs) bogies, 2.925 m wide, about 3.9 m high (unverified), floor 590 mm;
     a door each side in an end car about 6.5 m from its joint, two in a middle car about 4.5 m from its ends; the
     pantograph on one end car; in the Cityjet livery since 2024 ---------- */
  const TAL = { w: 2.925, H: 3.62, zb: 0.4, r: 0.5 };
  const talStrips = [[0.7, MT.DARK], [1.22, MT.REDL], [2.62, MT.WIN], [3.12, MT.PAINT]];
  const TAL_NOSE = nose({ len: 2.4, plan: 0.24, drop: 0.2, rake: 1.05, zw: 1.2, chin: 0.12,
    mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.MASK, [MT.WIN]: MT.GLASS },
    items: [[-1.05, 1.05, 1.32, 3.02, MT.GLASS, 0.012], [-0.78, 0.78, 2.82, 3.0, MT.SIGN, 0.03], [0.76, 1.14, 0.98, 1.12, MT.LAMP, 0.02], [-1.2, 1.2, 0.42, 0.74, MT.MASK, 0.05]] });
  const TAL_END = 18.53, TAL_MID = 14.45;
  const talDoor = (a) => door(a, 1.3, 0.6, 2.6, MT.DOORL);
  const talEnd = (name, panto) => car(name, { ...TAL, len: TAL_END, strips: talStrips, front: TAL_NOSE, doors: [talDoor(6.5)], sign: [TAL_END - 5.2, TAL_END - 3.8, 2.66, 2.88],
    roof: [[TAL_END - 4.2, TAL_END - 1.4, 0.9, 0.26], [4.0, 8.5, 0.85, 0.3]], bogies: [TAL_END - 2.9, 0], panto: panto ? [2.6] : [], base: 2.4 });
  const TAL_M = car("rlTalM", { ...TAL, len: TAL_MID, strips: talStrips, doors: [talDoor(4.5), talDoor(TAL_MID - 4.5)], roof: [[5.6, 8.8, 0.9, 0.34]], bogies: [0, TAL_MID], base: 2.4 });
  const TAL_E1 = talEnd("rlTal1", true), TAL_E2 = talEnd("rlTal2", false);
  const talent = (mids, first = true, last = true, gapAfter = 0) => unit([[TAL_E1, TAL_END, { axle: 0.08, gap: 0.3 }], ...Array.from({ length: mids }, () => [TAL_M, TAL_MID, { axle: 0.0, gap: 0.3 }]), [TAL_E2, TAL_END, { axle: 0.08 }]], first, last, gapAfter);
  T.TAL4 = { kind: "rail", label: "Talent 4024 (Bombardier)", w: TAL.w, h: TAL.H + 0.5, parts: talent(2), ...CJL };
  T.TAL4x2 = { kind: "rail", label: "Talent 4024, two units", w: TAL.w, h: TAL.H + 0.5, parts: [...talent(2, true, false, 1.0), ...talent(2, false, true, 0)], ...CJL };
  T.TAL3 = { kind: "rail", label: "Talent 4023 (Bombardier)", w: TAL.w, h: TAL.H + 0.5, parts: talent(1), ...CJL };

  /* ---------- the Desiro Classic (Siemens, ÖBB 5022, diesel): two cars on a shared middle bogie, 41.70 m, 2.83 m
     wide, about 3.85 m high (unverified), floor 575 mm; one double door a side per car about mid-car; the engines'
     coolers and exhausts on the roof ---------- */
  const DC = { w: 2.83, H: 3.5, zb: 0.4, r: 0.48 };
  const DC_NOSE = nose({ len: 2.2, plan: 0.2, drop: 0.2, rake: 1.0, zw: 1.25, chin: 0.1,
    mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.MASK, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 1.35, 3.0, MT.GLASS, 0.012], [-0.75, 0.75, 2.82, 3.0, MT.SIGN, 0.03], [0.72, 1.1, 1.0, 1.14, MT.LAMP, 0.02], [-1.15, 1.15, 0.42, 0.74, MT.MASK, 0.05]] });
  const DC_LEN = 20.7;
  const DC_E = car("rlDc", { ...DC, len: DC_LEN, strips: talStrips, front: DC_NOSE, doors: [door(10.2, 1.3, 0.58, 2.58, MT.DOORL)], sign: [DC_LEN - 5.0, DC_LEN - 3.6, 2.66, 2.88],
    roof: [[3.0, 7.5, 0.95, 0.42], [12.0, 15.5, 0.8, 0.3]], tanks: [[2.0, 2.6, 0.55, DC.H + 0.3, 0.12]], bogies: [DC_LEN - 2.8, 0], base: 2.3, under: [3.5, 8.5, 0.5] });
  T.DC = { kind: "rail", label: "Desiro Classic 5022 (diesel)", w: DC.w, h: DC.H + 0.7, parts: unit([[DC_E, DC_LEN, { axle: 0.07, gap: 0.3, joint: null }], [DC_E, DC_LEN, { axle: 0.07, joint: GANG_LOW }]], true, true, 0), ...CJL };

  /* ---------- the Taurus (Siemens ES64U2 / U4, ÖBB 1016 / 1116 / 1216): 19.28 m (1216: 19.58 m), 3.0 m wide, bogies
     9.9 m apart, a pantograph over each end's outer roof section; the 1144: 16.10 m, 2.95 m wide, bogies 8.0 m apart.
     In the train's own livery (Railjet, Nightjet), the 1144 and the red Taurus in traffic red ---------- */
  const LOK = { w: 2.98, H: 3.95, zb: 1.0, r: 0.42 };
  const TAURUS_NOSE = nose({ len: 1.9, plan: 0.24, drop: 0.3, rake: 1.15, zw: 1.75, chin: 0.25, curve: 1.15,
    mats: {}, cap: { [MT.PAINT]: MT.PAINT },
    items: [[-1.08, 1.08, 2.42, 3.38, MT.GLASS, 0.012], [0.82, 1.2, 1.5, 1.66, MT.LAMP, 0.02], [-0.22, 0.22, 3.52, 3.62, MT.LAMP, 0.02], [-1.2, 1.2, 1.0, 1.42, MT.MASK, 0.08]] });
  const taurus = (name, strips, len = 19.0) => car(name, { ...LOK, len, strips, front: TAURUS_NOSE, back: TAURUS_NOSE, doors: [door(len - 2.7, 0.7, 1.3, 3.2), door(2.7, 0.7, 1.3, 3.2)],
    roof: [[4.0, len - 4.0, 0.85, 0.16]], bogies: [len / 2 - 4.95, len / 2 + 4.95], base: 2.7, wr: 0.625, panto: [3.4, len - 3.4], pantoZ: 0.16, under: [6.2, len - 6.2, 0.6] });
  // (the Railjet's: wine red over a thin red line and dark grey below; the Nightjet's: night blue; red: traffic red)
  const TAURUS_RJ = taurus("rlTaurusRj", [[1.62, MT.PAINT3], [1.7, MT.REDL], [LOK.H - LOK.r, MT.PAINT]]);
  const TAURUS_RED = taurus("rlTaurusRed", [[1.5, MT.DARK], [LOK.H - LOK.r, MT.REDL]]);
  const L1144 = car("rl1144", { ...LOK, len: 15.8, strips: [[1.45, MT.DARK], [2.55, MT.REDL], [2.75, MT.PAINT2], [LOK.H - LOK.r, MT.REDL]],
    front: nose({ len: 0.5, plan: 0.06, drop: 0.06, rake: 0.3, zw: 2.0, mats: {}, cap: {}, items: [[-1.2, 1.2, 2.45, 3.35, MT.GLASS, 0.012], [0.85, 1.2, 1.55, 1.72, MT.LAMP, 0.02]] }),
    back: nose({ len: 0.5, plan: 0.06, drop: 0.06, rake: 0.3, zw: 2.0, mats: {}, cap: {}, items: [[-1.2, 1.2, 2.45, 3.35, MT.GLASS, 0.012], [0.85, 1.2, 1.55, 1.72, MT.LAMP, 0.02]] }),
    roof: [[3.5, 12.3, 0.8, 0.2]], bogies: [3.9, 11.9], base: 2.9, wr: 0.625, panto: [3.2, 12.6], pantoZ: 0.22, doors: [door(1.6, 0.7, 1.3, 3.2), door(14.2, 0.7, 1.3, 3.2)] });

  /* ---------- the Railjet (Siemens Viaggio Railjet, ÖBB 1st generation): seven cars, 185.80 m, behind a Taurus
     (205.08 m with a 1116): end car 26.45 m, five cars 26.50 m, the cab car 26.85 m with a flat cab; 2.825 m wide,
     4.05 m high, floor 1.25 m; bogies 19.0 m apart; single-leaf doors (850 mm) near the car ends. The new generation
     (Viaggio Comfort, 9 cars in 2026 on the Brenner line, 238.75 m) as the same coaches with a Vectron-like cab ---------- */
  const RJ = { w: 2.825, H: 4.05, zb: 1.02, r: 0.45 };
  const rjStrips = [[1.18, MT.PAINT2], [1.86, MT.PAINT3], [1.93, MT.REDL], [2.98, MT.WIN], [RJ.H - RJ.r, MT.PAINT]];
  const rjDoor = (a) => door(a, 0.85, 1.25, 3.2, MT.DOOR);
  const rjCar = (name, len, doors, o = {}) => car(name, { ...RJ, len, strips: rjStrips, doors: doors.map(rjDoor), roof: [[2.5, 5.0, 0.8, 0.22], [len - 5.0, len - 2.5, 0.8, 0.22]],
    bogies: [len / 2 - 9.5, len / 2 + 9.5], base: 2.5, under: [7.0, len - 7.0, 0.55], ...o });
  const RJ_CAB_NOSE = nose({ len: 1.6, plan: 0.16, drop: 0.2, rake: 0.85, zw: 1.9, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT },
    items: [[-1.04, 1.04, 2.5, 3.5, MT.GLASS, 0.012], [-0.7, 0.7, 3.55, 3.72, MT.SIGN, 0.03], [0.78, 1.15, 1.48, 1.62, MT.LAMP, 0.02], [-1.15, 1.15, 1.0, 1.4, MT.MASK, 0.08]] });
  const NG_CAB_NOSE = nose({ len: 2.2, plan: 0.22, drop: 0.28, rake: 1.25, zw: 1.75, chin: 0.2, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT },
    items: [[-1.06, 1.06, 2.4, 3.42, MT.GLASS, 0.012], [-0.7, 0.7, 3.5, 3.66, MT.SIGN, 0.03], [0.8, 1.16, 1.45, 1.6, MT.LAMP, 0.02], [-1.2, 1.2, 1.0, 1.4, MT.MASK, 0.08]] });
  const RJ_M = rjCar("rlRjM", 25.9, [1.9, 24.0]);
  const RJ_END = rjCar("rlRjE", 25.85, [1.9]);   // (the end car next to the locomotive: doors only at its end towards the train)
  const RJ_CAB = rjCar("rlRjCab", 26.25, [1.9, 20.6], { front: RJ_CAB_NOSE, sign: [22.0, 23.6, 3.05, 3.25] });
  const NG_CAB = rjCar("rlNgCab", 26.2, [1.9, 20.4], { front: NG_CAB_NOSE, sign: [21.8, 23.4, 3.05, 3.25] });
  // (a train with its locomotive in front, or pushed by it with the cab car in front: by the trip, see railTypes)
  const lokFirst = (lok, lokLen, cars) => [part(lok, lokLen, { sign: false, gap: 0.9, axle: 0.24 }), ...cars.map(([m, len, o = {}], i) => part(m, len, { gap: i === cars.length - 1 ? 0 : 0.6, axle: 0.14, ...o, joint: i ? (o.joint ?? GANG) : BUFFER }))];
  const cabFirst = (lok, lokLen, cars) => lokFirst(lok, lokLen, cars.slice().reverse()).reverse().map((p, i, a) => ({ ...p, rev: !p.rev, gap: i === a.length - 1 ? 0 : a[i + 1].gap, joint: i === 0 ? null : a[i - 1].joint }));
  const rjCars = (cab, n) => [[RJ_END, 25.85], ...Array.from({ length: n }, () => [RJ_M, 25.9]), [cab, cab === RJ_CAB ? 26.25 : 26.2, { rev: true, sign: true }]];
  T.RJ = { kind: "rail", label: "Railjet (Taurus and 7 cars)", w: RJ.w, h: RJ.H + 0.5, parts: lokFirst(TAURUS_RJ, 19.0, rjCars(RJ_CAB, 5)), ...RJL };
  T.RJp = { ...T.RJ, label: "Railjet, cab car in front", parts: cabFirst(TAURUS_RJ, 19.0, rjCars(RJ_CAB, 5)) };
  T.RJNG = { kind: "rail", label: "Railjet, new generation (9 cars)", w: RJ.w, h: RJ.H + 0.5, parts: lokFirst(TAURUS_RJ, 19.0, rjCars(NG_CAB, 7)), ...RJL };
  T.RJNGp = { ...T.RJNG, label: "Railjet, new generation, cab car in front", parts: cabFirst(TAURUS_RJ, 19.0, rjCars(NG_CAB, 7)) };

  /* ---------- the Nightjet: the new one (Viaggio Comfort, seven cars, 185.75 m: two sleepers, three couchettes, a
     low-floor car, the seating cab car) and the classic coaches (sleepers, couchettes, seats, about 26.4 m each),
     night blue with a red line under the windows, behind a Taurus in the same blue ---------- */
  const njStrips = [[1.18, MT.DARK], [1.86, MT.PAINT], [1.93, MT.REDL], [2.98, MT.WIN], [RJ.H - RJ.r, MT.PAINT]];
  const njSleepStrips = [[1.18, MT.DARK], [2.05, MT.PAINT], [2.12, MT.REDL], [2.92, MT.WIN], [RJ.H - RJ.r, MT.PAINT]];
  const njCar = (name, len, strips, o = {}) => car(name, { ...RJ, len, strips, doors: [rjDoor(1.9), rjDoor(len - 1.9)], roof: [[2.5, 5.0, 0.8, 0.22], [len - 5.0, len - 2.5, 0.8, 0.22]],
    bogies: [len / 2 - 9.5, len / 2 + 9.5], base: 2.5, under: [7.0, len - 7.0, 0.55], ...o });
  const NJ_SLEEP = njCar("rlNjSleep", 25.9, njSleepStrips), NJ_COUCH = njCar("rlNjCouch", 25.9, njStrips);
  const NJ_LOW = car("rlNjLow", { ...RJ, len: 25.9, zb: 0.6, strips: [[0.74, MT.DARK], [1.4, MT.PAINT], [1.47, MT.REDL], [2.6, MT.WIN], [RJ.H - RJ.r, MT.PAINT]],
    doors: [door(6.4, 1.3, 0.64, 2.64, MT.DOORL), door(19.5, 1.3, 0.64, 2.64, MT.DOORL)], roof: [[2.5, 5.0, 0.8, 0.22]], bogies: [3.45, 22.45], base: 2.5 });
  const NJ_CAB = njCar("rlNjCab", 26.2, njStrips, { front: NG_CAB_NOSE, sign: [21.8, 23.4, 3.05, 3.25] });
  const TAURUS_NJ = taurus("rlTaurusNj", [[1.5, MT.DARK], [1.62, MT.PAINT], [1.7, MT.REDL], [LOK.H - LOK.r, MT.PAINT]]);
  const NJ_C = njCar("rlNjC", 25.8, njStrips), NJ_CS = njCar("rlNjCs", 25.8, njSleepStrips);
  T.NJ = { kind: "rail", label: "Nightjet, new generation (Taurus and 7 cars)", w: RJ.w, h: RJ.H + 0.5, ...NJL,
    parts: lokFirst(TAURUS_NJ, 19.0, [[NJ_SLEEP, 25.85], [NJ_SLEEP, 25.9], [NJ_COUCH, 25.9], [NJ_COUCH, 25.9], [NJ_COUCH, 25.9], [NJ_LOW, 25.9], [NJ_CAB, 26.2, { rev: true, sign: true }]]) };
  T.NJC = { kind: "rail", label: "Nightjet, classic coaches", w: RJ.w, h: RJ.H + 0.5, ...NJL,
    parts: lokFirst(TAURUS_NJ, 19.0, [[NJ_CS, 25.8], [NJ_CS, 25.8], [NJ_C, 25.8], [NJ_C, 25.8], [NJ_C, 25.8], [NJ_C, 25.8], [NJ_C, 25.8]]) };

  /* ---------- the double-deck push-pull sets ("Wiesel", SGP/Siemens): cab car 27.1 m, intermediate cars 26.8 m,
     2.8 m wide, 4.632 m high, bogies 20 m apart, doors near the ends of the low middle section; 42 of 67 sets in the
     Cityjet livery, the rest in red and light grey; pushed or pulled by a 1144 or a Taurus ---------- */
  const DD = { w: 2.8, H: 4.6, zb: 0.4, r: 0.55 };
  const ddCj = [[0.62, MT.DARK], [1.25, MT.REDL], [2.05, MT.WIN], [2.62, MT.PAINT], [3.62, MT.WIN], [DD.H - DD.r, MT.PAINT]];
  const ddCrd = [[0.62, MT.DARK], [2.05, MT.WIN], [2.62, MT.PAINT], [3.62, MT.WIN], [DD.H - DD.r, MT.PAINT2]];
  const DD_NOSE = nose({ len: 1.9, plan: 0.2, drop: 0.16, rake: 0.95, zw: 2.6, chin: 0.1, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.MASK, [MT.WIN]: MT.GLASS },
    items: [[-1.02, 1.02, 2.7, 3.7, MT.GLASS, 0.012], [-0.75, 0.75, 3.78, 3.98, MT.SIGN, 0.03], [0.74, 1.1, 1.0, 1.14, MT.LAMP, 0.02], [-1.15, 1.15, 0.42, 0.74, MT.MASK, 0.05]] });
  const ddDoor = (a) => door(a, 1.3, 0.62, 2.6, MT.DOORL);
  const ddCar = (name, strips, len, o = {}) => car(name, { ...DD, len, strips, doors: [ddDoor(5.0), ddDoor(len - 5.0)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [len / 2 - 10, len / 2 + 10], base: 2.5, ...o });
  const DD_M = ddCar("rlDdM", ddCj, 26.2), DD_CAB = ddCar("rlDdCab", ddCj, 26.5, { front: DD_NOSE, sign: [21.6, 23.2, 3.72, 3.95] });
  const DD_Mr = ddCar("rlDdMr", ddCrd, 26.2), DD_CABr = ddCar("rlDdCabR", ddCrd, 26.5, { front: DD_NOSE, sign: [21.6, 23.2, 3.72, 3.95] });
  const ddSet = (lok, lokLen, m, cab, n) => lokFirst(lok, lokLen, [...Array.from({ length: n }, () => [m, 26.2, { joint: GANG_DD }]), [cab, 26.5, { rev: true, sign: true, joint: GANG_DD }]]);
  T.DD = { kind: "rail", label: "Double-deck push-pull set (Cityjet livery)", w: DD.w, h: DD.H + 0.5, parts: ddSet(TAURUS_RED, 19.0, DD_M, DD_CAB, 3), ...CJL };
  T.DDp = { ...T.DD, label: "Double-deck push-pull set, cab car in front", parts: cabFirst(TAURUS_RED, 19.0, [...Array.from({ length: 3 }, () => [DD_M, 26.2, { joint: GANG_DD }]), [DD_CAB, 26.5, { rev: true, sign: true, joint: GANG_DD }]]) };
  T.DDr = { kind: "rail", label: "Double-deck push-pull set (red and grey)", w: DD.w, h: DD.H + 0.5, parts: ddSet(L1144, 15.8, DD_Mr, DD_CABr, 3), ...CRD };

  /* ---------- the CityShuttle single-level coaches: 26.40 m, bogies 18.3 m apart, the cab car with a flat cab;
     red and light grey with white doors; and the long-distance trains of classic coaches (IC, EC, D) the same
     length, behind a Taurus ---------- */
  const CS = { w: 2.825, H: 4.02, zb: 1.02, r: 0.45 };
  const csStrips = [[1.15, MT.DARK], [1.95, MT.PAINT], [2.9, MT.WIN], [CS.H - CS.r, MT.PAINT2]];
  const csCar = (name, len, o = {}) => car(name, { ...CS, len, strips: csStrips, doors: [door(1.4, 1.1, 1.22, 3.15, MT.DOOR), door(len - 1.4, 1.1, 1.22, 3.15, MT.DOOR)],
    bogies: [len / 2 - 9.15, len / 2 + 9.15], base: 2.5, under: [6.5, len - 6.5, 0.6], ...o });
  const CS_M = csCar("rlCsM", 25.8), CS_CAB = csCar("rlCsCab", 25.8, { front: nose({ len: 0.5, plan: 0.08, drop: 0.06, rake: 0.3, zw: 2.0, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.WIN]: MT.GLASS, [MT.PAINT2]: MT.PAINT },
    items: [[-1.1, 1.1, 2.45, 3.25, MT.GLASS, 0.012], [-0.7, 0.7, 3.32, 3.5, MT.SIGN, 0.03], [0.8, 1.15, 1.5, 1.64, MT.LAMP, 0.02]] }) });
  T.CS = { kind: "rail", label: "CityShuttle coaches with a 1144", w: CS.w, h: CS.H + 0.5, parts: lokFirst(L1144, 15.8, [[CS_M, 25.8], [CS_M, 25.8], [CS_M, 25.8], [CS_CAB, 25.8, { rev: true, sign: true }]]), ...CRD };
  T.IC = { kind: "rail", label: "Taurus with long-distance coaches", w: CS.w, h: CS.H + 0.5, parts: lokFirst(TAURUS_RED, 19.0, Array.from({ length: 7 }, () => [CS_M, 25.8])), ...CRD };

  /* ---------- Stadler KISS double-deck units: ÖBB's Cityjet KISS (4734 four cars 106.94 m, 4736 six cars
     159.86 m, CJX 9 since June 2026), the former WESTbahn KISS as ÖBB's "IC Doppelstock" (six cars 150.0 m),
     WESTbahn's KISS 3 (six cars, 150.0 m); 2.8 m wide, 4.595 to 4.63 m high, floors 440 / 2,515 mm; two doors a
     side per car (end car 8.2 and 18.0 m from the nose, middle cars 6.4 m in from the ends), a pantograph on each end
     car about 3 m from its inner end. Car lengths of the ÖBB units scaled from WESTbahn's drawing (unverified) ---------- */
  const KS = { w: 2.8, H: 4.36, zb: 0.32, r: 0.55 };
  const ksCj = [[0.5, MT.DARK], [1.15, MT.REDL], [2.0, MT.WIN], [2.58, MT.PAINT], [3.55, MT.WIN], [KS.H - KS.r, MT.PAINT]];
  const ksIcd = [[0.5, MT.DARK], [0.96, MT.PAINT], [1.04, MT.REDL], [2.0, MT.WIN], [2.58, MT.PAINT], [3.55, MT.WIN], [KS.H - KS.r, MT.PAINT]];
  const ksWb = [[0.5, MT.DARK], [1.2, MT.PAINT3], [2.0, MT.WIN], [2.58, MT.PAINT], [3.55, MT.WIN], [KS.H - KS.r, MT.PAINT]];
  const KS_NOSE = nose({ len: 2.9, plan: 0.24, drop: 0.28, rake: 1.5, zw: 1.4, chin: 0.15, curve: 1.1, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.MASK, [MT.WIN]: MT.GLASS },
    items: [[-1.02, 1.02, 1.55, 3.45, MT.GLASS, 0.012], [-0.75, 0.75, 3.52, 3.72, MT.SIGN, 0.03], [0.74, 1.1, 1.05, 1.2, MT.LAMP, 0.02], [-1.15, 1.15, 0.36, 0.7, MT.MASK, 0.05]] });
  const ksDoor = (a) => door(a, 1.4, 0.46, 2.45, MT.DOORL);
  const ksEnd = (name, strips, len) => car(name, { ...KS, len, strips, front: KS_NOSE, doors: [ksDoor(len - 8.2), ksDoor(len - 18.0)], sign: [len - 6.4, len - 4.9, 3.6, 3.82],
    roof: [[len - 4.6, len - 1.6, 0.9, 0.2], [5.0, 9.0, 0.85, 0.22]], bogies: [len - 3.6, 2.6], panto: [3.0], base: 2.6, wr: 0.43 });
  const ksMid = (name, strips, len) => car(name, { ...KS, len, strips, doors: [ksDoor(6.4), ksDoor(len - 6.4)], roof: [[2.0, 4.0, 0.8, 0.14]], bogies: [2.4, len - 2.4], base: 2.5, wr: 0.43 });
  const kiss = (e, m, el, ml, mids) => unit([[e, el, { axle: 0.13 }], ...Array.from({ length: mids }, () => [m, ml, { axle: 0.1, joint: GANG_DD }]), [e, el, { axle: 0.13, joint: GANG_DD }]], true, true, 0);
  const KC_E = ksEnd("rlKsCjE", ksCj, 27.1), KC_M = ksMid("rlKsCjM", ksCj, 25.6);
  const KI_E = ksEnd("rlKsIcE", ksIcd, 25.0), KI_M = ksMid("rlKsIcM", ksIcd, 24.25);
  const KW_E = ksEnd("rlKsWbE", ksWb, 25.0), KW_M = ksMid("rlKsWbM", ksWb, 24.25);
  T.KS6 = { kind: "rail", label: "Cityjet double-deck 4736 (Stadler KISS)", w: KS.w, h: KS.H + 0.5, parts: kiss(KC_E, KC_M, 27.1, 25.6, 4), ...CJL };
  T.KS4 = { kind: "rail", label: "Cityjet double-deck 4734 (Stadler KISS)", w: KS.w, h: KS.H + 0.5, parts: kiss(KC_E, KC_M, 27.1, 25.6, 2), ...CJL };
  T.ICD = { kind: "rail", label: "IC double-deck (Stadler KISS, ex WESTbahn)", w: KS.w, h: KS.H + 0.5, parts: kiss(KI_E, KI_M, 25.0, 24.25, 4), ...ICD };
  T.WB = { kind: "rail", label: "WESTbahn KISS 3 (Stadler)", w: KS.w, h: KS.H + 0.5, parts: kiss(KW_E, KW_M, 25.0, 24.25, 4), ...WBL };

  /* ---------- DB's ICE (ICE T on the trains to Germany): seven cars, about 184 m, 2.85 m wide, 3.84 m high (all
     unverified): white with a red line low on the side ---------- */
  const ICE = { w: 2.85, H: 3.84, zb: 0.95, r: 0.5 };
  const iceStrips = [[1.18, MT.PAINT], [1.3, MT.REDL], [1.42, MT.PAINT], [2.62, MT.WIN], [ICE.H - ICE.r, MT.PAINT]];
  const ICE_NOSE = nose({ len: 4.5, plan: 0.3, drop: 0.32, rake: 2.6, zw: 1.3, chin: 0.25, curve: 1.0, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 2.0, 3.2, MT.GLASS, 0.012], [0.6, 0.95, 1.3, 1.42, MT.LAMP, 0.02]] });
  const ICE_E = car("rlIceE", { ...ICE, len: 26.8, strips: iceStrips, front: ICE_NOSE, doors: [door(6.0, 0.9, 1.1, 3.0)], roof: [[3.0, 9.0, 0.9, 0.2]], bogies: [3.4, 22.4], base: 2.6 });
  const ICE_M = car("rlIceM", { ...ICE, len: 25.3, strips: iceStrips, doors: [door(1.6, 0.9, 1.1, 3.0), door(23.7, 0.9, 1.1, 3.0)], roof: [[3.0, 6.0, 0.85, 0.2]], bogies: [3.3, 22.0], base: 2.6 });
  T.ICE = { kind: "rail", label: "DB ICE (7 cars)", w: ICE.w, h: ICE.H + 0.5, parts: unit([[ICE_E, 26.8, { axle: 0.13 }], ...Array.from({ length: 5 }, () => [ICE_M, 25.3, { axle: 0.13 }]), [ICE_E, 26.8, { axle: 0.13 }]], true, true, 0), ...ICEL };
  // the name on a train's card, beside its number: the type's own name, the same in every language
  const SHORT = { CJ: "Cityjet", TAL: "Talent", DC: "Desiro Classic", RJ: "Railjet", NJ: "Nightjet", DD: "Wiesel", CS: "CityShuttle", IC: "Taurus", KS: "Cityjet KISS", ICD: "KISS", WB: "KISS", ICE: "ICE" };
  for (const [k, t] of Object.entries(T)) t.short = SHORT[Object.keys(SHORT).filter((s) => k.startsWith(s)).sort((a, b) => b.length - a.length)[0]];
  // (named rl...: apart from the city fleets' types)
  return Object.fromEntries(Object.entries(T).map(([k, v]) => ["rl" + k, v]));
}

// which type a train runs as, by its category and, for the regional ones, where it runs: estimated shares from ÖBB's
// fleet and the lines' tables, late 2026 (docs/vehicles.md, "Trains: which type where"). p: the pattern (cat, line,
// dest, diesel, box); a list of [type, share]
const near = (p, w, s, e, n) => { const x = (p.box[0] + p.box[2]) / 2, y = (p.box[1] + p.box[3]) / 2; return x >= w && x <= e && y >= s && y <= n; };
export const railTypes = (p) => pick(p).map(([name, share]) => ["rl" + name, share]);
function pick(p) {
  const c = p.cat, line = p.line, dest = String(p.dest || "");
  // (the EuroCity-Express, ECE, from gtfs.de: as the ICE until its own models are drawn)
  if (c === "ICE" || c === "ECE") return [["ICE", 1]];
  if (c === "RJ" || c === "RJX") {
    // (the new Railjet on the Brenner line: to and from Italy)
    const ng = /Bologna|Verona|Venezia|Roma|Milano|Brennero|Brenner/.test(dest) ? 0.5 : 0.06;
    return [["RJ", (1 - ng) / 2], ["RJp", (1 - ng) / 2], ["RJNG", ng / 2], ["RJNGp", ng / 2]];
  }
  if (c === "NJ" || c === "EN") {
    const ng = c === "NJ" && /Hamburg|Roma|Amsterdam|Bregenz|Zürich|Innsbruck/.test(dest) ? 0.55 : c === "NJ" ? 0.25 : 0;
    return [["NJ", ng], ["NJC", 1 - ng]];
  }
  if (p.diesel) return [["DC", 1]];
  if (c === "IC" && /Salzburg|Linz|Wien West|Bischofshofen|Schwarzach|Villach|Klagenfurt/.test(dest)) return [["ICD", 0.6], ["IC", 0.4]];
  if (c === "IC" || c === "EC" || c === "D" || c === "IR" || c === "ECB" || c === "ATB") return [["IC", 1]];
  const ost = near(p, 15.4, 47.6, 17.3, 49.1), tirol = near(p, 10.1, 46.6, 12.95, 47.8), vlbg = near(p, 9.4, 46.9, 10.15, 47.65);
  const stmk = near(p, 13.6, 46.6, 16.2, 47.6) && !ost, ktn = near(p, 12.6, 46.3, 15.1, 47.0);
  if (c === "CJX") {
    if (line === "CJX 9") return [["KS6", 0.45], ["KS4", 0.2], ["DD", 0.2], ["DDp", 0.15]];
    if (tirol || vlbg) return [["CJ48", 1]];
    return [["DD", 0.4], ["DDp", 0.3], ["CJ44x2", 0.3]];
  }
  if (c === "S") {
    if (ost) {
      if (/^S(45|50|60|80)$/.test(line)) return [["TAL4", 0.45], ["TAL4x2", 0.15], ["CJ46", 0.2], ["DD", 0.1], ["DDp", 0.1]];
      return [["CJ46", 0.45], ["CJ46x2", 0.35], ["TAL4", 0.1], ["DD", 0.05], ["DDp", 0.05]];
    }
    if (tirol) return [["CJ48", 0.5], ["TAL4", 0.4], ["TAL4x2", 0.1]];
    if (vlbg) return [["CJ48", 0.85], ["DD", 0.15]];
    if (ktn) return [["TAL4", 0.5], ["CJ46", 0.4], ["CS", 0.1]];
    if (stmk) return [["CJ44", 0.4], ["TAL4", 0.35], ["DD", 0.15], ["CS", 0.1]];
    return [["TAL4", 0.4], ["TAL3", 0.1], ["CJ44", 0.4], ["CS", 0.1]];
  }
  // the regional trains (R, REX and the rest)
  if (ost) {
    if (/Znojmo|Retz|Břeclav|Breclav/.test(dest)) return [["KS6", 0.5], ["KS4", 0.2], ["DD", 0.3]];
    return [["DD", 0.25], ["DDp", 0.2], ["DDr", 0.1], ["CJ44", 0.25], ["TAL4", 0.15], ["CS", 0.05]];
  }
  if (tirol || vlbg) return [["CJ48", 0.5], ["TAL4", 0.4], ["CS", 0.1]];
  return [["CJ44", 0.4], ["TAL4", 0.35], ["CS", 0.15], ["DD", 0.1]];
}
