import { count } from 'drizzle-orm';
import { ensureSchema } from './ensure-schema.ts';
import { db } from './index.ts';
import {
  advertisements,
  categories,
  channels,
  mediaContent,
  notifications,
  platformSettings,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

function makeChannelLogoSvg(abbr: string, accentHex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="22" fill="#0B1220"/><rect x="4" y="4" width="112" height="112" rx="18" fill="none" stroke="${accentHex}" stroke-width="3" stroke-opacity="0.75"/><text x="60" y="69" font-family="Arial,sans-serif" font-weight="800" font-size="30" fill="#F8FAFC" text-anchor="middle" letter-spacing="1">${abbr}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Authorized open-license HLS & MPEG-DASH broadcast test streams
const AUTHORIZED_HLS_STREAMS = [
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8',
  'https://storage.googleapis.com/shaka-demo-assets/sintel-hls/hls.m3u8',
];

const AUTHORIZED_DASH_STREAMS = [
  'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd',
  'https://storage.googleapis.com/shaka-demo-assets/angel-one/dash.mpd',
];

const CATEGORY_SEED = [
  {
    slug: 'football',
    nameEn: 'Football',
    nameAr: 'كرة القدم',
    descriptionEn: 'Premier leagues, continental championships, and Arabic derby broadcasts.',
    descriptionAr: 'الدوريات الكبرى والبطولات القارية ومباريات الديربي العربية والعالمية.',
    imageUrl: '/src/assets/images/hero_football_stadium_1797501701552.jpg',
    sortOrder: 1,
  },
  {
    slug: 'basketball',
    nameEn: 'Basketball',
    nameAr: 'كرة السلة',
    descriptionEn: 'Pro court action, EuroLeague playoffs, and Arab club championships.',
    descriptionAr: 'منافسات كرة السلة الاحترافية والبطولات الأوروبية والعربية.',
    imageUrl: '/src/assets/images/cat_basketball_arena_1797501701726.jpg',
    sortOrder: 2,
  },
  {
    slug: 'tennis',
    nameEn: 'Tennis',
    nameAr: 'التنس',
    descriptionEn: 'Grand Slam center court feeds, ATP & WTA tour coverage.',
    descriptionAr: 'تغطية بطولات الجراند سلام وجولات المحترفين والمحترفات.',
    imageUrl: '/src/assets/images/cat_tennis_championship_1797501702578.jpg',
    sortOrder: 3,
  },
  {
    slug: 'motorsport',
    nameEn: 'Motorsport',
    nameAr: 'رياضة المحركات',
    descriptionEn: 'Night circuit Grand Prix, endurance racing, and desert rally stages.',
    descriptionAr: 'سباقات الجائزة الكبرى الليلية وبطولات التحمل والراليات الصحراوية.',
    imageUrl: '/src/assets/images/hero_motorsport_circuit_1797501701472.jpg',
    sortOrder: 4,
  },
  {
    slug: 'volleyball',
    nameEn: 'Volleyball',
    nameAr: 'الكرة الطائرة',
    descriptionEn: 'World championship indoor sets and beach tour finals.',
    descriptionAr: 'بطولات العالم للكرة الطائرة داخل الصالات ونهائيات الكرة الشاطئية.',
    imageUrl: '/src/assets/images/cat_volleyball_court_1797501704683.jpg',
    sortOrder: 5,
  },
  {
    slug: 'combat-sports',
    nameEn: 'Combat Sports',
    nameAr: 'الرياضات القتالية',
    descriptionEn: 'Championship boxing nights, MMA fight cards, and martial arts.',
    descriptionAr: 'أمسيات الملاكمة العالمية ونزالات الفنون القتالية المختلطة.',
    imageUrl: '/src/assets/images/cat_combat_boxing_1797501702611.jpg',
    sortOrder: 6,
  },
  {
    slug: 'other-sports',
    nameEn: 'Other Sports',
    nameAr: 'رياضات أخرى',
    descriptionEn: 'Athletics, swimming, cycling, equestrian, and Olympic disciplines.',
    descriptionAr: 'ألعاب القوى والسباحة والدراجات والفروسية والرياضات الأولمبية.',
    imageUrl: '/src/assets/images/hero_football_stadium_1797501701552.jpg',
    sortOrder: 7,
  },
];

interface RawChannelSpec {
  slug: string;
  abbr: string;
  accent: string;
  nameEn: string;
  nameAr: string;
  catSlug: string;
  country: string;
  language: 'ar' | 'en' | 'multi';
  format: 'hls' | 'dash';
  quality: string;
  isLive: boolean;
  isActive: boolean;
  isFeatured: boolean;
  views: number;
}

const CHANNEL_SPECS: RawChannelSpec[] = [
  // Football (16 channels)
  { slug: 'csports-1-hd', abbr: 'CS1', accent: '#10B981', nameEn: 'CSPORTS 1 Premium', nameAr: 'CSPORTS 1 بريميوم', catSlug: 'football', country: 'SA', language: 'ar', format: 'hls', quality: '4K UHD', isLive: true, isActive: true, isFeatured: true, views: 284500 },
  { slug: 'csports-2-hd', abbr: 'CS2', accent: '#10B981', nameEn: 'CSPORTS 2 Football', nameAr: 'CSPORTS 2 كرة القدم', catSlug: 'football', country: 'AE', language: 'ar', format: 'dash', quality: '4K UHD', isLive: true, isActive: true, isFeatured: true, views: 241200 },
  { slug: 'csports-3-hd', abbr: 'CS3', accent: '#10B981', nameEn: 'CSPORTS 3 Champions', nameAr: 'CSPORTS 3 الأبطال', catSlug: 'football', country: 'QA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: true, views: 198400 },
  { slug: 'csports-4-en', abbr: 'CS4', accent: '#3B82F6', nameEn: 'CSPORTS 4 English', nameAr: 'CSPORTS 4 الإنجليزية', catSlug: 'football', country: 'UK', language: 'en', format: 'hls', quality: '4K UHD', isLive: true, isActive: true, isFeatured: false, views: 175900 },
  { slug: 'arabia-pro-1', abbr: 'AP1', accent: '#059669', nameEn: 'Arabia Pro League 1', nameAr: 'دوري المحترفين العربي 1', catSlug: 'football', country: 'SA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: true, views: 229100 },
  { slug: 'arabia-pro-2', abbr: 'AP2', accent: '#059669', nameEn: 'Arabia Pro League 2', nameAr: 'دوري المحترفين العربي 2', catSlug: 'football', country: 'SA', language: 'ar', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 145800 },
  { slug: 'nile-arena-hd', abbr: 'NA1', accent: '#F59E0B', nameEn: 'Nile Arena Sport', nameAr: 'نيل أرينا الرياضية', catSlug: 'football', country: 'EG', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 189300 },
  { slug: 'maghreb-foot-hd', abbr: 'MGF', accent: '#EF4444', nameEn: 'Maghreb Foot HD', nameAr: 'المغرب فوت إتش دي', catSlug: 'football', country: 'MA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 132400 },
  { slug: 'gulf-cup-tv', abbr: 'GCT', accent: '#14B8A6', nameEn: 'Gulf Cup Channel', nameAr: 'قناة كأس الخليج', catSlug: 'football', country: 'KW', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 112000 },
  { slug: 'levant-sport-1', abbr: 'LVS', accent: '#0EA5E9', nameEn: 'Levant Football 1', nameAr: 'المشرق الرياضية 1', catSlug: 'football', country: 'JO', language: 'ar', format: 'hls', quality: '720p HD', isLive: true, isActive: true, isFeatured: false, views: 88900 },
  { slug: 'iberia-match-hd', abbr: 'IBM', accent: '#F97316', nameEn: 'Iberia Matchday HD', nameAr: 'إيبيريا ماتش داي', catSlug: 'football', country: 'ES', language: 'multi', format: 'dash', quality: '4K UHD', isLive: true, isActive: true, isFeatured: false, views: 164200 },
  { slug: 'albion-premier', abbr: 'ALB', accent: '#6366F1', nameEn: 'Albion Premier Live', nameAr: 'ألبيون بريمير لايف', catSlug: 'football', country: 'UK', language: 'en', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 158000 },
  { slug: 'calcio-diretta', abbr: 'CAL', accent: '#2563EB', nameEn: 'Calcio Arena HD', nameAr: 'كالتشيو أرينا', catSlug: 'football', country: 'IT', language: 'multi', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 118400 },
  { slug: 'bundes-turf', abbr: 'BND', accent: '#DC2626', nameEn: 'Bundesliga Turf HD', nameAr: 'بوندسليجا تيرف', catSlug: 'football', country: 'DE', language: 'en', format: 'dash', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 94200 },
  { slug: 'americas-copa', abbr: 'AMC', accent: '#EAB308', nameEn: 'Americas Copa Live', nameAr: 'كوبا أمريكا لايف', catSlug: 'football', country: 'BR', language: 'multi', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 109600 },
  { slug: 'csports-youth-fc', abbr: 'CSY', accent: '#22C55E', nameEn: 'CSPORTS Youth Academies', nameAr: 'CSPORTS للأكاديميات', catSlug: 'football', country: 'AE', language: 'ar', format: 'hls', quality: '720p HD', isLive: false, isActive: true, isFeatured: false, views: 41200 },

  // Basketball (7 channels)
  { slug: 'hoops-arabia-1', abbr: 'HPA', accent: '#F97316', nameEn: 'Hoops Arabia HD', nameAr: 'هوبس العربية إتش دي', catSlug: 'basketball', country: 'LB', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: true, views: 134000 },
  { slug: 'court-usa-pro', abbr: 'CUP', accent: '#EF4444', nameEn: 'Pro Court USA', nameAr: 'برو كورت أمريكا', catSlug: 'basketball', country: 'US', language: 'en', format: 'dash', quality: '4K UHD', isLive: true, isActive: true, isFeatured: false, views: 162300 },
  { slug: 'euro-hoops-tv', abbr: 'EHT', accent: '#3B82F6', nameEn: 'EuroHoops Live', nameAr: 'يورو هوبس مباشر', catSlug: 'basketball', country: 'ES', language: 'multi', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 92800 },
  { slug: 'csports-dunk', abbr: 'CSD', accent: '#EA580C', nameEn: 'CSPORTS Slam Arena', nameAr: 'CSPORTS سلام أرينا', catSlug: 'basketball', country: 'SA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 84100 },
  { slug: 'gulf-basket-hd', abbr: 'GLB', accent: '#F59E0B', nameEn: 'Gulf Basketball Net', nameAr: 'شبكة السلة الخليجية', catSlug: 'basketball', country: 'BH', language: 'ar', format: 'hls', quality: '720p HD', isLive: false, isActive: true, isFeatured: false, views: 49300 },
  { slug: '3x3-street-court', abbr: '3X3', accent: '#FB923C', nameEn: '3x3 World Tour TV', nameAr: 'جولة 3x3 العالمية', catSlug: 'basketball', country: 'FR', language: 'en', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 61500 },
  { slug: 'womens-hoops-hd', abbr: 'WBB', accent: '#EC4899', nameEn: 'Women Pro Basketball', nameAr: 'سلة المحترفات', catSlug: 'basketball', country: 'US', language: 'en', format: 'hls', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 38700 },

  // Tennis (6 channels)
  { slug: 'grand-slam-center', abbr: 'GSC', accent: '#0EA5E9', nameEn: 'Center Court Live', nameAr: 'الملعب الرئيسي للتنس', catSlug: 'tennis', country: 'UK', language: 'en', format: 'hls', quality: '4K UHD', isLive: true, isActive: true, isFeatured: true, views: 147800 },
  { slug: 'arab-tennis-open', abbr: 'ATO', accent: '#0284C7', nameEn: 'Arabia Tennis Open', nameAr: 'بطولة العرب للتنس', catSlug: 'tennis', country: 'AE', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 98500 },
  { slug: 'doha-court-1', abbr: 'DC1', accent: '#06B6D4', nameEn: 'Doha Court One', nameAr: 'ملعب الدوحة 1', catSlug: 'tennis', country: 'QA', language: 'ar', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 87400 },
  { slug: 'clay-masters-tv', abbr: 'CMT', accent: '#D97706', nameEn: 'Clay Masters Feed', nameAr: 'ماسترز الملاعب الترابية', catSlug: 'tennis', country: 'FR', language: 'multi', format: 'hls', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 67200 },
  { slug: 'wta-tour-ar', abbr: 'WTA', accent: '#8B5CF6', nameEn: 'Women Tennis Tour', nameAr: 'جولة محترفات التنس', catSlug: 'tennis', country: 'US', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 54900 },
  { slug: 'padel-arabia-hd', abbr: 'PDL', accent: '#10B981', nameEn: 'Padel Arabia Tour', nameAr: 'بادل العربية', catSlug: 'tennis', country: 'SA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 79300 },

  // Motorsport (7 channels)
  { slug: 'csports-gp-1', abbr: 'CGP', accent: '#DC2626', nameEn: 'CSPORTS Grand Prix 1', nameAr: 'CSPORTS الجائزة الكبرى 1', catSlug: 'motorsport', country: 'SA', language: 'ar', format: 'dash', quality: '4K UHD', isLive: true, isActive: true, isFeatured: true, views: 215400 },
  { slug: 'yas-circuit-live', abbr: 'YAS', accent: '#EF4444', nameEn: 'Yas Night Circuit', nameAr: 'حلبة ياس الليلية', catSlug: 'motorsport', country: 'AE', language: 'ar', format: 'hls', quality: '4K UHD', isLive: true, isActive: true, isFeatured: false, views: 141200 },
  { slug: 'pitlane-onboard', abbr: 'PIT', accent: '#F43F5E', nameEn: 'Pitlane Telemetry Cam', nameAr: 'كاميرا الحظائر المباشرة', catSlug: 'motorsport', country: 'UK', language: 'en', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 96300 },
  { slug: 'desert-rally-hd', abbr: 'DRH', accent: '#D97706', nameEn: 'Desert Rally Raid', nameAr: 'رالي الصحراء الدولي', catSlug: 'motorsport', country: 'SA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 88700 },
  { slug: 'moto-track-pro', abbr: 'MTP', accent: '#B91C1C', nameEn: 'Moto Track World', nameAr: 'عالم سباقات الدراجات', catSlug: 'motorsport', country: 'IT', language: 'multi', format: 'hls', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 63800 },
  { slug: 'gt-endurance-24', abbr: 'GT2', accent: '#475569', nameEn: 'GT Endurance 24H', nameAr: 'سباقات التحمل 24 ساعة', catSlug: 'motorsport', country: 'DE', language: 'en', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 58900 },
  { slug: 'e-formula-live', abbr: 'EFL', accent: '#06B6D4', nameEn: 'Electric Street Racing', nameAr: 'سباقات الشوارع الكهربائية', catSlug: 'motorsport', country: 'UK', language: 'en', format: 'hls', quality: '1080p HD', isLive: false, isActive: false, isFeatured: false, views: 27400 },

  // Volleyball (4 channels)
  { slug: 'volley-arabia-1', abbr: 'VLA', accent: '#3B82F6', nameEn: 'Volley Arabia 1', nameAr: 'الطائرة العربية 1', catSlug: 'volleyball', country: 'EG', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 69500 },
  { slug: 'world-net-hd', abbr: 'WNH', accent: '#2563EB', nameEn: 'World Net Championship', nameAr: 'بطولة العالم للشبكة', catSlug: 'volleyball', country: 'BR', language: 'multi', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 54200 },
  { slug: 'beach-spike-tv', abbr: 'BST', accent: '#F59E0B', nameEn: 'Beach Spike Tour', nameAr: 'جولة الطائرة الشاطئية', catSlug: 'volleyball', country: 'QA', language: 'ar', format: 'hls', quality: '720p HD', isLive: false, isActive: true, isFeatured: false, views: 37600 },
  { slug: 'gulf-volley-cup', abbr: 'GVC', accent: '#10B981', nameEn: 'Gulf Volley Cup', nameAr: 'كأس الخليج للطائرة', catSlug: 'volleyball', country: 'OM', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 44100 },

  // Combat Sports (5 channels)
  { slug: 'csports-fight-night', abbr: 'CFN', accent: '#E11D48', nameEn: 'CSPORTS Fight Night', nameAr: 'CSPORTS ليلة النزالات', catSlug: 'combat-sports', country: 'SA', language: 'ar', format: 'hls', quality: '4K UHD', isLive: true, isActive: true, isFeatured: true, views: 192300 },
  { slug: 'ring-kings-boxing', abbr: 'RKB', accent: '#BE123C', nameEn: 'Ring Kings Boxing', nameAr: 'ملوك الحلبة للملاكمة', catSlug: 'combat-sports', country: 'UK', language: 'en', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 121800 },
  { slug: 'abu-dhabi-mma', abbr: 'ADM', accent: '#9F1239', nameEn: 'Abu Dhabi MMA Arena', nameAr: 'أبوظبي للفنون القتالية', catSlug: 'combat-sports', country: 'AE', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 138900 },
  { slug: 'martial-arts-asia', abbr: 'MAA', accent: '#F43F5E', nameEn: 'Martial Arts Pro', nameAr: 'فنون القتال الآسيوية', catSlug: 'combat-sports', country: 'JP', language: 'multi', format: 'hls', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 48200 },
  { slug: 'olympic-judo-mat', abbr: 'OJM', accent: '#64748B', nameEn: 'Judo & Wrestling Mat', nameAr: 'الجودو والمصارعة الحرة', catSlug: 'combat-sports', country: 'FR', language: 'multi', format: 'hls', quality: '720p HD', isLive: false, isActive: false, isFeatured: false, views: 22900 },

  // Other Sports (5 channels -> Total = 50 channels!)
  { slug: 'equestrian-arabia', abbr: 'EQR', accent: '#B45309', nameEn: 'Arabian Equestrian HD', nameAr: 'الفروسية العربية', catSlug: 'other-sports', country: 'SA', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 74500 },
  { slug: 'athletics-diamond', abbr: 'ATD', accent: '#0EA5E9', nameEn: 'Track & Field Diamond', nameAr: 'الدوري الماسي لألعاب القوى', catSlug: 'other-sports', country: 'QA', language: 'multi', format: 'dash', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 68100 },
  { slug: 'aquatics-world-tv', abbr: 'AQT', accent: '#0284C7', nameEn: 'World Aquatics Live', nameAr: 'السباحة والغطس العالمي', catSlug: 'other-sports', country: 'AE', language: 'en', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: false, views: 52300 },
  { slug: 'cycling-peloton', abbr: 'CYC', accent: '#16A34A', nameEn: 'Grand Tour Cycling', nameAr: 'طواف الدراجات الكبرى', catSlug: 'other-sports', country: 'FR', language: 'en', format: 'hls', quality: '1080p HD', isLive: false, isActive: true, isFeatured: false, views: 43800 },
  { slug: 'csports-news-24', abbr: 'CSN', accent: '#10B981', nameEn: 'CSPORTS News 24/7', nameAr: 'CSPORTS الإخبارية 24/7', catSlug: 'other-sports', country: 'AE', language: 'ar', format: 'hls', quality: '1080p HD', isLive: true, isActive: true, isFeatured: true, views: 184600 },
];

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      await ensureSchema();
      const [{ value: catCount }] = await db.select({ value: count() }).from(categories);
      if (catCount > 0) return;

      const insertedCats = await db.insert(categories).values(CATEGORY_SEED).returning();
      const catBySlug = new Map(insertedCats.map((c) => [c.slug, c]));

      const channelRows = CHANNEL_SPECS.map((spec, idx) => {
        const cat = catBySlug.get(spec.catSlug)!;
        const streamUrl =
          spec.format === 'dash'
            ? AUTHORIZED_DASH_STREAMS[idx % AUTHORIZED_DASH_STREAMS.length]
            : AUTHORIZED_HLS_STREAMS[idx % AUTHORIZED_HLS_STREAMS.length];

        return {
          slug: spec.slug,
          nameEn: spec.nameEn,
          nameAr: spec.nameAr,
          descriptionEn: `Authorized ${spec.quality} ${spec.format.toUpperCase()} live broadcast covering premier ${cat.nameEn.toLowerCase()} competitions with adaptive bitrate delivery.`,
          descriptionAr: `بث مباشر مرخص بجودة ${spec.quality} لتغطية أبرز منافسات ${cat.nameAr} بتقنية التكيف التلقائي للجودة.`,
          logoUrl: makeChannelLogoSvg(spec.abbr, spec.accent),
          thumbnailUrl: cat.imageUrl,
          categoryId: cat.id,
          country: spec.country,
          language: spec.language,
          streamUrl,
          streamFormat: spec.format,
          drmType: 'none',
          qualityLabel: spec.quality,
          isLive: spec.isLive,
          isActive: spec.isActive,
          isFeatured: spec.isFeatured,
          viewCount: spec.views,
          streamHealth: spec.isActive ? 'healthy' : 'offline',
          sourceProvider: idx % 3 === 0 ? 'CSPORTS Licensed Feed API' : 'Authorized Studio Broadcast',
        };
      });

      const insertedChannels = await db.insert(channels).values(channelRows).returning();
      const chBySlug = new Map(insertedChannels.map((c) => [c.slug, c]));

      // Seed 12 Replays & Highlights
      const contentSeed = [
        {
          slug: 'riyadh-derby-full-replay',
          channelId: chBySlug.get('csports-1-hd')?.id ?? null,
          categoryId: catBySlug.get('football')!.id,
          contentType: 'replay',
          titleEn: 'Riyadh Championship Derby – Full Match Replay',
          titleAr: 'ديربي الرياض الكبير – إعادة المباراة كاملة',
          descriptionEn: 'Complete 90-minute broadcast replay with Arabic and English commentary tracks.',
          descriptionAr: 'إعادة كاملة للمباراة بجودة عالية مع استوديو التحليل الكامل.',
          thumbnailUrl: catBySlug.get('football')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[0],
          streamFormat: 'hls',
          durationSeconds: 5640,
          qualityLabel: '4K UHD',
          isFeatured: true,
          viewCount: 94200,
        },
        {
          slug: 'desert-gp-final-laps-highlight',
          channelId: chBySlug.get('csports-gp-1')?.id ?? null,
          categoryId: catBySlug.get('motorsport')!.id,
          contentType: 'highlight',
          titleEn: 'Desert Night Grand Prix – Final 10 Laps Highlights',
          titleAr: 'جائزة الصحراء الليلية الكبرى – ملخص اللفات الأخيرة',
          descriptionEn: 'High-speed overtakes and pit strategy breakdown from the floodlit circuit finale.',
          descriptionAr: 'أبرز التجاوزات واستراتيجيات التوقف تحت الأضواء الكاشفة.',
          thumbnailUrl: catBySlug.get('motorsport')!.imageUrl,
          streamUrl: AUTHORIZED_DASH_STREAMS[0],
          streamFormat: 'dash',
          durationSeconds: 740,
          qualityLabel: '4K UHD',
          isFeatured: true,
          viewCount: 78500,
        },
        {
          slug: 'arabia-hoops-finals-game-5',
          channelId: chBySlug.get('hoops-arabia-1')?.id ?? null,
          categoryId: catBySlug.get('basketball')!.id,
          contentType: 'replay',
          titleEn: 'Arab Club Basketball Finals – Game 5 Full Replay',
          titleAr: 'نهائي الأندية العربية للسلة – المباراة الخامسة كاملة',
          descriptionEn: 'Overtime thriller decided in the final four seconds.',
          descriptionAr: 'مباراة مثيرة حسمت في الثواني الأربع الأخيرة من الوقت الإضافي.',
          thumbnailUrl: catBySlug.get('basketball')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[1],
          streamFormat: 'hls',
          durationSeconds: 4820,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 51300,
        },
        {
          slug: 'center-court-five-set-highlights',
          channelId: chBySlug.get('grand-slam-center')?.id ?? null,
          categoryId: catBySlug.get('tennis')!.id,
          contentType: 'highlight',
          titleEn: 'Center Court Semifinal – Best Rallies & Match Point',
          titleAr: 'نصف نهائي التنس – أجمل النقاط ونقطة الحسم',
          descriptionEn: 'Curated 12-minute rally showcase from the championship center court.',
          descriptionAr: 'ملخص لأقوى التبادلات الطويلة ونقطة حسم المواجهة.',
          thumbnailUrl: catBySlug.get('tennis')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[2],
          streamFormat: 'hls',
          durationSeconds: 720,
          qualityLabel: '4K UHD',
          isFeatured: true,
          viewCount: 64100,
        },
        {
          slug: 'heavyweight-title-bout-highlights',
          channelId: chBySlug.get('csports-fight-night')?.id ?? null,
          categoryId: catBySlug.get('combat-sports')!.id,
          contentType: 'highlight',
          titleEn: 'Riyadh Heavyweight Title Bout – Championship Highlights',
          titleAr: 'نزال الوزن الثقيل – ملخص جولات اللقب',
          descriptionEn: 'Every decisive exchange and scorecard breakdown from the main event.',
          descriptionAr: 'ملخص أبرز اللقطات والتحليل الفني للجولات الحاسمة.',
          thumbnailUrl: catBySlug.get('combat-sports')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[0],
          streamFormat: 'hls',
          durationSeconds: 615,
          qualityLabel: '4K UHD',
          isFeatured: true,
          viewCount: 112400,
        },
        {
          slug: 'world-volleyball-semifinal-replay',
          channelId: chBySlug.get('volley-arabia-1')?.id ?? null,
          categoryId: catBySlug.get('volleyball')!.id,
          contentType: 'replay',
          titleEn: 'International Volleyball Cup – Semifinal Replay',
          titleAr: 'كأس العالم للطائرة – إعادة نصف النهائي',
          descriptionEn: 'Full five-set international indoor clash.',
          descriptionAr: 'مباراة كاملة من خمسة أشواط مثيرة في الصالة المغطاة.',
          thumbnailUrl: catBySlug.get('volleyball')!.imageUrl,
          streamUrl: AUTHORIZED_DASH_STREAMS[1],
          streamFormat: 'dash',
          durationSeconds: 5100,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 34200,
        },
        {
          slug: 'champions-quarterfinal-goals-reel',
          channelId: chBySlug.get('csports-3-hd')?.id ?? null,
          categoryId: catBySlug.get('football')!.id,
          contentType: 'highlight',
          titleEn: 'Continental Quarterfinals – All Goals & Tactical Cam',
          titleAr: 'ربع النهائي القاري – جميع الأهداف واللقطات التكتيكية',
          descriptionEn: 'Every goal and multi-angle tactical replay from Tuesday night fixtures.',
          descriptionAr: 'ملخص شامل لجميع الأهداف والفرص الخطيرة من زوايا متعددة.',
          thumbnailUrl: catBySlug.get('football')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[1],
          streamFormat: 'hls',
          durationSeconds: 890,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 83900,
        },
        {
          slug: 'yas-qualifying-pole-lap',
          channelId: chBySlug.get('yas-circuit-live')?.id ?? null,
          categoryId: catBySlug.get('motorsport')!.id,
          contentType: 'highlight',
          titleEn: 'Yas Night Qualifying – Onboard Pole Lap',
          titleAr: 'التجارب التأهيلية في ياس – لفة الصدارة',
          descriptionEn: 'Unedited cockpit lap under the twilight floodlights.',
          descriptionAr: 'جولة كاملة من داخل قمرة القيادة في اللفة الأسرع.',
          thumbnailUrl: catBySlug.get('motorsport')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[2],
          streamFormat: 'hls',
          durationSeconds: 410,
          qualityLabel: '4K UHD',
          isFeatured: false,
          viewCount: 47200,
        },
        {
          slug: 'cairo-classic-full-replay',
          channelId: chBySlug.get('nile-arena-hd')?.id ?? null,
          categoryId: catBySlug.get('football')!.id,
          contentType: 'replay',
          titleEn: 'Cairo Classic Matchday – Full 90-Minute Replay',
          titleAr: 'كلاسيكو القاهرة – إعادة المباراة كاملة',
          descriptionEn: 'Complete match broadcast with post-match press conference.',
          descriptionAr: 'إعادة البث الكامل للمباراة مع المؤتمر الصحفي بعد اللقاء.',
          thumbnailUrl: catBySlug.get('football')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[0],
          streamFormat: 'hls',
          durationSeconds: 5820,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 71800,
        },
        {
          slug: 'abu-dhabi-mma-main-card-replay',
          channelId: chBySlug.get('abu-dhabi-mma')?.id ?? null,
          categoryId: catBySlug.get('combat-sports')!.id,
          contentType: 'replay',
          titleEn: 'Abu Dhabi Fight Card – Full Main Event Replay',
          titleAr: 'بطولة أبوظبي القتالية – إعادة الحدث الرئيسي',
          descriptionEn: 'Full championship five-round replay.',
          descriptionAr: 'إعادة كاملة للنزال الرئيسي من خمس جولات.',
          thumbnailUrl: catBySlug.get('combat-sports')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[1],
          streamFormat: 'hls',
          durationSeconds: 2400,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 59400,
        },
        {
          slug: 'doha-padel-finals-highlights',
          channelId: chBySlug.get('padel-arabia-hd')?.id ?? null,
          categoryId: catBySlug.get('tennis')!.id,
          contentType: 'highlight',
          titleEn: 'Doha Padel Major – Championship Point Highlights',
          titleAr: 'بطولة الدوحة للبادل – ملخص النهائي',
          descriptionEn: 'Top smashes and defensive saves from the championship court.',
          descriptionAr: 'أبرز اللقطات والضربات الساحقة في المباراة النهائية.',
          thumbnailUrl: catBySlug.get('tennis')!.imageUrl,
          streamUrl: AUTHORIZED_HLS_STREAMS[2],
          streamFormat: 'hls',
          durationSeconds: 530,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 38900,
        },
        {
          slug: 'diamond-track-100m-replay',
          channelId: chBySlug.get('athletics-diamond')?.id ?? null,
          categoryId: catBySlug.get('other-sports')!.id,
          contentType: 'highlight',
          titleEn: 'Diamond Track Meet – Sprint Finals Highlights',
          titleAr: 'الدوري الماسي – ملخص نهائيات السرعة',
          descriptionEn: 'Photo-finish sprint races and world-leading marks.',
          descriptionAr: 'ملخص سباقات السرعة والأرقام القياسية في الجولة.',
          thumbnailUrl: catBySlug.get('other-sports')!.imageUrl,
          streamUrl: AUTHORIZED_DASH_STREAMS[0],
          streamFormat: 'dash',
          durationSeconds: 480,
          qualityLabel: '1080p HD',
          isFeatured: false,
          viewCount: 29100,
        },
      ];

      await db.insert(mediaContent).values(contentSeed);

      await db.insert(platformSettings).values([
        { key: 'ads_enabled', value: 'false' },
        { key: 'require_email_verification', value: 'true' },
        { key: 'comment_auto_approve', value: 'true' },
        { key: 'licensed_api_endpoint', value: 'https://api.authorized-sports-feeds.example/v1/channels' },
      ]);

      await db.insert(advertisements).values([
        {
          titleEn: 'CSPORTS 4K Sports Pass Partner Showcase',
          titleAr: 'شريك البث الرياضي فائق الدقة CSPORTS',
          placement: 'sidebar_card',
          imageUrl: '/src/assets/images/hero_motorsport_circuit_1797501701472.jpg',
          targetUrl: '#live',
          providerName: 'CSPORTS Direct Sponsorship',
          isEnabled: false,
        },
      ]);

      await db.insert(notifications).values([
        {
          userId: null,
          type: 'platform',
          titleEn: 'Welcome to CSPORTS Broadcast Network',
          titleAr: 'مرحباً بكم في شبكة البث الرياضي CSPORTS',
          messageEn: '50 authorized live channels across 7 sports categories are now streaming in adaptive HD & 4K.',
          messageAr: '50 قناة رياضية مرخصة عبر 7 فئات متاحة الآن بالبث المباشر المتكيف حتى 4K.',
        },
        {
          userId: null,
          type: 'channel',
          titleEn: 'New 4K Motorsport & Football Feeds Live',
          titleAr: 'انطلاق قنوات 4K الجديدة لكرة القدم والمحركات',
          messageEn: 'CSPORTS 1 Premium and CSPORTS Grand Prix 1 now support multi-bitrate HLS & MPEG-DASH.',
          messageAr: 'قناتا CSPORTS 1 بريميوم والجائزة الكبرى تدعمان الآن البث المتكيف HLS و MPEG-DASH.',
        },
      ]);
    } catch (err) {
      seedPromise = null;
      console.error('Database seeding failed:', err);
      throw err;
    }
  })();

  return seedPromise;
}
