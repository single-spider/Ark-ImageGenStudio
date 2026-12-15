export type ModdingTabId = 'removal' | 'details' | 'skin' | 'acts' | 'clothing' | 'presets';
export type PromptInsertMode = 'join' | 'sole';

export interface ModItem {
  key: string;
  label: string;
  emoji?: string;
  title?: string;
}

export interface ActCategory {
  id: string;
  title: string;
  items: ModItem[];
}

export interface SkinToneItem {
  id: 'pale' | 'natural' | 'green' | 'blue';
  label: string;
  swatch: string;
  joinText: string;
}

export interface ClothingGroup {
  label: string;
  items: { key: string; label: string }[];
}

export interface ClothingPromptEntry {
  category: string;
  label: string;
  join: string;
}

export const MODDING_TABS: { id: ModdingTabId; label: string }[] = [
  { id: 'removal', label: 'Removal' },
  { id: 'details', label: 'Anatomy' },
  { id: 'skin', label: 'Skin Tone' },
  { id: 'acts', label: 'Acts' },
  { id: 'clothing', label: 'Clothing' },
  { id: 'presets', label: 'Presets' },
];

export const REMOVAL_MODS: ModItem[] = [
  { key: 'nude', label: 'Full Nude', emoji: '👙', title: 'Complete nudity, keeping pose and scene' },
  { key: 'topless', label: 'Topless (Boobs)', emoji: '🍒', title: 'Remove upper clothing, bare chest/breasts' },
  { key: 'bottomless', label: 'Bottomless', emoji: '🍑', title: 'Remove pants/skirt/panties, bare lower body' },
  { key: 'rem-top', label: 'Remove Top', emoji: '👚', title: 'Remove top layer cleanly' },
  { key: 'rem-bottom', label: 'Remove Bottom', emoji: '👖', title: 'Remove skirt/pants cleanly' },
  { key: 'top-lifted', label: 'Lift Top', emoji: '⬆️', title: 'Lift shirt/top up to expose chest' },
  { key: 'top-pulled-down', label: 'Pull Top Down', emoji: '⬇️', title: 'Pull top/neckline down over chest' },
  { key: 'half-undressed', label: 'Half Undressed', emoji: '🪡', title: 'Clothes partially slipping off' },
  { key: 'panties-aside', label: 'Panties Aside', emoji: '↔️', title: 'Pull underwear fabric aside' },
  { key: 'panties-lowered', label: 'Lower Panties', emoji: '⬇️', title: 'Pull panties down to thighs' },
];

export const ANATOMY_MODS: ModItem[] = [
  { key: 'nipples', label: 'Vivid Nipples', emoji: '🔴', title: 'Highly detailed prominently visible nipples' },
  { key: 'pussy', label: 'Shaved Genitals', emoji: '🌸', title: 'Beautiful shaved crotch genitals pussy' },
  { key: 'boobs-big', label: 'Big breasts', emoji: '🍒', title: 'Force big breast size' },
  { key: 'boobs-keep', label: 'Keep breast size', emoji: '⚖️', title: 'Keep breast size identical to parent' },
  { key: 'consistency', label: 'Pose lock', emoji: '🔒', title: 'Enforce 100% camera angle and pose consistency' },
];

export const SKIN_TONES: SkinToneItem[] = [
  { id: 'pale', label: 'Milky Pale', swatch: '#fce7f3', joinText: 'milky pale skin tone' },
  { id: 'natural', label: 'Soft Glow Natural', swatch: '#fed7aa', joinText: 'natural glowing soft skin tone' },
  { id: 'green', label: 'Alien Green', swatch: '#86efac', joinText: 'green alien skin tone' },
  { id: 'blue', label: 'Anime Blue', swatch: '#93c5fd', joinText: 'blue anime character skin tone' },
];

