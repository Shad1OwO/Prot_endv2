/**
 * Public community travel logs used to bootstrap the feed. Budgets are actual
 * per-person spends (THB) as a traveller would record them; every stop references a
 * seeded place by slug, and the integrity test checks the breakdown sums to the total.
 *
 * Engagement (likes, clones) is seeded as REAL rows in place_likes / trip_likes /
 * trips.cloned_from_trip_id; counters and scores are then derived from those rows.
 */
import type { BudgetBreakdown } from "@tourism/shared";

export interface SeedAuthor {
  key: string;
  name: string;
  email: string;
}

/** Demo community accounts (example.com addresses — never real people). */
export const SEED_AUTHORS: SeedAuthor[] = [
  { key: "nok", name: "นก สายเดินป่า", email: "seed.nok@example.com" },
  { key: "fern", name: "เฟิร์น สายคาเฟ่", email: "seed.fern@example.com" },
  { key: "beam", name: "บีม ทะเลใต้", email: "seed.beam@example.com" },
  { key: "mint", name: "มิ้นต์ เที่ยวชิล", email: "seed.mint@example.com" },
  { key: "jay", name: "เจ เที่ยวเมืองเก่า", email: "seed.jay@example.com" },
];

export interface SeedStop {
  place: string;
  note?: string;
  spent?: number;
}

export interface SeedTrip {
  slug: string;
  authorKey: string;
  title: string;
  primaryProvinceSlug: string;
  daysCount: number;
  nightsCount: number;
  accommodationName: string | null;
  accommodationCost: number | null;
  totalBudget: number;
  budgetBreakdown: BudgetBreakdown;
  summaryReview: string;
  publishedDaysAgo: number;
  days: SeedStop[][];
}

