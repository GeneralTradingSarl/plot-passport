/* Plain-language messages for every rule, in English and French.
 * Each issue carries a stable code and its parameters; the text is built here,
 * so the same issue can be shown in the farmer's or the agent's language. */

export const LANGS = ['en', 'fr'];

const LOCALE = { en: 'en-GB', fr: 'fr-FR' };

/** Area for people: square metres under 1 ha, hectares above. */
export function fmtArea(ha, lang = 'en') {
  if (typeof ha !== 'number' || !Number.isFinite(ha)) return '';
  const loc = LOCALE[lang] || LOCALE.en;
  if (ha < 1) return Math.round(ha * 10000).toLocaleString(loc) + ' m²';
  return (Math.round(ha * 100) / 100).toLocaleString(loc, { maximumFractionDigits: 2 }) + ' ha';
}

export function fmtNumber(n, lang = 'en', digits = 0) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  return n.toLocaleString(LOCALE[lang] || LOCALE.en, { maximumFractionDigits: digits });
}

export function fmtBytes(bytes, lang = 'en') {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return fmtNumber(bytes, lang) + (lang === 'fr' ? ' o' : ' B');
  if (bytes < 1024 * 1024) return fmtNumber(bytes / 1024, lang, 1) + (lang === 'fr' ? ' Ko' : ' KB');
  return fmtNumber(bytes / 1024 / 1024, lang, 2) + (lang === 'fr' ? ' Mo' : ' MB');
}

const part = (p, lang) => (p && p.part ? (lang === 'fr' ? `Partie ${p.part} : ` : `Part ${p.part}: `) : '');

