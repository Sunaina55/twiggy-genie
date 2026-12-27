// Auto-generated from data/restaurants.json and data/dishes.json.
// Preserves original IDs; zero dataset mutations.

export type DishImageEntry = {
  src: string;
  vegType: "veg" | "egg" | "nonveg";
  label: string;
};

export type RestaurantCoverEntry = {
  vegSrc: string;
  vegDish: string;
  src: string;
  dish: string;
  vegType: "veg" | "egg" | "nonveg";
};

export const NEUTRAL_DISH_FALLBACK = "/images/fallback/neutral-dish.svg";

export const BASE_DISH_IMAGES: Readonly<Record<string, DishImageEntry>> = {
  "aloo paratha": {
    "src": "/images/dishes/aloo-paratha.webp",
    "vegType": "veg",
    "label": "Aloo Paratha"
  },
  "bhel puri": {
    "src": "/images/dishes/bhel-puri.webp",
    "vegType": "veg",
    "label": "Bhel Puri"
  },
  "butter chicken": {
    "src": "/images/dishes/butter-chicken.webp",
    "vegType": "nonveg",
    "label": "Butter Chicken"
  },
  "chettinad chicken": {
    "src": "/images/dishes/chettinad-chicken.webp",
    "vegType": "nonveg",
    "label": "Chettinad Chicken"
  },
  "chicken kathi roll": {
    "src": "/images/dishes/chicken-kathi-roll.webp",
    "vegType": "nonveg",
    "label": "Chicken Kathi Roll"
  },
  "chilli paneer": {
    "src": "/images/dishes/chilli-paneer.webp",
    "vegType": "veg",
    "label": "Chilli Paneer"
  },
  "chocolate brownie": {
    "src": "/images/dishes/chocolate-brownie.webp",
    "vegType": "egg",
    "label": "Chocolate Brownie"
  },
  "chole bhature": {
    "src": "/images/dishes/chole-bhature.webp",
    "vegType": "veg",
    "label": "Chole Bhature"
  },
  "crab masala": {
    "src": "/images/dishes/crab-masala.webp",
    "vegType": "nonveg",
    "label": "Crab Masala"
  },
  "dabeli": {
    "src": "/images/dishes/dabeli.webp",
    "vegType": "veg",
    "label": "Dabeli"
  },
  "dal makhani": {
    "src": "/images/dishes/dal-makhani.webp",
    "vegType": "veg",
    "label": "Dal Makhani"
  },
  "egg biryani": {
    "src": "/images/dishes/egg-biryani.webp",
    "vegType": "egg",
    "label": "Egg Biryani"
  },
  "egg fried rice": {
    "src": "/images/dishes/egg-fried-rice.webp",
    "vegType": "egg",
    "label": "Egg Fried Rice"
  },
  "fish fry": {
    "src": "/images/dishes/fish-fry.webp",
    "vegType": "nonveg",
    "label": "Fish Fry"
  },
  "fruit custard": {
    "src": "/images/dishes/fruit-custard.webp",
    "vegType": "veg",
    "label": "Fruit Custard"
  },
  "grilled chicken bowl": {
    "src": "/images/dishes/grilled-chicken-bowl.webp",
    "vegType": "nonveg",
    "label": "Grilled Chicken Bowl"
  },
  "gulab jamun": {
    "src": "/images/dishes/gulab-jamun.webp",
    "vegType": "veg",
    "label": "Gulab Jamun"
  },
  "hyderabadi chicken biryani": {
    "src": "/images/dishes/hyderabadi-chicken-biryani.webp",
    "vegType": "nonveg",
    "label": "Hyderabadi Chicken Biryani"
  },
  "idli sambar": {
    "src": "/images/dishes/idli-sambar.webp",
    "vegType": "veg",
    "label": "Idli Sambar"
  },
  "jeera rice": {
    "src": "/images/dishes/jeera-rice.webp",
    "vegType": "veg",
    "label": "Jeera Rice"
  },
  "kadai paneer": {
    "src": "/images/dishes/kadai-paneer.webp",
    "vegType": "veg",
    "label": "Kadai Paneer"
  },
  "kung pao chicken": {
    "src": "/images/dishes/kung-pao-chicken.webp",
    "vegType": "nonveg",
    "label": "Kung Pao Chicken"
  },
  "lemon rice": {
    "src": "/images/dishes/lemon-rice.webp",
    "vegType": "veg",
    "label": "Lemon Rice"
  },
  "masala dosa": {
    "src": "/images/dishes/masala-dosa.webp",
    "vegType": "veg",
    "label": "Masala Dosa"
  },
  "medu vada": {
    "src": "/images/dishes/medu-vada.webp",
    "vegType": "veg",
    "label": "Medu Vada"
  },
  "millet khichdi": {
    "src": "/images/dishes/millet-khichdi.webp",
    "vegType": "veg",
    "label": "Millet Khichdi"
  },
  "mutton biryani": {
    "src": "/images/dishes/mutton-biryani.webp",
    "vegType": "nonveg",
    "label": "Mutton Biryani"
  },
  "mysore masala dosa": {
    "src": "/images/dishes/mysore-masala-dosa.webp",
    "vegType": "veg",
    "label": "Mysore Masala Dosa"
  },
  "paneer biryani": {
    "src": "/images/dishes/paneer-biryani.webp",
    "vegType": "veg",
    "label": "Paneer Biryani"
  },
  "paneer butter masala": {
    "src": "/images/dishes/paneer-butter-masala.webp",
    "vegType": "veg",
    "label": "Paneer Butter Masala"
  },
  "paneer tikka salad": {
    "src": "/images/dishes/paneer-tikka-salad.webp",
    "vegType": "veg",
    "label": "Paneer Tikka Salad"
  },
  "pani puri": {
    "src": "/images/dishes/pani-puri.webp",
    "vegType": "veg",
    "label": "Pani Puri"
  },
  "pav bhaji": {
    "src": "/images/dishes/pav-bhaji.webp",
    "vegType": "veg",
    "label": "Pav Bhaji"
  },
  "peanut chikki": {
    "src": "/images/dishes/peanut-chikki.webp",
    "vegType": "veg",
    "label": "Peanut Chikki"
  },
  "prawn curry": {
    "src": "/images/dishes/prawn-curry.webp",
    "vegType": "nonveg",
    "label": "Prawn Curry"
  },
  "quinoa salad": {
    "src": "/images/dishes/quinoa-salad.webp",
    "vegType": "veg",
    "label": "Quinoa Salad"
  },
  "rasmalai": {
    "src": "/images/dishes/rasmalai.webp",
    "vegType": "veg",
    "label": "Rasmalai"
  },
  "rava upma": {
    "src": "/images/dishes/rava-upma.webp",
    "vegType": "veg",
    "label": "Rava Upma"
  },
  "rogan josh": {
    "src": "/images/dishes/rogan-josh.webp",
    "vegType": "nonveg",
    "label": "Rogan Josh"
  },
  "schezwan fried rice": {
    "src": "/images/dishes/schezwan-fried-rice.webp",
    "vegType": "veg",
    "label": "Schezwan Fried Rice"
  },
  "sprouts chaat": {
    "src": "/images/dishes/sprouts-chaat.webp",
    "vegType": "veg",
    "label": "Sprouts Chaat"
  },
  "vada pav": {
    "src": "/images/dishes/vada-pav.webp",
    "vegType": "veg",
    "label": "Vada Pav"
  },
  "veg dum biryani": {
    "src": "/images/dishes/veg-dum-biryani.webp",
    "vegType": "veg",
    "label": "Veg Dum Biryani"
  },
  "veg hakka noodles": {
    "src": "/images/dishes/veg-hakka-noodles.webp",
    "vegType": "veg",
    "label": "Veg Hakka Noodles"
  },
  "veg manchurian": {
    "src": "/images/dishes/veg-manchurian.webp",
    "vegType": "veg",
    "label": "Veg Manchurian"
  },
  "veg thali (coastal)": {
    "src": "/images/dishes/veg-thali-coastal.webp",
    "vegType": "veg",
    "label": "Veg Thali (Coastal)"
  }
};

