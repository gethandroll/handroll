// Where a city or a country is in time: `zone: cities`, and each country's zones by its two letters. The phone names the
// countries itself. It only fills in a form, where the zone found is shown and can be changed.
const CITIES = {
  'Asia/Tokyo': 'Kyoto|Osaka|Nara|Hiroshima|Kobe|Yokohama|Nikko|Hakone|Kanazawa|Takayama|Nagasaki|Fukuoka|Sapporo|Kamakura|Nagoya|Naha',
  'Asia/Seoul': 'Busan|Incheon|Gyeongju|Jeju',
  'Asia/Shanghai': 'Beijing|Xi’an|Xian|Chengdu|Guangzhou|Shenzhen|Hangzhou|Suzhou|Guilin|Lijiang',
  'Asia/Bangkok': 'Chiang Mai|Phuket|Krabi|Koh Samui|Ayutthaya|Pattaya',
  'Asia/Ho_Chi_Minh': 'Hanoi|Hoi An|Da Nang|Hue|Saigon|Nha Trang|Ha Long',
  'Asia/Phnom_Penh': 'Siem Reap',
  'Asia/Vientiane': 'Luang Prabang',
  'Asia/Kuala_Lumpur': 'Penang|George Town|Langkawi|Malacca',
  'Asia/Jakarta': 'Yogyakarta|Bandung|Surabaya',
  'Asia/Makassar': 'Bali|Ubud|Denpasar|Canggu|Seminyak|Lombok',
  'Asia/Manila': 'Cebu|Boracay|El Nido',
  'Asia/Kolkata': 'Delhi|New Delhi|Mumbai|Jaipur|Agra|Goa|Udaipur|Varanasi|Bengaluru|Bangalore|Chennai|Hyderabad|Kochi|Rishikesh',
  'Asia/Kathmandu': 'Pokhara',
  'Asia/Colombo': 'Kandy|Galle|Ella',
  'Asia/Dubai': 'Abu Dhabi|Sharjah',
  'Asia/Jerusalem': 'Tel Aviv|Haifa|Eilat',
  'Asia/Amman': 'Petra|Aqaba|Wadi Musa',
  'Europe/Istanbul': 'Ankara|Antalya|Bodrum|Cappadocia|Göreme|Izmir|Fethiye',
  'Africa/Cairo': 'Luxor|Aswan|Giza|Alexandria|Hurghada',
  'Africa/Casablanca': 'Marrakesh|Marrakech|Fez|Rabat|Tangier|Essaouira|Agadir|Chefchaouen',
  'Africa/Johannesburg': 'Cape Town|Durban|Pretoria|Stellenbosch|Knysna',
  'Africa/Nairobi': 'Mombasa',
  'Africa/Dar_es_Salaam': 'Zanzibar|Arusha|Stone Town',
  'Africa/Windhoek': 'Swakopmund',
  'Europe/London': 'Edinburgh|Glasgow|Manchester|Liverpool|Birmingham|Bristol|Bath|York|Oxford|Cambridge|Brighton|Cardiff|Belfast|Inverness|Oban|Aberdeen|Leeds|Newcastle|Brighton',
  'Europe/Dublin': 'Galway|Cork|Killarney|Limerick',
  'Europe/Paris': 'Lyon|Marseille|Nice|Bordeaux|Toulouse|Strasbourg|Lille|Nantes|Avignon|Cannes|Annecy|Chamonix|Biarritz|Montpellier|Versailles|Reims',
  'Europe/Madrid': 'Barcelona|Seville|Sevilla|Valencia|Granada|Málaga|Bilbao|San Sebastián|Donostia|Córdoba|Toledo|Palma|Ibiza|Salamanca|Zaragoza',
  'Atlantic/Canary': 'Tenerife|Gran Canaria|Lanzarote|Fuerteventura|Las Palmas',
  'Europe/Lisbon': 'Lisboa|Porto|Sintra|Faro|Lagos, Portugal|Coimbra|Évora|Cascais|Albufeira',
  'Atlantic/Madeira': 'Funchal',
  'Atlantic/Azores': 'Ponta Delgada',
  'Europe/Rome': 'Roma|Milan|Milano|Venice|Venezia|Florence|Firenze|Naples|Napoli|Bologna|Turin|Torino|Verona|Pisa|Siena|Palermo|Catania|Taormina|Sorrento|Positano|Amalfi|Bari|Genoa|Genova|Como|Cagliari',
  'Europe/Berlin': 'Munich|München|Hamburg|Cologne|Köln|Frankfurt|Dresden|Leipzig|Düsseldorf|Stuttgart|Nuremberg|Nürnberg|Heidelberg|Freiburg',
  'Europe/Zurich': 'Zürich|Geneva|Genève|Basel|Bern|Lucerne|Luzern|Interlaken|Zermatt|Lausanne|Lugano',
  'Europe/Vienna': 'Wien|Salzburg|Innsbruck|Graz|Hallstatt',
  'Europe/Brussels': 'Bruxelles|Bruges|Brugge|Ghent|Gent|Antwerp|Antwerpen',
  'Europe/Amsterdam': 'Rotterdam|The Hague|Den Haag|Utrecht|Delft|Haarlem',
  'Europe/Copenhagen': 'København|Aarhus|Odense',
  'Europe/Oslo': 'Bergen|Tromsø|Stavanger|Trondheim|Ålesund',
  'Europe/Stockholm': 'Gothenburg|Göteborg|Malmö|Uppsala|Kiruna',
  'Europe/Helsinki': 'Rovaniemi|Tampere|Turku',
  'Atlantic/Reykjavik': 'Reykjavík|Akureyri|Vik',
  'Europe/Warsaw': 'Warszawa|Kraków|Cracow|Gdańsk|Wrocław|Poznań|Zakopane',
  'Europe/Prague': 'Praha|Brno|Český Krumlov',
  'Europe/Athens': 'Thessaloniki|Santorini|Mykonos|Heraklion|Chania|Rhodes|Corfu|Naxos|Paros|Delphi',
  'Europe/Zagreb': 'Split|Dubrovnik|Zadar|Hvar|Rovinj|Pula',
  'Europe/Podgorica': 'Kotor|Budva',
  'Europe/Bucharest': 'Brașov|Sibiu|Cluj-Napoca',
  'Europe/Ljubljana': 'Bled',
  'Europe/Moscow': 'Saint Petersburg|St Petersburg',
  'America/New_York': 'Boston|Washington|Washington DC|Philadelphia|Miami|Orlando|Atlanta|Brooklyn|Savannah|Charleston|Key West|Pittsburgh|Buffalo|Niagara Falls',
  'America/Chicago': 'New Orleans|Nashville|Austin|Dallas|Houston|San Antonio|Memphis|Minneapolis|Milwaukee|St Louis',
  'America/Denver': 'Salt Lake City|Santa Fe|Aspen|Moab|Yellowstone|Boulder',
  'America/Phoenix': 'Sedona|Tucson|Grand Canyon|Flagstaff',
  'America/Los_Angeles': 'San Francisco|San Diego|Las Vegas|Seattle|Portland|Santa Barbara|Yosemite|Palm Springs|Monterey|Sacramento|Oakland',
  'Pacific/Honolulu': 'Hawaii|Maui|Kauai|Waikiki|Hilo|Kona|Lahaina',
  'America/Toronto': 'Montreal|Montréal|Ottawa|Quebec|Québec',
  'America/Vancouver': 'Victoria|Whistler|Tofino|Kelowna',
  'America/Edmonton': 'Calgary|Banff|Jasper',
  'America/Mexico_City': 'Oaxaca|Guadalajara|Puebla|San Miguel de Allende|Puerto Escondido',
  'America/Cancun': 'Tulum|Playa del Carmen|Cozumel',
  'America/Lima': 'Cusco|Cuzco|Machu Picchu|Arequipa',
  'America/Bogota': 'Medellín|Cartagena',
  'America/Sao_Paulo': 'Rio de Janeiro|São Paulo|Florianópolis|Salvador|Brasília',
  'America/Argentina/Buenos_Aires': 'Mendoza|Bariloche|El Calafate|Ushuaia',
  'America/Santiago': 'Valparaíso|San Pedro de Atacama|Puerto Natales',
  'America/Guayaquil': 'Quito|Cuenca',
  'America/La_Paz': 'Uyuni|Sucre',
  'America/Costa_Rica': 'San José|Monteverde|La Fortuna',
  'America/Havana': 'Trinidad, Cuba|Varadero',
  'Australia/Sydney': 'Canberra|Byron Bay|Newcastle, Australia',
  'Australia/Melbourne': 'Geelong',
  'Australia/Brisbane': 'Cairns|Gold Coast|Noosa|Port Douglas',
  'Australia/Darwin': 'Uluru|Alice Springs',
  'Pacific/Auckland': 'Wellington|Christchurch|Queenstown|Rotorua|Wanaka|Dunedin',
  'Pacific/Tahiti': 'Bora Bora|Moorea',
  'Pacific/Fiji': 'Nadi|Denarau',
};
const COUNTRIES = [
  'AD Europe/Andorra|AE Asia/Dubai|AF Asia/Kabul|AG America/Antigua|AI America/Anguilla|AL Europe/Tirane|AM Asia/Yerevan|AO Africa/Luanda',
  'AR America/Argentina/Buenos_Aires|AS Pacific/Pago_Pago|AT Europe/Vienna',
  'AU Australia/Sydney,Australia/Melbourne,Australia/Brisbane,Australia/Adelaide,Australia/Darwin,Australia/Perth|AW America/Aruba|AZ Asia/Baku',
  'BA Europe/Sarajevo|BB America/Barbados|BD Asia/Dhaka|BE Europe/Brussels|BF Africa/Ouagadougou|BG Europe/Sofia|BH Asia/Bahrain|BI Africa/Bujumbura',
  'BJ Africa/Porto-Novo|BM Atlantic/Bermuda|BN Asia/Brunei|BO America/La_Paz|BQ America/Kralendijk',
  'BR America/Sao_Paulo,America/Manaus,America/Fortaleza,America/Noronha|BS America/Nassau|BT Asia/Thimphu|BW Africa/Gaborone|BY Europe/Minsk',
  'BZ America/Belize|CA America/Toronto,America/Vancouver,America/Edmonton,America/Winnipeg,America/Halifax,America/St_Johns',
  'CD Africa/Kinshasa,Africa/Lubumbashi|CF Africa/Bangui|CG Africa/Brazzaville|CH Europe/Zurich|CI Africa/Abidjan|CK Pacific/Rarotonga',
  'CL America/Santiago,Pacific/Easter|CM Africa/Douala|CN Asia/Shanghai|CO America/Bogota|CR America/Costa_Rica|CU America/Havana|CV Atlantic/Cape_Verde',
  'CW America/Curacao|CY Asia/Nicosia|CZ Europe/Prague|DE Europe/Berlin|DJ Africa/Djibouti|DK Europe/Copenhagen|DM America/Dominica',
  'DO America/Santo_Domingo|DZ Africa/Algiers|EC America/Guayaquil,Pacific/Galapagos|EE Europe/Tallinn|EG Africa/Cairo|ER Africa/Asmara',
  'ES Europe/Madrid,Atlantic/Canary|ET Africa/Addis_Ababa|FI Europe/Helsinki|FJ Pacific/Fiji|FK Atlantic/Stanley|FM Pacific/Pohnpei,Pacific/Chuuk',
  'FO Atlantic/Faroe|FR Europe/Paris|GA Africa/Libreville|GB Europe/London|GD America/Grenada|GE Asia/Tbilisi|GF America/Cayenne|GG Europe/Guernsey',
  'GH Africa/Accra|GI Europe/Gibraltar|GL America/Nuuk|GM Africa/Banjul|GN Africa/Conakry|GP America/Guadeloupe|GQ Africa/Malabo|GR Europe/Athens',
  'GT America/Guatemala|GU Pacific/Guam|GW Africa/Bissau|GY America/Guyana|HK Asia/Hong_Kong|HN America/Tegucigalpa|HR Europe/Zagreb',
  'HT America/Port-au-Prince|HU Europe/Budapest|ID Asia/Jakarta,Asia/Makassar,Asia/Jayapura|IE Europe/Dublin|IL Asia/Jerusalem|IM Europe/Isle_of_Man',
  'IN Asia/Kolkata|IQ Asia/Baghdad|IR Asia/Tehran|IS Atlantic/Reykjavik|IT Europe/Rome|JE Europe/Jersey|JM America/Jamaica|JO Asia/Amman|JP Asia/Tokyo',
  'KE Africa/Nairobi|KG Asia/Bishkek|KH Asia/Phnom_Penh|KI Pacific/Tarawa,Pacific/Kiritimati|KM Indian/Comoro|KN America/St_Kitts|KP Asia/Pyongyang',
  'KR Asia/Seoul|KW Asia/Kuwait|KY America/Cayman|KZ Asia/Almaty|LA Asia/Vientiane|LB Asia/Beirut|LC America/St_Lucia|LI Europe/Vaduz|LK Asia/Colombo',
  'LR Africa/Monrovia|LS Africa/Maseru|LT Europe/Vilnius|LU Europe/Luxembourg|LV Europe/Riga|LY Africa/Tripoli|MA Africa/Casablanca|MC Europe/Monaco',
  'MD Europe/Chisinau|ME Europe/Podgorica|MG Indian/Antananarivo|MH Pacific/Majuro|MK Europe/Skopje|ML Africa/Bamako|MM Asia/Yangon|MN Asia/Ulaanbaatar',
  'MO Asia/Macau|MP Pacific/Saipan|MQ America/Martinique|MR Africa/Nouakchott|MS America/Montserrat|MT Europe/Malta|MU Indian/Mauritius|MV Indian/Maldives',
  'MW Africa/Blantyre|MX America/Mexico_City,America/Cancun,America/Tijuana,America/Hermosillo,America/Mazatlan|MY Asia/Kuala_Lumpur|MZ Africa/Maputo',
  'NA Africa/Windhoek|NC Pacific/Noumea|NE Africa/Niamey|NG Africa/Lagos|NI America/Managua|NL Europe/Amsterdam|NO Europe/Oslo|NP Asia/Kathmandu',
  'NR Pacific/Nauru|NU Pacific/Niue|NZ Pacific/Auckland|OM Asia/Muscat|PA America/Panama|PE America/Lima|PF Pacific/Tahiti|PG Pacific/Port_Moresby',
  'PH Asia/Manila|PK Asia/Karachi|PL Europe/Warsaw|PM America/Miquelon|PR America/Puerto_Rico|PS Asia/Gaza',
  'PT Europe/Lisbon,Atlantic/Madeira,Atlantic/Azores|PW Pacific/Palau|PY America/Asuncion|QA Asia/Qatar|RE Indian/Reunion|RO Europe/Bucharest',
  'RS Europe/Belgrade|RU Europe/Moscow,Europe/Kaliningrad,Asia/Yekaterinburg,Asia/Novosibirsk,Asia/Irkutsk,Asia/Vladivostok|RW Africa/Kigali',
  'SA Asia/Riyadh|SB Pacific/Guadalcanal|SC Indian/Mahe|SD Africa/Khartoum|SE Europe/Stockholm|SG Asia/Singapore|SH Atlantic/St_Helena|SI Europe/Ljubljana',
  'SK Europe/Bratislava|SL Africa/Freetown|SM Europe/San_Marino|SN Africa/Dakar|SO Africa/Mogadishu|SR America/Paramaribo|SS Africa/Juba',
  'ST Africa/Sao_Tome|SV America/El_Salvador|SX America/Lower_Princes|SY Asia/Damascus|SZ Africa/Mbabane|TC America/Grand_Turk|TD Africa/Ndjamena',
  'TG Africa/Lome|TH Asia/Bangkok|TJ Asia/Dushanbe|TK Pacific/Fakaofo|TL Asia/Dili|TM Asia/Ashgabat|TN Africa/Tunis|TO Pacific/Tongatapu',
  'TR Europe/Istanbul|TT America/Port_of_Spain|TV Pacific/Funafuti|TW Asia/Taipei|TZ Africa/Dar_es_Salaam|UA Europe/Kyiv|UG Africa/Kampala',
  'US America/New_York,America/Chicago,America/Denver,America/Phoenix,America/Los_Angeles,America/Anchorage,Pacific/Honolulu|UY America/Montevideo',
  'UZ Asia/Tashkent|VA Europe/Vatican|VC America/St_Vincent|VE America/Caracas|VG America/Tortola|VI America/St_Thomas|VN Asia/Ho_Chi_Minh',
  'VU Pacific/Efate|WF Pacific/Wallis|WS Pacific/Apia|YE Asia/Aden|YT Indian/Mayotte|ZA Africa/Johannesburg|ZM Africa/Lusaka|ZW Africa/Harare',
].join('|');

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ł/g, 'l').trim();
const cityOf = (zone) => zone.split('/').pop().replaceAll('_', ' ');