const EN = {
  'no-geometry': () => 'There is no location yet. Walk the boundary, record the corners or import a file.',
  'line-geometry': () => 'This is a line, not an area. The EU system rejects lines. If it is the walk around the plot, close it into a polygon.',
  'geometry-type': (p) => `The shape type "${p.type}" is not accepted. Use Point, MultiPoint, Polygon or MultiPolygon.`,
  'empty': (p) => part(p, 'en') + 'The shape has no coordinates.',
  'bad-position': (p) => part(p, 'en') + 'Some positions are not pairs of numbers.',
  'out-of-range': (p) => 'Coordinates are outside the valid range (latitude -90 to 90, longitude -180 to 180).' + (p.swappable ? ' Latitude and longitude look swapped.' : ''),
  'projected-coordinates': (p) => `The numbers look like metres in a projected system (for example UTM), not degrees: ${p.sample}. Convert to WGS 84 decimal degrees before filing.`,
  'missing-decimal': (p) => `The coordinate ${p.sample} looks like degrees with the decimal point missing.`,
  'antimeridian': () => 'The plot crosses the 180th meridian or a pole. Plots like this cannot be filed; check the coordinates.',
  'precision': () => 'Coordinates have more than 6 decimals. The EU system cuts them to 6, which can damage a valid shape. Rounding them here is safer.',
  'null-island': () => 'A position is exactly 0, 0, in the Gulf of Guinea. This usually means the GPS had no fix.',
  'single-multipolygon': () => 'This MultiPolygon has only one part; the EU system expects at least two. It can be saved as a simple Polygon.',
  'single-multipoint': () => 'This MultiPoint has only one point. It can be saved as a simple Point.',
  'holes': (p) => part(p, 'en') + `The polygon has ${p.n} hole(s). The EU system rejects holes. Split the plot in two around the excluded area, or remove the hole if it was a mistake.`,
  'open-ring': (p) => part(p, 'en') + 'The boundary is not closed: the last point must repeat the first one.',
  'duplicate-points': (p) => part(p, 'en') + 'Some points repeat, or become identical when rounded to 6 decimals as the EU system does.',
  'too-few-points': (p) => part(p, 'en') + 'A polygon needs at least 3 different corners (4 positions with the closing one).',
  'degenerate': (p) => part(p, 'en') + 'The corners lie on a line, so the polygon has no area.',
  'gps-spike': (p) => part(p, 'en') + `${p.n} corner(s) look like GPS jumps: a sharp spike far from the rest of the boundary.`,
  'self-intersection': (p) => part(p, 'en') + `The boundary crosses itself${p.n > 1 ? ' in ' + p.n + ' places' : ''}. The EU system rejects this.` + (p.reorder ? ' Putting the corners back in order around the plot fixes it.' : ' Walk or draw the corners again in order around the plot.'),
  'dense': (p) => `The boundary has ${p.n} points. Straight edges only need their two ends; simplifying keeps files small (the EU limit is 25 MB per statement).`,
  'orientation': () => 'The corners go clockwise. The GeoJSON standard prefers counter-clockwise; it is fixed automatically on export.',
  'far-parts': (p) => `The parts of this plot are up to ${p.km} km apart. They are often two different plots recorded as one.`,
  'tiny': (p) => `The plot measures ${fmtArea(p.ha, 'en')}, which is very small for a farm. Check the corners.`,
  'huge': (p) => `The plot measures ${fmtArea(p.ha, 'en')}. Check that it is one plot and that the corners are right.`,
  'outside-country': (p) => `The plot is not in ${p.countryName}, the producer country given.` + (p.hint === 'swap' ? ' Latitude and longitude look swapped.' : p.hint === 'flip-lon' ? ' The longitude sign looks wrong (east and west mixed up).' : p.hint === 'flip-lat' ? ' The latitude sign looks wrong (north and south mixed up).' : '') + (p.km ? ` It is about ${p.km} km outside the border.` : ''),
  'no-country': (p) => 'The producer country is missing.' + (p.multi ? ' It is required when a file holds several producers.' : ''),
  'bad-country': (p) => `"${p.value}" is not a two-letter ISO country code (for example CI, GH, BR, ID).`,
  'country-case': () => 'Country codes are written in capitals.',
  'no-name': () => 'The plot has no name. The EU system recommends a ProductionPlace name.',
  'area-type': (p) => `The area is written as text ("${p.value}"). The EU system then reads 0. It must be a number in hectares.`,
  'point-over-4ha': (p) => `This plot is ${fmtArea(p.ha, 'en')} but is given as a single point. Plots over 4 hectares need a polygon of their boundary (cattle excepted).`,
  'area-too-small': () => 'The area must be at least 0.0001 ha (1 m²) for the EU system. Check the unit: it must be hectares.',
  'point-no-area': () => 'A point with no area is counted by the EU system as 4 hectares. Give the real area if you know it.',
  'could-be-point': () => 'Under 4 hectares, a single point is allowed. Keeping the polygon is better evidence.',
  'commodity': (p) => `The EUDR covers cattle, cocoa, coffee, oil palm, rubber, soya and wood. "${p.value}" is not one of them.`,
  'property-case': (p) => `The EU system reads property names exactly: ${p.keys} will be renamed on export.`,
  'low-accuracy': (p) => `Some corners were recorded with a GPS accuracy of ${p.m} m. Re-measure those corners in the open, away from tree cover, if you can.`,
  'simulated-capture': () => 'This location comes from simulated GPS (training mode). It can never be filed with the EU system. Measure the plot on the ground.',
  'boundary-disputed': (p) => `${p.n} neighbour(s) dispute the boundary${p.names ? ': ' + p.names : ''}.`,
  'area-changed': (p) => `The new boundary changes the area by ${p.pct}% compared with the previous one. Check that the right plot was measured.`,
  'shared-point': (p) => `${p.n} plots share exactly the same point. This often means a village or office location was recorded instead of each farm.`,
  'duplicate-plot': (p) => `Plots "${p.a}" and "${p.b}" cover the same land. The same plot may have been mapped twice.`,
  'overlap': (p) => `Plots "${p.a}" and "${p.b}" overlap by about ${fmtArea(p.m2 / 10000, 'en')}. Either a boundary is wrong or the neighbours disagree.`,
  'file-too-big': (p) => `The file is ${p.size}, above the EU limit of 25 MB per statement. Split it into several statements.`,
  'producer-limit': (p) => `This statement holds ${p.n} producers; the EU system allows up to ${p.max}${p.commodity ? ' for ' + p.commodity : ''}. Split it.`,
  'v-not-json': () => 'This is not a passport file (it is not valid JSON).',
  'v-not-passport': () => 'This is not a Plot Passport file.',
  'v-version': (p) => `This passport uses format version ${p.version}; this app reads versions 1 and 2.`,
  'v-chain': (p) => `The history does not hold together at entry ${p.at}: ` + ({ empty: 'it is empty.', sequence: 'an entry is missing or out of order.', 'plot-id': 'an entry belongs to another plot.', link: 'something was removed or inserted.', type: 'an entry has an unknown type.', content: 'an entry was changed after it was recorded.', 'version-mix': 'entries of two format versions are mixed.' }[p.reason] || 'it is damaged.'),
  'v-head': () => 'The history does not end where the passport says it does.',
  'v-version-mismatch': () => 'The passport says one format version and its history another.',
  'v-summary': () => 'The summary at the top of the file does not match the history: it was changed after the passport was issued.',
  'v-signature': () => 'The signature does not match. The file was changed after it was signed, or the signature is fake.',
  'v-key-code': () => 'The key code written in the file does not match its key.',
  'v-disclosure': (p) => `${p.n} name(s) in the file do not match the history and were ignored.`,
  'v-cosign': (p) => `The neighbour co-signature at entry ${p.seq} does not check out.`,
  'v-revoked': (p) => `The signing key was revoked on ${p.date}, before this passport was issued.`
};

