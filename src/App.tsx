import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Language, PlatformStateResponse, Student, TeacherAuthSession, ThemeMode } from './types';
import { storageService } from './services/storageService';
import { securityService } from './services/securityService';
import { platformService } from './services/platformService';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { StudentLookupModal } from './components/StudentLookupModal';
import { PushNotificationsModal } from './components/PushNotificationsModal';
import { WelcomePage } from './views/WelcomePage';
import { WorkshopsPage } from './views/WorkshopsPage';
import { SchedulePage } from './views/SchedulePage';
import { MembershipPage } from './views/MembershipPage';
import { EventsPage } from './views/EventsPage';
import { TeamMembersPage } from './views/TeamMembersPage';
import { EducationalVideosPage } from './views/EducationalVideosPage';
import { GalleryPage } from './views/GalleryPage';
import { SeoInfoPage } from './views/SeoInfoPage';
import { NotFoundPage } from './views/NotFoundPage';
import { authService } from './services/authService';
import { PlatformUser } from './types';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ToastContainer } from './components/ToastContainer';
import { useStudentNotifications } from './hooks/useStudentNotifications';
import { uiSounds } from './services/uiSoundEffects';
import { useRouteSeo } from './hooks/useRouteSeo';
import { getCanonicalPathForView, resolveRouteFromPathname } from './config/seo';

