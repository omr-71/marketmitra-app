/**
 * Resolve mandi coordinates so transport distance is a real geographic distance
 * rendered in 0ms via synchronous known-mandi lookup + Haversine road factor,
 * with optional background Open-Meteo geocoding (strict 2.5s timeout) and
 * localStorage caching for obscure mandis.
 */
import type { Coords } from "./transport";
import { combineAbortSignals } from "./swr-cache";

const CACHE_KEY = "mm-market-geo";
const MISS = "none";
const GEO_TIMEOUT_MS = 2500;

type CacheShape = Record<string, { lat: number; lon: number } | typeof MISS>;

/**
 * Verified geographic coordinates of major APMC market yards and district centers
 * for instant 0ms Haversine distance calculations without blocking UI renders.
 */
const KNOWN_MANDI_COORDS: Record<string, Coords> = {
  // Nashik district & major mandis
  lasalgaon: { latitude: 20.1436, longitude: 74.2392 },
  pimpalgaon: { latitude: 20.1683, longitude: 73.9877 },
  "pimpalgaon baswant": { latitude: 20.1683, longitude: 73.9877 },
  nashik: { latitude: 19.9975, longitude: 73.7898 },
  nasik: { latitude: 19.9975, longitude: 73.7898 },
  yeola: { latitude: 20.0427, longitude: 74.4892 },
  kalwan: { latitude: 20.4995, longitude: 74.0273 },
  malegaon: { latitude: 20.5579, longitude: 74.5287 },
  chandwad: { latitude: 20.3266, longitude: 74.2449 },
  sinnar: { latitude: 19.845, longitude: 73.9985 },
  satana: { latitude: 20.5944, longitude: 74.2054 },
  niphad: { latitude: 20.0771, longitude: 74.1072 },
  devala: { latitude: 20.4648, longitude: 74.241 },
  deola: { latitude: 20.4648, longitude: 74.241 },
  dindori: { latitude: 20.2036, longitude: 73.8359 },
  manmad: { latitude: 20.2551, longitude: 74.4375 },
  nandgaon: { latitude: 20.3095, longitude: 74.6579 },
  umrane: { latitude: 20.386, longitude: 74.265 },
  vinnchur: { latitude: 20.1045, longitude: 74.2442 },
  vinchur: { latitude: 20.1045, longitude: 74.2442 },
  // Pune district
  pune: { latitude: 18.5204, longitude: 73.8567 },
  moshi: { latitude: 18.674, longitude: 73.8482 },
  junnar: { latitude: 19.2086, longitude: 73.8744 },
  manchar: { latitude: 19.0044, longitude: 73.9442 },
  khed: { latitude: 18.855, longitude: 73.8842 },
  rajgurunagar: { latitude: 18.855, longitude: 73.8842 },
  shirur: { latitude: 18.8266, longitude: 74.3752 },
  baramati: { latitude: 18.1517, longitude: 74.5768 },
  indapur: { latitude: 18.1135, longitude: 75.0258 },
  daund: { latitude: 18.4648, longitude: 74.5789 },
  // Ahmednagar / Ahilyanagar
  ahmednagar: { latitude: 19.0948, longitude: 74.748 },
  ahilyanagar: { latitude: 19.0948, longitude: 74.748 },
  rahata: { latitude: 19.7145, longitude: 74.4777 },
  sangamner: { latitude: 19.5771, longitude: 74.2079 },
  kopargaon: { latitude: 19.8834, longitude: 74.4789 },
  shrirampur: { latitude: 19.6194, longitude: 74.6565 },
  newasa: { latitude: 19.5536, longitude: 74.928 },
  rahuri: { latitude: 19.3924, longitude: 74.6488 },
  ghodegaon: { latitude: 19.048, longitude: 73.835 },
  // Solapur
  solapur: { latitude: 17.6599, longitude: 75.9064 },
  barshi: { latitude: 18.2345, longitude: 75.6915 },
  karmala: { latitude: 18.4046, longitude: 75.1955 },
  pandharpur: { latitude: 17.6746, longitude: 75.3237 },
  mangalwedha: { latitude: 17.5082, longitude: 75.4487 },
  akluj: { latitude: 17.8891, longitude: 75.0238 },
  // Jalgaon, Dhule, Nandurbar
  jalgaon: { latitude: 21.0077, longitude: 75.5626 },
  bhusawal: { latitude: 21.0436, longitude: 75.7851 },
  chalisgaon: { latitude: 20.4614, longitude: 75.0029 },
  chopda: { latitude: 21.2465, longitude: 75.2966 },
  raver: { latitude: 21.2484, longitude: 76.0342 },
  dhule: { latitude: 20.9042, longitude: 74.7749 },
  nandurbar: { latitude: 21.3707, longitude: 74.2409 },
  // Western & Southern Maharashtra
  kolhapur: { latitude: 16.705, longitude: 74.2433 },
  gadhinglaj: { latitude: 16.2244, longitude: 74.3496 },
  jaysingpur: { latitude: 16.774, longitude: 74.5579 },
  sangli: { latitude: 16.8524, longitude: 74.5815 },
  satara: { latitude: 17.6805, longitude: 74.0183 },
  karad: { latitude: 17.2891, longitude: 74.1817 },
  phaltan: { latitude: 17.9912, longitude: 74.4317 },
  // Marathwada & Vidarbha
  aurangabad: { latitude: 19.8762, longitude: 75.3433 },
  "chhatrapati sambhajinagar": { latitude: 19.8762, longitude: 75.3433 },
  jalna: { latitude: 19.8347, longitude: 75.8816 },
  latur: { latitude: 18.4088, longitude: 76.5604 },
  nanded: { latitude: 19.1383, longitude: 77.321 },
  parbhani: { latitude: 19.2608, longitude: 76.7748 },
  beed: { latitude: 18.9891, longitude: 75.7601 },
  osmanabad: { latitude: 18.186, longitude: 76.0419 },
  dharashiv: { latitude: 18.186, longitude: 76.0419 },
  amravati: { latitude: 20.932, longitude: 77.7523 },
  achalpur: { latitude: 21.2571, longitude: 77.5101 },
  morshi: { latitude: 21.3264, longitude: 78.0128 },
  warud: { latitude: 21.4664, longitude: 78.2683 },
  nagpur: { latitude: 21.1458, longitude: 79.0882 },
  kalameshwar: { latitude: 21.2339, longitude: 78.9178 },
  katol: { latitude: 21.2738, longitude: 78.5877 },
  saoner: { latitude: 21.3871, longitude: 78.9206 },
  akola: { latitude: 20.7002, longitude: 77.0082 },
  buldhana: { latitude: 20.5292, longitude: 76.1842 },
  yavatmal: { latitude: 20.3888, longitude: 78.1204 },
  wardha: { latitude: 20.7453, longitude: 78.6022 },
  // Remaining Maharashtra districts & major taluka mandis for instant 0ms resolution
  washim: { latitude: 20.1119, longitude: 77.1334 },
  hingoli: { latitude: 19.7173, longitude: 77.1494 },
  bhandara: { latitude: 21.1702, longitude: 79.6489 },
  gondia: { latitude: 21.4624, longitude: 80.192 },
  gondiya: { latitude: 21.4624, longitude: 80.192 },
  chandrapur: { latitude: 19.9615, longitude: 79.2961 },
  gadchiroli: { latitude: 20.1809, longitude: 80.0046 },
  thane: { latitude: 19.2183, longitude: 72.9781 },
  palghar: { latitude: 19.6967, longitude: 72.7699 },
  raigad: { latitude: 18.5158, longitude: 73.1822 },
  ratnagiri: { latitude: 16.9902, longitude: 73.312 },
  sindhudurg: { latitude: 16.3492, longitude: 73.5594 },
  mumbai: { latitude: 19.076, longitude: 72.8777 },
  vashi: { latitude: 19.0771, longitude: 72.9986 },
  pathardi: { latitude: 19.1726, longitude: 75.1763 },
  shevgaon: { latitude: 19.3496, longitude: 75.2179 },
  parner: { latitude: 19.0022, longitude: 74.4424 },
  jamkhed: { latitude: 18.7377, longitude: 75.3133 },
  karjat: { latitude: 18.5536, longitude: 75.0043 },
  shrigonda: { latitude: 18.6156, longitude: 74.6967 },
  akole: { latitude: 19.5382, longitude: 74.0067 },
  vambori: { latitude: 19.2869, longitude: 74.7364 },
  nevasa: { latitude: 19.5536, longitude: 74.928 },
  saykheda: { latitude: 20.0155, longitude: 74.0085 },
  andarsul: { latitude: 20.0365, longitude: 74.3849 },
  ozar: { latitude: 20.0956, longitude: 73.9242 },
  nampur: { latitude: 20.7336, longitude: 74.2654 },
  abhona: { latitude: 20.478, longitude: 73.9136 },
  ghoti: { latitude: 19.7235, longitude: 73.6213 },
  igatpuri: { latitude: 19.6961, longitude: 73.5621 },
  chakan: { latitude: 18.7606, longitude: 73.8636 },
  narayangaon: { latitude: 19.1204, longitude: 73.9721 },
  hinganghat: { latitude: 20.5504, longitude: 78.8414 },
  samudrapur: { latitude: 20.6305, longitude: 78.9838 },
  sindi: { latitude: 20.7995, longitude: 78.8944 },
  selu: { latitude: 20.8404, longitude: 78.7058 },
  warora: { latitude: 20.2289, longitude: 79.0012 },
  varora: { latitude: 20.2289, longitude: 79.0012 },
  arvi: { latitude: 20.9922, longitude: 78.2279 },
  pulgaon: { latitude: 20.7289, longitude: 78.3277 },
  khamgaon: { latitude: 20.7069, longitude: 76.5644 },
  malkapur: { latitude: 20.887, longitude: 76.201 },
  shegaon: { latitude: 20.7931, longitude: 76.6974 },
  chikhli: { latitude: 20.3497, longitude: 76.2569 },
  mehekar: { latitude: 20.1563, longitude: 76.5673 },
  vaijapur: { latitude: 19.9232, longitude: 74.7311 },
  sillod: { latitude: 20.3036, longitude: 75.6524 },
  paithan: { latitude: 19.4793, longitude: 75.3853 },
  gangapur: { latitude: 19.7019, longitude: 75.0124 },
  lasur: { latitude: 19.8396, longitude: 74.9896 },
  tasgaon: { latitude: 17.0332, longitude: 74.6024 },
  miraj: { latitude: 16.8222, longitude: 74.6509 },
  islampur: { latitude: 17.0497, longitude: 74.2626 },
  vita: { latitude: 17.2712, longitude: 74.5378 },
  lonand: { latitude: 18.048, longitude: 74.1846 },
  wai: { latitude: 17.9519, longitude: 73.891 },
  pachora: { latitude: 20.6657, longitude: 75.351 },
  amalner: { latitude: 21.0418, longitude: 75.0598 },
  dondaicha: { latitude: 21.3267, longitude: 74.5653 },
  shirpur: { latitude: 21.3495, longitude: 74.8805 },
  sakri: { latitude: 20.9922, longitude: 74.3168 },
  shahada: { latitude: 21.5453, longitude: 74.47 },
  udgir: { latitude: 18.3943, longitude: 77.1126 },
  majalgaon: { latitude: 19.1564, longitude: 76.2108 },
  georai: { latitude: 19.2612, longitude: 75.7568 },
  parli: { latitude: 18.8482, longitude: 76.5297 },
  ambajogai: { latitude: 18.7336, longitude: 76.386 },
  akot: { latitude: 21.0965, longitude: 77.0586 },
  murtizapur: { latitude: 20.7318, longitude: 77.363 },
  telhara: { latitude: 21.0285, longitude: 76.8421 },
  balapur: { latitude: 20.6736, longitude: 76.7819 },
  daryapur: { latitude: 20.9248, longitude: 77.3247 },
  // Major Indian agri districts & hubs across ALL states
  indore: { latitude: 22.7196, longitude: 75.8577 },
  ujjain: { latitude: 23.1765, longitude: 75.7885 },
  bhopal: { latitude: 23.2599, longitude: 77.4126 },
  neemuch: { latitude: 24.4738, longitude: 74.8726 },
  mandsaur: { latitude: 24.0734, longitude: 75.0679 },
  ratlam: { latitude: 23.3315, longitude: 75.0367 },
  dewas: { latitude: 22.9676, longitude: 76.0534 },
  shajapur: { latitude: 23.4273, longitude: 76.273 },
  sehore: { latitude: 23.2032, longitude: 77.0844 },
  vidisha: { latitude: 23.5251, longitude: 77.8081 },
  sagar: { latitude: 23.8388, longitude: 78.7378 },
  jabalpur: { latitude: 23.1815, longitude: 79.9864 },
  gwalior: { latitude: 26.2183, longitude: 78.1828 },
  khargone: { latitude: 21.8257, longitude: 75.6102 },
  khandwa: { latitude: 21.8314, longitude: 76.3498 },
  dhar: { latitude: 22.5973, longitude: 75.3025 },
  betul: { latitude: 21.9006, longitude: 77.8961 },
  chhindwara: { latitude: 22.0574, longitude: 78.9382 },
  burhanpur: { latitude: 21.3104, longitude: 76.2291 },
  surat: { latitude: 21.1702, longitude: 72.8311 },
  rajkot: { latitude: 22.3039, longitude: 70.8022 },
  ahmedabad: { latitude: 23.0225, longitude: 72.5714 },
  vadodara: { latitude: 22.3072, longitude: 73.1812 },
  bhavnagar: { latitude: 21.7645, longitude: 72.1519 },
  mahuva: { latitude: 21.0922, longitude: 71.7705 },
  gondal: { latitude: 21.9619, longitude: 70.7923 },
  amreli: { latitude: 21.6015, longitude: 71.2204 },
  junagadh: { latitude: 21.5222, longitude: 70.4579 },
  jamnagar: { latitude: 22.4707, longitude: 70.0577 },
  mehsana: { latitude: 23.588, longitude: 72.3693 },
  unjha: { latitude: 23.8037, longitude: 72.3905 },
  banaskantha: { latitude: 24.1724, longitude: 72.4346 },
  sabarkantha: { latitude: 23.5969, longitude: 72.963 },
  anand: { latitude: 22.5645, longitude: 72.9289 },
  bharuch: { latitude: 21.7051, longitude: 72.9959 },
  navsari: { latitude: 20.9467, longitude: 72.952 },
  valsad: { latitude: 20.5992, longitude: 72.9342 },
  kutch: { latitude: 23.7337, longitude: 69.8597 },
  surendranagar: { latitude: 22.7284, longitude: 71.6371 },
  bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  bangalore: { latitude: 12.9716, longitude: 77.5946 },
  belagavi: { latitude: 15.8497, longitude: 74.4977 },
  belgaum: { latitude: 15.8497, longitude: 74.4977 },
  vijayapura: { latitude: 16.8302, longitude: 75.71 },
  bijapur: { latitude: 16.8302, longitude: 75.71 },
  dharwad: { latitude: 15.4589, longitude: 75.0078 },
  hubli: { latitude: 15.3647, longitude: 75.124 },
  hubballi: { latitude: 15.3647, longitude: 75.124 },
  kalaburagi: { latitude: 17.3297, longitude: 76.8343 },
  gulbarga: { latitude: 17.3297, longitude: 76.8343 },
  bidar: { latitude: 17.9104, longitude: 77.5199 },
  raichur: { latitude: 16.2076, longitude: 77.3463 },
  ballari: { latitude: 15.1394, longitude: 76.9214 },
  bagalkote: { latitude: 16.1691, longitude: 75.6615 },
  bagalkot: { latitude: 16.1691, longitude: 75.6615 },
  gadag: { latitude: 15.4315, longitude: 75.6355 },
  haveri: { latitude: 14.7951, longitude: 75.3991 },
  davanagere: { latitude: 14.4644, longitude: 75.9218 },
  chitradurga: { latitude: 14.2251, longitude: 76.398 },
  kolar: { latitude: 13.1362, longitude: 78.1291 },
  mysuru: { latitude: 12.2958, longitude: 76.6394 },
  mysore: { latitude: 12.2958, longitude: 76.6394 },
  hassan: { latitude: 13.0033, longitude: 76.1004 },
  shimoga: { latitude: 13.9299, longitude: 75.5681 },
  shivamogga: { latitude: 13.9299, longitude: 75.5681 },
  tumakuru: { latitude: 13.3379, longitude: 77.1173 },
  hyderabad: { latitude: 17.385, longitude: 78.4867 },
  warangal: { latitude: 17.9689, longitude: 79.5941 },
  nizamabad: { latitude: 18.6725, longitude: 78.0941 },
  karimnagar: { latitude: 18.4386, longitude: 79.1288 },
  khammam: { latitude: 17.2473, longitude: 80.1514 },
  adilabad: { latitude: 19.6641, longitude: 78.532 },
  nalgonda: { latitude: 17.0575, longitude: 79.2684 },
  mahabubnagar: { latitude: 16.7488, longitude: 78.0035 },
  sangareddy: { latitude: 17.614, longitude: 78.0816 },
  guntur: { latitude: 16.3067, longitude: 80.4365 },
  kurnool: { latitude: 15.8281, longitude: 78.0373 },
  anantapur: { latitude: 14.6819, longitude: 77.6006 },
  chittoor: { latitude: 13.2172, longitude: 79.1003 },
  madanapalle: { latitude: 13.5503, longitude: 78.5029 },
  krishna: { latitude: 16.61, longitude: 80.7214 },
  vijayawada: { latitude: 16.5062, longitude: 80.648 },
  visakhapatnam: { latitude: 17.6868, longitude: 83.2185 },
  jaipur: { latitude: 26.9124, longitude: 75.7873 },
  kota: { latitude: 25.2138, longitude: 75.8648 },
  alwar: { latitude: 27.553, longitude: 76.6346 },
  jodhpur: { latitude: 26.2389, longitude: 73.0243 },
  bikaner: { latitude: 28.0229, longitude: 73.3119 },
  ajmer: { latitude: 26.4499, longitude: 74.6399 },
  sikar: { latitude: 27.6094, longitude: 75.1398 },
  nagaur: { latitude: 27.202, longitude: 73.7339 },
  udaipur: { latitude: 24.5854, longitude: 73.7125 },
  chittorgarh: { latitude: 24.8887, longitude: 74.6269 },
  bhilwara: { latitude: 25.3407, longitude: 74.6313 },
  "sri ganganagar": { latitude: 29.9038, longitude: 73.8772 },
  hanumangarh: { latitude: 29.5815, longitude: 74.3294 },
  baran: { latitude: 25.1011, longitude: 76.5132 },
  jhalawar: { latitude: 24.5973, longitude: 76.161 },
  delhi: { latitude: 28.7041, longitude: 77.1025 },
  "nct of delhi": { latitude: 28.7041, longitude: 77.1025 },
  azadpur: { latitude: 28.7155, longitude: 77.1775 },
  agra: { latitude: 27.1767, longitude: 78.0081 },
  lucknow: { latitude: 26.8467, longitude: 80.9462 },
  kanpur: { latitude: 26.4499, longitude: 80.3319 },
  "kanpur nagar": { latitude: 26.4499, longitude: 80.3319 },
  varanasi: { latitude: 25.3176, longitude: 82.9739 },
  prayagraj: { latitude: 25.4358, longitude: 81.8463 },
  meerut: { latitude: 28.9845, longitude: 77.7064 },
  aligarh: { latitude: 27.8974, longitude: 78.088 },
  bareilly: { latitude: 28.367, longitude: 79.4304 },
  moradabad: { latitude: 28.8386, longitude: 78.7733 },
  saharanpur: { latitude: 29.968, longitude: 77.5552 },
  muzaffarnagar: { latitude: 29.4727, longitude: 77.7085 },
  gorakhpur: { latitude: 26.7606, longitude: 83.3732 },
  jhansi: { latitude: 25.4484, longitude: 78.5685 },
  mathura: { latitude: 27.4924, longitude: 77.6737 },
  ludhiana: { latitude: 30.901, longitude: 75.8573 },
  amritsar: { latitude: 31.634, longitude: 74.8723 },
  jalandhar: { latitude: 31.326, longitude: 75.5762 },
  patiala: { latitude: 30.3398, longitude: 76.3869 },
  bathinda: { latitude: 30.211, longitude: 74.9455 },
  sangrur: { latitude: 30.2458, longitude: 75.8421 },
  moga: { latitude: 30.8165, longitude: 75.1717 },
  fazilka: { latitude: 30.4036, longitude: 74.028 },
  karnal: { latitude: 29.6857, longitude: 76.9905 },
  hisar: { latitude: 29.1492, longitude: 75.7217 },
  sirsa: { latitude: 29.5321, longitude: 75.0318 },
  rohtak: { latitude: 28.8955, longitude: 76.6066 },
  ambala: { latitude: 30.3782, longitude: 76.7767 },
  kurukshetra: { latitude: 29.9695, longitude: 76.8783 },
  panipat: { latitude: 29.3909, longitude: 76.9635 },
  sonipat: { latitude: 28.9931, longitude: 77.0151 },
  gurugram: { latitude: 28.4595, longitude: 77.0266 },
  patna: { latitude: 25.5941, longitude: 85.1376 },
  muzaffarpur: { latitude: 26.1209, longitude: 85.3647 },
  gaya: { latitude: 24.7914, longitude: 85.0002 },
  bhagalpur: { latitude: 25.2425, longitude: 86.9842 },
  purnia: { latitude: 25.7771, longitude: 87.4753 },
  samastipur: { latitude: 25.8629, longitude: 85.781 },
  kolkata: { latitude: 22.5726, longitude: 88.3639 },
  hooghly: { latitude: 22.8963, longitude: 88.2461 },
  bardhaman: { latitude: 23.2324, longitude: 87.8615 },
  "purba bardhaman": { latitude: 23.2324, longitude: 87.8615 },
  nadia: { latitude: 23.471, longitude: 88.5565 },
  murshidabad: { latitude: 24.1759, longitude: 88.2802 },
  malda: { latitude: 25.0108, longitude: 88.1411 },
  bankura: { latitude: 23.2313, longitude: 87.0784 },
  "paschim medinipur": { latitude: 22.4257, longitude: 87.3199 },
  "purba medinipur": { latitude: 22.2994, longitude: 87.9212 },
  raipur: { latitude: 21.2514, longitude: 81.6296 },
  bilaspur: { latitude: 22.0797, longitude: 82.1409 },
  durg: { latitude: 21.1904, longitude: 81.2849 },
  rajnandgaon: { latitude: 21.0974, longitude: 81.0309 },
  dhamtari: { latitude: 20.7072, longitude: 81.5498 },
  bhubaneswar: { latitude: 20.2961, longitude: 85.8245 },
  khordha: { latitude: 20.1825, longitude: 85.6169 },
  cuttack: { latitude: 20.4625, longitude: 85.883 },
  sambalpur: { latitude: 21.4669, longitude: 83.9812 },
  bargarh: { latitude: 21.3338, longitude: 83.619 },
  balasore: { latitude: 21.4934, longitude: 86.9135 },
  chennai: { latitude: 13.0827, longitude: 80.2707 },
  coimbatore: { latitude: 11.0168, longitude: 76.9558 },
  madurai: { latitude: 9.9252, longitude: 78.1198 },
  erode: { latitude: 11.341, longitude: 77.7172 },
  salem: { latitude: 11.6643, longitude: 78.146 },
  tiruchirappalli: { latitude: 10.7905, longitude: 78.7047 },
  thanjavur: { latitude: 10.787, longitude: 79.1378 },
  tiruppur: { latitude: 11.1085, longitude: 77.3411 },
  dindigul: { latitude: 10.3673, longitude: 77.9803 },
  vellore: { latitude: 12.9165, longitude: 79.1325 },
  ernakulam: { latitude: 9.9816, longitude: 76.2999 },
  thrissur: { latitude: 10.5276, longitude: 76.2144 },
  kozhikode: { latitude: 11.2588, longitude: 75.7804 },
  palakkad: { latitude: 10.7867, longitude: 76.6548 },
  thiruvananthapuram: { latitude: 8.5241, longitude: 76.9366 },
  ranchi: { latitude: 23.3441, longitude: 85.3096 },
  dhanbad: { latitude: 23.7957, longitude: 86.4304 },
  hazaribagh: { latitude: 23.9925, longitude: 85.3637 },
  guwahati: { latitude: 26.1445, longitude: 91.7362 },
  kamrup: { latitude: 26.1445, longitude: 91.7362 },
  dehradun: { latitude: 30.3165, longitude: 78.0322 },
  "udham singh nagar": { latitude: 28.961, longitude: 79.5152 },
  haridwar: { latitude: 29.9457, longitude: 78.1642 },
  shimla: { latitude: 31.1048, longitude: 77.1734 },
  kangra: { latitude: 32.0998, longitude: 76.2691 },
  mandi: { latitude: 31.7088, longitude: 76.932 },
  kullu: { latitude: 31.9579, longitude: 77.1095 },
  solan: { latitude: 30.9045, longitude: 77.0967 },
  panaji: { latitude: 15.4909, longitude: 73.8278 },
  "north goa": { latitude: 15.54, longitude: 73.83 },
  "south goa": { latitude: 15.27, longitude: 74.08 },
};

