import { findPlaces } from './places.js';

// Airports people fly through, by time zone: `CODE Name`. It only fills in a form; any other place can be typed.
const PORTS = {
  'Europe/London': 'LHR London Heathrow|LGW London Gatwick|STN London Stansted|LTN London Luton|LCY London City|MAN Manchester|EDI Edinburgh|GLA Glasgow|BHX Birmingham|BRS Bristol|NCL Newcastle|LPL Liverpool|BFS Belfast',
  'Europe/Dublin': 'DUB Dublin|ORK Cork|SNN Shannon',
  'Europe/Lisbon': 'LIS Lisbon|OPO Porto|FAO Faro',
  'Atlantic/Madeira': 'FNC Funchal',
  'Atlantic/Azores': 'PDL Ponta Delgada',
  'Atlantic/Canary': 'LPA Gran Canaria|TFS Tenerife South|TFN Tenerife North|ACE Lanzarote|FUE Fuerteventura',
  'Atlantic/Reykjavik': 'KEF Reykjavik Keflavik',
  'Europe/Madrid': 'MAD Madrid|BCN Barcelona|AGP Malaga|PMI Palma|VLC Valencia|SVQ Seville|BIO Bilbao|IBZ Ibiza|ALC Alicante',
  'Europe/Paris': 'CDG Paris Charles de Gaulle|ORY Paris Orly|NCE Nice|LYS Lyon|MRS Marseille|TLS Toulouse|BOD Bordeaux|NTE Nantes',
  'Europe/Brussels': 'BRU Brussels|CRL Charleroi',
  'Europe/Amsterdam': 'AMS Amsterdam|EIN Eindhoven|RTM Rotterdam',
  'Europe/Berlin': 'BER Berlin|FRA Frankfurt|MUC Munich|DUS Düsseldorf|HAM Hamburg|CGN Cologne|STR Stuttgart',
  'Europe/Zurich': 'ZRH Zurich|GVA Geneva|BSL Basel',
  'Europe/Vienna': 'VIE Vienna|SZG Salzburg|INN Innsbruck',
  'Europe/Rome': 'FCO Rome Fiumicino|CIA Rome Ciampino|MXP Milan Malpensa|LIN Milan Linate|BGY Milan Bergamo|VCE Venice|NAP Naples|BLQ Bologna|PSA Pisa|FLR Florence|CTA Catania|PMO Palermo|OLB Olbia',
  'Europe/Malta': 'MLA Malta',
  'Europe/Copenhagen': 'CPH Copenhagen|BLL Billund',
  'Europe/Oslo': 'OSL Oslo|BGO Bergen|TRD Trondheim|TOS Tromsø',
  'Europe/Stockholm': 'ARN Stockholm Arlanda|GOT Gothenburg',
  'Europe/Helsinki': 'HEL Helsinki|RVN Rovaniemi',
  'Europe/Tallinn': 'TLL Tallinn',
  'Europe/Riga': 'RIX Riga',
  'Europe/Vilnius': 'VNO Vilnius',
  'Europe/Warsaw': 'WAW Warsaw|KRK Kraków|GDN Gdańsk',
  'Europe/Prague': 'PRG Prague',
  'Europe/Budapest': 'BUD Budapest',
  'Europe/Bucharest': 'OTP Bucharest',
  'Europe/Sofia': 'SOF Sofia',
  'Europe/Belgrade': 'BEG Belgrade',
  'Europe/Zagreb': 'ZAG Zagreb|SPU Split|DBV Dubrovnik',
  'Europe/Ljubljana': 'LJU Ljubljana',
  'Europe/Athens': 'ATH Athens|SKG Thessaloniki|HER Heraklion|RHO Rhodes|CFU Corfu|JTR Santorini',
  'Asia/Nicosia': 'LCA Larnaca|PFO Paphos',
  'Europe/Istanbul': 'IST Istanbul|SAW Istanbul Sabiha|AYT Antalya|ESB Ankara',
  'Asia/Jerusalem': 'TLV Tel Aviv',
  'Asia/Amman': 'AMM Amman',
  'Asia/Beirut': 'BEY Beirut',
  'Africa/Cairo': 'CAI Cairo|HRG Hurghada|SSH Sharm el-Sheikh',
  'Africa/Casablanca': 'CMN Casablanca|RAK Marrakesh|AGA Agadir',
  'Africa/Tunis': 'TUN Tunis',
  'Africa/Johannesburg': 'JNB Johannesburg|CPT Cape Town|DUR Durban',
  'Africa/Nairobi': 'NBO Nairobi',
  'Africa/Dar_es_Salaam': 'ZNZ Zanzibar|JRO Kilimanjaro',
  'Africa/Lagos': 'LOS Lagos|ABV Abuja',
  'Africa/Accra': 'ACC Accra',
  'Africa/Addis_Ababa': 'ADD Addis Ababa',
  'Indian/Mauritius': 'MRU Mauritius',
  'Asia/Dubai': 'DXB Dubai|AUH Abu Dhabi|MCT Muscat',
  'Asia/Qatar': 'DOH Doha',
  'Asia/Riyadh': 'RUH Riyadh|JED Jeddah',
  'Asia/Kolkata': 'DEL Delhi|BOM Mumbai|BLR Bengaluru|MAA Chennai|HYD Hyderabad|CCU Kolkata|GOI Goa|COK Kochi',
  'Asia/Colombo': 'CMB Colombo',
  'Asia/Kathmandu': 'KTM Kathmandu',
  'Indian/Maldives': 'MLE Malé',
  'Asia/Dhaka': 'DAC Dhaka',
  'Asia/Karachi': 'KHI Karachi|LHE Lahore|ISB Islamabad',
  'Asia/Bangkok': 'BKK Bangkok Suvarnabhumi|DMK Bangkok Don Mueang|HKT Phuket|CNX Chiang Mai',
  'Asia/Ho_Chi_Minh': 'SGN Ho Chi Minh City|HAN Hanoi|DAD Da Nang',
  'Asia/Phnom_Penh': 'PNH Phnom Penh',
  'Asia/Singapore': 'SIN Singapore',
  'Asia/Kuala_Lumpur': 'KUL Kuala Lumpur|PEN Penang',
  'Asia/Jakarta': 'CGK Jakarta|SUB Surabaya',
  'Asia/Makassar': 'DPS Bali Denpasar',
  'Asia/Manila': 'MNL Manila|CEB Cebu',
  'Asia/Hong_Kong': 'HKG Hong Kong',
  'Asia/Taipei': 'TPE Taipei',
  'Asia/Shanghai': 'PVG Shanghai Pudong|PEK Beijing Capital|PKX Beijing Daxing|CAN Guangzhou|SZX Shenzhen|CTU Chengdu',
  'Asia/Seoul': 'ICN Seoul Incheon|GMP Seoul Gimpo|PUS Busan|CJU Jeju',
  'Asia/Tokyo': 'HND Tokyo Haneda|NRT Tokyo Narita|KIX Osaka Kansai|ITM Osaka Itami|CTS Sapporo|FUK Fukuoka|OKA Okinawa|NGO Nagoya',
  'Asia/Tbilisi': 'TBS Tbilisi',
  'Asia/Almaty': 'ALA Almaty',
  'Australia/Sydney': 'SYD Sydney|CBR Canberra',
  'Australia/Melbourne': 'MEL Melbourne|AVV Avalon',
  'Australia/Brisbane': 'BNE Brisbane|OOL Gold Coast|CNS Cairns',
  'Australia/Adelaide': 'ADL Adelaide',
  'Australia/Perth': 'PER Perth',
  'Australia/Darwin': 'DRW Darwin',
  'Australia/Hobart': 'HBA Hobart',
  'Pacific/Auckland': 'AKL Auckland|CHC Christchurch|WLG Wellington|ZQN Queenstown',
  'Pacific/Fiji': 'NAN Nadi',
  'Pacific/Tahiti': 'PPT Papeete',
  'Pacific/Apia': 'APW Apia',
  'Pacific/Honolulu': 'HNL Honolulu|OGG Maui Kahului|KOA Kona|LIH Kauai',
  'America/Anchorage': 'ANC Anchorage',
  'America/Los_Angeles': 'LAX Los Angeles|SFO San Francisco|SJC San Jose, California|OAK Oakland|SAN San Diego|SEA Seattle|PDX Portland|LAS Las Vegas|SMF Sacramento',
  'America/Phoenix': 'PHX Phoenix',
  'America/Denver': 'DEN Denver|SLC Salt Lake City|ABQ Albuquerque|BZN Bozeman',
  'America/Chicago': "ORD Chicago O'Hare|MDW Chicago Midway|DFW Dallas Fort Worth|DAL Dallas Love Field|IAH Houston|AUS Austin|MSP Minneapolis|MSY New Orleans|BNA Nashville|STL St. Louis|MCI Kansas City",
  'America/New_York': 'JFK New York JFK|EWR Newark|LGA New York LaGuardia|BOS Boston|IAD Washington Dulles|DCA Washington Reagan|PHL Philadelphia|ATL Atlanta|MIA Miami|FLL Fort Lauderdale|MCO Orlando|TPA Tampa|CLT Charlotte|RDU Raleigh-Durham|PIT Pittsburgh|CLE Cleveland',
  'America/Detroit': 'DTW Detroit',
  'America/Toronto': 'YYZ Toronto Pearson|YTZ Toronto Billy Bishop|YUL Montréal|YOW Ottawa|YQB Québec',
  'America/Vancouver': 'YVR Vancouver|YYJ Victoria',
  'America/Edmonton': 'YYC Calgary|YEG Edmonton',
  'America/Halifax': 'YHZ Halifax',
  'America/Mexico_City': 'MEX Mexico City|GDL Guadalajara',
  'America/Cancun': 'CUN Cancún',
  'America/Havana': 'HAV Havana',
  'America/Santo_Domingo': 'PUJ Punta Cana|SDQ Santo Domingo',
  'America/Puerto_Rico': 'SJU San Juan',
  'America/Jamaica': 'MBJ Montego Bay|KIN Kingston',
  'America/Panama': 'PTY Panama City',
  'America/Costa_Rica': 'SJO San José, Costa Rica|LIR Liberia, Costa Rica',
  'America/Bogota': 'BOG Bogotá|MDE Medellín|CTG Cartagena',
  'America/Guayaquil': 'UIO Quito|GYE Guayaquil',
  'America/Lima': 'LIM Lima|CUZ Cusco',
  'America/La_Paz': 'LPB La Paz',
  'America/Santiago': 'SCL Santiago',
  'America/Argentina/Buenos_Aires': 'EZE Buenos Aires Ezeiza|AEP Buenos Aires Aeroparque',
  'America/Montevideo': 'MVD Montevideo',
  'America/Sao_Paulo': 'GRU São Paulo Guarulhos|CGH São Paulo Congonhas|GIG Rio de Janeiro Galeão|SDU Rio de Janeiro Santos Dumont',
};

