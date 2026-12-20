// geo_dictionary.js — Robust Offline Geological Voice-Note Post-Processor (India Focus)
// Maps common speech-to-text misrecognitions to accurate geological terminology.

const GEO_REPLACEMENTS = [
  // =========================================================
  // 1. LITHOLOGIES & ROCK TYPES (Metamorphic, Igneous, Sedimentary)
  // =========================================================
  [/\b(fill light|fight light|file light|fi light|phylum|phi light|phyllite rock)\b/gi, 'phyllite'],
  [/\b(court site|quartz site|courtsite|quartz it|quarts site)\b/gi, 'quartzite'],
  [/\b(quartz are a night|quartzite knight|quartz are night)\b/gi, 'quartz arenite'],
  [/\b(shist|chist|assisted|cist|schistose rock)\b/gi, 'schist'],
  [/\b(mile night|my low night|milo night|millonite|myelo night)\b/gi, 'mylonite'],
  [/\b(ultra mile night|ultra mylonite)\b/gi, 'ultramylonite'],
  [/\b(proto mile night|proto mylonite)\b/gi, 'protomylonite'],
  [/\b(nice rock|nice band|nice foliation|banded nice|augen nice|orthognice|paragnice|granitic nice)\b/gi, (m) => m.replace(/nice|gnice/gi, 'gneiss')],
  [/\b(aug in gneiss|organ gneiss|augen nice)\b/gi, 'augen gneiss'],
  [/\b(cat a clasite|cata clasite|cattle site)\b/gi, 'cataclasite'],
  [/\b(meta basalt|metta basalt|matter basalt)\b/gi, 'metabasalt'],
  [/\b(meta dolerite|meta dollar right|metadollarite|dollar right|dola right)\b/gi, 'metadolerite'],
  [/\b(amphi bolite|am fee bolite|amphibo light|amphi bow light)\b/gi, 'amphibolite'],
  [/\b(ortho amphibolite|auto amphibolite)\b/gi, 'ortho-amphibolite'],
  [/\b(para amphibolite)\b/gi, 'para-amphibolite'],
  [/\b(garben schiefer|garment schiefer|garden schiefer|garbanzo fear|garben sheefer)\b/gi, 'garbenschiefer'],
  [/\b(peg ma tight|pegmatoid|peg my tight)\b/gi, 'pegmatite'],
  [/\b(my gmatite|mig ma tight|mig my tight)\b/gi, 'migmatite'],
  [/\b(granite oid|granitoids|granite oil)\b/gi, 'granitoid'],
  [/\b(charnock tight|char no kite|char knock ite)\b/gi, 'charnockite'],
  [/\b(khonda light|conda light|khondalite rock)\b/gi, 'khondalite'],
  [/\b(leptyn tight|leptin ite)\b/gi, 'leptynite'],
  [/\b(an ortho site|anorthosite rock)\b/gi, 'anorthosite'],
  [/\b(koma tiite|coma tight|komatiite)\b/gi, 'komatiite'],
  [/\b(kimber light|kimberlite pipe)\b/gi, 'kimberlite'],
  [/\b(lamp ro phyre|lamp pro fire)\b/gi, 'lamprophyre'],
  [/\b(carbon atite|carbon a tight)\b/gi, 'carbonatite'],
  [/\b(syen ite|sigh a night)\b/gi, 'syenite'],
  [/\b(nepheline syenite|nephelene syenite)\b/gi, 'nepheline syenite'],
  [/\b(gab bro|gab brow)\b/gi, 'gabbro'],
  [/\b(perido tight|peri do tight)\b/gi, 'peridotite'],
  [/\b(serpentin ite|serpentine ite)\b/gi, 'serpentinite'],
  [/\b(dolo mite|dollow mite|dolomite rock)\b/gi, 'dolomite'],
  [/\b(lime stone|limestones)\b/gi, 'limestone'],
  [/\b(calc silicate|kal silicate|cal silicate)\b/gi, 'calc-silicate'],
  [/\b(sand stone|sandstones)\b/gi, 'sandstone'],
  [/\b(silt stone|siltstones)\b/gi, 'siltstone'],
  [/\b(mud stone|mudstones)\b/gi, 'mudstone'],
  [/\b(grey wacke|gray wacke|gray wacky|grey wacky)\b/gi, 'greywacke'],
  [/\b(ar kose|our kose|arcose)\b/gi, 'arkose'],
  [/\b(conglom erate|conglomerates)\b/gi, 'conglomerate'],
  [/\b(diamict ite|die mick tight)\b/gi, 'diamictite'],
  [/\b(brec cia|brush ia|brechia)\b/gi, 'breccia'],
  [/\b(carbon aceous|carbonatious)\b/gi, 'carbonaceous'],
  [/\b(aren aceous|arenatious)\b/gi, 'arenaceous'],
  [/\b(argill aceous|argillatious)\b/gi, 'argillaceous'],
  [/\b(calcar eous|calcarious)\b/gi, 'calcareous'],
  [/\b(ferrugin ous|ferruginous rock)\b/gi, 'ferruginous'],
  [/\b(silic eous|silicious)\b/gi, 'siliceous'],
  [/\b(chert band|shirt band)\b/gi, 'chert band'],
  [/\b(banded iron|b i f)\b/gi, 'BIF'],

  // =========================================================
  // 2. MINERALS & ALTERATION
  // =========================================================
  [/\b(garment|gun net|gar net|garrnet)\b/gi, 'garnet'],
  [/\b(alman dine|all man dine)\b/gi, 'almandine'],
  [/\b(musco vite|musco white|muscovite mica)\b/gi, 'muscovite'],
  [/\b(bio tight|buy a tight|bio tide)\b/gi, 'biotite'],
  [/\b(phlogo pite|flow go pite)\b/gi, 'phlogopite'],
  [/\b(horn blend|horn blende|horn blind)\b/gi, 'hornblende'],
  [/\b(actino lite|act in o light)\b/gi, 'actinolite'],
  [/\b(tremo lite|trem o light)\b/gi, 'tremolite'],
  [/\b(fell spar|feld spar|filled spar)\b/gi, 'feldspar'],
  [/\b(plagio clase|play geo clase|plagioclays)\b/gi, 'plagioclase'],
  [/\b(ortho clase|auto clase)\b/gi, 'orthoclase'],
  [/\b(micro cline|micro clean)\b/gi, 'microcline'],
  [/\b(kya night|kai night|kyan night|ki a night)\b/gi, 'kyanite'],
  [/\b(star oh light|store o light|starolite|stauro light)\b/gi, 'staurolite'],
  [/\b(silim anite|silli manite|silly ma night)\b/gi, 'sillimanite'],
  [/\b(andalus ite|anda lu site)\b/gi, 'andalusite'],
  [/\b(chlorite oid|chloro tight|chloritoid rock)\b/gi, 'chloritoid'],
  [/\b(chloro ite|klo rite)\b/gi, 'chlorite'],
  [/\b(seri cite|sari cite|cera site)\b/gi, 'sericite'],
  [/\b(tour ma line|tourmaline crystal|tour ma lean)\b/gi, 'tourmaline'],
  [/\b(epi dote|eppy dote|epi dough)\b/gi, 'epidote'],
  [/\b(pie rite|pi rite|pirate crystal)\b/gi, 'pyrite'],
  [/\b(calco pyrite|chalco pyrite|choco pyrite)\b/gi, 'chalcopyrite'],
  [/\b(pyrrho tite|piro tight)\b/gi, 'pyrrhotite'],
  [/\b(arseno pyrite|arsenic pyrite)\b/gi, 'arsenopyrite'],
  [/\b(gal ena|galina)\b/gi, 'galena'],
  [/\b(spaler ite|sphalerite ore)\b/gi, 'sphalerite'],
  [/\b(magnet ite|magnet tight)\b/gi, 'magnetite'],
  [/\b(hemat ite|hema tight)\b/gi, 'hematite'],
  [/\b(ilmen ite|ill men ite)\b/gi, 'ilmenite'],
  [/\b(ru tile|rue tile)\b/gi, 'rutile'],
  [/\b(zir con|zer con)\b/gi, 'zircon'],
  [/\b(mona zite|mona sight)\b/gi, 'monazite'],
  [/\b(apa tite|appetite crystal)\b/gi, 'apatite'],
  [/\b(sphene|titan ite)\b/gi, 'titanite'],
  [/\b(cal cite|call site)\b/gi, 'calcite'],
  [/\b(graph ite|graph tight)\b/gi, 'graphite'],
  [/\b(mala chite|mal a kite)\b/gi, 'malachite'],
  [/\b(azu rite|az your right)\b/gi, 'azurite'],
  [/\b(gossan|go sand|gossen)\b/gi, 'gossan'],
  [/\b(kaolin|cow lin)\b/gi, 'kaolin'],
  [/\b(baux ite|box site|box ite)\b/gi, 'bauxite'],

  // =========================================================
  // 3. STRUCTURES, FABRICS, KINEMATICS & TEXTURES
  // =========================================================
  [/\b(full reaction|four liason|foe liation|folly ation|folliation)\b/gi, 'foliation'],
  [/\b(line nation|line action|linny ation|lineations)\b/gi, 'lineation'],
  [/\b(schisto sity|shistosity|schist osity)\b/gi, 'schistosity'],
  [/\b(gneisso sity|nicesosity|gneiss osity)\b/gi, 'gneissosity'],
  [/\b(crenulation cleavage|cranulation|granulation cleavage|cren ulation)\b/gi, 'crenulation'],
  [/\b(axial planar|axial plane cleavage)\b/gi, 'axial planar'],
  [/\b(porphyro blast|poorphyroblast|porphyry blast|porphyr blast)\b/gi, 'porphyroblast'],
  [/\b(porphyro clast|porphyry clast|porphyr clast)\b/gi, 'porphyroclast'],
  [/\b(poikilo blast|poikiloblastic)\b/gi, 'poikiloblast'],
  [/\b(sin is tral|senestral|sinistrol|left lateral)\b/gi, 'sinistral'],
  [/\b(dex tral|deck stral|dextrol|right lateral)\b/gi, 'dextral'],
  [/\b(iso clinal|ice o clinal|iso clinical)\b/gi, 'isoclinal'],
  [/\b(recum bent|re cumbent)\b/gi, 'recumbent'],
  [/\b(over turned|overturn fold)\b/gi, 'overturned'],
  [/\b(anti form|anti-form)\b/gi, 'antiform'],
  [/\b(sin form|syn-form)\b/gi, 'synform'],
  [/\b(anti cline|anti-cline)\b/gi, 'anticline'],
  [/\b(sin cline|syn-cline)\b/gi, 'syncline'],
  [/\b(boo dinage|boudin age|food in age|boodinage)\b/gi, 'boudinage'],
  [/\b(boudin|boo din|food in)\b/gi, 'boudin'],
  [/\b(sigma clast|sigma class)\b/gi, 'sigma clast'],
  [/\b(delta clast|delta class)\b/gi, 'delta clast'],
  [/\b(s c fabric|sc fabric|s-c fabric)\b/gi, 'S-C fabric'],
  [/\b(slicken side|slick inside|slicken slides)\b/gi, 'slickenside'],
  [/\b(mull ion|mullions)\b/gi, 'mullion'],
  [/\b(en echelon|in echelon|on echelon)\b/gi, 'en echelon'],
  [/\b(dextral shear|deck stral shear)\b/gi, 'dextral shear'],
  [/\b(sinistral shear|senestral shear)\b/gi, 'sinistral shear'],
  [/\b(un conform ity|unconformable)\b/gi, 'unconformity'],
  [/\b(discord ant|dis cordant)\b/gi, 'discordant'],
  [/\b(concord ant|con cordant)\b/gi, 'concordant'],
  [/\b(s zero|s-zero)\b/gi, 'S0'],
  [/\b(s one|s-one)\b/gi, 'S1'],
  [/\b(s two|s-two)\b/gi, 'S2'],
  [/\b(s three|s-three)\b/gi, 'S3'],
  [/\b(l one|l-one)\b/gi, 'L1'],
  [/\b(l two|l-two)\b/gi, 'L2'],
  [/\b(f one|f-one)\b/gi, 'F1'],
  [/\b(f two|f-two)\b/gi, 'F2'],
  [/\b(f three|f-three)\b/gi, 'F3'],

  // =========================================================
  // 4. HIMALAYAN THRUSTS, FAULTS & TECTONIC ZONES
  // =========================================================
  [/\b(m c t|main central thrust)\b/gi, 'MCT'],
  [/\b(m b t|main boundary thrust)\b/gi, 'MBT'],
  [/\b(h f t|himalayan frontal thrust|m f t|main frontal thrust)\b/gi, 'HFT'],
  [/\b(s t d|s t d s|south tibetan detachment)\b/gi, 'STD'],
  [/\b(i t s z|indus tsangpo suture zone)\b/gi, 'ITSZ'],
  [/\b(s s z|shyok suture zone)\b/gi, 'SSZ'],
  [/\b(k f|karakoram fault)\b/gi, 'Karakoram Fault'],
  [/\b(t h s|tethyan himalaya|tethys himalaya)\b/gi, 'Tethyan Himalaya'],
  [/\b(h h c|higher himalayan crystalline|greater himalaya)\b/gi, 'HHC'],
  [/\b(l h|lesser himalaya|lower himalaya)\b/gi, 'Lesser Himalaya'],
  [/\b(s i t|sub himalaya|shiwalik|siwalik|shivalik)\b/gi, 'Siwalik'],
  [/\b(s i t|central crystalline)\b/gi, 'Central Crystalline'],
  [/\b(chail thrust|chyle thrust)\b/gi, 'Chail Thrust'],
  [/\b(jutogh thrust|joo tog thrust)\b/gi, 'Jutogh Thrust'],
  [/\b(vaikrita thrust|vy krita thrust)\b/gi, 'Vaikrita Thrust'],
  [/\b(munsiari thrust|munsi ari thrust)\b/gi, 'Munsiari Thrust'],
  [/\b(krol thrust|crawl thrust)\b/gi, 'Krol Thrust'],
  [/\b(almora thrust|al mora thrust)\b/gi, 'Almora Thrust'],
  [/\b(nahan thrust|na han thrust)\b/gi, 'Nahan Thrust'],

  // =========================================================
  // 5. HIMALAYAN & HP/UK/JK GROUPS & FORMATIONS
  // =========================================================
  [/\b(joo tog|jew tog|jute og|jutog|jutogh)\b/gi, 'Jutogh'],
  [/\b(panjer li|panjarli|punch early|panzer li|panjerlee)\b/gi, 'Panjerli'],
  [/\b(man all|manul|manal formation)\b/gi, 'Manal'],
  [/\b(boat lee|both lee|bhot lee|bhotly|bhotli)\b/gi, 'Bhotli'],
  [/\b(keer key|khir key|kirki|khirkee|khirki)\b/gi, 'Khirki'],
  [/\b(nag that|nag dot|nagthat)\b/gi, 'Nagthat'],
  [/\b(tara devi|taradevi)\b/gi, 'Taradevi'],
  [/\b(jown sar|john sar|jaunsar)\b/gi, 'Jaunsar'],
  [/\b(chail|chyle|chael)\b/gi, 'Chail'],
  [/\b(shimla group|simla group|simla slates)\b/gi, 'Shimla Group'],
  [/\b(krol|crawl)\b/gi, 'Krol'],
  [/\b(blaini|blay knee|blany)\b/gi, 'Blaini'],
  [/\b(infra krol|infra crawl)\b/gi, 'Infra-Krol'],
  [/\b(tal formation|tall formation)\b/gi, 'Tal'],
  [/\b(subathu|sue ba too|sub a two)\b/gi, 'Subathu'],
  [/\b(dagshai|dog shy|dag shy)\b/gi, 'Dagshai'],
  [/\b(kasauli|kasoli|ka saw li)\b/gi, 'Kasauli'],
  [/\b(dharamshala|dharmsala)\b/gi, 'Dharamshala'],
  [/\b(rampur|ram poor)\b/gi, 'Rampur'],
  [/\b(larji|lar jee|large e)\b/gi, 'Larji'],
  [/\b(shali|sha lee|sali)\b/gi, 'Shali'],
  [/\b(deoban|deo ban|day o ban)\b/gi, 'Deoban'],
  [/\b(berinag|berry nag|beri nag)\b/gi, 'Berinag'],
  [/\b(almora|al mora)\b/gi, 'Almora'],
  [/\b(vaikrita|vy krita|vai krita)\b/gi, 'Vaikrita'],
  [/\b(haimanta|hi manta|high manta)\b/gi, 'Haimanta'],
  [/\b(salkhala|sal kala|sal khala)\b/gi, 'Salkhala'],
  [/\b(dogra slate|dog ra slate)\b/gi, 'Dogra Slate'],
  [/\b(panjal trap|pan jal trap|panjal volcanics)\b/gi, 'Panjal Trap'],
  [/\b(karewa|ka rewa|car rewa)\b/gi, 'Karewa'],
  [/\b(murree|more e|murry)\b/gi, 'Murree'],
  [/\b(chaur granitoid|chaur granite|chor granite)\b/gi, 'Chaur'],
  [/\b(kainchwa|kenchwa|kain chua)\b/gi, 'Kainchwa'],

  // =========================================================
  // 6. PENINSULAR INDIA CRATONS, BASINS & SUPERGROUPS
  // =========================================================
  [/\b(dharwar|dhar war|dar war)\b/gi, 'Dharwar'],
  [/\b(aravalli|ara valli|ara valley)\b/gi, 'Aravalli'],
  [/\b(delhi supergroup|delhi group)\b/gi, 'Delhi Supergroup'],
  [/\b(vindhyan|vindhya|vindhyan supergroup)\b/gi, 'Vindhyan'],
  [/\b(cuddapah|kudapa|kadapa|cuddapa)\b/gi, 'Cuddapah'],
  [/\b(kurnool|kur nool)\b/gi, 'Kurnool'],
  [/\b(chhattisgarh basin|chattisgarh)\b/gi, 'Chhattisgarh'],
  [/\b(bastard craton|bastar craton|bastar)\b/gi, 'Bastar'],
  [/\b(singhbhum|sing boom|singbhum)\b/gi, 'Singhbhum'],
  [/\b(bundelkhand|bundel khand)\b/gi, 'Bundelkhand'],
  [/\b(deccan trap|deccan traps|deccan basalt)\b/gi, 'Deccan Traps'],
  [/\b(gondwana|gond wana|gone wana)\b/gi, 'Gondwana'],
  [/\b(talchir|tal cheer|tal chir)\b/gi, 'Talchir'],
  [/\b(barakar|bara car|bar a kar)\b/gi, 'Barakar'],
  [/\b(raniganj|rani ganj)\b/gi, 'Raniganj'],
  [/\b(damodar|damo dar)\b/gi, 'Damodar'],
  [/\b(satpura|sat pura)\b/gi, 'Satpura'],
  [/\b(bijawar|bija war)\b/gi, 'Bijawar'],
  [/\b(gwalior|gwali or)\b/gi, 'Gwalior'],
  [/\b(malani|ma lani|malani igneous)\b/gi, 'Malani'],
  [/\b(bhima|bheema)\b/gi, 'Bhima'],
  [/\b(kaladgi|kala dgi|kaladagi)\b/gi, 'Kaladgi'],
  [/\b(sausar|saw sar|sau sar)\b/gi, 'Sausar'],
  [/\b(sakoli|sa koli)\b/gi, 'Sakoli'],
  [/\b(kolar|co lar)\b/gi, 'Kolar'],
  [/\b(eastern ghats|e g m b)\b/gi, 'EGMB'],
  [/\b(c i t z|central indian tectonic zone)\b/gi, 'CITZ'],
  [/\b(n s l|narmada son lineament)\b/gi, 'NSL'],
  [/\b(g b f|great boundary fault)\b/gi, 'GBF'],
  [/\b(close pet|closepet granite)\b/gi, 'Closepet'],

  // =========================================================
  // 7. GSI FIELD, SAMPLING & ANALYTICAL ABBREVIATIONS
  // =========================================================
  [/\b(b r s|bed rock sample|bedrock sample)\b/gi, 'BRS'],
  [/\b(p s|petrographic sample|thin section sample)\b/gi, 'PS'],
  [/\b(p c s|petrochemical sample|whole rock sample)\b/gi, 'PCS'],
  [/\b(s s s|stream sediment sample)\b/gi, 'SSS'],
  [/\b(c s|channel sample)\b/gi, 'CS'],
  [/\b(e p m a|epma)\b/gi, 'EPMA'],
  [/\b(x r f|xrf)\b/gi, 'XRF'],
  [/\b(x r d|xrd)\b/gi, 'XRD'],
  [/\b(i c p m s|icpms)\b/gi, 'ICP-MS'],
  [/\b(r e e|rare earth elements?)\b/gi, 'REE'],
  [/\b(g s i|geological survey of india)\b/gi, 'GSI'],
  [/\b(f s p|field season program)\b/gi, 'FSP'],
  [/\b(t s|toposheet)\b/gi, 'Toposheet'],
  [/\b(nalla|nala|nullah)\b/gi, 'nala'],
  [/\b(khad|khadd|khud)\b/gi, 'khad']
];

function applyGeoDictionary(rawText) {
  if (!rawText || typeof rawText !== 'string') return rawText;
  let cleaned = rawText;

  // 1. Apply built-in geological regex replacements
  for (const [pattern, replacement] of GEO_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  // 2. Apply any user-saved custom dictionary overrides (stored in localStorage)
  try {
    const customDict = JSON.parse(localStorage.getItem('geoCustomDict') || '{}');
    for (const [wrong, right] of Object.entries(customDict)) {
      if (!wrong.trim()) continue;
      const escaped = wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), right);
    }
  } catch (e) {
    // Ignore malformed custom dict safely
  }

  return cleaned;
}