/**
 * Synchronous centroid lookup for any Indian district or known mandi (usable on both server and client).
 */
export function lookupDistrictCoords(district: string, market?: string): Coords | null {
  if (market) {
    const marketHit = lookupBuiltInCoords(market, district);
    if (marketHit) return marketHit;
  }
  const distKey = district.trim().toLowerCase();
  if (KNOWN_MANDI_COORDS[distKey]) return KNOWN_MANDI_COORDS[distKey]!;
  const distNoSpace = distKey.replace(/\s+/g, " ");
  if (KNOWN_MANDI_COORDS[distNoSpace]) return KNOWN_MANDI_COORDS[distNoSpace]!;
  return null;
}

let memoryGeoCache: CacheShape | null = null;

function readCache(): CacheShape {
  if (memoryGeoCache) return memoryGeoCache;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    memoryGeoCache = raw ? (JSON.parse(raw) as CacheShape) : {};
    return memoryGeoCache;
  } catch {
    memoryGeoCache = {};
    return memoryGeoCache;
  }
}

function writeCache(cache: CacheShape) {
  memoryGeoCache = cache;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* private mode */
  }
}

/** "Pune(Moshi) APMC" -> "Pune", "AGRICULTURE PRODUCE MARKET COMITEE CHANDWAD" -> "Chandwad" */
export function marketPlaceName(market: string) {
  let name = market
    .replace(/\bAPMC\b/gi, "")
    .replace(/AGRICULTURE PRODUCE MARKET (COMITEE|COMMITTEE)/gi, "")
    .replace(/\b(Frui|Fruit|Veg\.?|Vegetable|Market|Mandi|Yard|Main|RBZ)\b/gi, "")
    .replace(/\(([^)]*)\)/g, " $1 ")
    .replace(/[,&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) name = market.trim();
  return name;
}

