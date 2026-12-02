// The letter rail in the legend of the list pages filters the kinds to one first letter; "Alle" shows all again.
for (const rail of document.querySelectorAll(".legend .rail")) {
  const items = rail.parentElement.querySelectorAll("li[data-l]");
  rail.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-l]");
    if (!a) return;
    e.preventDefault();
    const pick = a.classList.contains("on") && a.dataset.l ? "" : a.dataset.l;
    for (const x of rail.querySelectorAll("a")) x.classList.toggle("on", x.dataset.l === pick);
    for (const li of items) li.hidden = !!pick && li.dataset.l !== pick;
  });
}

// The districts above a list filter it: tap one or more, tap again to drop one, "Alle" shows everything.
for (const bar of document.querySelectorAll(".jump")) {
  const groups = document.querySelectorAll("section.group[data-g]");
  const picked = new Set();
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-g]");
    if (!a) return;
    e.preventDefault();
    if (!a.dataset.g) picked.clear();
    else if (picked.has(a.dataset.g)) picked.delete(a.dataset.g);
    else picked.add(a.dataset.g);
    for (const x of bar.querySelectorAll("a")) x.classList.toggle("on", x.dataset.g ? picked.has(x.dataset.g) : picked.size === 0);
    for (const g of groups) g.hidden = picked.size > 0 && !picked.has(g.dataset.g);
  });
}
