// UI shared between the dashboard and the admin panel.

import { useEffect, useId, useRef, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, BarChart3, Check, CircleDollarSign, Download, Droplets, Dumbbell, FileText, Flame, ImageIcon, Lock, Moon, Play, Save, Target, Trash2, Upload, Utensils, Video, X } from 'lucide-react';
import { serverTimestamp } from '../firebase';
import { uploadToCloudinary } from '../cloudinary.js';
import thriveGuide from '../assets/thrive.jpg';
import { packages } from '../data/content.js';
import { usePackageOverrides, useStorageUrl } from '../hooks/useFirestoreCollection.js';
import { SaveButton } from '../components/SaveButton.jsx';
import { getPackageText, getPackageDurationMonths, getPackageDurationText, toFiniteOrZero, calcPlanMealTotals, calcPlanDayTotals, normalizeProgressChart, formatMetricValue, getMetricProjection, getProjectionCopy, formatPercent, postureOptions, calculateBmrTdee } from '../lib/appHelpers.jsx';
import { isFreePlan } from '../lib/access.js';
import { Plot } from '@lucasmarkes/hairline/react';
import { PhoneInput } from 'react-international-phone';
import 'react-international-phone/style.css';

export const buildAiWelcomeMessage = (t) => ({
  role: 'assistant',
  text: t('dashboard.ai.welcomeMessage', "Hello! I am Coach Malek's AI Assistant. Ask me anything about your custom plan, food substitutions, or daily targets!")
});