const FR = {
  'no-geometry': () => 'Il n’y a pas encore de localisation. Faites le tour de la parcelle, relevez les coins ou importez un fichier.',
  'line-geometry': () => 'C’est une ligne, pas une surface. Le système de l’UE refuse les lignes. Si c’est le tour de la parcelle, refermez-le en polygone.',
  'geometry-type': (p) => `Le type de forme « ${p.type} » n’est pas accepté. Utilisez Point, MultiPoint, Polygon ou MultiPolygon.`,
  'empty': (p) => part(p, 'fr') + 'La forme n’a pas de coordonnées.',
  'bad-position': (p) => part(p, 'fr') + 'Certaines positions ne sont pas des paires de nombres.',
  'out-of-range': (p) => 'Des coordonnées sortent des limites (latitude de -90 à 90, longitude de -180 à 180).' + (p.swappable ? ' La latitude et la longitude semblent inversées.' : ''),
  'projected-coordinates': (p) => `Ces nombres ressemblent à des mètres dans un système projeté (UTM par exemple), pas à des degrés : ${p.sample}. Convertissez en degrés décimaux WGS 84 avant le dépôt.`,
  'missing-decimal': (p) => `La coordonnée ${p.sample} ressemble à des degrés sans la virgule décimale.`,
  'antimeridian': () => 'La parcelle traverse le 180e méridien ou un pôle. Elle ne peut pas être déposée : vérifiez les coordonnées.',
  'precision': () => 'Les coordonnées ont plus de 6 décimales. Le système de l’UE les coupe à 6, ce qui peut abîmer une forme valide. Il vaut mieux les arrondir ici.',
  'null-island': () => 'Une position vaut exactement 0, 0, dans le golfe de Guinée. Cela veut souvent dire que le GPS n’avait pas de signal.',
  'single-multipolygon': () => 'Ce MultiPolygon n’a qu’une partie ; le système de l’UE en attend au moins deux. Il peut être enregistré comme simple Polygon.',
  'single-multipoint': () => 'Ce MultiPoint n’a qu’un point. Il peut être enregistré comme simple Point.',
  'holes': (p) => part(p, 'fr') + `Le polygone a ${p.n} trou(s). Le système de l’UE refuse les trous. Coupez la parcelle en deux autour de la zone exclue, ou supprimez le trou si c’est une erreur.`,
  'open-ring': (p) => part(p, 'fr') + 'La limite n’est pas fermée : le dernier point doit répéter le premier.',
  'duplicate-points': (p) => part(p, 'fr') + 'Des points se répètent, ou deviennent identiques une fois arrondis à 6 décimales comme le fait le système de l’UE.',
  'too-few-points': (p) => part(p, 'fr') + 'Un polygone a besoin d’au moins 3 coins différents (4 positions avec celle qui referme).',
  'degenerate': (p) => part(p, 'fr') + 'Les coins sont alignés : le polygone n’a pas de surface.',
  'gps-spike': (p) => part(p, 'fr') + `${p.n} coin(s) ressemblent à des sauts du GPS : une pointe fine, loin du reste de la limite.`,
  'self-intersection': (p) => part(p, 'fr') + `La limite se croise elle-même${p.n > 1 ? ' en ' + p.n + ' endroits' : ''}. Le système de l’UE le refuse.` + (p.reorder ? ' Remettre les coins dans l’ordre autour de la parcelle corrige le problème.' : ' Refaites le tour ou les coins dans l’ordre autour de la parcelle.'),
  'dense': (p) => `La limite a ${p.n} points. Un bord droit n’a besoin que de ses deux extrémités ; simplifier garde des fichiers légers (la limite de l’UE est de 25 Mo par déclaration).`,
  'orientation': () => 'Les coins tournent dans le sens des aiguilles d’une montre. La norme GeoJSON préfère l’autre sens ; c’est corrigé automatiquement à l’export.',
  'far-parts': (p) => `Les parties de cette parcelle sont jusqu’à ${p.km} km l’une de l’autre. Ce sont souvent deux parcelles enregistrées comme une seule.`,
  'tiny': (p) => `La parcelle mesure ${fmtArea(p.ha, 'fr')}, c’est très petit pour une exploitation. Vérifiez les coins.`,
  'huge': (p) => `La parcelle mesure ${fmtArea(p.ha, 'fr')}. Vérifiez qu’il s’agit d’une seule parcelle et que les coins sont justes.`,
  'outside-country': (p) => `La parcelle n’est pas en ${p.countryName}, le pays du producteur indiqué.` + (p.hint === 'swap' ? ' La latitude et la longitude semblent inversées.' : p.hint === 'flip-lon' ? ' Le signe de la longitude semble faux (est et ouest confondus).' : p.hint === 'flip-lat' ? ' Le signe de la latitude semble faux (nord et sud confondus).' : '') + (p.km ? ` Elle est à environ ${p.km} km de la frontière.` : ''),
  'no-country': (p) => 'Le pays du producteur manque.' + (p.multi ? ' Il est obligatoire quand un fichier contient plusieurs producteurs.' : ''),
  'bad-country': (p) => `« ${p.value} » n’est pas un code pays ISO à deux lettres (par exemple CI, GH, BR, ID).`,
  'country-case': () => 'Les codes pays s’écrivent en majuscules.',
  'no-name': () => 'La parcelle n’a pas de nom. Le système de l’UE recommande un nom de lieu de production (ProductionPlace).',
  'area-type': (p) => `La surface est écrite comme du texte (« ${p.value} »). Le système de l’UE lit alors 0. Ce doit être un nombre en hectares.`,
  'point-over-4ha': (p) => `Cette parcelle fait ${fmtArea(p.ha, 'fr')} mais elle est donnée par un seul point. Au-delà de 4 hectares il faut le polygone de sa limite (sauf pour les bovins).`,
  'area-too-small': () => 'La surface doit être d’au moins 0,0001 ha (1 m²) pour le système de l’UE. Vérifiez l’unité : ce doit être des hectares.',
  'point-no-area': () => 'Un point sans surface compte pour 4 hectares dans le système de l’UE. Indiquez la vraie surface si vous la connaissez.',
  'could-be-point': () => 'Sous 4 hectares, un seul point est permis. Garder le polygone reste une meilleure preuve.',
  'commodity': (p) => `Le RDUE couvre les bovins, le cacao, le café, le palmier à huile, le caoutchouc, le soja et le bois. « ${p.value} » n’en fait pas partie.`,
  'property-case': (p) => `Le système de l’UE lit les noms de propriétés à la lettre : ${p.keys} seront renommés à l’export.`,
  'low-accuracy': (p) => `Certains coins ont été relevés avec une précision GPS de ${p.m} m. Si possible, mesurez-les à nouveau à découvert, loin des arbres.`,
  'simulated-capture': () => 'Cette localisation vient d’un GPS simulé (mode formation). Elle ne pourra jamais être déposée auprès de l’UE. Mesurez la parcelle sur le terrain.',
  'boundary-disputed': (p) => `${p.n} voisin(s) contestent la limite${p.names ? ' : ' + p.names : ''}.`,
  'area-changed': (p) => `La nouvelle limite change la surface de ${p.pct} % par rapport à la précédente. Vérifiez que c’est bien la bonne parcelle.`,
  'shared-point': (p) => `${p.n} parcelles ont exactement le même point. C’est souvent le village ou le bureau qui a été enregistré au lieu de chaque exploitation.`,
  'duplicate-plot': (p) => `Les parcelles « ${p.a} » et « ${p.b} » couvrent la même terre. La même parcelle a peut-être été relevée deux fois.`,
  'overlap': (p) => `Les parcelles « ${p.a} » et « ${p.b} » se chevauchent sur environ ${fmtArea(p.m2 / 10000, 'fr')}. Soit une limite est fausse, soit les voisins ne sont pas d’accord.`,
  'file-too-big': (p) => `Le fichier fait ${p.size}, au-dessus de la limite de l’UE de 25 Mo par déclaration. Répartissez-le sur plusieurs déclarations.`,
  'producer-limit': (p) => `Cette déclaration contient ${p.n} producteurs ; le système de l’UE en accepte au plus ${p.max}${p.commodity ? ' pour ' + p.commodity : ''}. Répartissez-la.`,
  'v-not-json': () => 'Ce n’est pas un fichier de passeport (ce n’est pas du JSON valide).',
  'v-not-passport': () => 'Ce n’est pas un fichier Plot Passport.',
  'v-version': (p) => `Ce passeport utilise la version ${p.version} du format ; cette appli lit les versions 1 et 2.`,
  'v-chain': (p) => `L’historique ne tient pas à l’entrée ${p.at} : ` + ({ empty: 'il est vide.', sequence: 'une entrée manque ou n’est pas dans l’ordre.', 'plot-id': 'une entrée appartient à une autre parcelle.', link: 'quelque chose a été retiré ou inséré.', type: 'une entrée a un type inconnu.', content: 'une entrée a été modifiée après coup.', 'version-mix': 'des entrées de deux versions du format sont mélangées.' }[p.reason] || 'il est abîmé.'),
  'v-head': () => 'L’historique ne se termine pas là où le passeport l’indique.',
  'v-version-mismatch': () => 'Le passeport annonce une version du format et son historique une autre.',
  'v-summary': () => 'Le résumé en tête du fichier ne correspond pas à l’historique : il a été modifié après l’émission du passeport.',
  'v-signature': () => 'La signature ne correspond pas. Le fichier a été modifié après la signature, ou la signature est fausse.',
  'v-key-code': () => 'Le code de clé écrit dans le fichier ne correspond pas à sa clé.',
  'v-disclosure': (p) => `${p.n} nom(s) du fichier ne correspondent pas à l’historique et ont été ignorés.`,
  'v-cosign': (p) => `La co-signature du voisin à l’entrée ${p.seq} ne se vérifie pas.`,
  'v-revoked': (p) => `La clé de signature a été révoquée le ${p.date}, avant l’émission de ce passeport.`
};

