// the list's filter: rows whose text has every typed word stay, a Bezirk without rows left goes
const q = document.getElementById("q");
const plain = (t) => t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
const rows = [...document.querySelectorAll("main tbody tr")].map((tr) => ({ tr, text: plain(tr.cells[0].textContent) }));
q.addEventListener("input", () => {
  const words = plain(q.value).split(/\s+/).filter(Boolean);
  for (const r of rows) r.tr.hidden = !words.every((w) => r.text.includes(w));
  for (const s of document.querySelectorAll("main section")) s.hidden = !s.querySelector("tbody tr:not([hidden])");
});