export const cities = Object.entries(CITIES).flatMap(([zone, list]) => list.split('|').map((name) => ({ name, zone })));
export const countries = COUNTRIES.split('|').map((entry) => {
  const [code, zones] = entry.split(' ');
  return { code, zones: zones.split(',') };
});
const named = countries.map((c) => c.zones).flat();

let names = null;
/** Every country as people call it, with its zones. */
function countryNames() {
  if (names) return names;
  let of = (code) => code;
  try {
    const list = new Intl.DisplayNames('en', { type: 'region' });
    of = (code) => list.of(code);
  } catch {}
  const more = { GB: ['UK', 'England', 'Scotland', 'Wales', 'Great Britain'], US: ['USA', 'America'], NL: ['Holland'], TR: ['Turkey'], CZ: ['Czech Republic'], AE: ['UAE'], KR: ['Korea'] };
  names = countries.flatMap(({ code, zones }) => [of(code), ...(more[code] ?? [])].map((name) => ({ name, zones })));
  return names;
}

/** Places whose name begins as typed: cities first, then countries with each of their zones. */
export function findPlaces(text) {
  const typed = plain(text);
  if (typed.length < 2) return [];
  const starts = ({ name }) => plain(name).startsWith(typed);
  return [
    ...cities.filter(starts),
    ...countryNames()
      .filter(starts)
      .flatMap(({ name, zones }) => zones.map((zone) => ({ zone, name: zones.length > 1 ? `${name}, ${cityOf(zone)}` : name }))),
  ];
}