export const ports = Object.entries(PORTS).flatMap(([zone, list]) => list.split('|').map((port) => ({ code: port.slice(0, 3), name: port.slice(4), zone })));
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const portOf = (code) => ports.find((p) => p.code === code?.toUpperCase());
/** Airports for what is typed: its code first, then names a word of which begins so. */
export function findPorts(text, most = 5) {
  const typed = plain(text.trim());
  if (typed.length < 2) return [];
  const exact = ports.filter((p) => p.code.toLowerCase() === typed);
  const named = ports.filter((p) => !exact.includes(p) && (` ${plain(p.name)}`.includes(` ${typed}`) || p.code.toLowerCase().startsWith(typed)));
  return [...exact, ...named].slice(0, most);
}

/** Time zones for what is typed: a city that names one, another city or a country, or an airport's city. */
export function findZones(text, zones, most = 7) {
  const typed = plain(text.trim());
  if (typed.length < 2) return [];
  const city = (zone) => plain(zone.split('/').pop().replaceAll('_', ' '));
  const found = [
    ...zones.filter((z) => city(z).startsWith(typed)).map((zone) => ({ zone, name: '' })),
    ...findPlaces(text),
    ...findPorts(text, 20).map(({ zone, name }) => ({ zone, name })),
    ...zones.filter((z) => plain(z).includes(typed.replaceAll(' ', '_'))).map((zone) => ({ zone, name: '' })),
  ];
  // The place named in full comes first: Porto before Porto Velho.
  const whole = ({ zone, name }) => Number(plain(name || city(zone)) === typed);
  found.sort((a, b) => whole(b) - whole(a));
  return found.filter((f, i) => found.findIndex((g) => g.zone === f.zone) === i).slice(0, most);
}
