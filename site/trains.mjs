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

  /* ---------- Germany's long-distance trains (docs/vehicles.md, "Germany's long-distance trains"; Bogen file "tiny
     vienna", page "Züge Europa"), from DB's rescue data sheets (Rettungsdatenblätter, dimensioned type drawings) and
     the makers' figures. DB's livery: light grey (RAL 7035) with a traffic red stripe under the black window band, a
     lighter grey roof; doors in the body's grey with a dark outline (here a lighter grey) ---------- */
  const DBL = { c1: L("#D9DDDA"), c2: L("#BCC1C4"), c3: L("#C9CDCC") };
  // a DB car: o as car(), doors given from the car's leading end (the nose of an end car), as the drawings count them
  const dbDoor = (len, d, w, fl) => door(len - d, w, fl, fl + 2.0);
  const dbStrips = (zb, red0, red1, win0, win1, H, r) => [[red0, MT.PAINT], [red1, MT.REDL], [win0, MT.PAINT], [win1, MT.WIN], [H - r, MT.PAINT]].filter(([z]) => z > zb);
  // a loco-hauled or power-car train: the cars from the front, each [mesh, length, options]
  const train = (parts) => parts.map(([m, len, o = {}], i) => part(m, len, { gap: i === parts.length - 1 ? 0 : (o.gap ?? 0.6), axle: o.axle ?? 0.14, sign: o.sign, rev: o.rev, joint: i ? (o.joint ?? GANG) : null, inner: o.inner }));

  /* the ICE 1 (BR 401, 9 cars since the redesign) and ICE 2 (BR 402 half-sets): power cars 20.56 m, 3.02 m wide, a
     3.2 m nose; intermediate cars 26.40 m, 3.02 m wide, 3.84 m high, floor 1.21 m, bogies 18.9 m apart, plug doors
     1.12 m wide 1.36 and 25.11 m from the car's end; the restaurant car's raised roof (+0.45 m), no doors; the ICE 2's
     cab car 808 with its 3.8 m nose, doors 7.81 m from the tip and 1.32 m from the coupled end; window band 2.00 to
     2.82 m, red stripe 1.41 to 1.73 m over the rail */
  const I1 = { w: 3.02, H: 3.84, zb: 0.95, r: 0.5 };
  const i1Strips = dbStrips(I1.zb, 1.41, 1.73, 2.0, 2.82, I1.H, I1.r);
  const PC_NOSE = nose({ len: 3.2, plan: 0.22, drop: 0.36, rake: 1.9, zw: 1.55, chin: 0.35, curve: 1.05, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 2.35, 3.15, MT.GLASS, 0.012], [0.62, 1.05, 1.42, 1.58, MT.LAMP, 0.02], [-1.25, 1.25, 0.75, 1.1, MT.MASK, 0.06]] });
  const PC = (name) => car(name, { ...I1, zb: 0.75, len: 19.96, strips: dbStrips(0.75, 1.41, 1.73, 2.0, 2.82, I1.H, I1.r).map(([z, m]) => [z, m === MT.WIN ? MT.PAINT : m]), front: PC_NOSE,
    doors: [door(19.96 - 7.0, 0.7, 1.25, 3.1)], roof: [[2.0, 7.5, 0.95, 0.28], [9.0, 13.0, 0.9, 0.22]], bogies: [19.96 / 2 - 5.73, 19.96 / 2 + 5.73], base: 3.0, wr: 0.52, panto: [3.4], pantoZ: 0.25, under: [4.5, 15.5, 0.5] });
  const I1_PC = PC("rlIce1Pc");
  const i1Mid = (name, doors = [1.36, 25.11], o = {}) => car(name, { ...I1, len: 25.8, strips: i1Strips, doors: doors.map((d) => dbDoor(25.8, d - 0.3, 1.12, 1.21)),
    roof: [[2.2, 4.6, 0.9, 0.18]], bogies: [25.8 / 2 - 9.45, 25.8 / 2 + 9.45], base: 2.5, wr: 0.46, under: [6.0, 19.8, 0.55], ...o });
  const I1_M = i1Mid("rlIce1M"), I1_R = i1Mid("rlIce1R", [], { roof: [[3.0, 22.8, 1.25, 0.45]] });
  const I2_CAB_NOSE = nose({ len: 3.8, plan: 0.24, drop: 0.38, rake: 2.3, zw: 1.5, chin: 0.3, curve: 1.0, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.98, 0.98, 2.3, 3.1, MT.GLASS, 0.012], [0.6, 1.02, 1.4, 1.56, MT.LAMP, 0.02], [-1.2, 1.2, 0.75, 1.1, MT.MASK, 0.06]] });
  const I2_CAB = car("rlIce2Cab", { ...I1, len: 25.8, strips: i1Strips, front: I2_CAB_NOSE, doors: [dbDoor(25.8, 7.81, 1.07, 1.21), dbDoor(25.8, 25.8 - 1.32, 1.07, 1.21)],
    bogies: [25.8 / 2 - 8.95, 25.8 / 2 + 8.95], base: 2.5, wr: 0.46, sign: [25.8 - 6.4, 25.8 - 4.9, 2.86, 3.08], under: [6.0, 19.8, 0.55] });
  const ice1 = () => train([[I1_PC, 19.96, { gap: 0.6, axle: 0.2 }], [I1_M, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I1_R, 25.8], [I1_M, 25.8], [I1_M, 25.8],
    [I1_PC, 19.96, { rev: true, axle: 0.2 }]]);
  T.ICE1 = { kind: "rail", label: "ICE 1 (BR 401, 9 cars)", short: "ICE 1", w: I1.w, h: I1.H + 0.6, parts: ice1(), ...DBL };
  const ice2 = [[I1_PC, 19.96, { axle: 0.2 }], [I1_M, 25.8], [I1_M, 25.8], [I1_R, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I1_M, 25.8], [I2_CAB, 25.8, { rev: true, sign: true }]];
  T.ICE2 = { kind: "rail", label: "ICE 2 (BR 402, half-set)", short: "ICE 2", w: I1.w, h: I1.H + 0.6, parts: train(ice2), ...DBL };
  // (the half-set behind another, coupled cab car to cab car: its cab car first)
  T.ICE2r = { ...T.ICE2, label: "ICE 2 (BR 402, half-set, cab car first)", parts: train(ice2.slice().reverse().map(([m, len, o = {}]) => [m, len, { ...o, rev: !o.rev }])) };

  /* the ICE 3 (BR 403, Siemens Velaro predecessor; and BR 406), the Velaro D (BR 407) and the ICE 3neo (BR 408):
     8 cars, end cars 25.835 m (407 / 408: 26.035 m), middle cars 24.775 m, 2.95 m (2.924 m) wide, 3.89 m high, floor
     1.25 m, bogies 17.375 m apart; the 6.5 m nose; doors 1.0 m wide, the end car's one 8.8 m from the tip, the middle
     cars' 1.1 and 23.5 m from their front; pantographs on the transformer cars 2 and 7, at their inner ends; window
     band 1.95 to 2.75 m, red stripe 1.55 to 1.70 m */
  const I3 = { w: 2.95, H: 3.89, zb: 0.9, r: 0.62 };
  const i3Strips = dbStrips(I3.zb, 1.55, 1.7, 1.95, 2.75, I3.H, I3.r);
  const I3_NOSE = nose({ len: 6.5, plan: 0.34, drop: 0.5, rake: 3.9, zw: 1.25, chin: 0.3, curve: 0.85, pow: 1.6, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 1.95, 2.95, MT.GLASS, 0.012], [0.55, 0.95, 1.3, 1.44, MT.LAMP, 0.02]] });
  const i3End = (name, len, d, w = I3.w) => car(name, { ...I3, w, len: len - 0.3, strips: i3Strips, front: I3_NOSE, doors: [dbDoor(len - 0.3, d, 1.0, 1.25)], roof: [[2.5, 8.0, 0.85, 0.22]],
    bogies: [(len - 0.3) / 2 - 8.69, (len - 0.3) / 2 + 8.69], base: 2.5, wr: 0.46, sign: [len - 9.8, len - 8.3, 2.78, 2.98], under: [6.5, len - 9.0, 0.55] });
  const i3Mid = (name, doors, o = {}) => car(name, { ...I3, len: 24.175, strips: i3Strips, doors: doors.map((d) => dbDoor(24.175, d - 0.3, 1.0, 1.25)), roof: [[2.2, 5.0, 0.85, 0.2]],
    bogies: [24.175 / 2 - 8.69, 24.175 / 2 + 8.69], base: 2.5, wr: 0.46, under: [5.5, 18.6, 0.55], ...o });
  const I3_E = i3End("rlIce3E", 25.835, 8.78), I3_T = i3Mid("rlIce3T", [1.07, 23.45], { panto: [3.6], roof: [[2.0, 7.0, 0.9, 0.3]] }), I3_M = i3Mid("rlIce3M", [1.15, 23.6]), I3_B = i3Mid("rlIce3B", [10.9]);
  const I7_E = i3End("rlIce7E", 26.035, 8.47, 2.924);
  const ice3 = (E, len) => train([[E, len - 0.3, { axle: 0.16 }], [I3_T, 24.175], [I3_M, 24.175], [I3_B, 24.175], [I3_M, 24.175], [I3_M, 24.175], [I3_T, 24.175, { rev: true }], [E, len - 0.3, { rev: true, sign: true, axle: 0.16 }]]);
  T.ICE3 = { kind: "rail", label: "ICE 3 (BR 403)", short: "ICE 3", w: I3.w, h: I3.H + 0.6, parts: ice3(I3_E, 25.835), ...DBL };
  T.ICE3D = { kind: "rail", label: "ICE 3 Velaro D (BR 407)", short: "ICE 3 (Velaro D)", w: 2.924, h: I3.H + 0.6, parts: ice3(I7_E, 26.035), ...DBL };
  T.ICE3N = { kind: "rail", label: "ICE 3neo (BR 408)", short: "ICE 3neo", w: 2.924, h: I3.H + 0.6, parts: ice3(I7_E, 26.035), ...DBL };

  /* the ICE 4 (BR 412, Siemens): end cars 29.106 m, middle cars 28.75 m, 2.852 m wide, 3.87 m high, floor 1.22 m,
     bogies 19.5 m apart; the 5.5 m nose, flatter than the ICE 3's; doors 1.15 m wide, the end car's 8.48 and 27.65 m
     from the tip, the middle cars' 1.3 and 27.3 m; no doors on the restaurant car; the pantographs on cars 3 and 5
     (and the long ones' third and third-last); 7 cars 201.96 m, 12 cars 345.71 m, 13 cars 374.46 m */
  const I4 = { w: 2.852, H: 3.87, zb: 0.9, r: 0.55 };
  const i4Strips = dbStrips(I4.zb, 1.55, 1.7, 1.95, 2.75, I4.H, I4.r);
  const I4_NOSE = nose({ len: 5.5, plan: 0.3, drop: 0.42, rake: 3.1, zw: 1.3, chin: 0.28, curve: 1.0, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.98, 0.98, 2.0, 2.98, MT.GLASS, 0.012], [0.55, 0.98, 1.32, 1.46, MT.LAMP, 0.02], [-1.1, 1.1, 0.9, 1.2, MT.REDL, 0.04]] });
  const I4_E = car("rlIce4E", { ...I4, len: 28.806, strips: i4Strips, front: I4_NOSE, doors: [dbDoor(28.806, 8.48, 1.15, 1.22), dbDoor(28.806, 27.65 - 0.3, 1.15, 1.22)], roof: [[2.5, 9.0, 0.85, 0.22]],
    bogies: [28.806 / 2 - 9.75, 28.806 / 2 + 9.75], base: 2.5, wr: 0.46, sign: [28.806 - 10.2, 28.806 - 8.7, 2.78, 2.98], under: [7.0, 21.0, 0.55] });
  const i4Mid = (name, doors, o = {}) => car(name, { ...I4, len: 28.15, strips: i4Strips, doors: doors.map((d) => dbDoor(28.15, d - 0.3, 1.15, 1.22)), roof: [[2.2, 5.0, 0.85, 0.2]],
    bogies: [28.15 / 2 - 9.75, 28.15 / 2 + 9.75], base: 2.5, wr: 0.46, under: [6.5, 21.6, 0.55], ...o });
  const I4_M = i4Mid("rlIce4M", [1.3, 27.3]), I4_P = i4Mid("rlIce4P", [1.3, 27.3], { panto: [4.0], roof: [[2.2, 9.0, 0.9, 0.3]] }), I4_R = i4Mid("rlIce4R", []);
  const ice4 = (n) => {
    const mids = Array.from({ length: n - 2 }, (_, i) => (i === 1 || i === n - 4 ? I4_P : i === Math.floor((n - 2) / 2) ? I4_R : I4_M));
    return train([[I4_E, 28.806, { axle: 0.16 }], ...mids.map((m) => [m, 28.15]), [I4_E, 28.806, { rev: true, sign: true, axle: 0.16 }]]);
  };
  T.ICE4 = { kind: "rail", label: "ICE 4 (BR 412, 7 cars)", short: "ICE 4", w: I4.w, h: I4.H + 0.6, parts: ice4(7), ...DBL };
  T.ICE4x12 = { kind: "rail", label: "ICE 4 (BR 412, 12 cars)", short: "ICE 4", w: I4.w, h: I4.H + 0.6, parts: ice4(12), ...DBL };
  T.ICE4x13 = { kind: "rail", label: "ICE 4 (BR 412, 13 cars)", short: "ICE 4", w: I4.w, h: I4.H + 0.6, parts: ice4(13), ...DBL };

  /* the ICE T (BR 411, 7 cars, tilting): end cars 27.45 m, middle cars 25.90 m, 2.85 m wide, 3.91 m high, floor
     1.25 m, bogies 19.0 m apart; the 5.0 m nose; doors 1.0 m, the end car's 7.95 m from the tip, the middle cars' near
     their ends; a pantograph on each end car at its inner end; 184.40 m */
  const IT = { w: 2.85, H: 3.84, zb: 0.9, r: 0.62 };
  const itStrips = dbStrips(IT.zb, 1.55, 1.7, 1.95, 2.75, IT.H, IT.r);
  const IT_NOSE = nose({ len: 5.0, plan: 0.3, drop: 0.42, rake: 2.8, zw: 1.3, chin: 0.25, curve: 0.95, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 1.98, 3.05, MT.GLASS, 0.012], [0.55, 0.95, 1.3, 1.44, MT.LAMP, 0.02]] });
  const IT_E = car("rlIceTE", { ...IT, len: 27.15, strips: itStrips, front: IT_NOSE, doors: [dbDoor(27.15, 7.95, 1.0, 1.25)], roof: [[3.0, 8.0, 0.85, 0.22]], panto: [2.6],
    bogies: [27.15 / 2 - 9.5, 27.15 / 2 + 9.5], base: 2.5, wr: 0.45, sign: [27.15 - 9.4, 27.15 - 7.9, 2.78, 2.98], under: [7.0, 20.0, 0.55] });
  const itMid = (name, doors) => car(name, { ...IT, len: 25.3, strips: itStrips, doors: doors.map((d) => dbDoor(25.3, d - 0.3, 1.0, 1.25)), roof: [[2.2, 5.0, 0.85, 0.2]],
    bogies: [25.3 / 2 - 9.5, 25.3 / 2 + 9.5], base: 2.5, wr: 0.45, under: [6.0, 19.3, 0.55] });
  const IT_M1 = itMid("rlIceTM1", [6.13, 24.92]), IT_M = itMid("rlIceTM", [1.0, 19.3]);
  T.ICET = { kind: "rail", label: "ICE T (BR 411, 7 cars)", short: "ICE T", w: IT.w, h: IT.H + 0.6, ...DBL,
    parts: train([[IT_E, 27.15, { axle: 0.16 }], [IT_M1, 25.3], [IT_M, 25.3], [IT_M, 25.3], [IT_M, 25.3], [IT_M1, 25.3, { rev: true }], [IT_E, 27.15, { rev: true, sign: true, axle: 0.16 }]]) };

  /* the locomotives of the IC and EC trains: the TRAXX (BR 146.5, 147: 18.9 m, a flat cab), the BR 101 (19.1 m) and
     the Vectron (BR 193 and its kin: 18.98 m); 3.0 m wide, about 4.3 m high, bogies about 10.4 m apart */
  const LOKF = (len) => nose({ len, plan: 0.1, drop: 0.12, rake: 0.55, zw: 2.0, chin: 0.15, mats: {}, cap: { [MT.PAINT]: MT.PAINT },
    items: [[-1.1, 1.1, 2.45, 3.35, MT.GLASS, 0.012], [0.82, 1.2, 1.5, 1.66, MT.LAMP, 0.02], [-0.22, 0.22, 3.5, 3.6, MT.LAMP, 0.02], [-1.2, 1.2, 1.0, 1.4, MT.MASK, 0.08]] });
  const loco = (name, len, strips, front, bog = 10.4) => car(name, { ...LOK, len, strips, front, back: front, doors: [door(len - 2.4, 0.7, 1.3, 3.2), door(2.4, 0.7, 1.3, 3.2)],
    roof: [[4.0, len - 4.0, 0.85, 0.16]], bogies: [len / 2 - bog / 2, len / 2 + bog / 2], base: 2.6, wr: 0.625, panto: [3.6, len - 3.6], pantoZ: 0.16, under: [6.0, len - 6.0, 0.6] });
  const dbLokStrips = [[1.45, MT.DARK], [1.62, MT.REDL], [LOK.H - LOK.r, MT.PAINT]];
  const TRAXX_DB = loco("rlTraxxDb", 18.6, dbLokStrips, LOKF(1.0));
  const VECTRON_DB = loco("rlVectronDb", 18.68, dbLokStrips, LOKF(1.3));
  const L101 = loco("rl101", 18.8, [[1.45, MT.DARK], [3.3, MT.REDL], [LOK.H - LOK.r, MT.REDL]], LOKF(0.9));

  /* the IC2 (Bombardier Twindexx Vario): a BR 146.5 and five double-deck cars, the cab car DBpbzfa 27.27 m, the
     others 26.80 m; 2.784 m wide, 4.632 m high; doors 1.8 m in the low middle (the cab car's 1.3 m); light grey with
     a red band along the lower deck's windows */
  const TW = { w: 2.784, H: 4.632, zb: 0.38, r: 0.55 };
  const twStrips = [[0.5, MT.DARK], [0.95, MT.PAINT], [1.1, MT.REDL], [1.25, MT.PAINT], [2.15, MT.WIN], [2.75, MT.PAINT], [3.75, MT.WIN], [TW.H - TW.r, MT.PAINT]];
  const TW_NOSE = nose({ len: 2.0, plan: 0.2, drop: 0.16, rake: 1.0, zw: 2.6, chin: 0.1, mats: { [MT.WIN]: MT.GLASS, [MT.REDL]: MT.REDL }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.02, 1.02, 2.75, 3.75, MT.GLASS, 0.012], [-0.75, 0.75, 3.82, 4.0, MT.SIGN, 0.03], [0.74, 1.1, 1.0, 1.14, MT.LAMP, 0.02], [-1.15, 1.15, 0.42, 0.74, MT.MASK, 0.05]] });
  const twDoor = (len, d, w) => door(len - d, w, 0.6, 2.6, MT.DOOR);
  const TW_M = car("rlTwM", { ...TW, len: 26.2, strips: twStrips, doors: [twDoor(26.2, 3.49, 1.8), twDoor(26.2, 23.28 - 0.3, 1.8)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [26.2 / 2 - 10, 26.2 / 2 + 10], base: 2.5 });
  const TW_CAB = car("rlTwCab", { ...TW, len: 26.67, strips: twStrips, front: TW_NOSE, doors: [twDoor(26.67, 7.08, 1.3), twDoor(26.67, 20.35, 1.3)], sign: [26.67 - 5.6, 26.67 - 4.1, 3.82, 4.05],
    roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [26.67 / 2 - 10, 26.67 / 2 + 10], base: 2.5 });
  const ic2 = (cabFirst) => {
    const p = [[TRAXX_DB, 18.6, { gap: 0.9, axle: 0.24 }], ...Array.from({ length: 4 }, () => [TW_M, 26.2, { joint: GANG_DD }]), [TW_CAB, 26.67, { rev: true, sign: true, joint: GANG_DD }]];
    const t = train(p);
    t[1].joint = BUFFER;
    return cabFirst ? t.reverse().map((q, i, a) => ({ ...q, rev: !q.rev, gap: i === a.length - 1 ? 0 : a[i + 1].gap, joint: i === 0 ? null : a[i - 1].joint })) : t;
  };
  T.IC2 = { kind: "rail", label: "IC2 (Twindexx, BR 146.5)", short: "IC2", w: TW.w, h: TW.H + 0.5, parts: ic2(false), ...DBL };
  T.IC2p = { ...T.IC2, label: "IC2 (Twindexx), cab car in front", parts: ic2(true) };

  /* the IC2 KISS (Stadler, BR 4110: four cars, 100.36 m, end cars 25.36 m, middle 24.82 m, 2.8 m wide, 4.595 m high,
     floor 570 mm; sold to ÖBB in 2025) and the CFL's KISS on IC 37 (same body, CFL's livery), on the KISS meshes above */
  T.KISSDB = { kind: "rail", label: "IC2 KISS (Stadler, BR 4110)", short: "IC2 KISS", w: KS.w, h: KS.H + 0.5, parts: kiss(KI_E, KI_M, 25.0, 24.25, 2), ...DBL };
  T.KISSCFL = { kind: "rail", label: "CFL KISS (Stadler, IC 37)", short: "KISS", w: KS.w, h: KS.H + 0.5, parts: kiss(KW_E, KW_M, 25.0, 24.25, 2), c1: L("#E9ECEE"), c2: L("#C4C8CB"), c3: L("#0A6CB5") };

  /* the IC1: a BR 101 (or a Vectron) and IC coaches, 26.40 m, 2.825 m wide, 4.05 m high, bogies 19.0 m apart, single
     doors 0.8 m near the car ends; light grey with the red stripe under the windows; the cab car Bpmbdzf last */
  const icStrips = [[1.15, MT.DARK], [1.55, MT.PAINT], [1.72, MT.REDL], [1.95, MT.PAINT], [2.9, MT.WIN], [CS.H - CS.r, MT.PAINT]];
  const IC_M = car("rlIcM", { ...CS, len: 25.8, strips: icStrips, doors: [door(1.0 - 0.3 + 0.0, 0.8, 1.22, 3.15), door(25.8 - 0.7, 0.8, 1.22, 3.15)], bogies: [25.8 / 2 - 9.5, 25.8 / 2 + 9.5], base: 2.5, under: [6.5, 19.3, 0.6] });
  const IC_CAB = car("rlIcCab", { ...CS, len: 26.15, strips: icStrips, front: LOKF(0.6), doors: [door(2.2, 0.8, 1.22, 3.15), door(26.15 - 3.4, 0.8, 1.22, 3.15)], bogies: [26.15 / 2 - 9.5, 26.15 / 2 + 9.5], base: 2.5,
    sign: [26.15 - 5.4, 26.15 - 3.9, 3.0, 3.2] });
  T.IC1 = { kind: "rail", label: "IC (BR 101 and IC coaches)", short: "IC", w: CS.w, h: CS.H + 0.5, ...DBL,
    parts: lokFirst(L101, 18.8, [...Array.from({ length: 6 }, () => [IC_M, 25.8]), [IC_CAB, 26.15, { rev: true, sign: true }]]) };
  T.IC1v = { ...T.IC1, label: "IC (Vectron BR 193 and IC coaches)", parts: lokFirst(VECTRON_DB, 18.68, [...Array.from({ length: 6 }, () => [IC_M, 25.8]), [IC_CAB, 26.15, { rev: true, sign: true }]]) };

  /* the ICE L (Talgo 230 cars behind a Vectron, BR 105 to follow): 17 cars, end cars 18.3 m, middle cars 13.3 m on
     single axles shared between them, 2.9 m wide, 3.6 m high (the end cars 3.8 m), floor 760 mm; a door each side
     per car; light grey with the red stripe along the sill, dark grey below */
  const TG = { w: 2.9, H: 3.6, zb: 0.32, r: 0.55 };
  const tgStrips = [[0.6, MT.DARK], [1.3, MT.PAINT], [1.4, MT.REDL], [1.55, MT.PAINT], [2.55, MT.WIN], [TG.H - TG.r, MT.PAINT]];
  const TG_M = car("rlTalgoM", { ...TG, len: 12.7, strips: tgStrips, doors: [door(12.7 - 11.93 + 0.3, 0.9, 0.78, 2.78)], bogies: [0], base: 0.01, wr: 0.44, roof: [[4.0, 9.0, 0.8, 0.14]] });
  const TG_E = car("rlTalgoE", { ...TG, H: 3.8, len: 17.7, strips: tgStrips, doors: [door(17.7 - 8.6, 0.9, 0.78, 2.78)], bogies: [3.2, 17.7], base: 2.4, wr: 0.44, roof: [[4.0, 12.0, 0.85, 0.18]] });
  const TG_CAB = car("rlTalgoCab", { ...TG, H: 3.8, len: 17.7, strips: tgStrips, front: LOKF(1.2), bogies: [17.7 - 3.2, 0], base: 2.4, wr: 0.44, sign: [17.7 - 4.8, 17.7 - 3.3, 2.7, 2.9] });
  const talgo = (lok, lokLen, n) => lokFirst(lok, lokLen, [[TG_E, 17.7, { joint: GANG_LOW }], ...Array.from({ length: n }, () => [TG_M, 12.7, { joint: GANG_LOW, axle: 0 }]), [TG_CAB, 17.7, { rev: true, sign: true, joint: GANG_LOW }]]);
  T.ICEL = { kind: "rail", label: "ICE L (Talgo 230 with a Vectron)", short: "ICE L", w: TG.w, h: 4.3, parts: talgo(VECTRON_DB, 18.68, 15), ...DBL };

  /* the EC and ECE stock on Germany's lines. SBB's red is close enough to the shader's fixed red line colour to be
     drawn with it (the noses, the thin line); SBB white c1 */
  const SBBL = { c1: L("#F2F3F3"), c2: L("#C7CBCE"), c3: L("#9AA1A8") };
  /* the Giruno (Stadler SMILE, SBB RABe 501, ECE Frankfurt and Hamburg to Basel and Milano): 11 cars, 202.0 m, cab
     cars 22.25 m, middle cars 17.5 m, 2.90 m wide, 4.255 m high, low floor 0.94 m (1.20 m over the bogies); a door
     each side per car (the cab cars' 14.8 and 7.9 m from the tip), none on the restaurant car; pantographs on cars B,
     D, F and H; white, a dark window band, the red nose */
  const GI = { w: 2.9, H: 4.15, zb: 0.4, r: 0.6 };
  const giStrips = [[0.62, MT.DARK], [1.6, MT.PAINT], [2.5, MT.WIN], [GI.H - GI.r, MT.PAINT]];
  const GI_NOSE = nose({ len: 4.5, plan: 0.3, drop: 0.42, rake: 2.6, zw: 1.0, chin: 0.25, curve: 1.0, mats: { [MT.WIN]: MT.GLASS, [MT.PAINT]: MT.REDL, [MT.DARK]: MT.REDL }, cap: { [MT.PAINT]: MT.REDL, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 1.75, 2.85, MT.GLASS, 0.012], [0.6, 1.0, 1.0, 1.14, MT.LAMP, 0.02]] });
  const giDoor = (len, d) => door(len - d, 0.9, 0.96, 2.96, MT.DOOR);
  const giEnd = (name, d) => car(name, { ...GI, len: 21.95, strips: giStrips, front: GI_NOSE, doors: [giDoor(21.95, d)], roof: [[2.0, 7.0, 0.9, 0.25]], bogies: [21.95 / 2 - 8.55, 21.95 / 2 + 8.55], base: 2.6, wr: 0.46,
    sign: [21.95 - 6.8, 21.95 - 5.3, 2.62, 2.82] });
  const giMid = (name, doors, panto = false) => car(name, { ...GI, len: 16.9, strips: giStrips, doors: doors.map((d) => giDoor(16.9, d)), roof: [[2.0, 5.0, 0.85, 0.22]], bogies: [16.9 / 2 - 6.0, 16.9 / 2 + 6.0], base: 2.4, wr: 0.43, panto: panto ? [3.0] : [] });
  const GI_L = giEnd("rlGiL", 14.8), GI_A = giEnd("rlGiA", 7.9), GI_1 = giMid("rlGi1", [11.3]), GI_P = giMid("rlGiP", [6.9], true), GI_R = giMid("rlGiR", []);
  const giruno = (first = true, last = true) => unit([[GI_L, 21.95, { axle: 0.15 }], [GI_1, 16.9], [GI_1, 16.9], [GI_P, 16.9], [GI_R, 16.9], [GI_P, 16.9], [GI_1, 16.9], [GI_P, 16.9], [GI_1, 16.9], [GI_P, 16.9], [GI_A, 21.95, { axle: 0.15 }]], first, last, first && !last ? 1.0 : 0);
  T.GIR = { kind: "rail", label: "Giruno (SBB RABe 501)", short: "Giruno", w: GI.w, h: GI.H + 0.6, parts: giruno(), ...SBBL };
  T.GIRx2 = { kind: "rail", label: "Giruno, two units (SBB RABe 501)", short: "Giruno", w: GI.w, h: GI.H + 0.6, parts: [...giruno(true, false), ...giruno(false, true)], ...SBBL };

  /* the Astoro (Alstom ETR 610, SBB RABe 503; ECE München to Zürich, EC to Milano): 7 cars, 187.4 m, end cars 28.2 m,
     middle cars 26.2 m, 2.83 m wide, tilting; the end car's door 6.5 m from the tip, the middle cars' 1.3 and 24.9 m;
     the long Pendolino nose with its red cap; white, a dark window band with a thin red line over it */
  const AS = { w: 2.83, H: 3.95, zb: 0.55, r: 0.65 };
  const asStrips = [[0.95, MT.DARK], [1.9, MT.PAINT], [2.6, MT.WIN], [2.68, MT.REDL], [AS.H - AS.r, MT.PAINT]];
  const AS_NOSE = nose({ len: 4.5, plan: 0.36, drop: 0.48, rake: 2.4, zw: 1.1, chin: 0.3, curve: 1.0, pow: 1.7, mats: { [MT.WIN]: MT.GLASS, [MT.PAINT]: MT.REDL, [MT.DARK]: MT.REDL }, cap: { [MT.PAINT]: MT.REDL, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 1.95, 2.95, MT.GLASS, 0.012], [0.55, 0.95, 1.15, 1.3, MT.LAMP, 0.02]] });
  const asDoor = (len, d) => door(len - d, 0.85, 1.25, 3.2, MT.DOOR);
  const AS_E = car("rlAsE", { ...AS, len: 27.9, strips: asStrips, front: AS_NOSE, doors: [asDoor(27.9, 6.5)], roof: [[3.0, 9.0, 0.85, 0.25]], bogies: [27.9 / 2 - 9.5, 27.9 / 2 + 9.5], base: 2.7, wr: 0.45,
    sign: [27.9 - 8.4, 27.9 - 6.9, 2.7, 2.9] });
  const asMid = (name, doors, panto = 0) => car(name, { ...AS, len: 25.6, strips: asStrips, doors: doors.map((d) => asDoor(25.6, d - 0.3)), roof: [[2.0, 5.0, 0.85, 0.22]], bogies: [25.6 / 2 - 9.5, 25.6 / 2 + 9.5], base: 2.7, wr: 0.45,
    panto: panto ? [4.0, ...(panto > 1 ? [21.6] : [])] : [] });
  const AS_M = asMid("rlAsM", [1.3, 24.9]), AS_P1 = asMid("rlAsP1", [1.3], 1), AS_P2 = asMid("rlAsP2", [1.3, 24.9], 2);
  T.AST = { kind: "rail", label: "Astoro (SBB RABe 503, ETR 610)", short: "Astoro", w: AS.w, h: AS.H + 0.6, ...SBBL,
    parts: unit([[AS_E, 27.9, { axle: 0.15 }], [AS_M, 25.6], [AS_P1, 25.6], [AS_P2, 25.6], [AS_P2, 25.6, { rev: true }], [AS_P1, 25.6, { rev: true }], [AS_E, 27.9, { axle: 0.15 }]], true, true, 0) };

  /* the ČD ComfortJet (Siemens Viaggio Comfort, as the new Railjet; RJ Hamburg, Berlin, Praha, Wien, Budapest, and to
     København): a Vectron and nine cars, the bike car at the loco 26.45 m, seven of 26.50 m, the cab car 26.85 m;
     2.825 m wide, 4.05 m high, floor 1.25 m; ČD's dark blue with a light blue line along the sill */
  const CDL = { c1: L("#1E3F66"), c2: L("#C9CDD2"), c3: L("#4FB3E8") };
  const cjtStrips = [[1.15, MT.DARK], [1.25, MT.PAINT3], [1.86, MT.PAINT], [2.98, MT.WIN], [RJ.H - RJ.r, MT.PAINT]];
  const cjtCar = (name, len, doors, o = {}) => car(name, { ...RJ, len, strips: cjtStrips, doors: doors.map((d) => door(len - d, 0.85, 1.25, 3.2, MT.DOOR)), roof: [[2.5, 5.0, 0.8, 0.22]],
    bogies: [len / 2 - 9.5, len / 2 + 9.5], base: 2.5, under: [7.0, len - 7.0, 0.55], ...o });
  const CJT_M = cjtCar("rlCjtM", 25.9, [1.21, 25.29 - 0.6]), CJT_E = cjtCar("rlCjtE", 25.85, [1.19, 25.04 - 0.6]);
  const CJT_CAB = cjtCar("rlCjtCab", 26.25, [6.84, 25.59 - 0.6], { front: NG_CAB_NOSE, sign: [21.8, 23.4, 3.05, 3.25] });
  const VECTRON_CD = loco("rlVectronCd", 18.68, [[1.45, MT.DARK], [1.55, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], LOKF(1.3));
  T.CJT = { kind: "rail", label: "ČD ComfortJet (Vectron and 9 cars)", short: "ComfortJet", w: RJ.w, h: RJ.H + 0.5, ...CDL,
    parts: lokFirst(VECTRON_CD, 18.68, [[CJT_E, 25.85], ...Array.from({ length: 7 }, () => [CJT_M, 25.9]), [CJT_CAB, 26.25, { rev: true, sign: true }]]) };
  T.CJTp = { ...T.CJT, label: "ČD ComfortJet, cab car in front", parts: cabFirst(VECTRON_CD, 18.68, [[CJT_E, 25.85], ...Array.from({ length: 7 }, () => [CJT_M, 25.9]), [CJT_CAB, 26.25, { rev: true, sign: true }]]) };

  /* DSB's EC Hamburg to København: Talgo 230 cars (as the ICE L's) behind a DSB Vectron (EB), 15 cars; light grey
     with DSB's red line; the Vectron red */
  const VECTRON_DSB = loco("rlVectronDsb", 18.68, [[1.45, MT.DARK], [LOK.H - LOK.r, MT.REDL]], LOKF(1.3));
  T.DSBT = { kind: "rail", label: "DSB Talgo 230 with a Vectron", short: "Talgo", w: TG.w, h: 4.3, parts: talgo(VECTRON_DSB, 18.68, 13), c1: L("#E9EAEC"), c2: L("#C4C8CB"), c3: L("#B41730") };

  /* PKP Intercity's EC Berlin to Warszawa, Kraków, Przemyśl: a Taurus (EU44 Husarz, 19.58 m) and six coaches about
     24.5 m (not found in a source: estimated), light grey with PKP's navy band below */
  const PKPL = { c1: L("#E8E8E8"), c2: L("#C9CDCF"), c3: L("#1E2C5A") };
  const pkpStrips = [[1.15, MT.DARK], [1.7, MT.PAINT3], [1.95, MT.PAINT], [2.9, MT.WIN], [CS.H - CS.r, MT.PAINT]];
  const PKP_M = car("rlPkpM", { ...CS, len: 23.9, strips: pkpStrips, doors: [door(1.2, 0.85, 1.22, 3.15), door(23.9 - 1.2, 0.85, 1.22, 3.15)], bogies: [23.9 / 2 - 8.5, 23.9 / 2 + 8.5], base: 2.5, under: [6.0, 17.9, 0.6] });
  const TAURUS_PKP = taurus("rlTaurusPkp", [[1.5, MT.DARK], [1.8, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], 19.3);
  T.PKP = { kind: "rail", label: "PKP Intercity coaches with a Taurus (EU44)", short: "PKP Intercity", w: CS.w, h: CS.H + 0.5, parts: lokFirst(TAURUS_PKP, 19.3, Array.from({ length: 6 }, () => [PKP_M, 23.9])), ...PKPL };

  /* ---------- Switzerland's trains (docs/vehicles.md, "Switzerland's trains"; Bogen page "Züge Europa"): SBB white,
     dark window bands, red fronts (the shader's fixed red), red doors on the double-deck trains (c3) ---------- */
  const SBBR = { c1: L("#F2F3F3"), c2: L("#C7CBCE"), c3: L("#D8101A") };
  const redFront = (o) => nose({ ...o, mats: { [MT.WIN]: MT.GLASS, [MT.PAINT]: MT.REDL, [MT.DARK]: MT.REDL, [MT.PAINT3]: MT.REDL }, cap: { [MT.PAINT]: MT.REDL, [MT.WIN]: MT.GLASS } });
  /* the Re 460 (SLM/ABB "Lok 2000"): 18.5 m, rounded noses, all red, bogies 11.0 m apart, two pantographs */
  const RE460 = car("rlRe460", { ...LOK, len: 18.2, strips: [[1.2, MT.DARK], [LOK.H - LOK.r, MT.REDL]],
    front: nose({ len: 1.6, plan: 0.18, drop: 0.24, rake: 1.0, zw: 1.9, chin: 0.25, curve: 1.1, mats: {}, cap: { [MT.REDL]: MT.REDL }, items: [[-1.05, 1.05, 2.4, 3.3, MT.GLASS, 0.012], [0.8, 1.15, 1.45, 1.6, MT.LAMP, 0.02]] }),
    back: nose({ len: 1.6, plan: 0.18, drop: 0.24, rake: 1.0, zw: 1.9, chin: 0.25, curve: 1.1, mats: {}, cap: { [MT.REDL]: MT.REDL }, items: [[-1.05, 1.05, 2.4, 3.3, MT.GLASS, 0.012], [0.8, 1.15, 1.45, 1.6, MT.LAMP, 0.02]] }),
    doors: [door(18.2 - 2.6, 0.7, 1.3, 3.2), door(2.6, 0.7, 1.3, 3.2)], roof: [[4.0, 14.2, 0.85, 0.16]], bogies: [9.1 - 5.5, 9.1 + 5.5], base: 2.8, wr: 0.55, panto: [3.6, 14.6], pantoZ: 0.16, under: [6.0, 12.2, 0.6] });

  /* the IC2000 double-deck cars (SBB, with a Re 460): 26.80 m, 2.825 m wide, 4.595 m high, doors 6.3 and 20.5 m from
     a car's end, the cab car Bt; eight cars as usual, 232.9 m with the locomotive (the formation varies); white with
     anthracite bands at the top and the bottom, red doors */
  const ID = { w: 2.825, H: 4.595, zb: 0.3, r: 0.55 };
  const idStrips = [[0.95, MT.DARK], [1.0, MT.PAINT], [1.95, MT.WIN], [2.55, MT.PAINT], [3.35, MT.WIN], [ID.H - ID.r, MT.DARK]];
  const ID_M = car("rlIdM", { ...ID, len: 26.2, strips: idStrips, doors: [door(26.2 - 6.3, 1.4, 0.6, 2.6, MT.DOOR), door(26.2 - 20.5, 1.4, 0.6, 2.6, MT.DOOR)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [26.2 / 2 - 10, 26.2 / 2 + 10], base: 2.5 });
  const ID_CAB = car("rlIdCab", { ...ID, len: 26.2, strips: idStrips, front: redFront({ len: 1.8, plan: 0.16, drop: 0.12, rake: 0.8, zw: 2.6, chin: 0.1, items: [[-1.02, 1.02, 2.65, 3.6, MT.GLASS, 0.012], [-0.75, 0.75, 3.7, 3.9, MT.SIGN, 0.03], [0.74, 1.1, 1.0, 1.14, MT.LAMP, 0.02]] }),
    doors: [door(26.2 - 6.3, 1.4, 0.6, 2.6, MT.DOOR), door(26.2 - 20.5, 1.4, 0.6, 2.6, MT.DOOR)], sign: [26.2 - 5.0, 26.2 - 3.5, 3.6, 3.82], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [26.2 / 2 - 10, 26.2 / 2 + 10], base: 2.5 });
  const ic2000 = [...Array.from({ length: 7 }, () => [ID_M, 26.2, { joint: GANG_DD }]), [ID_CAB, 26.2, { rev: true, sign: true, joint: GANG_DD }]];
  T.IC2000 = { kind: "rail", label: "IC2000 (SBB, Re 460 and 8 double-deck cars)", short: "IC2000", w: ID.w, h: ID.H + 0.5, parts: lokFirst(RE460, 18.2, ic2000), ...SBBR };
  T.IC2000p = { ...T.IC2000, label: "IC2000, cab car in front", parts: cabFirst(RE460, 18.2, ic2000) };

  /* the FV-Dosto (Bombardier / Alstom Twindexx Swiss Express, SBB RABe 502): 8 cars 200.6 m (end cars 25.6 m, middle
     cars 24.9 m), 4 cars 101.0 m; 2.80 m wide, 4.59 m high; doors 1.6 m, the end car's 9.48 and 18.88 m from the tip,
     the middle cars' 6.69 and 18.18 m; a pantograph on each end car about 5 m behind its coupled end; white, dark
     window bands on both decks, the red front and red doors */
  const FD = { w: 2.8, H: 4.59, zb: 0.3, r: 0.55 };
  const fdStrips = [[0.95, MT.DARK], [1.0, MT.PAINT], [1.9, MT.WIN], [2.9, MT.PAINT], [3.7, MT.WIN], [FD.H - FD.r, MT.PAINT]];
  const FD_NOSE = redFront({ len: 3.75, plan: 0.26, drop: 0.3, rake: 2.0, zw: 1.6, chin: 0.2, curve: 1.0, items: [[-1.0, 1.0, 2.2, 3.55, MT.GLASS, 0.012], [-0.72, 0.72, 3.62, 3.82, MT.SIGN, 0.03], [0.6, 1.0, 1.05, 1.2, MT.LAMP, 0.02]] });
  const fdDoor = (len, d) => door(len - d, 1.6, 0.6, 2.6, MT.DOOR);
  const FD_E = car("rlFdE", { ...FD, len: 25.0, strips: fdStrips, front: FD_NOSE, doors: [fdDoor(25.0, 9.48), fdDoor(25.0, 18.88)], panto: [4.7], roof: [[2.0, 7.5, 0.85, 0.18]],
    bogies: [25.0 / 2 - 8.5, 25.0 / 2 + 8.5], base: 2.6, wr: 0.46, sign: [25.0 - 7.6, 25.0 - 6.1, 3.62, 3.84] });
  const FD_M = car("rlFdM", { ...FD, len: 24.3, strips: fdStrips, doors: [fdDoor(24.3, 6.69 - 0.3), fdDoor(24.3, 18.18 - 0.3)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [24.3 / 2 - 9.05, 24.3 / 2 + 9.05], base: 2.6, wr: 0.46 });
  const fdosto = (mids, first = true, last = true, gapAfter = 0) => unit([[FD_E, 25.0, { axle: 0.14 }], ...Array.from({ length: mids }, () => [FD_M, 24.3, { joint: GANG_DD, axle: 0.12 }]), [FD_E, 25.0, { joint: GANG_DD, axle: 0.14 }]], first, last, gapAfter);
  T.FVD = { kind: "rail", label: "FV-Dosto (SBB RABe 502, 8 cars)", short: "FV-Dosto", w: FD.w, h: FD.H + 0.5, parts: fdosto(6), ...SBBR };
  T.FVD4 = { kind: "rail", label: "FV-Dosto (SBB RABe 502, 4 cars)", short: "FV-Dosto", w: FD.w, h: FD.H + 0.5, parts: fdosto(2), ...SBBR };
  T.FVD4x2 = { kind: "rail", label: "FV-Dosto, two 4-car units", short: "FV-Dosto", w: FD.w, h: FD.H + 0.5, parts: [...fdosto(2, true, false, 1.0), ...fdosto(2, false, true, 0)], ...SBBR };

  /* the ICN (SBB RABDe 500, tilting): 7 cars 188.8 m, end cars 27.05 m, middle cars about 26.9 m, 2.83 m wide, 3.95 m
     high; the 4.8 m nose; doors 1.0 m near the car ends; pantographs on cars 3 and 5; white, a dark window band, the
     red front */
  const IN = { w: 2.83, H: 3.95, zb: 0.55, r: 0.62 };
  const inStrips = [[0.85, MT.DARK], [1.7, MT.PAINT], [2.5, MT.WIN], [IN.H - IN.r, MT.PAINT]];
  const IN_NOSE = redFront({ len: 4.8, plan: 0.32, drop: 0.42, rake: 2.6, zw: 1.2, chin: 0.28, curve: 1.0, items: [[-0.98, 0.98, 1.85, 2.9, MT.GLASS, 0.012], [0.58, 0.98, 1.1, 1.25, MT.LAMP, 0.02]] });
  const inDoor = (len, d) => door(len - d, 1.0, 1.15, 3.1, MT.DOOR);
  const IN_E = car("rlInE", { ...IN, len: 26.75, strips: inStrips, front: IN_NOSE, doors: [inDoor(26.75, 6.5), inDoor(26.75, 26.1 - 0.3)], roof: [[3.0, 8.0, 0.85, 0.22]],
    bogies: [26.75 / 2 - 9.5, 26.75 / 2 + 9.5], base: 2.6, wr: 0.45, sign: [26.75 - 8.3, 26.75 - 6.8, 2.62, 2.82] });
  const inMid = (name, panto) => car(name, { ...IN, len: 26.31, strips: inStrips, doors: [inDoor(26.31, 0.9 - 0.3), inDoor(26.31, 26.1 - 0.3)], roof: [[2.0, 5.0, 0.85, 0.2]],
    bogies: [26.31 / 2 - 9.5, 26.31 / 2 + 9.5], base: 2.6, wr: 0.45, panto: panto ? [4.0] : [] });
  const IN_M = inMid("rlInM", false), IN_P = inMid("rlInP", true);
  T.ICN = { kind: "rail", label: "ICN (SBB RABDe 500)", short: "ICN", w: IN.w, h: IN.H + 0.6, ...SBBR,
    parts: unit([[IN_E, 26.75, { axle: 0.15 }], [IN_M, 26.31], [IN_P, 26.31], [IN_M, 26.31], [IN_P, 26.31, { rev: true }], [IN_M, 26.31], [IN_E, 26.75, { axle: 0.15 }]], true, true, 0) };

  /* the FLIRT (Stadler, SBB RABe 521 / 523, TILO 524): 4 cars on shared (Jakobs) bogies, 74.08 m (end cars 20.94 m,
     middle cars 16.10 m), 2.88 m wide, 3.85 m high, floor 0.60 m; doors 1.3 m, the end car's 10.13 and 15.76 m from
     the tip, the middle cars' 5.37 and 11.0 m; one pantograph on a middle car; white, a dark window band, the red
     front, dark doors */
  const FL = { w: 2.88, H: 3.85, zb: 0.4, r: 0.55 };
  const flStrips = [[0.62, MT.DARK], [1.3, MT.PAINT], [2.3, MT.WIN], [FL.H - FL.r, MT.PAINT]];
  const FL_NOSE = redFront({ len: 2.4, plan: 0.24, drop: 0.24, rake: 1.2, zw: 1.25, chin: 0.15, curve: 1.1, items: [[-1.02, 1.02, 1.4, 3.0, MT.GLASS, 0.012], [-0.75, 0.75, 2.8, 2.98, MT.SIGN, 0.03], [0.72, 1.1, 0.95, 1.1, MT.LAMP, 0.02]] });
  const flDoor = (len, d) => door(len - d, 1.3, 0.62, 2.62, MT.DOORL);
  const FL_E = car("rlFlE", { ...FL, len: 20.64, strips: flStrips, front: FL_NOSE, doors: [flDoor(20.64, 10.13), flDoor(20.64, 15.76)], roof: [[20.64 - 4.4, 20.64 - 1.4, 0.9, 0.26], [4.0, 9.0, 0.85, 0.3]],
    bogies: [20.64 - 3.0, 0], base: 2.5, wr: 0.38, sign: [20.64 - 5.4, 20.64 - 3.9, 2.4, 2.62] });
  const flMid = (name, panto) => car(name, { ...FL, len: 15.8, strips: flStrips, doors: [flDoor(15.8, 5.37), flDoor(15.8, 11.0)], roof: [[5.0, 10.0, 0.9, 0.3]], bogies: [0, 15.8], base: 2.5, wr: 0.38, panto: panto ? [8.0] : [] });
  const FL_M = flMid("rlFlM", false), FL_P = flMid("rlFlP", true);
  const flirt = (first = true, last = true, gapAfter = 0) => unit([[FL_E, 20.64, { axle: 0.08, gap: 0.3 }], [FL_P, 15.8, { axle: 0, gap: 0.3 }], [FL_M, 15.8, { axle: 0, gap: 0.3 }], [FL_E, 20.64, { axle: 0.08 }]], first, last, gapAfter);
  T.FLIRT = { kind: "rail", label: "FLIRT (Stadler, SBB RABe 521 / 523)", short: "FLIRT", w: FL.w, h: FL.H + 0.5, parts: flirt(), c1: L("#F2F3F3"), c2: L("#C7CBCE"), c3: L("#3A3D42") };
  T.FLIRTx2 = { ...T.FLIRT, label: "FLIRT, two units", parts: [...flirt(true, false, 1.0), ...flirt(false, true, 0)] };

  /* ---------- France's and Eurostar's trains (docs/vehicles.md, "France's trains"; Bogen page "Züge Europa", section
     France). Liveries as colour zones: c1 the upper body, c3 the lower band, c2 the roof ---------- */
  // the TGV's power car (Alstom, TGV Réseau, Duplex and Euroduplex, PBKA): 22.15 m over couplers, 2.81 m wide, about
  // 4.0 m high, the long 4.8 m nose; Bo'Bo' bogies about 14 m apart, the pantograph over its inner end
  const TGV_PC = { w: 2.81, H: 4.0, zb: 0.95, r: 0.5 };
  const TGV_NOSE = nose({ len: 4.8, plan: 0.36, drop: 0.62, rake: 3.1, zw: 1.15, chin: 0.3, curve: 0.9, pow: 1.7, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 2.0, 2.95, MT.GLASS, 0.012], [0.5, 0.92, 1.25, 1.4, MT.LAMP, 0.02]] });
  const tgvPc = (name) => car(name, { ...TGV_PC, len: 21.55, strips: [[1.25, MT.DARK], [1.95, MT.PAINT3], [TGV_PC.H - TGV_PC.r, MT.PAINT]], front: TGV_NOSE,
    doors: [door(21.55 - 6.4, 0.7, 1.3, 3.1, MT.PAINT3)], roof: [[2.0, 9.5, 0.95, 0.26], [11.0, 14.0, 0.9, 0.2]], bogies: [3.3, 17.3], base: 3.0, wr: 0.46, panto: [2.6], pantoZ: 0.2, under: [5.0, 15.5, 0.55] });
  const TGV_P = tgvPc("rlTgvPc");
  // the TGV Duplex / Euroduplex (2N2) trailers on shared (Jakobs) bogies: the end trailers 21.845 m (their outer bogie
  // their own), the six middle ones 18.70 m; 200.19 m with the power cars; 2.904 m wide, 4.318 m high; two decks
  // (lower floor about 0.6 m, upper about 2.55 m); one door a side per trailer at one end, about 1.0 m above the rail
  const DX = { w: 2.904, H: 4.318, zb: 0.35, r: 0.62 };
  const dxStrips = [[0.6, MT.DARK], [1.0, MT.PAINT3], [1.8, MT.WIN], [2.62, MT.PAINT], [3.45, MT.WIN], [DX.H - DX.r, MT.PAINT]];
  const dxDoor = (a) => door(a, 0.9, 1.0, 3.0, MT.PAINT3);
  const DX_E = car("rlDxE", { ...DX, len: 21.545, strips: dxStrips, doors: [dxDoor(1.3)], roof: [[3.0, 6.0, 0.85, 0.12]], bogies: [21.545 - 2.6, 0], base: 3.0, wr: 0.46 });
  const DX_M = car("rlDxM", { ...DX, len: 18.4, strips: dxStrips, doors: [dxDoor(1.3)], roof: [[8.0, 10.0, 0.8, 0.12]], bogies: [0, 18.4], base: 3.0, wr: 0.46 });
  // (a set: the power car, eight trailers, the power car turned round; two coupled: 400 m, the inner noses dark)
  const tgvSet = (pc, E, M, nm, eLen, mLen, first = true, last = true) => [part(pc, 21.55, { gap: 0.6, axle: 0.2, sign: true, inner: !first }),
    part(E, eLen, { gap: 0.3, axle: 0.12, joint: GANG_DD }), ...Array.from({ length: nm }, (_, i) => part(M, mLen, { gap: 0.3, axle: 0, joint: GANG_DD, rev: i % 2 === 1 })),
    part(E, eLen, { gap: 0.6, axle: 0.12, joint: GANG_DD, rev: true }), part(pc, 21.55, { gap: last ? 0 : 1.0, axle: 0.2, rev: true, sign: true, joint: GANG_DD, inner: !last })];
  const duplex = (first, last) => tgvSet(TGV_P, DX_E, DX_M, 6, 21.545, 18.4, first, last);
  // the liveries: inOui (SNCF's Carmillon: pearl grey, a dark grey lower band), OUIGO (sky blue over pink), Lyria
  // (white over red)
  const INOUI = { c1: L("#DFE2E4"), c2: L("#C3C8CC"), c3: L("#4A4F57") };
  const OUIGO = { c1: L("#45B6E6"), c2: L("#C6CACC"), c3: L("#E3127F") };
  const LYRIA = { c1: L("#F1F2F2"), c2: L("#C8CCCF"), c3: L("#B8142F") };
  T.TGVD = { kind: "rail", label: "TGV Duplex / Euroduplex (inOui)", short: "TGV Duplex", w: DX.w, h: DX.H + 0.5, parts: duplex(true, true), ...INOUI };
  T.TGVDx2 = { ...T.TGVD, label: "TGV Duplex, two sets coupled", parts: [...duplex(true, false), ...duplex(false, true)] };
  T.OUGD = { kind: "rail", label: "OUIGO (TGV Duplex)", short: "OUIGO Duplex", w: DX.w, h: DX.H + 0.5, parts: duplex(true, true), ...OUIGO };
  T.OUGDx2 = { ...T.OUGD, label: "OUIGO, two Duplex sets coupled", parts: [...duplex(true, false), ...duplex(false, true)] };
  T.LYR = { kind: "rail", label: "TGV Lyria (Euroduplex)", short: "TGV Lyria", w: DX.w, h: DX.H + 0.5, parts: duplex(true, true), ...LYRIA };
  T.LYRx2 = { ...T.LYR, label: "TGV Lyria, two sets coupled", parts: [...duplex(true, false), ...duplex(false, true)] };

  /* the TGV M (Alstom Avelia Horizon, in service Paris to Marseille since November 2026): shorter power cars (about
     18.15 m), seven double-deck trailers (about 24.0 and 23.53 m: estimates to its about 202 m), 2.90 m wide, 4.32 m
     high, the low entrance (430 to 617 mm) on the lower deck: one wide door a side per trailer */
  const TM_NOSE = nose({ len: 4.4, plan: 0.38, drop: 0.7, rake: 3.0, zw: 1.05, chin: 0.25, curve: 0.85, pow: 1.6, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 2.1, 3.05, MT.GLASS, 0.012], [0.45, 0.95, 1.2, 1.32, MT.LAMP, 0.02]] });
  const TM_P = car("rlTgvMPc", { w: 2.9, H: 4.32, zb: 0.6, r: 0.62, len: 17.55, strips: [[1.0, MT.DARK], [1.9, MT.PAINT3], [4.32 - 0.62, MT.PAINT]], front: TM_NOSE,
    doors: [door(17.55 - 5.9, 0.7, 1.3, 3.1, MT.PAINT3)], roof: [[2.0, 8.5, 0.95, 0.24]], bogies: [3.0, 13.6], base: 3.0, wr: 0.46, panto: [2.4, 8.6], pantoZ: 0.2, under: [4.6, 12.0, 0.55] });
  const TM = { w: 2.9, H: 4.32, zb: 0.3, r: 0.62 };
  const tmStrips = [[0.5, MT.DARK], [0.95, MT.PAINT3], [1.85, MT.WIN], [2.6, MT.PAINT], [3.5, MT.WIN], [TM.H - TM.r, MT.PAINT]];
  const tmDoor = (a) => door(a, 1.3, 0.45, 2.45, MT.PAINT3);
  const TM_E = car("rlTgvME", { ...TM, len: 23.7, strips: tmStrips, doors: [tmDoor(4.0)], roof: [[8.0, 11.0, 0.85, 0.12]], bogies: [23.7 - 2.6, 0], base: 3.0, wr: 0.46 });
  const TM_M = car("rlTgvMM", { ...TM, len: 23.23, strips: tmStrips, doors: [tmDoor(4.0)], roof: [[10.0, 13.0, 0.8, 0.12]], bogies: [0, 23.23], base: 3.0, wr: 0.46 });
  const tgvM = () => [part(TM_P, 17.55, { gap: 0.6, axle: 0.2, sign: true }), part(TM_E, 23.7, { gap: 0.3, axle: 0.12, joint: GANG_DD }),
    ...Array.from({ length: 5 }, (_, i) => part(TM_M, 23.23, { gap: 0.3, axle: 0, joint: GANG_DD, rev: i % 2 === 1 })), part(TM_E, 23.7, { gap: 0.6, axle: 0.12, joint: GANG_DD, rev: true }),
    part(TM_P, 17.55, { gap: 0, axle: 0.2, rev: true, sign: true, joint: GANG_DD })];
  T.TGVM = { kind: "rail", label: "TGV M (Avelia Horizon)", short: "TGV M", w: TM.w, h: TM.H + 0.5, parts: tgvM(), c1: L("#ECEEEF"), c2: L("#C9CDD0"), c3: L("#33373D") };

  /* the red Eurostar sets (ex Thalys: PBKA, to Köln and Dortmund, and PBA), on the TGV Réseau: the power cars as
     above, eight single-deck trailers (21.845 and 18.70 m, 200.19 m), 2.904 m wide, about 3.42 m high, floor about
     1.1 m; one door a side per trailer; burgundy, a silver roof, a grey band below the windows */
  const RS = { w: 2.904, H: 3.42, zb: 0.8, r: 0.55 };
  const rsStrips = [[1.05, MT.DARK], [1.4, MT.PAINT3], [1.55, MT.PAINT], [2.45, MT.WIN], [RS.H - RS.r, MT.PAINT]];
  const rsDoor = (a) => door(a, 0.8, 1.1, 3.05, MT.PAINT);
  const RS_E = car("rlRsE", { ...RS, len: 21.545, strips: rsStrips, doors: [rsDoor(1.3)], bogies: [21.545 - 2.6, 0], base: 3.0, wr: 0.46 });
  const RS_M = car("rlRsM", { ...RS, len: 18.4, strips: rsStrips, doors: [rsDoor(1.3)], bogies: [0, 18.4], base: 3.0, wr: 0.46 });
  const thalys = (first, last) => tgvSet(TGV_P, RS_E, RS_M, 6, 21.545, 18.4, first, last).map((q, i) => (i && i < 9 ? { ...q, joint: GANG } : q));
  const THL = { c1: L("#8C1D2E"), c2: L("#B8BDC2"), c3: L("#5A5F66") };
  T.PBKA = { kind: "rail", label: "Eurostar red set (ex Thalys PBKA)", short: "Eurostar PBKA", w: RS.w, h: TGV_PC.H + 0.5, parts: thalys(true, true), ...THL };
  T.PBA = { ...T.PBKA, label: "Eurostar red set (ex Thalys PBA)", short: "Eurostar PBA" };
  T.PBKAx2 = { ...T.PBKA, label: "Eurostar red sets, two coupled", parts: [...thalys(true, false), ...thalys(false, true)] };

  /* the Eurostar e320 (Siemens Velaro, class 374): 16 cars, 400 m (Siemens' sheet; en.wikipedia's 25.7 m end cars
     and 24.2 m others add up to 390.2 m only: the end cars kept, the others 24.9 m from the total), 2.95 m wide,
     3.89 m high, floor about 1.25 m; a door a side per car; pantographs on four cars; white, a navy band below */
  const VE = { w: 2.95, H: 3.89, zb: 0.9, r: 0.62 };
  const veStrips = [[1.2, MT.DARK], [1.75, MT.PAINT3], [1.95, MT.PAINT], [2.75, MT.WIN], [VE.H - VE.r, MT.PAINT]];
  const VE_NOSE = nose({ len: 6.0, plan: 0.36, drop: 0.5, rake: 3.6, zw: 1.25, chin: 0.3, curve: 0.85, pow: 1.6, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 1.95, 2.95, MT.GLASS, 0.012], [0.55, 0.95, 1.3, 1.44, MT.LAMP, 0.02]] });
  const veDoor = (a) => door(a, 0.9, 1.25, 3.2, MT.PAINT3);
  const VE_E = car("rlVeE", { ...VE, len: 25.1, strips: veStrips, front: VE_NOSE, doors: [veDoor(25.1 - 8.5)], roof: [[2.5, 8.0, 0.85, 0.22]], bogies: [25.1 / 2 - 8.69, 25.1 / 2 + 8.69], base: 2.5, wr: 0.46,
    sign: [25.1 - 12.2, 25.1 - 10.7, 2.8, 3.0], under: [6.5, 16.0, 0.55] });
  const veMid = (name, panto) => car(name, { ...VE, len: 24.3, strips: veStrips, doors: [veDoor(1.1)], roof: [[2.2, 5.0, 0.85, 0.2]], bogies: [24.3 / 2 - 8.69, 24.3 / 2 + 8.69], base: 2.5, wr: 0.46,
    panto: panto ? [3.6] : [], under: [5.5, 18.1, 0.55] });
  const VE_M = veMid("rlVeM", false), VE_P = veMid("rlVeP", true);
  T.E320 = { kind: "rail", label: "Eurostar e320 (Velaro, 16 cars)", short: "Eurostar e320", w: VE.w, h: VE.H + 0.6, c1: L("#E8EBEE"), c2: L("#C5CACF"), c3: L("#1B2F5E"),
    parts: train([[VE_E, 25.1, { axle: 0.16 }], ...Array.from({ length: 14 }, (_, i) => [[2, 5, 8, 11].includes(i) ? VE_P : VE_M, 24.3, { rev: i >= 7 }]), [VE_E, 25.1, { rev: true, sign: true, axle: 0.16 }]]) };

  /* Intercités: a BB 26000 (Sybic, about 17.7 m) and Corail coaches (26.40 m, 2.825 m wide, 4.05 m high, doors at
     both ends); light grey over the Intercités blue; the night trains' couchettes the same; OUIGO Train Classique
     the same coaches in OUIGO's colours (estimates) */
  const CO = { w: 2.825, H: 4.05, zb: 1.0, r: 0.45 };
  const coStrips = [[1.15, MT.DARK], [1.85, MT.PAINT3], [2.9, MT.WIN], [CO.H - CO.r, MT.PAINT]];
  const CO_M = car("rlCorailM", { ...CO, len: 25.8, strips: coStrips, doors: [door(0.8, 0.8, 1.2, 3.15), door(25.0, 0.8, 1.2, 3.15)], bogies: [25.8 / 2 - 9.5, 25.8 / 2 + 9.5], base: 2.5, under: [6.5, 19.3, 0.6] });
  const BB26 = loco("rlBb26000", 17.1, [[1.45, MT.DARK], [2.3, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], LOKF(1.1), 9.7);
  const corail = (n) => lokFirst(BB26, 17.1, Array.from({ length: n }, () => [CO_M, 25.8]));
  const ICL = { c1: L("#E3E6E9"), c2: L("#C3C8CC"), c3: L("#1F3A6E") };
  T.CORAIL = { kind: "rail", label: "Intercités (BB 26000 and Corail coaches)", short: "Corail", w: CO.w, h: CO.H + 0.5, parts: corail(7), ...ICL };
  T.ICNC = { kind: "rail", label: "Intercités de nuit (BB 26000 and couchettes)", short: "Corail", w: CO.w, h: CO.H + 0.5, parts: corail(9), c1: L("#DADDE1"), c2: L("#C3C8CC"), c3: L("#16264A") };
  T.OUGC = { kind: "rail", label: "OUIGO Train Classique (Corail coaches)", short: "OUIGO Classique", w: CO.w, h: CO.H + 0.5, parts: corail(8), ...OUIGO };
  /* the Coradia Liner (Alstom Régiolis B 85000, Intercités Bordeaux to Marseille, Nantes to Bordeaux and Lyon, Paris
     to Troyes and Mulhouse): six cars on shared bogies, 109.98 m, 2.85 m wide, 4.295 m high (fr.wikipedia; the split
     into end cars of 20.0 m and middle cars of 17.5 m estimated), floor 0.6 m; a door a side per car */
  const RG = { w: 2.85, H: 4.29, zb: 0.4, r: 0.55 };
  const rgStrips = [[0.62, MT.DARK], [1.3, MT.PAINT3], [2.3, MT.WIN], [RG.H - RG.r, MT.PAINT]];
  const RG_NOSE = nose({ len: 2.8, plan: 0.26, drop: 0.3, rake: 1.5, zw: 1.25, chin: 0.15, curve: 1.05, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.02, 1.02, 1.45, 3.0, MT.GLASS, 0.012], [-0.75, 0.75, 2.82, 3.0, MT.SIGN, 0.03], [0.72, 1.1, 0.95, 1.1, MT.LAMP, 0.02]] });
  const rgDoor = (a) => door(a, 1.3, 0.62, 2.62, MT.PAINT3);
  const RG_E = car("rlRgE", { ...RG, len: 19.7, strips: rgStrips, front: RG_NOSE, doors: [rgDoor(6.5)], roof: [[19.7 - 4.4, 19.7 - 1.4, 0.9, 0.26], [8.0, 12.0, 0.85, 0.3]], bogies: [19.7 - 3.0, 0], base: 2.5, wr: 0.42,
    sign: [19.4 - 5.4, 19.4 - 3.9, 2.4, 2.62] });
  const rgMid = (name, panto) => car(name, { ...RG, len: 17.195, strips: rgStrips, doors: [rgDoor(8.6)], roof: [[3.0, 7.0, 0.9, 0.3]], bogies: [0, 17.195], base: 2.5, wr: 0.42, panto: panto ? [12.0] : [] });
  const RG_M = rgMid("rlRgM", false), RG_P = rgMid("rlRgP", true);
  T.CORL = { kind: "rail", label: "Intercités Coradia Liner (Régiolis B 85000)", short: "Coradia Liner", w: RG.w, h: RG.H + 0.5, ...ICL,
    parts: unit([[RG_E, 19.7, { axle: 0.08, gap: 0.3 }], [RG_M, 17.195, { axle: 0, gap: 0.3 }], [RG_P, 17.195, { axle: 0, gap: 0.3 }], [RG_M, 17.195, { axle: 0, gap: 0.3, rev: true }], [RG_M, 17.195, { axle: 0, gap: 0.3 }], [RG_E, 19.7, { axle: 0.08 }]], true, true, 0) };

  /* ---------- Finland's trains (docs/vehicles.md, "Finland's trains"; Bogen page "Züge Europa", section Finland), on
     the 1,524 mm gauge, 3.2 m wide. VR's white with its green below; HSL's commuter trains purple below ---------- */
  const VRL = { c1: L("#F2F4F3"), c2: L("#C5CACB"), c3: L("#3FA14A") };
  const HSLL = { c1: L("#F2F2F4"), c2: L("#C6C8CC"), c3: L("#8C4799") };
  /* the Pendolino (Alstom, VR Sm3): six cars, 158.90 m (end cars about 27.15 m, middle 26.15 m: estimates), 3.2 m
     wide, 3.73 m high, floor 1.27 m; a door a side near one end of each car (estimate); pantographs on cars 3 and 4 */
  const S3 = { w: 3.2, H: 3.73, zb: 0.95, r: 0.62 };
  const s3Strips = [[1.2, MT.DARK], [1.75, MT.PAINT3], [1.9, MT.PAINT], [2.75, MT.WIN], [S3.H - S3.r, MT.PAINT]];
  const S3_NOSE = nose({ len: 4.2, plan: 0.4, drop: 0.48, rake: 2.3, zw: 1.15, chin: 0.3, curve: 1.0, pow: 1.7, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 1.95, 2.95, MT.GLASS, 0.012], [0.6, 1.0, 1.25, 1.4, MT.LAMP, 0.02]] });
  const s3Door = (a) => door(a, 0.9, 1.27, 3.2, MT.PAINT3);
  const S3_E = car("rlSm3E", { ...S3, len: 26.85, strips: s3Strips, front: S3_NOSE, doors: [s3Door(1.6)], roof: [[3.0, 9.0, 0.9, 0.25]], bogies: [26.85 / 2 - 9.5, 26.85 / 2 + 9.5], base: 2.7, wr: 0.45,
    sign: [26.85 - 8.6, 26.85 - 7.1, 2.8, 3.0] });
  const s3Mid = (name, panto) => car(name, { ...S3, len: 25.55, strips: s3Strips, doors: [s3Door(1.6)], roof: [[3.0, 6.0, 0.85, 0.22]], bogies: [25.55 / 2 - 9.5, 25.55 / 2 + 9.5], base: 2.7, wr: 0.45,
    panto: panto ? [12.8] : [] });
  const S3_M = s3Mid("rlSm3M", false), S3_P = s3Mid("rlSm3P", true);
  const sm3 = (first = true, last = true, gapAfter = 0) => unit([[S3_E, 26.85, { axle: 0.15 }], [S3_M, 25.55], [S3_P, 25.55], [S3_P, 25.55, { rev: true }], [S3_M, 25.55, { rev: true }], [S3_E, 26.85, { axle: 0.15 }]], first, last, gapAfter);
  T.SM3 = { kind: "rail", label: "Pendolino (VR Sm3)", short: "Pendolino", w: S3.w, h: S3.H + 0.6, parts: sm3(), ...VRL };
  T.SM3x2 = { ...T.SM3, label: "Pendolino, two units (VR Sm3)", parts: [...sm3(true, false, 1.0), ...sm3(false, true, 0)] };
  /* the FLIRT (Stadler, VR / HSL Sm5): four cars on shared bogies, 75.2 m (end cars about 21.5 m, middle 16.1 m:
     estimates), 3.2 m wide, 4.4 m high, floor 0.6 m; one double door a side per end car, two per middle car */
  const S5 = { w: 3.2, H: 4.15, zb: 0.4, r: 0.6 };
  const s5Strips = [[0.62, MT.DARK], [1.3, MT.PAINT3], [2.35, MT.WIN], [S5.H - S5.r, MT.PAINT]];
  const S5_NOSE = nose({ len: 2.4, plan: 0.24, drop: 0.24, rake: 1.2, zw: 1.25, chin: 0.15, curve: 1.1, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.1, 1.1, 1.4, 3.05, MT.GLASS, 0.012], [-0.8, 0.8, 2.85, 3.03, MT.SIGN, 0.03], [0.76, 1.16, 0.95, 1.1, MT.LAMP, 0.02]] });
  const s5Door = (a) => door(a, 1.4, 0.62, 2.62, MT.PAINT3);
  const S5_E = car("rlSm5E", { ...S5, len: 21.2, strips: s5Strips, front: S5_NOSE, doors: [s5Door(10.5)], roof: [[21.2 - 4.4, 21.2 - 1.4, 0.9, 0.26], [4.0, 9.0, 0.85, 0.3]], bogies: [21.2 - 3.0, 0], base: 2.5, wr: 0.4,
    sign: [21.2 - 5.4, 21.2 - 3.9, 2.45, 2.67] });
  const s5Mid = (name, panto) => car(name, { ...S5, len: 15.8, strips: s5Strips, doors: [s5Door(4.6), s5Door(11.2)], roof: [[5.5, 10.0, 0.9, 0.3]], bogies: [0, 15.8], base: 2.5, wr: 0.4, panto: panto ? [8.0] : [] });
  const S5_M = s5Mid("rlSm5M", false), S5_P = s5Mid("rlSm5P", true);
  const sm5 = (first = true, last = true, gapAfter = 0) => unit([[S5_E, 21.2, { axle: 0.08, gap: 0.3 }], [S5_P, 15.8, { axle: 0, gap: 0.3 }], [S5_M, 15.8, { axle: 0, gap: 0.3 }], [S5_E, 21.2, { axle: 0.08 }]], first, last, gapAfter);
  T.SM5 = { kind: "rail", label: "FLIRT (HSL Sm5)", short: "Sm5", w: S5.w, h: S5.H + 0.6, parts: sm5(), ...HSLL };
  T.SM5x2 = { ...T.SM5, label: "FLIRT, two units (HSL Sm5)", parts: [...sm5(true, false, 1.0), ...sm5(false, true, 0)] };
  /* the Sm4 (CAF, two cars of 26.45 m, 3.24 m wide, 4.4 m high, floor 0.58 m, four doors a side) and the Sm2 (Valmet,
     motor car and driving trailer of 26.625 m, 53.25 m, 3.2 m wide, 3.9 m high; doors estimated, its floor higher
     than the Sm4's, about 1.1 m) */
  const S4 = { w: 3.24, H: 4.1, zb: 0.4, r: 0.6 };
  const s4Strips = [[0.62, MT.DARK], [1.3, MT.PAINT3], [2.35, MT.WIN], [S4.H - S4.r, MT.PAINT]];
  const S4_NOSE = nose({ len: 2.2, plan: 0.22, drop: 0.22, rake: 1.1, zw: 1.3, chin: 0.15, curve: 1.1, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.1, 1.1, 1.45, 3.05, MT.GLASS, 0.012], [-0.8, 0.8, 2.85, 3.03, MT.SIGN, 0.03], [0.76, 1.16, 0.95, 1.1, MT.LAMP, 0.02]] });
  const S4_E = car("rlSm4", { ...S4, len: 26.15, strips: s4Strips, front: S4_NOSE, doors: [door(26.15 - 7.5, 1.3, 0.6, 2.6, MT.PAINT3), door(5.0, 1.3, 0.6, 2.6, MT.PAINT3)],
    roof: [[3.0, 8.0, 0.9, 0.3]], bogies: [26.15 - 3.4, 3.4], base: 2.5, wr: 0.42, panto: [10.0], sign: [26.15 - 5.0, 26.15 - 3.5, 2.45, 2.67] });
  T.SM4 = { kind: "rail", label: "Sm4 (CAF, two cars)", short: "Sm4", w: S4.w, h: S4.H + 0.6, parts: unit([[S4_E, 26.15, { axle: 0.1 }], [S4_E, 26.15, { axle: 0.1 }]], true, true, 0), ...VRL };
  const S2 = { w: 3.2, H: 3.9, zb: 0.9, r: 0.55 };
  const s2Strips = [[1.1, MT.DARK], [1.7, MT.PAINT3], [2.75, MT.WIN], [S2.H - S2.r, MT.PAINT]];
  const S2_E = car("rlSm2", { ...S2, len: 26.33, strips: s2Strips, front: LOKF(0.8), doors: [door(26.33 - 6.5, 1.3, 1.1, 3.1, MT.PAINT3), door(6.5, 1.3, 1.1, 3.1, MT.PAINT3)],
    bogies: [26.33 / 2 - 9.5, 26.33 / 2 + 9.5], base: 2.5, wr: 0.45, sign: [26.33 - 3.6, 26.33 - 2.1, 2.9, 3.12] });
  const S2_M = car("rlSm2M", { ...S2, len: 26.33, strips: s2Strips, front: LOKF(0.8), doors: [door(26.33 - 6.5, 1.3, 1.1, 3.1, MT.PAINT3), door(6.5, 1.3, 1.1, 3.1, MT.PAINT3)],
    bogies: [26.33 / 2 - 9.5, 26.33 / 2 + 9.5], base: 2.5, wr: 0.45, panto: [19.0], sign: [26.33 - 3.6, 26.33 - 2.1, 2.9, 3.12] });
  T.SM2 = { kind: "rail", label: "Sm2 (Valmet, motor car and driving trailer)", short: "Sm2", w: S2.w, h: S2.H + 0.6, parts: unit([[S2_M, 26.33, { axle: 0.14 }], [S2_E, 26.33, { axle: 0.14 }]], true, true, 0), ...VRL };
  /* VR's InterCity double-deck coaches (Transtech / Škoda Ed, Eds, Edfs, the cab car Edo): 26.40 m, 3.2 m wide, 5.2 m
     high, the entrance 550 mm over the rail (makers' sheet); doors near both ends of the lower middle (estimate);
     behind an Sr2 (18.96 m) or an Sr3 (Vectron, 19.0 m: estimates), the Edo cab car at the other end */
  const ED = { w: 3.2, H: 5.0, zb: 0.4, r: 0.6 };
  const edStrips = [[0.55, MT.DARK], [0.95, MT.PAINT3], [2.0, MT.WIN], [2.75, MT.PAINT], [3.95, MT.WIN], [ED.H - ED.r, MT.PAINT]];
  const ED_NOSE = nose({ len: 2.0, plan: 0.2, drop: 0.16, rake: 1.0, zw: 2.6, chin: 0.1, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.1, 1.1, 2.9, 3.9, MT.GLASS, 0.012], [-0.8, 0.8, 3.98, 4.18, MT.SIGN, 0.03], [0.8, 1.2, 1.0, 1.14, MT.LAMP, 0.02]] });
  const edDoor = (a) => door(a, 1.3, 0.55, 2.55, MT.PAINT3);
  const ED_M = car("rlEdM", { ...ED, len: 25.8, strips: edStrips, doors: [edDoor(4.6), edDoor(25.8 - 4.6)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [25.8 / 2 - 9.8, 25.8 / 2 + 9.8], base: 2.6, wr: 0.45 });
  const ED_CAB = car("rlEdCab", { ...ED, len: 25.8, strips: edStrips, front: ED_NOSE, doors: [edDoor(4.6), edDoor(25.8 - 6.8)], roof: [[1.0, 2.6, 0.8, 0.12]], bogies: [25.8 / 2 - 9.8, 25.8 / 2 + 9.8], base: 2.6, wr: 0.45,
    sign: [25.8 - 5.2, 25.8 - 3.7, 4.05, 4.28] });
  const SR2 = loco("rlSr2", 18.36, [[1.45, MT.DARK], [2.2, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], LOKF(1.0));
  const SR3 = loco("rlSr3", 18.38, [[1.45, MT.DARK], [2.2, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], LOKF(1.3));
  const edCars = (n) => [...Array.from({ length: n }, () => [ED_M, 25.8, { joint: GANG_DD }]), [ED_CAB, 25.8, { rev: true, sign: true, joint: GANG_DD }]];
  T.VRIC = { kind: "rail", label: "InterCity double-deck (VR Sr3 and Ed coaches)", short: "IC2", w: ED.w, h: ED.H + 0.5, parts: lokFirst(SR3, 18.38, edCars(6)), ...VRL };
  T.VRICp = { ...T.VRIC, label: "InterCity double-deck, cab car in front", parts: cabFirst(SR3, 18.38, edCars(6)) };
  T.VRIC2 = { ...T.VRIC, label: "InterCity double-deck (VR Sr2 and Ed coaches)", parts: lokFirst(SR2, 18.36, edCars(6)) };
  T.VRNIGHT = { ...T.VRIC, label: "Night train (VR Sr2 and double-deck sleepers)", short: "Yöjuna", parts: lokFirst(SR2, 18.36, Array.from({ length: 9 }, () => [ED_M, 25.8, { joint: GANG_DD }])) };

  /* ---------- Norway's trains (docs/vehicles.md, "Norway's trains"; Bogen page "Züge Europa", section Norway).
     Liveries as colour zones: Vy white over its green, Go-Ahead white over blue, SJ Nord graphite, Flytoget silver
     ---------- */
  const VYL = { c1: L("#F1F3F2"), c2: L("#C5CACB"), c3: L("#1F7A52") };
  const GOAL = { c1: L("#F1F2F4"), c2: L("#C5C9CE"), c3: L("#16407A") };
  const SJNL = { c1: L("#3A3E45"), c2: L("#9DA2A8"), c3: L("#24272C") };
  const FLYL = { c1: L("#BCC1C5"), c2: L("#A9AEB2"), c3: L("#3B3F45") };
  /* the Class 73 (Adtranz "Signatur", tilting): four cars, 108.48 m (en.wikipedia; no.wikipedia's end cars 27.9 m
     and middle cars 26.32 m, 108.44 m), 3.7 m high (no.wikipedia); about 3.07 m wide, floor about 1.2 m (estimates);
     a door a side near each end of the end cars, one in the middle cars */
  const N73 = { w: 3.07, H: 3.7, zb: 0.95, r: 0.6 };
  const n73Strips = [[1.2, MT.DARK], [1.75, MT.PAINT3], [1.9, MT.PAINT], [2.75, MT.WIN], [N73.H - N73.r, MT.PAINT]];
  const N73_NOSE = nose({ len: 3.4, plan: 0.34, drop: 0.42, rake: 1.9, zw: 1.25, chin: 0.25, curve: 1.0, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.0, 1.0, 1.95, 3.0, MT.GLASS, 0.012], [0.62, 1.02, 1.25, 1.4, MT.LAMP, 0.02]] });
  const n73Door = (a) => door(a, 0.9, 1.2, 3.15, MT.PAINT3);
  const N73_E = car("rlN73E", { ...N73, len: 27.45, strips: n73Strips, front: N73_NOSE, doors: [n73Door(27.45 - 7.5), n73Door(1.6)], roof: [[3.0, 9.0, 0.9, 0.25]], bogies: [27.45 / 2 - 9.5, 27.45 / 2 + 9.5],
    base: 2.7, wr: 0.45, sign: [27.45 - 9.6, 27.45 - 8.1, 2.8, 3.0] });
  const N73_M = car("rlN73M", { ...N73, len: 25.87, strips: n73Strips, doors: [n73Door(1.6)], roof: [[3.0, 6.0, 0.85, 0.22]], bogies: [25.87 / 2 - 9.5, 25.87 / 2 + 9.5], base: 2.7, wr: 0.45, panto: [12.9] });
  const n73 = (first = true, last = true, gapAfter = 0) => unit([[N73_E, 27.45, { axle: 0.15 }], [N73_M, 25.87], [N73_M, 25.87, { rev: true }], [N73_E, 27.45, { axle: 0.15 }]], first, last, gapAfter);
  T.N73 = { kind: "rail", label: "Class 73 (Vy)", short: "Type 73", w: N73.w, h: N73.H + 0.6, parts: n73(), ...VYL };
  T.N73x2 = { ...T.N73, label: "Class 73, two units (Vy)", parts: [...n73(true, false, 1.0), ...n73(false, true, 0)] };
  T.N73G = { ...T.N73, label: "Class 73 (Go-Ahead Norge)", ...GOAL };
  T.N73S = { ...T.N73, label: "Class 73 (SJ Nord)", ...SJNL };
  /* the Class 74 / 75 (Stadler FLIRT, Vy): five cars on shared bogies, 105.5 m, 3.2 m wide, 4.38 m high, floor 0.8 m
     (no.wikipedia and de.wikipedia; Stadler's sheet of the same FLIRT Nordic for MTR Express gives the same; the split
     into end cars of 23.2 m and middle cars of 19.7 m estimated); doors per car as the FLIRT's. The Class 76 the same
     with a power car for diesel running (SJ Nord, Trønderbanen; estimate: 4.0 m short car) */
  const N74 = { w: 3.2, H: 4.38, zb: 0.5, r: 0.6 };
  const n74Strips = [[0.75, MT.DARK], [1.45, MT.PAINT3], [2.5, MT.WIN], [N74.H - N74.r, MT.PAINT]];
  const N74_NOSE = nose({ len: 2.6, plan: 0.24, drop: 0.24, rake: 1.25, zw: 1.35, chin: 0.15, curve: 1.1, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-1.1, 1.1, 1.55, 3.15, MT.GLASS, 0.012], [-0.8, 0.8, 2.95, 3.13, MT.SIGN, 0.03], [0.76, 1.16, 1.05, 1.2, MT.LAMP, 0.02]] });
  const n74Door = (a) => door(a, 1.3, 0.8, 2.8, MT.PAINT3);
  const N74_E = car("rlN74E", { ...N74, len: 22.9, strips: n74Strips, front: N74_NOSE, doors: [n74Door(11.5)], roof: [[22.9 - 4.4, 22.9 - 1.4, 0.9, 0.26], [4.0, 9.0, 0.85, 0.3]], bogies: [22.9 - 3.0, 0], base: 2.5, wr: 0.42,
    sign: [22.9 - 5.4, 22.9 - 3.9, 2.6, 2.82] });
  const n74Mid = (name, panto) => car(name, { ...N74, len: 19.4, strips: n74Strips, doors: [n74Door(5.0), n74Door(14.4)], roof: [[6.0, 13.0, 0.9, 0.3]], bogies: [0, 19.4], base: 2.5, wr: 0.42, panto: panto ? [9.7] : [] });
  const N74_M = n74Mid("rlN74M", false), N74_P = n74Mid("rlN74P", true);
  const N76_D = car("rlN76D", { ...N74, len: 3.7, strips: [[0.75, MT.DARK], [N74.H - N74.r, MT.PAINT3]], roof: [[0.6, 3.1, 1.2, 0.35]], bogies: [0, 3.7], base: 2.5, wr: 0.42 });
  const n74 = (first = true, last = true, gapAfter = 0, diesel = false) => unit([[N74_E, 22.9, { axle: 0.08, gap: 0.3 }], [N74_M, 19.4, { axle: 0, gap: 0.3 }], ...(diesel ? [[N76_D, 3.7, { axle: 0, gap: 0.3 }]] : []),
    [N74_P, 19.4, { axle: 0, gap: 0.3 }], [N74_M, 19.4, { axle: 0, gap: 0.3 }], [N74_E, 22.9, { axle: 0.08 }]], first, last, gapAfter);
  T.N74 = { kind: "rail", label: "Class 74 / 75 (Stadler FLIRT, Vy)", short: "Type 74/75", w: N74.w, h: N74.H + 0.6, parts: n74(), ...VYL };
  T.N74x2 = { ...T.N74, label: "Class 74 / 75, two units (Vy)", parts: [...n74(true, false, 1.0), ...n74(false, true, 0)] };
  T.N74G = { ...T.N74, label: "FLIRT (Go-Ahead Norge, Class 75)", ...GOAL };
  T.N76 = { ...T.N74, label: "Class 76 (Stadler FLIRT with a power car, SJ Nord)", short: "Type 76", parts: n74(true, true, 0, true), ...SJNL };
  /* Flytoget's Class 78 (CAF Oaris): four cars, 102.25 m (CAF's project page; the cab cars 26.55 m and the middle
     cars 24.575 m scaled from the Oaris brochure's 26.7 and 24.7 m), 2.954 m wide, 3.89 m high (the Oaris
     brochure), floor 1.26 m (de.wikipedia); two doors a side per car (estimate) */
  const F78 = { w: 2.954, H: 3.89, zb: 0.95, r: 0.6 };
  const f78Strips = [[1.2, MT.DARK], [1.75, MT.PAINT3], [2.0, MT.PAINT], [2.85, MT.WIN], [F78.H - F78.r, MT.PAINT]];
  const f78Door = (a) => door(a, 1.3, 1.26, 3.26, MT.PAINT3);
  const F78_E = car("rlF78E", { ...F78, len: 26.1, strips: f78Strips, front: N73_NOSE, doors: [f78Door(26.1 - 8.5), f78Door(5.5)], roof: [[4.0, 10.0, 0.9, 0.3]], bogies: [26.1 - 3.4, 3.4], base: 2.6, wr: 0.45,
    sign: [26.1 - 5.6, 26.1 - 4.1, 2.9, 3.1] });
  const F78_M = car("rlF78M", { ...F78, len: 24.125, strips: f78Strips, doors: [f78Door(5.5), f78Door(18.5)], roof: [[8.0, 16.0, 0.9, 0.3]], bogies: [3.4, 24.125 - 3.4], base: 2.6, wr: 0.45, panto: [12.0] });
  T.FLY78 = { kind: "rail", label: "Flytoget Class 78 (CAF Oaris)", short: "Type 78", w: F78.w, h: F78.H + 0.6, ...FLYL,
    parts: unit([[F78_E, 26.1, { axle: 0.12 }], [F78_M, 24.125], [F78_M, 24.125, { rev: true }], [F78_E, 26.1, { axle: 0.12 }]], true, true, 0) };
  /* the long-distance trains on the Bergen, Dovre and Sørland lines: an El 18 (SLM, about 18.5 m, as the Re 460) and
     seven coaches (B7 and the like, about 26.5 m: estimates); on the Nordland and Rauma lines a Di 4 (diesel, about
     20.8 m: estimate) */
  const N_CO = car("rlNorCo", { ...CO, w: 3.0, len: 25.9, strips: coStrips, doors: [door(0.8, 0.8, 1.2, 3.15), door(25.1, 0.8, 1.2, 3.15)], bogies: [25.9 / 2 - 9.5, 25.9 / 2 + 9.5], base: 2.5, under: [6.5, 19.4, 0.6] });
  const EL18 = loco("rlEl18", 17.9, [[1.45, MT.DARK], [2.3, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], LOKF(1.0));
  // (a diesel: no pantographs, the engine's hatches and exhausts on the roof)
  const DI4 = car("rlDi4", { ...LOK, len: 20.2, strips: [[1.45, MT.DARK], [2.3, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], front: LOKF(1.2), back: LOKF(1.2), doors: [door(20.2 - 2.4, 0.7, 1.3, 3.2), door(2.4, 0.7, 1.3, 3.2)],
    roof: [[4.0, 16.2, 0.85, 0.2]], tanks: [[9.6, 10.6, 0.5, LOK.H + 0.15, 0.14]], bogies: [10.1 - 6.0, 10.1 + 6.0], base: 2.6, wr: 0.55, under: [6.0, 14.2, 0.6] });
  T.NEL18 = { kind: "rail", label: "El 18 and coaches (Vy)", short: "El 18", w: 3.0, h: CO.H + 0.5, parts: lokFirst(EL18, 17.9, Array.from({ length: 7 }, () => [N_CO, 25.9])), ...VYL };
  T.NEL18G = { ...T.NEL18, label: "El 18 and coaches (Go-Ahead Norge)", ...GOAL };
  T.NEL18S = { ...T.NEL18, label: "El 18 and coaches (SJ Nord)", ...SJNL };
  /* ---------- Spain's long-distance trains (docs/vehicles.md, "Spain's trains"; Bogen page "Züge Europa", section
     Spain). Renfe white over its purple (AVE, Avant), Avlo's violet, Alvia white over grey ---------- */
  const AVEL = { c1: L("#EEF0F2"), c2: L("#C6CACE"), c3: L("#6D2177") };
  const AVLOL = { c1: L("#6E2C8E"), c2: L("#B9A8C8"), c3: L("#E9E3F0") };
  const ALVL = { c1: L("#EEF0F2"), c2: L("#C6CACE"), c3: L("#5B5F66") };
  /* the S-103 (Siemens Velaro E): 8 cars, 200 m (Renfe's sheet: end cars 25.675 m, the others 24.775 m), 2.95 m wide,
     3.89 m high; on the e320's Velaro body (doors and pantographs as there) */
  const VEs = (name, len, end, panto) => car(name, { ...VE, len, strips: veStrips, front: end ? VE_NOSE : null, doors: [veDoor(end ? len - 8.5 : 1.1)], roof: [[2.5, 6.0, 0.85, 0.22]],
    bogies: [len / 2 - 8.69, len / 2 + 8.69], base: 2.5, wr: 0.46, panto: panto ? [3.6] : [], sign: end ? [len - 12.2, len - 10.7, 2.8, 3.0] : undefined, under: [6.0, len - 6.0, 0.55] });
  const S103_E = VEs("rlS103E", 25.375, true), S103_M = VEs("rlS103M", 24.175, false), S103_P = VEs("rlS103P", 24.175, false, true);
  T.S103 = { kind: "rail", label: "AVE S-103 (Siemens Velaro E)", short: "S-103", w: VE.w, h: VE.H + 0.6, ...AVEL,
    parts: train([[S103_E, 25.375, { axle: 0.16 }], [S103_P, 24.175], [S103_M, 24.175], [S103_M, 24.175], [S103_M, 24.175], [S103_M, 24.175, { rev: true }], [S103_P, 24.175, { rev: true }], [S103_E, 25.375, { rev: true, sign: true, axle: 0.16 }]]) };
  /* the S-100 (Alstom, the TGV Atlantique's kin): 2 power cars and 8 trailers, 200.15 m: on the TGV Réseau meshes */
  T.S100 = { kind: "rail", label: "AVE S-100 (Alstom)", short: "S-100", w: RS.w, h: TGV_PC.H + 0.5, parts: thalys(true, true), ...AVEL };
  /* the Talgos, by Renfe's sheets: the S-112 (Talgo 350: 2 power cars, 10 cars of 13.14 m and 2 end cars of 13.89 m,
     200 m (the power cars 20.41 m from the total; the sheet rounds them to 20 m); power cars 2.96 m wide and 4.0 m
     high, the cars 2.942 m and 3.365 m, floor 0.756 m), the Alvia S-130 (power cars 20.749 m, 9 cars of 13.14 m and
     2 end cars of 12.20 m, 184.158 m), the S-106 Avlo (Talgo Avril: 12 wide cars, 3.2 m (Railway Gazette), 201.8 m
     (en.wikipedia; the split estimated)) */
  const RTG = { w: 2.96, H: 3.36, zb: 0.3, r: 0.55 };
  const rtgStrips = [[0.6, MT.DARK], [1.25, MT.PAINT3], [2.4, MT.WIN], [RTG.H - RTG.r, MT.PAINT]];
  const RTG_M = car("rlRtgM", { ...RTG, len: 12.84, strips: rtgStrips, doors: [door(1.2, 0.9, 0.76, 2.76, MT.PAINT3)], bogies: [0], base: 0.01, wr: 0.44, roof: [[4.0, 9.0, 0.8, 0.14]] });
  const TPC = (name, len, nose_) => car(name, { w: 2.96, H: 4.0, zb: 0.95, r: 0.55, len, strips: [[1.2, MT.DARK], [1.9, MT.PAINT3], [4.0 - 0.55, MT.PAINT]], front: nose_,
    doors: [door(len - 7.5, 0.7, 1.3, 3.1, MT.PAINT3)], roof: [[2.0, 9.0, 0.9, 0.25]], bogies: [3.2, len - 3.2], base: 2.8, wr: 0.5, panto: [len - 3.6], pantoZ: 0.2, under: [5.0, len - 5.0, 0.55] });
  const PATO = nose({ len: 7.5, plan: 0.42, drop: 1.0, rake: 4.6, zw: 0.95, chin: 0.3, curve: 0.8, pow: 1.5, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.9, 0.9, 1.7, 2.6, MT.GLASS, 0.012], [0.45, 0.9, 1.0, 1.12, MT.LAMP, 0.02]] });
  const RTG_E112 = car("rlRtgE112", { ...RTG, len: 13.59, strips: rtgStrips, doors: [door(1.2, 0.9, 0.76, 2.76, MT.PAINT3)], bogies: [0], base: 0.01, wr: 0.44, roof: [[4.0, 9.0, 0.8, 0.14]] });
  const RTG_E130 = car("rlRtgE130", { ...RTG, len: 11.9, strips: rtgStrips, doors: [], bogies: [0], base: 0.01, wr: 0.44, roof: [[4.0, 8.0, 0.8, 0.14]] });
  const S112_P = TPC("rlS112Pc", 20.11, PATO), ALV_P = TPC("rlAlviaPc", 20.449, nose({ len: 4.0, plan: 0.34, drop: 0.5, rake: 2.4, zw: 1.2, chin: 0.25, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 2.0, 2.95, MT.GLASS, 0.012], [0.55, 0.95, 1.2, 1.34, MT.LAMP, 0.02]] }));
  // (pl: the power car's part, its length less 0.3 m; E, el: the end cars beside the power cars, where they differ)
  const talgoSet = (pc, n, M = RTG_M, ml = 12.84, pl = 19.7, E = M, el = ml) => [part(pc, pl, { gap: 0.6, axle: 0.18, sign: true }),
    ...Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 ? part(E, el, { gap: 0.3, axle: 0, joint: GANG_LOW }) : part(M, ml, { gap: 0.3, axle: 0, joint: GANG_LOW }))),
    part(pc, pl, { gap: 0, axle: 0.18, rev: true, sign: true, joint: GANG_LOW })];
  T.S112 = { kind: "rail", label: "AVE S-112 (Talgo 350.2)", short: "S-112", w: RTG.w, h: 4.5, parts: talgoSet(S112_P, 12, RTG_M, 12.84, 20.11, RTG_E112, 13.59), ...AVEL };
  T.ALVIA = { kind: "rail", label: "Alvia (Talgo S-130 / S-730)", short: "Alvia", w: RTG.w, h: 4.5, parts: talgoSet(ALV_P, 11, RTG_M, 12.84, 20.449, RTG_E130, 11.9), ...ALVL };
  const AVR_M = car("rlAvrilM", { ...RTG, w: 3.2, H: 3.5, len: 13.183, strips: rtgStrips, doors: [door(1.2, 0.9, 0.76, 2.76, MT.PAINT3)], bogies: [0], base: 0.01, wr: 0.44, roof: [[4.0, 9.0, 0.8, 0.14]] });
  const AVR_P = TPC("rlAvrilPc", 19.7, nose({ len: 6.0, plan: 0.4, drop: 0.8, rake: 3.6, zw: 1.0, chin: 0.3, pow: 1.6, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
    items: [[-0.95, 0.95, 1.8, 2.75, MT.GLASS, 0.012], [0.5, 0.95, 1.05, 1.18, MT.LAMP, 0.02]] }));
  T.S106 = { kind: "rail", label: "Avlo S-106 (Talgo Avril)", short: "S-106", w: 3.2, h: 4.5, parts: talgoSet(AVR_P, 12, AVR_M, 13.183), ...AVLOL };
  /* Avant: the S-104 / S-114 (Alstom Pendolino, four cars: end cars 27.6 m, middle cars 25.9 m, 107.1 m, 2.92 m wide,
     4.123 m high, floor 1.25 m: Renfe's sheet), on the Class 73's nose and doors */
  const A104 = { w: 2.92, H: 4.12, zb: 0.95, r: 0.6 };
  const a104Door = (a) => door(a, 0.9, 1.25, 3.2, MT.PAINT3);
  const A104_E = car("rlS104E", { ...A104, len: 27.15, strips: n73Strips, front: N73_NOSE, doors: [a104Door(27.15 - 7.5), a104Door(1.6)], roof: [[3.0, 9.0, 0.9, 0.25]], bogies: [27.15 / 2 - 9.5, 27.15 / 2 + 9.5],
    base: 2.7, wr: 0.45, sign: [27.15 - 9.6, 27.15 - 8.1, 2.8, 3.0] });
  const A104_M = car("rlS104M", { ...A104, len: 25.45, strips: n73Strips, doors: [a104Door(1.6)], roof: [[3.0, 6.0, 0.85, 0.22]], bogies: [25.45 / 2 - 9.5, 25.45 / 2 + 9.5], base: 2.7, wr: 0.45, panto: [12.7] });
  T.S104 = { kind: "rail", label: "Avant S-104 / S-114 (Alstom)", short: "S-104", w: A104.w, h: A104.H + 0.6, ...AVEL,
    parts: unit([[A104_E, 27.15, { axle: 0.15 }], [A104_M, 25.45], [A104_M, 25.45, { rev: true }], [A104_E, 27.15, { axle: 0.15 }]], true, true, 0) };

  /* a multiple unit from a few numbers, for the countries whose trains are known by their totals only: n cars, the end
     cars o.end and the others o.mid metres over couplers, o.w wide, o.H high, the floor o.fl; doors o.dw wide at
     o.de (from an end car's front) and o.dm (from a middle car's front); a pantograph on the second car unless
     o.diesel; o.jakobs: the cars on shared bogies */
  const emu = (name, o) => {
    const S = { w: o.w, H: o.H, zb: o.fl > 0.9 ? 0.9 : 0.4, r: 0.55 };
    const g = o.jakobs ? 0.3 : 0.6, eL = o.end - g, mL = o.mid - g, fl = o.fl;
    const strips = [[fl + 0.02, MT.DARK], [fl + 0.65, MT.PAINT3], [fl + 1.75, MT.WIN], [o.H - 0.55, MT.PAINT]];
    const N = nose({ len: o.nose ?? 2.4, plan: 0.24, drop: 0.24, rake: (o.nose ?? 2.4) * 0.5, zw: fl + 0.7, chin: 0.15, curve: 1.1, mats: { [MT.WIN]: MT.GLASS }, cap: { [MT.PAINT]: MT.PAINT, [MT.WIN]: MT.GLASS },
      items: [[-1.0, 1.0, fl + 0.9, fl + 2.45, MT.GLASS, 0.012], [-0.75, 0.75, fl + 2.3, fl + 2.48, MT.SIGN, 0.03], [0.7, 1.08, fl + 0.4, fl + 0.55, MT.LAMP, 0.02]] });
    const d = (a) => door(a, o.dw ?? 1.3, fl, fl + 2.0, MT.PAINT3);
    const bog = (L) => (o.jakobs ? [L, 0] : [L / 2 - (L / 2 - 3.2), L / 2 + (L / 2 - 3.2)]);
    const E = car(name + "E", { ...S, len: eL, strips, front: N, doors: o.de.map((x) => d(eL - x)), roof: [[eL - 4.4, eL - 1.4, 0.9, 0.26]], bogies: o.jakobs ? [eL - 3.0, 0] : bog(eL), base: 2.5, wr: 0.42,
      sign: [eL - 5.4, eL - 3.9, fl + 2.0, fl + 2.22], tanks: o.diesel ? [[eL / 2, eL / 2 + 0.8, 0.5, o.H + 0.1, 0.12]] : [] });
    const mid = (k, panto) => car(name + k, { ...S, len: mL, strips, doors: o.dm.map((x) => d(mL - x)), roof: [[3.0, 7.0, 0.9, 0.3]], bogies: o.jakobs ? [0, mL] : bog(mL), base: 2.5, wr: 0.42, panto: panto ? [mL / 2] : [] });
    const M = mid("M", false), P = mid("P", !o.diesel);
    const E2 = o.n === 2 && !o.diesel ? car(name + "E2", { ...S, len: eL, strips, front: N, doors: o.de.map((x) => d(eL - x)), roof: [[eL - 4.4, eL - 1.4, 0.9, 0.26]], bogies: o.jakobs ? [eL - 3.0, 0] : bog(eL), base: 2.5, wr: 0.42,
      panto: [3.0], sign: [eL - 5.4, eL - 3.9, fl + 2.0, fl + 2.22] }) : E;
    return (first = true, last = true, gapAfter = 0) => unit([[E, eL, { axle: 0.1, gap: g }], ...Array.from({ length: o.n - 2 }, (_, i) => [i === 0 ? P : M, mL, { axle: o.jakobs ? 0 : 0.12, gap: g }]), [E2, eL, { axle: 0.1 }]], first, last, gapAfter);
  };
  const two = (f) => [...f(true, false, 1.0), ...f(false, true, 0)];

  /* ---------- Ireland's trains (docs/vehicles.md, "Ireland's trains"; Bogen page "Züge Europa", section Ireland):
     the 22000 InterCity railcars (Hyundai Rotem: cars of 23.2 m at the ends, 22.4 m between, 2.84 m wide, 3.985 m
     high), the DART (8100: cars of 20.49 m, 2.9 m wide), the 29000 commuter railcars (CAF: 4 cars, 81.46 m, 2.9 m wide,
     3.985 m high) and the Enterprise (a 201, 20.955 m, with De Dietrich coaches, about 23.2 m: estimate); en.wikipedia,
     the 22000's and 8100's with references. Irish Rail green and silver, the DART
     its green ---------- */
  const IRL = { c1: L("#D9DDDF"), c2: L("#BFC4C7"), c3: L("#00754A") };
  const icr = emu("rlIcr", { n: 3, end: 23.2, mid: 22.4, w: 2.84, H: 3.985, fl: 1.1, de: [7.0], dm: [3.5, 19.6], dw: 0.9, diesel: true });
  T.ICR3 = { kind: "rail", label: "InterCity railcar 22000 (3 cars)", short: "22000", w: 2.84, h: 4.4, parts: icr(), ...IRL };
  const icr5 = emu("rlIcr5", { n: 5, end: 23.2, mid: 22.4, w: 2.84, H: 3.985, fl: 1.1, de: [7.0], dm: [3.5, 19.6], dw: 0.9, diesel: true });
  T.ICR5 = { ...T.ICR3, label: "InterCity railcar 22000 (5 cars)", parts: icr5() };
  T.ICR6 = { ...T.ICR3, label: "InterCity railcar 22000, two 3-car sets", parts: two(icr) };
  const dart = emu("rlDart", { n: 2, end: 20.49, mid: 20.49, w: 2.9, H: 3.75, fl: 1.0, de: [5.5, 14.0], dm: [], dw: 1.2 });
  T.DART4 = { kind: "rail", label: "DART (8100, two 2-car units)", short: "DART", w: 2.9, h: 4.4, parts: two(dart), c1: L("#E4E7E4"), c2: L("#C3C8C5"), c3: L("#5DAA2E") };
  T.DART8 = { ...T.DART4, label: "DART (8100, four 2-car units)", parts: [...dart(true, false, 1.0), ...dart(false, false, 1.0), ...dart(false, false, 1.0), ...dart(false, true, 0)] };
  const c29 = emu("rlC29", { n: 4, end: 20.365, mid: 20.365, w: 2.9, H: 3.985, fl: 1.1, de: [5.0, 15.0], dm: [5.0, 15.0], dw: 1.2, diesel: true });
  T.C29 = { kind: "rail", label: "Commuter railcar 29000 (4 cars)", short: "29000", w: 2.9, h: 4.4, parts: c29(), ...IRL };
  const ENT_CO = car("rlEntCo", { ...CO, w: 2.84, H: 3.9, len: 22.6, strips: coStrips, doors: [door(0.8, 0.8, 1.2, 3.15), door(21.8, 0.8, 1.2, 3.15)], bogies: [22.6 / 2 - 8.0, 22.6 / 2 + 8.0], base: 2.5, under: [6.0, 16.6, 0.6] });
  const L201 = car("rl201", { ...LOK, w: 2.64, len: 20.355, strips: [[1.45, MT.DARK], [2.3, MT.PAINT3], [LOK.H - LOK.r, MT.PAINT]], front: LOKF(1.2), back: LOKF(1.2), doors: [door(20.355 - 2.4, 0.7, 1.3, 3.2), door(2.4, 0.7, 1.3, 3.2)],
    roof: [[4.0, 16.355, 0.85, 0.2]], tanks: [[9.7, 10.7, 0.5, LOK.H + 0.15, 0.14]], bogies: [10.18 - 6.0, 10.18 + 6.0], base: 2.6, wr: 0.55, under: [6.0, 14.355, 0.6] });
  T.ENT = { kind: "rail", label: "Enterprise (201 and De Dietrich coaches)", short: "Enterprise", w: 2.84, h: 4.4, parts: lokFirst(L201, 20.355, Array.from({ length: 7 }, () => [ENT_CO, 22.6])),
    c1: L("#D5D8DB"), c2: L("#BCC1C4"), c3: L("#2E3A5C") };
  T.NDI4 = { kind: "rail", label: "Di 4 and coaches (SJ Nord, diesel)", short: "Di 4", w: 3.0, h: CO.H + 0.5, parts: lokFirst(DI4, 20.2, Array.from({ length: 5 }, () => [N_CO, 25.9])), ...SJNL };
  // the name on a train's card, beside its number: the type's own name, the same in every language
  const SHORT = { CJ: "Cityjet", TAL: "Talent", DC: "Desiro Classic", RJ: "Railjet", NJ: "Nightjet", DD: "Wiesel", CS: "CityShuttle", IC: "Taurus", KS: "Cityjet KISS", ICD: "KISS", WB: "KISS", ICE: "ICE" };
  for (const [k, t] of Object.entries(T)) t.short ??= SHORT[Object.keys(SHORT).filter((s) => k.startsWith(s)).sort((a, b) => b.length - a.length)[0]];
  // (named rl...: apart from the city fleets' types)
  return Object.fromEntries(Object.entries(T).map(([k, v]) => ["rl" + k, v]));
}

