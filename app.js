import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-analytics.js";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  isSignInWithEmailLink,
  linkWithCredential,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithCustomToken,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  addDoc,
  collection,
  collectionGroup,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";
import { adminUids, firebaseConfig } from "./firebase-config.js";

const useEmulators = ["localhost", "127.0.0.1"].includes(location.hostname)
  && new URLSearchParams(location.search).get("emulator") === "1";
const app = initializeApp(useEmulators
  ? {
    ...firebaseConfig,
    apiKey: "demo-api-key",
    authDomain: "demo-al-bayan.firebaseapp.com",
    projectId: "demo-al-bayan",
  }
  : firebaseConfig);
if (!useEmulators) getAnalytics(app);
const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app);
const submitExamAttemptCall = httpsCallable(functions, "submitExamAttempt");
const gradeExamAttemptCall = httpsCallable(functions, "gradeExamAttempt");
const migrateLegacyExamsCall = httpsCallable(functions, "migrateLegacyExams");
const loginStudentWithCodeCall = httpsCallable(functions, "loginStudentWithCode");
const getParentExamDashboardCall = httpsCallable(functions, "getParentExamDashboard");
if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
const root = document.querySelector("#root");
const grades = ["الأول الثانوي", "الثاني الثانوي", "الثالث الثانوي"];
const tracks = ["عربي", "لغات"];
const courseTrackOptions = ["عربي", "لغات", "كلاهما"];
const MAX_LESSON_QUESTIONS = 100;
const state = {
  user: null,
  profile: null,
  admin: false,
  device: null,
  deviceError: "",
  adminDeviceCount: 0,
  studentLoginCode: null,
  authReady: false,
  busy: false,
  error: "",
  notice: "",
  emailLinkSent: false,
  emailLinkEmail: "",
  emailLinkCredential: null,
  emailLinkConflict: false,
  loginFaqOpen: false,
  parentDashboard: null,
  nav: "home",
  navHistory: [],
  courses: [],
  coursesLoading: true,
  platforms: [],
  platformsLoading: true,
  announcementsLoading: true,
  groupChatLocked: false,
  catalogCount: 0,
  availableExamCount: 0,
  examCountByCourse: {},
  completedExamCount: 0,
  studentCount: 0,
  chapters: [],
  lessons: [],
  selectedCourse: null,
  selectedChapterId: "",
  selectedLesson: null,
  translatedLesson: null,
  translationRequestVersion: 0,
  chatMessages: [],
  supportRooms: [],
  supportRoom: null,
  supportPreviews: {},
  supportDraftOpen: false,
  announcements: [],
  announcementSlideIndex: 0,
  unreadAnnouncementIds: [],
  warnings: [],
  students: [],
  deviceCounts: {},
  gradingAttempts: [],
  selectedGradingExamId: "",
  selectedGradingAttemptId: "",
  examProgress: null,
  examProgressLoading: false,
  examAttempt: null,
  examStartedLessonId: "",
  examStartedAt: 0,
  examSubmissionStartedAt: 0,
  examTimedOut: false,
  examAnswerDraft: {},
  examSubmitConfirmed: false,
  editingExamKey: null,
  legacyExamsChecked: false,
  supportTarget: "",
  search: "",
  referralCode: new URLSearchParams(location.search).get("ref") || "",
  whatsappShareDraft: null,
  installPrompt: null,
  installed: false,
  modal: isSignInWithEmailLink(auth, location.href) ? "email-link-complete" : "",
  logoutReturnModal: "",
  editingCourseId: null,
  editingExternalPlatformId: null,
  editingChapterId: null,
  editingLessonId: null,
  chatText: "",
};

const unsubscribers = new Map();
const localLessonTranslations = new Map();
let sharedDataSubscriptionKey = null;
let lessonSubscriptionCourseId = null;
let lessonSubscriptionVersion = 0;
let announcementExpiryTimer = null;
let announcementCarouselTimer = null;
let announcementReadStateVersion = 0;
let chatExpiryTimer = null;
let supportReplyTimer = null;
let examCountdownInterval = null;
let examAttemptUnsubscribe = null;
const supportHistoryUpdates = new Set();
const supportHistoryRooms = new Set();
const supportPreviewLoads = new Set();
const announcementSeenWrites = new Set();

function h(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function validExternalPlatformUrl(value) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw new Error("أدخل رابطاً صحيحاً يبدأ بـ https:// أو http://.");
  }
  if (!["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error("أدخل رابطاً صحيحاً يبدأ بـ https:// أو http://.");
  }
  return url.href;
}

function latinDigits(value) {
  return String(value).replace(/[٠-٩۰-۹]/g, (digit) => {
    const codePoint = digit.codePointAt(0) || 0;
    return String(codePoint >= 0x06f0 ? codePoint - 0x06f0 : codePoint - 0x0660);
  });
}

function normalizeStudentName(value) {
  return String(value).normalize("NFKC").trim().replace(/\s+/g, " ");
}

function createStudentCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `AF${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function createNumericLoginCode() {
  const digits = [];
  while (digits.length < 8) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    for (const byte of bytes) {
      if (byte >= 250) continue;
      digits.push(String(byte % 10));
      if (digits.length === 8) break;
    }
  }
  return digits.join("");
}

function linkedLoginCode(user) {
  const provider = user?.providerData?.find((item) => item.providerId === "password");
  const email = provider?.email || "";
  const suffix = `@${app.options.projectId}.firebaseapp.com`;
  const code = email.endsWith(suffix) ? email.slice(0, -suffix.length) : "";
  return /^\d{8}$/.test(code) || /^\d{24}$/.test(code) ? code : null;
}

async function saveNumericLoginCode(uid, code) {
  if (!/^\d{8}$/.test(code)) throw new Error("كود الدخول يجب أن يتكون من 8 أرقام.");
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    throw new Error("سجّل الدخول إلى حساب الطالب قبل حفظ كود الدخول.");
  }
  const codeRef = doc(db, "profiles", uid, "privateAuth", "login");
  const existing = await getDoc(codeRef);
  const batch = writeBatch(db);
  if (existing.exists()) {
    if (existing.data().loginCode !== code) batch.update(codeRef, { loginCode: code });
  } else {
    batch.set(codeRef, { loginCode: code, createdAt: serverTimestamp() });
  }
  batch.set(doc(db, "loginCodes", code), {
    uid,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

function normalizeWhatsAppNumber(value) {
  let number = latinDigits(value).replace(/\D/g, "");
  if (number.startsWith("00")) number = number.slice(2);
  if (/^01\d{9}$/.test(number)) number = `20${number.slice(1)}`;
  else if (/^1\d{9}$/.test(number)) number = `20${number}`;
  if (!/^\d{8,15}$/.test(number)) {
    throw new Error("أدخل رقم واتساب صحيحاً مع مفتاح الدولة.");
  }
  return number;
}

async function hashWhatsAppNumber(number) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(number));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function messageFromError(error) {
  const code = error?.code || "";
  const message = error?.message || "";
  if (code === "auth/too-many-requests") return "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.";
  if (code === "auth/operation-not-allowed") {
    return "فعّل مزوّد Email/Password في إعدادات Firebase Authentication لتفعيل الدخول بالكود.";
  }
  if (code === "auth/requires-recent-login") return "سجّل الدخول إلى Google مجدداً ثم أعد تفعيل كود الدخول.";
  if (code.includes("already-exists")) {
    return message.includes("رقم الهاتف")
      ? "رقم الهاتف مستخدم بالفعل."
      : "الرقم مستخدم بالفعل، استخدم رقمًا آخر.";
  }
  if (code.includes("unauthenticated")) return "سجّل الدخول مرة أخرى.";
  if (code.includes("resource-exhausted")) return message || "تم الوصول إلى الحد المسموح.";
  if (code.includes("permission-denied") || /missing or insufficient permissions/i.test(message)) {
    return /missing or insufficient permissions/i.test(message)
      ? "ليس لديك صلاحية لتنفيذ هذا الإجراء."
      : message || "ليس لديك صلاحية لتنفيذ هذا الإجراء.";
  }
  if (code.includes("unavailable")) return "تعذر الاتصال بالخدمة. تحقق من الإنترنت وحاول مجدداً.";
  if (code === "functions/not-found") {
    return message && message.trim().toUpperCase() !== "NOT_FOUND"
      ? message
      : "خدمة Firebase المطلوبة غير منشورة. انشر الوظائف المحدّثة ثم حاول مرة أخرى.";
  }
  if (code === "functions/internal" || code === "functions/unknown") {
    return "حدث خطأ داخل خدمة Firebase أثناء تنفيذ العملية. حاول مرة أخرى، وإذا تكرر الخطأ راجع سجلات Cloud Functions.";
  }
  if (code.includes("internal") || message.trim().toUpperCase() === "INTERNAL") {
    return "حدث خطأ أثناء تنفيذ العملية. حاول مرة أخرى.";
  }
  return message || "حدث خطأ غير متوقع. حاول مرة أخرى.";
}

function loginCodeSetupError(error) {
  if (error?.code === "auth/operation-not-allowed") {
    return "فعّل مزوّد Email/Password في إعدادات Firebase Authentication لتفعيل الدخول بالكود.";
  }
  if (error?.code === "auth/email-already-in-use") {
    return "هذا الكود مستخدم بالفعل. حاول تحديث الكود مرة أخرى.";
  }
  if (error?.code === "auth/invalid-credential") {
    return "تعذر التحقق من الكود السابق. سجّل الدخول بحساب Google ثم حاول التحديث.";
  }
  if (error?.code === "permission-denied" || error?.code === "firestore/permission-denied") {
    return "تعذر حفظ كود الدخول. انشر قواعد Firestore المحدّثة ثم أعد المحاولة.";
  }
  return messageFromError(error);
}

function fail(error) {
  state.error = messageFromError(error);
  state.notice = "";
  render();
}

function notify(message) {
  state.notice = message;
  state.error = "";
  render();
}

function timestampText(value, includeTime = false) {
  if (!value?.toDate) return "";
  return value.toDate().toLocaleString("ar-EG", includeTime
    ? { dateStyle: "short", timeStyle: "short" }
    : { dateStyle: "medium" });
}

function remainingReferrals() {
  return Math.max(10 - Number(state.profile?.whatsappShareCount || 0), 0);
}

function normalizeCourseFilterValues(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") {
    return value.split(/[،,]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function courseFilterLabel(value) {
  const values = normalizeCourseFilterValues(value);
  if (!values.length) return "الكل";
  if (values.length === 1) return values[0];
  return values.join(" / ");
}

function courseAudienceFilters(course) {
  const allowedGrades = normalizeCourseFilterValues(course.grade).filter((grade) => grades.includes(grade));
  const allowedTracks = normalizeCourseFilterValues(course.track)
    .filter((track) => courseTrackOptions.includes(track));
  return {
    grades: allowedGrades.length ? allowedGrades : grades,
    tracks: allowedTracks.length ? allowedTracks : ["كلاهما"],
  };
}

function courseAudienceKeys(course) {
  const filters = courseAudienceFilters(course);
  const expandedTracks = filters.tracks.includes("كلاهما") ? tracks : filters.tracks;
  return filters.grades.flatMap((grade) =>
    expandedTracks.map((track) => `${grade}|${track}`));
}

function canTranslateLesson(lesson) {
  return !state.admin
    && state.profile?.track === "لغات"
    && state.selectedCourse?.translationEnabled !== false
    && lesson?.translationEnabled !== false;
}

const LOCAL_CODE_SAMPLE_PATTERN = /```[\s\S]*?```|`[^`]*`|\b(?:console(?:\.[A-Za-z_$][\w$]*)*|print|input|prompt|alert)\s*\([^)]*\)/gu;
const LOCAL_TRANSLATION_PAIRS = [
  ["إجابة", "answer"], ["الإجابة", "the answer"], ["سؤال", "question"], ["السؤال", "the question"],
  ["اختر الإجابة الصحيحة", "choose the correct answer"], ["اختر", "choose"], ["الصحيح", "correct"],
  ["ما هو", "what is"], ["ما هي", "what is"], ["ما يلي", "the following"], ["أي مما يلي", "which of the following"],
  ["أكمل الفراغات", "fill in the blanks"], ["صح أم خطأ", "true or false"], ["الإجابة هي", "the answer is"],
  ["اكتب برنامج", "write a program"], ["اكتب", "write"], ["أوجد قيمة", "find the value"], ["أوجد", "find"],
  ["احسب قيمة", "calculate the value"], ["احسب", "calculate"], ["اطبع النتيجة", "print the result"],
  ["اطبع", "print"], ["أدخل", "enter"], ["النتيجة", "the result"], ["قيمة", "value"],
  ["برنامج", "program"], ["البرنامج", "the program"], ["متغير", "variable"], ["المتغير", "the variable"],
  ["دالة", "function"], ["الدالة", "the function"], ["حلقة", "loop"], ["شرط", "condition"],
  ["مصفوفة", "array"], ["نص", "string"], ["رقم", "number"], ["عدد", "number"], ["حرف", "character"],
  ["إدخال", "input"], ["إخراج", "output"], ["ملف", "file"], ["قائمة", "list"], ["عنصر", "item"],
  ["مجموع", "sum"], ["المجموع", "the sum"], ["أكبر", "greater"], ["أصغر", "less"],
  ["يساوي", "equals"], ["يساوي", "equal"], ["إذا", "if"], ["وإلا", "otherwise"],
  ["ثم", "then"], ["أو", "or"], ["ليس", "not"], ["نعم", "yes"], ["لا", "no"],
  ["صحيح", "true"], ["خطأ", "false"], ["من", "from"], ["إلى", "to"], ["في", "in"],
  ["على", "on"], ["مع", "with"], ["قبل", "before"], ["بعد", "after"], ["كل", "each"],
  ["الأول", "first"], ["الثاني", "second"], ["الثالث", "third"], ["التالي", "next"],
  ["السابق", "previous"], ["مرحبا", "hello"], ["شكرا", "thank you"], ["لغة", "language"],
  ["اللغة", "the language"], ["برمجة", "programming"], ["البرمجة", "programming"],
  ["تعلم", "learn"], ["استخدم", "use"], ["يحتوي", "contains"], ["يسمى", "called"],
  ["هو", "is"], ["هي", "is"], ["يكون", "be"], ["تكون", "be"],
  ["what is", "ما هو"], ["what are", "ما هي"], ["which of the following", "أي مما يلي"],
  ["ما الإجابة", "what is the answer"], ["ما الناتج", "what is the output"],
  ["ماذا يطبع هذا البرنامج", "what does this program print"],
  ["choose the correct answer", "اختر الإجابة الصحيحة"], ["the answer is", "الإجابة هي"],
  ["write a program", "اكتب برنامج"], ["find the value", "أوجد قيمة"], ["calculate the value", "احسب قيمة"],
  ["print the result", "اطبع النتيجة"], ["true or false", "صح أم خطأ"], ["fill in the blanks", "أكمل الفراغات"],
];

function normalizeTranslationWord(word) {
  return word.toLocaleLowerCase("en")
    .replace(/[\u064b-\u065f\u0670]/gu, "")
    .replace(/[أإآ]/gu, "ا");
}

function createTranslationDictionary(sourceIndex, targetIndex) {
  const words = new Map();
  const phrases = [];
  for (const pair of LOCAL_TRANSLATION_PAIRS) {
    const source = pair[sourceIndex];
    const target = pair[targetIndex];
    if (source.includes(" ")) phrases.push([source, target]);
    else words.set(normalizeTranslationWord(source), target);
  }
  phrases.sort((first, second) => second[0].length - first[0].length);
  return { words, phrases };
}

const localTranslationDictionaries = {
  "ar-en": createTranslationDictionary(0, 1),
  "en-ar": createTranslationDictionary(1, 0),
};

function translateTextLocally(text, direction) {
  const dictionary = localTranslationDictionaries[direction];
  let translated = String(text || "");
  const preservedCode = [];
  translated = translated.replace(
    LOCAL_CODE_SAMPLE_PATTERN,
    (snippet) => `\uE000${preservedCode.push(snippet) - 1}\uE001`,
  );
  for (const [source, target] of dictionary.phrases) {
    const escapedSource = source.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const phrasePattern = new RegExp(
      `(^|[^\\p{L}\\p{M}\\p{N}])${escapedSource}(?=$|[^\\p{L}\\p{M}\\p{N}])`,
      "giu",
    );
    translated = translated.replace(phrasePattern, (_match, prefix) => `${prefix}${target}`);
  }
  translated = translated.replace(/[\p{L}\p{M}\p{N}]+/gu, (word) => (
    dictionary.words.get(normalizeTranslationWord(word)) || word
  ));
  return translated.replace(/\uE000(\d+)\uE001/gu, (_match, index) => preservedCode[Number(index)]);
}

function lessonTranslationDirection(lesson) {
  const texts = [
    lesson.title,
    lesson.chapterTitle,
    ...(lesson.entries || []).flatMap((entry) => [entry.question, entry.answer]),
  ].map((text) => String(text || "")).join(" ").replace(LOCAL_CODE_SAMPLE_PATTERN, "");
  const arabicLetters = (texts.match(/[\u0600-\u06ff]/gu) || []).length;
  const englishLetters = (texts.match(/[a-z]/giu) || []).length;
  return arabicLetters >= englishLetters ? "ar-en" : "en-ar";
}

function lessonTranslationSource(lesson) {
  return JSON.stringify([
    lesson.id,
    lesson.title,
    lesson.chapterTitle,
    lesson.entries || [],
  ]);
}

function translateLessonLocally(lesson, direction) {
  const entries = lesson.entries || [];
  const texts = [
    lesson.title || "",
    lesson.chapterTitle || "",
    ...entries.flatMap((entry) => [entry.question || "", entry.answer || ""]),
  ];
  const translatedTexts = texts.map((text) => translateTextLocally(text, direction));
  return {
    direction: direction === "ar-en" ? "ltr" : "rtl",
    title: translatedTexts[0],
    chapterTitle: translatedTexts[1],
    entries: entries.map((entry, index) => ({
      ...entry,
      question: translatedTexts[2 + index * 2],
      answer: translatedTexts[3 + index * 2],
    })),
  };
}

async function loadLessonTranslation(lesson) {
  const requestVersion = ++state.translationRequestVersion;
  state.translatedLesson = null;
  if (!canTranslateLesson(lesson)) {
    render();
    return;
  }
  const source = lessonTranslationSource(lesson);
  const cached = localLessonTranslations.get(source);
  const translation = cached || translateLessonLocally(lesson, lessonTranslationDirection(lesson));
  if (requestVersion === state.translationRequestVersion
    && state.selectedLesson?.id === lesson.id) {
    state.translatedLesson = { id: lesson.id, ...translation };
    if (!cached) {
      localLessonTranslations.set(source, translation);
      if (localLessonTranslations.size > 20) {
        localLessonTranslations.delete(localLessonTranslations.keys().next().value);
      }
    }
  }
  render();
}

function allAudienceKeys() {
  return grades.flatMap((grade) => tracks.map((track) => `${grade}|${track}`));
}

function currentAudienceKey(profile) {
  return `${profile.grade}|${profile.track}`;
}

const audienceMigrations = new Set();
const migratedAudienceCourses = new Set();
function audienceCourseRef(audienceKey, courseId) {
  return doc(db, "studentCatalog", audienceKey, "courses", courseId);
}

function audienceContentRef(audienceKey, courseId, collectionName, contentId) {
  return doc(db, "studentCatalog", audienceKey, "courses", courseId, collectionName, contentId);
}

async function commitAudienceIndexOperations(operations) {
  for (let offset = 0; offset < operations.length; offset += 450) {
    const batch = writeBatch(db);
    for (const operation of operations.slice(offset, offset + 450)) {
      if (operation.delete) batch.delete(operation.ref);
      else batch.set(operation.ref, operation.data);
    }
    await batch.commit();
  }
}

async function syncAudienceIndex(course, chapters, lessons, previousAudienceKeys = []) {
  const audienceKeys = courseAudienceKeys(course);
  const currentKeys = new Set(audienceKeys);
  const staleKeys = new Set(previousAudienceKeys.filter((key) => !currentKeys.has(key)));
  const operations = [];

  for (const audienceKey of audienceKeys) {
    operations.push({
      ref: audienceCourseRef(audienceKey, course.id),
      data: { ...course, audienceKeys },
    });
  }
  for (const [collectionName, snapshot] of [["chapters", chapters], ["lessons", lessons]]) {
    for (const item of snapshot.docs) {
      const itemData = item.data();
      const itemKeys = Array.isArray(itemData.audienceKeys) && itemData.audienceKeys.length
        ? itemData.audienceKeys
        : previousAudienceKeys;
      itemKeys.forEach((key) => {
        if (!currentKeys.has(key)) staleKeys.add(key);
      });
      for (const audienceKey of audienceKeys) {
        operations.push({
          ref: audienceContentRef(audienceKey, course.id, collectionName, item.id),
          data: { ...itemData, audienceKeys },
        });
      }
      for (const audienceKey of itemKeys) {
        if (!currentKeys.has(audienceKey)) {
          operations.push({
            ref: audienceContentRef(audienceKey, course.id, collectionName, item.id),
            delete: true,
          });
        }
      }
    }
  }
  for (const audienceKey of staleKeys) {
    operations.push({ ref: audienceCourseRef(audienceKey, course.id), delete: true });
  }
  await commitAudienceIndexOperations(operations);
}

async function syncAudienceItems(course, collectionName, documents) {
  const audienceKeys = courseAudienceKeys(course);
  if (!audienceKeys.length) return;
  const currentKeys = new Set(audienceKeys);
  const operations = [];
  for (const item of documents) {
    const itemData = item.data();
    const previousKeys = Array.isArray(itemData.audienceKeys) ? itemData.audienceKeys : [];
    for (const audienceKey of audienceKeys) {
      operations.push({
        ref: audienceContentRef(audienceKey, course.id, collectionName, item.id),
        data: { ...itemData, audienceKeys },
      });
    }
    for (const audienceKey of previousKeys) {
      if (!currentKeys.has(audienceKey)) {
        operations.push({
          ref: audienceContentRef(audienceKey, course.id, collectionName, item.id),
          delete: true,
        });
      }
    }
  }
  await commitAudienceIndexOperations(operations);
}

async function saveEducationRecord(collectionName, existingRecord, data, examAnswerKey = null) {
  const recordRef = existingRecord
    ? doc(db, collectionName, existingRecord.id)
    : doc(collection(db, collectionName));
  const previousAudienceKeys = Array.isArray(existingRecord?.audienceKeys)
    ? existingRecord.audienceKeys
    : [];
  const audienceKeys = Array.isArray(data.audienceKeys) ? data.audienceKeys : [];
  const existingData = { ...existingRecord };
  delete existingData.id;
  const recordData = { ...existingData, ...data };
  const batch = writeBatch(db);

  if (existingRecord) batch.update(recordRef, data);
  else batch.set(recordRef, data);

  for (const audienceKey of audienceKeys) {
    batch.set(audienceContentRef(audienceKey, data.courseId, collectionName, recordRef.id), recordData);
  }
  for (const audienceKey of previousAudienceKeys) {
    if (!audienceKeys.includes(audienceKey)) {
      batch.delete(audienceContentRef(audienceKey, data.courseId, collectionName, recordRef.id));
    }
  }
  if (collectionName === "lessons") {
    const answerKeyRef = doc(db, "examAnswerKeys", recordRef.id);
    if (examAnswerKey) {
      batch.set(answerKeyRef, {
        lessonId: recordRef.id,
        answers: examAnswerKey,
        updatedAt: serverTimestamp(),
      });
    } else if (existingRecord?.type === "exam") {
      batch.delete(answerKeyRef);
    }
  }
  await batch.commit();
  return recordRef.id;
}

async function saveCourseAudienceCopies(existingCourse, courseData) {
  const courseRef = existingCourse
    ? doc(db, "courses", existingCourse.id)
    : doc(collection(db, "courses"));
  const courseId = existingCourse?.id || courseRef.id;
  const previousAudienceKeys = Array.isArray(existingCourse?.audienceKeys)
    ? existingCourse.audienceKeys
    : existingCourse ? courseAudienceKeys(existingCourse) : [];
  const audienceKeys = Array.isArray(courseData.audienceKeys) ? courseData.audienceKeys : [];
  const existingData = { ...existingCourse };
  delete existingData.id;
  const audienceData = { ...existingData, ...courseData, id: courseId };
  const batch = writeBatch(db);
  if (existingCourse) batch.update(courseRef, courseData);
  else batch.set(courseRef, courseData);

  for (const audienceKey of audienceKeys) {
    batch.set(audienceCourseRef(audienceKey, courseId), audienceData);
  }
  for (const audienceKey of previousAudienceKeys) {
    if (!audienceKeys.includes(audienceKey)) {
      batch.delete(audienceCourseRef(audienceKey, courseId));
    }
  }
  await batch.commit();
  return courseId;
}

async function migrateCourseAudience(course) {
  const audienceKeys = courseAudienceKeys(course);
  const previousCourse = state.courses.find((item) => item.id === course.id);
  const previousAudienceKeys = previousCourse
    ? courseAudienceKeys(previousCourse)
    : Array.isArray(course.audienceKeys) ? course.audienceKeys : audienceKeys;
  const migrationKey = `${course.id}:${JSON.stringify([audienceKeys, course.grade, course.track])}:${course.title}:${course.description || ""}`;
  if (!audienceKeys.length || audienceMigrations.has(migrationKey) || migratedAudienceCourses.has(migrationKey)) return;
  audienceMigrations.add(migrationKey);
  try {
    const updates = [];
    if (JSON.stringify(course.audienceKeys || []) !== JSON.stringify(audienceKeys)) {
      updates.push(updateDoc(doc(db, "courses", course.id), { audienceKeys }));
    }
    const [chapters, lessons] = await Promise.all([
      getDocs(query(collection(db, "chapters"), where("courseId", "==", course.id))),
      getDocs(query(collection(db, "lessons"), where("courseId", "==", course.id))),
    ]);
    for (const snapshot of [chapters, lessons]) {
      for (let offset = 0; offset < snapshot.docs.length; offset += 450) {
        const batch = writeBatch(db);
        let changed = false;
        for (const item of snapshot.docs.slice(offset, offset + 450)) {
          if (JSON.stringify(item.data().audienceKeys || []) === JSON.stringify(audienceKeys)) continue;
          batch.update(item.ref, { audienceKeys });
          changed = true;
        }
        if (changed) updates.push(batch.commit());
      }
    }
    await Promise.all(updates);
    await syncAudienceIndex(course, chapters, lessons, previousAudienceKeys);
    migratedAudienceCourses.add(migrationKey);
  } catch (error) {
    console.error(`Could not update audience filters for course ${course.id}.`, error);
    fail(error);
  } finally {
    audienceMigrations.delete(migrationKey);
  }
}

function learnCatalogCount() {
  return Number(state.catalogCount || 0);
}

function clearDashboardExamCountListeners() {
  for (const key of [...unsubscribers.keys()]) {
    if (key === "dashboard-exam-count" || key.startsWith("dashboard-exam-count:")
      || key === "dashboard-completed-exam-count") {
      unsubscribers.get(key)?.();
      unsubscribers.delete(key);
    }
  }
  state.availableExamCount = 0;
  state.examCountByCourse = {};
  state.completedExamCount = 0;
}

