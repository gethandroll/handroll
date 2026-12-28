// Puzzles 1 to 19, written for this app. One puzzle: four groups from plain to hard, each [link, four words, and for a
// play on words how each word does it]; then the traps, each [word, where else it looks at home: the number of a group
// or a theme that is no group, what is said of it when the puzzle is over]. Every word of the last group has a trap, so
// that none stands about with nowhere to go and gives the trick away. A test checks them all. A
// date counts down this list, so a puzzle is added at the end of the last file and none is taken out or moved.

export default [
  {
    groups: [
      ['Easy to lose', 'GLOVE UMBRELLA TEMPER KEYS'],
      ['Life in the hive', 'DRONE WORKER COMB HONEY'],
      ['People argue about it on a pizza', 'ANCHOVIES OLIVES MUSHROOMS HAM'],
      ['It has a crown', 'QUEEN TOOTH WATCH PINEAPPLE'],
    ],
    traps: [
      ['QUEEN', 1, 'QUEEN lives in the hive too. Others of the name wear a crown.'],
      ['TOOTH', 0, 'TOOTH is easily lost at six years old. Its top is the crown.'],
      ['WATCH', 0, 'WATCH is easy to lose. You wind it by the crown.'],
      ['PINEAPPLE', 2, 'PINEAPPLE on a pizza starts the argument. Its crown is the leaves.'],
    ],
  },
  {
    groups: [
      ['Joints', 'ELBOW KNEE HIP WRIST'],
      ['With the big roast dinner', 'STUFFING GRAVY POTATOES SPROUTS'],
      ['In every detective story', 'CLUE SUSPECT ALIBI MOTIVE'],
      ['They make a set phrase with COLD', 'SHOULDER TURKEY CASE FEET'],
    ],
    traps: [
      ['SHOULDER', 0, 'SHOULDER is a joint too. The cold one is for people you ignore.'],
      ['TURKEY', 1, 'TURKEY was ready for the GRAVY. To stop at once is to go cold turkey.'],
      ['CASE', 2, 'CASE is what the detective has. A cold case was never solved.'],
      ['FEET', 'parts of a body', 'FEET have joints, and get cold before a wedding.'],
    ],
  },
  {
    groups: [
      ['Up there at night', 'PLANET MOON SATELLITE STAR'],
      ['On a washing line', 'SHEET DRESS PILLOWCASE TOWEL'],
      ['You flip it', 'PANCAKE BURGER SWITCH LID'],
      ['It has a tail, but no legs', 'COMET SHIRT COIN KITE'],
    ],
    traps: [
      ['COMET', 0, 'COMET is up there at night, tail and all.'],
      ['SHIRT', 1, 'SHIRT hangs on the washing line by its tail.'],
      ['COIN', 2, 'COIN is flipped, and comes down heads or tails.'],
      ['KITE', 'blowing about in the wind', 'KITE looked like washing that had got away.'],
    ],
  },
  {
    groups: [
      ['Good at the beach', 'BUCKET SNORKEL SUNGLASSES SANDALS'],
      ['Not finished in a hurry', 'OPERA JIGSAW TAPESTRY CATHEDRAL'],
      ['Mostly yellow', 'LEMON DAFFODIL CUSTARD SUNFLOWER'],
      ['Named after a place', 'BIKINI MARATHON CANARY JEANS', 'an atoll, a battlefield, some islands, and Genoa'],
    ],
    traps: [
      ['BIKINI', 0, 'BIKINI is for the beach, and is an atoll in the Pacific.'],
      ['MARATHON', 1, 'MARATHON takes hours. A runner is said to have brought the news from there.'],
      ['CANARY', 2, 'CANARY is yellow, and comes from the islands of that name.'],
      ['JEANS', 'clothes', 'JEANS go with SANDALS. The cloth was named after Genoa.'],
    ],
  },
  {
    groups: [
      ['Lying in the sun', 'CAT TOURIST SEAL TOWEL'],
      ['In the house', 'BEDROOM ATTIC CELLAR HALLWAY'],
      ['Blind, people say', 'LOVE BAT FAITH REFEREE'],
      ['It has a scale, or scales', 'LIZARD BATHROOM JUSTICE MAP'],
    ],
    traps: [
      ['LIZARD', 0, 'LIZARD lies in the sun to warm its scales.'],
      ['BATHROOM', 1, 'BATHROOM is in the house. Nobody likes the scales there.'],
      ['JUSTICE', 2, 'JUSTICE is blind, people say, and holds a pair of scales.'],
      ['MAP', 'travelling', 'MAP was not in the hand of the TOURIST. Its scale is in the corner.'],
    ],
  },
  {
    groups: [
      ['It keeps you awake at night', 'SNORE CREAK MOSQUITO WORRY'],
      ['In a jeweller’s window', 'DIAMOND PEARL BRACELET RING'],
      ['Easy to get lost in', 'FOREST CITY NOVEL DAYDREAM'],
      ['They grow in a field, by the sound of them', 'LEAK BEAT CARAT MAZE', 'leek, beet, carrot and maize'],
    ],
    traps: [
      ['LEAK', 0, 'LEAK keeps you awake, drip by drip. It sounds like a leek.'],
      ['BEAT', 0, 'BEAT comes through the wall from next door, and sounds like a beet.'],
      ['CARAT', 1, 'CARAT is how a DIAMOND is weighed. A carrot is not.'],
      ['MAZE', 2, 'MAZE is easy to get lost in, above all one of maize.'],
    ],
  },
  {
    groups: [
      ['They have a neck', 'BOTTLE GIRAFFE SWEATER VASE'],
      ['Small enough to paddle', 'CANOE RAFT DINGHY SURFBOARD'],
      ['Part of a song', 'VERSE CHORUS HOOK INTRO'],
      ['It has a bridge', 'GUITAR SHIP SONG GLASSES'],
    ],
    traps: [
      ['GUITAR', 0, 'GUITAR has a neck as well, but no BOTTLE has a bridge.'],
      ['SHIP', 1, 'SHIP kept company with the boats. The captain stands on its bridge.'],
      ['SONG', 2, 'SONG was the whole, not a part. The bridge is one of its parts.'],
      ['GLASSES', 'on the table', 'GLASSES did not go with the BOTTLE. Their bridge sits on your nose.'],
    ],
  },
  {
    groups: [
      ['Too young to leave home', 'CALF FOAL PUPPY DUCKLING'],
      ['In your mouth', 'MOLAR GUMS TONGUE PALATE'],
      ['Holds things down in the wind', 'ANCHOR CLAMP SANDBAG ROPE'],
      ['Hiding a number', 'KITTEN CANINE WEIGHT STONE', 'TEN, NINE, EIGHT and ONE'],
    ],
    traps: [
      ['KITTEN', 0, 'KITTEN was too young to leave home. Count to TEN.'],
      ['CANINE', 1, 'CANINE is a tooth. There are NINE in it.'],
      ['WEIGHT', 2, 'WEIGHT holds things down, all EIGHT of them.'],
      ['STONE', 2, 'STONE holds down a tablecloth, and is number ONE.'],
      ['CALF', 'parts of a body', 'CALF is part of a leg, or a cow in the making.'],
    ],
  },
  {
    groups: [
      ['On an office desk', 'LAMP RULER SCISSORS TELEPHONE'],
      ['By the washbasin', 'TOOTHBRUSH MIRROR TOWEL COMB'],
      ['Dinner for two', 'ROSES OYSTERS VIOLIN MOONLIGHT'],
      ['Smaller each time you use it', 'PENCIL SOAP CANDLE ERASER'],
    ],
    traps: [
      ['PENCIL', 0, 'PENCIL is on the desk, a little shorter every week.'],
      ['ERASER', 0, 'ERASER lies beside the PENCIL, and wears away correcting it.'],
      ['SOAP', 1, 'SOAP is by the washbasin until there is none.'],
      ['CANDLE', 2, 'CANDLE is lit at a dinner for two, and will not last the night.'],
    ],
  },
  {
    groups: [
      ['Fit for a ruler', 'THRONE PALACE JEWELS GUARDS'],
      ['Deadly sins', 'ENVY SLOTH WRATH PRIDE'],
      ['Measures older than the metre', 'GALLON INCH MILE POUND'],
      ['One letter away from a shade', 'CROWN GREED PINT ROD', 'BROWN, GREEN, PINK and RED'],
    ],
    traps: [
      ['CROWN', 0, 'CROWN is fit for a ruler. Change one letter and it is BROWN.'],
      ['GREED', 1, 'GREED is a deadly sin, next door to GREEN.'],
      ['PINT', 2, 'PINT is older than the metre, and almost PINK.'],
      ['ROD', 2, 'ROD was a measure too. It is nearly RED.'],
      ['POUND', 'money', 'POUND was a weight here, and no money.'],
    ],
  },
  {
    groups: [
      ['You have two of them', 'LUNG EAR ELBOW ANKLE'],
      ['Soft and fuzzy', 'MOSS CATERPILLAR TEDDY BUMBLEBEE'],
      ['At the wedding', 'VEIL SPEECH VOWS BOUQUET'],
      ['There can be a stone in it', 'KIDNEY SHOE PEACH RING'],
    ],
    traps: [
      ['KIDNEY', 0, 'KIDNEY is one of two. A stone in it is no joke.'],
      ['SHOE', 0, 'SHOE comes in twos. A stone gets into only one.'],
      ['PEACH', 1, 'PEACH is soft and fuzzy until you bite the stone.'],
      ['RING', 2, 'RING is at the wedding. Its stone may be a diamond.'],
    ],
  },
  {
    groups: [
      ['Along the coast', 'CAPE BAY FJORD PENINSULA'],
      ['Nobody wins', 'TIE DRAW STALEMATE DEADLOCK'],
      ['At the card table', 'SUIT DECK DEAL TRICK'],
      ['Hit, one way or another', 'SOCK BELT CUFF BOOT'],
    ],
    traps: [
      ['SOCK', 'clothes', 'SOCK, BELT, CUFF, BOOT, TIE, SUIT and CAPE: nothing here was for wearing.'],
      ['BELT', 'clothes', 'BELT held nothing up. It lands a blow.'],
      ['CUFF', 'clothes', 'CUFF is the end of a sleeve, or a slap.'],
      ['BOOT', 'clothes', 'BOOT goes on a foot, and the foot goes into the ball.'],
      ['DECK', 3, 'DECK can knock you down, but the cards needed it.'],
    ],
  },
  {
    groups: [
      ['On top of the kitchen counter', 'KETTLE TOASTER BLENDER FLOUR'],
      ['No use without wind', 'SAILBOAT WINDMILL TURBINE WEATHERVANE'],
      ['An angel in a painting', 'HALO WINGS CLOUD TRUMPET'],
      ['There are strings attached', 'APRON TEABAG KITE HARP'],
    ],
    traps: [
      ['APRON', 0, 'APRON is in the kitchen, tied behind the cook with two strings.'],
      ['TEABAG', 0, 'TEABAG lay beside the KETTLE, on its string.'],
      ['KITE', 1, 'KITE is no use without wind, or without a string.'],
      ['HARP', 2, 'HARP is what an angel plays. It has more strings than the others together.'],
    ],
  },
  {
    groups: [
      ['What is usual', 'NORM AVERAGE STANDARD MEAN'],
      ['Birds', 'DUCK SWALLOW CROW QUAIL'],
      ['Scores at golf', 'EAGLE BIRDIE ALBATROSS PAR'],
      ['Grumble', 'CARP GROUSE BEEF CRAB'],
    ],
    traps: [
      ['CARP', 'on the menu', 'CARP is a fish. To carp is to find fault.'],
      ['GROUSE', 1, 'GROUSE was one bird too many, and grumbles for a living.'],
      ['BEEF', 'on the menu', 'BEEF went well with DUCK and QUAIL, but had a complaint.'],
      ['CRAB', 'on the menu', 'CRAB looked like dinner. It was only being crabby.'],
      ['EAGLE', 1, 'EAGLE, BIRDIE and ALBATROSS fly best on a golf course.'],
      ['PAR', 0, 'PAR is what is usual, and what a golfer hopes for.'],
    ],
  },
  {
    groups: [
      ['They have a mouth, but cannot talk', 'RIVER CAVE JAR BOTTLE'],
      ['They have teeth, but cannot bite', 'COMB RAKE ZIP GEAR'],
      ['They have an eye, but cannot see', 'NEEDLE STORM POTATO TARGET'],
      ['They run, but have no legs', 'NOSE TAP ENGINE CLOCK'],
    ],
    traps: [
      ['NOSE', 'parts of a face', 'NOSE seemed to belong with the mouths and the eyes. It runs when you have a cold.'],
      ['TAP', 'in the kitchen', 'TAP was not after the BOTTLE and the JAR. It was left running.'],
      ['ENGINE', 1, 'ENGINE goes well with a GEAR. It runs as long as there is fuel.'],
      ['CLOCK', 'parts of a face', 'CLOCK has a face and two hands, and no legs. Still it runs, sometimes slow.'],
      ['RIVER', 3, 'RIVER runs as well, but the mouths needed it.'],
    ],
  },
  {
    groups: [
      ['Best avoided in a fairy tale', 'OGRE WITCH WOLF GIANT'],
      ['Not what it seems', 'FORGERY HOAX DECOY REPLICA'],
      ['Made to be thrown', 'JAVELIN DART DISCUS BOOMERANG'],
      ['Food, once the first letter is gone', 'SPEAR SHAM TROLL GOAT', 'PEAR, HAM, ROLL and OAT'],
    ],
    traps: [
      ['SPEAR', 2, 'SPEAR was made to be thrown. There is a PEAR on it.'],
      ['SHAM', 1, 'SHAM is not what it seems. It is mostly HAM.'],
      ['TROLL', 0, 'TROLL waits under a bridge with a ROLL.'],
      ['GOAT', 0, 'GOAT met the TROLL in the story, and had an OAT left.'],
    ],
  },
  {
    groups: [
      ['In the kitchen drawer', 'WHISK LADLE CORKSCREW TONGS'],
      ['At the back of the orchestra', 'DRUM CYMBAL GONG TRIANGLE'],
      ['On a jacket', 'LINING HOOD LAPEL POCKET'],
      ['No use without a hole', 'SIEVE FLUTE BUTTON BELT'],
    ],
    traps: [
      ['SIEVE', 0, 'SIEVE is in the kitchen drawer, and full of holes.'],
      ['FLUTE', 1, 'FLUTE is in the orchestra. Its holes make the tune.'],
      ['BUTTON', 2, 'BUTTON is on a jacket, held by the holes in it.'],
      ['BELT', 'clothes', 'BELT went well with the jacket, and needs one more hole after dinner.'],
    ],
  },
  {
    groups: [
      ['On the farm', 'BARN TRACTOR SCARECROW HAYSTACK'],
      ['A present for the host', 'FLOWERS CHOCOLATES CANDLE CARD'],
      ['Never quiet', 'STATION AIRPORT MARKET NEWSROOM'],
      ['They rhyme with a number', 'HEN GATE WINE HIVE', 'ten, eight, nine and five'],
    ],
    traps: [
      ['HEN', 0, 'HEN is on the farm. Count to ten.'],
      ['GATE', 0, 'GATE is on the farm, or at the AIRPORT. It rhymes with eight.'],
      ['WINE', 1, 'WINE is a present for the host. Nine bottles would be too many.'],
      ['HIVE', 2, 'HIVE is never quiet, at five or any other hour.'],
    ],
  },
  {
    groups: [
      ['It might prick you', 'NEEDLE CACTUS HEDGEHOG THISTLE'],
      ['Ways to say hello', 'WAVE HANDSHAKE BOW NOD'],
      ['Like a long afternoon with nothing to do', 'TEDIOUS ENDLESS DREARY DULL'],
      ['Hiding a musical instrument', 'THORN SHARP SALUTE HUMDRUM', 'HORN, HARP, LUTE and DRUM'],
    ],
    traps: [
      ['THORN', 0, 'THORN might prick you. Blow the HORN.'],
      ['SHARP', 0, 'SHARP is what NEEDLE and THORN are, around a HARP.'],
      ['SALUTE', 1, 'SALUTE is a hello, with a LUTE at the end.'],
      ['HUMDRUM', 2, 'HUMDRUM was dull. Listen for the DRUM.'],
      ['BOW', 'music', 'BOW plays the violin on other days.'],
    ],
  },
];
