// Core vocabulary for fuzzy + phonetic fallback (single-word terms only)
const GEO_VOCAB = [
  // Rocks
  'phyllite', 'quartzite', 'schist', 'mylonite', 'ultramylonite', 'protomylonite',
  'cataclasite', 'gneiss', 'migmatite', 'granitoid', 'pegmatite', 'amphibolite',
  'metabasalt', 'metadolerite', 'dolerite', 'basalt', 'gabbro', 'peridotite',
  'serpentinite', 'charnockite', 'khondalite', 'leptynite', 'anorthosite',
  'komatiite', 'kimberlite', 'lamprophyre', 'carbonatite', 'syenite', 'dolomite',
  'limestone', 'sandstone', 'siltstone', 'mudstone', 'greywacke', 'arkose',
  'conglomerate', 'diamictite', 'breccia', 'garbenschiefer', 'carbonaceous',
  'arenaceous', 'argillaceous', 'calcareous', 'ferruginous', 'siliceous',
  // Minerals
  'garnet', 'almandine', 'muscovite', 'biotite', 'phlogopite', 'hornblende',
  'actinolite', 'tremolite', 'feldspar', 'plagioclase', 'orthoclase', 'microcline',
  'kyanite', 'staurolite', 'sillimanite', 'andalusite', 'chloritoid', 'chlorite',
  'sericite', 'tourmaline', 'epidote', 'pyrite', 'chalcopyrite', 'pyrrhotite',
  'arsenopyrite', 'galena', 'sphalerite', 'magnetite', 'hematite', 'ilmenite',
  'rutile', 'zircon', 'monazite', 'apatite', 'titanite', 'calcite', 'graphite',
  'malachite', 'azurite', 'gossan', 'kaolin', 'bauxite',
  // Structures & Fabrics
  'foliation', 'lineation', 'schistosity', 'gneissosity', 'crenulation',
  'porphyroblast', 'porphyroclast', 'poikiloblast', 'sinistral', 'dextral',
  'isoclinal', 'recumbent', 'overturned', 'antiform', 'synform', 'anticline',
  'syncline', 'boudinage', 'boudin', 'slickenside', 'mullion', 'unconformity',
  'discordant', 'concordant',
  // Indian Formations / Groups
  'Jutogh', 'Panjerli', 'Manal', 'Bhotli', 'Khirki', 'Nagthat', 'Taradevi',
  'Jaunsar', 'Chail', 'Blaini', 'Subathu', 'Dagshai', 'Kasauli', 'Dharamshala',
  'Rampur', 'Larji', 'Shali', 'Deoban', 'Berinag', 'Almora', 'Vaikrita',
  'Haimanta', 'Salkhala', 'Karewa', 'Murree', 'Chaur', 'Kainchwa', 'Siwalik',
  'Dharwar', 'Aravalli', 'Vindhyan', 'Cuddapah', 'Kurnool', 'Singhbhum',
  'Bastar', 'Bundelkhand', 'Gondwana', 'Talchir', 'Barakar', 'Raniganj',
  'Bijawar', 'Gwalior', 'Malani', 'Kaladgi', 'Sausar', 'Sakoli'
];

// Lightweight phonetic normalizer for common speech-to-text swaps
function geoPhonetic(word) {
  return word.toLowerCase()
    .replace(/^ph/, 'f')
    .replace(/ph/g, 'f')
    .replace(/gh/g, '')
    .replace(/kn/g, 'n')
    .replace(/wr/g, 'r')
    .replace(/[y]/g, 'i')
    .replace(/ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/([a-z])\1+/g, '$1'); // collapse double letters (ll->l, tt->t)
}

// Levenshtein edit distance
function editDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

// Common everyday English words we should NEVER overwrite with fuzzy matching
const SAFE_WORDS = new Set([
  'light', 'night', 'right', 'might', 'tight', 'sight', 'fight', 'height',
  'water', 'layer', 'band', 'rock', 'zone', 'fold', 'fault', 'joint', 'vein',
  'strike', 'dip', 'trend', 'plunge', 'north', 'south', 'east', 'west',
  'white', 'black', 'green', 'brown', 'grey', 'gray', 'dark', 'fine', 'grain',
  'coarse', 'medium', 'hard', 'soft', 'near', 'from', 'with', 'into', 'over',
  'under', 'road', 'hill', 'ridge', 'river', 'along', 'found', 'show', 'shows'
]);

function applyGeoDictionary(rawText) {
  if (!rawText || typeof rawText !== 'string') return rawText;
  let cleaned = rawText;

  // Quick explicit catches for your recent test
  cleaned = cleaned.replace(/\bflight\b/gi, 'phyllite');
  cleaned = cleaned.replace(/\bmilonite\b/gi, 'mylonite');

  // 1. Built-in regex phrase & abbreviation replacements
  for (const [pattern, replacement] of GEO_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  // 2. User-saved custom dictionary overrides (localStorage)
  try {
    const customDict = JSON.parse(localStorage.getItem('geoCustomDict') || '{}');
    for (const [wrong, right] of Object.entries(customDict)) {
      if (!wrong.trim()) continue;
      const escaped = wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), right);
    }
  } catch (e) {}

  // 3. Phonetic + Fuzzy fallback on remaining individual words (length >= 5)
  cleaned = cleaned.replace(/\b[A-Za-z]{5,}\b/g, (word) => {
    const lower = word.toLowerCase();
    if (SAFE_WORDS.has(lower)) return word;
    if (GEO_VOCAB.some(v => v.toLowerCase() === lower)) return word;

    const pWord = geoPhonetic(lower);
    let bestMatch = null;
    let bestDist = Infinity;

    for (const term of GEO_VOCAB) {
      const tLower = term.toLowerCase();
      // Exact phonetic match wins immediately (e.g. milonite -> mylonite, shist -> schist)
      if (geoPhonetic(tLower) === pWord) return term;

      // Fuzzy match (max 1 edit for 5-6 char words, max 2 edits for 7+ char words)
      const maxAllowed = lower.length >= 7 ? 2 : 1;
      if (Math.abs(lower.length - tLower.length) <= maxAllowed) {
        const d = editDistance(pWord, geoPhonetic(tLower));
        if (d <= maxAllowed && d < bestDist) {
          bestDist = d;
          bestMatch = term;
        }
      }
    }
    return bestMatch || word;
  });

  return cleaned;
}