function listenDashboardExamCounts(courses = []) {
  if (state.admin) {
    listen("dashboard-exam-count", query(collection(db, "lessons"), where("type", "==", "exam")), (snapshot) => {
      if (!state.admin) return;
      state.availableExamCount = snapshot.size;
      render();
    });
    return;
  }

  const audienceKey = currentAudienceKey(state.profile);
  const desiredKeys = new Set(courses.map((course) => `dashboard-exam-count:${audienceKey}:${course.id}`));
  for (const key of [...unsubscribers.keys()]) {
    if (key.startsWith("dashboard-exam-count:") && !desiredKeys.has(key)) {
      unsubscribers.get(key)?.();
      unsubscribers.delete(key);
      const remainingCounts = { ...state.examCountByCourse };
      delete remainingCounts[key];
      state.examCountByCourse = remainingCounts;
    }
  }
  for (const course of courses) {
    const key = `dashboard-exam-count:${audienceKey}:${course.id}`;
    if (unsubscribers.has(key)) continue;
    listen(key, query(
      collection(db, "studentCatalog", audienceKey, "courses", course.id, "lessons"),
      where("type", "==", "exam"),
    ), (snapshot) => {
      if (currentAudienceKey(state.profile) !== audienceKey
        || !state.courses.some((item) => item.id === course.id)) return;
      state.examCountByCourse = { ...state.examCountByCourse, [key]: snapshot.size };
      state.availableExamCount = Object.values(state.examCountByCourse)
        .reduce((total, count) => total + count, 0);
      render();
    });
  }
  state.availableExamCount = Object.values(state.examCountByCourse)
    .reduce((total, count) => total + count, 0);
}

function listenCompletedExamCount() {
  const admin = state.admin;
  const studentUid = state.user?.uid;
  const attemptsQuery = admin
    ? collection(db, "examAttempts")
    : query(collection(db, "examAttempts"), where("studentUid", "==", studentUid));
  listen("dashboard-completed-exam-count", attemptsQuery, (snapshot) => {
    if (state.admin !== admin || (!admin && state.user?.uid !== studentUid)) return;
    state.completedExamCount = admin
      ? snapshot.size
      : new Set(snapshot.docs
        .map((attempt) => attempt.data().lessonId)
        .filter((lessonId) => typeof lessonId === "string" && lessonId.length > 0)).size;
    render();
  });
}

function studentCommunityCount() {
  const studentCount = Number(state.studentCount);
  return Number.isFinite(studentCount) ? Math.max(0, Math.floor(studentCount)) : 0;
}

function clearSubscriptions() {
  stopExamCountdown();
  for (const unsubscribe of unsubscribers.values()) unsubscribe();
  unsubscribers.clear();
  state.availableExamCount = 0;
  state.examCountByCourse = {};
  state.completedExamCount = 0;
  stopExamAttemptListener();
  sharedDataSubscriptionKey = null;
  lessonSubscriptionCourseId = null;
  lessonSubscriptionVersion += 1;
  window.clearTimeout(announcementExpiryTimer);
  window.clearInterval(announcementCarouselTimer);
  window.clearTimeout(chatExpiryTimer);
  window.clearTimeout(supportReplyTimer);
  announcementExpiryTimer = null;
  announcementCarouselTimer = null;
  chatExpiryTimer = null;
  supportReplyTimer = null;
  state.announcementSlideIndex = 0;
  state.unreadAnnouncementIds = [];
  announcementReadStateVersion += 1;
}

function listen(key, reference, next, error = fail) {
  unsubscribers.get(key)?.();
  unsubscribers.set(key, onSnapshot(reference, next, error));
}

function stopExamAttemptListener() {
  examAttemptUnsubscribe?.();
  examAttemptUnsubscribe = null;
}

function watchExamAttempt(attemptId) {
  stopExamAttemptListener();
  if (!attemptId) return;
  examAttemptUnsubscribe = onSnapshot(doc(db, "examAttempts", attemptId), (snapshot) => {
    state.examAttempt = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
    render();
  }, fail);
}

async function loadStudentExamProgress(lesson) {
  stopExamCountdown();
  stopExamAttemptListener();
  state.examProgress = null;
  state.examAttempt = null;
  state.examStartedLessonId = "";
  state.examStartedAt = 0;
  state.examSubmissionStartedAt = 0;
  state.examTimedOut = false;
  state.examAnswerDraft = {};
  state.examSubmitConfirmed = false;
  state.examProgressLoading = true;
  render();
  try {
    const progressSnapshot = await getDoc(doc(db, "examProgress", `${lesson.id}_${state.user.uid}`));
    state.examProgress = progressSnapshot.exists()
      ? { lessonId: lesson.id, ...progressSnapshot.data() }
      : { lessonId: lesson.id, attemptsUsed: 0, attemptLimit: lesson.attemptLimit };
    if (state.examProgress.latestAttemptId) watchExamAttempt(state.examProgress.latestAttemptId);
    const savedSession = readExamSession(lesson.id);
    if (savedSession) {
      state.examStartedLessonId = lesson.id;
      state.examStartedAt = savedSession.startedAt;
      state.examAnswerDraft = savedSession.answers;
      state.examTimedOut = savedSession.timedOut
        || (examDurationMinutes(lesson) > 0
          && Date.now() >= savedSession.startedAt + examDurationMinutes(lesson) * 60_000);
    }
  } catch (error) {
    fail(error);
  } finally {
    state.examProgressLoading = false;
    render();
    if (state.examStartedLessonId === lesson.id) startExamCountdown();
  }
}

function examSessionKey(lessonId) {
  return state.user?.uid && lessonId
    ? `al-bayan-exam:${state.user.uid}:${lessonId}`
    : "";
}

function readExamSession(lessonId) {
  const key = examSessionKey(lessonId);
  if (!key) return null;
  try {
    const saved = sessionStorage.getItem(key);
    if (!saved) return null;
    const session = JSON.parse(saved);
    if (!Number.isFinite(session.startedAt) || session.startedAt <= 0
      || !session.answers || typeof session.answers !== "object" || Array.isArray(session.answers)) {
      throw new Error("بيانات جلسة الامتحان المحفوظة غير صالحة.");
    }
    return {
      startedAt: session.startedAt,
      answers: session.answers,
      timedOut: session.timedOut === true,
    };
  } catch (error) {
    try {
      sessionStorage.removeItem(key);
    } catch (removeError) {
      console.error("Could not remove invalid saved exam session.", removeError);
    }
    console.error("Could not restore saved exam session.", error);
    fail(error);
    return null;
  }
}

function saveExamSession() {
  const key = examSessionKey(state.examStartedLessonId);
  if (!key || !state.examStartedAt) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({
      startedAt: state.examStartedAt,
      answers: state.examAnswerDraft,
      timedOut: state.examTimedOut,
    }));
  } catch (error) {
    console.error("Could not save the student's exam session.", error);
    state.error = "تعذر حفظ نسخة احتياطية من إجاباتك على هذا الجهاز.";
  }
}

function clearExamSession(lessonId) {
  const key = examSessionKey(lessonId);
  if (!key) return;
  try {
    sessionStorage.removeItem(key);
  } catch (error) {
    console.error("Could not clear the completed exam session.", error);
  }
}

function examDurationMinutes(lesson) {
  const minutes = Number(lesson?.timeLimitMinutes || 0);
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 0;
}

function examCountdownText(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `الوقت المتبقي: ${hours ? `${String(hours).padStart(2, "0")}:` : ""}${minutes}:${seconds}`;
}

function stopExamCountdown() {
  if (examCountdownInterval !== null) window.clearInterval(examCountdownInterval);
  examCountdownInterval = null;
}

function startExamCountdown() {
  stopExamCountdown();
  const lesson = state.selectedLesson;
  const duration = examDurationMinutes(lesson);
  if (!lesson || state.examStartedLessonId !== lesson.id || !duration || !state.examStartedAt) return;
  const deadline = state.examStartedAt + duration * 60_000;
  const updateCountdown = () => {
    if (state.selectedLesson?.id !== lesson.id || state.examStartedLessonId !== lesson.id) {
      stopExamCountdown();
      return;
    }
    const remaining = Math.max(0, deadline - Date.now());
    const countdown = root.querySelector("[data-exam-countdown]");
    if (countdown) countdown.textContent = examCountdownText(remaining);
    if (remaining === 0) {
      stopExamCountdown();
      expireExamAttempt(lesson.id);
    }
  };
  updateCountdown();
  if (Date.now() < deadline) examCountdownInterval = window.setInterval(updateCountdown, 1000);
}

function expireExamAttempt(lessonId) {
  if (state.examStartedLessonId !== lessonId) return;
  const lesson = state.selectedLesson;
  const deadline = state.examStartedAt + examDurationMinutes(lesson) * 60_000;
  if (state.busy && state.examSubmissionStartedAt && state.examSubmissionStartedAt < deadline) return;
  const form = root.querySelector(".exam-attempt-form");
  if (form?.dataset.lesson === lessonId) state.examAnswerDraft = currentFormData(form);
  state.examTimedOut = true;
  saveExamSession();
  if (state.busy) return;
  if (!form || form.dataset.lesson !== lessonId) return;
  state.modal = "";
  state.error = "";
  state.examSubmitConfirmed = true;
  saveExamSession();
  form.requestSubmit();
}

let publicStatsWrite = "";
let publicStatsSync = Promise.resolve();
function syncPublicStats() {
  const counts = {
    courseCount: Math.max(0, Number(state.catalogCount) || 0),
    studentCount: Math.max(0, Number(state.studentCount) || 0),
  };
  const signature = `${counts.courseCount}:${counts.studentCount}`;
  if (publicStatsWrite === signature) return;
  publicStatsWrite = signature;
  publicStatsSync = publicStatsSync.then(() => setDoc(doc(db, "publicStats", "catalog"), {
    ...counts,
    updatedAt: serverTimestamp(),
  })).catch((error) => {
    if (publicStatsWrite === signature) publicStatsWrite = "";
    console.error("Could not sync public platform statistics.", error);
    fail(error);
  });
}

function listenCatalogCount() {
  listen("catalog-count", doc(db, "publicStats", "catalog"), (snapshot) => {
    state.catalogCount = snapshot.exists()
      ? Math.max(0, Number(snapshot.data().courseCount) || 0)
      : 0;
    state.studentCount = snapshot.exists()
      ? Math.max(0, Number(snapshot.data().studentCount) || 0)
      : 0;
    render();
  });
}

function supportReplyDeadline(room) {
  const repliedAt = room?.adminReplyAt?.toMillis?.();
  return repliedAt ? repliedAt + 24 * 60 * 60 * 1000 : 0;
}

function supportReplyExpired(room) {
  return Boolean(room && room.awaitingAdminReply === false
    && supportReplyDeadline(room) > 0
    && supportReplyDeadline(room) <= Date.now());
}

function scheduleSupportReplyDeadline() {
  window.clearTimeout(supportReplyTimer);
  supportReplyTimer = null;
  const deadline = supportReplyDeadline(state.supportRoom);
  if (state.supportRoom?.awaitingAdminReply === false && deadline > Date.now()) {
    supportReplyTimer = window.setTimeout(() => {
      supportReplyTimer = null;
      render();
    }, deadline - Date.now() + 50);
  }
}

async function preserveSupportHistory(messages) {
  const expiring = messages.filter((message) =>
    message.data().expiresAt != null && !supportHistoryUpdates.has(message.id));
  for (const message of expiring) supportHistoryUpdates.add(message.id);
  try {
    for (let offset = 0; offset < expiring.length; offset += 450) {
      const batch = writeBatch(db);
      for (const message of expiring.slice(offset, offset + 450)) {
        batch.update(message.ref, { expiresAt: null });
      }
      await batch.commit();
    }
  } catch (error) {
    console.error("Could not preserve existing support chat history.", error);
    fail(error);
    return false;
  } finally {
    for (const message of expiring) supportHistoryUpdates.delete(message.id);
  }
  return true;
}

async function preserveSupportRoomHistory(room) {
  if (supportHistoryRooms.has(room.id)) return;
  supportHistoryRooms.add(room.id);
  try {
    const snapshot = await getDocs(collection(db, "chatRooms", room.id, "messages"));
    if (!(await preserveSupportHistory(snapshot.docs))) supportHistoryRooms.delete(room.id);
  } catch (error) {
    supportHistoryRooms.delete(room.id);
    console.error(`Could not preserve support history for ${room.id}.`, error);
    fail(error);
  }
}

async function loadSupportPreview(room) {
  if (room.latestMessage || supportPreviewLoads.has(room.id)) return;
  supportPreviewLoads.add(room.id);
  try {
    const snapshot = await getDocs(query(
      collection(db, "chatRooms", room.id, "messages"),
      orderBy("createdAt", "desc"),
      limit(1),
    ));
    const latest = snapshot.docs[0];
    if (latest) {
      state.supportPreviews = {
        ...state.supportPreviews,
        [room.id]: latest.data(),
      };
      render();
    }
  } catch (error) {
    console.error(`Could not load preview for support room ${room.id}.`, error);
    fail(error);
  } finally {
    supportPreviewLoads.delete(room.id);
  }
}

function listenSupportInbox() {
  if (!state.admin) return;
  listen("support-inbox", query(collection(db, "chatRooms"), orderBy("updatedAt", "desc")), (snapshot) => {
    state.supportRooms = snapshot.docs
      .filter((item) => item.data().roomType === "support")
      .map((item) => ({ id: item.id, ...item.data() }));
    for (const room of state.supportRooms) {
      loadSupportPreview(room);
      preserveSupportRoomHistory(room);
    }
    render();
  });
}

function listenProfile(uid) {
  listen("profile", doc(db, "profiles", uid), (snapshot) => {
    state.profile = snapshot.exists() ? snapshot.data() : null;
    if (state.profile && state.device?.status === "active") {
      if (state.profile.isActive) {
        if (!unsubscribers.has("warnings")) listenWarnings(uid);
        if (!unsubscribers.has("student-login-code")) listenStudentLoginCode(uid);
      } else {
        state.warnings = [];
        state.chatMessages = [];
        state.supportRooms = [];
        state.supportRoom = null;
        state.supportPreviews = {};
        state.supportDraftOpen = false;
        state.studentLoginCode = null;
        state.whatsappShareDraft = null;
        unsubscribers.get("warnings")?.();
        unsubscribers.delete("warnings");
        unsubscribers.get("student-login-code")?.();
        unsubscribers.delete("student-login-code");
        for (const key of ["chat0", "chat1"]) {
          unsubscribers.get(key)?.();
          unsubscribers.delete(key);
        }
        for (const key of ["support-room", "support-inbox"]) {
          unsubscribers.get(key)?.();
          unsubscribers.delete(key);
        }
        state.supportRoom = null;
        state.supportRooms = [];
        window.clearTimeout(chatExpiryTimer);
        chatExpiryTimer = null;
        window.clearTimeout(supportReplyTimer);
        supportReplyTimer = null;
      }
      listenSharedData();
    }
    render();
  });
}

function listenWarnings(uid) {
  listen("warnings", query(
    collection(db, "profiles", uid, "warnings"),
    orderBy("createdAt", "desc"),
  ), (snapshot) => {
    state.warnings = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    render();
  });
}

function listenStudentLoginCode(uid) {
  listen("student-login-code", doc(db, "profiles", uid, "privateAuth", "login"), (snapshot) => {
    if (state.user?.uid !== uid) return;
    const storedCode = snapshot.exists() ? snapshot.data().loginCode : null;
    const authCode = linkedLoginCode(state.user);
    state.studentLoginCode = storedCode || authCode;
    render();
    const codeToSave = /^\d{8}$/.test(storedCode || "") ? storedCode : authCode;
    if (/^\d{8}$/.test(codeToSave || "")) {
      saveNumericLoginCode(uid, codeToSave).catch(fail);
    }
  });
}

function listenAnnouncements() {
  state.announcementsLoading = true;
  const announcementsQuery = state.admin
    ? query(collection(db, "announcements"), orderBy("createdAt", "desc"))
    : query(
      collection(db, "announcements"),
      where("hidden", "==", false),
      orderBy("createdAt", "desc"),
    );
  listen("announcements", announcementsQuery, (snapshot) => {
    state.announcements = snapshot.docs
        .filter((item) => state.admin || item.data().hidden !== true)
      .map((item) => ({ id: item.id, ...item.data() }));
    state.announcementsLoading = false;
    state.announcementSlideIndex = 0;
    if (state.admin) {
      state.unreadAnnouncementIds = [];
    } else if (state.nav === "updates") {
      markAnnouncementsSeen();
    } else {
      refreshUnreadAnnouncements();
    }
    render();
  }, (error) => {
    state.announcementsLoading = false;
    fail(error);
  });
}

