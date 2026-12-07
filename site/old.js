// Browsers without JavaScript modules never start the map: Opera Mini in its Extreme savings mode (it draws pages on
// Opera's servers, without WebGL) and other old engines. index.html loads this file for them only (nomodule: every
// browser that can run the map skips it). It says why, in the visitor's language, and links the places as plain lists.
// Plain old JavaScript on purpose (var, function, no arrows, no template strings): those engines know nothing newer.
(function () {
  var TEXT = {
    "de": ["Diese Karte braucht einen aktuellen Browser. Opera Mini im Sparmodus Extrem kann sie nicht zeichnen: öffne sie in Chrome, Firefox, Safari oder Opera.", "Alle Orte als Liste"],
    "en": ["This map needs an up-to-date browser. Opera Mini in Extreme savings mode cannot draw it: open it in Chrome, Firefox, Safari or Opera.", "Every place as a list"],
    "ar": ["تحتاج هذه الخريطة إلى متصفح حديث. لا يستطيع Opera Mini في وضع التوفير الأقصى رسمها: افتحها في Chrome أو Firefox أو Safari أو Opera.", "كل الأماكن في قائمة"],
    "bg": ["Тази карта изисква актуален браузър. Opera Mini в режим на изключително пестене не може да я покаже: отворете я в Chrome, Firefox, Safari или Opera.", "Всички места като списък"],
    "bn": ["এই মানচিত্রের জন্য একটি হালনাগাদ ব্রাউজার দরকার। Opera Mini-র এক্সট্রিম সাশ্রয় মোড এটি আঁকতে পারে না: Chrome, Firefox, Safari বা Opera-তে খুলুন।", "সব জায়গার তালিকা"],
    "bs": ["Ova karta treba ažuriran pretraživač. Opera Mini u načinu ekstremne uštede ne može je iscrtati: otvori je u Chromeu, Firefoxu, Safariju ili Operi.", "Sva mjesta kao popis"],
    "ca": ["Aquest mapa necessita un navegador actualitzat. L'Opera Mini en mode d'estalvi extrem no el pot dibuixar: obre'l a Chrome, Firefox, Safari o Opera.", "Tots els llocs en una llista"],
    "cs": ["Tato mapa potřebuje aktuální prohlížeč. Opera Mini v režimu extrémní úspory ji vykreslit nedokáže: otevřete ji v Chrome, Firefoxu, Safari nebo Opeře.", "Všechna místa jako seznam"],
    "da": ["Dette kort kræver en opdateret browser. Opera Mini i ekstrem sparetilstand kan ikke tegne det: åbn det i Chrome, Firefox, Safari eller Opera.", "Alle steder som liste"],
    "el": ["Αυτός ο χάρτης χρειάζεται ενημερωμένο πρόγραμμα περιήγησης. Το Opera Mini σε λειτουργία ακραίας εξοικονόμησης δεν μπορεί να τον σχεδιάσει: ανοίξτε τον σε Chrome, Firefox, Safari ή Opera.", "Όλα τα μέρη σε λίστα"],
    "es-MX": ["Este mapa necesita un navegador actualizado. Opera Mini en modo de ahorro extremo no puede dibujarlo: ábrelo en Chrome, Firefox, Safari u Opera.", "Todos los lugares en una lista"],
    "et": ["See kaart vajab uut brauserit. Opera Mini äärmise säästu režiimis ei suuda seda joonistada: ava see Chrome'is, Firefoxis, Safaris või Operas.", "Kõik kohad loendina"],
    "fa": ["این نقشه به یک مرورگر به‌روز نیاز دارد. Opera Mini در حالت صرفه‌جویی شدید نمی‌تواند آن را نمایش دهد: آن را در Chrome، Firefox، Safari یا Opera باز کنید.", "همهٔ مکان‌ها به‌صورت فهرست"],
    "fi": ["Tämä kartta tarvitsee ajantasaisen selaimen. Opera Mini äärimmäisessä säästötilassa ei pysty piirtämään sitä: avaa se Chromella, Firefoxilla, Safarilla tai Operalla.", "Kaikki paikat luettelona"],
    "fil": ["Kailangan ng mapang ito ng bagong browser. Hindi ito kayang iguhit ng Opera Mini sa Extreme savings mode: buksan ito sa Chrome, Firefox, Safari o Opera.", "Lahat ng lugar bilang listahan"],
    "fr": ["Cette carte nécessite un navigateur à jour. Opera Mini en mode d'économie extrême ne peut pas l'afficher : ouvrez-la dans Chrome, Firefox, Safari ou Opera.", "Tous les lieux sous forme de liste"],
    "ga": ["Teastaíonn brabhsálaí cothrom le dáta ón léarscáil seo. Ní féidir le Opera Mini i mód coigilte Extreme í a tharraingt: oscail í in Chrome, Firefox, Safari nó Opera.", "Gach áit mar liosta"],
    "he": ["המפה הזו צריכה דפדפן עדכני. Opera Mini במצב חיסכון קיצוני לא יכול לצייר אותה: פתחו אותה ב-Chrome, Firefox, Safari או Opera.", "כל המקומות כרשימה"],
    "hi": ["इस मानचित्र के लिए अपडेटेड ब्राउज़र चाहिए। एक्सट्रीम बचत मोड में Opera Mini इसे नहीं बना सकता: इसे Chrome, Firefox, Safari या Opera में खोलें।", "सभी जगहें सूची के रूप में"],
    "hr": ["Ova karta treba ažuriran preglednik. Opera Mini u načinu ekstremne uštede ne može je iscrtati: otvori je u Chromeu, Firefoxu, Safariju ili Operi.", "Sva mjesta kao popis"],
    "hu": ["Ehhez a térképhez friss böngésző kell. Az Opera Mini extrém takarékos módban nem tudja megjeleníteni: nyissa meg Chrome-ban, Firefoxban, Safariban vagy Operában.", "Minden hely listában"],
    "id": ["Peta ini memerlukan browser yang terbaru. Opera Mini dalam mode hemat Ekstrem tidak dapat menggambarnya: buka di Chrome, Firefox, Safari, atau Opera.", "Semua tempat sebagai daftar"],
    "is": ["Þetta kort þarf uppfærðan vafra. Opera Mini í mesta sparnaðarham getur ekki teiknað það: opnaðu það í Chrome, Firefox, Safari eða Opera.", "Allir staðir sem listi"],
    "it": ["Questa mappa richiede un browser aggiornato. Opera Mini in modalità di risparmio estremo non riesce a disegnarla: aprila in Chrome, Firefox, Safari o Opera.", "Tutti i luoghi in un elenco"],
    "ja": ["この地図には最新のブラウザが必要です。エクストリーム節約モードの Opera Mini では表示できません。Chrome、Firefox、Safari、Opera で開いてください。", "すべての場所を一覧で"],
    "ko": ["이 지도에는 최신 브라우저가 필요합니다. 익스트림 절약 모드의 Opera Mini에서는 그릴 수 없습니다. Chrome, Firefox, Safari 또는 Opera에서 여세요.", "모든 장소 목록"],
    "lt": ["Šiam žemėlapiui reikia naujausios naršyklės. „Opera Mini“ ekstremalaus taupymo režimu jo nupiešti negali: atidarykite jį „Chrome“, „Firefox“, „Safari“ arba „Opera“.", "Visos vietos sąraše"],
    "lv": ["Šai kartei vajag atjauninātu pārlūku. Opera Mini ekstrēmās taupības režīmā to nevar uzzīmēt: atver to Chrome, Firefox, Safari vai Opera.", "Visas vietas sarakstā"],
    "ms": ["Peta ini memerlukan pelayar yang terkini. Opera Mini dalam mod jimat Ekstrem tidak dapat melukisnya: buka dalam Chrome, Firefox, Safari atau Opera.", "Semua tempat sebagai senarai"],
    "nl": ["Deze kaart heeft een actuele browser nodig. Opera Mini in de extreme besparingsmodus kan hem niet tekenen: open hem in Chrome, Firefox, Safari of Opera.", "Alle plekken als lijst"],
    "no": ["Dette kartet trenger en oppdatert nettleser. Opera Mini i ekstrem sparemodus kan ikke tegne det: åpne det i Chrome, Firefox, Safari eller Opera.", "Alle steder som liste"],
    "pl": ["Ta mapa wymaga aktualnej przeglądarki. Opera Mini w trybie ekstremalnej oszczędności nie potrafi jej narysować: otwórz ją w Chrome, Firefoksie, Safari lub Operze.", "Wszystkie miejsca jako lista"],
    "pt": ["Este mapa precisa de um navegador atualizado. O Opera Mini no modo de poupança extrema não o consegue desenhar: abra-o no Chrome, Firefox, Safari ou Opera.", "Todos os lugares numa lista"],
    "pt-BR": ["Este mapa precisa de um navegador atualizado. O Opera Mini no modo de economia extrema não consegue desenhá-lo: abra-o no Chrome, Firefox, Safari ou Opera.", "Todos os lugares em uma lista"],
    "ro": ["Această hartă are nevoie de un browser actualizat. Opera Mini în modul de economisire extremă nu o poate desena: deschide-o în Chrome, Firefox, Safari sau Opera.", "Toate locurile într-o listă"],
    "ru": ["Для этой карты нужен современный браузер. Opera Mini в режиме экстремальной экономии не может её отобразить: откройте её в Chrome, Firefox, Safari или Opera.", "Все места списком"],
    "si": ["මෙම සිතියමට යාවත්කාලීන බ්‍රවුසරයක් අවශ්‍යයි. Extreme ඉතිරි කිරීමේ ප්‍රකාරයේ ඇති Opera Mini හට එය ඇඳිය නොහැක: එය Chrome, Firefox, Safari හෝ Opera හි විවෘත කරන්න.", "සියලු ස්ථාන ලැයිස්තුවක් ලෙස"],
    "sk": ["Táto mapa potrebuje aktuálny prehliadač. Opera Mini v režime extrémnej úspory ju nedokáže vykresliť: otvorte ju v Chrome, Firefoxe, Safari alebo Opere.", "Všetky miesta ako zoznam"],
    "sl": ["Ta zemljevid potrebuje posodobljen brskalnik. Opera Mini v načinu skrajnega varčevanja ga ne more izrisati: odprite ga v Chromu, Firefoxu, Safariju ali Operi.", "Vsi kraji kot seznam"],
    "sq": ["Kjo hartë ka nevojë për një shfletues të përditësuar. Opera Mini në modalitetin e kursimit ekstrem nuk mund ta vizatojë: hape në Chrome, Firefox, Safari ose Opera.", "Të gjitha vendet si listë"],
    "sr": ["Овој мапи треба ажуриран прегледач. Opera Mini у режиму екстремне уштеде не може да је нацрта: отвори је у Chrome-у, Firefox-у, Safari-ју или Opera-и.", "Сва места као листа"],
    "sr-Latn": ["Ovoj mapi treba ažuriran pregledač. Opera Mini u režimu ekstremne uštede ne može da je nacrta: otvori je u Chrome-u, Firefox-u, Safari-ju ili Opera-i.", "Sva mesta kao lista"],
    "sv": ["Den här kartan behöver en uppdaterad webbläsare. Opera Mini i extremt sparläge kan inte rita den: öppna den i Chrome, Firefox, Safari eller Opera.", "Alla platser som lista"],
    "sw": ["Ramani hii inahitaji kivinjari kilichosasishwa. Opera Mini katika hali ya kubana Extreme haiwezi kuichora: ifungue kwenye Chrome, Firefox, Safari au Opera.", "Maeneo yote kama orodha"],
    "ta": ["இந்த வரைபடத்திற்குப் புதுப்பிக்கப்பட்ட உலாவி தேவை. எக்ஸ்ட்ரீம் சேமிப்பு பயன்முறையில் உள்ள Opera Mini இதை வரைய முடியாது: Chrome, Firefox, Safari அல்லது Opera-வில் திறக்கவும்.", "எல்லா இடங்களும் பட்டியலாக"],
    "th": ["แผนที่นี้ต้องใช้เบราว์เซอร์รุ่นล่าสุด Opera Mini ในโหมดประหยัดสุดขีดวาดแผนที่นี้ไม่ได้ เปิดใน Chrome, Firefox, Safari หรือ Opera", "สถานที่ทั้งหมดแบบรายการ"],
    "tr": ["Bu harita güncel bir tarayıcı gerektirir. Ekstrem tasarruf modundaki Opera Mini onu çizemez: Chrome, Firefox, Safari veya Opera'da açın.", "Tüm yerler liste olarak"],
    "uk": ["Для цієї карти потрібен сучасний браузер. Opera Mini в режимі екстремальної економії не може її показати: відкрийте її в Chrome, Firefox, Safari або Opera.", "Усі місця списком"],
    "ur": ["اس نقشے کے لیے جدید براؤزر درکار ہے۔ ایکسٹریم بچت موڈ میں Opera Mini اسے نہیں بنا سکتا: اسے Chrome، Firefox، Safari یا Opera میں کھولیں۔", "تمام مقامات فہرست کی صورت میں"],
    "uz": ["Bu xarita uchun yangilangan brauzer kerak. Ekstremal tejash rejimidagi Opera Mini uni chiza olmaydi: uni Chrome, Firefox, Safari yoki Operada oching.", "Barcha joylar ro‘yxat sifatida"],
    "vi": ["Bản đồ này cần trình duyệt mới. Opera Mini ở chế độ tiết kiệm Cực độ không vẽ được: hãy mở bằng Chrome, Firefox, Safari hoặc Opera.", "Tất cả địa điểm dạng danh sách"],
    "zh-CN": ["此地图需要最新的浏览器。极速省流模式下的 Opera Mini 无法绘制它：请在 Chrome、Firefox、Safari 或 Opera 中打开。", "所有地点列表"],
    "zh-TW": ["此地圖需要最新的瀏覽器。極致省流模式下的 Opera Mini 無法繪製：請在 Chrome、Firefox、Safari 或 Opera 中開啟。", "所有地點列表"]
  };
  function pick(l) {
    l = String(l || "").replace("_", "-").toLowerCase();
    var keys = [], k;
    for (k in TEXT) if (TEXT.hasOwnProperty(k)) keys.push(k);
    for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === l) return keys[i];
    if (/^zh-(tw|hk|mo|hant)/.test(l)) return "zh-TW";
    if (/^sr-(latn|me)/.test(l) || l === "sh") return "sr-Latn";
    var base = l.split("-")[0];
    var alias = { zh: "zh-CN", nb: "no", nn: "no", es: "es-MX", tl: "fil", iw: "he", "in": "id" };
    if (alias.hasOwnProperty(base)) return alias[base];
    return TEXT.hasOwnProperty(base) ? base : "en";
  }
  var q = /[?&]lang=([A-Za-z_-]+)/.exec(location.search);
  var lang = pick(q ? q[1] : (navigator.languages && navigator.languages[0]) || navigator.language || navigator.userLanguage || "de");
  var t = TEXT[lang];
  var spin = document.querySelector ? document.querySelector(".intro-spin") : null;
  if (spin) spin.style.display = "none";
  var n = document.getElementById("notice");
  if (!n) return;
  while (n.firstChild) n.removeChild(n.firstChild);
  n.appendChild(document.createTextNode(t[0] + " "));
  var a = document.createElement("a");
  a.href = lang === "de" ? "/orte/" : "/en/places/";
  a.appendChild(document.createTextNode(t[1]));
  a.style.color = "#FF9CC8";
  a.style.fontWeight = "bold";
  n.appendChild(a);
  // (colours written here: those engines may not know the stylesheet's variables)
  n.style.background = "#0A121E";
  n.style.color = "#FFFFFF";
  n.style.zIndex = "9";
  n.removeAttribute("hidden");
})();
