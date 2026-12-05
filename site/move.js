// world.nenaj.at, the world map's former address, hands over to maps.nenaj.at, where Austria, the cities, the world
// (/welt) and the capitals are one app with one list of favourites and one set of settings. A browser keeps each
// address's storage apart, so what this person saved here would stay behind: this page reads it (only here, on this
// device), packs the favourites as a favourites link does (favpack.mjs, in the part after #, which a browser never
// sends) and the settings beside them, and opens the same place on the new address, which adds them once (app.js,
// "the move from world.nenaj.at"). Nothing is deleted here. Once handed over, a later visit just goes on; ?nochmal
// hands over again (adding twice changes nothing: places already saved there are kept as they are).
import { packBytes, toBase64url, clean } from "./favpack.mjs?v=20261205194604";

// (run on your own computer, local/serve.mjs names its addresses on the page)
const MAPS = document.documentElement.dataset.maps || "https://maps.nenaj.at";
// the settings that go along (the rest of what the map keeps is state of the moment: a navigation, a card's place)
const KEEP = ["tv-look", "tv-voice", "tv-chime", "tv-veh", "tv-blitzer", "tv-bkm", "tv-air", "tv-names", "tv-text", "tv-fps", "tv-orbit",
  "tv-favs", "tv-keys", "tv-charge"];
// the pages that keep their path; everything else (/, /world, an old link) opens the world. scripts/pages.py checks
// that every capital of site/data/feeds.json is listed here
const PATHS = ["/welt", "/helsinki", "/oslo", "/london", "/wien", "/graz", "/linz", "/salzburg", "/innsbruck", "/klagenfurt", "/stpoelten", "/bregenz", "/eisenstadt"];
const DONE = "tv-moved";

const q = new URLSearchParams(location.search);
// where the visit was going: this page's own address (the Worker answers world.nenaj.at/ with it), or ?von= when a
// capital's page sent it here (site/boot.js)
const from = (q.get("von") || location.pathname).replace(/\/+$/, "").toLowerCase();
const again = q.has("nochmal");
const path = PATHS.includes(from) ? from : "/welt";
// (the rest of the query as it was written: ?lang=en, ?test). von=world goes along every time: the Worker of before
// answered maps.nenaj.at/welt with a lasting redirect to world.nenaj.at that browsers keep, so the plain address could
// send a browser that had it straight back here; with von the address is another one (app.js takes it out again)
const rest = location.search.slice(1).split("&").filter((x) => x && !/^(von|nochmal)(=|$)/.test(x));
const search = "?" + [...rest, "von=world"].join("&");
// (the hand-over's own parts only from here: a link that already carries some is not passed on with them)
const hash = location.hash.slice(1).split("&").filter((x) => x && !/^(umzug|wfav|wset)(=|$)/.test(x)).join("&");
const target = (extra) => MAPS + path + search + ((hash || extra) ? "#" + [hash, extra].filter(Boolean).join("&") : "");