function listenSharedData() {
  const subscriptionKey = state.admin
    ? `admin:${state.user?.uid || ""}`
    : `student:${state.user?.uid || ""}:${state.profile?.grade || ""}:${state.profile?.track || ""}:${state.profile?.isActive || false}:${state.profile?.whatsappShareCount || 0}`;
  if (sharedDataSubscriptionKey === subscriptionKey) return;
  clearDashboardExamCountListeners();
  sharedDataSubscriptionKey = subscriptionKey;
  if (!state.admin && (!state.profile || !state.profile.isActive)) {
    state.courses = [];
    state.coursesLoading = false;
    state.platforms = [];
    state.platformsLoading = false;
    state.catalogCount = 0;
    state.studentCount = 0;
    state.announcements = [];
    state.announcementsLoading = false;
    state.unreadAnnouncementIds = [];
    announcementReadStateVersion += 1;
    window.clearTimeout(announcementExpiryTimer);
    announcementExpiryTimer = null;
    for (const key of [...unsubscribers.keys()]) {
      if (key === "announcements" || key === "courses" || key === "courses-student"
        || key === "external-platforms" || key === "catalog-count") {
        unsubscribers.get(key)?.();
        unsubscribers.delete(key);
      }
    }
    return;
  }
  state.coursesLoading = true;
  state.platformsLoading = true;
  listenCatalogCount();
  if (state.admin) listenDashboardExamCounts();
  listenCompletedExamCount();
  for (const key of [...unsubscribers.keys()]) {
    if (key === "courses" || key === "courses-student") {
      unsubscribers.get(key)?.();
      unsubscribers.delete(key);
    }
  }
  const updateCourses = (records) => {
    const sortedRecords = records.slice().sort((a, b) =>
      (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    state.courses = sortedRecords;
    state.coursesLoading = false;
    if (!state.admin) listenDashboardExamCounts(sortedRecords);
    if (state.admin) {
      state.catalogCount = records.length;
      syncPublicStats();
    }
    if (state.selectedCourse) {
      const previousCourse = state.selectedCourse;
      state.selectedCourse = state.courses.find((course) => course.id === previousCourse.id) || null;
      if (!state.selectedCourse) {
        state.selectedChapterId = "";
        state.selectedLesson = null;
        state.translationRequestVersion += 1;
        state.translatedLesson = null;
        listenLessons(null);
      } else if ((previousCourse.translationEnabled !== false)
        !== (state.selectedCourse.translationEnabled !== false)
        && state.selectedLesson) {
        loadLessonTranslation(state.selectedLesson).catch(fail);
      }
    }
    render();
  };
  if (state.admin) {
    listen("courses", query(collection(db, "courses")), (snapshot) => {
      const records = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      records.forEach((course) => migrateCourseAudience(course));
      updateCourses(records);
    }, (error) => {
      state.coursesLoading = false;
      fail(error);
    });
  } else {
    const audienceKey = currentAudienceKey(state.profile);
    listen("courses-student", collection(db, "studentCatalog", audienceKey, "courses"), (snapshot) => {
      updateCourses(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }, (error) => {
      state.coursesLoading = false;
      fail(error);
    });
  }
  listen("external-platforms", collection(db, "externalPlatforms"), (snapshot) => {
    state.platforms = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    state.platformsLoading = false;
    render();
  }, (error) => {
    state.platformsLoading = false;
    fail(error);
  });
  listenAnnouncements();

  if (state.admin) {
    listen("students", query(collection(db, "profiles")), (snapshot) => {
      state.students = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      state.studentCount = state.students.length;
      syncPublicStats();
      render();
    });
    listen("deviceCounts", query(collectionGroup(db, "sessions"), where("active", "==", true)), (snapshot) => {
      const counts = {};
      for (const session of snapshot.docs) {
        const uid = session.ref.parent.parent?.id;
        if (uid) counts[uid] = (counts[uid] || 0) + 1;
      }
      state.deviceCounts = counts;
      state.adminDeviceCount = adminUids.reduce((total, uid) => total + (counts[uid] || 0), 0);
      render();
    });
  }
}

async function markAnnouncementsSeen() {
  if (!state.user || state.admin) return;
  const uid = state.user.uid;
  const announcements = state.announcements.slice();
  state.unreadAnnouncementIds = [];
  announcementReadStateVersion += 1;
  try {
    await Promise.all(announcements.map(async (announcement) => {
      const writeKey = `${announcement.id}:${uid}`;
      if (announcementSeenWrites.has(writeKey)) return;
      announcementSeenWrites.add(writeKey);
      try {
        const seenRef = doc(db, "announcements", announcement.id, "seen", uid);
        if (!(await getDoc(seenRef)).exists()) await setDoc(seenRef, { seenAt: serverTimestamp() });
      } finally {
        announcementSeenWrites.delete(writeKey);
      }
    }));
  } catch (error) {
    fail(error);
  }
}

async function refreshUnreadAnnouncements() {
  if (!state.user || state.admin) return;
  const uid = state.user.uid;
  const requestVersion = ++announcementReadStateVersion;
  const announcementIds = state.announcements.map((announcement) => announcement.id);
  try {
    const unreadIds = await Promise.all(announcementIds.map(async (id) => {
      const seenRef = doc(db, "announcements", id, "seen", uid);
      return (await getDoc(seenRef)).exists() ? null : id;
    }));
    if (requestVersion !== announcementReadStateVersion || state.user?.uid !== uid) return;
    state.unreadAnnouncementIds = unreadIds.filter(Boolean);
    render();
  } catch (error) {
    fail(error);
  }
}

function listenLessons(course) {
  if (!course) {
    lessonSubscriptionCourseId = null;
    lessonSubscriptionVersion += 1;
    state.chapters = [];
    state.lessons = [];
    for (const key of ["chapters", "lessons"]) {
      unsubscribers.get(key)?.();
      unsubscribers.delete(key);
    }
    return;
  }
  if (lessonSubscriptionCourseId === course.id
    && unsubscribers.has("chapters")
    && unsubscribers.has("lessons")) return;
  lessonSubscriptionCourseId = course.id;
  const subscriptionVersion = ++lessonSubscriptionVersion;
  state.chapters = [];
  state.lessons = [];
  const audienceKey = !state.admin && state.profile ? currentAudienceKey(state.profile) : "";
  const chapterQuery = state.admin
    ? query(collection(db, "chapters"), where("courseId", "==", course.id))
    : collection(db, "studentCatalog", audienceKey, "courses", course.id, "chapters");
  const lessonQuery = state.admin
    ? query(collection(db, "lessons"), where("courseId", "==", course.id))
    : collection(db, "studentCatalog", audienceKey, "courses", course.id, "lessons");
  listen("chapters", chapterQuery, (snapshot) => {
    if (lessonSubscriptionCourseId !== course.id || lessonSubscriptionVersion !== subscriptionVersion) return;
    state.chapters = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => Number(a.sortOrder ?? a.number) - Number(b.sortOrder ?? b.number)
        || Number(a.number) - Number(b.number)
        || Number(a.type === "exam") - Number(b.type === "exam"));
    if (state.admin) {
      const currentCourse = state.courses.find((item) => item.id === course.id);
      if (currentCourse) {
        syncAudienceItems(currentCourse, "chapters", snapshot.docs).catch(fail);
        migrateCourseAudience(currentCourse);
      }
    }
    sortCourseLessons();
    render();
  });
  listen("lessons", lessonQuery, (snapshot) => {
    if (lessonSubscriptionCourseId !== course.id || lessonSubscriptionVersion !== subscriptionVersion) return;
    state.lessons = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (state.selectedLesson) {
      const previousLesson = state.selectedLesson;
      state.selectedLesson = state.lessons.find((item) => item.id === previousLesson.id) || null;
      if (!state.selectedLesson) {
        state.translationRequestVersion += 1;
        state.translatedLesson = null;
      } else if (JSON.stringify([
        previousLesson.title,
        previousLesson.chapterTitle,
        previousLesson.translationEnabled,
        previousLesson.entries,
      ]) !== JSON.stringify([
        state.selectedLesson.title,
        state.selectedLesson.chapterTitle,
        state.selectedLesson.translationEnabled,
        state.selectedLesson.entries,
      ])) {
        loadLessonTranslation(state.selectedLesson).catch(fail);
      }
    }
    if (state.admin) {
      const currentCourse = state.courses.find((item) => item.id === course.id);
      if (currentCourse) {
        syncAudienceItems(currentCourse, "lessons", snapshot.docs).catch(fail);
        migrateCourseAudience(currentCourse);
      }
    }
    sortCourseLessons();
    render();
  });
}

function sortCourseLessons() {
  const chapterRank = (lesson) => {
    const linkedIndex = state.chapters.findIndex((chapter) => chapter.id === lesson.chapterId);
    if (linkedIndex >= 0) return linkedIndex;
    const number = Number(lesson.chapterNumber || 0);
    const type = lesson.type === "exam" ? "exam" : "chapter";
    const matchingIndex = state.chapters.findIndex((chapter) =>
      Number(chapter.number) === number && chapter.type === type);
    if (matchingIndex >= 0) return matchingIndex;
    const chapterIndex = state.chapters.findIndex((chapter) =>
      Number(chapter.number) === number && chapter.type === "chapter");
    return chapterIndex >= 0 ? chapterIndex : state.chapters.length + number;
  };
  state.lessons.sort((a, b) => {
    const rankA = chapterRank(a);
    const rankB = chapterRank(b);
    if (rankA !== rankB) return rankA - rankB;
    const orderA = Number(a.sortOrder ?? a.createdAt?.toMillis?.() ?? 0);
    const orderB = Number(b.sortOrder ?? b.createdAt?.toMillis?.() ?? 0);
    if (orderA !== orderB) return orderA - orderB;
    const createdA = a.createdAt?.toMillis?.() || 0;
    const createdB = b.createdAt?.toMillis?.() || 0;
    return createdA - createdB || String(a.id).localeCompare(String(b.id));
  });
}

async function saveEducationOrder(collectionName, items) {
  for (let offset = 0; offset < items.length; offset += 450) {
    const batch = writeBatch(db);
    for (const [index, item] of items.slice(offset, offset + 450).entries()) {
      batch.update(doc(db, collectionName, item.id), { sortOrder: offset + index });
    }
    await batch.commit();
  }
}

function listenChat(preserveMessages = false) {
  if (!state.user || (!state.admin && !state.profile?.isActive)) return;
  if (state.nav !== "chat" && state.nav !== "support") return;
  if (state.nav !== "support") {
    unsubscribers.get("support-inbox")?.();
    unsubscribers.delete("support-inbox");
  }
  for (const key of ["chat0", "chat1", "support-room"]) {
    unsubscribers.get(key)?.();
    unsubscribers.delete(key);
  }
  if (state.nav === "chat") {
    if (!unsubscribers.has("group-chat-settings")) {
      listen("group-chat-settings", doc(db, "chatSettings", "group"), (snapshot) => {
        state.groupChatLocked = snapshot.exists() && snapshot.data().locked === true;
        render();
      });
    }
  } else {
    unsubscribers.get("group-chat-settings")?.();
    unsubscribers.delete("group-chat-settings");
  }
  window.clearTimeout(chatExpiryTimer);
  chatExpiryTimer = null;
  window.clearTimeout(supportReplyTimer);
  supportReplyTimer = null;
  if (!preserveMessages) state.chatMessages = [];
  state.supportRoom = null;
  state.supportDraftOpen = false;
  const roomId = state.nav === "chat"
    ? "students"
    : `support_${state.admin ? state.supportTarget : state.user.uid}`;
  if (state.nav === "support" && state.admin && !state.supportTarget) {
    state.chatMessages = [];
    listenSupportInbox();
    return;
  }
  unsubscribers.get("support-inbox")?.();
  unsubscribers.delete("support-inbox");
  if (state.nav === "support") {
    listen("support-room", doc(db, "chatRooms", roomId), (snapshot) => {
      state.supportRoom = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
      if (!state.admin && state.supportRoom?.awaitingAdminReply === false && !state.supportRoom.adminReplyAt) {
        const lastAdminMessage = [...state.chatMessages].reverse()
          .find((message) => message.kind === "admin");
        if (lastAdminMessage?.createdAt) {
          state.supportRoom = { ...state.supportRoom, adminReplyAt: lastAdminMessage.createdAt };
        }
      }
      scheduleSupportReplyDeadline();
      render();
    });
  }
  const messages = collection(db, "chatRooms", roomId, "messages");
  const updateMessages = (documents) => {
    const previousStream = root.querySelector(".chat-stream");
    const previousTop = previousStream?.scrollTop || 0;
    const wasNearBottom = !previousStream
      || previousStream.scrollHeight - previousTop - previousStream.clientHeight < 100;
    const streamTop = previousStream?.getBoundingClientRect().top || 0;
    const visibleAnchors = previousStream
      ? [...previousStream.querySelectorAll("[data-chat-message]")]
        .map((element) => ({
          id: element.dataset.chatMessage,
          offset: element.getBoundingClientRect().top - streamTop,
          bottom: element.getBoundingClientRect().bottom,
        }))
        .filter((anchor) => anchor.bottom > streamTop)
      : [];
    state.chatMessages = documents.map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    if (state.nav === "support" && !state.admin
      && state.supportRoom?.awaitingAdminReply === false
      && !state.supportRoom.adminReplyAt) {
      const lastAdminMessage = [...state.chatMessages].reverse()
        .find((message) => message.kind === "admin");
      if (lastAdminMessage?.createdAt) {
        state.supportRoom = { ...state.supportRoom, adminReplyAt: lastAdminMessage.createdAt };
        scheduleSupportReplyDeadline();
      }
    }
    render();
    if (wasNearBottom) {
      const currentStream = root.querySelector(".chat-stream");
      if (currentStream) currentStream.scrollTop = currentStream.scrollHeight;
    } else {
      const currentStream = root.querySelector(".chat-stream");
      if (!currentStream) return;
      const currentTop = currentStream.getBoundingClientRect().top;
      const currentMessages = [...currentStream.querySelectorAll("[data-chat-message]")];
      const anchor = visibleAnchors.find((item) =>
        currentMessages.some((element) => element.dataset.chatMessage === item.id));
      const currentAnchor = anchor && currentMessages.find((element) =>
        element.dataset.chatMessage === anchor.id);
      if (currentAnchor) {
        currentStream.scrollTop += currentAnchor.getBoundingClientRect().top - currentTop - anchor.offset;
      } else {
        currentStream.scrollTop = previousTop;
      }
    }
  };
  if (state.nav === "support") {
    listen("chat0", query(messages, orderBy("createdAt", "asc")), (snapshot) => {
      updateMessages(snapshot.docs);
      preserveSupportHistory(snapshot.docs);
    });
    return;
  }
  const activeMessagesQuery = query(
    messages,
    where("expiresAt", ">", Timestamp.fromDate(new Date(Date.now() + 1000))),
    orderBy("expiresAt", "asc"),
    orderBy("createdAt", "asc"),
  );
  listen("chat0", activeMessagesQuery, (snapshot) => {
    updateMessages(snapshot.docs);
    window.clearTimeout(chatExpiryTimer);
    const nextExpiry = state.chatMessages
      .map((message) => message.expiresAt?.toMillis?.() || 0)
      .filter((timestamp) => timestamp > Date.now())
      .sort((a, b) => a - b)[0];
    if (nextExpiry) {
      chatExpiryTimer = window.setTimeout(() => {
        chatExpiryTimer = null;
        if (state.nav === "chat") listenChat(true);
      }, Math.max(0, nextExpiry - Date.now() + 50));
    }
  });
}

async function writeChatMessage(value) {
  const text = String(value || "").trim();
  if (!text || text.length > 2000) throw new Error("اكتب رسالة صالحة.");

  const support = state.nav === "support";
  const isAdminSender = state.admin;
  if (!support && !isAdminSender && state.groupChatLocked) {
    throw new Error("الكتابة في الشات العام متاحة للمشرف فقط.");
  }
  const recipientUid = support
    ? (isAdminSender ? state.supportTarget : state.user.uid)
    : "";
  if (support && isAdminSender && !recipientUid) {
    throw new Error("حدد حساب الطالب أولاً.");
  }

  const roomId = support ? `support_${recipientUid}` : "students";
  const messagesRef = collection(db, "chatRooms", roomId, "messages");
  const messageRef = doc(messagesRef);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
  const message = {
    senderId: state.user.uid,
    senderName: isAdminSender ? "مشرف AL BAYAN" : state.profile.fullName,
    text,
    kind: isAdminSender ? "admin" : "student",
    createdAt: serverTimestamp(),
    expiresAt: support ? null : expiresAt,
  };

  if (support && !isAdminSender) {
    const roomRef = doc(db, "chatRooms", roomId);
    const systemMessageRef = doc(messagesRef);
    await runTransaction(db, async (transaction) => {
      const roomSnapshot = await transaction.get(roomRef);
      const startNewTurn = !roomSnapshot.exists()
        || roomSnapshot.data().awaitingAdminReply !== true;
      transaction.set(roomRef, {
        roomType: "support",
        studentUid: state.user.uid,
        updatedAt: serverTimestamp(),
        awaitingAdminReply: true,
        adminReplyAt: null,
        latestMessage: text,
        latestMessageAt: serverTimestamp(),
        latestSenderId: state.user.uid,
        latestSenderName: state.profile.fullName,
        lastMessageId: messageRef.id,
      }, { merge: true });
      transaction.set(messageRef, message);
      if (startNewTurn) {
        transaction.set(systemMessageRef, {
          senderId: "system",
          senderName: "AL BAYAN",
          text: "تم استلام رسالتك، وسيتم الرد عليك خلال 24 ساعة.",
          kind: "system",
          createdAt: serverTimestamp(),
          expiresAt: null,
        });
      }
    });
    state.supportDraftOpen = false;
    return;
  }

  if (support && isAdminSender) {
    const roomRef = doc(db, "chatRooms", roomId);
    await runTransaction(db, async (transaction) => {
      const roomSnapshot = await transaction.get(roomRef);
      if (!roomSnapshot.exists()) throw new Error("لم يبدأ الطالب هذه المحادثة بعد.");
      transaction.set(roomRef, {
        roomType: "support",
        studentUid: recipientUid,
        updatedAt: serverTimestamp(),
        awaitingAdminReply: false,
        adminReplyAt: serverTimestamp(),
        latestMessage: text,
        latestMessageAt: serverTimestamp(),
        latestSenderId: state.user.uid,
        latestSenderName: "مشرف AL BAYAN",
        lastMessageId: messageRef.id,
      }, { merge: true });
      transaction.set(messageRef, message);
    });
    return;
  }

  await addDoc(messagesRef, message);
}

function startStudentSession(user, profile) {
  stopExamCountdown();
  state.user = user;
  state.admin = false;
  state.gradingAttempts = [];
  state.selectedGradingExamId = "";
  state.selectedGradingAttemptId = "";
  state.examProgress = null;
  state.examProgressLoading = false;
  state.examAttempt = null;
  state.examStartedLessonId = "";
  state.examStartedAt = 0;
  state.examSubmissionStartedAt = 0;
  state.examTimedOut = false;
  state.editingExamKey = null;
  state.legacyExamsChecked = false;
  state.profile = profile;
  state.device = { status: "active" };
  state.deviceError = "";
  maybeShowShareReturnConfirmation();
  listenProfile(user.uid);
  listenSharedData();
}

onAuthStateChanged(auth, async (user) => {
  clearSubscriptions();
  state.user = user;
  state.profile = null;
  state.groupChatLocked = false;
  state.studentLoginCode = null;
  state.whatsappShareDraft = null;
  state.device = null;
  state.deviceError = "";
  state.admin = false;
  state.courses = [];
  state.coursesLoading = true;
  state.platforms = [];
  state.platformsLoading = true;
  state.platforms = [];
  state.announcements = [];
  state.announcementsLoading = true;
  state.chapters = [];
  state.lessons = [];
  state.selectedCourse = null;
  state.selectedChapterId = "";
  state.selectedLesson = null;
  state.chatMessages = [];
  state.supportRooms = [];
  state.supportRoom = null;
  state.supportPreviews = {};
  state.supportDraftOpen = false;
  if (!user) {
    state.authReady = true;
    render();
    return;
  }
  if (state.modal === "code-login") state.modal = "";
  state.authReady = false;
  render();
  try {
    const isAdminAccount = adminUids.includes(user.uid);
    state.admin = isAdminAccount;
    if (!state.admin) {
      const profile = await getDoc(doc(db, "profiles", user.uid));
      if (profile.exists()) startStudentSession(user, profile.data());
    }
    if (state.admin) {
      state.device = { status: "active" };
      listenSharedData();
    }
  } catch (error) {
    state.deviceError = messageFromError(error);
  } finally {
    state.authReady = true;
    render();
  }
});

function brand() {
  return `<div class="brand"><img src="./logo.jpeg?v=21" alt="شعار منصة البيان التعليمية"><span><b>AL BAYAN</b><small>منصة الأستاذ مؤمن مصطفى</small></span></div>`;
}

function designerWhatsappUrl() {
  const contactMessage = encodeURIComponent("أهلاً، تواصلت معاك من خلال منصة مؤمن مصطفى العربية بخصوص إنشاء موقع إلكتروني.");
  return `https://wa.me/201557460749?text=${contactMessage}`;
}

function loginView() {
  const whatsappUrl = designerWhatsappUrl();
  return `<div class="login-screen">
    <div class="login-glow glow-one"></div><div class="login-glow glow-two"></div>
    <div class="login-layout">
      <section class="login-story">${brand()}
        <div class="story-copy">
          <span class="eyebrow"><span>✦</span> رحلتك التعليمية تبدأ الآن</span>
          <h1>تعلّم بذكاء.<br><span>وتقدّم بثقة.</span></h1>
          <p>منصة البيان التعليمية مع الأستاذ مؤمن مصطفى لتعلّم اللغة العربية أونلاين: دروس مبسطة في النحو والبلاغة والأدب والنصوص والقراءة والتعبير، مع تدريبات واختبارات إلكترونية تفاعلية لطلاب الثانوية العامة.</p>
          <div class="feature-strip">
            <div><span class="feature-icon"><img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM%20%283%29.jpeg" alt=""></span><b>محتوى مرتب</b><small>منصة · فصل · درس</small></div>
            <div><span class="feature-icon"><img src="./WhatsApp%20Image%202027-01-02%20at%203.32.48%20PM%20%281%29.jpeg" alt=""></span><b>تعلّم أسرع</b><small>إجابات بنقرة واحدة</small></div>
            <div><span class="feature-icon"><img src="./WhatsApp%20Image%202027-01-02%20at%203.32.48%20PM.jpeg" alt=""></span><b>مساحتك آمنة</b><small>حساب خاص بك</small></div>
          </div>
        </div>
        <div class="story-foot"><span class="online-dot"></span> منصتك الذكية لكل خطوة</div>
      </section>
      <section class="login-card">
        <div class="login-icon"><img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM%20%283%29.jpeg" alt=""></div><span class="eyebrow">أهلاً بك في مجتمعنا</span>
        <h2>ابدأ رحلتك</h2><p>سجّل دخولك بحساب Google أو ببريدك الإلكتروني للوصول إلى منصتك التعليمية.</p>
        ${state.error && !["code-login", "parent-code-login"].includes(state.modal) ? `<div class="inline-error">${h(state.error)}</div>` : ""}
        ${state.emailLinkConflict ? `<p class="email-link-notice" role="status">هذا البريد مرتبط بحساب Google. سجّل الدخول بذلك الحساب مرة واحدة لربط البريد وتأكيده.</p>` : `<form class="form-grid login-email-form" data-form="email-link-send">
          <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="email" required value="${h(state.emailLinkEmail)}" placeholder="name@example.com"></label>
          ${state.emailLinkSent ? `<p class="email-link-notice" role="status">أرسلنا رابط دخول إلى ${h(state.emailLinkEmail)}. افتح الرسالة ثم أدخل البريد نفسه لتأكيد الدخول.</p>` : ""}
          <button class="button button-primary button-wide" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ إرسال الرابط..." : "إرسال رابط دخول آمن"}</button>
        </form>`}
        <div class="login-separator"><span>${state.emailLinkConflict ? "لربط البريد بالحساب" : "أو سجّل الدخول باستخدام"}</span></div>
        <button class="google-button" data-action="google-login" ${state.busy ? "disabled" : ""}>
          <span class="google-g">G</span><span>${state.busy ? "جارٍ تسجيل الدخول..." : state.emailLinkConflict ? "المتابعة باستخدام Google لربط البريد" : "المتابعة باستخدام Google"}</span><span>←</span>
        </button>
        <button class="button button-outline button-wide" data-action="code-login">دخول الطالب بالكود الرقمي</button>
        <button class="button button-outline button-wide login-parent-button" data-action="parent-code-login">دخول ولي الأمر بالكود الرقمي</button>
        <div class="login-separator"><span>تسجيل آمن وسريع</span></div>
        <div class="login-note"><span>♢</span><span>بيانات حسابك محمية ولا نشاركها مع الآخرين.</span></div>
        <div class="login-footer">بالمتابعة، أنت توافق على استخدام المنصة بشكل مسؤول.<span class="login-credit" dir="ltr">DESIGNED BY <a class="announcement-credit-af" href="${h(whatsappUrl)}" target="_blank" rel="noopener noreferrer" aria-label="تواصل عبر واتساب على الرقم 01557460749">AF</a></span></div>
      </section>
    </div>
    <section class="login-faq" aria-labelledby="login-faq-title">
      <h2 id="login-faq-title"><button type="button" class="login-faq-toggle" data-action="toggle-login-faq" aria-expanded="${state.loginFaqOpen}" aria-controls="login-faq-content"><span>أسئلة شائعة عن منصة البيان التعليمية</span><span class="login-faq-chevron" aria-hidden="true">⌄</span></button></h2>
      <div class="login-faq-grid" id="login-faq-content" ${state.loginFaqOpen ? "" : "hidden"}>
        <article><h3>من هو مدرس اللغة العربية على منصة البيان؟</h3><p>يقدّم الأستاذ مؤمن مصطفى (Moamen Mostafa) محتوى تعليمياً مبسطاً في اللغة العربية لطلاب المرحلة الثانوية.</p></article>
        <article><h3>ما فروع اللغة العربية التي تشملها الدروس؟</h3><p>يعرض المحتوى المتاح دروساً وتدريبات في النحو والبلاغة والأدب والنصوص والقراءة والتعبير، إلى جانب حل أسئلة مرتبطة بالدروس.</p></article>
        <article><h3>هل توجد امتحانات إلكترونية للغة العربية؟</h3><p>نعم، تتوفر اختبارات تفاعلية لطلاب الثانوية العامة بأسئلة اختيارية ومقالية؛ تظهر نتيجة الاختيار بعد التسليم، ويصحح المشرف الإجابات المقالية.</p></article>
        <article><h3>كيف أسجل الدخول إلى منصة البيان؟</h3><p>استخدم Google أو أدخل بريدك لتصلك رسالة برابط دخول آمن، أو استخدم كود الطالب الرقمي. الحساب الجديد يكمل بياناته الدراسية بعد تسجيل الدخول.</p></article>
      </div>
    </section>
  </div>`;
}

function parentDashboardView() {
  const dashboard = state.parentDashboard;
  const exams = Array.isArray(dashboard.exams) ? dashboard.exams : [];
  const totalExams = Number(dashboard.totalExams) || 0;
  const attemptedExams = Number(dashboard.attemptedExams) || 0;
  const progressPercent = totalExams > 0
    ? Math.min(100, Math.max(0, Math.round((attemptedExams / totalExams) * 100)))
    : 0;
  const averagePercentage = typeof dashboard.averagePercentage === "number"
    ? `${dashboard.averagePercentage}%`
    : "—";
  const notStartedExams = exams.filter((exam) => exam.status === "not_started");
  const attempted = exams.filter((exam) => exam.status !== "not_started");
  return `<div class="parent-dashboard-screen"><section class="parent-dashboard-card">
    <header class="parent-dashboard-header">${brand()}<button class="button button-outline" data-action="parent-dashboard-logout">خروج ولي الأمر</button></header>
    <div class="parent-dashboard-heading"><span class="eyebrow">بوابة ولي الأمر</span><h1>متابعة ${h(dashboard.studentName || "الطالب")}</h1><p>${h(dashboard.grade || "")}${dashboard.track ? ` · ${h(dashboard.track)}` : ""}</p></div>
    <div class="parent-summary-grid">
      <article class="parent-summary-card"><span class="parent-summary-arrow">↗</span><small>تقدّم الامتحانات</small><b>${attemptedExams} من ${totalExams}</b><div class="parent-progress-track" role="progressbar" aria-label="نسبة الامتحانات التي أداها الطالب" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPercent}"><span style="width:${progressPercent}%"></span></div><p>${progressPercent}% من الامتحانات المتاحة</p></article>
      <article class="parent-summary-card"><span class="parent-summary-arrow">↘</span><small>متوسط درجات الامتحانات المصححة</small><b>${averagePercentage}</b><p>لا يشمل الامتحانات التي ما زالت إجاباتها المقالية قيد التصحيح.</p></article>
    </div>
    <section class="parent-exam-section"><h2>امتحانات لم يؤدّها (${notStartedExams.length})</h2>
      ${notStartedExams.length ? `<div class="parent-exam-list">${notStartedExams.map((exam) => `<article class="parent-exam-row"><div><b>${h(exam.title)}</b><small>${h(exam.courseTitle || "")}</small></div><span class="parent-exam-status not-started">لم يؤدّه</span></article>`).join("")}</div>` : `<p class="parent-empty">أدى الطالب كل الامتحانات المتاحة حالياً.</p>`}
    </section>
    <section class="parent-exam-section"><h2>الامتحانات والدرجات (${attempted.length})</h2>
      ${attempted.length ? `<div class="parent-exam-list">${attempted.map((exam) => {
        const graded = exam.status === "graded";
        const percentage = typeof exam.percentage === "number" ? Math.min(100, Math.max(0, exam.percentage)) : null;
        const statusText = graded ? "تم التصحيح" : "بانتظار تصحيح المقالي";
        const scoreText = typeof exam.score === "number" && typeof exam.maxScore === "number"
          ? `${graded ? "" : "الاختيار: "}${exam.score} من ${exam.maxScore}`
          : "الدرجة قيد الانتظار";
        const percentageText = percentage === null ? "—" : `${percentage}%${graded ? "" : " مؤقتة"}`;
        return `<article class="parent-exam-row"><div class="parent-exam-copy"><b>${h(exam.title)}</b><small>${h(exam.courseTitle || "")} · ${Number(exam.attemptsUsed) || 0} محاولة</small>${percentage === null ? "" : `<div class="parent-grade-track"><span class="${graded ? "" : "provisional"}" style="width:${percentage}%"></span></div>`}</div><div class="parent-exam-result"><span class="parent-exam-status ${graded ? "graded" : "pending"}">${statusText}</span><b>${scoreText}</b><strong>${percentageText}</strong></div></article>`;
      }).join("")}</div>` : `<p class="parent-empty">لم يؤدّ الطالب أي امتحان بعد.</p>`}
    </section>
  </section></div>`;
}

function registrationView() {
  return `<div class="registration-screen"><section class="registration-card">
    ${brand()}<div class="form-heading"><span class="eyebrow">خطوة أخيرة</span><h1>جهّز حسابك الدراسي</h1><p>أكمل بياناتك لنخصص لك المحتوى المناسب.</p></div>
    <div class="google-account"><span class="avatar">${h(state.user?.displayName?.slice(0, 1) || "ط")}</span><div><b>${h(state.user?.displayName)}</b><small>${h(state.user?.email)}</small></div><button class="text-button" data-action="logout">تغيير الحساب</button></div>
    ${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}
    <form class="form-grid" data-form="register">
      <label>الاسم الثلاثي أو الرباعي<input name="fullName" minlength="8" required placeholder="مثال: أحمد محمد علي حسن"></label>
      <label>رقم الهاتف<input name="phone" type="tel" dir="ltr" required placeholder="+20 10 0000 0000"></label>
      <label>الصف الدراسي<select name="grade">${gradeOptions()}</select></label>
      ${state.referralCode ? `<div class="referral-tag">✓ دعوة صديق مضافة تلقائياً</div>` : ""}
      <button class="button button-primary button-wide" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ إنشاء الحساب..." : "إنشاء حسابي ←"}</button>
    </form>
    <p class="registration-foot">♢ رقم هاتفك يُستخدم لمنع تكرار الحسابات، وسيُنشأ لك كود دخول رقمي طويل احتفظ به بسرية.</p>
  </section></div>`;
}

function gradeOptions(selected = grades[0]) {
  return grades.map((grade) => `<option ${grade === selected ? "selected" : ""}>${h(grade)}</option>`).join("");
}

function trackOptions(selected = tracks[0]) {
  return tracks.map((track) => `<option ${track === selected ? "selected" : ""}>${h(track)}</option>`).join("");
}

function accessView(title, body) {
  return `<div class="center-screen"><div class="access-card">${brand()}<div class="access-icon">♢</div><h1>${h(title)}</h1><p>${h(body)}</p><button class="button button-outline button-wide" data-action="logout">تسجيل الخروج</button></div></div>`;
}

function sidebar() {
  const announcementCount = state.admin
    ? state.announcements.length
    : state.unreadAnnouncementIds.length;
  const items = [
    ["home", "الرئيسية", "⌂"],
    ["learning", "امتحاناتك", "▤"],
    ["chat", "شات الطلاب", "◌"],
    ["support", state.admin ? "محادثات الطلاب" : "تواصل مع المشرف", "?"],
    ["updates", "إعلانات المشرف", "▧"],
    ...(state.admin ? [["grading", "التصحيح", "✓"], ["admin", "إدارة المنصة", "♢"]] : []),
  ];
  return `<aside class="sidebar">${brand()}<div class="side-label">القائمة الرئيسية</div>
    <nav class="side-nav">${items.map(([id, label, icon]) => `<button class="nav-item ${state.nav === id ? "active" : ""}" data-nav="${id}"><span class="nav-icon" ${["chat", "home", "learning", "updates", "support"].includes(id) ? "aria-hidden=\"true\"" : ""}>${id === "updates" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.18%20PM%20(2).jpeg" alt="">` : id === "support" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.18%20PM.jpeg" alt="">` : id === "chat" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.18%20PM%20(3).jpeg" alt="">` : id === "learning" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM.jpeg" alt="">` : id === "home" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM%20(3).jpeg" alt="">` : icon}</span><span>${h(label)}</span>${id === "updates" && announcementCount ? `<span class="nav-count">${announcementCount}</span>` : ""}</button>`).join("")}</nav>
    <div class="sidebar-bottom"><div class="side-promo"><div class="promo-orb">✦</div><strong>مستقبلك يبدأ هنا</strong><span>خطوة صغيرة كل يوم تصنع فرقاً كبيراً.</span></div>
    ${state.installPrompt ? `<button class="install-link" data-action="install">▣ ثبّت التطبيق</button>` : ""}
    <button class="profile-mini" data-action="profile"><span class="avatar">${h(displayName().slice(0, 1))}</span><span class="mini-name"><b>${h(displayName())}</b><small>${state.admin ? "مشرف المنصة" : h(state.profile?.studentCode || "طالب")}</small></span><span>⌄</span></button></div></aside>`;
}

function displayName() {
  return state.profile?.fullName || state.user?.displayName || "مشرف AL BAYAN";
}

function shell(content) {
  const navLabel = {
    home: "الرئيسية",
    learning: "التعلّم",
    platforms: "منصاتك",
    chat: "شات الطلاب",
    support: state.admin ? "محادثات الطلاب" : "تواصل مع المشرف",
    updates: "إعلانات المشرف",
    grading: "التصحيح",
    admin: "إدارة المنصة",
  }[state.nav] || "الرئيسية";
  return `<div class="app-shell">${sidebar()}<main class="main-area">
    <header class="topbar"><div class="breadcrumb"><span>AL BAYAN</span><span>←</span><b>${h(navLabel)}</b></div>
    <div class="top-actions">${state.installPrompt ? `<button class="button button-outline install-top" data-action="install">▣ تثبيت التطبيق</button>` : ""}<button class="icon-button" title="العودة للصفحة السابقة" data-action="back-page">↩</button><button class="profile-top" data-action="profile"><span class="avatar small"><img src="./WhatsApp%20Image%202027-01-02%20at%203.06.26%20PM.jpeg" alt=""></span><span>${h(displayName().split(" ")[0])}</span></button></div></header>
    ${state.error || state.notice ? `<div class="toast ${state.error ? "toast-error" : ""}" role="status"><span>${h(state.error || state.notice)}</span><button data-action="dismiss">×</button></div>` : ""}
    <div class="page-content">${content}</div>
  </main></div>${modalView()}`;
}

function render() {
  syncAnnouncementCarousel();
  if (!state.authReady) {
    root.innerHTML = `<div class="center-screen"><div class="loading-mark"><img src="./logo.jpeg?v=21" alt=""><span class="spinner"></span></div></div>`;
  } else if (!state.user) {
    root.innerHTML = state.parentDashboard ? parentDashboardView() : `${loginView()}${modalView()}`;
  } else if (state.deviceError) {
    root.innerHTML = accessView("تعذر تفعيل هذا الجهاز", state.deviceError);
  } else if (state.device?.status === "pending") {
    root.innerHTML = accessView("طلب موافقة المشرف", "وصلت إلى حد الأجهزة المسموح. أرسلنا طلباً للمشرف، وسيفتح هذا الجهاز تلقائياً عند الموافقة.");
  } else if (!state.admin && !state.profile) {
    root.innerHTML = registrationView();
  } else if (!state.admin && !state.profile.isActive) {
    root.innerHTML = accessView("الحساب موقوف", "تواصل مع المشرف لمعرفة تفاصيل إيقاف الحساب.");
  } else {
    root.innerHTML = shell(pageView());
  }
  const lessonForm = root.querySelector('form[data-form="lesson"]');
  if (lessonForm) updateLessonTypeFields(lessonForm);
}

function pageView() {
  switch (state.nav) {
    case "learning": return learningView();
    case "platforms": return platformsView();
    case "chat": return chatView(false);
    case "support": return chatView(true);
    case "updates": return announcementsView();
    case "grading": return state.admin ? gradingView() : dashboardView();
    case "admin": return state.admin ? adminView() : dashboardView();
    default: return dashboardView();
  }
}

function statCard(icon, label, value, note, tint) {
  return `<article class="stat-card ${tint}"><div class="stat-top"><span class="stat-icon" aria-hidden="true">${icon}</span><span class="stat-spark">↗</span></div><div class="stat-value">${h(value)}</div><div class="stat-label">${h(label)}</div><div class="stat-note">${h(note)}</div></article>`;
}

function courseCard(course, index) {
  const color = ["course-cyan", "course-purple", "course-blue"][index % 3];
  return `<button class="course-card ${color}" data-course="${h(course.id)}"><div class="course-card-top"><span class="course-icon" aria-hidden="true"><img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM.jpeg" alt=""></span><span class="course-arrow">←</span></div><div class="course-card-copy"><span>${h(courseFilterLabel(course.grade))} · ${h(courseFilterLabel(course.track))}</span><h3>${h(course.title)}</h3><p>${h(course.description || "محتوى تعليمي منظم حسب الفصول والدروس.")}</p></div><div class="course-card-bottom"><span>ابدأ التعلّم</span><span class="course-dots">•••</span></div></button>`;
}

function skeletonBlock(className = "") {
  return `<span class="skeleton-block ${className}"></span>`;
}

function skeletonCourseCard() {
  return `<div class="skeleton-card skeleton-course-card" aria-hidden="true"><div class="skeleton-course-top">${skeletonBlock("skeleton-image")} ${skeletonBlock("skeleton-arrow")}</div><div class="skeleton-course-copy">${skeletonBlock("skeleton-line skeleton-line-short")}${skeletonBlock("skeleton-line skeleton-line-title")}${skeletonBlock("skeleton-line skeleton-line-medium")}${skeletonBlock("skeleton-line skeleton-line-wide")}</div><div class="skeleton-course-bottom">${skeletonBlock("skeleton-line skeleton-line-short")}${skeletonBlock("skeleton-line skeleton-line-dot")}</div></div>`;
}

function skeletonAnnouncementPreview() {
  return `<div class="dashboard-announcement-skeleton" role="status" aria-label="جارٍ تحميل الإعلانات"><span class="skeleton-block skeleton-image"></span><div class="skeleton-announcement-copy">${skeletonBlock("skeleton-line skeleton-line-title")}${skeletonBlock("skeleton-line skeleton-line-wide")}${skeletonBlock("skeleton-line skeleton-line-medium")}</div></div>`;
}

function skeletonAnnouncementCard() {
  return `<div class="skeleton-card skeleton-announcement-card" aria-hidden="true"><span class="skeleton-block skeleton-image"></span><div class="skeleton-announcement-copy">${skeletonBlock("skeleton-line skeleton-line-short")}${skeletonBlock("skeleton-line skeleton-line-title")}${skeletonBlock("skeleton-line skeleton-line-wide")}${skeletonBlock("skeleton-line skeleton-line-medium")}</div></div>`;
}

function skeletonPlatformCard() {
  return `<div class="skeleton-card skeleton-platform-card" aria-hidden="true">${skeletonBlock("skeleton-image")}${skeletonBlock("skeleton-line skeleton-line-title")}${skeletonBlock("skeleton-line skeleton-line-wide")}${skeletonBlock("skeleton-line skeleton-line-medium")}${skeletonBlock("skeleton-platform-action")}</div>`;
}

function emptyState(icon, title, body, action = "") {
  return `<div class="empty-state"><span class="empty-icon">${icon}</span><h3>${h(title)}</h3><p>${h(body)}</p>${action}</div>`;
}

function latestDashboardAnnouncements() {
  return state.announcements.filter((announcement) => announcement.hidden !== true).slice(0, 5);
}

function syncAnnouncementCarousel() {
  const announcements = latestDashboardAnnouncements();
  const shouldRotate = state.user
    && (state.admin || state.profile?.isActive)
    && state.nav === "home"
    && announcements.length > 1;

  if (!shouldRotate) {
    window.clearInterval(announcementCarouselTimer);
    announcementCarouselTimer = null;
    return;
  }
  if (announcementCarouselTimer) return;

  announcementCarouselTimer = window.setInterval(() => {
    const currentAnnouncements = latestDashboardAnnouncements();
    if (state.nav !== "home" || currentAnnouncements.length < 2
      || (!state.admin && !state.profile?.isActive)) {
      window.clearInterval(announcementCarouselTimer);
      announcementCarouselTimer = null;
      return;
    }
    state.announcementSlideIndex = (state.announcementSlideIndex + 1) % currentAnnouncements.length;
    render();
  }, 10000);
}

function dashboardView() {
  const firstName = displayName().split(" ")[0];
  const preview = state.courses.slice(0, 2);
  const announcements = latestDashboardAnnouncements();
  const announcementIndex = announcements.length
    ? state.announcementSlideIndex % announcements.length
    : 0;
  const currentAnnouncement = announcements[announcementIndex];
  const availableExamCount = state.availableExamCount;
  const studentCrowdValue = studentCommunityCount();
  const studentCrowdDisplay = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(studentCrowdValue);
  const coursePreview = state.coursesLoading
    ? `<div class="course-mini-grid" role="status" aria-label="جارٍ تحميل المنصات الدراسية" aria-busy="true">${skeletonCourseCard()}${skeletonCourseCard()}</div>`
    : preview.length
      ? `<div class="course-mini-grid">${preview.map(courseCard).join("")}</div>`
      : emptyState("▤", "لسه مفيش منصات", "سيظهر محتوى صفك هنا بمجرد إضافته من المشرف.");
  const announcementPreview = state.announcementsLoading
    ? skeletonAnnouncementPreview()
    : currentAnnouncement
      ? `<article class="dashboard-announcement" aria-live="polite" aria-atomic="true"><span class="announcement-symbol" aria-hidden="true"><img src="./logo.jpeg?v=21" alt=""></span><div class="dashboard-announcement-copy"><h3>${h(currentAnnouncement.title)}</h3><p>${h(currentAnnouncement.body)}</p><small>${h(timestampText(currentAnnouncement.createdAt))}</small></div></article><div class="announcement-dots" aria-hidden="true">${announcements.map((_, index) => `<span class="${index === announcementIndex ? "active" : ""}"></span>`).join("")}</div>`
      : emptyState("▧", "لا توجد إعلانات حالياً", "ستظهر هنا أحدث إعلانات المشرف.");
  return `<div class="dashboard-page"><div class="welcome-banner"><div class="welcome-content"><span class="eyebrow"><span class="online-dot"></span> منصتك التعليمية في مكان واحد</span>
    <h1>${state.admin ? "أهلاً بك في لوحة الإشراف" : `أهلاً يا ${h(firstName)}،<br>جاهز لخطوتك الجاية؟`}</h1>
    <p>${state.admin ? "أدر المحتوى وتابع الطلاب من مكان واحد." : "اختار درس النهاردة وخلي هدفك أقرب."}</p>
    ${state.admin ? "" : `<button class="button button-light" data-nav="learning">ابدأ التعلّم ←</button>`}</div>
    <div class="welcome-art" aria-hidden="true"><div class="art-ring ring-a"></div><div class="art-ring ring-b"></div><div class="art-book">▤</div><div class="art-star star-a">✦</div><div class="art-star star-b">✧</div><div class="art-dot"></div></div><div class="banner-grain"></div></div>
    <div class="stat-grid">${statCard('<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM.jpeg" alt="">', "الامتحانات المتاحة", String(availableExamCount).padStart(2, "0"), state.admin ? "في مكتبة المحتوى" : "متاحة للطلاب", "cyan")}${statCard('<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM%20(2).jpeg" alt="">', "الامتحانات المكتملة", String(state.completedExamCount).padStart(2, "0"), state.admin ? "محلولة من الطلاب" : "أكملتها", "purple")}${statCard('<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.18%20PM%20(3).jpeg" alt="">', state.admin ? "أجهزة المشرف النشطة" : "طلاب مجتمعنا", state.admin ? String(state.adminDeviceCount) : studentCrowdDisplay, state.admin ? "بلا حد أقصى" : "في AL BAYAN", "blue")}</div>
    ${state.admin ? "" : `${state.warnings.length ? `<section class="panel warning-panel"><div class="panel-heading"><div><span class="eyebrow">تنبيه من الإشراف</span><h2>ملاحظات على حسابك</h2></div></div>${state.warnings.map((warning) => `<article class="warning-row"><b>${h(warning.body)}</b><small>${h(timestampText(warning.createdAt, true))}</small></article>`).join("")}</section>` : ""}
    <div class="dashboard-columns"><section class="panel learning-panel"><div class="panel-heading"><div><span class="eyebrow">مساحة التعلّم</span><h2>منصاتك الدراسية</h2></div><button class="text-button" data-nav="learning">عرض الكل ←</button></div>
    ${coursePreview}</section>
    <section class="panel announcement-carousel"><div class="panel-heading"><div><span class="eyebrow">من فريق AL BAYAN</span><h2>إعلانات المشرف</h2></div></div>
      ${announcementPreview}</section></div>`}
    ${state.installPrompt ? `<div class="install-banner"><span>▣</span><div><b>خلّي AL BAYAN أقرب ليك</b><span>ثبّت المنصة على جهازك وافتحها بسهولة.</span></div><button class="button button-light" data-action="install">تثبيت ←</button></div>` : ""}${state.installed ? `<div class="installed-note">✓ تم تثبيت AL BAYAN على جهازك.</div>` : ""}
  </div>`;
}

function chapterGroups() {
  const groups = state.chapters.map((chapter) => ({
    ...chapter,
    number: Number(chapter.number || 0),
    title: chapter.title || `الفصل ${chapter.number}`,
    type: chapter.type || "chapter",
    lessons: [],
    isLegacy: false,
  }));
  const chaptersById = new Map(groups.map((chapter) => [chapter.id, chapter]));
  const legacyGroups = new Map();
  for (const lesson of state.lessons) {
    const number = Number(lesson.chapterNumber || 0);
    const legacyType = lesson.type === "exam" ? "exam" : "chapter";
    const linkedChapter = chaptersById.get(lesson.chapterId)
      || groups.find((chapter) => chapter.number === number && chapter.type === legacyType)
      || groups.find((chapter) => chapter.number === number && chapter.type === "chapter");
    if (linkedChapter) {
      linkedChapter.lessons.push(lesson);
      continue;
    }
    const key = String(number);
    if (!legacyGroups.has(key)) {
      legacyGroups.set(key, {
        id: `legacy:${key}`,
        number,
        title: lesson.chapterTitle || `الفصل ${number}`,
        type: "chapter",
        lessons: [],
        isLegacy: true,
      });
    }
    legacyGroups.get(key).lessons.push(lesson);
  }
  return [...groups, ...legacyGroups.values()]
    .sort((a, b) => Number(a.sortOrder ?? a.number) - Number(b.sortOrder ?? b.number)
      || a.number - b.number
      || a.title.localeCompare(b.title));
}

function learningView() {
  if (state.selectedLesson) return lessonView();
  if (state.selectedCourse) {
    const groups = chapterGroups();
    const managedGroups = groups.filter((chapter) => !chapter.isLegacy);
    return `<div class="learning-page"><div class="learning-breadcrumb"><button class="text-button" data-action="back-courses">كل المنصات</button> ← <b>${h(state.selectedCourse.title)}</b></div>
      <div class="page-title-row course-title-row"><div><span class="eyebrow">${h(courseFilterLabel(state.selectedCourse.grade))} · ${h(courseFilterLabel(state.selectedCourse.track))}</span><h1>${h(state.selectedCourse.title)}</h1><p>${h(state.selectedCourse.description || "اختار الفصل أو المحتوى اللي حابب تراجعه.")}</p></div>${state.admin ? `<div class="course-title-actions"><button class="button button-outline" data-action="edit-course">تعديل المنصة</button><button class="button button-outline course-delete-button" data-action="delete-course" ${state.busy ? "disabled" : ""}>حذف المنصة</button><button class="button button-primary" data-action="add-chapter">＋ إضافة فصل</button></div>` : ""}</div>
      ${groups.length ? `<div class="chapter-list">${groups.map((chapter, chapterIndex) => `<section class="chapter-card"><div class="chapter-title"><span class="chapter-index ${chapter.type === "exam" ? "exam-chapter-index" : ""}">${chapter.type === "exam" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM.jpeg" alt="">` : String(chapter.number || chapterIndex + 1).padStart(2, "0")}</span><div><span class="eyebrow">${chapter.type === "exam" ? "امتحانات" : `الفصل ${chapter.number || chapterIndex + 1}`}</span><h2>${h(chapter.title)}</h2></div><span class="chapter-count">${chapter.lessons.length} محتوى</span>${state.admin && !chapter.isLegacy ? `<button class="text-button" data-action="move-chapter-up" data-chapter="${h(chapter.id)}" ${managedGroups.findIndex((item) => item.id === chapter.id) === 0 || state.busy ? "disabled" : ""}>↑</button><button class="text-button" data-action="move-chapter-down" data-chapter="${h(chapter.id)}" ${managedGroups.findIndex((item) => item.id === chapter.id) === managedGroups.length - 1 || state.busy ? "disabled" : ""}>↓</button><button class="text-button chapter-edit" data-action="edit-chapter" data-chapter="${h(chapter.id)}">تعديل الفصل</button><button class="text-button danger" data-action="delete-chapter" data-chapter="${h(chapter.id)}">حذف الفصل</button>` : ""}</div><div class="chapter-lessons">${chapter.lessons.map((lesson, index) => `<div class="lesson-row-wrap"><button class="lesson-row" data-lesson="${h(lesson.id)}"><span class="lesson-index ${lesson.type === "exam" ? "exam-index" : ""}">${lesson.type === "exam" ? `<img src="./WhatsApp%20Image%202027-01-02%20at%203.00.19%20PM%20%282%29.jpeg" alt="">` : String(index + 1).padStart(2, "0")}</span><span class="lesson-row-copy"><b>${h(lesson.title)}</b><small>${lesson.type === "exam" ? "امتحان ومراجعة" : `${lesson.entries?.length || 0} سؤال وإجابة`}</small></span><span>←</span></button>${state.admin ? `<div class="lesson-tools"><button class="text-button" data-action="move-lesson-up" data-lesson="${h(lesson.id)}" ${state.busy ? "disabled" : ""}>↑</button><button class="text-button" data-action="move-lesson-down" data-lesson="${h(lesson.id)}" ${state.busy ? "disabled" : ""}>↓</button><button class="text-button danger" data-action="edit-lesson" data-lesson="${h(lesson.id)}">تعديل</button><button class="text-button danger" data-action="delete-lesson" data-lesson="${h(lesson.id)}">حذف</button></div>` : ""}</div>`).join("")}${chapter.lessons.length ? "" : `<p class="chapter-empty">لا توجد دروس في هذا الفصل بعد.</p>`}${state.admin && !chapter.isLegacy ? `<button class="text-button chapter-add-lesson" data-action="add-lesson" data-chapter="${h(chapter.id)}">＋ إضافة درس أو امتحان لهذا الفصل</button>` : ""}</div></section>`).join("")}</div>` : emptyState("▤", "لم تُضف فصولاً بعد", "أنشئ فصول المنصة ثم أضف الدروس والامتحانات داخل كل فصل.", state.admin ? `<button class="button button-primary" data-action="add-chapter">＋ إضافة أول فصل</button>` : "")}</div>`;
  }
  const courseCatalog = state.coursesLoading
    ? `<div class="course-grid" role="status" aria-label="جارٍ تحميل المنصات الدراسية" aria-busy="true">${Array.from({ length: 3 }, skeletonCourseCard).join("")}</div>`
    : state.courses.length
      ? `<div class="course-grid">${state.courses.map(courseCard).join("")}</div>`
      : emptyState("▤", state.admin ? "أضف أول منصة تعليمية" : "محتوى صفك قادم قريباً", state.admin ? "أنشئ منصة، ثم أضف الفصول والدروس والأسئلة." : "سيظهر المحتوى الذي يضيفه المشرف هنا.", state.admin ? `<button class="button button-primary" data-action="add-course">＋ إضافة منصة</button>` : "");
  return `<div class="learning-page"><div class="page-title-row"><div><span class="eyebrow">مكتبتك التعليمية</span><h1>اختار منصتك وابدأ</h1><p>محتوى مرتب حسب الصف والمسار الدراسي.</p></div>${state.admin ? `<button class="button button-primary" data-action="add-course">＋ إضافة منصة</button>` : ""}</div>
    ${state.admin ? "" : `<div class="filter-chips"><span class="filter-chip">⌂ ${h(state.profile.grade)}</span><span class="filter-chip">${h(state.profile.track)}</span></div>`}
    ${courseCatalog}
  </div>`;
}

function platformsView() {
  const platformsContent = state.platformsLoading
    ? `<div class="external-platform-grid" role="status" aria-label="جارٍ تحميل المنصات" aria-busy="true">${Array.from({ length: 3 }, skeletonPlatformCard).join("")}</div>`
    : state.platforms.length
      ? `<div class="external-platform-grid">${state.platforms.map((platform, index) => `<article class="external-platform-card course-${["cyan", "purple", "blue"][index % 3]}"><span class="course-icon">↗</span><div class="external-platform-copy"><h2>${h(platform.title)}</h2><p>${h(platform.description || "")}</p></div><div class="external-platform-actions"><button class="button button-primary" data-platform-open="${h(platform.id)}">الانتقال إلى المنصة ←</button>${state.admin ? `<button class="button button-outline" data-action="edit-external-platform" data-platform="${h(platform.id)}">تعديل</button><button class="button button-outline external-platform-delete" data-action="delete-external-platform" data-platform="${h(platform.id)}" ${state.busy ? "disabled" : ""}>حذف</button>` : ""}</div></article>`).join("")}</div>`
      : emptyState("↗", state.admin ? "أضف أول منصة" : "لا توجد منصات متاحة حالياً", state.admin ? "أضف اسم المنصة ووصفها ورابطها ليتمكن الطلاب من الدخول إليها." : "ستظهر هنا المنصات التي يضيفها المشرف.");
  return `<div class="learning-page"><div class="page-title-row"><div><span class="eyebrow">روابط تعليمية خارجية</span><h1>منصاتك</h1><p>${state.admin ? "أضف منصات الطلاب التعليمية وأدر بياناتها." : "انتقل مباشرة إلى منصتك التعليمية."}</p></div>${state.admin ? `<button class="button button-primary" data-action="add-external-platform">＋ إضافة منصة</button>` : ""}</div>
    ${platformsContent}
  </div>`;
}

function examResultView(attempt) {
  const questions = Array.isArray(attempt.questionResults) ? attempt.questionResults : [];
  const correctCount = questions.filter((question) => question.choicePoints > 0 && question.isCorrect).length;
  const wrongCount = questions.filter((question) => question.choicePoints > 0 && !question.isCorrect).length;
  const pendingEssay = attempt.status !== "graded";
  const provisionalPercentage = attempt.choiceMaxScore > 0
    ? Math.round((Number(attempt.choiceScore || 0) / attempt.choiceMaxScore) * 100)
    : null;
  return `<section class="exam-result panel">
    <div class="exam-result-summary"><span class="eyebrow">${pendingEssay ? "النتيجة الأولية" : "النتيجة النهائية"}</span>
      <h2>${pendingEssay ? "تم تسليم الامتحان" : `الدرجة: ${attempt.finalScore} من ${attempt.maxScore}`}</h2>
      <div class="exam-result-counts">${attempt.choiceMaxScore > 0 ? `<span class="correct-count">✓ ${correctCount} إجابة صحيحة</span><span class="wrong-count">✕ ${wrongCount} إجابة خاطئة</span><span>${attempt.choiceScore} من ${attempt.choiceMaxScore} في الاختيار</span>` : ""}</div>
      ${pendingEssay
        ? `<p>${provisionalPercentage === null ? "النسبة ستظهر بعد تصحيح الإجابات المقالية." : `النسبة المؤقتة للاختيار: ${provisionalPercentage}%`} — المقالي بانتظار تصحيح المشرف.</p>`
        : `<strong class="exam-final-percentage">${attempt.finalPercentage}%</strong>`}
    </div>
    <div class="exam-result-questions">${questions.map((question, index) => `<article class="exam-result-question">
      <span class="exam-result-status ${question.isCorrect === true ? "is-correct" : question.isCorrect === false ? "is-wrong" : ""}">${question.isCorrect === true ? "صحيح" : question.isCorrect === false ? "غير صحيح" : "مقالي"}</span>
      <h3>س${index + 1}: ${h(question.prompt)}</h3>
      ${question.choicePoints > 0 ? `<div class="exam-result-options">${question.options.map((option, optionIndex) => `<div class="exam-result-option ${optionIndex === question.correctOptionIndex ? "is-correct" : optionIndex === question.selectedOptionIndex ? "is-wrong" : ""}">${h(option)}${optionIndex === question.correctOptionIndex ? " ✓" : ""}</div>`).join("")}</div>` : ""}
      ${question.essayPoints > 0 ? `<div class="exam-essay-review"><p><b>${h(question.essayPrompt || question.prompt)}</b></p><div><span>إجابتك</span><p>${h(question.essayAnswer || "لم تُكتب إجابة.")}</p></div><div><span>الإجابة النموذجية</span><p>${h(question.modelAnswer)}</p></div><small>${attempt.status === "graded" ? `درجة المقالي: ${question.essayScore} من ${question.essayPoints}` : "بانتظار تصحيح المشرف"}</small></div>` : ""}
    </article>`).join("")}</div>
  </section>`;
}

function examLessonView(lesson) {
  const questions = Array.isArray(lesson.questions) ? lesson.questions : [];
  const attempt = state.examAttempt?.lessonId === lesson.id ? state.examAttempt : null;
  const progress = state.examProgress?.lessonId === lesson.id ? state.examProgress : null;
  const attemptsUsed = Number(progress?.attemptsUsed || 0);
  const attemptLimit = Number(lesson.attemptLimit || progress?.attemptLimit || 1);
  const hasAttemptsLeft = attemptsUsed < attemptLimit;
  const isStarted = state.examStartedLessonId === lesson.id;
  const maxScore = questions.reduce((sum, question) =>
    sum + Number(question.choicePoints || 0) + Number(question.essayPoints || 0), 0);
  const heading = `<div class="learning-breadcrumb"><button class="text-button" data-action="back-lessons">${h(state.selectedCourse?.title || "")}</button> ← <b>${h(lesson.title)}</b>${state.admin ? `<button class="text-button" data-action="edit-lesson" data-lesson="${h(lesson.id)}">تعديل الامتحان</button>` : ""}</div>
    <div class="lesson-heading exam-lesson-heading"><div><span class="eyebrow">امتحان</span><h1>${h(lesson.title)}</h1></div><span class="pill">${questions.length} سؤال · ${maxScore} درجة</span></div>`;
  if (lesson.examVersion !== 1) {
    return `<div class="learning-page">${heading}<div class="exam-unavailable panel">${emptyState("▣", state.admin ? "الامتحان يحتاج إلى إعداد" : "الامتحان قيد الإعداد", state.admin ? "افتح التعديل لإضافة اختيارات أو أسئلة مقالية والإجابات النموذجية." : "سيصبح الامتحان متاحًا بعد أن يجهزه المشرف. لا تظهر الإجابات قبل تسليم الامتحان.", state.admin ? `<button class="button button-primary" data-action="edit-lesson" data-lesson="${h(lesson.id)}">إعداد الامتحان</button>` : "")}</div></div>`;
  }
  if (state.admin) {
    return `<div class="learning-page">${heading}<p class="muted">معاينة أسئلة الامتحان. مفاتيح الإجابات النموذجية لا تظهر في هذه الصفحة.</p><div class="exam-question-list">${questions.map((question, index) => `<article class="exam-question-preview"><b>س${index + 1} · ${question.choicePoints + question.essayPoints} درجة</b><h3>${h(question.prompt)}</h3>${question.options?.length ? `<ul>${question.options.map((option) => `<li>${h(option)}</li>`).join("")}</ul>` : ""}${question.essayPoints > 0 ? `<p>${h(question.essayPrompt || question.prompt)}</p>` : ""}</article>`).join("")}</div></div>`;
  }
  if (state.examProgressLoading && !progress) {
    return `<div class="learning-page">${heading}<div class="panel"><p>جارٍ تحميل محاولاتك...</p></div></div>`;
  }
  if (state.examTimedOut && attempt) {
    return `<div class="exam-timeout-page"><section class="exam-timeout-completion"><img src="./exam-time-expired.jpeg" alt="انتهى وقت الامتحان وتم تسليم الإجابات تلقائياً."><button class="button button-primary" data-nav="home">العودة إلى الصفحة الرئيسية</button></section></div>`;
  }
  if (isStarted) {
    const duration = examDurationMinutes(lesson);
    const remaining = state.examStartedAt
      ? Math.max(0, state.examStartedAt + duration * 60_000 - Date.now())
      : duration * 60_000;
    return `<div class="learning-page">${heading}<p class="exam-note">المحاولة ${attemptsUsed + 1} من ${attemptLimit}. لا تظهر الإجابات الصحيحة إلا بعد التسليم.</p>
      ${duration ? `<p class="exam-countdown" data-exam-countdown role="status" aria-live="polite">${examCountdownText(remaining)}</p>` : ""}
      ${state.examTimedOut ? `<p class="exam-expired-note" role="alert">${state.busy ? "انتهى الوقت، جارٍ تسليم إجاباتك تلقائياً..." : h(state.error || "انتهى الوقت. تعذر التسليم تلقائياً؛ حاول إعادة إرسال إجاباتك.")}</p>` : ""}
      <form class="exam-attempt-form" data-form="exam-attempt" data-lesson="${h(lesson.id)}">
        ${questions.map((question, index) => `<article class="exam-question-card panel"><span class="exam-question-number">السؤال ${index + 1}</span><h2>${h(question.prompt)}</h2>
          ${question.options?.length ? `<fieldset class="exam-choice-list"><legend>اختر الإجابة الصحيحة</legend>${question.options.map((option, optionIndex) => `<label class="exam-choice-option"><input type="radio" name="exam-choice-${h(question.id)}" value="${optionIndex}" ${String(state.examAnswerDraft[`exam-choice-${question.id}`] ?? "") === String(optionIndex) ? "checked" : ""}><span>${h(option)}</span></label>`).join("")}</fieldset>` : ""}
          ${question.essayPoints > 0 ? `<label class="exam-answer-label">${h(question.essayPrompt || question.prompt)}<textarea name="exam-essay-${h(question.id)}" rows="5" maxlength="2000" placeholder="اكتب إجابتك هنا...">${h(state.examAnswerDraft[`exam-essay-${question.id}`] || "")}</textarea></label>` : ""}
        </article>`).join("")}
        <button class="button button-primary exam-submit-button" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ تسليم الامتحان..." : state.examTimedOut ? "إعادة محاولة تسليم الإجابات" : "تسليم الامتحان"}</button>
      </form></div>`;
  }
  return `<div class="learning-page">${heading}
    ${attempt ? examResultView(attempt) : ""}
    <div class="exam-rules-visual"><img src="./exam-rules.jpeg" alt="قواعد الامتحان: استعد وركّز، اعتمد على نفسك، والامتحان يساعدك على تقييم مستواك."></div>
    <section class="exam-start-card panel"><div><span class="eyebrow">محاولات الامتحان</span><h2>${attempt ? "هل تريد بدء محاولة جديدة؟" : "ابدأ الامتحان عندما تكون مستعدًا"}</h2><p>استخدمت ${attemptsUsed} من ${attemptLimit} محاولة. ${examDurationMinutes(lesson) ? `مدة الامتحان ${examDurationMinutes(lesson)} دقيقة.` : "وقت الامتحان مفتوح."} بعد التسليم سيصحح الاختيار تلقائيًا، وتُعرض النتيجة الأولية فورًا.</p></div>
      ${hasAttemptsLeft ? `<button class="button button-primary" data-action="start-exam">${attemptLimit === 1 ? "ابدأ الامتحان" : `ابدأ المحاولة رقم ${attemptsUsed + 1}`} ←</button>` : `<span class="pill">اكتملت المحاولات المسموحة</span>`}
    </section></div>`;
}

function lessonView() {
  const lesson = state.lessons.find((item) => item.id === state.selectedLesson?.id)
    || state.selectedLesson;
  if (lesson.type === "exam") return examLessonView(lesson);
  const chapter = state.chapters.find((item) => item.id === lesson.chapterId)
    || state.chapters.find((item) =>
      Number(item.number) === Number(lesson.chapterNumber)
      && (item.type === (lesson.type === "exam" ? "exam" : "chapter") || item.type === "chapter"));
  const translation = state.translatedLesson?.id === lesson.id ? state.translatedLesson : null;
  const entries = translation?.entries || lesson.entries || [];
  const lessonTitle = translation?.title || lesson.title;
  const chapterTitle = translation?.chapterTitle || chapter?.title || lesson.chapterTitle;
  const position = state.lessons.findIndex((item) => item.id === lesson.id);
  const textDirection = translation?.direction || "rtl";
  return `<div class="learning-page"><div class="learning-breadcrumb"><button class="text-button" data-action="back-lessons">${h(state.selectedCourse?.title || "")}</button> ← <b dir="${textDirection}">${h(lessonTitle)}</b>${state.admin ? `<button class="text-button danger" data-action="edit-lesson" data-lesson="${h(lesson.id)}">تعديل الدرس</button>` : ""}</div>
    <div class="lesson-heading"><div class="lesson-symbol">▤</div><div><span class="eyebrow" dir="${textDirection}">${lesson.type === "exam" ? "مراجعة واختبار" : h(chapterTitle || `الفصل ${lesson.chapterNumber}`)}</span><h1 dir="${textDirection}">${h(lessonTitle)}</h1></div><span class="pill">${entries.length} سؤال</span></div>
    <div class="qa-list">${entries.map((entry, index) => `<article class="qa-card"><div class="qa-number">س${String(index + 1).padStart(2, "0")}</div><div class="qa-body" dir="${textDirection}"><h3>${h(entry.question)}</h3><div class="answer-box"><span>${textDirection === "ltr" ? "Answer" : "الإجابة"}</span><p>${h(entry.answer)}</p></div></div><button class="copy-button" data-copy="${h(entry.answer)}"><span>▣</span><span>نسخ</span></button></article>`).join("")}</div>
    <div class="lesson-next"><span>✓✓ ${position === state.lessons.length - 1 ? "أنهيت آخر محتوى في هذه المنصة" : "أحسنت! أكملت هذا المحتوى"}</span><button class="button button-primary" data-action="next-lesson">${position === state.lessons.length - 1 ? "إنهاء" : "التالي"} ←</button></div></div>`;
}

function chatView(support) {
  if (support && state.admin && !state.supportTarget) return supportInboxView();
  const title = support ? (state.admin
    ? state.students.find((student) => student.id === state.supportTarget)?.fullName || "محادثة الطالب"
    : "تواصل مع المشرف") : "شات الطلاب";
  const ended = support && !state.admin && supportReplyExpired(state.supportRoom);
  const canSend = support ? (state.admin
    ? Boolean(state.supportRoom)
    : state.supportRoom ? (!ended || state.supportDraftOpen) : state.supportDraftOpen)
    : state.admin || !state.groupChatLocked;
  const supportNotice = !support ? "" : !state.supportRoom && !state.admin
    ? `<div class="support-ended"><b>تواصل مع المشرف</b><span>ابدأ دردشة خاصة، وسيصلك الرد هنا مع الاحتفاظ بسجل المحادثة.</span><button class="button button-primary" data-action="start-support-chat">بدء دردشة جديدة</button></div>`
    : !state.supportRoom ? "" : state.admin
    ? `<div class="support-status">${state.supportRoom.awaitingAdminReply ? "الطالب بانتظار ردك." : supportReplyExpired(state.supportRoom) ? "انتهت مهلة الرد؛ سجل المحادثة محفوظ." : "تم إرسال ردك، وبانتظار رد الطالب."}</div>`
    : ended
      ? `<div class="support-ended" role="status"><b>تم إنهاء الدردشات</b><span>مرّت 24 ساعة دون رد. سجل المحادثة السابقة محفوظ ويمكنك بدء دردشة جديدة في أي وقت.</span>${state.supportDraftOpen ? `<small>اكتب رسالتك الجديدة لإعادة فتح التواصل.</small>` : `<button class="button button-primary" data-action="start-support-chat">بدء دردشة جديدة</button>`}</div>`
      : state.supportRoom.awaitingAdminReply
        ? `<div class="support-status">تم استلام رسالتك، وسيتم الرد عليك خلال 24 ساعة.</div>`
        : `<div class="support-status">رد المشرف بانتظارك. يمكنك الرد خلال 24 ساعة للمتابعة.</div>`;
  const backButton = support && state.admin
    ? `<button class="button button-outline" data-action="back-support-inbox">← صندوق الوارد</button>` : "";
  const groupChatStatus = support ? "" : state.groupChatLocked
    ? `<div class="support-status">${state.admin ? "الشات مغلق أمام الطلاب؛ يمكنك إرسال الرسائل." : "الكتابة في الشات العام متاحة للمشرف فقط."}</div>`
    : "";
  const groupChatToggle = !support && state.admin
    ? `<button class="button button-outline" data-action="toggle-group-chat">${state.groupChatLocked ? "فتح الشات للطلاب" : "إغلاق الشات للطلاب"}</button>`
    : "";
  const description = support
    ? (state.admin ? "محادثة خاصة دائمة بينك وبين الطالب." : "محادثتك خاصة ومحفوظة كسجل دائم بينك وبين المشرف.")
    : "تواصل مع زملائك في مساحة واحدة. تُحذف رسائل الشات العام بعد 24 ساعة.";
  return `<section class="chat-page ${support ? "support-chat" : "student-chat"}"><div class="page-title-row"><div><span class="eyebrow">مساحة التواصل</span><h1>${h(title)}</h1><p>${description}</p></div><div class="chat-page-actions">${backButton}${groupChatToggle}<span class="privacy-badge">♢ ${support ? "سجل خاص محفوظ" : state.groupChatLocked ? "المشرف فقط يكتب" : "رسائل مؤقتة"}</span></div></div>
    <div class="chat-card"><div class="chat-head"><div class="chat-head-icon" aria-hidden="true"><img src="./WhatsApp%20Image%202027-01-02%20at%203.00.18%20PM.jpeg" alt=""></div><div><b>${h(title)}</b><small>${support ? "سجل المحادثة محفوظ للطرفين" : "تُحذف رسائل الشات العام بعد 24 ساعة"}</small></div><span class="online-dot"></span></div>
    ${supportNotice}
    ${groupChatStatus}
    <div class="chat-stream" aria-label="رسائل المحادثة">${state.chatMessages.length ? state.chatMessages.map((message) => {
      const messageClass = message.kind === "system"
        ? "system-message"
        : message.senderId === state.user.uid
          ? "mine chat-message-own"
          : "peer chat-message-other";
      const senderName = message.kind === "system"
        ? "AL BAYAN"
        : message.kind === "admin" ? "مشرف AL BAYAN" : message.senderName;
      return `<div class="chat-message ${messageClass}" data-chat-message="${h(message.id)}"><div class="message-meta"><b>${h(senderName)}</b><small>${h(timestampText(message.createdAt, true))}</small></div><p>${h(message.text)}</p>${state.admin && !support && message.kind !== "system" ? `<button class="message-delete" data-delete-message="${h(message.id)}">×</button>` : ""}</div>`;
    }).join("") : emptyState("◌", "ابدأ المحادثة", "اكتب أول رسالة وابدأ التواصل.")}</div>
    <form class="chat-composer" data-form="chat"><input name="text" value="${h(state.chatText)}" placeholder="${!support && state.groupChatLocked && !state.admin ? "الشات مغلق — المشرف فقط يمكنه الكتابة" : ended && state.supportDraftOpen ? "اكتب رسالتك لبدء دردشة جديدة..." : "اكتب رسالتك هنا..."}" maxlength="2000" ${!canSend ? "disabled" : ""}><button class="send-button" ${state.busy || !canSend ? "disabled" : ""} aria-label="إرسال الرسالة"><span class="send-arrow" aria-hidden="true">➤</span></button></form></div></section>`;
}

function supportInboxView() {
  const studentsById = new Map(state.students.map((student) => [student.id, student]));
  const rooms = state.supportRooms.map((room) => ({
    ...room,
    student: studentsById.get(room.studentUid),
    preview: room.latestMessage
      ? { text: room.latestMessage, senderId: room.latestSenderId, createdAt: room.latestMessageAt }
      : state.supportPreviews[room.id],
  }));
  return `<section class="chat-page support-inbox-page"><div class="page-title-row"><div><span class="eyebrow">صندوق الوارد</span><h1>محادثات الطلاب</h1><p>اختر محادثة للانتقال مباشرة إلى سجل الطالب والرد عليه.</p></div><span class="privacy-badge">♢ ${rooms.length} محادثة</span></div>
    <div class="support-inbox">${rooms.length ? rooms.map((room) => `<button class="support-inbox-row" data-support-target="${h(room.studentUid)}"><span class="support-avatar">${h((room.student?.fullName || room.studentUid).slice(0, 1))}</span><span class="support-inbox-copy"><span class="support-inbox-title"><b>${h(room.student?.fullName || "طالب")}</b><small>${h(room.student?.studentCode || "")}</small></span><span class="support-inbox-preview">${room.preview ? `${room.preview.senderId === state.user.uid ? "أنت: " : ""}${h(room.preview.text || "")}` : "افتح المحادثة لعرض الرسائل السابقة"}</span></span><span class="support-inbox-meta"><small>${h(timestampText(room.preview?.createdAt || room.updatedAt, true))}</small><b class="${room.awaitingAdminReply ? "inbox-waiting" : "inbox-replied"}">${room.awaitingAdminReply ? "بانتظار ردك" : "تم الرد"}</b></span><span class="support-inbox-arrow">←</span></button>`).join("") : emptyState("◌", "لا توجد محادثات بعد", "ستظهر هنا رسائل الطلاب الجديدة تلقائياً.")}</div></section>`;
}

function announcementsView() {
  const whatsappUrl = designerWhatsappUrl();
  const announcementsContent = state.announcementsLoading
    ? `<div class="announcement-list full-list" role="status" aria-label="جارٍ تحميل الإعلانات" aria-busy="true">${Array.from({ length: 3 }, skeletonAnnouncementCard).join("")}</div>`
    : state.announcements.length
      ? `<div class="announcement-list full-list">${state.announcements.map((announcement) => `<article class="announcement-card"><span class="announcement-symbol" aria-hidden="true"><img src="./logo.jpeg?v=21" alt=""></span><div class="announcement-card-copy"><div class="announcement-meta"><span>${state.admin && announcement.hidden ? "مخفي عن الطلاب" : "رسالة من المشرف"}</span><small>${h(timestampText(announcement.createdAt))}</small></div><h2>${h(announcement.title)}</h2><p>${h(announcement.body)}</p></div>${state.admin ? `<button class="text-button" data-action="toggle-announcement" data-announcement="${h(announcement.id)}">${announcement.hidden ? "إظهار للطلاب" : "إخفاء عن الطلاب"}</button>` : `<span class="announcement-read">✓✓ تمت القراءة</span>`}</article>`).join("")}</div>`
      : emptyState("▧", "لا توجد رسائل حالياً", "ستظهر هنا إعلانات المشرف الجديدة.");
  return `<div class="announcements-page"><div class="page-title-row"><div><span class="eyebrow">من فريق AL BAYAN</span><h1>الإعلانات والرسائل</h1><p>آخر الأخبار والتنبيهات المهمة للطلاب.</p></div><span class="privacy-badge">▧ ${state.announcements.length} رسالة</span></div>
    ${state.admin ? `<form class="panel announcement-form" data-form="announcement"><h2>إرسال إعلان جديد</h2><div class="form-row"><input name="title" required placeholder="عنوان الإعلان"><button class="button button-primary">إرسال للجميع →</button></div><textarea name="body" required rows="3" placeholder="اكتب رسالتك للطلاب..."></textarea></form>` : ""}
    ${announcementsContent}
    <footer class="announcement-credit"><span class="announcement-credit-label" dir="ltr">DESIGNED BY <a class="announcement-credit-af" href="${h(whatsappUrl)}" target="_blank" rel="noopener noreferrer" aria-label="تواصل عبر واتساب على الرقم 01557460749">AF</a></span></footer></div>`;
}

function adminView() {
  const students = state.students
    .filter((student) => `${student.fullName} ${student.phone} ${student.studentCode} ${student.email || ""}`.toLowerCase().includes(state.search.toLowerCase()));
  return `<div class="admin-page"><div class="page-title-row"><div><span class="eyebrow">مركز التحكم</span><h1>إدارة المنصة</h1><p>تابع حسابات الطلاب وأدر محتوى المنصة.</p></div><span class="admin-badge">♢ صلاحيات المشرف</span></div>
    <div class="admin-metrics">${statCard("♧", "حسابات مسجلة", String(state.students.length).padStart(2, "0"), "طلاب على المنصة", "cyan")}${statCard("G", "تسجيل الطلاب", "Google", "حساب مرتبط بالطالب", "purple")}${statCard("▤", "منصات تعليمية", String(state.courses.length).padStart(2, "0"), "في مكتبة المحتوى", "blue")}</div>
    <section class="panel students-panel"><div class="panel-heading"><div><span class="eyebrow">قاعدة الحسابات</span><h2>حسابات الطلاب</h2></div><div class="search-field"><span>⌕</span><input data-change="search" value="${h(state.search)}" placeholder="ابحث بالاسم أو الكود"></div></div>
    <div class="student-table-wrap"><table class="student-table"><thead><tr><th>الطالب والبريد</th><th>كود الدعوة</th><th>الهاتف</th><th>الصف / المسار</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>${students.map((student) => `<tr><td><div class="student-name"><span class="avatar tiny">${h(student.fullName?.slice(0, 1))}</span><span class="student-identity"><b>${h(student.fullName)}</b><small>${h(student.email)}</small></span></div></td><td><span class="code">${h(student.studentCode || "—")}</span></td><td dir="ltr">${h(student.phone)}</td><td>${h(student.grade)} · ${h(student.track)}</td><td><span class="status-pill ${student.isActive ? "status-active" : "status-banned"}">${student.isActive ? "نشط" : "محظور"}</span></td><td><div class="table-actions"><button title="تحذير" data-warning="${h(student.id)}">▧</button>${student.isActive ? `<button class="danger-icon" title="حظر" data-ban="${h(student.id)}">♢</button>` : ""}</div></td></tr>`).join("")}</tbody></table>${students.length ? "" : emptyState("♧", "لا توجد حسابات", "ستظهر الحسابات المسجلة هنا.")}</div></section></div>`;
}

function listenGradingAttempts() {
  if (!state.admin || state.nav !== "grading") return;
  listen("grading-attempts", query(
    collection(db, "examAttempts"),
    where("status", "==", "pending_essay"),
  ), (snapshot) => {
    state.gradingAttempts = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (!state.gradingAttempts.some((item) => item.id === state.selectedGradingAttemptId)) {
      state.selectedGradingAttemptId = "";
    }
    if (!state.gradingAttempts.some((item) => item.lessonId === state.selectedGradingExamId)) {
      state.selectedGradingExamId = "";
    }
    render();
  });
}

function gradingView() {
  const attemptsByExam = new Map();
  for (const attempt of state.gradingAttempts) {
    if (!attemptsByExam.has(attempt.lessonId)) attemptsByExam.set(attempt.lessonId, []);
    attemptsByExam.get(attempt.lessonId).push(attempt);
  }
  const selectedAttempts = attemptsByExam.get(state.selectedGradingExamId) || [];
  const selectedAttempt = selectedAttempts.find((item) => item.id === state.selectedGradingAttemptId);
  const essayQuestions = selectedAttempt?.questionResults
    ?.filter((question) => Number(question.essayPoints) > 0) || [];
  const selectedExamTitle = selectedAttempts[0]?.lessonTitle || "";
  return `<div class="grading-page"><div class="page-title-row"><div><span class="eyebrow">مركز المشرف</span><h1>تصحيح الامتحانات</h1><p>راجع إجابات الطلاب المقالية، وقارنها بالإجابة النموذجية ثم أدخل الدرجة.</p></div></div>
    ${selectedAttempt ? `<button class="text-button" data-action="back-grading-attempts">← قائمة الطلاب</button><section class="panel grading-student-heading"><span class="eyebrow">${h(selectedExamTitle)} · المحاولة ${selectedAttempt.attemptNumber}</span><h2>${h(selectedAttempt.studentName || "طالب")}</h2></section>
      <form class="grading-form" data-form="grade-essay" data-attempt="${h(selectedAttempt.id)}">
        ${essayQuestions.map((question, index) => `<article class="grading-question panel"><span class="exam-question-number">السؤال ${index + 1} · الدرجة من ${question.essayPoints}</span><h3>${h(question.essayPrompt || question.prompt)}</h3><div class="grading-answer"><span>إجابة الطالب</span><p>${h(question.essayAnswer || "لم يكتب الطالب إجابة.")}</p></div><div class="grading-answer model-answer"><span>الإجابة النموذجية</span><p>${h(question.modelAnswer)}</p></div><label>درجة الطالب<input type="number" name="essay-grade-${h(question.id)}" min="0" max="${h(question.essayPoints)}" step="0.01" value="${question.essayScore || ""}" required></label></article>`).join("")}
        <button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ حفظ التصحيح..." : "حفظ التصحيح"}</button>
      </form>`
      : state.selectedGradingExamId ? `<button class="text-button" data-action="back-grading-exams">← قائمة الامتحانات</button><h2>${h(selectedExamTitle || "إجابات الطلاب")}</h2>
        ${selectedAttempts.length ? `<div class="grading-student-list">${selectedAttempts.map((attempt) => `<button class="grading-student-row" data-action="select-grading-attempt" data-attempt="${h(attempt.id)}"><span class="avatar">${h((attempt.studentName || "ط").slice(0, 1))}</span><span><b>${h(attempt.studentName || "طالب")}</b><small>المحاولة ${attempt.attemptNumber} · ${h(timestampText(attempt.submittedAt, true))}</small></span><span>تصحيح ${attempt.questionResults.filter((question) => Number(question.essayPoints) > 0).length} سؤال مقالي ←</span></button>`).join("")}</div>` : emptyState("✓", "لا توجد إجابات مقالية بانتظار التصحيح", "ستظهر هنا المحاولات التي تحتوي على أسئلة مقالية.")}
      </div>`
      : state.gradingAttempts.length ? `<div class="grading-exam-list">${[...attemptsByExam.entries()].map(([lessonId, attempts]) => `<button class="grading-exam-row" data-action="select-grading-exam" data-exam="${h(lessonId)}"><span class="lesson-symbol">▣</span><span><b>${h(attempts[0].lessonTitle || "امتحان")}</b><small>${attempts.length} إجابة بانتظار التصحيح</small></span><span>←</span></button>`).join("")}</div>`
        : emptyState("✓", "لا توجد إجابات مقالية بانتظار التصحيح", "تظهر المحاولات هنا بعد تسليم الطلاب امتحانًا يحتوي على أسئلة مقالية.")}</div>`;
}

function maybeShowShareReturnConfirmation() {
  const params = new URLSearchParams(location.search);
  if (params.get("wa") !== "1" || !state.user || !state.profile?.isActive) return;
  state.modal = "whatsapp-share-added";
  state.notice = "تم إرسال الدعوة عبر واتساب بنجاح. وبمجرد الرجوع للمنصة سيتم تأكيدها تلقائياً.";
  state.whatsappShareDraft = {
    url: `https://wa.me/?text=${encodeURIComponent(`انضم إلى AL BAYAN وابدأ التعلم معي! ${location.origin}${location.pathname}?ref=${state.profile?.studentCode || ""}`)}`,
  };
}

function modalView() {
  if (!state.modal) return "";
  if (state.modal === "exam-submit-confirmation") {
    const lesson = state.selectedLesson;
    if (!lesson || state.admin || lesson.id !== state.examStartedLessonId) return "";
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card exam-confirmation-modal exam-submit-confirmation-modal" role="dialog" aria-modal="true" aria-labelledby="exam-submit-confirmation-title"><div class="modal-heading"><h2 id="exam-submit-confirmation-title">تأكيد تسليم الامتحان</h2><button type="button" class="icon-button" data-action="close-modal" aria-label="إغلاق">×</button></div><img class="exam-confirmation-image" src="./exam-submit.jpeg" alt="راجع جميع إجاباتك وتأكد من اتصال الإنترنت قبل التسليم."><p class="exam-confirmation-message">بعد التأكيد لن تستطيع تعديل إجابات هذه المحاولة. هل تريد تسليم الامتحان الآن؟</p><div class="exam-confirmation-actions"><button type="button" class="button button-outline" data-action="close-modal">مراجعة الإجابات</button><button type="button" class="button button-primary" data-action="confirm-submit-exam">تأكيد تسليم الامتحان ←</button></div></section></div>`;
  }
  if (state.modal === "exam-start-confirmation") {
    const lesson = state.selectedLesson;
    if (!lesson || state.admin || lesson.type !== "exam" || lesson.examVersion !== 1) return "";
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card exam-confirmation-modal" role="dialog" aria-modal="true" aria-labelledby="exam-confirmation-title"><div class="modal-heading"><h2 id="exam-confirmation-title">قبل ما تبدأ حل الامتحان</h2><button type="button" class="icon-button" data-action="close-modal" aria-label="إغلاق">×</button></div><img class="exam-confirmation-image" src="./exam-confirmation.jpeg" alt="تأكد من اتصال الإنترنت وهاتفك قبل بدء الامتحان."><p class="exam-confirmation-message">تأكد من اتصال الإنترنت وثبات هاتفك قبل البدء. هل أنت مستعد؟</p><div class="exam-confirmation-actions"><button type="button" class="button button-outline" data-action="close-modal">إلغاء</button><button type="button" class="button button-primary" data-action="confirm-start-exam">تأكيد وابدأ المحاولة ←</button></div></section></div>`;
  }
  if (state.modal === "logout-confirmation") {
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card logout-confirmation-modal" role="dialog" aria-modal="true" aria-labelledby="logout-confirmation-title"><div class="modal-heading"><h2 id="logout-confirmation-title">تأكيد تسجيل الخروج</h2><button type="button" class="icon-button" data-action="close-modal" aria-label="إغلاق" ${state.busy ? "disabled" : ""}>×</button></div><div class="logout-confirmation-icon" aria-hidden="true"><img src="./WhatsApp%20Image%202027-01-02%20at%203.06.26%20PM.jpeg" alt=""></div><p class="logout-confirmation-message">هل أنت متأكد أنك تريد تسجيل الخروج؟</p>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}<div class="exam-confirmation-actions"><button type="button" class="button button-primary" data-action="confirm-logout" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ تسجيل الخروج..." : "نعم، تسجيل الخروج"}</button><button type="button" class="button button-outline" data-action="close-modal" ${state.busy ? "disabled" : ""}>لا، البقاء</button></div></section></div>`;
  }
  if (state.modal === "parent-code-login") {
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>دخول ولي الأمر بالكود الرقمي</h2><button class="icon-button" data-action="close-modal" ${state.busy ? "disabled" : ""}>×</button></div><p class="muted">أدخل كود الطالب نفسه لمتابعة امتحاناته ودرجاته.</p><form class="form-grid" data-form="parent-code-login"><label>كود الطالب<input name="loginCode" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9٠-٩۰-۹]{8}|[0-9٠-٩۰-۹]{14}" maxlength="14" required dir="ltr" placeholder="••••••••"></label>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}<button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ تحميل بيانات الطالب..." : "عرض تقدّم الطالب ←"}</button></form></section></div>`;
  }
  if (state.modal === "email-link-complete") {
    return `<div class="modal-backdrop"><section class="modal-card email-link-modal"><button type="button" class="icon-button email-link-close" data-action="close-email-link-modal" aria-label="إغلاق نافذة تأكيد تسجيل الدخول" title="إغلاق">×</button><div class="modal-heading"><h2>تأكيد تسجيل الدخول بالبريد</h2></div><p class="muted">أدخل البريد الإلكتروني نفسه الذي استلم رابط الدخول عليه.</p><form class="form-grid" data-form="email-link-complete"><label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="email" required placeholder="name@example.com"></label>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}<button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ تأكيد الدخول..." : "تأكيد الدخول الآمن ←"}</button></form></section></div>`;
  }
  if (state.modal === "code-login") {
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>تسجيل الدخول بالكود</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">أدخل كود الدخول الرقمي المكوّن من 8 أو 14 رقماً.</p><form class="form-grid" data-form="code-login"><label>كود الطالب<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9٠-٩۰-۹]{8}|[0-9٠-٩۰-۹]{14}" maxlength="14" minlength="8" required dir="ltr" placeholder="••••••••"></label>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}<button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ التحقق..." : "دخول آمن ←"}</button></form></section></div>`;
  }
  if (state.modal === "student-login-code" && state.studentLoginCode) {
    const activeCode = /^\d{8}$/.test(state.studentLoginCode);
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>كود دخولك الرقمي</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">${activeCode ? "احتفظ بهذا الكود بسرية؛ يمكن استخدامه وحده للدخول إلى حسابك." : "حدّث الكود إلى 8 أرقام لتسجيل الدخول به."}</p><div class="profile-details"><div><span>كود الطالب — ${state.studentLoginCode.length} أرقام</span><b class="code" dir="ltr">${h(state.studentLoginCode)}</b></div></div><div class="form-grid"><button type="button" class="button button-outline" data-copy="${h(state.studentLoginCode)}">نسخ الكود</button>${activeCode ? "" : `<button class="button button-primary" data-action="enable-code-login" ${state.busy ? "disabled" : ""}>${state.studentLoginCode.length === 24 ? "تحديث الكود إلى 8 أرقام" : "تفعيل كود الدخول"}</button>`}</div>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}</section></div>`;
  }
  if (state.modal === "whatsapp-share") {
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>أضف رقم صديق</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">أدخل رقم واتساب بصيغة صحيحة ومختلفاً. يُحتسب الرقم فور إضافته؛ إرسال الرسالة أو تسجيل الصديق غير مطلوب.</p><form class="form-grid" data-form="whatsapp-share"><label>رقم واتساب مع مفتاح الدولة<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="+20 10 1234 5678 أو 01012345678"></label><small class="referral-hint">نتحقق من صيغة الرقم وتكراره في حسابك فقط، ولا نستطيع تأكيد أنه رقم فعّال دون تحقق خارجي.</small>${state.error ? `<div class="inline-error">${h(state.error)}</div>` : ""}<button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ حفظ الرقم..." : "إضافة الرقم ←"}</button></form></section></div>`;
  }
  if (state.modal === "whatsapp-share-added" && state.whatsappShareDraft) {
    const finished = remainingReferrals() === 0;
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>${finished ? "اكتمل العدد المطلوب!" : "تمت إضافة الرقم"}</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">${finished ? "اكتملت الأرقام العشرة، وفتحت لك منصات التعلّم." : `تم تسجيل رقم مختلف. باقي ${remainingReferrals()} أرقام.`} ${finished ? "" : "لا يلزم أن يسجل أصحابك في المنصة."}</p><div class="form-grid"><a class="button button-outline button-wide" href="${h(state.whatsappShareDraft.url)}" target="_blank" rel="noopener noreferrer">إرسال الدعوة عبر واتساب (اختياري)</a><button class="button button-primary button-wide" data-action="change-whatsapp-number" ${finished ? "disabled" : ""}>${finished ? "تم — ابدأ التعلّم" : "إضافة رقم آخر"}</button></div></section></div>`;
  }
  if (state.modal === "profile") {
    const loginCode = state.studentLoginCode || linkedLoginCode(state.user);
    const codeEnabled = Boolean(loginCode && /^\d{8}$/.test(loginCode));
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>إعدادات الحساب</h2><button class="icon-button" data-action="close-modal">×</button></div>
      ${state.admin ? `<div class="profile-details"><div><span>الحساب</span><b>${h(state.user.email || "دخول آمن للمشرف")}</b></div><div><span>الدور</span><b>مشرف AL BAYAN</b></div><button class="button button-outline" data-action="logout">تسجيل الخروج</button></div>` : `<form class="form-grid" data-form="school-info"><p class="muted">كود الدعوة: <b class="code">${h(state.profile.studentCode || "—")}</b></p><div class="profile-details"><div><span>كود الدخول الرقمي (سري)</span><b class="code" dir="ltr">${h(loginCode || "غير مفعّل")}</b></div><small>لا تشارك كود الدخول مع أي شخص.</small><button type="button" class="button button-outline" data-action="enable-code-login" ${state.busy || codeEnabled ? "disabled" : ""}>${codeEnabled ? "كود الدخول مفعّل ✓" : loginCode && /^\d{24}$/.test(loginCode) ? "تحديث الكود إلى 8 أرقام" : loginCode ? "تفعيل كود الدخول" : "إنشاء كود دخول رقمي"}</button>${loginCode ? `<button type="button" class="text-button" data-copy="${h(loginCode)}">نسخ كود الدخول</button>` : ""}</div><label>الصف الدراسي<select name="grade">${gradeOptions(state.profile.grade)}</select></label><label>المسار<select name="track">${trackOptions(state.profile.track)}</select></label><button class="button button-primary">حفظ التعديلات</button><button type="button" class="button button-outline" data-action="logout">تسجيل الخروج</button></form>`}</section></div>`;
  }
  if (state.modal === "course") {
    const course = state.courses.find((item) => item.id === state.editingCourseId) || state.selectedCourse;
    const editing = Boolean(state.editingCourseId && course);
    const courseFilters = courseAudienceFilters(editing ? course : { grade: grades, track: [tracks[0]] });
    const selectedGrades = courseFilters.grades;
    const selectedTracks = courseFilters.tracks;
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>${editing ? "تعديل المنصة" : "إضافة منصة جديدة"}</h2><button class="icon-button" data-action="close-modal">×</button></div><form class="form-grid" data-form="course"><label>اسم المنصة<input name="title" required value="${editing ? h(course.title) : ""}" placeholder="مثال: منصة الرياضيات"></label><label>وصف مختصر<input name="description" value="${editing ? h(course.description || "") : ""}" placeholder="محتوى المنصة"></label><div class="multi-check-list"><label>الصفوف المتاحة</label><div class="check-grid">${grades.map((grade) => `<label class="check-item"><input type="checkbox" name="grade" value="${h(grade)}" ${selectedGrades.includes(grade) ? "checked" : ""}> <span>${h(grade)}</span></label>`).join("")}</div></div><div class="multi-check-list"><label>المسارات المتاحة</label><div class="check-grid">${courseTrackOptions.map((track) => `<label class="check-item"><input type="checkbox" name="track" value="${h(track)}" ${selectedTracks.includes(track) ? "checked" : ""}> <span>${h(track)}</span></label>`).join("")}</div></div><label class="check-item"><input type="checkbox" name="translationEnabled" ${course?.translationEnabled === false ? "" : "checked"}><span>السماح بترجمة محتوى المنصة تلقائياً لطلاب مسار لغات</span></label><button class="button button-primary" ${state.busy ? "disabled" : ""}>${editing ? "حفظ التعديلات" : "＋ إضافة المنصة"}</button></form></section></div>`;
  }
  if (state.modal === "external-platform") {
    if (!state.admin) return "";
    const platform = state.platforms.find((item) => item.id === state.editingExternalPlatformId);
    const editing = Boolean(state.editingExternalPlatformId && platform);
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>${editing ? "تعديل المنصة الخارجية" : "إضافة منصة خارجية"}</h2><button class="icon-button" data-action="close-modal">×</button></div><form class="form-grid" data-form="external-platform"><label>اسم المنصة<input name="title" maxlength="100" required value="${editing ? h(platform.title || "") : ""}" placeholder="مثال: منصة الرياضيات"></label><label>وصف المنصة<textarea name="description" maxlength="500" rows="3" placeholder="نبذة مختصرة عن المنصة">${editing ? h(platform.description || "") : ""}</textarea></label><label>رابط المنصة<input name="url" type="url" maxlength="2048" required dir="ltr" value="${editing ? h(platform.url || "") : ""}" placeholder="https://example.com"></label><button class="button button-primary" ${state.busy ? "disabled" : ""}>${state.busy ? "جارٍ الحفظ..." : editing ? "حفظ التعديلات" : "＋ إضافة المنصة"}</button></form></section></div>`;
  }
  if (state.modal === "chapter") {
    const chapter = state.chapters.find((item) => item.id === state.editingChapterId);
    const editing = Boolean(chapter);
    const nextNumber = Math.max(0, ...state.chapters.map((item) => Number(item.number) || 0)) + 1;
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>${editing ? "تعديل الفصل" : "إضافة فصل للمنصة"}</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">${h(state.selectedCourse?.title || "")}</p><form class="form-grid" data-form="chapter"><div class="form-row"><label>الترتيب<input name="number" type="number" min="1" value="${editing ? h(chapter.number) : nextNumber}" required></label><label>نوع الفصل<select name="type"><option value="chapter" ${editing && chapter.type === "exam" ? "" : "selected"}>فصل دراسي</option><option value="exam" ${editing && chapter.type === "exam" ? "selected" : ""}>قسم الامتحانات</option></select></label></div><label>اسم الفصل / القسم<input name="title" required maxlength="100" value="${editing ? h(chapter.title) : ""}" placeholder="${editing && chapter.type === "exam" ? "الامتحانات" : "مثال: Chapter 1 — الحركة"}"></label><button class="button button-primary" ${state.busy ? "disabled" : ""}>${editing ? "حفظ الفصل" : "＋ إضافة الفصل"}</button></form></section></div>`;
  }
  if (state.modal === "lesson") {
    const lesson = state.lessons.find((item) => item.id === state.editingLessonId) || null;
    const selectedChapter = state.chapters.find((item) => item.id === state.selectedChapterId) || state.chapters[0];
    const chapterId = lesson?.chapterId || selectedChapter?.id || "";
    const titleValue = lesson?.title || "";
    const typeValue = lesson?.type || "lesson";
    const entries = lesson?.entries || [];
    const legacyQuestions = entries.map((entry, index) => ({
      id: `legacy_${index + 1}`,
      type: "essay",
      prompt: entry.question || "",
      options: [],
      essayPrompt: entry.question || "",
      choicePoints: 0,
      essayPoints: 1,
    }));
    const examQuestions = lesson?.questions?.length ? lesson.questions : legacyQuestions;
    const examAnswerKeys = state.editingExamKey?.answers
      || Object.fromEntries(entries.map((entry, index) => [
        `legacy_${index + 1}`,
        { correctOptionIndex: null, modelAnswer: entry.answer || "" },
      ]));
    const examQuestionCount = Math.min(MAX_LESSON_QUESTIONS, Math.max(1, examQuestions.length || 1));
    const translationEnabled = lesson
      ? lesson.translationEnabled !== false
      : state.selectedCourse?.translationEnabled !== false;
    const inputCount = Math.min(MAX_LESSON_QUESTIONS, Math.max(3, entries.length || 3));
    return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card"><div class="modal-heading"><h2>${lesson ? "تعديل درس أو امتحان" : "إضافة درس أو امتحان"}</h2><button class="icon-button" data-action="close-modal">×</button></div><p class="muted">${h(state.selectedCourse?.title || "")}</p>${state.chapters.length ? `<form class="form-grid lesson-form" data-form="lesson">
      <label>الفصل<select name="chapterId" required>${state.chapters.map((chapter) => `<option value="${h(chapter.id)}" ${chapterId === chapter.id ? "selected" : ""}>${h(chapter.title)}</option>`).join("")}</select></label>
      <label>اسم الدرس / الامتحان<input name="title" required placeholder="مثال: الدرس الأول" value="${h(titleValue)}"></label><label>نوع المحتوى<select name="type" data-lesson-type><option value="lesson" ${typeValue === "lesson" ? "selected" : ""}>درس</option><option value="exam" ${typeValue === "exam" ? "selected" : ""}>امتحان</option></select></label><label class="check-item"><input type="checkbox" name="translationEnabled" ${translationEnabled ? "checked" : ""}><span>ترجمة الدروس فقط؛ لا تُترجم أسئلة الامتحان</span></label>
      <div data-lesson-standard-fields ${typeValue === "lesson" ? "" : "hidden"}><div class="question-fields">${Array.from({ length: inputCount }, (_, index) => questionFields(index, entries[index]?.question || "", entries[index]?.answer || "")).join("")}</div>
      <button type="button" class="text-button" data-action="add-question" ${inputCount >= MAX_LESSON_QUESTIONS || state.busy ? "disabled" : ""}>＋ إضافة سؤال</button></div>
      <div class="exam-builder-fields" data-exam-builder-fields ${typeValue === "exam" ? "" : "hidden"}>
        <label>مدة الامتحان بالدقائق<input type="number" name="examDurationMinutes" min="0" max="1440" step="1" value="${h(lesson?.timeLimitMinutes || 0)}" required><small class="muted">اكتب 0 لوقت مفتوح بدون مؤقت.</small></label>
        <label>عدد المحاولات المسموح بها<input type="number" name="examAttemptLimit" min="1" max="100" step="1" value="${h(lesson?.attemptLimit || 1)}" required></label>
        <div class="exam-question-list" data-exam-question-list>${Array.from({ length: examQuestionCount }, (_, index) => examQuestionFields(
          index,
          examQuestions[index] || {},
          examAnswerKeys[examQuestions[index]?.id] || {},
        )).join("")}</div>
        <button type="button" class="text-button" data-action="add-exam-question" ${examQuestionCount >= MAX_LESSON_QUESTIONS || state.busy ? "disabled" : ""}>＋ إضافة سؤال</button>
      </div><button class="button button-primary" ${state.busy ? "disabled" : ""}>${lesson ? "حفظ التعديلات" : "حفظ المحتوى"}</button></form>` : `<div class="empty-state"><p>أنشئ فصلاً أولاً، ثم أضف الدروس والامتحانات بداخله.</p><button class="button button-primary" data-action="add-chapter">＋ إضافة فصل</button></div>`}</section></div>`;
  }
  return "";
}