export const SEED_TRIPS: SeedTrip[] = [
  {
    slug: "phu-kradueng-3d2n-maple",
    authorKey: "nok",
    title: "ภูกระดึง 3 วัน 2 คืน พิชิตยอดเขาและดูใบเมเปิ้ล",
    primaryProvinceSlug: "loei",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "ลานกางเต็นท์วังกวาง (เช่าเต็นท์อุทยาน 2 คืน)",
    accommodationCost: 900,
    totalBudget: 2800,
    budgetBreakdown: { stay: 900, food: 650, transport: 950, activities: 300, other: 0 },
    summaryReview:
      "ไปช่วงปลายธันวาคม ใบเมเปิ้ลแดงกำลังสวย เดินขึ้นจากศรีฐานใช้เวลาราว 4 ชั่วโมง ช่วงซำแคร่ถึงหลังแปชันที่สุด แนะนำจ้างลูกหาบ กิโลละ 30 บาท จะได้เดินตัวเบา บนยอดภูอากาศหนาวมาก กลางคืนเหลือ 8 องศา เอาถุงนอนกับแจ็กเก็ตหนาไปด้วย ผานกแอ่นตอนเช้าทะเลหมอกเต็มหุบ ส่วนผาหล่มสักต้องเดินไกลแต่คุ้มทุกก้าว (งบนี้ต่อคน รวมรถทัวร์ไปกลับจากกรุงเทพฯ)",
    publishedDaysAgo: 6,
    days: [
      [
        { place: "phu-kradueng-national-park", note: "เริ่มเดินจากที่ทำการศรีฐาน 7 โมงเช้า ค่าเข้าอุทยาน 40 + ลูกหาบ 8 กก.", spent: 300 },
        { place: "wang-kwang-campground", note: "ถึงวังกวางบ่าย 3 กางเต็นท์ เช่าถุงนอนเพิ่ม", spent: 450 },
        { place: "wang-kwang-food-stalls", note: "ข้าวผัด + ไก่ย่าง ร้อน ๆ หลังเดินมาทั้งวัน", spent: 150 },
      ],
      [
        { place: "pha-nok-aen", note: "ออกตีห้าพร้อมไฟฉาย ทะเลหมอกหนามาก", spent: 0 },
        { place: "wang-kwang-food-stalls", note: "ข้าวต้มเช้า + กาแฟ", spent: 100 },
        { place: "pha-lom-sak", note: "เดินผ่านป่าเมเปิ้ลและน้ำตกเพ็ญพบใหม่ ถึงผาหล่มสักก่อนพระอาทิตย์ตก", spent: 0 },
        { place: "wang-kwang-campground", note: "คืนที่สอง หนาวกว่าคืนแรก", spent: 450 },
      ],
      [
        { place: "wang-kwang-food-stalls", note: "มื้อเช้าก่อนลง", spent: 120 },
        { place: "phu-kradueng-national-park", note: "เริ่มลงเขา 8 โมง ถึงล่าง 11 โมงครึ่ง ขาสั่นแต่ฟินมาก", spent: 0 },
      ],
    ],
  },
  {
    slug: "chiang-mai-cafe-mae-kampong-3d2n",
    authorKey: "fern",
    title: "เชียงใหม่สายคาเฟ่ & แม่กำปอง 3 วัน 2 คืน",
    primaryProvinceSlug: "chiang-mai",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "โรงแรมราชมรรคา (คืนแรก) + โฮมสเตย์ชุมชนแม่กำปอง (คืนที่สอง)",
    accommodationCost: 5600,
    totalBudget: 9800,
    budgetBreakdown: { stay: 5600, food: 1800, transport: 1600, activities: 200, other: 600 },
    summaryReview:
      "ทริปเน้นกาแฟดีและอากาศเย็น วันแรกไหว้พระดอยสุเทพแต่เช้าแล้วลงมาเดินนิมมานฯ วันที่สองเหมารถแดงขึ้นแม่กำปอง นอนโฮมสเตย์ของชาวบ้าน ได้กินอาหารเหนือฝีมือแม่เจ้าของบ้าน เช้ามาหมอกลงเต็มหมู่บ้าน วันสุดท้ายเดินเมืองเก่า กินเฮือนเพ็ญ แล้วปิดทริปที่ถนนคนเดินวันอาทิตย์ (งบนี้ต่อคน ไม่รวมตั๋วเครื่องบิน)",
    publishedDaysAgo: 3,
    days: [
      [
        { place: "wat-phra-that-doi-suthep", note: "ขึ้นรถแดงจากหน้า มช. ไปกลับคนละ 100", spent: 130 },
        { place: "ristr8to-nimman", note: "ลาเต้ซิกเนเจอร์ ฟองนมเนียนมาก", spent: 140 },
        { place: "nimmanhaemin-road", note: "เดินเล่นซอย 9 ซื้อเสื้อผ้ามือทำ", spent: 450 },
        { place: "khao-soi-lamduan-faham", note: "ข้าวซอยไก่ + ขนมจีนน้ำเงี้ยว", spent: 120 },
        { place: "rachamankha-hotel", note: "ห้องสวย เงียบมาก เดินไปวัดพระสิงห์ได้", spent: 4800 },
      ],
      [
        { place: "akha-ama-coffee-phrasingh", note: "กาแฟก่อนขึ้นดอย", spent: 120 },
        { place: "mae-kampong-village", note: "เหมารถแดงขึ้นไปพร้อมเพื่อน 4 คน หารคนละ 400", spent: 400 },
        { place: "mae-kampong-homestay", note: "รวมอาหารเย็นและเช้า", spent: 800 },
      ],
      [
        { place: "wat-chedi-luang", note: "ค่าเข้าชม 40", spent: 40 },
        { place: "huen-phen", note: "แกงฮังเล น้ำพริกหนุ่ม แคบหมู", spent: 280 },
        { place: "chiang-mai-sunday-walking-street", note: "ของฝาก + ขนม", spent: 400 },
      ],
    ],
  },
  {
    slug: "krabi-railay-talay-waek-4d3n",
    authorKey: "beam",
    title: "กระบี่–ไร่เลย์ ทะเลแหวก 4 วัน 3 คืน",
    primaryProvinceSlug: "krabi",
    daysCount: 4,
    nightsCount: 3,
    accommodationName: "แซนด์ซี รีสอร์ต ไร่เลย์ (หารห้อง 2 คน)",
    accommodationCost: 5700,
    totalBudget: 12600,
    budgetBreakdown: { stay: 5700, food: 2600, transport: 2400, activities: 1600, other: 300 },
    summaryReview:
      "ไปเดือนกุมภาพันธ์ ทะเลเรียบน้ำใสมาก วันแรกขึ้นวัดถ้ำเสือ 1,260 ขั้น เหนื่อยแต่วิวสุดยอด ย้ายไปไร่เลย์ด้วยเรือหางยาวจากอ่าวนาง พักติดหาดเดินลงทะเลได้เลย ทัวร์ 4 เกาะจังหวะน้ำลงได้เดินบนทะเลแหวกพอดี วันสุดท้ายแวะสระมรกตก่อนไปสนามบิน น้ำเย็นใสสีเขียวจริง (งบนี้ต่อคน)",
    publishedDaysAgo: 10,
    days: [
      [
        { place: "wat-tham-suea-krabi", note: "ไปตอนเช้ามืด อากาศยังไม่ร้อน", spent: 0 },
        { place: "ao-nang-beach", note: "เดินเล่นริมหาด รอเรือไปไร่เลย์", spent: 0 },
        { place: "krabi-town-night-market", note: "ข้าวยำปักษ์ใต้ + โรตี", spent: 200 },
      ],
      [
        { place: "railay-beach", note: "เรือหางยาวจากอ่าวนาง 100 บาท", spent: 100 },
        { place: "phra-nang-cave-beach", note: "ทรายละเอียดที่สุดในทริป", spent: 0 },
        { place: "sand-sea-resort-railay", note: "คืนแรก (หารห้อง)", spent: 1900 },
      ],
      [
        { place: "talay-waek", note: "ทัวร์ 4 เกาะเรือหางยาว รวมค่าอุทยาน", spent: 1200 },
        { place: "sand-sea-resort-railay", note: "คืนที่สอง", spent: 1900 },
      ],
      [
        { place: "emerald-pool-krabi", note: "เหมารถตู้ครึ่งวัน หารกัน", spent: 600 },
      ],
    ],
  },
  {
    slug: "ayutthaya-one-day-temples-river-prawn",
    authorKey: "mint",
    title: "อยุธยา One Day Trip ไหว้พระ กินกุ้งเผา",
    primaryProvinceSlug: "ayutthaya",
    daysCount: 1,
    nightsCount: 0,
    accommodationName: null,
    accommodationCost: null,
    totalBudget: 1400,
    budgetBreakdown: { stay: 0, food: 770, transport: 350, activities: 170, other: 110 },
    summaryReview:
      "นั่งรถไฟจากหัวลำโพงตั้งแต่เช้า ถึงอยุธยาเช่าจักรยานคันละ 50 บาทปั่นไล่วัด เริ่มที่วัดใหญ่ชัยมงคล ต่อวัดมหาธาตุดูเศียรพระในรากไม้ แล้ววัดพระศรีสรรเพชญ์ มื้อกลางวันกุ้งแม่น้ำเผาตัวใหญ่มันเยิ้มที่แพริมน้ำ ปิดท้ายพระอาทิตย์ตกที่วัดไชยวัฒนาราม ซื้อโรตีสายไหมกลับบ้าน (งบนี้ต่อคน)",
    publishedDaysAgo: 2,
    days: [
      [
        { place: "wat-yai-chai-mongkhon", note: "ไหว้พระขอพรช่วงเช้า คนยังน้อย", spent: 20 },
        { place: "wat-mahathat-ayutthaya", note: "เศียรพระในรากไม้ ห้ามยืนสูงกว่าเศียร", spent: 50 },
        { place: "wat-phra-si-sanphet", note: "เจดีย์สามองค์ ถ่ายรูปสวยมาก", spent: 50 },
        { place: "pae-krung-kao", note: "กุ้งแม่น้ำเผา 2 ตัว + ต้มยำ หาร 2", spent: 650 },
        { place: "wat-chaiwatthanaram", note: "รอพระอาทิตย์ตก แสงส้มส่องปรางค์", spent: 50 },
        { place: "roti-saimai-bang-pia", note: "ของฝาก 1 ห่อใหญ่", spent: 120 },
      ],
    ],
  },
  {
    slug: "phuket-old-town-andaman-3d2n",
    authorKey: "jay",
    title: "ภูเก็ตเมืองเก่า + ทะเลฝั่งใต้ 3 วัน 2 คืน",
    primaryProvinceSlug: "phuket",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "โฮสเทลย่านเมืองเก่าภูเก็ต",
    accommodationCost: 1600,
    totalBudget: 6200,
    budgetBreakdown: { stay: 1600, food: 1900, transport: 1800, activities: 500, other: 400 },
    summaryReview:
      "ภูเก็ตไม่ได้มีแค่ทะเล วันแรกเดินเมืองเก่า ตึกชิโน-โปรตุกีสสวยทุกมุม กินอาหารพื้นเมืองที่วันชุน แกงปูใบชะพลูอร่อยมาก วันที่สองเช่ามอเตอร์ไซค์ขึ้นพระใหญ่ ลงเล่นน้ำหาดกะตะ แล้วไปรอพระอาทิตย์ตกที่แหลมพรหมเทพ คนเยอะแต่สวยคุ้ม วันสุดท้ายกินตู้กับข้าวแล้วไปเดินป่าตองก่อนกลับ (งบนี้ต่อคน)",
    publishedDaysAgo: 14,
    days: [
      [
        { place: "phuket-old-town", note: "เดินถนนถลาง–ซอยรมณีย์ ช่วงเย็นแสงสวย", spent: 150 },
        { place: "one-chun-phuket", note: "แกงปูใบชะพลู หมูฮ้อง", spent: 450 },
      ],
      [
        { place: "big-buddha-phuket", note: "เช่ามอไซค์วันละ 300", spent: 300 },
        { place: "kata-beach", note: "ร่ม + เตียง 200", spent: 200 },
        { place: "promthep-cape", note: "มาก่อน 5 โมงครึ่งเพื่อได้ที่ยืนดี", spent: 0 },
      ],
      [
        { place: "tu-kab-khao-phuket", note: "น้ำพริกกุ้งเสียบ ผัดสะตอ", spent: 400 },
        { place: "patong-beach", note: "เดินเล่น ซื้อของฝาก", spent: 300 },
      ],
    ],
  },
  {
    slug: "chiang-rai-white-blue-black-phu-chi-fa-3d2n",
    authorKey: "nok",
    title: "เชียงราย วัดขาว วัดฟ้า บ้านดำ และทะเลหมอกภูชี้ฟ้า 3 วัน 2 คืน",
    primaryProvinceSlug: "chiang-rai",
    daysCount: 3,
    nightsCount: 2,
    accommodationName: "โรงแรมในตัวเมืองเชียงราย + โฮมสเตย์ภูชี้ฟ้า",
    accommodationCost: 1800,
    totalBudget: 6400,
    budgetBreakdown: { stay: 1800, food: 1500, transport: 2200, activities: 400, other: 500 },
    summaryReview:
      "วันแรกไล่สามที่ดังของเชียงราย วัดขาวไปเช้า ๆ คนยังน้อย วัดร่องเสือเต้นสีน้ำเงินสวยมาก ส่วนบ้านดำให้อารมณ์ลึกลับต่างจากสองวัดแรกสุด ๆ วันที่สองแวะไร่ชาฉุยฟงแล้วขับรถขึ้นภูชี้ฟ้า นอนโฮมสเตย์ม้ง ตื่นตีสี่ครึ่งเดินขึ้นยอดดูทะเลหมอก เป็นทะเลหมอกที่สวยที่สุดที่เคยเห็น (งบนี้ต่อคน รวมเช่ารถหารสองคน)",
    publishedDaysAgo: 21,
    days: [
      [
        { place: "wat-rong-khun", note: "ค่าเข้าชม 100 บาท", spent: 100 },
        { place: "wat-rong-suea-ten", note: "เข้าฟรี มีกาแฟหน้าวัด", spent: 60 },
        { place: "baan-dam-museum", note: "ค่าเข้าชม 80", spent: 80 },
      ],
      [
        { place: "choui-fong-tea-plantation", note: "ชาเขียวเย็น + เค้กชาเขียว", spent: 220 },
      ],
      [
        { place: "phu-chi-fa", note: "เดินขึ้นจากลานจอดรถ 30 นาที ทะเลหมอกเต็ม", spent: 0 },
      ],
    ],
  },
  {
    slug: "kanchanaburi-erawan-river-kwai-2d1n",
    authorKey: "beam",
    title: "กาญจนบุรี เอราวัณ–สะพานข้ามแม่น้ำแคว 2 วัน 1 คืน นอนแพ",
    primaryProvinceSlug: "kanchanaburi",
    daysCount: 2,
    nightsCount: 1,
    accommodationName: "เดอะ โฟลตเฮาส์ ริเวอร์แคว (หารห้อง 2 คน)",
    accommodationCost: 3500,
    totalBudget: 5800,
    budgetBreakdown: { stay: 3500, food: 1100, transport: 900, activities: 100, other: 200 },
    summaryReview:
      "ทริปใกล้กรุงที่ได้ทั้งประวัติศาสตร์และธรรมชาติ วันแรกเดินสะพานข้ามแม่น้ำแคว กินข้าวริมน้ำ แล้วนั่งเรือเข้าแพที่พัก กลางคืนเงียบจนได้ยินแต่เสียงน้ำ วันที่สองไปเอราวัณแต่เช้า เดินถึงชั้น 7 เล่นน้ำกับปลาพลวง ขากลับแวะน้ำตกไทรโยคน้อย (งบนี้ต่อคน)",
    publishedDaysAgo: 30,
    days: [
      [
        { place: "river-kwai-bridge", note: "เดินข้ามสะพานตอนเช้า", spent: 0 },
        { place: "keeree-tara-restaurant", note: "ปลาแม่น้ำทอดกระเทียม", spent: 450 },
        { place: "floathouse-river-kwai", note: "รวมอาหารเย็นและเช้าบนแพ", spent: 3500 },
      ],
      [
        { place: "erawan-national-park", note: "ค่าเข้าอุทยานคนไทย 100 (รวมฝากของ)", spent: 100 },
        { place: "sai-yok-noi-waterfall", note: "แวะถ่ายรูปขากลับ", spent: 0 },
      ],
    ],
  },
];

