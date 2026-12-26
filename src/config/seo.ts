import { Language } from '../types';

export interface SeoLocalizedText {
  ar: string;
  en: string;
}

export interface SeoFaqItem {
  question: SeoLocalizedText;
  answer: SeoLocalizedText;
}

export interface SeoRouteDefinition {
  view: string;
  path: string;
  aliases?: string[];
  indexable: boolean;
  sitemapPriority?: string;
  changefreq?: 'daily' | 'weekly' | 'monthly';
  title: SeoLocalizedText;
  description: SeoLocalizedText;
  h1: SeoLocalizedText;
  ogType: 'website' | 'article';
  schemaTypes: Array<'Organization' | 'WebSite' | 'WebPage' | 'Course' | 'Event' | 'FAQPage' | 'BreadcrumbList' | 'Article'>;
  keywords: SeoLocalizedText[];
  summaryBullets?: SeoLocalizedText[];
}

export const SEO_BRAND_NAME = 'Hacktivators';
export const SEO_DEFAULT_OG_IMAGE = '/pwa-512x512.png';
export const SEO_LOGO_IMAGE = '/assets/aistudio/IMG_20261119_203315_a15e08fd.jpg';
export const SEO_VERIFICATION_FILE = '/google0d8fae46069f8f86.html';

export const SEO_FAQS: SeoFaqItem[] = [
  {
    question: {
      ar: 'ما هي منصة Hacktivators؟',
      en: 'What is Hacktivators?',
    },
    answer: {
      ar: 'Hacktivators هي منصة تكنولوجيا تعليمية ومبادرة طلابية مخصصة لتنظيم الفعاليات التقنية، والورش التطبيقية في البرمجة وتكنولوجيا المعلومات، وإدارة الجداول والحضور والتقييمات والشهادات.',
      en: 'Hacktivators is an educational technology platform and student technology initiative dedicated to organizing technical events, hands-on programming and ICT workshops, dynamic scheduling, attendance tracking, evaluations, and certificates.',
    },
  },
  {
    question: {
      ar: 'ما هو نظام TEKVORY التعليمي؟',
      en: 'What is TEKVORY?',
    },
    answer: {
      ar: 'TEKVORY هو القسم التعليمي داخل منصة Hacktivators، ويضم المسارات والدورات التقنية، ومعلومات التسجيل المتاحة، ومواعيد الجلسات، والإشعارات المخصصة للطلاب المسجلين.',
      en: 'TEKVORY is the educational system inside the Hacktivators platform, hosting structured technical courses, active enrollment details, session schedules, and targeted notifications for enrolled students.',
    },
  },
  {
    question: {
      ar: 'كيف يمكنني التقديم لفعالية أو ورشة في Hacktivators؟',
      en: 'How can I apply for a Hacktivators event or workshop?',
    },
    answer: {
      ar: 'يمكنك زيارة صفحة الفعاليات للاطلاع على الفعاليات المفتوحة حالياً، والتحقق من قواعد الأهلية ومواعيد التقديم الخاصة بكل فعالية، ثم تعبئة نموذج التقديم الإلكتروني مباشرة.',
      en: 'Visit the Events page to view currently open events, review eligibility rules and application deadlines for each event, and submit the online application form directly.',
    },
  },
  {
    question: {
      ar: 'كيف أنضم إلى فريق Hacktivators؟',
      en: 'How do I join the Hacktivators team?',
    },
    answer: {
      ar: 'عند فتح باب الانضمام، يمكنك التقديم عبر صفحة العضوية وتحديد اهتماماتك ومهاراتك التقنية أو التنظيمية، وتتم مراجعة الطلبات وجدولة المقابلات الفردية من خلال إدارة المنصة.',
      en: 'When recruitment is open, submit your application on the Membership page with your technical or organizational interests and skills. Applications are reviewed and individual interviews are scheduled by platform administrators.',
    },
  },
  {
    question: {
      ar: 'أين أجد جدول الورش ومواعيد الجلسات؟',
      en: 'Where can I find the workshop schedule and session times?',
    },
    answer: {
      ar: 'تعرض صفحة الجدول المواعيد المباشرة للورش والمجموعات والمدربين، كما يمكن للطلاب المسجلين متابعة مجموعاتهم وبطاقات الحضور الخاصة بهم عبر بوابة الطالب.',
      en: 'The Schedule page displays live workshop times, groups, and instructors. Registered students can also view their assigned group and pass inside the Student Dashboard.',
    },
  },
  {
    question: {
      ar: 'كيف أحصل على شهادات المشاركة أو التقييمات؟',
      en: 'How do evaluations and certificates work?',
    },
    answer: {
      ar: 'بعد حضور الورش وإكمال تقييمات الجلسات المتاحة في موعدها عبر صفحة الشهادات والتقييمات، تصبح شهادات المشاركة الرقمية جاهزة للعرض للطلاب المؤهلين.',
      en: 'After attending workshops and completing the scheduled session evaluations through the Certificates page, eligible students can access their digital certificates of appreciation.',
    },
  },
  {
    question: {
      ar: 'هل المنصة متاحة باللغتين العربية والإنجليزية؟',
      en: 'Is the platform available in both Arabic and English?',
    },
    answer: {
      ar: 'نعم، تدعم منصة Hacktivators الواجهة باللغتين العربية (RTL) والإنجليزية (LTR)، ويمكن التبديل بينهما في أي وقت من شريط التنقل العلوي.',
      en: 'Yes, Hacktivators supports both Arabic (RTL) and English (LTR) interfaces, and visitors can switch languages anytime from the top navigation bar.',
    },
  },
];