function questionFields(index, question = "", answer = "") {
  return `<div class="question-entry"><b>سؤال ${index + 1}</b><label>السؤال<textarea name="question-${index}" rows="2" ${index === 0 ? "required" : ""} placeholder="اكتب السؤال...">${h(question)}</textarea></label><label>الإجابة<textarea name="answer-${index}" rows="2" ${index === 0 ? "required" : ""} placeholder="اكتب الإجابة...">${h(answer)}</textarea></label></div>`;
}

function examQuestionFields(index, question = {}, answerKey = {}) {
  const type = ["choice", "essay", "mixed"].includes(question.type) ? question.type : "choice";
  const options = Array.isArray(question.options) && question.options.length >= 2
    ? question.options.slice(0, 8)
    : ["", ""];
  const correctIndex = Number.isInteger(answerKey.correctOptionIndex) ? answerKey.correctOptionIndex : 0;
  const choiceEnabled = type !== "essay";
  const essayEnabled = type !== "choice";
  const choicePoints = Number(question.choicePoints) || (choiceEnabled ? 1 : 0);
  const essayPoints = Number(question.essayPoints) || (essayEnabled ? 1 : 0);
  const essayPrompt = question.essayPrompt || (type === "essay" ? question.prompt : "");
  return `<article class="exam-question-entry" data-exam-question>
    <div class="exam-question-heading"><b data-question-title>السؤال ${index + 1}</b><div><button type="button" class="text-button" data-action="move-exam-question-up">↑</button><button type="button" class="text-button" data-action="move-exam-question-down">↓</button><button type="button" class="text-button danger" data-action="remove-exam-question">حذف</button></div></div>
    <input type="hidden" data-exam-field="id" name="exam-id-${index}" value="${h(question.id || newExamQuestionId())}">
    <label>نوع السؤال<select data-exam-type data-exam-field="type" name="exam-type-${index}"><option value="choice" ${type === "choice" ? "selected" : ""}>اختياري</option><option value="essay" ${type === "essay" ? "selected" : ""}>مقالي</option><option value="mixed" ${type === "mixed" ? "selected" : ""}>اختياري ومقالي</option></select></label>
    <label>السؤال<textarea data-exam-field="prompt" name="exam-prompt-${index}" rows="3" maxlength="1000" required placeholder="اكتب نص السؤال...">${h(question.prompt || "")}</textarea></label>
    <div class="exam-choice-fields" data-exam-choice-fields ${choiceEnabled ? "" : "hidden"}>
      <b>الاختيارات — اختر الإجابة الصحيحة</b>
      <div class="exam-options" data-exam-options>${options.map((option, optionIndex) => `<div class="exam-option-row"><label class="exam-correct-option"><input type="radio" data-exam-field="correct" name="exam-correct-${index}" value="${optionIndex}" ${optionIndex === correctIndex ? "checked" : ""} ${choiceEnabled && optionIndex === 0 ? "required" : ""}><span>${optionIndex + 1}</span></label><input type="text" data-exam-field="option" name="exam-option-${index}-${optionIndex}" maxlength="250" value="${h(option)}" required ${choiceEnabled ? "" : "disabled"} placeholder="اكتب الاختيار ${optionIndex + 1}"><button type="button" class="icon-button" data-action="remove-exam-option" aria-label="حذف الاختيار">×</button></div>`).join("")}</div>
      <button type="button" class="text-button" data-action="add-exam-option" ${options.length >= 8 ? "disabled" : ""}>＋ إضافة اختيار</button>
      <label>درجة الاختيار<input type="number" data-exam-field="choice-points" name="exam-choice-points-${index}" min="0.01" max="1000" step="0.01" value="${choicePoints}" required ${choiceEnabled ? "" : "disabled"}></label>
    </div>
    <div class="exam-essay-fields" data-exam-essay-fields ${essayEnabled ? "" : "hidden"}>
      <label data-exam-essay-prompt-label ${type === "mixed" ? "" : "hidden"}>المطلوب في الإجابة المقالية<textarea data-exam-field="essay-prompt" name="exam-essay-prompt-${index}" rows="2" maxlength="1000" required ${type === "mixed" ? "" : "disabled"} placeholder="اكتب المطلوب مقاليًا...">${h(essayPrompt)}</textarea></label>
      <label>الإجابة النموذجية<textarea data-exam-field="model-answer" name="exam-model-answer-${index}" rows="3" maxlength="1000" required ${essayEnabled ? "" : "disabled"} placeholder="اكتب الإجابة النموذجية...">${h(answerKey.modelAnswer || "")}</textarea></label>
      <label>درجة المقالي<input type="number" data-exam-field="essay-points" name="exam-essay-points-${index}" min="0.01" max="1000" step="0.01" value="${essayPoints}" required ${essayEnabled ? "" : "disabled"}></label>
    </div>
  </article>`;
}

