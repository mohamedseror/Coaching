import React, { useEffect, useRef, useState } from 'react';
import { Check, Save } from 'lucide-react';

/**
 * Morphing save button (project-native adaptation of the SaveToggle idea).
 *
 * Unlike the reference demo, there are NO simulated timers driving the states:
 * - `saving` must reflect a real in-flight save (parent-owned).
 * - `failed` must reflect a real save failure (parent-owned, optional).
 * - the "saved" flash appears only after `saving` finishes without failure.
 *
 * Visual language reuses existing tokens only (deep / moss / button-text),
 * so light/dark mode and RTL work with zero extra styling.
 */
export function SaveButton({
  saving = false,
  failed = false,
  idleText = 'Save',
  savedText = 'Saved',
  disabled = false,
  type = 'submit',
  onClick
}) {
  const [showSaved, setShowSaved] = useState(false);
  const wasSaving = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    if (wasSaving.current && !saving) {
      if (!failed) {
        setShowSaved(true);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setShowSaved(false), 1800);
      } else {
        setShowSaved(false);
      }
    }
    if (saving) {
      setShowSaved(false);
    }
    wasSaving.current = saving;
  }, [saving, failed]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const stateClass = saving ? 'is-saving' : showSaved ? 'is-saved' : 'is-idle';

  return (
    <button
      className={`primary-action compact save-morph ${stateClass}`}
      type={type}
      disabled={disabled || saving}
      onClick={onClick}
      aria-live="polite"
    >
      {saving ? (
        <span className="save-spinner" aria-hidden="true" />
      ) : showSaved ? (
        <>
          <Check size={16} aria-hidden="true" />
          <span className="save-label" key="saved">{savedText}</span>
        </>
      ) : (
        <>
          <Save size={16} aria-hidden="true" />
          <span className="save-label" key="idle">{idleText}</span>
        </>
      )}
    </button>
  );
}