const TABLE = { en: EN, fr: FR };

/** Text of an issue in the given language. Falls back to English, then to the code. */
export function describe(issue, lang = 'en') {
  if (!issue) return '';
  const table = TABLE[lang] || EN;
  const fn = table[issue.code] || EN[issue.code];
  if (!fn) return issue.message || issue.code;
  try { return fn(issue.params || {}); } catch { return issue.message || issue.code; }
}

/** Every code that has a message, for documentation and tests. */
export const MESSAGE_CODES = Object.keys(EN).filter(c => !c.startsWith('v-'));

/** Names of the repairs, shown on buttons. */
const FIX_LABELS = {
  en: {
    close: 'Close the boundary', round: 'Round to 6 decimals', dedupe: 'Remove repeated points', rewind: 'Put corners counter-clockwise',
    'single-polygon': 'Save as a Polygon', 'single-point': 'Save as a Point', 'area-number': 'Store the area as a number', 'country-case': 'Capitalise the country code',
    swap: 'Swap latitude and longitude', 'flip-lon': 'Change the longitude sign', 'flip-lat': 'Change the latitude sign', 'line-to-polygon': 'Close the line into a polygon',
    'drop-holes': 'Remove the holes', 'split-holes': 'Split around the holes', despike: 'Remove the GPS spikes', 'from-utm': 'Convert from UTM', simplify: 'Simplify the boundary', 'reorder-corners': 'Put the corners in order'
  },
  fr: {
    close: 'Fermer la limite', round: 'Arrondir à 6 décimales', dedupe: 'Retirer les points répétés', rewind: 'Mettre les coins dans le sens direct',
    'single-polygon': 'Enregistrer comme Polygon', 'single-point': 'Enregistrer comme Point', 'area-number': 'Écrire la surface comme un nombre', 'country-case': 'Mettre le code pays en majuscules',
    swap: 'Inverser latitude et longitude', 'flip-lon': 'Changer le signe de la longitude', 'flip-lat': 'Changer le signe de la latitude', 'line-to-polygon': 'Refermer la ligne en polygone',
    'drop-holes': 'Supprimer les trous', 'split-holes': 'Couper autour des trous', despike: 'Retirer les sauts du GPS', 'from-utm': 'Convertir depuis UTM', simplify: 'Simplifier la limite', 'reorder-corners': 'Remettre les coins dans l’ordre'
  }
};