function newExamQuestionId() {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function reindexExamQuestion(card, index) {
  card.dataset.questionIndex = String(index);
  card.querySelector("[data-question-title]").textContent = `السؤال ${index + 1}`;
  const optionRows = [...card.querySelectorAll(".exam-option-row")];
  for (const [optionIndex, row] of optionRows.entries()) {
    const correct = row.querySelector('[data-exam-field="correct"]');
    const option = row.querySelector('[data-exam-field="option"]');
    correct.name = `exam-correct-${index}`;
    correct.value = String(optionIndex);
    correct.required = optionIndex === 0 && card.querySelector("[data-exam-type]").value !== "essay";
    option.name = `exam-option-${index}-${optionIndex}`;
    row.querySelector(".exam-correct-option span").textContent = String(optionIndex + 1);
    row.querySelector('[data-action="remove-exam-option"]').disabled = optionRows.length <= 2;
  }
  const addOption = card.querySelector('[data-action="add-exam-option"]');
  if (addOption) addOption.disabled = optionRows.length >= 8;
  for (const field of card.querySelectorAll("[data-exam-field]")) {
    const kind = field.dataset.examField;
    if (kind === "id" || kind === "prompt" || kind === "type"
      || kind === "choice-points" || kind === "essay-prompt"
      || kind === "model-answer" || kind === "essay-points") {
      const suffix = {
        id: "id",
        prompt: "prompt",
        type: "type",
        "choice-points": "choice-points",
        "essay-prompt": "essay-prompt",
        "model-answer": "model-answer",
        "essay-points": "essay-points",
      }[kind];
      field.name = `exam-${suffix}-${index}`;
    }
  }
}

function reindexExamBuilder(form) {
  const cards = [...form.querySelectorAll("[data-exam-question]")];
  cards.forEach((card, index) => {
    reindexExamQuestion(card, index);
    card.querySelector('[data-action="move-exam-question-up"]').disabled = index === 0;
    card.querySelector('[data-action="move-exam-question-down"]').disabled = index === cards.length - 1;
    card.querySelector('[data-action="remove-exam-question"]').disabled = cards.length <= 1;
  });
  const addButton = form.querySelector('[data-action="add-exam-question"]');
  if (addButton) addButton.disabled = cards.length >= MAX_LESSON_QUESTIONS;
}

function updateExamQuestionFields(card) {
  const type = card.querySelector("[data-exam-type]").value;
  const choiceEnabled = type !== "essay";
  const essayEnabled = type !== "choice";
  const choiceFields = card.querySelector("[data-exam-choice-fields]");
  const essayFields = card.querySelector("[data-exam-essay-fields]");
  choiceFields.hidden = !choiceEnabled;
  essayFields.hidden = !essayEnabled;
  for (const field of choiceFields.querySelectorAll("input")) field.disabled = !choiceEnabled;
  for (const field of essayFields.querySelectorAll("textarea, input")) field.disabled = !essayEnabled;
  const essayPrompt = card.querySelector('[data-exam-field="essay-prompt"]');
  essayPrompt.disabled = type !== "mixed";
  essayPrompt.required = type === "mixed";
  card.querySelector("[data-exam-essay-prompt-label]").hidden = type !== "mixed";
  const choicePoints = card.querySelector('[data-exam-field="choice-points"]');
  const essayPoints = card.querySelector('[data-exam-field="essay-points"]');
  if (choiceEnabled && Number(choicePoints.value) <= 0) choicePoints.value = essayPoints.value || "1";
  if (essayEnabled && Number(essayPoints.value) <= 0) essayPoints.value = choicePoints.value || "1";
  const correct = card.querySelector('[data-exam-field="correct"]');
  if (choiceEnabled && !card.querySelector('[data-exam-field="correct"]:checked')) {
    correct.checked = true;
  }
  reindexExamQuestion(card, Number(card.dataset.questionIndex || 0));
}

function updateLessonTypeFields(form) {
  const isExam = form.querySelector("[data-lesson-type]").value === "exam";
  const standardFields = form.querySelector("[data-lesson-standard-fields]");
  const examFields = form.querySelector("[data-exam-builder-fields]");
  standardFields.hidden = isExam;
  examFields.hidden = !isExam;
  for (const field of standardFields.querySelectorAll("input, textarea")) field.disabled = isExam;
  for (const field of examFields.querySelectorAll("input, textarea, select")) field.disabled = !isExam;
  if (isExam) {
    for (const card of examFields.querySelectorAll("[data-exam-question]")) updateExamQuestionFields(card);
    reindexExamBuilder(form);
  }
}

function examQuestionsFromForm(data) {
  const questions = [];
  const answerKeys = {};
  const questionIds = new Set();
  let choiceCount = 0;
  let essayCount = 0;
  for (let index = 0; index < MAX_LESSON_QUESTIONS; index += 1) {
    const id = String(data[`exam-id-${index}`] || "").trim();
    if (!id) break;
    if (questionIds.has(id)) throw new Error("يوجد رقم مكرر لأحد الأسئلة. أعد فتح نموذج الامتحان وحاول مرة أخرى.");
    questionIds.add(id);
    const type = String(data[`exam-type-${index}`] || "");
    const prompt = String(data[`exam-prompt-${index}`] || "").trim();
    if (!["choice", "essay", "mixed"].includes(type) || !prompt || prompt.length > 1000) {
      throw new Error(`أكمل نص السؤال ${index + 1} ونوعه.`);
    }
    const choicePoints = type === "essay" ? 0 : Number(data[`exam-choice-points-${index}`]);
    const essayPoints = type === "choice" ? 0 : Number(data[`exam-essay-points-${index}`]);
    if ((type !== "essay" && (!Number.isFinite(choicePoints) || choicePoints <= 0 || choicePoints > 1000))
      || (type !== "choice" && (!Number.isFinite(essayPoints) || essayPoints <= 0 || essayPoints > 1000))) {
      throw new Error(`أدخل درجة صحيحة للسؤال ${index + 1}.`);
    }
    const options = [];
    if (type !== "essay") {
      for (let optionIndex = 0; optionIndex < 8; optionIndex += 1) {
        if (!Object.prototype.hasOwnProperty.call(data, `exam-option-${index}-${optionIndex}`)) break;
        const option = String(data[`exam-option-${index}-${optionIndex}`] || "").trim();
        if (!option) throw new Error(`أكمل الاختيار ${optionIndex + 1} في السؤال ${index + 1}.`);
        if (option.length > 250) throw new Error(`يجب ألا يتجاوز الاختيار ${optionIndex + 1} في السؤال ${index + 1} 250 حرفاً.`);
        options.push(option);
      }
      if (options.length < 2) throw new Error(`أضف اختيارين على الأقل للسؤال ${index + 1}.`);
      const correctOptionIndex = Number(data[`exam-correct-${index}`]);
      if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= options.length) {
        throw new Error(`حدد الإجابة الصحيحة للسؤال ${index + 1}.`);
      }
      answerKeys[id] = { correctOptionIndex };
      choiceCount += 1;
    }
    let essayPrompt = "";
    if (type !== "choice") {
      essayPrompt = type === "essay"
        ? prompt
        : String(data[`exam-essay-prompt-${index}`] || "").trim();
      const modelAnswer = String(data[`exam-model-answer-${index}`] || "").trim();
      if (!essayPrompt || essayPrompt.length > 1000 || !modelAnswer || modelAnswer.length > 1000) {
        throw new Error(`أكمل المطلوب المقالي والإجابة النموذجية للسؤال ${index + 1}.`);
      }
      answerKeys[id] = { ...answerKeys[id], modelAnswer };
      essayCount += 1;
    }
    questions.push({
      id,
      type,
      prompt,
      options,
      essayPrompt,
      choicePoints,
      essayPoints,
    });
  }
  if (!questions.length || questions.length > MAX_LESSON_QUESTIONS) {
    throw new Error("أضف سؤالاً واحداً على الأقل، وبحد أقصى 100 سؤال.");
  }
  const attemptLimit = Number(data.examAttemptLimit);
  if (!Number.isInteger(attemptLimit) || attemptLimit < 1 || attemptLimit > 100) {
    throw new Error("حدد عدد محاولات من 1 إلى 100.");
  }
  const timeLimitMinutes = Number(data.examDurationMinutes);
  if (!Number.isInteger(timeLimitMinutes) || timeLimitMinutes < 0 || timeLimitMinutes > 1440) {
    throw new Error("حدد مدة الامتحان من 0 إلى 1440 دقيقة. اكتب 0 للوقت المفتوح.");
  }
  if (!choiceCount && !essayCount) throw new Error("أضف نوع سؤال صحيحاً.");
  if (new TextEncoder().encode(JSON.stringify({ questions, answerKeys })).length > 350000) {
    throw new Error("حجم محتوى الامتحان كبير. اختصر الأسئلة أو الإجابات النموذجية.");
  }
  return { questions, answerKeys, attemptLimit, timeLimitMinutes };
}

