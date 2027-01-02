// The words. A pack is lines of four: a hint that is true of all four, then the words, each a near neighbour of the
// others, so that one can stand in for another. No word is in two packs, and a
// test holds them to it. Everybody knows them, in Britain and in America, by its American name, and there are many true things to say of each. No
// brands and nobody alive today.

const pack = (id, name, about, text) => ({
  id,
  name,
  about,
  groups: text
    .trim()
    .split('\n')
    .map((line) => {
      const [hint, words] = line.split(' | ');
      return { hint: hint.trim(), words: words.split(', ') };
    }),
});

export const PACKS = [
  pack(
    'house',
    'Around the House',
    'Every room, from doorbell to bath',
    `
    It heats something | Kettle, Toaster, Oven, Microwave
    It keeps things cold | Fridge, Freezer, Ice bucket, Ice cube tray
    It gets rid of dirt | Washing machine, Dishwasher, Vacuum cleaner, Mop
    You meet it at bedtime | Pillow, Blanket, Mattress, Pajamas
    You can sit on it | Sofa, Armchair, Rocking chair, Bar stool
    It gives light | Candle, Lamp, Chandelier, Lantern
    It hangs on a wall | Mirror, Clock, Painting, Calendar
    It gets you clean and dry | Bath, Shower, Sink, Towel
    Part of getting ready | Toothbrush, Hairbrush, Razor, Hairdryer
    You find it by the way in | Doorbell, Coat rack, Doormat, Key
    You go through or up it | Staircase, Corridor, Fire escape, Trapdoor
    Part of the house itself | Chimney, Roof, Attic, Basement
    It holds other things | Filing cabinet, Bookshelf, Drawer, Laundry basket
    It covers something | Curtain, Carpet, Wallpaper, Tablecloth
    You use it at the table | Fork, Spoon, Teapot, Wine glass
    It cooks or cuts | Frying pan, Saucepan, Bread knife, Cheese grater
    You throw things away with it | Waste basket, Recycling bin, Compost heap, Paper shredder
    You go outside to find it | Shed, Greenhouse, Hammock, Garden gnome
    It is small and always lost | Remote control, Sock, Scissors, Tape measure
    It keeps you warm | Fireplace, Radiator, Hot water bottle, Slippers
    It looks after what you wear | Iron, Shoe polish, Coat hanger, Needle and thread
  `,
  ),
  pack(
    'food',
    'On Your Plate',
    'Breakfast, dinner and what you sneak in between',
    `
    You eat it with your hands | Pizza, Burger, Sandwich, Hot dog
    It was dug out of the ground once | French fries, Carrot, Mashed potato, Baked potato
    It is cold and sweet | Ice cream, Sorbet, Milkshake, Frozen yogurt
    It is baked and sweet | Birthday cake, Doughnut, Brownie, Apple pie
    A breakfast | Cereal, Pancake, Boiled egg, Croissant
    A whole country is known for it | Sushi, Curry, Taco, Spaghetti
    A fruit that hangs on a tree | Banana, Orange, Cherry, Lemon
    A fruit with a tough outside | Pineapple, Coconut, Watermelon, Avocado
    It makes your eyes or mouth water | Onion, Garlic, Chili, Mustard
    A vegetable children push away | Broccoli, Brussels sprouts, Cabbage, Spinach
    You drink it hot | Coffee, Tea, Hot chocolate, Soup
    You drink it cold | Lemonade, Orange juice, Champagne, Iced tea
    It is in the cupboard | Flour, Rice, Sugar, Salt
    You spread it | Butter, Jam, Honey, Peanut butter
    It comes from the sea | Lobster, Shrimp, Oyster, Seaweed
    A vegetarian leaves it | Sausage, Bacon, Steak, Meatball
    You have it at the movies or the fair | Popcorn, Pretzel, Nachos, Churros
    It sticks to your teeth | Chewing gum, Toffee, Licorice, Marshmallow
    It wobbles or runs | Maple syrup, Custard, Gravy, Yogurt
    It smells strong | Blue cheese, Anchovy, Pickle, Vinegar
    It has layers | Lasagna, Tiramisu, Wedding cake, Club sandwich
  `,
  ),
  pack(
    'creatures',
    'Creatures',
    'Fur, feathers, fins and far too many legs',
    `
    It lives in the house | Cat, Hamster, Goldfish, Parrot
    It is on the farm | Cow, Pig, Sheep, Goat
    It is bigger than a car | Elephant, Whale, Hippopotamus, Giraffe
    It could eat you | Lion, Crocodile, Shark, Polar bear
    It swings or hangs about | Monkey, Sloth, Bat, Gorilla
    It hops or bounces | Kangaroo, Rabbit, Frog, Grasshopper
    It has too many legs | Spider, Centipede, Octopus, Crab
    It buzzes or bites | Bee, Wasp, Mosquito, Fly
    It changes as it grows | Butterfly, Caterpillar, Tadpole, Dragonfly
    It is slow | Snail, Tortoise, Slug, Koala
    It has a long body | Snake, Worm, Eel, Weasel
    You would not want to hug it | Hedgehog, Porcupine, Sea urchin, Pufferfish
    A bird that cannot fly | Penguin, Ostrich, Emu, Dodo
    A bird with a reputation | Owl, Magpie, Vulture, Cuckoo
    A bird that shows off | Peacock, Flamingo, Swan, Turkey
    It lives near a river | Beaver, Otter, Duck, Heron
    It could carry your bags | Horse, Camel, Donkey, Llama
    It comes out at night | Fox, Badger, Moth, Raccoon
    It swims in the sea | Dolphin, Seal, Jellyfish, Seahorse
    It has stripes, spots or patches | Zebra, Tiger, Leopard, Panda
    Nobody wants it in the kitchen | Rat, Mouse, Ant, Cockroach
  `,
  ),
  pack(
    'places',
    'Places to Go',
    'Somewhere you have been, or would like to',
    `
    It is very tall | Lighthouse, Windmill, Skyscraper, Clock tower
    You go there to be entertained | Concert hall, Theater, Circus, Nightclub
    You go there to look | Museum, Zoo, Aquarium, Art gallery
    You go there with a list | Supermarket, Hardware store, Pharmacy, Post office
    You go there for a treat | Bakery, Ice cream parlor, Toy store, Bookstore
    You look at the clock there | Airport, Bus stop, Train station, Waiting room
    You sleep there | Hotel, Campsite, Log cabin, Hospital
    You go there to eat | Restaurant, Café, Drive-through, Food market
    You go there to get fit | Gym, Swimming pool, Ice rink, Climbing wall
    You have to be quiet | Library, Church, Courtroom, Recording studio
    You learn something there | School, University, Planetarium, Dance studio
    It is old and made of stone | Castle, Pyramid, Cathedral, Ancient ruins
    You go there for a day of fun | Theme park, Water park, Beach, Country fair
    It is far from anywhere | Desert island, North Pole, Rainforest, Oil rig
    You cannot simply walk out | Prison, Submarine, Maze, Elevator
    You go there to be looked after | Hair salon, Dentist, Spa, Vet
    It is noisy | Construction site, Bowling alley, Playground, Sports stadium
    It is under something | Tunnel, Coal mine, Cave, Wine cellar
    You meet people there | Pub, Park bench, Town square, Dog park
    It is a bit creepy | Graveyard, Haunted house, Dungeon, Empty office
    Things grow there | Farm, Orchard, Vineyard, Pumpkin patch
  `,
  ),
  pack(
    'jobs',
    'Day Jobs',
    'What people do all day, or once did',
    `
    They wear a uniform | Police officer, Firefighter, Soldier, Security guard
    They look after your body | Doctor, Nurse, Surgeon, Midwife
    They work with food | Chef, Waiter, Baker, Butcher
    They fix things | Plumber, Electrician, Mechanic, Locksmith
    They know their way about a house | Interior designer, Carpenter, Architect, Bricklayer
    They work with hair or skin | Barber, Tattoo artist, Makeup artist, Manicurist
    They take you somewhere | Pilot, Taxi driver, Bus driver, Sea captain
    They work with animals | Farmer, Zookeeper, Beekeeper, Jockey
    They perform | Actor, Magician, Stand-up comic, Ballet dancer
    They make music | Drummer, Opera singer, Orchestra conductor, Wedding DJ
    They find things out | Detective, Spy, Journalist, Archaeologist
    They work with words | Novelist, Librarian, Translator, Poet
    They work with numbers | Accountant, Banker, Cashier, Tax collector
    They tell people what to do | Judge, Referee, Sports coach, Film director
    They keep the place tidy | Window cleaner, Street cleaner, Chimney sweep, Butler
    They go where few people go | Astronaut, Deep-sea diver, Mountain guide, Polar explorer
    You buy something from them | Ice cream seller, Auctioneer, Florist, Car salesman
    They take risks | Stunt double, Lion tamer, Bomb disposal expert, Bodyguard
    They watch over others | Lifeguard, Babysitter, Shepherd, Air traffic controller
    They make things by hand | Tailor, Potter, Blacksmith, Jeweler
    They work with the dead or the past | Undertaker, Gravedigger, Museum guide, Antique dealer
  `,
  ),
  pack(
    'travel',
    'Getting About',
    'Wheels, wings, sails and sore feet',
    `
    It has two wheels | Bicycle, Motorcycle, Scooter, Chariot
    It has four wheels | Taxi, Sports car, Minibus, Go-kart
    It is long and carries many | Train, School bus, Double-decker bus, Monorail
    It comes to the rescue | Ambulance, Fire truck, Police car, Lifeboat
    It does heavy work | Tractor, Bulldozer, Crane, Cement mixer
    It flies | Airplane, Helicopter, Hot-air balloon, Glider
    It flies without a seat for you | Drone, Kite, Paper airplane, Weather balloon
    It leaves the Earth | Space rocket, Satellite, Space station, Moon buggy
    It moves on water without an engine | Canoe, Rowboat, Sailboat, Raft
    It moves on water with one | Ferry, Cruise ship, Speedboat, Fishing boat
    It is for the cold months | Toboggan, Snowshoes, Snowmobile, Ice skates
    You stand on it | Skateboard, Surfboard, Escalator, Roller skates
    You push it | Revolving door, Shopping cart, Wheelbarrow, Wheelchair
    It takes you up | Cable car, Chairlift, Ladder, Jet pack
    An animal helps | Horse and cart, Stagecoach, Dog sled, Reindeer sleigh
    You take it when you travel | Suitcase, Passport, Backpack, Boarding pass
    It tells you where to go | Map, Compass, Signpost, North Star
    Drivers slow down for it | Traffic light, Stop sign, Speed bump, Sharp bend
    It keeps you safe on the way | Seat belt, Life jacket, Parachute, Airbag
    It goes wrong on the way | Flat tire, Traffic jam, Lost luggage, Jet lag
    It gets you over or along | Bridge, Train track, Hiking trail, Stepping stones
  `,
  ),
  pack(
    'games',
    'Fun and Games',
    'Sports, hobbies and things to do on a wet Sunday',
    `
    Two teams and a ball | Dodgeball, Rugby, Basketball, Volleyball
    You hit something | Tennis, Badminton, Ping-pong, Baseball
    You hit it and then wait | Golf, Billiards, Croquet, Minigolf
    You aim | Darts, Archery, Bowling, Snowball fight
    You fight, with rules | Boxing, Judo, Fencing, Sumo wrestling
    You run | Marathon, Relay race, Hurdles, Three-legged race
    Both feet leave the ground | High jump, Pole vault, Trampoline, Long jump
    You get wet | Waterskiing, Water polo, Synchronized swimming, Scuba diving
    You go down a slope | Skiing, Snowboarding, Bobsled, Mountain biking
    You need a good head for heights | Rock climbing, Skydiving, Tightrope, Bungee jump
    You need to bend | Yoga, Gymnastics, Limbo, Touching your toes
    You play it on a table | Chess, Dominoes, Backgammon, Mahjong
    You need a king and a queen for it | Poker, House of cards, Solitaire, Blackjack
    You play it at a party | Musical chairs, Charades, Treasure hunt, Karaoke
    You play it outdoors as a child | Hide and seek, Hopscotch, Marbles, Leapfrog
    It is a puzzle | Jigsaw, Crossword, Sudoku, Riddle
    You bet or hope | Bingo, Lottery ticket, Roulette, Coin toss
    You do it with your hands | Knitting, Origami, Sewing, Juggling
    You do it quietly | Fishing, Birdwatching, Stamp collecting, Stargazing
    Fresh air is half the point | Gardening, Camping, Berry picking, Barbecue
    You do it indoors, with others | Cooking class, Book club, Choir practice, Escape room
  `,
  ),
  pack(
    'outdoors',
    'Out of Doors',
    'Weather, water, rocks and trees',
    `
    It falls from the sky | Rain, Snow, Hail, Meteorite
    It is a storm, or part of one | Thunder, Lightning, Tornado, Hurricane
    You see it in the sky by day | Sun, Cloud, Rainbow, Flock of geese
    You see it in the sky by night | Constellation, Shooting star, Northern lights, Milky Way
    It makes it hard to see | Fog, Sandstorm, Blizzard, Smoke
    It is frozen | Iceberg, Glacier, Icicle, Snowflake
    It is high | Mountain, Cliff, Volcano, Sand dune
    It never stands still | River, Waterfall, Wave, Whirlpool
    It is still water | Lake, Puddle, Pond, Swamp
    It is where land meets sea | Harbor, Lagoon, Pier, Island
    It shakes or slides | Earthquake, Avalanche, Landslide, Quicksand
    Part of a tree | Leaf, Branch, Root, Bark
    It has a trunk | Oak, Palm tree, Weeping willow, Christmas tree
    It is a flower | Rose, Sunflower, Daffodil, Tulip
    A plant you should not touch | Nettle, Cactus, Thistle, Poison ivy
    It grows where you did not plant it | Dandelion, Mushroom, Moss, Ivy
    An animal made it | Bird's nest, Cobweb, Molehill, Beehive
    You pick it up on a walk | Pebble, Pine cone, Acorn, Seashell
    It is worth digging for | Gold, Diamond, Fossil, Crude oil
    It is a time of year | Spring, Summer, Autumn, Winter
    It is there when the light changes | Shadow, Sunset, Eclipse, Twilight
  `,
  ),
  pack(
    'head',
    'Head to Toe',
    'What you wear, and what you wear it on',
    `
    It goes on your head | Top hat, Crown, Wig, Swimming cap
    It goes on your face | Glasses, Mask, Lipstick, Fake mustache
    You wear it below your chin | Scarf, Necklace, Tie, Cape
    It goes on your hands | Gloves, Wedding ring, Nail polish, Thimble
    It goes on your feet | Cowboy boots, High heels, Flip-flops, Ballet shoes
    It goes on your legs | Jeans, Tights, Shorts, Leggings
    You need it when it pours | Raincoat, Umbrella, Poncho, Hood
    You wear it when it is hot | Bikini, Sunglasses, Sun hat, Sandals
    You wear it when it is cold | Beanie, Long johns, Earmuffs, Snow boots
    You wear it for one day | Wedding dress, Graduation gown, Hospital gown, Tuxedo
    You wear it to work | Apron, Suit, Overalls, Name badge
    It holds something up or shut | Belt, Zipper, Button, Shoelace
    It comes from one country | Kilt, Kimono, Sari, Beret
    You wear it at home | Bathrobe, Old T-shirt, Hair curlers, Sweatpants
    You carry it | Handbag, Wallet, Walking stick, Briefcase
    It is on your face for good | Nose, Eyebrow, Chin, Freckles
    It is inside you | Heart, Brain, Stomach, Skeleton
    It bends | Elbow, Knee, Wrist, Ankle
    It grows | Beard, Fingernail, Stubble, Wisdom tooth
    Your body does it by itself | Sneeze, Hiccup, Yawn, Blush
    It is a mark on you | Tattoo, Bruise, Sunburn, Birthmark
  `,
  ),
  pack(
    'story',
    'Once Upon a Time',
    'Myths, monsters and people from the past',
    `
    No zoo has one | Dragon, Unicorn, Phoenix, Minotaur
    It is dead, more or less | Ghost, Vampire, Zombie, Mummy
    It is small and has magic | Fairy, Elf, Leprechaun, Genie
    It is huge | Giant, Cyclops, Sea monster, Yeti
    It is half and half | Mermaid, Centaur, Werewolf, Sphinx
    It lives in a castle | Princess, King, Knight, Jester
    It knows more than you do | Witch, Wizard, Fortune teller, Magic mirror
    It is something a witch has | Broomstick, Cauldron, Black cat, Book of spells
    It gives you what you want | Magic wand, Wishing well, Magic lamp, Lucky charm
    It comes when you are asleep | Tooth fairy, Santa Claus, Nightmare, Sandman
    It is about a girl and trouble | Cinderella, Sleeping Beauty, Snow White, Little Red Riding Hood
    It comes from Greek or Roman tales | Zeus, Medusa, Hercules, Trojan horse
    They took what was not theirs | Pirate, Robin Hood, Cat burglar, Bank robber
    They fought | Gladiator, Viking, Samurai, Cowboy
    They ruled | Cleopatra, Julius Caesar, Napoleon, Queen Victoria
    They had a very good idea | Albert Einstein, Isaac Newton, Leonardo da Vinci, Charles Darwin
    They went a long way | Christopher Columbus, Marco Polo, Captain Cook, Amelia Earhart
    They made great art | William Shakespeare, Vincent van Gogh, Mozart, Beethoven
    It is old and still standing | Stonehenge, Colosseum, Leaning Tower of Pisa, Great Wall of China
    You might see it in a museum | Guillotine, Treasure map, Crossbow, Suit of armor
    It is not there any more | Dinosaur, Atlantis, Titanic, Woolly mammoth
  `,
  ),
  pack(
    'days',
    'Big Days',
    'Days you remember, and a few you would rather not',
    `
    You wait twelve months for it | Birthday, Christmas, New Year's Eve, Halloween
    Two people and a promise | Wedding, Engagement, Honeymoon, Wedding anniversary
    It starts something | First day at school, Moving day, New job, Opening night
    It ends something | Funeral, Retirement party, Last day of school, Divorce
    You can fail it | Driving test, Job interview, Spelling test, Eye test
    What you wear matters there | Cocktail party, Prom night, Red carpet, Masked ball
    You go away for it | Safari, Road trip, Weekend trip, School trip
    You go out for it | First date, Blind date, Dinner party, Night at the opera
    There is a big crowd | Music festival, Street parade, Carnival, Protest march
    There is a loud noise | Fireworks, Fire drill, Drum solo, Car alarm
    You get something | Present, Medal, Promotion, Refund
    It is delivered to you | Postcard, Parking ticket, Love letter, Electricity bill
    You are embarrassed | Forgotten name, Falling over, Wrong number, Spilled drink
    You are in pain | Toothache, Broken leg, Bee sting, Stubbed toe
    You have a bad morning | Lost keys, Missed bus, Burnt toast, Alarm clock
    You need to find the right words | Best man's speech, Public speaking, Apology, School play
    You take a picture | Selfie, School photo, Family portrait, Passport photo
    You do it for someone else | Surprise party, Babysitting, Breakfast in bed, Blood donation
    Food is the point of it | Easter egg hunt, Picnic, Buffet lunch, Midnight snack
    You wait to know who won | Election, Photo finish, Talent show, Raffle
    It is about somebody very small | Baby shower, Baby monitor, First steps, Lullaby
  `,
  ),
  pack(
    'gadgets',
    'Bits and Gadgets',
    'Things with buttons, blades, batteries and bits missing',
    `
    You find it in a toolbox | Hammer, Screwdriver, Pliers, Saw
    It holds things together | Glue, Nail, Tape, Paper clip
    It has a battery | Smartphone, Smoke alarm, Hearing aid, Digital watch
    Sound goes in or comes out | Telephone, Walkie-talkie, Microphone, Headphones
    It has a screen | Television, Laptop, Arcade machine, Game console
    You write or draw with it | Pencil, Fountain pen, Chalk, Paintbrush
    You use it in an office | Printer, Stapler, Photocopier, Swivel chair
    It makes small things big | Microscope, Telescope, Magnifying glass, Binoculars
    It measures | Ruler, Bathroom scale, Thermometer, Stopwatch
    It tells the time without a battery | Sundial, Hourglass, Cuckoo clock, Church bell
    You take pictures or keep them | Camera, Photo album, Film projector, X-ray
    It catches something | Mousetrap, Fishing net, Butterfly net, Flypaper
    It keeps thieves out or in | Padlock, Safe, Handcuffs, Bike lock
    It is within reach as you work | Keyboard, Computer mouse, Notebook, Desk lamp
    It is all about air | Fan, Whistle, Bicycle pump, Leaf blower
    It cuts | Lawnmower, Chainsaw, Pocket knife, Pizza cutter
    It helps to get dinner ready | Cutting board, Corkscrew, Pressure cooker, Rolling pin
    Nobody needs to be there for it | Robot, Vending machine, Autopilot, Automatic door
    It is about to get something wet | Garden hose, Watering can, Bucket, Squirt gun
    Heat and smoke are not far off | Matches, Lighter, Fire extinguisher, Flamethrower
    It was everywhere once | Typewriter, Cassette tape, Phone booth, Floppy disk
  `,
  ),
  pack(
    'stage',
    'Showtime',
    'Music, films, art and the seats in the dark',
    `
    You blow into it | Trumpet, Saxophone, Flute, Bagpipes
    It has strings | Guitar, Violin, Harp, Banjo
    You hit it | Drum kit, Triangle, Xylophone, Tambourine
    It has keys | Piano, Accordion, Church organ, Synthesizer
    A child can play it | Recorder, Kazoo, Maracas, Ukulele
    It is a kind of music | Jazz, Opera, Heavy metal, Hip hop
    It is all in the feet | Tango, Waltz, Tap dance, Breakdancing
    You could watch it for two hours | Horror movie, Western, Cartoon, Silent movie
    You watch it on television | Soap opera, Weather forecast, Cooking show, Game show
    You see it at the circus | Clown, Trapeze, Unicycle, Human cannonball
    You see it at the theater | Puppet, Orchestra, Stage curtain, Understudy
    You hear it at a show | Applause, Encore, Heckler, Canned laughter
    You read it | Comic book, Newspaper, Diary, Dictionary
    You read it for thrills | Murder mystery, Ghost story, Fairy tale, Spy novel
    You see it on a wall | Graffiti, Movie poster, Mona Lisa, Cave painting
    It is art you can walk round | Statue, Sandcastle, Snowman, Totem pole
    You make it | Pottery, Collage, Finger painting, Papier mâché
    It changes what the audience sees | Costume, Fake blood, Stage makeup, Spotlight
    You need it to get in or to sit | Ticket, Front row, Backstage pass, Season ticket
    You wonder how it was done | Card trick, Rabbit from a hat, Sawing in half, Ventriloquism
    It gets stuck in your head | Jingle, Ringtone, National anthem, Nursery rhyme
  `,
  ),
  pack(
    'little',
    'Little Fists',
    'Easy ones, for children who can read a little',
    `
    You can pet it | Dog, Lamb, Chicken, Kitten
    You play with it | Ball, Doll, Teddy, Building blocks
    You play on it | Swing, Slide, Seesaw, Monkey bars
    You ride on it | Bus, Boat, Tricycle, Rocking horse
    It is good to eat | Apple, Grapes, Cheese, Strawberry
    It is sweet | Lollipop, Chocolate, Cupcake, Gingerbread man
    You drink it or drink from it | Milk, Water, Cup, Straw
    You wear it | Hat, Coat, Shoes, Mittens
    It is on you | Ears, Tummy, Hand, Toes
    You see it up high | Star, Moon, Bird, Tree house
    You see it at the seaside | Sand, Swimsuit, Starfish, Seagull
    You find it where it is wet | Fountain, Mud, Duckling, Rubber boots
    You see it on a school day | Teacher, Crayon, Lunch box, Pencil case
    You are sleepy when you see it | Bed, Night light, Bedtime story, Bunk bed
    It is in the bath | Bubbles, Rubber duck, Soap, Sponge
    It is in a story | Witch's hat, Three bears, Big bad wolf, Gingerbread house
    Somebody in the family | Baby, Grandma, Dad, Twins
    You see it on a birthday | Balloon, Party hat, Candles on a cake, Wrapping paper
    It is in the garden | Beetle, Inchworm, Flower, Fence
    It is very loud | Siren, Roar, Crying, Shouting
    You do it every day | Saying hello, Going to sleep, Getting dressed, Washing hands
  `,
  ),
];

for (const p of PACKS) p.words = p.groups.flatMap((g) => g.words);
