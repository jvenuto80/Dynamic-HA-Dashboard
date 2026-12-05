// Coarse country centroids for the threat map tile. Country level only — a
// point placed from this table says "somewhere in this country", nothing more.
// Each entry: ISO 3166-1 alpha-2 code, approximate centroid lat/lon, then the
// lowercase English names / aliases that resolve to that code.

type Entry = [code: string, lat: number, lon: number, ...names: string[]];

const ENTRIES: Entry[] = [
  // Americas
  ['US', 39.8, -98.6, 'united states', 'united states of america', 'usa', 'u.s.', 'u.s.a.', 'america'],
  ['CA', 56.1, -106.3, 'canada'],
  ['MX', 23.6, -102.5, 'mexico'],
  ['GT', 15.7, -90.2, 'guatemala'],
  ['HN', 14.8, -86.6, 'honduras'],
  ['SV', 13.8, -88.9, 'el salvador'],
  ['NI', 12.9, -85.2, 'nicaragua'],
  ['CR', 9.9, -84.2, 'costa rica'],
  ['PA', 8.5, -80.1, 'panama'],
  ['CU', 21.5, -79.5, 'cuba'],
  ['DO', 18.9, -70.2, 'dominican republic'],
  ['HT', 19.0, -72.3, 'haiti'],
  ['JM', 18.1, -77.3, 'jamaica'],
  ['PR', 18.2, -66.5, 'puerto rico'],
  ['TT', 10.7, -61.2, 'trinidad and tobago'],
  ['CO', 4.6, -74.1, 'colombia'],
  ['VE', 7.0, -66.0, 'venezuela', 'venezuela, bolivarian republic of'],
  ['EC', -1.5, -78.2, 'ecuador'],
  ['PE', -9.2, -75.0, 'peru'],
  ['BO', -16.7, -64.7, 'bolivia', 'bolivia, plurinational state of'],
  ['BR', -10.3, -52.9, 'brazil', 'brasil'],
  ['PY', -23.4, -58.4, 'paraguay'],
  ['UY', -32.8, -56.0, 'uruguay'],
  ['AR', -34.0, -64.0, 'argentina'],
  ['CL', -35.7, -71.5, 'chile'],
  // Europe
  ['GB', 54.0, -2.0, 'united kingdom', 'uk', 'great britain', 'britain', 'england'],
  ['IE', 53.2, -8.0, 'ireland'],
  ['IS', 65.0, -18.5, 'iceland'],
  ['PT', 39.6, -8.0, 'portugal'],
  ['ES', 40.2, -3.6, 'spain'],
  ['FR', 46.6, 2.4, 'france'],
  ['BE', 50.6, 4.6, 'belgium'],
  ['NL', 52.2, 5.3, 'netherlands', 'the netherlands', 'holland'],
  ['LU', 49.8, 6.1, 'luxembourg'],
  ['DE', 51.2, 10.4, 'germany', 'deutschland'],
  ['CH', 46.8, 8.2, 'switzerland'],
  ['AT', 47.6, 14.1, 'austria'],
  ['IT', 42.8, 12.5, 'italy'],
  ['MT', 35.9, 14.4, 'malta'],
  ['DK', 56.0, 10.0, 'denmark'],
  ['NO', 64.5, 12.0, 'norway'],
  ['SE', 62.0, 15.0, 'sweden'],
  ['FI', 64.0, 26.0, 'finland'],
  ['EE', 58.6, 25.0, 'estonia'],
  ['LV', 56.9, 24.6, 'latvia'],
  ['LT', 55.2, 23.9, 'lithuania'],
  ['PL', 52.0, 19.4, 'poland'],
  ['CZ', 49.8, 15.5, 'czechia', 'czech republic'],
  ['SK', 48.7, 19.7, 'slovakia'],
  ['HU', 47.2, 19.5, 'hungary'],
  ['SI', 46.1, 14.8, 'slovenia'],
  ['HR', 45.1, 15.2, 'croatia'],
  ['BA', 44.0, 17.8, 'bosnia and herzegovina'],
  ['RS', 44.0, 21.0, 'serbia'],
  ['ME', 42.7, 19.4, 'montenegro'],
  ['AL', 41.1, 20.0, 'albania'],
  ['MK', 41.6, 21.7, 'north macedonia', 'macedonia'],
  ['GR', 39.1, 22.0, 'greece'],
  ['BG', 42.7, 25.5, 'bulgaria'],
  ['RO', 45.9, 25.0, 'romania'],
  ['MD', 47.4, 28.4, 'moldova', 'moldova, republic of'],
  ['UA', 48.4, 31.2, 'ukraine'],
  ['BY', 53.7, 28.0, 'belarus'],
  ['RU', 61.5, 105.3, 'russia', 'russian federation'],
  ['CY', 35.1, 33.4, 'cyprus'],
  ['TR', 39.0, 35.2, 'turkey', 'türkiye', 'turkiye'],
  // Middle East & Central / South Asia
  ['GE', 42.3, 43.4, 'georgia'],
  ['AM', 40.1, 45.0, 'armenia'],
  ['AZ', 40.1, 47.6, 'azerbaijan'],
  ['SY', 35.0, 38.5, 'syria', 'syrian arab republic'],
  ['LB', 33.9, 35.9, 'lebanon'],
  ['IL', 31.0, 34.9, 'israel'],
  ['PS', 31.9, 35.2, 'palestine', 'palestine, state of'],
  ['JO', 31.2, 36.5, 'jordan'],
  ['IQ', 33.2, 43.7, 'iraq'],
  ['IR', 32.4, 53.7, 'iran', 'iran, islamic republic of'],
  ['SA', 23.9, 45.1, 'saudi arabia'],
  ['KW', 29.3, 47.5, 'kuwait'],
  ['BH', 26.0, 50.6, 'bahrain'],
  ['QA', 25.3, 51.2, 'qatar'],
  ['AE', 23.4, 53.8, 'united arab emirates', 'uae'],
  ['OM', 21.5, 55.9, 'oman'],
  ['YE', 15.6, 48.5, 'yemen'],
  ['KZ', 48.0, 67.0, 'kazakhstan'],
  ['UZ', 41.4, 64.6, 'uzbekistan'],
  ['TM', 39.0, 59.6, 'turkmenistan'],
  ['KG', 41.2, 74.8, 'kyrgyzstan'],
  ['TJ', 38.9, 71.3, 'tajikistan'],
  ['AF', 33.9, 67.7, 'afghanistan'],
  ['PK', 30.4, 69.3, 'pakistan'],
  ['IN', 22.0, 79.0, 'india'],
  ['NP', 28.4, 84.1, 'nepal'],
  ['BD', 23.7, 90.4, 'bangladesh'],
  ['LK', 7.9, 80.8, 'sri lanka'],
  // East & South-East Asia, Oceania
  ['CN', 35.0, 103.0, 'china', "people's republic of china"],
  ['MN', 46.9, 103.8, 'mongolia'],
  ['KP', 40.3, 127.5, 'north korea', "korea, democratic people's republic of"],
  ['KR', 36.5, 127.9, 'south korea', 'korea', 'korea, republic of', 'republic of korea'],
  ['JP', 36.2, 138.3, 'japan'],
  ['TW', 23.7, 121.0, 'taiwan'],
  ['HK', 22.3, 114.2, 'hong kong'],
  ['MO', 22.2, 113.5, 'macao', 'macau'],
  ['MM', 21.9, 95.9, 'myanmar', 'burma'],
  ['TH', 15.9, 101.0, 'thailand'],
  ['LA', 19.9, 102.5, 'laos', "lao people's democratic republic"],
  ['KH', 12.6, 105.0, 'cambodia'],
  ['VN', 14.1, 108.3, 'vietnam', 'viet nam'],
  ['MY', 4.2, 102.0, 'malaysia'],
  ['SG', 1.35, 103.8, 'singapore'],
  ['ID', -2.5, 118.0, 'indonesia'],
  ['PH', 12.9, 121.8, 'philippines'],
  ['AU', -25.3, 133.8, 'australia'],
  ['NZ', -41.0, 174.0, 'new zealand'],
  // Africa
  ['EG', 26.8, 30.8, 'egypt'],
  ['LY', 26.3, 17.2, 'libya'],
  ['TN', 34.0, 9.5, 'tunisia'],
  ['DZ', 28.0, 1.7, 'algeria'],
  ['MA', 31.8, -7.1, 'morocco'],
  ['SD', 12.9, 30.2, 'sudan'],
  ['ET', 9.1, 40.5, 'ethiopia'],
  ['SO', 5.2, 46.2, 'somalia'],
  ['KE', 0.0, 37.9, 'kenya'],
  ['UG', 1.4, 32.3, 'uganda'],
  ['RW', -1.9, 29.9, 'rwanda'],
  ['TZ', -6.4, 34.9, 'tanzania', 'tanzania, united republic of'],
  ['NG', 9.1, 8.7, 'nigeria'],
  ['GH', 7.9, -1.0, 'ghana'],
  ['CI', 7.5, -5.5, "côte d'ivoire", "cote d'ivoire", 'ivory coast'],
  ['SN', 14.5, -14.5, 'senegal'],
  ['ML', 17.6, -4.0, 'mali'],
  ['NE', 17.6, 8.1, 'niger'],
  ['TD', 15.5, 18.7, 'chad'],
  ['CM', 7.4, 12.4, 'cameroon'],
  ['CD', -4.0, 21.8, 'democratic republic of the congo', 'congo, the democratic republic of the', 'dr congo'],
  ['AO', -11.2, 17.9, 'angola'],
  ['ZM', -13.1, 27.8, 'zambia'],
  ['ZW', -19.0, 29.2, 'zimbabwe'],
  ['MZ', -18.7, 35.5, 'mozambique'],
  ['MG', -18.8, 46.9, 'madagascar'],
  ['NA', -22.9, 18.5, 'namibia'],
  ['BW', -22.3, 24.7, 'botswana'],
  ['ZA', -30.6, 22.9, 'south africa'],
];

export interface CountryCentroid {
  code: string;
  lat: number;
  lon: number;
}

const BY_CODE = new Map<string, CountryCentroid>();
const BY_NAME = new Map<string, string>();
for (const [code, lat, lon, ...names] of ENTRIES) {
  BY_CODE.set(code, { code, lat, lon });
  for (const n of names) BY_NAME.set(n, code);
}

/** Look up a centroid by ISO-2 code or by a common English country name.
 *  Case-insensitive; returns undefined when unknown. */
export function countryCentroid(value: string): CountryCentroid | undefined {
  const v = value.trim();
  if (!v) return undefined;
  if (/^[A-Za-z]{2}$/.test(v)) {
    const hit = BY_CODE.get(v.toUpperCase());
    if (hit) return hit;
  }
  const code = BY_NAME.get(v.toLowerCase());
  return code ? BY_CODE.get(code) : undefined;
}
