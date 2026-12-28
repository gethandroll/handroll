// The names of 776 exercises, from free-exercise-db (https://github.com/yuhonas/free-exercise-db), whose text is in the
// public domain under the Unlicense. Its pictures are not used: their rights are not cleared. Stretches are left out.
// A line is: id, name, group, muscle, equipment, what its sets hold, and other names people know it by. The id is left out
// where it is the name with underscores.
const LINES = `
~3/4 Sit-Up~core~abdominals~body~body~
~Ab Crunch Machine~core~abdominals~machine~weight~
~Ab Roller~core~abdominals~other~weight~Ab Wheel
~Advanced Kettlebell Windmill~core~abdominals~kettlebell~weight~
~Air Bike~core~abdominals~body~body~
~Alternate Hammer Curl~arms~biceps~dumbbell~weight~
~Alternate Heel Touchers~core~abdominals~body~body~
~Alternate Incline Dumbbell Curl~arms~biceps~dumbbell~weight~
~Alternate Leg Diagonal Bound~legs~quadriceps~body~body~
~Alternating Cable Shoulder Press~shoulders~shoulders~cable~weight~
~Alternating Deltoid Raise~shoulders~shoulders~dumbbell~weight~
~Alternating Floor Press~chest~chest~kettlebell~weight~
~Alternating Hang Clean~legs~hamstrings~kettlebell~weight~
Wind_Sprints~Alternating Hanging Knee Raises~core~abdominals~body~body~
~Alternating Kettlebell Press~shoulders~shoulders~kettlebell~weight~
~Alternating Kettlebell Row~back~middle back~kettlebell~weight~
~Alternating Renegade Row~back~middle back~kettlebell~weight~
Split_Squats~Alternating Split Squat Jumps~legs~hamstrings~body~body~
~Anti-Gravity Press~shoulders~shoulders~barbell~weight~
~Aqua Jogging~cardio~quadriceps~other~distance~
~Arnold Dumbbell Press~shoulders~shoulders~dumbbell~weight~Arnold Press (Dumbbell)
~Around The Worlds~chest~chest~dumbbell~weight~
~Assault Runner~cardio~quadriceps~machine~distance~
~Atlas Stone Trainer~back~lower back~other~weight~
~Atlas Stones~back~lower back~other~weight~
~Axle Deadlift~back~lower back~other~weight~
~Back Flyes - With Bands~shoulders~shoulders~bands~body~
~Backward Drag~legs~quadriceps~other~weight~
~Backward Medicine Ball Throw~shoulders~shoulders~medicine ball~weight~
~Balance Board~legs~calves~other~time~
~Ball Leg Curl~legs~hamstrings~exercise ball~body~
~Band Assisted Pull-Up~back~lats~other~assisted~Pull Up (Assisted)|Assisted Pull Up
~Band Good Morning~legs~hamstrings~bands~body~
~Band Good Morning (Pull Through)~legs~hamstrings~bands~body~
~Band Hip Adductions~legs~adductors~bands~body~
~Band Pull Apart~shoulders~shoulders~bands~body~
~Band Skull Crusher~arms~triceps~bands~body~
~Barbell Ab Rollout~core~abdominals~barbell~weight~
~Barbell Ab Rollout - On Knees~core~abdominals~barbell~weight~
Barbell_Bench_Press_-_Medium_Grip~Barbell Bench Press~chest~chest~barbell~weight~Bench Press (Barbell)|Bench Press|Flat Bench
~Barbell Curl~arms~biceps~barbell~weight~Bicep Curl (Barbell)
~Barbell Curls Lying Against An Incline~arms~biceps~barbell~weight~
~Barbell Deadlift~legs~glutes~barbell~weight~Deadlift (Barbell)|Deadlift
~Barbell Full Squat~legs~quadriceps~barbell~weight~
~Barbell Glute Bridge~legs~glutes~barbell~weight~
~Barbell Guillotine Bench Press~chest~chest~barbell~weight~
~Barbell Hack Squat~legs~quadriceps~barbell~weight~
~Barbell Hip Thrust~legs~glutes~barbell~weight~Hip Thrust (Barbell)|Hip Thrust
Barbell_Incline_Bench_Press_-_Medium_Grip~Barbell Incline Bench Press~chest~chest~barbell~weight~Incline Bench Press (Barbell)
~Barbell Incline Shoulder Raise~shoulders~shoulders~barbell~weight~
~Barbell Lunge~legs~quadriceps~barbell~weight~Lunge (Barbell)
~Barbell Rear Delt Row~shoulders~shoulders~barbell~weight~
~Barbell Rollout from Bench~core~abdominals~barbell~weight~
~Barbell Seated Calf Raise~legs~calves~barbell~weight~
~Barbell Shoulder Press~shoulders~shoulders~barbell~weight~
~Barbell Shrug~back~traps~barbell~weight~Shrug (Barbell)
~Barbell Shrug Behind The Back~back~traps~barbell~weight~
~Barbell Side Bend~core~abdominals~barbell~weight~
~Barbell Side Split Squat~legs~quadriceps~barbell~weight~
~Barbell Squat~legs~quadriceps~barbell~weight~Squat (Barbell)|Squat|Back Squat
~Barbell Squat To A Bench~legs~quadriceps~barbell~weight~
~Barbell Step Ups~legs~quadriceps~barbell~weight~
~Barbell Walking Lunge~legs~quadriceps~barbell~weight~
~Battling Ropes~shoulders~shoulders~other~weight~
~Bear Crawl Sled Drags~legs~quadriceps~other~weight~
~Bench Dips~arms~triceps~body~body~
~Bench Jump~legs~quadriceps~body~body~
~Bench Press - Powerlifting~arms~triceps~barbell~weight~
~Bench Press - With Bands~chest~chest~bands~body~
~Bench Press with Chains~arms~triceps~barbell~weight~
~Bench Sprint~legs~quadriceps~other~weight~
~Bent Over Barbell Row~back~middle back~barbell~weight~Bent Over Row (Barbell)|Barbell Row|Row
~Bent Over Dumbbell Rear Delt Raise With Head On Bench~shoulders~shoulders~dumbbell~weight~
~Bent Over Low-Pulley Side Lateral~shoulders~shoulders~cable~weight~
~Bent Over One-Arm Long Bar Row~back~middle back~barbell~weight~
~Bent Over Two-Arm Long Bar Row~back~middle back~barbell~weight~
~Bent Over Two-Dumbbell Row~back~middle back~dumbbell~weight~
~Bent Over Two-Dumbbell Row With Palms In~back~middle back~dumbbell~weight~
~Bent Press~core~abdominals~kettlebell~weight~
~Bent-Arm Barbell Pullover~back~lats~barbell~weight~
~Bent-Arm Dumbbell Pullover~chest~chest~dumbbell~weight~
~Bent-Knee Hip Raise~core~abdominals~body~body~
~Bicycling~cardio~quadriceps~other~distance~Cycling
~Bicycling, Stationary~cardio~quadriceps~machine~distance~Cycling (Indoor)|Exercise Bike
~Board Press~arms~triceps~barbell~weight~
~Body Tricep Press~arms~triceps~body~body~
~Body-Up~arms~triceps~body~body~
~Bodyweight Flyes~chest~chest~ez bar~weight~
~Bodyweight Mid Row~back~middle back~other~weight~
~Bodyweight Squat~legs~quadriceps~body~body~
~Bodyweight Walking Lunge~legs~quadriceps~body~body~
~Bosu Ball Cable Crunch With Side Bends~core~abdominals~cable~weight~
~Bottoms Up~core~abdominals~body~body~
~Bottoms-Up Clean From The Hang Position~arms~forearms~kettlebell~weight~
~Box Jump (Multiple Response)~legs~hamstrings~other~weight~
~Box Skip~legs~hamstrings~other~weight~
~Box Squat~legs~quadriceps~barbell~weight~
~Box Squat with Bands~legs~quadriceps~barbell~weight~
~Box Squat with Chains~legs~quadriceps~barbell~weight~
~Bradford/Rocky Presses~shoulders~shoulders~barbell~weight~
~Burpees~cardio~quadriceps~body~time~
~Butt Kicks~cardio~hamstrings~body~time~
~Butt Lift (Bridge)~legs~glutes~body~body~
~Butt-Ups~core~abdominals~body~body~
~Butterfly~chest~chest~machine~weight~Chest Fly (Machine)|Pec Deck|Butterfly (Pec Deck)
~Cable Chest Press~chest~chest~cable~weight~
~Cable Crossover~chest~chest~cable~weight~Cable Fly Crossovers|Cable Crossover
~Cable Crunch~core~abdominals~cable~weight~Cable Crunch
~Cable Deadlifts~legs~quadriceps~cable~weight~
~Cable Hammer Curls - Rope Attachment~arms~biceps~cable~weight~
~Cable Hip Adduction~legs~adductors~cable~weight~
~Cable Incline Pushdown~back~lats~cable~weight~
~Cable Incline Triceps Extension~arms~triceps~cable~weight~
~Cable Internal Rotation~shoulders~shoulders~cable~weight~
~Cable Iron Cross~chest~chest~cable~weight~
~Cable Judo Flip~core~abdominals~cable~weight~
~Cable Lying Triceps Extension~arms~triceps~cable~weight~
~Cable One Arm Tricep Extension~arms~triceps~cable~weight~
~Cable Preacher Curl~arms~biceps~cable~weight~
~Cable Rear Delt Fly~shoulders~shoulders~cable~weight~
~Cable Reverse Crunch~core~abdominals~cable~weight~
~Cable Rope Overhead Triceps Extension~arms~triceps~cable~weight~
~Cable Rope Rear-Delt Rows~shoulders~shoulders~cable~weight~
~Cable Russian Twists~core~abdominals~cable~weight~
~Cable Seated Crunch~core~abdominals~cable~weight~
~Cable Seated Lateral Raise~shoulders~shoulders~cable~weight~
~Cable Shoulder Press~shoulders~shoulders~cable~weight~
~Cable Shrugs~back~traps~cable~weight~
~Cable Wrist Curl~arms~forearms~cable~weight~
~Calf Press~legs~calves~machine~weight~
~Calf Press On The Leg Press Machine~legs~calves~machine~weight~
~Calf Raise On A Dumbbell~legs~calves~dumbbell~weight~
~Calf Raises - With Bands~legs~calves~bands~body~
~Calf-Machine Shoulder Shrug~back~traps~machine~weight~
~Car Deadlift~legs~quadriceps~other~weight~
~Car Drivers~shoulders~shoulders~barbell~weight~
~Carioca Quick Step~legs~adductors~body~body~
~Catch and Overhead Throw~back~lats~medicine ball~weight~
~Chain Handle Extension~arms~triceps~other~weight~
~Chain Press~chest~chest~other~weight~
~Chair Squat~legs~quadriceps~machine~weight~
~Chest Push (multiple response)~chest~chest~medicine ball~weight~
~Chest Push (single response)~chest~chest~medicine ball~weight~
~Chest Push from 3 point stance~chest~chest~medicine ball~weight~
~Chest Push with Run Release~chest~chest~medicine ball~weight~
~Chin-Up~back~lats~body~body~Chin Up
~Circus Bell~shoulders~shoulders~other~weight~
~Clean~legs~hamstrings~barbell~weight~
~Clean Deadlift~legs~hamstrings~barbell~weight~
~Clean Pull~legs~quadriceps~barbell~weight~
~Clean Shrug~back~traps~barbell~weight~
~Clean and Jerk~shoulders~shoulders~barbell~weight~
~Clean and Press~shoulders~shoulders~barbell~weight~
~Clean from Blocks~legs~quadriceps~barbell~weight~
~Clock Push-Up~chest~chest~body~body~
~Close-Grip Barbell Bench Press~arms~triceps~barbell~weight~Bench Press - Close Grip (Barbell)
~Close-Grip Dumbbell Press~arms~triceps~dumbbell~weight~
~Close-Grip EZ Bar Curl~arms~biceps~barbell~weight~
~Close-Grip EZ-Bar Curl with Band~arms~biceps~ez bar~weight~
~Close-Grip EZ-Bar Press~arms~triceps~ez bar~weight~
~Close-Grip Front Lat Pulldown~back~lats~cable~weight~
~Close-Grip Push-Up off of a Dumbbell~arms~triceps~body~body~
~Close-Grip Standing Barbell Curl~arms~biceps~barbell~weight~
~Cocoons~core~abdominals~body~body~
~Conan's Wheel~legs~quadriceps~other~time~
~Concentration Curls~arms~biceps~dumbbell~weight~Concentration Curl
~Cross Body Hammer Curl~arms~biceps~dumbbell~weight~
~Cross Over - With Bands~chest~chest~bands~body~
~Cross-Body Crunch~core~abdominals~body~body~
~Crucifix~shoulders~shoulders~other~time~
~Crunch - Hands Overhead~core~abdominals~body~body~
~Crunch - Legs On Exercise Ball~core~abdominals~exercise ball~body~
~Crunches~core~abdominals~body~body~Crunch
~Cuban Press~shoulders~shoulders~dumbbell~weight~
~Dead Bug~core~abdominals~body~body~
~Deadlift with Bands~back~lower back~barbell~weight~
~Deadlift with Chains~back~lower back~barbell~weight~
~Decline Barbell Bench Press~chest~chest~barbell~weight~
~Decline Close-Grip Bench To Skull Crusher~arms~triceps~barbell~weight~
~Decline Crunch~core~abdominals~body~body~
~Decline Dumbbell Bench Press~chest~chest~dumbbell~weight~
~Decline Dumbbell Flyes~chest~chest~dumbbell~weight~
~Decline Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Decline EZ Bar Triceps Extension~arms~triceps~barbell~weight~
~Decline Oblique Crunch~core~abdominals~body~body~
~Decline Push-Up~chest~chest~body~body~
~Decline Reverse Crunch~core~abdominals~body~body~
~Decline Smith Press~chest~chest~machine~weight~
~Deficit Deadlift~back~lower back~barbell~weight~
~Depth Jump Leap~legs~quadriceps~other~weight~
~Dip Machine~arms~triceps~machine~weight~
~Dips - Chest Version~chest~chest~other~weight~Chest Dip|Dip
~Dips - Triceps Version~arms~triceps~body~body~Triceps Dip
~Donkey Calf Raises~legs~calves~other~weight~
~Double Kettlebell Alternating Hang Clean~legs~hamstrings~kettlebell~weight~
~Double Kettlebell Jerk~shoulders~shoulders~kettlebell~weight~
~Double Kettlebell Push Press~shoulders~shoulders~kettlebell~weight~
~Double Kettlebell Snatch~shoulders~shoulders~kettlebell~weight~
~Double Kettlebell Windmill~core~abdominals~kettlebell~weight~
~Double Leg Butt Kick~legs~quadriceps~body~body~
~Downward Facing Balance~legs~glutes~exercise ball~time~
~Drag Curl~arms~biceps~barbell~weight~
~Drop Push~chest~chest~other~weight~
~Dumbbell Alternate Bicep Curl~arms~biceps~dumbbell~weight~
~Dumbbell Bench Press~chest~chest~dumbbell~weight~Bench Press (Dumbbell)
~Dumbbell Bench Press with Neutral Grip~chest~chest~dumbbell~weight~
~Dumbbell Bicep Curl~arms~biceps~dumbbell~weight~Bicep Curl (Dumbbell)
~Dumbbell Clean~legs~hamstrings~dumbbell~weight~
~Dumbbell Floor Press~arms~triceps~dumbbell~weight~
~Dumbbell Flyes~chest~chest~dumbbell~weight~Chest Fly (Dumbbell)
~Dumbbell Incline Row~back~middle back~dumbbell~weight~
~Dumbbell Incline Shoulder Raise~shoulders~shoulders~dumbbell~weight~
~Dumbbell Lunges~legs~quadriceps~dumbbell~weight~Lunge (Dumbbell)|Lunge
~Dumbbell Lying One-Arm Rear Lateral Raise~shoulders~shoulders~dumbbell~weight~
~Dumbbell Lying Pronation~arms~forearms~dumbbell~weight~
~Dumbbell Lying Rear Lateral Raise~shoulders~shoulders~dumbbell~weight~
~Dumbbell Lying Supination~arms~forearms~dumbbell~weight~
~Dumbbell One-Arm Shoulder Press~shoulders~shoulders~dumbbell~weight~
~Dumbbell One-Arm Triceps Extension~arms~triceps~dumbbell~weight~
~Dumbbell One-Arm Upright Row~shoulders~shoulders~dumbbell~weight~
~Dumbbell Prone Incline Curl~arms~biceps~dumbbell~weight~
~Dumbbell Raise~shoulders~shoulders~dumbbell~weight~
~Dumbbell Rear Lunge~legs~quadriceps~dumbbell~weight~
~Dumbbell Scaption~shoulders~shoulders~dumbbell~weight~
~Dumbbell Seated Box Jump~legs~quadriceps~dumbbell~weight~
~Dumbbell Seated One-Leg Calf Raise~legs~calves~dumbbell~weight~
~Dumbbell Shoulder Press~shoulders~shoulders~dumbbell~weight~Shoulder Press (Dumbbell)|Overhead Press (Dumbbell)|Seated Overhead Press (Dumbbell)
~Dumbbell Shrug~back~traps~dumbbell~weight~Shrug (Dumbbell)
~Dumbbell Side Bend~core~abdominals~dumbbell~weight~
~Dumbbell Squat~legs~quadriceps~dumbbell~weight~
~Dumbbell Squat To A Bench~legs~quadriceps~dumbbell~weight~
~Dumbbell Step Ups~legs~quadriceps~dumbbell~weight~
~Dumbbell Tricep Extension -Pronated Grip~arms~triceps~dumbbell~weight~
~EZ-Bar Curl~arms~biceps~ez bar~weight~
~EZ-Bar Skullcrusher~arms~triceps~ez bar~weight~Skullcrusher (Barbell)|Skullcrusher
~Elbow to Knee~core~abdominals~body~body~
~Elevated Back Lunge~legs~quadriceps~barbell~weight~
~Elevated Cable Rows~back~lats~cable~weight~
~Elliptical Trainer~cardio~quadriceps~machine~distance~Elliptical Trainer|Elliptical Machine
~Exercise Ball Crunch~core~abdominals~exercise ball~body~
~Exercise Ball Pull-In~core~abdominals~exercise ball~body~
~Extended Range One-Arm Kettlebell Floor Press~chest~chest~kettlebell~weight~
~External Rotation~shoulders~shoulders~dumbbell~weight~
~External Rotation with Band~shoulders~shoulders~bands~body~
~External Rotation with Cable~shoulders~shoulders~cable~weight~
~Face Pull~shoulders~shoulders~cable~weight~Face Pull (Cable)
~Fan Bike~cardio~quadriceps~machine~distance~
~Farmer's Walk~arms~forearms~other~time~Farmer's Walk|Farmers Walk
~Fast Skipping~legs~quadriceps~body~body~
~Finger Curls~arms~forearms~barbell~weight~
~Flat Bench Cable Flyes~chest~chest~cable~weight~
~Flat Bench Leg Pull-In~core~abdominals~body~body~
~Flat Bench Lying Leg Raise~core~abdominals~body~body~
~Flexor Incline Dumbbell Curls~arms~biceps~dumbbell~weight~
~Floor Glute-Ham Raise~legs~hamstrings~body~body~
~Floor Press~arms~triceps~barbell~weight~
~Floor Press with Chains~arms~triceps~barbell~weight~
~Flutter Kicks~legs~glutes~body~body~
~Forward Drag with Press~chest~chest~other~weight~
~Frankenstein Squat~legs~quadriceps~barbell~weight~
~Freehand Jump Squat~legs~quadriceps~body~body~
~Frog Hops~legs~quadriceps~body~body~
~Frog Sit-Ups~core~abdominals~body~body~
~Front Barbell Squat~legs~quadriceps~barbell~weight~Front Squat (Barbell)|Front Squat
~Front Barbell Squat To A Bench~legs~quadriceps~barbell~weight~
~Front Box Jump~legs~hamstrings~other~weight~
~Front Cable Raise~shoulders~shoulders~cable~weight~
~Front Cone Hops (or hurdle hops)~legs~quadriceps~other~weight~
~Front Dumbbell Raise~shoulders~shoulders~dumbbell~weight~
~Front Incline Dumbbell Raise~shoulders~shoulders~dumbbell~weight~
~Front Plate Raise~shoulders~shoulders~other~weight~
~Front Raise And Pullover~chest~chest~barbell~weight~
~Front Squat (Clean Grip)~legs~quadriceps~barbell~weight~
~Front Squats With Two Kettlebells~legs~quadriceps~kettlebell~weight~
~Front Two-Dumbbell Raise~shoulders~shoulders~dumbbell~weight~
~Full Range-Of-Motion Lat Pulldown~back~lats~cable~weight~
~Gironda Sternum Chins~back~lats~other~weight~
~Glute Ham Raise~legs~hamstrings~machine~weight~
~Glute Kickback~legs~glutes~body~body~
~Goblet Squat~legs~quadriceps~kettlebell~weight~Squat (Dumbbell)|Goblet Squat (Kettlebell)
~Good Morning~legs~hamstrings~barbell~weight~Good Morning (Barbell)
~Good Morning off Pins~legs~hamstrings~barbell~weight~
~Gorilla Chin/Crunch~core~abdominals~body~body~
~Hack Squat~legs~quadriceps~machine~weight~Hack Squat (Machine)|Hack Squat
~Hammer Curls~arms~biceps~dumbbell~weight~Hammer Curl (Dumbbell)|Hammer Curl
~Hammer Grip Incline DB Bench Press~chest~chest~dumbbell~weight~
~Handstand Push-Ups~shoulders~shoulders~body~body~
~Hang Clean~legs~quadriceps~barbell~weight~
~Hang Clean - Below the Knees~legs~quadriceps~barbell~weight~
~Hang Snatch~legs~hamstrings~barbell~weight~
~Hang Snatch - Below Knees~legs~hamstrings~barbell~weight~
~Hanging Bar Good Morning~legs~hamstrings~barbell~weight~
~Hanging Leg Raise~core~abdominals~body~body~Hanging Leg Raise
~Hanging Pike~core~abdominals~body~body~
~Heaving Snatch Balance~legs~quadriceps~barbell~weight~
~Heavy Bag Thrust~chest~chest~other~weight~
~High Cable Curls~arms~biceps~cable~weight~
~High Knees~cardio~quadriceps~body~time~
~Hiking~cardio~quadriceps~other~distance~
~Hill Sprints~cardio~quadriceps~body~distance~
~Hip Extension with Bands~legs~glutes~bands~body~
~Hip Flexion with Band~legs~quadriceps~bands~body~
~Hip Lift with Band~legs~glutes~bands~body~
~Hurdle Hops~legs~hamstrings~other~weight~
~Hyperextensions (Back Extensions)~back~lower back~other~weight~Back Extension (Hyperextension)|Back Extension
~Hyperextensions With No Hyperextension Bench~back~lower back~body~body~
~Incline Barbell Triceps Extension~arms~triceps~barbell~weight~
~Incline Bench Pull~back~middle back~barbell~weight~
~Incline Cable Chest Press~chest~chest~cable~weight~
~Incline Cable Flye~chest~chest~cable~weight~
~Incline Dumbbell Bench With Palms Facing In~chest~chest~dumbbell~weight~
~Incline Dumbbell Curl~arms~biceps~dumbbell~weight~
~Incline Dumbbell Flyes~chest~chest~dumbbell~weight~
~Incline Dumbbell Flyes - With A Twist~chest~chest~dumbbell~weight~
~Incline Dumbbell Press~chest~chest~dumbbell~weight~Incline Bench Press (Dumbbell)|Incline Dumbbell Bench Press
~Incline Hammer Curls~arms~biceps~dumbbell~weight~
~Incline Inner Biceps Curl~arms~biceps~dumbbell~weight~
~Incline Push-Up~chest~chest~body~body~
~Incline Push-Up Close-Grip~arms~triceps~body~body~
~Incline Push-Up Depth Jump~chest~chest~other~weight~
~Incline Push-Up Medium~chest~chest~body~body~
~Incline Push-Up Reverse Grip~chest~chest~body~body~
~Incline Push-Up Wide~chest~chest~body~body~
~Internal Rotation with Band~shoulders~shoulders~bands~body~
~Inverted Row~back~middle back~other~weight~
~Inverted Row with Straps~back~middle back~other~weight~
~Iron Cross~shoulders~shoulders~dumbbell~weight~
~Isometric Chest Squeezes~chest~chest~body~time~
~Isometric Neck Exercise - Front And Back~shoulders~neck~body~time~
~Isometric Neck Exercise - Sides~shoulders~neck~body~time~
~Isometric Wipers~chest~chest~body~body~
~JM Press~arms~triceps~barbell~weight~
~Jackknife Sit-Up~core~abdominals~body~body~
~Janda Sit-Up~core~abdominals~body~body~
~Jefferson Squats~legs~quadriceps~barbell~weight~
~Jerk Balance~shoulders~shoulders~barbell~weight~
~Jerk Dip Squat~legs~quadriceps~barbell~weight~
~Jogging, Treadmill~cardio~quadriceps~machine~distance~
~Jumping Jacks~cardio~quadriceps~body~time~
~Keg Load~back~lower back~other~weight~
~Kettlebell Arnold Press~shoulders~shoulders~kettlebell~weight~
~Kettlebell Dead Clean~legs~hamstrings~kettlebell~weight~
~Kettlebell Figure 8~core~abdominals~kettlebell~weight~
~Kettlebell Halo~shoulders~shoulders~kettlebell~weight~
Kettlebell_Halo_With_Overhead_Extension~Kettlebell Halo with Overhead Extension~shoulders~shoulders~kettlebell~weight~
~Kettlebell Hang Clean~legs~hamstrings~kettlebell~weight~
~Kettlebell One-Legged Deadlift~legs~hamstrings~kettlebell~weight~
~Kettlebell Overhead Triceps Extension~arms~triceps~kettlebell~weight~
~Kettlebell Pass Between The Legs~core~abdominals~kettlebell~weight~
~Kettlebell Pirate Ships~shoulders~shoulders~kettlebell~weight~
~Kettlebell Pistol Squat~legs~quadriceps~kettlebell~weight~
~Kettlebell Seated Press~shoulders~shoulders~kettlebell~weight~
~Kettlebell Seesaw Press~shoulders~shoulders~kettlebell~weight~
~Kettlebell Sumo High Pull~back~traps~kettlebell~weight~
~Kettlebell Thruster~shoulders~shoulders~kettlebell~weight~
~Kettlebell Turkish Get-Up (Lunge style)~shoulders~shoulders~kettlebell~weight~
~Kettlebell Turkish Get-Up (Squat style)~shoulders~shoulders~kettlebell~weight~
~Kettlebell Windmill~core~abdominals~kettlebell~weight~
~Kickboard Swimming~cardio~quadriceps~other~distance~
~Kipping Muscle Up~back~lats~other~weight~
~Knee Tuck Jump~legs~hamstrings~body~body~
~Knee/Hip Raise On Parallel Bars~core~abdominals~other~weight~
~Kneeling Arm Drill~shoulders~shoulders~body~body~
~Kneeling Cable Crunch With Alternating Oblique Twists~core~abdominals~cable~weight~
~Kneeling Cable Triceps Extension~arms~triceps~cable~weight~
~Kneeling High Pulley Row~back~lats~cable~weight~
~Kneeling Jump Squat~legs~glutes~barbell~weight~
~Kneeling Single-Arm High Pulley Row~back~lats~cable~weight~
~Kneeling Squat~legs~glutes~barbell~weight~
~Landmine 180's~core~abdominals~barbell~weight~
~Landmine Linear Jammer~shoulders~shoulders~barbell~weight~
~Lateral Bound~legs~adductors~body~body~
~Lateral Box Jump~legs~adductors~other~weight~
~Lateral Cone Hops~legs~adductors~other~weight~
~Lateral Raise - With Bands~shoulders~shoulders~bands~body~
~Leg Extensions~legs~quadriceps~machine~weight~Leg Extension (Machine)|Leg Extension
~Leg Lift~legs~glutes~body~body~
~Leg Press~legs~quadriceps~machine~weight~Leg Press (Machine)|Leg Press Horizontal (Machine)|Seated Leg Press (Machine)
~Leg Pull-In~core~abdominals~body~body~
~Leg-Over Floor Press~chest~chest~kettlebell~weight~
~Leverage Chest Press~chest~chest~machine~weight~
~Leverage Deadlift~legs~quadriceps~machine~weight~
~Leverage Decline Chest Press~chest~chest~machine~weight~
~Leverage High Row~back~middle back~machine~weight~
~Leverage Incline Chest Press~chest~chest~machine~weight~
~Leverage Iso Row~back~lats~machine~weight~
~Leverage Shoulder Press~shoulders~shoulders~machine~weight~
~Leverage Shrug~back~traps~machine~weight~
~Linear 3-Part Start Technique~legs~hamstrings~body~body~
~Linear Acceleration Wall Drill~legs~hamstrings~body~body~
~Linear Depth Jump~legs~quadriceps~other~weight~
~Log Lift~shoulders~shoulders~other~weight~
~London Bridges~back~lats~other~weight~
~Low Cable Crossover~chest~chest~cable~weight~
~Low Cable Triceps Extension~arms~triceps~cable~weight~
~Low Pulley Row To Neck~shoulders~shoulders~cable~weight~
~Lunge Pass Through~legs~hamstrings~kettlebell~weight~
~Lunge Sprint~legs~quadriceps~machine~weight~
~Lying Cable Curl~arms~biceps~cable~weight~
~Lying Cambered Barbell Row~back~middle back~barbell~weight~
~Lying Close-Grip Bar Curl On High Pulley~arms~biceps~cable~weight~
~Lying Close-Grip Barbell Triceps Extension Behind The Head~arms~triceps~barbell~weight~
~Lying Close-Grip Barbell Triceps Press To Chin~arms~triceps~ez bar~weight~
~Lying Dumbbell Tricep Extension~arms~triceps~dumbbell~weight~
~Lying Face Down Plate Neck Resistance~shoulders~neck~other~weight~
~Lying Face Up Plate Neck Resistance~shoulders~neck~other~weight~
~Lying High Bench Barbell Curl~arms~biceps~barbell~weight~
~Lying Leg Curls~legs~hamstrings~machine~weight~Lying Leg Curl (Machine)
~Lying Machine Squat~legs~quadriceps~machine~weight~
~Lying One-Arm Lateral Raise~shoulders~shoulders~dumbbell~weight~
~Lying Rear Delt Raise~shoulders~shoulders~dumbbell~weight~
~Lying Supine Dumbbell Curl~arms~biceps~dumbbell~weight~
~Lying T-Bar Row~back~middle back~machine~weight~
~Lying Triceps Press~arms~triceps~ez bar~weight~
~Machine Bench Press~chest~chest~machine~weight~Chest Press (Machine)
~Machine Bicep Curl~arms~biceps~machine~weight~
~Machine Preacher Curls~arms~biceps~machine~weight~
~Machine Shoulder (Military) Press~shoulders~shoulders~machine~weight~Seated Shoulder Press (Machine)|Shoulder Press (Machine)
~Machine Triceps Extension~arms~triceps~machine~weight~
~Medicine Ball Chest Pass~chest~chest~medicine ball~weight~
~Medicine Ball Full Twist~core~abdominals~medicine ball~weight~
~Medicine Ball Scoop Throw~shoulders~shoulders~medicine ball~weight~
~Middle Back Shrug~back~middle back~dumbbell~weight~
~Mixed Grip Chin~back~middle back~other~weight~
~Monster Walk~legs~abductors~bands~body~
~Mountain Climbers~legs~quadriceps~body~body~
~Moving Claw Series~legs~hamstrings~body~body~
~Muscle Snatch~legs~hamstrings~barbell~weight~
~Muscle Up~back~lats~other~weight~
~Narrow Stance Hack Squats~legs~quadriceps~machine~weight~
~Narrow Stance Leg Press~legs~quadriceps~machine~weight~
~Narrow Stance Squats~legs~quadriceps~barbell~weight~
~Natural Glute Ham Raise~legs~hamstrings~body~body~
~Neck Press~chest~chest~barbell~weight~
~Oblique Crunches~core~abdominals~body~body~
~Oblique Crunches - On The Floor~core~abdominals~body~body~
~Olympic Squat~legs~quadriceps~barbell~weight~
~One Arm Chin-Up~back~middle back~other~weight~
~One Arm Dumbbell Bench Press~chest~chest~dumbbell~weight~
~One Arm Dumbbell Preacher Curl~arms~biceps~dumbbell~weight~
~One Arm Floor Press~arms~triceps~barbell~weight~
~One Arm Lat Pulldown~back~lats~cable~weight~
~One Arm Pronated Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~One Arm Supinated Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~One Leg Barbell Squat~legs~quadriceps~barbell~weight~
~One-Arm Dumbbell Row~back~middle back~dumbbell~weight~Dumbbell Row|Bent Over One Arm Row (Dumbbell)|Bent Over Row (Dumbbell)
~One-Arm Flat Bench Dumbbell Flye~chest~chest~dumbbell~weight~
~One-Arm High-Pulley Cable Side Bends~core~abdominals~cable~weight~
~One-Arm Incline Lateral Raise~shoulders~shoulders~dumbbell~weight~
~One-Arm Kettlebell Clean~legs~hamstrings~kettlebell~weight~
~One-Arm Kettlebell Clean and Jerk~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Floor Press~chest~chest~kettlebell~weight~
~One-Arm Kettlebell Jerk~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Military Press To The Side~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Para Press~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Push Press~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Row~back~middle back~kettlebell~weight~
~One-Arm Kettlebell Snatch~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Split Jerk~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Split Snatch~shoulders~shoulders~kettlebell~weight~
~One-Arm Kettlebell Swings~legs~hamstrings~kettlebell~weight~
~One-Arm Long Bar Row~back~middle back~barbell~weight~
~One-Arm Medicine Ball Slam~core~abdominals~medicine ball~weight~
~One-Arm Open Palm Kettlebell Clean~legs~hamstrings~kettlebell~weight~
~One-Arm Overhead Kettlebell Squats~legs~quadriceps~kettlebell~weight~
~One-Arm Side Deadlift~legs~quadriceps~barbell~weight~
~One-Arm Side Laterals~shoulders~shoulders~dumbbell~weight~
~One-Legged Cable Kickback~legs~glutes~cable~weight~
~Open Palm Kettlebell Clean~legs~hamstrings~kettlebell~weight~
~Otis-Up~core~abdominals~other~weight~
~Overhead Cable Curl~arms~biceps~cable~weight~
~Overhead Slam~back~lats~medicine ball~weight~
~Overhead Squat~legs~quadriceps~barbell~weight~
~Pallof Press~core~abdominals~cable~weight~
~Pallof Press With Rotation~core~abdominals~cable~weight~
~Palms-Down Dumbbell Wrist Curl Over A Bench~arms~forearms~dumbbell~weight~
~Palms-Down Wrist Curl Over A Bench~arms~forearms~barbell~weight~
~Palms-Up Barbell Wrist Curl Over A Bench~arms~forearms~barbell~weight~
~Palms-Up Dumbbell Wrist Curl Over A Bench~arms~forearms~dumbbell~weight~
~Parallel Bar Dip~arms~triceps~other~weight~
~Physioball Hip Bridge~legs~glutes~exercise ball~body~
~Pin Presses~arms~triceps~barbell~weight~
~Plank~core~abdominals~body~time~Plank
~Plate Pinch~arms~forearms~other~time~
~Plate Twist~core~abdominals~other~weight~
~Platform Hamstring Slides~legs~hamstrings~other~weight~
~Plie Dumbbell Squat~legs~quadriceps~dumbbell~weight~
~Plyo Kettlebell Pushups~chest~chest~kettlebell~weight~
~Plyo Push-up~chest~chest~body~body~
~Power Clean~legs~hamstrings~barbell~weight~
~Power Clean from Blocks~legs~hamstrings~barbell~weight~
~Power Jerk~legs~quadriceps~barbell~weight~
~Power Partials~shoulders~shoulders~dumbbell~weight~
~Power Snatch~legs~hamstrings~barbell~weight~
~Power Snatch from Blocks~legs~quadriceps~barbell~weight~
~Power Stairs~legs~hamstrings~other~weight~
~Preacher Curl~arms~biceps~barbell~weight~Preacher Curl (Barbell)
~Preacher Hammer Dumbbell Curl~arms~biceps~dumbbell~weight~
~Press Sit-Up~core~abdominals~barbell~weight~
~Prone Manual Hamstring~legs~hamstrings~body~time~
~Prowler Sprint~cardio~hamstrings~other~distance~
~Pull Through~legs~glutes~cable~weight~
~Pullups~back~lats~body~body~Pull Up|Pull-up
~Push Press~shoulders~shoulders~barbell~weight~
~Push Press - Behind the Neck~shoulders~shoulders~barbell~weight~
~Push Up to Side Plank~chest~chest~body~body~
~Push-Up Wide~chest~chest~body~body~
~Push-Ups - Close Triceps Position~arms~triceps~body~body~
~Push-Ups With Feet Elevated~chest~chest~body~body~
~Push-Ups With Feet On An Exercise Ball~chest~chest~exercise ball~body~
~Pushups~chest~chest~body~body~Push Up|Push-up
~Pushups (Close and Wide Hand Positions)~chest~chest~body~body~
~Quick Leap~legs~quadriceps~other~weight~
~Rack Delivery~shoulders~shoulders~barbell~weight~
~Rack Pull with Bands~back~lower back~barbell~weight~
~Rack Pulls~back~lower back~barbell~weight~
~Recumbent Bike~cardio~quadriceps~machine~distance~
~Return Push from Stance~shoulders~shoulders~medicine ball~weight~
~Reverse Band Bench Press~arms~triceps~barbell~weight~
~Reverse Band Box Squat~legs~quadriceps~barbell~weight~
~Reverse Band Deadlift~back~lower back~barbell~weight~
~Reverse Band Power Squat~legs~quadriceps~barbell~weight~
~Reverse Band Sumo Deadlift~legs~hamstrings~barbell~weight~
~Reverse Barbell Curl~arms~biceps~barbell~weight~
~Reverse Barbell Preacher Curls~arms~biceps~ez bar~weight~
~Reverse Cable Curl~arms~biceps~cable~weight~
~Reverse Crunch~core~abdominals~body~body~
~Reverse Flyes~shoulders~shoulders~dumbbell~weight~
~Reverse Flyes With External Rotation~shoulders~shoulders~dumbbell~weight~
~Reverse Grip Bent-Over Rows~back~middle back~barbell~weight~
~Reverse Grip Triceps Pushdown~arms~triceps~cable~weight~
~Reverse Hyperextension~legs~hamstrings~machine~weight~
~Reverse Machine Flyes~shoulders~shoulders~machine~weight~Rear Delt Reverse Fly (Machine)|Reverse Fly (Machine)
~Reverse Plate Curls~arms~biceps~other~weight~
~Reverse Triceps Bench Press~arms~triceps~barbell~weight~
~Rickshaw Carry~arms~forearms~other~time~
~Rickshaw Deadlift~legs~quadriceps~other~weight~
~Ring Dips~arms~triceps~other~weight~
~Rocket Jump~legs~quadriceps~body~body~
~Rocking Standing Calf Raise~legs~calves~barbell~weight~
~Rocky Pull-Ups/Pulldowns~back~lats~other~weight~
~Romanian Deadlift~legs~hamstrings~barbell~weight~Romanian Deadlift (Barbell)|RDL
~Romanian Deadlift from Deficit~legs~hamstrings~barbell~weight~
~Rope Climb~back~lats~other~weight~
~Rope Crunch~core~abdominals~cable~weight~
~Rope Jumping~cardio~quadriceps~other~time~Jump Rope
~Rope Straight-Arm Pulldown~back~lats~cable~weight~
~Rowing, On Water~cardio~lats~other~distance~
~Rowing, Stationary~cardio~quadriceps~machine~distance~Rowing Machine|Rowing (Machine)
~Rucking~cardio~quadriceps~other~distance~
~Running, Outdoor~cardio~quadriceps~body~distance~Running
~Running, Treadmill~cardio~quadriceps~machine~distance~Treadmill|Running (Treadmill)
~Russian Twist~core~abdominals~body~body~
~Sandbag Load~legs~quadriceps~other~weight~
~Scapular Pull-Up~back~traps~body~body~
~Scissors Jump~legs~quadriceps~body~body~
~Seated Band Hamstring Curl~legs~hamstrings~other~weight~
~Seated Barbell Military Press~shoulders~shoulders~barbell~weight~
~Seated Barbell Twist~core~abdominals~barbell~weight~
~Seated Bent-Over One-Arm Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Seated Bent-Over Rear Delt Raise~shoulders~shoulders~dumbbell~weight~
~Seated Bent-Over Two-Arm Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Seated Cable Rows~back~middle back~cable~weight~Seated Cable Row|Seated Row (Cable)|Seated Cable Row - V Grip (Cable)
~Seated Cable Shoulder Press~shoulders~shoulders~cable~weight~
~Seated Calf Raise~legs~calves~machine~weight~Seated Calf Raise (Machine)|Seated Calf Raise
~Seated Close-Grip Concentration Barbell Curl~arms~biceps~barbell~weight~
~Seated Dumbbell Curl~arms~biceps~dumbbell~weight~
~Seated Dumbbell Inner Biceps Curl~arms~biceps~dumbbell~weight~
~Seated Dumbbell Palms-Down Wrist Curl~arms~forearms~dumbbell~weight~
~Seated Dumbbell Palms-Up Wrist Curl~arms~forearms~dumbbell~weight~
~Seated Dumbbell Press~shoulders~shoulders~dumbbell~weight~
~Seated Flat Bench Leg Pull-In~core~abdominals~body~body~
~Seated Good Mornings~back~lower back~barbell~weight~
~Seated Head Harness Neck Resistance~shoulders~neck~other~weight~
~Seated Leg Curl~legs~hamstrings~machine~weight~Seated Leg Curl (Machine)
~Seated Leg Tucks~core~abdominals~body~body~
~Seated One-Arm Dumbbell Palms-Down Wrist Curl~arms~forearms~dumbbell~weight~
~Seated One-Arm Dumbbell Palms-Up Wrist Curl~arms~forearms~dumbbell~weight~
~Seated One-arm Cable Pulley Rows~back~middle back~cable~weight~
~Seated Palm-Up Barbell Wrist Curl~arms~forearms~barbell~weight~
~Seated Palms-Down Barbell Wrist Curl~arms~forearms~barbell~weight~
~Seated Side Lateral Raise~shoulders~shoulders~dumbbell~weight~
~Seated Triceps Press~arms~triceps~dumbbell~weight~
~Seated Two-Arm Palms-Up Low-Pulley Wrist Curl~arms~forearms~cable~weight~
~See-Saw Press (Alternating Side Press)~shoulders~shoulders~dumbbell~weight~
~Shadow Boxing~cardio~shoulders~body~time~
~Shotgun Row~back~lats~cable~weight~
~Shoulder Press - With Bands~shoulders~shoulders~bands~body~
~Shuttle Runs~cardio~quadriceps~other~distance~
~Side Bridge~core~abdominals~body~time~Side Plank
~Side Hop-Sprint~legs~quadriceps~other~weight~
~Side Jackknife~core~abdominals~body~body~
~Side Lateral Raise~shoulders~shoulders~dumbbell~weight~Lateral Raise (Dumbbell)|Lateral Raise
~Side Laterals to Front Raise~shoulders~shoulders~dumbbell~weight~
~Side Standing Long Jump~legs~quadriceps~body~body~
~Side To Side Chins~back~lats~other~weight~
~Side to Side Box Shuffle~legs~quadriceps~other~weight~
~Single Dumbbell Raise~shoulders~shoulders~dumbbell~weight~
~Single Leg Butt Kick~legs~quadriceps~body~body~
~Single Leg Glute Bridge~legs~glutes~body~body~
~Single Leg Push-off~legs~quadriceps~other~weight~
~Single-Arm Cable Crossover~chest~chest~cable~weight~
~Single-Arm Linear Jammer~shoulders~shoulders~barbell~weight~
~Single-Arm Push-Up~chest~chest~body~body~
~Single-Cone Sprint Drill~legs~quadriceps~other~weight~
~Single-Leg High Box Squat~legs~quadriceps~other~weight~
~Single-Leg Hop Progression~legs~quadriceps~other~weight~
~Single-Leg Lateral Hop~legs~quadriceps~other~weight~
~Single-Leg Leg Extension~legs~quadriceps~machine~weight~
~Single-Leg Stride Jump~legs~quadriceps~other~weight~
~Sit-Up~core~abdominals~body~body~
~Skating~cardio~quadriceps~other~distance~
~Sled Drag - Harness~legs~quadriceps~other~weight~
~Sled Overhead Backward Walk~shoulders~shoulders~other~weight~
~Sled Overhead Triceps Extension~arms~triceps~other~weight~
~Sled Push~legs~quadriceps~other~weight~
~Sled Reverse Flye~shoulders~shoulders~other~weight~
~Sled Row~back~middle back~other~weight~
~Sledgehammer Swings~core~abdominals~other~weight~
~Smith Incline Shoulder Raise~shoulders~shoulders~barbell~weight~
~Smith Machine Behind the Back Shrug~back~traps~machine~weight~
~Smith Machine Bench Press~chest~chest~machine~weight~Bench Press (Smith Machine)
~Smith Machine Bent Over Row~back~middle back~machine~weight~
~Smith Machine Calf Raise~legs~calves~machine~weight~
~Smith Machine Close-Grip Bench Press~arms~triceps~machine~weight~
~Smith Machine Decline Press~chest~chest~machine~weight~
~Smith Machine Hang Power Clean~legs~hamstrings~machine~weight~
~Smith Machine Hip Raise~core~abdominals~machine~weight~
~Smith Machine Incline Bench Press~chest~chest~machine~weight~
~Smith Machine Leg Press~legs~quadriceps~machine~weight~
~Smith Machine One-Arm Upright Row~shoulders~shoulders~machine~weight~
~Smith Machine Overhead Shoulder Press~shoulders~shoulders~machine~weight~
~Smith Machine Pistol Squat~legs~quadriceps~machine~weight~
~Smith Machine Reverse Calf Raises~legs~calves~machine~weight~
~Smith Machine Squat~legs~quadriceps~machine~weight~Squat (Smith Machine)
~Smith Machine Stiff-Legged Deadlift~legs~hamstrings~machine~weight~
~Smith Machine Upright Row~back~traps~machine~weight~
~Smith Single-Leg Split Squat~legs~quadriceps~machine~weight~
~Snatch~legs~quadriceps~barbell~weight~
~Snatch Balance~legs~quadriceps~barbell~weight~
~Snatch Deadlift~legs~hamstrings~barbell~weight~
~Snatch Pull~legs~hamstrings~barbell~weight~
~Snatch Shrug~back~traps~barbell~weight~
~Snatch from Blocks~legs~quadriceps~barbell~weight~
~Speed Band Overhead Triceps~arms~triceps~bands~body~
~Speed Box Squat~legs~quadriceps~barbell~weight~
~Speed Squats~legs~quadriceps~barbell~weight~
~Spell Caster~core~abdominals~dumbbell~weight~
~Spider Crawl~core~abdominals~body~body~
~Spider Curl~arms~biceps~ez bar~weight~
~Split Clean~legs~quadriceps~barbell~weight~
~Split Jerk~legs~quadriceps~barbell~weight~
~Split Jump~legs~quadriceps~body~body~
~Split Snatch~legs~hamstrings~barbell~weight~
~Split Squat with Dumbbells~legs~quadriceps~dumbbell~weight~Split Squat (Dumbbell)
~Sprints~cardio~quadriceps~body~distance~
~Squat Jerk~legs~quadriceps~barbell~weight~
~Squat with Bands~legs~quadriceps~barbell~weight~
~Squat with Chains~legs~quadriceps~barbell~weight~
~Squat with Plate Movers~legs~quadriceps~barbell~weight~
~Squats - With Bands~legs~quadriceps~bands~body~
~Stairmaster~cardio~quadriceps~machine~distance~Stair Machine|Climbing (Stairs)
~Standing Alternating Dumbbell Press~shoulders~shoulders~dumbbell~weight~
~Standing Barbell Calf Raise~legs~calves~barbell~weight~
~Standing Barbell Press Behind Neck~shoulders~shoulders~barbell~weight~
~Standing Bent-Over One-Arm Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Standing Bent-Over Two-Arm Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Standing Biceps Cable Curl~arms~biceps~cable~weight~
~Standing Bradford Press~shoulders~shoulders~barbell~weight~
~Standing Cable Chest Press~chest~chest~cable~weight~
~Standing Cable Lift~core~abdominals~cable~weight~
~Standing Cable Wood Chop~core~abdominals~cable~weight~
~Standing Calf Raises~legs~calves~machine~weight~Standing Calf Raise (Machine)|Calf Raise
~Standing Concentration Curl~arms~biceps~dumbbell~weight~
~Standing Dumbbell Calf Raise~legs~calves~dumbbell~weight~
~Standing Dumbbell Press~shoulders~shoulders~dumbbell~weight~
~Standing Dumbbell Reverse Curl~arms~biceps~dumbbell~weight~
~Standing Dumbbell Straight-Arm Front Delt Raise Above Head~shoulders~shoulders~dumbbell~weight~
~Standing Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Standing Dumbbell Upright Row~back~traps~dumbbell~weight~
~Standing Front Barbell Raise Over Head~shoulders~shoulders~barbell~weight~
~Standing Inner-Biceps Curl~arms~biceps~dumbbell~weight~
~Standing Leg Curl~legs~hamstrings~machine~weight~
~Standing Long Jump~legs~quadriceps~body~body~
~Standing Low-Pulley Deltoid Raise~shoulders~shoulders~cable~weight~
~Standing Low-Pulley One-Arm Triceps Extension~arms~triceps~cable~weight~
~Standing Military Press~shoulders~shoulders~barbell~weight~Overhead Press (Barbell)|Overhead Press|OHP|Shoulder Press (Barbell)|Strict Military Press (Barbell)
~Standing Olympic Plate Hand Squeeze~arms~forearms~other~time~
~Standing One-Arm Cable Curl~arms~biceps~cable~weight~
~Standing One-Arm Dumbbell Curl Over Incline Bench~arms~biceps~dumbbell~weight~
~Standing One-Arm Dumbbell Triceps Extension~arms~triceps~dumbbell~weight~
~Standing Overhead Barbell Triceps Extension~arms~triceps~barbell~weight~
~Standing Palm-In One-Arm Dumbbell Press~shoulders~shoulders~dumbbell~weight~
~Standing Palms-In Dumbbell Press~shoulders~shoulders~dumbbell~weight~
~Standing Palms-Up Barbell Behind The Back Wrist Curl~arms~forearms~barbell~weight~
~Standing Rope Crunch~core~abdominals~cable~weight~
~Standing Towel Triceps Extension~arms~triceps~body~body~
~Standing Two-Arm Overhead Throw~shoulders~shoulders~medicine ball~weight~
~Star Jump~legs~quadriceps~body~body~
~Step Mill~cardio~quadriceps~machine~distance~
~Step-up with Knee Raise~legs~glutes~body~body~
~Stiff Leg Barbell Good Morning~back~lower back~barbell~weight~
~Stiff-Legged Barbell Deadlift~legs~hamstrings~barbell~weight~
~Stiff-Legged Dumbbell Deadlift~legs~hamstrings~dumbbell~weight~
~Straight Bar Bench Mid Rows~back~middle back~barbell~weight~
~Straight Raises on Incline Bench~shoulders~shoulders~barbell~weight~
~Straight-Arm Dumbbell Pullover~chest~chest~dumbbell~weight~
~Straight-Arm Pulldown~back~lats~cable~weight~Straight Arm Lat Pulldown (Cable)
~Stride Jump Crossover~legs~quadriceps~other~weight~
~Sumo Deadlift~legs~hamstrings~barbell~weight~Sumo Deadlift (Barbell)
~Sumo Deadlift with Bands~legs~hamstrings~barbell~weight~
~Sumo Deadlift with Chains~legs~hamstrings~barbell~weight~
~Supine Chest Throw~arms~triceps~medicine ball~weight~
~Supine One-Arm Overhead Throw~core~abdominals~medicine ball~weight~
~Supine Two-Arm Overhead Throw~core~abdominals~medicine ball~weight~
~Suspended Fallout~core~abdominals~other~weight~
~Suspended Push-Up~chest~chest~other~weight~
~Suspended Reverse Crunch~core~abdominals~other~weight~
~Suspended Row~back~middle back~other~weight~
~Suspended Split Squat~legs~quadriceps~other~weight~
~Svend Press~chest~chest~other~weight~
~Swimming, Backstroke~cardio~lats~other~distance~
~Swimming, Breaststroke~cardio~chest~other~distance~
~Swimming, Butterfly~cardio~lats~other~distance~
~Swimming, Freestyle~cardio~lats~other~distance~
~T-Bar Row with Handle~back~middle back~barbell~weight~T Bar Row
~Tate Press~arms~triceps~dumbbell~weight~
~Thigh Abductor~legs~abductors~machine~weight~Hip Abduction (Machine)|Hip Abductor (Machine)
~Thigh Adductor~legs~adductors~machine~weight~Hip Adduction (Machine)|Hip Adductor (Machine)
~Tire Flip~legs~quadriceps~other~weight~
~Trail Running/Walking~cardio~quadriceps~body~distance~
~Trap Bar Deadlift~legs~quadriceps~other~weight~Deadlift (Trap Bar)
~Tricep Dumbbell Kickback~arms~triceps~dumbbell~weight~
~Triceps Overhead Extension with Rope~arms~triceps~cable~weight~
~Triceps Pushdown~arms~triceps~cable~weight~Triceps Pushdown|Tricep Pushdown|Triceps Pushdown (Cable - Straight Bar)
~Triceps Pushdown - Rope Attachment~arms~triceps~cable~weight~Triceps Rope Pushdown
~Triceps Pushdown - V-Bar Attachment~arms~triceps~cable~weight~
~Tuck Crunch~core~abdominals~body~body~
~Two-Arm Dumbbell Preacher Curl~arms~biceps~dumbbell~weight~
~Two-Arm Kettlebell Clean~shoulders~shoulders~kettlebell~weight~
~Two-Arm Kettlebell Jerk~shoulders~shoulders~kettlebell~weight~
~Two-Arm Kettlebell Military Press~shoulders~shoulders~kettlebell~weight~
~Two-Arm Kettlebell Row~back~middle back~kettlebell~weight~
~Underhand Cable Pulldowns~back~lats~cable~weight~
~Upright Barbell Row~shoulders~shoulders~barbell~weight~
~Upright Cable Row~back~traps~cable~weight~
~Upright Row - With Bands~back~traps~bands~body~
~V-Bar Pulldown~back~lats~cable~weight~
~V-Bar Pullup~back~lats~body~body~
~Vertical Swing~legs~hamstrings~dumbbell~weight~
~Walking, Outdoor~cardio~quadriceps~body~distance~Walking
~Walking, Treadmill~cardio~quadriceps~machine~distance~
~Weighted Ball Hyperextension~back~lower back~exercise ball~body~
~Weighted Ball Side Bend~core~abdominals~exercise ball~body~
~Weighted Bench Dip~arms~triceps~other~weight~
~Weighted Crunches~core~abdominals~medicine ball~weight~
~Weighted Jump Squat~legs~quadriceps~barbell~weight~
~Weighted Pull Ups~back~lats~other~weight~
~Weighted Sissy Squat~legs~quadriceps~barbell~weight~
~Weighted Sit-Ups - With Bands~core~abdominals~other~weight~
~Weighted Squat~legs~quadriceps~other~weight~
~Wide Stance Barbell Squat~legs~quadriceps~barbell~weight~
~Wide Stance Stiff Legs~legs~hamstrings~barbell~weight~
~Wide-Grip Barbell Bench Press~chest~chest~barbell~weight~
~Wide-Grip Decline Barbell Bench Press~chest~chest~barbell~weight~
~Wide-Grip Decline Barbell Pullover~chest~chest~barbell~weight~
~Wide-Grip Lat Pulldown~back~lats~cable~weight~Lat Pulldown (Cable)|Lat Pulldown
~Wide-Grip Pulldown Behind The Neck~back~lats~cable~weight~
~Wide-Grip Rear Pull-Up~back~lats~body~body~
~Wide-Grip Standing Barbell Curl~arms~biceps~barbell~weight~
~Wrist Roller~arms~forearms~other~weight~
~Wrist Rotations with Straight Bar~arms~forearms~barbell~weight~
~Yoke Walk~legs~quadriceps~other~time~
~Zercher Squats~legs~quadriceps~barbell~weight~
~Zottman Curl~arms~biceps~dumbbell~weight~
~Zottman Preacher Curl~arms~biceps~dumbbell~weight~`;

export const EXERCISES = LINES.trim()
  .split('\n')
  .map((line) => {
    const [id, name, group, muscle, equipment, tracks, also] = line.split('~');
    return { id: id || name.replace(/[ /]/g, '_').replace(/[.()',&]/g, ''), name, group, muscle, equipment, tracks, also: also ? also.split('|') : [] };
  });

/** How each is done is in `how-0.json` and on, by id in order: the first id of each file. */
const HOW = [
  '3_4_Sit-Up',
  'Bent_Over_Low-Pulley_Side_Lateral',
  'Clean',
  'Dumbbell_Incline_Row',
  'Glute_Ham_Raise',
  'Kettlebell_Turkish_Get-Up_Lunge_style',
  'Narrow_Stance_Hack_Squats',
  'Power_Snatch',
  'Seated_Cable_Shoulder_Press',
  'Smith_Single-Leg_Split_Squat',
  'Standing_Towel_Triceps_Extension',
  'Wide-Grip_Rear_Pull-Up',
];
export const howFile = (id) => `how-${HOW.findLastIndex((first) => first <= id)}.json`;
