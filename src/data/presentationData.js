import bg1Webp from "../assets/optimized/1.webp";
import bg1Jpg from "../assets/optimized/1.jpg";
import bg2Webp from "../assets/optimized/2.webp";
import bg2Jpg from "../assets/optimized/2.jpg";
import bg3Webp from "../assets/optimized/3.webp";
import bg3Jpg from "../assets/optimized/3.jpg";
import bg4Webp from "../assets/optimized/4.webp";
import bg4Jpg from "../assets/optimized/4.jpg";
import bg5Webp from "../assets/optimized/5.webp";
import bg5Jpg from "../assets/optimized/5.jpg";
import bg6Webp from "../assets/optimized/6.webp";
import bg6Jpg from "../assets/optimized/6.jpg";
import bg7Webp from "../assets/optimized/7.webp";
import bg7Jpg from "../assets/optimized/7.jpg";
import bg8Webp from "../assets/optimized/8.webp";
import bg8Jpg from "../assets/optimized/8.jpg";
import bg9Webp from "../assets/optimized/9.webp";
import bg9Jpg from "../assets/optimized/9.jpg";
import bg10Webp from "../assets/optimized/10.webp";
import bg10Jpg from "../assets/optimized/10.jpg";
import bg11Webp from "../assets/optimized/11.webp";
import bg11Jpg from "../assets/optimized/11.jpg";
import bg12Webp from "../assets/optimized/12.webp";
import bg12Jpg from "../assets/optimized/12.jpg";
import logoWebp from "../assets/optimized/logo.webp";
import logoPng from "../assets/optimized/logo.png";

export const LOGO_ASSET = {
  webp: logoWebp,
  fallback: logoPng,
};

export const INITIAL_XIII_MEMBERS = [
  "ماريو جرجس",
  "فيرو اشرف",
  "جورج موسي",
  "ابانوب اسامة",
  "مايكل نبيل",
  "افرايم نبيل",
  "كيرلس عزت",
  "ابانوب فتحي",
  "عبدالله فتحي",
  "ميرهان غبريال",
  "توماس اشرف",
  "جون حنا",
  "مادونا هاني",
  "مينا رزق",
  "يوسف فوكية",
  "بولا عصام",
  "عادل عيد",
  "مارينا ميخائيل",
  "ابانوب جرجس",
  "كيرلس نان",
];

export const MEDIA_TRACKS = [
  {
    id: "video",
    en: "VIDEO",
    ar: "فيديو",
    desc: "لقطات الأنشطة والمعسكرات",
    icon: "🎬",
  },
  {
    id: "photo",
    en: "PHOTO",
    ar: "تصوير فوتوغرافي",
    desc: "كاميرات وإضاءة وكادرات",
    icon: "📸",
  },
  {
    id: "edit",
    en: "EDIT",
    ar: "معالجة وتعديل",
    desc: "تنقية وألوان وريتوتش",
    icon: "✨",
  },
  {
    id: "graphic",
    en: "GRAPHIC DESIGNER",
    ar: "تصميم جرافيك",
    desc: "بوسترات وهوية وسوشيال ميديا",
    icon: "🎨",
  },
  {
    id: "editor",
    en: "VIDEO EDITOR",
    ar: "مونتاج فيديو",
    desc: "قص ودمج وصوت وتلوين",
    icon: "🎞️",
  },
  {
    id: "drone",
    en: "DRONE",
    ar: "تصوير درون",
    desc: "لقطات سينمائية من فوق",
    icon: "🚁",
  },
];

export const SLIDES_META = [
  { id: 0, label: "00 الدخول", bg: null },
  { id: 1, label: "01 البداية", bg: { webp: bg1Webp, fallback: bg1Jpg } },
  { id: 2, label: "02 الهيكل", bg: { webp: bg3Webp, fallback: bg3Jpg } },
  { id: 3, label: "03 Impact X 5", bg: { webp: bg4Webp, fallback: bg4Jpg } },
  { id: 4, label: "04 الآية", bg: { webp: bg2Webp, fallback: bg2Jpg } },
  { id: 5, label: "05 التخصصات", bg: { webp: bg5Webp, fallback: bg5Jpg } },
  { id: 6, label: "06 TOP LEADER", bg: { webp: bg7Webp, fallback: bg7Jpg } },
  { id: 7, label: "07 XIII", bg: { webp: bg6Webp, fallback: bg6Jpg } },
  { id: 8, label: "08 XVIII", bg: { webp: bg8Webp, fallback: bg8Jpg } },
  { id: 9, label: "09 IX", bg: { webp: bg9Webp, fallback: bg9Jpg } },
  { id: 10, label: "10 II", bg: { webp: bg10Webp, fallback: bg10Jpg } },
  { id: 11, label: "11 XIV", bg: { webp: bg11Webp, fallback: bg11Jpg } },
  { id: 12, label: "12 PODCAST", bg: null },
  { id: 13, label: "13 الختام", bg: { webp: bg12Webp, fallback: bg12Jpg } },
];

export const INITIAL_TEAMS = [
  {
    id: "xiii",
    slideNumber: 7,
    storageKey: "a3lmy100_team_xiii_v1",
    teamName: "impact • XIII",
    mode: "single_leader",
    leader: "يؤانا طارق",
    leftLeader: "",
    rightLeader: "",
    placeholderSlots: 0,
    displayOrder: 1,
    members: INITIAL_XIII_MEMBERS.map((name, index) => ({
      id: `seed-xiii-${index + 1}`,
      name,
      role: "",
      order: index + 1,
    })),
  },
  {
    id: "xviii",
    slideNumber: 8,
    storageKey: "a3lmy100_team_xviii_v1",
    teamName: "IMPACT XVIII",
    mode: "dual_x",
    leader: "",
    leftLeader: "فادي كمال",
    rightLeader: "مرثا نعمت الله",
    placeholderSlots: 15,
    displayOrder: 2,
    members: [],
  },
  {
    id: "ix",
    slideNumber: 9,
    storageKey: "a3lmy100_team_ix_v1",
    teamName: "IMPACT IX",
    mode: "dual_x",
    leader: "",
    leftLeader: "مادونا هاني",
    rightLeader: "مايكل إكرامي",
    placeholderSlots: 15,
    displayOrder: 3,
    members: [],
  },
  {
    id: "ii",
    slideNumber: 10,
    storageKey: "a3lmy100_team_ii_v1",
    teamName: "IMPACT II",
    mode: "dual_x",
    leader: "",
    leftLeader: "فيرو اشرف",
    rightLeader: "يوسف ممدوح",
    placeholderSlots: 15,
    displayOrder: 4,
    members: [],
  },
  {
    id: "xiv",
    slideNumber: 11,
    storageKey: "a3lmy100_team_xiv_v1",
    teamName: "IMPACT XIV",
    mode: "dual_x",
    leader: "",
    leftLeader: "يوسف فوكية",
    rightLeader: "بولا رأفت",
    placeholderSlots: 15,
    displayOrder: 5,
    members: [],
  },
];

export const TEAM_BY_SLIDE = Object.fromEntries(
  INITIAL_TEAMS.map((team) => [team.slideNumber, team])
);