export const ACT_CATEGORIES: ActCategory[] = [
  {
    id: 'boobs',
    title: 'Boobs',
    items: [
      { key: 'act-squeeze-boobs', label: 'Squeeze Boobs' },
      { key: 'act-play-nipples', label: 'Play With Nipples' },
      { key: 'act-both-hands-boobs', label: 'Both Hands on Boobs' },
      { key: 'act-nipple-play', label: 'Nipple Play' },
      { key: 'act-one-boob-out', label: 'One Boob Out' },
    ],
  },
  {
    id: 'pussy',
    title: 'Pussy & Hands',
    items: [
      { key: 'act-rub-clit', label: 'Rub Clit' },
      { key: 'act-finger-pussy', label: 'Finger Pussy' },
      { key: 'act-touch-boobs-pussy', label: 'Touch Boobs + Pussy' },
      { key: 'act-through-panties', label: 'Through Panties' },
      { key: 'act-panties-hooked-aside', label: 'Panties Hooked Aside' },
      { key: 'act-knees-up-fingering', label: 'Knees-Up Fingering' },
      { key: 'act-standing-self-touch', label: 'Standing Self-Touch' },
    ],
  },
  {
    id: 'assplay',
    title: 'Assplay',
    items: [
      { key: 'act-spread-ass', label: 'Spread Ass' },
      { key: 'act-bend-over-spread', label: 'Bend Over + Spread' },
      { key: 'act-over-shoulder-spread', label: 'Over-Shoulder Ass Spread' },
      { key: 'act-bent-over-ass-spread', label: 'Bent-Over Ass Spread' },
      { key: 'act-panties-between-cheeks', label: 'Panties Pulled Between Cheeks' },
      { key: 'act-finger-ass', label: 'Finger Ass' },
      { key: 'act-butt-plug', label: 'Butt Plug' },
      { key: 'act-dildo-ass', label: 'Dildo in Ass' },
    ],
  },
  {
    id: 'toys',
    title: 'Toys',
    items: [
      { key: 'act-vibrator', label: 'Vibrator' },
      { key: 'act-dildo', label: 'Dildo' },
      { key: 'act-vibrator-boob', label: 'Vibrator + Boob' },
      { key: 'act-dildo-clit', label: 'Dildo + Clit' },
      { key: 'act-vibrator-panties', label: 'Vibrator Through Panties' },
      { key: 'act-dildo-behind', label: 'Dildo From Behind' },
      { key: 'act-dildo-vibrator', label: 'Dildo + Vibrator' },
      { key: 'act-butt-plug-clit', label: 'Butt Plug + Clit' },
    ],
  },
];

export const CLOTHING_SOLE_SUFFIX: string = " Keep her face, body proportions, camera angle, background, lighting, and art style the same; move her hands only as needed for this clothing change.";

export const CLOTHING_GROUPS: Record<string, ClothingGroup> = {
  "tshirt": {
    "label": "T-Shirts",
    "items": [
      {
        "key": "cloth-tshirt-hem",
        "label": "Lift Hem"
      },
      {
        "key": "cloth-tshirt-neck",
        "label": "Pull Neckline Down"
      },
      {
        "key": "cloth-tshirt-knot",
        "label": "Front Knot"
      },
      {
        "key": "cloth-tshirt-sleeve",
        "label": "One Sleeve Off"
      },
      {
        "key": "cloth-tshirt-half",
        "label": "Half-Off T-Shirt"
      },
      {
        "key": "cloth-tshirt-off",
        "label": "Remove T-Shirt"
      }
    ]
  },
  "shirt": {
    "label": "Shirts / Blouses",
    "items": [
      {
        "key": "cloth-shirt-topbuttons",
        "label": "Top Buttons Open"
      },
      {
        "key": "cloth-shirt-open",
        "label": "Fully Unbuttoned"
      },
      {
        "key": "cloth-shirt-shoulder",
        "label": "One Shoulder Off"
      },
      {
        "key": "cloth-shirt-tied",
        "label": "Tied at Waist"
      },
      {
        "key": "cloth-shirt-elbows",
        "label": "Shirt at Elbows"
      },
      {
        "key": "cloth-shirt-off",
        "label": "Remove Shirt"
      }
    ]
  },
  "tank": {
    "label": "Tanks / Crop Tops",
    "items": [
      {
        "key": "cloth-tank-strap",
        "label": "Slip One Strap"
      },
      {
        "key": "cloth-tank-neck",
        "label": "Pull Neckline Down"
      },
      {
        "key": "cloth-tank-hem",
        "label": "Lift Crop Top"
      },
      {
        "key": "cloth-tank-twist",
        "label": "Twist One Side"
      },
      {
        "key": "cloth-tank-half",
        "label": "Half-Off Tank"
      },
      {
        "key": "cloth-tank-off",
        "label": "Remove Tank"
      }
    ]
  },
  "sweater": {
    "label": "Sweaters / Hoodies",
    "items": [
      {
        "key": "cloth-sweater-hem",
        "label": "Lift Sweater Hem"
      },
      {
        "key": "cloth-sweater-zip",
        "label": "Half-Open Zipper"
      },
      {
        "key": "cloth-sweater-shoulder",
        "label": "Pull Off Shoulder"
      },
      {
        "key": "cloth-sweater-head",
        "label": "Half Over Head"
      },
      {
        "key": "cloth-sweater-waist",
        "label": "Tied at Waist"
      },
      {
        "key": "cloth-sweater-off",
        "label": "Remove Sweater"
      }
    ]
  },
  "bra": {
    "label": "Bras / Bralettes",
    "items": [
      {
        "key": "cloth-bra-onecup",
        "label": "One Cup Aside"
      },
      {
        "key": "cloth-bra-bothcups",
        "label": "Both Cups Down"
      },
      {
        "key": "cloth-bra-straps",
        "label": "Straps Slipped"
      },
      {
        "key": "cloth-bra-front",
        "label": "Front Clasp Open"
      },
      {
        "key": "cloth-bra-back",
        "label": "Back Clasp Open"
      },
      {
        "key": "cloth-bra-off",
        "label": "Remove Bra"
      }
    ]
  },
  "dress": {
    "label": "Dresses",
    "items": [
      {
        "key": "cloth-dress-neck",
        "label": "Dress Neckline Down"
      },
      {
        "key": "cloth-dress-hem",
        "label": "Lift Dress Hem"
      },
      {
        "key": "cloth-dress-zip",
        "label": "Half-Unzipped Dress"
      },
      {
        "key": "cloth-dress-straps",
        "label": "Dress Straps Down"
      },
      {
        "key": "cloth-dress-hips",
        "label": "Dress Lowered to Hips"
      },
      {
        "key": "cloth-dress-off",
        "label": "Remove Dress"
      }
    ]
  },
  "skirts": {
    "label": "Skirts / Shorts",
    "items": [
      {
        "key": "cloth-skirt-hem",
        "label": "Lift Skirt Hem"
      },
      {
        "key": "cloth-skirt-waist",
        "label": "Lower Skirt"
      },
      {
        "key": "cloth-skirt-half",
        "label": "Skirt Half-Off"
      },
      {
        "key": "cloth-shorts-waist",
        "label": "Lower Shorts"
      },
      {
        "key": "cloth-shorts-oneleg",
        "label": "One Leg Out"
      },
      {
        "key": "cloth-skirts-off",
        "label": "Remove Skirt or Shorts"
      }
    ]
  },
  "trousers": {
    "label": "Jeans / Trousers",
    "items": [
      {
        "key": "cloth-jeans-unzip",
        "label": "Unbutton and Unzip"
      },
      {
        "key": "cloth-jeans-low",
        "label": "Lower Waistband"
      },
      {
        "key": "cloth-jeans-thighs",
        "label": "Down to Thighs"
      },
      {
        "key": "cloth-jeans-oneleg",
        "label": "One Leg Half-Off"
      },
      {
        "key": "cloth-jeans-ankles",
        "label": "Pooled at Ankles"
      },
      {
        "key": "cloth-jeans-off",
        "label": "Remove Jeans"
      }
    ]
  },
  "panties": {
    "label": "Panties / Thongs",
    "items": [
      {
        "key": "cloth-panties-aside",
        "label": "Crotch Pulled Aside"
      },
      {
        "key": "cloth-panties-low",
        "label": "Waistband Lowered"
      },
      {
        "key": "cloth-panties-onehip",
        "label": "One Side Off"
      },
      {
        "key": "cloth-panties-thighs",
        "label": "Down to Thighs"
      },
      {
        "key": "cloth-thong-aside",
        "label": "Thong Pulled Aside"
      },
      {
        "key": "cloth-panties-off",
        "label": "Remove Underwear"
      }
    ]
  },
  "swimwear": {
    "label": "Swimwear",
    "items": [
      {
        "key": "cloth-bikini-cup",
        "label": "Bikini Cup Aside"
      },
      {
        "key": "cloth-bikini-top",
        "label": "Untie Bikini Top"
      },
      {
        "key": "cloth-bikini-bottom",
        "label": "Bikini Bottom Aside"
      },
      {
        "key": "cloth-bikini-side",
        "label": "Undo Side Tie"
      },
      {
        "key": "cloth-onepiece-waist",
        "label": "One-Piece to Waist"
      },
      {
        "key": "cloth-swimwear-off",
        "label": "Remove Swimwear"
      }
    ]
  }
};