export function AssignedPlanMeals({ meals, t }) {
  const dayTotals = calcPlanDayTotals(meals);
  return (
    <div className="plan-meals-list">
      {meals.map((meal, index) => {
        const mealTotals = calcPlanMealTotals(meal);
        const mealTitle = meal.title || `${t('dashboard.nutrition.mealFallback', 'Meal')} ${index + 1}`;
        return (
          <article className="metric-editor" key={meal.id || index} style={{ '--metric-color': meal.type === 'drink' ? 'var(--tab-info)' : 'var(--moss)' }}>
            <div className="metric-editor-head">
              <strong>{mealTitle}</strong>
              <span className="subscription-pill active">{meal.type === 'drink' ? t('dashboard.nutrition.drinkLabel', 'Drink') : t('dashboard.nutrition.mealLabel', 'Meal')}</span>
            </div>
            {meal.notes && <p className="admin-hint">{meal.notes}</p>}
            {(meal.items || []).length === 0 ? (
              <p className="admin-hint">{t('dashboard.nutrition.emptyMeal', 'No items added to this meal yet.')}</p>
            ) : (
              <ul className="selected-extras-list">
                {(meal.items || []).map((item) => (
                  <li key={item.id} className="selected-extra-row">
                    <span>
                      <strong>{item.name || t('dashboard.nutrition.unnamedFood', 'Food item')}</strong>
                      {(item.quantity || item.unit) && (
                        <> — {[item.quantity, item.unit].filter(Boolean).join(' ')}</>
                      )}
                      <br />
                      <small>{toFiniteOrZero(item.calories)} kcal · {toFiniteOrZero(item.protein)}g P · {toFiniteOrZero(item.carbs)}g C · {toFiniteOrZero(item.fats)}g F</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="admin-hint">
              {t('dashboard.nutrition.mealTotals', 'Meal totals')}: {Math.round(mealTotals.calories)} kcal · {Math.round(mealTotals.protein)}g P · {Math.round(mealTotals.carbs)}g C · {Math.round(mealTotals.fats)}g F
            </p>
          </article>
        );
      })}
      <div className="overview-summary-grid">
        <div className="summary-card">
          <div className="summary-card-icon"><Flame size={20} /></div>
          <div className="summary-card-content">
            <span className="summary-label">{t('dashboard.nutrition.dayTotals', 'Plan day totals')}</span>
            <strong>{Math.round(dayTotals.calories)} kcal</strong>
            <span className="summary-sub">{Math.round(dayTotals.protein)}g P · {Math.round(dayTotals.carbs)}g C · {Math.round(dayTotals.fats)}g F</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export const CLIENT_FILE_MAX_MB = { image: 5, video: 50, pdf: 15 };

export const detectClientFileKind = (file) => {
  const type = file?.type || '';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type === 'application/pdf' || (file?.name || '').toLowerCase().endsWith('.pdf')) return 'pdf';
  return '';
};

export const formatClientFileSize = (bytes) => {
  const size = Number(bytes) || 0;
  if (size <= 0) return '';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatClientFileDate = (value, language) => {
  try {
    const date = value?.seconds ? new Date(value.seconds * 1000) : value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch {
    return '';
  }
};

export function ClientFileIcon({ kind }) {
  if (kind === 'video') return <Video size={20} />;
  if (kind === 'pdf') return <FileText size={20} />;
  return <ImageIcon size={20} />;
}

export function ClientFilesSection({ files, isAdmin, language, onDelete, onUpload, t, uploadError, uploading }) {
  const [pickedFile, setPickedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState('');

  const pickFile = (file) => {
    setLocalError('');
    if (!file) {
      setPickedFile(null);
      return;
    }
    const kind = detectClientFileKind(file);
    if (!kind) {
      setPickedFile(null);
      setLocalError(t('admin.files.typeError', 'Only images, videos, and PDF files are supported.'));
      return;
    }
    const maxMb = CLIENT_FILE_MAX_MB[kind];
    if (file.size > maxMb * 1024 * 1024) {
      setPickedFile(null);
      setLocalError(t('admin.files.sizeError', `This file exceeds the ${maxMb} MB limit for its type.`));
      return;
    }
    setPickedFile(file);
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    setLocalError('');
    if (!pickedFile || uploading) return;
    const kind = detectClientFileKind(pickedFile);
    if (!kind) {
      setLocalError(t('admin.files.typeError', 'Only images, videos, and PDF files are supported.'));
      return;
    }
    const ok = await onUpload(pickedFile, { kind, title: title.trim(), description: description.trim() });
    if (ok) {
      setPickedFile(null);
      setTitle('');
      setDescription('');
    }
  };

  return (
    <div className="metric-editor-list">
      {isAdmin && (
        <section className="tool-panel wide">
          <div className="panel-title">
            <Upload size={20} />
            <h2>{t('admin.files.uploadTitle', 'Upload a file for this client')}</h2>
          </div>
          <p className="admin-hint">{t('admin.files.typesHint', 'Supported: images (max 5 MB), videos (max 50 MB), PDFs (max 15 MB).')}</p>
          <form className="admin-form" onSubmit={handleUpload}>
            <label>
              {t('admin.files.chooseFile', 'Choose file')}
              <input type="file" accept="image/*,video/*,application/pdf,.pdf" onChange={(event) => pickFile(event.target.files?.[0] || null)} />
            </label>
            {pickedFile && (
              <p className="admin-hint">{pickedFile.name} · {formatClientFileSize(pickedFile.size)}</p>
            )}
            <div className="wizard-form-grid">
              <label>
                {t('admin.files.fileTitle', 'Title (optional)')}
                <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('admin.files.titlePlaceholder', 'e.g. Week 4 meal plan PDF')} />
              </label>
              <label>
                {t('admin.files.fileDescription', 'Description (optional)')}
                <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t('admin.files.descriptionPlaceholder', 'Short note about this file')} />
              </label>
            </div>
            <div className="result-slot-actions">
              <SaveButton
                saving={uploading}
                failed={!!uploadError}
                idleText={t('admin.files.uploadCta', 'Upload file')}
                savedText={t('admin.savedLabel', 'Saved')}
                disabled={!pickedFile}
              />
              {pickedFile && !uploading && (
                <button className="switch-button" type="button" onClick={() => { setPickedFile(null); setLocalError(''); }}>
                  <X size={16} />
                  {t('admin.cancel', 'Cancel')}
                </button>
              )}
            </div>
            {(localError || uploadError) && <p className="form-status">{localError || uploadError}</p>}
          </form>
        </section>
      )}

      {(!files || files.length === 0) ? (
        <div className="empty-state-box">
          <Plot className="figure-stage" intensity={0.55} play aria-label={t('admin.emptyFigureLabel', 'A bar chart with no data yet.')} />
          <p>{t('admin.files.empty', 'No files shared yet.')}</p>
        </div>
      ) : (
        <div className="client-list">
          {files.map((file) => (
            <div className="client-row" key={file.id}>
              <div>
                <strong>{file.title || file.fileName || t('admin.files.untitled', 'Untitled file')}</strong>
                <p className="client-email-sub">
                  {t(`admin.files.kinds.${file.kind}`, file.kind)}{file.fileName ? ` · ${file.fileName}` : ''}{file.sizeBytes ? ` · ${formatClientFileSize(file.sizeBytes)}` : ''}{formatClientFileDate(file.createdAt, language) ? ` · ${formatClientFileDate(file.createdAt, language)}` : ''}
                </p>
                {file.description && <span>{file.description}</span>}
              </div>
              <div className="reservation-actions">
                {file.kind === 'image' && file.url ? (
                  <a className="icon-button" href={file.url} target="_blank" rel="noopener noreferrer" title={t('admin.files.open', 'Open')}>
                    <ImageIcon size={16} />
                  </a>
                ) : (
                  <a className="icon-button" href={file.url} target="_blank" rel="noopener noreferrer" title={t('admin.files.open', 'Open')}>
                    <ClientFileIcon kind={file.kind} />
                  </a>
                )}
                <a className="icon-button" href={file.url} download={file.fileName || true} target="_blank" rel="noopener noreferrer" title={t('admin.files.download', 'Download')}>
                  <Download size={16} />
                </a>
                {isAdmin && onDelete && (
                  <button className="icon-button danger" type="button" onClick={() => onDelete(file)} title={t('admin.remove', 'Remove')}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function VideoRow({ language, video, watermark }) {
  const url = useStorageUrl(video.storagePath || video.videoPath);
  const [playing, setPlaying] = useState(false);

  return (
    <article className="video-row-wrap">
      <button className="video-row" type="button" onClick={() => setPlaying((current) => !current)} disabled={!url}>
        <div className="play-token">
          <Play size={18} />
        </div>
        <div>
          <strong>{video.title}</strong>
          <span>
            {video.category} · {video.duration}
          </span>
        </div>
        {url ? (
          playing ? (
            <ArrowLeft size={18} style={{ transform: 'rotate(-90deg)' }} />
          ) : language === 'ar' ? (
            <ArrowLeft size={18} />
          ) : (
            <ArrowRight size={18} />
          )
        ) : (
          <Lock size={18} />
        )}
      </button>
      {playing && url && (
        <div className="video-player-wrap" onContextMenu={(event) => event.preventDefault()}>
          <video
            src={url}
            controls
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            playsInline
            autoPlay
          />
          {watermark && <span className="video-watermark">{watermark}</span>}
        </div>
      )}
    </article>
  );
}

export function ProgressChart({ chart, label, language = 'en', metrics, points, t }) {
  const normalized = normalizeProgressChart(chart || { title: label, metrics, points }, t);
  const visibleMetrics = normalized.metrics;
  if (visibleMetrics.length === 0) {
    return <p className="nutrition-copy">{t ? t('dashboard.noChartData') : ''}</p>;
  }
  const latestRows = visibleMetrics
    .map((metric) => {
      const latest = metric.points[metric.points.length - 1];
      const first = metric.points[0];
      return latest ? { metric, latest, first } : null;
    })
    .filter(Boolean);

  return (
    <div className="progress-suite">
      <div className="progress-suite-head">
        <div>
          <p className="progress-chart-title">{normalized.title || t('dashboard.myChart')}</p>
          <p className="progress-chart-subtitle">{t('dashboard.chartOverview', 'Coaching metrics overview')}</p>
        </div>
        <span className="metric-count">{visibleMetrics.length} {t('dashboard.chartMetrics', 'metrics')}</span>
      </div>
      <div className="metric-summary-grid">
        {latestRows.map(({ metric, latest, first }) => (
          <div className="metric-summary" key={metric.id}>
            <span style={{ '--metric-color': metric.color }}>{metric.label}</span>
            <strong>{formatMetricValue(latest.value, metric.unit, language)}</strong>
            <small>
              {latest.date || t('dashboard.chartLatest', 'Latest')} · {latest.value > first.value ? '+' : ''}
              {formatMetricValue(latest.value - first.value, metric.unit, language)}
            </small>
          </div>
        ))}
      </div>
      <div className="metric-card-grid">
        {visibleMetrics.map((metric) => (
          <ProgressMetricCard key={metric.id} language={language} metric={metric} t={t} />
        ))}
      </div>
    </div>
  );
}

export function ProgressSummaryCards({ language, rollingBasisWeight, summary, t }) {
  const formatTrendCopy = (value, unit) => {
    if (value == null || Math.abs(value) < 0.05) return t('dashboard.progress.trendStable', 'Recent trend stable');
    const signed = value > 0 ? '+' : '';
    return `${t('dashboard.progress.recentTrend', 'Recent trend')}: ${signed}${formatMetricValue(value, unit, language)}`;
  };

  const startWeight = summary.startWeight != null ? formatMetricValue(summary.startWeight, 'kg', language) : '-';
  const currentWeight = summary.currentWeight != null ? formatMetricValue(summary.currentWeight, 'kg', language) : '-';
  const targetWeight = summary.targetWeight != null ? formatMetricValue(summary.targetWeight, 'kg', language) : '-';
  const weightProgress = formatPercent(summary.weightProgress, language);
  const calories = summary.averageCalories != null ? formatMetricValue(summary.averageCalories, 'kcal', language) : '-';
  const proteinAdherence = formatPercent(summary.proteinAdherence, language);
  const waterCompletion = formatPercent(summary.waterCompletion, language);
  const steps = summary.averageSteps != null ? formatMetricValue(summary.averageSteps, t('dashboard.stepsUnit', 'steps'), language) : '-';
  const workoutConsistency = formatPercent(summary.workoutConsistency, language);
  const sleep = summary.averageSleep != null ? formatMetricValue(summary.averageSleep, 'h', language) : '-';
  const cardio = summary.averageCardio != null ? formatMetricValue(summary.averageCardio, 'min', language) : '-';

  const cards = [
    {
      icon: <Target size={20} />,
      label: t('dashboard.progress.weightJourney', 'Weight journey'),
      value: currentWeight,
      sub: `${t('dashboard.chartStart', 'Start')}: ${startWeight} · ${t('dashboard.chartGoal', 'Goal')}: ${targetWeight}`
    },
    {
      icon: <BarChart3 size={20} />,
      label: t('dashboard.progress.weightProgress', 'Weight progress'),
      value: weightProgress,
      sub: rollingBasisWeight
        ? `${t('dashboard.progress.rollingBasis', '14-day average')}: ${formatMetricValue(rollingBasisWeight, 'kg', language)}`
        : t('dashboard.progress.needWeightData', 'Need more morning weigh-ins')
    },
    {
      icon: <Flame size={20} />,
      label: t('dashboard.progress.avgCalories', 'Average calories'),
      value: calories,
      sub: formatTrendCopy(summary.trends?.calories, 'kcal')
    },
    {
      icon: <Utensils size={20} />,
      label: t('dashboard.progress.proteinAdherence', 'Protein adherence'),
      value: proteinAdherence,
      sub: t('dashboard.progress.daysAtTarget', 'Days at or above target')
    },
    {
      icon: <Droplets size={20} />,
      label: t('dashboard.progress.waterCompletion', 'Water completion'),
      value: waterCompletion,
      sub: t('dashboard.progress.daysAtWaterGoal', 'Days at water goal')
    },
    {
      icon: <Activity size={20} />,
      label: t('dashboard.progress.avgSteps', 'Average steps'),
      value: steps,
      sub: formatTrendCopy(summary.trends?.steps, t('dashboard.stepsUnit', 'steps'))
    },
    {
      icon: <Dumbbell size={20} />,
      label: t('dashboard.progress.workoutConsistency', 'Workout consistency'),
      value: workoutConsistency,
      sub: t('dashboard.progress.loggedWorkoutDays', 'Completed logged workout days')
    },
    {
      icon: <Moon size={20} />,
      label: t('dashboard.progress.avgSleep', 'Average sleep'),
      value: sleep,
      sub: `${formatTrendCopy(summary.trends?.sleep, 'h')} · ${t('dashboard.progress.avgCardio', 'Average cardio')}: ${cardio}`
    }
  ];

  return (
    <>
      <div className="progress-freshness">
        <span>{summary.loggedDays} {t('dashboard.progress.loggedDays', 'logged days')}</span>
        <span>{summary.latestDate ? `${t('dashboard.chartLatest', 'Latest')}: ${summary.latestDate}` : t('dashboard.progress.noRecentLogs', 'No recent logs')}</span>
      </div>
      <div className="overview-summary-grid progress-summary-grid">
        {cards.map((card) => (
          <div className="summary-card" key={card.label}>
            <div className="summary-card-icon">{card.icon}</div>
            <div className="summary-card-content">
              <span className="summary-label">{card.label}</span>
              <strong>{card.value}</strong>
              <span className="summary-sub">{card.sub}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function ProgressMetricCard({ language, metric, t }) {
  const chartId = useId().replace(/:/g, '');
  const validPoints = metric.points;
  const projection = getMetricProjection(metric);
  const values = [
    ...validPoints.map((point) => point.value),
    ...(metric.goal !== '' ? [metric.goal] : [])
  ];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const actualMaxX = projection.state === 'estimate' ? 72 : 100;
  const stepX = validPoints.length > 1 ? actualMaxX / (validPoints.length - 1) : 0;
  const valueToY = (value) => 88 - ((value - min) / range) * 76;
  const coords = validPoints.map((point, i) => {
    const x = validPoints.length > 1 ? i * stepX : 50;
    const y = valueToY(point.value);
    return { x, y };
  });
  const projectedStart = coords[coords.length - 1];
  const projectedEnd = projection.state === 'estimate' ? { x: 100, y: valueToY(metric.goal) } : null;
  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const projectionLine = projectedEnd && projectedStart ? `${projectedStart.x},${projectedStart.y} ${projectedEnd.x},${projectedEnd.y}` : '';
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x} ${coords[0].y} L ${coords.slice(1).map((c) => `${c.x} ${c.y}`).join(' L ')} L ${coords[coords.length - 1].x} 96 L ${coords[0].x} 96 Z`
      : '';
  const start = validPoints[0].value;
  const latest = validPoints[validPoints.length - 1].value;
  const change = latest - start;
  const reachedGoal = projection.state === 'reached';
  const positiveDirection =
    metric.direction === 'neutral' ? change === 0 : metric.direction === 'down' ? change <= 0 : change >= 0;
  const changeClass = positiveDirection ? 'positive' : 'negative';
  const goalY = metric.goal !== '' ? valueToY(metric.goal) : null;

  return (
    <div className="progress-chart" style={{ '--metric-color': metric.color }}>
      <div className="progress-chart-head">
        <div>
          <p className="progress-chart-title">{metric.label}</p>
          <p className="progress-chart-subtitle">
            {validPoints.length} {t ? t('dashboard.chartPoints', 'points') : 'points'}
            {metric.unit ? ` · ${metric.unit}` : ''}
          </p>
        </div>
        <div className={`progress-change ${changeClass}`}>
          {change > 0 ? '+' : ''}
          {formatMetricValue(change, metric.unit, language)}
        </div>
      </div>
      <div className="progress-chart-stats">
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartStart', 'Start') : 'Start'}</span>
          <strong>{formatMetricValue(start, metric.unit, language)}</strong>
        </div>
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartLatest', 'Latest') : 'Latest'}</span>
          <strong>{formatMetricValue(latest, metric.unit, language)}</strong>
        </div>
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartGoal', 'Goal') : 'Goal'}</span>
          <strong>{metric.goal === '' ? t('dashboard.noGoal', 'Open') : formatMetricValue(metric.goal, metric.unit, language)}</strong>
        </div>
      </div>
      {metric.goal !== '' && (
        <div className={`goal-pill ${reachedGoal ? 'hit' : ''}`}>
          {reachedGoal ? t('dashboard.goalReached', 'Goal reached') : t('dashboard.goalInProgress', 'Goal in progress')}
        </div>
      )}
      <div className={`projection-card ${projection.state}`}>
        <span>{t('dashboard.projectionLabel', 'Target projection')}</span>
        <p>{getProjectionCopy(projection, metric, language, t)}</p>
      </div>
      <div className="chart-legend" aria-hidden="true">
        <span><i className="legend-line actual" />{t('dashboard.legendActual', 'Actual')}</span>
        {projection.state === 'estimate' && <span><i className="legend-line projected" />{t('dashboard.legendProjected', 'Projected')}</span>}
        {metric.goal !== '' && <span><i className="legend-line target" />{t('dashboard.legendTarget', 'Target')}</span>}
      </div>
      <div className="progress-chart-visual" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="progress-chart-svg">
          <defs>
            <linearGradient id={`chartArea-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--metric-color)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--metric-color)" stopOpacity="0.03" />
            </linearGradient>
          </defs>
          {[12, 31, 50, 69, 88].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} className="chart-grid-line" vectorEffect="non-scaling-stroke" />
          ))}
          {goalY != null && goalY >= 0 && goalY <= 100 && (
            <line x1="0" x2="100" y1={goalY} y2={goalY} className="chart-goal-line" vectorEffect="non-scaling-stroke" />
          )}
          {areaPath && <path d={areaPath} fill={`url(#chartArea-${chartId})`} />}
          <polyline points={polyline} fill="none" className="progress-chart-line" vectorEffect="non-scaling-stroke" />
          {projectionLine && <polyline points={projectionLine} fill="none" className="projected-chart-line" vectorEffect="non-scaling-stroke" />}
          {projectedEnd && <circle cx={projectedEnd.x} cy={projectedEnd.y} r="2.8" className="projected-chart-dot" vectorEffect="non-scaling-stroke" />}
          {coords.map((c, i) => (
            <circle key={i} cx={c.x} cy={c.y} r="2.4" className="progress-chart-dot" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <div className="progress-chart-table-wrap">
        <table className="progress-chart-table">
          <thead>
            <tr>
              <th>{t ? t('admin.chartDate', 'Date') : 'Date'}</th>
              <th>{t ? t('admin.chartValue', 'Value') : 'Value'}</th>
              <th>{t ? t('admin.chartNote', 'Note') : 'Note'}</th>
            </tr>
          </thead>
          <tbody>
            {validPoints.map((point, i) => (
              <tr key={`${point.date || 'point'}-${i}`}>
                <td>{point.date || `${t ? t('dashboard.chartPoint', 'Point') : 'Point'} ${i + 1}`}</td>
                <td>{formatMetricValue(point.value, metric.unit, language)}</td>
                <td>{point.note || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OnboardingWizard({ language, onComplete, profile, t, userId }) {
  const [step, setStep] = useState(1);
  const { overrides: packageOverrides } = usePackageOverrides();
  const assignedPackage = packages.find((pkg) => pkg.id === (profile?.packageId || 'momentum')) || packages[1];
  const [form, setForm] = useState({
    displayName: profile?.displayName || '',
    contactPhone: profile?.contactPhone || profile?.phone || '',
    gender: profile?.gender || 'm',
    age: profile?.age || 25,
    height: profile?.height || 175,
    weight: profile?.weight || 80,
    targetWeight: profile?.targetWeight || 72,
    activityLevel: profile?.activityLevel || 1.375,
    mainGoal: profile?.mainGoal || 'lose_fat',
    postureConditions: profile?.postureConditions || ['normal'],
    workoutDaysPerWeek: profile?.boostTrialAssessment?.workoutDaysPerWeek || 4,
    dietAdherenceLevel: profile?.boostTrialAssessment?.dietAdherenceLevel || 'medium',
    primaryObstacle: profile?.boostTrialAssessment?.primaryObstacle || 'time_management',
    coachingCommitment: profile?.boostTrialAssessment?.coachingCommitment || 'high'
  });
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [frontFile, setFrontFile] = useState(null);
  const [sideFile, setSideFile] = useState(null);
  const [frontPreview, setFrontPreview] = useState(profile?.assessmentFrontPhoto || '');
  const [sidePreview, setSidePreview] = useState(profile?.assessmentSidePhoto || '');
  const blobUrls = useRef([]);

  const forgetBlob = (url) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      blobUrls.current = blobUrls.current.filter((item) => item !== url);
    }
  };

  useEffect(() => {
    const tracked = blobUrls.current;
    return () => {
      tracked.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const validateProfileStep = () => {
    if (!String(form.displayName || '').trim()) {
      return t('onboarding.nameRequired', 'Please enter your name.');
    }
    if (String(form.contactPhone || '').replace(/\D/g, '').length < 8) {
      return t('onboarding.phoneRequired', 'Please enter your phone number.');
    }
    const age = Number(form.age);
    if (!Number.isFinite(age) || age < 15 || age > 90) {
      return t('onboarding.ageRangeError', 'Age must be between 15 and 90.');
    }
    const height = Number(form.height);
    if (!Number.isFinite(height) || height < 120 || height > 230) {
      return t('onboarding.heightRangeError', 'Height must be between 120 and 230 cm.');
    }
    const weight = Number(form.weight);
    const targetWeight = Number(form.targetWeight);
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
      return t('onboarding.weightRangeError', 'Weight must be between 30 and 300 kg.');
    }
    if (!Number.isFinite(targetWeight) || targetWeight < 30 || targetWeight > 300) {
      return t('onboarding.weightRangeError', 'Weight must be between 30 and 300 kg.');
    }
    return '';
  };

  const goToStep2 = () => {
    const error = validateProfileStep();
    setStepError(error);
    if (!error) setStep(2);
  };

  const togglePosture = (id) => {
    setForm((prev) => {
      let current = [...prev.postureConditions];
      if (id === 'normal') {
        return { ...prev, postureConditions: ['normal'] };
      }
      current = current.filter((item) => item !== 'normal');
      if (current.includes(id)) {
        current = current.filter((item) => item !== id);
        if (current.length === 0) current = ['normal'];
      } else {
        current.push(id);
      }
      return { ...prev, postureConditions: current };
    });
  };

  const MAX_PHOTO_MB = 5;

  const pickPhoto = (which, file) => {
    setPhotoError('');
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      setPhotoError(t('onboarding.photoTypeError', 'Please choose an image file (JPG or PNG).'));
      return;
    }
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
      setPhotoError(t('onboarding.photoSizeError', 'Each photo must be smaller than 5 MB.'));
      return;
    }
    if (which === 'front') {
      forgetBlob(frontPreview);
      setFrontFile(file);
      const url = URL.createObjectURL(file);
      blobUrls.current.push(url);
      setFrontPreview(url);
    } else {
      forgetBlob(sidePreview);
      setSideFile(file);
      const url = URL.createObjectURL(file);
      blobUrls.current.push(url);
      setSidePreview(url);
    }
  };

  const clearPhoto = (which) => {
    setPhotoError('');
    if (which === 'front') {
      forgetBlob(frontPreview);
      setFrontFile(null);
      setFrontPreview('');
    } else {
      forgetBlob(sidePreview);
      setSideFile(null);
      setSidePreview('');
    }
  };
  const { tdee } = calculateBmrTdee(form.gender, form.age, form.height, form.weight, form.activityLevel);
  const isLoss = form.mainGoal === 'lose_fat';
  const isGain = form.mainGoal === 'build_muscle';
  const delta = isLoss ? -500 : isGain ? 300 : 0;
  const targetCalMid = Math.max(1200, Math.round((tdee + delta) / 50) * 50);
  const calMin = targetCalMid - 50;
  const calMax = targetCalMid + 50;
  const proteinMin = Math.round(1.8 * Number(form.targetWeight || form.weight));
  const proteinMax = Math.round(2.2 * Number(form.targetWeight || form.weight));

  const handleFinish = async () => {
    if (!frontPreview || !sidePreview) {
      setPhotoError(t('onboarding.photosRequired', 'Both a front photo and a side photo are required.'));
      return;
    }
    setSaving(true);
    setPhotoError('');
    try {
      let frontUrl = profile?.assessmentFrontPhoto || '';
      let sideUrl = profile?.assessmentSidePhoto || '';
      if (frontFile) {
        frontUrl = await uploadToCloudinary(frontFile, 'image', `clients/${userId}/assessment`);
      }
      if (sideFile) {
        sideUrl = await uploadToCloudinary(sideFile, 'image', `clients/${userId}/assessment`);
      }
      if (!frontUrl || !sideUrl) {
        throw new Error(t('onboarding.photosRequired', 'Both a front photo and a side photo are required.'));
      }
      const updates = {
      onboardingCompleted: true,
      displayName: String(form.displayName || '').trim() || profile?.displayName || '',
      contactPhone: String(form.contactPhone || '').trim(),
      gender: form.gender,
      age: Number(form.age),
      height: Number(form.height),
      weight: Number(form.weight),
      targetWeight: Number(form.targetWeight),
      activityLevel: Number(form.activityLevel),
      mainGoal: form.mainGoal,
      calculatedTdee: tdee,
      targetCaloriesMin: calMin,
      targetCaloriesMax: calMax,
      targetProteinMin: proteinMin,
      targetProteinMax: proteinMax,
      postureConditions: form.postureConditions,
      assessmentFrontPhoto: frontUrl,
      assessmentSidePhoto: sideUrl,
      boostTrialAssessment: {
        workoutDaysPerWeek: Number(form.workoutDaysPerWeek),
        dietAdherenceLevel: form.dietAdherenceLevel,
        primaryObstacle: form.primaryObstacle,
        coachingCommitment: form.coachingCommitment
      },
      updatedAt: serverTimestamp()
    };
      await onComplete(updates);
    } catch (err) {
      setPhotoError(err?.message || t('admin.saveFailed', 'Failed to save.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="onboarding-wizard-container">
      <div className="onboarding-header">
        <p className="eyebrow">{t('onboarding.eyebrow')}</p>
        <h2>{t('onboarding.title')}</h2>
        <p className="onboarding-subtitle">{t('onboarding.subtitle')}</p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <div className="summary-card-icon"><CircleDollarSign size={20} /></div>
            <div className="summary-card-content">
              <span className="summary-label">{t('onboarding.packageLabel', 'Your package')}</span>
              <strong>
                {isFreePlan(profile)
                  ? t('dashboard.free.activePill', 'Free week')
                  : getPackageText(t, assignedPackage.id, packageOverrides, language || 'en').name}
              </strong>
              <span className="summary-sub">
                {isFreePlan(profile)
                  ? t('onboarding.freeWeekDuration', '7 days')
                  : getPackageDurationText(getPackageDurationMonths(assignedPackage, packageOverrides), t)}
              </span>
            </div>
          </div>
        </div>
        <div className="wizard-steps-indicator">
          {[1, 2, 3, 4].map((s) => (
            <div key={s} className={`wizard-step-pill ${step === s ? 'active' : step > s ? 'completed' : ''}`}>
              <span>{s}</span>
            </div>
          ))}
        </div>
      </div>

      {step === 1 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step1Title')}</h3>
          <div className="wizard-form-grid">
            <label className="wide">
              {t('auth.name', 'Name')}
              <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder={t('auth.namePlaceholder', 'Your full name')} />
            </label>
            <label className="wide">
              {t('onboarding.phoneLabel', 'Phone number')} *
              <PhoneInput
                defaultCountry="eg"
                value={form.contactPhone}
                onChange={(value) => setForm({ ...form, contactPhone: value })}
                enableSearch
                inputProps={{ required: true, name: 'assessment-phone', autoComplete: 'tel' }}
              />
              <span className="field-hint">{t('onboarding.phoneHint', 'Your coach may use this number to contact you about your plan.')}</span>
            </label>
            <label>
              {t('onboarding.gender')}
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="m">{t('onboarding.male')}</option>
                <option value="f">{t('onboarding.female')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.age')}
              <input type="number" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} min={15} max={90} />
            </label>
            <label>
              {t('onboarding.height')}
              <input type="number" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} min={120} max={230} />
            </label>
            <label>
              {t('onboarding.weight')}
              <input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} min={30} max={250} />
            </label>
            <label>
              {t('onboarding.targetWeight')}
              <input type="number" value={form.targetWeight} onChange={(e) => setForm({ ...form, targetWeight: e.target.value })} min={30} max={250} />
            </label>
            <label>
              {t('onboarding.goal')}
              <select value={form.mainGoal} onChange={(e) => setForm({ ...form, mainGoal: e.target.value })}>
                <option value="lose_fat">{t('onboarding.goals.lose_fat')}</option>
                <option value="maintain">{t('onboarding.goals.maintain')}</option>
                <option value="build_muscle">{t('onboarding.goals.build_muscle')}</option>
              </select>
            </label>
            <label className="wide">
              {t('onboarding.activity')}
              <select value={form.activityLevel} onChange={(e) => setForm({ ...form, activityLevel: e.target.value })}>
                <option value={1.2}>{t('onboarding.activityLevels.sedentary')}</option>
                <option value={1.375}>{t('onboarding.activityLevels.lightly_active')}</option>
                <option value={1.55}>{t('onboarding.activityLevels.moderately_active')}</option>
                <option value={1.725}>{t('onboarding.activityLevels.very_active')}</option>
              </select>
            </label>
          </div>
          {stepError && <p className="form-status">{stepError}</p>}
          <div className="wizard-actions">
            <span />
            <button className="primary-action compact" type="button" onClick={goToStep2}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step2Title')}</h3>
          <p className="admin-hint">{t('onboarding.postureSubtitle')}</p>
          <figure className="posture-guide">
            <img src={thriveGuide} alt={t('onboarding.postureGuideAlt', 'Posture alignment guide')} loading="lazy" decoding="async" />
            <figcaption>{t('onboarding.postureGuideCaption', 'Compare your posture in the mirror with the guide above, then pick what applies.')}</figcaption>
          </figure>
          <div className="posture-card-grid">
            {postureOptions.map((opt) => {
              const selected = form.postureConditions.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`posture-card ${selected ? 'selected' : ''}`}
                  onClick={() => togglePosture(opt.id)}
                >
                  <span className="posture-icon">{opt.icon}</span>
                  <strong>{t(`onboarding.postures.${opt.id}`)}</strong>
                  {selected && <Check size={16} className="posture-check" />}
                </button>
              );
            })}
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(1)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={() => setStep(3)}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step3Title')}</h3>
          <p className="admin-hint">{t('onboarding.boostSubtitle')}</p>
          <div className="wizard-form-grid">
            <label>
              {t('onboarding.workoutDays')}
              <input type="number" min={1} max={7} value={form.workoutDaysPerWeek} onChange={(e) => setForm({ ...form, workoutDaysPerWeek: e.target.value })} />
            </label>
            <label>
              {t('onboarding.dietAdherence')}
              <select value={form.dietAdherenceLevel} onChange={(e) => setForm({ ...form, dietAdherenceLevel: e.target.value })}>
                <option value="low">{t('onboarding.low')}</option>
                <option value="medium">{t('onboarding.medium')}</option>
                <option value="high">{t('onboarding.high')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.primaryObstacle')}
              <select value={form.primaryObstacle} onChange={(e) => setForm({ ...form, primaryObstacle: e.target.value })}>
                <option value="time_management">{t('onboarding.obstacles.time_management')}</option>
                <option value="meal_prep">{t('onboarding.obstacles.meal_prep')}</option>
                <option value="consistency">{t('onboarding.obstacles.consistency')}</option>
                <option value="motivation">{t('onboarding.obstacles.motivation')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.commitment')}
              <select value={form.coachingCommitment} onChange={(e) => setForm({ ...form, coachingCommitment: e.target.value })}>
                <option value="medium">{t('onboarding.medium')}</option>
                <option value="high">{t('onboarding.high')}</option>
              </select>
            </label>
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(2)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={() => setStep(4)}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step4Title')}</h3>
          <div className="posture-summary-box">
            <strong>{t('onboarding.photosTitle', 'Assessment photos (required)')}</strong>
            <p className="admin-hint">{t('onboarding.photosHint', 'Upload a clear front photo and a side photo. Your coach reviews them before approval.')}</p>
            <div className="wizard-form-grid">
              <label>
                {t('onboarding.frontPhoto', 'Front photo')}
                <input type="file" accept="image/*" onChange={(e) => pickPhoto('front', e.target.files?.[0] || null)} />
              </label>
              <label>
                {t('onboarding.sidePhoto', 'Side photo')}
                <input type="file" accept="image/*" onChange={(e) => pickPhoto('side', e.target.files?.[0] || null)} />
              </label>
            </div>
            <div className="result-slot-previews">
              <div className="result-slot-preview">
                {frontPreview ? (
                  <img src={frontPreview} alt={t('onboarding.frontPhoto', 'Front photo')} loading="lazy" decoding="async" />
                ) : (
                  <span>{t('onboarding.frontPhoto', 'Front photo')}</span>
                )}
              </div>
              <div className="result-slot-preview">
                {sidePreview ? (
                  <img src={sidePreview} alt={t('onboarding.sidePhoto', 'Side photo')} loading="lazy" decoding="async" />
                ) : (
                  <span>{t('onboarding.sidePhoto', 'Side photo')}</span>
                )}
              </div>
            </div>
            <div className="result-slot-actions">
              {(frontFile || frontPreview) && (
                <button className="switch-button" type="button" onClick={() => clearPhoto('front')}>
                  {t('onboarding.replaceFront', 'Replace front photo')}
                </button>
              )}
              {(sideFile || sidePreview) && (
                <button className="switch-button" type="button" onClick={() => clearPhoto('side')}>
                  {t('onboarding.replaceSide', 'Replace side photo')}
                </button>
              )}
            </div>
            {photoError && <p className="form-status">{photoError}</p>}
          </div>
          <div className="target-summary-cards">
            <div className="target-summary-card">
              <span>{t('onboarding.tdeeLabel')}</span>
              <strong>{tdee} kcal/day</strong>
            </div>
            <div className="target-summary-card highlight">
              <span>{t('onboarding.calorieTargetLabel')}</span>
              <strong>{calMin} - {calMax} kcal/day</strong>
            </div>
            <div className="target-summary-card">
              <span>{t('onboarding.proteinTargetLabel')}</span>
              <strong>{proteinMin} - {proteinMax} g/day</strong>
            </div>
          </div>
          <div className="posture-summary-box">
            <strong>{t('onboarding.postureSummary')}</strong>
            <div className="posture-chip-list">
              {form.postureConditions.map((cond) => (
                <span key={cond} className="posture-chip">{t(`onboarding.postures.${cond}`)}</span>
              ))}
            </div>
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(3)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={handleFinish} disabled={saving}>
              <Save size={18} /> {saving ? t('admin.uploading') : t('onboarding.completeOnboarding')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

