// the not-found page: its words in the visitor's language, then the map after five seconds
// in the visitor's language: German, or English for everyone else
const de = /^de\b/i.test(navigator.language || "de");
if (!de) {
  document.documentElement.lang = "en";
  document.title = "Not found: tiny maps";
  document.getElementById("what").textContent = "This page does not exist.";
  document.getElementById("go").textContent = "Go to the map now";
}
const say = () => (de ? "Gleich geht es zur Karte." : "Taking you to the map.");
// the number in the ring counts down; the sentence stays as it is (a screen reader is not told every second)
let n = 5;
document.getElementById("note").textContent = say();
const tick = setInterval(() => {
  n -= 1;
  if (n <= 0) { clearInterval(tick); location.replace("/"); return; }
  document.getElementById("left").textContent = n;
}, 1000);