export type MarketCoordMatch = {
  coords: Coords;
  /** "exact" = matched specific mandi/town or cached geocode; "centroid" = district center fallback. */
  precision: "exact" | "centroid";
};

function lookupBuiltInCoordsWithMeta(market: string, district: string): MarketCoordMatch | null {
  const cleaned = marketPlaceName(market).toLowerCase();
  if (KNOWN_MANDI_COORDS[cleaned]) {
    return { coords: KNOWN_MANDI_COORDS[cleaned]!, precision: "exact" };
  }

  // Check individual tokens (including hyphen/slash sub-yards like "Yeola-Andarsul", "Sindi (Selu)", "Warora-Shegaon")
  // Prefer specific town/sub-yard tokens over a trailing district name tag like "Lasalgaon (Vinchur) Nashik".
  const tokens = cleaned.split(/[\s\-/]+/).filter(Boolean);
  const distKey = district.trim().toLowerCase();
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i]!;
    if (token === distKey) continue;
    if (KNOWN_MANDI_COORDS[token]) {
      return { coords: KNOWN_MANDI_COORDS[token]!, precision: "exact" };
    }
  }
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i]!;
    if (KNOWN_MANDI_COORDS[token]) {
      return { coords: KNOWN_MANDI_COORDS[token]!, precision: "exact" };
    }
  }

  if (KNOWN_MANDI_COORDS[distKey]) {
    return { coords: KNOWN_MANDI_COORDS[distKey]!, precision: "centroid" };
  }

  return null;
}

