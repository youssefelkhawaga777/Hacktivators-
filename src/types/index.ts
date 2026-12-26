export type EducationalStage = 'primary' | 'preparatory' | 'secondary';

export type GroupType = string;

export type GroupColorTheme =
  | 'amber'
  | 'purple'
  | 'emerald'
  | 'cyan'
  | 'rose'
  | 'blue'
  | 'indigo'
  | 'teal';

export interface ScheduleGroup {
  id: string; // e.g. 'A', 'B', 'C', 'D', or custom slug/id
  name: string; // Display name, e.g. 'A', 'B', 'Group D', 'Cyber Security'
  color: GroupColorTheme;
  order: number;
  description?: string;
  updatedAt?: string;
}

export type InstructorRole = 'teacher' | 'young_instructor';

export interface InstructorProfile {
  id: string;
  name: string;
  nameEn?: string;
  role: InstructorRole;
  specialty?: string;
  portalIdentifier?: string;
  portalEnabled?: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScheduleEntry {
  id: string;
  groupId: string;
  subject: string;
  instructor: string;
  instructorId?: string;
  instructorRole?: InstructorRole;
  day: string;
  sessionDate?: string; // Optional YYYY-MM-DD override
  startTime: string; // "08:00"
  endTime: string; // "09:00"
  closeTime?: string; // Optional closing HH:MM for evaluations
  notes?: string;
  isBreak?: boolean;
  order?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExtractedScheduleEntryDraft {
  tempId: string;
  groupName: string;
  subject: string;
  instructor: string;
  day: string;
  startTime: string;
  endTime: string;
  notes?: string;
  isBreak?: boolean;
}

export interface ExtractedScheduleResponse {
  detectedGroups: string[];
  entries: Omit<ExtractedScheduleEntryDraft, 'tempId'>[];
  warnings?: string[];
}

export type AttendanceStatus = 'present' | 'absent' | 'not_checked';

export interface Student {
  id: string; // e.g. "HV-2026-1042"
  token: string; // Secure registration token for QR code e.g. "HV-TK-8F92A1"
  fullName: string;
  studentPhone: string;
  parentPhone: string;
  stage: EducationalStage;
  classroom: string; // e.g. "1/2", "3/1", "2/4"
  group: GroupType;
  registeredAt: string; // ISO string
  attendanceStatus: AttendanceStatus;
  attendanceTimestamp?: string;
  attendanceRecordedBy?: string;
  uid?: string;
}

export interface Workshop {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  groupColor: 'amber' | 'purple' | 'green';
  colorHex: string;
  toolsAr: string[];
  toolsEn: string[];
  outcomesAr: string[];
  outcomesEn: string[];
}

export interface ScheduleSession {
  timeAr: string;
  timeEn: string;
  startTime: string; // "08:00"
  endTime: string; // "09:00"
  groupAWorkshop: string;
  groupBWorkshop: string;
  groupCWorkshop: string;
  isBreak?: boolean;
}

export type SubjectIconType =
  | 'code'
  | 'video'
  | 'gamepad'
  | 'cpu'
  | 'book'
  | 'sparkles'
  | 'layers'
  | 'terminal';

export interface SubjectItem {
  id: string;
  name: string;
  nameEn?: string;
  description: string;
  descriptionEn?: string;
  instructor?: string;
  lab?: string;
  skills?: string[];
  tools?: string[];
  color: GroupColorTheme;
  icon?: SubjectIconType;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export type Language = 'ar' | 'en';

export type ThemeMode = 'dark' | 'light';

export type FeedbackGlobalStatus = 'enabled' | 'disabled' | 'closed';

export interface EventConfig {
  registrationOpen: boolean;
  registrationDeadline?: string | null;
  registrationDeadlineMs?: number | null;
  activeCycleId?: string;
  eventName?: string;
  eventNameAr?: string;
  updatedAt?: string;
}

export interface EvaluationQuestionConfig {
  id: string;
  labelAr: string;
  labelEn: string;
  required: boolean;
  enabled: boolean;
  order: number;
  coreKey?: string;
}

export interface FeedbackControlConfig {
  status: FeedbackGlobalStatus;
  eventCycleId: string;
  eventName: string;
  eventNameAr: string;
  eventDate: string; // YYYY-MM-DD anchor for automatic Africa/Cairo unlock calculation
  timezoneOffsetMinutes?: number;
  requireAttendancePresent?: boolean;
  requireClosingDeadline?: boolean;
  evaluationQuestions?: EvaluationQuestionConfig[];
  updatedAt: string;
}

export interface WorkshopFeedbackConfig {
  id: string;
  eventCycleId: string;
  sessionId?: string;
  groupId: string;
  workshopName: string;
  workshopNameEn?: string;
  instructor: string;
  instructorId?: string;
  instructorRole?: InstructorRole;
  day: string;
  sessionDate?: string;
  startTime: string;
  endTime: string;
  closeTime?: string;
  periodOrder: number;
  maxScore: number;
  unlockTimestamp: number;
  closeTimestamp?: number | null;
  enabled: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface FeedbackRatingsPayload {
  clarity: number;
  subjectKnowledge: number;
  communication: number;
  organization: number;
  questionHandling: number;
  overallExperience: number;
}

export interface FeedbackSubmission {
  id: string;
  eventCycleId: string;
  workshopConfigId: string;
  sessionId?: string;
  workshopName: string;
  workshopNameEn?: string;
  instructor: string;
  instructorId?: string;
  instructorRole?: InstructorRole;
  groupId: string;
  sessionDate?: string;
  studentId: string;
  studentName: string;
  achievedScore: number;
  maxScore: number;
  averageRating?: number;
  ratings: FeedbackRatingsPayload;
  customRatings?: Record<string, number>;
  questionAnswers?: Array<{ id: string; labelAr: string; labelEn: string; rating: number }>;
  comment: string;
  attendanceStatusAtSubmit?: AttendanceStatus;
  status: 'submitted';
  submittedAt: string;
  certificateId?: string;
}

export interface CriteriaAverages {
  clarity: number;
  subjectKnowledge: number;
  communication: number;
  organization: number;
  questionHandling: number;
  overallExperience: number;
}

export interface InstructorAnalyticsItem {
  instructorKey: string;
  instructorId?: string;
  name: string;
  nameEn?: string;
  role: InstructorRole;
  totalReviews: number;
  averageRating: number;
  criteriaAverages: CriteriaAverages;
  workshopsCount: number;
  workshops: string[];
  ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface WorkshopAnalyticsItem {
  configId: string;
  workshopName: string;
  workshopNameEn?: string;
  groupId: string;
  instructor: string;
  instructorRole: InstructorRole;
  day: string;
  startTime: string;
  endTime: string;
  unlockTimestamp: number;
  isUnlocked: boolean;
  totalStudentsInGroup: number;
  submittedCount: number;
  pendingCount: number;
  attendedSubmittedCount: number;
  unattendedSubmittedCount: number;
  averageRating: number;
  criteriaAverages: CriteriaAverages;
}

export interface EvaluationAnalyticsResponse {
  scope: 'admin' | 'teacher';
  teacherProfile?: InstructorProfile | null;
  summary: {
    totalSubmissions: number;
    overallAverageRating: number;
    totalAssignedStudents: number;
    completionRatePercent: number;
    attendedSubmissions: number;
    unattendedSubmissions: number;
    teachersAvgRating: number;
    teachersReviewsCount: number;
    teachersCount: number;
    youngInstructorsAvgRating: number;
    youngInstructorsReviewsCount: number;
    youngInstructorsCount: number;
  };
  criteriaAverages: CriteriaAverages;
  ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number>;
  byInstructor: InstructorAnalyticsItem[];
  byWorkshop: WorkshopAnalyticsItem[];
  submissions: FeedbackSubmission[];
  generatedAt: string;
}

export interface TeacherAuthSession {
  token: string;
  instructor: InstructorProfile;
  expiresAt: number;
}

export type CertificateSignatoryPosition = 'left' | 'center' | 'right';

export interface CertificateSignatory {
  name: string;
  role: string;
  position?: CertificateSignatoryPosition;
}

export type CertificateLogoMode = 'official' | 'emblem' | 'custom';
export type CertificateBackgroundPreset =
  | 'royal-navy'
  | 'midnight-emerald'
  | 'obsidian-gold'
  | 'classic-ivory';
export type CertificateBorderStyle =
  | 'double-gold'
  | 'architectural-corners'
  | 'minimal-frame'
  | 'ornate-cyan-gold';
export type CertificateFontStyle = 'outfit' | 'playfair' | 'georgia' | 'manrope';
export type CertificateTextAlign = 'center' | 'left' | 'right';

export interface CertificateTemplateConfig {
  id?: 'draft' | 'published';
  title: string;
  subtitle: string;
  appreciationMessage: string;
  teamName: string;
  logoMode: CertificateLogoMode;
  customLogoDataUrl?: string | null;
  customLogoMime?: string | null;
  showLogo: boolean;
  logoSize: number; // px on preview scale (56..120)
  backgroundPreset: CertificateBackgroundPreset;
  bgColorStart: string;
  bgColorEnd: string;
  borderStyle: CertificateBorderStyle;
  primaryAccentColor: string;
  secondaryAccentColor: string;
  titleColor: string;
  studentNameColor: string;
  bodyTextColor: string;
  fontStyle: CertificateFontStyle;
  titleSize: number; // scale % e.g. 100
  studentNameSize: number;
  messageSize: number;
  signatureSize: number;
  paddingScale: number; // % 75..130
  elementSpacing: number; // % 75..135
  textAlign: CertificateTextAlign;
  showEventBox: boolean;
  signatories: CertificateSignatory[];
  version?: number;
  updatedAt?: string;
  publishedAt?: string;
}

export interface StudentCertificate {
  id: string;
  certificateCode: string;
  eventCycleId: string;
  workshopConfigId: string;
  sourceSubmissionId: string;
  studentId: string;
  studentName: string; // Verbatim exact registered name (Arabic or English)
  groupId: string;
  eventName: string;
  workshopName: string;
  instructor: string;
  achievedScore: number;
  maxScore: number;
  issuedAt: string;
  signatories: CertificateSignatory[];
  designSnapshot?: CertificateTemplateConfig;
}

export interface WorkshopSyncStats {
  uniqueWorkshopsDetected: number;
  sessionsDetected: number;
  syncedCount: number;
  createdCount: number;
  updatedCount: number;
  groupsDetected: number;
  detectedGroupNames: string[];
  failedCount: number;
  failedRecords: Array<{ id: string; reason: string }>;
  syncedAt: string;
}

export interface EventCycleArchive {
  id: string;
  cycleName: string;
  eventName: string;
  archivedAt: string;
  totalRegistered: number;
  totalPresent: number;
  totalAbsent: number;
  totalFeedbackSubmissions: number;
  totalCertificatesIssued: number;
  groupBreakdown?: Record<string, number>;
}

export interface StudentFeedbackProgress {
  completedCount: number;
  requiredCount: number;
  allCompleted: boolean;
  attendanceEligible: boolean;
  certificateUnlocked: boolean;
  certificate: StudentCertificate | null;
  completedConfigIds: string[];
  requiredConfigs: WorkshopFeedbackConfig[];
}

export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export interface OrganizerAnnouncement {
  id: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  priority: AnnouncementPriority;
  targetGroup: string; // 'ALL' or specific scheduleGroup id (e.g. 'A', 'B', 'C', 'D')
  enabled: boolean;
  createdAt: string;
  expiresAt?: string | null;
  createdBy?: string;
}

export interface AppToastNotification {
  id: string;
  dedupeKey: string;
  kind: 'announcement' | 'reminder';
  priority: AnnouncementPriority;
  title: string;
  message: string;
  meta?: string;
  actionView?: string;
  actionLabel?: string;
  createdAt: string;
  autoDismissMs?: number | null;
}

export interface SiteBrandingConfig {
  homepageImageDataUrl: string | null;
  homepageImageMime?: string | null;
  updatedAt?: string;
}

export interface ExcelImportRowInput {
  rowNumber?: number;
  fullName: string;
  studentPhone?: string;
  parentPhone: string;
  stage: EducationalStage;
  classroom: string;
  group?: string;
}

export interface ExcelImportSummary {
  importedCount: number;
  skippedDuplicates: Array<{ rowNumber?: number; fullName: string; reason: string }>;
  invalidRows: Array<{ rowNumber?: number; fullName?: string; reason: string }>;
  importedStudents: Student[];
}

export interface CoreWorkshopAssignmentInput {
  configId?: string;
  sessionId?: string;
  groupId: string;
  startTime: string;
  endTime: string;
  periodOrder?: number;
  enabled?: boolean;
}

export type DynamicIdentityMode = 'normal' | 'event' | 'membership' | 'academy' | 'competition';

export interface ActiveIdentityState {
  mode: DynamicIdentityMode;
  nameEn: string;
  nameAr: string;
  competitionActive: boolean;
  membershipOpenNow: boolean;
  academyActiveNow: boolean;
  activeEventId: string | null;
}

export interface PlatformConfig {
  groupInviteLink: string;
  groupInviteEnabled: boolean;
  membershipOpen: boolean;
  membershipOpenAt: string | null;
  membershipCloseAt: string | null;
  membershipTitleAr: string;
  membershipTitleEn: string;
  membershipDescAr: string;
  membershipDescEn: string;
  competitionEnabled: boolean;
  competitionNameAr: string;
  competitionNameEn: string;
  competitionUrl: string;
  competitionStartAt: string | null;
  competitionEndAt: string | null;
  academyEnabled: boolean;
  academyOpenAt: string | null;
  academyCloseAt: string | null;
  academyNameAr: string;
  academyNameEn: string;
  academyLogoUrl: string | null;
  academyLogoPath: string | null;
  updatedAt?: string;
}

export interface PlatformStateResponse {
  timezone: string;
  serverTime: number;
  activeIdentity: ActiveIdentityState;
  membership: {
    open: boolean;
    manualOpen: boolean;
    openAt: string | null;
    closeAt: string | null;
    titleAr: string;
    titleEn: string;
    descAr: string;
    descEn: string;
  };
  competition: {
    active: boolean;
    enabled: boolean;
    nameAr: string;
    nameEn: string;
    url: string;
    startAt: string | null;
    endAt: string | null;
  };
  academy: {
    active: boolean;
    enabled: boolean;
    openAt: string | null;
    closeAt: string | null;
    nameAr: string;
    nameEn: string;
    logoUrl: string | null;
    publishedCoursesCount: number;
  };
  groupInvite: {
    enabled: boolean;
    link: string;
  };
  openEventsCount: number;
  openEventId?: string | null;
  hasRunningEvent?: boolean;
  runningEvent?: {
    id: string;
    nameAr: string;
    nameEn: string;
  } | null;
  activeEvent?: {
    id: string;
    nameAr: string;
    nameEn: string;
    descriptionAr?: string;
    descriptionEn?: string;
    locationAr?: string;
    locationEn?: string;
    startDate?: string | null;
    endDate?: string | null;
    appOpenDate?: string | null;
    appCloseDate?: string | null;
    effectiveStatus: string;
    effectiveApplicationsOpen: boolean;
  } | null;
}

export interface SecondStageInterviewSchedule {
  day: number;
  month: number;
  year: number;
  time: string;
  meetingUrl: string;
  interviewerName?: string | null;
  whatsappCountryCode?: string | null;
  whatsappPhone?: string | null;
  scheduledAt?: string;
  updatedAt?: string;
}

export interface TeamApplication {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  stage?: string;
  grade?: string;
  age: number;
  roleInterest: string;
  skills?: string;
  motivation?: string;
  status: 'pending' | 'accepted' | 'second_stage_interview' | 'rejected';
  interviewed?: boolean;
  interviewedAt?: string | null;
  interviewedBy?: string | null;
  acceptedMemberId?: string | null;
  acceptedAt?: string | null;
  interviewSchedule?: SecondStageInterviewSchedule | null;
  adminNotes?: string;
  submittedAt: string;
  updatedAt?: string;
}

export interface CanonicalGradeInfo {
  code: string;
  stage: EducationalStage;
  labelEn: string;
  labelAr: string;
}

export type PlatformEventStatus = 'draft' | 'active' | 'inactive' | 'archived';

export interface PlatformEvent {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  locationAr?: string;
  locationEn?: string;
  startDate?: string | null;
  endDate?: string | null;
  appOpenDate?: string | null;
  appCloseDate?: string | null;
  applicationsEnabled: boolean;
  eligibleGrades: string[];
  status: PlatformEventStatus;
  effectiveStatus?: string;
  effectiveApplicationsOpen?: boolean;
  applicationsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface EventApplication {
  id: string;
  eventId: string;
  eventNameAr: string;
  eventNameEn: string;
  fullName: string;
  studentPhone?: string;
  parentPhone: string;
  age: number;
  stage: EducationalStage;
  grade: string;
  classroom?: string;
  notes?: string;
  status: 'pending' | 'accepted' | 'rejected';
  submittedAt: string;
}

export interface TeamMember {
  id: string;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  isLeader: boolean;
  isDepartmentHead: boolean;
  departmentAr?: string;
  departmentEn?: string;
  sourceApplicationId?: string;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface EducationalVideo {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: string;
  videoUrl: string;
  thumbnailUrl?: string;
  driveAccessStatus?: 'accessible' | 'permission_required' | 'not_found' | 'unknown';
  order: number;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface GalleryPhoto {
  id: string;
  url: string;
  storagePath?: string;
  captionAr?: string;
  captionEn?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedAt?: string;
  sourceFingerprint?: string;
  order: number;
}

export interface GalleryEvent {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  eventDate: string;
  published: boolean;
  photos: GalleryPhoto[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademyCourse {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  instructor?: string;
  published: boolean;
  active: boolean;
  registrationOpen: boolean;
  effectiveRegistrationOpen?: boolean;
  regOpenDate?: string | null;
  regCloseDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademyEnrollment {
  id: string;
  courseId: string;
  enrollmentCode: string;
  accessToken: string;
  fullName: string;
  phone: string;
  parentPhone?: string;
  stage?: string;
  grade?: string;
  age?: number;
  status: 'active' | 'pending' | 'removed';
  enrolledAt: string;
}

export interface AcademySession {
  id: string;
  courseId: string;
  titleAr: string;
  titleEn: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
  instructions?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademyNotification {
  id: string;
  courseId: string;
  groupId?: string | null;
  sessionId?: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  meetingLink?: string;
  sessionDate?: string;
  startTime?: string;
  endTime?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Stage 4: Team Member Accounts, RBAC & Trusted Devices
// ---------------------------------------------------------------------------
export type PlatformUserRole =
  | 'super_admin'
  | 'admin'
  | 'department_head'
  | 'team_member'
  | 'tekvory_supervisor'
  | 'teacher'
  | 'student';

export interface PlatformUser {
  id: string;
  username: string;
  displayNameAr: string;
  displayNameEn: string;
  email?: string;
  phone?: string;
  role: PlatformUserRole;
  status: 'active' | 'disabled';
  departmentIds: string[];
  tekvoryGroupIds: string[];
  teamMemberId?: string | null;
  forcePasswordChange: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserSessionInfo {
  id: string;
  deviceLabel: string;
  userAgentSummary: string;
  ipMasked: string;
  isTrustedDevice: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface AuthSessionState {
  user: PlatformUser;
  accessToken: string;
  sessionId: string;
  expiresAt: number;
  isTrustedDevice: boolean;
}

// ---------------------------------------------------------------------------
// Stage 5: Organizational Team Management, Career Timeline, Tasks, Points & Promotions
// ---------------------------------------------------------------------------
export interface DepartmentItem {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  headUserIds: string[];
  color?: string;
  order: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PositionItem {
  id: string;
  titleAr: string;
  titleEn: string;
  departmentId?: string | null;
  levelOrder: number;
  isLeadership: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberAssignment {
  id: string;
  departmentId: string;
  departmentNameAr?: string;
  departmentNameEn?: string;
  positionId: string;
  positionTitleAr?: string;
  positionTitleEn?: string;
  project?: string;
  isPrimary?: boolean;
  assignedAt: string;
}

export interface TeamMemberProfileExtended extends TeamMember {
  userId?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  bioAr?: string;
  bioEn?: string;
  responsibilities?: string;
  skills?: string[];
  achievements?: string[];
  joinDate?: string;
  status?: 'active' | 'inactive' | 'alumni';
  assignments?: MemberAssignment[];
  pointsTotal?: number;
}

export interface CareerEvent {
  id: string;
  memberId: string;
  userId?: string | null;
  eventType:
    | 'joined'
    | 'assigned'
    | 'promoted'
    | 'role_updated'
    | 'achievement'
    | 'status_changed';
  titleAr: string;
  titleEn: string;
  detailsAr?: string;
  detailsEn?: string;
  departmentName?: string;
  positionTitle?: string;
  effectiveDate: string;
  recordedBy: string;
  createdAt: string;
}

export interface TeamTask {
  id: string;
  title: string;
  description?: string;
  departmentId: string;
  assigneeUserId: string;
  assigneeName: string;
  createdByUserId: string;
  createdByName: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'submitted' | 'completed';
  dueDate?: string | null;
  deliverableUrl?: string;
  deliverableNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PointsLedgerEntry {
  id: string;
  memberId: string;
  userId?: string | null;
  memberName: string;
  departmentId?: string | null;
  delta: number;
  category: 'contribution' | 'task' | 'initiative' | 'mentorship' | 'adjustment';
  reason: string;
  status: 'approved' | 'pending_admin' | 'rejected';
  issuedById: string;
  issuedByName: string;
  approvedById?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}

export interface PromotionRequest {
  id: string;
  memberId: string;
  userId?: string | null;
  memberName: string;
  currentRoleLabel: string;
  targetDepartmentId?: string | null;
  targetPositionId: string;
  targetPositionTitleAr: string;
  targetPositionTitleEn: string;
  justification: string;
  advisoryPointsAtRequest: number;
  requestedById: string;
  requestedByName: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  beforeJson?: string | null;
  afterJson?: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Stage 6: TEKVORY Dynamic Groups, Manual InstaPay Verification & Supervisor Portal
// ---------------------------------------------------------------------------
export interface TekvoryInstaPayInfo {
  isFree: boolean;
  handleOrPhone: string;
  recipientName: string;
  amountEgp: number;
  instructionsAr?: string;
  instructionsEn?: string;
}

export interface AcademyGroup {
  id: string;
  courseId: string;
  nameAr: string;
  nameEn: string;
  scheduleSummary?: string;
  capacity?: number | null;
  enrolledCount?: number;
  enrollmentStatus: 'open' | 'closed' | 'full';
  supervisorUserIds: string[];
  supervisorNames?: string[];
  whatsappLink?: string;
  instapayInfo: TekvoryInstaPayInfo;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyEnrollmentExtended extends Omit<AcademyEnrollment, 'status'> {
  groupId?: string;
  groupNameAr?: string;
  groupNameEn?: string;
  paymentStatus?: 'not_required' | 'submitted' | 'confirmed' | 'rejected';
  paymentReference?: string;
  paymentReceiptDataUrl?: string | null;
  paymentSubmittedAt?: string | null;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  rejectionReason?: string | null;
  status: 'active' | 'pending' | 'pending_verification' | 'rejected' | 'removed';
}

export interface AcademyGroupProgress {
  id: string;
  groupId: string;
  enrollmentId: string;
  studentName: string;
  attendancePercent: number;
  completedSessions: number;
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Stage 7: Real Background Web Push Notifications
// ---------------------------------------------------------------------------
export type PushAudienceType =
  | 'all'
  | 'team_members'
  | 'department'
  | 'individual_member'
  | 'students'
  | 'tekvory_group'
  | 'event_applicants'
  | 'role';

export interface PushNotificationPreferences {
  announcements: boolean;
  teamTasks: boolean;
  tekvoryUpdates: boolean;
  eventAlerts: boolean;
}

export interface PushCampaignRecord {
  id: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  audienceType: PushAudienceType;
  audienceTargetId?: string | null;
  targetView?: string;
  sentCount: number;
  failedCount: number;
  prunedCount: number;
  createdByName: string;
  createdAt: string;
}