// the page's few words in every language of the map (site/i18n.js LANGS), here and not from /i18n/, so the page stays
// one small file: [title, heading, text, button, the line for an app on the home screen]. scripts/pages.py checks that
// every language of LANGS is in it
const TEXT = {
  en: ["World, Map: now on maps.nenaj.at/welt", "The world map has moved", "It now lives at maps.nenaj.at/welt, together with Austria and its cities. Your favourites and settings come along.", "Open maps.nenaj.at/welt", "Add it to your home screen again from there."],
  de: ["Weltkarte: jetzt auf maps.nenaj.at/welt", "Die Weltkarte ist umgezogen", "Sie ist jetzt auf maps.nenaj.at/welt, zusammen mit Österreich und seinen Städten. Deine Favoriten und Einstellungen kommen mit.", "maps.nenaj.at/welt öffnen", "Füge sie danach wieder zum Home-Bildschirm hinzu."],
  sq: ["Harta e botës: tani në maps.nenaj.at/welt", "Harta e botës u zhvendos", "Tani ndodhet në maps.nenaj.at/welt, bashkë me Austrinë dhe qytetet e saj. Të preferuarit dhe cilësimet e tua vijnë me të.", "Hap maps.nenaj.at/welt", "Pastaj shtoje sërish në ekranin bazë."],
  ar: ["خريطة العالم: الآن على maps.nenaj.at/welt", "انتقلت خريطة العالم", "أصبحت الآن على maps.nenaj.at/welt، مع النمسا ومدنها. تنتقل معها مفضلتك وإعداداتك.", "افتح maps.nenaj.at/welt", "ثم أضفها من هناك إلى الشاشة الرئيسية مجددًا."],
  bn: ["বিশ্ব মানচিত্র: এখন maps.nenaj.at/welt-এ", "বিশ্ব মানচিত্র নতুন ঠিকানায়", "এটি এখন maps.nenaj.at/welt-এ, অস্ট্রিয়া আর তার শহরগুলোর সঙ্গে। আপনার প্রিয় জায়গা আর সেটিংসও সঙ্গে আসবে।", "maps.nenaj.at/welt খুলুন", "তারপর সেখান থেকে আবার হোম স্ক্রিনে যোগ করুন।"],
  bs: ["Karta svijeta: sada na maps.nenaj.at/welt", "Karta svijeta se preselila", "Sada je na maps.nenaj.at/welt, zajedno s Austrijom i njenim gradovima. Tvoja omiljena mjesta i postavke idu s njom.", "Otvori maps.nenaj.at/welt", "Zatim je odatle ponovo dodaj na početni ekran."],
  bg: ["Световна карта: вече на maps.nenaj.at/welt", "Световната карта се премести", "Вече е на maps.nenaj.at/welt, заедно с Австрия и нейните градове. Любимите ти и настройките идват с нея.", "Отвори maps.nenaj.at/welt", "След това я добави оттам отново към началния екран."],
  ca: ["Mapa del món: ara a maps.nenaj.at/welt", "El mapa del món s’ha traslladat", "Ara és a maps.nenaj.at/welt, juntament amb Àustria i les seves ciutats. Els teus preferits i la configuració també hi van.", "Obre maps.nenaj.at/welt", "Després torna a afegir-lo des d’allà a la pantalla d’inici."],
  "zh-CN": ["世界地图：现已迁至 maps.nenaj.at/welt", "世界地图已搬家", "它现在位于 maps.nenaj.at/welt，与奥地利及其城市在一起。你的收藏和设置会一起带过去。", "打开 maps.nenaj.at/welt", "之后请从那里重新添加到主屏幕。"],
  "zh-TW": ["世界地圖：現已搬到 maps.nenaj.at/welt", "世界地圖已搬家", "它現在位於 maps.nenaj.at/welt，與奧地利及其城市在一起。你的收藏和設定會一起帶過去。", "開啟 maps.nenaj.at/welt", "之後請從那裡重新加入主畫面。"],
  hr: ["Karta svijeta: sada na maps.nenaj.at/welt", "Karta svijeta se preselila", "Sada je na maps.nenaj.at/welt, zajedno s Austrijom i njezinim gradovima. Tvoja omiljena mjesta i postavke idu s njom.", "Otvori maps.nenaj.at/welt", "Zatim je odande ponovno dodaj na početni zaslon."],
  cs: ["Mapa světa: nyní na maps.nenaj.at/welt", "Mapa světa se přestěhovala", "Teď je na maps.nenaj.at/welt, spolu s Rakouskem a jeho městy. Tvá oblíbená místa a nastavení se přesunou s ní.", "Otevřít maps.nenaj.at/welt", "Pak si ji odtud znovu přidej na plochu."],
  da: ["Verdenskort: nu på maps.nenaj.at/welt", "Verdenskortet er flyttet", "Det ligger nu på maps.nenaj.at/welt sammen med Østrig og dets byer. Dine favoritter og indstillinger kommer med.", "Åbn maps.nenaj.at/welt", "Føj det derefter til hjemmeskærmen igen derfra."],
  nl: ["Wereldkaart: nu op maps.nenaj.at/welt", "De wereldkaart is verhuisd", "Hij staat nu op maps.nenaj.at/welt, samen met Oostenrijk en zijn steden. Je favorieten en instellingen gaan mee.", "Open maps.nenaj.at/welt", "Zet hem daarna vanaf daar opnieuw op je beginscherm."],
  et: ["Maailmakaart: nüüd aadressil maps.nenaj.at/welt", "Maailmakaart kolis", "See asub nüüd aadressil maps.nenaj.at/welt koos Austria ja selle linnadega. Sinu lemmikud ja seaded tulevad kaasa.", "Ava maps.nenaj.at/welt", "Lisa see sealt uuesti avakuvale."],
  fil: ["Mapa ng mundo: nasa maps.nenaj.at/welt na", "Lumipat na ang mapa ng mundo", "Nasa maps.nenaj.at/welt na ito, kasama ang Austria at ang mga lungsod nito. Kasama ring lilipat ang mga paborito at setting mo.", "Buksan ang maps.nenaj.at/welt", "Pagkatapos, idagdag ito ulit sa home screen mula roon."],
  fi: ["Maailmankartta: nyt osoitteessa maps.nenaj.at/welt", "Maailmankartta on muuttanut", "Se on nyt osoitteessa maps.nenaj.at/welt yhdessä Itävallan ja sen kaupunkien kanssa. Suosikkisi ja asetuksesi tulevat mukana.", "Avaa maps.nenaj.at/welt", "Lisää se sieltä sitten uudelleen aloitusnäytölle."],
  fr: ["Carte du monde : désormais sur maps.nenaj.at/welt", "La carte du monde a déménagé", "Elle se trouve désormais sur maps.nenaj.at/welt, avec l’Autriche et ses villes. Tes favoris et tes réglages suivent.", "Ouvrir maps.nenaj.at/welt", "Ajoute-la ensuite de nouveau à ton écran d’accueil depuis là-bas."],
  el: ["Παγκόσμιος χάρτης: τώρα στο maps.nenaj.at/welt", "Ο παγκόσμιος χάρτης μετακόμισε", "Βρίσκεται πλέον στο maps.nenaj.at/welt, μαζί με την Αυστρία και τις πόλεις της. Τα αγαπημένα και οι ρυθμίσεις σου έρχονται μαζί.", "Άνοιξε το maps.nenaj.at/welt", "Πρόσθεσέ τον μετά από εκεί ξανά στην αρχική οθόνη."],
  he: ["מפת העולם: עכשיו ב-maps.nenaj.at/welt", "מפת העולם עברה", "היא נמצאת עכשיו ב-maps.nenaj.at/welt, יחד עם אוסטריה והערים שלה. המועדפים וההגדרות שלך עוברים איתה.", "פתיחת maps.nenaj.at/welt", "אחר כך אפשר להוסיף אותה משם שוב למסך הבית."],
  hi: ["विश्व नक्शा: अब maps.nenaj.at/welt पर", "विश्व नक्शा नए पते पर है", "अब यह maps.nenaj.at/welt पर है, ऑस्ट्रिया और उसके शहरों के साथ। आपकी पसंदीदा जगहें और सेटिंग्स भी साथ आती हैं।", "maps.nenaj.at/welt खोलें", "इसके बाद वहाँ से इसे फिर से होम स्क्रीन पर जोड़ें।"],
  hu: ["Világtérkép: mostantól a maps.nenaj.at/welt címen", "A világtérkép elköltözött", "Mostantól a maps.nenaj.at/welt címen van, Ausztriával és városaival együtt. A kedvenceid és a beállításaid is vele jönnek.", "A maps.nenaj.at/welt megnyitása", "Utána onnan add hozzá újra a kezdőképernyőhöz."],
  is: ["Heimskort: nú á maps.nenaj.at/welt", "Heimskortið er flutt", "Það er nú á maps.nenaj.at/welt, ásamt Austurríki og borgum þess. Eftirlætin þín og stillingarnar koma með.", "Opna maps.nenaj.at/welt", "Bættu því svo aftur við heimaskjáinn þaðan."],
  id: ["Peta dunia: kini di maps.nenaj.at/welt", "Peta dunia sudah pindah", "Sekarang ada di maps.nenaj.at/welt, bersama Austria dan kota-kotanya. Favorit dan pengaturanmu ikut pindah.", "Buka maps.nenaj.at/welt", "Setelah itu, tambahkan lagi ke layar utama dari sana."],
  ga: ["Léarscáil an domhain: anois ar maps.nenaj.at/welt", "Tá léarscáil an domhain bogtha", "Tá sí anois ar maps.nenaj.at/welt, in éineacht leis an Ostair agus a cathracha. Tagann do cheanáin agus do shocruithe léi.", "Oscail maps.nenaj.at/welt", "Ansin cuir le do scáileán baile arís í as sin."],
  it: ["Mappa del mondo: ora su maps.nenaj.at/welt", "La mappa del mondo si è trasferita", "Ora si trova su maps.nenaj.at/welt, insieme all’Austria e alle sue città. I tuoi preferiti e le tue impostazioni vengono con lei.", "Apri maps.nenaj.at/welt", "Poi aggiungila di nuovo alla schermata Home da lì."],
  ja: ["世界地図：maps.nenaj.at/welt に移転しました", "世界地図は移転しました", "現在は maps.nenaj.at/welt にあり、オーストリアとその都市と一緒です。お気に入りと設定も引き継がれます。", "maps.nenaj.at/welt を開く", "そのあと、そこからもう一度ホーム画面に追加してください。"],
  ko: ["세계 지도: 이제 maps.nenaj.at/welt에서", "세계 지도가 옮겨졌습니다", "이제 오스트리아와 그 도시들과 함께 maps.nenaj.at/welt에 있습니다. 즐겨찾기와 설정도 함께 옮겨집니다.", "maps.nenaj.at/welt 열기", "그런 다음 그곳에서 홈 화면에 다시 추가하세요."],
  lv: ["Pasaules karte: tagad maps.nenaj.at/welt", "Pasaules karte ir pārcēlusies", "Tagad tā ir maps.nenaj.at/welt kopā ar Austriju un tās pilsētām. Tava izlase un iestatījumi nāk līdzi.", "Atvērt maps.nenaj.at/welt", "Pēc tam no turienes atkal pievieno to sākuma ekrānam."],
  lt: ["Pasaulio žemėlapis: dabar maps.nenaj.at/welt", "Pasaulio žemėlapis persikėlė", "Dabar jis yra maps.nenaj.at/welt, kartu su Austrija ir jos miestais. Tavo mėgstamos vietos ir nustatymai keliauja kartu.", "Atidaryti maps.nenaj.at/welt", "Tada iš ten vėl pridėk jį prie pradžios ekrano."],
  ms: ["Peta dunia: kini di maps.nenaj.at/welt", "Peta dunia telah berpindah", "Kini ia berada di maps.nenaj.at/welt, bersama Austria dan bandar-bandarnya. Kegemaran dan tetapan anda turut dibawa.", "Buka maps.nenaj.at/welt", "Selepas itu, tambahkan semula ke skrin utama dari sana."],
  no: ["Verdenskart: nå på maps.nenaj.at/welt", "Verdenskartet har flyttet", "Det ligger nå på maps.nenaj.at/welt, sammen med Østerrike og byene der. Favorittene og innstillingene dine blir med.", "Åpne maps.nenaj.at/welt", "Legg det til på startskjermen igjen derfra etterpå."],
  fa: ["نقشهٔ جهان: حالا در maps.nenaj.at/welt", "نقشهٔ جهان جابه‌جا شد", "حالا در maps.nenaj.at/welt است، همراه با اتریش و شهرهایش. علاقه‌مندی‌ها و تنظیماتت هم با آن می‌آیند.", "باز کردن maps.nenaj.at/welt", "بعد از آنجا دوباره آن را به صفحهٔ اصلی اضافه کن."],
  pl: ["Mapa świata: teraz na maps.nenaj.at/welt", "Mapa świata się przeprowadziła", "Jest teraz na maps.nenaj.at/welt, razem z Austrią i jej miastami. Twoje ulubione i ustawienia przechodzą razem z nią.", "Otwórz maps.nenaj.at/welt", "Potem dodaj ją stamtąd ponownie do ekranu głównego."],
  "pt-BR": ["Mapa do mundo: agora em maps.nenaj.at/welt", "O mapa do mundo mudou de endereço", "Agora ele fica em maps.nenaj.at/welt, junto com a Áustria e suas cidades. Seus favoritos e configurações vão junto.", "Abrir maps.nenaj.at/welt", "Depois, adicione-o de novo à tela inicial a partir de lá."],
  pt: ["Mapa do mundo: agora em maps.nenaj.at/welt", "O mapa do mundo mudou de endereço", "Está agora em maps.nenaj.at/welt, juntamente com a Áustria e as suas cidades. Os teus favoritos e definições vão também.", "Abrir maps.nenaj.at/welt", "Depois, adiciona-o novamente ao ecrã principal a partir de lá."],
  ro: ["Harta lumii: acum pe maps.nenaj.at/welt", "Harta lumii s-a mutat", "Acum se află pe maps.nenaj.at/welt, împreună cu Austria și orașele ei. Favoritele și setările tale vin odată cu ea.", "Deschide maps.nenaj.at/welt", "Apoi adaug-o din nou de acolo pe ecranul de pornire."],
  ru: ["Карта мира: теперь на maps.nenaj.at/welt", "Карта мира переехала", "Теперь она на maps.nenaj.at/welt, вместе с Австрией и её городами. Твоё избранное и настройки переедут вместе с ней.", "Открыть maps.nenaj.at/welt", "Потом снова добавь её оттуда на главный экран."],
  sr: ["Мапа света: сада на maps.nenaj.at/welt", "Мапа света се преселила", "Сада је на maps.nenaj.at/welt, заједно са Аустријом и њеним градовима. Твоја омиљена места и подешавања иду са њом.", "Отвори maps.nenaj.at/welt", "Затим је одатле поново додај на почетни екран."],
  "sr-Latn": ["Mapa sveta: sada na maps.nenaj.at/welt", "Mapa sveta se preselila", "Sada je na maps.nenaj.at/welt, zajedno sa Austrijom i njenim gradovima. Tvoja omiljena mesta i podešavanja idu sa njom.", "Otvori maps.nenaj.at/welt", "Zatim je odatle ponovo dodaj na početni ekran."],
  si: ["ලෝක සිතියම: දැන් maps.nenaj.at/welt හි", "ලෝක සිතියම නව ලිපිනයකට මාරු විය", "එය දැන් ඔස්ට්‍රියාව සහ එහි නගර සමඟ maps.nenaj.at/welt හි ඇත. ඔබේ ප්‍රියතම සහ සැකසුම් ද එය සමඟ පැමිණේ.", "maps.nenaj.at/welt විවෘත කරන්න", "ඉන්පසු එතැනින් එය නැවත මුල් තිරයට එක් කරන්න."],
  sk: ["Mapa sveta: teraz na maps.nenaj.at/welt", "Mapa sveta sa presťahovala", "Teraz je na maps.nenaj.at/welt, spolu s Rakúskom a jeho mestami. Tvoje obľúbené miesta a nastavenia sa presunú s ňou.", "Otvoriť maps.nenaj.at/welt", "Potom si ju odtiaľ znova pridaj na plochu."],
  sl: ["Zemljevid sveta: zdaj na maps.nenaj.at/welt", "Zemljevid sveta se je preselil", "Zdaj je na maps.nenaj.at/welt, skupaj z Avstrijo in njenimi mesti. Tvoji priljubljeni kraji in nastavitve gredo z njim.", "Odpri maps.nenaj.at/welt", "Nato ga od tam znova dodaj na začetni zaslon."],
  "es-MX": ["Mapa del mundo: ahora en maps.nenaj.at/welt", "El mapa del mundo se mudó", "Ahora está en maps.nenaj.at/welt, junto con Austria y sus ciudades. Tus favoritos y tu configuración se vienen con él.", "Abrir maps.nenaj.at/welt", "Después, agrégalo otra vez a tu pantalla de inicio desde ahí."],
  sw: ["Ramani ya dunia: sasa iko maps.nenaj.at/welt", "Ramani ya dunia imehamia", "Sasa iko maps.nenaj.at/welt, pamoja na Austria na miji yake. Vipendwa vyako na mipangilio yako vinakuja pamoja nayo.", "Fungua maps.nenaj.at/welt", "Kisha iongeze tena kwenye skrini ya mwanzo kutoka huko."],
  sv: ["Världskarta: nu på maps.nenaj.at/welt", "Världskartan har flyttat", "Den finns nu på maps.nenaj.at/welt, tillsammans med Österrike och dess städer. Dina favoriter och inställningar följer med.", "Öppna maps.nenaj.at/welt", "Lägg sedan till den på hemskärmen igen därifrån."],
  ta: ["உலக வரைபடம்: இப்போது maps.nenaj.at/welt இல்", "உலக வரைபடம் இடம் மாறியது", "இப்போது இது ஆஸ்திரியா மற்றும் அதன் நகரங்களுடன் maps.nenaj.at/welt இல் உள்ளது. உங்கள் பிடித்த இடங்களும் அமைப்புகளும் கூடவே வரும்.", "maps.nenaj.at/welt ஐத் திறக்கவும்", "பிறகு அங்கிருந்து அதை மீண்டும் முகப்புத் திரையில் சேர்க்கவும்."],
  th: ["แผนที่โลก: ตอนนี้อยู่ที่ maps.nenaj.at/welt", "แผนที่โลกย้ายแล้ว", "ตอนนี้อยู่ที่ maps.nenaj.at/welt พร้อมกับออสเตรียและเมืองต่าง ๆ รายการโปรดและการตั้งค่าของคุณจะย้ายตามไปด้วย", "เปิด maps.nenaj.at/welt", "จากนั้นเพิ่มลงในหน้าจอหลักอีกครั้งจากที่นั่น"],
  tr: ["Dünya haritası: artık maps.nenaj.at/welt adresinde", "Dünya haritası taşındı", "Artık Avusturya ve şehirleriyle birlikte maps.nenaj.at/welt adresinde. Favorilerin ve ayarların da birlikte geliyor.", "maps.nenaj.at/welt adresini aç", "Sonra oradan tekrar ana ekrana ekle."],
  uk: ["Карта світу: тепер на maps.nenaj.at/welt", "Карта світу переїхала", "Тепер вона на maps.nenaj.at/welt, разом з Австрією та її містами. Ваше обране й налаштування переїдуть разом із нею.", "Відкрити maps.nenaj.at/welt", "Потім знову додайте її звідти на головний екран."],
  ur: ["عالمی نقشہ: اب maps.nenaj.at/welt پر", "عالمی نقشہ منتقل ہو گیا ہے", "اب یہ آسٹریا اور اس کے شہروں کے ساتھ maps.nenaj.at/welt پر ہے۔ آپ کی پسندیدہ جگہیں اور ترتیبات بھی ساتھ آتی ہیں۔", "maps.nenaj.at/welt کھولیں", "پھر وہاں سے اسے دوبارہ ہوم اسکرین پر شامل کریں۔"],
  uz: ["Dunyo xaritasi: endi maps.nenaj.at/welt manzilida", "Dunyo xaritasi koʻchdi", "Endi u Avstriya va uning shaharlari bilan birga maps.nenaj.at/welt manzilida. Sevimlilaring va sozlamalaring ham birga keladi.", "maps.nenaj.at/welt manzilini och", "Keyin uni u yerdan yana bosh ekranga qoʻsh."],
  vi: ["Bản đồ thế giới: giờ ở maps.nenaj.at/welt", "Bản đồ thế giới đã chuyển nhà", "Giờ nó nằm ở maps.nenaj.at/welt, cùng với Áo và các thành phố của Áo. Mục yêu thích và cài đặt của bạn cũng đi theo.", "Mở maps.nenaj.at/welt", "Sau đó, hãy thêm lại vào màn hình chính từ đó."],
};
// the language as the map picks it (match() and LANG in site/i18n.js): ?lang=, else the first of the browser's
// languages that is one of ours, else English
const CODES = new Map(Object.keys(TEXT).map((c) => [c.toLowerCase(), c]));
function match(tag) {
  const t = String(tag || "").toLowerCase().replace("_", "-");
  if (CODES.has(t)) return CODES.get(t);
  if (/^zh-(tw|hk|mo|hant)/.test(t)) return "zh-TW";
  if (/^sr-(latn|me)/.test(t) || t === "sh") return "sr-Latn";
  const base = t.split("-")[0];
  const alias = { zh: "zh-CN", pt: t === "pt" || t === "pt-pt" ? "pt" : "pt-BR", es: "es-MX", nb: "no", nn: "no", tl: "fil", iw: "he", in: "id" };
  return alias[base] || CODES.get(base) || null;
}
const LANG = (() => {
  if (match(q.get("lang"))) return match(q.get("lang"));
  for (const l of navigator.languages?.length ? navigator.languages : [navigator.language]) { const m = match(l); if (m) return m; }
  return "en";
})();
const W = TEXT[LANG];
// (the address stays one left-to-right piece inside a right-to-left sentence)
const ADDR = "maps.nenaj.at/welt";
const put = (id, s) => document.getElementById(id).replaceChildren(...s.split(ADDR).flatMap((x, i) => (i ? [Object.assign(document.createElement("bdi"), { dir: "ltr", textContent: ADDR }), x] : [x])));
if (LANG !== "en") {
  document.documentElement.lang = LANG;
  if (["ar", "fa", "he", "ur"].includes(LANG)) document.documentElement.dir = "rtl";
  document.title = W[0];
  put("moveTitle", W[1]);
  put("moveText", W[2]);
  put("moveGo", W[3]);
}

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
async function handOver() {
  // (opened on the new address itself, there is nothing to carry)
  if (location.origin === new URL(MAPS).origin) return target("");
  if (read(DONE) && !again) return target("");
  let places = [];
  try { places = clean(JSON.parse(read("tv-saved") || "[]")); } catch {}
  const settings = {};
  for (const k of KEEP) { const v = read(k); if (v !== null && v.length <= 2000) settings[k] = v; }
  const parts = [];
  if (places.length) parts.push("wfav=" + toBase64url(await packBytes(places)));
  if (Object.keys(settings).length) parts.push("wset=" + toBase64url(new TextEncoder().encode(JSON.stringify(settings))));
  // the old address's kept copies of the map (page, code, tiles: up to about 150 MB) are no longer needed here
  await Promise.race([new Promise((r) => setTimeout(r, 1500)), (async () => {
    try { for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister(); } catch {}
    try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  })()]);
  return target(parts.length ? ["umzug", ...parts].join("&") : "");
}

const url = await handOver().catch(() => target(""));
// (remembered as handed over once the new address is opened)
const done = () => { try { if (!read(DONE)) localStorage.setItem(DONE, new Date().toISOString()); } catch {} };
const go = document.getElementById("moveGo");
go.href = url;
go.addEventListener("click", done);
// an app on the home screen opens the new address outside itself: say so and let the person tap, so they know to add
// the new one to the home screen
if (navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) {
  document.getElementById("moveText").append((/^(ja|zh)/.test(LANG) ? "" : " ") + W[4]);
  document.documentElement.dataset.show = "";
} else { done(); location.replace(url); }
