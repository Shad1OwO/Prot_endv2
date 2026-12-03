import type { RegionCode } from "./regions";

/**
 * All 77 provinces of Thailand (76 changwat + Bangkok), ISO 3166-2:TH codes.
 * `centerLat/centerLng` = provincial seat (mueang) — used as the "use province centre"
 * fallback for Near-Me search and as the default map pin.
 * `svgPathId` links each row to its generated polygon in `thailand-map-paths.ts`.
 */
export interface ProvinceMeta {
  isoCode: `TH-${number}`;
  nameTh: string;
  nameEn: string;
  slug: string;
  regionCode: RegionCode;
  centerLat: number;
  centerLng: number;
  svgPathId: string;
  /** Extra Thai/English names people type in search (e.g. "โคราช", "กทม"). */
  aliases: readonly string[];
}

type Row = [
  iso: number,
  nameTh: string,
  nameEn: string,
  slug: string,
  region: RegionCode,
  lat: number,
  lng: number,
  aliases?: string[],
];

const ROWS: readonly Row[] = [
  // ---- Central (22, incl. Bangkok)
  [10, "กรุงเทพมหานคร", "Bangkok", "bangkok", "central", 13.7563, 100.5018, ["กรุงเทพ", "กรุงเทพฯ", "กทม", "bkk"]],
  [11, "สมุทรปราการ", "Samut Prakan", "samut-prakan", "central", 13.5991, 100.5998, ["ปากน้ำ"]],
  [12, "นนทบุรี", "Nonthaburi", "nonthaburi", "central", 13.8621, 100.5144, ["นนท์"]],
  [13, "ปทุมธานี", "Pathum Thani", "pathum-thani", "central", 14.0208, 100.525],
  [14, "พระนครศรีอยุธยา", "Phra Nakhon Si Ayutthaya", "ayutthaya", "central", 14.3532, 100.5689, ["อยุธยา", "กรุงเก่า"]],
  [15, "อ่างทอง", "Ang Thong", "ang-thong", "central", 14.5896, 100.455],
  [16, "ลพบุรี", "Lopburi", "lopburi", "central", 14.7995, 100.6534, ["ละโว้"]],
  [17, "สิงห์บุรี", "Sing Buri", "sing-buri", "central", 14.8936, 100.3967],
  [18, "ชัยนาท", "Chai Nat", "chai-nat", "central", 15.1851, 100.1251],
  [19, "สระบุรี", "Saraburi", "saraburi", "central", 14.5289, 100.9108],
  [26, "นครนายก", "Nakhon Nayok", "nakhon-nayok", "central", 14.2069, 101.213],
  [60, "นครสวรรค์", "Nakhon Sawan", "nakhon-sawan", "central", 15.7047, 100.1372, ["ปากน้ำโพ"]],
  [61, "อุทัยธานี", "Uthai Thani", "uthai-thani", "central", 15.3835, 100.0246],
  [62, "กำแพงเพชร", "Kamphaeng Phet", "kamphaeng-phet", "central", 16.4827, 99.5227],
  [64, "สุโขทัย", "Sukhothai", "sukhothai", "central", 17.0069, 99.8265],
  [65, "พิษณุโลก", "Phitsanulok", "phitsanulok", "central", 16.8211, 100.2659, ["พิดโลก"]],
  [66, "พิจิตร", "Phichit", "phichit", "central", 16.4429, 100.3487],
  [67, "เพชรบูรณ์", "Phetchabun", "phetchabun", "central", 16.419, 101.1606, ["เขาค้อ"]],
  [72, "สุพรรณบุรี", "Suphan Buri", "suphan-buri", "central", 14.4745, 100.1222],
  [73, "นครปฐม", "Nakhon Pathom", "nakhon-pathom", "central", 13.8199, 100.0622],
  [74, "สมุทรสาคร", "Samut Sakhon", "samut-sakhon", "central", 13.5475, 100.2744, ["มหาชัย"]],
  [75, "สมุทรสงคราม", "Samut Songkhram", "samut-songkhram", "central", 13.4098, 100.0023, ["แม่กลอง", "อัมพวา"]],

  // ---- East (7)
  [20, "ชลบุรี", "Chon Buri", "chonburi", "east", 13.3611, 100.9847, ["พัทยา", "บางแสน"]],
  [21, "ระยอง", "Rayong", "rayong", "east", 12.6814, 101.2816, ["เสม็ด"]],
  [22, "จันทบุรี", "Chanthaburi", "chanthaburi", "east", 12.6113, 102.1039, ["เมืองจันท์"]],
  [23, "ตราด", "Trat", "trat", "east", 12.2428, 102.5175, ["เกาะช้าง", "เกาะกูด"]],
  [24, "ฉะเชิงเทรา", "Chachoengsao", "chachoengsao", "east", 13.6904, 101.0779, ["แปดริ้ว"]],
  [25, "ปราจีนบุรี", "Prachin Buri", "prachinburi", "east", 14.051, 101.3716],
  [27, "สระแก้ว", "Sa Kaeo", "sa-kaeo", "east", 13.824, 102.0646],

  // ---- Northeast / Isan (20)
  [30, "นครราชสีมา", "Nakhon Ratchasima", "nakhon-ratchasima", "northeast", 14.9799, 102.0978, ["โคราช", "เขาใหญ่", "korat"]],
  [31, "บุรีรัมย์", "Buri Ram", "buriram", "northeast", 14.993, 103.1029],
  [32, "สุรินทร์", "Surin", "surin", "northeast", 14.8818, 103.4936],
  [33, "ศรีสะเกษ", "Si Sa Ket", "sisaket", "northeast", 15.1186, 104.322],
  [34, "อุบลราชธานี", "Ubon Ratchathani", "ubon-ratchathani", "northeast", 15.2287, 104.8564, ["อุบล"]],
  [35, "ยโสธร", "Yasothon", "yasothon", "northeast", 15.7944, 104.1453],
  [36, "ชัยภูมิ", "Chaiyaphum", "chaiyaphum", "northeast", 15.8068, 102.0316],
  [37, "อำนาจเจริญ", "Amnat Charoen", "amnat-charoen", "northeast", 15.8656, 104.6258],
  [38, "บึงกาฬ", "Bueng Kan", "bueng-kan", "northeast", 18.3609, 103.6466],
  [39, "หนองบัวลำภู", "Nong Bua Lam Phu", "nong-bua-lamphu", "northeast", 17.2042, 102.426],
  [40, "ขอนแก่น", "Khon Kaen", "khon-kaen", "northeast", 16.4419, 102.836],
  [41, "อุดรธานี", "Udon Thani", "udon-thani", "northeast", 17.4138, 102.787, ["อุดร"]],
  [42, "เลย", "Loei", "loei", "northeast", 17.486, 101.7223, ["ภูกระดึง", "เชียงคาน"]],
  [43, "หนองคาย", "Nong Khai", "nong-khai", "northeast", 17.8783, 102.742],
  [44, "มหาสารคาม", "Maha Sarakham", "maha-sarakham", "northeast", 16.1851, 103.3026],
  [45, "ร้อยเอ็ด", "Roi Et", "roi-et", "northeast", 16.0538, 103.652],
  [46, "กาฬสินธุ์", "Kalasin", "kalasin", "northeast", 16.4322, 103.5061],
  [47, "สกลนคร", "Sakon Nakhon", "sakon-nakhon", "northeast", 17.1545, 104.1348],
  [48, "นครพนม", "Nakhon Phanom", "nakhon-phanom", "northeast", 17.392, 104.7695],
  [49, "มุกดาหาร", "Mukdahan", "mukdahan", "northeast", 16.542, 104.7235],

  // ---- North (9)
  [50, "เชียงใหม่", "Chiang Mai", "chiang-mai", "north", 18.7883, 98.9853, ["เชียงใหม", "cnx", "แม่กำปอง"]],
  [51, "ลำพูน", "Lamphun", "lamphun", "north", 18.5745, 99.0087],
  [52, "ลำปาง", "Lampang", "lampang", "north", 18.2888, 99.4909],
  [53, "อุตรดิตถ์", "Uttaradit", "uttaradit", "north", 17.62, 100.0993],
  [54, "แพร่", "Phrae", "phrae", "north", 18.1446, 100.1403],
  [55, "น่าน", "Nan", "nan", "north", 18.7756, 100.773],
  [56, "พะเยา", "Phayao", "phayao", "north", 19.1666, 99.9019],
  [57, "เชียงราย", "Chiang Rai", "chiang-rai", "north", 19.9105, 99.8406],
  [58, "แม่ฮ่องสอน", "Mae Hong Son", "mae-hong-son", "north", 19.302, 97.9654, ["ปาย", "pai"]],

  // ---- West (5)
  [63, "ตาก", "Tak", "tak", "west", 16.884, 99.1259, ["แม่สอด", "อุ้มผาง"]],
  [70, "ราชบุรี", "Ratchaburi", "ratchaburi", "west", 13.5283, 99.8134, ["สวนผึ้ง"]],
  [71, "กาญจนบุรี", "Kanchanaburi", "kanchanaburi", "west", 14.0228, 99.5328, ["กาญ", "เมืองกาญ"]],
  [76, "เพชรบุรี", "Phetchaburi", "phetchaburi", "west", 13.1119, 99.9398, ["ชะอำ"]],
  [77, "ประจวบคีรีขันธ์", "Prachuap Khiri Khan", "prachuap-khiri-khan", "west", 11.8124, 99.7973, ["หัวหิน", "ประจวบ", "hua hin"]],

  // ---- South (14)
  [80, "นครศรีธรรมราช", "Nakhon Si Thammarat", "nakhon-si-thammarat", "south", 8.4304, 99.9631, ["นครศรีฯ", "คีรีวง"]],
  [81, "กระบี่", "Krabi", "krabi", "south", 8.0863, 98.9063, ["อ่าวนาง", "ไร่เลย์"]],
  [82, "พังงา", "Phang Nga", "phang-nga", "south", 8.4509, 98.5255, ["สิมิลัน", "เขาหลัก"]],
  [83, "ภูเก็ต", "Phuket", "phuket", "south", 7.8804, 98.3923],
  [84, "สุราษฎร์ธานี", "Surat Thani", "surat-thani", "south", 9.1382, 99.3217, ["สุราษฎร์", "เกาะสมุย", "เกาะพะงัน", "เขาสก"]],
  [85, "ระนอง", "Ranong", "ranong", "south", 9.9529, 98.6085],
  [86, "ชุมพร", "Chumphon", "chumphon", "south", 10.493, 99.18],
  [90, "สงขลา", "Songkhla", "songkhla", "south", 7.1898, 100.5954, ["หาดใหญ่"]],
  [91, "สตูล", "Satun", "satun", "south", 6.6238, 100.0674, ["หลีเป๊ะ", "ตะรุเตา"]],
  [92, "ตรัง", "Trang", "trang", "south", 7.5563, 99.6114],
  [93, "พัทลุง", "Phatthalung", "phatthalung", "south", 7.6167, 100.074],
  [94, "ปัตตานี", "Pattani", "pattani", "south", 6.8697, 101.2501],
  [95, "ยะลา", "Yala", "yala", "south", 6.5411, 101.2804, ["เบตง"]],
  [96, "นราธิวาส", "Narathiwat", "narathiwat", "south", 6.4255, 101.8253],
];

export const PROVINCES: readonly ProvinceMeta[] = ROWS.map(
  ([iso, nameTh, nameEn, slug, regionCode, centerLat, centerLng, aliases]) => ({
    isoCode: `TH-${iso}` as const,
    nameTh,
    nameEn,
    slug,
    regionCode,
    centerLat,
    centerLng,
    svgPathId: `th-${iso}`,
    aliases: aliases ?? [],
  }),
);

export const PROVINCE_BY_SLUG: ReadonlyMap<string, ProvinceMeta> = new Map(
  PROVINCES.map((p) => [p.slug, p]),
);
export const PROVINCE_BY_ISO: ReadonlyMap<string, ProvinceMeta> = new Map(
  PROVINCES.map((p) => [p.isoCode, p]),
);

export function provincesInRegion(region: RegionCode): ProvinceMeta[] {
  return PROVINCES.filter((p) => p.regionCode === region).sort((a, b) =>
    a.nameTh.localeCompare(b.nameTh, "th"),
  );
}

/** Quick-pick pills used by the Near-Me permission-denied fallback. */
export const QUICK_PICK_PROVINCE_SLUGS = [
  "bangkok",
  "chiang-mai",
  "chonburi",
  "phuket",
  "khon-kaen",
] as const;