function lookupBuiltInCoords(market: string, district: string): Coords | null {
  return lookupBuiltInCoordsWithMeta(market, district)?.coords ?? null;
}

/**
 * Synchronous 0ms coordinate lookup with precision metadata ("exact" mandi/town vs "centroid" district fallback).
 */
export function locateMarketSyncWithMeta(
  market: string,
  district: string,
  state: string,
): MarketCoordMatch | null {
  // Prefer verified built-in exact mandi coordinates before localStorage cache so a stale
  // geocoder hit (e.g. resolving a sub-yard to Nashik city centroid) can never cause "2 km".
  const builtIn = lookupBuiltInCoordsWithMeta(market, district);
  if (builtIn?.precision === "exact") {
    return builtIn;
  }
  const key = `${market}|${district}|${state}`.toLowerCase();
  const cache = readCache();
  const cached = cache[key];
  if (cached && cached !== MISS) {
    return { coords: { latitude: cached.lat, longitude: cached.lon }, precision: "exact" };
  }
  return builtIn;
}

/**
 * Synchronous 0ms coordinate lookup from localStorage cache or built-in mandi coordinates.
 * Enables immediate Haversine road-distance & freight rendering with zero network wait.
 */
export function locateMarketSync(market: string, district: string, state: string): Coords | null {
  return locateMarketSyncWithMeta(market, district, state)?.coords ?? null;
}