export const RESTAURANT_COVER_IMAGES: Readonly<Record<string, RestaurantCoverEntry>> = {
  "R001": {
    "vegSrc": "/images/dishes/idli-sambar.webp",
    "vegDish": "Idli Sambar",
    "src": "/images/dishes/idli-sambar.webp",
    "dish": "Idli Sambar",
    "vegType": "veg"
  },
  "R002": {
    "vegSrc": "/images/dishes/rava-upma.webp",
    "vegDish": "Rava Upma",
    "src": "/images/dishes/medu-vada.webp",
    "dish": "Medu Vada",
    "vegType": "veg"
  },
  "R003": {
    "vegSrc": "/images/dishes/chilli-paneer.webp",
    "vegDish": "Chilli Paneer",
    "src": "/images/dishes/veg-manchurian.webp",
    "dish": "Veg Manchurian",
    "vegType": "veg"
  },
  "R004": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/paneer-biryani.webp",
    "dish": "Paneer Biryani",
    "vegType": "veg"
  },
  "R005": {
    "vegSrc": "/images/dishes/pani-puri.webp",
    "vegDish": "Pani Puri",
    "src": "/images/dishes/pav-bhaji.webp",
    "dish": "Pav Bhaji",
    "vegType": "veg"
  },
  "R006": {
    "vegSrc": "/images/dishes/millet-khichdi.webp",
    "vegDish": "Millet Khichdi",
    "src": "/images/dishes/millet-khichdi.webp",
    "dish": "Millet Khichdi",
    "vegType": "veg"
  },
  "R007": {
    "vegSrc": "/images/dishes/peanut-chikki.webp",
    "vegDish": "Peanut Chikki",
    "src": "/images/dishes/gulab-jamun.webp",
    "dish": "Gulab Jamun",
    "vegType": "veg"
  },
  "R008": {
    "vegSrc": "/images/dishes/dabeli.webp",
    "vegDish": "Dabeli",
    "src": "/images/dishes/vada-pav.webp",
    "dish": "Vada Pav",
    "vegType": "veg"
  },
  "R009": {
    "vegSrc": "/images/dishes/kadai-paneer.webp",
    "vegDish": "Kadai Paneer",
    "src": "/images/dishes/jeera-rice.webp",
    "dish": "Jeera Rice",
    "vegType": "veg"
  },
  "R010": {
    "vegSrc": "/images/dishes/masala-dosa.webp",
    "vegDish": "Masala Dosa",
    "src": "/images/dishes/chettinad-chicken.webp",
    "dish": "Chettinad Chicken",
    "vegType": "nonveg"
  },
  "R011": {
    "vegSrc": "/images/dishes/veg-hakka-noodles.webp",
    "vegDish": "Veg Hakka Noodles",
    "src": "/images/dishes/veg-manchurian.webp",
    "dish": "Veg Manchurian",
    "vegType": "veg"
  },
  "R012": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/veg-dum-biryani.webp",
    "dish": "Veg Dum Biryani",
    "vegType": "veg"
  },
  "R013": {
    "vegSrc": "/images/dishes/pani-puri.webp",
    "vegDish": "Pani Puri",
    "src": "/images/dishes/bhel-puri.webp",
    "dish": "Bhel Puri",
    "vegType": "veg"
  },
  "R014": {
    "vegSrc": "/images/dishes/paneer-tikka-salad.webp",
    "vegDish": "Paneer Tikka Salad",
    "src": "/images/dishes/grilled-chicken-bowl.webp",
    "dish": "Grilled Chicken Bowl",
    "vegType": "nonveg"
  },
  "R015": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/fish-fry.webp",
    "dish": "Fish Fry",
    "vegType": "nonveg"
  },
  "R016": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/crab-masala.webp",
    "dish": "Crab Masala",
    "vegType": "nonveg"
  },
  "R017": {
    "vegSrc": "/images/dishes/aloo-paratha.webp",
    "vegDish": "Aloo Paratha",
    "src": "/images/dishes/butter-chicken.webp",
    "dish": "Butter Chicken",
    "vegType": "nonveg"
  },
  "R018": {
    "vegSrc": "/images/dishes/masala-dosa.webp",
    "vegDish": "Masala Dosa",
    "src": "/images/dishes/chettinad-chicken.webp",
    "dish": "Chettinad Chicken",
    "vegType": "nonveg"
  },
  "R019": {
    "vegSrc": "/images/dishes/schezwan-fried-rice.webp",
    "vegDish": "Schezwan Fried Rice",
    "src": "/images/dishes/egg-fried-rice.webp",
    "dish": "Egg Fried Rice",
    "vegType": "egg"
  },
  "R020": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/mutton-biryani.webp",
    "dish": "Mutton Biryani",
    "vegType": "nonveg"
  },
  "R021": {
    "vegSrc": "/images/dishes/vada-pav.webp",
    "vegDish": "Vada Pav",
    "src": "/images/dishes/vada-pav.webp",
    "dish": "Vada Pav",
    "vegType": "veg"
  },
  "R022": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/prawn-curry.webp",
    "dish": "Prawn Curry",
    "vegType": "nonveg"
  },
  "R023": {
    "vegSrc": "/images/dishes/fruit-custard.webp",
    "vegDish": "Fruit Custard",
    "src": "/images/dishes/gulab-jamun.webp",
    "dish": "Gulab Jamun",
    "vegType": "veg"
  },
  "R024": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/veg-thali-coastal.webp",
    "dish": "Veg Thali (Coastal)",
    "vegType": "veg"
  },
  "R025": {
    "vegSrc": "/images/dishes/dal-makhani.webp",
    "vegDish": "Dal Makhani",
    "src": "/images/dishes/aloo-paratha.webp",
    "dish": "Aloo Paratha",
    "vegType": "veg"
  },
  "R026": {
    "vegSrc": "/images/dishes/medu-vada.webp",
    "vegDish": "Medu Vada",
    "src": "/images/dishes/idli-sambar.webp",
    "dish": "Idli Sambar",
    "vegType": "veg"
  },
  "R027": {
    "vegSrc": "/images/dishes/schezwan-fried-rice.webp",
    "vegDish": "Schezwan Fried Rice",
    "src": "/images/dishes/schezwan-fried-rice.webp",
    "dish": "Schezwan Fried Rice",
    "vegType": "veg"
  },
  "R028": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/egg-biryani.webp",
    "dish": "Egg Biryani",
    "vegType": "egg"
  },
  "R029": {
    "vegSrc": "/images/dishes/lemon-rice.webp",
    "vegDish": "Lemon Rice",
    "src": "/images/dishes/rava-upma.webp",
    "dish": "Rava Upma",
    "vegType": "veg"
  },
  "R030": {
    "vegSrc": "/images/dishes/sprouts-chaat.webp",
    "vegDish": "Sprouts Chaat",
    "src": "/images/dishes/sprouts-chaat.webp",
    "dish": "Sprouts Chaat",
    "vegType": "veg"
  },
  "R031": {
    "vegSrc": "/images/dishes/rasmalai.webp",
    "vegDish": "Rasmalai",
    "src": "/images/dishes/rasmalai.webp",
    "dish": "Rasmalai",
    "vegType": "veg"
  },
  "R032": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/fish-fry.webp",
    "dish": "Fish Fry",
    "vegType": "nonveg"
  },
  "R033": {
    "vegSrc": "/images/dishes/dal-makhani.webp",
    "vegDish": "Dal Makhani",
    "src": "/images/dishes/chole-bhature.webp",
    "dish": "Chole Bhature",
    "vegType": "veg"
  },
  "R034": {
    "vegSrc": "/images/dishes/lemon-rice.webp",
    "vegDish": "Lemon Rice",
    "src": "/images/dishes/lemon-rice.webp",
    "dish": "Lemon Rice",
    "vegType": "veg"
  },
  "R035": {
    "vegSrc": "/images/dishes/veg-manchurian.webp",
    "vegDish": "Veg Manchurian",
    "src": "/images/dishes/chilli-paneer.webp",
    "dish": "Chilli Paneer",
    "vegType": "veg"
  },
  "R036": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/hyderabadi-chicken-biryani.webp",
    "dish": "Hyderabadi Chicken Biryani",
    "vegType": "nonveg"
  },
  "R037": {
    "vegSrc": "/images/dishes/bhel-puri.webp",
    "vegDish": "Bhel Puri",
    "src": "/images/dishes/chicken-kathi-roll.webp",
    "dish": "Chicken Kathi Roll",
    "vegType": "nonveg"
  },
  "R038": {
    "vegSrc": "/images/dishes/quinoa-salad.webp",
    "vegDish": "Quinoa Salad",
    "src": "/images/dishes/paneer-tikka-salad.webp",
    "dish": "Paneer Tikka Salad",
    "vegType": "veg"
  },
  "R039": {
    "vegSrc": "/images/dishes/peanut-chikki.webp",
    "vegDish": "Peanut Chikki",
    "src": "/images/dishes/rasmalai.webp",
    "dish": "Rasmalai",
    "vegType": "veg"
  },
  "R040": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/veg-thali-coastal.webp",
    "dish": "Veg Thali (Coastal)",
    "vegType": "veg"
  },
  "R041": {
    "vegSrc": "/images/dishes/jeera-rice.webp",
    "vegDish": "Jeera Rice",
    "src": "/images/dishes/aloo-paratha.webp",
    "dish": "Aloo Paratha",
    "vegType": "veg"
  },
  "R042": {
    "vegSrc": "/images/dishes/idli-sambar.webp",
    "vegDish": "Idli Sambar",
    "src": "/images/dishes/rava-upma.webp",
    "dish": "Rava Upma",
    "vegType": "veg"
  },
  "R043": {
    "vegSrc": "/images/dishes/chole-bhature.webp",
    "vegDish": "Chole Bhature",
    "src": "/images/dishes/dal-makhani.webp",
    "dish": "Dal Makhani",
    "vegType": "veg"
  },
  "R044": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/egg-biryani.webp",
    "dish": "Egg Biryani",
    "vegType": "egg"
  },
  "R045": {
    "vegSrc": "/images/dishes/pav-bhaji.webp",
    "vegDish": "Pav Bhaji",
    "src": "/images/dishes/pani-puri.webp",
    "dish": "Pani Puri",
    "vegType": "veg"
  },
  "R046": {
    "vegSrc": "/images/dishes/paneer-tikka-salad.webp",
    "vegDish": "Paneer Tikka Salad",
    "src": "/images/dishes/sprouts-chaat.webp",
    "dish": "Sprouts Chaat",
    "vegType": "veg"
  },
  "R047": {
    "vegSrc": "/images/dishes/gulab-jamun.webp",
    "vegDish": "Gulab Jamun",
    "src": "/images/dishes/fruit-custard.webp",
    "dish": "Fruit Custard",
    "vegType": "veg"
  },
  "R048": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/prawn-curry.webp",
    "dish": "Prawn Curry",
    "vegType": "nonveg"
  },
  "R049": {
    "vegSrc": "/images/dishes/kadai-paneer.webp",
    "vegDish": "Kadai Paneer",
    "src": "/images/dishes/kadai-paneer.webp",
    "dish": "Kadai Paneer",
    "vegType": "veg"
  },
  "R050": {
    "vegSrc": "/images/dishes/vada-pav.webp",
    "vegDish": "Vada Pav",
    "src": "/images/dishes/dabeli.webp",
    "dish": "Dabeli",
    "vegType": "veg"
  },
  "R051": {
    "vegSrc": "/images/dishes/veg-manchurian.webp",
    "vegDish": "Veg Manchurian",
    "src": "/images/dishes/kung-pao-chicken.webp",
    "dish": "Kung Pao Chicken",
    "vegType": "nonveg"
  },
  "R052": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/mutton-biryani.webp",
    "dish": "Mutton Biryani",
    "vegType": "nonveg"
  },
  "R053": {
    "vegSrc": "/images/dishes/bhel-puri.webp",
    "vegDish": "Bhel Puri",
    "src": "/images/dishes/chicken-kathi-roll.webp",
    "dish": "Chicken Kathi Roll",
    "vegType": "nonveg"
  },
  "R054": {
    "vegSrc": "/images/dishes/quinoa-salad.webp",
    "vegDish": "Quinoa Salad",
    "src": "/images/dishes/paneer-tikka-salad.webp",
    "dish": "Paneer Tikka Salad",
    "vegType": "veg"
  },
  "R055": {
    "vegSrc": "/images/dishes/fruit-custard.webp",
    "vegDish": "Fruit Custard",
    "src": "/images/dishes/fruit-custard.webp",
    "dish": "Fruit Custard",
    "vegType": "veg"
  },
  "R056": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/veg-thali-coastal.webp",
    "dish": "Veg Thali (Coastal)",
    "vegType": "veg"
  },
  "R057": {
    "vegSrc": "/images/dishes/millet-khichdi.webp",
    "vegDish": "Millet Khichdi",
    "src": "/images/dishes/quinoa-salad.webp",
    "dish": "Quinoa Salad",
    "vegType": "veg"
  },
  "R058": {
    "vegSrc": "/images/dishes/rava-upma.webp",
    "vegDish": "Rava Upma",
    "src": "/images/dishes/idli-sambar.webp",
    "dish": "Idli Sambar",
    "vegType": "veg"
  },
  "R059": {
    "vegSrc": "/images/dishes/schezwan-fried-rice.webp",
    "vegDish": "Schezwan Fried Rice",
    "src": "/images/dishes/veg-hakka-noodles.webp",
    "dish": "Veg Hakka Noodles",
    "vegType": "veg"
  },
  "R060": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/paneer-biryani.webp",
    "dish": "Paneer Biryani",
    "vegType": "veg"
  },
  "R061": {
    "vegSrc": "/images/dishes/pav-bhaji.webp",
    "vegDish": "Pav Bhaji",
    "src": "/images/dishes/pav-bhaji.webp",
    "dish": "Pav Bhaji",
    "vegType": "veg"
  },
  "R062": {
    "vegSrc": "/images/dishes/millet-khichdi.webp",
    "vegDish": "Millet Khichdi",
    "src": "/images/dishes/millet-khichdi.webp",
    "dish": "Millet Khichdi",
    "vegType": "veg"
  },
  "R063": {
    "vegSrc": "/images/dishes/rasmalai.webp",
    "vegDish": "Rasmalai",
    "src": "/images/dishes/chocolate-brownie.webp",
    "dish": "Chocolate Brownie",
    "vegType": "egg"
  },
  "R064": {
    "vegSrc": "/images/dishes/medu-vada.webp",
    "vegDish": "Medu Vada",
    "src": "/images/dishes/masala-dosa.webp",
    "dish": "Masala Dosa",
    "vegType": "veg"
  },
  "R065": {
    "vegSrc": "/images/dishes/dal-makhani.webp",
    "vegDish": "Dal Makhani",
    "src": "/images/dishes/dal-makhani.webp",
    "dish": "Dal Makhani",
    "vegType": "veg"
  },
  "R066": {
    "vegSrc": "/images/dishes/mysore-masala-dosa.webp",
    "vegDish": "Mysore Masala Dosa",
    "src": "/images/dishes/mysore-masala-dosa.webp",
    "dish": "Mysore Masala Dosa",
    "vegType": "veg"
  },
  "R067": {
    "vegSrc": "/images/dishes/veg-manchurian.webp",
    "vegDish": "Veg Manchurian",
    "src": "/images/dishes/chilli-paneer.webp",
    "dish": "Chilli Paneer",
    "vegType": "veg"
  },
  "R068": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/veg-dum-biryani.webp",
    "dish": "Veg Dum Biryani",
    "vegType": "veg"
  },
  "R069": {
    "vegSrc": "/images/dishes/pani-puri.webp",
    "vegDish": "Pani Puri",
    "src": "/images/dishes/chicken-kathi-roll.webp",
    "dish": "Chicken Kathi Roll",
    "vegType": "nonveg"
  },
  "R070": {
    "vegSrc": "/images/dishes/quinoa-salad.webp",
    "vegDish": "Quinoa Salad",
    "src": "/images/dishes/grilled-chicken-bowl.webp",
    "dish": "Grilled Chicken Bowl",
    "vegType": "nonveg"
  },
  "R071": {
    "vegSrc": "/images/dishes/idli-sambar.webp",
    "vegDish": "Idli Sambar",
    "src": "/images/dishes/chettinad-chicken.webp",
    "dish": "Chettinad Chicken",
    "vegType": "nonveg"
  },
  "R072": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/crab-masala.webp",
    "dish": "Crab Masala",
    "vegType": "nonveg"
  },
  "R073": {
    "vegSrc": "/images/dishes/paneer-butter-masala.webp",
    "vegDish": "Paneer Butter Masala",
    "src": "/images/dishes/rogan-josh.webp",
    "dish": "Rogan Josh",
    "vegType": "nonveg"
  },
  "R074": {
    "vegSrc": "/images/dishes/mysore-masala-dosa.webp",
    "vegDish": "Mysore Masala Dosa",
    "src": "/images/dishes/mysore-masala-dosa.webp",
    "dish": "Mysore Masala Dosa",
    "vegType": "veg"
  },
  "R075": {
    "vegSrc": "/images/dishes/veg-hakka-noodles.webp",
    "vegDish": "Veg Hakka Noodles",
    "src": "/images/dishes/chilli-paneer.webp",
    "dish": "Chilli Paneer",
    "vegType": "veg"
  },
  "R076": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/hyderabadi-chicken-biryani.webp",
    "dish": "Hyderabadi Chicken Biryani",
    "vegType": "nonveg"
  },
  "R077": {
    "vegSrc": "/images/dishes/pav-bhaji.webp",
    "vegDish": "Pav Bhaji",
    "src": "/images/dishes/pani-puri.webp",
    "dish": "Pani Puri",
    "vegType": "veg"
  },
  "R078": {
    "vegSrc": "/images/dishes/jeera-rice.webp",
    "vegDish": "Jeera Rice",
    "src": "/images/dishes/paneer-butter-masala.webp",
    "dish": "Paneer Butter Masala",
    "vegType": "veg"
  },
  "R079": {
    "vegSrc": "/images/dishes/gulab-jamun.webp",
    "vegDish": "Gulab Jamun",
    "src": "/images/dishes/chocolate-brownie.webp",
    "dish": "Chocolate Brownie",
    "vegType": "egg"
  },
  "R080": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/prawn-curry.webp",
    "dish": "Prawn Curry",
    "vegType": "nonveg"
  },
  "R081": {
    "vegSrc": "/images/dishes/chole-bhature.webp",
    "vegDish": "Chole Bhature",
    "src": "/images/dishes/kadai-paneer.webp",
    "dish": "Kadai Paneer",
    "vegType": "veg"
  },
  "R082": {
    "vegSrc": "/images/dishes/mysore-masala-dosa.webp",
    "vegDish": "Mysore Masala Dosa",
    "src": "/images/dishes/rava-upma.webp",
    "dish": "Rava Upma",
    "vegType": "veg"
  },
  "R083": {
    "vegSrc": "/images/dishes/schezwan-fried-rice.webp",
    "vegDish": "Schezwan Fried Rice",
    "src": "/images/dishes/kung-pao-chicken.webp",
    "dish": "Kung Pao Chicken",
    "vegType": "nonveg"
  },
  "R084": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/mutton-biryani.webp",
    "dish": "Mutton Biryani",
    "vegType": "nonveg"
  },
  "R085": {
    "vegSrc": "/images/dishes/medu-vada.webp",
    "vegDish": "Medu Vada",
    "src": "/images/dishes/medu-vada.webp",
    "dish": "Medu Vada",
    "vegType": "veg"
  },
  "R086": {
    "vegSrc": "/images/dishes/sprouts-chaat.webp",
    "vegDish": "Sprouts Chaat",
    "src": "/images/dishes/quinoa-salad.webp",
    "dish": "Quinoa Salad",
    "vegType": "veg"
  },
  "R087": {
    "vegSrc": "/images/dishes/fruit-custard.webp",
    "vegDish": "Fruit Custard",
    "src": "/images/dishes/peanut-chikki.webp",
    "dish": "Peanut Chikki",
    "vegType": "veg"
  },
  "R088": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/fish-fry.webp",
    "dish": "Fish Fry",
    "vegType": "nonveg"
  },
  "R089": {
    "vegSrc": "/images/dishes/paneer-butter-masala.webp",
    "vegDish": "Paneer Butter Masala",
    "src": "/images/dishes/jeera-rice.webp",
    "dish": "Jeera Rice",
    "vegType": "veg"
  },
  "R090": {
    "vegSrc": "/images/dishes/lemon-rice.webp",
    "vegDish": "Lemon Rice",
    "src": "/images/dishes/masala-dosa.webp",
    "dish": "Masala Dosa",
    "vegType": "veg"
  },
  "R091": {
    "vegSrc": "/images/dishes/chilli-paneer.webp",
    "vegDish": "Chilli Paneer",
    "src": "/images/dishes/schezwan-fried-rice.webp",
    "dish": "Schezwan Fried Rice",
    "vegType": "veg"
  },
  "R092": {
    "vegSrc": "/images/dishes/veg-manchurian.webp",
    "vegDish": "Veg Manchurian",
    "src": "/images/dishes/veg-manchurian.webp",
    "dish": "Veg Manchurian",
    "vegType": "veg"
  },
  "R093": {
    "vegSrc": "/images/dishes/bhel-puri.webp",
    "vegDish": "Bhel Puri",
    "src": "/images/dishes/bhel-puri.webp",
    "dish": "Bhel Puri",
    "vegType": "veg"
  },
  "R094": {
    "vegSrc": "/images/dishes/millet-khichdi.webp",
    "vegDish": "Millet Khichdi",
    "src": "/images/dishes/paneer-tikka-salad.webp",
    "dish": "Paneer Tikka Salad",
    "vegType": "veg"
  },
  "R095": {
    "vegSrc": "/images/dishes/peanut-chikki.webp",
    "vegDish": "Peanut Chikki",
    "src": "/images/dishes/chocolate-brownie.webp",
    "dish": "Chocolate Brownie",
    "vegType": "egg"
  },
  "R096": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/fish-fry.webp",
    "dish": "Fish Fry",
    "vegType": "nonveg"
  },
  "R097": {
    "vegSrc": "/images/dishes/aloo-paratha.webp",
    "vegDish": "Aloo Paratha",
    "src": "/images/dishes/butter-chicken.webp",
    "dish": "Butter Chicken",
    "vegType": "nonveg"
  },
  "R098": {
    "vegSrc": "/images/dishes/masala-dosa.webp",
    "vegDish": "Masala Dosa",
    "src": "/images/dishes/masala-dosa.webp",
    "dish": "Masala Dosa",
    "vegType": "veg"
  },
  "R099": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/prawn-curry.webp",
    "dish": "Prawn Curry",
    "vegType": "nonveg"
  },
  "R100": {
    "vegSrc": "/images/dishes/veg-dum-biryani.webp",
    "vegDish": "Veg Dum Biryani",
    "src": "/images/dishes/veg-dum-biryani.webp",
    "dish": "Veg Dum Biryani",
    "vegType": "veg"
  },
  "R101": {
    "vegSrc": "/images/dishes/vada-pav.webp",
    "vegDish": "Vada Pav",
    "src": "/images/dishes/vada-pav.webp",
    "dish": "Vada Pav",
    "vegType": "veg"
  },
  "R102": {
    "vegSrc": "/images/dishes/paneer-tikka-salad.webp",
    "vegDish": "Paneer Tikka Salad",
    "src": "/images/dishes/grilled-chicken-bowl.webp",
    "dish": "Grilled Chicken Bowl",
    "vegType": "nonveg"
  },
  "R103": {
    "vegSrc": "/images/dishes/rasmalai.webp",
    "vegDish": "Rasmalai",
    "src": "/images/dishes/peanut-chikki.webp",
    "dish": "Peanut Chikki",
    "vegType": "veg"
  },
  "R104": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/crab-masala.webp",
    "dish": "Crab Masala",
    "vegType": "nonveg"
  },
  "R105": {
    "vegSrc": "/images/dishes/jeera-rice.webp",
    "vegDish": "Jeera Rice",
    "src": "/images/dishes/rogan-josh.webp",
    "dish": "Rogan Josh",
    "vegType": "nonveg"
  },
  "R106": {
    "vegSrc": "/images/dishes/sprouts-chaat.webp",
    "vegDish": "Sprouts Chaat",
    "src": "/images/dishes/quinoa-salad.webp",
    "dish": "Quinoa Salad",
    "vegType": "veg"
  },
  "R107": {
    "vegSrc": "/images/dishes/chilli-paneer.webp",
    "vegDish": "Chilli Paneer",
    "src": "/images/dishes/egg-fried-rice.webp",
    "dish": "Egg Fried Rice",
    "vegType": "egg"
  },
  "R108": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/egg-biryani.webp",
    "dish": "Egg Biryani",
    "vegType": "egg"
  },
  "R109": {
    "vegSrc": "/images/dishes/dabeli.webp",
    "vegDish": "Dabeli",
    "src": "/images/dishes/dabeli.webp",
    "dish": "Dabeli",
    "vegType": "veg"
  },
  "R110": {
    "vegSrc": "/images/dishes/sprouts-chaat.webp",
    "vegDish": "Sprouts Chaat",
    "src": "/images/dishes/sprouts-chaat.webp",
    "dish": "Sprouts Chaat",
    "vegType": "veg"
  },
  "R111": {
    "vegSrc": "/images/dishes/gulab-jamun.webp",
    "vegDish": "Gulab Jamun",
    "src": "/images/dishes/gulab-jamun.webp",
    "dish": "Gulab Jamun",
    "vegType": "veg"
  },
  "R112": {
    "vegSrc": "/images/dishes/veg-thali-coastal.webp",
    "vegDish": "Veg Thali (Coastal)",
    "src": "/images/dishes/crab-masala.webp",
    "dish": "Crab Masala",
    "vegType": "nonveg"
  },
  "R113": {
    "vegSrc": "/images/dishes/chole-bhature.webp",
    "vegDish": "Chole Bhature",
    "src": "/images/dishes/paneer-butter-masala.webp",
    "dish": "Paneer Butter Masala",
    "vegType": "veg"
  },
  "R114": {
    "vegSrc": "/images/dishes/rava-upma.webp",
    "vegDish": "Rava Upma",
    "src": "/images/dishes/lemon-rice.webp",
    "dish": "Lemon Rice",
    "vegType": "veg"
  },
  "R115": {
    "vegSrc": "/images/dishes/veg-hakka-noodles.webp",
    "vegDish": "Veg Hakka Noodles",
    "src": "/images/dishes/veg-hakka-noodles.webp",
    "dish": "Veg Hakka Noodles",
    "vegType": "veg"
  },
  "R116": {
    "vegSrc": "/images/dishes/paneer-biryani.webp",
    "vegDish": "Paneer Biryani",
    "src": "/images/dishes/hyderabadi-chicken-biryani.webp",
    "dish": "Hyderabadi Chicken Biryani",
    "vegType": "nonveg"
  },
  "R117": {
    "vegSrc": "/images/dishes/dabeli.webp",
    "vegDish": "Dabeli",
    "src": "/images/dishes/pav-bhaji.webp",
    "dish": "Pav Bhaji",
    "vegType": "veg"
  },
  "R118": {
    "vegSrc": "/images/dishes/paneer-tikka-salad.webp",
    "vegDish": "Paneer Tikka Salad",
    "src": "/images/dishes/millet-khichdi.webp",
    "dish": "Millet Khichdi",
    "vegType": "veg"
  },
  "R119": {
    "vegSrc": "/images/dishes/rasmalai.webp",
    "vegDish": "Rasmalai",
    "src": "/images/dishes/rasmalai.webp",
    "dish": "Rasmalai",
    "vegType": "veg"
  },
  "R120": {
    "vegSrc": "/images/dishes/veg-hakka-noodles.webp",
    "vegDish": "Veg Hakka Noodles",
    "src": "/images/dishes/kung-pao-chicken.webp",
    "dish": "Kung Pao Chicken",
    "vegType": "nonveg"
  }
};