export const CLOTHING_PROMPTS: Record<string, ClothingPromptEntry> = {
  "cloth-tshirt-hem": {
    "category": "tshirt",
    "label": "Lift Hem",
    "join": "Lift her T-shirt hem above her boobs so her boobs and nipples show; keep the sleeves on and the fabric bunched above her chest."
  },
  "cloth-tshirt-neck": {
    "category": "tshirt",
    "label": "Pull Neckline Down",
    "join": "Pull her T-shirt neckline down below her boobs so her boobs and nipples show while the shirt stays on her torso."
  },
  "cloth-tshirt-knot": {
    "category": "tshirt",
    "label": "Front Knot",
    "join": "Tie the front of her T-shirt just under her boobs, leaving her midriff bare and the shirt visibly knotted."
  },
  "cloth-tshirt-sleeve": {
    "category": "tshirt",
    "label": "One Sleeve Off",
    "join": "Slip one T-shirt sleeve off her shoulder and pull that side aside to show one boob and nipple; keep the other sleeve on."
  },
  "cloth-tshirt-half": {
    "category": "tshirt",
    "label": "Half-Off T-Shirt",
    "join": "Pull her T-shirt halfway over her head with the sleeves still around her arms, leaving her boobs and nipples exposed."
  },
  "cloth-tshirt-off": {
    "category": "tshirt",
    "label": "Remove T-Shirt",
    "join": "Take her T-shirt off completely and show her bare boobs and nipples; do not change her other clothes."
  },
  "cloth-shirt-topbuttons": {
    "category": "shirt",
    "label": "Top Buttons Open",
    "join": "Undo the top buttons of her shirt or blouse to show her cleavage and bra while the lower buttons stay closed."
  },
  "cloth-shirt-open": {
    "category": "shirt",
    "label": "Fully Unbuttoned",
    "join": "Unbutton her shirt completely and leave both sides hanging open, showing the bra or bare boobs already underneath."
  },
  "cloth-shirt-shoulder": {
    "category": "shirt",
    "label": "One Shoulder Off",
    "join": "Slip one side of her unbuttoned shirt off her shoulder and expose one boob and nipple while the other sleeve stays on."
  },
  "cloth-shirt-tied": {
    "category": "shirt",
    "label": "Tied at Waist",
    "join": "Tie the open ends of her button-up shirt at her waist, leaving the front open and her boobs and nipples visible."
  },
  "cloth-shirt-elbows": {
    "category": "shirt",
    "label": "Shirt at Elbows",
    "join": "Pull her unbuttoned shirt down to her elbows, leaving her boobs and nipples bare while the sleeves remain on her arms."
  },
  "cloth-shirt-off": {
    "category": "shirt",
    "label": "Remove Shirt",
    "join": "Take her button-up shirt or blouse off completely and show her boobs and nipples; keep her other clothes unchanged."
  },
  "cloth-tank-strap": {
    "category": "tank",
    "label": "Slip One Strap",
    "join": "Slip one tank-top strap off her shoulder and pull that side aside to reveal one boob and nipple."
  },
  "cloth-tank-neck": {
    "category": "tank",
    "label": "Pull Neckline Down",
    "join": "Pull the neckline of her tank top or crop top below her boobs, exposing both boobs and nipples while the top stays on."
  },
  "cloth-tank-hem": {
    "category": "tank",
    "label": "Lift Crop Top",
    "join": "Lift her crop top above her boobs, keeping the straps on and the fabric gathered across her upper chest."
  },
  "cloth-tank-twist": {
    "category": "tank",
    "label": "Twist One Side",
    "join": "Twist one side of her tank top up and aside to show one boob and nipple, leaving the rest of the top on."
  },
  "cloth-tank-half": {
    "category": "tank",
    "label": "Half-Off Tank",
    "join": "Slip one arm out of her tank top and let the fabric hang diagonally across her body, showing one bare boob and nipple."
  },
  "cloth-tank-off": {
    "category": "tank",
    "label": "Remove Tank",
    "join": "Take her tank top or crop top off completely, revealing her boobs and nipples while keeping the rest of her outfit."
  },
  "cloth-sweater-hem": {
    "category": "sweater",
    "label": "Lift Sweater Hem",
    "join": "Lift her sweater or hoodie hem above her boobs so her boobs and nipples show, with the thick fabric bunched across her chest."
  },
  "cloth-sweater-zip": {
    "category": "sweater",
    "label": "Half-Open Zipper",
    "join": "Unzip her hoodie halfway to show her bra and cleavage while the sleeves and lower zipper stay in place."
  },
  "cloth-sweater-shoulder": {
    "category": "sweater",
    "label": "Pull Off Shoulder",
    "join": "Pull the wide neckline of her sweater off one shoulder and aside, exposing one boob and nipple."
  },
  "cloth-sweater-head": {
    "category": "sweater",
    "label": "Half Over Head",
    "join": "Pull her sweater or hoodie halfway over her head, keeping her arms in the sleeves and her boobs and nipples exposed."
  },
  "cloth-sweater-waist": {
    "category": "sweater",
    "label": "Tied at Waist",
    "join": "Take her sweater or hoodie off her upper body and tie it around her waist, leaving her boobs and nipples bare."
  },
  "cloth-sweater-off": {
    "category": "sweater",
    "label": "Remove Sweater",
    "join": "Remove her sweater or hoodie completely and show her bare boobs and nipples; keep the remaining outfit the same."
  },
  "cloth-bra-onecup": {
    "category": "bra",
    "label": "One Cup Aside",
    "join": "Pull one bra cup aside to expose one boob and nipple while the other cup and both straps stay in place."
  },
  "cloth-bra-bothcups": {
    "category": "bra",
    "label": "Both Cups Down",
    "join": "Pull both bra cups down beneath her boobs, showing both boobs and nipples with the bra still around her torso."
  },
  "cloth-bra-straps": {
    "category": "bra",
    "label": "Straps Slipped",
    "join": "Slip both bra straps off her shoulders and lower the cups enough to show her boobs and nipples."
  },
  "cloth-bra-front": {
    "category": "bra",
    "label": "Front Clasp Open",
    "join": "Open the front clasp of her bra and let the cups fall apart, exposing both boobs and nipples while the straps remain on."
  },
  "cloth-bra-back": {
    "category": "bra",
    "label": "Back Clasp Open",
    "join": "Undo the back clasp of her bra and let the cups hang loose from the straps, showing her boobs and nipples."
  },
  "cloth-bra-off": {
    "category": "bra",
    "label": "Remove Bra",
    "join": "Take her bra or bralette off completely so her boobs and nipples are bare; leave every other garment as it is."
  },
  "cloth-dress-neck": {
    "category": "dress",
    "label": "Dress Neckline Down",
    "join": "Pull the neckline of her dress below her boobs so her boobs and nipples show while the skirt stays in place."
  },
  "cloth-dress-hem": {
    "category": "dress",
    "label": "Lift Dress Hem",
    "join": "Lift the hem of her dress to show her panties and upper thighs while leaving the dress on her shoulders."
  },
  "cloth-dress-zip": {
    "category": "dress",
    "label": "Half-Unzipped Dress",
    "join": "Unzip her dress halfway and let the top gape open, showing her bra and cleavage while the lower dress stays on."
  },
  "cloth-dress-straps": {
    "category": "dress",
    "label": "Dress Straps Down",
    "join": "Slip the dress straps off her shoulders and fold the top down to her waist, showing her boobs and nipples."
  },
  "cloth-dress-hips": {
    "category": "dress",
    "label": "Dress Lowered to Hips",
    "join": "Pull her dress down to her hips so her boobs and nipples are exposed, with the skirt fabric still around her lower body."
  },
  "cloth-dress-off": {
    "category": "dress",
    "label": "Remove Dress",
    "join": "Take her dress off completely, showing her bare boobs and any underwear she was wearing underneath."
  },
  "cloth-skirt-hem": {
    "category": "skirts",
    "label": "Lift Skirt Hem",
    "join": "Lift her skirt hem above her hips to show her panties and upper thighs while keeping the waistband on."
  },
  "cloth-skirt-waist": {
    "category": "skirts",
    "label": "Lower Skirt",
    "join": "Pull her skirt waistband down to her thighs, leaving her panties and hips visible."
  },
  "cloth-skirt-half": {
    "category": "skirts",
    "label": "Skirt Half-Off",
    "join": "Unfasten her skirt and let it hang from one hip, showing her panties while the other side remains on."
  },
  "cloth-shorts-waist": {
    "category": "skirts",
    "label": "Lower Shorts",
    "join": "Unbutton her shorts and pull the waistband below her hips to show her panties and bare waist."
  },
  "cloth-shorts-oneleg": {
    "category": "skirts",
    "label": "One Leg Out",
    "join": "Pull one leg out of her shorts while the other leg stays in, showing her panties and one bare hip."
  },
  "cloth-skirts-off": {
    "category": "skirts",
    "label": "Remove Skirt or Shorts",
    "join": "Take her skirt or shorts off completely, leaving her panties on and visible."
  },
  "cloth-jeans-unzip": {
    "category": "trousers",
    "label": "Unbutton and Unzip",
    "join": "Open the button and zipper of her jeans or trousers to show the top of her panties while the waistband stays on her hips."
  },
  "cloth-jeans-low": {
    "category": "trousers",
    "label": "Lower Waistband",
    "join": "Pull her jeans or trousers waistband below her hips, showing her panties and bare waist."
  },
  "cloth-jeans-thighs": {
    "category": "trousers",
    "label": "Down to Thighs",
    "join": "Pull her jeans or trousers down to her thighs, showing her panties, hips, and butt while the legs remain in them."
  },
  "cloth-jeans-oneleg": {
    "category": "trousers",
    "label": "One Leg Half-Off",
    "join": "Pull one leg out of her jeans or trousers while the other leg remains in, showing her panties and one bare leg."
  },
  "cloth-jeans-ankles": {
    "category": "trousers",
    "label": "Pooled at Ankles",
    "join": "Pull her jeans or trousers down to her ankles, leaving her panties on and the denim or fabric visibly pooled around her feet."
  },
  "cloth-jeans-off": {
    "category": "trousers",
    "label": "Remove Jeans",
    "join": "Take her jeans or trousers off completely and leave her panties on."
  },
  "cloth-panties-aside": {
    "category": "panties",
    "label": "Crotch Pulled Aside",
    "join": "Pull the crotch of her panties to one side to show her pussy, keeping the waistband around her hips."
  },
  "cloth-panties-low": {
    "category": "panties",
    "label": "Waistband Lowered",
    "join": "Pull her panties waistband below her hips so her pussy shows while the panties remain on her thighs."
  },
  "cloth-panties-onehip": {
    "category": "panties",
    "label": "One Side Off",
    "join": "Slip one side of her panties off her hip and let the fabric hang from the other hip, exposing her pussy."
  },
  "cloth-panties-thighs": {
    "category": "panties",
    "label": "Down to Thighs",
    "join": "Pull her panties down to her upper thighs, showing her pussy while the underwear stays on her legs."
  },
  "cloth-thong-aside": {
    "category": "panties",
    "label": "Thong Pulled Aside",
    "join": "Pull the narrow front of her thong to one side to show her pussy while its waistband and back strap stay in place."
  },
  "cloth-panties-off": {
    "category": "panties",
    "label": "Remove Underwear",
    "join": "Take her panties or thong off completely, showing her bare pussy and butt while keeping her other clothes unchanged."
  },
  "cloth-bikini-cup": {
    "category": "swimwear",
    "label": "Bikini Cup Aside",
    "join": "Slide one bikini top cup aside to show one boob and nipple while the other cup and straps stay on."
  },
  "cloth-bikini-top": {
    "category": "swimwear",
    "label": "Untie Bikini Top",
    "join": "Untie her bikini top and let it hang from her neck or arms, showing both boobs and nipples."
  },
  "cloth-bikini-bottom": {
    "category": "swimwear",
    "label": "Bikini Bottom Aside",
    "join": "Pull the front of her bikini bottom to one side to show her pussy while the waistband stays on."
  },
  "cloth-bikini-side": {
    "category": "swimwear",
    "label": "Undo Side Tie",
    "join": "Undo one side tie of her bikini bottom so it hangs from the other hip and shows her pussy."
  },
  "cloth-onepiece-waist": {
    "category": "swimwear",
    "label": "One-Piece to Waist",
    "join": "Pull the top half of her one-piece swimsuit down to her waist, exposing her boobs and nipples while the bottom stays on."
  },
  "cloth-swimwear-off": {
    "category": "swimwear",
    "label": "Remove Swimwear",
    "join": "Take her bikini or one-piece swimsuit off completely, showing her boobs, nipples, pussy, and butt."
  }
};

