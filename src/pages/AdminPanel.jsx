// Admin panel (route: /admin/*).

import { useEffect, useId, useRef, useState } from 'react';
import { Activity, Apple, ArrowLeft, BarChart3, Bot, Calendar, Check, CircleDollarSign, Droplets, FileText, Flame, Globe2, ImageUp, Info, LayoutDashboard, Lock, MessageCircle, Moon, Pencil, Plus, RotateCcw, ScanFace, Send, Shield, Sparkles, Sun, Target, Trash2, Upload, UserRound, UserCheck, Utensils, Video, X, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider.jsx';
import { addDoc, collection, db, deleteDoc, doc, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from '../firebase';
import { uploadToCloudinary } from '../cloudinary.js';
import { fallbackTransformations, packages } from '../data/content.js';
import { usePublicResults, useStorageUrl } from '../hooks/useFirestoreCollection.js';
import { createNotification, useNotifications } from '../hooks/useNotifications.js';
import enTranslations from '../i18n/en.json';
import arTranslations from '../i18n/ar.json';
import { DailyTrackerComponent } from '../components/DailyTrackerComponent.jsx';
import { SaveButton } from '../components/SaveButton.jsx';
import { addLocalDays, formatLocalDate } from '../utils/dateUtils.js';
import { formatEgp, clampPercentage, getPackageText, getPackagePrice, getPackageDurationMonths, getPackageDurationText, calcPackageDiscount, createPackageSnapshot, uploadPackageOfferImage, FOOD_CATEGORIES, toFiniteOrZero, normalizeFoodDoc, createEmptyPlanMeal, createEmptyPlanItem, normalizePlanItem, normalizePlanMeals, parseMealLines, calcPlanDayTotals, coachMetricPresets, createMetricFromPreset, normalizeChartMetric, normalizeProgressChart } from '../lib/appHelpers.jsx';
import { getSubscriptionInfo, subscriptionMillis } from '../lib/subscription.js';
import { getFreeDaysLeft, isFreePlan, isFreeWeekActive, isFreeWeekExpired } from '../lib/access.js';
import { Modal, EmMark } from '../components/shared.jsx';
import { AssignedPlanMeals, ClientFilesSection, ProgressChart } from '../components/sharedClient.jsx';
import { Plot } from '@lucasmarkes/hairline/react';

function formatSubscriptionDate(value, language) {
  const ms = subscriptionMillis(value);
  if (ms == null) return null;
  return new Date(ms).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function formatRemainingTime(period, t) {
  if (period.needsAttention) return t('admin.clientMgmt.subscriptionUndated', 'End date not recorded');
  if (period.expired) return t('admin.clientMgmt.subscriptionExpired', 'Expired');
  if (period.daysLeft === 1) return t('admin.clientMgmt.subscriptionOneDayLeft', '1 day left');
  return t('admin.clientMgmt.subscriptionDaysLeft', '{{count}} days left').replace('{{count}}', String(period.daysLeft));
}

export function DayActivityCard({ dateStr, isToday, log, meals, t, targets }) {
  const consumed = log?.consumed || {};
  const totals = log?.totals || {};
  const snap = log?.targetsSnapshot || {};
  const calTarget = snap.calories ?? targets.calories;
  const protTarget = snap.protein ?? targets.protein;
  const waterTarget = snap.waterCups ?? targets.water;
  const cal = Math.round(consumed.calories ?? totals.actualCalories ?? 0);
  const prot = Math.round(consumed.protein ?? totals.actualProtein ?? 0);
  const water = log?.waterCups ?? consumed.waterCups ?? 0;

  const completed = log?.completedItems && typeof log.completedItems === 'object' ? log.completedItems : {};
  let mealsDone = 0;
  let mealsTotal = 0;
  let drinksDone = 0;
  let drinksTotal = 0;
  (meals || []).forEach((meal) => {
    const isDrink = meal.type === 'drink';
    (meal.items || []).forEach((item) => {
      if (isDrink) drinksTotal += 1;
      else mealsTotal += 1;
      if (completed[`${meal.id}__${item.id}`]) {
        if (isDrink) drinksDone += 1;
        else mealsDone += 1;
      }
    });
  });

  const survey = log?.survey && typeof log.survey === 'object' ? log.survey : {};
  const surveyText = survey.energy != null || survey.mood || survey.hunger != null
    ? [
        survey.energy != null && survey.energy !== '' ? `${t('dashboard.tracking.surveyEnergy', 'Energy')}: ${survey.energy}/10` : null,
        survey.mood ? `${t('dashboard.tracking.surveyMood', 'Mood')}: ${t(`dashboard.tracking.moods.${survey.mood}`, survey.mood)}` : null,
        survey.hunger != null && survey.hunger !== '' ? `${t('dashboard.tracking.surveyHunger', 'Hunger')}: ${survey.hunger}/10` : null
      ].filter(Boolean).join(' · ')
    : '—';

  return (
    <article className="metric-editor">
      <div className="metric-editor-head">
        <strong>{dateStr}</strong>
        <span className="subscription-pill active">{isToday ? t('admin.dailyActivity.today', 'Today') : t('admin.dailyActivity.yesterday', 'Yesterday')}</span>
      </div>
      {!log ? (
        <p className="admin-hint">{t('admin.dailyActivity.noRecord', 'No record for this day.')}</p>
      ) : (
        <>
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><Flame size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.caloriesLabel', 'Calories')}</span>
                <strong>{cal} / {Math.round(calTarget || 0)} kcal</strong>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Utensils size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.proteinLabel', 'Protein')}</span>
                <strong>{prot} / {Math.round(protTarget || 0)} g</strong>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Droplets size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.waterLabel', 'Water')}</span>
                <strong>{water} / {waterTarget} Cups</strong>
              </div>
            </div>
          </div>
          <ul className="selected-extras-list">
            <li className="selected-extra-row"><span>{t('admin.dailyActivity.mealsDone', 'Meals completed')}: {mealsDone}/{mealsTotal}</span></li>
            <li className="selected-extra-row"><span>{t('admin.dailyActivity.drinksDone', 'Drinks completed')}: {drinksDone}/{drinksTotal}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.workoutDoneLabel', 'Workout session completed today')}: {log.workoutDone ? t('admin.confirmed', 'Confirmed') : '—'}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.sleepDuration', 'Sleep duration (hours)')}: {log.sleepHours ?? '—'} · {t('dashboard.tracking.dailySteps', 'Daily steps')}: {log.steps ?? '—'} · {t('dashboard.tracking.cardioMinutes', 'Cardio session (minutes)')}: {log.cardioMins ?? '—'}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.surveyTitle', 'Daily survey')}: {surveyText}</span></li>
          </ul>
        </>
      )}
    </article>
  );
}

export function TwoDayActivityView({ loading, meals, t, targets, today, todayStr, yesterday, yesterdayStr }) {
  if (loading) {
    return <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>;
  }
  return (
    <div className="metric-editor-list">
      <DayActivityCard dateStr={todayStr} isToday log={today} meals={meals} t={t} targets={targets} />
      <DayActivityCard dateStr={yesterdayStr} isToday={false} log={yesterday} meals={meals} t={t} targets={targets} />
    </div>
  );
}

export function FoodLibraryManager({ foods, foodForm, foodStatus, foodSaving, foodFailed, onFormChange, onSave, onCancel, onEdit, onDelete, onToggleActive, t }) {
  return (
    <section className="tool-panel wide">
      <div className="panel-title">
        <Utensils size={20} />
        <h2>{t('admin.nutritionLib.title', 'Food & meal library')}</h2>
      </div>
      <p className="admin-hint">{t('admin.nutritionLib.hint', 'Only admins manage this library. Add meals, drinks, and ingredients with quantities and macros, then reuse them inside client plans.')}</p>
      <form className="admin-form" onSubmit={onSave}>
        <div className="wizard-form-grid compact-grid">
          <label>
            {t('admin.nutritionLib.foodName', 'Food / meal name')}
            <input value={foodForm.name} onChange={(event) => onFormChange({ name: event.target.value })} placeholder={t('admin.nutritionLib.foodNamePlaceholder', 'e.g. Grilled chicken + rice')} required />
          </label>
          <label>
            {t('admin.nutritionLib.category', 'Category')}
            <select value={foodForm.category} onChange={(event) => onFormChange({ category: event.target.value })}>
              {FOOD_CATEGORIES.map((category) => (
                <option key={category} value={category}>{t(`admin.nutritionLib.categories.${category}`, category)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('admin.nutritionLib.quantity', 'Quantity')}
            <input value={foodForm.quantity} onChange={(event) => onFormChange({ quantity: event.target.value })} placeholder="150" inputMode="decimal" />
          </label>
          <label>
            {t('admin.nutritionLib.unit', 'Unit')}
            <input value={foodForm.unit} onChange={(event) => onFormChange({ unit: event.target.value })} placeholder={t('admin.nutritionLib.unitPlaceholder', 'g / ml / cup')} />
          </label>
          <label>
            {t('admin.nutritionLib.calories', 'Calories (kcal)')}
            <input type="number" min="0" step="1" value={foodForm.calories} onChange={(event) => onFormChange({ calories: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.protein', 'Protein (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.protein} onChange={(event) => onFormChange({ protein: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.carbs', 'Carbs (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.carbs} onChange={(event) => onFormChange({ carbs: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.fats', 'Fats (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.fats} onChange={(event) => onFormChange({ fats: event.target.value })} />
          </label>
        </div>
        <label>
          {t('admin.nutritionLib.ingredients', 'Ingredients')}
          <textarea rows={2} value={foodForm.ingredients} onChange={(event) => onFormChange({ ingredients: event.target.value })} placeholder={t('admin.nutritionLib.ingredientsPlaceholder', 'e.g. 150g chicken breast, 200g cooked rice, salad')} />
        </label>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={foodForm.isActive !== false}
            onChange={(event) => onFormChange({ isActive: event.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.nutritionLib.isActive', 'Available for client plans')}</span>
        </label>
        <div className="result-slot-actions">
          <SaveButton
            saving={foodSaving}
            failed={foodFailed}
            idleText={foodForm.id ? t('admin.save', 'Save') : t('admin.nutritionLib.addFood', 'Add food')}
            savedText={t('admin.savedLabel', 'Saved')}
          />
          {foodForm.id && (
            <button className="switch-button" type="button" onClick={onCancel}>
              <X size={16} />
              {t('admin.cancel', 'Cancel')}
            </button>
          )}
        </div>
        {foodStatus && <p className="form-status">{foodStatus}</p>}
      </form>
      {foods.length === 0 ? (
        <p className="admin-hint">{t('admin.nutritionLib.empty', 'No foods yet. Add the first meal or drink above.')}</p>
      ) : (
        <div className="client-list">
          {foods.map((food) => (
            <div className="client-row" key={food.id}>
              <div>
                <strong>{food.name}</strong>
                <p className="client-email-sub">{food.category}{[food.quantity, food.unit].filter(Boolean).length > 0 ? ` · ${[food.quantity, food.unit].filter(Boolean).join(' ')}` : ''}</p>
                <span>{Math.round(food.calories)} kcal · {Math.round(food.protein)}g P · {Math.round(food.carbs)}g C · {Math.round(food.fats)}g F{food.isActive === false ? ` · ${t('admin.status.paused', 'Paused')}` : ''}</span>
                {food.ingredients && <p className="admin-hint">{food.ingredients}</p>}
              </div>
              <div className="reservation-actions">
                <button
                  className="switch-button"
                  type="button"
                  onClick={() => onToggleActive(food)}
                  title={food.isActive === false ? t('admin.nutritionLib.enableTitle', 'Enable for client plans') : t('admin.nutritionLib.disableTitle', 'Disable for client plans')}
                >
                  {food.isActive === false ? t('admin.nutritionLib.enable', 'Enable') : t('admin.nutritionLib.disable', 'Disable')}
                </button>
                <button className="switch-button" type="button" onClick={() => onEdit(food)}>{t('admin.edit', 'Edit')}</button>
                <button className="icon-button danger" type="button" onClick={() => onDelete(food)} title={t('admin.remove', 'Remove')}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function MealLinesBox({ foods, mealId, t, onAddItems }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');

  function run() {
    const parsed = parseMealLines(text, foods);
    if (parsed.length === 0) {
      setStatus(t('admin.nutritionPlan.linesEmpty', 'Write at least one item first.'));
      return;
    }
    const count = onAddItems(mealId, parsed);
    if (count > 0) {
      setText('');
      setStatus(`${count} — ${t('admin.nutritionPlan.linesAdded', 'items added below. Review, then save the plan.')}`);
    } else {
      setStatus(t('admin.nutritionPlan.linesEmpty', 'Write at least one item first.'));
    }
  }

  return (
    <div className="meal-paste-box">
      <p className="admin-hint">{t('admin.nutritionPlan.mealLinesHint', 'One item per line: name | calories | protein | carbs | fats. Name alone is enough when the food is in the library — values fill in automatically.')}</p>
      <textarea
        rows={3}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setStatus('');
        }}
        placeholder={t('admin.nutritionPlan.mealLinesPlaceholder', '2 بيضة مسلوقة | 140 | 12\n100 جم فول | 110 | 8 | 15 | 5\nموزة')}
      />
      <div className="result-slot-actions">
        <button className="switch-button" type="button" onClick={run}>
          <Plus size={16} />
          {t('admin.nutritionPlan.addLinesItems', 'Add lines as items')}
        </button>
      </div>
      {status && <p className="form-status">{status}</p>}
    </div>
  );
}

export function PlanMealBuilder({ foods, meals, onAddMeal, onUpdateMeal, onRemoveMeal, onAddItem, onAddLibraryItem, onAddItemsFromLines, onUpdateItem, onRemoveItem, t }) {
  const dayTotals = calcPlanDayTotals(meals || []);
  return (
    <div className="metric-editor-list">
      <div className="result-slot-actions">
        <button className="switch-button" type="button" onClick={onAddMeal}>
          <Plus size={16} />
          {t('admin.nutritionPlan.addMeal', 'Add meal / drink')}
        </button>
        <span className="admin-hint">{t('admin.nutritionPlan.dayTotals', 'Day totals')}: {Math.round(dayTotals.calories)} kcal · {Math.round(dayTotals.protein)}g P · {Math.round(dayTotals.carbs)}g C · {Math.round(dayTotals.fats)}g F</span>
      </div>
      {(meals || []).length === 0 && (
        <p className="admin-hint">{t('admin.nutritionPlan.empty', 'No meals prepared yet. Add breakfast, lunch, dinner, snacks, and drinks in advance.')}</p>
      )}
      {(meals || []).map((meal, mealIndex) => (
        <article className="metric-editor" key={meal.id || mealIndex}>
          <div className="metric-editor-head">
            <strong>{meal.title || `${t('admin.nutritionPlan.mealFallback', 'Meal')} ${mealIndex + 1}`}</strong>
            <button className="icon-button danger" type="button" onClick={() => onRemoveMeal(meal.id)} title={t('admin.remove', 'Remove')}>
              <X size={16} />
            </button>
          </div>
          <div className="metric-editor-fields">
            <label>
              {t('admin.nutritionPlan.mealTitle', 'Meal title')}
              <input value={meal.title} onChange={(event) => onUpdateMeal(meal.id, { title: event.target.value })} placeholder={t('admin.nutritionPlan.mealTitlePlaceholder', 'e.g. Breakfast, Post-workout drink')} />
            </label>
            <label>
              {t('admin.nutritionPlan.mealType', 'Type')}
              <select value={meal.type} onChange={(event) => onUpdateMeal(meal.id, { type: event.target.value })}>
                <option value="meal">{t('dashboard.nutrition.mealLabel', 'Meal')}</option>
                <option value="drink">{t('dashboard.nutrition.drinkLabel', 'Drink')}</option>
              </select>
            </label>
            <label>
              {t('admin.nutritionPlan.mealNotes', 'Notes')}
              <input value={meal.notes} onChange={(event) => onUpdateMeal(meal.id, { notes: event.target.value })} placeholder={t('admin.nutritionPlan.mealNotesPlaceholder', 'Timing, preparation, alternatives')} />
            </label>
          </div>
          <MealLinesBox mealId={meal.id} foods={foods} t={t} onAddItems={onAddItemsFromLines} />
          <div className="chart-points">
            {(meal.items || []).map((item) => (
              <div className="chart-point-row multi" key={item.id}>
                <span className="chart-point-index">{(meal.items || []).indexOf(item) + 1}</span>
                {item.estimated ? (
                  <span className="ai-estimate-badge" title={t('admin.nutritionPlan.estimatedTitle', 'AI-estimated values — please review')}>AI</span>
                ) : null}
                <input aria-label={t('admin.nutritionLib.foodName', 'Food / meal name')} placeholder={t('admin.nutritionLib.foodName', 'Food / meal name')} value={item.name} onChange={(event) => onUpdateItem(meal.id, item.id, { name: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.quantity', 'Quantity')} placeholder={t('admin.nutritionLib.quantity', 'Quantity')} value={item.quantity} onChange={(event) => onUpdateItem(meal.id, item.id, { quantity: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.unit', 'Unit')} placeholder={t('admin.nutritionLib.unit', 'Unit')} value={item.unit} onChange={(event) => onUpdateItem(meal.id, item.id, { unit: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.calories', 'Calories (kcal)')} placeholder="kcal" type="number" min="0" value={item.calories} onChange={(event) => onUpdateItem(meal.id, item.id, { calories: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.protein', 'Protein (g)')} placeholder="P" type="number" min="0" value={item.protein} onChange={(event) => onUpdateItem(meal.id, item.id, { protein: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.carbs', 'Carbs (g)')} placeholder="C" type="number" min="0" value={item.carbs} onChange={(event) => onUpdateItem(meal.id, item.id, { carbs: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.fats', 'Fats (g)')} placeholder="F" type="number" min="0" value={item.fats} onChange={(event) => onUpdateItem(meal.id, item.id, { fats: event.target.value })} />
                <button className="icon-button danger" type="button" onClick={() => onRemoveItem(meal.id, item.id)}>
                  <X size={16} />
                </button>
              </div>
            ))}
            <div className="result-slot-actions">
              <button className="switch-button" type="button" onClick={() => onAddItem(meal.id)}>
                <Plus size={16} />
                {t('admin.nutritionPlan.addItem', 'Add custom item')}
              </button>
              {foods.length > 0 && (
                <label className="admin-hint">
                  {t('admin.nutritionPlan.addFromLibrary', 'Add from library')}
                  <select value="" onChange={(event) => { const selected = foods.find((food) => food.id === event.target.value); if (selected) onAddLibraryItem(meal.id, selected); event.target.value = ''; }}>
                    <option value="">{t('admin.selectFood', 'Select food...')}</option>
                    {foods.filter((food) => food.isActive !== false).map((food) => (
                      <option key={food.id} value={food.id}>{food.name} — {Math.round(food.calories)} kcal</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function PackageEditor({ form, language, onPatch, onSave, onSelectPackage, overrides, packages, saveDisabled, saving, failed, status, t }) {
  return (
    <form className="admin-form" onSubmit={onSave}>
      <label>
        {t('admin.selectPackage')}
        <select value={form.id} onChange={(event) => onSelectPackage(event.target.value)}>
          {packages.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {getPackageText(t, pkg.id, overrides, language).name}
            </option>
          ))}
        </select>
      </label>
      <div className="admin-form-section">
        <h3>{t('admin.packageBasicsTitle', 'Package basics')}</h3>
        <div className="metric-editor-fields">
          <label>
            {t('admin.packageDurationMonthsLabel', 'Duration (months)')}
            <input
              type="number"
              min={1}
              value={form.durationMonths}
              onChange={(event) => onPatch({ durationMonths: event.target.value })}
            />
          </label>
          <label>
            {t('admin.nameEnLabel')}
            <input value={form.enName} onChange={(event) => onPatch({ enName: event.target.value })} />
          </label>
          <label>
            {t('admin.nameArLabel')}
            <input value={form.arName} onChange={(event) => onPatch({ arName: event.target.value })} />
          </label>
        </div>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => onPatch({ isActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.packageActiveLabel', 'Package is active and visible on the public website')}</span>
        </label>
      </div>

      <div className="admin-form-section">
        <h3>{t('admin.packagePricingTitle', 'Pricing and discount')}</h3>
        <div className="metric-editor-fields">
          <label>
            {t('admin.priceLabel')}
            <input type="number" value={form.price} onChange={(event) => onPatch({ price: event.target.value })} />
          </label>
          <label>
            {t('admin.originalPriceLabel')}
            <input type="number" value={form.originalPrice} onChange={(event) => onPatch({ originalPrice: event.target.value })} />
          </label>
        </div>

        <div className="discount-indicator-card">
          <div>
            <span style={{ fontSize: '0.82rem', color: 'var(--muted)', display: 'block' }}>
              {t('admin.packageDiscountLabel', 'Calculated Discount Percentage')}
            </span>
            <strong className="discount-value">{calcPackageDiscount(form.originalPrice, form.price, form.isManualDiscount, form.manualDiscount)}% OFF</strong>
          </div>
          <span className={`status-badge ${form.isManualDiscount ? 'manual' : 'auto'}`}>
            {form.isManualDiscount
              ? t('admin.manualOverride', 'Manual Override')
              : t('admin.automaticCalc', 'Automatic')}
          </span>
        </div>

        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.isManualDiscount}
            onChange={(e) => onPatch({ isManualDiscount: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.enableManualDiscount', 'Override calculated discount percentage manually')}</span>
        </label>

        {form.isManualDiscount && (
          <label>
            {t('admin.manualDiscountLabel', 'Custom Discount Percentage (0 - 100%)')}
            <input
              type="number"
              min={0}
              max={100}
              value={form.manualDiscount}
              onChange={(e) => onPatch({ manualDiscount: e.target.value })}
              placeholder="e.g. 25"
            />
          </label>
        )}
      </div>

      <details className="admin-disclosure">
        <summary>{t('admin.packagePromotionTitle', 'Promotional offer')}</summary>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.promoActive}
            onChange={(e) => onPatch({ promoActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.promoActiveLabel', 'Promotion is active')}</span>
        </label>
        <div className="metric-editor-fields">
          <label>
            {t('admin.promoDiscountLabel', 'Promotion discount (%)')}
            <input type="number" min={0} max={100} value={form.promoDiscount} onChange={(event) => onPatch({ promoDiscount: event.target.value })} />
          </label>
          <label>
            {t('admin.promoStartDateLabel', 'Start date (optional)')}
            <input type="date" value={form.promoStartDate} onChange={(event) => onPatch({ promoStartDate: event.target.value })} />
          </label>
          <label>
            {t('admin.promoEndDateLabel', 'End date (optional)')}
            <input type="date" value={form.promoEndDate} onChange={(event) => onPatch({ promoEndDate: event.target.value })} />
          </label>
          <label>
            {t('admin.promoMaxSubscribersLabel', 'Maximum subscribers (optional)')}
            <input type="number" min={1} value={form.promoMaxSubscribers} onChange={(event) => onPatch({ promoMaxSubscribers: event.target.value })} />
          </label>
          <label>
            {t('admin.promoSubscriberCountLabel', 'Confirmed subscribers')}
            <input type="number" min={0} value={form.promoSubscriberCount} onChange={(event) => onPatch({ promoSubscriberCount: event.target.value })} />
          </label>
        </div>
        <p className="admin-hint">{t('admin.promoLimitHint', 'If both an end date and subscriber limit are set, the offer stops when either one is reached.')}</p>
      </details>

      <details className="admin-disclosure">
        <summary>{t('admin.friendsOfferTitle', 'Friends offer')}</summary>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.friendsOfferActive}
            onChange={(e) => onPatch({ friendsOfferActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.friendsOfferActiveLabel', 'Friends offer is active')}</span>
        </label>
        <div className="metric-editor-fields">
          <label>
            {t('admin.friendsCountLabel', 'Friends subscribing together')}
            <input type="number" min={2} value={form.friendsCount} onChange={(event) => onPatch({ friendsCount: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsDiscountLabel', 'Friends discount (%)')}
            <input type="number" min={0} max={100} value={form.friendsDiscount} onChange={(event) => onPatch({ friendsDiscount: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsStartDateLabel', 'Friends offer start date (optional)')}
            <input type="date" value={form.friendsStartDate} onChange={(event) => onPatch({ friendsStartDate: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsEndDateLabel', 'Friends offer end date (optional)')}
            <input type="date" value={form.friendsEndDate} onChange={(event) => onPatch({ friendsEndDate: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsGiftLabel', 'Gift text')}
            <input value={form.friendsGiftText} onChange={(event) => onPatch({ friendsGiftText: event.target.value })} placeholder={t('admin.friendsGiftPlaceholder', 'e.g. T-shirt gift')} />
          </label>
          <label>
            {t('admin.tshirtImageLabel', 'T-shirt image')} ({t('admin.optionalLabel', 'optional')})
            <input
              key={form.friendsTshirtImageUrl || 'empty'}
              type="file"
              accept="image/*"
              onChange={(event) => onPatch({ friendsTshirtImageFile: event.target.files?.[0] || null })}
            />
          </label>
        </div>
        {form.friendsTshirtImageUrl && (
          <div className="offer-image-preview">
            <img src={form.friendsTshirtImageUrl} alt={t('admin.tshirtImageLabel', 'T-shirt image')} loading="lazy" decoding="async" />
            <span>{t('admin.currentTshirtImage', 'Current T-shirt image')}</span>
            <button
              className="icon-button danger"
              type="button"
              onClick={() => onPatch({ friendsTshirtImageUrl: '', friendsTshirtImageFile: null })}
              title={t('admin.removeTshirtImage', 'Remove image')}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )}
      </details>

      <SaveButton
        saving={saving || Boolean(saveDisabled)}
        failed={failed}
        idleText={t('admin.save', 'Save')}
        savedText={t('admin.savedLabel', 'Saved')}
        disabled={Boolean(saveDisabled)}
      />
      {status && <p className="form-status">{status}</p>}
    </form>
  );
}

const RESERVATION_SNAPSHOT_FIELDS = ['packageId', 'durationMonths', 'originalPrice', 'paidPrice'];

// Canonical reservation pricing always comes from /packages + admin overrides.
// reservation.pricingSnapshot is client-written at checkout time, so it must
// never drive money. It is accepted for display only when it agrees with the
// canonical values (legacy documents written before pricing was hardened).
function getCanonicalReservationSnapshot(reservation, packageList, overrides, t, language) {
  const list = packageList || packages;
  const pkg = list.find((item) => item.id === reservation?.packageId);
  if (!pkg) return null;
  return createPackageSnapshot(pkg, overrides, t, language);
}

function snapshotValueMatches(a, b) {
  const aMissing = a === null || a === undefined;
  const bMissing = b === null || b === undefined;
  if (aMissing || bMissing) return aMissing && bMissing;
  const numA = Number(a);
  const numB = Number(b);
  if (Number.isFinite(numA) && Number.isFinite(numB)) return numA === numB;
  return String(a) === String(b);
}

function legacySnapshotMatchesCanonical(legacy, canonical) {
  if (!legacy || !canonical) return false;
  return RESERVATION_SNAPSHOT_FIELDS.every((field) => snapshotValueMatches(legacy[field], canonical[field]));
}

export function ReservationRow({ language, reservation, overrides, packages: packageList, t, onConfirm, onDelete, onReject }) {
  const receiptUrl = useStorageUrl(reservation.receiptPath);
  // Render the canonical package price, never the client-supplied snapshot.
  // Unknown packages (legacy rows) fall back to the stored snapshot for display.
  const canonicalSnapshot = getCanonicalReservationSnapshot(reservation, packageList, overrides, t, language);
  const snapshot = canonicalSnapshot || reservation.pricingSnapshot;
  const [customizing, setCustomizing] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [customNote, setCustomNote] = useState('');
  return (
    <article className="client-row reservation-row">
      <div>
        <strong>{reservation.name || t('admin.unknownClient')}</strong>
        <span>
          {reservation.packageId} · {t(`checkout.methods.${reservation.paymentMethod}`, reservation.paymentMethod)}
        </span>
        {snapshot && (
          <span className="reservation-price-snapshot">
            {snapshot.packageName || reservation.packageId} · {getPackageDurationText(snapshot.durationMonths || 1, t)} · {formatEgp(snapshot.paidPrice || 0, language)}
            {snapshot.discountPercentage != null ? ` · ${snapshot.discountPercentage}% ${t('packages.off', 'OFF')}` : ''}
          </span>
        )}
        {snapshot?.appliedOffer?.label && <span className="reservation-offer-note">{snapshot.appliedOffer.label}</span>}
        {reservation.isRenewal ? <span className="status-badge manual">{t('admin.renewalBadge', 'Renewal')}</span> : null}
        {reservation.notes && <p className="reservation-notes">{reservation.notes}</p>}
        {receiptUrl ? (
          <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="receipt-thumb-link">
            <img src={receiptUrl} alt={t('admin.receipt')} className="receipt-thumb" loading="lazy" decoding="async" />
            <span>{t('admin.viewReceipt')}</span>
          </a>
        ) : (
          <span className="no-receipt">{t('admin.noReceipt')}</span>
        )}
        {!reservation.userId && <span className="no-account-hint">{t('admin.noAccountLinked')}</span>}
      </div>
      <div className="reservation-actions">
        <span className={`subscription-pill ${reservation.status === 'confirmed' ? 'active' : reservation.status === 'rejected' ? 'rejected' : ''}`}>
          {reservation.status === 'confirmed'
            ? t('admin.confirmed')
            : reservation.status === 'rejected'
            ? t('admin.rejected')
            : t('admin.pending')}
        </span>
        {reservation.contact && (
          <a
            className="icon-button"
            href={`https://wa.me/${reservation.contact.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={16} />
          </a>
        )}
        {reservation.status !== 'confirmed' && (
          <button className="icon-button" type="button" onClick={() => { setCustomAmount(snapshot?.paidPrice ?? ''); setCustomNote(''); setCustomizing((open) => !open); }} title={t('admin.customAmountTitle', 'Set custom amount')}>
            <Pencil size={16} />
          </button>
        )}
        {reservation.status !== 'confirmed' && (
          <button type="button" onClick={() => onConfirm(reservation)} title={t('admin.confirm')}>
            <Check size={16} />
          </button>
        )}
        {reservation.status !== 'rejected' && (
          <button className="icon-button danger" type="button" onClick={() => onReject(reservation)} title={t('admin.reject')}>
            <X size={16} />
          </button>
        )}
        <button className="icon-button danger" type="button" onClick={() => onDelete(reservation)} title={t('admin.deleteReservation')}>
          <Trash2 size={16} />
        </button>
      </div>
      {customizing && reservation.status !== 'confirmed' && (
        <div className="admin-form reservation-custom">
          <label>
            {t('admin.customAmountLabel', 'Custom amount (EGP)')}
            <input type="number" min={0} value={customAmount} onChange={(event) => setCustomAmount(event.target.value)} placeholder={snapshot?.paidPrice != null ? String(snapshot.paidPrice) : ''} />
          </label>
          <label>
            {t('admin.customNoteLabel', 'Note (optional)')}
            <input value={customNote} onChange={(event) => setCustomNote(event.target.value)} placeholder={t('admin.customNotePlaceholder', 'e.g. Renewal offer')} />
          </label>
          <p className="admin-hint">{t('admin.customAmountHint', 'Leave empty to confirm with the package price.')}</p>
          <div className="result-slot-actions">
            <button className="primary-action compact" type="button" onClick={() => { onConfirm(reservation, { customAmount, customNote }); setCustomizing(false); }}>
              {t('admin.confirmCustom', 'Confirm with this amount')}
            </button>
            <button className="text-button" type="button" onClick={() => setCustomizing(false)}>
              {t('admin.cancel', 'Cancel')}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export function FaceCoverRing({ svgRef }) {
  const arcId = useId();
  return (
    <svg
      ref={svgRef}
      className="facecover-ring-svg"
      xmlns="http://www.w3.org/2000/svg"
      width="200"
      height="200"
      viewBox="0 0 200 200"
      role="img"
      aria-hidden="true"
    >
      <circle cx="100" cy="100" r="94" fill="none" stroke="#c9a227" strokeWidth="6" />
      <circle cx="100" cy="100" r="82" fill="none" stroke="#c9a227" strokeWidth="1.5" opacity="0.8" />
      <defs>
        <path id={arcId} d="M100,100 m-68,0 a68,68 0 1,1 136,0 a68,68 0 1,1 -136,0" fill="none" />
      </defs>
      <text fontFamily="Georgia, 'Times New Roman', serif" fontWeight="bold" fontSize="13" letterSpacing="2" fill="#c9a227">
        <textPath href={`#${arcId}`}>ELEVATE • WITH MALEK • ELEVATE • WITH MALEK •</textPath>
      </text>
    </svg>
  );
}

export function loadSvgImage(svgText) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('badge'));
    };
    img.src = url;
  });
}

export function FaceCoverTool({ onApply, t }) {
  const [photoUrl, setPhotoUrl] = useState(null);
  const [pos, setPos] = useState({ x: 0.5, y: 0.3 });
  const [size, setSize] = useState(0.34);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const frameRef = useRef(null);
  const markRef = useRef(null);
  const logoWrapRef = useRef(null);
  const imgRef = useRef(null);
  const draggingRef = useRef(false);
  const fileInputRef = useRef(null);

  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  function handleFile(file) {
    if (!file) return;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const url = URL.createObjectURL(file);
    const loader = new Image();
    loader.onload = () => {
      imgRef.current = loader;
      setPhotoUrl(url);
      setPos({ x: 0.5, y: 0.3 });
      setStatus('');
    };
    loader.src = url;
  }

  function posFromEvent(event) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = Math.min(0.98, Math.max(0.02, (event.clientX - rect.left) / rect.width));
    const y = Math.min(0.98, Math.max(0.02, (event.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function bake(slot) {
    const img = imgRef.current;
    if (!img || busy) {
      setStatus(t('admin.faceCover.needPhoto', 'Load a photo first.'));
      return;
    }
    setBusy(true);
    setStatus(t('admin.faceCover.working', 'Processing…'));
    const fail = (err) => {
      setBusy(false);
      setStatus(`${t('admin.saveFailed', 'Save failed.')} ${err?.message || ''}`.trim());
    };
    let badgeSvg;
    let logoSvg;
    try {
      if (!markRef.current) throw new Error('badge');
      badgeSvg = new XMLSerializer().serializeToString(markRef.current);
      const logoNode = logoWrapRef.current?.querySelector('svg')?.cloneNode(true);
      if (!logoNode) throw new Error('logo');
      logoNode.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      logoNode.setAttribute('width', '394');
      logoNode.setAttribute('height', '320');
      logoSvg = new XMLSerializer().serializeToString(logoNode);
    } catch (err) {
      fail(err);
      return;
    }
    Promise.all([loadSvgImage(badgeSvg), loadSvgImage(logoSvg)])
      .then(([badge, logo]) => {
        try {
          const MAX = 1600;
          const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const W = Math.round(img.naturalWidth * scale);
          const H = Math.round(img.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, W, H);
          const cx = pos.x * W;
          const cy = pos.y * H;
          // Solid brand-teal disc: fully opaque, hides the face completely.
          const d = size * W;
          const r = d / 2;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = '#123c3a';
          ctx.fill();
          ctx.restore();
          // Brand ring + real logo on top.
          ctx.drawImage(badge.img, cx - r, cy - r, d, d);
          const lw = d * 0.52;
          const lh = (lw * 320) / 394;
          ctx.drawImage(logo.img, cx - lw / 2, cy - lh / 2, lw, lh);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(badge.url);
              URL.revokeObjectURL(logo.url);
              setBusy(false);
              if (!blob) {
                setStatus(t('admin.saveFailed', 'Save failed.'));
                return;
              }
              onApply(slot, new File([blob], `elevate-facecover-${Date.now()}.jpg`, { type: 'image/jpeg' }));
              setStatus(t('admin.faceCover.applied', 'Cover applied — press Save on this result slot.'));
            },
            'image/jpeg',
            0.9
          );
        } catch (err) {
          URL.revokeObjectURL(badge.url);
          URL.revokeObjectURL(logo.url);
          fail(err);
        }
      })
      .catch(fail);
  }

  return (
    <div className="facecover-tool">
      <p className="admin-hint">{t('admin.faceCover.hint')}</p>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="visually-hidden"
        onChange={(event) => handleFile(event.target.files?.[0] || null)}
      />
      {!photoUrl ? (
        <button className="switch-button" type="button" onClick={() => fileInputRef.current?.click()}>
          <Upload size={16} />
          {t('admin.faceCover.upload', 'Load a photo')}
        </button>
      ) : (
        <>
          <div
            ref={frameRef}
            className="facecover-frame"
            onPointerDown={(event) => {
              draggingRef.current = true;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              const next = posFromEvent(event);
              if (next) setPos(next);
            }}
            onPointerMove={(event) => {
              if (!draggingRef.current) return;
              const next = posFromEvent(event);
              if (next) setPos(next);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          >
            <img src={photoUrl} alt="" draggable={false} />
            <div
              className="facecover-mark"
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${size * 100}%` }}
            >
              <div className="facecover-disc" />
              <FaceCoverRing svgRef={markRef} />
              <div className="facecover-logo">
                <EmMark />
              </div>
            </div>
          </div>
          <div ref={logoWrapRef} style={{ display: 'none' }} aria-hidden="true">
            <EmMark />
          </div>
          <p className="admin-hint">{t('admin.faceCover.dragHint', 'Drag the badge onto the face. It fully covers it.')}</p>
          <label className="facecover-size">
            {t('admin.faceCover.size', 'Badge size')}
            <input
              type="range"
              min="0.15"
              max="0.6"
              step="0.01"
              value={size}
              onChange={(event) => setSize(Number(event.target.value))}
            />
          </label>
          <div className="facecover-row">
            <button className="switch-button" type="button" disabled={busy} onClick={() => bake('before')}>
              {t('admin.faceCover.useBefore', 'Use as before photo')}
            </button>
            <button className="switch-button" type="button" disabled={busy} onClick={() => bake('after')}>
              {t('admin.faceCover.useAfter', 'Use as after photo')}
            </button>
            <button
              className="icon-button"
              type="button"
              title={t('admin.faceCover.changePhoto', 'Change photo')}
              onClick={() => fileInputRef.current?.click()}
            >
              <RotateCcw size={16} />
            </button>
          </div>
          {status ? <p className="admin-hint">{status}</p> : null}
        </>
      )}
    </div>
  );
}

export function TrendBadge({ current, previous, t }) {
  const label = t('admin.overview.vsPrior30d', 'vs prior 30 days');
  if (!previous) {
    if (!current) return null;
    return (
      <span className="trend-badge trend-up" title={label}>
        <TrendingUp size={14} />+{current} {t('admin.overview.trendNew', 'new')}
      </span>
    );
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) {
    return (
      <span className="trend-badge trend-flat" title={label}>
        <Minus size={14} />
        0%
      </span>
    );
  }
  const up = pct > 0;
  return (
    <span className={`trend-badge ${up ? 'trend-up' : 'trend-down'}`} title={label}>
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
      {up ? '+' : ''}
      {pct}%
    </span>
  );
}

export function ResultSlotEditor({ form, index, live, onChange, onClear, onSave, t, uploading }) {
  const beforeUrl = useStorageUrl(live?.beforePath || live?.beforeUrl);
  const afterUrl = useStorageUrl(live?.afterPath || live?.afterUrl);

  return (
    <div className="result-slot">
      <p className="result-slot-title">
        {t('admin.resultSlot')} {index + 1}
      </p>
      <div className="result-slot-previews">
        <div className="result-slot-preview">
          {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} loading="lazy" decoding="async" /> : <span>{t('gallery.before')}</span>}
        </div>
        <div className="result-slot-preview">
          {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} loading="lazy" decoding="async" /> : <span>{t('gallery.after')}</span>}
        </div>
      </div>
      <label>
        {t('admin.before')}
        <input type="file" accept="image/*" onChange={(event) => onChange({ before: event.target.files?.[0] || null })} />
      </label>
      <label>
        {t('admin.after')}
        <input type="file" accept="image/*" onChange={(event) => onChange({ after: event.target.files?.[0] || null })} />
      </label>
      <label>
        {t('admin.caption')}
        <textarea
          placeholder={t('admin.captionPlaceholder')}
          value={form.caption}
          onChange={(event) => onChange({ caption: event.target.value })}
        />
      </label>
      <details className="facecover-details">
        <summary>
          <ScanFace size={16} />
          {t('admin.faceCover.title', 'Elevate face cover')}
        </summary>
        <FaceCoverTool t={t} onApply={(slot, file) => onChange({ [slot]: file })} />
      </details>
      <div className="result-slot-actions">
        <button className="primary-action compact" type="button" onClick={onSave} disabled={uploading}>
          <Upload size={18} />
          {uploading ? t('admin.uploading') : t('admin.save')}
        </button>
        <button className="icon-button danger" type="button" onClick={onClear} title={t('admin.clearSlot')}>
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

export function ClientSubscriptionDetailSection({ clientObj, db, language, overrides, setClients, t, user }) {
  const currentPackageId = clientObj.packageId || 'momentum';
  const [selectedNewPackage, setSelectedNewPackage] = useState(currentPackageId);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');
  // Free-week admin controls. These never touch payment/subscription fields.
  const [selectedNewPlan, setSelectedNewPlan] = useState(isFreePlan(clientObj) ? 'free' : 'paid');
  const [planUpdating, setPlanUpdating] = useState(false);
  const [planStatus, setPlanStatus] = useState('');

  const isFree = isFreePlan(clientObj);
  const freeDaysLeft = getFreeDaysLeft(clientObj);
  const purchaseSnapshot = clientObj.purchaseSnapshot || null;
  const purchasedPkgId = purchaseSnapshot?.packageId || clientObj.purchasedPackageId || currentPackageId;
  const purchasedBasePkg = packages.find((pkg) => pkg.id === purchasedPkgId) || packages[1];
  const purchasedPkgText = purchaseSnapshot?.packageName
    ? { name: purchaseSnapshot.packageName }
    : clientObj.purchasedPackageName
    ? { name: clientObj.purchasedPackageName }
    : getPackageText(t, purchasedPkgId, {}, language);
  const purchasedDurationMonths =
    purchaseSnapshot?.durationMonths || clientObj.purchasedPackageDurationMonths || purchasedBasePkg.durationMonths || 1;
  const purchasedOriginalPrice = purchaseSnapshot?.originalPrice ?? clientObj.purchasedOriginalPrice;
  const purchasedPaidPrice = purchaseSnapshot?.paidPrice ?? clientObj.paidAmount;
  const purchasedDiscount = purchaseSnapshot?.discountPercentage ?? clientObj.purchaseDiscount;
  const appliedOffer = purchaseSnapshot?.appliedOffer || clientObj.appliedOffer || null;
  const activePkgText = getPackageText(t, currentPackageId, overrides, language);
  const targetPkgText = getPackageText(t, selectedNewPackage, overrides, language);
  const subscriptionDateValue = purchaseSnapshot?.subscriptionDate || clientObj.purchasedAt || clientObj.createdAt;
  const subscriptionPeriod = getSubscriptionInfo(clientObj);
  const endDateStr = formatSubscriptionDate(subscriptionPeriod.endMs, language);

  const purchasedDateStr = subscriptionDateValue?.seconds
    ? new Date(subscriptionDateValue.seconds * 1000).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : typeof subscriptionDateValue === 'string'
    ? new Date(`${subscriptionDateValue}T00:00:00`).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : null;

  async function handleApplyPackageChange() {
    if (!db || !clientObj.id || updating) return;
    setUpdating(true);
    setUpdateStatus('');
    try {
      const userRef = doc(db, 'users', clientObj.id);
      const updates = {
        packageId: selectedNewPackage,
        packageChangedAt: serverTimestamp(),
        packageChangedBy: user?.uid || 'admin',
        updatedAt: serverTimestamp()
      };

      await updateDoc(userRef, updates);
      setClients((prev) =>
        prev.map((c) => (c.id === clientObj.id ? { ...c, ...updates, packageId: selectedNewPackage } : c))
      );
      setUpdateStatus(t('admin.clientMgmt.packageChangeSuccess', 'Active package successfully changed.'));
      setShowConfirmModal(false);
    } catch (err) {
      console.error('Failed to change active package:', err);
      setUpdateStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setUpdating(false);
    }
  }

  async function handleSetPlan() {
    if (!db || !clientObj.id || planUpdating) return;
    if (selectedNewPlan === (isFree ? 'free' : 'paid')) return;
    setPlanUpdating(true);
    setPlanStatus('');
    try {
      const now = Date.now();
      const updates = {
        plan: selectedNewPlan,
        planChangedAt: serverTimestamp(),
        planChangedBy: user?.uid || 'admin',
        updatedAt: serverTimestamp()
      };
      if (selectedNewPlan === 'free') {
        updates.freeStartedAt = new Date(now);
        updates.freeEndsAt = new Date(now + 7 * 24 * 60 * 60 * 1000);
      } else {
        // Keep the old timestamps as history (the one-week limit still holds),
        // but stop any active free access immediately.
        updates.freeEndsAt = serverTimestamp();
      }
      await updateDoc(doc(db, 'users', clientObj.id), updates);
      setClients((prev) => prev.map((c) => (c.id === clientObj.id
        ? { ...c, ...updates, freeEndsAt: updates.freeEndsAt instanceof Date ? updates.freeEndsAt : new Date() }
        : c)));
      setPlanStatus(t('admin.clientMgmt.planChangeSuccess', 'Plan updated. Payment and subscription records were not changed.'));
    } catch (err) {
      console.error('Failed to change plan:', err);
      setPlanStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setPlanUpdating(false);
    }
  }

  async function handleExtendFreeWeek(days) {
    if (!db || !clientObj.id || planUpdating) return;
    setPlanUpdating(true);
    setPlanStatus('');
    try {
      const now = Date.now();
      const currentEnd = subscriptionMillis(clientObj.freeEndsAt);
      const base = currentEnd != null && currentEnd > now ? currentEnd : now;
      const updates = {
        plan: 'free',
        freeEndsAt: new Date(base + days * 24 * 60 * 60 * 1000),
        freeExtendedAt: serverTimestamp(),
        freeExtendedBy: user?.uid || 'admin',
        updatedAt: serverTimestamp()
      };
      if (!isFree) updates.freeStartedAt = new Date(now);
      await updateDoc(doc(db, 'users', clientObj.id), updates);
      setClients((prev) => prev.map((c) => (c.id === clientObj.id ? { ...c, ...updates } : c)));
      setSelectedNewPlan('free');
      setPlanStatus(t('admin.clientMgmt.freeExtended', 'Free week extended.'));
    } catch (err) {
      console.error('Failed to extend free week:', err);
      setPlanStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setPlanUpdating(false);
    }
  }

  async function handleRevokeFreeWeek() {
    if (!db || !clientObj.id || planUpdating) return;
    if (!window.confirm(t('admin.clientMgmt.confirmRevokeFree', "End this client's free week now?"))) return;
    setPlanUpdating(true);
    setPlanStatus('');
    try {
      const updates = {
        freeEndsAt: serverTimestamp(),
        freeRevokedAt: serverTimestamp(),
        freeRevokedBy: user?.uid || 'admin',
        updatedAt: serverTimestamp()
      };
      await updateDoc(doc(db, 'users', clientObj.id), updates);
      setClients((prev) => prev.map((c) => (c.id === clientObj.id ? { ...c, ...updates, freeEndsAt: new Date() } : c)));
      setPlanStatus(t('admin.clientMgmt.freeRevoked', 'Free week ended for this client.'));
    } catch (err) {
      console.error('Failed to revoke free week:', err);
      setPlanStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setPlanUpdating(false);
    }
  }

  return (
    <div className="subscription-detail-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* 1. Historical Purchase Snapshot Panel */}
      <section className="tool-panel wide">
        <div className="panel-title">
          <CircleDollarSign size={20} />
          <h2>{t('admin.clientMgmt.historicalSnapshotTitle', '1. Historical Purchase Snapshot')}</h2>
        </div>
        <p className="admin-hint">
          {t(
            'admin.clientMgmt.historicalSnapshotHint',
            'Immutable financial and purchase history record. Never modified retroactively.'
          )}
        </p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchasedPackage', 'Purchased Package')}</span>
            <strong>{purchasedPkgText.name}</strong>
            <span className="summary-sub">ID: {purchasedPkgId.toUpperCase()}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchaseDuration', 'Purchased Duration')}</span>
            <strong>{getPackageDurationText(purchasedDurationMonths, t)}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.originalPrice', 'Original Price')}</span>
            <strong>{purchasedOriginalPrice != null ? formatEgp(purchasedOriginalPrice, language) : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{purchasedDateStr ? `${t('admin.clientMgmt.purchaseDate', 'Date')}: ${purchasedDateStr}` : ''}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.paidAmount', 'Amount Paid')}</span>
            <strong>{purchasedPaidPrice != null ? formatEgp(purchasedPaidPrice, language) : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{purchasedDateStr ? `${t('admin.clientMgmt.purchaseDate', 'Date')}: ${purchasedDateStr}` : ''}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchaseDiscount', 'Purchase Discount')}</span>
            <strong>{purchasedDiscount != null ? `${purchasedDiscount}% ${t('packages.off', 'OFF')}` : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.appliedOffer', 'Applied Offer')}</span>
            <strong>{appliedOffer?.label || t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
        </div>
      </section>

      {/* 2. Active Package Assignment Panel */}
      <section className="tool-panel wide">
        <div className="panel-title">
          <Shield size={20} />
          <h2>{t('admin.clientMgmt.activeAssignmentTitle', '2. Active Package Assignment')}</h2>
        </div>
        <p className="admin-hint">
          {t(
            'admin.clientMgmt.activeAssignmentHint',
            'Admin-controlled current state assignment. Determines client dashboard access, package gating, videos, and feature limits.'
          )}
        </p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.currentActivePackage', 'Current Active Package')}</span>
            <strong>{activePkgText.name}</strong>
            <span className="summary-sub">{currentPackageId.toUpperCase()}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.subscriptionStatus', 'Subscription Status')}</span>
            <strong className={`status-badge ${clientObj.subscriptionStatus === 'active' ? 'active' : 'inactive'}`}>
              {t(`admin.status.${clientObj.subscriptionStatus || 'pending'}`)}
            </strong>
            <span className="summary-sub">
              {clientObj.packageChangedAt?.seconds
                ? `${t('admin.clientMgmt.lastChanged', 'Changed')}: ${new Date(clientObj.packageChangedAt.seconds * 1000).toLocaleDateString()}`
                : ''}
            </span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.subscriptionEnds', 'Subscription Ends')}</span>
            <strong>{endDateStr || t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className={`summary-sub ${subscriptionPeriod.expired ? 'is-expired' : ''}`}>
              {formatRemainingTime(subscriptionPeriod, t)}
            </span>
          </div>
        </div>

        <form
          className="admin-form"
          style={{ marginTop: '1.5rem' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedNewPackage === currentPackageId) return;
            setShowConfirmModal(true);
          }}
        >
          <label>
            {t('admin.clientMgmt.changeActivePackageLabel', 'Change Active Package')}
            <select
              value={selectedNewPackage}
              onChange={(e) => setSelectedNewPackage(e.target.value)}
            >
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {getPackageText(t, pkg.id, overrides, language).name} ({pkg.id.toUpperCase()})
                </option>
              ))}
            </select>
          </label>

          <button
            className="primary-action compact"
            type="submit"
            disabled={selectedNewPackage === currentPackageId}
          >
            <Shield size={18} /> {t('admin.clientMgmt.changeActivePackageBtn', 'Change Active Package')}
          </button>
          {updateStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{updateStatus}</p>}
        </form>
      </section>

      {/* 3. Plan & Free Week — separate from payments on purpose */}
      <section className="tool-panel wide">
        <div className="panel-title">
          <Sparkles size={20} />
          <h2>{t('admin.clientMgmt.planTitle', '3. Plan & Free Week')}</h2>
        </div>
        <p className="admin-hint">
          {t(
            'admin.clientMgmt.planHint',
            'Free week access is separate from payments. Changing the plan here never edits purchase history or the paid subscription.'
          )}
        </p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.currentPlan', 'Current Plan')}</span>
            <strong>{isFree ? t('admin.clientMgmt.planFree', 'Free week') : t('admin.clientMgmt.planPaid', 'Paid / standard')}</strong>
            <span className="summary-sub">{clientObj.plan || t('admin.clientMgmt.planLegacy', 'Legacy account')}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.freeTimeLeft', 'Free week time')}</span>
            <strong>
              {!isFree
                ? t('admin.clientMgmt.notApplicable', 'N/A')
                : isFreeWeekExpired(clientObj)
                ? t('admin.clientMgmt.freeEnded', 'Ended')
                : `${freeDaysLeft} ${t('admin.daysLeft', 'days left')}`}
            </strong>
            <span className="summary-sub">
              {clientObj.freeStartedAt?.seconds
                ? `${t('admin.clientMgmt.freeStarted', 'Started')}: ${new Date(clientObj.freeStartedAt.seconds * 1000).toLocaleDateString()}`
                : ''}
            </span>
          </div>
        </div>

        <form
          className="admin-form"
          style={{ marginTop: '1.5rem' }}
          onSubmit={(event) => {
            event.preventDefault();
            handleSetPlan();
          }}
        >
          <label>
            {t('admin.clientMgmt.changePlanLabel', 'Change plan')}
            <select value={selectedNewPlan} onChange={(event) => setSelectedNewPlan(event.target.value)}>
              <option value="paid">{t('admin.clientMgmt.planPaid', 'Paid / standard')}</option>
              <option value="free">{t('admin.clientMgmt.planFree', 'Free week')}</option>
            </select>
          </label>
          <button
            className="primary-action compact"
            type="submit"
            disabled={planUpdating || selectedNewPlan === (isFree ? 'free' : 'paid')}
          >
            <Shield size={18} /> {t('admin.clientMgmt.changePlanBtn', 'Apply plan')}
          </button>
          <button className="switch-button" type="button" disabled={planUpdating} onClick={() => handleExtendFreeWeek(7)}>
            {t('admin.clientMgmt.extendFree7', 'Extend free week +7 days')}
          </button>
          {isFree && (
            <button className="switch-button" type="button" disabled={planUpdating} onClick={handleRevokeFreeWeek}>
              {t('admin.clientMgmt.revokeFree', 'Revoke free week now')}
            </button>
          )}
          {planStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{planStatus}</p>}
        </form>
      </section>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <Modal onClose={() => setShowConfirmModal(false)} labelledBy="confirm-pkg-change-title">
          <div className="modal-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <p className="eyebrow">{t('admin.clientMgmt.confirmPackageChangeEyebrow', 'Admin Action Confirmation')}</p>
              <h2 id="confirm-pkg-change-title">{t('admin.clientMgmt.confirmPackageChangeTitle', 'Confirm Active Package Change')}</h2>
            </div>

            <div className="overview-summary-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="summary-card">
                <span className="summary-label">{t('admin.clientMgmt.currentPackageLabel', 'Current Package')}</span>
                <strong>{activePkgText.name}</strong>
              </div>
              <div className="summary-card">
                <span className="summary-label">{t('admin.clientMgmt.newPackageLabel', 'New Active Package')}</span>
                <strong>{targetPkgText.name}</strong>
              </div>
            </div>

            <p className="admin-hint" style={{ lineHeight: 1.5, background: 'var(--surface-muted)', padding: '1rem', borderRadius: '8px' }}>
              {t(
                'admin.clientMgmt.confirmPackageChangeExplanation',
                'This changes the client CURRENT ACCESS (dashboard gating, workout videos, and entitlements) to the new package immediately. This action does NOT alter or recalculate their historical purchase/payment record.'
              )}
            </p>

            <div className="result-slot-actions" style={{ marginTop: '0.5rem', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="switch-button"
                onClick={() => setShowConfirmModal(false)}
                disabled={updating}
              >
                {t('checkout.close', 'Cancel')}
              </button>
              <button
                type="button"
                className="primary-action compact"
                onClick={handleApplyPackageChange}
                disabled={updating}
              >
                <Check size={18} />
                {updating ? t('admin.uploading', 'Applying...') : t('admin.clientMgmt.confirmApplyBtn', 'Confirm & Apply Change')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function ClientPhotoEditor({ clients, failed, form, live, onChange, onClear, onClientChange, onSave, t, uploading }) {
  const beforeUrl = useStorageUrl(live?.beforePath || live?.beforeUrl);
  const afterUrl = useStorageUrl(live?.afterPath || live?.afterUrl);
  const selectedClient = clients.find((client) => client.id === form.clientId);

  return (
    <div className="client-photo-editor">
      <div className="client-photo-controls">
        <label>
          {t('admin.selectClient')}
          <select value={form.clientId} onChange={(event) => onClientChange(event.target.value)}>
            <option value="">{t('admin.selectClient')}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.displayName || client.email || t('admin.unknownClient')}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('admin.caption')}
          <textarea
            placeholder={t('admin.clientPhotosCaptionPlaceholder', 'Short private note for this client progress photo.')}
            value={form.caption}
            onChange={(event) => onChange({ caption: event.target.value })}
            disabled={!form.clientId}
          />
        </label>
      </div>

      <div className="client-photo-card">
        <div>
          <p className="result-slot-title">{selectedClient?.displayName || selectedClient?.email || t('admin.clientPhotosEmpty', 'Choose a client')}</p>
          <div className="result-slot-previews client-photo-previews">
            <div className="result-slot-preview">
              {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} loading="lazy" decoding="async" /> : <span>{t('gallery.before')}</span>}
            </div>
            <div className="result-slot-preview">
              {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} loading="lazy" decoding="async" /> : <span>{t('gallery.after')}</span>}
            </div>
          </div>
        </div>
        <div className="client-photo-upload-grid">
          <label>
            {t('admin.before')}
            <input type="file" accept="image/*" disabled={!form.clientId} onChange={(event) => onChange({ before: event.target.files?.[0] || null })} />
          </label>
          <label>
            {t('admin.after')}
            <input type="file" accept="image/*" disabled={!form.clientId} onChange={(event) => onChange({ after: event.target.files?.[0] || null })} />
          </label>
        </div>
        <div className="result-slot-actions">
          <SaveButton
            saving={uploading}
            failed={failed}
            idleText={t('admin.saveClientPhotos', 'Save client photos')}
            savedText={t('admin.savedLabel', 'Saved')}
            disabled={!form.clientId}
            type="button"
            onClick={onSave}
          />
          <button className="icon-button danger" type="button" onClick={onClear} disabled={!form.clientId || !live} title={t('admin.clearClientPhotos', 'Clear this client photo pair')}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function toDateInputValue(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000).toISOString().slice(0, 10);
  return '';
}

export function AdminPanel({ activeTab: propActiveTab, language, onGo, onLanguage, onTheme, overrides, setActiveTab: propSetActiveTab, t, theme }) {
  const { isAdmin, user } = useAuth();
  const { unreadCount: adminUnreadCount } = useNotifications(user, isAdmin);
  const [internalTab, setInternalTab] = useState('overview');
  const adminTab = propActiveTab !== undefined ? propActiveTab : internalTab;
  const setAdminTab = propSetActiveTab !== undefined ? propSetActiveTab : setInternalTab;
  const [websiteTab, setWebsiteTab] = useState('packages');

  const [selectedClientId, setSelectedClientId] = useState(null);
  const [clientDetailTab, setClientDetailTab] = useState('overview');
  const [assessmentPreview, setAssessmentPreview] = useState(null);

  const [clients, setClients] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [financialEntries, setFinancialEntries] = useState([]);
  const [financialSaving, setFinancialSaving] = useState(false);
  const [financialEditId, setFinancialEditId] = useState(null);
  const todayInput = () => new Date().toISOString().slice(0, 10);
  const [financialEditForm, setFinancialEditForm] = useState({ clientName: '', amount: '', packageId: '', note: '', date: '', isTrial: false, removeUser: false });
  const [financialShowAdd, setFinancialShowAdd] = useState(false);
  const [financialAddForm, setFinancialAddForm] = useState({ clientName: '', amount: '', packageId: '', note: '', date: todayInput(), isTrial: false, removeUser: false });
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [financialShowHidden, setFinancialShowHidden] = useState(false);
  const [revenueOverrides, setRevenueOverrides] = useState({});
  const liveResults = usePublicResults(fallbackTransformations);
  const [resultForms, setResultForms] = useState({});
  const [resultDrafts, setResultDrafts] = useState([]);
  const [captionsSeeded, setCaptionsSeeded] = useState(false);

  useEffect(() => {
    if (captionsSeeded) return;
    if (!liveResults.some((item) => item.caption)) return;
    setResultForms((current) => {
      const seeded = { ...current };
      liveResults.forEach((item) => {
        if (!seeded[item.id]) seeded[item.id] = { caption: item.caption || '', before: null, after: null };
      });
      return seeded;
    });
    setCaptionsSeeded(true);
  }, [liveResults, captionsSeeded]);
  const [videoForm, setVideoForm] = useState({ title: '', category: '', duration: '', file: null, assignToAll: true, assignedClientIds: [], freePreview: false });
  const [videoClientSearch, setVideoClientSearch] = useState('');
  const [editingPackageId, setEditingPackageId] = useState(null);
  const [packageForm, setPackageForm] = useState({
    id: 'momentum',
    durationMonths: 3,
    isActive: true,
    price: 4500,
    originalPrice: 5500,
    isManualDiscount: false,
    manualDiscount: '',
    promoActive: false,
    promoDiscount: '',
    promoStartDate: '',
    promoEndDate: '',
    promoMaxSubscribers: '',
    promoSubscriberCount: 0,
    friendsOfferActive: false,
    friendsCount: 2,
    friendsDiscount: '',
    friendsStartDate: '',
    friendsEndDate: '',
    friendsGiftText: '',
    friendsTshirtImageUrl: '',
    friendsTshirtImageFile: null,
    enName: 'Momentum',
    arName: 'Momentum'
  });
  const [nutritionForm, setNutritionForm] = useState({ clientId: '', body: '', meals: [] });
  const selectedNutritionClient = clients.find((client) => client.id === nutritionForm.clientId) || null;
  const [planParseStatus, setPlanParseStatus] = useState('');
  const [planLibSaving, setPlanLibSaving] = useState(false);
  const [nutritionStatus, setNutritionStatus] = useState('');
  const [nutritionSaving, setNutritionSaving] = useState(false);
  const [nutritionFailed, setNutritionFailed] = useState(false);
  const [foods, setFoods] = useState([]);
  const [foodForm, setFoodForm] = useState({ id: '', name: '', category: 'meal', isActive: true, quantity: '', unit: '', ingredients: '', calories: '', protein: '', carbs: '', fats: '' });
  const [clientFiles, setClientFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileUploading, setFileUploading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [dailyActivity, setDailyActivity] = useState({ today: null, yesterday: null, todayStr: '', yesterdayStr: '', loading: false });
  const [foodStatus, setFoodStatus] = useState('');
  const [foodSaving, setFoodSaving] = useState(false);
  const [foodFailed, setFoodFailed] = useState(false);
  const [clientPhotoForm, setClientPhotoForm] = useState({ clientId: '', caption: '', before: null, after: null });
  const [clientPhotoLive, setClientPhotoLive] = useState(null);
  const [clientPhotoStatus, setClientPhotoStatus] = useState('');
  const [clientPhotoFailed, setClientPhotoFailed] = useState(false);
  const [chartForm, setChartForm] = useState({ clientId: '', title: '', metrics: [createMetricFromPreset('waist', t)] });
  const [chartStatus, setChartStatus] = useState('');
  const [chartSaving, setChartSaving] = useState(false);
  const [chartFailed, setChartFailed] = useState(false);
  const [packageStatus, setPackageStatus] = useState('');
  const [packageSaving, setPackageSaving] = useState(false);
  const [packageFailed, setPackageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFailed, setProfileFailed] = useState(false);
  const [aiLimitSaving, setAiLimitSaving] = useState(false);
  const [globalDailyLimit, setGlobalDailyLimit] = useState(null);

  useEffect(() => {
    if (!db || !isAdmin || adminTab !== 'settings') return undefined;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'systemSettings', 'aiConfig'));
        if (!cancelled) setGlobalDailyLimit(snap.exists() ? Number(snap.data()?.globalDailyLimit) || 10 : 10);
      } catch {
        if (!cancelled) setGlobalDailyLimit(10);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, adminTab]);
  const [aiLimitFailed, setAiLimitFailed] = useState(false);
  const [status, setStatus] = useState('');
  const [uploadingTasks, setUploadingTasks] = useState({});
  const [adminVideos, setAdminVideos] = useState([]);
  const [adminProposedPlans, setAdminProposedPlans] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);

  // Create Client Notification state
  const [newNotif, setNewNotif] = useState({
    title: '',
    body: '',
    type: 'announcement',
    targetAudience: 'all',
    recipientId: '',
    actionType: 'none',
    actionTarget: '',
    priority: 'normal',
    expiresAt: ''
  });
  const [sendingNotif, setSendingNotif] = useState(false);
  const [notifSendStatus, setNotifSendStatus] = useState('');

  async function handleSendNotification(e) {
    e.preventDefault();
    if (!newNotif.title.trim() || !newNotif.body.trim()) return;
    if (newNotif.targetAudience === 'specific' && !newNotif.recipientId) {
      setNotifSendStatus(t('admin.notificationsCenter.selectClientRequired', 'Please select a recipient client.'));
      return;
    }

    setSendingNotif(true);
    setNotifSendStatus('');
    try {
      await createNotification({
        type: newNotif.type,
        title: newNotif.title.trim(),
        body: newNotif.body.trim(),
        recipientType: newNotif.targetAudience === 'all' ? 'all' : 'client',
        recipientId: newNotif.targetAudience === 'specific' ? newNotif.recipientId : null,
        priority: newNotif.priority,
        actionType: newNotif.actionType === 'none' ? null : newNotif.actionType,
        actionTarget: newNotif.actionTarget.trim() || null,
        expiresAt: newNotif.expiresAt || null,
        createdBy: 'admin'
      });

      setNotifSendStatus(t('admin.notificationsCenter.sendSuccess', 'Notification created and dispatched successfully!'));
      setNewNotif({
        title: '',
        body: '',
        type: 'announcement',
        targetAudience: 'all',
        recipientId: '',
        actionType: 'none',
        actionTarget: '',
        priority: 'normal',
        expiresAt: ''
      });
    } catch (err) {
      console.error('Error dispatching notification:', err);
      setNotifSendStatus(t('admin.saveFailed', 'Failed to send notification.'));
    } finally {
      setSendingNotif(false);
    }
  }

  function setTaskUploading(taskId, isUploading) {
    setUploadingTasks((current) => {
      const next = { ...current };
      if (isUploading) {
        next[taskId] = true;
      } else {
        delete next[taskId];
      }
      return next;
    });
  }

  useEffect(() => {
    let cancelled = false;
    async function loadClients() {
      if (!db || !isAdmin) return;
      // Bounded: newest 500 accounts. Past that scale this needs pagination.
      const snapshot = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(500)));
      if (!cancelled) setClients(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }
    async function loadReservations() {
      if (!db || !isAdmin) return;
      // Bounded: newest 200 reservations (older receipts stay in Firestore).
      const snapshot = await getDocs(query(collection(db, 'checkoutReservations'), orderBy('createdAt', 'desc'), limit(200)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setReservations(rows);
      }
    }
    async function loadFinancialEntries() {
      if (!db || !isAdmin) return;
      try {
        const snapshot = await getDocs(query(collection(db, 'revenueManual'), orderBy('date', 'desc'), limit(200)));
        if (!cancelled) {
          setFinancialEntries(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
        }
      } catch (err) {
        console.warn('loadFinancialEntries error', err);
      }
    }
    async function loadRevenueOverrides() {
      if (!db || !isAdmin) return;
      try {
        const snapshot = await getDocs(collection(db, 'revenueOverrides'));
        if (!cancelled) {
          const map = {};
          snapshot.docs.forEach((item) => { map[item.id] = item.data(); });
          setRevenueOverrides(map);
        }
      } catch (err) {
        console.warn('loadRevenueOverrides error', err);
      }
    }
    async function loadProposedPlans() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(query(collection(db, 'proposedPlans'), orderBy('createdAt', 'desc'), limit(100)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminProposedPlans(rows);
      }
    }
    // Defer past first paint: the admin shell renders instantly, data fills in.
    // Overview-critical lists only — videos/foods load on demand below.
    let idleId = null;
    let usingIdle = false;
    const runInitialLoads = () => {
      if (cancelled) return;
      loadClients();
      loadReservations();
      loadProposedPlans();
      loadFinancialEntries();
      loadRevenueOverrides();
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      usingIdle = true;
      idleId = window.requestIdleCallback(runInitialLoads, { timeout: 200 });
    } else {
      idleId = window.setTimeout(runInitialLoads, 100);
    }
    return () => {
      cancelled = true;
      if (usingIdle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
    };
  }, [isAdmin]);

  // Heavy secondary collections load only when their tab actually opens.
  useEffect(() => {
    let cancelled = false;
    async function loadVideos() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(query(collection(db, 'videos'), orderBy('createdAt', 'desc'), limit(100)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminVideos(rows);
      }
    }
    async function loadFoods() {
      if (!db || !isAdmin) return;
      try {
        const snapshot = await getDocs(query(collection(db, 'foods'), orderBy('name'), limit(500)));
        if (!cancelled) {
          const rows = snapshot.docs.map((item) => ({ id: item.id, ...normalizeFoodDoc({ id: item.id, ...item.data() }) }));
          rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
          setFoods(rows);
        }
      } catch (err) {
        console.warn('Error loading foods:', err);
      }
    }
    if (adminTab === 'videos') loadVideos();
    if (adminTab === 'nutrition' || (adminTab === 'clients' && selectedClientId)) loadFoods();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, adminTab, selectedClientId]);

  const resetFoodForm = () => setFoodForm({ id: '', name: '', category: 'meal', isActive: true, quantity: '', unit: '', ingredients: '', calories: '', protein: '', carbs: '', fats: '' });

  async function saveFood(event) {
    event?.preventDefault();
    if (!db || foodSaving) return;
    const name = String(foodForm.name || '').trim();
    if (!name) {
      setFoodStatus(t('admin.nutritionLib.nameRequired', 'Food name is required.'));
      return;
    }
    setFoodSaving(true);
    setFoodFailed(false);
    setFoodStatus('');
    try {
      const payload = {
        name,
        category: FOOD_CATEGORIES.includes(foodForm.category) ? foodForm.category : 'meal',
        isActive: foodForm.isActive !== false,
        quantity: String(foodForm.quantity ?? ''),
        unit: String(foodForm.unit ?? ''),
        ingredients: String(foodForm.ingredients ?? ''),
        calories: toFiniteOrZero(foodForm.calories),
        protein: toFiniteOrZero(foodForm.protein),
        carbs: toFiniteOrZero(foodForm.carbs),
        fats: toFiniteOrZero(foodForm.fats),
        updatedAt: serverTimestamp()
      };
      if (foodForm.id) {
        await updateDoc(doc(db, 'foods', foodForm.id), payload);
        setFoods((current) => current.map((item) => (item.id === foodForm.id ? { ...item, ...payload } : item)));
      } else {
        const created = await addDoc(collection(db, 'foods'), { ...payload, createdAt: serverTimestamp() });
        setFoods((current) => [...current, { id: created.id, ...payload }].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
      }
      resetFoodForm();
      setFoodStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setFoodFailed(true);
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setFoodSaving(false);
    }
  }

  function startEditFood(food) {
    const normalized = normalizeFoodDoc(food);
    setFoodForm({
      id: normalized.id,
      name: normalized.name,
      category: normalized.category,
      isActive: normalized.isActive !== false,
      quantity: normalized.quantity,
      unit: normalized.unit,
      ingredients: normalized.ingredients,
      calories: String(food.calories ?? food.k ?? ''),
      protein: String(food.protein ?? food.p ?? ''),
      carbs: String(food.carbs ?? food.c ?? ''),
      fats: String(food.fats ?? food.f ?? '')
    });
    setFoodStatus('');
  }

  async function toggleFoodActive(food) {
    if (!db || !food?.id) return;
    const next = food.isActive === false;
    try {
      await updateDoc(doc(db, 'foods', food.id), { isActive: next, updatedAt: serverTimestamp() });
      setFoods((current) => current.map((item) => (item.id === food.id ? { ...item, isActive: next } : item)));
      if (foodForm.id === food.id) setFoodForm((current) => ({ ...current, isActive: next }));
    } catch (err) {
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    }
  }

  async function deleteFood(food) {
    if (!db || !food?.id) return;
    if (!window.confirm(t('admin.nutritionLib.confirmDelete', 'Delete this food from the library?'))) return;
    try {
      await deleteDoc(doc(db, 'foods', food.id));
      setFoods((current) => current.filter((item) => item.id !== food.id));
      if (foodForm.id === food.id) resetFoodForm();
      setFoodStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    }
  }

  function addPlanMeal() {
    setNutritionForm((current) => ({ ...current, meals: [...(current.meals || []), createEmptyPlanMeal()] }));
  }

  function updatePlanMeal(mealId, patch) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, ...patch } : meal))
    }));
  }

  function removePlanMeal(mealId) {
    setNutritionForm((current) => ({ ...current, meals: (current.meals || []).filter((meal) => meal.id !== mealId) }));
  }

  function addPlanMealItem(mealId, preset = null) {
    const base = createEmptyPlanItem();
    const next = preset
      ? { ...base, foodId: preset.id || '', name: preset.name || '', quantity: preset.quantity || '', unit: preset.unit || '', calories: preset.calories ?? '', protein: preset.protein ?? '', carbs: preset.carbs ?? '', fats: preset.fats ?? '' }
      : base;
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, items: [...(meal.items || []), next] } : meal))
    }));
  }

  function updatePlanMealItem(mealId, itemId, patch) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (
        meal.id === mealId
          ? { ...meal, items: (meal.items || []).map((item) => (item.id === itemId ? { ...item, ...patch } : item)) }
          : meal
      ))
    }));
  }

  function removePlanMealItem(mealId, itemId) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (
        meal.id === mealId ? { ...meal, items: (meal.items || []).filter((item) => item.id !== itemId) } : meal
      ))
    }));
  }

  // Best-effort client notification: never throws into the admin action.
  async function notifyClientSafely(notification) {
    if (!db || !notification?.recipientId) return null;
    try {
      return await createNotification({
        priority: 'normal',
        createdBy: user?.uid || 'admin',
        ...notification
      });
    } catch (err) {
      console.warn('Error sending client notification:', err);
      return null;
    }
  }

  async function approveProposedPlan(plan) {
    if (!db || !plan.userId) return;
    setStatus('');
    try {      // Write to official client nutrition plan doc (preserve prepared structured meals)
      const existingSnap = await getDoc(doc(db, 'nutritionPlans', plan.userId));
      const existingMeals = existingSnap.exists() ? normalizePlanMeals(existingSnap.data().meals) : [];
      await setDoc(doc(db, 'nutritionPlans', plan.userId), {
        body: plan.proposedBody || plan.body || existingSnap.data()?.body || '',
        meals: existingMeals,
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Update proposed plan status to approved
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'approved',
        updatedAt: serverTimestamp()
      });

      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'approved' } : p));
      setStatus(t('admin.saved', 'Progress saved'));
      await notifyClientSafely({
        id: `plan_approved_${plan.id}`,
        type: 'nutrition',
        title: t('admin.notifications.planApprovedTitle', 'Meal plan approved'),
        body: t('admin.notifications.planApprovedBody', 'Coach Malek approved your meal plan request. Check My Plan for the update.'),
        recipientType: 'client',
        recipientId: plan.userId,
        actionType: 'nav_tab',
        actionTarget: 'nutrition'
      });
    } catch (err) {
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  async function rejectProposedPlan(plan) {
    if (!db || !plan.id) return;
    setStatus('');
    try {
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'rejected',
        updatedAt: serverTimestamp()
      });
      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'rejected' } : p));
      setStatus(t('admin.saved', 'Progress saved'));
      await notifyClientSafely({
        type: 'nutrition',
        title: t('admin.notifications.planRejectedTitle', 'Meal plan request reviewed'),
        body: t('admin.notifications.planRejectedBody', 'Coach Malek reviewed your meal plan request. Send a new request if you need changes.'),
        recipientType: 'client',
        recipientId: plan.userId || null,
        actionType: 'nav_tab',
        actionTarget: 'nutrition'
      });
    } catch (err) {
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  function updateProposedPlanBody(planId, text) {
    setAdminProposedPlans((prev) => prev.map((p) => p.id === planId ? { ...p, proposedBody: text } : p));
  }

  async function confirmReservation(reservation, custom = {}) {
    if (!db) return;
    const fallbackPkg = packages.find((p) => p.id === reservation.packageId) || packages[1];
    const canonicalSnapshot = createPackageSnapshot(fallbackPkg, overrides, t, language);
    if (fallbackPkg.id !== reservation.packageId) {
      console.warn('[admin] confirmReservation: reservation package unavailable, using canonical fallback package', {
        reservationId: reservation.id,
        requestedPackageId: reservation.packageId,
        usedPackageId: fallbackPkg.id
      });
    }
    if (reservation.pricingSnapshot && !legacySnapshotMatchesCanonical(reservation.pricingSnapshot, canonicalSnapshot)) {
      console.warn('[admin] confirmReservation: ignoring client-supplied pricingSnapshot that does not match package pricing', {
        reservationId: reservation.id,
        clientSnapshot: reservation.pricingSnapshot,
        canonicalSnapshot
      });
    }
    // Canonical values only: packageId, durationMonths, originalPrice and the
    // subscription date can never come from the client. The admin's custom
    // amount is the single allowed override and it only changes paidPrice.
    // The paid period starts when payment is approved (webhook or this
    // confirmation), not weeks earlier when the reservation was submitted.
    const subscriptionDate = reservation.confirmedAt || serverTimestamp();
    const optimisticSubscriptionDate = reservation.confirmedAt || new Date();
    const purchaseSnapshot = {
      ...canonicalSnapshot,
      subscriptionDate
    };
    const customAmount = custom.customAmount != null && custom.customAmount !== '' ? Number(custom.customAmount) : null;
    if (Number.isFinite(customAmount) && customAmount >= 0) {
      purchaseSnapshot.paidPrice = customAmount;
      purchaseSnapshot.discountPercentage = calcPackageDiscount(purchaseSnapshot.originalPrice, customAmount, false);
      purchaseSnapshot.appliedOffer = {
        type: 'custom',
        discountPercentage: purchaseSnapshot.discountPercentage,
        label: String(custom.customNote || '').trim() || t('admin.customOfferLabel', 'Custom agreed amount'),
        startDate: null,
        endDate: null,
        maxSubscribers: null,
        subscriberCountAtPurchase: null
      };
    }

    await updateDoc(doc(db, 'checkoutReservations', reservation.id), {
      status: 'confirmed',
      pricingSnapshot: purchaseSnapshot,
      confirmedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    setReservations((current) =>
      current.map((item) => (item.id === reservation.id ? { ...item, status: 'confirmed', pricingSnapshot: purchaseSnapshot } : item))
    );

    if (reservation.userId) {
      const userRef = doc(db, 'users', reservation.userId);
      const userSnap = await getDoc(userRef);
      const userData = userSnap.exists() ? userSnap.data() : {};

      const userUpdates = {
        subscriptionStatus: 'active',
        packageId: purchaseSnapshot.packageId || reservation.packageId,
        // Payment approval implies account approval (single-step flow stays working).
        accountApproved: true,
        // Buying during an active free week must grant full access at once.
        plan: 'paid',
        updatedAt: serverTimestamp()
      };

      if (!userData.purchaseSnapshot && !userData.purchasedPackageId) {
        userUpdates.purchaseSnapshot = purchaseSnapshot;
        userUpdates.purchasedPackageId = purchaseSnapshot.packageId || reservation.packageId;
        userUpdates.purchasedPackageName = purchaseSnapshot.packageName || reservation.packageId;
        userUpdates.purchasedPackageDurationMonths = purchaseSnapshot.durationMonths || null;
        userUpdates.purchasedOriginalPrice = purchaseSnapshot.originalPrice ?? null;
        userUpdates.paidAmount = purchaseSnapshot.paidPrice ?? null;
        userUpdates.purchaseDiscount = purchaseSnapshot.discountPercentage ?? null;
        userUpdates.appliedOffer = purchaseSnapshot.appliedOffer || null;
        userUpdates.purchasedAt = subscriptionDate;
      } else {
        // Renewal: archive the previous period, then start the new one.
        // History is never deleted — it only grows.
        const history = Array.isArray(userData.purchaseHistory) ? [...userData.purchaseHistory] : [];
        if (userData.purchaseSnapshot) history.push(userData.purchaseSnapshot);
        userUpdates.purchaseHistory = history;
        userUpdates.purchaseSnapshot = purchaseSnapshot;
        userUpdates.purchasedPackageId = purchaseSnapshot.packageId || reservation.packageId;
        userUpdates.purchasedPackageName = purchaseSnapshot.packageName || reservation.packageId;
        userUpdates.purchasedPackageDurationMonths = purchaseSnapshot.durationMonths || null;
        userUpdates.purchasedOriginalPrice = purchaseSnapshot.originalPrice ?? null;
        userUpdates.paidAmount = purchaseSnapshot.paidPrice ?? null;
        userUpdates.purchaseDiscount = purchaseSnapshot.discountPercentage ?? null;
        userUpdates.appliedOffer = purchaseSnapshot.appliedOffer || null;
        userUpdates.purchasedAt = subscriptionDate;
      }

      await updateDoc(userRef, userUpdates);
      setClients((current) =>
        current.map((item) =>
          item.id === reservation.userId
            ? {
                ...item,
                ...userUpdates,
                // serverTimestamp() is not a real date until the server writes
                // it, so keep the local UI readable until the next refetch.
                purchasedAt: optimisticSubscriptionDate,
                purchaseSnapshot: { ...purchaseSnapshot, subscriptionDate: optimisticSubscriptionDate }
              }
            : item
        )
      );
      await notifyClientSafely({
        id: `sub_active_${reservation.userId}_${reservation.id}`,
        type: 'reservation',
        title: t('admin.notifications.subscriptionActiveTitle', 'Subscription activated'),
        body: t('admin.notifications.subscriptionActiveBody', 'Your coaching subscription is now active. Open your dashboard to start.'),
        recipientType: 'client',
        recipientId: reservation.userId,
        actionType: 'nav_tab',
        actionTarget: 'overview'
      });
    }

    if (reservation.status !== 'confirmed' && purchaseSnapshot.appliedOffer?.type === 'promotion' && purchaseSnapshot.appliedOffer?.maxSubscribers) {
      await updateDoc(doc(db, 'packages', purchaseSnapshot.packageId), {
        'promotion.subscriberCount': increment(1),
        updatedAt: serverTimestamp()
      });
    }
  }

  async function rejectReservation(reservation) {
    if (!db) return;
    await updateDoc(doc(db, 'checkoutReservations', reservation.id), { status: 'rejected', updatedAt: serverTimestamp() });
    setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'rejected' } : item)));
    await notifyClientSafely({
      type: 'reservation',
      title: t('admin.notifications.subscriptionRejectedTitle', 'Subscription request update'),
      body: t('admin.notifications.subscriptionRejectedBody', 'Your subscription request needs attention. Please contact Coach Malek.'),
      recipientType: 'client',
      recipientId: reservation.userId || null,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function deleteReservation(reservation) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmDeleteReservation'))) return;
    await deleteDoc(doc(db, 'checkoutReservations', reservation.id));
    setReservations((current) => current.filter((item) => item.id !== reservation.id));
  }

  // Latest checkout contact digits for a client (entered at package registration).
  // Reservations are sorted newest-first, so the first match wins.
  function clientContactFor(clientId) {
    if (!clientId) return '';
    const row = reservations.find((item) => item.userId === clientId && item.contact);
    const digits = row?.contact ? String(row.contact).replace(/\D/g, '') : '';
    return digits || '';
  }

  async function uploadFile(file, resourceType, folder) {
    if (!file) return '';
    return uploadToCloudinary(file, resourceType, folder);
  }

  async function saveResultSlot(slotId) {
    setTaskUploading(slotId, true);
    setStatus('');
    try {
      const form = resultForms[slotId] || { caption: '', before: null, after: null };
      const updates = { caption: form.caption, updatedAt: serverTimestamp() };
      if (form.before) updates.beforePath = await uploadFile(form.before, 'image', 'transformations');
      if (form.after) updates.afterPath = await uploadFile(form.after, 'image', 'transformations');
      if (db) {
        if (String(slotId).startsWith('new-')) {
          await addDoc(collection(db, 'transformations'), { ...updates, createdAt: serverTimestamp() });
          setResultDrafts((current) => current.filter((id) => id !== slotId));
          setResultForms((current) => {
            const next = { ...current };
            delete next[slotId];
            return next;
          });
        } else {
          await setDoc(doc(db, 'transformations', slotId), updates, { merge: true });
          setResultForms((current) => ({ ...current, [slotId]: { ...current[slotId], before: null, after: null } }));
        }
      }
      setStatus(t('admin.saved'));
    } finally {
      setTaskUploading(slotId, false);
    }
  }

  async function clearResultSlot(slotId) {
    if (String(slotId).startsWith('new-')) {
      setResultDrafts((current) => current.filter((id) => id !== slotId));
      setResultForms((current) => {
        const next = { ...current };
        delete next[slotId];
        return next;
      });
      return;
    }
    if (!db) return;
    if (!window.confirm(t('admin.confirmClearSlot'))) return;
    await deleteDoc(doc(db, 'transformations', slotId));
    setResultForms((current) => ({ ...current, [slotId]: { caption: '', before: null, after: null } }));
  }

  async function loadClientPhotos(clientId) {
    setClientPhotoStatus('');
    setClientPhotoForm({ clientId, caption: '', before: null, after: null });
    setClientPhotoLive(null);
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'clientTransformations', clientId));
    if (snapshot.exists()) {
      const data = { id: snapshot.id, ...snapshot.data() };
      setClientPhotoLive(data);
      setClientPhotoForm({ clientId, caption: data.caption || '', before: null, after: null });
    }
  }

  async function saveClientPhotos() {
    if (!clientPhotoForm.clientId) return;
    setTaskUploading('clientPhotos', true);
    setClientPhotoFailed(false);
    setClientPhotoStatus('');
    try {
      const selectedClient = clients.find((client) => client.id === clientPhotoForm.clientId);
      const updates = {
        userId: clientPhotoForm.clientId,
        clientName: selectedClient?.displayName || selectedClient?.email || '',
        caption: clientPhotoForm.caption,
        updatedAt: serverTimestamp()
      };
      if (clientPhotoForm.before) updates.beforePath = await uploadFile(clientPhotoForm.before, 'image', `clients/${clientPhotoForm.clientId}`);
      if (clientPhotoForm.after) updates.afterPath = await uploadFile(clientPhotoForm.after, 'image', `clients/${clientPhotoForm.clientId}`);
      if (db) {
        await setDoc(doc(db, 'clientTransformations', clientPhotoForm.clientId), updates, { merge: true });
      }
      const nextLive = { ...(clientPhotoLive || {}), ...updates, id: clientPhotoForm.clientId };
      setClientPhotoLive(nextLive);
      setClientPhotoForm((current) => ({ ...current, before: null, after: null }));
      setClientPhotoStatus(t('admin.clientPhotosSaved', 'Client photos saved.'));
      setStatus(t('admin.saved'));
    } catch (error) {
      setClientPhotoFailed(true);
      setClientPhotoStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setTaskUploading('clientPhotos', false);
    }
  }

  async function clearClientPhotos() {
    if (!db || !clientPhotoForm.clientId) return;
    if (!window.confirm(t('admin.confirmClearClientPhotos', 'Clear this client photo pair? It will disappear from that client dashboard.'))) return;
    await deleteDoc(doc(db, 'clientTransformations', clientPhotoForm.clientId));
    setClientPhotoLive(null);
    setClientPhotoForm((current) => ({ ...current, caption: '', before: null, after: null }));
    setClientPhotoStatus(t('admin.clientPhotosCleared', 'Client photos cleared.'));
  }

  async function saveVideo(event) {
    event.preventDefault();
    if (!videoForm.assignToAll && (!videoForm.assignedClientIds || videoForm.assignedClientIds.length === 0)) {
      setVideoFailed(true);
      setStatus(t('admin.videoSelectAtLeastOne', 'Select at least one client, or assign to all clients.'));
      return;
    }
    setTaskUploading('video', true);
    setVideoFailed(false);
    setStatus('');
    try {
      const storagePath = await uploadFile(videoForm.file, 'video', 'videos');
      if (db) {
        const docRef = await addDoc(collection(db, 'videos'), {
          title: videoForm.title,
          category: videoForm.category,
          duration: videoForm.duration,
          assignToAll: videoForm.assignToAll,
          assignedClientIds: videoForm.assignToAll ? [] : (videoForm.assignedClientIds || []),
          freePreview: videoForm.freePreview === true,
          storagePath,
          createdAt: serverTimestamp()
        });
        setAdminVideos((current) => [
          { id: docRef.id, title: videoForm.title, category: videoForm.category, duration: videoForm.duration, assignToAll: videoForm.assignToAll, assignedClientIds: videoForm.assignedClientIds || [], freePreview: videoForm.freePreview === true, storagePath },
          ...current
        ]);
      }
      setVideoForm({ title: '', category: '', duration: '', file: null, assignToAll: true, assignedClientIds: [], freePreview: false });
      setVideoClientSearch('');
      setStatus(t('admin.saved'));
    } catch (error) {
      setVideoFailed(true);
      setStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setTaskUploading('video', false);
    }
  }

  async function deleteVideo(video) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmDeleteVideo'))) return;
    await deleteDoc(doc(db, 'videos', video.id));
    setAdminVideos((current) => current.filter((item) => item.id !== video.id));
  }

  function cancelFinancialEdit() {
    setFinancialEditId(null);
    setFinancialEditForm({ clientName: '', amount: '', packageId: '', note: '', date: '', isTrial: false, removeUser: false, rowKey: null, source: null });
  }

  async function addManualRevenue(e) {
    e.preventDefault();
    if (!db) return;
    setFinancialSaving(true);
    try {
      const amount = Number(financialAddForm.amount) || 0;
      const clientName = financialAddForm.clientName.trim();
      const packageId = financialAddForm.packageId.trim() || null;
      const note = financialAddForm.note.trim() || null;
      const isTrial = financialAddForm.isTrial;
      const removeUser = financialAddForm.removeUser;
      const dateValue = financialAddForm.date || new Date().toISOString().slice(0, 10);
      const date = new Date(`${dateValue}T00:00:00`);
      await addDoc(collection(db, 'revenueManual'), {
        clientName,
        amount,
        packageId,
        note,
        date,
        dateKey: dateValue,
        isTrial,
        removeUser,
        createdAt: serverTimestamp(),
        createdBy: 'admin'
      });
      setFinancialEntries((prev) => {
        const rows = [{
          id: `local-${Date.now()}`,
          clientName, amount, packageId, note, date, dateKey: dateValue, isTrial, removeUser
        }, ...prev];
        return rows.sort((a, b) => (b.date instanceof Date ? b.date.getTime() : b.date?.seconds * 1000 || 0) - (a.date instanceof Date ? a.date.getTime() : a.date?.seconds * 1000 || 0));
      });
      setFinancialAddForm({ clientName: '', amount: '', packageId: '', note: '', date: new Date().toISOString().slice(0, 10), isTrial: false, removeUser: false });
      setFinancialShowAdd(false);
      setStatus(t('admin.saved'));
    } catch (err) {
      console.error('addManualRevenue error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setFinancialSaving(false);
    }
  }

  async function removeManualRevenue(id) {
    if (!db || !id) return;
    if (!window.confirm(t('admin.confirmDeleteFinancial', 'Delete this financial record?'))) return;
    try {
      await deleteDoc(doc(db, 'revenueManual', id));
      setFinancialEntries((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      console.error('removeManualRevenue error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  async function toggleRemoveUser(id) {
    if (!db || !id) return;
    const entry = financialEntries.find((e) => e.id === id);
    if (!entry) return;
    const next = !entry.removeUser;
    setFinancialEntries((prev) => prev.map((e) => e.id === id ? { ...e, removeUser: next } : e));
    try {
      await setDoc(doc(db, 'revenueManual', id), { removeUser: next, updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.error('toggleRemoveUser error', err);
      setFinancialEntries((prev) => prev.map((e) => e.id === id ? { ...e, removeUser: entry.removeUser } : e));
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  // Any ledger row (client / reservation / manual) can be edited by the admin.
  // For manual rows the change is written straight to `revenueManual`; for the
  // auto-derived rows it is written to `revenueOverrides` keyed by the row key
  // and layered on top of the derived values at render time.
  async function saveRowOverride(row, form) {
    if (!db || !row) return;
    setFinancialSaving(true);
    try {
      const dateValue = form.date || new Date().toISOString().slice(0, 10);
      const payload = {
        clientName: (form.clientName || '').trim(),
        amount: Number(form.amount) || 0,
        packageId: (form.packageId || '').trim() || null,
        dateValue,
        isTrial: Boolean(form.isTrial),
        note: (form.note || '').trim() || null,
        updatedAt: serverTimestamp(),
        updatedBy: 'admin'
      };
      if (row.source === 'manual' && row.id) {
        const date = new Date(`${dateValue}T00:00:00`);
        const updates = { clientName: payload.clientName, amount: payload.amount, packageId: payload.packageId, date, dateKey: dateValue, isTrial: payload.isTrial, note: payload.note, removeUser: Boolean(form.removeUser), updatedAt: serverTimestamp(), updatedBy: 'admin' };
        await setDoc(doc(db, 'revenueManual', row.id), updates, { merge: true });
        setFinancialEntries((prev) => prev.map((e) => e.id === row.id ? { ...e, ...updates } : e));
      } else {
        await setDoc(doc(db, 'revenueOverrides', row.key), payload, { merge: true });
        setRevenueOverrides((prev) => ({ ...prev, [row.key]: { ...(prev[row.key] || {}), ...payload } }));
      }
      setFinancialEditId(null);
      setFinancialEditForm({ clientName: '', amount: '', packageId: '', note: '', date: '', isTrial: false, removeUser: false, rowKey: null, source: null });
      setStatus(t('admin.saved'));
    } catch (err) {
      console.error('saveRowOverride error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setFinancialSaving(false);
    }
  }

  function startRowEdit(row) {
    setFinancialEditId(row.key);
    setFinancialEditForm({
      clientName: row.clientName || '',
      amount: String(row.amount ?? ''),
      packageId: row.packageId || '',
      note: row.note || '',
      date: toDateInputValue(row.dateValue),
      isTrial: Boolean(row.isTrial || row.status === 'trial'),
      removeUser: Boolean(row.removeUser),
      rowKey: row.key,
      source: row.source
    });
  }

  async function clearRowOverride(row) {
    if (!db || !row || !revenueOverrides[row.key]) return;
    try {
      await deleteDoc(doc(db, 'revenueOverrides', row.key));
      setRevenueOverrides((prev) => {
        const next = { ...prev };
        delete next[row.key];
        return next;
      });
      setStatus(t('admin.saved'));
    } catch (err) {
      console.error('clearRowOverride error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  // Removing a ledger row. Manual rows are the admin's own data so we delete the
  // document outright. Client / reservation rows come from live data, so instead
  // we hide them with an override marker (reversible via "Restore").
  async function removeLedgerRow(row) {
    if (!db || !row) return;
    if (row.source === 'manual' && row.id) {
      await removeManualRevenue(row.id);
      return;
    }
    if (!window.confirm(t('admin.financial.confirmHideRow', 'Remove this entry from the ledger? You can restore it later.'))) return;
    setFinancialSaving(true);
    try {
      await setDoc(doc(db, 'revenueOverrides', row.key), { hidden: true, updatedAt: serverTimestamp(), updatedBy: 'admin' }, { merge: true });
      setRevenueOverrides((prev) => ({ ...prev, [row.key]: { ...(prev[row.key] || {}), hidden: true } }));
      setStatus(t('admin.saved'));
    } catch (err) {
      console.error('removeLedgerRow error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setFinancialSaving(false);
    }
  }

  async function restoreLedgerRow(row) {
    if (!db || !row || !revenueOverrides[row.key]) return;
    try {
      await setDoc(doc(db, 'revenueOverrides', row.key), { hidden: false, updatedAt: serverTimestamp() }, { merge: true });
      setRevenueOverrides((prev) => ({ ...prev, [row.key]: { ...(prev[row.key] || {}), hidden: false } }));
      setStatus(t('admin.saved'));
    } catch (err) {
      console.error('restoreLedgerRow error', err);
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  async function savePackage(event) {
    event.preventDefault();
    setPackageStatus('');
    setPackageSaving(true);
    setPackageFailed(false);
    const computedDiscount = calcPackageDiscount(
      packageForm.originalPrice,
      packageForm.price,
      packageForm.isManualDiscount,
      packageForm.manualDiscount
    );
    const promoMaxSubscribers = packageForm.promoMaxSubscribers === '' ? null : Number(packageForm.promoMaxSubscribers);
    let tshirtImageUrl = packageForm.friendsTshirtImageUrl || '';

    try {
      if (!db) throw new Error('Firebase is not configured.');
      if (packageForm.friendsTshirtImageFile) {
        setTaskUploading('packageOfferImage', true);
        setPackageStatus(t('admin.uploading', 'Uploading...'));
        tshirtImageUrl = await uploadPackageOfferImage(packageForm.friendsTshirtImageFile, packageForm.id);
      }

      await setDoc(
        doc(db, 'packages', packageForm.id),
        {
          durationMonths: Math.max(1, Math.round(Number(packageForm.durationMonths) || 1)),
          isActive: Boolean(packageForm.isActive),
          price: Number(packageForm.price),
          originalPrice: packageForm.originalPrice === '' ? null : Number(packageForm.originalPrice),
          isManualDiscount: Boolean(packageForm.isManualDiscount),
          manualDiscount: packageForm.isManualDiscount ? Number(packageForm.manualDiscount) : null,
          discountPercentage: computedDiscount,
          promotion: {
            active: Boolean(packageForm.promoActive),
            discountPercentage: clampPercentage(packageForm.promoDiscount),
            startDate: packageForm.promoStartDate || null,
            endDate: packageForm.promoEndDate || null,
            maxSubscribers: Number.isFinite(promoMaxSubscribers) && promoMaxSubscribers > 0 ? Math.round(promoMaxSubscribers) : null,
            subscriberCount: Math.max(0, Math.round(Number(packageForm.promoSubscriberCount) || 0))
          },
          friendsOffer: {
            active: Boolean(packageForm.friendsOfferActive),
            friendsCount: Math.max(2, Math.round(Number(packageForm.friendsCount) || 2)),
            discountPercentage: clampPercentage(packageForm.friendsDiscount),
            startDate: packageForm.friendsStartDate || null,
            endDate: packageForm.friendsEndDate || null,
            giftText: packageForm.friendsGiftText || '',
            tshirtImageUrl
          },
          translations: {
            en: { name: packageForm.enName },
            ar: { name: packageForm.arName }
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setPackageForm((current) => ({ ...current, friendsTshirtImageUrl: tshirtImageUrl, friendsTshirtImageFile: null }));
      setPackageStatus(t('admin.saved'));
    } catch (err) {
      setPackageFailed(true);
      setPackageStatus(`${t('admin.saveFailed', 'Save failed.')} ${err?.message || ''}`.trim());
    } finally {
      setPackageSaving(false);
      setTaskUploading('packageOfferImage', false);
    }
  }

  function selectPackage(id) {
    const base = packages.find((pkg) => pkg.id === id);
    const override = overrides?.[id];
    const promotion = override?.promotion || {};
    const friendsOffer = override?.friendsOffer || {};
    setPackageForm({
      id,
      durationMonths: override?.durationMonths ?? base?.durationMonths ?? 1,
      isActive: override?.isActive !== false,
      price: override?.price ?? base?.price ?? 0,
      originalPrice: override && Object.prototype.hasOwnProperty.call(override, 'originalPrice') ? override.originalPrice || '' : base?.originalPrice ?? '',
      isManualDiscount: Boolean(override?.isManualDiscount),
      manualDiscount: override?.manualDiscount ?? '',
      promoActive: Boolean(promotion.active),
      promoDiscount: promotion.discountPercentage ?? '',
      promoStartDate: promotion.startDate || '',
      promoEndDate: promotion.endDate || '',
      promoMaxSubscribers: promotion.maxSubscribers ?? '',
      promoSubscriberCount: promotion.subscriberCount || 0,
      friendsOfferActive: Boolean(friendsOffer.active),
      friendsCount: friendsOffer.friendsCount ?? 2,
      friendsDiscount: friendsOffer.discountPercentage ?? '',
      friendsStartDate: friendsOffer.startDate || '',
      friendsEndDate: friendsOffer.endDate || '',
      friendsGiftText: friendsOffer.giftText || '',
      friendsTshirtImageUrl: friendsOffer.tshirtImageUrl || '',
      friendsTshirtImageFile: null,
      enName: override?.translations?.en?.name || enTranslations.packages.items[id]?.name || '',
      arName: override?.translations?.ar?.name || arTranslations.packages.items[id]?.name || ''
    });
  }

  // Two-day rolling activity (Today + Yesterday). Older records stay in Firestore for history/progress.
  useEffect(() => {
    let active = true;
    async function loadTwoDayActivity() {
      if (!db || !isAdmin || !selectedClientId || clientDetailTab !== 'dailyTracking') return;
      setDailyActivity((current) => ({ ...current, loading: true }));
      try {
        const now = new Date();
        const todayStr = formatLocalDate(now);
        const yesterdayStr = formatLocalDate(addLocalDays(now, -1));
        const [todaySnap, yesterdaySnap] = await Promise.all([
          getDoc(doc(db, 'dailyLogs', `${selectedClientId}_${todayStr}`)),
          getDoc(doc(db, 'dailyLogs', `${selectedClientId}_${yesterdayStr}`))
        ]);
        if (!active) return;
        setDailyActivity({
          today: todaySnap.exists() ? { id: todaySnap.id, ...todaySnap.data() } : null,
          yesterday: yesterdaySnap.exists() ? { id: yesterdaySnap.id, ...yesterdaySnap.data() } : null,
          todayStr,
          yesterdayStr,
          loading: false
        });
      } catch (err) {
        console.warn('Error loading two-day activity:', err);
        if (active) setDailyActivity((current) => ({ ...current, loading: false }));
      }
    }
    loadTwoDayActivity();
    return () => { active = false; };
  }, [isAdmin, selectedClientId, clientDetailTab]);

  async function loadClientPlan(clientId) {
    setNutritionForm({ clientId, body: '', meals: [] });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'nutritionPlans', clientId));
    setNutritionForm({
      clientId,
      body: snapshot.exists() ? snapshot.data().body || '' : '',
      meals: snapshot.exists() ? normalizePlanMeals(snapshot.data().meals) : []
    });
  }

  useEffect(() => {
    if (!db || !isAdmin || !selectedClientId) {
      setClientFiles([]);
      setFilesLoading(false);
      return undefined;
    }
    setFilesLoading(true);
    setFileError('');
    const filesQuery = query(collection(db, 'clientFiles'), where('clientId', '==', selectedClientId));
    const unsubscribe = onSnapshot(
      filesQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setClientFiles(rows);
        setFilesLoading(false);
      },
      (err) => {
        console.warn('Error loading client files:', err);
        setFilesLoading(false);
      }
    );
    return () => unsubscribe();
  }, [isAdmin, selectedClientId]);

  async function handleUploadClientFile(file, meta) {
    if (!db || !selectedClientId || !file) return false;
    setFileUploading(true);
    setFileError('');
    try {
      const resourceType = meta.kind === 'video' ? 'video' : meta.kind === 'pdf' ? 'auto' : 'image';
      const url = await uploadToCloudinary(file, resourceType, `clients/${selectedClientId}/files`);
      if (!url) throw new Error(t('admin.files.uploadFailed', 'Upload failed. Please try again.'));
      await addDoc(collection(db, 'clientFiles'), {
        clientId: selectedClientId,
        title: meta.title || '',
        description: meta.description || '',
        kind: meta.kind,
        fileName: file.name || '',
        mimeType: file.type || '',
        sizeBytes: file.size || 0,
        url,
        resourceType,
        createdBy: user?.uid || 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setFileError('');
      return true;
    } catch (err) {
      setFileError(err?.message || t('admin.files.uploadFailed', 'Upload failed. Please try again.'));
      return false;
    } finally {
      setFileUploading(false);
    }
  }

  async function handleDeleteClientFile(file) {
    if (!db || !file?.id) return;
    if (!window.confirm(t('admin.files.confirmDelete', 'Delete this file? The client will no longer see it.'))) return;
    try {
      await deleteDoc(doc(db, 'clientFiles', file.id));
      setClientFiles((current) => current.filter((item) => item.id !== file.id));
    } catch (err) {
      setFileError(err?.message || t('admin.saveFailed', 'Failed to save.'));
    }
  }

  function addMealItemsFromLines(mealId, rawItems) {
    const items = (Array.isArray(rawItems) ? rawItems : []).map(normalizePlanItem).filter((item) => item.name);
    if (items.length === 0) return 0;
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, items: [...(meal.items || []), ...items] } : meal))
    }));
    return items.length;
  }

  async function saveNewItemsToLibrary() {
    if (!db || planLibSaving) return;
    const existingNames = new Set((foods || []).map((food) => String(food.name || '').trim().toLowerCase()));
    const seen = new Set();
    const fresh = [];
    (nutritionForm.meals || []).forEach((meal) => {
      (meal.items || []).forEach((item) => {
        const name = String(item.name || '').trim();
        const key = name.toLowerCase();
        if (!name || existingNames.has(key) || seen.has(key)) return;
        seen.add(key);
        fresh.push({
          name,
          quantity: String(item.quantity ?? ''),
          unit: String(item.unit ?? ''),
          calories: toFiniteOrZero(item.calories),
          protein: toFiniteOrZero(item.protein),
          carbs: toFiniteOrZero(item.carbs),
          fats: toFiniteOrZero(item.fats)
        });
      });
    });
    if (fresh.length === 0) {
      setPlanParseStatus(t('admin.nutritionPlan.libraryNone', 'No new items — everything is already in the library.'));
      return;
    }
    setPlanLibSaving(true);
    try {
      const created = [];
      for (const item of fresh) {
        const ref = await addDoc(collection(db, 'foods'), {
          ...item,
          category: 'meal',
          isActive: true,
          ingredients: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        created.push({ id: ref.id, ...item, category: 'meal', isActive: true, ingredients: '' });
      }
      setFoods((current) => [...current, ...created].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
      setPlanParseStatus(`${fresh.length} — ${t('admin.nutritionPlan.librarySaved', 'new items saved to the food library.')}`);
    } catch (err) {
      setPlanParseStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setPlanLibSaving(false);
    }
  }

  async function saveNutritionPlan(event) {
    event.preventDefault();
    if (!nutritionForm.clientId) return;
    setNutritionStatus('');
    setNutritionSaving(true);
    setNutritionFailed(false);
    try {
      if (db) {
        const meals = normalizePlanMeals(nutritionForm.meals).filter((meal) => meal.title || (meal.items || []).length > 0 || meal.notes);
        await setDoc(
          doc(db, 'nutritionPlans', nutritionForm.clientId),
          { body: nutritionForm.body, meals, updatedAt: serverTimestamp() },
          { merge: true }
        );
        setNutritionForm((current) => ({ ...current, meals }));
        await notifyClientSafely({
          type: 'nutrition',
          title: t('admin.notifications.planUpdatedTitle', 'Nutrition plan updated'),
          body: t('admin.notifications.planUpdatedBody', 'Coach Malek updated your nutrition plan. Check My Plan for details.'),
          recipientType: 'client',
          recipientId: nutritionForm.clientId,
          actionType: 'nav_tab',
          actionTarget: 'nutrition'
        });
      }
      setNutritionStatus(t('admin.saved'));
    } catch (err) {
      setNutritionFailed(true);
      setNutritionStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setNutritionSaving(false);
    }
  }

  async function clearNutritionPlan() {
    if (!nutritionForm.clientId || !db) return;
    if (!window.confirm(t('admin.confirmClearPlan'))) return;
    await deleteDoc(doc(db, 'nutritionPlans', nutritionForm.clientId));
    setNutritionForm((current) => ({ ...current, body: '', meals: [] }));
    setNutritionStatus(t('admin.saved'));
  }

  async function loadClientChart(clientId) {
    setChartStatus('');
    setChartForm({ clientId, title: t('admin.chartDefaultTitle'), metrics: [createMetricFromPreset('waist', t)] });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'progressCharts', clientId));
    if (snapshot.exists()) {
      const data = normalizeProgressChart(snapshot.data(), t);
      setChartForm({
        clientId,
        title: data.title || t('admin.chartDefaultTitle'),
        metrics: data.metrics.length ? data.metrics : [createMetricFromPreset('waist', t)]
      });
    }
  }

  function addChartMetric(presetId) {
    setChartForm((current) => ({
      ...current,
      metrics: [...current.metrics, createMetricFromPreset(presetId, t)]
    }));
  }

  function updateChartMetric(metricIndex, patch) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) => (i === metricIndex ? { ...metric, ...patch } : metric))
    }));
  }

  function removeChartMetric(metricIndex) {
    setChartForm((current) => ({ ...current, metrics: current.metrics.filter((_, i) => i !== metricIndex) }));
  }

  function addChartPoint(metricIndex) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex ? { ...metric, points: [...metric.points, { date: '', value: '', note: '' }] } : metric
      )
    }));
  }

  function updateChartPoint(metricIndex, pointIndex, field, value) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex
          ? {
              ...metric,
              points: metric.points.map((point, j) => (j === pointIndex ? { ...point, [field]: value } : point))
            }
          : metric
      )
    }));
  }

  function removeChartPoint(metricIndex, pointIndex) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex ? { ...metric, points: metric.points.filter((_, j) => j !== pointIndex) } : metric
      )
    }));
  }

  async function saveChart(event) {
    event.preventDefault();
    setChartStatus('');
    setChartSaving(true);
    setChartFailed(false);
    if (!chartForm.clientId) {
      setChartStatus(t('admin.chartSelectRequired'));
      setChartSaving(false);
      return;
    }
    if (!db) {
      setChartStatus(t('checkout.notConfigured'));
      setChartSaving(false);
      return;
    }
    const metrics = chartForm.metrics
      .map((metric, index) => normalizeChartMetric(metric, index, t))
      .filter((metric) => metric.points.length > 0);
    if (metrics.length === 0) {
      setChartStatus(t('admin.chartNeedsData'));
      setChartSaving(false);
      return;
    }
    const selectedClient = clients.find((client) => client.id === chartForm.clientId);
    try {
      await setDoc(
        doc(db, 'progressCharts', chartForm.clientId),
        {
          clientId: chartForm.clientId,
          clientName: selectedClient?.displayName || selectedClient?.email || '',
          title: chartForm.title || t('admin.chartDefaultTitle'),
          metrics,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setChartForm((current) => ({ ...current, title: current.title || t('admin.chartDefaultTitle'), metrics }));
      setChartStatus(t('admin.chartSavedFor', 'Chart saved for client.'));
    } catch (error) {
      setChartFailed(true);
      setChartStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setChartSaving(false);
    }
  }

  async function approveAccount(client) {
    if (!db || !client?.id) return;
    await updateDoc(doc(db, 'users', client.id), { accountApproved: true, updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, accountApproved: true } : item)));
    await notifyClientSafely({
      id: `account_approved_${client.id}`,
      type: 'reservation',
      title: t('admin.notifications.accountApprovedTitle', 'Account approved'),
      body: t('admin.notifications.accountApprovedBody', 'Your account was approved. Choose your package and submit payment to continue.'),
      recipientType: 'client',
      recipientId: client.id,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function activateClient(client) {
    if (!db) return;
    // Only an ACTIVE free week is protected. A client whose free week already
    // ended but who paid can still be activated normally; they do not need a
    // separate plan change first.
    if (isFreeWeekActive(client)) {
      setStatus(t('admin.clientMgmt.freeNoActivate', 'This client is still in their active free week. Change the plan to Paid first, then activate.'));
      return;
    }
    const period = getSubscriptionInfo(client);
    const needsFreshPeriod = period.endMs == null || period.endMs <= Date.now();
    const sourcePackage = packages.find((pkg) => pkg.id === (client.packageId || client.purchasedPackageId)) || packages[0];
    const months = period.durationMonths || getPackageDurationMonths(sourcePackage, overrides) || 1;
    const updates = {
      subscriptionStatus: 'active',
      accountApproved: true,
      // The active paid subscription wins over any stale free plan immediately.
      plan: 'paid',
      updatedAt: serverTimestamp()
    };
    if (needsFreshPeriod) {
      // Manual reactivation of an overdue/undated account starts a fresh paid
      // window; otherwise the hourly sweep would flip it back immediately.
      updates.purchasedAt = serverTimestamp();
      updates.purchasedPackageDurationMonths = months;
    }
    await updateDoc(doc(db, 'users', client.id), updates);
    setClients((current) => current.map((item) => (item.id === client.id
      ? { ...item, ...updates, ...(needsFreshPeriod ? { purchasedAt: new Date(), purchasedPackageDurationMonths: months } : {}) }
      : item)));
    await notifyClientSafely({
      id: `sub_active_${client.id}_direct`,
      type: 'reservation',
      title: t('admin.notifications.subscriptionActiveTitle', 'Subscription activated'),
      body: t('admin.notifications.subscriptionActiveBody', 'Your coaching subscription is now active. Open your dashboard to start.'),
      recipientType: 'client',
      recipientId: client.id,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function pauseClient(client) {
    if (!db) return;
    await updateDoc(doc(db, 'users', client.id), { subscriptionStatus: 'paused', updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, subscriptionStatus: 'paused' } : item)));
  }

  async function removeClient(client) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmRemove'))) return;
    await deleteDoc(doc(db, 'users', client.id));
    setClients((current) => current.filter((item) => item.id !== client.id));
  }

  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [clientPackageFilter, setClientPackageFilter] = useState('all');
  const [clientPlanFilter, setClientPlanFilter] = useState('all');
  const [reservationSearchTerm, setReservationSearchTerm] = useState('');

  const pendingReservations = reservations.filter((r) => r.status === 'pending');
  const pendingProposedPlans = adminProposedPlans.filter((p) => p.status === 'pending');
  const pendingSupportTickets = supportTickets.filter((ticket) => (ticket.status || 'new') === 'new');

  async function updateSupportTicketStatus(ticket, status) {
    if (!db || !ticket?.id) return;
    try {
      await updateDoc(doc(db, 'supportTickets', ticket.id), { status, updatedAt: serverTimestamp() });
      setSupportTickets((current) => current.map((item) => (item.id === ticket.id ? { ...item, status } : item)));
      setStatus(status === 'resolved' ? t('admin.support.resolved', 'Support ticket marked as resolved.') : t('admin.support.reopened', 'Support ticket reopened.'));
    } catch (err) {
      console.warn('Failed to update support ticket:', err);
      setStatus(t('admin.support.updateFailed', 'Failed to update support ticket.'));
    }
  }
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const newClients = clients.filter((c) => c.createdAt?.seconds && new Date(c.createdAt.seconds * 1000) > thirtyDaysAgo);
  const prevNewClients = clients.filter((c) => {
    if (!c.createdAt?.seconds) return false;
    const joined = new Date(c.createdAt.seconds * 1000);
    return joined <= thirtyDaysAgo && joined > sixtyDaysAgo;
  });
  const weekReservations = reservations.filter((r) => r.createdAt?.seconds && new Date(r.createdAt.seconds * 1000) > sevenDaysAgo);
  const filteredReservations = reservations.filter((reservation) => {
    const term = reservationSearchTerm.toLowerCase().trim();
    if (!term) return true;
    const haystack = `${reservation.name || ''} ${reservation.contact || ''} ${reservation.packageId || ''} ${reservation.status || ''}`.toLowerCase();
    return haystack.includes(term);
  });
  const activeClients = clients.filter((c) => c.subscriptionStatus === 'active');
  const expiredClients = clients.filter((c) => c.subscriptionStatus === 'paused' || c.subscriptionStatus === 'expired');

  const filteredClients = clients.filter((client) => {
    const nameEmail = `${client.displayName || ''} ${client.email || ''}`.toLowerCase();
    const matchesSearch = !clientSearchTerm || nameEmail.includes(clientSearchTerm.toLowerCase().trim());
    const matchesStatus = clientStatusFilter === 'all' || (client.subscriptionStatus || 'pending') === clientStatusFilter;
    const matchesPackage = clientPackageFilter === 'all' || client.packageId === clientPackageFilter;
    const matchesPlan = clientPlanFilter === 'all'
      || (clientPlanFilter === 'free' && isFreePlan(client))
      || (clientPlanFilter === 'paid' && !isFreePlan(client))
      || (clientPlanFilter === 'free_active' && isFreeWeekActive(client))
      || (clientPlanFilter === 'free_expired' && isFreeWeekExpired(client));
    return matchesSearch && matchesStatus && matchesPackage && matchesPlan;
  });

  const statusRank = (client) => {
    if (client.accountApproved === false) return 0;
    const sub = client.subscriptionStatus || 'pending';
    if (sub === 'pending') return 1;
    if (sub === 'active') return 2;
    return 3;
  };
  const sortedClients = [...filteredClients].sort((a, b) => statusRank(a) - statusRank(b));
  // Active free-week clients are not waiting for approval, so they must not be
  // reported as pending reviews just because their accountApproved flag is false.
  const pendingClientsCount = clients.filter((c) => !isFreeWeekActive(c) && (
    c.accountApproved === false || (c.accountApproved !== false && (c.subscriptionStatus || 'pending') === 'pending')
  )).length;
  const pendingAccountClients = clients.filter((c) => c.accountApproved === false);

  const docTime = (item) => item?.createdAt?.seconds || 0;
  const recentActivity = [
    ...reservations.map((r) => ({ key: `res-${r.id}`, time: docTime(r), kind: 'reservation', title: `${t('admin.requestsInbox.types.reservation', 'Package Reservation')}: ${r.name || t('admin.unknownClient')}`, body: `${r.packageId?.toUpperCase()} · ${r.status}`, tab: 'subscriptions' })),
    ...adminProposedPlans.map((p) => ({ key: `plan-${p.id}`, time: docTime(p), kind: 'plan', title: `${t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}: ${p.userName || 'Client'}`, body: `${p.status}`, tab: 'requests' })),
    ...supportTickets.map((ticket) => ({ key: `support-${ticket.id}`, time: docTime(ticket), kind: 'support', title: `${t('admin.requestsInbox.types.support', 'Support message')}: ${ticket.name || t('admin.unknownClient')}`, body: `${ticket.status || 'new'}`, tab: 'requests' })),
    ...clients.map((c) => ({ key: `client-${c.id}`, time: docTime(c), kind: 'client', title: `${t('admin.clientMgmt.title', 'Client Directory')}: ${c.displayName || c.email || t('admin.unknownClient')}`, body: `${c.subscriptionStatus || 'pending'}`, tab: 'clients', clientId: c.id }))
  ].sort((a, b) => b.time - a.time).slice(0, 5);

  // Unified financial ledger: auto-includes every client purchase (from the
  // client records + purchase history), every checkout reservation, and every
  // manually-added revenue row. Admin edits to any row are stored in
  // `revenueOverrides` (keyed by the stable row key) and applied on top.
  //
  // A checkout reservation and the client purchase it produces are the SAME
  // payment, so a confirmed reservation is dropped when a matching client row
  // exists. Reservations that are still pending/rejected are kept (shown) but
  // never counted toward revenue.
  const ledgerVisibleRows = (() => {
    const toMs = (value) => {
      if (!value) return 0;
      if (typeof value === 'number') return value;
      if (typeof value.seconds === 'number') return value.seconds * 1000;
      const parsed = new Date(value).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    const normKey = (value) => String(value || '').toLowerCase().replace(/\D/g, '') || String(value || '').toLowerCase().trim();
    const applyOverride = (row) => {
      const ov = revenueOverrides[row.key];
      if (!ov) return row;
      const overriddenTrial = ov.isTrial != null ? Boolean(ov.isTrial) : row.isTrial;
      return {
        ...row,
        clientName: ov.clientName != null && ov.clientName !== '' ? ov.clientName : row.clientName,
        amount: ov.amount != null ? Number(ov.amount) : row.amount,
        packageId: ov.packageId != null && ov.packageId !== '' ? ov.packageId : row.packageId,
        dateValue: ov.dateValue != null && ov.dateValue !== '' ? ov.dateValue : row.dateValue,
        dateMs: ov.dateValue != null && ov.dateValue !== '' ? new Date(`${String(ov.dateValue).slice(0, 10)}T00:00:00`).getTime() : row.dateMs,
        isTrial: overriddenTrial,
        status: overriddenTrial ? 'trial' : (row.source === 'manual' ? 'manual' : row.status),
        hidden: ov.hidden === true,
        overridden: true
      };
    };
    const rows = [];

    // 1) Confirmed / historical purchases recorded on each client document.
    clients.forEach((c) => {
      const name = c.displayName || c.email || t('admin.unknownClient');
      const snapshots = [];
      if (c.purchaseSnapshot) snapshots.push(c.purchaseSnapshot);
      if (Array.isArray(c.purchaseHistory)) snapshots.push(...c.purchaseHistory);
      if (snapshots.length === 0 && (c.paidAmount != null || c.purchasedAt)) {
        snapshots.push({
          packageId: c.purchasedPackageId,
          packageName: c.purchasedPackageName,
          paidPrice: c.paidAmount,
          originalPrice: c.purchasedOriginalPrice,
          discountPercentage: c.purchaseDiscount,
          subscriptionDate: c.purchasedAt
        });
      }
      snapshots.forEach((snap, index) => {
        const dateValue = snap.subscriptionDate || c.purchasedAt || c.createdAt;
        rows.push(applyOverride({
          key: `client-${c.id}-${index}`,
          source: 'client',
          clientId: c.id,
          clientName: name,
          email: c.email || '',
          contact: c.phone || c.contact || '',
          packageId: snap.packageId || c.purchasedPackageId || null,
          packageName: snap.packageName || null,
          amount: snap.paidPrice ?? c.paidAmount ?? 0,
          dateValue,
          dateMs: toMs(dateValue),
          status: c.subscriptionStatus || 'active',
          removable: true
        }));
      });
    });

    // 2) Checkout reservations. Drop confirmed ones already represented by a
    // client purchase so the same payment is never shown or counted twice.
    const clientIdentity = new Set(
      rows.map((r) => `${normKey(r.email || r.contact)}|${r.packageId || ''}`)
    );
    reservations.forEach((r) => {
      const status = r.status || 'pending';
      const confirmed = status === 'confirmed' || status === 'approved' || status === 'active';
      const canonicalSnapshot = getCanonicalReservationSnapshot(r, packages, overrides, t, language);
      // Pending reservations were created by the client, so their
      // pricingSnapshot is untrusted: derive the amount from the package data.
      // Confirmed reservations carry the snapshot written by the admin confirm
      // flow, which is the amount the client was actually charged.
      const snap = confirmed
        ? (r.pricingSnapshot || canonicalSnapshot || {})
        : (canonicalSnapshot || {});
      const amount = confirmed
        ? (snap.paidPrice ?? r.paidPrice ?? r.customAmount ?? null)
        : (snap.paidPrice ?? 0);
      const dateValue = snap.subscriptionDate || r.confirmedAt || r.createdAt;
      const identity = `${normKey(r.contact || snap.email)}|${snap.packageId || r.packageId || ''}`;
      if (confirmed && clientIdentity.has(identity)) return;
      rows.push(applyOverride({
        key: `res-${r.id}`,
        source: 'reservation',
        clientName: r.name || r.contact || t('admin.unknownClient'),
        email: r.contact || '',
        contact: r.contact || '',
        packageId: snap.packageId || r.packageId || null,
        packageName: snap.packageName || null,
        amount: amount ?? 0,
        dateValue,
        dateMs: toMs(dateValue),
        status,
        removable: true
      }));
    });

    // 3) Manual revenue entries.
    financialEntries.forEach((e) => {
      const dateValue = e.date || e.dateKey || e.createdAt;
      rows.push(applyOverride({
        key: `manual-${e.id}`,
        id: e.id,
        source: 'manual',
        clientName: e.clientName || t('admin.unknownClient'),
        email: '',
        packageId: e.packageId || null,
        packageName: null,
        amount: Number(e.amount) || 0,
        dateValue,
        dateMs: toMs(dateValue),
        status: e.isTrial ? 'trial' : 'manual',
        isTrial: !!e.isTrial,
        removeUser: !!e.removeUser,
        note: e.note || '',
        removable: true
      }));
    });

    // Dedupe accidental repeat subscriptions: same client + package -> keep the
    // single latest (newest) entry so totals aren't inflated by mistakes.
    const deduped = [];
    const bestByKey = new Map();
    rows.forEach((row) => {
      if (row.source === 'manual') {
        deduped.push(row);
        return;
      }
      const identity = `${normKey(row.email || row.contact || row.clientName)}|${row.packageId || ''}`;
      const prev = bestByKey.get(identity);
      if (!prev || row.dateMs > prev.dateMs) bestByKey.set(identity, row);
    });
    bestByKey.forEach((row) => deduped.push(row));

    return deduped.sort((a, b) => b.dateMs - a.dateMs);
  })();

  // Rows removed by the admin are hidden from the ledger (kept in overrides so
  // they can be restored). `ledgerRows` excludes them; `ledgerHiddenRows` holds
  // them for the "show removed" view.
  const ledgerRows = ledgerVisibleRows.filter((row) => !row.hidden);
  const ledgerHiddenRows = ledgerVisibleRows.filter((row) => row.hidden);

  const filteredLedgerRows = ledgerRows.filter((row) => {
    const term = ledgerSearch.toLowerCase().trim();
    if (!term) return true;
    const haystack = `${row.clientName || ''} ${row.email || ''} ${row.packageId || ''} ${row.status || ''}`.toLowerCase();
    return haystack.includes(term);
  });

  // A row counts toward revenue only when it is genuinely a paid entry: not a
  // trial and not a still-pending or rejected reservation.
  const isPaidRow = (row) => !row.isTrial && row.status !== 'trial' && row.status !== 'pending' && row.status !== 'rejected';
  const ledgerTotal = ledgerRows.reduce((sum, row) => sum + (isPaidRow(row) ? Number(row.amount) || 0 : 0), 0);
  const paidRows = ledgerRows.filter(isPaidRow);
  const ledgerPaidCount = paidRows.length;
  const ledgerTrialCount = ledgerRows.filter((row) => row.isTrial || row.status === 'trial').length;

  const [notifications, setNotifications] = useState([]);
  const [readNotificationIds, setReadNotificationIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('elevate-admin-read-notifs') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('elevate-admin-read-notifs', JSON.stringify(readNotificationIds));
    } catch (e) {
      console.warn('Could not save read notification state', e);
    }
  }, [readNotificationIds]);

  // Derived Admin Notifications from real-time state events
  useEffect(() => {
    const derived = [];
    reservations.filter((r) => r.status === 'pending').forEach((res) => {
      derived.push({
        id: `res-${res.id}`,
        type: 'reservation',
        title: `${t('admin.requestsInbox.types.reservation', 'Package Reservation')}: ${res.name || 'Client'}`,
        body: `${res.packageId?.toUpperCase()} package requested via ${res.paymentMethod?.toUpperCase()}`,
        time: res.createdAt?.seconds ? new Date(res.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'subscriptions'
      });
    });
    adminProposedPlans.filter((p) => p.status === 'pending').forEach((plan) => {
      derived.push({
        id: `plan-${plan.id}`,
        type: 'proposed_plan',
        title: `${t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Request')}: ${plan.userName || 'Client'}`,
        body: plan.body ? `${plan.body.substring(0, 70)}...` : 'Proposed meal modifications',
        time: plan.createdAt?.seconds ? new Date(plan.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'requests'
      });
    });
    const subThirtyDaysAgo = new Date();
    subThirtyDaysAgo.setDate(subThirtyDaysAgo.getDate() - 30);
    clients.filter((c) => c.createdAt?.seconds && new Date(c.createdAt.seconds * 1000) > subThirtyDaysAgo).forEach((client) => {
      derived.push({
        id: `client-${client.id}`,
        type: 'new_client',
        title: `New Client Registration: ${client.displayName || client.email}`,
        body: `Registered with status ${client.subscriptionStatus || 'pending'}`,
        time: client.createdAt?.seconds ? new Date(client.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'clients'
      });
    });
    setNotifications(derived);
  }, [reservations, adminProposedPlans, supportTickets, clients, t]);

  const unreadNotifications = notifications.filter((n) => !readNotificationIds.includes(n.id));

  const navTabs = [
    ['overview', t('admin.nav.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />, 'var(--brass)'],
    ['website', t('admin.nav.website', 'Website / CMS'), <Globe2 key="web" size={16} />, 'var(--moss)'],
    ['clients', t('admin.nav.clients', 'Clients'), <UserRound key="cl" size={16} />, 'var(--plum)'],
    ['subscriptions', t('admin.nav.subscriptions', 'Subscriptions'), <CircleDollarSign key="sub" size={16} />, 'var(--tab-info)'],
    ['nutrition', t('admin.nav.nutrition', 'Plans'), <Apple key="nu" size={16} />, 'var(--danger)'],
    ['progress', t('admin.nav.progress', 'Coach Metrics'), <BarChart3 key="pr" size={16} />, 'var(--brass)'],
    ['videos', t('admin.nav.videos', 'Videos / Media'), <Video key="vid" size={16} />, 'var(--moss)'],
    ['requests', t('admin.nav.requests', 'Requests / Inbox'), <Send key="req" size={16} />, 'var(--plum)'],
    ['notifications', t('admin.nav.notifications', 'Notifications'), <Sparkles key="notif" size={16} />, 'var(--tab-info)'],
    ['settings', t('admin.nav.settings', 'Settings'), <Bot key="st" size={16} />, 'var(--danger)']
  ];

  if (!isAdmin) {
    return (
      <main className="section admin-view">
        <div className="guard-panel">
          <Shield size={30} />
          <h1>{t('admin.title')}</h1>
          <p>{t('admin.guard')}</p>
        </div>
    </main>
  );
}

  return (
    <main className="admin-page admin-view">
      <div className="admin-layout">
      <header className="admin-header">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="admin-title-row">
        <div>
          <p className="eyebrow">Elevate with Malek</p>
          <h1>{t('admin.title', 'Admin Control Center')}</h1>
          <p className="admin-subtitle">{t('admin.subtitle', 'Complete management and oversight for clients, content, subscriptions, and AI coaching.')}</p>
        </div>
        <span className="subscription-pill active">{language.toUpperCase()}</span>
      </div>
      </header>

      <nav className="admin-nav dashboard-tabs-bar admin-nav-bar discrete-tabs" aria-label="Admin Sections">
        {navTabs.map(([key, label, icon, accent]) => {
          const isActive = adminTab === key;
          return (
            <button
              key={key}
              type="button"
              className={`tab-btn ${isActive ? 'active' : ''}`}
              style={{ '--tab-accent': accent }}
              onClick={() => setAdminTab(key)}
            >
              {icon}
              <span className="tab-label">
                {label}
                {isActive && <span className="tab-shine" aria-hidden="true" />}
              </span>
              {key === 'requests' && (pendingReservations.length + pendingProposedPlans.length + pendingSupportTickets.length > 0) && (
                <span className="nav-badge">{pendingReservations.length + pendingProposedPlans.length + pendingSupportTickets.length}</span>
              )}
            </button>
          );
        })}
      </nav>

      <section className="admin-section" aria-label={navTabs.find(([key]) => key === adminTab)?.[1] || 'Admin section'}>
        <div className="admin-section-head">
          <p className="eyebrow">{t('admin.title', 'Admin Control Center')}</p>
          <h2>{navTabs.find(([key]) => key === adminTab)?.[1]}</h2>
        </div>

      {adminTab === 'overview' && (
        <div className="admin-grid">
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><UserRound size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.totalClients', 'Total Clients')}</span>
                <strong>{clients.length}</strong>
                <span className="summary-sub">{newClients.length} {t('admin.overview.newClients', 'New in last 30d')}</span>
                <TrendBadge current={newClients.length} previous={prevNewClients.length} t={t} />
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><CircleDollarSign size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingApprovals', 'Pending Approvals')}</span>
                <strong>{pendingReservations.length}</strong>
                <span className="summary-sub">
                  {t('admin.overview.recentPurchases', 'Awaiting payment verification')}
                  {weekReservations.length > 0 ? ` · ${weekReservations.length} ${t('admin.overview.submitted7d', 'submitted in the last 7 days')}` : ''}
                </span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Apple size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingRequests', 'Pending Plan Proposals')}</span>
                <strong>{pendingProposedPlans.length}</strong>
                <span className="summary-sub">{t('admin.overview.recentPlanRequests', 'Requires meal plan review')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Shield size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.activeSubscriptions', 'Active Subscriptions')}</span>
                <strong>{activeClients.length}</strong>
                <span className="summary-sub">{expiredClients.length} {t('admin.overview.expiredSubscriptions', 'Expired / Paused')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><UserRound size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingAccounts', 'Accounts Awaiting Approval')}</span>
                <strong>{pendingAccountClients.length}</strong>
                <span className="summary-sub">{t('admin.overview.pendingAccountsHint', 'Approve accounts so clients can subscribe')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Sparkles size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.unreadNotifications', 'Unread Notifications')}</span>
                <strong>{adminUnreadCount}</strong>
                <span className="summary-sub">{t('admin.overview.unreadNotificationsHint', 'Across all admin events')}</span>
              </div>
            </div>
          </div>

          {/* FINANCIAL LEDGER — all payments, clients & manual entries (auto-registered) */}
          <section className="tool-panel wide">
            <div className="panel-title flex-between">
              <div className="flex-title">
                <CircleDollarSign size={20} />
                <h2>{t('admin.financial.title', 'Financial Transactions')}</h2>
              </div>
              <div className="result-slot-actions">
                <input
                  type="search"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder={t('admin.financial.search', 'Search client, package, status…')}
                  style={{ minWidth: '220px' }}
                />
                <button type="button" className="primary-action compact" onClick={() => setFinancialShowAdd((v) => !v)}>
                  <Plus size={16} /> {t('admin.financial.addRecord', 'Add Record')}
                </button>
                {ledgerHiddenRows.length > 0 && (
                  <button type="button" className="text-button" onClick={() => setFinancialShowHidden((v) => !v)}>
                    {financialShowHidden
                      ? t('admin.financial.hideRemoved', 'Hide removed')
                      : `${t('admin.financial.showRemoved', 'Show removed')} (${ledgerHiddenRows.length})`}
                  </button>
                )}
              </div>
            </div>
            <p className="admin-hint">{t('admin.financial.ledgerHint', 'Every client purchase, checkout payment, and manual entry — newest first. New clients and payments are added automatically. Trial accounts are excluded from the total.')}</p>

            <div className="ledger-summary">
              <div className="ledger-stat">
                <span className="ledger-stat-label">{t('admin.financial.totalRecords', 'Total Records')}</span>
                <span className="ledger-stat-value">{ledgerRows.length}</span>
              </div>
              <div className="ledger-stat">
                <span className="ledger-stat-label">{t('admin.financial.paidClients', 'Paid Clients')}</span>
                <span className="ledger-stat-value">{ledgerPaidCount}</span>
              </div>
              <div className="ledger-stat highlighted">
                <span className="ledger-stat-label">{t('admin.financial.totalAmount', 'Total Amount')}</span>
                <span className="ledger-stat-value">{formatEgp(ledgerTotal, language)}</span>
              </div>
              <div className="ledger-stat trial">
                <span className="ledger-stat-label">{t('admin.financial.trialCount', 'Trial Accounts')}</span>
                <span className="ledger-stat-value">{ledgerTrialCount}</span>
              </div>
            </div>

            {financialShowAdd && (
              <form className="admin-form" onSubmit={addManualRevenue} style={{ marginTop: '1rem', marginBottom: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
                  <label>
                    {t('admin.financial.clientName', 'Client Name')}
                    <input value={financialAddForm.clientName} onChange={(e) => setFinancialAddForm({ ...financialAddForm, clientName: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.amount', 'Amount (EGP)')}
                    <input type="number" min={0} value={financialAddForm.amount} onChange={(e) => setFinancialAddForm({ ...financialAddForm, amount: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.package', 'Package')}
                    <select value={financialAddForm.packageId} onChange={(e) => setFinancialAddForm({ ...financialAddForm, packageId: e.target.value })}>
                      <option value="">{t('admin.financial.packageNone', 'None')}</option>
                      {packages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>{getPackageText(t, pkg.id, overrides, language).name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('admin.financial.date', 'Date')}
                    <input type="date" value={financialAddForm.date} onChange={(e) => setFinancialAddForm({ ...financialAddForm, date: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.note', 'Note')}
                    <input value={financialAddForm.note} onChange={(e) => setFinancialAddForm({ ...financialAddForm, note: e.target.value })} />
                  </label>
                </div>
                <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem' }}>
                  <button className="primary-action compact" type="submit" disabled={financialSaving}>
                    {financialSaving ? t('admin.uploading', 'Saving...') : t('admin.financial.saveRecord', 'Save Record')}
                  </button>
                  <button className="text-button" type="button" onClick={() => setFinancialShowAdd(false)}>{t('admin.cancel', 'Cancel')}</button>
                </div>
              </form>
            )}

            {financialEditId && (
              <form onSubmit={(e) => { e.preventDefault(); const row = ledgerRows.find((r) => r.key === financialEditId); if (row) saveRowOverride(row, financialEditForm); }} style={{ marginTop: '1rem', marginBottom: '1rem', border: '1px solid var(--line)', padding: '1rem', borderRadius: '8px', background: 'var(--panel)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
                  <label>
                    {t('admin.financial.clientName', 'Client Name')}
                    <input value={financialEditForm.clientName} onChange={(e) => setFinancialEditForm({ ...financialEditForm, clientName: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.amount', 'Amount (EGP)')}
                    <input type="number" min={0} value={financialEditForm.amount} onChange={(e) => setFinancialEditForm({ ...financialEditForm, amount: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.package', 'Package')}
                    <select value={financialEditForm.packageId} onChange={(e) => setFinancialEditForm({ ...financialEditForm, packageId: e.target.value })}>
                      <option value="">{t('admin.financial.packageNone', 'None')}</option>
                      {packages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>{getPackageText(t, pkg.id, overrides, language).name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('admin.financial.date', 'Date')}
                    <input type="date" value={financialEditForm.date} onChange={(e) => setFinancialEditForm({ ...financialEditForm, date: e.target.value })} />
                  </label>
                  <label>
                    {t('admin.financial.note', 'Note')}
                    <input value={financialEditForm.note} onChange={(e) => setFinancialEditForm({ ...financialEditForm, note: e.target.value })} />
                  </label>
                </div>
                <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem' }}>
                  <button className="primary-action compact" type="submit" disabled={financialSaving}>
                    {financialSaving ? t('admin.uploading', 'Saving...') : t('admin.financial.saveChanges', 'Save Changes')}
                  </button>
                  <button className="text-button" type="button" onClick={cancelFinancialEdit}>{t('admin.cancel', 'Cancel')}</button>
                </div>
              </form>
            )}

            <div className="ledger-table-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th className="col-client">{t('admin.financial.colClient', 'Client')}</th>
                    <th className="col-package">{t('admin.financial.colPackage', 'Package')}</th>
                    <th className="col-amount">{t('admin.financial.colAmount', 'Amount')}</th>
                    <th className="col-date">{t('admin.financial.colDate', 'Date')}</th>
                    <th className="col-status">{t('admin.financial.colStatus', 'Status')}</th>
                    <th className="col-actions">{t('admin.financial.colActions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="ledger-empty">{t('admin.financial.noRecords', 'No financial records yet.')}</td>
                    </tr>
                  ) : (
                    filteredLedgerRows.map((row) => {
                      const initials = (row.clientName || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
                      const isTrial = row.isTrial || row.status === 'trial';
                      const isPending = row.status === 'pending';
                      const isRejected = row.status === 'rejected';
                      return (
                        <tr key={row.key} className={isTrial ? 'ledger-row-trial' : ''}>
                          <td className="col-client">
                            <div className="ledger-client">
                              <span className={`ledger-avatar${isTrial ? ' is-trial' : ''}`}>{initials || '?'}</span>
                              <div className="ledger-client-info">
                                <span className="ledger-client-name">{row.clientName}</span>
                                <span className="ledger-client-meta">
                                  {row.email ? <span>{row.email}</span> : null}
                                  {row.source === 'reservation' && <span className="ledger-tag checkout">{t('admin.financial.fromCheckout', 'checkout')}</span>}
                                  {row.source === 'manual' && <span className="ledger-tag manual">{t('admin.financial.manualTag', 'manual')}</span>}
                                  {row.overridden && <span className="ledger-tag edited">{t('admin.financial.editedTag', 'edited')}</span>}
                                  {row.removeUser && <span className="ledger-tag">{t('admin.financial.userRemoved', 'user removed')}</span>}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="col-package">{row.packageId ? getPackageText(t, row.packageId, overrides, language).name : t('admin.financial.packageNone', 'None')}</td>
                          <td className="col-amount">
                            <span className={isTrial || isPending ? 'ledger-amount muted' : 'ledger-amount'}>{formatEgp(Number(row.amount) || 0, language)}</span>
                          </td>
                          <td className="col-date">{row.dateMs ? new Date(row.dateMs).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                          <td className="col-status">
                            {isTrial ? (
                              <span className="subscription-pill rejected ledger-pill">{t('admin.financial.trial', 'Trial')}</span>
                            ) : isPending ? (
                              <span className="subscription-pill ledger-pill">{t('admin.financial.pending', 'Pending')}</span>
                            ) : isRejected ? (
                              <span className="subscription-pill rejected ledger-pill">{t('admin.financial.rejected', 'Rejected')}</span>
                            ) : (
                              <span className="subscription-pill active ledger-pill">{t('admin.financial.paid', 'Paid')}</span>
                            )}
                          </td>
                          <td className="col-actions">
                            <div className="ledger-actions">
                              {row.overridden && (
                                <button className="icon-button" type="button" onClick={() => clearRowOverride(row)} title={t('admin.financial.resetOverride', 'Reset to original')}>
                                  <RotateCcw size={14} />
                                </button>
                              )}
                              <button className="icon-button" type="button" onClick={() => { startRowEdit(row); setFinancialShowAdd(false); }} title={t('admin.edit')}>
                                <Pencil size={14} />
                              </button>
                              <button
                                className="icon-button"
                                type="button"
                                onClick={() => saveRowOverride(row, { clientName: row.clientName, amount: row.amount, packageId: row.packageId || '', date: toDateInputValue(row.dateValue), isTrial: !isTrial, note: row.note || '', removeUser: !!row.removeUser })}
                                title={isTrial ? t('admin.financial.markPaid', 'Mark as Paid') : t('admin.financial.markTrial', 'Mark as Trial')}
                              >
                                {isTrial ? <Check size={14} /> : <Minus size={14} />}
                              </button>
                              {row.source === 'manual' && row.id ? (
                                <button className="icon-button" type="button" onClick={() => toggleRemoveUser(row.id)} title={row.removeUser ? t('admin.financial.restoreUser', 'Restore User') : t('admin.financial.removeUserFromRecord', 'Remove User from Record')}>
                                  {row.removeUser ? <UserRound size={14} /> : <X size={14} />}
                                </button>
                              ) : null}
                              <button className="icon-button danger" type="button" onClick={() => removeLedgerRow(row)} title={t('admin.financial.delete', 'Delete')}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                  {financialShowHidden && ledgerHiddenRows.map((row) => {
                    const initials = (row.clientName || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
                    return (
                      <tr key={row.key} className="ledger-row-hidden">
                        <td className="col-client">
                          <div className="ledger-client">
                            <span className="ledger-avatar is-hidden">{initials || '?'}</span>
                            <div className="ledger-client-info">
                              <span className="ledger-client-name">{row.clientName}</span>
                              <span className="ledger-client-meta">
                                {row.email ? <span>{row.email}</span> : null}
                                {row.source === 'reservation' && <span className="ledger-tag checkout">{t('admin.financial.fromCheckout', 'checkout')}</span>}
                                {row.source === 'manual' && <span className="ledger-tag manual">{t('admin.financial.manualTag', 'manual')}</span>}
                                <span className="ledger-tag removed">{t('admin.financial.removedTag', 'removed')}</span>
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="col-package">{row.packageId ? getPackageText(t, row.packageId, overrides, language).name : t('admin.financial.packageNone', 'None')}</td>
                        <td className="col-amount">
                          <span className="ledger-amount muted">{formatEgp(Number(row.amount) || 0, language)}</span>
                        </td>
                        <td className="col-date">{row.dateMs ? new Date(row.dateMs).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                        <td className="col-status">
                          <span className="subscription-pill rejected ledger-pill">{t('admin.financial.removedTag', 'removed')}</span>
                        </td>
                        <td className="col-actions">
                          <div className="ledger-actions">
                            <button className="icon-button" type="button" onClick={() => restoreLedgerRow(row)} title={t('admin.financial.restoreRow', 'Restore entry')}>
                              <RotateCcw size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tool-panel wide">
            <div className="panel-title">
              <Info size={20} className="text-accent" />
              <h2>{t('admin.overview.attentionTitle', 'What needs your attention right now?')}</h2>
            </div>
            {pendingReservations.length === 0 && pendingProposedPlans.length === 0 && pendingSupportTickets.length === 0 && pendingAccountClients.length === 0 ? (
              <div className="empty-state-box">
                <Plot className="figure-stage" intensity={0.55} play aria-label={t('admin.emptyFigureLabel', 'A bar chart with no data yet.')} />
                <p>{t('admin.overview.noAlerts', 'All caught up! No urgent pending actions requiring your attention.')}</p>
              </div>
            ) : (
              <div className="urgent-alerts-list">
                {pendingAccountClients.slice(0, 5).map((client) => (
                  <div key={client.id} className="urgent-alert-item">
                    <div className="alert-badge plan"><UserRound size={16} /></div>
                    <div className="alert-details">
                      <strong>{t('admin.overview.newAccountTitle', 'New Account Registration')}: {client.displayName || client.email || t('admin.unknownClient')}</strong>
                      <p>{client.email || ''}</p>
                    </div>
                    <button
                      type="button"
                      className="primary-action compact"
                      onClick={() => {
                        setSelectedClientId(client.id);
                        loadClientPlan(client.id);
                        loadClientChart(client.id);
                        loadClientPhotos(client.id);
                        setAdminTab('clients');
                      }}
                    >
                      {t('admin.overview.reviewAccount', 'Review Account')}
                    </button>
                  </div>
                ))}
                {pendingReservations.map((res) => (
                  <div key={res.id} className="urgent-alert-item">
                    <div className="alert-badge reservation"><CircleDollarSign size={16} /></div>
                    <div className="alert-details">
                      <strong>New Package Reservation: {res.name || t('admin.unknownClient')}</strong>
                      <p>{res.packageId?.toUpperCase()} · Payment via {res.paymentMethod?.toUpperCase()}</p>
                    </div>
                    <button type="button" className="primary-action compact" onClick={() => setAdminTab('subscriptions')}>
                      Review Reservation
                    </button>
                  </div>
                ))}
                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="urgent-alert-item">
                    <div className="alert-badge plan"><Apple size={16} /></div>
                    <div className="alert-details">
                      <strong>Meal Plan Variation Request: {plan.userName || 'Client'}</strong>
                      <p>{plan.body ? `${plan.body.substring(0, 80)}...` : 'Proposed meal changes'}</p>
                    </div>
                    <button type="button" className="primary-action compact" onClick={() => setAdminTab('requests')}>
                      Review Proposal
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="tool-panel wide">
            <div className="panel-title">
              <Activity size={20} />
              <h2>{t('admin.overview.recentActivity', 'Recent activity')}</h2>
            </div>
            {recentActivity.length === 0 ? (
              <p className="admin-hint">{t('admin.overview.noActivity', 'No activity yet. New registrations, reservations, and requests will appear here.')}</p>
            ) : (
              <div className="urgent-alerts-list">
                {recentActivity.map((item) => (
                  <div key={item.key} className="urgent-alert-item read">
                    <div className={`alert-badge ${item.kind === 'reservation' ? 'reservation' : item.kind === 'plan' ? 'plan' : ''}`}>
                      {item.kind === 'reservation' ? <CircleDollarSign size={16} /> : item.kind === 'plan' ? <Apple size={16} /> : <UserRound size={16} />}
                    </div>
                    <div className="alert-details">
                      <strong>{item.title}</strong>
                      <p>{item.body}</p>
                    </div>
                    <button
                      type="button"
                      className="switch-button"
                      onClick={() => {
                        if (item.clientId) {
                          setSelectedClientId(item.clientId);
                          loadClientPlan(item.clientId);
                          loadClientChart(item.clientId);
                          loadClientPhotos(item.clientId);
                        }
                        setAdminTab(item.tab);
                      }}
                    >
                      {t('admin.overview.viewDetails', 'View')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'clients' && selectedClientId && (
        <div className="admin-grid">
          <button
            type="button"
            className="back-link"
            onClick={() => setSelectedClientId(null)}
          >
            <ArrowLeft size={16} /> {t('admin.clientMgmt.title', 'Back to Client Directory')}
          </button>

          {(() => {
            const clientObj = clients.find((c) => c.id === selectedClientId) || { id: selectedClientId, displayName: 'Client' };
            return (
              <div className="client-detail-container">
                <div className="dashboard-heading">
                  <div>
                    <p className="eyebrow">{clientObj.email || 'Client File'}</p>
                    <h2>{clientObj.displayName || t('admin.unknownClient')}</h2>
                  </div>
                  <span className={`subscription-pill ${clientObj.subscriptionStatus === 'active' ? 'active' : ''}`}>
                    {t(`admin.status.${clientObj.subscriptionStatus || 'pending'}`)}
                  </span>
                </div>

                {clientObj.accountApproved === false ? (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Lock size={20} />
                      <h2>{t('admin.clientMgmt.pendingAccountTitle', 'Account pending approval')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.clientMgmt.pendingAccountHint', 'This account cannot access packages or the dashboard yet. Review the file, then approve the account so the client can choose a package and pay.')}</p>
                    <div className="result-slot-actions">
                      <button className="primary-action compact" type="button" onClick={() => approveAccount(clientObj)}>
                        <UserCheck size={16} />
                        {t('admin.approveAccount', 'Approve account')}
                      </button>
                    </div>
                  </section>
                ) : clientObj.subscriptionStatus !== 'active' ? (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Lock size={20} />
                      <h2>{t('admin.clientMgmt.pendingApprovalTitle', 'Pending approval')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.clientMgmt.pendingApprovalHint', 'This client cannot access the full dashboard yet. Prepare their profile, targets, nutrition plan, and package below, then approve. Everything prepared appears immediately after approval — nothing needs re-entering.')}</p>
                    <div className="result-slot-actions">
                      <button className="primary-action compact" type="button" onClick={() => activateClient(clientObj)}>
                        <Check size={16} />
                        {t('admin.activate', 'Approve client')}
                      </button>
                    </div>
                  </section>
                ) : null}

                <nav className="dashboard-tabs-bar sub-tabs-bar" aria-label="Client Detail Sections">
                  {[
                    ['overview', t('admin.clientMgmt.detailTabs.overview', 'Overview')],
                    ['subscription', t('admin.clientMgmt.detailTabs.subscription', 'Subscription & Package')],
                    ['profile', t('admin.clientMgmt.detailTabs.profile', 'Profile & Assessment')],
                    ['nutrition', t('admin.clientMgmt.detailTabs.nutrition', 'Plan & Targets')],
                    ['dailyTracking', t('admin.clientMgmt.detailTabs.dailyTracking', 'Daily Logs')],
                    ['files', t('admin.clientMgmt.detailTabs.files', 'Files & Media')],
                    ['progress', t('admin.clientMgmt.detailTabs.progress', 'Progress & Check-ins')],
                    ['beforeAfter', t('admin.clientMgmt.detailTabs.beforeAfter', 'Photos')],
                    ['workout', t('admin.clientMgmt.detailTabs.workout', 'Workout')],
                    ['aiCoach', t('admin.clientMgmt.detailTabs.aiCoach', 'AI Coach Settings')]
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`tab-btn ${clientDetailTab === key ? 'active' : ''}`}
                      onClick={() => setClientDetailTab(key)}
                    >
                      <span>{label}</span>
                    </button>
                  ))}
                </nav>

                {clientDetailTab === 'overview' && (
                  <>
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <UserRound size={20} />
                      <h2>Client Summary</h2>
                    </div>
                    <div className="overview-summary-grid">
                      <div className="summary-card">
                        <span className="summary-label">Name, Email & Phone</span>
                        <strong>{clientObj.displayName}</strong>
                        <span className="summary-sub">{clientObj.email}</span>
                        <span className="summary-sub">{clientObj.contactPhone || 'No phone number saved'}</span>
                      </div>
                      <div className="summary-card">
                        <span className="summary-label">Current Active Package</span>
                        <strong>{isFreePlan(clientObj) ? 'FREE WEEK' : (clientObj.packageId ? clientObj.packageId.toUpperCase() : 'MOMENTUM')}</strong>
                        <span className="summary-sub">Status: {isFreePlan(clientObj) ? 'Free week' : (clientObj.subscriptionStatus || 'pending')}</span>
                      </div>
                      <div className="summary-card">
                        <span className="summary-label">Target Calories</span>
                        <strong>{clientObj.targetCaloriesMin || 1800} - {clientObj.targetCaloriesMax || 2200} kcal</strong>
                        <span className="summary-sub">Protein: {clientObj.targetProteinMin || 140} - {clientObj.targetProteinMax || 180}g</span>
                      </div>
                    </div>
                  </section>
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <ImageUp size={20} />
                      <h2>{t('admin.clientMgmt.assessmentPhotosTitle', 'Physical Assessment Photos')}</h2>
                    </div>
                    {clientObj.assessmentFrontPhoto || clientObj.assessmentSidePhoto ? (
                      <div className="result-slot-previews">
                        <div>
                          <p className="result-slot-title">{t('onboarding.frontPhoto', 'Front photo')}</p>
                          <div className="result-slot-preview">
                            {clientObj.assessmentFrontPhoto ? (
                              <button type="button" className="preview-thumb-button" onClick={() => setAssessmentPreview(clientObj.assessmentFrontPhoto)} aria-label={t('onboarding.frontPhoto', 'Front photo')}>
                                <img src={clientObj.assessmentFrontPhoto} alt={t('onboarding.frontPhoto', 'Front photo')} loading="lazy" decoding="async" />
                              </button>
                            ) : (
                              <span>{t('dashboard.nutrition.noPlanAssigned', 'Not provided yet.')}</span>
                            )}
                          </div>
                        </div>
                        <div>
                          <p className="result-slot-title">{t('onboarding.sidePhoto', 'Side photo')}</p>
                          <div className="result-slot-preview">
                            {clientObj.assessmentSidePhoto ? (
                              <button type="button" className="preview-thumb-button" onClick={() => setAssessmentPreview(clientObj.assessmentSidePhoto)} aria-label={t('onboarding.sidePhoto', 'Side photo')}>
                                <img src={clientObj.assessmentSidePhoto} alt={t('onboarding.sidePhoto', 'Side photo')} loading="lazy" decoding="async" />
                              </button>
                            ) : (
                              <span>{t('dashboard.nutrition.noPlanAssigned', 'Not provided yet.')}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="empty-state-box">
                        <Plot className="figure-stage" intensity={0.55} play aria-label={t('admin.emptyFigureLabel', 'A bar chart with no data yet.')} />
                        <p>{t('admin.clientMgmt.noAssessmentPhotos', 'No assessment photos uploaded yet. They appear here once the client completes onboarding.')}</p>
                      </div>
                    )}
                  </section>
                  </>
                )}

                {clientDetailTab === 'subscription' && (
                  <ClientSubscriptionDetailSection
                    clientObj={clientObj}
                    db={db}
                    language={language}
                    overrides={overrides}
                    setClients={setClients}
                    t={t}
                    user={user}
                  />
                )}

                {clientDetailTab === 'profile' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <UserRound size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.profile', 'Profile & Assessment')}</h2>
                    </div>
                    <form
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setProfileSaving(true);
                        setProfileFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const updates = {
                            displayName: fd.get('displayName'),
                            age: Number(fd.get('age')),
                            gender: fd.get('gender'),
                            height: Number(fd.get('height')),
                            weight: Number(fd.get('weight')),
                            targetWeight: Number(fd.get('targetWeight')),
                            mainGoal: fd.get('mainGoal'),
                            updatedAt: serverTimestamp()
                          };
                          await setDoc(doc(db, 'users', selectedClientId), updates, { merge: true });
                          setClients((prev) => prev.map((c) => (c.id === selectedClientId ? { ...c, ...updates } : c)));
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setProfileFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setProfileSaving(false);
                        }
                      }}
                    >
                      <label>
                        Client Name
                        <input name="displayName" defaultValue={clientObj.displayName || ''} required />
                      </label>
                      <label>
                        Age
                        <input name="age" type="number" defaultValue={clientObj.age || 25} />
                      </label>
                      <label>
                        Gender
                        <select name="gender" defaultValue={clientObj.gender || 'm'}>
                          <option value="m">Male</option>
                          <option value="f">Female</option>
                        </select>
                      </label>
                      <label>
                        Height (cm)
                        <input name="height" type="number" defaultValue={clientObj.height || 170} />
                      </label>
                      <label>
                        Weight (kg)
                        <input name="weight" type="number" defaultValue={clientObj.weight || 70} />
                      </label>
                      <label>
                        Target Weight (kg)
                        <input name="targetWeight" type="number" defaultValue={clientObj.targetWeight || 70} />
                      </label>
                      <label>
                        Main Goal
                        <select name="mainGoal" defaultValue={clientObj.mainGoal || 'lose_fat'}>
                          <option value="lose_fat">Lose Fat</option>
                          <option value="maintain">Maintain</option>
                          <option value="build_muscle">Build Muscle</option>
                        </select>
                      </label>
                      <SaveButton
                        saving={profileSaving}
                        failed={profileFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                  </section>
                )}

                {clientDetailTab === 'nutrition' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Apple size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.nutrition', 'Plan & Targets')}</h2>
                    </div>
                    <div className="overview-summary-grid">
                      <div className="summary-card">
                        <div className="summary-card-icon"><Flame size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                          <strong>{clientObj.targetCaloriesMin || 1800} - {clientObj.targetCaloriesMax || 2200} kcal</strong>
                        </div>
                      </div>
                      <div className="summary-card">
                        <div className="summary-card-icon"><Utensils size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                          <strong>{clientObj.targetProteinMin || 140} - {clientObj.targetProteinMax || 180} g</strong>
                        </div>
                      </div>
                      <div className="summary-card">
                        <div className="summary-card-icon"><Droplets size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('dashboard.tracking.targetWater', 'Target water')}</span>
                          <strong>12 Cups (3.0 L)</strong>
                        </div>
                      </div>
                    </div>
                    <form
                      key={`targets-${selectedClientId}`}
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setProfileSaving(true);
                        setProfileFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const num = (field, fallback) => {
                            const value = Number(fd.get(field));
                            return Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback;
                          };
                          const updates = {
                            targetCaloriesMin: num('targetCaloriesMin', clientObj.targetCaloriesMin || 1800),
                            targetCaloriesMax: num('targetCaloriesMax', clientObj.targetCaloriesMax || 2200),
                            targetProteinMin: num('targetProteinMin', clientObj.targetProteinMin || 140),
                            targetProteinMax: num('targetProteinMax', clientObj.targetProteinMax || 180),
                            updatedAt: serverTimestamp()
                          };
                          if (updates.targetCaloriesMax < updates.targetCaloriesMin) updates.targetCaloriesMax = updates.targetCaloriesMin;
                          if (updates.targetProteinMax < updates.targetProteinMin) updates.targetProteinMax = updates.targetProteinMin;
                          await setDoc(doc(db, 'users', selectedClientId), updates, { merge: true });
                          setClients((prev) => prev.map((c) => (c.id === selectedClientId ? { ...c, ...updates } : c)));
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setProfileFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setProfileSaving(false);
                        }
                      }}
                    >
                      <div className="panel-title">
                        <Target size={20} />
                        <h2>{t('admin.editTargetsTitle', 'Edit targets')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.editTargetsHint', 'Manual override — these values replace the auto-calculated targets everywhere (dashboard, daily tracking, activity). The client sees them on next refresh.')}</p>
                      <div className="metric-editor-fields">
                        <label>
                          {t('admin.targetCaloriesMinLabel', 'Calories min (kcal)')}
                          <input name="targetCaloriesMin" type="number" min={0} defaultValue={clientObj.targetCaloriesMin || 1800} />
                        </label>
                        <label>
                          {t('admin.targetCaloriesMaxLabel', 'Calories max (kcal)')}
                          <input name="targetCaloriesMax" type="number" min={0} defaultValue={clientObj.targetCaloriesMax || 2200} />
                        </label>
                        <label>
                          {t('admin.targetProteinMinLabel', 'Protein min (g)')}
                          <input name="targetProteinMin" type="number" min={0} defaultValue={clientObj.targetProteinMin || 140} />
                        </label>
                        <label>
                          {t('admin.targetProteinMaxLabel', 'Protein max (g)')}
                          <input name="targetProteinMax" type="number" min={0} defaultValue={clientObj.targetProteinMax || 180} />
                        </label>
                      </div>
                      <SaveButton
                        saving={profileSaving}
                        failed={profileFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                    <div className="panel-title">
                      <h2>{t('admin.clientMgmt.currentPlanTitle', 'Current plan')}</h2>
                    </div>
                    {(nutritionForm.meals || []).length > 0 || nutritionForm.body ? (
                      <div className="assigned-plan-display">
                        {(nutritionForm.meals || []).length > 0 && (
                          <AssignedPlanMeals meals={nutritionForm.meals || []} t={t} />
                        )}
                        {nutritionForm.body && (
                          <pre className="markdown-plan-text">{nutritionForm.body}</pre>
                        )}
                      </div>
                    ) : (
                      <div className="empty-state-box">
                        <Apple size={32} />
                        <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                      </div>
                    )}
                    <p className="admin-hint">{t('admin.nutritionPlan.clientEditHint', 'Adjust this client plan below. The global food library lives in Plans — new foods added there are immediately available here.')}</p>
                    <form className="admin-form" onSubmit={saveNutritionPlan}>
                      <PlanMealBuilder
                        foods={foods}
                        meals={nutritionForm.meals || []}
                        onAddMeal={addPlanMeal}
                        onUpdateMeal={updatePlanMeal}
                        onRemoveMeal={removePlanMeal}
                        onAddItem={(mealId) => addPlanMealItem(mealId)}
                        onAddLibraryItem={(mealId, food) => addPlanMealItem(mealId, food)}
                        onAddItemsFromLines={addMealItemsFromLines}
                        onUpdateItem={updatePlanMealItem}
                        onRemoveItem={removePlanMealItem}
                        t={t}
                      />
                      <textarea
                        placeholder={t('admin.nutritionPlaceholder')}
                        value={nutritionForm.body}
                        onChange={(event) => setNutritionForm((current) => ({ ...current, clientId: selectedClientId, body: event.target.value }))}
                        rows={8}
                      />
                      <div className="result-slot-actions">
                        <SaveButton
                          saving={nutritionSaving}
                          failed={nutritionFailed}
                          idleText={t('admin.save', 'Save')}
                          savedText={t('admin.savedLabel', 'Saved')}
                        />
                        <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                          <Trash2 size={16} />
                        </button>
                  <button className="switch-button" type="button" onClick={saveNewItemsToLibrary} disabled={planLibSaving}>
                    <Plus size={16} />
                    {planLibSaving
                      ? t('admin.nutritionPlan.saving', 'Saving…')
                      : t('admin.nutritionPlan.saveToLibrary', 'Save new items to library')}
                  </button>
                </div>
                {planParseStatus && <p className="form-status">{planParseStatus}</p>}
                {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
                    </form>
                  </section>
                )}

                {clientDetailTab === 'dailyTracking' && (
                  <div className="admin-grid">
                    <section className="tool-panel wide admin-context-note">
                      <div className="panel-title">
                        <Info size={20} />
                        <h2>{t('admin.clientMgmt.dailyLogsTitle', 'Client daily logs')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.clientMgmt.dailyLogsHint', 'Use this area to review the client log flow. Admin editing permissions have not been changed.')}</p>
                    </section>
                    <section className="tool-panel wide">
                      <div className="panel-title">
                        <Calendar size={20} />
                        <h2>{t('admin.dailyActivity.title', 'Recent daily activity')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.dailyActivity.hint', 'Latest two days only. Older records stay saved for history and progress.')}</p>
                      <TwoDayActivityView
                        loading={dailyActivity.loading}
                        meals={nutritionForm.meals || []}
                        t={t}
                        targets={{
                          calories: clientObj.targetCaloriesMin || 1800,
                          protein: clientObj.targetProteinMin || 140,
                          water: 12
                        }}
                        today={dailyActivity.today}
                        todayStr={dailyActivity.todayStr}
                        yesterday={dailyActivity.yesterday}
                        yesterdayStr={dailyActivity.yesterdayStr}
                      />
                    </section>
                    <DailyTrackerComponent db={db} profile={clientObj} readOnly t={t} user={{ uid: selectedClientId }} />
                  </div>
                )}

                {clientDetailTab === 'files' && (
                  <div className="admin-grid">
                    <section className="tool-panel wide">
                      <div className="panel-title">
                        <FileText size={20} />
                        <h2>{t('admin.clientMgmt.detailTabs.files', 'Files & Media')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.files.adminHint', 'Files uploaded here are visible only to this client in their dashboard.')}</p>
                      {filesLoading ? (
                        <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>
                      ) : (
                        <ClientFilesSection
                          files={clientFiles}
                          isAdmin
                          language={language}
                          onDelete={handleDeleteClientFile}
                          onUpload={handleUploadClientFile}
                          t={t}
                          uploadError={fileError}
                          uploading={fileUploading}
                        />
                      )}
                    </section>
                  </div>
                )}

                {clientDetailTab === 'progress' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <BarChart3 size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.progress', 'Progress & Check-ins')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.chartCoachHint', 'Add coach check-in metrics such as waist, body fat, energy, or other measurements not produced by daily logs.')}</p>
                    <form className="admin-form" onSubmit={saveChart}>
                      <label>
                        {t('admin.chartLabel')}
                        <input value={chartForm.title} onChange={(event) => setChartForm({ ...chartForm, title: event.target.value })} />
                      </label>
                      <div className="metric-preset-bar">
                        {coachMetricPresets.map((preset) => (
                          <button type="button" key={preset.id} onClick={() => addChartMetric(preset.id)} style={{ '--metric-color': preset.color }}>
                            <Plus size={14} />
                            {t(preset.labelKey)}
                          </button>
                        ))}
                      </div>
                      <div className="metric-editor-list">
                        {chartForm.metrics.map((metric, metricIndex) => (
                          <article className="metric-editor" key={metric.id || metricIndex} style={{ '--metric-color': metric.color }}>
                            <div className="metric-editor-head">
                              <strong>{metric.label || t('admin.chartMetric')}</strong>
                              <button className="icon-button danger" type="button" onClick={() => removeChartMetric(metricIndex)} title={t('admin.removeMetric')}>
                                <X size={16} />
                              </button>
                            </div>
                            <div className="metric-editor-fields">
                              <label>
                                {t('admin.chartMetric')}
                                <input value={metric.label} onChange={(event) => updateChartMetric(metricIndex, { label: event.target.value })} />
                              </label>
                              <label>
                                {t('admin.chartUnit')}
                                <input value={metric.unit} onChange={(event) => updateChartMetric(metricIndex, { unit: event.target.value })} />
                              </label>
                              <label>
                                {t('admin.chartGoal')}
                                <input type="number" inputMode="decimal" value={metric.goal} onChange={(event) => updateChartMetric(metricIndex, { goal: event.target.value })} />
                              </label>
                            </div>
                            <div className="chart-points">
                              {metric.points.map((point, pointIndex) => (
                                <div className="chart-point-row" key={pointIndex}>
                                  <span className="chart-point-index">{pointIndex + 1}</span>
                                  <input
                                    aria-label={t('admin.chartDate')}
                                    placeholder={t('admin.chartDate')}
                                    value={point.date}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'date', event.target.value)}
                                  />
                                  <input
                                    aria-label={t('admin.chartValue')}
                                    placeholder={t('admin.chartValue')}
                                    inputMode="decimal"
                                    type="number"
                                    value={point.value}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'value', event.target.value)}
                                  />
                                  <input
                                    aria-label={t('admin.chartNote')}
                                    placeholder={t('admin.chartNote')}
                                    value={point.note || ''}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'note', event.target.value)}
                                  />
                                  <button className="icon-button danger" type="button" onClick={() => removeChartPoint(metricIndex, pointIndex)}>
                                    <X size={16} />
                                  </button>
                                </div>
                              ))}
                              <button className="switch-button" type="button" onClick={() => addChartPoint(metricIndex)}>
                                <Plus size={16} />
                                {t('admin.chartAddPoint')}
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                      <ProgressChart chart={{ title: chartForm.title, metrics: chartForm.metrics }} language={language} t={t} />
                      <SaveButton
                        saving={chartSaving}
                        failed={chartFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                      {chartStatus && <p className="form-status">{chartStatus}</p>}
                    </form>
                  </section>
                )}

                {clientDetailTab === 'beforeAfter' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <ImageUp size={20} />
                      <h2>{t('admin.clientPhotos', 'Client before/after photos')}</h2>
                    </div>
                    <ClientPhotoEditor
                      clients={clients}
                      failed={clientPhotoFailed}
                      form={clientPhotoForm}
                      live={clientPhotoLive}
                      t={t}
                      uploading={Boolean(uploadingTasks.clientPhotos)}
                      onClientChange={loadClientPhotos}
                      onChange={(patch) => setClientPhotoForm((current) => ({ ...current, ...patch }))}
                      onSave={saveClientPhotos}
                      onClear={clearClientPhotos}
                    />
                    {clientPhotoStatus && <p className="form-status">{clientPhotoStatus}</p>}
                  </section>
                )}

                {clientDetailTab === 'aiCoach' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Sparkles size={20} />
                      <h2>{t('admin.aiAdmin.title', 'AI Nutrition Coach Management')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.aiAdmin.subtitle', 'Configure daily question limits and monitor client AI interactions.')}</p>
                    <form
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setAiLimitSaving(true);
                        setAiLimitFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const limitVal = Number(fd.get('dailyLimit')) || 10;
                          await setDoc(doc(db, 'aiUsage', selectedClientId), { dailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setAiLimitFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setAiLimitSaving(false);
                        }
                      }}
                    >
                      <label>
                        {t('admin.aiAdmin.setDailyLimit', 'Daily Question Limit')}
                        <input name="dailyLimit" type="number" defaultValue={10} min={1} max={100} />
                      </label>
                      <SaveButton
                        saving={aiLimitSaving}
                        failed={aiLimitFailed}
                        idleText={t('admin.aiAdmin.saveLimit', 'Update Limit')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                  </section>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {adminTab === 'clients' && !selectedClientId && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <UserRound size={20} />
              <h2>{t('admin.clientMgmt.title', 'Client Directory')}</h2>
            </div>
            <div className="client-search-filter-bar">
              <input
                type="text"
                value={clientSearchTerm}
                onChange={(e) => setClientSearchTerm(e.target.value)}
                placeholder={t('admin.clientMgmt.searchPlaceholder', 'Search by client name or email...')}
                className="client-search-input"
              />
              <select
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">{t('admin.clientMgmt.allStatuses', 'All Statuses')}</option>
                <option value="active">{t('admin.status.active', 'Active')}</option>
                <option value="pending">{t('admin.status.pending', 'Pending')}</option>
                <option value="paused">{t('admin.status.paused', 'Paused')}</option>
              </select>
              <select
                value={clientPlanFilter}
                onChange={(e) => setClientPlanFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">{t('admin.clientMgmt.allPlans', 'All plans')}</option>
                <option value="free">{t('admin.clientMgmt.planFree', 'Free week')}</option>
                <option value="free_active">{t('admin.clientMgmt.freeActive', 'Free · active')}</option>
                <option value="free_expired">{t('admin.clientMgmt.freeEnded', 'Ended')}</option>
                <option value="paid">{t('admin.clientMgmt.planPaid', 'Paid / standard')}</option>
              </select>
              <select
                value={clientPackageFilter}
                onChange={(e) => setClientPackageFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">{t('admin.clientMgmt.allPackages', 'All Packages')}</option>
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {getPackageText(t, pkg.id, overrides, language).name}
                  </option>
                ))}
              </select>
            </div>

            <div className="client-list">
              {pendingClientsCount > 0 && (
                <p className="admin-hint">{t('admin.clientMgmt.pendingReviewHint', 'Clients waiting for approval appear first. Open a pending file, prepare their setup, then approve.')}: {pendingClientsCount}</p>
              )}
              {sortedClients.length === 0 ? (
                <p className="nutrition-copy">{t('admin.noCheckins', 'No clients matching the selected search or filter criteria.')}</p>
              ) : (
                sortedClients.map((client) => {
                  const period = getSubscriptionInfo(client);
                  return (
                  <article key={client.id} className="client-row-wrap">
                    <div className="client-row">
                      <div>
                        <strong>{client.displayName || t('admin.unknownClient')}</strong>
                        <p className="client-email-sub">{client.email || 'No email registered'}</p>
                        <span>
                          {isFreePlan(client)
                            ? (isFreeWeekActive(client)
                              ? `${t('admin.clientMgmt.planFree', 'Free week')} · ${getFreeDaysLeft(client)} ${t('admin.daysLeft', 'days left')}`
                              : t('admin.clientMgmt.freeEnded', 'Free week ended'))
                            : t(`admin.status.${client.subscriptionStatus || 'pending'}`, client.subscriptionStatus || 'pending')}
                          {!isFreePlan(client) && client.packageId ? ` · ${getPackageText(t, client.packageId, overrides, language).name}` : ''}
                          {!isFreePlan(client) && client.subscriptionStatus === 'active' ? ` · ${formatRemainingTime(period, t)}` : ''}
                        </span>
                      </div>
                      <div className="reservation-actions">
                        <button
                          className="primary-action compact"
                          type="button"
                          onClick={() => {
                            setSelectedClientId(client.id);
                            loadClientPlan(client.id);
                            loadClientChart(client.id);
                            loadClientPhotos(client.id);
                          }}
                        >
                          <UserRound size={16} /> {t('admin.clientMgmt.openClient', 'Open Client File')}
                        </button>
                        {clientContactFor(client.id) ? (
                          <a
                            className="icon-button"
                            href={`https://wa.me/${clientContactFor(client.id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t('admin.contactClient', 'Contact client on WhatsApp')}
                          >
                            <MessageCircle size={16} />
                          </a>
                        ) : null}
                        {isFreePlan(client) ? (
                          <button
                            className="icon-button"
                            type="button"
                            onClick={() => {
                              setSelectedClientId(client.id);
                              loadClientPlan(client.id);
                              loadClientChart(client.id);
                              loadClientPhotos(client.id);
                            }}
                            title={t('admin.clientMgmt.manageFreeWeek', 'Manage free week (no paid activation needed)')}
                          >
                            <Sparkles size={16} />
                          </button>
                        ) : client.accountApproved === false ? (
                          <button type="button" onClick={() => approveAccount(client)} title={t('admin.approveAccount', 'Approve account')}>
                            <UserCheck size={16} />
                          </button>
                        ) : client.subscriptionStatus !== 'active' ? (
                          <button type="button" onClick={() => activateClient(client)} title={t('admin.activate')}>
                            <Check size={16} />
                          </button>
                        ) : (
                          <button className="icon-button" type="button" onClick={() => pauseClient(client)} title={t('admin.pause')}>
                            <Lock size={16} />
                          </button>
                        )}
                        <button className="icon-button danger" type="button" onClick={() => removeClient(client)} title={t('admin.remove')}>
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {adminTab === 'website' && (
        <div className="admin-grid">
          <nav className="dashboard-tabs-bar sub-tabs-bar" aria-label="Website Management Sections">
            {[
              ['packages', t('admin.websiteMgmt.tabs.packages', 'Packages & Pricing')],
              ['transformations', t('admin.websiteMgmt.tabs.transformations', 'Transformations Gallery')]
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab-btn ${websiteTab === key ? 'active' : ''}`}
                onClick={() => setWebsiteTab(key)}
              >
                <span>{label}</span>
              </button>
            ))}
          </nav>

          {websiteTab === 'packages' && (
            <section className="tool-panel wide">
              {editingPackageId ? (
                <>
                  <button className="back-link" type="button" onClick={() => setEditingPackageId(null)}>
                    <ArrowLeft size={16} />
                    {t('admin.backToPackages', 'Back to packages')}
                  </button>
                  <div className="panel-title">
                    <Flame size={20} />
                    <h2>{getPackageText(t, packageForm.id, overrides, language).name}</h2>
                  </div>
                  <PackageEditor
                    form={packageForm}
                    language={language}
                    onPatch={(patch) => setPackageForm((current) => ({ ...current, ...patch }))}
                    onSave={savePackage}
                    onSelectPackage={selectPackage}
                    overrides={overrides}
                    packages={packages}
                    saveDisabled={uploadingTasks.packageOfferImage}
                    saving={packageSaving}
                    failed={packageFailed}
                    status={packageStatus}
                    t={t}
                  />
                </>
              ) : (
                <>
                  <div className="panel-title">
                    <Flame size={20} />
                    <h2>{t('admin.packages')}</h2>
                  </div>
                  <p className="admin-hint">{t('admin.packagesSummaryHint', 'Packages, pricing, discounts, and offers are managed in one place. Public pricing updates as soon as you save there.')}</p>
                  <div className="client-list">
                    {packages.map((pkg) => {
                      const price = getPackagePrice(pkg, overrides);
                      return (
                        <div className="client-row" key={pkg.id}>
                          <div>
                            <strong>{getPackageText(t, pkg.id, overrides, language).name}</strong>
                            <p className="client-email-sub">{getPackageDurationText(getPackageDurationMonths(pkg, overrides), t)} · {formatEgp(price, language)}</p>
                            <span>{overrides?.[pkg.id]?.isActive === false ? t('admin.status.paused', 'Paused') : t('admin.status.active', 'Active')}</span>
                          </div>
                          <div className="reservation-actions">
                            <button
                              className="primary-action compact"
                              type="button"
                              onClick={() => { selectPackage(pkg.id); setEditingPackageId(pkg.id); }}
                            >
                              {t('admin.managePackagesCta', 'Manage packages & pricing')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {websiteTab === 'transformations' && (
            <section className="tool-panel wide">
              <div className="panel-title">
                <ImageUp size={20} />
                <h2>{t('admin.gallery')}</h2>
              </div>
              <p className="admin-hint">{t('admin.galleryHint')}</p>
              <div className="result-slots">
                {liveResults.map((item, index) => {
                  const slotId = item.id;
                  return (
                    <ResultSlotEditor
                      key={slotId}
                      slotId={slotId}
                      index={index}
                      live={item}
                      form={resultForms[slotId] || { caption: '', before: null, after: null }}
                      t={t}
                      uploading={Boolean(uploadingTasks[slotId])}
                      onChange={(patch) => setResultForms((current) => ({ ...current, [slotId]: { ...(current[slotId] || { caption: '', before: null, after: null }), ...patch } }))}
                      onSave={() => saveResultSlot(slotId)}
                      onClear={() => clearResultSlot(slotId)}
                    />
                  );
                })}
                {resultDrafts.map((draftId, draftIndex) => (
                  <ResultSlotEditor
                    key={draftId}
                    slotId={draftId}
                    index={liveResults.length + draftIndex}
                    live={null}
                    form={resultForms[draftId] || { caption: '', before: null, after: null }}
                    t={t}
                    uploading={Boolean(uploadingTasks[draftId])}
                    onChange={(patch) => setResultForms((current) => ({ ...current, [draftId]: { ...(current[draftId] || { caption: '', before: null, after: null }), ...patch } }))}
                    onSave={() => saveResultSlot(draftId)}
                    onClear={() => clearResultSlot(draftId)}
                  />
                ))}
              </div>
              <div className="result-slot-actions">
                <button
                  className="switch-button"
                  type="button"
                  onClick={() => setResultDrafts((current) => [...current, `new-${Date.now()}-${current.length}`])}
                >
                  <Plus size={16} />
                  {t('admin.addResult', 'Add result')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {adminTab === 'subscriptions' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <CircleDollarSign size={20} />
              <h2>{t('admin.nav.subscriptions', 'Subscriptions')}</h2>
            </div>
            {reservations.length === 0 ? (
              <p className="nutrition-copy">{t('admin.noReservations')}</p>
            ) : (
              <>
                <div className="client-search-filter-bar">
                  <input
                    type="text"
                    value={reservationSearchTerm}
                    onChange={(e) => setReservationSearchTerm(e.target.value)}
                    placeholder={t('admin.reservationSearch.searchPlaceholder', 'Search receipts by name, phone, or package...')}
                    className="client-search-input"
                  />
                </div>
                {filteredReservations.length === 0 ? (
                  <p className="nutrition-copy">{t('admin.reservationSearch.noMatches', 'No receipts match this search.')}</p>
                ) : (
                  <div className="client-list">
                    {filteredReservations.map((reservation) => (
                      <ReservationRow key={reservation.id} language={language} reservation={reservation} overrides={overrides} packages={packages} t={t} onConfirm={confirmReservation} onReject={rejectReservation} onDelete={deleteReservation} />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {adminTab === 'nutrition' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Apple size={20} />
              <h2>{t('admin.nutrition', 'Assigned Plans')}</h2>
            </div>
            <p className="admin-hint">{t('admin.nutritionHint', 'Use this for coach-assigned meal plans. Client food logs live under each client file in Daily Logs.')}</p>
            <p className="admin-hint">{t('admin.nutritionPlan.prepareHint', 'Prepare meals and drinks in advance — the client sees this plan immediately after approval without changing daily tracking.')}</p>
            <p className="admin-hint">{t('admin.nutritionPlan.ownershipHint', 'This is the primary place for the food library above and client plan assignment. Inside a client file you see the same plan with that client targets — both edit the same plan, never a copy.')}</p>
            <label>
              {t('admin.selectClient', 'Select a client...')}
              <select
                value={nutritionForm.clientId}
                onChange={(e) => loadClientPlan(e.target.value)}
              >
                <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.displayName || client.email || t('admin.unknownClient')}
                  </option>
                ))}
              </select>
            </label>

            {selectedNutritionClient && (
              <div className="overview-summary-grid">
                <div className="summary-card">
                  <div className="summary-card-icon"><UserRound size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{selectedNutritionClient.displayName || selectedNutritionClient.email || t('admin.unknownClient')}</span>
                    <strong>{getPackageText(t, selectedNutritionClient.packageId || 'momentum', overrides, language).name}</strong>
                  </div>
                </div>
                <div className="summary-card">
                  <div className="summary-card-icon"><Flame size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                    <strong>{selectedNutritionClient.targetCaloriesMin || 1800} - {selectedNutritionClient.targetCaloriesMax || 2200} kcal</strong>
                  </div>
                </div>
                <div className="summary-card">
                  <div className="summary-card-icon"><Utensils size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                    <strong>{selectedNutritionClient.targetProteinMin || 140} - {selectedNutritionClient.targetProteinMax || 180} g</strong>
                  </div>
                </div>
              </div>
            )}
            {nutritionForm.clientId && (
              <form className="admin-form" onSubmit={saveNutritionPlan} style={{ marginTop: '1rem' }}>
                <PlanMealBuilder
                  foods={foods}
                  meals={nutritionForm.meals || []}
                  onAddMeal={addPlanMeal}
                  onUpdateMeal={updatePlanMeal}
                  onRemoveMeal={removePlanMeal}
                  onAddItem={(mealId) => addPlanMealItem(mealId)}
                  onAddLibraryItem={(mealId, food) => addPlanMealItem(mealId, food)}
                  onAddItemsFromLines={addMealItemsFromLines}
                  onUpdateItem={updatePlanMealItem}
                  onRemoveItem={removePlanMealItem}
                  t={t}
                />
                <textarea
                  placeholder={t('admin.nutritionPlaceholder')}
                  value={nutritionForm.body}
                  onChange={(event) => setNutritionForm({ ...nutritionForm, body: event.target.value })}
                  rows={8}
                />
                <div className="result-slot-actions">
                  <SaveButton
                    saving={nutritionSaving}
                    failed={nutritionFailed}
                    idleText={t('admin.save', 'Save')}
                    savedText={t('admin.savedLabel', 'Saved')}
                  />
                  <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                    <Trash2 size={16} />
                  </button>
                </div>
                  {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
                </form>
              )}
            </section>
          <FoodLibraryManager
            foods={foods}
            foodForm={foodForm}
            foodStatus={foodStatus}
            foodSaving={foodSaving}
            foodFailed={foodFailed}
            onFormChange={(patch) => setFoodForm((current) => ({ ...current, ...patch }))}
            onSave={saveFood}
            onCancel={resetFoodForm}
            onEdit={startEditFood}
            onDelete={deleteFood}
            onToggleActive={toggleFoodActive}
            t={t}
          />

            {pendingProposedPlans.length > 0 && (
            <section className="tool-panel wide">
              <div className="panel-title">
                <Send size={20} />
                <h2>{t('admin.proposedPlans', 'Proposed Nutrition Plans Review')}</h2>
              </div>
              <div className="requests-inbox-list">
                {pendingSupportTickets.map((ticket) => (
                  <div key={ticket.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag support">{t('admin.requestsInbox.types.support', 'Support message')}</span>
                      <strong className="request-client-name">{ticket.name || t('admin.unknownClient')}</strong>
                    </div>
                    <p className="request-body-text">
                      {(ticket.email || '—')}{ticket.phone ? ` · ${ticket.phone}` : ''}
                    </p>
                    <p className="request-body-text">{ticket.message || ''}</p>
                    <div className="result-slot-actions">
                      {ticket.email && <a className="switch-button" href={`mailto:${ticket.email}?subject=${encodeURIComponent('Elevate with Malek support')}`}>{t('admin.support.replyEmail', 'Reply by email')}</a>}
                      {ticket.phone && <a className="switch-button" href={`https://wa.me/${String(ticket.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">{t('admin.contactClient', 'Contact client on WhatsApp')}</a>}
                      <button type="button" className="primary-action compact" onClick={() => updateSupportTicketStatus(ticket, 'resolved')}>
                        <Check size={18} /> {t('admin.support.markResolved', 'Mark resolved')}
                      </button>
                    </div>
                  </div>
                ))}

                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag plan">{t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}</span>
                      <strong className="request-client-name">{plan.userName || 'Client'}</strong>
                    </div>
                    <textarea
                      rows={3}
                      value={plan.proposedBody || plan.body || ''}
                      onChange={(e) => updateProposedPlanBody(plan.id, e.target.value)}
                    />
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => approveProposedPlan(plan)}>
                        <Check size={18} /> {t('admin.approvePlan', 'Approve & Activate')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectProposedPlan(plan)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {adminTab === 'progress' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <BarChart3 size={20} />
              <h2>{t('admin.chart', 'Coach Check-in Metrics')}</h2>
            </div>
            <p className="admin-hint">{t('admin.chartCoachHint', 'Add coach check-in metrics such as waist, body fat, energy, or other measurements not produced by daily logs.')}</p>
            <label>
              {t('admin.selectClient', 'Select a client...')}
              <select
                value={chartForm.clientId}
                onChange={(e) => loadClientChart(e.target.value)}
              >
                <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.displayName || client.email || t('admin.unknownClient')}
                  </option>
                ))}
              </select>
            </label>

            {chartForm.clientId && (
              <form className="admin-form" onSubmit={saveChart} style={{ marginTop: '1rem' }}>
                <label>
                  {t('admin.chartLabel')}
                  <input value={chartForm.title} onChange={(event) => setChartForm({ ...chartForm, title: event.target.value })} />
                </label>
                <div className="metric-preset-bar">
                  {coachMetricPresets.map((preset) => (
                    <button type="button" key={preset.id} onClick={() => addChartMetric(preset.id)} style={{ '--metric-color': preset.color }}>
                      <Plus size={14} />
                      {t(preset.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="metric-editor-list">
                  {chartForm.metrics.map((metric, metricIndex) => (
                    <article className="metric-editor" key={metric.id || metricIndex} style={{ '--metric-color': metric.color }}>
                      <div className="metric-editor-head">
                        <strong>{metric.label || t('admin.chartMetric')}</strong>
                        <button className="icon-button danger" type="button" onClick={() => removeChartMetric(metricIndex)} title={t('admin.removeMetric')}>
                          <X size={16} />
                        </button>
                      </div>
                      <div className="metric-editor-fields">
                        <label>
                          {t('admin.chartMetric')}
                          <input value={metric.label} onChange={(event) => updateChartMetric(metricIndex, { label: event.target.value })} />
                        </label>
                        <label>
                          {t('admin.chartUnit')}
                          <input value={metric.unit} onChange={(event) => updateChartMetric(metricIndex, { unit: event.target.value })} />
                        </label>
                        <label>
                          {t('admin.chartGoal')}
                          <input type="number" inputMode="decimal" value={metric.goal} onChange={(event) => updateChartMetric(metricIndex, { goal: event.target.value })} />
                        </label>
                      </div>
                      <div className="chart-points">
                        {metric.points.map((point, pointIndex) => (
                          <div className="chart-point-row" key={pointIndex}>
                            <span className="chart-point-index">{pointIndex + 1}</span>
                            <input
                              aria-label={t('admin.chartDate')}
                              placeholder={t('admin.chartDate')}
                              value={point.date}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'date', event.target.value)}
                            />
                            <input
                              aria-label={t('admin.chartValue')}
                              placeholder={t('admin.chartValue')}
                              inputMode="decimal"
                              type="number"
                              value={point.value}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'value', event.target.value)}
                            />
                            <input
                              aria-label={t('admin.chartNote')}
                              placeholder={t('admin.chartNote')}
                              value={point.note || ''}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'note', event.target.value)}
                            />
                            <button className="icon-button danger" type="button" onClick={() => removeChartPoint(metricIndex, pointIndex)}>
                              <X size={16} />
                            </button>
                          </div>
                        ))}
                        <button className="switch-button" type="button" onClick={() => addChartPoint(metricIndex)}>
                          <Plus size={16} />
                          {t('admin.chartAddPoint')}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                <ProgressChart chart={{ title: chartForm.title, metrics: chartForm.metrics }} language={language} t={t} />
                <SaveButton
                  saving={chartSaving}
                  failed={chartFailed}
                  idleText={t('admin.save', 'Save')}
                  savedText={t('admin.savedLabel', 'Saved')}
                />
                {chartStatus && <p className="form-status">{chartStatus}</p>}
              </form>
            )}
          </section>
        </div>
      )}

      {adminTab === 'settings' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Globe2 size={20} />
              <h2>{t('admin.displaySettings', 'Display Settings')}</h2>
            </div>
            <p className="admin-hint">{t('admin.displaySettingsHint', 'Language and appearance apply immediately across the whole website.')}</p>
            <div className="result-slot-actions">
              <button className="icon-button" type="button" onClick={() => { if (onLanguage) onLanguage(language === 'ar' ? 'en' : 'ar'); }}>
                <Globe2 size={18} />
                <span>{language === 'ar' ? 'EN' : 'AR'}</span>
              </button>
              <button className="icon-button theme-toggle" type="button" onClick={() => { if (onTheme) onTheme(); }}>
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                <span>{theme === 'dark' ? t('nav.light', 'Light') : t('nav.dark', 'Dark')}</span>
              </button>
            </div>
          </section>
          <section className="tool-panel wide">
            <div className="panel-title">
              <Bot size={20} />
              <h2>{t('admin.aiAdmin.title', 'AI Coach & System Settings')}</h2>
            </div>
            <p className="admin-hint">{t('admin.aiAdmin.subtitle', 'Configure daily question limits and monitor system settings.')}</p>
            <form
              className="admin-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!db) return;
                setAiLimitSaving(true);
                setAiLimitFailed(false);
                try {
                  const fd = new FormData(e.target);
                  const limitVal = Number(fd.get('globalDailyLimit')) || 10;
                  await setDoc(doc(db, 'systemSettings', 'aiConfig'), { globalDailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                  setGlobalDailyLimit(limitVal);
                  setStatus(t('admin.saved'));
                } catch (err) {
                  setAiLimitFailed(true);
                  setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                } finally {
                  setAiLimitSaving(false);
                }
              }}
            >
              <label>
                {t('admin.aiAdmin.setDailyLimit', 'Default Daily Question Limit')}
                <input
                  name="globalDailyLimit"
                  type="number"
                  key={String(globalDailyLimit ?? 'loading')}
                  defaultValue={globalDailyLimit ?? 10}
                  min={1}
                  max={100}
                />
              </label>
              <SaveButton
                saving={aiLimitSaving}
                failed={aiLimitFailed}
                idleText={t('admin.save', 'Save Settings')}
                savedText={t('admin.savedLabel', 'Saved')}
              />
            </form>
          </section>
        </div>
      )}

      {adminTab === 'requests' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Send size={20} />
              <h2>{t('admin.requestsInbox.title', 'Centralized Requests & Inbox')}</h2>
            </div>
            <p className="admin-hint">{t('admin.requestsInbox.subtitle', 'All actionable client requests requiring your approval.')}</p>

            {pendingReservations.length === 0 && pendingProposedPlans.length === 0 && pendingSupportTickets.length === 0 ? (
              <div className="empty-state-box">
                <Plot className="figure-stage" intensity={0.55} play aria-label={t('admin.emptyFigureLabel', 'A bar chart with no data yet.')} />
                <p>{t('admin.requestsInbox.noRequests', 'No pending requests in your inbox.')}</p>
              </div>
            ) : (
              <div className="requests-inbox-list">
                {pendingReservations.map((res) => (
                  <div key={res.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag reservation">{t('admin.requestsInbox.types.reservation', 'Package Reservation')}</span>
                      <strong className="request-client-name">{res.name || t('admin.unknownClient')}</strong>
                    </div>
                    <p className="request-body-text">
                      Requested {res.packageId?.toUpperCase()} package via {res.paymentMethod?.toUpperCase()}.
                      {res.notes ? ` Notes: "${res.notes}"` : ''}
                    </p>
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => confirmReservation(res)}>
                        <Check size={18} /> {t('admin.confirm', 'Confirm')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectReservation(res)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}

                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag plan">{t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}</span>
                      <strong className="request-client-name">{plan.userName || 'Client'}</strong>
                    </div>
                    <textarea
                      rows={3}
                      value={plan.proposedBody || plan.body || ''}
                      onChange={(e) => updateProposedPlanBody(plan.id, e.target.value)}
                    />
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => approveProposedPlan(plan)}>
                        <Check size={18} /> {t('admin.approvePlan', 'Approve & Activate')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectProposedPlan(plan)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'videos' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Video size={20} />
              <h2>{t('admin.videos')}</h2>
            </div>
            <p className="admin-hint">{t('admin.videosHint')}</p>
            <form className="admin-form" onSubmit={saveVideo}>
              <label>
                {t('admin.videoTitle')}
                <input value={videoForm.title} onChange={(event) => setVideoForm({ ...videoForm, title: event.target.value })} required />
              </label>
              <label>
                {t('admin.category')}
                <input placeholder={t('admin.categoryPlaceholder')} value={videoForm.category} onChange={(event) => setVideoForm({ ...videoForm, category: event.target.value })} required />
              </label>
              <label>
                {t('admin.duration')}
                <input placeholder={t('admin.durationPlaceholder')} value={videoForm.duration} onChange={(event) => setVideoForm({ ...videoForm, duration: event.target.value })} required />
              </label>
              <label className="video-free-preview-toggle">
                <input
                  type="checkbox"
                  checked={videoForm.freePreview === true}
                  onChange={(event) => setVideoForm({ ...videoForm, freePreview: event.target.checked })}
                />
                {t('admin.videoFreePreview', 'Free preview (visible during the free week)')}
              </label>
              <div className="video-assign">
                <div className="video-assign-head">
                  <span className="video-assign-label">{t('admin.videoAssignTo', 'Assign to')}</span>
                  <div className="video-assign-modes" role="radiogroup" aria-label={t('admin.videoAssignTo', 'Assign to')}>
                    <button
                      type="button"
                      className={videoForm.assignToAll ? 'segmented active' : 'segmented'}
                      onClick={() => setVideoForm({ ...videoForm, assignToAll: true, assignedClientIds: [] })}
                    >
                      <Globe2 size={14} /> {t('admin.videoAllClients', 'All clients')}
                    </button>
                    <button
                      type="button"
                      className={!videoForm.assignToAll ? 'segmented active' : 'segmented'}
                      onClick={() => setVideoForm({ ...videoForm, assignToAll: false })}
                    >
                      <UserRound size={14} /> {t('admin.videoSpecificClients', 'Specific clients')}
                    </button>
                  </div>
                </div>

                {!videoForm.assignToAll && (
                  <div className="video-client-picker">
                    <div className="video-client-picker-tools">
                      <input
                        type="search"
                        value={videoClientSearch}
                        onChange={(e) => setVideoClientSearch(e.target.value)}
                        placeholder={t('admin.videoSearchClients', 'Search clients…')}
                      />
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          const visibleIds = clients
                            .filter((c) => `${c.displayName || ''} ${c.email || ''}`.toLowerCase().includes(videoClientSearch.toLowerCase().trim()))
                            .map((c) => c.id);
                          const allSelected = visibleIds.every((id) => videoForm.assignedClientIds.includes(id));
                          setVideoForm((prev) => ({
                            ...prev,
                            assignedClientIds: allSelected
                              ? prev.assignedClientIds.filter((id) => !visibleIds.includes(id))
                              : Array.from(new Set([...prev.assignedClientIds, ...visibleIds]))
                          }));
                        }}
                      >
                        {t('admin.videoSelectAllVisible', 'Select all shown')}
                      </button>
                      {videoForm.assignedClientIds.length > 0 && (
                        <button type="button" className="text-button" onClick={() => setVideoForm({ ...videoForm, assignedClientIds: [] })}>
                          {t('admin.clear', 'Clear')}
                        </button>
                      )}
                    </div>
                    <div className="video-client-list">
                      {clients
                        .filter((c) => `${c.displayName || ''} ${c.email || ''}`.toLowerCase().includes(videoClientSearch.toLowerCase().trim()))
                        .map((c) => {
                          const checked = videoForm.assignedClientIds.includes(c.id);
                          const initial = (c.displayName || c.email || '?').trim().charAt(0).toUpperCase();
                          return (
                            <label key={c.id} className={checked ? 'video-client-item checked' : 'video-client-item'}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setVideoForm((prev) => ({
                                  ...prev,
                                  assignedClientIds: checked
                                    ? prev.assignedClientIds.filter((id) => id !== c.id)
                                    : [...prev.assignedClientIds, c.id]
                                }))}
                              />
                              <span className="video-client-avatar">{initial}</span>
                              <span className="video-client-text">
                                <span className="video-client-name">{c.displayName || c.email || c.id}</span>
                                {c.email ? <span className="video-client-email">{c.email}</span> : null}
                              </span>
                            </label>
                          );
                        })}
                      {clients.length === 0 && (
                        <p className="admin-hint">{t('admin.videoNoClients', 'No clients yet.')}</p>
                      )}
                    </div>
                    <p className="admin-hint">
                      {t('admin.videoSelectedCount', 'Selected')}: <strong>{videoForm.assignedClientIds.length}</strong>
                    </p>
                  </div>
                )}
              </div>
              <label>
                {t('admin.videoFile')}
                <input type="file" accept="video/*" onChange={(event) => setVideoForm({ ...videoForm, file: event.target.files?.[0] })} required />
              </label>
              <SaveButton
                saving={Boolean(uploadingTasks.video)}
                failed={videoFailed}
                idleText={t('admin.save', 'Save')}
                savedText={t('admin.savedLabel', 'Saved')}
              />
            </form>
            {adminVideos.length > 0 && (
              <div className="client-list admin-video-list" style={{ marginTop: '1.5rem' }}>
                {adminVideos.map((video) => {
                  const assignedNames = video.assignToAll
                    ? []
                    : (video.assignedClientIds || [])
                        .map((id) => clients.find((c) => c.id === id))
                        .filter(Boolean)
                        .map((c) => c.displayName || c.email || c.id);
                  return (
                    <article key={video.id} className="client-row">
                      <div className="admin-video-info">
                        <strong>{video.title}</strong>
                        <span>{video.category} · {video.duration}</span>
                        {video.freePreview && (
                          <span className="video-assign-badge all">
                            <Sparkles size={12} /> {t('admin.videoFreePreviewBadge', 'Free preview')}
                          </span>
                        )}
                        <span className={`video-assign-badge${video.assignToAll ? ' all' : ''}`}>
                          {video.assignToAll
                            ? <><Globe2 size={12} /> {t('admin.videoAllClients', 'All clients')}</>
                            : <><UserRound size={12} /> {assignedNames.length} {t('admin.videoClients', 'clients')}</>}
                        </span>
                        {!video.assignToAll && assignedNames.length > 0 && (
                          <span className="admin-video-assigned" title={assignedNames.join(', ')}>{assignedNames.join(', ')}</span>
                        )}
                      </div>
                      <button className="icon-button danger" type="button" onClick={() => deleteVideo(video)} title={t('admin.deleteVideo')}>
                        <Trash2 size={16} />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'notifications' && (
        <div className="admin-grid">
          {/* CREATE & DISPATCH CLIENT NOTIFICATION */}
          <section className="tool-panel wide">
            <div className="panel-title">
              <Send size={20} />
              <h2>{t('admin.notificationsCenter.createTitle', 'Create & Dispatch Client Notification')}</h2>
            </div>
            <p className="admin-hint">{t('admin.notificationsCenter.createSubtitle', 'Send announcements, coach messages, instructions, or reminders to clients.')}</p>

            <form className="admin-form" onSubmit={handleSendNotification}>
              <div className="wizard-form-grid">
                <label>
                  {t('admin.notificationsCenter.fieldTitle', 'Title')}
                  <input
                    type="text"
                    value={newNotif.title}
                    onChange={(e) => setNewNotif({ ...newNotif, title: e.target.value })}
                    placeholder={t('admin.notificationsCenter.titlePlaceholder', 'e.g. Weekly Workout Playlist Released')}
                    required
                  />
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldCategory', 'Category / Type')}
                  <select
                    value={newNotif.type}
                    onChange={(e) => setNewNotif({ ...newNotif, type: e.target.value })}
                  >
                    <option value="announcement">{t('admin.notificationsCenter.types.announcement', 'Announcement')}</option>
                    <option value="coach_message">{t('admin.notificationsCenter.types.coach_message', 'Coach Message')}</option>
                    <option value="nutrition">{t('admin.notificationsCenter.types.nutrition', 'Nutrition Update')}</option>
                    <option value="package_announcement">{t('admin.notificationsCenter.types.package_announcement', 'Package Update')}</option>
                    <option value="instruction">{t('admin.notificationsCenter.types.instruction', 'New Instructions')}</option>
                    <option value="general">{t('admin.notificationsCenter.types.general', 'General Announcement')}</option>
                  </select>
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldAudience', 'Target Audience')}
                  <select
                    value={newNotif.targetAudience}
                    onChange={(e) => setNewNotif({ ...newNotif, targetAudience: e.target.value })}
                  >
                    <option value="all">{t('admin.notificationsCenter.allClients', 'All Clients')}</option>
                    <option value="specific">{t('admin.notificationsCenter.specificClient', 'Specific Client')}</option>
                  </select>
                </label>

                {newNotif.targetAudience === 'specific' && (
                  <label>
                    {t('admin.notificationsCenter.selectClient', 'Recipient Client')}
                    <select
                      value={newNotif.recipientId}
                      onChange={(e) => setNewNotif({ ...newNotif, recipientId: e.target.value })}
                      required
                    >
                      <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.displayName || c.email || t('admin.unknownClient')}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="wide">
                  {t('admin.notificationsCenter.fieldBody', 'Message / Body')}
                  <textarea
                    rows={3}
                    value={newNotif.body}
                    onChange={(e) => setNewNotif({ ...newNotif, body: e.target.value })}
                    placeholder={t('admin.notificationsCenter.bodyPlaceholder', 'Write the notification body text here...')}
                    required
                  />
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldActionType', 'Action Link Type')}
                  <select
                    value={newNotif.actionType}
                    onChange={(e) => setNewNotif({ ...newNotif, actionType: e.target.value })}
                  >
                    <option value="none">{t('admin.notificationsCenter.noAction', 'None')}</option>
                    <option value="nav_tab">{t('admin.notificationsCenter.dashboardTab', 'Client Dashboard Tab')}</option>
                    <option value="url">{t('admin.notificationsCenter.externalUrl', 'External URL')}</option>
                  </select>
                </label>

                {newNotif.actionType === 'nav_tab' && (
                  <label>
                    {t('admin.notificationsCenter.fieldTabTarget', 'Dashboard Tab')}
                    <select
                      value={newNotif.actionTarget}
                      onChange={(e) => setNewNotif({ ...newNotif, actionTarget: e.target.value })}
                    >
                      <option value="overview">{t('dashboard.tabs.overview', 'Overview')}</option>
                      <option value="nutrition">{t('dashboard.tabs.nutrition', 'My Plan')}</option>
                      <option value="ai">{t('dashboard.tabs.ai', 'Coach / AI')}</option>
                      <option value="tracking">{t('dashboard.tabs.tracking', 'Today')}</option>
                      <option value="progress">{t('dashboard.tabs.progress', 'Progress')}</option>
                      <option value="transformations">{t('dashboard.tabs.transformations', 'Photos')}</option>
                      <option value="training">{t('dashboard.tabs.training', 'Training')}</option>
                      <option value="profile">{t('dashboard.tabs.profile', 'Profile')}</option>
                    </select>
                  </label>
                )}

                {newNotif.actionType === 'url' && (
                  <label>
                    {t('admin.notificationsCenter.fieldUrlTarget', 'URL Link')}
                    <input
                      type="url"
                      value={newNotif.actionTarget}
                      onChange={(e) => setNewNotif({ ...newNotif, actionTarget: e.target.value })}
                      placeholder="https://..."
                    />
                  </label>
                )}

                <label>
                  {t('admin.notificationsCenter.fieldPriority', 'Priority')}
                  <select
                    value={newNotif.priority}
                    onChange={(e) => setNewNotif({ ...newNotif, priority: e.target.value })}
                  >
                    <option value="normal">{t('admin.notificationsCenter.priorityNormal', 'Normal')}</option>
                    <option value="high">{t('admin.notificationsCenter.priorityHigh', 'High Priority')}</option>
                  </select>
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldExpiresAt', 'Expiration Date (Optional)')}
                  <input
                    type="date"
                    value={newNotif.expiresAt}
                    onChange={(e) => setNewNotif({ ...newNotif, expiresAt: e.target.value })}
                  />
                </label>
              </div>

              <div className="wizard-actions">
                <span />
                <button className="primary-action compact" type="submit" disabled={sendingNotif}>
                  <Send size={16} />
                  {sendingNotif ? t('admin.uploading', 'Sending...') : t('admin.notificationsCenter.sendCta', 'Send Notification')}
                </button>
              </div>
              {notifSendStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{notifSendStatus}</p>}
            </form>
          </section>

          {/* ADMIN REAL-TIME SYSTEM ALERTS */}
          <section className="tool-panel wide">
            <div className="panel-title flex-between">
              <div className="flex-title">
                <Sparkles size={20} />
                <h2>{t('admin.notificationsCenter.title', 'Admin Notifications Center')}</h2>
              </div>
              {unreadNotifications.length > 0 && (
                <button
                  type="button"
                  className="switch-button"
                  onClick={() => setReadNotificationIds(notifications.map((n) => n.id))}
                >
                  <Check size={16} /> {t('admin.notificationsCenter.markAllRead', 'Mark All as Read')}
                </button>
              )}
            </div>
            <p className="admin-hint">{t('admin.notificationsCenter.subtitle', 'Real-time updates on client actions and portal events.')}</p>

            {notifications.length === 0 ? (
              <div className="empty-state-box">
                <Plot className="figure-stage" intensity={0.55} play aria-label={t('admin.emptyFigureLabel', 'A bar chart with no data yet.')} />
                <p>{t('admin.notificationsCenter.noNotifications', 'No notifications yet.')}</p>
              </div>
            ) : (
              <div className="urgent-alerts-list">
                {notifications.map((notif) => {
                  const isRead = readNotificationIds.includes(notif.id);
                  return (
                    <div key={notif.id} className={`urgent-alert-item ${isRead ? 'read' : 'unread'}`}>
                      <div className="alert-badge plan"><Info size={16} /></div>
                      <div className="alert-details">
                        <strong>{notif.title} {!isRead && <span className="popular-badge">New</span>}</strong>
                        <p>{notif.body} · <small>{notif.time}</small></p>
                      </div>
                      <div className="result-slot-actions">
                        {!isRead && (
                          <button
                            type="button"
                            className="switch-button"
                            onClick={() => setReadNotificationIds((prev) => [...prev, notif.id])}
                          >
                            Mark Read
                          </button>
                        )}
                        <button
                          type="button"
                          className="primary-action compact"
                          onClick={() => {
                            if (!isRead) setReadNotificationIds((prev) => [...prev, notif.id]);
                            setAdminTab(notif.targetTab);
                          }}
                        >
                          View
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
      {status && <p className="form-status floating-status">{status}</p>}
      {assessmentPreview && (
        <Modal labelledBy="assessment-preview-title" onClose={() => setAssessmentPreview(null)}>
          <div className="assessment-preview-wrap">
            <img id="assessment-preview-title" className="assessment-preview-img" src={assessmentPreview} alt={t('admin.clientMgmt.assessmentPhotosTitle', 'Physical Assessment Photos')} />
          </div>
        </Modal>
      )}
      </section>
      </div>
    </main>
  );
}

export default AdminPanel;

