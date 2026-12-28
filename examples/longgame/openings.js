// What an opening is called, from its first moves. The names are from https://github.com/lichess-org/chess-openings, CC0: free
// for any use. A line: a name, then each way of reaching it, its moves run together.
const NAMES = `Alekhine Defense|e2e4g8f6 e2e4g8f6e4e5f6d5d2d4 e2e4g8f6e4e5f6d5d2d4d7d6 e2e4g8f6e4e5f6d5d2d4d7d6c2c4
Alekhine Defense: Balogh Variation|e2e4g8f6e4e5f6d5d2d4d7d6f1c4
Alekhine Defense: Brooklyn Variation|e2e4g8f6e4e5f6g8
Alekhine Defense: Buckley Attack|e2e4g8f6e4e5f6d5b1a3
Alekhine Defense: Krejcik Variation|e2e4g8f6f1c4
Alekhine Defense: Maróczy Variation|e2e4g8f6d2d3
Alekhine Defense: Modern Variation|e2e4g8f6e4e5f6d5d2d4d7d6g1f3
Alekhine Defense: Mokele Mbembe|e2e4g8f6e4e5f6e4
Alekhine Defense: Normal Variation|e2e4g8f6e4e5f6d5
Alekhine Defense: O'Sullivan Gambit|e2e4g8f6e4e5f6d5d2d4b7b5
Alekhine Defense: Scandinavian Variation|e2e4g8f6b1c3d7d5
Alekhine Defense: Spielmann Gambit|e2e4g8f6b1c3d7d5e4e5f6d7e5e6
Alekhine Defense: Steiner Variation|e2e4g8f6e4e5f6d5c2c4d5b6b2b3
Alekhine Defense: Sämisch Attack|e2e4g8f6e4e5f6d5b1c3
Alekhine Defense: The Squirrel|e2e4g8f6e4e5f6d5c2c4d5f4
Alekhine Defense: Two Pawns Attack|e2e4g8f6e4e5f6d5c2c4
Alekhine Defense: Welling Variation|e2e4g8f6e4e5f6d5b2b3
Amar Opening|g1h3
Amar Opening: Paris Gambit|g1h3d7d5g2g3e7e5f2f4
Amazon Attack|d2d4d7d5d1d3
Amazon Attack: Siberian Attack|d2d4g8f6b1c3d7d5d1d3
Anderssen's Opening|a2a3
Anderssen's Opening: Polish Gambit|a2a3a7a5b2b4
Australian Defense|d2d4b8a6
Barnes Defense|e2e4f7f6
Barnes Opening|f2f3
Barnes Opening: Fool's Mate|f2f3e7e5g2g4d8h4
Barnes Opening: Gedult Gambit|f2f3d7d5e2e4g7g6d2d4d5e4c2c3 f2f3f7f5e2e4f5e4b1c3
Barnes Opening: Hammerschlag|f2f3e7e5e1f2
Barnes Opening: Walkerling|f2f3e7e5e2e4g8f6f1c4
Basque Opening|d2d4g8f6b2b3
Benko Gambit Declined: Bishop Attack|d2d4g8f6c2c4c7c5d4d5b7b5c1g5
Benko Gambit Declined: Hjørring Countergambit|d2d4g8f6c2c4c7c5d4d5b7b5e2e4
Benko Gambit Declined: Main Line|d2d4g8f6c2c4c7c5d4d5b7b5g1f3
Benko Gambit Declined: Pseudo-Sämisch|d2d4g8f6c2c4c7c5d4d5b7b5f2f3
Benko Gambit Declined: Quiet Line|d2d4g8f6c2c4c7c5d4d5b7b5b1d2
Benko Gambit Declined: Sosonko Variation|d2d4g8f6c2c4c7c5d4d5b7b5a2a4
Benko Gambit|d2d4g8f6c2c4c7c5d4d5b7b5
Benko Gambit: Mutkin Countergambit|d2d4g8f6c2c4c7c5d4d5b7b5g2g4
Benoni Defense|d2d4g8f6c2c4c7c5
Benoni Defense: Benoni Gambit Accepted|d2d4c7c5d4c5
Benoni Defense: Benoni-Indian Defense|d2d4c7c5d4d5g8f6
Benoni Defense: Benoni-Staunton Gambit|d2d4c7c5d4d5f7f5e2e4
Benoni Defense: Cormorant Gambit|d2d4c7c5d4c5b7b6
Benoni Defense: Czech Benoni Defense|d2d4g8f6c2c4c7c5d4d5e7e5
Benoni Defense: French Benoni|e2e4e7e6d2d4c7c5d4d5
Benoni Defense: Hawk Variation|d2d4g8f6g1f3c7c5d4d5c5c4
Benoni Defense: Hromádka System|d2d4g8f6c2c4c7c5d4d5d7d6
Benoni Defense: Modern Variation|d2d4g8f6c2c4c7c5d4d5e7e6
Benoni Defense: Old Benoni|d2d4c7c5 d2d4c7c5d4d5 d2d4c7c5d4d5d7d6 d2d4c7c5d4d5e7e5
Benoni Defense: Semi-Benoni|d2d4c7c5d4d5e7e5e2e4d7d6
Benoni Defense: Snail Variation|d2d4c7c5d4d5b8a6
Benoni Defense: Weenink Variation|d2d4g8f6c2c4c7c5d4c5e7e6
Benoni Defense: Woozle|d2d4c7c5d4d5g8f6b1c3d8a5
Benoni Defense: Zilbermints-Benoni Gambit|d2d4c7c5b2b4 d2d4c7c5g1f3c5d4b2b4
Bird Opening|f2f4
Bird Opening: Batavo-Polish Attack|f2f4g8f6g1f3g7g6b2b4
Bird Opening: Double Duck Formation|f2f4f7f5d2d4d7d5
Bird Opening: Dutch Variation|f2f4d7d5
Bird Opening: From's Gambit|f2f4e7e5
Bird Opening: Hobbs Gambit|f2f4g7g5
Bird Opening: Hobbs-Zilbermints Gambit|f2f4h7h6g1f3g7g5
Bird Opening: Horsefly Defense|f2f4g8h6
Bird Opening: Lasker Gambit|f2f4e7e5f4e5f7f6
Bird Opening: Lasker Variation|f2f4d7d5g1f3g8f6e2e3c7c5
Bird Opening: Mujannah|f2f4g8f6c2c4
Bird Opening: Myers Defense|f2f4b7b5
Bird Opening: Platz Gambit|f2f4e7e5f4e5g8e7
Bird Opening: Schlechter Gambit|f2f4e7e5f4e5b8c6
Bird Opening: Siegener Gambit|f2f4e7e5d2d4e5d4g1f3c7c5c2c3
Bird Opening: Sturm Gambit|f2f4d7d5c2c4
Bird Opening: Swiss Gambit|f2f4f7f5e2e4f5e4b1c3g8f6g2g4
Bird Opening: Wagner-Zwitersch Gambit|f2f4f7f5e2e4
Bird Opening: Williams Gambit|f2f4d7d5e2e4 f2f4d7d5e2e4d5e4b1c3g8f6d1e2
Bird Opening: Williams-Zilbermints Gambit|f2f4d7d5e2e4d5e4b1c3g8f6g1e2
Bishop's Opening|e2e4e7e5f1c4
Bishop's Opening: Anderssen Gambit|e2e4e7e5f1c4b7b5c4b5c7c6
Bishop's Opening: Berlin Defense|e2e4e7e5f1c4g8f6
Bishop's Opening: Boden-Kieseritzky Gambit|e2e4e7e5g1f3g8f6f1c4f6e4b1c3
Bishop's Opening: Boi Variation|e2e4e7e5f1c4f8c5
Bishop's Opening: Calabrese Countergambit|e2e4e7e5f1c4f7f5
Bishop's Opening: Horwitz Gambit|e2e4e7e5f1c4g8f6b1c3b7b5
Bishop's Opening: Khan Gambit|e2e4e7e5f1c4d7d5
Bishop's Opening: Lewis Countergambit|e2e4e7e5f1c4f8c5c2c3d7d5
Bishop's Opening: Lewis Gambit|e2e4e7e5f1c4f8c5d2d4
Bishop's Opening: Lopez Variation|e2e4e7e5f1c4f8c5d1e2
Bishop's Opening: McDonnell Gambit|e2e4e7e5f1c4f8c5b2b4
Bishop's Opening: Pachman Gambit|e2e4e7e5f1c4g8f6g1e2f6e4e2c3
Bishop's Opening: Paulsen Defense|e2e4e7e5f1c4g8f6d2d3c7c6
Bishop's Opening: Philidor Counterattack|e2e4e7e5f1c4c7c6
Bishop's Opening: Philidor Variation|e2e4e7e5f1c4f8c5c2c3
Bishop's Opening: Ponziani Gambit|e2e4e7e5f1c4g8f6d2d4
Bishop's Opening: Stein Gambit|e2e4e7e5f1c4f8c5f2f4
Bishop's Opening: Thorold Gambit|e2e4e7e5f1c4b7b5c4b5f7f5
Bishop's Opening: Urusov Gambit|e2e4e7e5f1c4g8f6d2d4e5d4g1f3
Bishop's Opening: Vienna Hybrid|e2e4e7e5f1c4g8f6d2d3b8c6b1c3
Bishop's Opening: Warsaw Gambit|e2e4e7e5f1c4g8f6d2d4e5d4c2c3
Bishop's Opening: del Rio Variation|e2e4e7e5f1c4f8c5c2c3d8g5
Blackmar-Diemer Gambit|d2d4d7d5e2e4 d2d4d7d5e2e4d5e4b1c3g8f6
Blackmar-Diemer Gambit: Blackmar Gambit|d2d4d7d5e2e4d5e4f2f3
Blackmar-Diemer Gambit: Diemer-Rosenberg Attack|d2d4d7d5e2e4d5e4c1e3
Blackmar-Diemer Gambit: Fritz Attack|d2d4d7d5e2e4d5e4f1c4
Blackmar-Diemer Gambit: Lemberger Countergambit|d2d4d7d5e2e4d5e4b1c3e7e5
Blackmar-Diemer Gambit: Netherlands Variation|d2d4d7d5e2e4d5e4b1c3f7f5
Blackmar-Diemer Gambit: Rasa-Studier Gambit|d2d4d7d5e2e4d5e4b1c3g8f6c1e3
Blackmar-Diemer Gambit: Reversed Albin Countergambit|d2d4d7d5e2e4d5e4b1c3c7c5
Blackmar-Diemer Gambit: Zeller Defense|d2d4d7d5e2e4d5e4b1c3c8f5
Blackmar-Diemer Gambit: von Popiel Gambit|d2d4d7d5e2e4d5e4b1c3g8f6c1g5
Bogo-Indian Defense|d2d4g8f6c2c4e7e6g1f3f8b4
Bogo-Indian Defense: Grünfeld Variation|d2d4g8f6c2c4e7e6g1f3f8b4b1d2
Bogo-Indian Defense: New England Variation|d2d4g8f6c2c4e7e6g1f3f8b4f3d2
Bongcloud Attack|e2e4e7e5e1e2
Borg Defense|e2e4g7g5
Borg Defense: Borg Gambit|d2d4g7g5 e2e4g7g5d2d4f8g7
Borg Defense: Troon Gambit|e2e4g7g5d2d4h7h6h2h4g5g4
Borg Defense: Zilbermints Gambit|e2e4g7g5d2d4e7e5
Canard Opening|d2d4g8f6f2f4
Caro-Kann Defense|e2e4c7c6 e2e4c7c6b1c3 e2e4c7c6b1c3d7d5 e2e4c7c6d2d4 e2e4c7c6d2d4d7d5 e2e4c7c6d2d4d7d5b1c3 e2e4c7c6d2d4d7d5b1c3d5e4
Caro-Kann Defense: Accelerated Panov Attack|e2e4c7c6c2c4 e2e4c7c6c2c4d7d5
Caro-Kann Defense: Advance Variation|e2e4c7c6d2d4d7d5e4e5
Caro-Kann Defense: Apocalypse Attack|e2e4c7c6g1f3d7d5e4d5c6d5f3e5
Caro-Kann Defense: Breyer Variation|e2e4c7c6d2d3
Caro-Kann Defense: Campomanes Attack|e2e4c7c6d2d4d7d5b1c3g8f6
Caro-Kann Defense: De Bruycker Defense|e2e4c7c6d2d4b8a6 e2e4c7c6d2d4b8a6b1c3a6c7
Caro-Kann Defense: Dinic Gambit|e2e4c7c6g1f3d7d5d2d3d5e4f3g5
Caro-Kann Defense: Edinburgh Variation|e2e4c7c6d2d4d7d5b1d2d8b6
Caro-Kann Defense: Endgame Offer|e2e4c7c6g1f3d7d5d2d3
Caro-Kann Defense: Euwe Attack|e2e4c7c6b2b3
Caro-Kann Defense: Exchange Variation|e2e4c7c6d2d4d7d5e4d5 e2e4c7c6d2d4d7d5e4d5c6d5 e2e4c7c6d2d4d7d5e4d5c6d5c1f4
Caro-Kann Defense: Goldman Variation|e2e4c7c6b1c3d7d5d1f3
Caro-Kann Defense: Gurgenidze Counterattack|e2e4c7c6d2d4d7d5b1c3b7b5
Caro-Kann Defense: Gurgenidze System|e2e4c7c6d2d4d7d5b1c3g7g6
Caro-Kann Defense: Hector Gambit|e2e4c7c6b1c3d7d5g1f3d5e4f3g5
Caro-Kann Defense: Hillbilly Attack|e2e4c7c6f1c4
Caro-Kann Defense: Labahn Attack|e2e4c7c6b2b4
Caro-Kann Defense: Main Line|e2e4c7c6d2d4d7d5b1d2d5e4d2e4
Caro-Kann Defense: Maróczy Variation|e2e4c7c6d2d4d7d5f2f3
Caro-Kann Defense: Masi Variation|e2e4c7c6d2d4g8f6
Caro-Kann Defense: Massachusetts Defense|e2e4c7c6d2d4f7f5
Caro-Kann Defense: Mieses Gambit|e2e4c7c6d2d4d7d5c1e3
Caro-Kann Defense: Modern Variation|e2e4c7c6d2d4d7d5b1d2
Caro-Kann Defense: Panov Attack|e2e4c7c6d2d4d7d5e4d5c6d5c2c4
Caro-Kann Defense: Rasa-Studier Gambit|e2e4c7c6d2d4d7d5b1c3d5e4f2f3
Caro-Kann Defense: Scorpion-Horus Gambit|e2e4c7c6b1c3d7d5d2d3d5e4c1g5
Caro-Kann Defense: St. Patrick's Attack|e2e4c7c6b1c3d7d5h2h3
Caro-Kann Defense: Toikkanen Gambit|e2e4c7c6c2c4d7d5e4e5
Caro-Kann Defense: Two Knights Attack|e2e4c7c6b1c3d7d5g1f3
Caro-Kann Defense: Ulysses Gambit|e2e4c7c6d2d4d7d5g1f3d5e4f3g5
Caro-Kann Defense: von Hennig Gambit|e2e4c7c6d2d4d7d5b1c3d5e4f1c4
Carr Defense|e2e4h7h6
Carr Defense: Zilbermints Gambit|e2e4h7h6d2d4e7e5
Catalan Opening|d2d4g8f6c2c4e7e6g2g3 d2d4g8f6c2c4e7e6g2g3d7d5
Catalan Opening: Hungarian Gambit|d2d4g8f6c2c4e7e6g2g3e6e5
Catalan Opening: Open Defense|d2d4g8f6c2c4e7e6g2g3d7d5f1g2
Center Game Accepted|e2e4e7e5d2d4e5d4
Center Game|e2e4e7e5d2d4 e2e4e7e5d2d4e5d4d1d4
Center Game: Halasz-McDonnell Gambit|e2e4e7e5d2d4e5d4f2f4
Center Game: Hall Variation|e2e4e7e5d2d4e5d4d1d4b8c6d4c4
Center Game: Kieseritzky Variation|e2e4e7e5d2d4e5d4g1f3 e2e4e7e5d2d4e5d4g1f3c7c5 e2e4e7e5d2d4e5d4g1f3c7c5f1c4
Center Game: Lanc-Arnold Gambit|e2e4e7e5d2d4e5d4g1f3f8c5c2c3
Center Game: Normal Variation|e2e4e7e5d2d4e5d4d1d4b8c6
Center Game: Paulsen Attack Variation|e2e4e7e5d2d4e5d4d1d4b8c6d4e3
Center Game: Ross Gambit|e2e4e7e5d2d4e5d4f1d3
Center Game: von der Lasa Gambit|e2e4e7e5d2d4e5d4f1c4
Clemenz Opening|h2h3
Creepy Crawly Formation: Classical Defense|h2h3d7d5a2a3e7e5
Czech Defense|e2e4d7d6d2d4g8f6b1c3c7c6
Danish Gambit Accepted|e2e4e7e5d2d4e5d4c2c3d4c3
Danish Gambit Accepted: Svenonius Defense|e2e4e7e5d2d4e5d4c2c3g8e7
Danish Gambit Declined: Sörensen Defense|e2e4e7e5d2d4e5d4c2c3d7d5
Danish Gambit|e2e4e7e5d2d4e5d4c2c3
Dresden Opening: The Goblin|e2e4e7e5g1f3b8c6c2c4g8f6f3e5
Duras Gambit|e2e4f7f5
Dutch Defense|d2d4f7f5 d2d4f7f5c2c4
Dutch Defense: Alapin Variation|d2d4f7f5d1d3
Dutch Defense: Barcza Variation|d2d4f7f5g1f3g8f6c2c3
Dutch Defense: Bellon Gambit|d2d4f7f5c2c4e7e6e2e4
Dutch Defense: Blackburne Variation|d2d4f7f5g2g3g8f6f1g2e7e6g1h3
Dutch Defense: Blackmar's Second Gambit|d2d4f7f5e2e4f5e4b1c3g8f6f2f3
Dutch Defense: Bladel Variation|d2d4f7f5c2c4g7g6b1c3g8h6
Dutch Defense: Classical Variation|d2d4f7f5c2c4e7e6 d2d4f7f5c2c4g8f6g2g3e7e6f1g2
Dutch Defense: Fianchetto Attack|d2d4f7f5g2g3
Dutch Defense: Fianchetto Variation|d2d4f7f5c2c4g8f6g2g3
Dutch Defense: Hevendehl Gambit|d2d4f7f5g2g4e7e5
Dutch Defense: Hopton Attack|d2d4f7f5c1g5
Dutch Defense: Janzen-Korchnoi Gambit|d2d4f7f5h2h3g8f6g2g4
Dutch Defense: Kingfisher Gambit|d2d4f7f5b1c3d7d5e2e4
Dutch Defense: Korchnoi Attack|d2d4f7f5h2h3
Dutch Defense: Krejcik Gambit|d2d4f7f5g2g4
Dutch Defense: Leningrad Variation|d2d4f7f5c2c4g8f6g2g3g7g6
Dutch Defense: Normal Variation|d2d4f7f5c2c4g8f6
Dutch Defense: Omega-Isis Gambit|d2d4f7f5g1f3e7e5
Dutch Defense: Queen's Knight Variation|d2d4f7f5c2c4g8f6b1c3
Dutch Defense: Raphael Variation|d2d4f7f5b1c3
Dutch Defense: Rubinstein Variation|d2d4f7f5c2c4e7e6b1c3
Dutch Defense: Semi-Leningrad Variation|d2d4f7f5g2g3g8f6f1g2g7g6
Dutch Defense: Senechaud Gambit|d2d4f7f5c1f4e7e6g2g4
Dutch Defense: Spielmann Gambit|d2d4f7f5b1c3g8f6g2g4
Dutch Defense: Staunton Gambit Accepted|d2d4f7f5e2e4f5e4
Dutch Defense: Staunton Gambit|d2d4f7f5e2e4 d2d4f7f5e2e4f5e4b1c3g8f6c1g5
Döry Defense|d2d4g8f6g1f3f6e4
East Indian Defense|d2d4g8f6g1f3g7g6
Elephant Gambit|e2e4e7e5g1f3d7d5
Elephant Gambit: Maróczy Gambit|e2e4e7e5g1f3d7d5e4d5f8d6
Elephant Gambit: Paulsen Countergambit|e2e4e7e5g1f3d7d5e4d5e5e4
English Defense|d2d4b7b6 d2d4e7e6c2c4b7b6
English Defense: Eastbourne Gambit|d2d4b7b6c2c4c8b7b1c3e7e5
English Opening|c2c4
English Opening: Achilles-Omega Gambit|c2c4g8f6e2e4
English Opening: Adorjan Defense|c2c4g7g6e2e4e7e5
English Opening: Agincourt Defense|c2c4e7e6 c2c4e7e6g1f3 c2c4e7e6g1f3d7d5
English Opening: Anglo-Dutch Defense|c2c4f7f5
English Opening: Anglo-Grünfeld Defense|c2c4g8f6b1c3d7d5
English Opening: Anglo-Indian Defense|c2c4g8f6
English Opening: Anglo-Lithuanian Variation|c2c4b8c6
English Opening: Anglo-Scandinavian Defense|c2c4d7d5
English Opening: Carls-Bremen System|c2c4e7e5b1c3g8f6g2g3
English Opening: Caro-Kann Defensive System|c2c4c7c6
English Opening: Drill Variation|c2c4e7e5g2g3h7h5
English Opening: Great Snake Variation|c2c4g7g6
English Opening: Jaenisch Gambit|c2c4b7b5
English Opening: King's English Variation|c2c4e7e5 c2c4e7e5b1c3d7d6g1f3
English Opening: Mikenas-Carls Variation|c2c4e7e6b1c3g8f6e2e4 c2c4e7e6b1c3g8f6e2e4b8c6 c2c4e7e6b1c3g8f6e2e4d7d5e4e5
English Opening: Myers Defense|c2c4g7g5
English Opening: Myers Gambit|c2c4g7g5d2d4f8g7
English Opening: Neo-Catalan|c2c4e7e6g1f3d7d5g2g3g8f6
English Opening: Porcupine Variation|c2c4f7f5b1c3g8f6e2e4f5e4g2g4
English Opening: Symmetrical Variation|c2c4c7c5 c2c4c7c5b1c3g8f6g1f3e7e5 c2c4c7c5g1f3
English Opening: The Whale|e2e4e7e5c2c4
English Opening: Wade Gambit|c2c4f7f5g2g4
English Opening: Wing Gambit|c2c4c7c5b2b4
English Opening: Zilbermints Gambit|c2c4g7g5d2d4e7e5
English Orangutan|c2c4g8f6b2b4 c2c4g8f6g1f3g7g6b2b4
Englund Gambit Declined|d2d4e7e5d4d5
Englund Gambit Declined: Diemer Counterattack|d2d4e7e5d4d5f8c5e2e4d8h4
Englund Gambit Declined: Reversed Alekhine|d2d4e7e5g1f3
Englund Gambit Declined: Reversed Brooklyn|d2d4e7e5g1f3e5e4f3g1
Englund Gambit Declined: Reversed French|d2d4e7e5e2e3
Englund Gambit Declined: Reversed Krebs|d2d4e7e5g1f3e5e4
Englund Gambit Declined: Reversed Mokele Mbembe|d2d4e7e5g1f3e5e4f3e5
Englund Gambit|d2d4e7e5
Englund Gambit: Felbecker Gambit|d2d4e7e5d4e5b8c6g1f3f8c5
Englund Gambit: Hartlaub-Charlick Gambit|d2d4e7e5d4e5d7d6
Englund Gambit: Main Line|d2d4e7e5d4e5b8c6g1f3d8e7
Englund Gambit: Mosquito Gambit|d2d4e7e5d4e5d8h4
Englund Gambit: Soller Gambit Deferred|d2d4e7e5d4e5b8c6g1f3f7f6
Englund Gambit: Soller Gambit|d2d4e7e5d4e5f7f6
Englund Gambit: Stockholm Variation|d2d4e7e5d4e5b8c6g1f3d8e7d1d5
Englund Gambit: Zilbermints Gambit|d2d4e7e5d4e5b8c6g1f3g8e7
Four Knights Game|e2e4e7e5g1f3b8c6b1c3g8f6
Four Knights Game: Glek System|e2e4e7e5g1f3b8c6b1c3g8f6g2g3
Four Knights Game: Gunsberg Variation|e2e4e7e5g1f3b8c6b1c3g8f6a2a3
Four Knights Game: Halloween Gambit|e2e4e7e5g1f3b8c6b1c3g8f6f3e5
Four Knights Game: Italian Variation|e2e4e7e5g1f3b8c6f1c4g8f6b1c3
Four Knights Game: Naroditsky Variation|e2e4e7e5g1f3b8c6b1c3g8f6c3d5
Four Knights Game: Scotch Variation|e2e4e7e5g1f3b8c6b1c3g8f6d2d4
Four Knights Game: Spanish Variation|e2e4e7e5g1f3b8c6b1c3g8f6f1b5
French Defense|e2e4e7e6 e2e4e7e6d2d4d7d5
French Defense: Advance Variation|e2e4e7e6d2d4d7d5e4e5 e2e4e7e6d2d4d7d5e4e5c7c5 e2e4e7e6d2d4d7d5e4e5c7c5c2c3
French Defense: Alapin Gambit|e2e4e7e6d2d4d7d5c1e3
French Defense: Baeuerle Gambit|e2e4e7e6d2d4b7b5
French Defense: Banzai-Leong Gambit|e2e4e7e6b2b4
French Defense: Bird Invitation|e2e4e7e6f1b5
French Defense: Carlson Gambit|e2e4e7e6d2d4d7d5g1f3d5e4f3e5
French Defense: Chigorin Variation|e2e4e7e6d1e2
French Defense: Classical Variation|e2e4e7e6d2d4d7d5b1c3g8f6
French Defense: Diemer-Duhm Gambit Accepted|e2e4e7e6d2d4d7d5c2c4d5e4
French Defense: Diemer-Duhm Gambit|e2e4e7e6d2d4d7d5c2c4
French Defense: Exchange Variation|e2e4e7e6d2d4d7d5e4d5 e2e4e7e6d2d4d7d5e4d5e6d5b1c3 e2e4e7e6d2d4d7d5e4d5e6d5g1f3
French Defense: Franco-Hiva Gambit Accepted|e2e4e7e6d2d4f7f5e4f5
French Defense: Franco-Hiva Gambit|e2e4e7e6d2d4f7f5
French Defense: Franco-Sicilian Defense|e2e4e7e6d2d4c7c5
French Defense: Hecht-Reefschläger Variation|e2e4e7e6d2d4d7d5b1c3b8c6
French Defense: Henneberger Variation|e2e4e7e6d2d4d7d5b1c3g8f6c1e3
French Defense: Horwitz Attack|e2e4e7e6b2b3
French Defense: King's Indian Attack|e2e4e7e6d2d3
French Defense: Knight Variation|e2e4e7e6g1f3
French Defense: La Bourdonnais Variation|e2e4e7e6f2f4
French Defense: Marshall Gambit|e2e4e7e6d2d4d7d5b1c3c7c5
French Defense: Mediterranean Defense|e2e4e7e6d2d4g8f6
French Defense: Morphy Gambit|e2e4e7e6d2d4d7d5g1h3
French Defense: Normal Variation|e2e4e7e6d2d4
French Defense: Orthoschnapp Gambit|e2e4e7e6c2c4d7d5c4d5e6d5d1b3
French Defense: Paulsen Variation|e2e4e7e6d2d4d7d5b1c3
French Defense: Pelikan Variation|e2e4e7e6b1c3d7d5f2f4
French Defense: Perseus Gambit|e2e4e7e6d2d4d7d5g1f3
French Defense: Queen's Knight|e2e4e7e6b1c3
French Defense: Rubinstein Variation|e2e4e7e6d2d4d7d5b1c3d5e4
French Defense: Réti-Spielmann Attack|e2e4e7e6g2g3
French Defense: Schlechter Variation|e2e4e7e6d2d4d7d5f1d3
French Defense: St. George Defense|e2e4e7e6d2d4a7a6
French Defense: Steiner Variation|e2e4e7e6c2c4
French Defense: Steinitz Attack|e2e4e7e6e4e5
French Defense: Tarrasch Variation|e2e4e7e6d2d4d7d5b1d2
French Defense: Two Knights Variation|e2e4e7e6g1f3d7d5b1c3
French Defense: Winawer Variation|e2e4e7e6d2d4d7d5b1c3f8b4
French Defense: Wing Gambit|e2e4e7e6g1f3d7d5e4e5c7c5b2b4
Fried Fox Defense|e2e4f7f6d2d4e8f7
Global Opening|h2h3e7e5a2a3
Goldsmith Defense|e2e4h7h5
Goldsmith Defense: Picklepuss Defense|e2e4h7h5d2d4g8f6
Grob Opening|g2g4
Grob Opening: Alessi Gambit|g2g4f7f5
Grob Opening: Double Grob|g2g4g7g5
Grob Opening: Grob Gambit Declined|g2g4d7d5f1g2c7c6
Grob Opening: Grob Gambit|g2g4d7d5f1g2
Grob Opening: Keene Defense|g2g4d7d5h2h3e7e5f1g2c7c6
Grob Opening: London Defense|g2g4e7e5h2h3b8c6
Grob Opening: Romford Countergambit|g2g4d7d5f1g2c8g4c2c4d5d4
Grob Opening: Zilbermints Gambit|g2g4d7d5e2e4d5e4b1c3
Grünfeld Defense|d2d4g8f6c2c4g7g6b1c3d7d5
Grünfeld Defense: Brinckmann Attack|d2d4g8f6c2c4g7g6b1c3d7d5c1f4
Grünfeld Defense: Gibbon Gambit|d2d4g8f6c2c4g7g6b1c3d7d5g2g4
Grünfeld Defense: Lutikov Variation|d2d4g8f6c2c4g7g6b1c3d7d5f2f3
Grünfeld Defense: Stockholm Variation|d2d4g8f6c2c4g7g6b1c3d7d5c1g5
Grünfeld Defense: Three Knights Variation|d2d4g8f6c2c4g7g6b1c3d7d5g1f3
Grünfeld Defense: Zaitsev Gambit|d2d4g8f6c2c4g7g6b1c3d7d5h2h4
Gunderam Defense|e2e4e7e5g1f3d8e7
Hippopotamus Defense|e2e4g8h6 e2e4g8h6d2d4g7g6c2c4f7f6
Horwitz Defense|d2d4e7e6
Horwitz Defense: Zilbermints Gambit|d2d4e7e6c2c4e6e5
Hungarian Opening|g2g3
Hungarian Opening: Bücker Gambit|g2g3d7d5f1g2e7e5b2b4
Hungarian Opening: Catalan Formation|g2g3d7d5f1g2e7e6
Hungarian Opening: Dutch Defense|g2g3f7f5
Hungarian Opening: Indian Defense|g2g3g8f6
Hungarian Opening: Myers Defense|g2g3g7g5
Hungarian Opening: Pachman Gambit|g2g3f7f5e2e4f5e4d1h5g7g6
Hungarian Opening: Reversed Alekhine|g2g3e7e5g1f3
Hungarian Opening: Reversed Modern Defense|g2g3d7d5f1g2c7c5
Hungarian Opening: Reversed Norwegian Defense|g2g3e7e5g1f3e5e4f3h4
Hungarian Opening: Sicilian Invitation|g2g3c7c5
Hungarian Opening: Slav Formation|g2g3d7d5f1g2c7c6
Hungarian Opening: Symmetrical Variation|g2g3g7g6
Hungarian Opening: Van Kuijk Gambit|g2g3h7h5g1f3h5h4
Hungarian Opening: Wiedenhagen-Beta Gambit|g2g3d7d5g1f3g7g5
Hungarian Opening: Winterberg Gambit|g2g3d7d5f1g2e7e5c2c4d5c4b2b3
Indian Defense|d2d4g8f6 d2d4g8f6c2c4e7e6d1b3
Indian Defense: Accelerated London System|d2d4g8f6c1f4
Indian Defense: Anti-Nimzo-Indian|d2d4g8f6c2c4e7e6g1f3
Indian Defense: Budapest Gambit Accepted|d2d4g8f6c2c4e7e5d4e5
Indian Defense: Budapest Gambit|d2d4g8f6c2c4e7e5
Indian Defense: Czech-Indian|d2d4g8f6g1f3c7c6
Indian Defense: Devin Gambit|d2d4g8f6c2c4e7e6g2g4
Indian Defense: Dzindzi-Indian Defense|d2d4g8f6c2c4e7e6g1f3a7a6
Indian Defense: Döry Indian|d2d4g8f6c2c4e7e6g1f3f6e4
Indian Defense: Gedult Attack|d2d4g8f6f2f3d7d5g2g4
Indian Defense: Gibbins-Weidenhagen Gambit Accepted|d2d4g8f6g2g4f6g4
Indian Defense: Gibbins-Weidenhagen Gambit|d2d4g8f6g2g4
Indian Defense: Knights Variation|d2d4g8f6g1f3
Indian Defense: Lazard Gambit|d2d4g8f6b1d2e7e5
Indian Defense: London System|d2d4g8f6g1f3e7e6c1f4
Indian Defense: Maddigan Gambit|d2d4g8f6b1c3e7e5
Indian Defense: Medusa Gambit|d2d4g8f6c2c4g7g5
Indian Defense: Normal Variation|d2d4g8f6c2c4
Indian Defense: Omega Gambit|d2d4g8f6e2e4
Indian Defense: Pawn Push Variation|d2d4g8f6d4d5
Indian Defense: Polish Variation|d2d4g8f6g1f3b7b5
Indian Defense: Przepiorka Variation|d2d4g8f6g1f3g7g6g2g3
Indian Defense: Pseudo-Benko|d2d4g8f6g1f3c7c5d4d5b7b5
Indian Defense: Pyrenees Gambit|d2d4g8f6c2c4b7b5
Indian Defense: Reversed Chigorin Defense|d2d4g8f6b1c3c7c5
Indian Defense: Schnepper Gambit|d2d4g8f6g1f3b7b6c2c3e7e5
Indian Defense: Seirawan Attack|d2d4g8f6c2c4e7e6c1g5
Indian Defense: Spielmann-Indian|d2d4g8f6g1f3c7c5
Indian Defense: Tartakower Attack|d2d4g8f6g2g3
Indian Defense: Wade-Tartakower Defense|d2d4g8f6g1f3d7d6
Indian Defense: West Indian Defense|d2d4g8f6c2c4g7g6
Irish Gambit|e2e4e7e5g1f3b8c6f3e5
Italian Game|e2e4e7e5g1f3b8c6f1c4
Italian Game: Anti-Fried Liver Defense|e2e4e7e5g1f3b8c6f1c4h7h6
Italian Game: Blackburne-Kostić Gambit|e2e4e7e5g1f3b8c6f1c4c6d4
Italian Game: Classical Variation|e2e4e7e5g1f3b8c6f1c4f8c5c2c3
Italian Game: Evans Gambit|e2e4e7e5g1f3b8c6f1c4f8c5b2b4
Italian Game: Giuoco Pianissimo|e2e4e7e5g1f3b8c6f1c4f8c5d2d3
Italian Game: Giuoco Piano|e2e4e7e5g1f3b8c6f1c4f8c5
Italian Game: Hungarian Defense|e2e4e7e5g1f3b8c6f1c4f8e7
Italian Game: Jerome Gambit|e2e4e7e5g1f3b8c6f1c4f8c5c4f7
Italian Game: Paris Defense|e2e4e7e5g1f3b8c6f1c4d7d6
Italian Game: Rosentreter Gambit|e2e4e7e5g1f3b8c6f1c4f8c5d2d4
Italian Game: Rousseau Gambit|e2e4e7e5g1f3b8c6f1c4f7f5
Italian Game: Two Knights Defense|e2e4e7e5g1f3b8c6f1c4g8f6
Kangaroo Defense|d2d4e7e6c2c4f8b4
King's Gambit Accepted|e2e4e7e5f2f4e5f4
King's Gambit Accepted: Basman Gambit|e2e4e7e5f2f4e5f4d1e2
King's Gambit Accepted: Becker Defense|e2e4e7e5f2f4e5f4g1f3h7h6
King's Gambit Accepted: Bishop's Gambit|e2e4e7e5f2f4e5f4f1c4
King's Gambit Accepted: Bonsch-Osmolovsky Variation|e2e4e7e5f2f4e5f4g1f3g8e7
King's Gambit Accepted: Breyer Gambit|e2e4e7e5f2f4e5f4d1f3
King's Gambit Accepted: Carrera Gambit|e2e4e7e5f2f4e5f4d1h5
King's Gambit Accepted: Cunningham Defense|e2e4e7e5f2f4e5f4g1f3f8e7
King's Gambit Accepted: Dodo Variation|e2e4e7e5f2f4e5f4d1g4
King's Gambit Accepted: Eisenberg Variation|e2e4e7e5f2f4e5f4g1h3
King's Gambit Accepted: Fischer Defense|e2e4e7e5f2f4e5f4g1f3d7d6
King's Gambit Accepted: Gaga Gambit|e2e4e7e5f2f4e5f4g2g3
King's Gambit Accepted: Gianutio Countergambit|e2e4e7e5f2f4e5f4g1f3f7f5
King's Gambit Accepted: King's Knight's Gambit|e2e4e7e5f2f4e5f4g1f3 e2e4e7e5f2f4e5f4g1f3g7g5 e2e4e7e5f2f4e5f4g1f3g7g5f1c4 e2e4e7e5f2f4e5f4g1f3g7g5h2h4
King's Gambit Accepted: MacLeod Defense|e2e4e7e5f2f4e5f4g1f3b8c6
King's Gambit Accepted: Mason-Keres Gambit|e2e4e7e5f2f4e5f4b1c3
King's Gambit Accepted: Modern Defense|e2e4e7e5f2f4e5f4g1f3d7d5 e2e4e7e5f2f4e5f4g1f3d7d5e4d5
King's Gambit Accepted: Orsini Gambit|e2e4e7e5f2f4e5f4b2b3
King's Gambit Accepted: Paris Gambit|e2e4e7e5f2f4e5f4g1e2
King's Gambit Accepted: Quaade Gambit|e2e4e7e5f2f4e5f4g1f3g7g5b1c3
King's Gambit Accepted: Rosentreter Gambit|e2e4e7e5f2f4e5f4g1f3g7g5d2d4
King's Gambit Accepted: Schallopp Defense|e2e4e7e5f2f4e5f4g1f3g8f6
King's Gambit Accepted: Stamma Gambit|e2e4e7e5f2f4e5f4h2h4
King's Gambit Accepted: Tartakower Gambit|e2e4e7e5f2f4e5f4f1e2
King's Gambit Accepted: Tumbleweed|e2e4e7e5f2f4e5f4e1f2
King's Gambit Accepted: Villemson Gambit|e2e4e7e5f2f4e5f4d2d4
King's Gambit Accepted: Wagenbach Defense|e2e4e7e5f2f4e5f4g1f3h7h5
King's Gambit Declined: Classical Variation|e2e4e7e5f2f4f8c5 e2e4e7e5f2f4f8c5g1f3d7d6c2c3
King's Gambit Declined: Falkbeer Countergambit Accepted|e2e4e7e5f2f4d7d5e4d5
King's Gambit Declined: Falkbeer Countergambit|e2e4e7e5f2f4d7d5
King's Gambit Declined: Keene Defense|e2e4e7e5f2f4d8h4g2g3h4e7
King's Gambit Declined: Keene's Defense|e2e4e7e5f2f4d8h4 e2e4e7e5f2f4d8h4g2g3
King's Gambit Declined: Mafia Defense|e2e4c7c5f2f4e7e5
King's Gambit Declined: Miles Defense|e2e4e7e5f2f4b8c6g1f3f7f5
King's Gambit Declined: Norwalde Variation|e2e4e7e5f2f4d8f6
King's Gambit Declined: Panteldakis Countergambit|e2e4e7e5f2f4f7f5
King's Gambit Declined: Petrov's Defense|e2e4e7e5f2f4g8f6
King's Gambit Declined: Queen's Knight Defense|e2e4e7e5f2f4b8c6
King's Gambit Declined: Senechaud Countergambit|e2e4e7e5f2f4f8c5g1f3g7g5
King's Gambit Declined: Soller-Zilbermints Gambit|e2e4e7e5f2f4f7f6f4e5b8c6
King's Gambit Declined: Zilbermints Double Countergambit|e2e4e7e5f2f4g7g5
King's Gambit Declined: Zilbermints Double Gambit|e2e4e7e5f2f4b8c6g1f3g7g5
King's Gambit|e2e4e7e5f2f4
King's Indian Attack|g1f3d7d5g2g3 g1f3g8f6g2g3d7d5
King's Indian Attack: Double Fianchetto|g1f3d7d5g2g3g7g6
King's Indian Attack: French Variation|g1f3d7d5g2g3c7c5f1g2b8c6
King's Indian Attack: Keres Variation|g1f3d7d5g2g3c8g4 g1f3d7d5g2g3c8g4f1g2b8d7
King's Indian Attack: Omega-Delta Gambit|g1f3d7d5g2g3e7e5
King's Indian Attack: Sicilian Variation|g1f3d7d5g2g3c7c5 g1f3d7d5g2g3c7c5f1g2
King's Indian Attack: Smyslov Variation|g1f3g8f6g2g3g7g6b2b4
King's Indian Attack: Spassky Variation|g1f3g8f6g2g3b7b5
King's Indian Attack: Symmetrical Defense|g1f3g8f6g2g3g7g6
King's Indian Defense|d2d4g8f6c2c4g7g6b1c3
King's Indian Defense: Fianchetto Variation|d2d4g8f6c2c4g7g6g1f3f8g7g2g3
King's Indian Defense: Normal Variation|d2d4g8f6c2c4g7g6b1c3f8g7e2e4
King's Indian Defense: Santasiere Variation|d2d4g8f6c2c4g7g6g1f3f8g7b2b4
King's Knight Opening|e2e4e7e5g1f3
King's Knight Opening: Konstantinopolsky|e2e4e7e5g1f3b8c6g2g3
King's Knight Opening: Normal Variation|e2e4e7e5g1f3b8c6
King's Pawn Game|e2e4 e2e4e7e5
King's Pawn Game: Alapin Opening|e2e4e7e5g1e2
King's Pawn Game: Bavarian Gambit|e2e4e7e5c2c4d7d5
King's Pawn Game: Beyer Gambit|e2e4e7e5d2d4d7d5
King's Pawn Game: Busch-Gass Gambit|e2e4e7e5g1f3f8c5
King's Pawn Game: Damiano Defense|e2e4e7e5g1f3f7f6
King's Pawn Game: Dresden Opening|e2e4e7e5g1f3b8c6c2c4
King's Pawn Game: Gunderam Gambit|e2e4e7e5g1f3c7c6
King's Pawn Game: King's Head Opening|e2e4e7e5f2f3 e2e4e7e5f2f3g8f6b1c3
King's Pawn Game: La Bourdonnais Gambit|e2e4e7e5g1f3d8f6f1c4f6g6e1g1
King's Pawn Game: Leonardis Variation|e2e4e7e5d2d3
King's Pawn Game: MacLeod Attack|e2e4e7e5c2c3
King's Pawn Game: Maróczy Defense|e2e4d7d6d2d4e7e5
King's Pawn Game: McConnell Defense|e2e4e7e5g1f3d8f6
King's Pawn Game: Mengarini's Opening|e2e4e7e5a2a3
King's Pawn Game: Napoleon Attack|e2e4e7e5d1f3
King's Pawn Game: Pachman Wing Gambit|e2e4e7e5g1f3b8c6b2b4
King's Pawn Game: Philidor Gambit|e2e4e7e5d2d4d7d6d4e5c8d7
King's Pawn Game: Schulze-Müller Gambit|e2e4e7e5g1f3b8c6f3e5c6e5d2d4
King's Pawn Game: Tayler Opening|e2e4e7e5g1f3b8c6f1e2 e2e4e7e5g1f3b8c6f1e2g8f6d2d4
King's Pawn Game: Tortoise Opening|e2e4e7e5f1d3
King's Pawn Game: Wayward Queen Attack|e2e4e7e5d1h5
King's Pawn Opening|e2e4e7e5b2b3
King's Pawn Opening: Speers|e2e4e7e5d1g4g8f6g4f5
Kádas Opening|h2h4
Kádas Opening: Beginner's Trap|h2h4d7d5h1h3
Kádas Opening: Koola-Koola Variation|h2h4a7a5
Kádas Opening: Kádas Gambit|h2h4c7c5b2b4 h2h4d7d5d2d4c7c5g1f3c5d4c2c3 h2h4e7e5d2d4e5d4c2c3
Kádas Opening: Myers Variation|h2h4d7d5d2d4c7c5e2e4
Kádas Opening: Schneider Gambit|h2h4g7g5
Kádas Opening: Steinbok Gambit|h2h4f7f5e2e4f5e4d2d3
Lasker Simul Special|g2g3h7h5
Latvian Gambit Accepted|e2e4e7e5g1f3f7f5e4f5
Latvian Gambit Accepted: Foltys-Leonhardt Variation|e2e4e7e5g1f3f7f5f3e5d8f6e5c4
Latvian Gambit Accepted: Main Line|e2e4e7e5g1f3f7f5f3e5d8f6d2d4
Latvian Gambit|e2e4e7e5g1f3f7f5
Latvian Gambit: Clam Gambit|e2e4e7e5g1f3b8c6d2d3f7f5e4f5
Latvian Gambit: Diepstraten Countergambit|e2e4e7e5g1f3f7f5c2c4
Latvian Gambit: Fraser Defense|e2e4e7e5g1f3f7f5f3e5b8c6
Latvian Gambit: Greco Variation|e2e4e7e5g1f3f7f5f3e5d8e7
Latvian Gambit: Lobster Gambit|e2e4e7e5g1f3f7f5g2g4
Latvian Gambit: Mason Countergambit|e2e4e7e5g1f3f7f5d2d4
Latvian Gambit: Mayet Attack|e2e4e7e5g1f3f7f5f1c4
Latvian Gambit: Mlotkowski Variation|e2e4e7e5g1f3f7f5b1c3
Latvian Gambit: Senechaud Gambit|e2e4e7e5g1f3f7f5b2b4
Lemming Defense|e2e4b8a6
Lion Defense|e2e4d7d6d2d4g8f6b1c3b8d7
Lion Defense: Anti-Philidor|e2e4d7d6d2d4g8f6b1c3b8d7f2f4
Lion Defense: Bayonet Attack|e2e4d7d6d2d4g8f6b1c3b8d7g2g4
Lion Defense: Lion's Jaw|e2e4d7d6d2d4g8f6f2f3
London System|d2d4g8f6g1f3g7g6c1f4 d2d4g8f6g1f3g7g6c1f4f8g7e2e3
Mexican Defense|d2d4g8f6c2c4b8c6
Mexican Defense: Horsefly Gambit|d2d4g8f6c2c4b8c6d4d5c6e5f2f4
Mieses Opening|d2d3
Mieses Opening: Reversed Rat|d2d3e7e5
Mieses Opening: Venezolana Variation|d2d3c7c5b1c3b8c6g2g3
Mikenas Defense|d2d4b8c6
Mikenas Defense: Cannstatter Variation|d2d4b8c6c2c4e7e5d4d5c6d4
Mikenas Defense: Lithuanian Variation|d2d4b8c6c2c4e7e5d4d5c6e7
Modern Defense|d2d4g7g6c2c4f8g7b1c3d7d6 e2e4g7g6 e2e4g7g6d2d4f8g7
Modern Defense: Averbakh System|d2d4g7g6c2c4f8g7b1c3d7d6e2e4
Modern Defense: Bishop Attack|e2e4g7g6d2d4f8g7f1c4
Modern Defense: Fianchetto Gambit|e2e4g7g6d2d4f7f5
Modern Defense: Geller's System|e2e4g7g6d2d4f8g7g1f3d7d6c2c3
Modern Defense: Modern Pterodactyl|e2e4g7g6d2d4f8g7b1c3c7c5
Modern Defense: Neo-Modern Defense|d2d4g7g6c2c4f8g7e2e4e7e5
Modern Defense: Norwegian Defense|e2e4g7g6d2d4g8f6
Modern Defense: Pseudo-Austrian Attack|e2e4g7g6d2d4f8g7b1c3d7d6f2f4
Modern Defense: Standard Defense|e2e4g7g6d2d4f8g7b1c3d7d6
Modern Defense: Standard Line|e2e4g7g6d2d4f8g7b1c3
Modern Defense: Three Pawns Attack|e2e4g7g6d2d4f8g7f2f4
Modern Defense: Two Knights Variation|e2e4g7g6d2d4f8g7b1c3d7d6g1f3
Modern Defense: Westermann Gambit|e2e4g7g6d2d4f8g7c1d2
Modern Defense: Wind Gambit|e2e4g7g6d2d4f8g7f1d3
Montevideo Defense|d2d4b8c6d4d5c6b8
Neo-Grünfeld Defense: Goglidze Attack|d2d4g8f6c2c4g7g6f2f3d7d5
Neo-Grünfeld Defense: with Nf3|d2d4g8f6c2c4g7g6g1f3d7d5
Neo-Grünfeld Defense: with g3|d2d4g8f6c2c4g7g6g2g3d7d5
Nimzo-Indian Defense|d2d4g8f6c2c4e7e6b1c3f8b4
Nimzo-Indian Defense: Classical Variation|d2d4g8f6c2c4e7e6b1c3f8b4d1c2
Nimzo-Indian Defense: Dilworth Gambit|d2d4g8f6c2c4e7e6b1c3f8b4e2e4
Nimzo-Indian Defense: Kmoch Variation|d2d4g8f6c2c4e7e6b1c3f8b4f2f3
Nimzo-Indian Defense: Leningrad Variation|d2d4g8f6c2c4e7e6b1c3f8b4c1g5
Nimzo-Indian Defense: Mikenas Attack|d2d4g8f6c2c4e7e6b1c3f8b4d1d3
Nimzo-Indian Defense: Romanishin Variation|d2d4g8f6c2c4e7e6b1c3f8b4g2g3
Nimzo-Indian Defense: Rubinstein System|d2d4g8f6c2c4e7e6b1c3f8b4e2e3
Nimzo-Indian Defense: Spielmann Variation|d2d4g8f6c2c4e7e6b1c3f8b4d1b3
Nimzo-Indian Defense: Sämisch Variation|d2d4g8f6c2c4e7e6b1c3f8b4a2a3
Nimzo-Indian Defense: Three Knights Variation|d2d4g8f6c2c4e7e6b1c3f8b4g1f3
Nimzo-Larsen Attack|b2b3
Nimzo-Larsen Attack: Classical Variation|b2b3d7d5 g1f3d7d5b2b3
Nimzo-Larsen Attack: Dutch Variation|b2b3f7f5
Nimzo-Larsen Attack: English Variation|b2b3c7c5
Nimzo-Larsen Attack: Graz Attack|b2b3d7d5c1a3
Nimzo-Larsen Attack: Indian Variation|b2b3g8f6
Nimzo-Larsen Attack: Modern Variation|b2b3e7e5 b2b3e7e5c1b2b8c6 b2b3e7e5c1b2b8c6c2c4g8f6 b2b3e7e5c1b2b8c6e2e3
Nimzo-Larsen Attack: Norfolk Gambit|g1f3d7d5b2b3c7c5e2e4 g1f3d7d5b2b3g8f6c1b2c7c5e2e4
Nimzo-Larsen Attack: Pachman Gambit|b2b3e7e5c1b2b8c6f2f4
Nimzo-Larsen Attack: Polish Variation|b2b3b7b5
Nimzo-Larsen Attack: Ringelbach Gambit|b2b3f7f5c1b2e7e6e2e4
Nimzo-Larsen Attack: Symmetrical Variation|b2b3b7b6
Nimzowitsch Defense|e2e4b8c6 e2e4b8c6d2d4
Nimzowitsch Defense: Breyer Variation|e2e4b8c6b1c3g8f6d2d4e7e5
Nimzowitsch Defense: Colorado Countergambit Accepted|e2e4b8c6g1f3f7f5e4f5
Nimzowitsch Defense: Colorado Countergambit|e2e4b8c6g1f3f7f5
Nimzowitsch Defense: Declined Variation|e2e4b8c6g1f3
Nimzowitsch Defense: El Columpio Defense|e2e4b8c6g1f3g8f6e4e5f6g4
Nimzowitsch Defense: Franco-Nimzowitsch Variation|e2e4b8c6g1f3e7e6
Nimzowitsch Defense: French Connection|e2e4b8c6b1c3e7e6
Nimzowitsch Defense: Hornung Gambit|e2e4b8c6d2d4d7d5c1e3
Nimzowitsch Defense: Kennedy Variation|e2e4b8c6d2d4e7e5
Nimzowitsch Defense: Mikenas Variation|e2e4b8c6d2d4d7d6
Nimzowitsch Defense: Neo-Mongoloid Defense|e2e4b8c6d2d4f7f6
Nimzowitsch Defense: Pirc Connection|e2e4b8c6b1c3g7g6
Nimzowitsch Defense: Pseudo-Spanish Variation|e2e4b8c6f1b5
Nimzowitsch Defense: Scandinavian Variation|e2e4b8c6d2d4d7d5
Nimzowitsch Defense: Wheeler Gambit|e2e4b8c6b2b4
Nimzowitsch Defense: Williams Variation|e2e4b8c6g1f3d7d6
Nimzowitsch Defense: Woodchuck Variation|e2e4b8c6d2d4a7a6
Old Indian Defense|d2d4d7d6c2c4 d2d4g8f6c2c4d7d6
Old Indian Defense: Aged Gibbon Gambit|d2d4g8f6c2c4d7d6g2g4
Old Indian Defense: Janowski Variation|d2d4g8f6c2c4d7d6b1c3c8f5
Old Indian Defense: Tartakower-Indian|d2d4g8f6c2c4d7d6g1f3c8g4
Old Indian Defense: Two Knights Variation|d2d4g8f6c2c4d7d6b1c3e7e5g1f3
Old Indian Defense: Ukrainian Variation|d2d4g8f6c2c4d7d6b1c3e7e5
Owen Defense|e2e4b7b6
Owen Defense: Guatemala Defense|e2e4b7b6d2d4c8a6
Owen Defense: Hekili-Loa Gambit|e2e4b7b6d2d4c7c5d4c5b8c6
Owen Defense: Naselwaus Gambit|e2e4b7b6d2d4c8b7c1g5
Owen Defense: Smith Gambit|e2e4b7b6d2d4c8b7g1f3
Owen Defense: Unicorn Variation|e2e4f7f6d2d4b7b6c2c4c8b7
Owen Defense: Wind Gambit|e2e4b7b6d2d4c8b7f2f3e7e5
Paleface Attack|d2d4g8f6f2f3
Petrov's Defense|e2e4e7e5g1f3g8f6 e2e4e7e5g1f3g8f6f3e5 e2e4e7e5g1f3g8f6f3e5d7d6 e2e4e7e5g1f3g8f6f3e5d7d6e5f3
Petrov's Defense: Cochrane Gambit|e2e4e7e5g1f3g8f6f3e5d7d6e5f7
Petrov's Defense: Damiano Variation|e2e4e7e5g1f3g8f6f3e5f6e4
Petrov's Defense: Italian Variation|e2e4e7e5g1f3g8f6f1c4
Petrov's Defense: Karklins-Martinovsky Variation|e2e4e7e5g1f3g8f6f3e5d7d6e5d3
Petrov's Defense: Modern Attack|e2e4e7e5g1f3g8f6d2d4 e2e4e7e5g1f3g8f6d2d4e5d4
Petrov's Defense: Moody Gambit|e2e4e7e5g1f3g8f6d1e2b8c6d2d4
Petrov's Defense: Paulsen Attack|e2e4e7e5g1f3g8f6f3e5d7d6e5c4
Petrov's Defense: Stafford Gambit|e2e4e7e5g1f3g8f6f3e5b8c6
Petrov's Defense: Three Knights Game|e2e4e7e5g1f3g8f6b1c3
Philidor Defense|e2e4e7e5g1f3d7d6 e2e4e7e5g1f3d7d6d2d4 e2e4e7e5g1f3d7d6f1c4 e2e4e7e5g1f3d7d6f1c4f8e7
Philidor Defense: Bird Gambit|e2e4e7e5g1f3d7d6d2d4e5d4c2c3
Philidor Defense: Exchange Variation|e2e4e7e5g1f3d7d6d2d4e5d4 e2e4e7e5g1f3d7d6d2d4e5d4f3d4
Philidor Defense: Hanham Variation|e2e4e7e5g1f3d7d6d2d4b8d7
Philidor Defense: Lopez Countergambit|e2e4e7e5g1f3d7d6f1c4f7f5
Philidor Defense: Morphy Gambit|e2e4e7e5g1f3d7d6d2d4e5d4f1c4
Philidor Defense: Nimzowitsch Variation|e2e4e7e5g1f3d7d6d2d4g8f6 e2e4e7e5g1f3d7d6d2d4g8f6d4e5
Philidor Defense: Philidor Countergambit|e2e4e7e5g1f3d7d6d2d4f7f5
Philidor Defense: Philidor Gambit|e2e4e7e5g1f3d7d6d2d4c8d7
Philidor Defense: Steinitz Variation|e2e4e7e5g1f3d7d6f1c4f8e7c2c3
Pirc Defense|e2e4d7d6 e2e4d7d6d2d4 e2e4d7d6d2d4g8f6 e2e4d7d6d2d4g8f6b1c3g7g6
Pirc Defense: Austrian Attack|e2e4d7d6d2d4g8f6b1c3g7g6f2f4
Pirc Defense: Byrne Variation|e2e4d7d6d2d4g8f6b1c3g7g6c1g5
Pirc Defense: Classical Variation|e2e4d7d6d2d4g8f6b1c3g7g6g1f3
Pirc Defense: Kholmov System|e2e4d7d6d2d4g8f6b1c3g7g6f1c4
Pirc Defense: Roscher Gambit|e2e4d7d6d2d4g8f6g1f3
Pirc Defense: Sveshnikov System|e2e4d7d6d2d4g8f6b1c3g7g6g2g3
Polish Defense|d2d4b7b5
Polish Defense: Spassky Gambit Accepted|d2d4b7b5e2e4c8b7f1b5
Polish Opening|b2b4
Polish Opening: Baltic Defense|b2b4d7d5c1b2c8f5
Polish Opening: Birmingham Gambit|b2b4c7c5
Polish Opening: Bugayev Advance Variation|b2b4e7e5c1b2f7f6b4b5
Polish Opening: Bugayev Attack|b2b4e7e5a2a3
Polish Opening: Czech Defense|b2b4e7e5c1b2d7d6
Polish Opening: Dutch Defense|b2b4f7f5
Polish Opening: German Defense|b2b4d7d5c1b2d8d6
Polish Opening: Grigorian Variation|b2b4b8c6
Polish Opening: Karniewski Variation|b2b4g8h6
Polish Opening: King's Indian Variation|b2b4g8f6c1b2g7g6
Polish Opening: Myers Variation|b2b4d7d5c1b2c7c6a2a4
Polish Opening: Outflank Variation|b2b4c7c6
Polish Opening: Queen's Indian Variation|b2b4e7e6c1b2g8f6b4b5b7b6
Polish Opening: Queenside Defense|b2b4e7e6c1b2g8f6b4b5a7a6
Polish Opening: Schiffler-Sokolsky Variation|b2b4e7e6c1b2g8f6b4b5d7d5e2e3
Polish Opening: Schuehler Gambit|b2b4c7c6c1b2a7a5b4b5c6b5e2e4
Polish Opening: Symmetrical Variation|b2b4b7b5
Polish Opening: Tartakower Gambit|b2b4e7e5c1b2f7f6e2e4
Polish Opening: Wolferts Gambit|b2b4e7e5c1b2c7c5
Polish Opening: Zukertort System|g1f3g8f6b2b4g7g6c1b2
Ponziani Opening|e2e4e7e5g1f3b8c6c2c3
Ponziani Opening: Jaenisch Counterattack|e2e4e7e5g1f3b8c6c2c3g8f6 e2e4e7e5g1f3b8c6c2c3g8f6d2d3
Ponziani Opening: Neumann Gambit|e2e4e7e5g1f3b8c6c2c3g8f6f1c4
Ponziani Opening: Ponziani Countergambit|e2e4e7e5g1f3b8c6c2c3f7f5
Ponziani Opening: Romanishin Variation|e2e4e7e5g1f3b8c6c2c3f8e7
Ponziani Opening: Réti Variation|e2e4e7e5g1f3b8c6c2c3g8e7
Ponziani Opening: Spanish Variation|e2e4e7e5g1f3b8c6c2c3d7d5f1b5
Portuguese Opening|e2e4e7e5f1b5
Portuguese Opening: Miguel Gambit|e2e4e7e5f1b5f8c5b2b4
Portuguese Opening: Portuguese Gambit|e2e4e7e5f1b5g8f6d2d4
Pseudo Queen's Indian Defense|d2d4g8f6g1f3b7b6
Queen's Gambit Accepted|d2d4d7d5c2c4d5c4 d2d4d7d5c2c4d5c4g1f3g8f6
Queen's Gambit Accepted: Accelerated Mannheim Variation|d2d4d7d5c2c4d5c4d1a4
Queen's Gambit Accepted: Alekhine Defense|d2d4d7d5c2c4d5c4g1f3a7a6
Queen's Gambit Accepted: Godes Variation|d2d4d7d5c2c4d5c4g1f3b8d7
Queen's Gambit Accepted: Gunsberg Defense|d2d4d7d5c2c4d5c4g1f3c7c5
Queen's Gambit Accepted: Mannheim Variation|d2d4d7d5c2c4d5c4g1f3g8f6d1a4
Queen's Gambit Accepted: Normal Variation|d2d4d7d5c2c4d5c4g1f3 d2d4d7d5c2c4d5c4g1f3g8f6e2e3
Queen's Gambit Accepted: Old Variation|d2d4d7d5c2c4d5c4e2e3
Queen's Gambit Accepted: Rosenthal Variation|d2d4d7d5c2c4d5c4g1f3e7e6
Queen's Gambit Accepted: Saduleto Variation|d2d4d7d5c2c4d5c4e2e4
Queen's Gambit Accepted: Schwartz Defense|d2d4d7d5c2c4d5c4e2e4f7f5
Queen's Gambit Accepted: Showalter Variation|d2d4d7d5c2c4d5c4g1f3g8f6b1c3
Queen's Gambit Accepted: Slav Gambit|d2d4d7d5c2c4d5c4g1f3b7b5
Queen's Gambit Declined|d2d4d7d5c2c4e7e6
Queen's Gambit Declined: Alapin Variation|d2d4e7e6c2c4b7b6b1c3d7d5
Queen's Gambit Declined: Albin Countergambit|d2d4d7d5c2c4e7e5
Queen's Gambit Declined: Austrian Defense|d2d4d7d5c2c4c7c5
Queen's Gambit Declined: Baltic Defense|d2d4d7d5c2c4c8f5
Queen's Gambit Declined: Charousek Variation|d2d4d7d5c2c4e7e6b1c3f8e7
Queen's Gambit Declined: Chigorin Defense|d2d4d7d5c2c4b8c6 d2d4d7d5c2c4b8c6b1c3 d2d4d7d5c2c4b8c6b1c3d5c4
Queen's Gambit Declined: Exchange Variation|d2d4g8f6c2c4e7e6b1c3d7d5c4d5
Queen's Gambit Declined: Harrwitz Attack|d2d4d7d5c2c4e7e6b1c3g8f6c1f4
Queen's Gambit Declined: Janowski Variation|d2d4d7d5c2c4e7e6b1c3a7a6
Queen's Gambit Declined: Marshall Defense|d2d4d7d5c2c4g8f6
Queen's Gambit Declined: Modern Variation|d2d4d7d5c2c4e7e6b1c3g8f6c1g5
Queen's Gambit Declined: Normal Defense|d2d4d7d5c2c4e7e6b1c3g8f6
Queen's Gambit Declined: Queen's Knight Variation|d2d4d7d5c2c4e7e6b1c3
Queen's Gambit Declined: Three Knights Variation|d2d4g8f6c2c4e7e6g1f3d7d5b1c3
Queen's Gambit Declined: Traditional Variation|d2d4g8f6c2c4e7e6g1f3d7d5c1g5
Queen's Gambit Declined: Zilbermints Gambit|d2d4d7d5c2c4b7b5
Queen's Gambit|d2d4d7d5c2c4
Queen's Indian Accelerated|d2d4g8f6c2c4b7b6
Queen's Indian Defense|d2d4g8f6c2c4e7e6g1f3b7b6
Queen's Indian Defense: Fianchetto Variation|d2d4g8f6c2c4e7e6g1f3b7b6g2g3
Queen's Indian Defense: Kasparov Variation|d2d4g8f6c2c4e7e6g1f3b7b6b1c3
Queen's Indian Defense: Miles Variation|d2d4g8f6c2c4e7e6g1f3b7b6c1f4
Queen's Indian Defense: Petrosian Variation|d2d4g8f6c2c4e7e6g1f3b7b6a2a3
Queen's Indian Defense: Spassky System|d2d4g8f6c2c4e7e6g1f3b7b6e2e3
Queen's Pawn Game|d2d4 d2d4d7d5 d2d4d7d5e2e3 d2d4d7d5e2e3g8f6 d2d4d7d6
Queen's Pawn Game: Accelerated London System|d2d4d7d5c1f4
Queen's Pawn Game: Anglo-Slav Opening|d2d4c7c6c2c4d7d6
Queen's Pawn Game: Anti-Torre|g1f3d7d5d2d4c8g4
Queen's Pawn Game: Barry Attack|d2d4g8f6g1f3g7g6b1c3d7d5c1f4
Queen's Pawn Game: Chandler Gambit|d2d4d7d5g1f3c7c5g2g3c5d4f1g2
Queen's Pawn Game: Chigorin Variation|d2d4d7d5b1c3 d2d4d7d5b1c3e7e6 d2d4d7d5g1f3b8c6 d2d4g8f6b1c3d7d5
Queen's Pawn Game: Colle System|d2d4d7d5g1f3g8f6e2e3 d2d4d7d5g1f3g8f6e2e3e7e6 d2d4d7d5g1f3g8f6e2e3e7e6b2b3 d2d4d7d5g1f3g8f6e2e3e7e6f1d3
Queen's Pawn Game: Hübsch Gambit|d2d4g8f6b1c3d7d5e2e4
Queen's Pawn Game: Krause Variation|d2d4d7d5g1f3c7c5
Queen's Pawn Game: Levitsky Attack|d2d4d7d5c1g5
Queen's Pawn Game: Liedmann Gambit|d2d4c7c5c2c4c5d4e2e3
Queen's Pawn Game: London System|d2d4d7d5g1f3g8f6c1f4 d2d4d7d5g1f3g8f6c1f4c7c5e2e3
Queen's Pawn Game: Mason Attack|d2d4d7d5f2f4
Queen's Pawn Game: Modern Defense|d2d4g7g6
Queen's Pawn Game: Rossolimo Variation|d2d4d7d6g1f3g7g6
Queen's Pawn Game: Stonewall Attack|d2d4d7d5e2e3g8f6f1d3
Queen's Pawn Game: Symmetrical Variation|d2d4d7d5g1f3g8f6
Queen's Pawn Game: Torre Attack|d2d4d7d5g1f3g8f6c1g5
Queen's Pawn Game: Zilbermints Countergambit|d2d4d7d5g1f3g8f6c2c4b7b5
Queen's Pawn Game: Zukertort Variation|d2d4d7d5g1f3
Queen's Pawn Game: Zurich Gambit|d2d4d7d5g2g4
Rapport-Jobava System|d2d4d7d5b1c3g8f6c1f4 d2d4d7d5b1c3g8f6c1f4e7e6 d2d4d7d5b1c3g8f6c1f4g7g6
Rat Defense: Accelerated Gurgenidze|e2e4g7g6d2d4d7d6b1c3c7c6
Rat Defense: Antal Defense|e2e4d7d6d2d4b8d7
Rat Defense: Balogh Defense|e2e4d7d6d2d4f7f5
Rat Defense: English Rat|d2d4d7d6c2c4e7e5
Rat Defense: Fuller Gambit|e2e4d7d6f2f4d6d5e4d5g8f6
Rat Defense: Harmonist|e2e4d7d6f2f4
Rat Defense: Petruccioli Attack|e2e4d7d6h2h4
Rat Defense: Small Center Defense|d2d4e7e6e2e4d7d6
Richter-Veresov Attack|d2d4g8f6b1c3d7d5c1g5 d2d4g8f6b1c3d7d5c1g5c8f5
Richter-Veresov Attack: Boyce Defense|d2d4g8f6b1c3d7d5c1g5f6e4
Richter-Veresov Attack: Richter Variation|d2d4g8f6b1c3d7d5c1g5c8f5f2f3
Richter-Veresov Attack: Two Knights System|d2d4g8f6b1c3d7d5c1g5b8d7g1f3
Richter-Veresov Attack: Veresov Variation|d2d4g8f6b1c3d7d5c1g5c8f5g5f6
Ruy Lopez|e2e4e7e5g1f3b8c6f1b5
Ruy Lopez: Alapin Defense|e2e4e7e5g1f3b8c6f1b5f8b4
Ruy Lopez: Berlin Defense|e2e4e7e5g1f3b8c6f1b5g8f6 e2e4e7e5g1f3b8c6f1b5g8f6e1g1
Ruy Lopez: Bird Variation|e2e4e7e5g1f3b8c6f1b5c6d4
Ruy Lopez: Brentano Gambit|e2e4e7e5g1f3b8c6f1b5g7g5
Ruy Lopez: Bulgarian Variation|e2e4e7e5g1f3b8c6f1b5a7a5
Ruy Lopez: Classical Variation|e2e4e7e5g1f3b8c6f1b5f8c5
Ruy Lopez: Cozio Defense|e2e4e7e5g1f3b8c6f1b5g8e7
Ruy Lopez: Exchange Variation|e2e4e7e5g1f3b8c6f1b5a7a6b5c6
Ruy Lopez: Fianchetto Defense|e2e4e7e5g1f3b8c6f1b5g7g6
Ruy Lopez: Halloween Attack|e2e4e7e5g1f3b8c6f1b5g8f6f3e5
Ruy Lopez: Lucena Variation|e2e4e7e5g1f3b8c6f1b5f8e7
Ruy Lopez: Morphy Defense|e2e4e7e5g1f3b8c6f1b5a7a6
Ruy Lopez: Nürnberg Variation|e2e4e7e5g1f3b8c6f1b5f7f6
Ruy Lopez: Pollock Defense|e2e4e7e5g1f3b8c6f1b5c6a5
Ruy Lopez: Retreat Variation|e2e4e7e5g1f3b8c6f1b5c6b8
Ruy Lopez: Rotary-Albany Gambit|e2e4e7e5g1f3b8c6f1b5b7b6
Ruy Lopez: Schliemann Defense|e2e4e7e5g1f3b8c6f1b5f7f5
Ruy Lopez: Spanish Countergambit|e2e4e7e5g1f3b8c6f1b5d7d5
Ruy Lopez: Steinitz Defense|e2e4e7e5g1f3b8c6f1b5d7d6 e2e4e7e5g1f3b8c6f1b5d7d6d2d4
Ruy Lopez: Vinogradov Variation|e2e4e7e5g1f3b8c6f1b5d8e7
Réti Opening|g1f3d7d5c2c4
Réti Opening: Advance Variation|g1f3d7d5c2c4d5d4
Réti Opening: Anglo-Slav Variation|c2c4g8f6g2g3c7c6g1f3d7d5b2b3
Réti Opening: Penguin Variation|g1f3d7d5c2c4d5d4h1g1
Réti Opening: Reversed Blumenfeld Gambit|g1f3d7d5c2c4d5d4e2e3c7c5b2b4
Réti Opening: Réti Accepted|g1f3d7d5c2c4d5c4
Réti Opening: Zilbermints Gambit|g1f3d7d5c2c4b7b5
Saragossa Opening|c2c3
Scandinavian Defense|e2e4d7d5 e2e4d7d5b2b3
Scandinavian Defense: Blackburne Gambit|e2e4d7d5e4d5c7c6d5c6b8c6
Scandinavian Defense: Blackburne-Kloosterboer Gambit|e2e4d7d5e4d5c7c6
Scandinavian Defense: Boehnke Gambit|e2e4d7d5e4d5e7e5d5e6c8e6
Scandinavian Defense: Gubinsky-Melts Defense|e2e4d7d5e4d5d8d5b1c3d5d6
Scandinavian Defense: Icelandic-Palme Gambit|e2e4d7d5e4d5g8f6c2c4e7e6
Scandinavian Defense: Kloosterboer Gambit|e2e4d7d5e4d5c7c6d5c6e7e5
Scandinavian Defense: Main Line|e2e4d7d5e4d5d8d5b1c3d5a5
Scandinavian Defense: Marshall Variation|e2e4d7d5e4d5g8f6d2d4f6d5
Scandinavian Defense: Mieses-Kotrč Variation|e2e4d7d5e4d5d8d5
Scandinavian Defense: Modern Variation|e2e4d7d5e4d5g8f6 e2e4d7d5e4d5g8f6d2d4
Scandinavian Defense: Panov Transfer|e2e4d7d5e4d5g8f6c2c4c7c6
Scandinavian Defense: Portuguese Gambit|e2e4d7d5e4d5g8f6d2d4c8g4
Scandinavian Defense: Richter Variation|e2e4d7d5e4d5g8f6d2d4g7g6
Scandinavian Defense: Valencian Variation|e2e4d7d5e4d5d8d5b1c3d5d8
Scandinavian Defense: Zilbermints Gambit|e2e4d7d5b2b4
Scotch Game|e2e4e7e5g1f3b8c6d2d4 e2e4e7e5g1f3b8c6d2d4e5d4 e2e4e7e5g1f3b8c6d2d4e5d4f3d4
Scotch Game: Göring Gambit|e2e4e7e5g1f3b8c6d2d4e5d4c2c3
Scotch Game: Lolli Variation|e2e4e7e5g1f3b8c6d2d4c6d4
Scotch Game: Relfsson Gambit|e2e4e7e5g1f3b8c6d2d4e5d4f1b5
Scotch Game: Scotch Gambit|e2e4e7e5g1f3b8c6d2d4e5d4f1c4
Semi-Slav Defense: Accelerated Move Order|d2d4d7d5c2c4e7e6b1c3c7c6
Semi-Slav Defense: Marshall Gambit|d2d4d7d5c2c4e7e6b1c3c7c6e2e4
Sicilian Defense|e2e4c7c5 e2e4c7c5g1f3 e2e4c7c5g1f3d7d6d2d4 e2e4c7c5g1f3d7d6d2d4c5d4
Sicilian Defense: Acton Extension|e2e4c7c5g1f3g7g6c2c4f8h6
Sicilian Defense: Alapin Variation|e2e4c7c5c2c3
Sicilian Defense: Amazon Attack|e2e4c7c5d1g4
Sicilian Defense: Big Clamp Formation|e2e4c7c5d2d3b8c6c2c3d7d6f2f4
Sicilian Defense: Bowdler Attack|e2e4c7c5f1c4
Sicilian Defense: Brick Variation|e2e4c7c5g1h3
Sicilian Defense: Brussels Gambit|e2e4c7c5g1f3f7f5
Sicilian Defense: Bücker Variation|e2e4c7c5g1f3h7h6
Sicilian Defense: Chekhover Variation|e2e4c7c5g1f3d7d6d2d4c5d4d1d4
Sicilian Defense: Closed|e2e4c7c5b1c3 e2e4c7c5b1c3b8c6g2g3g7g6 e2e4c7c5b1c3e7e6 e2e4c7c5b1c3e7e6g1e2a7a6g2g3 e2e4c7c5b1c3e7e6g2g3
Sicilian Defense: Czerniak Attack|e2e4c7c5b2b3
Sicilian Defense: Double-Dutch Gambit|e2e4c7c5g1f3f7f5e4f5g8h6
Sicilian Defense: Drazic Variation|e2e4c7c5g1f3e7e6d2d4a7a6
Sicilian Defense: Franco-Sicilian Variation|e2e4c7c5g1f3b8c6d2d4e7e6
Sicilian Defense: Frederico Variation|e2e4c7c5g1f3g7g6d2d4f7f5
Sicilian Defense: French Variation|e2e4c7c5g1f3e7e6
Sicilian Defense: Grand Prix Attack|e2e4c7c5b1c3b8c6f2f4
Sicilian Defense: Grob Variation|e2e4c7c5g2g4
Sicilian Defense: Halasz Gambit|e2e4c7c5d2d4c5d4f2f4
Sicilian Defense: Hyperaccelerated Dragon|e2e4c7c5g1f3g7g6 e2e4c7c5g1f3g7g6d2d4
Sicilian Defense: Hyperaccelerated Pterodactyl|e2e4c7c5g1f3g7g6d2d4f8g7
Sicilian Defense: Jalalabad Variation|e2e4c7c5g1f3e7e5
Sicilian Defense: Katalimov Variation|e2e4c7c5g1f3b7b6
Sicilian Defense: Keres Variation|e2e4c7c5g1e2
Sicilian Defense: King David's Opening|e2e4c7c5e1e2
Sicilian Defense: Kopec System|e2e4c7c5g1f3d7d6f1d3
Sicilian Defense: Kotov Gambit|e2e4c7c5g1f3d7d6g2g3b7b5
Sicilian Defense: Kramnik Variation|e2e4c7c5g1f3e7e6c2c4
Sicilian Defense: Kronberger Variation|e2e4c7c5b1a3
Sicilian Defense: Lasker-Dunne Attack|e2e4c7c5g2g3
Sicilian Defense: Marshall Counterattack|e2e4c7c5g1f3e7e6d2d4d7d5
Sicilian Defense: McDonnell Attack|e2e4c7c5f2f4 e2e4c7c5f2f4b8c6g1f3e7e6 e2e4c7c5f2f4b8c6g1f3e7e6d2d3
Sicilian Defense: Mengarini Variation|e2e4c7c5a2a3
Sicilian Defense: Modern Variations|e2e4c7c5g1f3d7d6
Sicilian Defense: Mongoose Variation|e2e4c7c5g1f3d8a5
Sicilian Defense: Morphy Gambit|e2e4c7c5d2d4c5d4g1f3
Sicilian Defense: Moscow Variation|e2e4c7c5g1f3d7d6f1b5
Sicilian Defense: Nimzowitsch Variation|e2e4c7c5g1f3g8f6
Sicilian Defense: Nyezhmetdinov-Rossolimo Attack|e2e4c7c5g1f3b8c6f1b5
Sicilian Defense: O'Kelly Variation|e2e4c7c5g1f3a7a6
Sicilian Defense: Old Sicilian|e2e4c7c5g1f3b8c6
Sicilian Defense: Open|e2e4c7c5g1f3b8c6d2d4 e2e4c7c5g1f3b8c6d2d4c5d4 e2e4c7c5g1f3b8c6d2d4c5d4f3d4
Sicilian Defense: Polish Gambit|e2e4c7c5g1f3b7b5
Sicilian Defense: Portsmouth Gambit|e2e4c7c5g1f3b8c6b2b4
Sicilian Defense: Quinteros Variation|e2e4c7c5g1f3d8c7
Sicilian Defense: Smith-Morra Gambit Accepted|e2e4c7c5d2d4c5d4c2c3d4c3
Sicilian Defense: Smith-Morra Gambit Deferred|e2e4c7c5g1f3e7e6d2d4c5d4c2c3
Sicilian Defense: Smith-Morra Gambit|e2e4c7c5d2d4 e2e4c7c5d2d4c5d4c2c3
Sicilian Defense: Staunton-Cochrane Variation|e2e4c7c5c2c4
Sicilian Defense: Wing Gambit Deferred|e2e4c7c5g1f3e7e6b2b4
Sicilian Defense: Wing Gambit|e2e4c7c5b2b4
Slav Defense|d2d4d7d5c2c4c7c6 d2d4d7d5c2c4c7c6b1c3 d2d4d7d5c2c4c7c6b1c3d5c4
Slav Defense: Bonet Gambit|d2d4d7d5c2c4c7c6g1f3g8f6c1g5
Slav Defense: Breyer Variation|d2d4d7d5c2c4c7c6g1f3g8f6b1d2
Slav Defense: Diemer Gambit|d2d4d7d5c2c4c7c6e2e4
Slav Defense: Exchange Variation|d2d4d7d5c2c4c7c6c4d5
Slav Defense: Modern Line|d2d4d7d5c2c4c7c6g1f3
Slav Defense: Quiet Variation|d2d4d7d5c2c4c7c6g1f3g8f6e2e3
Slav Defense: Three Knights Variation|d2d4d7d5c2c4c7c6g1f3g8f6b1c3
Slav Defense: Winawer Countergambit|d2d4d7d5c2c4c7c6b1c3e7e5
Slav Indian|d2d4g8f6c2c4c7c6
Slav Indian: Kudischewitsch Gambit|d2d4c7c6g1f3g8f6c2c4b7b5
Sodium Attack|b1a3
Sodium Attack: Chenoboskion Variation|b1a3g7g6g2g4
Sodium Attack: Durkin Gambit|b1a3e7e5a3c4b8c6e2e4f7f5
St. George Defense|e2e4a7a6
St. George Defense: Zilbermints Gambit|e2e4a7a6d2d4e7e5
Tarrasch Defense|d2d4d7d5c2c4e7e6b1c3c7c5
Three Knights Opening|e2e4e7e5g1f3b8c6b1c3 e2e4e7e5g1f3b8c6b1c3f8b4
Three Knights Opening: Steinitz Defense|e2e4e7e5g1f3b8c6b1c3g7g6
Three Knights Opening: Winawer Defense|e2e4e7e5g1f3b8c6b1c3f7f5
Torre Attack: Classical Defense|d2d4g8f6g1f3e7e6c1g5
Torre Attack: Fianchetto Defense|d2d4g8f6g1f3g7g6c1g5
Torre Attack: Wagner Gambit|d2d4g8f6g1f3e7e6c1g5c7c5e2e4
Trompowsky Attack|d2d4g8f6c1g5
Trompowsky Attack: Borg Variation|d2d4g8f6c1g5f6e4g5f4g7g5
Trompowsky Attack: Classical Defense|d2d4g8f6c1g5e7e6
Trompowsky Attack: Edge Variation|d2d4g8f6c1g5f6e4g5h4
Trompowsky Attack: Poisoned Pawn Variation|d2d4g8f6c1g5c7c5d4d5d8b6b1c3
Trompowsky Attack: Raptor Variation|d2d4g8f6c1g5f6e4h2h4
Valencia Opening|d2d3e7e5b1d2
Van Geet Opening|b1c3
Van Geet Opening: Battambang Variation|a2a3e7e5b1c3
Van Geet Opening: Berlin Gambit|e2e4b8c6d2d4d7d5b1c3d5e4d4d5
Van Geet Opening: Billockus-Johansen Gambit|b1c3e7e5g1f3f8c5
Van Geet Opening: Damhaug Gambit|b1c3d7d5f2f4e7e5
Van Geet Opening: Dougherty Gambit|b1c3d7d5e2e4d5e4f2f3
Van Geet Opening: Dunst-Perrenet Gambit|b1c3d7d5e2e4d5e4d2d3
Van Geet Opening: Düsseldorf Gambit|b1c3c7c5b2b4
Van Geet Opening: Gladbacher Gambit|b1c3e7e5b2b3d7d5e2e4d5e4d2d3
Van Geet Opening: Grünfeld Defense|e2e4d7d5b1c3d5e4c3e4e7e5
Van Geet Opening: Hector Gambit|b1c3d7d5e2e4d5e4f1c4
Van Geet Opening: Hergert Gambit|b1c3d7d6f2f4e7e5f4e5b8c6
Van Geet Opening: Hulsemann Gambit|b1c3e7e5e2e3d7d5d1h5c8e6
Van Geet Opening: Kluever Gambit|b1c3f7f5e2e4f5e4d2d3
Van Geet Opening: Laroche Gambit|b1c3b7b5
Van Geet Opening: Liebig Gambit|b1c3e7e5e2e3d7d5d1h5g8f6
Van Geet Opening: Melleby Gambit|b1c3d7d5f2f4d5d4c3e4c7c5
Van Geet Opening: Myers Attack|b1c3g7g6h2h4
Van Geet Opening: Napoleon Attack|b1c3e7e5g1f3b8c6d2d4
Van Geet Opening: Novosibirsk Variation|b1c3c7c5d2d4c5d4d1d4b8c6d4h4
Van Geet Opening: Nowokunski Gambit|b1c3e7e5f2f4e5f4e2e4
Van Geet Opening: Pfeiffer Gambit|b1c3d7d5f2f4d5d4c3e4e7e5
Van Geet Opening: Reversed Nimzowitsch|b1c3e7e5
Van Geet Opening: Reversed Scandinavian|b1c3e7e5d2d4e5d4d1d4b8c6d4a4
Van Geet Opening: Sicilian Two Knights|b1c3c7c5g1f3b8c6d2d4c5d4f3d4
Van Geet Opening: Sleipnir Gambit|b1c3d7d5e2e3e7e5d2d4f8b4
Van Geet Opening: Twyble Attack|b1c3c7c5a1b1
Van Geet Opening: Tübingen Gambit|b1c3g8f6g2g4
Van Geet Opening: Venezolana Variation|b1c3d7d5d2d3g8f6g2g3
Van Geet Opening: Warsteiner Gambit|b1c3d7d5f2f4g7g5
Van't Kruijs Opening|e2e3
Van't Kruijs Opening: Bouncing Bishop Variation|e2e3e7e5f1c4b7b5c4b3
Vienna Game|e2e4e7e5b1c3
Vienna Game: Anderssen Defense|e2e4e7e5b1c3f8c5
Vienna Game: Falkbeer Variation|e2e4e7e5b1c3g8f6
Vienna Game: Frankenstein-Dracula Variation|e2e4e7e5b1c3g8f6f1c4f6e4
Vienna Game: Fyfe Gambit|e2e4e7e5b1c3b8c6d2d4
Vienna Game: Giraffe Attack|e2e4e7e5b1c3f8c5d1g4
Vienna Game: Hamppe-Meitner Variation|e2e4e7e5b1c3f8c5c3a4
Vienna Game: Max Lange Defense|e2e4e7e5b1c3b8c6
Vienna Game: Mengarini Variation|e2e4e7e5b1c3g8f6a2a3
Vienna Game: Mieses Variation|e2e4e7e5b1c3g8f6g2g3
Vienna Game: Omaha Gambit|e2e4e7e5b1c3d7d6f2f4
Vienna Game: Paulsen Variation|e2e4e7e5b1c3b8c6g2g3
Vienna Game: Philidor Countergambit|e2e4e7e5b1c3b8c6d2d4f7f5
Vienna Game: Stanley Variation|e2e4e7e5b1c3g8f6f1c4
Vienna Game: Vienna Gambit|e2e4e7e5b1c3g8f6f2f4
Vienna Game: Zhuravlev Countergambit|e2e4e7e5b1c3f8b4d1g4g8f6
Vulture Defense|d2d4g8f6c2c4c7c5d4d5f6e4
Wade Defense|d2d4d7d6g1f3c8g4
Ware Defense|e2e4a7a5
Ware Defense: Snagglepuss Defense|e2e4a7a5d2d4b8c6
Ware Opening|a2a4
Ware Opening: Cologne Gambit|a2a4b7b6d2d4d7d5b1c3b8d7
Ware Opening: Crab Variation|a2a4e7e5h2h4
Ware Opening: Meadow Hay Trap|a2a4e7e5a1a3
Ware Opening: Symmetric Variation|a2a4a7a5
Ware Opening: Ware Gambit|a2a4e7e5a4a5d7d5e2e3f7f5a5a6
Ware Opening: Wing Gambit|a2a4b7b5a4b5c8b7
Yusupov-Rubinstein System|d2d4g8f6g1f3e7e6e2e3
Zukertort Defense: Kingside Variation|g1f3g8h6d2d4g7g6
Zukertort Defense: Sicilian Knight Variation|g1f3b8a6e2e4c7c5
Zukertort Opening|g1f3 g1f3d7d5 g1f3g8f6 g1f3g8f6b1c3b8c6
Zukertort Opening: Ampel Variation|g1f3d7d5h1g1
Zukertort Opening: Arctic Defense|g1f3f7f6
Zukertort Opening: Basman Defense|g1f3h7h6
Zukertort Opening: Black Mustang Defense|g1f3b8c6
Zukertort Opening: Drunken Cavalry Variation|g1f3b8a6e2e4g8h6
Zukertort Opening: Dutch Variation|g1f3f7f5
Zukertort Opening: Herrstrom Gambit|g1f3g7g5
Zukertort Opening: Kingside Fianchetto|g1f3g7g6
Zukertort Opening: Lemberger Gambit|g1f3g8f6e2e4
Zukertort Opening: Lisitsyn Gambit Deferred|g1f3f7f5d2d3g8f6e2e4
Zukertort Opening: Lisitsyn Gambit|g1f3f7f5e2e4
Zukertort Opening: Myers Polish Attack|g1f3g8f6a2a4g7g6b2b4
Zukertort Opening: Nimzo-Larsen Variation|g1f3g8f6b2b3
Zukertort Opening: Old Indian Attack|g1f3d7d5d2d3
Zukertort Opening: Pachman Gambit|g1f3d7d5e2e3c7c5c2c4d5c4b2b3
Zukertort Opening: Pirc Invitation|g1f3d7d6
Zukertort Opening: Polish Defense|g1f3b7b5
Zukertort Opening: Queen's Gambit Invitation|g1f3e7e6
Zukertort Opening: Queenside Fianchetto Variation|g1f3b7b6
Zukertort Opening: Quiet System|g1f3g8f6e2e3
Zukertort Opening: Regina-Nu Gambit|g1f3d7d5b2b3c7c5c2c4d5c4b1c3
Zukertort Opening: Reversed Grünfeld|g1f3d7d5g2g3c7c5f1g2b8c6d2d4
Zukertort Opening: Reversed Mexican Defense|g1f3d7d5b1c3
Zukertort Opening: Ross Gambit|g1f3e7e5
Zukertort Opening: Santasiere's Folly|b2b4d7d5g1f3
Zukertort Opening: Sicilian Invitation|g1f3c7c5
Zukertort Opening: Slav Invitation|g1f3c7c6
Zukertort Opening: Speelsmet Gambit|g1f3c7c5d2d4c5d4e2e3
Zukertort Opening: St. George Defense|g1f3a7a6
Zukertort Opening: Tennison Gambit|e2e4d7d5g1f3
Zukertort Opening: The Potato|g1f3d7d5a2a4
Zukertort Opening: The Walrus|g1f3e7e5f3e5b8c6e5c6d7c6
Zukertort Opening: Vos Gambit|g1f3d7d6d2d4e7e5
Zukertort Opening: Wade Defense|g1f3d7d6e2e4c8g4
Zukertort Opening: Ware Defense|g1f3a7a5`;

let ways;
/** The name of the opening a game began with, or '' when it has none here. */
export function openingOf(moves) {
  ways ??= new Map(NAMES.split('\n').flatMap((line) => {
    const [name, all] = line.split('|');
    return all.split(' ').map((way) => [way, name]);
  }));
  for (let n = Math.min(7, moves.length); n > 0; n--) {
    const name = ways.get(moves.slice(0, n).join(''));
    if (name) return name;
  }
  return '';
}