export const JOIN_MODS: Record<string, string> = {
  "nude": "Remove all her clothes and underwear so her boobs, nipples, pussy, and butt show.",
  "topless": "Take off her top and bra to show her boobs and nipples; leave her bottoms on.",
  "bottomless": "Take off her bottoms and panties to show her pussy and butt; leave her top on.",
  "rem-top": "Remove her shirt and bra to show her bare boobs and nipples.",
  "rem-bottom": "Remove her skirt or pants and panties to show her bare pussy and butt.",
  "top-lifted": "Lift her shirt above her boobs so her boobs and nipples show while the shirt stays on.",
  "top-pulled-down": "Pull her top and bra below her boobs so her boobs and nipples show while the clothes stay on.",
  "half-undressed": "Leave her top half-off one shoulder or gathered at her waist, with her boobs and nipples showing.",
  "panties-aside": "Pull her panties to one side to show her pussy while keeping the waistband on her hips.",
  "panties-lowered": "Pull her panties down to her upper thighs so her pussy shows while the underwear stays on her legs.",
  "nipples": "Make her nipples clearly visible on her boobs without changing their size or shape.",
  "pussy": "Show her pussy clearly from the existing camera angle.",
  "boobs-big": "Make her boobs bigger and fuller with natural shape and placement.",
  "boobs-keep": "Keep her boobs the same size, shape, and position as in the reference.",
  "consistency": "Keep her face, hair, skin tone, body shape, camera angle, background, lighting, and art style the same.",
  "act-squeeze-boobs": "Have her squeeze both boobs with her hands, with her nipples visible.",
  "act-play-nipples": "Have her pinch and rub both nipples with her fingers.",
  "act-both-hands-boobs": "Take her top and bra off and have her lift and squeeze both bare boobs from underneath.",
  "act-nipple-play": "Pull her top and bra below her boobs and have her pinch and rub both nipples.",
  "act-one-boob-out": "Pull one boob out of her top or bra and have her squeeze it while rubbing its nipple.",
  "act-rub-clit": "Have her rub her bare clit with her fingers, showing her pussy.",
  "act-finger-pussy": "Have her put her fingers inside her pussy while her thumb touches her clit.",
  "act-touch-boobs-pussy": "Have one hand squeeze her boob and nipple while the other rubs her pussy and clit.",
  "act-through-panties": "Have her rub her pussy and clit through her panties, pressing the fabric with her fingers.",
  "act-panties-hooked-aside": "Have one hand hook her panties aside while the other rubs her exposed clit.",
  "act-knees-up-fingering": "Have her lie back with knees raised and legs spread, fingering her pussy and clit.",
  "act-standing-self-touch": "Have her stand with legs apart, fingering her pussy with one hand and squeezing a boob with the other.",
  "act-spread-ass": "Have her reach behind and spread her bare ass cheeks with her hands.",
  "act-bend-over-spread": "Have her bend forward and spread her bare ass cheeks with both hands.",
  "act-over-shoulder-spread": "Turn her body away while she looks over her shoulder and spreads her ass cheeks to show her asshole.",
  "act-bent-over-ass-spread": "Have her bend forward and spread her ass cheeks to show her asshole and pussy from behind.",
  "act-panties-between-cheeks": "Have her pull her panties between her ass cheeks so her bare ass and asshole show.",
  "act-finger-ass": "Have her spread one ass cheek and put a finger inside her asshole with the other hand.",
  "act-butt-plug": "Have her push a butt plug into her asshole while spreading one ass cheek.",
  "act-dildo-ass": "Have her bend forward and put a dildo inside her asshole while spreading one ass cheek.",
  "act-vibrator": "Have her hold a small vibrator against her bare clit, showing her pussy.",
  "act-dildo": "Have her put a dildo inside her pussy with one hand.",
  "act-vibrator-boob": "Have her hold a vibrator against her clit while squeezing a boob and touching its nipple.",
  "act-dildo-clit": "Have her put a dildo inside her pussy while rubbing her clit with her other hand.",
  "act-vibrator-panties": "Have her press a vibrator against her clit through her panties while pulling her top down to show her boobs.",
  "act-dildo-behind": "Turn her partly away and have her reach back to put a dildo inside her pussy.",
  "act-dildo-vibrator": "Have her put a dildo inside her pussy and hold a vibrator against her clit.",
  "act-butt-plug-clit": "Leave a butt plug in her ass while she spreads her legs and rubs her bare clit."
};