async function geocode(query: string, state: string): Promise<Coords | null> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "10");
  url.searchParams.set("language", "en");
  url.searchParams.set("countryCode", "IN");
  url.searchParams.set("format", "json");

  const { signal, cleanup } = combineAbortSignals(GEO_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      headers: { accept: "application/json" },
      signal,
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      results?: { latitude: number; longitude: number; admin1?: string }[];
    };
    const hits = json.results ?? [];
    if (hits.length === 0) return null;
    const inState = state
      ? hits.filter((h) => (h.admin1 ?? "").toLowerCase().includes(state.toLowerCase().slice(0, 6)))
      : hits;
    const hit = (inState[0] ?? hits[0])!;
    return { latitude: hit.latitude, longitude: hit.longitude };
  } finally {
    cleanup();
  }
}

/**
 * Look up coordinates for a mandi. Checks synchronous cache & built-in table first,
 * then optionally refines via Open-Meteo geocoding with a strict 2.5s timeout.
 */
export async function locateMarket(
  market: string,
  district: string,
  state: string,
): Promise<Coords | null> {
  const syncHit = locateMarketSync(market, district, state);
  if (syncHit) return syncHit;

  const key = `${market}|${district}|${state}`.toLowerCase();
  const cache = readCache();
  if (cache[key] === MISS) return null;

  const attempts = [marketPlaceName(market), district].filter(Boolean);
  for (const attempt of attempts) {
    try {
      const hit = await geocode(attempt, state);
      if (hit) {
        cache[key] = { lat: hit.latitude, lon: hit.longitude };
        writeCache(cache);
        return hit;
      }
    } catch {
      return null; // timeout/network problem: don't poison the cache
    }
  }
  cache[key] = MISS;
  writeCache(cache);
  return null;
}

