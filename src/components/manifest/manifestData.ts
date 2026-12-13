import {
  Award,
  Compass,
  Crown,
  Flame,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  DisciplineTaskItem,
  FinancialHubMarker,
  MoodOption,
  VisionCardItem,
} from './types';

export const SOVEREIGN_FINANCIAL_HUBS: FinancialHubMarker[] = [
  { id: 'bkk', name: 'Bangkok', lat: 13.7563, lng: 100.5018, primary: true },
  { id: 'zrh', name: 'Zurich', lat: 47.3769, lng: 8.5417 },
  { id: 'nyc', name: 'New York', lat: 40.7128, lng: -74.006 },
  { id: 'lon', name: 'London', lat: 51.5074, lng: -0.1278 },
  { id: 'tyo', name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
];

export const DEFAULT_AFFIRMATIONS: string[] = [
  'ความมั่งคั่งคือผลลัพธ์ของวินัยที่ชัดเจนและการลงมือทำอย่างเด็ดขาด',
  'ทุกการตัดสินใจในวันนี้ กำลังสร้างอาณาจักรและมาตรฐานชีวิตที่เหนือกว่า',
  'พลังงานที่นิ่ง สุขุม และทรงพลัง ดึงดูดโอกาสและพันธมิตรระดับสูงสุดเสมอ',
  'ฉันควบคุมเวลา กระแสเงินสด และทิศทางชีวิตด้วยระบบที่ไร้ข้อกังขา',
];

export const DEFAULT_VISION_CARDS: VisionCardItem[] = [
  {
    id: 'presence',
    tag: 'EXECUTIVE PRESENCE',
    title: 'ภาพลักษณ์ผู้นำระดับสูง',
    quote: 'สง่างาม สุขุม และน่าเชื่อถือในทุกห้องประชุมและทุกดีลที่ก้าวเข้าไป',
    metric: 'Aura Index · Top 1%',
    badge: 'มาตรฐานสูงสุด',
    surfaceGradient:
      'radial-gradient(130% 100% at 10% 0%, rgba(212, 175, 55, 0.22) 0%, rgba(19, 31, 56, 0.94) 48%, rgba(7, 11, 20, 0.99) 100%)',
    glowColor: 'rgba(212, 175, 55, 0.24)',
    icon: Shield,
  },
  {
    id: 'power',
    tag: 'DECISIVE POWER',
    title: 'อำนาจการตัดสินใจเฉียบขาด',
    quote: 'ชัดเจนในเป้าหมาย ไม่ลังเลต่อโอกาสระดับสูง อ่านเกมขาดทุกจังหวะตลาด',
    metric: 'Execution · 98.4%',
    badge: 'เฉียบขาด',
    surfaceGradient:
      'radial-gradient(130% 100% at 12% 0%, rgba(243, 229, 171, 0.20) 0%, rgba(16, 26, 46, 0.95) 50%, rgba(6, 9, 17, 0.99) 100%)',
    glowColor: 'rgba(243, 229, 171, 0.22)',
    icon: Zap,
  },
  {
    id: 'sovereign',
    tag: 'SOVEREIGN LIFESTYLE',
    title: 'อิสรภาพเหนือเวลาและทุน',
    quote: 'ควบคุมตารางเวลา กระแสเงินสด และคุณภาพชีวิตด้วยมาตรฐานของตัวเอง',
    metric: 'Runway · Sovereign',
    badge: 'อิสระเต็มรูปแบบ',
    surfaceGradient:
      'radial-gradient(130% 100% at 10% 0%, rgba(212, 175, 55, 0.19) 0%, rgba(15, 29, 44, 0.94) 50%, rgba(5, 8, 15, 0.99) 100%)',
    glowColor: 'rgba(212, 175, 55, 0.20)',
    icon: Compass,
  },
  {
    id: 'wealth',
    tag: 'WEALTH MAGNETISM',
    title: 'จิตวิทยาความมั่งคั่งยั่งยืน',
    quote: 'ดึงดูดดีลใหญ่ สินทรัพย์คุณภาพ และพันธมิตรระดับท็อปด้วยวินัยที่เหนือชั้น',
    metric: 'Capital Flow · Compounding',
    badge: 'มั่งคั่งยั่งยืน',
    surfaceGradient:
      'radial-gradient(130% 100% at 10% 0%, rgba(243, 229, 171, 0.24) 0%, rgba(24, 24, 34, 0.95) 48%, rgba(6, 9, 16, 0.99) 100%)',
    glowColor: 'rgba(243, 229, 171, 0.25)',
    icon: Crown,
  },
];

export const DEFAULT_MOOD_OPTIONS: MoodOption[] = [
  {
    id: 'confident',
    label: 'มั่นใจ',
    en: 'Confident',
    boost: 4,
    icon: Crown,
    insight: 'ออร่าผู้นำชัดเจน — เหมาะกับการปิดดีล เจรจาต่อรอง และตัดสินใจเรื่องสำคัญวันนี้',
  },
  {
    id: 'focused',
    label: 'โฟกัส',
    en: 'Focused',
    boost: 5,
    icon: Target,
    insight: 'สมาธิคมกริบระดับเลเซอร์ — ลุยงาน High-Leverage 90 นาทีแรกให้จบก่อนเช็กข้อความ',
  },
  {
    id: 'powerful',
    label: 'ทรงพลัง',
    en: 'Powerful',
    boost: 6,
    icon: Zap,
    insight: 'พลังงานพุ่งสูงสุด — เปลี่ยนแรงขับเคลื่อนเป็นผลลัพธ์ทางการเงินและวินัยที่จับต้องได้',
  },
  {
    id: 'composed',
    label: 'สุขุม',
    en: 'Composed',
    boost: 4,
    icon: Shield,
    insight: 'นิ่งสงบสยบความผันผวน — มองเกมขาดเหมือนผู้บริหารพอร์ตไพรเวทแบงก์ระดับโลก',
  },
  {
    id: 'expanding',
    label: 'เติบโต',
    en: 'Expanding',
    boost: 5,
    icon: TrendingUp,
    insight: 'เปิดรับวิสัยทัศน์ใหม่ — ขยายเพดานรายได้ สินทรัพย์ และเครือข่ายระดับท็อป',
  },
];

export const DEFAULT_DISCIPLINE_TASKS: DisciplineTaskItem[] = [
  {
    id: 'disc-presence',
    category: 'PRESENCE',
    title: 'จัดบุคลิกและชุดก่อนออกลุยงานสำคัญ',
    subtitle: 'เนี๊ยบทุกองศา สร้าง First Impression และความน่าเชื่อถือระดับผู้บริหาร',
    streakLabel: '14/30 วัน',
    pointsLabel: '+4 Confidence',
    confidenceBoost: 4,
    dueText: 'ช่วงเช้า · 08:30',
    icon: Award,
  },
  {
    id: 'disc-capital',
    category: 'CAPITAL',
    title: 'รีวิวพอร์ตและกระแสเงินสดหลัก 15 นาที',
    subtitle: 'ตรวจสภาพคล่อง รายรับ-รายจ่าย และจัดสรรทุนอย่างแม่นยำไร้จุดรั่วไหล',
    streakLabel: '21/30 วัน',
    pointsLabel: '+4 Wealth',
    confidenceBoost: 4,
    dueText: 'ก่อนตลาดเปิด · 09:30',
    icon: TrendingUp,
  },
  {
    id: 'disc-authority',
    category: 'AUTHORITY',
    title: 'ฝึกน้ำเสียงและจังหวะเจรจาดีลสำคัญ',
    subtitle: 'พูดชัดถ้อยชัดคำ หนักแน่น เว้นจังหวะอย่างผู้ถือไพ่เหนือกว่าเสมอ',
    streakLabel: '9/30 วัน',
    pointsLabel: '+5 Presence',
    confidenceBoost: 5,
    dueText: 'บ่ายวันนี้ · 13:30',
    icon: Sparkles,
  },
  {
    id: 'disc-vitality',
    category: 'VITALITY',
    title: 'ออกกำลังกายปั้นหุ่นและพลังงาน 45 นาที',
    subtitle: 'รักษาวินัยร่างกายและสมองให้เฉียบคมพร้อมรับแรงกดดันระดับสูง',
    streakLabel: '18/30 วัน',
    pointsLabel: '+4 Vitality',
    confidenceBoost: 4,
    dueText: 'ช่วงเย็น · 18:00',
    icon: Flame,
  },
];
