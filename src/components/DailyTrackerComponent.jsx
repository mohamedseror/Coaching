import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Droplets,
  Flame,
  Utensils,
  AlertTriangle,
  Dumbbell,
  Activity,
  Check
} from 'lucide-react';
import { macroMismatch } from '../utils/nutritionEngine.js';
import { formatLocalDate } from '../utils/dateUtils.js';
import { doc, getDoc, setDoc, serverTimestamp, onSnapshot } from '../firebase';
import { SaveButton } from './SaveButton.jsx';

const WATER_TARGET_CUPS = 12; // 12 x 250ml = 3.0L (existing assessment semantics, preserved)

const numOrZero = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

const checkKey = (mealId, itemId) => `${mealId}__${itemId}`;

export function DailyTrackerComponent({ assignedMeals: assignedMealsProp, db, onLogSaved, profile, readOnly = false, t, user }) {
  const todayStr = formatLocalDate();
  const [logDate, setLogDate] = useState(todayStr);
  const [logSaving, setLogSaving] = useState(false);
  const [logFailed, setLogFailed] = useState(false);
  const [logMessage, setLogMessage] = useState('');

  // Coach-assigned choices (single source: nutritionPlans/{uid}.meals managed by admin).
  // When passed from Dashboard use it; otherwise subscribe directly (covers admin read-only file view).
  const [subscribedMeals, setSubscribedMeals] = useState([]);
  useEffect(() => {
    if (assignedMealsProp || !db || !user?.uid) return undefined;
    const planRef = doc(db, 'nutritionPlans', user.uid);
    const unsubscribe = onSnapshot(
      planRef,
      (planSnap) => {
        if (planSnap.exists() && Array.isArray(planSnap.data().meals)) {
          setSubscribedMeals(planSnap.data().meals);
        } else {
          setSubscribedMeals([]);
        }
      },
      (err) => console.warn('Error loading assigned meals for daily tracking:', err)
    );
    return () => unsubscribe();
  }, [assignedMealsProp, db, user?.uid]);
  const planMeals = assignedMealsProp || subscribedMeals;

  // Fixed daily targets from the client's existing assessment (never change when logging).
  const targetCalories = numOrZero(profile?.targetCaloriesMin) || 2000;
  const targetProtein = numOrZero(profile?.targetProteinMin) || 150;

  // Daily progress state — starts at zero for a new day, hydrated from Firestore otherwise.
  const [completed, setCompleted] = useState({});
  const [waterCups, setWaterCups] = useState(0);
  const [morningWeight, setMorningWeight] = useState('');
  const [sleepHours, setSleepHours] = useState('');
  const [cardioMins, setCardioMins] = useState('');
  const [workoutDone, setWorkoutDone] = useState(false);
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');

  // Load Daily Log for Selected Date (refresh-safe: existing progress is restored, new days start at zero)
  useEffect(() => {
    let active = true;
    async function loadDailyLog() {
      if (!db || !user?.uid || !logDate) return;
      try {
        const logSnap = await getDoc(doc(db, 'dailyLogs', `${user.uid}_${logDate}`));
        if (active) {
          if (logSnap.exists()) {
            const data = logSnap.data();
            setCompleted(data.completedItems && typeof data.completedItems === 'object' ? data.completedItems : {});
            if (typeof data.waterCups === 'number') {
              setWaterCups(data.waterCups);
            } else if (typeof data.waterIntakeLiters === 'number') {
              setWaterCups(Math.round(data.waterIntakeLiters / 0.25));
            } else {
              setWaterCups(0);
            }
            setMorningWeight(data.morningWeight ? String(data.morningWeight) : '');
            setSleepHours(data.sleepHours ? String(data.sleepHours) : '');
            setCardioMins(data.cardioMins ? String(data.cardioMins) : '');
            setWorkoutDone(Boolean(data.workoutDone));
            setWorkoutNotes(data.workoutNotes || '');
            setGeneralNotes(data.notes || data.generalNotes || '');
          } else {
            // New day: every consumed value starts at zero.
            setCompleted({});
            setWaterCups(0);
            setMorningWeight('');
            setSleepHours('');
            setCardioMins('');
            setWorkoutDone(false);
            setWorkoutNotes('');
            setGeneralNotes('');
          }
        }
      } catch (err) {
        console.warn('Error loading daily log:', err);
      }
    }
    loadDailyLog();
    return () => { active = false; };
  }, [user?.uid, logDate, db]);

  // Consumption = sum of checked coach-assigned items only. Targets never move.
  const consumed = { calories: 0, protein: 0, carbs: 0, fats: 0 };
  (planMeals || []).forEach((meal) => {
    (meal.items || []).forEach((item) => {
      if (completed[checkKey(meal.id, item.id)]) {
        consumed.calories += numOrZero(item.calories);
        consumed.protein += numOrZero(item.protein);
        consumed.carbs += numOrZero(item.carbs);
        consumed.fats += numOrZero(item.fats);
      }
    });
  });

  const remaining = {
    calories: Math.max(0, targetCalories - consumed.calories),
    protein: Math.max(0, targetProtein - consumed.protein),
    water: Math.max(0, WATER_TARGET_CUPS - waterCups)
  };

  const isMismatched = macroMismatch({ k: consumed.calories, p: consumed.protein, f: consumed.fats, c: consumed.carbs });

  const toggleItem = (mealId, itemId) => {
    if (readOnly) return;
    setCompleted((prev) => {
      const key = checkKey(mealId, itemId);
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });
  };

  const handleSaveLog = async (e) => {
    e.preventDefault();
    if (readOnly) return;
    if (!db || !user?.uid) return;
    setLogSaving(true);
    setLogFailed(false);
    setLogMessage('');

    try {
      const waterLiters = (waterCups * 250) / 1000;
      const logDocRef = doc(db, 'dailyLogs', `${user.uid}_${logDate}`);
      await setDoc(
        logDocRef,
        {
          userId: user.uid,
          date: logDate,
          waterCups,
          waterIntakeLiters: waterLiters,
          waterGoalLiters: 3.0,
          completedItems: completed,
          consumed: {
            calories: Math.round(consumed.calories),
            protein: Math.round(consumed.protein),
            carbs: Math.round(consumed.carbs),
            fats: Math.round(consumed.fats),
            waterCups
          },
          targetsSnapshot: { calories: targetCalories, protein: targetProtein, waterCups: WATER_TARGET_CUPS },
          morningWeight: morningWeight !== '' ? Number(morningWeight) : null,
          sleepHours: sleepHours !== '' ? Number(sleepHours) : null,
          cardioMins: cardioMins !== '' ? Number(cardioMins) : null,
          workoutDone,
          workoutNotes,
          notes: generalNotes,
          totals: {
            plannedCalories: targetCalories,
            actualCalories: Math.round(consumed.calories),
            plannedProtein: targetProtein,
            actualProtein: Math.round(consumed.protein),
            actualFat: Math.round(consumed.fats),
            actualCarbs: Math.round(consumed.carbs),
            adherencePercentage: targetCalories > 0 ? Math.min(100, Math.round((consumed.calories / targetCalories) * 100)) : 100
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      onLogSaved?.(logDate);
      setLogMessage(t('dashboard.tracking.saveSuccess', 'Daily log saved successfully!'));
      window.setTimeout(() => setLogMessage(''), 3000);
    } catch (err) {
      console.error('Error saving daily log:', err);
      setLogFailed(true);
      setLogMessage(t('admin.saveError', 'Failed to save daily log.'));
    } finally {
      setLogSaving(false);
    }
  };

  return (
    <div className="dashboard-grid">
      <section className="tool-panel wide explanatory-card">
        <div className="panel-title">
          <Calendar size={20} className="text-accent" />
          <h2>{t('dashboard.tracking.guideTitle', 'Today')}</h2>
        </div>
        <div className="guide-box">
          <p>
            <strong>{t('dashboard.tracking.foodStepTitle', 'Log today')}</strong>{' '}
            {t('dashboard.tracking.foodStepBody', 'Record what happened today: food, water, body metrics, recovery, and workout completion.')}
          </p>
          <p>
            <strong>{t('dashboard.tracking.progressStepTitle', 'Feeds progress')}</strong>{' '}
            {t('dashboard.tracking.progressStepBody', 'These entries power your Progress analytics automatically.')}
          </p>
        </div>
      </section>

      <section className="tool-panel wide">
        <form onSubmit={handleSaveLog} className={`daily-tracker-form${readOnly ? ' readonly' : ''}`}>
          <div className="tracker-top-bar">
            <label className="date-picker-label">
              <span>{t('dashboard.tracking.selectDate', 'Date')}</span>
              <input
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="date-input"
              />
            </label>
          </div>

          {/* Fixed daily targets (Required) — from the client assessment, never change when logging */}
          <div className="tracker-section-heading">
            <h3>{t('dashboard.tracking.targetsTitle', 'Daily targets (Required)')}</h3>
            <span>{t('dashboard.tracking.targetsHint', 'Fixed by your assessment — logging food never changes these')}</span>
          </div>
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><Flame size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.targetCalories', 'Target calories')}</span>
                <strong>{targetCalories} kcal</strong>
                <span className="summary-sub">{t('dashboard.tracking.requiredLabel', 'Required per day')}</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Utensils size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.targetProtein', 'Target protein')}</span>
                <strong>{targetProtein} g</strong>
                <span className="summary-sub">{t('dashboard.tracking.requiredLabel', 'Required per day')}</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Droplets size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.targetWater', 'Target water')}</span>
                <strong>{WATER_TARGET_CUPS} Cups (3.0 L)</strong>
                <span className="summary-sub">{t('dashboard.tracking.waterCupHint', '1 cup = 250 ml · Target: 3.0 L')}</span>
              </div>
            </div>
          </div>

          {/* Actual consumption + remaining for today (start at zero each new day) */}
          <div className="tracker-section-heading">
            <h3>{t('dashboard.tracking.consumedTitle', "Today's consumption")}</h3>
            <span>{t('dashboard.tracking.consumedHint', 'Check items after eating — remaining updates automatically')}</span>
          </div>
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><Flame size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.caloriesLabel', 'Calories')}</span>
                <strong>{Math.round(consumed.calories)} kcal {t('dashboard.tracking.consumedSuffix', 'consumed')}</strong>
                <span className="summary-sub">{t('dashboard.tracking.remainingLabel', 'Remaining')}: {Math.round(remaining.calories)} kcal</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Utensils size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.proteinLabel', 'Protein')}</span>
                <strong>{Math.round(consumed.protein)} g {t('dashboard.tracking.consumedSuffix', 'consumed')}</strong>
                <span className="summary-sub">{t('dashboard.tracking.remainingLabel', 'Remaining')}: {Math.round(remaining.protein)} g</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Droplets size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.waterLabel', 'Water')}</span>
                <strong>{waterCups} Cups {t('dashboard.tracking.consumedSuffix', 'consumed')}</strong>
                <span className="summary-sub">{t('dashboard.tracking.remainingLabel', 'Remaining')}: {remaining.water} Cups</span>
              </div>
            </div>
          </div>

          {isMismatched && (
            <div className="form-error-banner">
              <AlertTriangle size={20} />
              <span>{t('dashboard.tracking.macroWarn', '⚠️ Calories and macros mismatch — please check item label values.')}</span>
            </div>
          )}

          {/* Coach-assigned meal & drink choices only — no defaults */}
          <div className="tracker-meals-box">
            <h3><Utensils size={18} /> {t('dashboard.tracking.mealsTitle', 'Food choices')}</h3>
            {(planMeals || []).length === 0 ? (
              <div className="empty-state-box">
                <Utensils size={32} />
                <p>{t('dashboard.tracking.noMealsAssigned', 'No meals assigned yet. Coach Malek will prepare your meals and drinks shortly!')}</p>
              </div>
            ) : (
              <div className="meals-log-grid">
                {(planMeals || []).map((meal, mealIndex) => (
                  <div className="meal-log-card" key={meal.id || mealIndex}>
                    <strong>{meal.title || `${t('dashboard.nutrition.mealFallback', 'Meal')} ${mealIndex + 1}`}</strong>
                    {meal.notes && <p className="admin-hint">{meal.notes}</p>}
                    {(meal.items || []).length === 0 ? (
                      <p className="admin-hint">{t('dashboard.nutrition.emptyMeal', 'No items added to this meal yet.')}</p>
                    ) : (
                      (meal.items || []).map((item) => {
                        const key = checkKey(meal.id, item.id);
                        const checked = Boolean(completed[key]);
                        return (
                          <label className={`meal-check-row${checked ? ' is-checked' : ''}`} key={item.id}>
                            <input
                              type="checkbox"
                              className="meal-check-input"
                              checked={checked}
                              disabled={readOnly}
                              onChange={() => toggleItem(meal.id, item.id)}
                              aria-label={item.name || t('dashboard.nutrition.unnamedFood', 'Food item')}
                            />
                            <span className="meal-check-box" aria-hidden="true">
                              <Check size={15} />
                            </span>
                            <span className="meal-check-text">
                              <strong>{item.name || t('dashboard.nutrition.unnamedFood', 'Food item')}</strong>
                              {(item.quantity || item.unit) && (
                                <span className="meal-check-qty">{[item.quantity, item.unit].filter(Boolean).join(' ')}</span>
                              )}
                              <span className="meal-check-macros">
                                <span>{numOrZero(item.calories)} kcal</span>
                                <span>{numOrZero(item.protein)}g P</span>
                                <span>{numOrZero(item.carbs)}g C</span>
                                <span>{numOrZero(item.fats)}g F</span>
                              </span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Water Tracking Section (250ml/cup semantics) */}
          <div className="tracker-subcard">
            <h3><Droplets size={18} /> {t('dashboard.tracking.waterTitle', 'Water')}</h3>
            <p className="admin-hint">{t('dashboard.tracking.waterHint', 'Target: 12 cups (3.0 liters).')}</p>
            <div className="water-control-row">
              <button
                type="button"
                className="switch-button"
                disabled={readOnly}
                onClick={() => setWaterCups((prev) => Math.max(0, prev - 1))}
              >
                - 1 Cup (250ml)
              </button>
              <strong className="water-readout">{waterCups} Cups ({((waterCups * 250) / 1000).toFixed(2)} L)</strong>
              <button
                type="button"
                className="primary-action compact"
                disabled={readOnly}
                onClick={() => setWaterCups((prev) => prev + 1)}
              >
                + 1 Cup (250ml)
              </button>
            </div>
          </div>

          {/* Health & Body Metrics Tracking */}
          <div className="tracker-subcard">
            <h3><Activity size={18} /> {t('dashboard.tracking.bodyRecoveryTitle', 'Body & recovery')}</h3>
            <div className="wizard-form-grid compact-grid">
              <label>
                {t('dashboard.tracking.morningWeight', 'Morning weight (kg)')}
                <input
                  type="number"
                  step="0.1"
                  value={morningWeight}
                  disabled={readOnly}
                  onChange={(e) => setMorningWeight(e.target.value)}
                  placeholder="e.g. 84.5"
                />
              </label>
              <label>
                {t('dashboard.tracking.sleepDuration', 'Sleep duration (hours)')}
                <input
                  type="number"
                  step="0.5"
                  value={sleepHours}
                  disabled={readOnly}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder="e.g. 7.5"
                />
              </label>
              <label>
                {t('dashboard.tracking.cardioMinutes', 'Cardio session (minutes)')}
                <input
                  type="number"
                  value={cardioMins}
                  disabled={readOnly}
                  onChange={(e) => setCardioMins(e.target.value)}
                  placeholder="e.g. 30"
                />
              </label>
            </div>
          </div>

          {/* Workout & Daily Notes */}
          <div className="tracker-subcard">
            <h3><Dumbbell size={18} /> {t('dashboard.tracking.workoutNotesTitle', 'Workout & notes')}</h3>
            <div className="notes-field-group">
              <label className={`meal-check-row${workoutDone ? ' is-checked' : ''}`}>
                <input
                  type="checkbox"
                  className="meal-check-input"
                  checked={workoutDone}
                  disabled={readOnly}
                  onChange={(e) => setWorkoutDone(e.target.checked)}
                  aria-label={t('dashboard.tracking.workoutDoneLabel', 'Workout session completed today')}
                />
                <span className="meal-check-box" aria-hidden="true">
                  <Check size={15} />
                </span>
                <strong>{t('dashboard.tracking.workoutDoneLabel', 'Workout session completed today')}</strong>
              </label>
              <label>
                {t('dashboard.tracking.workoutNotesLabel', 'Workout / technique notes')}
                <textarea
                  rows={2}
                  value={workoutNotes}
                  disabled={readOnly}
                  onChange={(e) => setWorkoutNotes(e.target.value)}
                  placeholder="e.g. Completed Chest & Shoulders, hit 80kg bench press for 8 reps..."
                />
              </label>
              <label>
                {t('dashboard.tracking.generalNotesLabel', 'General daily notes')}
                <textarea
                  rows={2}
                  value={generalNotes}
                  disabled={readOnly}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder="e.g. Energy levels felt great throughout the day, low hunger..."
                />
              </label>
            </div>
          </div>

          {!readOnly && (
            <div className="wizard-actions">
              <span />
              <SaveButton
                saving={logSaving}
                failed={logFailed}
                idleText={t('dashboard.tracking.saveLog', 'Save Day')}
                savedText={t('dashboard.tracking.savedLabel', 'Saved')}
              />
            </div>
          )}
          {logMessage && <p className="form-status">{logMessage}</p>}
        </form>
      </section>
    </div>
  );
}
