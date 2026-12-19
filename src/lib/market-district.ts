const normalizeDistrict = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

const DISTRICT_ALIASES: string[][] = [
  // Maharashtra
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
  ["Mumbai", "Mumbai City", "Mumbai Suburban"],
  ["Thane", "Thana"],
  ["Pune", "Poona"],
  ["Ratnagiri", "Ratnagari", "Ratanagari"],
  ["Sangli", "Sangali"],
  ["Amravati", "Amraoti"],
  ["Chandrapur", "Chanda"],
  // Gujarat
  ["Ahmedabad", "Ahmadabad"],
  ["Vadodara", "Baroda"],
  ["Mehsana", "Mahesana"],
  ["Kutch", "Kachchh"],
  ["Bharuch", "Broach"],
  ["Banaskantha", "Banas Kantha"],
  ["Sabarkantha", "Sabar Kantha"],
  ["Panchmahal", "Panch Mahals", "Panchmahals"],
  ["Dahod", "Dohad"],
  ["Dang", "Dangs", "The Dangs"],
  ["Gir Somnath", "Somnath"],
  ["Devbhumi Dwarka", "Devbhoomi Dwarka", "Dwarka"],
  ["Chhota Udaipur", "Chhotaudepur"],
  ["Aravalli", "Arvalli"],
  ["Surendranagar", "Surendra Nagar"],
  ["Junagadh", "Junagarh"],
  ["Navsari", "Navasari"],
  // Karnataka
  ["Bengaluru Urban", "Bangalore Urban", "Bangalore", "Bengaluru"],
  ["Bengaluru Rural", "Bangalore Rural"],
  ["Belagavi", "Belgaum"],
  ["Ballari", "Bellary"],
  ["Kalaburagi", "Gulbarga"],
  ["Mysuru", "Mysore"],
  ["Shivamogga", "Shimoga"],
  ["Vijayapura", "Bijapur"],
  ["Tumakuru", "Tumkur"],
  ["Chikkamagaluru", "Chikmagalur"],
  ["Chamarajanagar", "Chamrajnagar", "Chamarajanagara"],
  ["Dakshina Kannada", "Mangaluru", "Mangalore"],
  ["Uttara Kannada", "Karwar"],
  ["Davanagere", "Davangere"],
  ["Chikkaballapura", "Chikballapur", "Chikkaballapur"],
  ["Ramanagara", "Ramanagaram"],
  ["Yadgir", "Yadgiri"],
  ["Bagalkote", "Bagalkot"],
  ["Kodagu", "Coorg"],
  // Uttar Pradesh
  ["Prayagraj", "Allahabad"],
  ["Ayodhya", "Faizabad"],
  ["Varanasi", "Benares", "Banaras"],
  ["Kanpur Nagar", "Kanpur"],
  ["Kanpur Dehat", "Ramabai Nagar"],
  ["Lakhimpur Kheri", "Kheri"],
  ["Gautam Buddha Nagar", "Gautam Budh Nagar", "Noida"],
  ["Amroha", "Jyotiba Phule Nagar"],
  ["Hathras", "Mahamaya Nagar"],
  ["Kasganj", "Kanshiram Nagar"],
  ["Shamli", "Prabuddha Nagar"],
  ["Hapur", "Panchsheel Nagar"],
  ["Sambhal", "Bhim Nagar"],
  ["Bhadohi", "Sant Ravidas Nagar", "Sant Ravi Das Nagar"],
  ["Siddharthnagar", "Siddharth Nagar"],
  ["Ambedkar Nagar", "Ambedkarnagar"],
  ["Bulandshahr", "Bulandshahar"],
  ["Muzaffarnagar", "Muzaffar Nagar"],
  ["Shravasti", "Shrawasti"],
  ["Barabanki", "Bara Banki"],
  ["Rae Bareli", "Raebareli"],
  ["Kushinagar", "Kushi Nagar"],
  ["Maharajganj", "Mahrajganj"],
  ["Chitrakoot", "Chitrakut"],
  ["Sonbhadra", "Sonebhadra"],
  // Madhya Pradesh
  ["Narmadapuram", "Hoshangabad"],
  ["Narsinghpur", "Narsimhapur"],
  ["Khargone", "West Nimar"],
  ["Khandwa", "East Nimar"],
  ["Alirajpur", "Ali Rajpur"],
  ["Chhindwara", "Chhindwada"],
  ["Mandsaur", "Mandsor"],
  ["Neemuch", "Nimach"],
  ["Seoni", "Sivni"],
  ["Sheopur", "Sheopur Kalan"],
  ["Singrauli", "Singroli"],
  ["Umaria", "Umariya"],
  ["Ashoknagar", "Ashok Nagar"],
  ["Agar Malwa", "Agar"],
  // Rajasthan
  ["Chittorgarh", "Chittaurgarh"],
  ["Jalore", "Jalor"],
  ["Jhunjhunu", "Jhunjhunun"],
  ["Sri Ganganagar", "Ganganagar"],
  ["Sawai Madhopur", "Sawaimadhopur"],
  ["Dholpur", "Dhaulpur"],
  ["Karauli", "Karoli"],
  ["Dungarpur", "Doongarpur"],
  ["Banswara", "Banswada"],
  ["Rajsamand", "Raj Samand"],
  ["Hanumangarh", "Hanuman Garh"],
  // Punjab & Haryana & HP & Uttarakhand & J&K
  ["SAS Nagar", "Sahibzada Ajit Singh Nagar", "Mohali"],
  ["SBS Nagar", "Shaheed Bhagat Singh Nagar", "Nawanshahr", "Nawan Shehar"],
  ["Ferozepur", "Firozpur"],
  ["Sri Muktsar Sahib", "Muktsar"],
  ["Fatehgarh Sahib", "Fatehgarh"],
  ["Tarn Taran", "Tarntaran"],
  ["Rupnagar", "Ropar"],
  ["Bathinda", "Bhatinda"],
  ["Malerkotla", "Maler Kotla"],
  ["Gurugram", "Gurgaon"],
  ["Hisar", "Hissar"],
  ["Sonipat", "Sonepat"],
  ["Nuh", "Mewat"],
  ["Charkhi Dadri", "Dadri"],
  ["Yamunanagar", "Yamuna Nagar"],
  ["Mahendragarh", "Mahendergarh", "Narnaul"],
  ["Fatehabad", "Fatehbad"],
  ["Udham Singh Nagar", "Udhamsingh Nagar", "U.S. Nagar"],
  ["Pauri Garhwal", "Garhwal"],
  ["Tehri Garhwal", "Tehri"],
  ["Haridwar", "Hardwar"],
  ["Dehradun", "Dehra Dun"],
  ["Lahaul and Spiti", "Lahul & Spiti", "Lahaul & Spiti"],
  ["Sirmaur", "Sirmour"],
  ["Kullu", "Kulu"],
  ["Budgam", "Badgam"],
  ["Baramulla", "Baramula"],
  ["Bandipora", "Bandipore"],
  ["Shopian", "Shupiyan"],
  ["Rajouri", "Rajauri"],
  ["Reasi", "Riasi"],
  ["Poonch", "Punch"],
  // Tamil Nadu
  ["Tiruchirappalli", "Trichy", "Tiruchirapalli"],
  ["Thoothukudi", "Tuticorin", "Thoothukkudi"],
  ["Kanyakumari", "Kanniyakumari"],
  ["Kancheepuram", "Kanchipuram"],
  ["Tirunelveli", "Thirunelveli"],
  ["Tiruvallur", "Thiruvallur"],
  ["Tiruvannamalai", "Thiruvannamalai"],
  ["Tiruvarur", "Thiruvarur"],
  ["Tiruppur", "Tirupur"],
  ["Viluppuram", "Villupuram"],
  ["Virudhunagar", "Virudunagar"],
  ["Thanjavur", "Tanjore"],
  ["The Nilgiris", "Nilgiris", "Udhagamandalam", "Ooty"],
  ["Chengalpattu", "Chengalpet"],
  ["Ranipet", "Ranipettai"],
  ["Tirupathur", "Tirupattur"],
  ["Mayiladuthurai", "Mayiladuturai"],
  ["Sivaganga", "Sivagangai"],
  ["Pudukkottai", "Pudukottai"],
  ["Dindigul", "Dindugal"],
  ["Nagapattinam", "Nagapattnam"],
  // Telangana & Andhra Pradesh
  ["Rangareddy", "Ranga Reddy"],
  ["Medchal-Malkajgiri", "Medchal", "Malkajgiri"],
  ["Hanumakonda", "Hanamkonda", "Warangal Urban"],
  ["Warangal", "Warangal Rural"],
  ["Mahabubnagar", "Mahbubnagar"],
  ["Mahabubabad", "Mahbubabad"],
  ["Yadadri Bhuvanagiri", "Yadadri"],
  ["Jagtial", "Jagitial"],
  ["Jangaon", "Jangoan"],
  ["Jayashankar Bhupalpally", "Bhupalpally"],
  ["Jogulamba Gadwal", "Gadwal"],
  ["Komaram Bheem Asifabad", "Asifabad"],
  ["Peddapalli", "Peddapalle"],
  ["Rajanna Sircilla", "Sircilla"],
  ["Sangareddy", "Sanga Reddy"],
  ["Wanaparthy", "Wanaparti"],
  ["Bhadradri Kothagudem", "Kothagudem"],
  ["Visakhapatnam", "Vishakhapatnam"],
  ["YSR Kadapa", "Kadapa", "Cuddapah", "Y.S.R."],
  ["Anantapur", "Anantapuramu", "Ananthapuramu"],
  ["SPSR Nellore", "Sri Potti Sriramulu Nellore", "Nellore"],
  ["East Godavari", "Godavari East"],
  ["West Godavari", "Godavari West"],
  ["Dr. B.R. Ambedkar Konaseema", "Konaseema"],
  ["Anakapalli", "Anakapally"],
  ["Chittoor", "Chittor"],
  ["Vizianagaram", "Vijayanagaram"],
  // Bihar & Jharkhand
  ["Purbi Champaran", "East Champaran", "Motihari"],
  ["Pashchim Champaran", "West Champaran", "Bettiah"],
  ["Kaimur", "Kaimur (Bhabua)", "Bhabua"],
  ["Rohtas", "Sasaram"],
  ["Saran", "Chhapra", "Chapra"],
  ["Vaishali", "Hajipur"],
  ["Bhojpur", "Ara", "Arrah"],
  ["Purnia", "Purnea"],
  ["Sheikhpura", "Shaikhpura"],
  ["Jehanabad", "Jahanabad"],
  ["Purbi Singhbhum", "East Singhbhum", "East Singhbum", "Jamshedpur"],
  ["Pashchimi Singhbhum", "West Singhbhum", "West Singhbum", "Chaibasa"],
  ["Saraikela Kharsawan", "Seraikela-Kharsawan", "Seraikela"],
  ["Hazaribagh", "Hazaribag"],
  ["Koderma", "Kodarma"],
  ["Pakur", "Pakaur"],
  ["Sahibganj", "Sahebganj"],
  ["Deoghar", "Deogarh"],
  ["Palamu", "Palamau"],
  // West Bengal
  ["Purba Medinipur", "East Midnapore", "Medinipur(E)"],
  ["Paschim Medinipur", "West Midnapore", "Medinipur(W)"],
  ["Purba Bardhaman", "East Bardhaman", "Bardhaman", "Burdwan"],
  ["Paschim Bardhaman", "West Bardhaman"],
  ["North 24 Parganas", "24 Parganas North", "North Twenty Four Parganas"],
  ["South 24 Parganas", "24 Parganas South", "South Twenty Four Parganas"],
  ["Hooghly", "Hugli"],
  ["Howrah", "Haora"],
  ["Darjeeling", "Darjiling"],
  ["Malda", "Maldah"],
  ["Cooch Behar", "Koch Bihar", "Coochbehar"],
  ["Uttar Dinajpur", "North Dinajpur"],
  ["Dakshin Dinajpur", "South Dinajpur"],
  ["Purulia", "Puruliya"],
  ["Kolkata", "Calcutta"],
  // Odisha & Chhattisgarh
  ["Balasore", "Baleshwar", "Baleswar"],
  ["Khordha", "Khurda"],
  ["Sundargarh", "Sundergarh"],
  ["Mayurbhanj", "Mayurbhanja"],
  ["Jajpur", "Jajapur"],
  ["Kendrapara", "Kendrapada"],
  ["Jagatsinghpur", "Jagatsinghapur"],
  ["Keonjhar", "Kendujhar"],
  ["Boudh", "Baudh"],
  ["Subarnapur", "Sonepur", "Sonapur"],
  ["Nabarangpur", "Nabarangapur", "Nowrangpur"],
  ["Angul", "Anugul"],
  ["Bargarh", "Baragarh"],
  ["Bolangir", "Balangir"],
  ["Bhadrak", "Bhadrakh"],
  ["Kandhamal", "Phulbani"],
  ["Jharsuguda", "Jharsugda"],
  ["Janjgir-Champa", "Janjgir Champa", "Janjgir"],
  ["Kabirdham", "Kawardha"],
  ["Koriya", "Korea"],
  ["Uttar Bastar Kanker", "Kanker"],
  ["Dakshin Bastar Dantewada", "Dantewada"],
  ["Baloda Bazar", "Balodabazar"],
  ["Gariaband", "Gariyaband"],
  ["Surguja", "Sarguja"],
  // Kerala
  ["Kozhikode", "Calicut"],
  ["Thiruvananthapuram", "Trivandrum"],
  ["Thrissur", "Trichur"],
  ["Kollam", "Quilon"],
  ["Alappuzha", "Alleppey"],
  ["Palakkad", "Palghat"],
  ["Kannur", "Cannanore"],
  ["Kasaragod", "Kasargod"],
  ["Ernakulam", "Kochi", "Cochin"],
  ["Malappuram", "Malapuram"],
  ["Wayanad", "Wynad"],
  // Assam & Northeast & Delhi/UTs
  ["Kamrup Metropolitan", "Kamrup Metro", "Guwahati"],
  ["Kamrup", "Kamrup Rural"],
  ["Sivasagar", "Sibsagar"],
  ["Dima Hasao", "North Cachar Hills"],
  ["Nagaon", "Nowgong"],
  ["Morigaon", "Marigaon"],
  ["Darrang", "Darang"],
  ["Sonitpur", "Tezpur"],
  ["Cachar", "Silchar"],
  ["Karimganj", "Sribhumi"],
  ["East Khasi Hills", "Shillong"],
  ["West Tripura", "Agartala"],
  ["Imphal West", "Imphal"],
  ["NCT of Delhi", "Delhi", "New Delhi"],
  ["Puducherry", "Pondicherry"],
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

export function noRecentMarketPricesMessage(
  district: string,
  lang: "en" | "mr" | "hi" = "en",
) {
  if (lang === "mr") {
    return district
      ? `${district} जिल्ह्यात या पिकाचे अलीकडील अधिकृत बाजारभाव उपलब्ध नाहीत.`
      : "अधिकृत बाजारभाव पाहण्यासाठी तुमचा जिल्हा निवडा.";
  }
  if (lang === "hi") {
    return district
      ? `${district} ज़िले में इस फसल के हाल के प्रमाणित मंडी भाव उपलब्ध नहीं हैं।`
      : "प्रमाणित मंडी भाव देखने के लिए अपना ज़िला चुनें।";
  }
  return district
    ? `No recent verified market prices available for this crop in ${district}.`
    : "Select a district to view verified market prices.";
}
