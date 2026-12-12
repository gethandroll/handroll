// Ingredient swaps: what can stand in for an ingredient, how much to use, and what to change.
// Matched by ingredient name, longest name first, so "buttermilk" wins over "milk".
import { parseIngredient, singular } from './pantry.js';

const s = (use, amount, how) => ({ use, amount, how });

const ENTRIES = [
  // ---------- grains and pasta ----------
  { names: ['orzo'], tip: 'Orzo cooks in about 10 minutes and drinks roughly twice its volume of liquid. Slower grains need more of both.', swaps: [
    s('Pearled barley', 'Same amount, dry', 'Simmer 25 to 30 minutes with about 1 more cup of liquid per cup of barley. Chewier and nuttier. In a one-pan dish, set quick-cooking vegetables aside while it simmers and stir them back in at the end.'),
    s('Pearl (Israeli) couscous', 'Same amount, dry', 'About 10 minutes and about the same liquid. The closest match.'),
    s('Ditalini or another small pasta', 'Same amount, dry', 'Cook to the package time. Add a splash more liquid if it runs dry.'),
    s('Arborio rice', 'Same amount, dry', 'Simmer 18 to 20 minutes with about 1½ times the liquid, stirring now and then. Creamier, like risotto.'),
    s('Quinoa', 'Same amount, dry', 'Rinse it. About 15 minutes and 2 cups liquid per cup. Lighter and less saucy.'),
  ] },
  { names: ['pearled barley', 'pearl barley', 'barley'], swaps: [
    s('Pearled farro', 'Same amount, dry', 'About the same time (20 to 30 minutes) and liquid. Very close in chew.'),
    s('Orzo', 'Same amount, dry', 'Only 10 minutes, with about two thirds of the liquid. Softer.'),
    s('Brown rice', 'Same amount, dry', 'About 40 to 45 minutes with 2 to 2½ cups liquid per cup.'),
  ] },
  { names: ['farro'], swaps: [
    s('Pearled barley', 'Same amount, dry', 'Same time and liquid, a little softer.'),
    s('Wheat berries', 'Same amount, dry', 'Much slower: 50 to 60 minutes.'),
    s('Brown rice', 'Same amount, dry', 'About 45 minutes. Less chewy.'),
  ] },
  { names: ['bulgur'], swaps: [
    s('Couscous', 'Same amount, dry', 'Pour over the same amount of boiling liquid, cover 5 minutes, fluff.'),
    s('Quinoa', 'Same amount, dry', 'Rinse, then simmer 15 minutes in 2 cups liquid per cup.'),
    s('Freekeh (cracked)', 'Same amount, dry', 'Simmer about 20 minutes. Smoky and chewier.'),
  ] },
  { names: ['couscous'], swaps: [
    s('Fine bulgur', 'Same amount, dry', 'Soak in the same amount of boiling liquid for 10 to 15 minutes.'),
    s('Quinoa', 'Same amount, dry', 'Simmer 15 minutes in 2 cups liquid per cup.'),
  ] },
  { names: ['pearl couscous', 'israeli couscous'], swaps: [
    s('Orzo', 'Same amount, dry', 'About the same time and liquid.'),
    s('Fregola', 'Same amount, dry', 'A few minutes longer. Toastier.'),
  ] },
  { names: ['quinoa'], swaps: [
    s('Bulgur', 'Same amount, dry', 'Simmer 10 to 12 minutes, or soak in boiling water.'),
    s('Couscous', 'Same amount, dry', 'Steep in the same amount of boiling liquid for 5 minutes.'),
    s('Millet', 'Same amount, dry', 'About 20 minutes in 2 cups liquid per cup.'),
  ] },
  { names: ['arborio rice', 'arborio', 'carnaroli rice', 'risotto rice'], swaps: [
    s('Carnaroli or Vialone Nano rice', 'Same amount', 'Same method. Holds its shape a little better.'),
    s('Pearled barley', 'Same amount', 'An "orzotto": about 30 minutes and more liquid. Less creamy, so finish with butter or cheese.'),
    s('Short-grain (sushi) rice', 'Same amount', 'Works in a pinch. Stir often and watch it, it goes soft sooner.'),
  ] },
  { names: ['white rice', 'jasmine rice', 'basmati rice', 'long grain rice', 'rice'], swaps: [
    s('Another white rice', 'Same amount', 'Jasmine, basmati and long-grain swap freely. Rinse basmati.'),
    s('Brown rice', 'Same amount', 'About 45 minutes with a bit more water.'),
    s('Cauliflower rice', 'About 2 cups per cup of cooked rice', 'Sauté 5 to 7 minutes with no added liquid.'),
  ] },
  { names: ['brown rice'], swaps: [
    s('White rice', 'Same amount', 'About 18 minutes with a little less water.'),
    s('Farro', 'Same amount', '25 to 30 minutes. Chewier.'),
  ] },
  { names: ['penne', 'rotini', 'fusilli', 'rigatoni', 'ziti', 'elbow', 'macaroni', 'bowtie', 'farfalle', 'shell', 'short pasta', 'pasta'], swaps: [
    s('Any short pasta', 'Same weight', 'Shapes with ridges or twists hold sauce best. Cook to the package time.'),
    s('Gluten-free pasta', 'Same weight', 'Usually cooks faster and gets mushy, so check 2 minutes early.'),
    s('Chickpea or lentil pasta', 'Same weight', 'More protein. Rinse after draining if it gets foamy.'),
  ] },
  { names: ['spaghetti', 'linguine', 'fettuccine', 'bucatini', 'angel hair', 'long pasta'], swaps: [
    s('Another long pasta', 'Same weight', 'Thin with light sauces, wide with rich ones.'),
    s('Zucchini noodles', 'About 1 medium zucchini per 2 oz pasta', 'Sauté 2 to 3 minutes, or just toss with hot sauce.'),
  ] },
  { names: ['egg noodle'], swaps: [
    s('Pappardelle or fettuccine', 'Same weight', 'Cook to the package time.'),
  ] },
  { names: ['gnocchi'], swaps: [
    s('Cheese tortellini', 'Same weight', 'Cook to the package time.'),
    s('Small potatoes', 'Same weight', 'Halve and roast or pan-fry until crisp.'),
  ] },
  { names: ['panko', 'breadcrumb', 'bread crumb'], swaps: [
    s('Panko or plain breadcrumbs', 'Same amount', 'Panko is crunchier; fine crumbs bind better in meatballs.'),
    s('Crushed crackers or cornflakes', 'Same amount', 'Saltier, so cut back on salt a little.'),
    s('Rolled oats, pulsed', 'Same amount', 'Good binder in meatloaf and meatballs.'),
  ] },
  { names: ['rolled oat', 'old fashioned oat', 'oat'], swaps: [
    s('Quick oats', 'Same amount', 'Softer texture. Fine in bars, cookies and overnight oats.'),
    s('Steel-cut oats', 'Same amount', 'Only for cooked oatmeal: 20 to 30 minutes simmering. Not for baking.'),
  ] },
  // ---------- flours, starches, leaveners ----------
  { names: ['all purpose flour', 'flour'], swaps: [
    s('Whole wheat flour', 'Up to half the flour', 'Add 1 to 2 teaspoons more liquid per cup. Denser and nuttier.'),
    s('Bread flour', 'Same amount', 'Chewier. Good in breads, not cakes.'),
    s('Gluten-free 1:1 baking flour', 'Same amount', 'Use one that already has xanthan gum.'),
    s('Cornstarch (for thickening only)', 'Half the amount', 'Mix with cold water first, then simmer 1 minute.'),
  ] },
  { names: ['self rising flour'], swaps: [
    s('All-purpose flour plus leavening', '1 cup flour + 1½ tsp baking powder + ¼ tsp salt', 'Per cup of self-rising flour.'),
  ] },
  { names: ['cake flour'], swaps: [
    s('All-purpose flour and cornstarch', 'Per cup: 1 cup flour minus 2 tbsp, plus 2 tbsp cornstarch', 'Sift together twice.'),
  ] },
  { names: ['cornstarch', 'corn starch'], swaps: [
    s('Arrowroot or potato starch', 'Same amount', 'Add near the end; it thins if boiled long.'),
    s('All-purpose flour', 'Twice the amount', 'Cook a few minutes so it doesn’t taste raw.'),
  ] },
  { names: ['baking powder'], swaps: [
    s('Baking soda and cream of tartar', 'Per tsp: ¼ tsp baking soda + ½ tsp cream of tartar', 'Mix and use right away.'),
  ] },
  { names: ['baking soda'], swaps: [
    s('Baking powder', 'About 3 times the amount', 'Rises less and tastes a little salty. Fine in a pinch for cookies and quick breads.'),
  ] },
  { names: ['cream of tartar'], swaps: [
    s('Lemon juice or white vinegar', 'Twice the amount', 'For stabilizing egg whites or with baking soda.'),
  ] },
  // ---------- dairy ----------
  { names: ['butter'], swaps: [
    s('Olive or neutral oil', '¾ the amount', 'Great for sautéing and in recipes that use melted butter. Not for creamed butter in cookies or cakes.'),
    s('Ghee', 'Same amount', 'Higher smoke point, nuttier.'),
    s('Coconut oil', 'Same amount', 'Works in most baking; a faint coconut taste unless refined.'),
    s('Salted butter (for unsalted)', 'Same amount', 'Cut added salt by about ¼ tsp per stick.'),
  ] },
  { names: ['heavy cream', 'whipping cream', 'heavy whipping cream', 'cream'], swaps: [
    s('Half-and-half', 'Same amount', 'Fine in sauces and soups over gentle heat. Won’t whip and can split if boiled hard.'),
    s('Milk and melted butter', 'Per cup: ¾ cup milk + ¼ cup butter', 'For cooking and baking. Won’t whip.'),
    s('Full-fat coconut milk', 'Same amount', 'Dairy-free. Adds a coconut note.'),
    s('Evaporated milk', 'Same amount', 'Lighter and slightly sweet. Good in soups and casseroles.'),
  ] },
  { names: ['half and half'], swaps: [
    s('Milk and cream', 'Half milk, half cream', 'Exact match.'),
    s('Whole milk and butter', 'Per cup: 1 cup milk minus 1 tbsp, plus 1 tbsp melted butter', 'For cooking and coffee.'),
  ] },
  { names: ['almond milk', 'oat milk', 'soy milk', 'cashew milk', 'plant milk', 'non dairy milk'], swaps: [
    s('Another unsweetened plant milk', 'Same amount', 'Oat and soy are creamiest; almond is thinnest. Skip vanilla versions in savory food.'),
    s('Dairy milk', 'Same amount', 'Works anywhere if dairy is fine.'),
    s('Light coconut milk (carton)', 'Same amount', 'Adds a faint coconut taste; good in oats and baking.'),
  ] },
  { names: ['whole milk', 'milk'], swaps: [
    s('Unsweetened oat, soy or almond milk', 'Same amount', 'Oat and soy are creamiest. Avoid vanilla versions in savory food.'),
    s('Evaporated milk and water', 'Half and half', 'Same as whole milk.'),
    s('Water and butter (savory only)', '1 cup water + 1 tbsp butter', 'In mashed potatoes or soups in a pinch.'),
  ] },
  { names: ['buttermilk'], swaps: [
    s('Milk and lemon juice or vinegar', '1 cup milk + 1 tbsp lemon juice or vinegar', 'Stir and let sit 5 to 10 minutes.'),
    s('Plain yogurt thinned with milk', '¾ cup yogurt + ¼ cup milk', 'Great in baking and marinades.'),
    s('Kefir', 'Same amount', 'Closest in tang and thickness.'),
  ] },
  { names: ['sour cream'], swaps: [
    s('Plain Greek yogurt', 'Same amount', 'Tangier. Stir into hot food off the heat so it doesn’t split.'),
    s('Crème fraîche', 'Same amount', 'Richer, and fine to simmer.'),
  ] },
  { names: ['greek yogurt', 'yogurt'], swaps: [
    s('Sour cream', 'Same amount', 'Richer, milder.'),
    s('Skyr', 'Same amount', 'Thick and tangy.'),
    s('Plain yogurt, strained', 'Same amount after straining', 'Strain in a coffee filter 1 to 2 hours to thicken.'),
  ] },
  { names: ['creme fraiche', 'crème fraîche'], swaps: [
    s('Sour cream', 'Same amount', 'Add off the heat; it can split if boiled.'),
    s('Mascarpone', 'Same amount', 'Richer and sweeter.'),
  ] },
  { names: ['cream cheese'], swaps: [
    s('Mascarpone', 'Same amount', 'Richer, less tangy. Add a squeeze of lemon.'),
    s('Neufchâtel', 'Same amount', 'Lighter version of the same thing.'),
    s('Ricotta, blended smooth', 'Same amount', 'Looser. Fine in dips and sauces, not cheesecake.'),
  ] },
  { names: ['ricotta'], swaps: [
    s('Cottage cheese, blended', 'Same amount', 'Drain it first. Saltier.'),
    s('Mascarpone', 'Same amount', 'Much richer.'),
  ] },
  { names: ['mascarpone'], swaps: [
    s('Cream cheese plus cream', '1 cup cream cheese + ¼ cup heavy cream', 'Beat until smooth.'),
  ] },
  { names: ['parmesan', 'parmigiano', 'parmigiano reggiano'], swaps: [
    s('Pecorino Romano', 'A little less', 'Saltier and sharper, so ease off on added salt.'),
    s('Grana Padano', 'Same amount', 'Milder and cheaper. Very close.'),
    s('Nutritional yeast', 'About half the amount', 'Dairy-free savory note. Not melty.'),
  ] },
  { names: ['pecorino', 'pecorino romano'], swaps: [
    s('Parmesan', 'Same amount or a bit more', 'Milder and less salty; add a pinch of salt.'),
  ] },
  { names: ['feta'], swaps: [
    s('Cotija', 'Same amount', 'Drier and saltier. Crumbles the same.'),
    s('Goat cheese', 'Same amount', 'Creamier and milder.'),
    s('Ricotta salata', 'Same amount', 'Firmer, less tangy.'),
    s('Queso fresco', 'Same amount', 'Mild and less salty, so add salt.'),
  ] },
  { names: ['goat cheese', 'chevre'], swaps: [
    s('Feta', 'Same amount', 'Saltier and crumblier.'),
    s('Cream cheese with lemon', 'Same amount + a squeeze of lemon', 'For spreads and fillings.'),
  ] },
  { names: ['mozzarella', 'fresh mozzarella'], swaps: [
    s('Burrata', 'Same amount', 'Creamier. Tear it in at the end.'),
    s('Provolone or fontina', 'Same amount', 'Melts well, more flavor. Not for fresh, cold uses.'),
    s('Monterey Jack', 'Same amount', 'Melts smoothly.'),
  ] },
  { names: ['cheddar', 'cheddar cheese'], swaps: [
    s('Colby or Monterey Jack', 'Same amount', 'Milder, melts smoother.'),
    s('Gruyère', 'Same amount', 'Nuttier, melts beautifully.'),
  ] },
  { names: ['gruyere', 'gruyère', 'swiss cheese', 'emmental'], swaps: [
    s('Comté or Emmental', 'Same amount', 'Very close.'),
    s('Fontina', 'Same amount', 'Milder, melts well.'),
  ] },
  { names: ['evaporated milk'], swaps: [
    s('Half-and-half', 'Same amount', 'Slightly richer.'),
    s('Reduced milk', '2¼ cups milk simmered down to 1 cup', 'Exact match.'),
  ] },
  // ---------- eggs ----------
  { names: ['egg'], tip: 'One large egg is about 3 tablespoons beaten.', swaps: [
    s('Flax egg', '1 tbsp ground flax + 3 tbsp water per egg', 'Rest 5 minutes. Binds well; baked goods come out a bit denser.'),
    s('Applesauce or mashed banana', '¼ cup per egg', 'For moist baking like muffins and quick breads. Adds sweetness.'),
    s('Aquafaba (chickpea liquid)', '3 tbsp per egg', 'Whips like egg whites.'),
    s('Milk and extra breadcrumbs', '2 tbsp milk + 2 tbsp crumbs per egg', 'For binding meatballs and meatloaf.'),
  ] },
  // ---------- sweeteners ----------
  { names: ['white sugar', 'granulated sugar', 'cane sugar', 'sugar'], swaps: [
    s('Brown sugar', 'Same amount, packed', 'Moister and a little caramel-like.'),
    s('Honey or maple syrup', '¾ cup per cup of sugar', 'Cut other liquid by ¼ cup per cup and bake 25°F lower; it browns faster.'),
    s('Coconut sugar', 'Same amount', 'Darker, less sweet.'),
  ] },
  { names: ['brown sugar', 'light brown sugar', 'dark brown sugar'], swaps: [
    s('White sugar and molasses', '1 cup sugar + 1 tbsp molasses', 'Use 2 tbsp molasses for dark brown.'),
    s('White sugar', 'Same amount', 'Crisper, less moist bakes.'),
    s('Coconut sugar', 'Same amount', 'Very close in flavor.'),
    s('Honey or maple syrup', '¾ cup per cup', 'Cut other liquid by ¼ cup per cup.'),
  ] },
  { names: ['honey'], swaps: [
    s('Maple syrup', 'Same amount', 'Thinner, earthier.'),
    s('Agave', 'A little less', 'Sweeter and thinner.'),
    s('Sugar and water', '1¼ cups sugar + ¼ cup water per cup', 'Fine in baking; loses the honey flavor.'),
  ] },
  { names: ['maple syrup'], swaps: [
    s('Honey', 'Same amount', 'Thicker and floral.'),
    s('Brown sugar and water', '1 cup brown sugar + ¼ cup water per cup', 'For baking.'),
  ] },
  { names: ['powdered sugar', 'confectioners sugar', 'icing sugar'], swaps: [
    s('Blended granulated sugar', '1 cup sugar + 1 tbsp cornstarch, blended fine', 'Blend 1 to 2 minutes until powdery.'),
  ] },
  { names: ['molasses'], swaps: [
    s('Dark corn syrup, honey or maple syrup', 'Same amount', 'Lighter flavor. Add a little brown sugar for depth.'),
  ] },
  // ---------- oils and condiments ----------
  { names: ['olive oil', 'extra virgin olive oil'], swaps: [
    s('Avocado oil', 'Same amount', 'Neutral and good for high heat.'),
    s('Canola or vegetable oil', 'Same amount', 'Neutral. Fine for cooking, not for drizzling.'),
    s('Butter', 'Same amount', 'Richer; burns at high heat.'),
  ] },
  { names: ['vegetable oil', 'canola oil', 'neutral oil', 'grapeseed oil', 'avocado oil'], swaps: [
    s('Another neutral oil', 'Same amount', 'Canola, vegetable, avocado, grapeseed and light olive oil swap freely.'),
    s('Melted butter or coconut oil', 'Same amount', 'In baking. Richer flavor.'),
  ] },
  { names: ['sesame oil', 'toasted sesame oil'], swaps: [
    s('Neutral oil plus toasted sesame seeds', 'Same amount of oil + 1 tsp seeds', 'Closest for flavor. Nothing else tastes quite like it.'),
    s('A little tahini', 'About half the amount', 'In dressings and sauces.'),
  ] },
  { names: ['coconut oil'], swaps: [
    s('Butter', 'Same amount', 'In baking.'),
    s('Neutral oil', 'Same amount', 'For cooking.'),
  ] },
  { names: ['mayonnaise', 'mayo'], swaps: [
    s('Plain Greek yogurt', 'Same amount', 'Lighter and tangier. Add a little olive oil for richness.'),
    s('Sour cream', 'Same amount', 'In dips and slaws.'),
  ] },
  { names: ['pesto'], swaps: [
    s('Quick pesto', 'Per ½ cup: 1 cup basil, 3 tbsp olive oil, 2 tbsp Parmesan, 1 small garlic clove', 'Blend. Nuts optional.'),
    s('Spinach or kale pesto', 'Same amount', 'Milder. Add lemon to brighten.'),
    s('Sun-dried tomato pesto', 'Same amount', 'Sweeter and tangier, different but good with pasta.'),
  ] },
  { names: ['tahini'], swaps: [
    s('Sunflower seed butter', 'Same amount', 'Nut-free, a bit sweeter.'),
    s('Cashew or almond butter', 'Same amount', 'Milder. Thin with water.'),
  ] },
  { names: ['peanut butter', 'almond butter'], swaps: [
    s('Almond, cashew or sunflower butter', 'Same amount', 'Nut butters swap freely; sunflower is nut-free.'),
    s('Tahini', 'Same amount', 'Earthier, less sweet.'),
  ] },
  { names: ['soy sauce', 'tamari'], swaps: [
    s('Tamari', 'Same amount', 'Gluten-free and slightly richer.'),
    s('Coconut aminos', 'A little more', 'Sweeter and less salty, so add a pinch of salt.'),
  ] },
  { names: ['fish sauce'], swaps: [
    s('Soy sauce and lime', 'Same amount soy + a squeeze of lime', 'Less funky.'),
    s('Anchovy paste', 'Half the amount', 'Close in savory depth.'),
  ] },
  { names: ['worcestershire', 'worcestershire sauce'], swaps: [
    s('Soy sauce, vinegar and sugar', 'Per tbsp: 2 tsp soy + 1 tsp vinegar + a pinch of sugar', 'Close in a marinade or meatloaf.'),
  ] },
  { names: ['dijon', 'dijon mustard'], swaps: [
    s('Whole-grain mustard', 'Same amount', 'Milder, with texture.'),
    s('Yellow mustard', 'Same amount', 'Tangier, less sharp.'),
    s('Dry mustard and water', '1 tsp dry + 1 tbsp water per tbsp', 'Let it stand 10 minutes.'),
  ] },
  { names: ['tomato paste'], swaps: [
    s('Tomato sauce or passata', '3 tbsp per tbsp of paste', 'Simmer a few minutes longer to cook it down.'),
    s('Ketchup', 'Same amount', 'Sweeter and tangier. Fine in chili and meatloaf.'),
  ] },
  { names: ['tomato sauce', 'passata', 'crushed tomato', 'tomato puree', 'marinara', 'pasta sauce'], swaps: [
    s('Canned whole tomatoes, blended', 'Same amount', 'Simmer a little longer if it’s thin.'),
    s('Tomato paste and water', '⅓ cup paste + ⅔ cup water per cup', 'Season with a pinch of salt and sugar.'),
  ] },
  { names: ['diced tomato', 'canned tomato', 'whole peeled tomato', 'can tomato'], swaps: [
    s('Fresh tomatoes, chopped', 'About 1½ lb per 28 oz can', 'Simmer longer to break them down.'),
    s('Crushed tomatoes', 'Same amount', 'Smoother sauce.'),
  ] },
  { names: ['chicken broth', 'chicken stock', 'broth', 'stock'], swaps: [
    s('Vegetable broth', 'Same amount', 'Lighter; season to taste.'),
    s('Bouillon or broth paste', 'As the label says, with water', 'Saltier, so add salt at the end.'),
    s('Water with seasoning', 'Same amount', 'Add salt and a splash of soy sauce or a Parmesan rind for depth.'),
  ] },
  { names: ['vegetable broth', 'vegetable stock'], swaps: [
    s('Chicken broth', 'Same amount', 'Richer.'),
    s('Water and bouillon', 'As the label says', 'Saltier, so salt at the end.'),
  ] },
  { names: ['beef broth', 'beef stock'], swaps: [
    s('Mushroom broth', 'Same amount', 'Earthy and deep.'),
    s('Chicken broth and soy sauce', '1 cup broth + 1 tsp soy sauce', 'Darker, beefier taste.'),
  ] },
  { names: ['coconut milk', 'coconut cream'], swaps: [
    s('Heavy cream', 'Same amount', 'No coconut flavor.'),
    s('Plain Greek yogurt', 'Same amount', 'Stir in off the heat so it doesn’t split.'),
  ] },
  // ---------- acids and wine ----------
  { names: ['lemon juice'], swaps: [
    s('Lime juice', 'Same amount', 'Swaps freely.'),
    s('White wine or champagne vinegar', 'Half the amount', 'Brightness without the citrus taste.'),
  ] },
  { names: ['lime juice'], swaps: [
    s('Lemon juice', 'Same amount', 'Swaps freely.'),
    s('Rice vinegar', 'Half the amount', 'In dressings.'),
  ] },
  { names: ['lemon zest', 'lime zest', 'orange zest'], swaps: [
    s('Another citrus zest', 'Same amount', 'Lemon, lime and orange swap; orange is sweeter.'),
    s('Lemon extract', 'Half the amount', 'For baking.'),
    s('Lemon juice', '2 tbsp juice per tsp zest', 'Adds sourness more than aroma.'),
  ] },
  { names: ['lemon', 'lime'], swaps: [
    s('Lime (or lemon)', 'Same number', 'Zest and juice swap freely.'),
    s('White wine vinegar, for the juice', '1 tbsp per lemon', 'Brightness without citrus. Skip the zest or use another citrus zest.'),
  ] },
  { names: ['red wine vinegar'], swaps: [
    s('Sherry vinegar', 'Same amount', 'A little richer.'),
    s('White wine vinegar', 'Same amount', 'Milder.'),
    s('Balsamic vinegar', 'A little less', 'Sweeter. Fine in dressings.'),
  ] },
  { names: ['white wine vinegar', 'champagne vinegar'], swaps: [
    s('Rice vinegar', 'Same amount', 'Milder and slightly sweet.'),
    s('Apple cider vinegar', 'Same amount', 'Fruitier.'),
    s('Lemon juice', 'Same amount', 'Brighter.'),
  ] },
  { names: ['apple cider vinegar'], swaps: [
    s('White wine vinegar', 'Same amount', 'Less fruity.'),
    s('Lemon juice', 'Same amount', 'In dressings.'),
  ] },
  { names: ['rice vinegar', 'rice wine vinegar'], swaps: [
    s('White wine vinegar and sugar', 'Same amount + a pinch of sugar', 'Close match.'),
    s('Apple cider vinegar', 'Same amount', 'Fruitier.'),
  ] },
  { names: ['balsamic vinegar', 'balsamic'], swaps: [
    s('Red wine vinegar and honey', '1 tbsp vinegar + ½ tsp honey', 'Close in dressings.'),
  ] },
  { names: ['white wine', 'dry white wine'], swaps: [
    s('Broth and lemon juice', 'Same amount of broth + 1 tsp lemon juice per ½ cup', 'For deglazing and sauces.'),
    s('Dry vermouth', 'Same amount', 'Keeps for months, great for cooking.'),
  ] },
  { names: ['red wine', 'dry red wine'], swaps: [
    s('Beef broth and red wine vinegar', '1 cup broth + 1 tbsp vinegar', 'For braises and sauces.'),
    s('Unsweetened pomegranate or grape juice', 'Same amount + 1 tbsp vinegar per cup', 'Fruitier, a bit sweet.'),
  ] },
  // ---------- aromatics ----------
  { names: ['garlic', 'garlic clove'], swaps: [
    s('Garlic powder', '⅛ tsp per clove', 'Add with the liquid rather than frying it.'),
    s('Jarred minced garlic', '½ tsp per clove', 'Milder.'),
    s('Shallot', 'About 1 small shallot per 2 cloves', 'Sweeter, no garlic bite.'),
  ] },
  { names: ['garlic powder', 'granulated garlic'], swaps: [
    s('Fresh garlic', '1 clove per ⅛ tsp', 'Grate it so it melts in.'),
  ] },
  { names: ['shallot'], swaps: [
    s('Yellow onion', 'About ½ small onion per shallot', 'Stronger, so chop it finely.'),
    s('Red onion', 'Same amount', 'Closest for raw uses like dressings.'),
    s('Scallion whites', '3 to 4 per shallot', 'Mild and sweet.'),
  ] },
  { names: ['yellow onion', 'white onion', 'sweet onion', 'onion'], swaps: [
    s('Shallots', '3 to 4 per onion', 'Sweeter and milder.'),
    s('Leek', '1 large leek per onion', 'Use the white and light green parts. Mild.'),
    s('Red onion', 'Same amount', 'A little sharper raw, similar cooked.'),
    s('Onion powder', '1 tbsp per medium onion', 'Flavor only, no texture.'),
  ] },
  { names: ['red onion'], swaps: [
    s('Shallot', 'Same amount', 'Milder.'),
    s('Yellow or white onion', 'Same amount', 'For raw use, slice thin and rinse in cold water.'),
  ] },
  { names: ['scallion', 'green onion', 'spring onion'], swaps: [
    s('Chives', 'Same amount', 'For garnish.'),
    s('Shallot or onion', 'A little less', 'For cooking. Stronger.'),
  ] },
  { names: ['leek'], swaps: [
    s('Yellow or sweet onion', '1 onion per large leek', 'Stronger. Cook it gently.'),
    s('Shallots', '2 to 3 per leek', 'Mild and sweet.'),
  ] },
  { names: ['onion powder'], swaps: [
    s('Fresh onion', '1 medium onion per tbsp', 'Grate it for sauces.'),
  ] },
  { names: ['ginger', 'fresh ginger'], swaps: [
    s('Ground ginger', '¼ tsp per tbsp fresh', 'Add with the liquid. Less bright.'),
    s('Ginger paste', 'Same amount', 'Close match.'),
  ] },
  { names: ['ground ginger'], swaps: [
    s('Fresh ginger', '1 tbsp grated per ¼ tsp', 'Brighter and hotter.'),
    s('Ground allspice or cinnamon', 'Same amount', 'In baking, for warmth.'),
  ] },
  // ---------- spices ----------
  { names: ['salt', 'kosher salt', 'sea salt', 'fine sea salt'], swaps: [
    s('Table salt or fine sea salt (for kosher)', 'About half (Diamond Crystal) or ¾ (Morton)', 'Fine salt packs tighter, so use less.'),
    s('Kosher salt (for fine)', 'About twice (Diamond Crystal) or 1¼ (Morton)', 'Taste as you go.'),
  ] },
  { names: ['black pepper', 'ground black pepper'], swaps: [
    s('White pepper', 'Same amount', 'Earthier, hidden in pale sauces.'),
  ] },
  { names: ['red pepper flake', 'chili flake', 'crushed red pepper'], swaps: [
    s('Aleppo pepper', 'About twice the amount', 'Milder and fruitier.'),
    s('Cayenne', 'About a third the amount', 'Hotter and finer.'),
    s('Calabrian chili paste', 'About the same', 'Fruity heat. Adds a little oil.'),
  ] },
  { names: ['calabrian chili', 'calabrian chile', 'calabrian chili paste'], swaps: [
    s('Red pepper flakes in oil', '¼ to ½ tsp flakes + 1 tsp olive oil per tbsp', 'Less fruity.'),
    s('Sambal oelek or harissa', 'Same amount', 'Different flavor, similar heat.'),
  ] },
  { names: ['aleppo pepper', 'aleppo'], swaps: [
    s('Sweet paprika and red pepper flakes', '4 parts paprika to 1 part flakes', 'Close match.'),
  ] },
  { names: ['cayenne', 'cayenne pepper'], swaps: [
    s('Red pepper flakes, ground', 'Same amount', 'Similar heat.'),
    s('Hot paprika', 'Twice the amount', 'Milder.'),
  ] },
  { names: ['smoked paprika'], swaps: [
    s('Sweet paprika and chipotle', 'Same amount paprika + a pinch of chipotle powder', 'Smoky with a little heat.'),
    s('Sweet paprika', 'Same amount', 'Loses the smoke.'),
  ] },
  { names: ['paprika', 'sweet paprika'], swaps: [
    s('Smoked paprika', 'Half the amount', 'Adds smoke.'),
    s('Aleppo pepper', 'Same amount', 'A little heat.'),
  ] },
  { names: ['cumin', 'ground cumin'], swaps: [
    s('Ground coriander', 'Same amount', 'Lighter and citrusy.'),
    s('Chili powder', 'Same amount', 'It already has cumin in it, plus heat.'),
  ] },
  { names: ['coriander', 'ground coriander'], swaps: [
    s('Cumin', 'Half the amount', 'Earthier and stronger.'),
  ] },
  { names: ['chili powder'], swaps: [
    s('Paprika, cumin and cayenne', 'Per tbsp: 2 tsp paprika + 1 tsp cumin + a pinch of cayenne', 'Add a pinch of oregano for the full mix.'),
  ] },
  { names: ['sumac'], swaps: [
    s('Lemon zest and salt', '1 tsp zest + a pinch of salt per tsp', 'Bright and tart.'),
  ] },
  { names: ['cinnamon', 'ground cinnamon'], swaps: [
    s('Allspice or nutmeg', 'A quarter of the amount', 'Stronger.'),
    s('Pumpkin pie spice', 'Same amount', 'Mostly cinnamon already.'),
  ] },
  { names: ['nutmeg', 'ground nutmeg'], swaps: [
    s('Mace', 'Same amount', 'Close match.'),
    s('Allspice or cinnamon', 'Same amount', 'Warm and different.'),
  ] },
  { names: ['allspice', 'ground allspice'], swaps: [
    s('Cinnamon, nutmeg and clove', '½ cinnamon + ¼ nutmeg + ¼ clove', 'Close blend.'),
  ] },
  { names: ['italian seasoning'], swaps: [
    s('Dried oregano, basil and thyme', 'Equal parts', 'Add rosemary if you have it.'),
  ] },
  { names: ['bay leaf'], swaps: [
    s('Dried thyme', 'A pinch per leaf', 'Or just leave it out.'),
  ] },
  { names: ['vanilla', 'vanilla extract'], swaps: [
    s('Maple syrup', 'Same amount', 'Warm and sweet.'),
    s('Bourbon or dark rum', 'Same amount', 'Most of the alcohol bakes off.'),
  ] },
  // ---------- proteins ----------
  { names: ['ground beef', 'lean ground beef'], swaps: [
    s('Ground turkey or chicken', 'Same weight', 'Leaner: add 1 tbsp oil and a splash of soy sauce or Worcestershire for depth.'),
    s('Ground pork', 'Same weight', 'Richer. Drain extra fat.'),
    s('Ground bison', 'Same weight', 'Lean and a little sweet. Don’t overcook.'),
    s('Cooked lentils', 'About 2 cups per pound', 'Brown or green lentils hold shape best.'),
  ] },
  { names: ['ground turkey', 'ground chicken'], swaps: [
    s('Ground beef', 'Same weight', 'Fattier; drain.'),
    s('Ground chicken or turkey', 'Same weight', 'Swap freely.'),
    s('Ground pork', 'Same weight', 'Richer.'),
  ] },
  { names: ['chicken breast', 'chicken'], swaps: [
    s('Chicken thighs', 'Same weight', 'Juicier and more forgiving. Cook to 175°F, a few minutes longer.'),
    s('Turkey cutlets', 'Same weight', 'Thin, so they cook fast.'),
    s('Pork tenderloin', 'Same weight', 'Cook to 145°F and rest.'),
  ] },
  { names: ['chicken thigh'], swaps: [
    s('Chicken breast', 'Same weight', 'Leaner and quicker. Cook to 165°F and don’t overcook.'),
  ] },
  { names: ['italian sausage', 'sausage', 'chicken sausage'], swaps: [
    s('Ground pork plus seasoning', 'Per lb: 1 tsp fennel seed, ½ tsp red pepper flakes, 1 garlic clove, 1 tsp salt', 'Close to Italian sausage.'),
    s('Chicken or turkey sausage', 'Same weight', 'Leaner. Add a little oil.'),
  ] },
  { names: ['bacon'], swaps: [
    s('Pancetta', 'Same weight', 'Not smoky, more pork flavor.'),
    s('Prosciutto, crisped', 'Same weight', 'Bake until crisp, 8 to 10 minutes.'),
    s('Smoked paprika and oil (vegetarian)', '½ tsp per slice', 'Smoky flavor without the meat.'),
  ] },
  { names: ['pancetta', 'guanciale'], swaps: [
    s('Bacon', 'Same weight', 'Smokier. Blanch 1 minute in boiling water to tame it.'),
    s('Guanciale or pancetta', 'Same weight', 'Swap freely.'),
  ] },
  { names: ['shrimp'], swaps: [
    s('Scallops', 'Same weight', 'Sear 1 to 2 minutes a side.'),
    s('Firm white fish', 'Same weight, in chunks', 'Cod or halibut. Handle gently.'),
    s('Chicken thigh pieces', 'Same weight', 'Cook longer, to 175°F.'),
  ] },
  { names: ['short rib', 'beef short rib'], swaps: [
    s('Beef chuck', 'Same weight, boneless', 'Same low and slow braise. A little leaner.'),
    s('Brisket (point)', 'Same weight', 'Braise the same way.'),
  ] },
  { names: ['chuck', 'beef chuck', 'chuck roast', 'stew meat', 'beef stew meat'], swaps: [
    s('Boneless short rib', 'Same weight', 'Richer.'),
    s('Brisket', 'Same weight', 'Slice against the grain.'),
  ] },
  { names: ['tuna', 'canned tuna'], swaps: [
    s('Canned salmon', 'Same weight', 'Richer. Pick out the bones if you like.'),
    s('Mashed chickpeas', 'One 15 oz can per 2 cans tuna', 'Vegetarian "tuna" salad.'),
  ] },
  // ---------- beans and lentils ----------
  { names: ['chickpea', 'garbanzo'], swaps: [
    s('Cannellini or great northern beans', 'Same amount', 'Creamier and softer.'),
  ] },
  { names: ['cannellini', 'white bean', 'great northern bean', 'navy bean'], swaps: [
    s('Another white bean', 'Same amount', 'Cannellini, great northern and navy swap freely.'),
    s('Chickpeas', 'Same amount', 'Firmer and nuttier.'),
  ] },
  { names: ['black bean', 'pinto bean', 'kidney bean'], swaps: [
    s('Pinto, black or kidney beans', 'Same amount', 'Swap freely.'),
  ] },
  { names: ['red lentil'], swaps: [
    s('Yellow lentils or split mung beans', 'Same amount', 'Same 15 to 20 minutes, breaks down the same way.'),
    s('Brown or green lentils', 'Same amount', '25 to 30 minutes, and they hold their shape, so blend for a smooth soup.'),
  ] },
  { names: ['lentil', 'brown lentil', 'green lentil', 'french lentil'], swaps: [
    s('French green lentils', 'Same amount', 'Firmest. About 25 minutes.'),
    s('Red lentils', 'Same amount', 'Cook in 15 minutes and turn soft.'),
  ] },
  // ---------- vegetables ----------
  { names: ['zucchini'], swaps: [
    s('Yellow summer squash', 'Same amount', 'Swap freely.'),
    s('Eggplant', 'Same amount', 'Salt and drain 20 minutes first, then cook a bit longer.'),
  ] },
  { names: ['yellow squash', 'summer squash'], swaps: [
    s('Zucchini', 'Same amount', 'Swap freely.'),
  ] },
  { names: ['spinach', 'baby spinach'], swaps: [
    s('Kale', 'Same amount, stems removed', 'Cook 3 to 5 minutes longer.'),
    s('Swiss chard', 'Same amount', 'Chop the stems and cook them first.'),
    s('Arugula', 'Same amount', 'Peppery. Add at the very end.'),
    s('Frozen spinach', '10 oz frozen per 1 lb fresh', 'Thaw and squeeze dry.'),
  ] },
  { names: ['kale'], swaps: [
    s('Spinach', 'Same amount', 'Add at the end; it wilts in a minute.'),
    s('Swiss chard or collards', 'Same amount', 'Collards need a few minutes longer.'),
  ] },
  { names: ['arugula'], swaps: [
    s('Watercress', 'Same amount', 'Same peppery bite.'),
    s('Baby spinach', 'Same amount', 'Milder.'),
  ] },
  { names: ['broccoli'], swaps: [
    s('Cauliflower', 'Same amount', 'Roasts and steams the same.'),
    s('Broccolini', 'Same amount', 'Sweeter, cooks a bit faster.'),
  ] },
  { names: ['cauliflower'], swaps: [
    s('Broccoli', 'Same amount', 'Cooks a bit faster.'),
    s('Romanesco', 'Same amount', 'Swap freely.'),
  ] },
  { names: ['butternut squash'], swaps: [
    s('Sweet potato', 'Same weight', 'Sweeter, cooks the same.'),
    s('Kabocha or acorn squash', 'Same weight', 'Kabocha is drier and nuttier.'),
    s('Canned pumpkin (for soup)', '1 can per 1½ lb squash', 'Skip the roasting step.'),
  ] },
  { names: ['sweet potato'], swaps: [
    s('Butternut squash', 'Same weight', 'Less sweet.'),
  ] },
  { names: ['yukon gold potato', 'russet potato', 'potato'], swaps: [
    s('Yukon gold (for russet)', 'Same weight', 'Creamier and holds shape better.'),
    s('Russet (for Yukon)', 'Same weight', 'Fluffier, falls apart more in soup.'),
    s('Cauliflower', 'Same weight', 'Lower carb. Cooks faster.'),
  ] },
  { names: ['mushroom', 'cremini', 'cremini mushroom', 'button mushroom', 'shiitake'], swaps: [
    s('Another mushroom', 'Same weight', 'Cremini, white button, shiitake and oyster swap. Shiitake is meatiest; remove its stems.'),
    s('Dried porcini', '1 oz dried per ½ lb fresh, soaked', 'Very deep flavor. Use the soaking liquid too.'),
  ] },
  { names: ['bell pepper', 'red bell pepper', 'green bell pepper'], swaps: [
    s('Roasted red peppers from a jar', 'Same amount', 'Softer. Add later.'),
    s('Poblano', 'Same amount', 'A little heat.'),
  ] },
  { names: ['roasted red pepper'], swaps: [
    s('Fresh red bell pepper, charred', 'Same amount', 'Char under the broiler, steam 10 minutes, peel.'),
  ] },
  { names: ['jalapeno', 'jalapeño'], swaps: [
    s('Serrano', 'Half as many', 'Hotter.'),
    s('Pickled jalapeño', 'Same amount', 'Tangy.'),
    s('Red pepper flakes', '¼ tsp per pepper', 'Heat only.'),
  ] },
  { names: ['celery'], swaps: [
    s('Fennel', 'Same amount', 'Sweet, a little anise.'),
    s('Celery seed', 'A pinch per stalk', 'Flavor only.'),
  ] },
  { names: ['carrot'], swaps: [
    s('Parsnip', 'Same amount', 'Earthier, sweeter.'),
  ] },
  { names: ['sun dried tomato'], swaps: [
    s('Roasted cherry tomatoes', 'About 3 times the amount', 'Roast at 425°F for 20 minutes.'),
    s('Tomato paste', '1 tbsp per ¼ cup chopped', 'For flavor in sauces.'),
  ] },
  { names: ['cherry tomato', 'grape tomato', 'sungold tomato', 'tomato'], swaps: [
    s('Cherry or grape tomatoes', 'Same amount', 'Swap freely.'),
    s('Any ripe tomato, chopped', 'Same amount', 'Juicier. Salt and drain for a few minutes.'),
  ] },
  { names: ['artichoke heart', 'artichoke'], swaps: [
    s('Hearts of palm', 'Same amount', 'Mild and tender.'),
    s('Marinated artichokes (for canned)', 'Same amount', 'More flavor; skip extra oil.'),
  ] },
  { names: ['pea', 'frozen pea'], swaps: [
    s('Shelled edamame', 'Same amount', 'Firmer.'),
  ] },
  { names: ['banana'], swaps: [
    s('Applesauce', '½ cup per banana', 'In baking. Less sweet.'),
    s('Pumpkin purée', '½ cup per banana', 'Earthier.'),
  ] },
  // ---------- nuts, chocolate ----------
  { names: ['pecan'], swaps: [
    s('Walnuts', 'Same amount', 'Swap freely.'),
    s('Toasted almonds', 'Same amount', 'Crunchier.'),
    s('Pumpkin or sunflower seeds', 'Same amount', 'Nut-free.'),
  ] },
  { names: ['walnut'], swaps: [
    s('Pecans', 'Same amount', 'Sweeter.'),
    s('Almonds', 'Same amount', 'Crunchier.'),
  ] },
  { names: ['pine nut'], swaps: [
    s('Walnuts or almonds', 'Same amount', 'Toast them.'),
    s('Sunflower seeds', 'Same amount', 'Nut-free.'),
  ] },
  { names: ['almond flour', 'almond meal'], swaps: [
    s('Hazelnut or cashew flour', 'Same amount', 'Swap freely.'),
    s('Sunflower seed flour', 'Same amount', 'Nut-free. It can turn green with baking soda; a little lemon juice stops it.'),
  ] },
  { names: ['almond'], swaps: [
    s('Cashews or hazelnuts', 'Same amount', 'Swap freely.'),
  ] },
  { names: ['dark chocolate', 'semisweet chocolate', 'bittersweet chocolate', 'chocolate chip', 'chocolate'], swaps: [
    s('Semisweet chips or a chopped bar', 'Same amount', 'Swap freely.'),
    s('Cocoa powder and fat', 'Per oz unsweetened: 3 tbsp cocoa + 1 tbsp butter or oil', 'Add 1 tbsp sugar per oz for semisweet.'),
  ] },
  { names: ['cocoa', 'cocoa powder'], swaps: [
    s('Unsweetened chocolate', '1 oz per 3 tbsp cocoa', 'Cut fat in the recipe by 1 tbsp.'),
  ] },
  { names: ['tortilla', 'flour tortilla', 'corn tortilla'], swaps: [
    s('Corn or flour tortillas', 'Same number', 'Warm corn tortillas so they don’t crack.'),
    s('Lettuce leaves', 'Same number', 'Butter or romaine.'),
  ] },
];

