import React from 'react';
import { Language } from '../types';
import { SEO_FAQS } from '../config/seo';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CalendarRange,
  ChevronDown,
  Code2,
  Compass,
  HelpCircle,
  Layers,
  Sparkles,
  Target,
  Users,
  Video,
} from 'lucide-react';

export type SeoInfoMode = 'about' | 'programs' | 'faq';

interface SeoInfoPageProps {
  mode: SeoInfoMode;
  lang: Language;
  onNavigate: (view: string) => void;
}

export const SeoInfoPage: React.FC<SeoInfoPageProps> = ({ mode, lang, onNavigate }) => {
  const isAr = lang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  if (mode === 'about') {
    return (
      <article className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <header className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-6 sm:p-10 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
            <Sparkles className="w-4 h-4" />
            <span>{isAr ? 'هوية المنصة ورسالتها' : 'Platform Identity & Mission'}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-[var(--hv-ink)] leading-tight">
            {isAr ? 'عن Hacktivators ورسالتنا' : 'About Hacktivators & Our Mission'}
          </h1>
          <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] leading-relaxed max-w-3xl">
            {isAr
              ? 'Hacktivators هي منصة تكنولوجيا تعليمية ومبادرة طلابية تهدف إلى تنظيم الفعاليات التقنية وورش البرمجة وتكنولوجيا المعلومات بأسلوب عملي ومنظم. تجمع المنصة بين إدارة الفعاليات، الجداول المباشرة، تسجيل الطلاب والحضور، التقييمات والشهادات، ونظام TEKVORY التعليمي.'
              : 'Hacktivators is an educational technology platform and student technology initiative focused on organizing technical events and hands-on programming and ICT workshops. The platform connects event management, live schedules, student registration and attendance, evaluations, certificates, and the TEKVORY educational system.'}
          </p>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-labelledby="mission-heading">
          <div className="aurora-card rounded-2xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/12 border border-cyan-500/25 flex items-center justify-center text-[var(--hv-accent-cyan)]">
              <Target className="w-5 h-5" />
            </div>
            <h2 id="mission-heading" className="text-lg font-extrabold text-[var(--hv-ink)]">
              {isAr ? 'رسالتنا' : 'Our Mission'}
            </h2>
            <p className="text-sm text-[var(--hv-ink-secondary)] leading-relaxed">
              {isAr
                ? 'تبسيط تجربة التعلم التقني التطبيقي للطلاب من خلال ورش عملية واضحة، وتوفير أدوات رقمية منظمة لإدارة الفعاليات والجلسات، وبناء بيئة تعاونية تشجع على التطور المستمر في مهارات التكنولوجيا والبرمجة.'
                : 'To make applied technology learning accessible and structured for students through practical workshops, organized digital tools for managing events and sessions, and a collaborative environment that encourages continuous growth in technology and programming skills.'}
            </p>
          </div>

          <div className="aurora-card rounded-2xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/12 border border-violet-500/25 flex items-center justify-center text-[var(--hv-accent-violet)]">
              <Compass className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-[var(--hv-ink)]">
              {isAr ? 'ماذا تقدم المنصة فعلياً؟' : 'What the Platform Provides'}
            </h2>
            <ul className="space-y-2 text-sm text-[var(--hv-ink-secondary)]">
              <li>
                {isAr
                  ? '• إدارة الفعاليات التقنية والورش التعليمية ومواعيد التقديم والأهلية.'
                  : '• Technical events and workshop management with eligibility rules and deadlines.'}
              </li>
              <li>
                {isAr
                  ? '• جداول مباشرة للجلسات والمجموعات مع نظام حضور رقمي برمز QR.'
                  : '• Live session schedules and groups with QR-based attendance workflows.'}
              </li>
              <li>
                {isAr
                  ? '• تقييمات للورش وشهادات تقدير رقمية للطلاب المؤهلين.'
                  : '• Workshop evaluations and digital appreciation certificates for eligible students.'}
              </li>
              <li>
                {isAr
                  ? '• قسم TEKVORY التعليمي ومكتبة فيديوهات تعليمية ومعرض للفعاليات.'
                  : '• The TEKVORY educational section, video library, and events gallery.'}
              </li>
            </ul>
          </div>
        </section>

        <section className="aurora-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-[var(--hv-ink)]">
            {isAr ? 'استكشف أقسام المنصة' : 'Explore Platform Sections'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { view: 'programs', label: isAr ? 'البرامج والمبادرات' : 'Programs & Initiatives', icon: Code2 },
              { view: 'events', label: isAr ? 'الفعاليات التعليمية' : 'Educational Events', icon: CalendarRange },
              { view: 'workshops', label: isAr ? 'ورش العمل' : 'Workshops', icon: Layers },
              { view: 'academy', label: 'TEKVORY', icon: BookOpenCheck },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => onNavigate(item.view)}
                  className="aurora-inset hover:border-[var(--hv-border-accent)] rounded-xl p-3.5 flex items-center justify-between gap-2 text-start cursor-pointer transition-all"
                >
                  <span className="flex items-center gap-2 text-xs font-bold text-[var(--hv-ink)]">
                    <Icon className="w-4 h-4 text-[var(--hv-accent-cyan)] shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <ArrowIcon className="w-3.5 h-3.5 text-[var(--hv-ink-muted)] shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      </article>
    );
  }

  if (mode === 'programs') {
    const pillars = [
      {
        icon: Code2,
        title: isAr ? 'تعليم البرمجة والتكنولوجيا' : 'Programming & Technology Education',
        desc: isAr
          ? 'ورش عملية تركز على أساسيات البرمجة، الوعي بالأمان الرقمي، مكونات الحاسب، ومفاهيم الذكاء الاصطناعي وتطبيقاتها بأسلوب مبسط يناسب الطلاب.'
          : 'Hands-on workshops focused on programming fundamentals, digital safety awareness, computer hardware, and practical AI literacy tailored for students.',
        actionView: 'workshops',
        actionLabel: isAr ? 'تصفح الورش' : 'Browse Workshops',
      },
      {
        icon: CalendarRange,
        title: isAr ? 'إدارة الفعاليات التعليمية' : 'Educational Events Management',
        desc: isAr
          ? 'تنظيم الفعاليات التقنية والأنشطة الطلابية مع صفحات تقديم مخصصة، وقواعد أهلية للصفوف الدراسية، وجداول مباشرة محدثة.'
          : 'Structured technical events and student activities featuring dedicated application forms, grade eligibility rules, and real-time schedules.',
        actionView: 'events',
        actionLabel: isAr ? 'استعراض الفعاليات' : 'View Events',
      },
      {
        icon: BookOpenCheck,
        title: isAr ? 'TEKVORY — النظام التعليمي' : 'TEKVORY — Educational System',
        desc: isAr
          ? 'منظومة تعليمية داخل Hacktivators تتيح استعراض الدورات التقنية المتاحة، مواعيد التدريب، والإشعارات المخصصة للطلاب المسجلين.'
          : 'An educational system within Hacktivators offering structured technical course listings, training schedules, and targeted notifications for enrolled students.',
        actionView: 'academy',
        actionLabel: isAr ? 'دخول TEKVORY' : 'Open TEKVORY',
      },
      {
        icon: Video,
        title: isAr ? 'الفيديوهات التعليمية والمحتوى' : 'Educational Videos & Learning Content',
        desc: isAr
          ? 'مكتبة فيديوهات تعليمية منتقاة لدعم الطلاب بمواد مرئية مبسطة تساعدهم على مراجعة المفاهيم التقنية وتطوير مهاراتهم الذاتية.'
          : 'A curated educational video library helping students review core technical concepts and build self-learning momentum.',
        actionView: 'videos',
        actionLabel: isAr ? 'مشاهدة الفيديوهات' : 'Watch Videos',
      },
      {
        icon: Users,
        title: isAr ? 'مجتمع Hacktivators الطلابي' : 'Hacktivators Student Community',
        desc: isAr
          ? 'فريق طلابي وتنظيمي يتعاون في إدارة المبادرات والفعاليات التقنية، مع نظام تقديم للعضوية ومقابلات فردية عند فتح باب الانضمام.'
          : 'A collaborative student community organizing technology initiatives and events, with membership applications and individual interviews when recruitment opens.',
        actionView: 'membership',
        actionLabel: isAr ? 'صفحة العضوية' : 'Membership Page',
      },
      {
        icon: Layers,
        title: isAr ? 'الجداول والتقييمات والشهادات' : 'Schedules, Evaluations & Certificates',
        desc: isAr
          ? 'تنظيم دقيق للمجموعات والجلسات، مع تقييمات للورش وشهادات مشاركة رقمية تصدر للطلاب بعد استكمال متطلبات الحضور والتقييم.'
          : 'Clear group and session organization paired with workshop feedback evaluations and digital certificates issued once requirements are met.',
        actionView: 'schedule',
        actionLabel: isAr ? 'عرض الجدول' : 'View Schedule',
      },
    ];

    return (
      <article className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <header className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-6 sm:p-10 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
            <Code2 className="w-4 h-4" />
            <span>{isAr ? 'مبادرات Hacktivators التعليمية' : 'Hacktivators Educational Initiatives'}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-[var(--hv-ink)] leading-tight">
            {isAr
              ? 'البرامج والمبادرات التعليمية في Hacktivators'
              : 'Hacktivators Programs & Initiatives'}
          </h1>
          <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] leading-relaxed max-w-3xl">
            {isAr
              ? 'تعكس هذه الصفحة البرامج والخدمات الفعلية المتوفرة داخل منصة Hacktivators في مجالات تعليم البرمجة، تكنولوجيا المعلومات، إدارة الفعاليات التعليمية، والأنشطة الطلابية التقنية.'
              : 'This page summarizes the real programs and services available on Hacktivators across programming education, ICT education, educational events management, and student technology activities.'}
          </p>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-label={isAr ? 'محاور البرامج' : 'Program Pillars'}>
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="aurora-card rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/12 border border-cyan-500/25 flex items-center justify-center text-[var(--hv-accent-cyan)]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-extrabold text-[var(--hv-ink)]">{pillar.title}</h2>
                  <p className="text-sm text-[var(--hv-ink-secondary)] leading-relaxed">{pillar.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(pillar.actionView)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--hv-accent-cyan)] hover:underline cursor-pointer w-fit"
                >
                  <span>{pillar.actionLabel}</span>
                  <ArrowIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </section>
      </article>
    );
  }

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <header className="aurora-card border-[var(--hv-border-accent)] rounded-3xl p-6 sm:p-10 space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
          <HelpCircle className="w-4 h-4" />
          <span>{isAr ? 'إجابات واضحة ومباشرة' : 'Clear & Direct Answers'}</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-[var(--hv-ink)] leading-tight">
          {isAr ? 'الأسئلة الشائعة حول Hacktivators' : 'Frequently Asked Questions'}
        </h1>
        <p className="text-sm sm:text-base text-[var(--hv-ink-secondary)] leading-relaxed">
          {isAr
            ? 'أكثر الأسئلة شيوعاً حول استخدام منصة Hacktivators، نظام TEKVORY، التقديم للفعاليات والورش، الجداول، والشهادات.'
            : 'Common questions about using Hacktivators, TEKVORY, event and workshop applications, live schedules, and digital certificates.'}
        </p>
      </header>

      <section className="space-y-3" aria-label={isAr ? 'قائمة الأسئلة الشائعة' : 'FAQ List'}>
        {SEO_FAQS.map((faq) => (
          <details key={faq.question.en} className="group aurora-card rounded-2xl p-5">
            <summary className="list-none flex items-center justify-between gap-3 cursor-pointer">
              <h2 className="text-sm sm:text-base font-bold text-[var(--hv-ink)] leading-snug">
                {faq.question[lang]}
              </h2>
              <ChevronDown className="w-4 h-4 text-[var(--hv-ink-muted)] shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <p className="mt-3 text-sm text-[var(--hv-ink-secondary)] leading-relaxed">
              {faq.answer[lang]}
            </p>
          </details>
        ))}
      </section>

      <section className="aurora-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--hv-ink-secondary)]">
          {isAr
            ? 'هل ترغب في التعرف أكثر على المنصة وبرامجها؟'
            : 'Want to learn more about Hacktivators and our programs?'}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="aurora-inset hover:border-[var(--hv-border-accent)] px-3.5 py-2 rounded-xl text-xs font-bold text-[var(--hv-ink)] cursor-pointer"
          >
            {isAr ? 'عن Hacktivators' : 'About Hacktivators'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('programs')}
            className="aurora-inset hover:border-[var(--hv-border-accent)] px-3.5 py-2 rounded-xl text-xs font-bold text-[var(--hv-accent-cyan)] cursor-pointer"
          >
            {isAr ? 'البرامج والمبادرات' : 'Programs & Initiatives'}
          </button>
        </div>
      </section>
    </article>
  );
};
