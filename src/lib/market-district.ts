const normalizeDistrict = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

const DISTRICT_ALIASES: string[][] = [
  ["Nashik", "Nasik"],
  ["Chhatrapati Sambhajinagar", "Chattrapati Sambhajinagar", "Sambhajinagar", "Aurangabad"],
  ["Ahilyanagar", "Ahmednagar", "Ahmadnagar"],
  ["Dharashiv", "Osmanabad"],
  ["Beed", "Bid"],
  ["Buldhana", "Buldana"],
  ["Gondia", "Gondiya"],
  ["Raigad", "Raigarh"],
  ["Solapur", "Sholapur"],
  ["Yavatmal", "Yeotmal", "Yewatmal"],
  ["Dhule", "Dhulia"],
  ["Palghar", "Paghar"],
  ["Thane", "Thana"],
  ["Pune", "Poona"],
  ["Ratnagiri", "Ratnagari", "Ratanagari"],
  ["Sangli", "Sangali"],
  ["Amravati", "Amraoti"],
  ["Chandrapur", "Chanda"],
  ["Kutch", "Kachchh"],
  ["Vadodara", "Baroda"],
  ["Bharuch", "Broach"],
  ["Mehsana", "Mahesana"],
  ["Gurugram", "Gurgaon"],
  ["Hisar", "Hissar"],
  ["Sonipat", "Sonepat"],
  ["Prayagraj", "Allahabad"],
  ["Ayodhya", "Faizabad"],
  ["Varanasi", "Benares"],
  ["Bengaluru Urban", "Bangalore Urban", "Bangalore", "Bengaluru"],
  ["Bengaluru Rural", "Bangalore Rural"],
  ["Mysuru", "Mysore"],
  ["Belagavi", "Belgaum"],
  ["Kalaburagi", "Gulbarga"],
  ["Vijayapura", "Bijapur"],
  ["Ballari", "Bellary"],
  ["Shivamogga", "Shimoga"],
  ["Tumakuru", "Tumkur"],
  ["Chikkamagaluru", "Chikmagalur"],
  ["Visakhapatnam", "Vishakhapatnam"],
  ["Tiruchirappalli", "Trichy"],
  ["Thoothukudi", "Tuticorin"],
  ["Kozhikode", "Calicut"],
  ["Thiruvananthapuram", "Trivandrum"],
  ["Thrissur", "Trichur"],
  ["Kollam", "Quilon"],
  ["Alappuzha", "Alleppey"],
  ["Palakkad", "Palghat"],
  ["Kannur", "Cannanore"],
  ["Bardhaman", "Burdwan"],
  ["Hooghly", "Hugli"],
  ["Howrah", "Haora"],
];

function titleCase(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/(^|[\s()-])\p{L}/gu, (letter) => letter.toUpperCase());
}

/** Returns the canonical official district spelling (e.g., "Ahmadnagar" / "Ahmednagar" -> "Ahilyanagar"). */
export function canonicalDistrictName(value: string): string {
  const normalized = normalizeDistrict(value);
  if (!normalized) return "";
  const aliases = DISTRICT_ALIASES.find((group) =>
    group.some((candidate) => normalizeDistrict(candidate) === normalized),
  );
  return aliases ? aliases[0]! : titleCase(value);
}

export function marketDistrictVariants(value: string) {
  const normalized = normalizeDistrict(value);
  const aliases = DISTRICT_ALIASES.find((group) =>
    group.some((candidate) => normalizeDistrict(candidate) === normalized),
  );

  return [...new Set([titleCase(value), ...(aliases ?? [])])];
}

export function marketDistrictMatches(recordDistrict: string, selectedDistrict: string) {
  const selected = normalizeDistrict(selectedDistrict);
  return (
    selected.length > 0 &&
    marketDistrictVariants(selectedDistrict).some(
      (variant) => normalizeDistrict(variant) === normalizeDistrict(recordDistrict),
    )
  );
}

export function filterDistrictRecords<T extends { district?: string | null }>(
  records: T[],
  district: string,
): T[] {
  return records.filter((record) =>
    record.district ? marketDistrictMatches(record.district, district) : false,
  );
}

export function noRecentMarketPricesMessage(district: string) {
  return district
    ? `No recent verified market prices available for this crop in ${district}.`
    : "Select a district to view verified market prices.";
}