function lessonEntriesFromForm(data) {
  const entries = [];
  for (let index = 0; index < MAX_LESSON_QUESTIONS; index += 1) {
    const question = String(data[`question-${index}`] || "").trim();
    const answer = String(data[`answer-${index}`] || "").trim();
    if (question && answer) entries.push({ question, answer });
  }
  return entries;
}

function currentFormData(form) {
  const result = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      const existing = result[key];
      result[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
      continue;
    }
    result[key] = value;
  }
  Object.keys(result).forEach((key) => {
    if (Array.isArray(result[key]) && result[key].length === 1) result[key] = result[key][0];
  });
  return result;
}

async function handleSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (state.busy && ["email-link-send", "email-link-complete", "parent-code-login", "course", "chapter", "lesson", "external-platform", "exam-attempt", "grade-essay"].includes(form.dataset.form)) return;
  if (form.dataset.form === "exam-attempt") {
    state.examAnswerDraft = currentFormData(form);
    saveExamSession();
  }
  if (form.dataset.form === "exam-attempt" && !state.examSubmitConfirmed && !state.examTimedOut) {
    state.modal = "exam-submit-confirmation";
    state.error = "";
    render();
    return;
  }
  if (form.dataset.form === "exam-attempt") {
    state.examSubmitConfirmed = false;
    state.examSubmissionStartedAt = Date.now();
  }
  const data = currentFormData(form);
  state.busy = true;
  state.error = "";
  render();
  try {
    switch (form.dataset.form) {
      case "email-link-send": {
        const email = String(data.email || "").trim();
        if (!email) throw new Error("أدخل بريدك الإلكتروني.");
        const continueUrl = new URL(location.href);
        for (const key of ["apiKey", "mode", "oobCode", "continueUrl", "lang", "tenantId"]) {
          continueUrl.searchParams.delete(key);
        }
        await sendSignInLinkToEmail(auth, email, {
          url: continueUrl.toString(),
          handleCodeInApp: true,
        });
        state.emailLinkEmail = email;
        state.emailLinkSent = true;
        break;
      }
      case "email-link-complete": {
        const email = String(data.email || "").trim();
        if (!email) throw new Error("أدخل البريد الإلكتروني الذي استلم رابط الدخول.");
        const emailCredential = EmailAuthProvider.credentialWithLink(email, location.href);
        try {
          if (auth.currentUser?.email?.toLowerCase() === email.toLowerCase()) {
            await linkWithCredential(auth.currentUser, emailCredential);
          } else {
            await signInWithEmailLink(auth, email, location.href);
          }
          state.emailLinkCredential = null;
          state.emailLinkConflict = false;
          state.modal = "";
          clearEmailLinkUrl();
        } catch (error) {
          if (error.code === "auth/provider-already-linked") {
            await signInWithEmailLink(auth, email, location.href);
            state.emailLinkCredential = null;
            state.emailLinkConflict = false;
            state.modal = "";
            clearEmailLinkUrl();
          } else if (["auth/account-exists-with-different-credential", "auth/email-already-in-use", "auth/credential-already-in-use"].includes(error.code)) {
            state.emailLinkCredential = emailCredential;
            state.emailLinkEmail = email;
            state.emailLinkConflict = true;
            state.modal = "";
            state.error = "";
          } else {
            throw error;
          }
        }
        break;
      }
      case "parent-code-login": {
        const loginCode = latinDigits(data.loginCode).trim();
        if (!/^(?:\d{8}|\d{14})$/.test(loginCode)) {
          throw new Error("أدخل كود الطالب المكوّن من 8 أو 14 رقماً.");
        }
        const result = await getParentExamDashboardCall({ loginCode });
        if (state.modal !== "parent-code-login") break;
        if (!result.data || typeof result.data !== "object" || !Array.isArray(result.data.exams)) {
          throw new Error("تعذر تحميل بيانات متابعة الطالب.");
        }
        state.parentDashboard = result.data;
        state.modal = "";
        state.error = "";
        break;
      }
      case "code-login": {
        const code = latinDigits(data.code).trim();
        if (!/^(?:\d{8}|\d{14})$/.test(code)) {
          throw new Error("أدخل كود الدخول المكوّن من 8 أو 14 رقماً.");
        }
        const result = await loginStudentWithCodeCall({ loginCode: code });
        const token = result.data?.token;
        if (typeof token !== "string") throw new Error("تعذر التحقق من كود الدخول.");
        const credential = await signInWithCustomToken(auth, token);
        await credential.user.getIdToken(true);
        const profileSnapshot = await getDoc(doc(db, "profiles", credential.user.uid));
        if (!profileSnapshot.exists()) {
          throw new Error("تم تسجيل الدخول بالكود، لكن لم نعثر على ملف الطالب المرتبط به. تواصل مع المشرف.");
        }
        state.modal = "";
        state.error = "";
        break;
      }
      case "register": {
        const fullName = normalizeStudentName(data.fullName);
        const normalizedName = fullName.toLowerCase();
        const phone = latinDigits(data.phone).replace(/[^\d+]/g, "");
        const grade = String(data.grade || "");
        const track = String(data.track || tracks[0]);
        if (fullName.split(" ").length < 3 || fullName.length < 8 || fullName.includes("/")) {
          throw new Error("اكتب اسمك الثلاثي على الأقل.");
        }
        if (!/^\+?\d{8,15}$/.test(phone)) throw new Error("أدخل رقم هاتف صحيحاً.");
        if (!grades.includes(grade)) throw new Error("اختر صفاً دراسياً صحيحاً.");
        if (!tracks.includes(track)) throw new Error("اختر المسار الدراسي.");
        if (!state.user || adminUids.includes(state.user.uid)) {
          throw new Error("لا يمكن إنشاء حساب طالب بهذا الحساب.");
        }

        let referredByUid = null;
        const referralCodeUsed = state.referralCode.trim().toUpperCase() || null;
        if (referralCodeUsed) {
          if (!/^AF[A-F0-9]{8}$/.test(referralCodeUsed)) {
            throw new Error("كود الدعوة غير صالح.");
          }
          const referralSnapshot = await getDoc(doc(db, "referralCodes", referralCodeUsed));
          if (!referralSnapshot.exists()) throw new Error("كود الدعوة غير موجود.");
          referredByUid = referralSnapshot.data().uid;
          if (!referredByUid || referredByUid === state.user.uid) {
            throw new Error("لا يمكن استخدام كود الدعوة الخاص بحسابك.");
          }
        }

        const studentCode = createStudentCode();
        const loginCode = createNumericLoginCode();
        const profileRef = doc(db, "profiles", state.user.uid);
        const batch = writeBatch(db);
        batch.set(doc(db, "publicStats", "catalog"), {
          studentCount: increment(1),
          updatedAt: serverTimestamp(),
        }, { merge: true });
        batch.set(profileRef, {
          uid: state.user.uid,
          fullName,
          normalizedName,
          email: state.user.email || "",
          phone,
          grade,
          track,
          studentCode,
          referredByUid,
          referralCodeUsed,
          isActive: true,
          referralCount: 0,
          whatsappShareCount: 0,
          whatsappChannelJoined: false,
          lastWhatsAppShareId: null,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, "profiles", state.user.uid, "privateAuth", "login"), {
          loginCode,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, "loginCodes", loginCode), {
          uid: state.user.uid,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, "phoneNumbers", phone), {
          uid: state.user.uid,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, "referralCodes", studentCode), { uid: state.user.uid });
        if (referredByUid && referralCodeUsed) {
          batch.set(doc(db, "profiles", referredByUid, "referrals", state.user.uid), {
            referredUid: state.user.uid,
            referralCode: referralCodeUsed,
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, "profiles", referredByUid), {
            referralCount: increment(1),
          });
        }
        await batch.commit();
        const profile = await getDoc(profileRef);
        if (!profile.exists()) throw new Error("تم الحفظ لكن تعذر تحميل بيانات الحساب. أعد تحميل الصفحة.");
        state.profile = profile.data();
        state.device = { status: "active" };
        listenProfile(state.user.uid);
        listenSharedData();
        state.studentLoginCode = loginCode;
        state.modal = "student-login-code";
        try {
          await saveNumericLoginCode(state.user.uid, loginCode);
          notify("تم إنشاء حسابك وتفعيل كود الدخول الرقمي.");
        } catch (error) {
          console.error("Student login-code activation failed after account creation.", error);
          state.error = loginCodeSetupError(error);
        }
        break;
      }
      case "whatsapp-share": {
        const phone = normalizeWhatsAppNumber(data.phone);
        if (state.profile?.phone && normalizeWhatsAppNumber(state.profile.phone) === phone) {
          throw new Error("اكتب رقم شخص آخر، وليس رقمك.");
        }
        const recipientHash = await hashWhatsAppNumber(phone);
        const profileRef = doc(db, "profiles", state.user.uid);
        const shareRef = doc(db, "profiles", state.user.uid, "whatsappShares", recipientHash);
        const [profileSnapshot, existingShare] = await Promise.all([
          getDoc(profileRef),
          getDoc(shareRef),
        ]);
        if (!profileSnapshot.exists()) throw new Error("تعذر العثور على ملف الطالب.");
        if (existingShare.exists()) throw new Error("تمت إضافة هذا الرقم من قبل. أدخل رقماً مختلفاً.");
        const currentCount = Number(profileSnapshot.data().whatsappShareCount || 0);
        if (currentCount >= 10) throw new Error("اكتمل العدد المطلوب بالفعل.");
        const text = `انضم إلى AL BAYAN وابدأ التعلم معي! ${location.origin}${location.pathname}?ref=${state.profile?.studentCode || ""}&wa=1`;
        const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
        const batch = writeBatch(db);
        batch.update(profileRef, {
          whatsappShareCount: increment(1),
          lastWhatsAppShareId: recipientHash,
        });
        batch.set(shareRef, {
          recipientHash,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        const nextCount = currentCount + 1;
        state.profile = {
          ...profileSnapshot.data(),
          whatsappShareCount: nextCount,
          lastWhatsAppShareId: recipientHash,
        };
        state.whatsappShareDraft = { url: waUrl };
        state.modal = "whatsapp-share-added";
        state.error = "";
        listenSharedData();
        const shareWindow = window.open(waUrl, "_blank", "noopener,noreferrer");
        if (!shareWindow) {
          state.notice = "تم حفظ الرقم بنجاح. تستطيع إرسال الدعوة يدوياً عبر الزر في الشاشة التالية.";
        }
        notify(nextCount >= 10
          ? "اكتمل العدد! منصات التعلّم أصبحت متاحة."
          : `تمت إضافة الرقم. باقي ${10 - nextCount} أرقام مختلفة.`);
        break;
      }
      case "chat":
        await writeChatMessage(data.text);
        state.chatText = "";
        break;
      case "exam-attempt": {
        const lesson = state.lessons.find((item) => item.id === form.dataset.lesson);
        if (state.admin || !lesson || lesson.examVersion !== 1) {
          throw new Error("الامتحان غير متاح للتسليم.");
        }
        const answers = lesson.questions.map((question) => ({
          questionId: question.id,
          optionIndex: data[`exam-choice-${question.id}`] === undefined
            ? null
            : Number(data[`exam-choice-${question.id}`]),
          essayAnswer: String(data[`exam-essay-${question.id}`] || "").trim(),
        }));
        const result = await submitExamAttemptCall({ lessonId: lesson.id, answers });
        const attempt = result.data?.attempt;
        if (!attempt?.id) throw new Error("تم تسليم الامتحان، لكن تعذر تحميل النتيجة.");
        stopExamCountdown();
        clearExamSession(lesson.id);
        state.examStartedLessonId = "";
        state.examStartedAt = 0;
        state.examSubmissionStartedAt = 0;
        state.examAnswerDraft = {};
        state.examSubmitConfirmed = false;
        state.examAttempt = attempt;
        state.examProgress = {
          lessonId: lesson.id,
          attemptsUsed: attempt.attemptNumber,
          attemptLimit: attempt.attemptLimit,
          latestAttemptId: attempt.id,
        };
        watchExamAttempt(attempt.id);
        notify("تم تسليم الامتحان. ظهرت النتيجة الأولية.");
        break;
      }
      case "grade-essay": {
        if (!state.admin) throw new Error("هذه الصلاحية متاحة للمشرف فقط.");
        const attempt = state.gradingAttempts.find((item) => item.id === form.dataset.attempt);
        if (!attempt) throw new Error("محاولة الامتحان غير موجودة.");
        const grades = attempt.questionResults
          .filter((question) => Number(question.essayPoints) > 0)
          .map((question) => ({
            questionId: question.id,
            points: Number(data[`essay-grade-${question.id}`]),
          }));
        await gradeExamAttemptCall({ attemptId: attempt.id, grades });
        state.selectedGradingAttemptId = "";
        notify("تم حفظ تصحيح الإجابات المقالية.");
        break;
      }
      case "external-platform": {
        if (!state.admin) throw new Error("هذه الصلاحية متاحة للمشرف فقط.");
        const title = String(data.title || "").trim();
        const description = String(data.description || "").trim();
        const url = validExternalPlatformUrl(data.url);
        if (!title || title.length > 100) throw new Error("اكتب اسماً صحيحاً للمنصة (حتى 100 حرف).");
        if (description.length > 500) throw new Error("يجب ألا يتجاوز وصف المنصة 500 حرف.");
        const platformData = {
          title,
          description,
          url,
          updatedAt: serverTimestamp(),
        };
        if (state.editingExternalPlatformId) {
          await updateDoc(doc(db, "externalPlatforms", state.editingExternalPlatformId), platformData);
          notify("تم تحديث المنصة.");
        } else {
          await addDoc(collection(db, "externalPlatforms"), {
            ...platformData,
            createdAt: serverTimestamp(),
          });
          notify("تمت إضافة المنصة بنجاح.");
        }
        state.modal = "";
        state.editingExternalPlatformId = null;
        break;
      }
      case "course": {
        const title = String(data.title || "").trim();
        const description = String(data.description || "").trim();
        if (!title) throw new Error("اكتب اسم المنصة.");
        const selectedGrades = normalizeCourseFilterValues(data.grade);
        const selectedTracks = normalizeCourseFilterValues(data.track);
        if (!selectedGrades.length || !selectedTracks.length) {
          throw new Error("اختر صفاً واحداً على الأقل ومساراً واحداً على الأقل.");
        }
        const gradeValue = selectedGrades.length > 1 ? selectedGrades : selectedGrades[0];
        const trackValue = selectedTracks.length > 1 ? selectedTracks : selectedTracks[0];
        const audienceKeys = courseAudienceKeys({ grade: gradeValue, track: trackValue });
        let notice;
        if (state.editingCourseId) {
          const existingCourse = state.courses.find((item) => item.id === state.editingCourseId);
          if (!existingCourse) throw new Error("تعذر العثور على المنصة المطلوب تعديلها.");
          const courseData = {
            title,
            description,
            grade: gradeValue,
            track: trackValue,
            audienceKeys,
            translationEnabled: data.translationEnabled === "on",
          };
          await saveCourseAudienceCopies(existingCourse, courseData);
          if (state.selectedCourse?.id === state.editingCourseId) {
            state.selectedCourse = {
              ...state.selectedCourse,
              ...courseData,
            };
          }
          notice = "تم تحديث المنصة.";
        } else {
          await saveCourseAudienceCopies(null, {
            title,
            description,
            grade: gradeValue,
            track: trackValue,
            audienceKeys,
            translationEnabled: data.translationEnabled === "on",
            createdAt: serverTimestamp(),
          });
          notice = "تمت إضافة المنصة بنجاح.";
        }
        state.modal = "";
        state.editingCourseId = null;
        notify(notice);
        break;
      }
      case "chapter": {
        const number = Number(data.number);
        const title = String(data.title || "").trim();
        const type = String(data.type || "");
        if (!Number.isInteger(number) || number < 1 || number > 999) {
          throw new Error("أدخل ترتيباً صحيحاً للفصل.");
        }
        if (!title || title.length > 100) throw new Error("اكتب اسماً صحيحاً للفصل.");
        if (!["chapter", "exam"].includes(type)) throw new Error("اختر نوع الفصل.");
        const duplicate = state.chapters.some((chapter) =>
          chapter.id !== state.editingChapterId
          && Number(chapter.number) === number
          && chapter.type === type);
        if (duplicate) throw new Error("يوجد فصل بهذا الترتيب والنوع بالفعل.");
        const existingChapter = state.chapters.find((item) => item.id === state.editingChapterId);
        const chapterData = {
          ...(existingChapter || {}),
          number,
          title,
          type,
          courseId: state.selectedCourse.id,
          grade: state.selectedCourse.grade,
          track: state.selectedCourse.track,
          audienceKeys: state.selectedCourse.audienceKeys || courseAudienceKeys(state.selectedCourse),
        };
        delete chapterData.id;
        if (state.editingChapterId) {
          if (!existingChapter) throw new Error("تعذر العثور على الفصل المطلوب تعديله.");
          if (Number(existingChapter.number) !== number) chapterData.sortOrder = number;
          await saveEducationRecord("chapters", existingChapter, chapterData);
          state.notice = "تم تحديث الفصل.";
        } else {
          await saveEducationRecord("chapters", null, {
            number,
            title,
            type,
            sortOrder: number,
            courseId: state.selectedCourse.id,
            grade: state.selectedCourse.grade,
            track: state.selectedCourse.track,
            audienceKeys: state.selectedCourse.audienceKeys || courseAudienceKeys(state.selectedCourse),
            createdAt: serverTimestamp(),
          });
          state.notice = "تمت إضافة الفصل. يمكنك الآن إضافة الدروس والامتحانات بداخله.";
        }
        state.error = "";
        state.editingChapterId = null;
        state.modal = "";
        render();
        break;
      }
      case "lesson": {
        const title = String(data.title || "").trim();
        if (!title) throw new Error("اكتب اسم الدرس أو الامتحان.");
        const type = String(data.type || "");
        if (!["lesson", "exam"].includes(type)) throw new Error("اختر نوع محتوى صحيحاً.");
        const chapter = state.chapters.find((item) => item.id === data.chapterId);
        if (!chapter) throw new Error("اختر فصلاً صحيحاً.");
        const existingLesson = state.lessons.find((item) => item.id === state.editingLessonId);
        const exam = type === "exam" ? examQuestionsFromForm(data) : null;
        const entries = type === "lesson" ? lessonEntriesFromForm(data) : [];
        if (type === "lesson" && !entries.length) throw new Error("أضف سؤالاً وإجابة واحدة على الأقل.");
        const payload = {
          courseId: state.selectedCourse.id,
          chapterId: chapter.id,
          grade: state.selectedCourse.grade,
          track: state.selectedCourse.track,
          audienceKeys: state.selectedCourse.audienceKeys || courseAudienceKeys(state.selectedCourse),
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          title,
          type,
          entries,
          questions: exam?.questions || [],
          examVersion: exam ? 1 : null,
          attemptLimit: exam?.attemptLimit || null,
          timeLimitMinutes: exam?.timeLimitMinutes || 0,
          translationEnabled: data.translationEnabled === "on",
          sortOrder: existingLesson
            ? Number(existingLesson.sortOrder ?? Date.now())
            : Date.now(),
        };
        if (state.editingLessonId) {
          if (!existingLesson) throw new Error("تعذر العثور على المحتوى المطلوب تعديله.");
          await saveEducationRecord("lessons", existingLesson, payload, exam?.answerKeys || null);
          notify("تم تحديث المحتوى بنجاح.");
        } else {
          await saveEducationRecord("lessons", null, {
            ...payload,
            createdAt: serverTimestamp(),
          }, exam?.answerKeys || null);
          notify("تمت إضافة المحتوى بنجاح.");
        }
        state.editingLessonId = null;
        state.editingExamKey = null;
        state.modal = "";
        break;
      }
      case "school-info": {
        if (!grades.includes(String(data.grade)) || !tracks.includes(String(data.track))) {
          throw new Error("اختر الصف والمسار الدراسيين.");
        }
        const trackChanged = state.profile.track !== data.track;
        await updateDoc(doc(db, "profiles", state.user.uid), {
          grade: data.grade,
          track: data.track,
        });
        state.profile = { ...state.profile, grade: data.grade, track: data.track };
        if (trackChanged && state.selectedLesson) {
          await loadLessonTranslation(state.selectedLesson);
        }
        state.modal = "";
        notify("تم تحديث الصف والمسار الدراسي.");
        break;
      }
      case "announcement": {
        const title = String(data.title || "").trim();
        const body = String(data.body || "").trim();
        if (!title || title.length > 120 || !body || body.length > 3000) {
          throw new Error("أكمل عنوان الإعلان ومحتواه.");
        }
        await addDoc(collection(db, "announcements"), {
          title,
          body,
          createdAt: serverTimestamp(),
          createdBy: state.user.uid,
          hidden: false,
        });
        notify("تم إرسال الإعلان للطلاب. سيظل ظاهراً حتى يخفيه المشرف.");
        break;
      }
      default:
        break;
    }
  } catch (error) {
    console.error(`AL BAYAN form submission failed (${form.dataset.form}).`, error);
    state.error = form.dataset.form === "code-login"
      && ["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password", "auth/invalid-email", "functions/unauthenticated"].includes(error?.code)
      ? "كود الدخول غير صحيح أو لم يتم تفعيله لهذا الحساب."
      : form.dataset.form === "parent-code-login"
        && ["functions/unauthenticated", "functions/invalid-argument"].includes(error?.code)
        ? "كود الطالب غير صحيح أو الحساب غير متاح."
      : form.dataset.form === "register" && error?.code === "permission-denied"
      ? "الرقم مستخدم بالفعل، استخدم رقمًا آخر. إذا كان الرقم جديدًا، تأكد من نشر قواعد Firestore المحدّثة."
      : form.dataset.form === "whatsapp-share" && error?.code === "permission-denied"
        ? "تعذر إضافة الرقم. تأكد من نشر قواعد Firestore الخاصة بالمشاركة."
      : form.dataset.form === "chat" && state.nav === "chat" && !state.admin
        && (["permission-denied", "firestore/permission-denied"].includes(error?.code)
          || /missing or insufficient permissions/i.test(error?.message || ""))
        ? "الكتابة في الشات العام متاحة للمشرف فقط."
      : messageFromError(error);
  } finally {
    state.busy = false;
    if (form.dataset.form === "exam-attempt") {
      const lesson = state.selectedLesson;
      const deadline = state.examStartedAt + examDurationMinutes(lesson) * 60_000;
      if (state.examStartedAt && state.examStartedLessonId === form.dataset.lesson
        && examDurationMinutes(lesson) > 0 && Date.now() >= deadline) {
        state.examTimedOut = true;
        saveExamSession();
      }
      state.examSubmissionStartedAt = 0;
    }
    render();
  }
}

async function logout() {
  try {
    await signOut(auth);
  } catch (error) {
    fail(error);
    return;
  }
  state.device = null;
  state.deviceError = "";
  state.modal = "";
  state.logoutReturnModal = "";
  state.nav = "home";
  state.navHistory = [];
}

async function loginWithGoogle() {
  state.busy = true;
  state.error = "";
  render();
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (state.emailLinkCredential) {
      if (result.user.email?.toLowerCase() !== state.emailLinkEmail.toLowerCase()) {
        await signOut(auth);
        throw new Error("اختر حساب Google المرتبط بنفس البريد الإلكتروني لإكمال الربط.");
      }
      await linkWithCredential(result.user, state.emailLinkCredential);
      state.emailLinkCredential = null;
      state.emailLinkConflict = false;
      clearEmailLinkUrl();
      notify("تم ربط البريد بحسابك بنجاح. يمكنك استخدام رابط البريد للدخول لاحقاً.");
    }
  } catch (error) {
    fail(error);
  } finally {
    state.busy = false;
    render();
  }
}