/**
 * Resolve the user's true origin coordinates for mandi distance calculations.
 * Prioritizes explicit taluka/town coordinates (e.g., Yeola inside Nashik district)
 * over the district headquarters centroid so taluka farmers never see "2 km" to the district HQ.
 */
export function resolveUserOriginCoords(
  location:
    | {
        latitude?: number | null;
        longitude?: number | null;
        city?: string | null;
        place?: string | null;
        district?: string | null;
        state?: string | null;
        source?: "gps" | "manual";
      }
    | null
    | undefined,
  fallbackDistrict?: string | null,
): Coords | null {
  const district = location?.district || fallbackDistrict || "";
  const districtCoords = district ? lookupDistrictCoords(district) : null;

  const subPlace = (location?.city || location?.place || "").split(",")[0]?.trim() ?? "";
  const subKey = subPlace
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const distKey = district
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const talukaCoords = subKey && subKey !== distKey ? (KNOWN_MANDI_COORDS[subKey] ?? null) : null;

  const hasValidLatLon =
    typeof location?.latitude === "number" &&
    typeof location?.longitude === "number" &&
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude) &&
    !(location.latitude === 0 && location.longitude === 0);

  if (talukaCoords) {
    // If manual selection saved district HQ coords (or no coords), prefer exact taluka coords
    if (!hasValidLatLon) return talukaCoords;
    if (location?.source === "manual" && districtCoords) {
      const distToHq =
        Math.abs(location.latitude! - districtCoords.latitude) +
        Math.abs(location.longitude! - districtCoords.longitude);
      if (distToHq < 0.03) return talukaCoords;
    }
  }

  if (hasValidLatLon) {
    return { latitude: location!.latitude!, longitude: location!.longitude! };
  }

  if (subPlace) {
    const matched = locateMarketSync(subPlace, district, location?.state ?? "");
    if (matched) return matched;
  }

  return districtCoords;
}