export const SEO_ROUTES: SeoRouteDefinition[] = [
  {
    view: 'welcome',
    path: '/',
    aliases: ['/w', '/home'],
    indexable: true,
    sitemapPriority: '1.0',
    changefreq: 'daily',
    title: {
      ar: 'Hacktivators — منصة التكنولوجيا التعليمية والفعاليات التقنية',
      en: 'Hacktivators — Educational Technology & Events Platform',
    },
    description: {
      ar: 'منصة Hacktivators التعليمية لإدارة الفعاليات التقنية، ورش البرمجة وتكنولوجيا المعلومات، الجداول المباشرة، ونظام TEKVORY التعليمي.',
      en: 'Hacktivators is an educational technology platform for technical events, programming and ICT workshops, live schedules, and TEKVORY.',
    },
    h1: {
      ar: 'Hacktivators — منصة التكنولوجيا التعليمية والابتكار',
      en: 'Hacktivators — Educational Technology & Innovation',
    },
    ogType: 'website',
    schemaTypes: ['Organization', 'WebSite', 'WebPage'],
    keywords: [
      { ar: 'منصة تكنولوجيا تعليمية', en: 'Educational Technology Platform' },
      { ar: 'الفعاليات التعليمية التقنية', en: 'Educational Events Management' },
      { ar: 'مبادرات تكنولوجية طلابية', en: 'Student Technology Activities' },
      { ar: 'مجتمع تقني', en: 'Technology Community' },
    ],
    summaryBullets: [
      { ar: 'إدارة الفعاليات التقنية والورش التفاعلية للطلاب', en: 'Technical event and interactive workshop management' },
      { ar: 'جداول مباشرة وتنظيم المجموعات والحضور', en: 'Live session schedules, groups, and attendance tracking' },
      { ar: 'نظام TEKVORY التعليمي للمسارات والدورات التقنية', en: 'TEKVORY educational system for structured tech courses' },
    ],
  },
  {
    view: 'about',
    path: '/about',
    aliases: ['/mission'],
    indexable: true,
    sitemapPriority: '0.9',
    changefreq: 'monthly',
    title: {
      ar: 'عن Hacktivators ورسالتنا | التكنولوجيا والتعليم التطبيقي',
      en: 'About Hacktivators & Our Mission | EdTech Community',
    },
    description: {
      ar: 'تعرف على رسالة Hacktivators ودورها كمبادرة ومجتمع تقني تعليمي في تنظيم الفعاليات والورش التقنية ودعم مهارات الطلاب.',
      en: 'Learn about Hacktivators, our mission, and how our student technology initiative organizes workshops, technical events, and learning programs.',
    },
    h1: {
      ar: 'عن Hacktivators ورسالتنا',
      en: 'About Hacktivators & Our Mission',
    },
    ogType: 'article',
    schemaTypes: ['Organization', 'WebPage', 'Article', 'BreadcrumbList'],
    keywords: [
      { ar: 'عن Hacktivators', en: 'About Hacktivators' },
      { ar: 'مجتمع التكنولوجيا', en: 'Technology Community' },
      { ar: 'مبادرات تكنولوجيا جامعية وطلابية', en: 'University Technology Initiatives' },
      { ar: 'التعليم التطبيقي والتقني', en: 'Applied Technology Education' },
    ],
    summaryBullets: [
      { ar: 'تمكين الطلاب من التعلم التطبيقي في التكنولوجيا والبرمجة', en: 'Empowering students through hands-on technology learning' },
      { ar: 'تنظيم فعاليات وورش تعليمية بأسلوب احترافي ومنظم', en: 'Delivering well-organized educational events and workshops' },
      { ar: 'توفير بيئة تفاعلية للعمل الجماعي والتطور التقني', en: 'Building a collaborative environment for technical growth' },
    ],
  },
  {
    view: 'programs',
    path: '/programs',
    aliases: ['/initiatives'],
    indexable: true,
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    title: {
      ar: 'البرامج والمبادرات التعليمية | تعليم البرمجة وتكنولوجيا المعلومات',
      en: 'Programs & Initiatives | Programming & ICT Education',
    },
    description: {
      ar: 'استكشف برامج ومبادرات Hacktivators في تعليم البرمجة، الوعي الرقمي، تكنولوجيا المعلومات، الفعاليات التعليمية، ونظام TEKVORY.',
      en: 'Explore Hacktivators programs and initiatives in programming education, digital safety, ICT education, educational events, and TEKVORY.',
    },
    h1: {
      ar: 'البرامج والمبادرات التعليمية في Hacktivators',
      en: 'Hacktivators Programs & Initiatives',
    },
    ogType: 'article',
    schemaTypes: ['WebPage', 'Article', 'BreadcrumbList'],
    keywords: [
      { ar: 'تعليم البرمجة', en: 'Programming Education' },
      { ar: 'تعليم تكنولوجيا المعلومات والاتصالات', en: 'ICT Education' },
      { ar: 'برامج تعليمية تقنية', en: 'Educational Technology Programs' },
      { ar: 'أنشطة تقنية للطلاب', en: 'Student Technology Activities' },
    ],
    summaryBullets: [
      { ar: 'ورش تفاعلية في البرمجة ومكونات الحاسب والأمان الرقمي', en: 'Interactive workshops in programming, hardware, and digital safety' },
      { ar: 'فعاليات تعليمية منظمة مع تسجيل وإدارة حضور إلكترونية', en: 'Structured educational events with online registration and attendance' },
      { ar: 'مكتبة فيديوهات تعليمية ومسارات تدريبية عبر TEKVORY', en: 'Educational video library and structured courses via TEKVORY' },
    ],
  },
  {
    view: 'events',
    path: '/events',
    indexable: true,
    sitemapPriority: '0.9',
    changefreq: 'daily',
    title: {
      ar: 'الفعاليات التعليمية والتقنية | Hacktivators',
      en: 'Educational & Technical Events | Hacktivators',
    },
    description: {
      ar: 'تابع أحدث الفعاليات التعليمية والتقنية التي تنظمها Hacktivators، واطلع على شروط الأهلية ومواعيد التقديم المتاحة مباشرة.',
      en: 'Browse upcoming and active educational technology events organized by Hacktivators, check eligibility rules, and apply directly online.',
    },
    h1: {
      ar: 'الفعاليات التعليمية والتقنية',
      en: 'Educational & Technical Events',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'Event', 'BreadcrumbList'],
    keywords: [
      { ar: 'إدارة الفعاليات التعليمية', en: 'Educational Events Management' },
      { ar: 'فعاليات تقنية للطلاب', en: 'Student Tech Events' },
      { ar: 'التقديم للفعاليات التقنية', en: 'Technical Event Registration' },
    ],
  },
  {
    view: 'workshops',
    path: '/workshops',
    indexable: true,
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    title: {
      ar: 'ورش البرمجة والتكنولوجيا | Hacktivators',
      en: 'Programming & Technology Workshops | Hacktivators',
    },
    description: {
      ar: 'تعرف على ورش العمل العملية في البرمجة، الأمان الرقمي، مكونات الحاسب، الذكاء الاصطناعي، ومهارات العرض ضمن منصة Hacktivators.',
      en: 'Discover hands-on Hacktivators workshops covering programming, digital safety, computer hardware, AI awareness, and presentation skills.',
    },
    h1: {
      ar: 'ورش البرمجة والتكنولوجيا التفاعلية',
      en: 'Programming & Technology Workshops',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'Course', 'BreadcrumbList'],
    keywords: [
      { ar: 'ورش البرمجة', en: 'Programming Workshops' },
      { ar: 'ورش تكنولوجيا المعلومات', en: 'ICT Workshops' },
      { ar: 'التدريب التقني العملي', en: 'Hands-on Technical Training' },
    ],
  },
  {
    view: 'schedule',
    path: '/schedule',
    indexable: true,
    sitemapPriority: '0.8',
    changefreq: 'daily',
    title: {
      ar: 'الجدول المباشر للورش والمجموعات | Hacktivators',
      en: 'Live Workshop & Event Schedule | Hacktivators',
    },
    description: {
      ar: 'اطلع على الجدول الزمني المباشر لورش Hacktivators وتوزيع المجموعات ومواعيد الجلسات وأسماء المدربين بتحديث فوري.',
      en: 'View the live Hacktivators timetable with session times, assigned groups, breaks, and instructor details updated in real time.',
    },
    h1: {
      ar: 'الجدول المباشر للورش والفعاليات',
      en: 'Live Workshop & Event Schedule',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'جدول الورش التعليمية', en: 'Workshop Schedule' },
      { ar: 'مواعيد الفعاليات التقنية', en: 'Educational Event Timetable' },
    ],
  },
  {
    view: 'academy',
    path: '/tekvory',
    aliases: ['/academy'],
    indexable: true,
    sitemapPriority: '0.9',
    changefreq: 'weekly',
    title: {
      ar: 'TEKVORY — النظام التعليمي والدورات التقنية | Hacktivators',
      en: 'TEKVORY — Educational System & Tech Courses | Hacktivators',
    },
    description: {
      ar: 'تعرف على TEKVORY داخل منصة Hacktivators، واستكشف الدورات التقنية المتاحة، مواعيد التدريب، ومسارات التعلم التطبيقي للطلاب.',
      en: 'Discover TEKVORY inside Hacktivators to explore available technical courses, schedules, and structured learning tracks for students.',
    },
    h1: {
      ar: 'TEKVORY — النظام التعليمي التطبيقي',
      en: 'TEKVORY — Applied Educational System',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'Course', 'BreadcrumbList'],
    keywords: [
      { ar: 'TEKVORY', en: 'TEKVORY' },
      { ar: 'دورات برمجة وتكنولوجيا', en: 'Programming & Technology Courses' },
      { ar: 'التعليم التقني للطلاب', en: 'Student Technical Education' },
    ],
  },
  {
    view: 'team',
    path: '/team',
    indexable: true,
    sitemapPriority: '0.7',
    changefreq: 'monthly',
    title: {
      ar: 'فريق Hacktivators | الأعضاء والقيادة الطلابية',
      en: 'Hacktivators Team | Members & Leadership',
    },
    description: {
      ar: 'تعرف على أعضاء فريق Hacktivators وأدوارهم في تنظيم الفعاليات التقنية والورش التعليمية وإدارة المبادرات الطلابية.',
      en: 'Meet the Hacktivators team members and learn about their roles in organizing technical events, workshops, and student initiatives.',
    },
    h1: {
      ar: 'فريق Hacktivators',
      en: 'Hacktivators Team',
    },
    ogType: 'website',
    schemaTypes: ['Organization', 'WebPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'فريق Hacktivators', en: 'Hacktivators Team' },
      { ar: 'مجتمع طلابي تقني', en: 'Student Technology Community' },
    ],
  },
  {
    view: 'videos',
    path: '/videos',
    indexable: true,
    sitemapPriority: '0.8',
    changefreq: 'weekly',
    title: {
      ar: 'الفيديوهات التعليمية التقنية | Hacktivators',
      en: 'Educational Technology Videos | Hacktivators',
    },
    description: {
      ar: 'شاهد مكتبة الفيديوهات التعليمية من Hacktivators لشرح مفاهيم البرمجة وتكنولوجيا المعلومات والمهارات التقنية الأساسية.',
      en: 'Watch the Hacktivators educational video library covering programming concepts, ICT fundamentals, and practical tech skills.',
    },
    h1: {
      ar: 'الفيديوهات التعليمية',
      en: 'Educational Videos',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'فيديوهات تعليمية تقنية', en: 'Educational Technology Videos' },
      { ar: 'تعلم البرمجة بالفيديو', en: 'Programming Video Lessons' },
    ],
  },
  {
    view: 'gallery',
    path: '/gallery',
    indexable: true,
    sitemapPriority: '0.7',
    changefreq: 'monthly',
    title: {
      ar: 'معرض صور الفعاليات والورش | Hacktivators',
      en: 'Events & Workshops Photo Gallery | Hacktivators',
    },
    description: {
      ar: 'تصفح ألبومات صور الفعاليات والورش التقنية والأنشطة الطلابية التي نظمتها منصة Hacktivators.',
      en: 'Browse photo albums from technical events, workshops, and student technology activities organized by Hacktivators.',
    },
    h1: {
      ar: 'معرض صور الفعاليات',
      en: 'Events Photo Gallery',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'معرض فعاليات Hacktivators', en: 'Hacktivators Events Gallery' },
      { ar: 'أنشطة تقنية طلابية', en: 'Student Technology Activities' },
    ],
  },
  {
    view: 'membership',
    path: '/membership',
    indexable: true,
    sitemapPriority: '0.8',
    changefreq: 'weekly',
    title: {
      ar: 'الانضمام إلى فريق Hacktivators | طلبات العضوية',
      en: 'Join Hacktivators Team | Membership Applications',
    },
    description: {
      ar: 'تعرف على حالة التقديم للانضمام إلى فريق Hacktivators وشروط العضوية وكيفية إرسال طلبك للمساهمة في المبادرات التقنية.',
      en: 'Check current team recruitment status and apply to join Hacktivators to contribute to educational technology events and workshops.',
    },
    h1: {
      ar: 'الانضمام إلى فريق Hacktivators',
      en: 'Join the Hacktivators Team',
    },
    ogType: 'website',
    schemaTypes: ['WebPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'الانضمام لفريق Hacktivators', en: 'Join Hacktivators' },
      { ar: 'مبادرات طلابية تقنية', en: 'Student Tech Initiatives' },
    ],
  },
  {
    view: 'faq',
    path: '/faq',
    indexable: true,
    sitemapPriority: '0.8',
    changefreq: 'monthly',
    title: {
      ar: 'الأسئلة الشائعة | منصة Hacktivators و TEKVORY',
      en: 'FAQ | Hacktivators Platform & TEKVORY',
    },
    description: {
      ar: 'إجابات واضحة ومباشرة عن منصة Hacktivators، نظام TEKVORY، التقديم للفعاليات والورش، الجداول، الشهادات، والانضمام للفريق.',
      en: 'Clear answers to common questions about Hacktivators, TEKVORY, event applications, workshops, live schedules, certificates, and membership.',
    },
    h1: {
      ar: 'الأسئلة الشائعة حول Hacktivators',
      en: 'Frequently Asked Questions',
    },
    ogType: 'article',
    schemaTypes: ['WebPage', 'FAQPage', 'BreadcrumbList'],
    keywords: [
      { ar: 'أسئلة شائعة Hacktivators', en: 'Hacktivators FAQ' },
      { ar: 'معلومات TEKVORY', en: 'TEKVORY Information' },
      { ar: 'التقديم لورش البرمجة', en: 'Programming Workshops FAQ' },
    ],
  },
  // Private / non-indexable routes
  {
    view: 'register',
    path: '/register',
    indexable: false,
    title: {
      ar: 'التسجيل في الفعالية | Hacktivators',
      en: 'Event Registration | Hacktivators',
    },
    description: {
      ar: 'صفحة تسجيل الطلاب في الفعاليات المفتوحة داخل منصة Hacktivators.',
      en: 'Student registration portal for open events on Hacktivators.',
    },
    h1: {
      ar: 'التسجيل في الفعالية',
      en: 'Event Registration',
    },
    ogType: 'website',
    schemaTypes: ['WebPage'],
    keywords: [],
  },
  {
    view: 'dashboard',
    path: '/dashboard',
    indexable: false,
    title: {
      ar: 'بوابة الطالب | Hacktivators',
      en: 'Student Dashboard | Hacktivators',
    },
    description: {
      ar: 'بوابة خاصة بالطالب لعرض بطاقة الحضور والمجموعة والجدول.',
      en: 'Private student dashboard for pass details, assigned group, and schedule.',
    },
    h1: {
      ar: 'بوابة الطالب',
      en: 'Student Dashboard',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
  {
    view: 'certificates',
    path: '/certificates',
    indexable: false,
    title: {
      ar: 'الشهادات والتقييمات | Hacktivators',
      en: 'Certificates & Evaluations | Hacktivators',
    },
    description: {
      ar: 'بوابة خاصة لعرض تقييمات الورش وشهادات المشاركة للطلاب.',
      en: 'Private student portal for workshop evaluations and digital certificates.',
    },
    h1: {
      ar: 'الشهادات والتقييمات',
      en: 'Certificates & Evaluations',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
  {
    view: 'admin_login',
    path: '/admin-login',
    indexable: false,
    title: {
      ar: 'تسجيل دخول البوابة | Hacktivators',
      en: 'Portal Sign In | Hacktivators',
    },
    description: {
      ar: 'صفحة تسجيل الدخول الخاصة بأعضاء الإدارة والمدربين.',
      en: 'Authorized sign-in page for administrators, team staff, and instructors.',
    },
    h1: {
      ar: 'تسجيل دخول البوابة',
      en: 'Portal Sign In',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
  {
    view: 'account_portal',
    path: '/account',
    indexable: false,
    title: {
      ar: 'بوابة الحساب | Hacktivators',
      en: 'Account Portal | Hacktivators',
    },
    description: {
      ar: 'مساحة العمل الخاصة بأعضاء فريق ومشرفي Hacktivators.',
      en: 'Private workspace for Hacktivators team members and supervisors.',
    },
    h1: {
      ar: 'بوابة الحساب',
      en: 'Account Portal',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
  {
    view: 'teacher_portal',
    path: '/teacher',
    indexable: false,
    title: {
      ar: 'بوابة المدرب | Hacktivators',
      en: 'Instructor Portal | Hacktivators',
    },
    description: {
      ar: 'بوابة خاصة بالمدربين لمتابعة الجلسات والتقييمات.',
      en: 'Private portal for instructors to review sessions and feedback.',
    },
    h1: {
      ar: 'بوابة المدرب',
      en: 'Instructor Portal',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
  {
    view: 'admin_dashboard',
    path: '/admin',
    indexable: false,
    title: {
      ar: 'لوحة تحكم المسؤول | Hacktivators',
      en: 'Admin Dashboard | Hacktivators',
    },
    description: {
      ar: 'لوحة الإدارة الداخلية لمنصة Hacktivators.',
      en: 'Internal administration dashboard for Hacktivators.',
    },
    h1: {
      ar: 'لوحة تحكم المسؤول',
      en: 'Admin Dashboard',
    },
    ogType: 'website',
    schemaTypes: [],
    keywords: [],
  },
];

export const NOT_FOUND_SEO: SeoRouteDefinition = {
  view: 'not_found',
  path: '/404',
  indexable: false,
  title: {
    ar: 'الصفحة غير موجودة (404) | Hacktivators',
    en: 'Page Not Found (404) | Hacktivators',
  },
  description: {
    ar: 'عذراً، الصفحة التي تبحث عنها غير موجودة أو تم نقلها داخل منصة Hacktivators.',
    en: 'Sorry, the page you are looking for could not be found on Hacktivators.',
  },
  h1: {
    ar: 'الصفحة غير موجودة (404)',
    en: 'Page Not Found (404)',
  },
  ogType: 'website',
  schemaTypes: [],
  keywords: [],
};

export const PUBLIC_INDEXABLE_ROUTES = SEO_ROUTES.filter((r) => r.indexable);
export const PRIVATE_DISALLOWED_PATHS = SEO_ROUTES.filter((r) => !r.indexable).map((r) => r.path);

export function normalizePathname(rawPathname: string): string {
  const clean = (rawPathname || '/').split('?')[0].split('#')[0].trim();
  if (!clean || clean === '/') return '/';
  const withLead = clean.startsWith('/') ? clean : `/${clean}`;
  return withLead.length > 1 ? withLead.replace(/\/+$/, '') : '/';
}

export function getSeoRouteByView(view: string): SeoRouteDefinition {
  if (view === 'not_found') return NOT_FOUND_SEO;
  return SEO_ROUTES.find((r) => r.view === view) || SEO_ROUTES[0];
}

export function resolveRouteFromPathname(rawPathname: string): SeoRouteDefinition {
  const normalized = normalizePathname(rawPathname).toLowerCase();
  const matched = SEO_ROUTES.find(
    (r) =>
      r.path.toLowerCase() === normalized ||
      (r.aliases || []).some((alias) => alias.toLowerCase() === normalized)
  );
  return matched || NOT_FOUND_SEO;
}

export function getCanonicalPathForView(view: string): string {
  if (view === 'not_found') return '/404';
  const route = SEO_ROUTES.find((r) => r.view === view);
  return route ? route.path : '/';
}

export interface JsonLdContextOptions {
  origin: string;
  route: SeoRouteDefinition;
  lang: Language;
  activeEvents?: Array<{
    name: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    location?: string;
  }>;
  activeCourses?: Array<{
    name: string;
    description?: string;
  }>;
}

export function buildStructuredDataGraph(options: JsonLdContextOptions): Record<string, unknown> | null {
  const { origin, route, lang, activeEvents = [], activeCourses = [] } = options;
  if (!route.indexable || route.schemaTypes.length === 0) {
    return null;
  }

  const safeOrigin = origin.replace(/\/+$/, '');
  const canonicalUrl = `${safeOrigin}${route.path}`;
  const graph: Array<Record<string, unknown>> = [];

  if (route.schemaTypes.includes('Organization')) {
    graph.push({
      '@type': 'EducationalOrganization',
      '@id': `${safeOrigin}/#organization`,
      name: SEO_BRAND_NAME,
      alternateName: 'هاكتيفيتورز',
      url: `${safeOrigin}/`,
      logo: `${safeOrigin}${SEO_LOGO_IMAGE}`,
      description:
        lang === 'ar'
          ? 'منصة تكنولوجيا تعليمية ومبادرة طلابية لتنظيم الفعاليات التقنية، ورش البرمجة وتكنولوجيا المعلومات، ونظام TEKVORY التعليمي.'
          : 'Educational technology platform and student technology initiative organizing technical events, programming and ICT workshops, and TEKVORY.',
    });
  }

  if (route.schemaTypes.includes('WebSite')) {
    graph.push({
      '@type': 'WebSite',
      '@id': `${safeOrigin}/#website`,
      name: SEO_BRAND_NAME,
      url: `${safeOrigin}/`,
      inLanguage: ['ar', 'en'],
      publisher: { '@id': `${safeOrigin}/#organization` },
    });
  }

  if (route.schemaTypes.includes('WebPage')) {
    graph.push({
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: route.title[lang],
      description: route.description[lang],
      inLanguage: lang,
      isPartOf: { '@id': `${safeOrigin}/#website` },
      about: { '@id': `${safeOrigin}/#organization` },
    });
  }

  if (route.schemaTypes.includes('Article')) {
    graph.push({
      '@type': 'Article',
      '@id': `${canonicalUrl}#article`,
      headline: route.h1[lang],
      description: route.description[lang],
      inLanguage: lang,
      mainEntityOfPage: canonicalUrl,
      author: {
        '@type': 'Organization',
        name: SEO_BRAND_NAME,
      },
      publisher: {
        '@type': 'Organization',
        name: SEO_BRAND_NAME,
        logo: {
          '@type': 'ImageObject',
          url: `${safeOrigin}${SEO_LOGO_IMAGE}`,
        },
      },
    });
  }

  if (route.schemaTypes.includes('BreadcrumbList') && route.path !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: lang === 'ar' ? 'الرئيسية' : 'Home',
          item: `${safeOrigin}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: route.h1[lang],
          item: canonicalUrl,
        },
      ],
    });
  }

  if (route.schemaTypes.includes('FAQPage')) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: SEO_FAQS.map((faq) => ({
        '@type': 'Question',
        name: faq.question[lang],
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer[lang],
        },
      })),
    });
  }

  if (route.schemaTypes.includes('Event')) {
    for (const ev of activeEvents.slice(0, 6)) {
      if (!ev.name || !ev.startDate) continue;
      graph.push({
        '@type': 'Event',
        name: ev.name,
        description: ev.description || route.description[lang],
        startDate: ev.startDate,
        ...(ev.endDate ? { endDate: ev.endDate } : {}),
        ...(ev.location
          ? {
              location: {
                '@type': 'Place',
                name: ev.location,
              },
            }
          : {}),
        organizer: {
          '@type': 'Organization',
          name: SEO_BRAND_NAME,
          url: `${safeOrigin}/`,
        },
      });
    }
  }

  if (route.schemaTypes.includes('Course')) {
    for (const course of activeCourses.slice(0, 8)) {
      if (!course.name) continue;
      graph.push({
        '@type': 'Course',
        name: course.name,
        description: course.description || route.description[lang],
        provider: {
          '@type': 'Organization',
          name: SEO_BRAND_NAME,
          url: `${safeOrigin}/`,
        },
      });
    }
  }

  if (graph.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}