const RegistrationPage = lazy(() =>
  import('./views/RegistrationPage').then((m) => ({ default: m.RegistrationPage }))
);
const StudentDashboardPage = lazy(() =>
  import('./views/StudentDashboardPage').then((m) => ({ default: m.StudentDashboardPage }))
);
const AdminLoginPage = lazy(() =>
  import('./views/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./views/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const StudentCertificatesPage = lazy(() =>
  import('./views/StudentCertificatesPage').then((m) => ({ default: m.StudentCertificatesPage }))
);
const TeacherPortalPage = lazy(() =>
  import('./views/TeacherPortalPage').then((m) => ({ default: m.TeacherPortalPage }))
);
const AcademyPage = lazy(() =>
  import('./views/AcademyPage').then((m) => ({ default: m.AcademyPage }))
);
const AccountPortalPage = lazy(() =>
  import('./views/AccountPortalPage').then((m) => ({ default: m.AccountPortalPage }))
);
const TeamWorkspaceTab = lazy(() =>
  import('./components/portal/TeamWorkspaceTab').then((m) => ({ default: m.TeamWorkspaceTab }))
);
const TekvorySupervisorTab = lazy(() =>
  import('./components/portal/TekvorySupervisorTab').then((m) => ({ default: m.TekvorySupervisorTab }))
);

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('hackvitors_lang_v1');
      if (saved === 'en' || saved === 'ar') return saved;
    }
    return 'ar'; // Default Arabic as required
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('techvibe_theme_v1');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const [smartBoardMode, setSmartBoardMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('hv_smartboard_mode_v1') === 'true';
    }
    return false;
  });

  const [currentView, setCurrentView] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return resolveRouteFromPathname(window.location.pathname).view;
    }
    return 'welcome';
  });
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [staffUser, setStaffUser] = useState<PlatformUser | null>(null);
  const [teacherSession, setTeacherSession] = useState<TeacherAuthSession | null>(() =>
    securityService.getTeacherSession()
  );
  const [isLookupOpen, setIsLookupOpen] = useState(false);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [platformState, setPlatformState] = useState<PlatformStateResponse | null>(null);
  const [autoOpenEventId, setAutoOpenEventId] = useState<string | null>(null);
  const { toasts, dismissToast, triggerPreviewToast } = useStudentNotifications({
    student: currentStudent,
    lang,
  });

  const refreshPlatformState = useCallback(() => {
    void platformService.fetchPlatformState().then((st) => {
      if (st) setPlatformState(st);
    });
  }, []);

  useEffect(() => {
    refreshPlatformState();
    const timer = setInterval(refreshPlatformState, 30000);
    window.addEventListener('platform-state-updated', refreshPlatformState);
    window.addEventListener('focus', refreshPlatformState);
    return () => {
      clearInterval(timer);
      window.removeEventListener('platform-state-updated', refreshPlatformState);
      window.removeEventListener('focus', refreshPlatformState);
    };
  }, [refreshPlatformState]);

  useEffect(() => {
    uiSounds.init();
  }, []);

  // Sync document lang, dir, and persistence
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      localStorage.setItem('hackvitors_lang_v1', lang);
    }
  }, [lang]);

  // Sync dynamic per-route SEO metadata, canonical URL, Open Graph, Twitter Card & JSON-LD
  const customBrandTitle = platformState?.activeIdentity
    ? (lang === 'ar'
        ? platformState.activeIdentity.nameAr
        : platformState.activeIdentity.nameEn
      ).replace(/TEKVORY\s+Academy/gi, 'TEKVORY')
    : undefined;

  useRouteSeo({
    currentView,
    lang,
    customBrandTitle,
  });

  // Sync browser history cleanly (back/forward navigation & direct URL loads)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setCurrentView(resolveRouteFromPathname(window.location.pathname).view);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || currentView === 'not_found') return;
    const targetPath = getCanonicalPathForView(currentView);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view: currentView }, '', targetPath);
    }
  }, [currentView]);

  // Sync root theme class, smartboard mode, data-theme attribute, color-scheme, and persistence
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.remove('dark', 'light');
      root.classList.add(theme);
      root.classList.toggle('smartboard', smartBoardMode);
      root.dataset.theme = theme;
      root.style.colorScheme = theme;
      localStorage.setItem('techvibe_theme_v1', theme);
      localStorage.setItem('hv_smartboard_mode_v1', smartBoardMode ? 'true' : 'false');
    }
  }, [theme, smartBoardMode]);

  // Initial data loading & admin/student/teacher session verification
  useEffect(() => {
    setIsAdminAuthenticated(storageService.isAdminAuthenticated());
    storageService
      .ensureAdminSession()
      .then((valid) => {
        setIsAdminAuthenticated(valid);
        if (!valid) {
          setCurrentView((prev) => (prev === 'admin_dashboard' ? 'admin_login' : prev));
        }
      })
      .catch(() => {});

    const savedStudentId = storageService.getCurrentStudentId();
    const savedStudentToken = storageService.getCurrentStudentToken();
    if (savedStudentId && savedStudentToken) {
      storageService.fetchLiveStudentProfile(savedStudentId, savedStudentToken).then((student) => {
        if (student) {
          setCurrentStudent(student);
          storageService.setCurrentStudentSession(student);
        }
      });
    } else if (savedStudentId) {
      storageService.getStudentById(savedStudentId).then((student) => {
        if (student) {
          setCurrentStudent(student);
          storageService.setCurrentStudentSession(student);
        }
      });
    }

    setTeacherSession(securityService.getTeacherSession());

    // Restore 90-day Trusted Device / Standard staff session cleanly if cookie exists
    authService
      .restoreSession()
      .then((res) => {
        if (res.authenticated && res.user) {
          setStaffUser(res.user);
          if (res.user.role === 'super_admin' || res.user.role === 'admin') {
            setIsAdminAuthenticated(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Real-time SSE & focus/visibility synchronization for the active student's group & profile
  useEffect(() => {
    if (!currentStudent?.id || !currentStudent?.token) return;
    const unsubscribe = storageService.subscribeToStudentUpdates(
      currentStudent.id,
      currentStudent.token,
      (updatedStudent) => {
        setCurrentStudent(updatedStudent);
        storageService.setCurrentStudentSession(updatedStudent);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [currentStudent?.id, currentStudent?.token]);

  const handleToggleLang = () => {
    setLang((prev) => {
      const next = prev === 'ar' ? 'en' : 'ar';
      uiSounds.play('toggle', { toggleOn: next === 'en' });
      return next;
    });
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      uiSounds.play('toggle', { toggleOn: next === 'light' });
      return next;
    });
  };

  const handleToggleSmartBoard = () => {
    setSmartBoardMode((prev) => {
      const next = !prev;
      uiSounds.play('toggle', { toggleOn: next });
      return next;
    });
  };

  const handleNavigate = (view: string) => {
    if (view !== currentView) {
      uiSounds.play('navigation');
    }

    if (view === 'admin_dashboard' && !isAdminAuthenticated) {
      if (teacherSession) {
        setCurrentView('teacher_portal');
      } else {
        setCurrentView('admin_login');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (view === 'register') {
      if (platformState?.membership?.open) {
        setAutoOpenEventId(null);
        setCurrentView('membership');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (platformState && platformState.openEventsCount > 0) {
        setAutoOpenEventId(platformState.openEventId || platformState.activeIdentity?.activeEventId || '__AUTO_FIRST__');
        setCurrentView('events');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }

    if (view !== 'events') {
      setAutoOpenEventId(null);
    }

    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRegistrationSuccess = (student: Student) => {
    uiSounds.play('success');
    setCurrentStudent(student);
    storageService.setCurrentStudentSession(student);
    setCurrentView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStudentFound = (student: Student) => {
    uiSounds.play('success');
    setCurrentStudent(student);
    storageService.setCurrentStudentSession(student);
    setCurrentView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStudentSignOut = () => {
    setCurrentStudent(null);
    storageService.setCurrentStudentSession(null);
  };

  const handleAdminLoginSuccess = () => {
    uiSounds.play('success');
    setIsAdminAuthenticated(true);
    setCurrentView('admin_dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStaffLoginSuccess = (user: PlatformUser) => {
    uiSounds.play('success');
    setStaffUser(user);
    if (user.role === 'super_admin' || user.role === 'admin') {
      setIsAdminAuthenticated(true);
    }
    setCurrentView('account_portal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStaffLogout = () => {
    void authService.logout();
    if (staffUser && (staffUser.role === 'super_admin' || staffUser.role === 'admin')) {
      storageService.setAdminAuthenticated(false);
      setIsAdminAuthenticated(false);
    }
    setStaffUser(null);
    setCurrentView('welcome');
  };

  const handleTeacherLoginSuccess = (session: TeacherAuthSession) => {
    uiSounds.play('success');
    setTeacherSession(session);
    setCurrentView('teacher_portal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdminLogout = () => {
    storageService.setAdminAuthenticated(false);
    setIsAdminAuthenticated(false);
    if (staffUser) {
      void authService.logout();
      setStaffUser(null);
    }
    setCurrentView('welcome');
  };

  const handleTeacherLogout = () => {
    securityService.logoutTeacher();
    setTeacherSession(null);
    setCurrentView('welcome');
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen flex flex-col aurora-canvas text-[var(--hv-ink)] relative selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* Top Navbar */}
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        lang={lang}
        onToggleLang={handleToggleLang}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        smartBoardMode={smartBoardMode}
        onToggleSmartBoard={handleToggleSmartBoard}
        hasRegisteredStudent={!!currentStudent}
        isAdminAuthenticated={isAdminAuthenticated}
        staffUser={
          staffUser
            ? {
                displayName:
                  (lang === 'ar' ? staffUser.displayNameAr : staffUser.displayNameEn) ||
                  staffUser.username,
                role: staffUser.role,
              }
            : null
        }
        onOpenPortalLogin={() => handleNavigate(staffUser ? 'account_portal' : 'admin_login')}
        onOpenNotifications={() => setPushModalOpen(true)}
        platformState={platformState}
      />

      {/* Main Content Area with Page Transitions */}
      <main className="flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="min-h-[40vh] flex items-center justify-center text-sm font-semibold text-[var(--hv-ink-muted)]">
              {lang === 'ar' ? 'جارٍ التحميل...' : 'Loading...'}
            </div>
          }
        >
        <AnimatePresence mode="wait">
          {currentView === 'welcome' && (
            <motion.div
              key="welcome"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <WelcomePage
                lang={lang}
                onNavigate={handleNavigate}
                onOpenLookup={() => setIsLookupOpen(true)}
                hasRegisteredStudent={!!currentStudent}
                platformState={platformState}
              />
            </motion.div>
          )}

          {currentView === 'about' && (
            <motion.div
              key="about"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <SeoInfoPage mode="about" lang={lang} onNavigate={handleNavigate} />
            </motion.div>
          )}

          {currentView === 'programs' && (
            <motion.div
              key="programs"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <SeoInfoPage mode="programs" lang={lang} onNavigate={handleNavigate} />
            </motion.div>
          )}

          {currentView === 'faq' && (
            <motion.div
              key="faq"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <SeoInfoPage mode="faq" lang={lang} onNavigate={handleNavigate} />
            </motion.div>
          )}

          {currentView === 'not_found' && (
            <motion.div
              key="not_found"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <NotFoundPage lang={lang} onNavigate={handleNavigate} />
            </motion.div>
          )}

          {currentView === 'register' && (
            <motion.div
              key="register"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <RegistrationPage
                lang={lang}
                onRegistrationSuccess={handleRegistrationSuccess}
                onOpenLookup={() => setIsLookupOpen(true)}
                platformState={platformState}
              />
            </motion.div>
          )}

          {currentView === 'dashboard' && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <StudentDashboardPage
                student={currentStudent}
                lang={lang}
                onNavigate={handleNavigate}
                onOpenLookup={() => setIsLookupOpen(true)}
                onSignOutPass={handleStudentSignOut}
                platformState={platformState}
              />
            </motion.div>
          )}

          {currentView === 'certificates' && (
            <motion.div
              key="certificates"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <StudentCertificatesPage
                student={currentStudent}
                lang={lang}
                onNavigate={handleNavigate}
                onOpenLookup={() => setIsLookupOpen(true)}
                onSignOutPass={handleStudentSignOut}
                platformState={platformState}
              />
            </motion.div>
          )}

          {currentView === 'workshops' && (
            <motion.div
              key="workshops"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <WorkshopsPage lang={lang} onNavigate={handleNavigate} platformState={platformState} />
            </motion.div>
          )}

          {currentView === 'schedule' && (
            <motion.div
              key="schedule"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <SchedulePage lang={lang} onNavigate={handleNavigate} />
            </motion.div>
          )}

          {currentView === 'events' && (
            <motion.div
              key="events"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <EventsPage
                lang={lang}
                onNavigate={handleNavigate}
                initialEventId={autoOpenEventId}
                onClearInitialEvent={() => setAutoOpenEventId(null)}
              />
            </motion.div>
          )}

          {currentView === 'membership' && (
            <motion.div
              key="membership"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <MembershipPage
                lang={lang}
                platformState={platformState}
                onNavigate={handleNavigate}
              />
            </motion.div>
          )}

          {currentView === 'team' && (
            <motion.div
              key="team"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <TeamMembersPage lang={lang} />
            </motion.div>
          )}

          {currentView === 'videos' && (
            <motion.div
              key="videos"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <EducationalVideosPage lang={lang} />
            </motion.div>
          )}

          {currentView === 'gallery' && (
            <motion.div
              key="gallery"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <GalleryPage lang={lang} />
            </motion.div>
          )}

          {currentView === 'academy' && (
            <motion.div
              key="academy"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <AcademyPage lang={lang} />
            </motion.div>
          )}

          {currentView === 'admin_login' && (
            <motion.div
              key="admin_login"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <AdminLoginPage
                lang={lang}
                onLoginSuccess={handleAdminLoginSuccess}
                onStaffLoginSuccess={handleStaffLoginSuccess}
                onTeacherLoginSuccess={handleTeacherLoginSuccess}
                onCancel={() => handleNavigate('welcome')}
              />
            </motion.div>
          )}

          {currentView === 'account_portal' && (
            <motion.div
              key="account_portal"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <AccountPortalPage
                lang={lang}
                user={staffUser}
                onNavigate={handleNavigate}
                onLogout={handleStaffLogout}
                extraTabsContent={{
                  teamTab: staffUser ? <TeamWorkspaceTab lang={lang} user={staffUser} /> : undefined,
                  supervisorTab: staffUser ? <TekvorySupervisorTab lang={lang} /> : undefined,
                }}
              />
            </motion.div>
          )}

          {currentView === 'teacher_portal' && (
            <motion.div
              key="teacher_portal"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <TeacherPortalPage
                lang={lang}
                session={teacherSession}
                onLogout={handleTeacherLogout}
              />
            </motion.div>
          )}

          {currentView === 'admin_dashboard' && (
            <motion.div
              key="admin_dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              <AdminDashboardPage
                lang={lang}
                onLogout={handleAdminLogout}
                onSelectStudent={(student) => {
                  setCurrentStudent(student);
                  storageService.setCurrentStudentSession(student);
                  setCurrentView('dashboard');
                }}
                onPreviewToast={triggerPreviewToast}
              />
            </motion.div>
          )}
        </AnimatePresence>
        </Suspense>
      </main>

      {/* Student Lookup Modal */}
      <StudentLookupModal
        isOpen={isLookupOpen}
        onClose={() => setIsLookupOpen(false)}
        lang={lang}
        onStudentFound={handleStudentFound}
      />

      {/* Real-Time Background Web Push Modal */}
      <PushNotificationsModal
        isOpen={pushModalOpen}
        onClose={() => setPushModalOpen(false)}
        lang={lang}
        studentId={currentStudent?.id}
      />

      {/* Global Toast Notification Overlay (Workshop Reminders & Organizer Announcements) */}
      <ToastContainer
        toasts={toasts}
        lang={lang}
        onDismiss={dismissToast}
        onNavigate={handleNavigate}
      />

      {/* Footer with Subtle Hidden Admin Dashboard Link */}
      <Footer
        lang={lang}
        onNavigate={handleNavigate}
        platformState={platformState}
        onOpenAdminLogin={() => {
          if (isAdminAuthenticated) {
            handleNavigate('admin_dashboard');
          } else if (teacherSession) {
            handleNavigate('teacher_portal');
          } else {
            handleNavigate('admin_login');
          }
        }}
      />
    </div>
    </MotionConfig>
  );
}