export function fixLabel(fix, lang = 'en') {
  return (FIX_LABELS[lang] && FIX_LABELS[lang][fix]) || FIX_LABELS.en[fix] || fix;
}

/** Sentences produced by repairs, also in both languages. */
const CHANGE_TEXT = {
  en: {
    'from-utm': (p) => `Converted UTM zone ${p.zone} coordinates to WGS 84 degrees.`, swap: () => 'Swapped latitude and longitude.', 'flip-lon': () => 'Changed the sign of the longitude.', 'flip-lat': () => 'Changed the sign of the latitude.',
    'line-to-polygon': () => 'Closed the walked line into a polygon.', 'drop-holes': (p) => `Removed ${p.n} hole(s): the plot now includes that land.`,
    'split-holes': (p) => `Split the plot into ${p.n} parts around its hole(s); the excluded land stays excluded.`,
    'single-polygon': () => 'Saved the single-part MultiPolygon as a Polygon.', 'single-point': () => 'Saved the single MultiPoint as a Point.',
    round: () => 'Rounded coordinates to 6 decimals (about 11 cm).', close: (p) => `Closed ${p.n} boundary ring(s).`, dedupe: (p) => `Removed ${p.n} repeated point(s).`,
    despike: (p) => `Removed ${p.n} GPS spike(s).`, simplify: (p) => `Simplified the boundary from ${p.before} to ${p.after} points (within ${p.tol} m).`,
    rewind: () => 'Put the corners in counter-clockwise order.', 'reorder-corners': () => 'Put the corners back in order around the plot.',
    'area-number': (p) => `Stored the area as a number (${p.n} ha).`, 'country-case': () => 'Wrote the country code in capitals.'
  },
  fr: {
    'from-utm': (p) => `Coordonnées UTM de la zone ${p.zone} converties en degrés WGS 84.`, swap: () => 'Latitude et longitude inversées.', 'flip-lon': () => 'Signe de la longitude changé.', 'flip-lat': () => 'Signe de la latitude changé.',
    'line-to-polygon': () => 'Le tour relevé a été refermé en polygone.', 'drop-holes': (p) => `${p.n} trou(s) supprimé(s) : la parcelle inclut maintenant cette terre.`,
    'split-holes': (p) => `Parcelle coupée en ${p.n} parties autour de ses trous ; la zone exclue reste exclue.`,
    'single-polygon': () => 'Le MultiPolygon à une seule partie est enregistré comme Polygon.', 'single-point': () => 'Le MultiPoint unique est enregistré comme Point.',
    round: () => 'Coordonnées arrondies à 6 décimales (environ 11 cm).', close: (p) => `${p.n} limite(s) refermée(s).`, dedupe: (p) => `${p.n} point(s) répété(s) retiré(s).`,
    despike: (p) => `${p.n} saut(s) du GPS retiré(s).`, simplify: (p) => `Limite simplifiée de ${p.before} à ${p.after} points (à ${p.tol} m près).`,
    rewind: () => 'Coins remis dans le sens direct.', 'reorder-corners': () => 'Coins remis dans l’ordre autour de la parcelle.',
    'area-number': (p) => `Surface enregistrée comme nombre (${p.n} ha).`, 'country-case': () => 'Code pays écrit en majuscules.'
  }
};

export function describeChange(change, lang = 'en') {
  if (typeof change === 'string') return change;
  const t = (CHANGE_TEXT[lang] || CHANGE_TEXT.en)[change.fix] || CHANGE_TEXT.en[change.fix];
  return t ? t(change.params || {}) : change.fix;
}
