// Austria's trains as models (for site/vehicles.mjs, which hands its shape tools over: define()), at their real size
// after the makers' and ÖBB's data (docs/vehicles.md, "Trains": the sizes, door places, liveries and sources; the
// design in Bogen, file "tiny vienna", page "Züge"). Built like the trams and the U-Bahn: per car its cross-section in
// bands of paint and glass swept along its length, its doors cut in, its noses, bogies, pantographs and roof gear.
// Liveries are colour zones only, no logos.

export function define(K) {
  const { MT, rgb, shape, both, part, body, box, bogie, pantograph, joint, sideSign } = K;
  const T = {};
  // the gangway between two cars, and between two coupled units the couplers (a short dark gap)
  const GANG = shape("rlGang", (G) => joint(G, 0.6, 2.2, 1.0, 3.6));
  const DDGANG = shape("rlDdGang", (G) => joint(G, 0.6, 2.2, 0.5, 4.3));
  const LOCO_GAP = shape("rlCoup", (G) => joint(G, 0.9, 1.4, 0.9, 1.5, MT.DARK));
  const door = (a, w = 1.3, z0 = 0.6, z1 = 2.6, m = MT.DOOR) => ({ a, w, z0, z1, m });
  // a car: o.len, o.w, o.H (roof), o.zb (bottom of the body side), o.r (shoulder), o.strips, o.doors, o.front / o.back
  // (noses), o.roof: boxes [a0, a1, half width, height], o.panto: [a, ...], o.bogies: [a, ...], o.base (axle distance),
  // o.wr (wheel radius), o.sign: [a0, a1, z0, z1] the side display
  const car = (name, o) => both(name, (G) => {
    body(G, { len: o.len, w: o.w, H: o.H, zb: o.zb, r: o.r ?? 0.42, camber: o.camber ?? 0.06, roof: MT.ROOF, shoulder: o.shoulder ?? MT.PAINT, strips: o.strips,
      doors: o.doors || [], pitch: o.pitch ?? 1.8, overDoor: o.overDoor ?? MT.PAINT, front: o.front ?? null, back: o.back ?? null, endMat: MT.DARK, arc: 3 });
    for (const [a0, a1, hw, h] of o.roof || []) box(G, a0, a1, -hw, hw, o.H - 0.02, o.H + h, MT.METAL);
    if (o.sign) sideSign(G, ...o.sign, o.w / 2);
    // the skirt under the floor between the bogies
    if (o.bogies?.length >= 2 && o.skirt !== false) box(G, o.bogies[0] + 1.9, o.bogies[o.bogies.length - 1] - 1.9, -o.w / 2 + 0.25, o.w / 2 - 0.25, 0.45, o.zb + 0.02, MT.DARK, "b");
  }, (G) => {
    for (const a of o.bogies || []) bogie(G, a, o.base ?? 2.6, o.wr ?? 0.46, o.zb, 2.4);
    for (const a of o.panto || []) pantograph(G, a, o.H + 0.05, 1.6);
  });
  const nose = (o) => ({ pow: 2, curve: 1.3, mats: { [MT.WIN]: MT.GLASS, [MT.WINS]: MT.GLASS }, cap: {}, ...o });
  const S = (o) => o;   // (a spec, read as written)

  /* ---------- ÖBB Cityjet (Siemens Desiro ML, class 4744/4746) ---------- */
  const CJ = S({ w: 2.92, H: 4.18, zb: 0.58, len: [25.95, 23.3, 25.95] });
  const cjStrips = [[1.0, MT.PAINT3], [1.12, MT.PAINT], [2.55, MT.WIN], [CJ.H - 0.42, MT.PAINT]];
  const CJ_NOSE = nose({ len: 2.3, plan: 0.2, drop: 0.2, rake: 1.3, zw: 1.25, chin: 0.15,
    mats: { [MT.WIN]: MT.GLASS, [MT.PAINT3]: MT.PAINT3 }, cap: { [MT.PAINT]: MT.MASK },
    items: [[-1.05, 1.05, 1.3, 3.35, MT.GLASS, 0.012], [-0.85, 0.85, 3.05, 3.3, MT.SIGN, 0.03], [0.78, 1.18, 1.08, 1.22, MT.LAMP, 0.02], [-1.3, 1.3, 0.5, 0.95, MT.PAINT3, 0.03]] });
  const cjDoors = (len, cab) => (cab ? [len - 7.6, 5.4] : [5.5, len - 5.5]).map((a) => door(a, 1.3, 0.62, 2.68, MT.DOORL));
  const CJ_E = car("rlCjE", { ...CJ, len: CJ.len[0], strips: cjStrips, doors: cjDoors(CJ.len[0], true), front: CJ_NOSE, sign: [CJ.len[0] - 4.6, CJ.len[0] - 3.2, 2.62, 2.86], roof: [[3.0, 6.0, 0.9, 0.38], [10.5, 14.0, 0.8, 0.32]], bogies: [3.0, CJ.len[0] - 3.4], panto: [] });
  const CJ_M = car("rlCjM", { ...CJ, len: CJ.len[1], strips: cjStrips, doors: cjDoors(CJ.len[1], false), roof: [[2.5, 5.5, 0.9, 0.38], [16.0, 19.0, 0.9, 0.38]], bogies: [3.1, CJ.len[1] - 3.1], panto: [11.6] });
  const cjUnit = (first, last, gapAfter) => [
    part(CJ_E, CJ.len[0], { sign: true, inner: !first, gap: 0.8, axle: 0.13 }), part(CJ_M, CJ.len[1], { gap: 0.8, joint: GANG, axle: 0.13 }),
    part(CJ_E, CJ.len[0], { rev: true, sign: true, inner: !last, gap: gapAfter, joint: GANG, axle: 0.13 })];
  T.CJ = { kind: "rail", label: "Cityjet (Desiro ML)", w: CJ.w, h: CJ.H + 0.4, parts: cjUnit(true, true, 0), c1: rgb("#E4E6E6"), c2: rgb("#C9CDCF"), c3: rgb("#D2002A") };
  T.CJ2 = { kind: "rail", label: "Cityjet (Desiro ML), double", w: CJ.w, h: CJ.H + 0.4, parts: [...cjUnit(true, false, 1.0), ...cjUnit(false, true, 0)], c1: T.CJ.c1, c2: T.CJ.c2, c3: T.CJ.c3 };
  // the City Airport Train: the same train in its own colours
  T.CAT = { ...T.CJ, label: "City Airport Train (Desiro ML)", c1: rgb("#E9EBEA"), c2: rgb("#C9CDCF"), c3: rgb("#00877F") };

  return T;
}

// which type a train runs as: by its category and, for the regional trains, where it runs (estimated shares, see
// docs/vehicles.md, "Trains: which type where"); h: the trip's own number between 0 and 1
export function railTypes(p) {
  if (p.cat === "CAT") return [["CAT", 1]];
  return [["CJ", 0.6], ["CJ2", 0.4]];
}
