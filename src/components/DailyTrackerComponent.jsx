import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Droplets,
  Flame,
  Utensils,
  Plus,
  Trash2,
  Save,
  AlertTriangle,
  Dumbbell,
  Activity
} from 'lucide-react';
import { MEALS, EXTRAS } from '../data/referenceFoods.js';
import { calculateDailyTotals, getExtraOption } from '../utils/foodStore.js';
import { macroMismatch } from '../utils/nutritionEngine.js';
import { doc, getDoc, setDoc, serverTimestamp } from '../firebase';

export function DailyTrackerComponent({ db, profile, t, user }) {
  const todayStr = new Date().toISOString().split('T')[0];
  const [logDate, setLogDate] = useState(todayStr);
  const [logSaving, setLogSaving] = useState(false);
  const [logMessage, setLogMessage] = useState('');

  // Daily Fields State (matching reference data structure)
  const [mealPicks, setMealPicks] = useState({ b: 0, bc: 0, s: 0, l: 0, cf: 0, pw: 0, nt: 0, d: 0 });
  const [selectedExtras, setSelectedExtras] = useState([]); // indices or objects
  const customFoods = { b: [], s: [], l: [], d: [], extras: [] };

  // Activity & Health State
  const [waterCups, setWaterCups] = useState(8); // underlying 250ml cups (8 * 250ml = 2.0L)
  const [morningWeight, setMorningWeight] = useState('');
  const [sleepHours, setSleepHours] = useState('');
  const [steps, setSteps] = useState('');
  const [cardioMins, setCardioMins] = useState('');
  const [workoutDone, setWorkoutDone] = useState(false);
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');

  // Manual Macro Override (if client eaten outside standard options)
  const [manualFat, setManualFat] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [actualCalories, setActualCalories] = useState('');
  const [actualProtein, setActualProtein] = useState('');

  // Load Daily Log for Selected Date
  useEffect(() => {
    let active = true;
    async function loadDailyLog() {
      if (!db || !user?.uid || !logDate) return;
      try {
        const logSnap = await getDoc(doc(db, 'dailyLogs', `${user.uid}_${logDate}`));
        if (active) {
          if (logSnap.exists()) {
            const data = logSnap.data();
            // Water
            if (typeof data.waterCups === 'number') {
              setWaterCups(data.waterCups);
            } else if (typeof data.waterIntakeLiters === 'number') {
              setWaterCups(Math.round(data.waterIntakeLiters / 0.25));
            } else {
              setWaterCups(8);
            }

            // Meal picks
            if (data.mealPicks) setMealPicks(data.mealPicks);
            else setMealPicks({ b: 0, bc: 0, s: 0, l: 0, cf: 0, pw: 0, nt: 0, d: 0 });

            // Extras
            if (Array.isArray(data.extras)) setSelectedExtras(data.extras);
            else setSelectedExtras([]);

            // Activity & Health
            setMorningWeight(data.morningWeight ? String(data.morningWeight) : '');
            setSleepHours(data.sleepHours ? String(data.sleepHours) : '');
            setSteps(data.steps ? String(data.steps) : '');
            setCardioMins(data.cardioMins ? String(data.cardioMins) : '');
            setWorkoutDone(Boolean(data.workoutDone));
            setWorkoutNotes(data.workoutNotes || '');
            setGeneralNotes(data.notes || data.generalNotes || '');

            // Totals
            if (data.totals) {
              setActualCalories(data.totals.actualCalories ? String(data.totals.actualCalories) : '');
              setActualProtein(data.totals.actualProtein ? String(data.totals.actualProtein) : '');
              setManualFat(data.totals.actualFat ? String(data.totals.actualFat) : '');
              setManualCarbs(data.totals.actualCarbs ? String(data.totals.actualCarbs) : '');
            } else {
              setActualCalories('');
              setActualProtein('');
              setManualFat('');
              setManualCarbs('');
            }
          } else {
            // Reset to defaults
            setWaterCups(8);
            setMealPicks({ b: 0, bc: 0, s: 0, l: 0, cf: 0, pw: 0, nt: 0, d: 0 });
            setSelectedExtras([]);
            setMorningWeight('');
            setSleepHours('');
            setSteps('');
            setCardioMins('');
            setWorkoutDone(false);
            setWorkoutNotes('');
            setGeneralNotes('');
            setActualCalories('');
            setActualProtein('');
            setManualFat('');
            setManualCarbs('');
          }
        }
      } catch (err) {
        console.warn('Error loading daily log:', err);
      }
    }
    loadDailyLog();
    return () => { active = false; };
  }, [user?.uid, logDate, db]);

  // Calculated Totals from Meal Picks + Extras
  const calculated = calculateDailyTotals(
    { ...mealPicks, extras: selectedExtras },
    customFoods
  );

  const finalCals = actualCalories !== '' ? Number(actualCalories) : calculated.k;
  const finalProt = actualProtein !== '' ? Number(actualProtein) : calculated.p;
  const finalFat = manualFat !== '' ? Number(manualFat) : calculated.f;
  const finalCarbs = manualCarbs !== '' ? Number(manualCarbs) : calculated.c;

  const isMismatched = macroMismatch({ k: finalCals, p: finalProt, f: finalFat, c: finalCarbs });

  const handleMealChange = (mealKey, optIndex) => {
    setMealPicks((prev) => ({ ...prev, [mealKey]: Number(optIndex) }));
  };

  const addExtra = (extraIdx) => {
    setSelectedExtras((prev) => [...prev, extraIdx]);
  };

  const removeExtra = (arrayIndex) => {
    setSelectedExtras((prev) => prev.filter((_, idx) => idx !== arrayIndex));
  };

  const handleSaveLog = async (e) => {
    e.preventDefault();
    if (!db || !user?.uid) return;
    setLogSaving(true);
    setLogMessage('');

    try {
      const targetCals = profile?.targetCaloriesMin || 2000;
      const targetProt = profile?.targetProteinMin || 150;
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
          mealPicks,
          extras: selectedExtras,
          morningWeight: morningWeight !== '' ? Number(morningWeight) : null,
          sleepHours: sleepHours !== '' ? Number(sleepHours) : null,
          steps: steps !== '' ? Number(steps) : null,
          cardioMins: cardioMins !== '' ? Number(cardioMins) : null,
          workoutDone,
          workoutNotes,
          notes: generalNotes,
          totals: {
            plannedCalories: targetCals,
            actualCalories: finalCals,
            plannedProtein: targetProt,
            actualProtein: finalProt,
            actualFat: finalFat,
            actualCarbs: finalCarbs,
            adherencePercentage: targetCals > 0 ? Math.min(100, Math.round((finalCals / targetCals) * 100)) : 100
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      setLogMessage(t('dashboard.tracking.saveSuccess', 'Daily log saved successfully!'));
      window.setTimeout(() => setLogMessage(''), 3000);
    } catch (err) {
      console.error('Error saving daily log:', err);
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
          <h2>{t('dashboard.tracking.guideTitle', 'Daily Food, Water & Activity Tracker')}</h2>
        </div>
        <div className="guide-box">
          <p>
            <strong>{t('dashboard.tracking.whatIsThisTitle', 'What is this?')}</strong>{' '}
            {t('dashboard.tracking.whatIsThisBody', 'Your complete daily diary to log meals, water cups (250ml), workouts, steps, morning weight, and sleep.')}
          </p>
          <p>
            <strong>{t('dashboard.tracking.whyUsefulTitle', 'Why is it useful?')}</strong>{' '}
            {t('dashboard.tracking.whyUsefulBody', 'Tracking daily inputs provides exact metrics for Coach Malek to calculate 14-day rolling averages and target adjustments.')}
          </p>
        </div>
      </section>

      <section className="tool-panel wide">
        <form onSubmit={handleSaveLog} className="daily-tracker-form">
          <div className="tracker-top-bar" style={{ marginBottom: '1.5rem' }}>
            <label className="date-picker-label">
              <span>{t('dashboard.tracking.selectDate', 'Log Date')}</span>
              <input
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="date-input"
              />
            </label>
          </div>

          {/* Daily Summary Bar */}
          <div className="overview-summary-grid" style={{ marginBottom: '1.5rem' }}>
            <div className="summary-card">
              <div className="summary-card-icon"><Flame size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.caloriesEaten', 'Calories Eaten')}</span>
                <strong>{finalCals} kcal</strong>
                <span className="summary-sub">{t('dashboard.tracking.target', 'Target')}: {profile?.targetCaloriesMin || 1800}-{profile?.targetCaloriesMax || 2200} kcal</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Utensils size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.proteinIntake', 'Protein Intake')}</span>
                <strong>{finalProt} g</strong>
                <span className="summary-sub">{t('dashboard.tracking.target', 'Target')}: {profile?.targetProteinMin || 140}-{profile?.targetProteinMax || 180} g</span>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Droplets size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.waterIntake', 'Water Intake')}</span>
                <strong>{waterCups} {t('dashboard.tracking.cupsUnit', 'Cups')} ({((waterCups * 250) / 1000).toFixed(2)} L)</strong>
                <span className="summary-sub">{t('dashboard.tracking.waterSub', '1 Cup = 250 ml (Target: 3.0 L)')}</span>
              </div>
            </div>
          </div>

          {isMismatched && (
            <div className="form-error-banner" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#b91c1c', backgroundColor: '#fef2f2', padding: '0.75rem', borderRadius: '8px' }}>
              <AlertTriangle size={20} />
              <span>{t('dashboard.tracking.macroWarn', '⚠️ Calories and macros mismatch — please check item label values.')}</span>
            </div>
          )}

          {/* Water Tracking Section (250ml/cup semantics) */}
          <div className="tracker-subcard" style={{ marginBottom: '1.5rem' }}>
            <h3><Droplets size={18} /> {t('dashboard.tracking.waterTitle', 'Water Tracking')}</h3>
            <p className="admin-hint">{t('dashboard.tracking.waterHint', 'Target: 12 Cups (3.0 Liters). Tap buttons to add or remove 250ml cups.')}</p>
            <div className="water-control-row" style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '0.75rem' }}>
              <button
                type="button"
                className="switch-button"
                onClick={() => setWaterCups((prev) => Math.max(0, prev - 1))}
              >
                {t('dashboard.tracking.minusCup', '- 1 Cup (250ml)')}
              </button>
              <strong style={{ fontSize: '1.25rem' }}>{waterCups} {t('dashboard.tracking.cupsUnit', 'Cups')} ({((waterCups * 250) / 1000).toFixed(2)} L)</strong>
              <button
                type="button"
                className="primary-action compact"
                onClick={() => setWaterCups((prev) => prev + 1)}
              >
                {t('dashboard.tracking.plusCup', '+ 1 Cup (250ml)')}
              </button>
            </div>
          </div>

          {/* Meal Selections */}
          <div className="tracker-meals-box" style={{ marginBottom: '1.5rem' }}>
            <h3><Utensils size={18} /> {t('dashboard.tracking.mealsTitle', 'Reference Meals Selection')}</h3>
            <div className="meals-log-grid">
              {Object.keys(MEALS).map((mealKey) => {
                const meal = MEALS[mealKey];
                const selectedIdx = mealPicks[mealKey] ?? 0;
                return (
                  <div className="meal-log-card" key={mealKey}>
                    <strong>{meal.name}</strong>
                    <p className="admin-hint" style={{ fontSize: '0.8rem', margin: '0.25rem 0' }}>{meal.note}</p>
                    <select
                      value={selectedIdx}
                      onChange={(e) => handleMealChange(mealKey, e.target.value)}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--border-color)', backgroundColor: 'var(--surface-color)', color: 'var(--text-color)' }}
                    >
                      {meal.opts.map((opt, idx) => (
                        <option key={idx} value={idx}>
                          {opt.t} ({opt.k} kcal · {opt.p}g P · {opt.f || 0}g F · {opt.c || 0}g C)
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Extras Selection */}
          <div className="tracker-subcard" style={{ marginBottom: '1.5rem' }}>
            <h3><Plus size={18} /> {t('dashboard.tracking.extrasTitle', 'Extras & Additional Snacks')}</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '0.75rem 0' }}>
              {EXTRAS.map((extra, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="switch-button"
                  style={{ fontSize: '0.85rem' }}
                  onClick={() => addExtra(idx)}
                >
                  + {extra.t} ({extra.k} kcal)
                </button>
              ))}
            </div>

            {selectedExtras.length > 0 && (
              <div className="selected-extras-list" style={{ marginTop: '0.75rem' }}>
                <strong>{t('dashboard.tracking.addedExtras', 'Added Extras:')}</strong>
                <ul style={{ listStyle: 'none', padding: 0, marginTop: '0.5rem' }}>
                  {selectedExtras.map((extraItem, arrayIdx) => {
                    const opt = typeof extraItem === 'object' ? extraItem : getExtraOption(extraItem, customFoods);
                    return (
                      <li key={arrayIdx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0.75rem', backgroundColor: 'var(--surface-color)', borderRadius: '6px', marginBottom: '0.4rem', border: '1px solid var(--border-color)' }}>
                        <span>{opt?.t} — {opt?.k} kcal ({opt?.p}g P, {opt?.f || 0}g F, {opt?.c || 0}g C)</span>
                        <button type="button" className="icon-button danger" onClick={() => removeExtra(arrayIdx)}>
                          <Trash2 size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {/* Health & Body Metrics Tracking */}
          <div className="tracker-subcard" style={{ marginBottom: '1.5rem' }}>
            <h3><Activity size={18} /> {t('dashboard.tracking.morningMetricsTitle', 'Morning Metrics & Health Tracking')}</h3>
            <div className="wizard-form-grid compact-grid" style={{ marginTop: '0.75rem' }}>
              <label>
                {t('dashboard.tracking.morningWeight', 'Morning Weight (kg)')}
                <input
                  type="number"
                  step="0.1"
                  value={morningWeight}
                  onChange={(e) => setMorningWeight(e.target.value)}
                  placeholder={t('dashboard.tracking.morningWeightPlaceholder', 'e.g. 84.5')}
                />
              </label>
              <label>
                {t('dashboard.tracking.sleepDuration', 'Sleep Duration (Hours)')}
                <input
                  type="number"
                  step="0.5"
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder={t('dashboard.tracking.sleepDurationPlaceholder', 'e.g. 7.5')}
                />
              </label>
              <label>
                {t('dashboard.tracking.dailySteps', 'Daily Steps')}
                <input
                  type="number"
                  value={steps}
                  onChange={(e) => setSteps(e.target.value)}
                  placeholder={t('dashboard.tracking.dailyStepsPlaceholder', 'e.g. 10000')}
                />
              </label>
              <label>
                {t('dashboard.tracking.cardioSession', 'Cardio Session (Minutes)')}
                <input
                  type="number"
                  value={cardioMins}
                  onChange={(e) => setCardioMins(e.target.value)}
                  placeholder={t('dashboard.tracking.cardioSessionPlaceholder', 'e.g. 30')}
                />
              </label>
            </div>
          </div>

          {/* Workout & Daily Notes */}
          <div className="tracker-subcard" style={{ marginBottom: '1.5rem' }}>
            <h3><Dumbbell size={18} /> {t('dashboard.tracking.workoutTitle', 'Workout Execution & Notes')}</h3>
            <div style={{ marginTop: '0.75rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', marginBottom: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={workoutDone}
                  onChange={(e) => setWorkoutDone(e.target.checked)}
                />
                <strong>{t('dashboard.tracking.workoutDone', 'Workout session completed today')}</strong>
              </label>
              <label style={{ display: 'block', marginBottom: '0.75rem' }}>
                {t('dashboard.tracking.workoutNotes', 'Workout / Technique Notes')}
                <textarea
                  rows={2}
                  value={workoutNotes}
                  onChange={(e) => setWorkoutNotes(e.target.value)}
                  placeholder={t('dashboard.tracking.workoutNotesPlaceholder', 'e.g. Completed Chest & Shoulders, hit 80kg bench press for 8 reps...')}
                />
              </label>
              <label style={{ display: 'block' }}>
                {t('dashboard.tracking.generalNotes', 'General Daily Notes')}
                <textarea
                  rows={2}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder={t('dashboard.tracking.generalNotesPlaceholder', 'e.g. Energy levels felt great throughout the day, low hunger...')}
                />
              </label>
            </div>
          </div>

          <div className="wizard-actions">
            <span />
            <button className="primary-action compact" type="submit" disabled={logSaving}>
              <Save size={16} />
              {logSaving ? t('admin.uploading', 'Saving...') : t('dashboard.tracking.saveLog', 'Save Daily Log')}
            </button>
          </div>
          {logMessage && <p className="form-status" style={{ marginTop: '0.75rem' }}>{logMessage}</p>}
        </form>
      </section>
    </div>
  );
}