// Fresh herbs and their dried form.
const HERBS = {
  basil: [s('Mint, or half mint and half parsley', 'Same amount', 'Fresh and bright.'), s('Spinach with parsley (for pesto)', 'Same amount', 'Milder.')],
  parsley: [s('Cilantro', 'Same amount', 'Stronger and different.'), s('Celery leaves or chervil', 'Same amount', 'Close in freshness.')],
  cilantro: [s('Parsley and lime', 'Same amount + a squeeze of lime', 'Milder.'), s('Thai basil', 'Same amount', 'Sweeter.')],
  dill: [s('Fennel fronds', 'Same amount', 'Close match.'), s('Tarragon', 'Half the amount', 'Stronger.')],
  thyme: [s('Oregano or marjoram', 'Same amount', 'Swap freely in savory food.')],
  rosemary: [s('Thyme', 'Same amount', 'Milder.'), s('Sage', 'Half the amount', 'Stronger.')],
  oregano: [s('Marjoram', 'A bit more', 'Milder and sweeter.'), s('Thyme or basil', 'Same amount', 'Different but fits.')],
  mint: [s('Basil', 'Same amount', 'Sweeter.'), s('Parsley and lemon zest', 'Same amount + a little zest', 'Fresh, less cool.')],
  sage: [s('Thyme or marjoram', 'Same amount', 'Milder.'), s('Rosemary', 'Half the amount', 'Stronger.')],
  chive: [s('Scallion greens', 'Same amount', 'Close match.'), s('Shallot, minced', 'Half the amount', 'Stronger.')],
  tarragon: [s('Fennel fronds or chervil', 'Same amount', 'Anise note.'), s('Basil', 'Same amount', 'Sweeter.')],
  marjoram: [s('Oregano', 'A bit less', 'Stronger.'), s('Thyme', 'Same amount', 'Close.')],
};
for (const [herb, others] of Object.entries(HERBS)) {
  ENTRIES.push({ names: [herb, `fresh ${herb}`], swaps: [
    s(`Dried ${herb}`, '⅓ the amount (1 tsp per tbsp)', 'Add it early in cooking so it softens. Not for garnish.'),
    ...others,
  ] });
  ENTRIES.push({ names: [`dried ${herb}`], swaps: [
    s(`Fresh ${herb}`, '3 times the amount (1 tbsp per tsp)', 'Add near the end to keep it bright.'),
    ...others,
  ] });
}

