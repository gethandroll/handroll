// The decks the app comes with, all written for it. A card is a few words that friends can explain, act or hum, short enough
// to be read across a room: at most 32 letters, and no word over 15. Real people are only from history. `topic` says plainly
// what a deck is, `find` holds other words people look for it by, `about` sells it, and `face` is how faces.js draws it.
const deck = (id, name, topic, find, about, colour, face, text) => ({ id, name, topic, find, about, colour, face, cards: text.trim().split(/\s*\/\s*/) });

export const DECKS = [
  deck('mime', 'Shut Up and Show Me', 'Actions to act out', 'charades miming acting', 'Act it. Not one word.', '#ff2e7e', 'wild', `
    Building a flat-pack / Walking into a cobweb / Threading a needle / Parallel parking / Changing a duvet cover / Chasing a hat
    / Eating very hot soup / Ironing a shirt / Bathing a cat / Opening a stuck jar / Taking a selfie / Walking on hot sand
    / Milking a cow / Swatting a mosquito / Blowing up a balloon / Rowing a boat / Pulling a tooth / Walking five dogs
    / Hanging a picture / Learning to skate / Tasting a lemon / Reading a tiny menu / Pushing a broken car / Hailing a taxi
    / Flipping a pancake / Plucking an eyebrow / Carrying too many bags / Trying on tight jeans / Popping bubble wrap / Sneaking home late
    / Untangling fairy lights / Swimming with sharks / Sitting on wet paint / Getting a tattoo / Feeding a baby / Doing the splits
    / Tying a bow tie / Riding a camel / Climbing a ladder / Painting a ceiling / Juggling / Defusing a bomb / Lassoing a bull
    / Digging for treasure / Shaving a beard / Folding a fitted sheet / Waking a teenager / Putting in eye drops / Catching a fish
    / Being a statue / Brain freeze / Moonwalking / Sleepwalking / Tightrope walking / Arm wrestling / Hula hooping / Water skiing
    / Limbo dancing / Bungee jumping / Pole vaulting / Sumo wrestling / Belly dancing / Fire breathing / Knitting a scarf
    / Playing the harp / Conducting traffic / Conducting a choir / Mowing the lawn / Directing a film / Cracking a safe / Cutting onions
    / Peeling an orange / Making a snowman / Throwing a tantrum / Slipping on ice / Swallowing a fly / Hatching from an egg
    / Marching in a band / Kneading dough / Beekeeping / Karate chop / Opening a present / Hating the present / Winning a trophy
    / Dropping your ice cream / Fighting an umbrella / Losing a contact lens / Hiding behind a curtain / Riding a rollercoaster
    / Stuck in a lift / Waiting for the loo / Washing a big dog / Wearing new heels / Seeing a ghost / Holding in a sneeze
    / Being a puppet / Rocking a baby / Pumping up a tyre / Posting a letter / Stamping on grapes / Swinging on a vine
    / Milking the applause / Chopping wood / Building a sandcastle / Kissing a frog / Putting out a candle / Sweeping a chimney`),

  deck('film', 'And Action!', 'What happens in films', 'movies cinema tv hollywood', 'It is in every film you have ever seen, more or less.', '#5a2bff', 'cinema', `
    Car chase / Bank robbery / Final kiss / Kiss in the rain / Running through an airport / Slow-motion walk / Explosion / Sword fight at sea
    / Bar fight / Pie in the face / Prison escape / Jury verdict / Haunted doll / Creaky basement / It was all a dream / Evil twin / Mad scientist
    / Secret agent / Double agent / Villain with a cat / Henchman / Sidekick / Getaway driver / Hostage / Ransom note / Time machine
    / Alien invasion / Giant ape / Giant shark / Zombie outbreak / Vampire romance / Werewolf at midnight / Killer robot / Talking animal
    / Superhero landing / Secret identity / Origin story / Training montage / Underdog wins / Buddy cops / One last job / Heist crew
    / Laser security beams / Red wire or blue wire / Countdown clock / Undercover cop / Courtroom drama / Wedding interrupted / First date disaster
    / Makeover scene / High school dance / Prom queen / Food fight / Pillow fight / Road trip / Cowboy / Gold prospector / Showdown at noon / Stagecoach
    / Pirate ship / Treasure map / Cursed tomb / Quicksand trap / Rolling boulder / Rope bridge / Lost city / Jungle explorer / Shipwreck
    / Sinking liner / Plane with no pilot / Submarine battle / Gladiator arena / Knight in armour / Dragon attack / Fairy tale castle
    / Costume drama / Horse and carriage / Silent film / Black and white film / Musical number / Tap dance / Christmas film / Tear-jerker / Cartoon
    / Documentary / Disaster film / Horror film / Romantic comedy / Science fiction / Kung fu / Whodunnit / Space western / Sequel / Trilogy
    / Plot twist / Happy ending / Cliffhanger / Flashback / Blooper / Trailer / Opening credits / End credits / Subtitles / Bad dubbing
    / Back row seats / Three-D glasses / Red carpet / Award speech / Paparazzi / Film premiere / Green screen / Body double / Clapperboard
    / Casting audition / Autograph / Standing ovation / Film critic / Movie marathon`),

  deck('kids', 'Small Fry', 'For young children', 'easy children family', 'Easy ones, for players of six and up.', '#00c2ff', 'happy', `
    Dog / Cat / Fish / Cow / Pig / Frog / Duck / Lion / Bee / Snake / Monkey / Rabbit / Mouse / Horse / Teddy bear / Ball / Kite / Drum
    / Bicycle / Train / Bus / Boat / Rocket / Tractor / Fire engine / Digger / Moon / Sun / Rainbow / Snowman / Cloud / Puddle / Star
    / Banana / Apple / Cake / Ice cream / Pizza / Cheese / Egg / Carrot / Biscuit / Lollipop / Popcorn / Sandwich / Spoon / Cup / Bed
    / Chair / Door / Key / Clock / Lamp / Bath / Toothbrush / Soap / Hat / Shoe / Sock / Coat / Mitten / Pyjamas / Umbrella / Glasses
    / Pirate / Princess / King / Witch / Robot / Dragon / Fairy / Giant / Ghost / Clown / Superhero / Mermaid / Baby / Grandma
    / Doctor / Teacher / Nose / Tummy / Elbow / Foot / Ear / Tree / Flower / Leaf / Stick / Mud / Seaside / Bucket / Swing / Slide
    / Seesaw / Sandpit / Balloon / Birthday / Present / Candle / Hide and seek / Hopscotch / Tickle / Hiccup / Sneeze / Jump / Yawn
    / Skipping rope / Paint / Crayon / Scissors / Book / Bubble / Nest / Spider / Snail / Worm / Butterfly / Owl / Penguin
    / Dinosaur / Bedtime story / Piggyback / Paper plane / Jigsaw / Treehouse`),

  deck('animals', 'Fur, Fins and Feathers', 'Animals', 'pets wildlife zoo birds', 'Creatures great, small and slimy.', '#ff7a00', 'beast', `
    Giraffe / Aardvark / Hedgehog / Platypus / Sloth / Meerkat / Orangutan / Flamingo / Porcupine / Armadillo / Chameleon / Octopus
    / Jellyfish / Seahorse / Walrus / Narwhal / Blue whale / Swordfish / Pufferfish / Electric eel / Hammerhead shark / Clownfish
    / Lobster / Hermit crab / Starfish / Squid / Otter / Beaver / Badger / Raccoon / Skunk / Squirrel / Chipmunk / Hamster
    / Guinea pig / Ferret / Weasel / Mole / Bat / Fox / Wolf / Hyena / Cheetah / Panther / Snow leopard / Lynx / Polar bear / Panda
    / Koala / Kangaroo / Wombat / Tasmanian devil / Emu / Ostrich / Peacock / Pelican / Puffin / Seagull / Pigeon / Vulture
    / Bald eagle / Barn owl / Woodpecker / Kingfisher / Hummingbird / Parrot / Toucan / Cockatoo / Swan / Goose / Turkey / Rooster
    / Alpaca / Llama / Camel / Donkey / Zebra / Rhinoceros / Hippo / Warthog / Elephant / Gorilla / Baboon / Lemur / Moose / Reindeer
    / Bison / Yak / Highland cow / Mountain goat / Black sheep / Shetland pony / Poodle / Dachshund / Bulldog / Greyhound
    / Siamese cat / Tortoise / Iguana / Crocodile / Komodo dragon / Rattlesnake / Boa constrictor / Tadpole / Newt / Scorpion
    / Tarantula / Praying mantis / Stick insect / Ladybird / Dragonfly / Grasshopper / Dung beetle / Centipede / Caterpillar / Moth
    / Wasp / Cockroach / Head lice / Slug / Glow-worm / Silkworm / Sea urchin / Barnacle / Coral / Piranha / Salmon / Anteater`),

  deck('food', 'Second Helpings', 'Food and drink', 'eating cooking', 'Do not play this one hungry.', '#ffb000', 'greedy', `
    Spaghetti / Meatballs / Lasagne / Garlic bread / Mozzarella sticks / Burnt toast / Avocado / Guacamole / Tacos / Burrito / Nachos
    / Fish and chips / Mushy peas / Roast potatoes / Gravy / Yorkshire pudding / Bangers and mash / Baked beans / Full breakfast
    / Porridge / Pancakes / Waffles / Maple syrup / Croissant / Baguette / Bagel / Pretzel / Doughnut / Cinnamon roll / Banana bread
    / Carrot cake / Cheesecake / Tiramisu / Profiteroles / Trifle / Jelly / Custard / Rice pudding / Apple crumble / Mince pie
    / Gingerbread man / Fortune cookie / Macaron / Marshmallow / Candyfloss / Toffee apple / Popping candy / Chewing gum / Liquorice
    / Dark chocolate / Hot chocolate / Milkshake / Smoothie / Bubble tea / Iced coffee / Espresso / Lemonade / Ginger beer
    / Coconut / Pineapple / Watermelon / Pomegranate / Mango / Kiwi / Grapes / Blueberry / Cherry / Fig / Rhubarb / Aubergine
    / Sweetcorn / Asparagus / Artichoke / Brussels sprouts / Beetroot / Butternut squash / Mushroom / Olives / Pickled onion
    / Gherkin / Radish / Chilli / Wasabi / Sushi / Ramen / Dumplings / Spring roll / Fried rice / Pad thai / Satay / Green curry
    / Tikka masala / Poppadom / Naan / Samosa / Falafel / Hummus / Couscous / Paella / Chorizo / Risotto / Ravioli / Pesto / Fondue
    / Croque monsieur / Snails in butter / Oysters / Lobster roll / Hot dog / Cheeseburger / Onion rings / Coleslaw / Mac and cheese
    / Clam chowder / Chicken noodle soup / Tomato soup / Caesar salad / Soft-boiled egg / Scrambled eggs / Omelette / Quiche
    / Blue cheese / Sourdough starter / Marmalade / Peanut butter / Picnic / Leftovers / Midnight feast / Wedding cake`),

  deck('hum', 'Hum It', 'Songs to hum', 'music singing tunes', 'Tunes everybody knows. No words allowed.', '#ff3bd4', 'humming', `
    Happy Birthday / Jingle Bells / Silent Night / Deck the Halls / Twelve Days of Christmas / We Wish You a Merry Christmas / O Christmas Tree
    / Joy to the World / Away in a Manger / Auld Lang Syne / Twinkle Twinkle Little Star / Baa Baa Black Sheep / Three Blind Mice / Hickory Dickory Dock
    / Old MacDonald / Row Row Row Your Boat / London Bridge / Pop Goes the Weasel / Ring a Ring o' Roses / Incy Wincy Spider
    / Frere Jacques / Mary Had a Little Lamb / Hey Diddle Diddle / Jack and Jill / Rock-a-Bye Baby / This Old Man
    / Head Shoulders Knees and Toes / If You're Happy / Ten in the Bed / Ten Green Bottles / Five Little Ducks / Wheels on the Bus / Alphabet song
    / Bingo the dog / Oranges and Lemons / Pat-a-Cake / Polly Put the Kettle On / Little Bo Peep / Skip to My Lou
    / Yankee Doodle / Grand Old Duke of York / Coming Round the Mountain / Home on the Range / My Bonnie / Drunken Sailor / Danny Boy / Greensleeves / Loch Lomond
    / Scarborough Fair / Molly Malone / Waltzing Matilda / My Darling Clementine / Red River Valley / Amazing Grace / When the Saints
    / Swing Low Sweet Chariot / He's Got the Whole World / Kumbaya / Battle Hymn / Rule Britannia / Land of Hope and Glory / La Marseillaise
    / Star-Spangled Banner / O Canada / Hallelujah Chorus / Here Comes the Bride / Funeral march / Ode to Joy / Beethoven's Fifth / Fur Elise
    / Moonlight Sonata / The Four Seasons / Swan Lake / Sugar Plum Fairy / Nutcracker March / William Tell / Flight of the Bumblebee
    / Ride of the Valkyries / Hall of the Mountain King / Blue Danube / The Can-Can / Carmen / La Cucaracha / O Sole Mio / Brahms' Lullaby
    / Eine Kleine Nachtmusik / 1812 Overture / Entry of the Gladiators / The Entertainer / Chopsticks / Take Me Out to the Ball Game
    / Bicycle Built for Two / I Do Like the Seaside / Knees Up Mother Brown / For a Jolly Good Fellow / Hokey Cokey / The Conga / Reveille
    / Shave and a Haircut / Wedding march / Ice cream van tune / Snake charmer song / Circus music / Lullaby / Tango`),

  deck('jobs', 'Clocking In', 'Jobs', 'work careers occupations', 'What do you do all day?', '#3d4bff', 'stern', `
    Plumber / Electrician / Carpenter / Bricklayer / Roofer / Window cleaner / Chimney sweep / Gardener / Tree surgeon / Farmer
    / Shepherd / Beekeeper / Trawler skipper / Lighthouse keeper / Lifeguard / Firefighter / Paramedic / Surgeon / Dentist / Optician
    / Midwife / Vet / Pharmacist / Physio / Nurse / Detective / Judge / Barrister / Prison guard / Bodyguard / Traffic warden
    / Spy / Soldier / Astronaut / Pilot / Flight attendant / Train driver / Bus driver / Taxi driver / Lorry driver / Courier
    / Mail carrier / Toy maker / Baker / Butcher / Fishmonger / Greengrocer / Chef / Waiter / Barista / Bartender / Sommelier / Dishwasher
    / Pizza delivery / Crossing guard / Teacher's pet / Head teacher / Librarian / Professor / Archaeologist / Weather presenter
    / Newsreader / Journalist / Photographer / Film director / Stunt double / Movie extra / Make-up artist / Puppeteer / Magician
    / Ventriloquist / Stand-up comedian / Street performer / Ballet dancer / Opera singer / Drummer / DJ / Wedding singer
    / Wedding planner / Tailor / Hairdresser / Barber / Tattoo artist / Model / Personal trainer / Football manager / Referee / Jockey
    / Caddie / Estate agent / Accountant / Bank manager / Tax inspector / Auctioneer / Car dealer / Mechanic / Bin collector
    / Pest control / Cleaner / Babysitter / Dog walker / Lion tamer / Zookeeper / Snake charmer / Taxidermist / Undertaker
    / Grave digger / Vicar / Nun / Butler / Fortune teller / Private chef / Game designer / Hacker / Ice cream seller
    / Tour guide / Interpreter / Architect / Crane operator / Locksmith / Clockmaker / Piano tuner / Dog groomer / Santa's elf`),

  deck('trouble', 'Oh No, Not Again', 'Everyday disasters', 'embarrassing accidents funny', 'Small disasters everyone has had.', '#e60039', 'worried', `
    Phone at one percent / Reply all / Wrong group chat / Locked out / Stepping on a plug / Hair in the plughole / Bird poo on your head
    / Spinach in your teeth / Flies undone / Odd socks / Left the oven on / Missed the last bus / Fell asleep on the train
    / Forgot their name / Called teacher mum / Waved at a stranger / Talking on mute / Camera was on / Cracked screen / No loo roll
    / Empty milk carton / Red sock in the wash / Shrunk jumper / Wet sock / Flat tyre / Speeding ticket / Lost the car / Dead battery
    / Wrong way street / Airport sprint / Lost luggage / Forgot the passport / Middle seat / Crying baby on board / Sunburn / Sand everywhere
    / Seagull stole my chips / Dropped the wedding ring / Late for the wedding / Same outfit / Ripped trousers / Broken heel / Bad haircut
    / Accidental fringe / Eyebrows gone / Fake tan hands / Paper cut / Stubbed toe / Bitten tongue / Hiccups in a meeting
    / Rumbling tummy / Nosebleed / Garlic breath / Burnt the dinner / Set off smoke alarm / Soggy bottom / Forgot the candles
    / Power cut / Blocked toilet / Leaking roof / Ants in the kitchen / Spider in the bath / Mouse in the house / Wasp in the car
    / Cat on the keyboard / Dog ate my homework / Fell in the pond / Trod in dog mess / Stuck zip / Lost remote / Tangled headphones
    / Forgotten password / Computer update / Printer jam / Coffee on laptop / Pen exploded / Phone in the toilet / Liked an old photo
    / Alarm didn't go off / Pushed a pull door / Walked into glass / Head stuck in railings / Trolley with bad wheel / Card declined
    / Parcel left in the rain / Neighbour's drum kit / Karaoke gone wrong / Rain on the barbecue / Tent blew away / Sat on my glasses
    / Ink in my pocket / Toast butter side down / Melted ice cream / Shampoo in your eye / Hit reply too soon / Fell off the chair
    / Laughed at a funeral / Forgot the birthday / Chair made that noise / Trapped in a jumper / Someone took my lunch / Biscuit fell in the tea`),

  deck('house', 'Bottom Drawer', 'Things at home', 'objects household', 'Things you own. Somewhere.', '#00b8a0', 'sly', `
    Tin opener / Potato peeler / Cheese grater / Whisk / Rolling pin / Colander / Salad spinner / Garlic press / Corkscrew / Toaster
    / Kettle / Air fryer / Slow cooker / Microwave / Dishwasher tablet / Washing-up liquid / Rubber gloves / Tea towel / Oven glove
    / Fridge magnet / Shopping list / Bag of bags / Bin bag / Mop and bucket / Dustpan and brush / Carpet sweeper / Feather duster / Lint roller
    / Clothes peg / Washing line / Ironing board / Sewing kit / Spare button / Safety pin / Coat hanger / Shoehorn / Shoelace / Slippers
    / Dressing gown / Hot-water bottle / Electric blanket / Pillowcase / Mattress / Alarm clock / Bedside lamp / Light bulb
    / Extension lead / Phone charger / Remote control / Doorbell / Letterbox / Doormat / Spare key / Padlock / Curtain rail / Blinds
    / Cushion / Beanbag / Rocking chair / Sofa bed / Coffee table / Coaster / Bookshelf / Photo frame / Mirror / Vase / Scented candle
    / Matches / Fireplace / Smoke alarm / Radiator / Fan / Tea strainer / Jar of buttons / Snow globe / Spare hinge / Lawnmower / Wheelbarrow / Hosepipe
    / Watering can / Garden gnome / Bird feeder / Barbecue / Deckchair / Toolbox / Hammer / Screwdriver / Spirit level / Tape measure
    / Electric drill / Sticky tape / Superglue / Paintbrush / Stepladder / Toilet brush / Plunger / Shower curtain / Bath mat / Loofah
    / Rubber duck / Razor / Hairdryer / Tweezers / Nail clippers / Dental floss / Cotton bud / Plaster / Thermometer / Bathroom scales
    / Paper clip / Stapler / Rubber band / Birthday card / Wrapping paper / Pack of cards / Board game / Fairy lights / Dead pens
    / Mystery cable / Takeaway menu / Tiny screws / Old phone / Foreign coins / Dried-up glue / Batteries`),

  deck('noise', 'Make the Noise', 'Sounds to make', 'noises impressions', 'Sounds only. Your neighbours will love it.', '#a03bff', 'loud', `
    Boiling kettle / Squeaky door / Dripping tap / Ticking clock / Cuckoo clock / Creaking stairs / Popcorn popping / Bacon sizzling
    / Champagne cork / Fizzy drink opening / Slurping noodles / Blender / Vacuum cleaner / Washing machine spin / Hand dryer
    / Electric toothbrush / Gargling / Snoring / Loud chewing / Burp / Sneezing fit / Kiss / Whistling / Evil laugh / Fake laugh
    / Wolf howling / Angry goose / Cat fight / Purring cat / Dog begging / Braying donkey / Rooster at dawn / Turkey gobble / Owl at night
    / Charging elephant / Frog chorus / Bee in a jar / Mosquito in the dark / Rattle of a snake / Dolphin / Whale song / Seal clapping
    / Sheep / Horse galloping / Horse snorting / Chick hatching / Parrot copying you / Woodpecker at work / Steam train / Motorbike
    / Racing car / Car not starting / Car alarm / Reversing lorry / Squeaky brakes / Police siren / Helicopter / Plane taking off
    / Ship's horn / Submarine / Bicycle bell / Lift arriving / Train announcement / Dial-up internet / Phone on vibrate / Fax machine
    / Camera shutter / Typing fast / Printer at work / Cash register / Lottery machine / Game over / Laser gun / Robot walking
    / Sword fight / Spaceship landing / Alien talking / Zombie / Haunted corridor / Creepy music box / Thunder / Howling wind / Heavy rain
    / Waves on a beach / Volcano / Fireworks / Balloon deflating / Balloon popping / Whoopee cushion / Drum roll / Trumpet
    / Bagpipes / Electric guitar / Beatboxing / Yodelling / Opera singer warming up / Baby crying / Baby laughing / Ice cream van
    / Football crowd / Tennis rally / Bowling strike / Basketball bounce / Golf putt / Darts / Referee's whistle / Boxing bell
    / Slow handclap / Dentist's drill / Chainsaw / Hammering a nail / Sawing wood / Knocking at a door / Zip / Crackling fire / Tearing paper`),

  deck('sayings', 'As They Say', 'Sayings', 'phrases idioms proverbs', 'Finish the wisdom. Without the words.', '#c4f000', 'wise', `
    Piece of cake / Raining cats and dogs / Bull in a china shop / Elephant in the room / Barking up the wrong tree
    / Kill two birds with one stone / The early bird / Let the cat out of the bag / Cat got your tongue / Curiosity killed the cat
    / Every dog has its day / Let sleeping dogs lie / Hold your horses / Dark horse / Get off your high horse / Wild goose chase
    / Sitting duck / Water off a duck's back / Ugly duckling / Fish out of water / Big fish in a small pond / Plenty more fish in the sea
    / Can of worms / Butterflies in my stomach / Ants in your pants / Bee in your bonnet / The bee's knees / At a snail's pace
    / Crocodile tears / The lion's share / When pigs fly / Smell a rat / Quiet as a mouse / Wolf in sheep's clothing / Cry wolf
    / Bird's eye view / Free as a bird / Eat humble pie / Easy as pie / Finger in every pie / Spill the beans / Full of beans
    / Cool as a cucumber / Couch potato / Hot potato / Apple of my eye / Bad apple / Go bananas / Bite the bullet / Hard to swallow
    / Eyes bigger than your belly / Butter someone up / Bread and butter / Best thing since sliced bread / The big cheese
    / Like chalk and cheese / Pinch of salt / Salt of the earth / Cry over spilt milk / Storm in a teacup / Not my cup of tea / Sour grapes
    / Low-hanging fruit / Cherry on top / Icing on the cake / Have your cake and eat it / Under the weather / On cloud nine
    / Every cloud has a silver lining / Once in a blue moon / Over the moon / Reach for the stars / Tip of the iceberg / Break the ice
    / Skating on thin ice / Play with fire / No smoke without fire / Burn your bridges / Water under the bridge / In deep water
    / All in the same boat / Don't rock the boat / Missed the boat / Break a leg / Cold feet / Two left feet / Put your foot in it
    / Pull my leg / Cost an arm and a leg / Cold shoulder / Chip on your shoulder / Pain in the neck / Head over heels / Keep your hair on
    / Heart of gold / Eyes on the prize / I'm all ears / Turn a blind eye / Tongue tied / By the skin of my teeth / Fingers crossed
    / Rule of thumb / Green fingers / Rolling stone / Stuck between two stools / Needle in a haystack / The last straw
    / Beat about the bush / Turn over a new leaf / Out of the blue / Caught red-handed / White lie / Good as gold / Golden rule
    / Back to square one / Third wheel / Time flies / Actions speak louder / Hit the nail on the head / Burn the midnight oil
    / Better late than never / Two peas in a pod / Practice makes perfect`),

  deck('past', 'Dead Famous', 'Famous people', 'history celebrities legends stars music', 'Everyone here has left the party.', '#8c1cff', 'grand', `
    Cleopatra / Tutankhamun / Julius Caesar / Nero / Alexander the Great / Socrates / Aristotle / Archimedes / Pythagoras
    / Homer / Freddie Mercury / Spartacus / Nelson Mandela / David Bowie / Genghis Khan / Salvador Dali / Marco Polo / Confucius
    / Martin Luther King / Eric the Red / William the Conqueror / Richard the Lionheart / Joan of Arc / Leonardo da Vinci / Michelangelo
    / Elvis Presley / Galileo / Laurel and Hardy / Isaac Newton / Gutenberg / Columbus / Marilyn Monroe / Muhammad Ali / Captain Cook
    / Francis Drake / Blackbeard / Henry the Eighth / Anne Boleyn / Queen Elizabeth I / Guy Fawkes / Oliver Cromwell / Shakespeare
    / Charlie Chaplin / Agatha Christie / Louis the Fourteenth / Marie Antoinette / Neil Armstrong / Napoleon / James Dean / Tina Turner
    / Catherine the Great / Louis Armstrong / Rasputin / Casanova / Voltaire / Mozart / Beethoven / Bach / Vivaldi / Chopin / Tchaikovsky
    / George Washington / Thomas Jefferson / Ben Franklin / Abraham Lincoln / Harriet Tubman / Sitting Bull / Billy the Kid / Annie Oakley
    / John Lennon / Buffalo Bill / Wyatt Earp / Davy Crockett / Pocahontas / Bruce Lee / Bob Marley / Queen Victoria
    / Florence Nightingale / Coco Chanel / Charles Darwin / Charles Dickens / Jane Austen / Mary Shelley / Audrey Hepburn
    / Oscar Wilde / Mark Twain / Edgar Allan Poe / Jimi Hendrix / Ada Lovelace / Frida Kahlo / Karl Marx / Hans Andersen
    / Jules Verne / Alfred Hitchcock / Victor Hugo / Tolstoy / Vincent van Gogh / Claude Monet / Rembrandt / Pablo Picasso / Gustave Eiffel
    / Louis Pasteur / Marie Curie / Sigmund Freud / Nikola Tesla / Thomas Edison / Graham Bell / Wright brothers / Henry Ford
    / Ernest Shackleton / Captain Scott / Amelia Earhart / Harry Houdini / Emmeline Pankhurst / Gandhi / Albert Einstein`),

  deck('tales', 'Tall Tales', 'Myths and stories', 'fairy tales monsters books legends', 'Myths, monsters and once upon a time.', '#009e4f', 'magic', `
    Cinderella / Snow White / Sleeping Beauty / Rapunzel / Red Riding Hood / Big Bad Wolf / Goldilocks / Three Little Pigs
    / Hansel and Gretel / Rumpelstiltskin / Puss in Boots / Pinocchio / Peter Pan / Captain Hook / Tick-tock crocodile / Alice
    / White Rabbit / Mad Hatter / Cheshire Cat / Queen of Hearts / Humpty Dumpty / Jack and the Beanstalk / Golden goose / The Snow Queen
    / Princess and the pea / Emperor's new clothes / Pied Piper / Billy goats gruff / Troll under a bridge / Tortoise and hare
    / Boy who cried wolf / Beauty and the Beast / Frog prince / Aladdin / Genie of the lamp / Magic carpet / Ali Baba / Sinbad
    / Robin Hood / Friar Tuck / Maid Marian / King Arthur / Merlin / Sword in the stone / Round table / Holy grail / Lancelot
    / Saint George / Beowulf / Thor / Odin / Loki / Valkyrie / Zeus / Hera / Poseidon / Hades / Athena / Apollo / Aphrodite / Cupid
    / Hercules / Achilles / Wooden horse / Odysseus / Cyclops / Medusa / Minotaur / Pegasus / Icarus / Narcissus / Midas
    / Pandora's box / Three-headed dog / Siren / Sphinx / Anubis / Curse of the mummy / Phoenix / Unicorn / Griffin / Kraken
    / Loch Ness monster / Bigfoot / Yeti / Werewolf / Vampire / Count Dracula / Frankenstein / Headless horseman / Banshee
    / Leprechaun / Pot of gold / Goblin / Gnome / Ogre / Elf / Pixie / Tooth fairy / Fairy godmother / Glass slipper
    / Poisoned apple / Magic mirror / Crystal ball / Broomstick / Cauldron / Magic wand / Love potion / Spell gone wrong / Wishing well
    / Haunted house / Dragon's lair / Atlantis / Sherlock Holmes / Doctor Watson / Robinson Crusoe / Treasure Island / Moby Dick
    / Oliver Twist / Scrooge / Tiny Tim / Jekyll and Hyde / Invisible Man / Romeo and Juliet / Macbeth / Hamlet / Don Quixote / Zorro`),

  deck('places', 'Lost Luggage', 'Places', 'travel countries cities landmarks geography', 'Somewhere on this planet.', '#0077ff', 'tourist', `
    Paris / London / New York / Tokyo / Rome / Venice / Barcelona / Berlin / Amsterdam / Copenhagen / Stockholm / Reykjavik / Dublin
    / Edinburgh / Lisbon / Athens / Istanbul / Cairo / Marrakesh / Cape Town / Nairobi / Mumbai / Delhi / Bangkok / Singapore / Hong Kong
    / Shanghai / Beijing / Seoul / Sydney / Rio de Janeiro / Buenos Aires / Mexico City / Havana / Las Vegas / Los Angeles
    / Chicago / Miami / New Orleans / Hawaii / Alaska / Texas / Canada / Greenland / Iceland / Norway / Finland / Russia / Switzerland
    / Transylvania / Egypt / Madagascar / Kenya / Dubai / Nepal / Vietnam / Bali / Japan / New Zealand / Jamaica / Peru / Brazil
    / Eiffel Tower / Louvre / Big Ben / Tower Bridge / Stonehenge / Hadrian's Wall / Giant's Causeway / Colosseum / Leaning Tower of Pisa
    / Trevi Fountain / Vatican / Pompeii / Acropolis / Berlin Wall / Red Square / Great Wall of China / Forbidden City / Taj Mahal
    / Angkor Wat / Petra / The Pyramids / Table Mountain / Kilimanjaro / Mount Everest / Mount Fuji / Mont Blanc / Matterhorn / Vesuvius
    / Statue of Liberty / Times Square / Central Park / Empire State / Golden Gate Bridge / Alcatraz / Grand Canyon / Mount Rushmore
    / White House / Niagara Falls / Panama Canal / Machu Picchu / Easter Island / Amazon rainforest / Sugarloaf Mountain
    / Great Barrier Reef / Uluru / Sydney Opera House / Bondi Beach / Sahara / Dead Sea / River Nile / Suez Canal / Bermuda Triangle
    / North Pole / South Pole / The Equator / Traffic jam / Airport lounge / Duty free / Youth hostel / Campsite / Ski resort
    / Desert island / Roundabout / Motorway services / Theme park / Aquarium / Casino / Lighthouse / Oasis / Ghost town`),

  deck('sport', 'Good Sweat', 'Sport and games', 'fitness exercise', 'Games, matches and sore knees.', '#ff4a1c', 'sporty', `
    Football / Rugby / Cricket / Tennis / Table tennis / Badminton / Squash / Golf / Crazy golf / Hockey / Ice hockey / Basketball
    / Netball / Volleyball / Beach volleyball / Baseball / Rounders / Lacrosse / Handball / Dodgeball / Water polo / Swimming
    / Doggy paddle / Butterfly stroke / Belly flop / Diving board / Synchro swimming / Surfing / Windsurfing / Wakeboarding / Canoeing
    / Kayaking / Sailing / Scuba diving / Snorkelling / Skiing / Snowboarding / Ski jump / Bobsleigh / Curling / Figure skating
    / Speed skating / Skateboarding / Roller skating / Climbing wall / Abseiling / Mountaineering / Hiking / Orienteering / Marathon
    / Sprint / Relay race / Hurdles / High jump / Long jump / Javelin / Shot put / Discus / Hammer throw / Trampoline / Gymnastics / Cartwheel
    / Handstand / Balance beam / Rhythmic ribbon / Yoga / Pilates / Salsa class / Spin class / Press-up / Sit-up / Star jump / Squat
    / Bench press / Treadmill / Rowing machine / Skipping / Boxing / Kickboxing / Wrestling / Judo / Karate / Fencing / Archery / Darts match
    / Snooker / Pool / Ten-pin bowling / Lawn bowls / Croquet / Polo / Show jumping / Horse racing / Greyhound race / Bullseye / Cycling
    / Mountain biking / Yellow jersey / Stabilisers / Motor racing / Pit stop / Go-karting / Skydiving / Paragliding / Hang gliding
    / Penalty shoot-out / Red card / Own goal / Offside / Goalkeeper / Half-time oranges / Hat-trick / Mexican wave / Cheerleader
    / Team mascot / Gold medal / Podium / Olympic torch / Tug of war / Egg and spoon race / Sack race / Three-legged race
    / Sports day / Swimming goggles / Shin pads / Sweatband / Muddy boots / Stitch / Cramp / Foam finger / Chess / Paintball / Laser tag`),

  deck('old', 'Before Wifi', 'Nostalgia', 'retro eighties nineties childhood', 'Ask someone over thirty.', '#ff5fa8', 'retro', `
    Cassette tape / Rewinding with a pencil / Video rental shop / Late fees / Floppy disk / Phone box / Dial tone / Rotary phone / Phone book
    / Answering machine / Pager / Walkie-talkie / Prank call / Fighting for the phone / Texting with nine keys / Flip phone / Polyphonic ringtone
    / Snake on your phone / Chain letter / Pen pal / Postcard / Busy signal / Paper plane ticket / Alarm clock radio / Typewriter / Correction fluid
    / Carbon paper / Overhead projector / Chalkboard / Encyclopedia / Library card / Paper map / Asking directions / Road atlas
    / Disposable camera / Getting film developed / Slide projector / Red eye / Photo album / Portable CD player / Mix tape / Jukebox
    / Boombox / Record player / Transistor radio / Taping off the radio / Music video / Karaoke machine / Disco ball / Roller disco
    / Flares / Platform shoes / Shoulder pads / Leg warmers / Shell suit / Perm / Mullet / Beehive / Mohawk / Crimped hair
    / Frosted tips / Tie-dye / Double denim / Belt bag / Slap bracelet / Friendship bracelet / Mood ring / Lava lamp / Waterbed / Inflatable chair
    / Beaded curtain / Shag carpet / Avocado bathroom / Fondue set / Paper round / TV dinner / Tiny square TV / TV aerial
    / Static on the TV / TV guide / Film on a reel / Teletext / Saturday cartoons / Arcade machine / Joystick / Pinball / Blowing on cartridges
    / Virtual pet / Yo-yo / Marbles / Spinning top / Jacks / Conkers / Cat's cradle / Pogo stick / Space hopper / Roller skates / Paper doll
    / Sticker album / Swapping cards / Scratch and sniff / Invisible ink / Paper fortune teller / Glitter gel pen / Pencil case
    / Penny sweets / Milk in glass bottles / School dinners / Tuck shop / Ant farm / Screensaver / Solitaire at work / Internet cafe / Chat room
    / Burning a CD / Sat nav stuck on window / Cheque / Rabbit-ear aerial / Wind-down car window / Phone card / Dot matrix printer / Travel agent / Calculator watch / Handheld console`),

  deck('types', 'You Know the Type', 'Kinds of people', 'friends family personality', 'Everyone has one in the family.', '#00c853', 'smug', `
    Always late / Always early / Cries at weddings / Life of the party / Hums all day / Never texts back / Sends voice notes
    / Talks in the cinema / Tells you the ending / Laughs at own jokes / Loves a spreadsheet / Collects teapots / Has a guy for that
    / Knows a shortcut / Won't ask the way / Reads the manual / Loses the manual / Double dipper / Steals your chips / Just one more episode
    / Night owl / Morning person / Human alarm clock / Snooze button lover / Bed hogger / Duvet thief / Light sleeper / Sofa napper
    / Birthday planner / Hates surprises / Reuses gift bags / Keeps the receipt / Sore loser / Bad winner / Rule maker / Card cheat / Scorekeeper
    / Backseat driver / Car singer / Shower singer / Air guitarist / Dad dancer / First on the floor / Last to leave / Sneaky goodbye
    / Long goodbye / Hugger / Not a hugger / Close talker / Loud whisperer / Name forgetter / Know-it-all / One-upper / Storyteller
    / Chatterbox / Gossip / Secret keeper / Daydreamer / Worrier / Overpacker / Lost without a list / Plant parent / Cat person
    / Dog person / Talks to plants / Proud grandparent / New parent / Fun uncle / Cool aunt / Big sister / Baby of the family / Class clown
    / Homework copier / Bookworm / Birdwatcher / Trainspotter / Crossword fan / Bargain hunter / Coupon queen / Window shopper
    / Online returner / Coffee snob / Tea in a flask / Picky eater / Hot sauce on it all / Always offers seconds / Snack hider / Photographs dinner
    / Secret baker / Barbecue boss / Gym selfie taker / Wild swimmer / Marathon talker / Weekend cyclist / Yoga in the park / Camping fan
    / Shorts in winter / Always cold / Scarf in summer / Never has a coat / Forgets their glasses / Always smells lovely / Odd sock wearer
    / Sunglasses indoors / Thermostat guard / Tidy desk / Messy desk / Meeting snacker / Office prankster / Gadget fan / Phone on loud
    / Conspiracy fan / Star sign reader / Ghost believer / Lucky pants wearer / Weather watcher / Good neighbour / Curtain twitcher`),

  deck('wild', 'The Great Outside', 'Nature and space', 'weather outdoors science planets', 'Sky, sea, weather and the odd planet.', '#00a6d6', 'calm', `
    Thunderstorm / Lightning / Hailstones / Snowflake / Blizzard / Avalanche / Icicle / Frost / Fog / Drizzle / Heatwave / Drought
    / Tornado / Hurricane / Earthquake / Tsunami / Landslide / Eruption / Lava / Geyser / Hot spring / Quicksand / Whirlpool
    / Waterfall / Rapids / Riverbank / Swamp / Lagoon / Coral reef / Rock pool / High tide / Seashell / Pebble beach / Sand dune
    / Cliff edge / Cave / Stalactite / Canyon / Valley / Mountain top / Glacier / Iceberg / Rainforest / Bonfire / Campfire
    / Marshmallow stick / Sleeping bag / Tent peg / Compass / Walking stick / Backpack / Wellies / Raincoat / Binoculars / Stargazing
    / Shooting star / Milky Way / Big Dipper / North Star / Full moon / New moon / Eclipse / Sunset / Sunrise / Northern lights
    / Mercury / Venus / Mars / Jupiter / Saturn / Rings of Saturn / Neptune / Pluto / Black hole / Asteroid / Comet / Meteor crater
    / Satellite / Telescope / Space station / Moon landing / Zero gravity / Big Bang / Supernova / Oak tree / Weeping willow / Pine cone
    / Acorn / Palm tree / Cactus / Bamboo / Venus flytrap / Sunflower / Daisy chain / Dandelion clock / Four-leaf clover / Tulip
    / Rose thorn / Bluebell wood / Stinging nettle / Poison ivy / Moss / Toadstool / Fern / Seaweed / Lily pad / Autumn leaves / Compost
    / Hedge maze / Scarecrow / Haystack / Windmill / Vineyard / Orchard / Beehive honey / Bird bath / Spider's web / Molehill / Footprints
    / Fossil / Diamond / Amber / Gold rush / Volcano island / Magnet / Gravity / Echo / Rainwater barrel / Double rainbow / Shadow`),
];
