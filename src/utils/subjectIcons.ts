import {
  BookOpen,
  Code2,
  Cpu,
  Gamepad2,
  Layers,
  Sparkles,
  Terminal,
  Video,
  LucideIcon,
} from 'lucide-react';
import { SubjectIconType } from '../types';

export const SUBJECT_ICON_OPTIONS: Array<{
  id: SubjectIconType;
  labelAr: string;
  labelEn: string;
  Icon: LucideIcon;
}> = [
  { id: 'code', labelAr: 'برمجة', labelEn: 'Code', Icon: Code2 },
  { id: 'video', labelAr: 'ميديا وفيديو', labelEn: 'Video', Icon: Video },
  { id: 'gamepad', labelAr: 'تطوير ألعاب', labelEn: 'Game Dev', Icon: Gamepad2 },
  { id: 'cpu', labelAr: 'ذكاء اصطناعي / هاردوير', labelEn: 'AI / Hardware', Icon: Cpu },
  { id: 'book', labelAr: 'مادة دراسية', labelEn: 'Subject', Icon: BookOpen },
  { id: 'terminal', labelAr: 'أنظمة وتقنية', labelEn: 'Systems', Icon: Terminal },
  { id: 'layers', labelAr: 'تصميم ومسارات', labelEn: 'Tracks', Icon: Layers },
  { id: 'sparkles', labelAr: 'ابتكار وإبداع', labelEn: 'Innovation', Icon: Sparkles },
];

export function getSubjectIcon(icon?: SubjectIconType): LucideIcon {
  const found = SUBJECT_ICON_OPTIONS.find((item) => item.id === icon);
  return found ? found.Icon : BookOpen;
}
