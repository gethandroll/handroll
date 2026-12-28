// The 249 places of ISO 3166-1, by name: code, name, region (the UN's M49), "un" for the 193 members of the United Nations and its
// two observer states, a point inside it, and its shape as numbers of lines in lines-1.js and on (~n is line n backwards;
// "," parts a hole from its polygon and ";" one polygon from the next). Shapes: Natural Earth, public domain. Which land is whose
// follows the United Nations' world map (geoservices.un.org), read place by place in December 2026.
// M49 has no row for Taiwan, so its region here is that of its neighbours.
export const PLACES = `
AF|Afghanistan|Southern Asia|un|66.008 33.836|-554 -609 610 611 612 613 614
AX|Åland Islands|Northern Europe||19.883 60.165|2247;2248;2249;2250;2251;2252;2253;2254;2255;2256;2257;2258;2259;2260;2261;2262
AL|Albania|Southern Europe|un|20.088 40.779|-1120 -1129 1160 1161 -1121
DZ|Algeria|Northern Africa|un|2.813 27.994|-816 -824 845 846 847 848 849 850
AS|American Samoa|Polynesia||-170.741 -14.325|2553;2554;2555;2556;2557
AD|Andorra|Southern Europe|un|1.561 42.541|-1071 -834
AO|Angola|Middle Africa|un|17.564 -12.331|-514 -538 877 878;-516 879 -874
AI|Anguilla|Caribbean||-63.038 18.237|2194;2195;2196;2197;2198;2199
AQ|Antarctica|Antarctica||44.89 -79.222|1631;1632;1633;1634;1635;1636;1637;1638;1639;1640;1641;1642;1643;1644;1645;1646;1647;1648;1649;1650;1651;1652;1653;1654;1655;1656;1657;1658;1659;1660;1661;1662;1663;1664;1665;1666;1667;1668;1669;1670;1671;1672;1673;1674;1675;1676;1677;1678;1679;1680;1681;1682;1683;1684;1685;1686;1687;1688;1689;1690;1691;1692;1693;1694;1695;1696;1697;1698;1699;1700;1701;1702;1703;1704;1705;1706;1707;1708;1709;1710;1711;1712;1713;1714;1715;1716;1717;1718;1719;1720;1721;1722;1723;1724;1725;1726;1727;1728;1729;1730;1731;1732;1733;1734;1735;1736;1737;1738;1739;1740;1741;1742;1743;1744;1745;1746;1747;1748
AG|Antigua and Barbuda|Caribbean|un|-61.793 17.072|2182;2183
AR|Argentina|South America|un|-64.506 -33.936|-347 347 348 349 350 351 -227;-230 352;-232 353;354;355;356;357
AM|Armenia|Western Asia|un|44.928 40.301|-796 -983 -979 1115 -981
AW|Aruba|Caribbean||-69.974 12.517|1954
AU|Australia|Australia and New Zealand|un|134.402 -24.58|1749;1750;1751;1752;1753;1754;1755;1756;1757;1758;1759;1760;1761;1762;1763;1764;1765;1766;1767;1768;1769;1770;1771;1772;1773;1774;1775;1776;1777;1778;1779;1780;1781;1782;1783;1784;1785;1786;1787;1788
AT|Austria|Western Europe|un|14.131 47.586|-905 1046 1047 1048 1049 1050 1051 -1045 -907
AZ|Azerbaijan|Western Asia|un|47.378 40.386|-630 976 977 978 979;-797 980 981
BS|Bahamas|Caribbean|un|-77.14 26.397|1955;1956;1957;1958;1959;1960;1961;1962;1963;1964;1965;1966;1967;1968;1969;1970;1971;1972;1973;1974;1975;1976;1977
BH|Bahrain|Western Asia|un|50.554 26.027|2580;2581;2582;2583;2584;2585;2586
BD|Bangladesh|Southern Asia|un|89.966 24.306|-592 -780 1262;1263;1264;1265;1266;1267;1268;1269
BB|Barbados|Caribbean|un|-59.569 13.169|2160
BY|Belarus|Eastern Europe|un|28.031 53.589|-634 -896 -916 916 917
BE|Belgium|Western Europe|un|4.631 50.697|-1056 -1077 -1073 1077 1078 1079 1080
BZ|Belize|Central America|un|-88.704 17.201|-1285 1298 -1280;1299
BJ|Benin|Western Africa|un|2.338 10.071|-1202 -1257 1258 1259 -1249
BM|Bermuda|Northern America||-64.766 32.297|2210;2211
BT|Bhutan|Southern Asia|un|90.177 27.511|-547 -589 589
BO|Bolivia|South America|un|-64.685 -16.707|-226 343 344 345 346
BA|Bosnia and Herzegovina|Southern Europe|un|17.877 44.154|-1123 -1165 1170 1171 1172
BW|Botswana|Southern Africa|un|23.841 -22.209|-924 926 927
BV|Bouvet Island|South America||3.413 -54.418|2516
BR|Brazil|South America|un|-50.71 -11.575|-345 -362 362 363 364 365 366 367 368 369 -349 370;371;372;373;374;375;376;377;378;379;380;381;382;383;384;385;386;387;388;389;390;391;392;393;394;395;396;397;398;399;400;401
IO|British Indian Ocean Territory|Eastern Africa||72.385 -7.291|2276;2277;2278;2279;2280;2281;2282;2283;2284;2285
VG|British Virgin Islands|Caribbean||-64.633 18.428|2200;2201;2202;2203;2204;2205
BN|Brunei|South-eastern Asia|un|114.572 4.486|-169 223;-171 224
BG|Bulgaria|Eastern Europe|un|25.202 42.626|-898 1125 -800 1126 -1118 -1125
BF|Burkina Faso|Western Africa|un|-1.694 12.611|-1203 1248 1249 1250 -1239 -1237
BI|Burundi|Eastern Africa|un|29.875 -3.357|-511 544 -540
CV|Cabo Verde|Western Africa|un|-23.634 15.066|2228;2229;2230;2231;2232;2233;2234;2235;2236;2237;2238
KH|Cambodia|South-eastern Asia|un|104.771 12.721|-215 -778 -769 1104
CM|Cameroon|Middle Africa|un|12.574 4.874|-520 -877 -883 884 885 886 887
CA|Canada|Northern America|un|-103.7 57.847|-1310 1423 -1315 1424 -1313 1425;-1311 1426;1427;1428;1429;1430;1431;1432;1433;1434;1435;1436;1437;1438;1439;1440;1441;1442;1443;1444;1445;1446;1447;1448;1449;1450;1451;1452;1453;1454;1455;1456;1457;1458;1459;1460;1461;1462;1463;1464;1465;1466;1467;1468;1469;1470;1471;1472;1473;1474;1475;1476;1477;1478;1479;1480;1481;1482;1483;1484;1485;1486;1487;1488;1489;1490;1491;1492;1493;1494;1495;1496;1497;1498;1499;1500;1501;1502;1503;1504;1505;1506;1507;1508;1509;1510;1511;1512;1513;1514;1515;1516;1517;1518;1519;1520;1521;1522;1523;1524;1525;1526;1527;1528;1529;1530;1531;1532;1533;1534;1535;1536;1537;1538;1539;1540;1541;1542;1543;1544;1545;1546;1547;1548;1549;1550;1551;1552;1553;1554;1555;1556;1557;1558;1559;1560;1561;1562;1563;1564;1565;1566;1567;1568;1569;1570;1571;1572;1573;1574;1575;1576;1577;1578;1579;1580;1581;1582;1583;1584;1585;1586;1587;1588;1589;1590;1591;1592;1593;1594;1595;1596;1597;1598;1599;1600;1601;1602;1603;1604;1605;1606;1607;1608;1609;1610;1611;1612;1613;1614;1615;1616;1617;1618;1619;1620;1621
BQ|Caribbean Netherlands|Caribbean||-68.257 12.2|2152;2153;2154
KY|Cayman Islands|Caribbean||-81.247 19.315|2207;2208;2209
CF|Central African Republic|Middle Africa|un|21.048 6.982|-488 -505 -518 518 519 520
TD|Chad|Middle Africa|un|18.646 15.333|-489 -521 -888 1198 1199 -1195
CL|Chile|South America|un|-72.289 -38.105|225 226 227 228;229 230 231 232;233;234;235;236;237;238;239;240;241;242;243;244;245;246;247;248;249;250;251;252;253;254;255;256;257;258;259;260;261;262;263;264;265;266;267;268;269;270;271;272;273;274;275;276;277;278;279;280;281;282;283;284;285;286;287;288;289;290;291;292;293;294;295;296;297;298;299;300;301;302;303;304;305;306;307;308;309;310;311;312;313;314;315;316;317;318;319;320;321;322;323;324;325;326;327;328;329;330;331;332;333;334;335;336;337;338;339;340;341;342
CN|China|Eastern Asia|un|106.084 32.677|545 546 547 548 549 550 551 552 553 554 555 556 557 558 559 560 561 562 563 564 565 566;567;568;569;570;571;572;573;574;575;576;577;578;579;580;581;582;583;584;585
CX|Christmas Island|Australia and New Zealand||105.671 -10.492|2587
CC|Cocos (Keeling) Islands|Australia and New Zealand||96.847 -12.192|2274;2275
CO|Colombia|South America|un|-73.136 3.781|-361 -404 414 415 416 417 -363;418;419
KM|Comoros|Eastern Africa|un|43.324 -11.709|2223;2224;2225
CG|Congo|Middle Africa|un|15.863 -0.208|-517 873 874 875 876 -519
CK|Cook Islands|Polynesia||-159.785 -21.216|2299;2300;2301;2302;2303;2304;2305;2306;2307;2308;2309;2310
CR|Costa Rica|Central America|un|-84.114 10.047|855 856 857 858 859 860
CI|Côte d’Ivoire|Western Africa|un|-5.569 7.628|-1214 -1220 -1238 1238 1239 1240;1241 1242
HR|Croatia|Southern Europe|un|16.269 45.695|-903 -1124 -1173 1173 1174;-1164 1175 -1171;1176;1177;1178;1179;1180;1181;1182
CU|Cuba|Caribbean|un|-76.556 20.631|1300;1301;1302;1303;1304;1305
CW|Curaçao|Caribbean||-68.934 12.15|1953
CY|Cyprus|Western Asia|un|33.223 35.055|424 425 426 427
CZ|Czechia|Eastern Europe|un|14.615 49.875|-908 1044 1045 -910
DK|Denmark|Northern Europe|un|9.11 56.024|-1059 1086;1087;1088;1089;1090;1091;1092;1093;1094;1095;1096;1097;1098
DJ|Djibouti|Eastern Africa|un|42.481 11.932|-479 -492 493 494
DM|Dominica|Caribbean|un|-61.343 15.441|2163
DO|Dominican Republic|Caribbean|un|-70.581 19.075|-1271 1274
CD|DR Congo|Middle Africa|un|23.72 -2.589|-504 -509 509 510 511 512 513 514 515 516 517
EC|Ecuador|South America|un|-78.278 -1.43|-360 402 403;404;405;406;407;408;409;410;411;412;413
EG|Egypt|Northern Africa|un|29.622 26.499|-460 472 473 474 475 -461
SV|El Salvador|Central America|un|-88.949 13.738|-871 1275 1276
GQ|Equatorial Guinea|Middle Africa|un|10.467 1.565|-882 1306 -885;1307
ER|Eritrea|Eastern Africa|un|38.226 15.866|-478 -484 490 491;492
EE|Estonia|Northern Europe|un|25.842 58.74|-636 -923 984;985;986;987;988
SZ|Eswatini|Southern Africa|un|31.48 -26.562|-530 -931
ET|Ethiopia|Eastern Africa|un|39.24 8.249|476 477 478 479 480 481
FK|Falkland Islands (Malvinas)|South America||-58.721 -51.659|2517;2518;2519;2520;2521;2522;2523;2524;2525;2526;2527;2528
FO|Faroe Islands|Northern Europe||-7.062 62.182|2263;2264;2265;2266;2267;2268;2269;2270;2271;2272;2273
FJ|Fiji|Melanesia|un|177.975 -17.824|1860;1861;1862;1863;1864;1865;1866;1867;1868;1869;1870;1871;1872;1873;1874;1875;1876;1877;1878;1879
FI|Finland|Northern Europe|un|27.497 63.885|-638 989 990 991;992;993;994;995
FR|France|Western Europe|un|2.452 46.621|-1054 -1065 1066 1067 1068 1069 -827 1070 -833 1071 1072 1073;1074;1075
GF|French Guiana|South America||-53.143 3.981|-811 811 -367
PF|French Polynesia|Polynesia||-149.447 -17.636|2029;2030;2031;2032;2033;2034;2035;2036;2037;2038;2039;2040;2041;2042;2043;2044;2045;2046;2047;2048;2049;2050;2051;2052;2053;2054;2055;2056;2057;2058;2059;2060;2061;2062;2063;2064;2065;2066
TF|French Southern Territories|Eastern Africa||69.161 -49.319|2067;2068;2069;2070;2071;2072;2073;2074;2075;2076;2077;2078
GA|Gabon|Middle Africa|un|11.784 -0.584|-876 880 881 882;883
GM|Gambia|Western Africa|un|-14.96 13.642|-1235 1254
GE|Georgia|Western Asia|un|43.439 41.963|-631 -980 982 -795 983
DE|Germany|Western Europe|un|10.012 51.254|-911 -1046 -1052 1052 1053 1054 1055 1056 1057 1058 1059;-913 1060;1061;1062
GH|Ghana|Western Africa|un|-1.05 7.661|-1240 -1251 1251 1252 -1242 1253
GI|Gibraltar|Southern Europe||-5.347 36.13|-829 1183
GR|Greece|Southern Europe|un|21.922 39.495|-1119 -1127 -802 1127 1128;1129;1130;1131;1132;1133;1134;1135;1136;1137;1138;1139;1140;1141;1142;1143;1144;1145;1146;1147;1148;1149;1150;1151;1152;1153;1154;1155;1156;1157;1158;1159
GL|Greenland|Northern America||-41.411 74.71|1789;1790;1791;1792;1793;1794;1795;1796;1797;1798;1799;1800;1801;1802;1803;1804;1805;1806;1807;1808;1809;1810;1811;1812;1813;1814;1815;1816;1817;1818;1819;1820;1821;1822;1823;1824;1825;1826;1827;1828;1829;1830;1831;1832;1833;1834;1835;1836;1837;1838;1839;1840;1841;1842;1843;1844;1845;1846;1847;1848;1849;1850;1851;1852;1853;1854;1855;1856;1857;1858;1859
GD|Grenada|Caribbean|un|-61.679 12.118|2150;2151
GP|Guadeloupe|Caribbean||-61.435 16.312|2164;2165;2166;2167;2168
GU|Guam|Micronesia||144.721 13.412|2567
GT|Guatemala|Central America|un|-90.23 15.132|-872 -1277 1277 1278 1279 1280
GG|Guernsey|Northern Europe||-2.574 49.462|2242;2243;2244;2245
GN|Guinea|Western Africa|un|-10.238 10.747|-1211 1215 1216 1217 1218 1219 -1213
GW|Guinea-Bissau|Western Africa|un|-14.587 12.204|-1217 1220 1221;1222;1223;1224;1225;1226;1227;1228;1229;1230;1231
GY|Guyana|South America|un|-58.921 5.207|-365 812 813 -809
HT|Haiti|Caribbean|un|-72.286 19.151|1270 1271;1272;1273
HM|Heard Island and McDonald Islands|Australia and New Zealand||73.505 -53.095|2212
HN|Honduras|Central America|un|-86.634 14.826|-864 869 870 871 872
HK|Hong Kong|Eastern Asia||114.103 22.435|-563 763;764;765;766
HU|Hungary|Eastern Europe|un|19.426 47.135|-893 -900 901 902 903 904 905
IS|Iceland|Northern Europe|un|-18.772 64.785|2024
IN|India|Southern Asia|un|79.343 22.352|-548 -590 -588 590 591 592 593 594 -550 595;596;597;598;599;600;601;602;603;604;605;606
ID|Indonesia|South-eastern Asia|un|101.957 -1.071|0 1;2 3 4 5;6 7;8 9;10;11;12;13;14;15;16;17;18;19;20;21;22;23;24;25;26;27;28;29;30;31;32;33;34;35;36;37;38;39;40;41;42;43;44;45;46;47;48;49;50;51;52;53;54;55;56;57;58;59;60;61;62;63;64;65;66;67;68;69;70;71;72;73;74;75;76;77;78;79;80;81;82;83;84;85;86;87;88;89;90;91;92;93;94;95;96;97;98;99;100;101;102;103;104;105;106;107;108;109;110;111;112;113;114;115;116;117;118;119;120;121;122;123;124;125;126;127;128;129;130;131;132;133;134;135;136;137;138;139;140;141;142;143;144;145;146;147;148;149;150;151;152;153;154;155;156;157;158;159;160;161;162;163;164;165
IR|Iran|Southern Asia|un|54.346 32.34|-612 1165 1166 -805 -798 -982 -1116 -978 1167 -963;1168;1169
IQ|Iraq|Western Asia|un|43.504 32.904|-470 -468 -799 804 805 806 807
IE|Ireland|Northern Europe|un|-7.96 53.175|-432 1207
IM|Isle of Man|Northern Europe||-4.525 54.226|2246
IL|Israel|Western Asia|un|34.855 30.906|451 452 453 454 455 456 457 458 459
IT|Italy|Southern Europe|un|11.056 44.756|-1048 1105 1106 -1067 -1064,1107,1108;1109;1110;1111;1112;1113
JM|Jamaica|Caribbean|un|-77.319 18.155|2206
JP|Japan|Eastern Asia|un|138.138 36.064|1992;1993;1994;1995;1996;1997;1998;1999;2000;2001;2002;2003;2004;2005;2006;2007;2008;2009;2010;2011;2012;2013;2014;2015;2016;2017;2018;2019;2020;2021
JE|Jersey|Northern Europe||-2.097 49.223|2241
JO|Jordan|Western Asia|un|36.412 30.81|-456 -469 469 470 471 -458 -463
KZ|Kazakhstan|Central Asia|un|67.479 48.588|-557 -620 622 623 624 625;626;627
KE|Kenya|Eastern Africa|un|37.837 0.527|-481 -497 497 498 499 500;501
KI|Kiribati|Micronesia|un|-157.379 1.83|2096;2097;2098;2099;2100;2101;2102;2103;2104;2105;2106;2107;2108;2109;2110;2111;2112;2113;2114;2115;2116;2117;2118;2119;2120;2121;2122;2123;2124;2125
KW|Kuwait|Western Asia|un|47.338 29.379|-807 1243 -955;1244;1245;1246
KG|Kyrgyzstan|Central Asia|un|74.486 41.584|-556 -617 618 619,-618,620,621
LA|Laos|South-eastern Asia|un|102.666 19.438|-214 776 -566 -770 777
LV|Latvia|Northern Europe|un|25.198 57.172|-635 -918 -921 921 922
LB|Lebanon|Western Asia|un|35.949 34.103|-454 463 464
LS|Lesotho|Southern Africa|un|28.217 -29.532|-932
LR|Liberia|Western Africa|un|-9.352 6.444|-1209 1212 1213 1214
LY|Libya|Northern Africa|un|19.112 26.308|-475 -490 1194 1195 -848 1196 1197
LI|Liechtenstein|Western Europe|un|9.557 47.117|-1050 -1066
LT|Lithuania|Northern Europe|un|23.875 55.252|-915 -647 919 920 -917
LU|Luxembourg|Western Europe|un|6.07 49.764|-1055 -1074 1076
MO|Macao|Eastern Asia||113.556 22.131|2590;2591
MG|Madagascar|Eastern Africa|un|46.67 -19.231|1898;1899;1900
MW|Malawi|Eastern Africa|un|33.833 -13.194|521 522 523;524;525
MY|Malaysia|South-eastern Asia|un|114.206 3.175|-1 166;-8 167 168 169 170 171;172 173;174;175;176;177;178;179;180;181
MV|Maldives|Southern Asia|un|73.508 4.174|2363;2364;2365;2366;2367;2368;2369;2370;2371;2372;2373;2374;2375;2376;2377;2378;2379;2380;2381;2382;2383;2384;2385;2386;2387;2388;2389;2390;2391;2392;2393;2394;2395;2396;2397;2398;2399;2400;2401;2402;2403;2404;2405;2406;2407;2408;2409;2410;2411;2412;2413;2414;2415;2416;2417;2418;2419;2420;2421;2422;2423;2424;2425;2426;2427;2428;2429;2430;2431;2432;2433;2434;2435;2436;2437;2438;2439;2440;2441;2442;2443;2444;2445;2446;2447;2448;2449;2450;2451;2452;2453;2454;2455;2456;2457;2458;2459;2460;2461;2462;2463;2464;2465;2466;2467;2468;2469;2470;2471;2472;2473;2474;2475;2476;2477;2478;2479;2480;2481;2482;2483;2484;2485;2486;2487
ML|Mali|Western Africa|un|-2.355 18.099|-850 -1204 1236 1237 -1219 -1233 -852
MT|Malta|Southern Europe|un|14.441 35.891|2239;2240
MH|Marshall Islands|Micronesia|un|171.045 7.156|2126;2127;2128;2129;2130;2131;2132;2133;2134;2135;2136;2137;2138;2139;2140;2141;2142;2143;2144;2145;2146;2147
MQ|Martinique|Caribbean||-61.039 14.702|2162
MR|Mauritania|Western Africa|un|-9.885 20.017|-817 -851 851 852 853;854
MU|Mauritius|Eastern Africa|un|57.574 -20.284|2218;2219;2220
YT|Mayotte|Eastern Africa||45.145 -12.79|2221;2222
MX|Mexico|Central America|un|-102.46 23.963|-1279 1281 1282 1283 1284;1285;1286;1287;1288;1289;1290;1291;1292;1293;1294;1295;1296;1297
FM|Micronesia|Micronesia|un|158.234 6.883|2489;2490;2491;2492;2493;2494;2495;2496;2497;2498;2499;2500;2501;2502;2503;2504;2505
MD|Moldova|Eastern Europe|un|28.565 47.257|-901 -891
MC|Monaco|Western Europe|un|7.399 43.74|-1069 1114
MN|Mongolia|Eastern Asia|un|103.02 46.434|-559 -642
ME|Montenegro|Southern Europe|un|19.205 42.807|-1162 1162 1163 1164 -1122
MS|Montserrat|Caribbean||-62.187 16.738|2181
MA|Morocco|Northern Africa|un|-6.293 31.843|818 819 820 821 822 823 -815
MZ|Mozambique|Eastern Africa|un|38.052 -14.959|-522 526 527 528 529 530 531 532,-525,-526;533
MM|Myanmar|South-eastern Asia|un|96.19 21.505|-213 778 779 -591 -587 -567 -777;780;781;782;783;784;785;786;787;788;789;790;791;792
NA|Namibia|Southern Africa|un|17.153 -21.408|-537 923 924 925 -878
NR|Nauru|Micronesia|un|166.933 -0.521|2488
NP|Nepal|Southern Asia|un|82.76 28.639|-549 -596
NL|Netherlands|Western Europe|un|5.577 52.395|-1057 -1081 1081;-1079 1082;1083;1084;1085
NC|New Caledonia|Melanesia||165.189 -21.148|1892;1893;1894;1895;1896;1897
NZ|New Zealand|Australia and New Zealand|un|169.825 -44.793|1880;1881;1882;1883;1884;1885;1886;1887;1888;1889;1890;1891
NI|Nicaragua|Central America|un|-85.003 12.805|-861 862 863 864
NE|Niger|Western Africa|un|9.386 17.418|-849 -1196 -1200 1200 1201 1202 1203
NG|Nigeria|Western Africa|un|8.091 9.597|-887 1255 1256 -1201 -1199;1257
NU|Niue|Polynesia||-169.869 -19.049|2552
NF|Norfolk Island|Australia and New Zealand||167.955 -29.035|2298
KP|North Korea|Eastern Asia|un|126.676 40.206|-561 -641 760 761 762
MK|North Macedonia|Southern Europe|un|21.684 41.602|1116 1117 1118 1119
MP|Northern Mariana Islands|Micronesia||145.74 15.187|2568;2569;2570;2571;2572;2573;2574;2575;2576;2577;2578;2579
NO|Norway|Northern Europe|un|10.574 61.71|-639 -992 996 997;998;999;1000;1001;1002;1003;1004;1005;1006;1007;1008;1009;1010;1011;1012;1013;1014;1015;1016;1017;1018;1019;1020;1021;1022;1023;1024;1025;1026;1027;1028;1029;1030;1031;1032;1033;1034;1035;1036;1037;1038;1039;1040;1041;1042;1043
OM|Oman|Western Asia|un|57.173 21.795|936;937 938;939 940 941 942;943
PK|Pakistan|Southern Asia|un|68.732 29.41|-594 1247 -1166 -611 -608
PW|Palau|Micronesia|un|134.58 7.514|2558;2559;2560;2561;2562;2563;2564;2565;2566
PS|Palestine|Western Asia|un|35.274 32.044|-452 460 461;462 -457
PA|Panama|Central America|un|-80.823 8.453|-416 865 -859 866;867;868
PG|Papua New Guinea|Melanesia|un|143.781 -5.632|-9 185;186;187;188;189;190;191;192;193;194;195;196;197;198;199;200;201;202;203;204;205;206;207;208;209;210
PY|Paraguay|South America|un|-59.966 -21.984|-346 -371 -348
PE|Peru|South America|un|-73.598 -12.42|-229 358 359 360 361 -344
PH|Philippines|South-eastern Asia|un|121.266 16.783|1901;1902;1903;1904;1905;1906;1907;1908;1909;1910;1911;1912;1913;1914;1915;1916;1917;1918;1919;1920;1921;1922;1923;1924;1925;1926;1927;1928;1929;1930;1931;1932;1933;1934;1935;1936;1937;1938;1939;1940;1941;1942;1943;1944;1945;1946;1947;1948;1949;1950;1951
PN|Pitcairn Islands|Polynesia||-128.317 -24.366|2025;2026;2027;2028
PL|Poland|Eastern Europe|un|19.408 52.112|-895 -909 909 910 911 912 913 -643 914 915
PT|Portugal|Southern Europe|un|-7.935 40.34|1184 -831;1185;1186;1187;1188;1189;1190;1191;1192;1193
PR|Puerto Rico|Caribbean||-66.481 18.226|2190;2191;2192;2193
QA|Qatar|Western Asia|un|51.167 25.312|-957 1261
RE|Réunion|Eastern Africa||55.542 -21.119|2217
RO|Romania|Eastern Europe|un|24.973 45.853|-890 896 897 898 899 -892 900
RU|Russia|Eastern Europe|un|99.079 63.155|-558 -626 628 629 630 631 632 633 634 635 636 637 638 639 640 -560 641;642 643 644 645 646;647;648;649;650;651;652;653;654;655;656;657;658;659;660;661;662;663;664;665;666;667;668;669;670;671;672;673;674;675;676;677;678;679;680;681;682;683;684;685;686;687;688;689;690;691;692;693;694;695;696;697;698;699;700;701;702;703;704;705;706;707;708;709;710;711;712;713;714;715;716;717;718;719;720;721;722;723;724;725;726;727;728;729;730;731;732;733;734;735;736;737;738;739;740;741;742;743;744;745;746;747;748;749;750;751;752;753;754;755;756;757;758;759
RW|Rwanda|Eastern Africa|un|29.803 -1.897|-508 -541 -545 -510
BL|Saint Barthélemy|Caribbean||-62.833 17.904|2189
SH|Saint Helena, Ascension and Tristan da Cunha|Western Africa||-5.717 -15.951|2213;2214;2215;2216
KN|Saint Kitts and Nevis|Caribbean|un|-62.758 17.332|2184;2185
LC|Saint Lucia|Caribbean|un|-60.973 13.903|2161
MF|Saint Martin (French part)|Caribbean||-63.054 18.08|933 934
PM|Saint Pierre and Miquelon|Northern America||-56.331 47.036|2022;2023
VC|Saint Vincent and the Grenadines|Caribbean|un|-61.191 13.254|2155;2156;2157;2158;2159
WS|Samoa|Polynesia|un|-172.438 -13.631|2323;2324
SM|San Marino|Southern Europe|un|12.442 43.936|-1108
ST|São Tomé and Príncipe|Middle Africa|un|6.608 0.236|2226;2227
SA|Saudi Arabia|Western Asia|un|44.539 24.124|-471 -808 954 955 956 957 -946 -943 -951 958;959;960
SN|Senegal|Western Africa|un|-14.27 14.877|-853 1232 -1218 -1222 1233 1234 1235
RS|Serbia|Southern Europe|un|20.767 43.979|1120 1121 1122 1123 -902 -899 1124 -1117
SC|Seychelles|Eastern Africa|un|55.48 -4.676|2079;2080;2081;2082;2083;2084;2085;2086;2087;2088;2089;2090;2091;2092;2093;2094;2095
SL|Sierra Leone|Western Africa|un|-11.787 8.572|1208 1209 1210;1211
SG|Singapore|South-eastern Asia|un|103.813 1.359|2286
SX|Sint Maarten (Dutch part)|Caribbean||-63.07 18.041|-934 935
SK|Slovakia|Eastern Europe|un|19.244 48.773|-894 -906 906 907 908
SI|Slovenia|Southern Europe|un|14.84 46.062|-904 -1175 1206 -1106 -1047
SB|Solomon Islands|Melanesia|un|159.177 -8.032|2325;2326;2327;2328;2329;2330;2331;2332;2333;2334;2335;2336;2337;2338;2339;2340;2341;2342;2343;2344;2345;2346;2347;2348;2349;2350;2351;2352;2353;2354
SO|Somalia|Eastern Africa|un|43.01 2.554|-495 495 496 -480
ZA|South Africa|Southern Africa|un|23.631 -29.621|-529 928 -925 -928 929 -531 930,931;932
GS|South Georgia and the South Sandwich Islands|South America||-36.344 -54.488|2506;2507;2508;2509;2510;2511;2512;2513;2514;2515
KR|South Korea|Eastern Asia|un|127.991 36.38|-762 1622;1623;1624;1625;1626;1627;1628;1629;1630
SS|South Sudan|Eastern Africa|un|30.327 7.27|-482 -501 502 503 504 -487 505 -485
ES|Spain|Southern Europe|un|-3.563 40.39|-820 824;826 827 828 829 830 831 832 833;834;835;836;837;838;839;840;841;842;843;844
LK|Sri Lanka|Southern Asia|un|80.696 7.6|1952
SD|Sudan|Northern Africa|un|29.862 16.288|-474 482 483 -477 484 485 486 487 488 489
SR|Suriname|South America|un|-55.911 4.131|-366 808 809 810
SJ|Svalbard and Jan Mayen|Northern Europe||17.908 78.719|2287;2288;2289;2290;2291;2292;2293;2294;2295;2296;2297
SE|Sweden|Northern Europe|un|15.008 62.156|-991 1099 -997;1100;1101;1102;1103
CH|Switzerland|Western Europe|un|7.856 46.906|-1049 1063 1064 -1053 -1051 1065
SY|Syria|Western Asia|un|38.487 35.01|-455 -465 465 466 467 468
TW|Taiwan|Eastern Asia||120.943 23.761|1990;1991
TJ|Tajikistan|Central Asia|un|72.426 38.29|-555 -615 615 616;617
TZ|Tanzania|Eastern Africa|un|34.853 -6.043|-499 538 -527 -524 -535 -512 539 540 -507;541;542;543
TH|Thailand|South-eastern Asia|un|101.078 15.349|-174 211 212 213 214 215;216;217;218;219;220;221;222
TL|Timor-Leste|South-eastern Asia|un|125.924 -8.788|-4 182;-6 183;184
TG|Togo|Western Africa|un|1.106 8.645|-1250 -1260 1260 -1252
TK|Tokelau|Polynesia||-172.482 -8.574|2588;2589
TO|Tonga|Polynesia|un|-175.169 -21.205|2311;2312;2313;2314;2315;2316;2317;2318;2319;2320
TT|Trinidad and Tobago|Caribbean|un|-61.273 10.423|2148;2149
TN|Tunisia|Northern Africa|un|8.997 33.95|-847 1204 -1197;1205
TR|Türkiye|Western Asia|un|34.935 39.261|-467 793 794 795 796 797 798;799 800 801;802;803
TM|Turkmenistan|Central Asia|un|59.472 39.479|-613 962 963 -624 -962
TC|Turks and Caicos Islands|Caribbean||-71.766 21.817|1978;1979;1980;1981;1982;1983;1984;1985;1986;1987;1988;1989
TV|Tuvalu|Polynesia|un|179.209 -8.511|2355;2356;2357;2358;2359;2360;2361;2362
UG|Uganda|Eastern Africa|un|32.528 1.166|-500 506 507 508 -503
UA|Ukraine|Eastern Europe|un|31.833 49.449|-633 888 889 890 891 892 893 894 895
AE|United Arab Emirates|Western Asia|un|54.52 23.565|-939 944 -940 945 946,-937;947;948
GB|United Kingdom|Northern Europe|un|-1.6 52.881|-424 428 -428 429;-426 430;431 432;433;434;435;436;437;438;439;440;441;442;443;444;445;446;447;448;449;450
US|United States|Northern America|un|-99.144 39.528|-1283 1308 1309 1310 1311;1312 1313;1316;1317;1318;1319;1320;1321;1322;1323;1324;1325;1326;1327;1328;1329;1330;1331;1332;1333;1334;1335;1336;1337;1338;1339;1340;1341;1342;1343;1344;1345;1346;1347;1348;1349;1350;1351;1352;1353;1354;1355;1356;1357;1358;1359;1360;1361;1362;1363;1364;1365;1366;1367;1368;1369;1370;1371;1372;1373;1374;1375;1376;1377;1378;1379;1380;1381;1382;1383;1384;1385;1386;1387;1388;1389;1390;1391;1392;1393;1394;1395;1396;1397;1398;1399;1400;1401;1402;1403;1404;1405;1406;1407;1408;1409;1410;1411;1412;1413;1414;1415;1416;1417;1418;1419;1420;1421;1422
UY|Uruguay|South America|un|-56.017 -32.798|-351 420 -369 421
UM|US Minor Outlying Islands|Micronesia||166.644 19.286|2169;2170;2171;2172;2173;2174;2175;2176;2177;2178;2179;2180
VI|US Virgin Islands|Caribbean||-64.769 17.743|2186;2187;2188
UZ|Uzbekistan|Central Asia|un|63.623 41.774|-614 961 -623 -619 -616;-621;-622
VU|Vanuatu|Melanesia|un|166.871 -15.352|2529;2530;2531;2532;2533;2534;2535;2536;2537;2538;2539;2540;2541;2542;2543;2544;2545;2546;2547;2548;2549;2550;2551
VA|Vatican City|Southern Europe|un|12.453 41.903|-1109
VE|Venezuela|South America|un|-65.085 7.385|-364 -418 964 -813;965;966;967;968;969;970;971;972;973;974;975
VN|Vietnam|South-eastern Asia|un|105.384 21.697|-565 767 768 769;770;771;772;773;774;775
WF|Wallis and Futuna|Polynesia||-178.134 -14.286|2321;2322
EH|Western Sahara|Northern Africa||-13.345 24.651|814 815 816 817
YE|Yemen|Western Asia|un|46.121 15.295|-942 949 950;951;952;953
ZM|Zambia|Eastern Africa|un|26.765 -14.628|-513 534 -523 -533 535 536 537
ZW|Zimbabwe|Eastern Africa|un|29.852 -19.003|-532 -930 -927 -536
`;
// Land whose status that map leaves undetermined: name, the places that claim it, a point inside it, its shape.
export const OPEN = `
x1|Jammu and Kashmir|IN PK|75.779 34.5|-595 607 608 -553 609 -551
x2|Aksai Chin|CN IN|79.154 35.062|-552 -610
x3|Arunachal Pradesh|CN IN|94.302 28.187|-546 586 587 588
x4|Abyei|SD SS|28.414 9.768|-486 -506
`;
// The largest lakes, a packed line each.
export const LAKES = `
[h{%]Um!.[!k0S&P-U!P3l!r&P&R2o(T+t)(c%P-r)d+-o*S*e&g%y(b!?{(Z0z%;b&P)d!Z&r&y)n!n.i!m+w&2x%U)p%_0f%X(DR.^!Z2-n2Ls!o!X6j!v,_&P,[!U+4f!p&_)Z!c,V)t+m%n+@o([%g,.Y.m(y2l!s1T&m-8u+r!{){%W5{!Y)R%f0)f8d(l,@{1v*Y1a!g/[&w/Q!b(Dj0a&n0>f(q&Q1-v0d%s/[!e/i&h0e%b*v(P2f!l2W!_%O)[(O){.b*5g(l/0w!a*T7]!i*U&m0>X;Y%q(R(b)Ld)f&x(b&wX!)b/O&X)Z(c,V!Y*d%X%k&W)k!j8Q!],e%m5d!g-e!Y(i&c2d%S%g&Z,q)S1i&p*3{)w&a*Y&NW&e)^&t*R%V8S!v%o!V+b%vW!^)m%c!r5V&w,a*U!e({(v&Mt![,z!e6^*X/^%]3k!i%e&m&P*i1j,t0^&R!m&w)h%h20p(]%/p%]+U&m*1O,e(r/n&T)*{6z+j-l!]&U(l+]&h--R&p&q&U%Y-FZ,O(W2W.g61R)No4k!
wrs%rei!g!<n.c&w!X%m9Y-d09T,e!]0&^&k!Z<[(l,z)d*V&z,Y%HX&o5Z%b,h&t0m%S+o(x*z!i-Bo3W*{)U&l/p(Kw!Y*Z(Y4Ft![+Y!T(l1W&[!Z%d)i&]+s!r!g&Z)).i&{)z%v,w!Y/C[!x!v2U!*r%j([!P*n*w%O&m1l(m*q!Z*g&u-f!y-#k)Y%Q+>v({!e(Q&Y5c&g7w(s,t*e.v%f3#T)k!k(Np)y&x9t(a0HY*Y!P1>r5o%[,/c8g([.Y!R1n!Q*S(k&v+Q%a%v/z&b&k%_38W2Mi:r+y%S(]3t+4d!s,e%T+w(S!T&b)x&^*a%x-[*Z)>[0]%^6FV*r!t)X)V.Z%.s%p)j!w,KZ1p!d-O(U7Hc3!r!o%V=#X%b!X<&P*W)P*:Q?Z%s&t%z,y&X*V(
cts%^fi!h!;j/V/Q@U*Z/@l)q%n;9z+?T)w!k4o!X&R*^.O(n&R)x2V&Q/%w)Y%{1v!d<*s1m!n8S)d0^)Y&R*w&[!R(X*
TUc%]c[!X(g(c&Nf(j)%{%Y/O.w(T!Q)t&g&*z![(d*V){)z+U(l!r%{%]!P&[&S%b(w.m)t&^)c,w(y%](m%,{(w+v)Cl&c&[%@g%y+o*Ne(j*T+;V)P*j%Z*Q(n&W%0r)X1X&g&e%H{%Y&x!e+W+c&W+V(W)h&x(R+X%o%t%x)[!y&l%h%s%r.S(l(Fv0/],Y%y)y!P%Y&_!g&o&z(_!S!S&z*j(b%=Q)V%t%x+V(x!U&d)Ly(c!p!c%l3]%g&m!s-W!^+h%#o&d&d%_!T(v)Q&e%n%e*c&h!q)X)p%{(AV&S&>n(j&[!]!k+V+l%b&V!^(x+l+g%X&1V(k+w*d&z&g!W(w)Lh(Y&b*4y+x&Mx&P&G_&z!X&k0w%y%q-w+s+l%V*e((h)S*h+(p%w&S&=f,U+:d(S&S)d!p%s!^)BW+P&f*[*c!j)<v&r&Z%u%Jh)j&]&e(p(Q*/s&n&X!b&Y&T3g*g*
PvR%lqQ!-.z%g&e&Q/T%;U+P,q!R(o*=e(x%p)W!a*R*h!l%g(t!x-CV)p%k*O%X):r-u%j+M[*4]&T!R3l-[:l+y:S*m:j-a*z!R1[*s(v&S.Y(j)W*_)O%Y%U(U&Y*Ne(c)M7R%_)z%q!j%P*u!O)b!^/%S-m!c&P!^+k!h2u!P%?u-h*%o!U4^!?[!g/n!S+1i7c(s1*P*Mb,i&c)T(]*k&Q&t(O&o!_*)_2q)],z*c&a%T()c)R%V(!g-v&P!z+V!u%
x[x!TiS!p,[(s&X&S,[(O*O%o0p+z%k%f(P(m1W&P.R(k-MZ,p%_*P(Z(w(h%_*Q*e!=]%e(Mm-i&i)Dq)Q(T*CQ)^(a-W!t(g!^5Y!Z.n%x(@j0h%e&0Z*s!U1d,l(*e)i&[!i&^+m+v&R(u*c!{*#P&KZ+Z&g,Z!Q2d&a2l!T+Cj)@m4Z%r)c&Q(?z+x!v5?i0i%S%w%[,v&]&^%Q,,o%[%Lr&S)Q.b&7f)e(
ZvR%vqQ!.-O*t!U,e!u*#o,]!d!y%3c(X,>_%x!<f)a&h!Q)Y&Z%c&Y!W+x,_(
TXP%aXA_%o(a&f&](AR*{)u)U&h!m&r&Am%t(d)e&_&AY%u%2P&a%c%N_&=d&
^oT%XR0C_)R(W(IP&S+u*y)U,{&v!d(v&O&=P*j+h%4[+t&d(KS&O+j!V%Jt*i!k!w%f%{(a1n)k)P&?R&V%_-h%t!i!u(1^0S&j)q%?b&
qaT%cYV!j(^(X!q%O*^(^)W*P+:r!i%i&Y%f.B[)f!7HJ>q%W(Gp!o*b+w)t){&c%Q)b!^)a(X!w([(j&i!y%[(R&y&i%Z4?p*c!Q)!q-X!a)h!T.[,O+g0s!X+x%O%w)o*Q)k!b%[%z(T!a)]%^-d!m/Iy+f&o&;{)y%f0W%g&Q%x(<t*=m%h*e(P%6_(_(h(T(#t*T%g)Z*g!s%p/b-P!q%V%W(k&>p(^&Ev*r%9Iv(V%[!{!O)a&g!x%f![%o,c3{&S&s!@r(U&{&v%X*p,](c)a!x(U&w3i)t8j({/d(^+t(x%IW;Y5^1{+l(q!U-O)n!o&e(g!x+Bj5S(u,W(g(U!h+Y(x)@j&Q&Z(j(V%U-j)l!a%W%d+i&[*c!b&h!Q2]&a0{*c6j!z+_&e(Z&h+>t&e(d-Z)[%i&m(W!Fx%j&o&y!X*g(0P+W(n!e![*Je0a!p+^&f!x%e*f*R&^!S%o&n)Aq*r!V)#S(o&n)x![*l%a*T)h-V&a*X&i%Co.j!r3U!{2Y(c.6o!r%{!v,[.a&^,z!O(m&p&X!
OoT%YhU!/w%X*f&x(S(t2x&i-9a)Y)z.5U!Q![+N{+KT%Y!g&i)z*R%l(Q)R(Nv&V)s%F!W(z(]%t%X!g)_*w)W!(r&c&f!q!e)o&c!O)P*x%a){-r.i&h,l,n%Gh%R*S+t%P,V)AHx!a*y%{(Z+Z&O%g*b!n)s&o!U)i)q+O&w-g%](f%^&R(X%{&T,3p(f![)R(w)Ka)z%](k!x(l!y+S!j%i%s&*q&i%O&*O)a!_%0w+Ie-]&U+{%u!v!f*Z&Y+x&X(P)n%i,-O,U%m.e(o*k(g%{%T)u,])t)y(S.g%P/)v/_%e*r.^8q!S(N]&p&O(9Q,O&t)w(n&q*x-,l)b!U(m!s(Q%O%p)DO%U,q%1{%X&W(i!z&Z)b+r&T!u&P%m!De&d%d(b&Y!P&z+i(U&U%z+Mv)P&U(d+u%U*(Ns%u&S(P!u(a*y(x+y%
mZQ%qyT!W2#Gr(m%r%)S&d)z(m*2Y!a)i(.U%p%f%o)a,W(r)!x!_(u*n%j-w!^*]%e(k%Nh+a)T&#w%d+W%f&l(Y*?R(q,n(Hu)h)k%t&P*_&c([(q&z&l,R%7^%m&W%2x&]*v&s){(o!_)w-q(q+(r(P!h(;z0t!p(Z%e(k*Z(]!q&Gm12V.v!T(%m&x!f0[!s!d!r0Q!T0f!W5l&P(7T*R!a&h!V*)j,V!Nv(h%o!o.z%Mj%s*U)g)GP8^%e-z!a&r(0[&l%K0v%Z-Y&f)p%g**a(e!z)b*T+)k(p%t)IQ%m!n+[!v)o&U!w!Q(g&FQ&P*c!U!S&f)x(h!p%P!P*[!m&=y/f.]*q!s+t(p%u)#U&T%k!i&GS+t!T%e.c&i*h)Y%S!o(P+n)n)c,r!V&Q%a(<X)P%p)v(c%Q)m%W1h!i&NR,^%T,q%y&^0_&s*p)v)S%y*t)f!W*Q!v+8O0c!k*t&d&Z&n))W%i(Y(e(t!No%Z)Q*?t+s&h&@S({&>[!s%f*U*-Z&
{gDgYh!s+{%X%y!j!l(r3k)t1T.q!h(v!h(h+{!m,t,p&c+Z+O)h!R(o&O)b)Eh+T!l&s!m*^%w!q(s%])s,n&m0/])S!z)s&j-d!n)b&w!w(P)s%p(b)[(V!o*^!Y*k*O+U((_)h.q*Y&S*q?U,r*P&P6d/V.9d(Z!=_&n.P&u-O+i)V*V.R!v%X(d!o)r*2?O&
wf{!TZV!X!U*m*4p!q%g!b&z(p&P(.R%[&j(m%Z(=w!p%k+>l*f*t,P*W!T&u&w%U)/n*m%w)5T*NCq!Y+8Y-w!t(f%p%{%s&n!l,0r(M[!t!v(.z(V%c)Q%&m%j*k%j,>j%a!x%R&r(Z%^&@R0Q&e-=p,z&O+&{&U!k//_%_%Q!e)o)g!m!t%{)q!X%y!l(*c+X*k%i!.e&V.B[)W!3k)d&u!P*m)c!{&{&p!z%_%k(^!EZ(q&U&U%u!s*b%V)e+t+V*V)?Ig&x!y&q*x!i!a*]!c(a&6U!i(BZ)P+k%s(r&x%k%U%g%X(d-{,^%Q(V%n)x!^,y(IR&s%y%O%^*k(IU(e%m*Ia%T)y%f%h)Jn%U*X&%w(n(%b%l-j!W(v!c(^!S(T!k*Cw([%^(k!g43d+e&W*1X)h!Q(c!m*e%n-{&j-AZ&NO,n(l)=m*^%V).g%v!g,e!h&NT+c!X&Lm(n&
auq%jZb!W!x!^/:u&Eo-Q+S)P%c!V(Y%s&i!W-[&^&7Q&[-T(i%w!n(V(u!m)u)l*t(S&k&],a-j.s)v,O)v%r6h,o)l*Im&_6U+n2^-[(R(Y)O&i!v%r,P(2R%y+h(q7_*v0[/l(k)o+f(X*k!j%Q&j2W&n,0r(s&j6/e3X%n,AGg!q*W&i(Ck4n(x-IX1)^*s%y:j&i2U(i,j!b+P+q(g%Y!g%v)i*X%T)n&O(j+[%[*-h)l%_)r!m(O*U,X&s,a%_){%j)h!T/6U,h&r!^%_-x&v)y(V%f&X)U%r-U*^,#y,t&R!Z&a&e*c&T!Z,k![!x!b+m,k(P&Y*8v!o)Z(r(a*Mx&e%W!b)h&q(m.T+_&t)w&l)0s(O%b+%v&V)R&1g(a([*1P&w%o%y!t)R&q%a!k%W%P&W%c,=r!y(c(R(U%
wxEld%w!5R(p*w+[)v%v%Z(i!p,[-[&P%g!r%^&q!n%U&W&^+?k&l&v%(n%W(Y)^*u*FP&r+{,[%z&P/e(i(t&[%a*{%b!6R-P%{*0y%
aSJQi3y%[%U)y.,[%T%r&O!n)P%m(b%X!_*2[![%@V-1e(l%S%8^(Am(Ja%p%k*Z!q*x!v&[&z+X%d&9T1r)t)^%Lt!O*Y%m(:m*+_+g&c*P(O%w!-R%Y*](v&[!u(c%s(Z!S,9c%o&u*<o%[!_&LR)r%j-:c%d%g(Q-R/j,[,V(e%S&a&.q)V%_%*p(U%x%>W)_!S&v&e)s(Z(W(g+]%m!4j%T%R%X!X%T!]2+u)Nb%k!c&F{&S%s&2s)x!e+5b%[)x(1p(Y){&Kg!e!u+8s&S%S)O(Ed!T(KS)L^&d&Y&;Y&W%O&X!d*0R0i!n%DQ&Z)Z,{%8W*d*b%t,f%{&P!l(v&g)P&W!8_%g(p!0X&a%h&#Y(n&]%#g&p)n%w%x(i(](
P^E[[-Y%g!r+b,n&b!e(i*O&s(8k(R,l+[!e(,X&v*a.f%V+m&h&u&^*NW,s&Z-r!d!.s*]%d!d(s(Q!f&r%o(P%V!T,v+X,Gu&q%p*l+La%(P+i%q%S%7X)l&)n)z({.b(O*p!z&Q%g.R%h)o+Y(3y*W%n/2W(r(V+d%s(1k%l%z&(W%Q&S(m!r)0q4T%w%T*7a!g&Fq/j%](]!l%[!P(1q):v,_%e&U(y!e(Q2V!^&w!m/;u)l%Em!p(?W+2o-7T(r&b.r&g)_)Y-y!g!Jv(q!m&V*X(@f*p&U&e%u&V!n(Y(m-S%,=d(V!](^%U&j&j%^*z,y%X%{*{!e*g)X&d*l!R,Gn%R&_.p!t%v-U+X&n(?i+r(v%U!U&]!e&p&8h![&s%S%r+t%
bnHYm!@Y%q)i%-p&Q(]&#i%j&^%X+S,m%R+r(c%k!P&:U(i%R)o%@]!e(i%1T&X%x&X!x!Y&T&Q%T%e%3l&Z)]!b)[!d+p!{!Z)z%o%0c%r,x%y!e!r*(]!{&y&u)S&[(Fj!O&h&Q&,%x)w)F?u*P!j)O!v!R(Z(f.a*p(w)i&,Z%t!(O*O&=c!Z)d(CNf%c)Y&>d%v%w!Y!j%Y&d%z(m!j%f&i+x%U!W*_(e!6l%i)r(Q&w%c)k)f%X!R%Y&](p!_*T(W(w+b%{!O&h(Q&k!_%b(%m&m&W)Es&V&U!&o+b&0b!u)Iy)a!W&U!_*w!H=l(Jc!u!m&V%V.j%m&v&r(1O&r%R,Y(+]&l*g&g&l!q&.d(T&Jn&?R)Z%c&z+z!&:m(^(;a%l%_!{%j(]&*^%S(=P&_)O(%8s&a%k&y%U!n5c!)b,w%r%W!b(m)s!n&O)p!j)])P&g&r&=u(l!W%[!q%g%O(_&_!j)K]!x%Q(h%S.5i!s%w(p&W(v!s(V&p)o%O!i(S&p!z(t%g&Cc)<X(EV%U%r(2LX&W(#t&d&e(d%4]&Q&d&q)z%T!f)T)X!S%u!S(n&,z&s(%!j&u!f!S(j&^,{!
]y3cU2u&[*b%Ev%i%i+r%9u)k&/Y!b%u%f*S(<X!g%h&z!W(Ht&Ge%s(
kZ3]we!^+?e!r![*m*P(h)j(g!V*.v*X&W)g!d,4W-h(Lp(Y(m)S%R*S+8P%^(c1o%x(T(q!w)z*S!R!S+O*P%P,[+O+Y&d/j%d)O(j-Y%[%h&r&h!n+@X%k&p)U!d)d)f1S%V-T&b!b&n&4r&s,j&m%
xrJetg!]&m(u*d)U*(k,u(v%r&k(c%,z&](P&i)H7R&x,j)Nx!w&k(U)b!2x)O-e(o(R)v&v--o%o)T)q/O%{&v&e3R&z,P)R*i!V,w({&1b)[)5P%o.V*z+d!O*{&g0i!S,v*v!z*b(h%x,1g)u!D]%_*M],r)+X)o+j+Y-c(z)j,P(1q*i)x(?d+q+m!Q!i5^*Q%O({+l&V*b)(o%Z*>4Z(W*7q,S+O%c+z-i&U(n(>c&Q-[&p1g-o,_%f)8v-n%b)T(P)Kx&x%a%i)^(x%Z*c){)g%b*P!Q)u!U+z&b!T&z.NZ%j(u%o&O*Z!_+?d+P%b&W%X)e!b!c&n)h%h+Hr&p%
{^LQo03g&^(e!y%a*k%X&AV&o%_![%i*/w%](p+{+A_%a&l(,s!u%W&s!d%[&S![1Y%P%y%6P&u![(<O%s&
Ozp!fj5k*6c%e%Jt&R&6k%p(g&j(1j(d%u&Y%_%S(q!g(E8{,X&Ao%i%/z!a*>BZ&q!b!g&-W+n!v%_)g%4Q(t&Y!b!_.T!(R)z*q*p(#S!m(p*b&g!P&],t)t%Fc&Gj(.<]%i&n%a*p.V%w!o!r&l*a)l!g&7x%_)Q!m%U(o%k!LU&p&g&l/{!>k&T(](Q(#c%h%j&Y!
PYe&ueCFh&S+J[&n-u&p)r%j!;k(o(o%U)t)p+3Z!W%Q+y%g!g%d!i(w)O&]%{(Q&O(q)Jp,X)T(9q+^&j)]*0d(n!q!2z,Z(k&/S+k%j(b%E6U+O(x(Z)(T&v)o(c!j!y&e%:o!k*]%z!In&c,v,s%G/k&g(i!Y,T&n!S&r+S&
zRt%z]P!r%g%P(R!c+r-,v&X+;f!d&s-O!3s%x(64u)p!j(w&U!y!d!!n&{!q(b(2Y)h&Ck%v!j&e&U%u&R%S+Mj!Y&R%g!p&],k(v%]&q&3X%n!p*T+m)])q%b!g)c%a)i%7Z+z&{%q(U,]&-d!
hw]!oSG_(^(%h)m&(h%t(Lr%g)y!p%T%Gu&{!m!W)[!O!r%u&w!S&k-c)2Z%W!s&v(n%g!5m&e%t*h![!W!R(U(s&e%<8d)[!t+r!n&Z)T&a(_!k%o(p!f+z)W!d)d(y%!p&{%S%X)X&Y(b!f&5l)
wnKs{%%r&w![%u)*R*R)U!X)S+Z-F_&i!s*.h)e%x&m&]-o%c,Y!h&!O(Y!e%Lu(w!S.r%O!g))e!w!w!y+4V2W&a+2U+[!y&4V(c(V*<^+p&{&_)g!.r(Y!Q)a*O&p)f(k%m)0](f&m&@{)X!^!l&Bi%o%2Q2
WRe!xpT!X({-Fq&l&]*=Y&Q&m!R!](]+>{(t)k(]1g&T+g({%v!j&h%_)O%T-a(s(s(h!x!R-R-y(e*-R&z&Y&FT,b(c-P!S!P(U)<c&q)?w)O&x%U!q)T*c)R%c+r%W&
Tqg!huU!g2y(a*q%V&Y*Kc(x+u(l&^(w-^!s&S&:v(S)W!n,8O)[%x%x&l!V+p.p!i%W&O*U&](n%W)Q!v(4p%a!v%t)d(Z!e/p*.o)c*[&X-Y%j/W)w(W%t)x(Y!v*
`;
