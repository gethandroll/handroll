// Capitals and seats of government: the place's code, the city, its longitude and latitude, and a sentence where the plain
// fact would mislead. Checked by program in December 2026 against Wikidata (its current P36 statements, CC0) and against
// Natural Earth's populated places, every difference read by hand: 233 cities. Where
// those two part by more than 2 km, OpenStreetMap was asked too. Each point lies within 2.5 km of what two of the three give, but for
// Tokyo, San Juan and Kigali, where one or two of them mark the middle of a wider district (3 to 6 km off), South Tarawa, a town
// 20 km long, and Jamestown and Longyearbyen, which only one of them has. Where they part:
// - Equatorial Guinea moved its capital by decree in January 2026, and Burundi in 2019: Natural Earth has the old ones.
// - Bolivia and South Africa share the work between cities, so each of theirs is asked.
// - Wikidata's points for Apia, Funafuti, Kigali, Mexico City, Palikir, Paramaribo and Bandar Seri Begawan lay 3 to 9 km out,
//   and Natural Earth's for Muscat 22 km: the point the other two agree on is used.
export const CAPITALS = `
AF|Kabul|69.166 34.533
AX|Mariehamn|19.944 60.099
AL|Tirana|19.818 41.328
DZ|Algiers|3.059 36.776
AS|Pago Pago|-170.701 -14.279
AD|Andorra la Vella|1.522 42.507
AO|Luanda|13.23 -8.815
AI|The Valley|-63.052 18.221
AG|St. John’s|-61.845 17.121
AR|Buenos Aires|-58.382 -34.6
AM|Yerevan|44.514 40.181
AW|Oranjestad|-70.036 12.519
AU|Canberra|149.127 -35.293
AT|Vienna|16.372 48.208
AZ|Baku|49.835 40.367
BS|Nassau|-77.339 25.078
BH|Manama|50.583 26.217
BD|Dhaka|90.394 23.729
BB|Bridgetown|-59.617 13.098
BY|Minsk|27.562 53.902
BE|Brussels|4.352 50.847
BZ|Belmopan|-88.767 17.25
BJ|Porto-Novo|2.617 6.483|The government works mostly in Cotonou.
BM|Hamilton|-64.783 32.295
BT|Thimphu|89.634 27.471
BO|La Paz|-68.133 -16.496|Its government sits in La Paz, its highest court in Sucre, the capital its constitution names.
BO|Sucre|-65.26 -19.047|Its government sits in La Paz, its highest court in Sucre, the capital its constitution names.
BA|Sarajevo|18.413 43.856
BW|Gaborone|25.909 -24.657
BR|Brasília|-47.883 -15.794
VG|Road Town|-64.617 18.433
BN|Bandar Seri Begawan|114.942 4.89
BG|Sofia|23.322 42.698
BF|Ouagadougou|-1.528 12.369
BI|Gitega|29.925 -3.428|Since 2019. Before it, Bujumbura.
CV|Praia|-23.509 14.918
KH|Phnom Penh|104.921 11.57
CM|Yaoundé|11.518 3.858
CA|Ottawa|-75.695 45.425
KY|George Town|-81.382 19.296
CF|Bangui|18.563 4.373
TD|N’Djamena|15.05 12.11
CL|Santiago|-70.65 -33.438|Congress meets in Valparaíso.
CN|Beijing|116.408 39.904
CX|Flying Fish Cove|105.678 -10.422
CC|West Island|96.828 -12.187
CO|Bogotá|-74.082 4.61
KM|Moroni|43.254 -11.704
CG|Brazzaville|15.271 -4.269
CK|Avarua|-159.771 -21.207
CR|San José|-84.08 9.933
CI|Yamoussoukro|-5.274 6.816|Much of the government still works in Abidjan, the capital until 1983.
HR|Zagreb|15.977 45.813
CU|Havana|-82.359 23.137
CW|Willemstad|-68.935 12.108
CY|Nicosia|33.365 35.172
CZ|Prague|14.421 50.087
DK|Copenhagen|12.569 55.676
DJ|Djibouti|43.148 11.595
DM|Roseau|-61.383 15.3
DO|Santo Domingo|-69.936 18.462
CD|Kinshasa|15.312 -4.322
EC|Quito|-78.513 -0.22
EG|Cairo|31.236 30.044
SV|San Salvador|-89.191 13.698
GQ|Ciudad de la Paz|10.822 1.592|By decree since January 2026, in place of Malabo. The government has been moving there since.
ER|Asmara|38.933 15.336
EE|Tallinn|24.745 59.437
SZ|Mbabane|31.133 -26.317|The king and parliament are in Lobamba, close by.
ET|Addis Ababa|38.752 9.036
FK|Stanley|-57.85 -51.694
FO|Tórshavn|-6.771 62.01
FJ|Suva|178.44 -18.127
FI|Helsinki|24.938 60.171
FR|Paris|2.352 48.857
GF|Cayenne|-52.335 4.939
PF|Papeete|-149.569 -17.54
GA|Libreville|9.452 0.392
GM|Banjul|-16.578 13.453
GE|Tbilisi|44.792 41.722
DE|Berlin|13.383 52.517
GH|Accra|-0.197 5.556
GR|Athens|23.728 37.984
GL|Nuuk|-51.733 64.175
GD|St. George’s|-61.753 12.053
GP|Basse-Terre|-61.733 15.997
GU|Hagåtña|144.75 13.483
GT|Guatemala City|-90.513 14.642
GG|St. Peter Port|-2.552 49.46
GN|Conakry|-13.712 9.509
GW|Bissau|-15.583 11.86
GY|Georgetown|-58.151 6.806
HT|Port-au-Prince|-72.34 18.547
HN|Tegucigalpa|-87.205 14.106
HU|Budapest|19.041 47.498
IS|Reykjavík|-21.935 64.147
IN|New Delhi|77.209 28.614
ID|Jakarta|106.827 -6.175|A new capital, Nusantara, is being built on Borneo.
IR|Tehran|51.39 35.689
IQ|Baghdad|44.366 33.315
IE|Dublin|-6.26 53.35
IM|Douglas|-4.478 54.15
IT|Rome|12.483 41.893
JM|Kingston|-76.793 17.971
JP|Tokyo|139.692 35.689
JE|St. Helier|-2.11 49.186
JO|Amman|35.93 31.951
KZ|Astana|71.433 51.133|Called Nur-Sultan from 2019 to 2022.
KE|Nairobi|36.817 -1.286
KI|South Tarawa|172.977 1.329|A string of islets along the south of Tarawa atoll.
KW|Kuwait City|47.98 29.375
KG|Bishkek|74.567 42.867
LA|Vientiane|102.615 17.967
LV|Riga|24.107 56.947
LB|Beirut|35.513 33.887
LS|Maseru|27.48 -29.31
LR|Monrovia|-10.805 6.311
LY|Tripoli|13.188 32.888
LI|Vaduz|9.522 47.141
LT|Vilnius|25.28 54.687
LU|Luxembourg|6.13 49.611
MG|Antananarivo|47.525 -18.91
MW|Lilongwe|33.768 -13.986
MY|Kuala Lumpur|101.695 3.148|The ministries are in Putrajaya, close by.
MV|Malé|73.508 4.175
ML|Bamako|-7.992 12.646
MT|Valletta|14.512 35.898
MH|Majuro|171.38 7.092
MQ|Fort-de-France|-61.067 14.6
MR|Nouakchott|-15.979 18.086
MU|Port Louis|57.499 -20.162
YT|Mamoudzou|45.232 -12.781
MX|Mexico City|-99.133 19.433
FM|Palikir|158.159 6.917
MD|Chișinău|28.835 47.023
MN|Ulaanbaatar|106.906 47.921
ME|Podgorica|19.263 42.441|Cetinje is the old royal capital.
MS|Brades|-62.211 16.793|Plymouth, the capital on paper, was buried by a volcano.
MA|Rabat|-6.841 34.021
MZ|Maputo|32.573 -25.969
MM|Naypyidaw|96.11 19.765|Since 2006. Before it, Yangon.
NA|Windhoek|17.084 -22.57
NP|Kathmandu|85.32 27.71
NL|Amsterdam|4.883 52.367|The government sits in The Hague.
NC|Nouméa|166.45 -22.267
NZ|Wellington|174.777 -41.289
NI|Managua|-86.274 12.155
NE|Niamey|2.118 13.515
NG|Abuja|7.491 9.056
NU|Alofi|-169.921 -19.056
NF|Kingston|167.967 -29.05
KP|Pyongyang|125.748 39.017
MK|Skopje|21.432 41.996
MP|Saipan|145.755 15.212
NO|Oslo|10.739 59.913
OM|Muscat|58.592 23.614
PK|Islamabad|73.065 33.694
PW|Ngerulmud|134.624 7.501|Since 2006. Before it, Koror.
PA|Panama City|-79.535 8.971
PG|Port Moresby|147.149 -9.479
PY|Asunción|-57.634 -25.28
PE|Lima|-77.037 -12.06
PH|Manila|120.977 14.596
PN|Adamstown|-130.1 -25.067
PL|Warsaw|21.011 52.23
PT|Lisbon|-9.139 38.708
PR|San Juan|-66.117 18.465
QA|Doha|51.529 25.286
RE|Saint-Denis|55.448 -20.879
RO|Bucharest|26.102 44.433
RU|Moscow|37.617 55.751
RW|Kigali|30.062 -1.944
BL|Gustavia|-62.849 17.899
SH|Jamestown|-5.718 -15.925
KN|Basseterre|-62.734 17.298
LC|Castries|-60.989 14.011
MF|Marigot|-63.085 18.067
PM|Saint-Pierre|-56.178 46.778
VC|Kingstown|-61.227 13.155
WS|Apia|-171.765 -13.834
SM|San Marino|12.448 43.932
ST|São Tomé|6.728 0.338
SA|Riyadh|46.715 24.638
SN|Dakar|-17.44 14.68
RS|Belgrade|20.457 44.818
SC|Victoria|55.454 -4.624
SL|Freetown|-13.236 8.487
SX|Philipsburg|-63.043 18.024
SK|Bratislava|17.109 48.152
SI|Ljubljana|14.506 46.051
SB|Honiara|159.95 -9.433
SO|Mogadishu|45.342 2.039
ZA|Pretoria|28.188 -25.746|South Africa shares the work: government in Pretoria, parliament in Cape Town, the appeal court in Bloemfontein.
ZA|Cape Town|18.424 -33.925|South Africa shares the work: government in Pretoria, parliament in Cape Town, the appeal court in Bloemfontein.
ZA|Bloemfontein|26.217 -29.1|South Africa shares the work: government in Pretoria, parliament in Cape Town, the appeal court in Bloemfontein.
KR|Seoul|126.99 37.56
SS|Juba|31.588 4.85
ES|Madrid|-3.703 40.417
LK|Sri Jayawardenepura Kotte|79.916 6.9|It lies beside Colombo, where much of the government still works.
SD|Khartoum|32.527 15.603
SR|Paramaribo|-55.158 5.826
SJ|Longyearbyen|15.633 78.223
SE|Stockholm|18.069 59.329
CH|Bern|7.447 46.948|Swiss law names no capital: Bern is where the government sits.
SY|Damascus|36.292 33.513
TW|Taipei|121.563 25.038
TJ|Dushanbe|68.786 38.573
TZ|Dodoma|35.746 -6.184|Before it, Dar es Salaam, still the largest city.
TH|Bangkok|100.517 13.75
TL|Dili|125.578 -8.554
TG|Lomé|1.216 6.13
TO|Nuku‘alofa|-175.202 -21.134
TT|Port of Spain|-61.517 10.667
TN|Tunis|10.18 36.801
TR|Ankara|32.839 39.936
TM|Ashgabat|58.383 37.95
TC|Cockburn Town|-71.141 21.46
TV|Funafuti|179.196 -8.521
UG|Kampala|32.581 0.314
UA|Kyiv|30.524 50.45
AE|Abu Dhabi|54.377 24.454
GB|London|-0.128 51.507
US|Washington, D.C.|-77.037 38.895
UY|Montevideo|-56.191 -34.906
VI|Charlotte Amalie|-64.95 18.35
UZ|Tashkent|69.28 41.311
VU|Port Vila|168.317 -17.733
VE|Caracas|-66.914 10.506
VN|Hanoi|105.841 21.024
WF|Mata-Utu|-176.174 -13.283
YE|Sana’a|44.2 15.35|Its constitution names it. The government the United Nations recognises works from Aden.
ZM|Lusaka|28.283 -15.417
ZW|Harare|31.052 -17.829
`;
// Places whose capital is not asked, and why.
export const NOT_ASKED = `
IL|Its capital is not asked here. Israel names Jerusalem, whose status is disputed.
PS|Its capital is not asked here. Palestine names East Jerusalem, whose status is disputed, and its government sits in Ramallah.
NR|Its capital is not asked: Nauru names none. Its parliament is in Yaren.
MC|City and state are one, so its capital is not asked.
SG|City and state are one, so its capital is not asked.
VA|City and state are one, so its capital is not asked.
HK|A city itself, so it has no capital to ask.
MO|A city itself, so it has no capital to ask.
GI|A town itself, so it has no capital to ask.
EH|Its status is not settled, so no capital is asked.
TK|It has no capital: the seat of government moves between its three atolls each year.
BQ|Three islands, each with its own government, so no capital is asked.
AQ|It has no government and no capital.
BV|Nobody lives here.
HM|Nobody lives here.
UM|Scattered islands with no town, so no capital is asked.
IO|Only a military base, so no capital is asked.
TF|Only research stations, so no capital is asked.
GS|Only research stations, so no capital is asked.
`;