function clearEmailLinkUrl() {
  const url = new URL(location.href);
  for (const key of ["apiKey", "mode", "oobCode", "continueUrl", "lang", "tenantId"]) {
    url.searchParams.delete(key);
  }
  history.replaceState(null, document.title, `${url.pathname}${url.search}${url.hash}`);
}

async function enableStudentCodeLogin() {
  if (!state.user || !state.profile || state.admin) {
    throw new Error("سجّل الدخول إلى حساب الطالب أولاً.");
  }
  state.busy = true;
  state.error = "";
  render();
  let code = null;
  try {
    const currentCode = linkedLoginCode(state.user);
    code = currentCode && /^\d{8}$/.test(currentCode)
      ? currentCode
      : createNumericLoginCode();
    state.studentLoginCode = code;
    await saveNumericLoginCode(state.user.uid, code);
    notify("تم تفعيل الدخول بالكود الرقمي. احتفظ به بسرية.");
  } catch (error) {
    console.error("Student code-login setup failed.", error);
    state.error = loginCodeSetupError(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function deleteCourseAndContent(course) {
  const courseId = course.id;
  const audienceKeys = allAudienceKeys();
  const [chapterSnapshot, lessonSnapshot, audienceSnapshots] = await Promise.all([
    getDocs(query(collection(db, "chapters"), where("courseId", "==", courseId))),
    getDocs(query(collection(db, "lessons"), where("courseId", "==", courseId))),
    Promise.all(audienceKeys.map(async (audienceKey) => {
      const courseRef = audienceCourseRef(audienceKey, courseId);
      const [chapters, lessons] = await Promise.all([
        getDocs(collection(courseRef, "chapters")),
        getDocs(collection(courseRef, "lessons")),
      ]);
      return { courseRef, chapters, lessons };
    })),
  ]);
  const contentRefs = [
    ...chapterSnapshot.docs.map((item) => item.ref),
    ...lessonSnapshot.docs.map((item) => item.ref),
    ...audienceSnapshots.flatMap(({ chapters, lessons }) => [
      ...chapters.docs.map((item) => item.ref),
      ...lessons.docs.map((item) => item.ref),
    ]),
  ];
  for (let offset = 0; offset < contentRefs.length; offset += 450) {
    const batch = writeBatch(db);
    for (const contentRef of contentRefs.slice(offset, offset + 450)) {
      batch.delete(contentRef);
    }
    await batch.commit();
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, "courses", courseId));
  for (const { courseRef } of audienceSnapshots) batch.delete(courseRef);
  await batch.commit();
}

function lessonBelongsToChapter(lesson, chapter) {
  if (lesson.chapterId) return lesson.chapterId === chapter.id;
  const chapterType = chapter.type || "chapter";
  const lessonChapterType = lesson.type === "exam" ? "exam" : "chapter";
  return Number(lesson.chapterNumber) === Number(chapter.number)
    && lessonChapterType === chapterType;
}

async function deleteChapterAndLessons(chapter) {
  const courseId = state.selectedCourse?.id;
  if (!courseId) throw new Error("تعذر العثور على المنصة المرتبطة بهذا الفصل.");
  const audienceKeys = allAudienceKeys();
  const [lessonSnapshot, audienceSnapshots] = await Promise.all([
    getDocs(query(collection(db, "lessons"), where("courseId", "==", courseId))),
    Promise.all(audienceKeys.map(async (audienceKey) => {
      const courseRef = audienceCourseRef(audienceKey, courseId);
      const [chapters, lessons] = await Promise.all([
        getDocs(collection(courseRef, "chapters")),
        getDocs(collection(courseRef, "lessons")),
      ]);
      return { chapters, lessons };
    })),
  ]);
  const lessonDocs = lessonSnapshot.docs.filter((item) => lessonBelongsToChapter(item.data(), chapter));
  const copiedLessonRefs = audienceSnapshots.flatMap(({ lessons }) =>
    lessons.docs
      .filter((item) => lessonBelongsToChapter(item.data(), chapter))
      .map((item) => item.ref));
  const contentRefs = [
    ...lessonDocs.map((item) => item.ref),
    ...copiedLessonRefs,
    ...audienceKeys.map((audienceKey) =>
      audienceContentRef(audienceKey, courseId, "chapters", chapter.id)),
    doc(db, "chapters", chapter.id),
  ];
  for (let offset = 0; offset < contentRefs.length; offset += 450) {
    const batch = writeBatch(db);
    for (const contentRef of contentRefs.slice(offset, offset + 450)) {
      batch.delete(contentRef);
    }
    await batch.commit();
  }
}

async function deleteLessonAndAudienceCopies(lessonId) {
  const lesson = state.lessons.find((item) => item.id === lessonId);
  if (!lesson) throw new Error("تعذر العثور على الدرس المطلوب حذفه.");
  const audienceKeys = allAudienceKeys();
  const batch = writeBatch(db);
  batch.delete(doc(db, "lessons", lessonId));
  for (const audienceKey of audienceKeys) {
    batch.delete(audienceContentRef(audienceKey, lesson.courseId, "lessons", lessonId));
  }
  await batch.commit();
}

function lessonChapterKey(lesson) {
  const number = Number(lesson.chapterNumber || 0);
  const type = lesson.type === "exam" ? "exam" : "chapter";
  const chapter = state.chapters.find((item) => item.id === lesson.chapterId)
    || state.chapters.find((item) => Number(item.number) === number && item.type === type)
    || state.chapters.find((item) => Number(item.number) === number && item.type === "chapter");
  return chapter ? chapter.id : `legacy:${number}`;
}

async function moveEducationItem(action, itemId) {
  if (!state.admin || state.busy) return;
  const movingUp = action.endsWith("-up");
  const isChapter = action.startsWith("move-chapter-");
  const selectedLesson = isChapter ? null : state.lessons.find((item) => item.id === itemId);
  if (!isChapter && !selectedLesson) return;
  const items = isChapter
    ? state.chapters.slice().sort((a, b) =>
      Number(a.sortOrder ?? a.number) - Number(b.sortOrder ?? b.number)
      || Number(a.number) - Number(b.number)
      || String(a.title).localeCompare(String(b.title)))
    : state.lessons.filter((lesson) => lessonChapterKey(lesson) === lessonChapterKey(selectedLesson));
  const index = items.findIndex((item) => item.id === itemId);
  const targetIndex = index + (movingUp ? -1 : 1);
  if (index < 0 || targetIndex < 0 || targetIndex >= items.length) return;
  [items[index], items[targetIndex]] = [items[targetIndex], items[index]];

  state.busy = true;
  state.error = "";
  render();
  try {
    await saveEducationOrder(isChapter ? "chapters" : "lessons", items);
    notify(isChapter ? "تم تحديث ترتيب الفصول." : "تم تحديث ترتيب الدروس.");
  } catch (error) {
    console.error(`Could not reorder education ${isChapter ? "chapter" : "lesson"} ${itemId}.`, error);
    fail(error);
  } finally {
    state.busy = false;
    render();
  }
}

async function clickAction(action, target, originalTarget) {
  switch (action) {
    case "parent-code-login":
      state.modal = "parent-code-login";
      state.error = "";
      render();
      break;
    case "parent-dashboard-logout":
      state.parentDashboard = null;
      state.error = "";
      render();
      break;
    case "toggle-login-faq":
      state.loginFaqOpen = !state.loginFaqOpen;
      render();
      if (state.loginFaqOpen) {
        requestAnimationFrame(() => {
          document.querySelector(".login-faq")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      break;
    case "google-login":
      await loginWithGoogle();
      break;
    case "code-login":
      state.modal = "code-login";
      state.error = "";
      render();
      break;
    case "enable-code-login":
      await enableStudentCodeLogin();
      break;
    case "toggle-announcement": {
      if (!state.admin || !target.dataset.announcement) break;
      const announcement = state.announcements.find((item) => item.id === target.dataset.announcement);
      if (!announcement) break;
      try {
        await updateDoc(doc(db, "announcements", announcement.id), { hidden: !announcement.hidden });
        notify(announcement.hidden ? "تم إظهار الإعلان للطلاب." : "تم إخفاء الإعلان عن الطلاب.");
      } catch (error) { fail(error); }
      break;
    }
    case "toggle-group-chat": {
      if (!state.admin || state.busy) break;
      const locked = !state.groupChatLocked;
      state.busy = true;
      render();
      try {
        await setDoc(doc(db, "chatSettings", "group"), {
          locked,
          updatedAt: serverTimestamp(),
          updatedBy: state.user.uid,
        }, { merge: true });
        state.groupChatLocked = locked;
        notify(locked ? "تم إغلاق الشات للطلاب. يمكنك وحدك الكتابة." : "تم فتح الشات للطلاب.");
      } catch (error) {
        fail(error);
      } finally {
        state.busy = false;
        render();
      }
      break;
    }
    case "start-support-chat":
      if (state.admin || state.nav !== "support" || !state.profile?.isActive) break;
      state.supportDraftOpen = true;
      render();
      root.querySelector('.chat-composer input[name="text"]')?.focus();
      break;
    case "back-support-inbox":
      if (!state.admin) break;
      state.supportTarget = "";
      state.chatText = "";
      state.chatMessages = [];
      listenChat();
      render();
      break;
    case "logout":
      if (state.busy) break;
      state.logoutReturnModal = state.modal;
      state.modal = "logout-confirmation";
      state.error = "";
      render();
      break;
    case "confirm-logout":
      if (state.modal !== "logout-confirmation" || state.busy) break;
      state.busy = true;
      state.error = "";
      render();
      await logout();
      state.busy = false;
      render();
      break;
    case "back-page": goBack(); break;
    case "dismiss": state.error = ""; state.notice = ""; render(); break;
    case "profile": state.modal = "profile"; render(); break;
    case "edit-course":
      if (!state.admin || !state.selectedCourse) break;
      state.editingCourseId = state.selectedCourse.id;
      state.modal = "course";
      render();
      break;
    case "edit-external-platform":
      if (!state.admin || !state.platforms.some((item) => item.id === target.dataset.platform)) break;
      state.editingExternalPlatformId = target.dataset.platform;
      state.modal = "external-platform";
      render();
      break;
    case "delete-external-platform": {
      if (!state.admin || state.busy) break;
      const platform = state.platforms.find((item) => item.id === target.dataset.platform);
      if (!platform || !window.confirm(`هل تريد حذف منصة "${platform.title}"؟`)) break;
      state.busy = true;
      state.error = "";
      render();
      try {
        await deleteDoc(doc(db, "externalPlatforms", platform.id));
        notify("تم حذف المنصة.");
      } catch (error) {
        fail(error);
      } finally {
        state.busy = false;
        render();
      }
      break;
    }
    case "delete-course": {
      if (!state.admin || !state.selectedCourse || state.busy) break;
      const course = state.selectedCourse;
      if (!window.confirm(`سيتم حذف المنصة "${course.title}" وجميع فصولها ودروسها. هل تريد المتابعة؟`)) break;
      state.busy = true;
      state.error = "";
      render();
      try {
        await deleteCourseAndContent(course);
        state.selectedCourse = null;
        state.selectedChapterId = "";
        state.selectedLesson = null;
        listenLessons(null);
        notify("تم حذف المنصة وفصولها ودروسها.");
      } catch (error) {
        console.error(`Could not delete course ${course.id}.`, error);
        fail(error);
      } finally {
        state.busy = false;
        render();
      }
      break;
    }
    case "edit-chapter":
      if (!state.admin || !state.chapters.some((chapter) => chapter.id === target.dataset.chapter)) break;
      state.editingChapterId = target.dataset.chapter;
      state.modal = "chapter";
      render();
      break;
    case "delete-chapter": {
      if (!state.admin || !state.selectedCourse) break;
      const chapter = state.chapters.find((item) => item.id === target.dataset.chapter);
      if (!chapter) break;
      if (!window.confirm(`سيتم حذف الفصل "${chapter.title}" وجميع محتوياته. هل تريد المتابعة؟`)) break;
      try {
        await deleteChapterAndLessons(chapter);
        state.selectedChapterId = "";
        if (state.selectedLesson && lessonBelongsToChapter(state.selectedLesson, chapter)) {
          state.selectedLesson = null;
        }
        notify("تم حذف الفصل ومحتوياته.");
      } catch (error) {
        console.error(`Could not delete chapter ${chapter.id}.`, error);
        fail(error);
      }
      break;
    }
    case "edit-lesson": {
      if (!state.admin || !target.dataset.lesson) break;
      state.editingLessonId = target.dataset.lesson;
      const lessonToEdit = state.lessons.find((lesson) => lesson.id === target.dataset.lesson);
      if (!lessonToEdit) break;
      state.editingExamKey = null;
      if (lessonToEdit.type === "exam") {
        try {
          const keySnapshot = await getDoc(doc(db, "examAnswerKeys", lessonToEdit.id));
          state.editingExamKey = keySnapshot.exists() ? keySnapshot.data() : null;
        } catch (error) {
          fail(error);
          break;
        }
      }
      state.selectedChapterId = lessonToEdit.chapterId || state.selectedChapterId;
      state.modal = "lesson";
      render();
      break;
    }
    case "delete-lesson":
      if (!state.admin || !target.dataset.lesson) break;
      if (!window.confirm("هل تريد حذف هذا الدرس؟")) break;
      try {
        await deleteLessonAndAudienceCopies(target.dataset.lesson);
        notify("تم حذف الدرس.");
      } catch (error) { fail(error); }
      break;
    case "move-chapter-up":
    case "move-chapter-down":
    case "move-lesson-up":
    case "move-lesson-down": {
      const itemId = target.dataset.chapter || target.dataset.lesson;
      if (itemId) await moveEducationItem(action, itemId);
      break;
    }
    case "close-modal":
      if (state.modal === "logout-confirmation") {
        state.modal = state.logoutReturnModal;
        state.logoutReturnModal = "";
        state.error = "";
        render();
        break;
      }
      state.modal = "";
      state.examSubmitConfirmed = false;
      state.whatsappShareDraft = null;
      state.editingCourseId = null;
      state.editingExternalPlatformId = null;
      state.editingChapterId = null;
      state.editingLessonId = null;
      state.editingExamKey = null;
      state.error = "";
      render();
      break;
    case "close-email-link-modal":
      if (state.modal !== "email-link-complete") break;
      state.modal = "";
      state.error = "";
      clearEmailLinkUrl();
      render();
      break;
    case "backdrop":
      if (originalTarget === target) {
        state.modal = state.modal === "logout-confirmation" ? state.logoutReturnModal : "";
        state.logoutReturnModal = "";
        state.whatsappShareDraft = null;
        state.editingCourseId = null;
        state.editingExternalPlatformId = null;
        state.editingChapterId = null;
        state.editingLessonId = null;
        state.editingExamKey = null;
        state.error = "";
        render();
      }
      break;
    case "share":
      if (remainingReferrals() === 0) return;
      state.modal = "whatsapp-share";
      state.error = "";
      render();
      break;
    case "change-whatsapp-number":
      state.modal = "whatsapp-share";
      state.whatsappShareDraft = null;
      state.error = "";
      render();
      break;
    case "install":
      if (state.installPrompt) {
        await state.installPrompt.prompt();
        await state.installPrompt.userChoice;
        state.installPrompt = null;
        render();
      }
      break;
    case "add-course":
      state.editingCourseId = null;
      state.modal = "course";
      render();
      break;
    case "add-external-platform":
      if (!state.admin) break;
      state.editingExternalPlatformId = null;
      state.modal = "external-platform";
      state.error = "";
      render();
      break;
    case "add-chapter":
      if (!state.admin || !state.selectedCourse) break;
      state.editingChapterId = null;
      state.modal = "chapter";
      render();
      break;
    case "add-lesson":
      if (!state.admin || !state.selectedCourse) break;
      state.selectedChapterId = target.dataset.chapter || "";
      state.editingLessonId = null;
      state.editingExamKey = null;
      state.modal = "lesson";
      render();
      break;
    case "add-question": {
      const form = target.closest("form");
      const fields = form.querySelector(".question-fields");
      const count = fields.querySelectorAll(".question-entry").length;
      if (count < MAX_LESSON_QUESTIONS) {
        fields.insertAdjacentHTML("beforeend", questionFields(count));
        if (count + 1 === MAX_LESSON_QUESTIONS) target.disabled = true;
      }
      break;
    }
    case "add-exam-question": {
      const form = target.closest("form");
      const list = form?.querySelector("[data-exam-question-list]");
      const cards = [...(list?.querySelectorAll("[data-exam-question]") || [])];
      if (!list || cards.length >= MAX_LESSON_QUESTIONS) break;
      const previous = cards[cards.length - 1];
      const previousTotal = previous
        ? Number(previous.querySelector('[data-exam-field="choice-points"]').value || 0)
          + Number(previous.querySelector('[data-exam-field="essay-points"]').value || 0)
        : 1;
      list.insertAdjacentHTML("beforeend", examQuestionFields(cards.length, {
        id: newExamQuestionId(),
        type: "choice",
        options: ["", ""],
        choicePoints: previousTotal || 1,
        essayPoints: 0,
      }));
      reindexExamBuilder(form);
      updateExamQuestionFields(list.lastElementChild);
      break;
    }
    case "remove-exam-question": {
      const form = target.closest("form");
      const list = form?.querySelector("[data-exam-question-list]");
      const card = target.closest("[data-exam-question]");
      if (list?.querySelectorAll("[data-exam-question]").length > 1) {
        card.remove();
        reindexExamBuilder(form);
      }
      break;
    }
    case "move-exam-question-up":
    case "move-exam-question-down": {
      const form = target.closest("form");
      const card = target.closest("[data-exam-question]");
      const sibling = action === "move-exam-question-up"
        ? card.previousElementSibling
        : card.nextElementSibling;
      if (sibling) {
        if (action === "move-exam-question-up") card.parentNode.insertBefore(card, sibling);
        else card.parentNode.insertBefore(sibling, card);
        reindexExamBuilder(form);
      }
      break;
    }
    case "add-exam-option": {
      const card = target.closest("[data-exam-question]");
      const form = target.closest("form");
      const options = card?.querySelector("[data-exam-options]");
      const optionCount = options?.querySelectorAll(".exam-option-row").length || 0;
      if (!options || optionCount >= 8) break;
      const questionIndex = Number(card.dataset.questionIndex || 0);
      options.insertAdjacentHTML("beforeend", `<div class="exam-option-row"><label class="exam-correct-option"><input type="radio" data-exam-field="correct" name="exam-correct-${questionIndex}" value="${optionCount}"><span>${optionCount + 1}</span></label><input type="text" data-exam-field="option" name="exam-option-${questionIndex}-${optionCount}" maxlength="250" required placeholder="اكتب الاختيار ${optionCount + 1}"><button type="button" class="icon-button" data-action="remove-exam-option" aria-label="حذف الاختيار">×</button></div>`);
      reindexExamBuilder(form);
      updateExamQuestionFields(card);
      break;
    }
    case "remove-exam-option": {
      const card = target.closest("[data-exam-question]");
      const form = target.closest("form");
      const row = target.closest(".exam-option-row");
      const options = card?.querySelector("[data-exam-options]");
      if (!options || options.querySelectorAll(".exam-option-row").length <= 2) break;
      const wasCorrect = row.querySelector('[data-exam-field="correct"]').checked;
      row.remove();
      if (wasCorrect) options.querySelector('[data-exam-field="correct"]').checked = true;
      reindexExamBuilder(form);
      updateExamQuestionFields(card);
      break;
    }
    case "start-exam": {
      const lesson = state.selectedLesson;
      if (!lesson || state.admin || lesson.examVersion !== 1) break;
      const used = Number(state.examProgress?.attemptsUsed || 0);
      if (used >= Number(lesson.attemptLimit || 1)) {
        fail(new Error("استنفدت عدد المحاولات المسموح بها."));
        break;
      }
      state.error = "";
      state.modal = "exam-start-confirmation";
      render();
      break;
    }
    case "confirm-submit-exam": {
      const lesson = state.selectedLesson;
      if (state.modal !== "exam-submit-confirmation" || !lesson || state.admin
        || lesson.id !== state.examStartedLessonId || state.busy) break;
      const form = root.querySelector(".exam-attempt-form");
      if (!form || form.dataset.lesson !== lesson.id) {
        state.modal = "";
        state.examSubmitConfirmed = false;
        fail(new Error("تعذر استعادة نموذج الامتحان لإرساله."));
        break;
      }
      state.modal = "";
      state.examSubmitConfirmed = true;
      render();
      const restoredForm = root.querySelector(".exam-attempt-form");
      if (!restoredForm || restoredForm.dataset.lesson !== lesson.id) {
        state.examSubmitConfirmed = false;
        fail(new Error("تعذر استعادة نموذج الامتحان لإرساله."));
        break;
      }
      restoredForm.requestSubmit();
      break;
    }
    case "confirm-start-exam": {
      const lesson = state.selectedLesson;
      if (state.modal !== "exam-start-confirmation" || !lesson || state.admin || lesson.examVersion !== 1) break;
      const used = Number(state.examProgress?.attemptsUsed || 0);
      if (used >= Number(lesson.attemptLimit || 1)) {
        state.modal = "";
        fail(new Error("استنفدت عدد المحاولات المسموح بها."));
        break;
      }
      state.modal = "";
      state.examStartedLessonId = lesson.id;
      state.examStartedAt = Date.now();
      state.examSubmissionStartedAt = 0;
      state.examTimedOut = false;
      state.examAttempt = null;
      state.examAnswerDraft = {};
      state.examSubmitConfirmed = false;
      clearExamSession(lesson.id);
      saveExamSession();
      render();
      startExamCountdown();
      break;
    }
    case "select-grading-exam":
      if (!state.admin) break;
      state.selectedGradingExamId = target.dataset.exam || "";
      state.selectedGradingAttemptId = "";
      render();
      break;
    case "select-grading-attempt":
      if (!state.admin) break;
      state.selectedGradingAttemptId = target.dataset.attempt || "";
      render();
      break;
    case "back-grading-exams":
      state.selectedGradingExamId = "";
      state.selectedGradingAttemptId = "";
      render();
      break;
    case "back-grading-attempts":
      state.selectedGradingAttemptId = "";
      render();
      break;
    case "back-courses":
      stopExamCountdown();
      state.selectedCourse = null; state.selectedChapterId = ""; state.selectedLesson = null; stopExamAttemptListener(); state.examProgress = null; state.examAttempt = null; state.examStartedLessonId = ""; state.examStartedAt = 0; state.examSubmissionStartedAt = 0; state.examTimedOut = false; state.examAnswerDraft = {}; state.examSubmitConfirmed = false; listenLessons(null); render(); break;
    case "back-lessons":
      stopExamCountdown();
      state.selectedLesson = null;
      stopExamAttemptListener();
      state.examProgress = null;
      state.examAttempt = null;
      state.examStartedLessonId = "";
      state.examStartedAt = 0;
      state.examSubmissionStartedAt = 0;
      state.examTimedOut = false;
      state.examAnswerDraft = {};
      state.examSubmitConfirmed = false;
      state.translationRequestVersion += 1;
      state.translatedLesson = null;
      render();
      break;
    case "next-lesson": {
      const index = state.lessons.findIndex((lesson) => lesson.id === state.selectedLesson?.id);
      state.selectedLesson = state.lessons[index + 1] || null;
      await loadLessonTranslation(state.selectedLesson);
      break;
    }
    default: break;
  }
}

async function moderateStudent(uid, ban) {
  const student = state.students.find((item) => item.id === uid);
  if (!student) return;
  if (ban) {
    if (!window.confirm(`هل تريد حظر ${student.fullName}؟`)) return;
    try {
      await updateDoc(doc(db, "profiles", uid), {
        isActive: false,
        statusUpdatedAt: serverTimestamp(),
      });
      notify("تم حظر الحساب.");
    } catch (error) { fail(error); }
  } else {
    const body = window.prompt(`اكتب سبب التحذير للطالب ${student.fullName}:`);
    if (!body) return;
    try {
      const cleanBody = body.trim();
      if (cleanBody.length < 4 || cleanBody.length > 500) {
        throw new Error("اكتب سبب التحذير بطول يتراوح بين 4 و500 حرف.");
      }
      await addDoc(collection(db, "profiles", uid, "warnings"), {
        body: cleanBody,
        createdAt: serverTimestamp(),
        createdBy: state.user.uid,
      });
      notify("تم إرسال التحذير للطالب.");
    } catch (error) { fail(error); }
  }
}

function navigateTo(nav, remember = true, clearSupportTarget = true) {
  stopExamCountdown();
  if (remember && state.nav !== nav) {
    state.navHistory.push(state.nav);
    if (state.navHistory.length > 20) state.navHistory.shift();
  }
  state.nav = nav;
  state.selectedLesson = null;
  stopExamAttemptListener();
  state.examProgress = null;
  state.examProgressLoading = false;
  state.examAttempt = null;
  state.examStartedLessonId = "";
  state.examStartedAt = 0;
  state.examSubmissionStartedAt = 0;
  state.examTimedOut = false;
  state.examAnswerDraft = {};
  state.examSubmitConfirmed = false;
  if (state.admin && state.nav === "support" && clearSupportTarget) {
    state.supportTarget = "";
    state.chatText = "";
  }
  if (state.nav === "learning") listenLessons(state.selectedCourse);
  if (state.nav === "chat" || state.nav === "support") listenChat();
  else {
    for (const key of ["chat0", "chat1", "support-room", "support-inbox", "group-chat-settings"]) {
      unsubscribers.get(key)?.();
      unsubscribers.delete(key);
    }
    window.clearTimeout(chatExpiryTimer);
    chatExpiryTimer = null;
    window.clearTimeout(supportReplyTimer);
    supportReplyTimer = null;
  }
  if (state.nav === "updates") markAnnouncementsSeen();
  if (state.nav === "grading" && state.admin) {
    listenGradingAttempts();
    if (!state.legacyExamsChecked) {
      state.legacyExamsChecked = true;
      migrateLegacyExamsCall().then(({ data }) => {
        if (Number(data?.migratedCount) > 0) {
          notify(`تم تجهيز ${data.migratedCount} امتحان قديم للاستخدام الآمن.`);
        }
      }).catch((error) => {
        state.legacyExamsChecked = false;
        fail(error);
      });
    }
  } else {
    unsubscribers.get("grading-attempts")?.();
    unsubscribers.delete("grading-attempts");
  }
  state.error = "";
  render();
}

function goBack() {
  if (state.nav === "learning" && state.selectedLesson) {
    stopExamCountdown();
    state.selectedLesson = null;
    stopExamAttemptListener();
    state.examProgress = null;
    state.examAttempt = null;
    state.examStartedLessonId = "";
    state.examStartedAt = 0;
    state.examSubmissionStartedAt = 0;
    state.examTimedOut = false;
    render();
    return;
  }
  if (state.nav === "learning" && state.selectedCourse) {
    stopExamCountdown();
    state.selectedCourse = null;
    state.selectedChapterId = "";
    state.selectedLesson = null;
    stopExamAttemptListener();
    state.examProgress = null;
    state.examAttempt = null;
    state.examStartedLessonId = "";
    state.examStartedAt = 0;
    state.examSubmissionStartedAt = 0;
    state.examTimedOut = false;
    listenLessons(null);
    render();
    return;
  }
  if (state.admin && state.nav === "support" && state.supportTarget) {
    state.supportTarget = "";
    state.chatText = "";
    state.chatMessages = [];
    listenChat();
    render();
    return;
  }
  navigateTo(state.navHistory.pop() || "home", false);
}

async function handleClick(event) {
  const navButton = event.target.closest("[data-nav]");
  if (navButton) {
    const navigate = () => navigateTo(navButton.dataset.nav);
    if (navButton.classList.contains("nav-item")
      && navButton.dataset.nav !== state.nav
      && window.matchMedia("(max-width: 760px)").matches
      && typeof document.startViewTransition === "function") {
      document.startViewTransition(navigate);
    } else {
      navigate();
    }
    return;
  }
  const externalPlatformButton = event.target.closest("[data-platform-open]");
  if (externalPlatformButton) {
    if (!state.admin && !state.profile?.isActive) return;
    const platform = state.platforms.find((item) => item.id === externalPlatformButton.dataset.platformOpen);
    if (!platform) {
      fail(new Error("تعذر العثور على المنصة المطلوبة."));
      return;
    }
    try {
      window.location.assign(validExternalPlatformUrl(platform.url));
    } catch (error) {
      fail(error);
    }
    return;
  }
  const supportRoomButton = event.target.closest("[data-support-target]");
  if (supportRoomButton && state.admin) {
    state.supportTarget = supportRoomButton.dataset.supportTarget;
    state.chatText = "";
    navigateTo("support", true, false);
    return;
  }
  const courseButton = event.target.closest("[data-course]");
  if (courseButton) {
    state.selectedCourse = state.courses.find((course) => course.id === courseButton.dataset.course) || null;
    state.selectedChapterId = "";
    navigateTo("learning");
    return;
  }
  const lessonButton = event.target.closest(".lesson-row[data-lesson]");
  if (lessonButton) {
    stopExamCountdown();
    state.selectedLesson = state.lessons.find((lesson) => lesson.id === lessonButton.dataset.lesson) || null;
    stopExamAttemptListener();
    state.examProgress = null;
    state.examAttempt = null;
    state.examStartedLessonId = "";
    state.examStartedAt = 0;
    state.examSubmissionStartedAt = 0;
    state.examTimedOut = false;
    state.examAnswerDraft = {};
    if (state.selectedLesson?.type === "exam") {
      state.translatedLesson = null;
      state.translationRequestVersion += 1;
      if (!state.admin && state.selectedLesson.examVersion === 1) {
        await loadStudentExamProgress(state.selectedLesson);
      } else render();
    } else await loadLessonTranslation(state.selectedLesson);
    return;
  }
  const copyButton = event.target.closest("[data-copy]");
  if (copyButton) {
    try {
      await navigator.clipboard.writeText(copyButton.dataset.copy);
      notify("تم النسخ إلى الحافظة.");
    } catch (error) { fail(error); }
    return;
  }
  const deleteButton = event.target.closest("[data-delete-message]");
  if (deleteButton) {
    try {
      const roomId = state.nav === "chat" ? "students" : `support_${state.supportTarget}`;
      await deleteDoc(doc(db, "chatRooms", roomId, "messages", deleteButton.dataset.deleteMessage));
      notify("تم حذف الرسالة.");
    } catch (error) { fail(error); }
    return;
  }
  const banButton = event.target.closest("[data-ban]");
  if (banButton) { await moderateStudent(banButton.dataset.ban, true); return; }
  const warningButton = event.target.closest("[data-warning]");
  if (warningButton) { await moderateStudent(warningButton.dataset.warning, false); return; }
  const action = event.target.closest("[data-action]");
  if (action) await clickAction(action.dataset.action, action, event.target);
}

root.addEventListener("click", handleClick);
root.addEventListener("submit", handleSubmit);
root.addEventListener("change", (event) => {
  const target = event.target;
  const examForm = target.closest("form[data-form='exam-attempt']");
  if (examForm) {
    state.examAnswerDraft = currentFormData(examForm);
    saveExamSession();
  }
  if (target.matches("[data-lesson-type]")) {
    updateLessonTypeFields(target.closest("form"));
  } else if (target.matches("[data-exam-type]")) {
    updateExamQuestionFields(target.closest("[data-exam-question]"));
  }
  if (target.dataset.change === "support-target") {
    state.supportTarget = target.value;
    listenChat();
  }
});
root.addEventListener("input", (event) => {
  const examForm = event.target.closest("form[data-form='exam-attempt']");
  if (examForm) {
    state.examAnswerDraft = currentFormData(examForm);
    saveExamSession();
  }
  if (event.target.dataset.change === "search") {
    const selection = event.target.selectionStart;
    state.search = event.target.value;
    const position = selection;
    render();
    const search = root.querySelector('[data-change="search"]');
    search?.focus();
    search?.setSelectionRange(position, position);
  }
  if (event.target.name === "text") state.chatText = event.target.value;
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installPrompt = event;
  render();
});
window.addEventListener("appinstalled", () => {
  state.installed = true;
  state.installPrompt = null;
  render();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed.", error));
  });
}

render();