export const SOLE_PROMPTS: Record<string, string> = {
  "nude": "Make her fully nude. Remove all her clothes and underwear so her boobs, nipples, pussy, and butt are visible. Keep her face, hairstyle, body shape, pose, camera angle, background, lighting, and art style the same.",
  "topless": "Take off her top and bra so her bare boobs and nipples are visible. Keep her bottoms on. Keep her boob size, face, pose, camera angle, and art style the same.",
  "bottomless": "Take off her bottoms and panties so her pussy and butt are visible. Keep her top on. Keep her body shape, legs, pose, camera angle, and art style the same.",
  "rem-top": "Remove her shirt and bra. Show her bare boobs and nipples. Leave her bottoms, face, body shape, pose, and the rest of the image unchanged.",
  "rem-bottom": "Remove her skirt or pants and panties. Show her bare pussy and butt. Leave her top, legs, pose, face, and the rest of the image unchanged.",
  "top-lifted": "Lift her shirt above her boobs so her boobs and nipples show, but keep the shirt on and bunched up above them. Keep the same shirt, bottoms, face, pose, and camera angle.",
  "top-pulled-down": "Pull her top and bra down below her boobs so her boobs and nipples show. Leave the clothes on her body, gathered just under her boobs. Keep her bottoms, face, pose, and camera angle the same.",
  "half-undressed": "Make her look half undressed: her top is partly off, hanging from one shoulder or gathered around her waist, with her boobs and nipples showing. Keep the same clothes, face, body shape, pose, and art style.",
  "panties-aside": "Pull her panties to one side to show her pussy, but keep the panties on her hips. Keep the same panties and other clothes, and don't change her legs, pose, face, or camera angle.",
  "panties-lowered": "Pull her panties down to her upper thighs so her pussy shows, but leave the panties on her legs. Keep her top, body shape, leg position, face, and camera angle the same.",
  "nipples": "Make her nipples clearly visible on her boobs. Keep their size and position natural for her body, and match her skin tone and lighting. Don't change the shape or size of her boobs.",
  "pussy": "Make her pussy clearly visible from the current camera angle. Keep it natural-looking and consistent with her skin tone and lighting. Don't change her hips, legs, or pose.",
  "boobs-big": "Make her boobs bigger and fuller, with natural shape and placement. Keep her face, body shape, pose, and camera angle the same.",
  "boobs-keep": "Keep her boobs exactly the same size and shape as in the reference. Don't make them bigger, smaller, or move them.",
  "consistency": "Only make the clothing or body change I asked for. Keep her face, hair, skin tone, body shape, pose, camera angle, background, lighting, and art style the same.",
  "act-squeeze-boobs": "Have her squeeze both boobs with her hands, with her nipples clearly visible. Move her arms naturally to reach them. Keep her face, body shape, camera angle, and art style the same.",
  "act-play-nipples": "Have her use her fingers to pinch and rub both nipples. Keep her boobs the same size and shape. Move only her hands and arms as needed; keep her face, body shape, camera angle, and art style the same.",
  "act-both-hands-boobs": "Take her top and bra off. Have her lift and squeeze both boobs from underneath with her hands, with both nipples clearly showing. Keep the same face, body shape, camera, background, and art style.",
  "act-nipple-play": "Pull her top and bra down under her boobs. Have her pinch and rub both nipples with her fingers while her boobs stay fully exposed. Keep the same face, body shape, camera, background, and art style.",
  "act-one-boob-out": "Leave most of her outfit on. Pull one boob out of her top or bra and have her squeeze it while rubbing its nipple with her thumb. Keep the other boob covered and the rest of the image the same.",
  "act-rub-clit": "Move her hand between her legs and have her rub her bare clit with her fingers. Show her pussy clearly. Change her hand and leg positions as needed, but keep her face, body shape, camera angle, and art style the same.",
  "act-finger-pussy": "Have her put her fingers inside her pussy while touching her clit with her thumb. Show her hand and pussy clearly. Keep her face, body shape, background, lighting, and art style the same.",
  "act-touch-boobs-pussy": "Have one hand squeeze her boob and touch her nipple while her other hand rubs her pussy and clit. Move her arms into a natural position, but keep her face, body shape, camera angle, and art style the same.",
  "act-through-panties": "Keep her panties on and have her rub her pussy and clit through the fabric with her fingers. Show where her fingers press into the panties. Keep the same clothes, face, body shape, and art style.",
  "act-panties-hooked-aside": "Have her hook her panties to one side with one hand and rub her exposed clit with the other. Show her pussy clearly, but leave the panties on her hips. Keep the same face, camera, background, and art style.",
  "act-knees-up-fingering": "Have her lie back in the same setting with her knees raised and legs spread. Put two fingers inside her pussy while her thumb rubs her clit. Show her hands and pussy clearly; keep her face and art style the same.",
  "act-standing-self-touch": "Have her stand with her legs apart, one hand fingering her pussy and the other hand squeezing a boob and touching its nipple. Keep the camera and background the same, and make the new pose look natural.",
  "act-spread-ass": "Have her reach behind and spread her ass cheeks apart with her hands. Show her bare butt clearly. Adjust her arms and pose as needed, but keep her face, body shape, background, and art style the same.",
  "act-bend-over-spread": "Have her bend forward and use her hands to spread her ass cheeks, showing her bare butt from the current camera angle. Keep her face, body proportions, background, lighting, and art style consistent.",
  "act-over-shoulder-spread": "Turn her body away from the camera while she looks back over her shoulder. Have her spread her bare ass cheeks with both hands so her asshole is visible. Keep her face, body shape, camera, background, and art style consistent.",
  "act-bent-over-ass-spread": "Have her bend forward and spread her bare ass cheeks with both hands, showing her asshole and pussy from behind. Keep her in the same setting with the same camera and art style.",
  "act-panties-between-cheeks": "Leave her panties on, but have her pull the fabric up between her ass cheeks with both hands so her bare ass and asshole show. Keep the same outfit, body shape, camera, background, and art style.",
  "act-finger-ass": "Have her turn her ass toward the camera, spread one ass cheek with one hand, and put a finger inside her asshole with the other. Show both hands and the action clearly. Keep her face, body shape, background, and art style the same.",
  "act-butt-plug": "Have her hold a butt plug at her asshole and push it in while spreading her ass cheek with her free hand. Show the plug, her hands, and her ass clearly. Keep the same character, camera, background, and art style.",
  "act-dildo-ass": "Have her bend forward, spread one ass cheek with one hand, and put a dildo inside her asshole with the other. Show the dildo and her ass clearly. Keep her face, body shape, camera, background, and art style consistent.",
  "act-vibrator": "Have her hold a small vibrator against her bare clit. Show her hand, the vibrator, and her pussy clearly. Keep her face, body shape, camera angle, background, and art style the same.",
  "act-dildo": "Have her hold a dildo and put it inside her pussy. Show her hand, the dildo, and her pussy clearly. Adjust her hand and leg positions as needed, but keep her face, body shape, camera angle, and art style the same.",
  "act-vibrator-boob": "Have her hold a small vibrator against her bare clit with one hand while the other hand squeezes her boob and touches her nipple. Show the vibrator, pussy, boob, and both hands clearly. Keep the same camera, background, and art style.",
  "act-dildo-clit": "Have her put a dildo inside her pussy with one hand while the other hand rubs her clit. Spread her legs enough to show the action clearly. Keep her face, body shape, camera, background, and art style the same.",
  "act-vibrator-panties": "Leave her panties on and have her press a vibrator against her clit through the fabric. With her free hand, pull her top down to show her boobs and nipples. Keep the same outfit, face, camera, background, and art style.",
  "act-dildo-behind": "Turn her body partly away from the camera and have her reach back to put a dildo inside her pussy. Show her ass, hand, dildo, and pussy while keeping the same camera, background, and art style.",
  "act-dildo-vibrator": "Have her put a dildo inside her pussy with one hand and hold a vibrator against her clit with the other. Move her legs enough to show both toys clearly. Keep her face, body shape, camera, background, and art style the same.",
  "act-butt-plug-clit": "Leave a butt plug in her ass while she spreads her legs and rubs her bare clit with her fingers. Show the plug, her ass, hand, and pussy as the current camera angle allows. Keep the same background and art style."
};