/** Real like rows (who liked what). Counters are derived from these. */
export const SEED_PLACE_LIKES: Record<string, string[]> = {
  nok: ["phu-kradueng-national-park", "pha-lom-sak", "phu-chi-fa", "doi-inthanon-national-park", "khao-yai-national-park", "erawan-national-park"],
  fern: ["ristr8to-nimman", "akha-ama-coffee-phrasingh", "mae-kampong-village", "wat-phra-that-doi-suthep", "choui-fong-tea-plantation", "mother-roaster-talat-noi"],
  beam: ["railay-beach", "talay-waek", "ko-lipe", "similan-islands", "erawan-national-park", "wat-tham-suea-krabi"],
  mint: ["wat-mahathat-ayutthaya", "wat-chaiwatthanaram", "pae-krung-kao", "wat-arun", "wat-phra-kaew", "amphawa-floating-market"],
  jay: ["phuket-old-town", "one-chun-phuket", "promthep-cape", "railay-beach", "wat-rong-khun", "chatuchak-weekend-market"],
};

export const SEED_TRIP_LIKES: Record<string, string[]> = {
  nok: ["chiang-mai-cafe-mae-kampong-3d2n", "krabi-railay-talay-waek-4d3n"],
  fern: ["phu-kradueng-3d2n-maple", "ayutthaya-one-day-temples-river-prawn", "chiang-rai-white-blue-black-phu-chi-fa-3d2n"],
  beam: ["phu-kradueng-3d2n-maple", "phuket-old-town-andaman-3d2n"],
  mint: ["phu-kradueng-3d2n-maple", "chiang-mai-cafe-mae-kampong-3d2n", "krabi-railay-talay-waek-4d3n"],
  jay: ["ayutthaya-one-day-temples-river-prawn", "kanchanaburi-erawan-river-kwai-2d1n", "chiang-mai-cafe-mae-kampong-3d2n"],
};

/** Real clones: these members copied a public log into their own private planner. */
export const SEED_CLONES: { authorKey: string; sourceSlug: string }[] = [
  { authorKey: "mint", sourceSlug: "phu-kradueng-3d2n-maple" },
  { authorKey: "jay", sourceSlug: "phu-kradueng-3d2n-maple" },
  { authorKey: "nok", sourceSlug: "krabi-railay-talay-waek-4d3n" },
];
