// Client dashboard (route: /dashboard/*).

import { useEffect, useState } from 'react';
import { Activity, Apple, ArrowLeft, BarChart3, Bot, Calendar, Coffee, Dumbbell, FileText, Fish, Flame, ImageIcon, Info, LayoutDashboard, Lock, Plus, RotateCcw, Salad, Send, Shield, Sparkles, Target, UserRound, Utensils, Video } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider.jsx';
import { basisWeight, calcTargets, targetsMoved } from '../utils/nutritionEngine.js';
import { addDoc, askAiCoach, collection, db, documentId, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from '../firebase';
import { fallbackVideos } from '../data/content.js';
import { useFirestoreCollection } from '../hooks/useFirestoreCollection.js';
import { createNotification } from '../hooks/useNotifications.js';
import { DailyTrackerComponent } from '../components/DailyTrackerComponent.jsx';
import { addLocalDays, formatLocalDate, recentLocalDateRange } from '../utils/dateUtils.js';
import { getPackageText, isSubscriptionExpired, normalizePlanMeals, DAILY_ANALYTICS_WINDOW_DAYS, chunkArray, buildDailyLogIds, getDailyLogMetricValue, createDailyAnalyticsChart, getCoachAuthoredChart, createProgressSummary } from '../lib/appHelpers.jsx';
import { canUseFeature, getAccessState, getFreeDaysLeft, hasCompletedProfileAssessment, hasContactPhone, resolveAiDailyLimit } from '../lib/access.js';
import { TransformationCard } from '../components/shared.jsx';
import { Plot, Settle } from '@lucasmarkes/hairline/react';
import { buildAiWelcomeMessage, AssignedPlanMeals, ClientFilesSection, VideoRow, ProgressChart, ProgressSummaryCards, OnboardingWizard } from '../components/sharedClient.jsx';

const EMPTY_VIDEOS = Object.freeze([]);

function FreeWeekLockedPanel({ title, note, teaser, onSubscribe, t }) {
  return (
    <section className="tool-panel wide free-locked-panel">
      <div className="free-locked-icon"><Lock size={24} /></div>
      <h3>{title}</h3>
      <p>{note}</p>
      <p>{teaser}</p>
      <button className="primary-action compact" type="button" onClick={onSubscribe}>
        <Sparkles size={16} />
        {t('dashboard.free.subscribeCta', 'Subscribe to continue')}
      </button>
    </section>
  );
}

export function Dashboard({ activeTab: propActiveTab, forceAssessment = false, language, onAssessmentComplete, onGo, onRenew, setActiveTab: propSetActiveTab, t }) {
  const { user, profile, hasActiveSubscription, isAdmin, resendVerification, refreshProfile } = useAuth();
  const [nowMs, setNowMs] = useState(() => Date.now());

  // A short client tick keeps the countdown and the expired screen in step with
  // freeEndsAt. Expiry itself is enforced by request.time in rules and by
  // server time in askAiCoach, not by this timer.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const accessState = getAccessState(profile, nowMs);
  const isFreeActive = accessState === 'free_active';
  const isFreeExpired = accessState === 'free_expired';
  const freeDaysLeft = isFreeActive ? getFreeDaysLeft(profile, nowMs) : 0;
  const canReadCoachPlan = canUseFeature(profile, 'nutrition_plan', nowMs).ok;
  const canReadCoachFiles = canUseFeature(profile, 'coach_files', nowMs).ok;
  const canReadDeepProgress = canUseFeature(profile, 'progress_deep', nowMs).ok;
  const canReadTransformations = canUseFeature(profile, 'transformations', nowMs).ok;
  const freeTeaser = t(
    'dashboard.free.teaser',
    'Coach Malek builds your plan around your real day: your busy times, when you can train, and the food you actually have.'
  );
  const goToPackages = () => {
    onGo('home');
    window.setTimeout(() => document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' }), 20);
  };

  const subscriptionExpired = !isAdmin && isSubscriptionExpired(profile);
  const hadPriorSubscription = Boolean(profile?.purchasedPackageId || profile?.purchaseSnapshot);
  const canReadVideos = canUseFeature(profile, 'videos_preview', nowMs).ok;
  const { items: allVideos } = useFirestoreCollection(
    'videos',
    canReadVideos ? fallbackVideos : EMPTY_VIDEOS,
    24,
    { freePreviewOnly: isFreeActive, enabled: canReadVideos }
  );
  // Video visibility:
  //  - assignToAll: true  -> every client
  //  - assignedClientIds  -> only the listed clients
  //  - legacy docs (no assignment fields) fall back to the old packageId match
  const videos = isAdmin ? allVideos : allVideos.filter((video) => {
    if (isFreeActive && video.freePreview !== true) return false;
    if (video.assignToAll) return true;
    if (Array.isArray(video.assignedClientIds)) {
      return user?.uid ? video.assignedClientIds.includes(user.uid) : false;
    }
    return !video.packageId || video.packageId === profile?.packageId;
  });
  const [internalTab, setInternalTab] = useState('overview');
  const activeTab = propActiveTab !== undefined ? propActiveTab : internalTab;
  const setActiveTab = propSetActiveTab !== undefined ? propSetActiveTab : setInternalTab;
  const [resendStatus, setResendStatus] = useState('');

  // Active Assigned Nutrition Plan & Proposed Plan State
  const [assignedPlan, setAssignedPlan] = useState('');
  const [assignedMeals, setAssignedMeals] = useState([]);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [proposedText, setProposedText] = useState('');
  const [proposedStatus, setProposedStatus] = useState('');
  const [submittingProposed, setSubmittingProposed] = useState(false);

  // AI Nutrition Coach State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      text: t('dashboard.ai.welcomeMessage', "Hello! I am Coach Malek's AI Assistant. Ask me anything about your custom plan, food substitutions, or daily targets!")
    }
  ]);
  const [aiUsage, setAiUsage] = useState({ remaining: 10, dailyLimit: 10 });

  // Real chat: conversation list + per-conversation messages (scoped reads only).
  // Gemini context stays limited to the latest 2 days of the CURRENT conversation.
  const [aiChats, setAiChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);

  const aiChatStorageKey = user?.uid ? `elevate-ai-chat:${user.uid}` : null;

  // Live quota from the server-side counter. Active free accounts always show
  // the one-message cap even if an old aiUsage doc carries a larger limit.
  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    const unsubscribe = onSnapshot(
      doc(db, 'aiUsage', user.uid),
      (snapshot) => {
        const data = snapshot.data() || {};
        const configured = Number(data.dailyLimit);
        const dailyLimit = resolveAiDailyLimit(
          profile,
          Number.isFinite(configured) && configured > 0 ? configured : 10
        );
        const used = data.date === formatLocalDate() ? Number(data.questionsUsed || 0) : 0;
        setAiUsage({ remaining: Math.max(0, dailyLimit - used), dailyLimit });
      },
      (err) => console.warn('Error loading AI quota:', err)
    );
    return () => unsubscribe();
  }, [user?.uid, profile]);

  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    const chatsQuery = query(
      collection(db, 'aiChats'),
      where('userId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(25)
    );
    const unsubscribe = onSnapshot(
      chatsQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setAiChats(rows);
        const stored = (() => {
          try {
            return window.localStorage.getItem(`elevate-ai-chat:${user.uid}`);
          } catch {
            return null;
          }
        })();
        setActiveChatId((current) => {
          if (current && rows.some((row) => row.id === current)) return current;
          if (stored && rows.some((row) => row.id === stored)) return stored;
          return rows.length > 0 ? rows[0].id : null;
        });
      },
      (err) => {
        console.warn('Error loading AI conversations:', err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Persistent chat history per conversation: latest 2 days only (older stays stored, never loaded or sent)
  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    if (!activeChatId) {
      setAiMessages([buildAiWelcomeMessage(t)]);
      return undefined;
    }
    let active = true;
    async function loadChatHistory() {
      try {
        const cutoffStr = formatLocalDate(addLocalDays(new Date(), -1));
        const historyQuery = query(
          collection(db, 'aiChatMessages'),
          where('chatId', '==', activeChatId),
          orderBy('createdAt', 'desc'),
          limit(60)
        );
        const snapshot = await getDocs(historyQuery);
        if (!active) return;
        const rows = snapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .filter((item) => item.userId === user.uid && (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string' && item.text && (item.date || '') >= cutoffStr)
          .sort((a, b) => {
            const aTime = a.createdAt?.seconds || 0;
            const bTime = b.createdAt?.seconds || 0;
            return aTime - bTime;
          })
          .slice(-40)
          .map((item) => ({ role: item.role, text: item.text }));
        setAiMessages(rows.length > 0 ? rows : [buildAiWelcomeMessage(t)]);
      } catch (err) {
        console.warn('Error loading AI chat history:', err);
      }
    }
    loadChatHistory();
    return () => { active = false; };
  }, [user?.uid, activeChatId, t]);

  const startNewAiChat = () => {
    setActiveChatId(null);
    setAiMessages([buildAiWelcomeMessage(t)]);
    try {
      if (aiChatStorageKey) window.localStorage.removeItem(aiChatStorageKey);
    } catch {
      // Non-fatal: conversation selection simply resets for this session.
    }
  };

  // Progress & Client Transformations State
  const [chartData, setChartData] = useState(null);
  const [clientTransformation, setClientTransformation] = useState(null);
  const [dailyLogs, setDailyLogs] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(false);

  // Files shared by the coach (client sees only their own via rules)
  const [sharedFiles, setSharedFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const isPasswordAccount = user?.providerData?.[0]?.providerId === 'password';
  const needsVerification = !isAdmin && isPasswordAccount && !user?.emailVerified;

  const todayStr = formatLocalDate();

  // Load User Nutrition Plan & Proposed Plans (live so admin-prepared plans appear immediately after approval)
  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    if (!canReadCoachPlan) {
      setAssignedPlan('');
      setAssignedMeals([]);
      setLoadingPlan(false);
      return undefined;
    }
    setLoadingPlan(true);
    const planRef = doc(db, 'nutritionPlans', user.uid);
    const unsubscribe = onSnapshot(
      planRef,
      (planSnap) => {
        if (planSnap.exists()) {
          const data = planSnap.data();
          setAssignedPlan(data.body || '');
          setAssignedMeals(normalizePlanMeals(data.meals));
        } else {
          setAssignedPlan('');
          setAssignedMeals([]);
        }
        setLoadingPlan(false);
      },
      (err) => {
        console.warn('Error loading nutrition plan:', err);
        setLoadingPlan(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid, canReadCoachPlan]);

  // Live-sync files the coach shares with this client (rules restrict to own clientId).
  useEffect(() => {
    if (!db || !user?.uid) {
      setSharedFiles([]);
      setLoadingFiles(false);
      return undefined;
    }
    if (!canReadCoachFiles) {
      setSharedFiles([]);
      setLoadingFiles(false);
      return undefined;
    }
    setLoadingFiles(true);
    const filesQuery = query(collection(db, 'clientFiles'), where('clientId', '==', user.uid));
    const unsubscribe = onSnapshot(
      filesQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setSharedFiles(rows);
        setLoadingFiles(false);
      },
      (err) => {
        console.warn('Error loading shared files:', err);
        setLoadingFiles(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid, canReadCoachFiles]);

  // Own payment/subscription requests (owner-readable) for the pre-approval payment step.
  const [myReservations, setMyReservations] = useState([]);
  useEffect(() => {
    if (!db || !user?.uid) {
      setMyReservations([]);
      return undefined;
    }
    const reservationsQuery = query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(
      reservationsQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setMyReservations(rows);
      },
      (err) => {
        console.warn('Error loading own reservations:', err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Live-sync Progress Charts, Client Transformations, & recent Daily Logs.
  useEffect(() => {
    if (!db || !user?.uid) {
      setLoadingProgress(false);
      return undefined;
    }

    setLoadingProgress(true);
    const unsubscribes = [];
    const { startDate, endDate } = recentLocalDateRange(DAILY_ANALYTICS_WINDOW_DAYS);

    // Free accounts get the basic summary from daily logs only. Deep charts
    // and transformation photos are paid-only and are never queried by them.
    if (canReadDeepProgress) {
      unsubscribes.push(
        onSnapshot(
          doc(db, 'progressCharts', user.uid),
          (snapshot) => setChartData(snapshot.exists() ? snapshot.data() : null),
          (err) => console.warn('Error loading progress chart:', err)
        )
      );
    } else {
      setChartData(null);
    }

    if (canReadTransformations) {
      unsubscribes.push(
        onSnapshot(
          doc(db, 'clientTransformations', user.uid),
          (snapshot) => setClientTransformation(snapshot.exists() ? snapshot.data() : null),
          (err) => console.warn('Error loading client transformations:', err)
        )
      );
    } else {
      setClientTransformation(null);
    }

    const logIds = buildDailyLogIds(user.uid, startDate, endDate);
    const logChunks = chunkArray(logIds, 30);
    const chunkRows = new Map();

    logChunks.forEach((ids, index) => {
      const logsQuery = query(collection(db, 'dailyLogs'), where(documentId(), 'in', ids));
      unsubscribes.push(
        onSnapshot(
          logsQuery,
          (snapshot) => {
            chunkRows.set(
              index,
              snapshot.docs
                .map((item) => ({ id: item.id, ...item.data() }))
                .filter((item) => item.userId === user.uid && item.date >= startDate && item.date <= endDate)
            );
            const merged = [...chunkRows.values()]
              .flat()
              .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
            setDailyLogs(merged);
            setLoadingProgress(false);
          },
          (err) => {
            console.warn('Error loading daily logs for progress:', err);
            setLoadingProgress(false);
          }
        )
      );
    });

    if (!logChunks.length) setLoadingProgress(false);

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [user?.uid, canReadDeepProgress, canReadTransformations]);

  const weightLogs = dailyLogs
    .filter((log) => getDailyLogMetricValue(log, 'weight') != null)
    .map((log) => ({ date: log.date, w: Number(log.morningWeight) }));
  const rollingBasisWeight = basisWeight(weightLogs, todayStr);
  const currentTargets = profile ? calcTargets({
    sex: profile.gender || 'm',
    age: profile.age || 25,
    ht: profile.height || 170,
    w: rollingBasisWeight || profile.weight || 70,
    act: profile.activityLevel || 1.375,
    gw: profile.targetWeight || 70
  }) : null;

  const savedTargets = { klo: profile?.targetCaloriesMin || 0, khi: profile?.targetCaloriesMax || 0 };
  const isTargetStale = currentTargets && targetsMoved(currentTargets, savedTargets);
  const dailyAnalyticsChart = createDailyAnalyticsChart(dailyLogs, profile, t);
  const coachAuthoredChart = getCoachAuthoredChart(chartData, dailyAnalyticsChart, t);
  const progressSummary = createProgressSummary(dailyLogs, profile);

  // Handle Submit Proposed Nutrition Plan
  async function handleSubmitProposedPlan(e) {
    e.preventDefault();
    if (!db || !user?.uid || !proposedText.trim()) return;
    if (!canUseFeature(profile, 'proposed_plan_requests', nowMs).ok) return;
    setSubmittingProposed(true);
    setProposedStatus('');
    try {
      const planDoc = await addDoc(collection(db, 'proposedPlans'), {
        userId: user.uid,
        userName: profile?.displayName || user.email || 'Client',
        body: proposedText.trim(),
        status: 'pending',
        createdAt: serverTimestamp()
      });

      await createNotification({
        id: `proposed_plan_${planDoc.id}`,
        type: 'nutrition',
        title: 'New Meal Plan Request',
        body: `${profile?.displayName || user.email || 'Client'} submitted a proposed meal-plan variation.`,
        recipientType: 'admin',
        actionType: 'nav_tab',
        actionTarget: 'requests',
        createdBy: user.uid
      });

      setProposedStatus(t('dashboard.nutrition.proposedSuccess', 'Meal plan proposed! Coach Malek will review and activate it soon.'));
      setProposedText('');
    } catch (err) {
      console.error('Error proposing plan:', err);
      setProposedStatus(t('admin.saveError', 'Failed to submit plan proposal.'));
    } finally {
      setSubmittingProposed(false);
    }
  }

  // Handle Send AI Coach Prompt
  async function handleSendAiPrompt(e) {
    e.preventDefault();
    if (!aiPrompt.trim() || aiLoading) return;
    if (!canUseFeature(profile, 'ai_coach', nowMs).ok) return;
    const userMsg = aiPrompt.trim();
    setAiPrompt('');
    setAiMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setAiLoading(true);

    try {
      const response = await askAiCoach({ prompt: userMsg, chatId: activeChatId });
      const replyText = response?.reply || response?.data?.reply;
      const remainingVal = typeof response?.remaining === 'number' ? response.remaining : response?.data?.remaining;
      const limitVal = response?.dailyLimit || response?.data?.dailyLimit || 10;
      const returnedChatId = response?.chatId || response?.data?.chatId || null;

      if (returnedChatId && returnedChatId !== activeChatId) {
        setActiveChatId(returnedChatId);
        try {
          if (aiChatStorageKey) window.localStorage.setItem(aiChatStorageKey, returnedChatId);
        } catch {
          // Non-fatal: conversation selection simply resets next session.
        }
      }

      if (replyText) {
        setAiMessages((prev) => [...prev, { role: 'assistant', text: replyText }]);
        if (typeof remainingVal === 'number') {
          setAiUsage({ remaining: remainingVal, dailyLimit: limitVal });
        }
      } else {
        setAiMessages((prev) => [...prev, { role: 'assistant', text: t('dashboard.ai.errorReply', 'Sorry, I could not process your request right now.') }]);
      }
    } catch (err) {
      console.error('AI Coach invocation error:', err);
      setAiMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err?.message || t('dashboard.ai.errorReply', 'AI Coach is temporarily unavailable.') }
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleResend() {
    setResendStatus('');
    try {
      await resendVerification();
      setResendStatus(t('dashboard.verificationSent'));
    } catch {
      setResendStatus(t('auth.errors.generic'));
    }
  }

  const tabsConfig = [
    ['overview', t('dashboard.tabs.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />, 'var(--brass)'],
    ['tracking', t('dashboard.tabs.tracking', 'Today'), <Calendar key="tr" size={16} />, 'var(--moss)'],
    ['nutrition', t('dashboard.tabs.nutrition', 'My Plan'), <Apple key="nu" size={16} />, 'var(--plum)'],
    ['progress', t('dashboard.tabs.progress', 'Progress'), <BarChart3 key="pr" size={16} />, 'var(--tab-info)'],
    ['training', t('dashboard.tabs.training', 'Training'), <Dumbbell key="tg" size={16} />, 'var(--danger)'],
    ['ai', t('dashboard.tabs.ai', 'Coach / AI'), <Sparkles key="ai" size={16} />, 'var(--brass)'],
    ['transformations', t('dashboard.tabs.transformations', 'Photos'), <ImageIcon key="tf" size={16} />, 'var(--moss)'],
    ['files', t('dashboard.tabs.files', 'Files'), <FileText key="fl" size={16} />, 'var(--plum)'],
    ['profile', t('dashboard.tabs.profile', 'Profile'), <UserRound key="pf" size={16} />, 'var(--tab-info)']
  ];

  return (
    <main className="section dashboard-view">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">{profile?.displayName || t('dashboard.fallbackName')}</p>
          <h1>{t('dashboard.title')}</h1>
          <p>{t('dashboard.subtitle')}</p>
        </div>
        <span className={`subscription-pill ${hasActiveSubscription ? 'active' : isFreeActive ? 'free' : ''}`}>
          {hasActiveSubscription
            ? profile?.packageId
              ? `${t('dashboard.active')} · ${getPackageText(t, profile.packageId, {}, language).name}`
              : t('dashboard.active')
            : isFreeActive
              ? `${t('dashboard.free.activePill', 'Free week')} · ${freeDaysLeft} ${t('dashboard.free.daysLeft', 'days left')}`
              : isFreeExpired
                ? t('dashboard.free.expiredPill', 'Free week ended')
                : t('dashboard.inactive')}
        </span>
      </div>

      {needsVerification ? (
        <div className="verify-panel">
          <Settle
            className="figure-stage figure-stage--sm"
            intensity={0.6}
            play
            aria-label={t('dashboard.figureSettleLabel', 'An isometric diagram of twelve crooked tiles sliding into a tree as the pointer nears.')}
          />
          <h2>{t('dashboard.verifyTitle')}</h2>
          <p>{t('dashboard.verifyBody')}</p>
          <p style={{ color: 'red' }}>{t('dashboard.verifySpamNote')}</p>
          <button className="primary-action compact" type="button" onClick={handleResend}>
            {t('dashboard.resendVerification')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !isAdmin && (!hasCompletedProfileAssessment(profile) || (forceAssessment && !hasContactPhone(profile))) ? (
        <OnboardingWizard
          language={language}
          profile={profile}
          t={t}
          userId={user?.uid}
          onComplete={async (updates) => {
            let savedProfile = profile;
            if (db && user) {
              await setDoc(doc(db, 'users', user.uid), updates, { merge: true });
              savedProfile = await refreshProfile() || { ...profile, ...updates };
            }
            await onAssessmentComplete?.(savedProfile);
          }}
        />
      ) : !isAdmin && profile?.accountApproved === false && !isFreeActive ? (
        <div className="verify-panel">
          <Settle
            className="figure-stage figure-stage--sm"
            intensity={0.6}
            play
            aria-label={t('dashboard.figureSettleLabel', 'An isometric diagram of twelve crooked tiles sliding into a tree as the pointer nears.')}
          />
          <h2>{t('dashboard.accountPendingTitle', 'Account pending approval')}</h2>
          <p>{t('dashboard.accountPendingBody', 'Your account is under review. Once the coach approves it, you will be able to choose a package and submit payment.')}</p>
          <button
            className="switch-button"
            type="button"
            onClick={async () => {
              setResendStatus('');
              try {
                await refreshProfile();
              } catch {
                setResendStatus(t('auth.errors.generic'));
              }
            }}
          >
            {t('dashboard.pendingRecheck', 'Check approval status')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : isFreeExpired ? (
        <div className="verify-panel free-expired-panel">
          <Settle
            className="figure-stage figure-stage--sm"
            intensity={0.6}
            play
            aria-label={t('dashboard.figureSettleLabel', 'An isometric diagram of twelve crooked tiles sliding into a tree as the pointer nears.')}
          />
          <h2>{t('dashboard.free.expiredTitle', 'Your free week ended')}</h2>
          <p>{t('dashboard.free.expiredBody', 'Thanks for trying Elevate with Malek. Subscribe to continue with your coach-built plan, files, and the full training library.')}</p>
          {myReservations.length > 0 && myReservations[0].status === 'pending' ? (
            <p className="admin-hint">{t('dashboard.paymentUnderReview', 'Your payment was received and is under review. Your dashboard unlocks as soon as the coach approves it.')}</p>
          ) : (
            <button className="primary-action compact" type="button" onClick={goToPackages}>
              {t('dashboard.free.subscribeCta', 'Subscribe to continue')}
            </button>
          )}
          <button
            className="switch-button"
            type="button"
            onClick={async () => {
              setResendStatus('');
              try {
                await refreshProfile();
              } catch {
                setResendStatus(t('auth.errors.generic'));
              }
            }}
          >
            {t('dashboard.pendingRecheck', 'Check approval status')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !isAdmin && !isFreeActive && (!hasActiveSubscription || subscriptionExpired) ? (
        <div className="verify-panel">
          <Settle
            className="figure-stage figure-stage--sm"
            intensity={0.6}
            play
            aria-label={t('dashboard.figureSettleLabel', 'An isometric diagram of twelve crooked tiles sliding into a tree as the pointer nears.')}
          />
          <h2>{hadPriorSubscription ? t('dashboard.expiredTitle', 'Subscription ended') : t('dashboard.pendingTitle')}</h2>
          <p>{hadPriorSubscription ? t('dashboard.expiredBody', 'Your coaching period has ended. Pick a package below to renew — your details are saved, just upload the new receipt.') : t('dashboard.pendingBody')}</p>
          {myReservations.length > 0 && myReservations[0].status === 'pending' ? (
            <p className="admin-hint">{t('dashboard.paymentUnderReview', 'Your payment was received and is under review. Your dashboard unlocks as soon as the coach approves it.')}</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              {hadPriorSubscription && onRenew ? (
                <button className="primary-action compact" type="button" onClick={onRenew}>
                  {t('dashboard.renewCta', 'Renew subscription')}
                </button>
              ) : (
                <button
                  className="primary-action compact"
                  type="button"
                  onClick={() => {
                    onGo('home');
                    window.setTimeout(() => document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' }), 20);
                  }}
                >
                  {t('dashboard.pendingCta')}
                </button>
              )}
              {hadPriorSubscription && (
                <button
                  className="switch-button"
                  type="button"
                  onClick={() => {
                    onGo('home');
                    window.setTimeout(() => document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' }), 20);
                  }}
                >
                  {t('dashboard.chooseOtherPackage', 'Choose a different package')}
                </button>
              )}
            </div>
          )}
          <button
            className="switch-button"
            type="button"
            onClick={async () => {
              setResendStatus('');
              try {
                await refreshProfile();
              } catch {
                setResendStatus(t('auth.errors.generic'));
              }
            }}
          >
            {t('dashboard.pendingRecheck', 'Check approval status')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : (
      <div className="tabbed-dashboard-container">
        {isFreeActive && (
          <div className="free-week-banner" role="status">
            <div>
              <strong>{t('dashboard.free.bannerTitle', 'Free week is active')}</strong>
              <p>
                {freeDaysLeft === 1
                  ? t('dashboard.free.oneDayLeft', '1 day left in your free week.')
                  : t('dashboard.free.daysLeftLong', '{{count}} days left in your free week.').replace('{{count}}', String(freeDaysLeft))}
                {' '}
                {t('dashboard.free.bannerBody', 'Track your day now, and subscribe when you want the full coach-built plan.')}
              </p>
            </div>
            <button className="primary-action compact" type="button" onClick={goToPackages}>
              {t('dashboard.free.subscribeCta', 'Subscribe to continue')}
            </button>
          </div>
        )}
        <nav className="dashboard-tabs-bar discrete-tabs" aria-label="Dashboard Tabs">
          {tabsConfig.map(([key, label, icon, accent]) => {
            const isActive = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                className={`tab-btn ${isActive ? 'active' : ''}`}
                style={{ '--tab-accent': accent }}
                onClick={() => setActiveTab(key)}
              >
                {icon}
                <span className="tab-label">
                  {label}
                  {isActive && <span className="tab-shine" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="tab-content-wrapper">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide guide-header-panel">
                <div className="panel-title">
                  <Sparkles size={20} className="text-accent" />
                  <h2>{t('dashboard.overview.welcomeTitle', 'Welcome to Your Elevate Coaching Portal')}</h2>
                </div>
                <p className="guide-body">
                  {t('dashboard.overview.welcomeBody', 'Here is your central command center for training, nutrition, progress metrics, and AI coaching. Use the tabs above to navigate your personalized plan.')}
                </p>
              </section>

              <div className="overview-summary-grid">
                <div className="summary-card">
                  <div className="summary-card-icon"><Flame size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                    <strong>{profile?.targetCaloriesMin || 1800} - {profile?.targetCaloriesMax || 2200} kcal</strong>
                    <span className="summary-sub">{t('dashboard.overview.tdeeLabel', 'TDEE')}: {profile?.calculatedTdee || 2400} kcal/day</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Utensils size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                    <strong>{profile?.targetProteinMin || 140} - {profile?.targetProteinMax || 180} g</strong>
                    <span className="summary-sub">{t('dashboard.overview.proteinInfo', '1.8 - 2.2g per kg bodyweight')}</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Dumbbell size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.workoutDays', 'Workout Frequency')}</span>
                    <strong>{profile?.boostTrialAssessment?.workoutDaysPerWeek || 4} {t('dashboard.overview.daysPerWeek', 'Days / Week')}</strong>
                    <span className="summary-sub">{t('onboarding.goal', 'Goal')}: {profile?.mainGoal || 'lose_fat'}</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Shield size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('dashboard.overview.coachingStatus', 'Coaching Status')}</span>
                    <strong className={`status-badge ${isFreeActive ? 'inactive' : 'active'}`}>
                      {isFreeActive
                        ? `${t('dashboard.free.activePill', 'Free week')} · ${freeDaysLeft} ${t('dashboard.free.daysLeft', 'days left')}`
                        : t('dashboard.active', 'Active Client')}
                    </strong>
                    <span className="summary-sub">
                      {isFreeActive
                        ? t('dashboard.free.coachingStatusSub', 'Subscribe to unlock your full coaching plan.')
                        : (profile?.packageId ? profile.packageId.toUpperCase() : 'MOMENTUM')}
                    </span>
                  </div>
                </div>
              </div>

              <section className="tool-panel wide quick-actions-panel">
                <div className="panel-title">
                  <Target size={20} />
                  <h2>{t('dashboard.overview.quickActionsTitle', 'Quick Navigation & Next Steps')}</h2>
                </div>
                <div className="quick-actions-grid">
                  <button type="button" className="action-tile" onClick={() => setActiveTab('tracking')}>
                    <Calendar size={24} />
                    <strong>{t('dashboard.overview.logToday', "Log Today")}</strong>
                    <p>{t('dashboard.overview.logTodayDesc', 'Track water, actual intake, and adherence.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('nutrition')}>
                    <Apple size={24} />
                    <strong>{t('dashboard.overview.viewPlan', 'View My Plan')}</strong>
                    <p>{t('dashboard.overview.viewPlanDesc', 'Check your assigned nutrition and macros.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('training')}>
                    <Dumbbell size={24} />
                    <strong>{t('dashboard.overview.watchVideos', 'Watch Workouts')}</strong>
                    <p>{t('dashboard.overview.watchVideosDesc', 'Access video execution library.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('progress')}>
                    <BarChart3 size={24} />
                    <strong>{t('dashboard.overview.checkProgress', 'Check Progress')}</strong>
                    <p>{t('dashboard.overview.checkProgressDesc', 'See trends from your daily tracking.')}</p>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* NUTRITION & MEAL PLAN TAB */}
          {activeTab === 'nutrition' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Info size={20} className="text-accent" />
                  <h2>{t('dashboard.nutrition.guideTitle', 'My Plan')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.nutrition.planStepTitle', 'Coach plan')}</strong> {t('dashboard.nutrition.planStepBody', 'Your assigned nutrition plan reference lives here.')}</p>
                  <p><strong>{t('dashboard.nutrition.todayStepTitle', 'Daily action')}</strong> {t('dashboard.nutrition.todayStepBody', 'Use Daily Loops to check off what you actually ate and drank — targets, consumed, and remaining live there.')}{' '}<button className="quiet-link" type="button" onClick={() => setActiveTab('tracking')}>{t('dashboard.overview.logToday', 'Log Today')}</button></p>
                  <p><strong>{t('dashboard.nutrition.progressStepTitle', 'Progress')}</strong> {t('dashboard.nutrition.progressStepBody', 'Your logs become trends in Progress automatically.')}</p>
                </div>
              </section>

              {isFreeActive ? (
                <>
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Apple size={20} />
                      <h2>{t('dashboard.free.locked.nutritionPlanTitle', 'Your coach-built plan')}</h2>
                    </div>
                    {loadingPlan ? (
                      <p className="admin-hint">{t('dashboard.loading', 'Loading plan...')}</p>
                    ) : assignedMeals.length > 0 || assignedPlan ? (
                      <div className="assigned-plan-display">
                        {assignedMeals.length > 0 && (
                          <AssignedPlanMeals meals={assignedMeals} t={t} />
                        )}
                        {assignedPlan && (
                          <pre className="markdown-plan-text">{assignedPlan}</pre>
                        )}
                      </div>
                    ) : (
                      <div className="empty-state-box nutrition-empty-state">
                        <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                        <ul className="meal-slot-row" aria-hidden="true">
                          <li className="meal-slot"><Coffee size={15} /><span>{t('dashboard.nutrition.emptySlotsBreakfast', 'Breakfast')}</span></li>
                          <li className="meal-slot"><Salad size={15} /><span>{t('dashboard.nutrition.emptySlotsLunch', 'Lunch')}</span></li>
                          <li className="meal-slot"><Fish size={15} /><span>{t('dashboard.nutrition.emptySlotsDinner', 'Dinner')}</span></li>
                        </ul>
                        <p className="meal-slot-hint">{t('dashboard.nutrition.emptySlotsHint', 'Your meals land here once the plan goes live.')}</p>
                      </div>
                    )}
                  </section>
                  <FreeWeekLockedPanel
                    title={t('dashboard.free.locked.planRequestsTitle', 'Plan change requests')}
                    note={t('dashboard.free.locked.planRequestsNote', 'Tell the coach what to swap when life gets busy, then watch the plan adapt.')}
                    teaser={freeTeaser}
                    onSubscribe={goToPackages}
                    t={t}
                  />
                </>
              ) : (
              <>
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Apple size={20} />
                  <h2>{t('dashboard.nutrition.assignedPlanTitle', 'Coach-assigned meal plan')}</h2>
                </div>
                {loadingPlan ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading plan...')}</p>
                ) : assignedMeals.length > 0 || assignedPlan ? (
                  <div className="assigned-plan-display">
                    {assignedMeals.length > 0 && (
                      <AssignedPlanMeals meals={assignedMeals} t={t} />
                    )}
                    {assignedPlan && (
                      <pre className="markdown-plan-text">{assignedPlan}</pre>
                    )}
                  </div>
                ) : (
                  <div className="empty-state-box nutrition-empty-state">
                    <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                    <ul className="meal-slot-row" aria-hidden="true">
                      <li className="meal-slot"><Coffee size={15} /><span>{t('dashboard.nutrition.emptySlotsBreakfast', 'Breakfast')}</span></li>
                      <li className="meal-slot"><Salad size={15} /><span>{t('dashboard.nutrition.emptySlotsLunch', 'Lunch')}</span></li>
                      <li className="meal-slot"><Fish size={15} /><span>{t('dashboard.nutrition.emptySlotsDinner', 'Dinner')}</span></li>
                    </ul>
                    <p className="meal-slot-hint">{t('dashboard.nutrition.emptySlotsHint', 'Your meals land here once the plan goes live.')}</p>
                  </div>
                )}
              </section>

              <section className="tool-panel wide">
                <div className="panel-title flex-between">
                  <div className="flex-title">
                    <Send size={20} />
                    <h2>{t('dashboard.nutrition.proposeTitle', 'Request a plan change')}</h2>
                  </div>
                  <button className="switch-button" type="button" onClick={() => setActiveTab('tracking')}>
                    <Calendar size={16} />
                    {t('dashboard.overview.logToday', 'Log Today')}
                  </button>
                </div>
                <form onSubmit={handleSubmitProposedPlan} className="proposal-form">
                  <p className="admin-hint">{t('dashboard.nutrition.proposeHint', 'Ask for swaps, schedule changes, or foods you need replaced. Coach Malek reviews this before changing your active plan.')}</p>
                  <textarea
                    rows={4}
                    value={proposedText}
                    onChange={(e) => setProposedText(e.target.value)}
                    placeholder={t('dashboard.nutrition.proposePlaceholder', 'e.g. Swap 150g Chicken Breast for 180g White Fish in Meal 2...')}
                    required
                  />
                  <div className="wizard-actions">
                    <span />
                    <button className="primary-action compact" type="submit" disabled={submittingProposed}>
                      <Send size={16} />
                      {submittingProposed ? t('admin.uploading', 'Submitting...') : t('dashboard.nutrition.submitProposal', 'Send Request')}
                    </button>
                  </div>
                  {proposedStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{proposedStatus}</p>}
                </form>
              </section>
              </>
              )}
            </div>
          )}

          {/* AI NUTRITION COACH TAB */}
          {activeTab === 'ai' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Bot size={20} className="text-accent" />
                  <h2>{t('dashboard.ai.guideTitle', 'AI Nutrition & Food Assistant')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.ai.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.ai.whatIsThisBody', "Your 24/7 AI Nutrition Assistant, directly synced with your active meal plan and today's food log.")}</p>
                  <p><strong>{t('dashboard.ai.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.ai.whyUsefulBody', 'Get immediate answers when dining out, replacing ingredients, or calculating macros without waiting for manual replies.')}</p>
                </div>
              </section>

              <section className="tool-panel wide ai-chat-panel">
                <div className="panel-title flex-between">
                  <div className="flex-title">
                    <Sparkles size={20} />
                    <h2>{t('dashboard.ai.chatTitle', "Chat with Coach Malek's AI Assistant")}</h2>
                  </div>
                  <span className="quota-badge">
                    {t('dashboard.ai.quotaLabel', 'Daily Quota')}: {aiUsage.remaining} / {aiUsage.dailyLimit} {t('dashboard.ai.left', 'left')}
                  </span>
                </div>
                {isFreeActive && (
                  <p className="admin-hint">{t('dashboard.free.aiNote', 'Free week includes one AI question per day.')}</p>
                )}

                <div className="result-slot-actions">
                  {aiChats.length > 0 && (
                    <label className="admin-hint">
                      {t('dashboard.ai.conversationLabel', 'Conversation')}
                      <select
                        value={activeChatId || ''}
                        onChange={(event) => {
                          const nextId = event.target.value || null;
                          setActiveChatId(nextId);
                          try {
                            if (aiChatStorageKey && nextId) window.localStorage.setItem(aiChatStorageKey, nextId);
                            if (aiChatStorageKey && !nextId) window.localStorage.removeItem(aiChatStorageKey);
                          } catch {
                            // Non-fatal: conversation selection simply resets next session.
                          }
                        }}
                      >
                        {!activeChatId && <option value="">{t('dashboard.ai.newChatOption', 'New chat')}</option>}
                        {aiChats.map((chat) => (
                          <option key={chat.id} value={chat.id}>
                            {(chat.title || t('dashboard.ai.untitledChat', 'Chat')).slice(0, 40)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button className="switch-button" type="button" onClick={startNewAiChat}>
                    <Plus size={16} />
                    {t('dashboard.ai.newChat', 'New Chat')}
                  </button>
                </div>

                <div className="ai-messages-container">
                  {aiMessages.map((msg, index) => (
                    <div key={index} className={`ai-message-bubble ${msg.role}`}>
                      <div className="msg-avatar">
                        {msg.role === 'assistant' ? <Bot size={18} /> : <UserRound size={18} />}
                      </div>
                      <div className="msg-content">
                        <p>{msg.text}</p>
                      </div>
                    </div>
                  ))}
                  {aiLoading && (
                    <div className="ai-message-bubble assistant loading">
                      <div className="msg-avatar"><Bot size={18} /></div>
                      <div className="msg-content"><p className="pulse">{t('dashboard.ai.thinking', 'AI Coach is calculating response...')}</p></div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendAiPrompt} className="ai-input-bar">
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder={t('dashboard.ai.inputPlaceholder', 'e.g. I run out of rice today, what can I substitute for 150g cooked rice?')}
                    disabled={aiLoading || aiUsage.remaining <= 0}
                  />
                  <button className="primary-action compact" type="submit" disabled={aiLoading || !aiPrompt.trim() || aiUsage.remaining <= 0}>
                    <Send size={16} />
                  </button>
                </form>
              </section>
            </div>
          )}

          {/* DAILY TRACKING TAB — Daily Loops: the single daily nutrition/tracking experience */}
          {activeTab === 'tracking' && (
            <DailyTrackerComponent assignedMeals={assignedMeals} db={db} profile={profile} t={t} user={user} />
          )}

          {/* PROGRESS & METRICS TAB */}
          {activeTab === 'progress' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <BarChart3 size={20} className="text-accent" />
                  <h2>{t('dashboard.progress.guideTitle', 'Body Metrics & Progress Analytics')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.progress.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.progress.whatIsThisBody', 'Interactive charts and body measurement histories monitored by Coach Malek.')}</p>
                  <p><strong>{t('dashboard.progress.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.progress.whyUsefulBody', 'Visualizing trend lines confirms weight loss trajectory and body composition improvements over time.')}</p>
                </div>
              </section>

              {/* 14-Day Rolling Average Basis Weight Card */}
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Activity size={20} />
                  <h2>{t('dashboard.progress.analyticsSummary', 'Progress summary')}</h2>
                </div>
                <ProgressSummaryCards
                  language={language}
                  rollingBasisWeight={rollingBasisWeight}
                  summary={progressSummary}
                  t={t}
                />
                <div className="overview-summary-grid">
                  <div className="summary-card">
                    <div className="summary-card-icon"><Target size={20} /></div>
                    <div className="summary-card-content">
                      <span className="summary-label">14-Day Rolling Average</span>
                      <strong>{rollingBasisWeight ? `${rollingBasisWeight.toFixed(1)} kg` : 'Need more morning weigh-ins'}</strong>
                      <span className="summary-sub">Averages last 14 days to smooth out water weight fluctuations</span>
                    </div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-card-icon"><Flame size={20} /></div>
                    <div className="summary-card-content">
                      <span className="summary-label">Target Recalculation Status</span>
                      <strong className={`status-badge ${isTargetStale ? 'inactive' : 'active'}`}>
                        {isTargetStale ? 'Target Adjustment Recommended' : 'Current Target Active'}
                      </strong>
                      <span className="summary-sub">
                        {isTargetStale && currentTargets
                          ? `Suggested Target: ${currentTargets.klo} - ${currentTargets.khi} kcal (${currentTargets.plo} - ${currentTargets.phi}g Protein)`
                          : 'Target is aligned with current 14-day basis weight'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {isFreeActive ? (
                <FreeWeekLockedPanel
                  title={t('dashboard.free.locked.progressTitle', 'Deeper progress analytics')}
                  note={t('dashboard.free.locked.progressNote', 'See the trend behind every check-in once you subscribe.')}
                  teaser={freeTeaser}
                  onSubscribe={goToPackages}
                  t={t}
                />
              ) : (
              <>
              <section className="tool-panel wide">
                <div className="panel-title">
                  <BarChart3 size={20} />
                  <h2>{t('dashboard.progress.dailyAnalyticsTitle', 'Daily tracker analytics')}</h2>
                </div>
                {loadingProgress ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading charts...')}</p>
                ) : dailyAnalyticsChart.metrics.length ? (
                  <ProgressChart chart={dailyAnalyticsChart} label={dailyAnalyticsChart.title} language={language} t={t} />
                ) : (
                  <div className="empty-state-box">
                    <Plot
                      className="figure-stage"
                      intensity={0.55}
                      play
                      aria-label={t('dashboard.progress.emptyFigureLabel', 'A bar chart with no data yet: seven flat tabs that lift as the pointer brushes them.')}
                    />
                    <p>{t('dashboard.progress.noDailyDataYet', 'No daily tracker data yet. Log meals, water, weight, or activity to build your analytics.')}</p>
                  </div>
                )}
              </section>

              {coachAuthoredChart && (
                <section className="tool-panel wide">
                  <div className="panel-title">
                    <Target size={20} />
                    <h2>{t('dashboard.progress.coachMetricsTitle', 'Coach-authored metrics')}</h2>
                  </div>
                  <ProgressChart chart={coachAuthoredChart} label={coachAuthoredChart.title || t('dashboard.progressChart')} language={language} t={t} />
                </section>
              )}
              </>
              )}
            </div>
          )}

          {/* BEFORE & AFTER TAB */}
          {activeTab === 'transformations' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <ImageIcon size={20} className="text-accent" />
                  <h2>{t('dashboard.transformations.guideTitle', 'Personal Transformation Photos')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.transformations.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.transformations.whatIsThisBody', 'Your side-by-side visual physique progression uploaded during check-ins.')}</p>
                  <p><strong>{t('dashboard.transformations.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.transformations.whyUsefulBody', 'Photos reveal muscle definition and posture correction that standard bathroom scales miss.')}</p>
                </div>
              </section>

              {isFreeActive ? (
                <FreeWeekLockedPanel
                  title={t('dashboard.free.locked.photosTitle', 'Transformation photos')}
                  note={t('dashboard.free.locked.photosNote', 'Your before-and-after story will live here after you subscribe.')}
                  teaser={freeTeaser}
                  onSubscribe={goToPackages}
                  t={t}
                />
              ) : (
              <section className="tool-panel wide">
                <div className="panel-title">
                  <ImageIcon size={20} />
                  <h2>{t('dashboard.transformations.myPhotosTitle', 'My Physique Progression')}</h2>
                </div>
                {loadingProgress ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading photos...')}</p>
                ) : clientTransformation && (clientTransformation.beforeUrl || clientTransformation.afterUrl) ? (
                  <div className="personal-transformation-view">
                    <TransformationCard
                      item={{
                        id: 'my-trans',
                        caption: clientTransformation.caption || t('dashboard.transformations.myProgressCaption', 'Client Physique Progress'),
                        beforeUrl: clientTransformation.beforeUrl,
                        afterUrl: clientTransformation.afterUrl
                      }}
                      t={t}
                    />
                  </div>
                ) : (
                  <div className="empty-state-box">
                    <Plot className="figure-stage" intensity={0.55} play aria-label={t('dashboard.emptyFigureLabel', 'A bar chart with no data yet.')} />
                    <p>{t('dashboard.transformations.noPhotosYet', 'No transformation photos uploaded yet. Progress photos will be updated during your periodic review.')}</p>
                  </div>
                )}
              </section>
              )}
            </div>
          )}

          {/* FILES SHARED BY COACH TAB */}
          {activeTab === 'files' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <FileText size={20} className="text-accent" />
                  <h2>{t('dashboard.files.guideTitle', 'Files from your coach')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.files.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.files.whatIsThisBody', 'Images, PDFs, and videos your coach shares specifically with you.')}</p>
                </div>
              </section>

              {isFreeActive ? (
                <FreeWeekLockedPanel
                  title={t('dashboard.free.locked.filesTitle', 'Files from your coach')}
                  note={t('dashboard.free.locked.filesNote', 'Your coach will share personal files and resources here when you subscribe.')}
                  teaser={freeTeaser}
                  onSubscribe={goToPackages}
                  t={t}
                />
              ) : (
              <section className="tool-panel wide">
                <div className="panel-title">
                  <FileText size={20} />
                  <h2>{t('dashboard.files.title', 'My files')}</h2>
                </div>
                {loadingFiles ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>
                ) : (
                  <ClientFilesSection files={sharedFiles} isAdmin={false} language={language} t={t} />
                )}
              </section>
              )}
            </div>
          )}

          {/* TRAINING & VIDEOS TAB */}
          {activeTab === 'training' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Dumbbell size={20} className="text-accent" />
                  <h2>{t('dashboard.training.guideTitle', 'Workout Video Library')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.training.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.training.whatIsThisBody', 'High-definition exercise execution tutorials and technique instruction for your package tier.')}</p>
                  <p><strong>{t('dashboard.training.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.training.whyUsefulBody', 'Mastering correct form prevents injury, maximizes target muscle activation, and protects posture.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Video size={20} />
                  <h2>{t('dashboard.videos')}</h2>
                </div>
                {!isAdmin && !hasActiveSubscription && !isFreeActive ? (
                  <div className="locked-state">
                    <Lock size={24} />
                    <p>{t('dashboard.locked')}</p>
                    <button className="primary-action compact" type="button" onClick={goToPackages} style={{ marginTop: '0.75rem' }}>
                      {t('dashboard.free.subscribeCta', 'Subscribe to continue')}
                    </button>
                  </div>
                ) : videos.length === 0 ? (
                  <div className="empty-state-box">
                    <Plot className="figure-stage" intensity={0.55} play aria-label={t('dashboard.emptyFigureLabel', 'A bar chart with no data yet.')} />
                    <p>{isFreeActive
                      ? t('dashboard.free.noPreviewVideos', 'No free preview videos yet. Subscribe to unlock the full training library.')
                      : t('dashboard.training.noVideos', 'No exercise videos published for this tier yet.')}</p>
                    {isFreeActive && (
                      <button className="primary-action compact" type="button" onClick={goToPackages} style={{ marginTop: '0.75rem' }}>
                        {t('dashboard.free.subscribeCta', 'Subscribe to continue')}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {isFreeActive && (
                      <p className="admin-hint" style={{ marginBottom: '0.75rem' }}>
                        {t('dashboard.free.videosNote', 'You are viewing the free preview. Subscribe to unlock the full training library.')}
                      </p>
                    )}
                    <div className="video-list">
                      {videos.map((video) => (
                        <VideoRow key={video.id} video={video} language={language} watermark={profile?.displayName || user?.email || ''} />
                      ))}
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {/* PROFILE & ASSESSMENT TAB */}
          {activeTab === 'profile' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <UserRound size={20} />
                  <h2>{t('onboarding.step1Title', 'Physical Profile & Goals')}</h2>
                </div>
                <div className="wizard-form-grid">
                  <p><strong>{t('onboarding.age')}:</strong> {profile?.age}</p>
                  <p><strong>{t('onboarding.gender')}:</strong> {profile?.gender === 'm' ? t('onboarding.male') : t('onboarding.female')}</p>
                  <p><strong>{t('onboarding.height')}:</strong> {profile?.height} cm</p>
                  <p><strong>{t('onboarding.weight')}:</strong> {profile?.weight} kg</p>
                  <p><strong>{t('onboarding.targetWeight')}:</strong> {profile?.targetWeight} kg</p>
                  <p><strong>{t('onboarding.goal')}:</strong> {profile?.mainGoal}</p>
                  <p><strong>TDEE:</strong> {profile?.calculatedTdee} kcal/day</p>
                  <p><strong>{t('onboarding.calorieTargetLabel')}:</strong> {profile?.targetCaloriesMin} - {profile?.targetCaloriesMax} kcal</p>
                  <p><strong>{t('onboarding.proteinTargetLabel')}:</strong> {profile?.targetProteinMin} - {profile?.targetProteinMax} g</p>
                </div>

                {Array.isArray(profile?.postureConditions) && profile.postureConditions.length > 0 && (
                  <div className="posture-summary-box" style={{ marginTop: '1.5rem' }}>
                    <strong>{t('onboarding.postureSummary', 'Selected Posture Conditions')}</strong>
                    <div className="posture-chip-list">
                      {profile.postureConditions.map((cond) => (
                        <span key={cond} className="posture-chip">{t(`onboarding.postures.${cond}`, cond)}</span>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  className="switch-button"
                  style={{ marginTop: '1.5rem' }}
                  onClick={async () => {
                    if (db && user) {
                      await setDoc(doc(db, 'users', user.uid), { onboardingCompleted: false }, { merge: true });
                      await refreshProfile();
                    }
                  }}
                >
                  <RotateCcw size={16} />
                  {t('onboarding.editProfile', 'Edit Profile & Re-run Assessment Wizard')}
                </button>
              </section>
            </div>
          )}
        </div>
      </div>
      )}
    </main>
  );
}

export default Dashboard;