// ---------- matching ----------
const words = (t) => String(t).toLowerCase().replace(/[-–—]/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9']+/).filter(Boolean).map(singular);
const norm = (t) => words(t).join(' ');

let INDEX = null;
function index() {
  if (INDEX) return INDEX;
  INDEX = [];
  for (const entry of ENTRIES) for (const n of entry.names) INDEX.push({ alias: norm(n), entry });
  INDEX.sort((a, b) => b.alias.split(' ').length - a.alias.split(' ').length || b.alias.length - a.alias.length);
  return INDEX;
}

/**
 * Find the swaps for an ingredient line ("1 cup orzo") or a pantry key ("orzo").
 * Returns { label, swaps, tip } or null.
 */
export function findSwaps(text) {
  const line = String(text || '');
  const key = parseIngredient(line).key || '';
  // The ingredient's name with descriptors removed, and the text before the first comma
  // (so "ground ginger" or "dried basil" keep the word that matters).
  const head = line.replace(/\(.*?\)/g, ' ').split(/,|;/)[0];
  const hays = [` ${norm(key)} `, ` ${norm(head)} `];
  for (const { alias, entry } of index()) {
    if (alias && hays.some((h) => h.includes(` ${alias} `))) {
      const name = entry.names[0];
      return { label: name.charAt(0).toUpperCase() + name.slice(1), swaps: entry.swaps, tip: entry.tip || null };
    }
  }
  return null;
}

/** A short name for an ingredient line, for headings and searches. */
export function ingredientName(text) {
  const p = parseIngredient(String(text || ''));
  return p.name || String(text || '').trim();
}
