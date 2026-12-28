// The 249 places of ISO 3166-1, by name: code, name, region (the UN's M49), "un" for the 193 members of the United Nations and its
// two observer states, a point inside it, and its shape as numbers of lines in lines-1.js and on (~n is line n backwards;
// "," parts a hole from its polygon and ";" one polygon from the next). Shapes: Natural Earth, public domain. Which land is whose
// follows the United Nations' world map (geoservices.un.org), read place by place in December 2026.
// M49 has no row for Taiwan, so its region here is that of its neighbours.
export const PLACES = `
AF|Afghanistan|Southern Asia|un|66.008 33.836|-332 -363 364 365 366 367 368
AX|Åland Islands|Northern Europe||19.883 60.165|1330;1331;1332;1333;1334;1335;1336;1337;1338;1339;1340;1341;1342;1343;1344
AL|Albania|Southern Europe|un|20.088 40.779|-725 -734 747 748 -726
DZ|Algeria|Northern Africa|un|2.813 27.994|-497 -505 524 525 526 527 528 529
AS|American Samoa|Polynesia||-170.741 -14.325|1492;1493;1494;1495;1496
AD|Andorra|Southern Europe|un|1.561 42.541|-692 -515
AO|Angola|Middle Africa|un|17.564 -12.331|-296 -317 553 554;-298 555 -550
AI|Anguilla|Caribbean||-63.038 18.237|1282;1283;1284;1285
AQ|Antarctica|Antarctica||44.89 -79.222|993;994;995;996;997;998;999;1000;1001;1002;1003;1004;1005;1006;1007;1008;1009;1010;1011;1012;1013;1014;1015;1016;1017;1018;1019;1020;1021;1022;1023;1024;1025;1026;1027;1028;1029;1030;1031;1032;1033;1034;1035;1036;1037;1038;1039;1040;1041;1042;1043;1044;1045;1046;1047;1048;1049
AG|Antigua and Barbuda|Caribbean|un|-61.793 17.072|1272;1273
AR|Argentina|South America|un|-64.506 -33.936|-164 164 165 166 167 168 -122;-127 170;171;172
AM|Armenia|Western Asia|un|44.928 40.301|-478 -643 -639 720 -641
AW|Aruba|Caribbean||-69.974 12.517|1132
AU|Australia|Australia and New Zealand|un|134.402 -24.58|1050;1051;1052;1053;1054;1055;1056;1057;1058;1059;1060;1061;1062;1063;1064;1065
AT|Austria|Western Europe|un|14.131 47.586|-580 668 669 670 671 672 673 -667 -582
AZ|Azerbaijan|Western Asia|un|47.378 40.386|-380 636 637 638 639;-479 640 641
BS|Bahamas|Caribbean|un|-77.14 26.397|1133;1134;1135;1136;1137;1138;1139;1140;1141;1142;1143;1144;1145;1146;1147
BH|Bahrain|Western Asia|un|50.554 26.027|1518;1519;1520;1521;1522
BD|Bangladesh|Southern Asia|un|89.966 24.306|-354 -468 828;829;830
BB|Barbados|Caribbean|un|-59.569 13.169|1251
BY|Belarus|Eastern Europe|un|28.031 53.589|-384 -571 -591 591 592
BE|Belgium|Western Europe|un|4.631 50.697|-678 -697 -694 697 698 699 700
BZ|Belize|Central America|un|-88.704 17.201|-845 849 -840
BJ|Benin|Western Africa|un|2.338 10.071|-778 -824 824 825 -816
BM|Bermuda|Northern America||-64.766 32.297|1296;1297
BT|Bhutan|Southern Asia|un|90.177 27.511|-325 -351 351
BO|Bolivia|South America|un|-64.685 -16.707|-121 160 161 162 163
BA|Bosnia and Herzegovina|Southern Europe|un|17.877 44.154|-728 -752 756 757 758
BW|Botswana|Southern Africa|un|23.841 -22.209|-599 601 602
BV|Bouvet Island|South America||3.413 -54.418|1471
BR|Brazil|South America|un|-50.71 -11.575|-162 -177 177 178 179 180 181 182 183 184 -166 185;186;187;188;189;190;191;192;193;194;195;196;197
IO|British Indian Ocean Territory|Eastern Africa||72.385 -7.291|1358;1359;1360;1361;1362;1363;1364;1365;1366
VG|British Virgin Islands|Caribbean||-64.633 18.428|1286;1287;1288;1289;1290;1291
BN|Brunei|South-eastern Asia|un|114.572 4.486|-84 118;-86 119
BG|Bulgaria|Eastern Europe|un|25.202 42.626|-573 730 -482 731 -723 -730
BF|Burkina Faso|Western Africa|un|-1.694 12.611|-779 815 816 817 -808 -806
BI|Burundi|Eastern Africa|un|29.875 -3.357|-293 322 -319
CV|Cabo Verde|Western Africa|un|-23.634 15.066|1313;1314;1315;1316;1317;1318;1319;1320;1321
KH|Cambodia|South-eastern Asia|un|104.771 12.721|-115 -466 -462 712
CM|Cameroon|Middle Africa|un|12.574 4.874|-302 -553 -559 559 560 561 562
CA|Canada|Northern America|un|-103.7 57.847|-857 901 -862 902 -860 903;-858 904;905;906;907;908;909;910;911;912;913;914;915;916;917;918;919;920;921;922;923;924;925;926;927;928;929;930;931;932;933;934;935;936;937;938;939;940;941;942;943;944;945;946;947;948;949;950;951;952;953;954;955;956;957;958;959;960;961;962;963;964;965;966;967;968;969;970;971;972;973;974;975;976;977;978;979;980;981;982;983;984;985;986;987
BQ|Caribbean Netherlands|Caribbean||-68.257 12.2|1243;1244;1245
KY|Cayman Islands|Caribbean||-81.247 19.315|1293;1294;1295
CF|Central African Republic|Middle Africa|un|21.048 6.982|-272 -287 -300 300 301 302
TD|Chad|Middle Africa|un|18.646 15.333|-273 -303 -563 774 775 -771
CL|Chile|South America|un|-72.289 -38.105|120 121 122 123;124 125 126 127;128;129;130;131;132;133;134;135;136;137;138;139;140;141;142;143;144;145;146;147;148;149;150;151;152;153;154;155;156;157;158;159
CN|China|Eastern Asia|un|106.084 32.677|323 324 325 326 327 328 329 330 331 332 333 334 335 336 337 338 339 340 341 342 343 344;345;346;347
CX|Christmas Island|Australia and New Zealand||105.671 -10.492|1523
CC|Cocos (Keeling) Islands|Australia and New Zealand||96.847 -12.192|1356;1357
CO|Colombia|South America|un|-73.136 3.781|-176 -200 206 207 208 209 -178
KM|Comoros|Eastern Africa|un|43.324 -11.709|1308;1309;1310
CG|Congo|Middle Africa|un|15.863 -0.208|-299 549 550 551 552 -301
CK|Cook Islands|Polynesia||-159.785 -21.216|1374;1375;1376;1377;1378;1379;1380;1381;1382;1383;1384
CR|Costa Rica|Central America|un|-84.114 10.047|533 534 535 536 537 538
CI|Côte d’Ivoire|Western Africa|un|-5.569 7.628|-790 -796 -807 807 808 809
HR|Croatia|Southern Europe|un|16.269 45.695|-578 -729 -759 759 760;-751 761 -757;762;763
CU|Cuba|Caribbean|un|-76.556 20.631|850;851;852
CW|Curaçao|Caribbean||-68.934 12.15|1131
CY|Cyprus|Western Asia|un|33.223 35.055|214 215 216 217
CZ|Czechia|Eastern Europe|un|14.615 49.875|-583 666 667 -585
DK|Denmark|Northern Europe|un|9.11 56.024|-681 703;704;705;706;707;708
DJ|Djibouti|Eastern Africa|un|42.481 11.932|-263 -276 276 277
DM|Dominica|Caribbean|un|-61.343 15.441|1254
DO|Dominican Republic|Caribbean|un|-70.581 19.075|-832 834
CD|DR Congo|Middle Africa|un|23.72 -2.589|-286 -291 291 292 293 294 295 296 297 298 299
EC|Ecuador|South America|un|-78.278 -1.43|-175 198 199;200;201;202;203;204;205
EG|Egypt|Northern Africa|un|29.622 26.499|-244 256 257 258 259 -245
SV|El Salvador|Central America|un|-88.949 13.738|-547 835 836
GQ|Equatorial Guinea|Middle Africa|un|10.467 1.565|-558 853 -560;854
ER|Eritrea|Eastern Africa|un|38.226 15.866|-262 -268 274 275
EE|Estonia|Northern Europe|un|25.842 58.74|-386 -598 644;645;646
SZ|Eswatini|Southern Africa|un|31.48 -26.562|-310 -606
ET|Ethiopia|Eastern Africa|un|39.24 8.249|260 261 262 263 264 265
FK|Falkland Islands (Malvinas)|South America||-58.721 -51.659|1472;1473;1474;1475;1476
FO|Faroe Islands|Northern Europe||-7.062 62.182|1345;1346;1347;1348;1349;1350;1351;1352;1353;1354;1355
FJ|Fiji|Melanesia|un|177.975 -17.824|1086;1087;1088;1089;1090
FI|Finland|Northern Europe|un|27.497 63.885|-388 647 648 649;650
FR|France|Western Europe|un|2.452 46.621|-676 -686 687 688 689 690 -508 691 -514 692 693 694;695
GF|French Guiana|South America||-53.143 3.981|-492 492 -182
PF|French Polynesia|Polynesia||-149.447 -17.636|1176;1177;1178;1179;1180;1181;1182;1183;1184;1185;1186;1187;1188;1189;1190;1191;1192;1193
TF|French Southern Territories|Eastern Africa||69.161 -49.319|1194;1195;1196;1197;1198
GA|Gabon|Middle Africa|un|11.784 -0.584|-552 556 557 558
GM|Gambia|Western Africa|un|-14.96 13.642|-804 821
GE|Georgia|Western Asia|un|43.439 41.963|-381 -640 642 -477 643
DE|Germany|Western Europe|un|10.012 51.254|-586 -668 -674 674 675 676 677 678 679 680 681;-588 682;683
GH|Ghana|Western Africa|un|-1.05 7.661|-809 -818 818 819 -811 820
GI|Gibraltar|Southern Europe||-5.347 36.13|-510 764
GR|Greece|Southern Europe|un|21.922 39.495|-724 -732 -484 732 733;734;735;736;737;738;739;740;741;742;743;744;745;746
GL|Greenland|Northern America||-41.411 74.71|1066;1067;1068;1069;1070;1071;1072;1073;1074;1075;1076;1077;1078;1079;1080;1081;1082;1083;1084;1085
GD|Grenada|Caribbean|un|-61.679 12.118|1241;1242
GP|Guadeloupe|Caribbean||-61.435 16.312|1255;1256;1257;1258
GU|Guam|Micronesia||144.721 13.412|1505
GT|Guatemala|Central America|un|-90.23 15.132|-548 -837 837 838 839 840
GG|Guernsey|Northern Europe||-2.574 49.462|1325;1326;1327;1328
GN|Guinea|Western Africa|un|-10.238 10.747|-787 791 792 793 794 795 -789
GW|Guinea-Bissau|Western Africa|un|-14.587 12.204|-793 796 797;798;799;800
GY|Guyana|South America|un|-58.921 5.207|-180 493 494 -490
HT|Haiti|Caribbean|un|-72.286 19.151|831 832;833
HM|Heard Island and McDonald Islands|Australia and New Zealand||73.505 -53.095|1298
HN|Honduras|Central America|un|-86.634 14.826|-542 545 546 547 548
HK|Hong Kong|Eastern Asia||114.103 22.435|-341 456;457;458;459
HU|Hungary|Eastern Europe|un|19.426 47.135|-568 -575 576 577 578 579 580
IS|Iceland|Northern Europe|un|-18.772 64.785|1172
IN|India|Southern Asia|un|79.343 22.352|-326 -352 -350 352 353 354 355 356 -328 357;358;359;360
ID|Indonesia|South-eastern Asia|un|101.957 -1.071|0 1;2 3 4 5;6 7;8 9;10;11;12;13;14;15;16;17;18;19;20;21;22;23;24;25;26;27;28;29;30;31;32;33;34;35;36;37;38;39;40;41;42;43;44;45;46;47;48;49;50;51;52;53;54;55;56;57;58;59;60;61;62;63;64;65;66;67;68;69;70;71;72;73;74;75;76;77;78;79;80
IR|Iran|Southern Asia|un|54.346 32.34|-366 752 753 -486 -480 -642 -721 -638 754 -632;755
IQ|Iraq|Western Asia|un|43.504 32.904|-254 -252 -481 485 486 487 488
IE|Ireland|Northern Europe|un|-7.96 53.175|-222 783
IM|Isle of Man|Northern Europe||-4.525 54.226|1329
IL|Israel|Western Asia|un|34.855 30.906|235 236 237 238 239 240 241 242 243
IT|Italy|Southern Europe|un|11.056 44.756|-670 713 714 -688 -685,715,716;717;718
JM|Jamaica|Caribbean|un|-77.319 18.155|1292
JP|Japan|Eastern Asia|un|138.138 36.064|1157;1158;1159;1160;1161;1162;1163;1164;1165;1166;1167;1168;1169
JE|Jersey|Northern Europe||-2.097 49.223|1324
JO|Jordan|Western Asia|un|36.412 30.81|-240 -253 253 254 255 -242 -247
KZ|Kazakhstan|Central Asia|un|67.479 48.588|-335 -373 374 375 376 377
KE|Kenya|Eastern Africa|un|37.837 0.527|-265 -280 280 281 282 283
KI|Kiribati|Micronesia|un|-157.379 1.83|1208;1209;1210;1211;1212;1213;1214;1215;1216;1217;1218;1219;1220;1221;1222;1223
KW|Kuwait|Western Asia|un|47.338 29.379|-488 812 -626;813
KG|Kyrgyzstan|Central Asia|un|74.486 41.584|-334 -371 371 372,373
LA|Laos|South-eastern Asia|un|102.666 19.438|-114 464 -344 -463 465
LV|Latvia|Northern Europe|un|25.198 57.172|-385 -593 -596 596 597
LB|Lebanon|Western Asia|un|35.949 34.103|-238 247 248
LS|Lesotho|Southern Africa|un|28.217 -29.532|-607
LR|Liberia|Western Africa|un|-9.352 6.444|-785 788 789 790
LY|Libya|Northern Africa|un|19.112 26.308|-259 -274 770 771 -527 772 773
LI|Liechtenstein|Western Europe|un|9.557 47.117|-672 -687
LT|Lithuania|Northern Europe|un|23.875 55.252|-590 -397 594 595 -592
LU|Luxembourg|Western Europe|un|6.07 49.764|-677 -695 696
MO|Macao|Eastern Asia||113.556 22.131|1526;1527
MG|Madagascar|Eastern Africa|un|46.67 -19.231|1099;1100
MW|Malawi|Eastern Africa|un|33.833 -13.194|303 304 305
MY|Malaysia|South-eastern Asia|un|114.206 3.175|-1 81;-8 82 83 84 85 86;87 88;89;90
MV|Maldives|Southern Asia|un|73.508 4.174|1423;1424;1425;1426;1427;1428;1429;1430;1431;1432;1433;1434;1435;1436;1437;1438;1439;1440;1441;1442;1443;1444;1445;1446;1447;1448;1449;1450;1451;1452;1453
ML|Mali|Western Africa|un|-2.355 18.099|-529 -780 805 806 -795 -802 -531
MT|Malta|Southern Europe|un|14.441 35.891|1322;1323
MH|Marshall Islands|Micronesia|un|171.045 7.156|1224;1225;1226;1227;1228;1229;1230;1231;1232;1233;1234;1235;1236;1237;1238
MQ|Martinique|Caribbean||-61.039 14.702|1253
MR|Mauritania|Western Africa|un|-9.885 20.017|-498 -530 530 531 532
MU|Mauritius|Eastern Africa|un|57.574 -20.284|1304;1305
YT|Mayotte|Eastern Africa||45.145 -12.79|1306;1307
MX|Mexico|Central America|un|-102.46 23.963|-839 841 842 843 844;845;846;847;848
FM|Micronesia|Micronesia|un|158.234 6.883|1455;1456;1457;1458;1459;1460;1461;1462;1463
MD|Moldova|Eastern Europe|un|28.565 47.257|-576 -566
MC|Monaco|Western Europe|un|7.399 43.74|-690 719
MN|Mongolia|Eastern Asia|un|103.02 46.434|-337 -392
ME|Montenegro|Southern Europe|un|19.205 42.807|-749 749 750 751 -727
MS|Montserrat|Caribbean||-62.187 16.738|1271
MA|Morocco|Northern Africa|un|-6.293 31.843|499 500 501 502 503 504 -496
MZ|Mozambique|Eastern Africa|un|38.052 -14.959|-304 306 307 308 309 310 311 312
MM|Myanmar|South-eastern Asia|un|96.19 21.505|-113 466 467 -353 -349 -345 -465;468;469;470;471;472;473;474
NA|Namibia|Southern Africa|un|17.153 -21.408|-316 598 599 600 -554
NR|Nauru|Micronesia|un|166.933 -0.521|1454
NP|Nepal|Southern Asia|un|82.76 28.639|-327 -358
NL|Netherlands|Western Europe|un|5.577 52.395|-679 -701 701;-699 702
NC|New Caledonia|Melanesia||165.189 -21.148|1095;1096;1097;1098
NZ|New Zealand|Australia and New Zealand|un|169.825 -44.793|1091;1092;1093;1094
NI|Nicaragua|Central America|un|-85.003 12.805|-539 540 541 542
NE|Niger|Western Africa|un|9.386 17.418|-528 -772 -776 776 777 778 779
NG|Nigeria|Western Africa|un|8.091 9.597|-562 822 823 -777 -775
NU|Niue|Polynesia||-169.869 -19.049|1491
NF|Norfolk Island|Australia and New Zealand||167.955 -29.035|1373
KP|North Korea|Eastern Asia|un|126.676 40.206|-339 -391 453 454 455
MK|North Macedonia|Southern Europe|un|21.684 41.602|721 722 723 724
MP|Northern Mariana Islands|Micronesia||145.74 15.187|1506;1507;1508;1509;1510;1511;1512;1513;1514;1515;1516;1517
NO|Norway|Northern Europe|un|10.574 61.71|-389 -650 651 652;653;654;655;656;657;658;659;660;661;662;663;664;665
OM|Oman|Western Asia|un|57.173 21.795|611 612;613 614 615 616;617
PK|Pakistan|Southern Asia|un|68.732 29.41|-356 814 -753 -365 -362
PW|Palau|Micronesia|un|134.58 7.514|1497;1498;1499;1500;1501;1502;1503;1504
PS|Palestine|Western Asia|un|35.274 32.044|-236 244 245;246 -241
PA|Panama|Central America|un|-80.823 8.453|-208 543 -537 544
PG|Papua New Guinea|Melanesia|un|143.781 -5.632|-9 94;95;96;97;98;99;100;101;102;103;104;105;106;107;108;109;110
PY|Paraguay|South America|un|-59.966 -21.984|-163 -186 -165
PE|Peru|South America|un|-73.598 -12.42|-124 173 174 175 176 -161
PH|Philippines|South-eastern Asia|un|121.266 16.783|1101;1102;1103;1104;1105;1106;1107;1108;1109;1110;1111;1112;1113;1114;1115;1116;1117;1118;1119;1120;1121;1122;1123;1124;1125;1126;1127;1128;1129
PN|Pitcairn Islands|Polynesia||-128.317 -24.366|1173;1174;1175
PL|Poland|Eastern Europe|un|19.408 52.112|-570 -584 584 585 586 587 588 -393 589 590
PT|Portugal|Southern Europe|un|-7.935 40.34|765 -512;766;767;768;769
PR|Puerto Rico|Caribbean||-66.481 18.226|1280;1281
QA|Qatar|Western Asia|un|51.167 25.312|-628 827
RE|Réunion|Eastern Africa||55.542 -21.119|1303
RO|Romania|Eastern Europe|un|24.973 45.853|-565 571 572 573 574 -567 575
RU|Russia|Eastern Europe|un|99.079 63.155|-336 -378 378 379 380 381 382 383 384 385 386 387 388 389 390 -338 391;392 393 394 395 396;397;398;399;400;401;402;403;404;405;406;407;408;409;410;411;412;413;414;415;416;417;418;419;420;421;422;423;424;425;426;427;428;429;430;431;432;433;434;435;436;437;438;439;440;441;442;443;444;445;446;447;448;449;450;451;452
RW|Rwanda|Eastern Africa|un|29.803 -1.897|-290 -320 -323 -292
BL|Saint Barthélemy|Caribbean||-62.833 17.904|1279
SH|Saint Helena, Ascension and Tristan da Cunha|Western Africa||-5.717 -15.951|1299;1300;1301;1302
KN|Saint Kitts and Nevis|Caribbean|un|-62.758 17.332|1274;1275
LC|Saint Lucia|Caribbean|un|-60.973 13.903|1252
MF|Saint Martin (French part)|Caribbean||-63.054 18.08|608 609
PM|Saint Pierre and Miquelon|Northern America||-56.331 47.036|1170;1171
VC|Saint Vincent and the Grenadines|Caribbean|un|-61.191 13.254|1246;1247;1248;1249;1250
WS|Samoa|Polynesia|un|-172.438 -13.631|1396;1397
SM|San Marino|Southern Europe|un|12.442 43.936|-716
ST|São Tomé and Príncipe|Middle Africa|un|6.608 0.236|1311;1312
SA|Saudi Arabia|Western Asia|un|44.539 24.124|-255 -489 625 626 627 628 -620 -617 -624 629
SN|Senegal|Western Africa|un|-14.27 14.877|-532 801 -794 -798 802 803 804
RS|Serbia|Southern Europe|un|20.767 43.979|725 726 727 728 -577 -574 729 -722
SC|Seychelles|Eastern Africa|un|55.48 -4.676|1199;1200;1201;1202;1203;1204;1205;1206;1207
SL|Sierra Leone|Western Africa|un|-11.787 8.572|784 785 786;787
SG|Singapore|South-eastern Asia|un|103.813 1.359|1367
SX|Sint Maarten (Dutch part)|Caribbean||-63.07 18.041|-609 610
SK|Slovakia|Eastern Europe|un|19.244 48.773|-569 -581 581 582 583
SI|Slovenia|Southern Europe|un|14.84 46.062|-579 -761 782 -714 -669
SB|Solomon Islands|Melanesia|un|159.177 -8.032|1398;1399;1400;1401;1402;1403;1404;1405;1406;1407;1408;1409;1410;1411;1412;1413;1414
SO|Somalia|Eastern Africa|un|43.01 2.554|-278 278 279 -264
ZA|South Africa|Southern Africa|un|23.631 -29.621|-309 603 -600 -603 604 -311 605,606;607
GS|South Georgia and the South Sandwich Islands|South America||-36.344 -54.488|1464;1465;1466;1467;1468;1469;1470
KR|South Korea|Eastern Asia|un|127.991 36.38|-455 988;989;990;991;992
SS|South Sudan|Eastern Africa|un|30.327 7.27|-266 -284 284 285 286 -271 287 -269
ES|Spain|Southern Europe|un|-3.563 40.39|507 508 509 510 511 512 513 514;515;516;517;518;519;520;521;522;523
LK|Sri Lanka|Southern Asia|un|80.696 7.6|1130
SD|Sudan|Northern Africa|un|29.862 16.288|-258 266 267 -261 268 269 270 271 272 273
SR|Suriname|South America|un|-55.911 4.131|-181 489 490 491
SJ|Svalbard and Jan Mayen|Northern Europe||17.908 78.719|1368;1369;1370;1371;1372
SE|Sweden|Northern Europe|un|15.008 62.156|-649 709 -652;710;711
CH|Switzerland|Western Europe|un|7.856 46.906|-671 684 685 -675 -673 686
SY|Syria|Western Asia|un|38.487 35.01|-239 -249 249 250 251 252
TW|Taiwan|Eastern Asia||120.943 23.761|1156
TJ|Tajikistan|Central Asia|un|72.426 38.29|-333 -369 369 370
TZ|Tanzania|Eastern Africa|un|34.853 -6.043|-282 317 -307 -306 -314 -294 318 319 -289;320;321
TH|Thailand|South-eastern Asia|un|101.078 15.349|-89 111 112 113 114 115;116;117
TL|Timor-Leste|South-eastern Asia|un|125.924 -8.788|-4 91;-6 92;93
TG|Togo|Western Africa|un|1.106 8.645|-817 -826 826 -819
TK|Tokelau|Polynesia||-172.482 -8.574|1524;1525
TO|Tonga|Polynesia|un|-175.169 -21.205|1385;1386;1387;1388;1389;1390;1391;1392;1393
TT|Trinidad and Tobago|Caribbean|un|-61.273 10.423|1239;1240
TN|Tunisia|Northern Africa|un|8.997 33.95|-526 780 -773;781
TR|Türkiye|Western Asia|un|34.935 39.261|-251 475 476 477 478 479 480;481 482 483;484
TM|Turkmenistan|Central Asia|un|59.472 39.479|-367 631 632 -376 -631
TC|Turks and Caicos Islands|Caribbean||-71.766 21.817|1148;1149;1150;1151;1152;1153;1154;1155
TV|Tuvalu|Polynesia|un|179.209 -8.511|1415;1416;1417;1418;1419;1420;1421;1422
UG|Uganda|Eastern Africa|un|32.528 1.166|-283 288 289 290 -285
UA|Ukraine|Eastern Europe|un|31.833 49.449|-383 563 564 565 566 567 568 569 570
AE|United Arab Emirates|Western Asia|un|54.52 23.565|-613 618 -614 619 620;621
GB|United Kingdom|Northern Europe|un|-1.6 52.881|-214 218 -218 219;-216 220;221 222;223;224;225;226;227;228;229;230;231;232;233;234
US|United States|Northern America|un|-99.144 39.528|-843 855 856 857 858;859 860;863;864;865;866;867;868;869;870;871;872;873;874;875;876;877;878;879;880;881;882;883;884;885;886;887;888;889;890;891;892;893;894;895;896;897;898;899;900
UY|Uruguay|South America|un|-56.017 -32.798|-168 210 -184 211
UM|US Minor Outlying Islands|Micronesia||166.644 19.286|1259;1260;1261;1262;1263;1264;1265;1266;1267;1268;1269;1270
VI|US Virgin Islands|Caribbean||-64.769 17.743|1276;1277;1278
UZ|Uzbekistan|Central Asia|un|63.623 41.774|-368 630 -375 -372 -370;-374
VU|Vanuatu|Melanesia|un|166.871 -15.352|1477;1478;1479;1480;1481;1482;1483;1484;1485;1486;1487;1488;1489;1490
VA|Vatican City|Southern Europe|un|12.453 41.903|-717
VE|Venezuela|South America|un|-65.085 7.385|-179 -210 633 -494;634;635
VN|Vietnam|South-eastern Asia|un|105.384 21.697|-343 460 461 462;463
WF|Wallis and Futuna|Polynesia||-178.134 -14.286|1394;1395
EH|Western Sahara|Northern Africa||-13.345 24.651|495 496 497 498
YE|Yemen|Western Asia|un|46.121 15.295|-616 622 623;624
ZM|Zambia|Eastern Africa|un|26.765 -14.628|-295 313 -305 -313 314 315 316
ZW|Zimbabwe|Eastern Africa|un|29.852 -19.003|-312 -605 -602 -315
`;
// Land whose status that map leaves undetermined: name, the places that claim it, a point inside it, its shape.
export const OPEN = `
x1|Jammu and Kashmir|IN PK|75.779 34.5|-357 361 362 -331 363 -329
x2|Aksai Chin|CN IN|79.154 35.062|-330 -364
x3|Arunachal Pradesh|CN IN|94.302 28.187|-324 348 349 350
x4|Abyei|SD SS|28.414 9.768|-270 -288
`;
// The largest lakes, a packed line each.
export const LAKES = `
[h{%]Um!v9i)s6m(R2o(Y4O2U2v)q&g2l4(f0i-_0f%SQ!k!X6j!v,_&W3KZ3U.yJe.b:z-zFX(f8d(l,@{1v*r<n(]41sAh*qI{&e/i&h0e%b*v(n@0x!P.W:k!w!a*T7]!i*U&vGu%m.p&wX!)k4[+X+h*j8Q!{=x&[)Q)c2d%V*[-u7y&{)w&_+d*]0c)V8S![(T(vW!^)c8p!w,a*u%U.zIk.]3k!S!g-i1j,t0^&t(X*h20O)Q)z1e&O,e(w4t&{6z+j-l!y.d+k0f&[9y*W2W.j;@o4k!
wrs%rei!g!<ZFx2ZHo&Z<[(Y;i2o5Z%Y9W*S+o(f4m%o3W*{)U&l/p(])V*Y4F<c/l1W&o6x2{)z%T8l%V4Df.r.r.m+4[)s7f!SMk+e.v%X=?p)y&x9t(lC,Q>c%c8g(_;6Q*S(k&v+]5y,hA9i:r+y%S(e<p/O*O,l9i0h5o!U0i%T(p)v?a%d-O(jFFnJz%O7z.
cts%^fi!h!;j/V/yP!h-lCU!ZGo)n&R){=X&w7S(d<*fFr*d0^)Y/k1
TUc%]c[!m+f)d(i,Y/O.q!_-d0T1_!k(b*O4O/Y0Di.w+v)g&c,y+o*Ne(j*T+v0k*z&z+X1X&y)_+e+W+k+b0h&x(cE^!V*u7a+].t-^+S0x![%W)^+h%s(].s2W-h!q)W.c&_+S-]!k+i.e!^(x+u.W%m*o)T)d.Y&b*x9h&y%q-w+s+w2(_2m/j%i-2[3P&f*v/Iv&r&a!a,Q,c!d&s*Y&T3g*g*
PvR%lqQ!-.d*j2[-j,y(n(W.T(x+p,c2R!V)p%j9_)V5:R3l-[:l+y:S*SNt5w2S,y.W,Z%W*zFQ!y;T(z0i-i7c(s1*d2h(q/q+R*h*_*)_2q)],z*c&a%q1Z%g-v&W%s.
x[x!TiS!h0f+S2[*d,R&P.R(k-Ml2r*R&Z*m-i&h:a,X2p%hD[&_:R(U1d,l(*T2t2v&R(u4_%Z+Z&i:o(R?h!m4Z%t-R(z+x!v5?i0i%n1R-Q,,l&Q*o!j-f)e(
ZvR%vqQ!.-nAl!R!_+X,>W)y,^+n*Y!W+x,_(
TXP%aXAq)W,](Ay/U-z+W-s,V(y([,4s*
^oT%XR0C_)P6W:d,p)O&=P*j+u-W(d(KS&O+q,h>r/d,^@i+y(U*
qaT%cYV!j(^(X+R+^)W*X)])s3W%7HJ>k,]1w)t)b2W,W,e2y&i%O;R%X8o%T.[,O+g0s!X+t,o,d0r!a)]%O9<y+f&gIi*h+z0_(h(z.T%n)m,h.d!Ev*u+o/]*![%o,c3{&f,t4S7v,w3i)t8j(Z:V.W;Y5U?r2U*Y)f=s(w8Z+f-b%Z(j(r)^)p1O)d5u(a0{*c6j!c0k*h+>Z1p-y*r(y*j0P+W(c8{!X-Z*l/i/j5R!Q4d(a*T)e6l)o.j!r3U!{2Y(c.6o&m/[.a&^,z!p+d%
OoT%YhU!/w%U/j+t2x&i-9a)Y)c?c!m)t*z*R%y-y(g)_*p2v%y+c/{-r.i&h,l,n%x*m-t%P,a0U({(Z+r-b&n)s&[+x0O&w-g%](j*i){&T,T!P.k-h8:h.Z)j.u!r<[*O-T)q1y,x*i,-m6k*o*k(y0l5y(S.g%P/)v/x2wBo(]+g&v1l/j1&i2r+q%O%U,x-]!z&Z)g,&X+R*V!t1P&U(i2p)t%y,[2v+
mZQ%qyT!W2#n!n.u.P.^6R(x!_(q:x*e(k%Nh+a)O*R1l)h.a*c&V+@Y,l,R%s&c,T0u,o!_)w-q(RBa%p(Z%e(k*o9F{5t&S?K^AT)V.>V6i%Nv(U,n(0j,gA[(q)O-0v%q2{)w.^!z)b*Z?p*h-X0W+h(f)x(i%r,w!k3f.]*q!s+n.p%r(o)NY-e.c&V7T5j/t&j-e!U,y-V)v<R)R0^0_&j7l1f!W*=v7c!k*y*]/P-Q*Y*q,s&d3s/h--Z&
{gDgYh!d,k&r3k)t1T.(S-h+{!V9a=o&O)X;HJQ.s,n&z5a!z)s&Z3u(w!w(f5k2x*f-h.q*Y&S*q?U,t<e2V.9q3l+c3W1V.R!c!y-c+n%
wf{!TZV!X!U*m*4,U*z(p&p.5V*^&k+>e3h0Q)O*u/a%P8CR2b(h*m(k7_!z(V%T0]+T2[%X8n(e-=p,z&l:g!c&u+o?V2u%Q)e39R&e+P*m)_,c1y,Z(V)e+t+V*y0X*t(r3BZ)t/a*O)i2P1*O2u*x&^0b3BY4{(v1P!T3Mp=0d+e&S:Y%n-{&u00l1[)^2c(V7y!v+k(
auq%jZb!b4l!t2S-EW5q&b*[-T({&q/n.q-k&],W3e7s;c/j*]._6U+n2^-[(R(Y;j4q7_*g5x4h4W-j2W&n,0r(s&j6/V<x%x)p(V9c)T;O!^*s%y:j&T;p)q4k6X%T)Z/[*t/v%O.r+v?S.T/6Z7r-n&c,{2[,^,#y,t&]%p-O1b!b+m,P9k(m.T+_&t)w&l)^%Q4r/j7^(yB
wxEld%{)U+r.V,Z(i!i1T2P*x(u&z.x+t.V5s:P/e(t-j/6R-q!x-
aSJQi3y%[%U)y.O)a4R.t&2l1l%S%@_/p%k*V&k.g)b/9T1S,q*Q(m.2O2g&c*y)r!o+y2n&w0X(Z-,T/p(g4Q-R/r0q.S&a&s!v0q%T,W2b8v%j,x!j:k!c&w%s+t!o3[)x(1p(Y){&b%a-i%x,O(Ed!j0d&Y&u%p0;u5Z)Z,{%8W*d*x(t0P!l(_+S-g(p!m%q*b-](d+Y-
P^E[[-O.y-U,z+h%b-R,l+S!n+v*a.f%V+g+v-NW,s&Z-O%Y,r*Y*u&W,V.P-X,Gj.a.P!b-v-x))n)z({.b(O*r&e2R%h)o+Y(3y*g%v3r(V+R.b;0q4Z,c%a!g&Fq/x%r4[%]2V&t*](g)EQ9r&b.T-r2t%R.V*X(@f*W*O+Q,z:Y0p2x-X(e*g)X&d*Fr.s(W1v-U+X&n(?i+r(v%v&V*S0P(
bnHYm!S)s(t&P+s.{0m%R+r(c%S!V+i*W.n)h%c*S*m.#d+p!n(a.p.b(c-q-_,f3w)F?u*j2h-p(w)u)O%_(m.x,f*>d%a+z*i+t!i+x%U!W*g-x,Q&w%P.m+](p!_*T(W(w+f,V,{)[1a%z(&o+s(i)c&g3f%s&U&[3j%m&v&r(S&S/Y(+]&l*g&g&v!X,s*.S(Y.o2W.r)j,c8q!v)_)j)K_)e)g,a%j7d/T([*z(t%W1Mu!n)LY.]/P&R&R-S(j&^,{!
]y3cU2u&[*[)r!i+r%9u)v(n%u%f*]7t-
kZ3]we!j*]1r.[!v*X&m1U!W-h(w!o/c1o%n*P.z*S!R!S+O*P%P,[+v-u!v/r)y2j%d)d)f1S%Y2w*_+d/
xrJetg!U.S.q2y(x!U.w-v&a-m,q+t1O-e(o(R)l&i0o)T)q3v)e3R&z,P)[1_(o.V*e>T(S,v*v!z*f<P,],r)c1Q%r)t,w&_,Q-[&p1g-Q<j(^2{+o*f,Z*c)s%^)]/w!
{^LQo0z&O)h)j-[(R/j(k.{+A_%a&d*P&m)S)S![1e2p*
Ozp!fj5k*6]&[*n)](]*Q1u.x(8{,o0n+f0u%c%y._.T!(R)t0b/j4Y0v.,O&O)e%v,l*a)V!d*O,R&_+],l/{!:y+O*s&
PYe&ueC]*c([&n-l*]+U(]+U)t){,t!Q1{*a){,q)Jp,X)w/u&j)]*[%W3Z(k&2m7O(x(Z)(T&v)P+p!O,R(Y(W)Y,T&d-X*
zRt%z]P!t*j&c+r-{-Y!P%c,m-v&T!W*d2KX&S1x+l*]!z,T+m)])q%t&x.t-f&w.f-
hw]!oSG{+z-k!k+Z,R(t%g)R.{)S&k-c)2r,k+a%w3k*Y&GZ1r!n&l-e(^(W0b/m)m*y%o*y05l)
wnKs{%u!Q*u)*R*R)U!X)S+Z-;n3e%x&m&]-o%c,h%O.Lu(w!S.],U!a&u-4V2W&a+=[3c(V*<^+R-g)O!u-S0g+P+m7b+Q%2Q2
WRe!xpT!X({-c(R.j%Y-]+>{(t)k(]1g&T+a*i*h%_)O%T-V-^*x!R-f,i%Z,_8T*c)v(l.
Tqg!huU!w8n+Y%m.x+u(Z*{%[&{+s1Cy+W*o5Z%^+R+e/p*.o)c*[&X-Y%[:y+Y!v*
`;