// which type a train runs as, by its category and, for the regional ones, where it runs: estimated shares from ÖBB's
// fleet and the lines' tables, late 2026 (docs/vehicles.md, "Trains: which type where"). p: the pattern (cat, line,
// dest, diesel, box); a list of [type, share]
const near = (p, w, s, e, n) => { const x = (p.box[0] + p.box[2]) / 2, y = (p.box[1] + p.box[3]) / 2; return x >= w && x <= e && y >= s && y <= n; };
export const railTypes = (p, num, j) => pick(p, num, j).map(([name, share]) => ["rl" + name, share]);
// Germany's long-distance trains (docs/vehicles.md, "Germany's long-distance trains: which type where"): gtfs.de gives
// DB's line (ICE 25) but no train numbers, ÖBB gives the numbers. By the end state of timetable 2026 per train number
// (fernbahn.de) and the changes announced for 2027; the share by the trip where only the rotation decides
const inRange = (n, list) => list.some(([a, b]) => n >= a && n <= b);
const ICE_T_NUMS = [[20, 29], [90, 95], [228, 229], [1185, 1185], [1200, 1206], [1211, 1215], [1220, 1229]];
const ICE4_7_NUMS = [[116, 119], [210, 211], [216, 219]];
function pickDb(p, n, j) {
  const c = p.cat, line = String(p.rs || p.line || ""), stops = (p.sr || []).map((s) => String(s[0])), ends = [stops[0] || "", stops[stops.length - 1] || "", String(p.dest || "")].join("|"), all = stops.join("|") + "|" + ends;
  const has = (re) => re.test(all), at = (re) => re.test(ends);
  const no = Number((line.match(/^[A-Z]+ (\d+)$/) || [])[1]);
  if (has(/Westerland|Oberstdorf/)) return [["ICEL", 1]];
  if (c === "ICE") {
    if (n && inRange(n, ICE4_7_NUMS)) return [["ICE4", 1]];
    if (n && inRange(n, ICE_T_NUMS)) return [["ICET", 1]];
    const only = (a, b) => (a.test(stops[0] || "") && b.test(stops[stops.length - 1] || "")) || (b.test(stops[0] || "") && a.test(stops[stops.length - 1] || ""));
    switch (no) {
      case 1: return at(/Rostock/) ? [["ICET", 1]] : [["ICE1", 1]];
      case 15: return has(/Paris/) ? [["ICE3D", 1]] : [["ICE1", 1]];
      case 3: case 13: case 27: case 50: return [["ICE1", 1]];
      case 4: return at(/Flensburg|Padborg|Saarbrücken|Stuttgart/) ? [["ICET", 1]] : [["ICE1", 0.5], ["ICE4x12", 0.5]];
      case 22: return only(/Hamburg/, /Hannover/) ? [["ICET", 1]] : [["ICE4x12", 1]];
      case 28: return has(/Jena/) ? [["ICET", 1]] : [["ICE4x12", 1]];
      case 5: case 11: case 25: return [["ICE4x12", 1]];
      case 12: case 20: case 42: case 43: return [["ICE4x13", 1]];
      // (line 10: two trips with the same times to Hamm that part there are the two halves of an ICE 2, drawn coupled;
      // the one behind with its cab car first, coupled cab to cab)
      case 10: return p.pt?.[j] ? [[p.cp?.[j]?.length ? "ICE2r" : "ICE2", 1]] : [["ICE4", 1]];
      case 62: return only(/Frankfurt/, /Stuttgart/) ? [["ICET", 1]] : [["ICE4", 1]];
      case 23: return [["ICET", 0.5], ["ICE4x12", 0.5]];
      case 14: case 16: case 19: case 24: case 26: case 33: case 51: case 90: case 91: return [["ICET", 1]];
      case 18: return only(/München/, /Nürnberg/) ? [["ICET", 1]] : [["ICE1", 1]];
      case 6: case 29: return [["ICE3", 1]];
      case 60: return has(/Saarbrücken/) ? [["ICE4", 1]] : [["ICE3", 1]];
      case 40: case 41: return [["ICE3", 0.45], ["ICE3N", 0.35], ["ICE3D", 0.2]];
      case 45: return [["ICE3D", 1]];
      case 49: return [["ICE3N", 0.6], ["ICE3D", 0.4]];
      case 77: return /Münster/.test(stops[0] || "") ? [["ICE4", 1]] : [["ICE3N", 1]];
      case 47: case 78: case 79: return [["ICE3N", 1]];
      // (Paris: line 83 to Stuttgart and München is SNCF's TGV Euroduplex, line 82 by Strasbourg half and half, by
      // Saarbrücken DB's Velaro D; where SNCF's timetable is in the build its category decides, see pickFr)
      case 83: case 82:
        // (with SNCF's timetable in the train, SNCF calls it ICE: DB's Velaro D; a TGV it calls TGV, see pickFr)
        if ((p.fid || []).includes("fr")) return [["ICE3D", 1]];
        return no === 83 ? [["TGVD", 1]] : has(/Strasbourg|Kehl/) ? [["TGVD", 0.5], ["ICE3D", 0.5]] : [["ICE3D", 1]];
      case 55: return [["ICEL", 1]];
    }
    // (no line: a segment abroad, ÖBB's own listing or SNCF's (Paris to Frankfurt: DB's Velaro D), by where it runs)
    if (has(/Paris|Forbach|Sarrebruck/)) return [["ICE3D", 1]];
    if (has(/Amsterdam|Hengelo|Arnhem|Bruxelles|Antwerpen/)) return [["ICE3N", 1]];
    if (has(/Chur|Interlaken|Brig|Zürich|Basel/)) return [["ICE4x13", 1]];
    if (has(/Graz|Klagenfurt|Villach|Bregenz|Feldkirch|Lindau/)) return [["ICE4", 1]];
    if (has(/Wien|Passau|Linz|Kufstein|Innsbruck|Zell am See|Salzburg/)) return [["ICET", 1]];
    return [["ICE4x12", 1]];
  }
  if (c === "ECE") {
    if (no === 88 || has(/Lindau/)) return [["AST", 1]];
    if (no === 75 || has(/København|Koebenhavn|Padborg/)) return [["DSBT", 1]];
    return no === 20 ? [["GIRx2", 1]] : [["GIR", 1]];
  }
  if (c === "EC") {
    if (line === "EC 12N") return [["NJC", 1]];
    if (no === 85 || line === "EC ECM" || has(/Milano|Chiasso/)) return [["GIR", 1]];
    if (no === 88 || has(/St\. Margrethen/) || (has(/Zürich/) && has(/München|Lindau/))) return [["AST", 1]];
    if (no === 95 || no === 96 || no === 97 || has(/Warszawa|Krak|Przemy|Rzepin|Wroc|Gdynia|Horka|Węgliniec|Wegliniec/)) return [["PKP", 1]];
    return null;
  }
  if (c === "RJ" || c === "RJX") {
    // (ČD's ComfortJet: Hamburg, Berlin, Dresden, Praha, Brno, Budapest, København; ÖBB's Railjets elsewhere)
    if (has(/Hamburg|Berlin|Dresden|Praha|Děčín|Decin|København|Koebenhavn|Padborg|Brno/)) return [["CJT", 0.5], ["CJTp", 0.5]];
    return null;
  }
  if (c === "IC") {
    if (line === "IC RE1") return [["KISSCFL", 1]];
    if ([14, 17, 35, 55, 56, 57, 60, 61, 87].includes(no) || (line === "IC IC" && has(/Schaffhausen/))) return [["IC2", 0.5], ["IC2p", 0.5]];
    // (gtfs.de's "IC" over night from Basel to Arnhem, Berlin and Hamburg: ÖBB's Nightjets)
    if (line === "IC" && (p.src || [0]).some((s) => s > 0) && has(/Basel|Zürich|Arnhem/)) return [["NJ", 0.5], ["NJC", 0.5]];
    if (no) return [["IC1", 0.5], ["IC1v", 0.5]];
    return null;
  }
  return null;
}
// Switzerland's trains (docs/vehicles.md, "Switzerland's trains: which type where"), by SBB's line (IC1, IR13) and
// category; estimates from the lines' usual stock in 2026, not counted
function pickCh(p) {
  // (a train merged with another feed's, the IC 87 from Stuttgart to Zürich: by that one's rules)
  if (!(p.fid || []).length || !(p.fid || []).every((f) => f === "ch")) return null;
  const c = p.cat, line = String(p.rs || ""), stops = (p.sr || []).map((s) => String(s[0])).join("|") + "|" + String(p.dest || "");
  const no = Number((line.match(/(\d+)$/) || [])[1]);
  if (c === "EC") return /München|Lindau|St\. Margrethen/.test(stops) ? [["AST", 1]] : [["GIR", 1]];
  if (c === "IC") {
    if (no === 2 || no === 21) return [["GIR", 1]];
    if (no === 5 || no === 51) return [["ICN", 1]];
    if (no === 1 || no === 3) return [["IC2000", 0.3], ["IC2000p", 0.3], ["FVD", 0.4]];
    return [["IC2000", 0.5], ["IC2000p", 0.5]];
  }
  if (c === "IR") return [["FVD", 0.4], ["FVD4x2", 0.2], ["IC2000", 0.2], ["IC2000p", 0.2]];
  if (c === "RE" || c === "PE") return [["FLIRT", 0.4], ["FLIRTx2", 0.3], ["FVD4", 0.3]];
  if (c === "S" || c === "R" || c === "SN") return [["FLIRT", 0.7], ["FLIRTx2", 0.3]];
  if (c === "TGV") return [["LYR", 1]];
  return null;
}
// Finland's trains (docs/vehicles.md, "Finland's trains: which type where"): by VR's category and the commuter line;
// estimates from VR's and HSL's fleets in 2026, not counted
function pickFi(p) {
  if (!(p.fid || []).includes("fi")) return null;
  const c = p.cat, line = String(p.line || "");
  if (c === "PEN") return [["SM3", 0.7], ["SM3x2", 0.3]];
  if (c === "IC") return [["VRIC", 0.35], ["VRICp", 0.35], ["VRIC2", 0.3]];
  if (c === "PYO") return [["VRNIGHT", 1]];
  if (c === "HL") return /^[RZDT]$/.test(line) ? [["SM5", 0.4], ["SM5x2", 0.2], ["SM4", 0.4]] : [["SM5", 0.65], ["SM5x2", 0.35]];
  return [["SM4", 0.6], ["SM2", 0.4]];
}
// Norway's trains (docs/vehicles.md, "Norway's trains: which type where"): by the line, which names the operator too
// (Go-Ahead: F5, R50, L5; SJ Nord: F6, F7, R60 to R75; Flytoget: FLY); estimates, not counted
function pickNo(p) {
  if (!(p.fid || []).includes("no")) return null;
  const line = String(p.rs || p.line || "");
  if (/^FLY/.test(line)) return [["FLY78", 1]];
  if (line === "F5") return [["N73G", 0.5], ["NEL18G", 0.5]];
  if (line === "R50") return [["N73G", 1]];
  if (line === "L5") return [["N74G", 0.6], ["N74", 0.4]];
  if (line === "F6") return [["N73S", 0.5], ["NEL18S", 0.5]];
  if (line === "F7" || line === "R65") return [["NDI4", 1]];
  if (/^R(60|7\d)$/.test(line)) return [["N76", 1]];
  if (line === "F4" || line === "R45") return [["NEL18", 1]];
  if (/^(R40|L4|RE20|RX20|F1)$/.test(line)) return [["N73", 0.7], ["N73x2", 0.3]];
  if (/^RE|^RX/.test(line)) return [["N74", 0.5], ["N74x2", 0.5]];
  return [["N74", 0.6], ["N74x2", 0.4]];
}
// Luxembourg's trains: CFL's KISS (2300) on its RE, RB and IC (the 2200 and the TER's Régio 2N not modelled: drawn as
// the KISS, estimate); the TGV by pickFr
function pickLu(p) {
  if (!(p.fid || []).includes("lu") || p.cat === "TGV") return null;
  return [["KISSCFL", 1]];
}
// Ireland's trains (docs/vehicles.md, "Ireland's trains: which type where"); estimates, not counted
function pickIe(p) {
  if (!(p.fid || []).includes("ie")) return null;
  const all = (p.sr || []).map((s) => String(s[0])).join("|") + "|" + String(p.dest || "");
  if (p.cat === "DART") return [["DART4", 0.4], ["DART8", 0.6]];
  if (/Belfast/.test(all)) return [["ENT", 1]];
  if (p.cat === "IC") return /Cork/.test(all) ? [["ICR6", 0.5], ["ICR5", 0.5]] : [["ICR3", 0.5], ["ICR6", 0.3], ["ICR5", 0.2]];
  return [["C29", 0.7], ["ICR3", 0.3]];
}
// Spain's long-distance trains (docs/vehicles.md, "Spain's trains: which type where"): by Renfe's product and the
// corridor; estimates from Renfe's fleet in 2026, not counted
function pickEs(p) {
  if (!(p.fid || []).includes("es")) return null;
  const c = p.cat, all = (p.sr || []).map((s) => String(s[0])).join("|") + "|" + String(p.dest || "");
  const has = (re) => re.test(all);
  if (c === "AVLO") return [["S106", 1]];
  if (c === "AVANT") return [["S104", 1]];
  if (c === "EUROMED") return [["S100", 0.6], ["ALVIA", 0.4]];
  if (c === "IC") return [["ALVIA", 1]];
  if (c === "AVE") {
    if (has(/Marseille|Lyon|Toulouse|Montpellier|Nîmes|Narbonne|Perpignan/)) return [["S100", 1]];
    if (has(/Barcelona/) && has(/Madrid/)) return [["S103", 0.6], ["S112", 0.4]];
    if (has(/Sevilla|Málaga|Malaga|Córdoba|Cordoba|Granada/)) return [["S112", 0.3], ["S103", 0.2], ["S100", 0.5]];
    if (has(/Valencia|Alicante|Murcia|Castell/)) return [["S112", 0.6], ["S100", 0.4]];
    return [["S103", 0.4], ["S112", 0.4], ["S100", 0.2]];
  }
  return null;
}
// France's and Eurostar's trains (docs/vehicles.md, "France's trains: which type where"): by SNCF's service (rs: TGV
// INOUI, OUIGO, Lyria, Intercités), the route and, for Eurostar, its agency (the Channel trains or the continental
// ones). Estimates from the operators' fleets in December 2026, not counted
function pickFr(p) {
  const c = p.cat, rs = String(p.rs || ""), stops = (p.sr || []).map((s) => String(s[0])), all = stops.join("|") + "|" + String(p.dest || "");
  const has = (re) => re.test(all), ends = (re) => re.test(stops[0] || "") || re.test(stops[stops.length - 1] || "") || re.test(String(p.dest || ""));
  if (c === "EST") {
    if (rs === "EUROSTAR_CHANNEL") return [["E320", 1]];
    // (the red sets: the PBKA alone runs under Germany's 15 kV; the PBA, to Paris, Brussels and Amsterdam, with them)
    if (has(/Köln|Koeln|Dortmund|Düsseldorf|Aachen|Essen/)) return [["PBKA", 0.8], ["PBKAx2", 0.2]];
    return [["PBA", 0.45], ["PBKA", 0.4], ["PBKAx2", 0.15]];
  }
  if (c === "OUIGO") {
    // (OUIGO Train Classique from Paris Austerlitz and Bercy: Corail coaches)
    if (has(/Paris Austerlitz|Paris Bercy/)) return [["OUGC", 1]];
    return [["OUGD", 0.5], ["OUGDx2", 0.5]];
  }
  if (c === "TGV") {
    if (rs === "Lyria" || has(/Genève|Geneve|Lausanne|Zürich|Zurich|Bâle|Basel/)) return [["LYR", 0.7], ["LYRx2", 0.3]];
    // (the TGV M: 13 sets by the end of 2026, Paris to Marseille first)
    if (ends(/Paris/) && ends(/Marseille/)) return [["TGVM", 0.25], ["TGVD", 0.35], ["TGVDx2", 0.4]];
    if (has(/Stuttgart|München|Muenchen|Frankfurt|Francfort/)) return [["TGVD", 1]];
    return [["TGVD", 0.5], ["TGVDx2", 0.5]];
  }
  if (c === "ICN") return [["ICNC", 1]];
  if (c === "IC" && rs === "Intercités") {
    if (has(/Bordeaux|Nantes|Troyes|Mulhouse|Belfort|Marseille|Toulouse Matabiau/) && !has(/Limoges|Brive|Clermont/)) return [["CORL", 1]];
    return [["CORAIL", 1]];
  }
  return null;
}
function pick(p, num, j) {
  const c = p.cat, line = p.line, dest = String(p.dest || "");
  const db = pickFi(p) || pickNo(p) || pickEs(p) || pickIe(p) || pickLu(p) || pickFr(p) || pickCh(p) || pickDb(p, Number(num) || 0, j);
  if (db) return db;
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