export function resolveModPromptText(key: string, mode: PromptInsertMode): string {
  if (key.startsWith('cloth-')) {
    const base = CLOTHING_PROMPTS[key]?.join || '';
    if (!base) return '';
    return mode === 'join' ? base : `${base}${CLOTHING_SOLE_SUFFIX}`;
  }
  return mode === 'join' ? (JOIN_MODS[key] ?? SOLE_PROMPTS[key] ?? '') : (SOLE_PROMPTS[key] ?? '');
}

export function resolveSkinPromptText(tone: SkinToneItem, mode: PromptInsertMode): string {
  if (mode === 'join') return tone.joinText;
  return `Give her ${tone.joinText}. Keep her face, body proportions, pose, background, and art style the same.`;
}

export function insertModPrompt(currentPrompt: string, text: string, mode: PromptInsertMode): { next: string; status: 'replaced' | 'added' | 'duplicate' } {
  const clean = text.trim();
  if (!clean) return { next: currentPrompt, status: 'duplicate' };
  if (mode === 'sole') {
    return { next: clean, status: 'replaced' };
  }
  const current = currentPrompt.trim();
  if (!current) {
    return { next: clean, status: 'added' };
  }
  if (current.toLowerCase().includes(clean.toLowerCase())) {
    return { next: currentPrompt, status: 'duplicate' };
  }
  const sep = /[,;.!?]$/.test(current) ? ' ' : ', ';
  return { next: `${current}${sep}${clean}`, status: 'added' };
}