let exact = null;
/** The zone of a place by its whole name, or null: a country only where it has one. */
function zoneNamed(name) {
  if (!exact) {
    exact = new Map();
    const add = (key, zone) => exact.has(plain(key)) || exact.set(plain(key), zone);
    for (const { name: city, zone } of cities) add(city, zone);
    for (const zone of named) add(cityOf(zone), zone);
    for (const { name: country, zones } of countryNames()) if (zones.length === 1) add(country, zones[0]);
  }
  return exact.get(plain(name)) ?? null;
}

/**
 * The zone of the place a line speaks of, or null when it names none known. An address is read from its end, a part at a time,
 * without its postcode. A `station` begins with its city. In a `title` only a place after "in" counts: "Nice dinner" is no city.
 */
export function zoneOfPlace(text, kind = 'address') {
  if (kind === 'title') return zoneNamed(/\bin (\p{Lu}.*)$/u.exec(text.trim())?.[1] ?? '');
  for (const part of text.split(/[,\n]/).reverse()) {
    const words = part.split(/\s+/).filter((w) => w && !/\d/.test(w));
    for (let n = 0; n < words.length; n++) {
      const zone = zoneNamed(words.slice(n).join(' ')) ?? (kind === 'station' ? zoneNamed(words.slice(0, words.length - n).join(' ')) : null);
      if (zone) return zone;
    }
  }
  return null;
}
