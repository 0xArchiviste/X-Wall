// X-Wall geo helpers: a small gazetteer plus free-text location matching.
//
// Two signals feed into it:
//   1. X's "Account based in" label (e.g. "India", "United States", or a
//      region such as "South Asia"). This is authoritative when present.
//   2. The free-text profile location ("Mumbai | Dubai", "🇮🇳", "Bharat").
//      This is self-reported and noisy, so it is only a fallback.
//
// Pure module: runs in the page (MAIN world), the popup and Node tests.
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else (root.XWall = root.XWall || {}).geo = mod;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ISO 3166-1 alpha-2 | English name | extra aliases (native names, demonyms
  // that people actually put in bios, old names).
  const COUNTRY_TABLE = `
AF|Afghanistan
AL|Albania
DZ|Algeria
AD|Andorra
AO|Angola
AG|Antigua and Barbuda
AR|Argentina
AM|Armenia
AU|Australia|aussie|straya
AT|Austria|osterreich
AZ|Azerbaijan
BS|Bahamas|the bahamas
BH|Bahrain
BD|Bangladesh|bangla desh
BB|Barbados
BY|Belarus
BE|Belgium|belgie|belgique
BZ|Belize
BJ|Benin
BT|Bhutan
BO|Bolivia
BA|Bosnia and Herzegovina|bosnia
BW|Botswana
BR|Brazil|brasil
BN|Brunei
BG|Bulgaria
BF|Burkina Faso
BI|Burundi
KH|Cambodia
CM|Cameroon
CA|Canada
CV|Cape Verde|cabo verde
CF|Central African Republic
TD|Chad
CL|Chile
CN|China|prc|zhongguo|中国
CO|Colombia
KM|Comoros
CG|Congo|republic of the congo
CD|DR Congo|democratic republic of the congo|drc
CR|Costa Rica
CI|Cote d'Ivoire|ivory coast|cote divoire
HR|Croatia|hrvatska
CU|Cuba
CY|Cyprus
CZ|Czechia|czech republic
DK|Denmark|danmark
DJ|Djibouti
DM|Dominica
DO|Dominican Republic
EC|Ecuador
EG|Egypt|misr
SV|El Salvador
GQ|Equatorial Guinea
ER|Eritrea
EE|Estonia|eesti
SZ|Eswatini|swaziland
ET|Ethiopia
FJ|Fiji
FI|Finland|suomi
FR|France
GA|Gabon
GM|Gambia|the gambia
GE|Georgia|sakartvelo
DE|Germany|deutschland
GH|Ghana
GR|Greece|hellas
GD|Grenada
GT|Guatemala
GN|Guinea
GW|Guinea-Bissau
GY|Guyana
HT|Haiti
HN|Honduras
HK|Hong Kong
HU|Hungary|magyarorszag
IS|Iceland|island
IN|India|bharat|hindustan|bharath|भारत|इंडिया|bhārat
ID|Indonesia
IR|Iran|persia
IQ|Iraq
IE|Ireland|eire
IL|Israel
IT|Italy|italia
JM|Jamaica
JP|Japan|nippon|nihon|日本
JO|Jordan
KZ|Kazakhstan
KE|Kenya
KI|Kiribati
KW|Kuwait
KG|Kyrgyzstan
LA|Laos
LV|Latvia
LB|Lebanon
LS|Lesotho
LR|Liberia
LY|Libya
LI|Liechtenstein
LT|Lithuania
LU|Luxembourg
MO|Macau|macao
MG|Madagascar
MW|Malawi
MY|Malaysia
MV|Maldives
ML|Mali
MT|Malta
MH|Marshall Islands
MR|Mauritania
MU|Mauritius
MX|Mexico|méxico
FM|Micronesia
MD|Moldova
MC|Monaco
MN|Mongolia
ME|Montenegro
MA|Morocco|maroc
MZ|Mozambique
MM|Myanmar|burma
NA|Namibia
NR|Nauru
NP|Nepal
NL|Netherlands|holland|nederland|the netherlands
NZ|New Zealand|aotearoa
NI|Nicaragua
NE|Niger
NG|Nigeria|naija
KP|North Korea
MK|North Macedonia|macedonia
NO|Norway|norge
OM|Oman
PK|Pakistan
PW|Palau
PS|Palestine
PA|Panama
PG|Papua New Guinea
PY|Paraguay
PE|Peru
PH|Philippines|pilipinas
PL|Poland|polska
PT|Portugal
PR|Puerto Rico
QA|Qatar
RO|Romania
RU|Russia|russian federation|rossiya|россия
RW|Rwanda
KN|Saint Kitts and Nevis
LC|Saint Lucia
VC|Saint Vincent and the Grenadines
WS|Samoa
SM|San Marino
ST|Sao Tome and Principe
SA|Saudi Arabia|ksa
SN|Senegal
RS|Serbia|srbija
SC|Seychelles
SL|Sierra Leone
SG|Singapore
SK|Slovakia
SI|Slovenia
SB|Solomon Islands
SO|Somalia
ZA|South Africa|mzansi|rsa
KR|South Korea|korea|republic of korea|한국
SS|South Sudan
ES|Spain|espana|españa
LK|Sri Lanka
SD|Sudan
SR|Suriname
SE|Sweden|sverige
CH|Switzerland|schweiz|suisse|svizzera
SY|Syria
TW|Taiwan
TJ|Tajikistan
TZ|Tanzania
TH|Thailand
TL|Timor-Leste|east timor
TG|Togo
TO|Tonga
TT|Trinidad and Tobago
TN|Tunisia
TR|Turkey|turkiye|türkiye
TM|Turkmenistan
TV|Tuvalu
UG|Uganda
UA|Ukraine|ukraina|україна
AE|United Arab Emirates|uae|emirates
GB|United Kingdom|uk|britain|great britain|england|scotland|wales|northern ireland
US|United States|usa|united states of america|america|us of a
UY|Uruguay
UZ|Uzbekistan
VU|Vanuatu
VA|Vatican City|holy see
VE|Venezuela
VN|Vietnam|viet nam
YE|Yemen
ZM|Zambia
ZW|Zimbabwe
`;

  // City | aliases, grouped by country. Used for city rules and for inferring
  // a country from a bio that only names a city. India is deliberately deep
  // (it is the proof-of-concept target); other countries get major metros.
  const CITY_TABLE = {
    IN: `
Mumbai|bombay|navi mumbai|thane
Delhi|new delhi|delhi ncr|ncr|dilli|नई दिल्ली|दिल्ली
Bengaluru|bangalore|blr|bengaluru urban
Hyderabad|secunderabad|cyberabad
Chennai|madras
Kolkata|calcutta
Pune|poona
Ahmedabad|amdavad
Gurugram|gurgaon
Noida|greater noida
Ghaziabad
Faridabad
Jaipur
Lucknow
Kanpur
Nagpur
Indore
Bhopal
Patna
Surat
Vadodara|baroda
Rajkot
Ludhiana
Amritsar
Chandigarh|mohali|panchkula
Kochi|cochin|ernakulam
Thiruvananthapuram|trivandrum
Kozhikode|calicut
Coimbatore
Madurai
Visakhapatnam|vizag
Vijayawada
Guntur
Bhubaneswar
Cuttack
Guwahati
Ranchi
Jamshedpur
Dehradun
Varanasi|banaras|benares|kashi
Prayagraj|allahabad
Agra
Meerut
Srinagar
Jammu
Raipur
Mysuru|mysore
Mangaluru|mangalore
Hubli|hubballi
Nashik
Aurangabad|chhatrapati sambhajinagar
Goa|panaji|panjim|margao
Udaipur
Jodhpur
Kota
Gwalior
Jabalpur
Shimla
Puducherry|pondicherry
Tiruchirappalli|trichy
Salem
Warangal
Siliguri
Durgapur
Asansol
Gandhinagar
Navsari
Kalyan|kalyan dombivli|dombivli
Vasai|virar|vasai virar
Panvel|kharghar
Solapur|sholapur
Kolhapur
Sangli
Satara
Amravati
Akola
Nanded
Latur
Jalgaon
Ahmednagar|ahilyanagar
Belagavi|belgaum
Kalaburagi|gulbarga
Davanagere
Ballari|bellary
Shivamogga|shimoga
Tumakuru|tumkur
Udupi|manipal
Hosur
Vellore
Tirunelveli
Thoothukudi|tuticorin
Erode
Tiruppur
Thanjavur|tanjore
Nagercoil
Kanchipuram
Ooty|udhagamandalam
Kumbakonam
Karaikudi
Kottayam
Thrissur|trichur
Kollam|quilon
Kannur|cannanore
Palakkad|palghat
Alappuzha|alleppey
Malappuram
Tirupati
Nellore
Kurnool
Kakinada
Rajahmundry|rajamahendravaram
Anantapur|anantapuramu
Kadapa
Eluru
Ongole
Nizamabad
Karimnagar
Khammam
Howrah
Bardhaman|burdwan
Kharagpur
Haldia
Malda
Darjeeling
Kalimpong
Silchar
Dibrugarh
Jorhat
Tezpur
Shillong
Imphal
Aizawl
Kohima
Dimapur
Agartala
Itanagar
Gangtok
Port Blair
Leh
Kargil
Anantnag
Baramulla
Jalandhar|jullundur
Patiala
Bathinda|bhatinda
Pathankot
Hoshiarpur
Moga
Firozpur|ferozepur
Karnal
Panipat
Rohtak
Hisar
Sonipat
Ambala
Dharamshala|dharamsala|mcleodganj
Manali
Kullu
Haridwar
Rishikesh
Haldwani
Nainital
Mussoorie
Bareilly
Moradabad
Aligarh
Mathura|vrindavan
Firozabad
Jhansi
Gorakhpur
Ayodhya|faizabad
Saharanpur
Muzaffarnagar
Gaya|bodh gaya
Bhagalpur
Muzaffarpur
Darbhanga
Dhanbad
Bokaro
Rourkela
Sambalpur
Puri
Berhampur|brahmapur
Durg|bhilai
Bilaspur
Korba
Ujjain
Sagar
Rewa
Satna
Ajmer|pushkar
Bikaner
Sikar
Alwar
Bharatpur
Bhilwara
Jaisalmer
Mount Abu
Bhavnagar
Jamnagar
Junagadh
Anand
Bharuch
Vapi
Mehsana
Morbi
Gandhidham
Bhuj
Daman
Diu
Silvassa
`,
    PK: `
Karachi
Lahore
Islamabad
Rawalpindi
Faisalabad
Peshawar
Multan
Quetta
`,
    BD: `
Dhaka|dacca
Chittagong|chattogram
Sylhet
Khulna
`,
    LK: `
Colombo
Kandy
`,
    NP: `
Kathmandu
Pokhara
`,
    US: `
New York|nyc|new york city|brooklyn|manhattan|queens|bronx
Los Angeles|la|hollywood
San Francisco|sf|bay area|silicon valley|oakland|san jose|palo alto
Chicago
Houston
Dallas|dfw
Austin
Seattle
Boston
Washington DC|dc|washington d c
Atlanta
Miami
Philadelphia|philly
Phoenix
Denver
Las Vegas
Portland
`,
    GB: `
London
Manchester
Birmingham
Edinburgh
Glasgow
Leeds
Liverpool
Bristol
`,
    CA: `
Toronto
Vancouver
Montreal|montréal
Calgary
Ottawa
`,
    AU: `
Sydney
Melbourne
Brisbane
Perth
Adelaide
`,
    AE: `
Dubai
Abu Dhabi
Sharjah
`,
    SA: `
Riyadh
Jeddah
`,
    NG: `
Lagos
Abuja
Port Harcourt
Ibadan
`,
    KE: `
Nairobi
Mombasa
`,
    DE: `
Berlin
Munich|münchen|munchen
Hamburg
Frankfurt
Cologne|köln|koln
`,
    FR: `
Paris
Lyon
Marseille
`,
    BR: `
Sao Paulo|são paulo
Rio de Janeiro|rio
Brasilia|brasília
`,
    JP: `
Tokyo|東京
Osaka|大阪
Kyoto
`,
    SG: `
Singapore
`,
    PH: `
Manila|metro manila
Quezon City
Cebu
`,
    ID: `
Jakarta
Bali
Surabaya
`,
  };

  // Indian states/UTs: strong country evidence on their own, but they are not
  // cities, so they only feed country inference (and text rules).
  const IN_STATES = `andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|orissa|punjab india|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|jammu and kashmir|ladakh|lakshadweep|andaman`;

  // Uppercase tokens that are safe to read as a country code in a bio. "IN",
  // "US" and "CA" are left out because they collide with ordinary words.
  const SAFE_UPPER_CODES = { UK: "GB", USA: "US", UAE: "AE", KSA: "SA", NZ: "NZ", PK: "PK", BD: "BD", NG: "NG", SG: "SG" };

  // Dialing-code evidence (bios sometimes include a phone prefix).
  const DIAL_CODES = { "+91": "IN", "+92": "PK", "+880": "BD", "+94": "LK", "+977": "NP", "+234": "NG", "+971": "AE" };

  function normalize(text) {
    return String(text || "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      // Keep letters (any script) and digits; everything else becomes a space.
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  const countries = new Map(); // code -> { code, name, aliases[] }
  const countryByAlias = new Map(); // normalized alias -> code
  const cities = new Map(); // normalized canonical -> { name, country, aliases[] }
  const cityByAlias = new Map(); // normalized alias -> canonical key

  for (const line of COUNTRY_TABLE.trim().split("\n")) {
    const [code, name, ...aliases] = line.split("|").map(s => s.trim());
    const all = [name, ...aliases].map(normalize).filter(Boolean);
    countries.set(code, { code, name, aliases: all });
    for (const a of all) if (!countryByAlias.has(a)) countryByAlias.set(a, code);
  }
  for (const s of IN_STATES.split("|")) {
    const a = normalize(s);
    if (!countryByAlias.has(a)) countryByAlias.set(a, "IN");
  }
  for (const [code, block] of Object.entries(CITY_TABLE)) {
    for (const line of block.trim().split("\n")) {
      const [name, ...aliases] = line.split("|").map(s => s.trim());
      const key = normalize(name);
      const all = [key, ...aliases.map(normalize)].filter(Boolean);
      cities.set(key, { name, country: code, aliases: all });
      for (const a of all) if (!cityByAlias.has(a)) cityByAlias.set(a, key);
    }
  }

  // Aliases that are too short or too common to trust inside a longer bio.
  // They still count when they are the entire location string ("LA").
  const WHOLE_STRING_ONLY = new Set([
    // Indian towns that are also common words or names ("Anand", "erode", "Puri").
    "anand", "pali", "puri", "gaya", "sagar", "erode", "moga", "rewa", "diu", "leh", "durg", "daman", "kota", "anantapur", "satna", "akola", "sikar", "bhuj",
    "la", "sf", "dc", "ncr", "rio", "uk", "us", "usa", "rsa", "drc", "prc", "ksa", "uae", "korea", "america", "georgia", "punjab", "goa", "salem", "island", "bali"]);

  function flagToCode(flag) {
    const cps = [...flag].map(c => c.codePointAt(0) - 0x1f1e6);
    if (cps.length !== 2 || cps.some(n => n < 0 || n > 25)) return null;
    return String.fromCharCode(65 + cps[0], 65 + cps[1]);
  }

  function codeToFlag(code) {
    if (!/^[A-Z]{2}$/.test(code || "")) return "";
    return String.fromCodePoint(...[...code].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
  }

  // Find every alias of `table` inside the normalized text, in text order.
  function scan(norm, table) {
    const hits = [];
    if (!norm) return hits;
    const padded = ` ${norm} `;
    for (const [alias, value] of table) {
      if (WHOLE_STRING_ONLY.has(alias) && norm !== alias) continue;
      let from = 0;
      for (;;) {
        const i = padded.indexOf(` ${alias} `, from);
        if (i < 0) break;
        hits.push({ alias, value, index: i });
        from = i + 1;
      }
    }
    hits.sort((a, b) => a.index - b.index || b.alias.length - a.alias.length);
    return hits;
  }

  /**
   * Parse a free-text profile location.
   * Returns { country, countries[], cities[] } where `country` is the first
   * country mentioned (directly, via a city, a flag or a phone prefix).
   */
  function parseLocation(text) {
    const raw = String(text || "");
    const found = []; // { code, index, city? }

    // Flag emoji (regional indicator pairs).
    const flagRe = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
    for (const m of raw.matchAll(flagRe)) {
      const code = flagToCode(m[0]);
      if (code && countries.has(code)) found.push({ code, index: -1 });
    }
    for (const [prefix, code] of Object.entries(DIAL_CODES)) {
      if (raw.includes(prefix)) found.push({ code, index: -1 });
    }
    for (const m of raw.matchAll(/\b([A-Z]{2,3})\b/g)) {
      const code = SAFE_UPPER_CODES[m[1]];
      if (code) found.push({ code, index: m.index });
    }

    const norm = normalize(raw);
    const cityHits = scan(norm, cityByAlias);
    const cityKeys = [];
    for (const h of cityHits) {
      if (!cityKeys.includes(h.value)) cityKeys.push(h.value);
      found.push({ code: cities.get(h.value).country, index: h.index, city: h.value });
    }
    for (const h of scan(norm, countryByAlias)) {
      // "Singapore" is both; the city entry already counted it.
      found.push({ code: h.value, index: h.index });
    }

    found.sort((a, b) => a.index - b.index);
    const codes = [];
    for (const f of found) if (!codes.includes(f.code)) codes.push(f.code);
    return {
      country: codes[0] || null,
      countries: codes,
      cities: cityKeys.map(k => cities.get(k).name),
    };
  }

  /**
   * Map X's "Account based in" label to an ISO code. Region labels such as
   * "South Asia" return { code: null, region: label }.
   */
  function parseBasedIn(label) {
    const text = String(label || "").trim();
    if (!text) return { code: null, region: null };
    const code = countryByAlias.get(normalize(text)) || null;
    return { code, region: code ? null : text };
  }

  function countryName(code) {
    const c = countries.get(code);
    return c ? c.name : code;
  }

  function lookupCountry(input) {
    const s = String(input || "").trim();
    if (/^[A-Za-z]{2}$/.test(s) && countries.has(s.toUpperCase())) return s.toUpperCase();
    return countryByAlias.get(normalize(s)) || null;
  }

  /** Aliases a city rule should match on ("Bangalore" also matches "BLR"). */
  function cityAliases(input) {
    const key = cityByAlias.get(normalize(input));
    return key ? cities.get(key).aliases : [normalize(input)].filter(Boolean);
  }

  /** True when the normalized `haystack` contains any alias as whole words. */
  function containsPhrase(text, phrases) {
    const padded = ` ${normalize(text)} `;
    return phrases.some(p => p && padded.includes(` ${p} `));
  }

  function listCountries() {
    return [...countries.values()].map(({ code, name }) => ({ code, name, flag: codeToFlag(code) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** ISO code of the country a known city is in, or null. */
  function cityCountry(input) {
    const key = cityByAlias.get(normalize(input));
    return key ? cities.get(key).country : null;
  }

  /** How many gazetteer cities a country has (for "covers N cities"). */
  function cityCount(code) {
    let n = 0;
    for (const c of cities.values()) if (c.country === code) n++;
    return n;
  }

  function listCities() {
    return [...cities.values()].map(({ name, country }) => ({ name, country, countryName: countryName(country) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    normalize,
    parseLocation,
    parseBasedIn,
    countryName,
    lookupCountry,
    cityAliases,
    containsPhrase,
    codeToFlag,
    listCountries,
    listCities,
    cityCountry,
    cityCount,
  };
});
