/**
 * Shared constants used across the application
 */

// Vercel configuration
export const VERCEL_IP = "76.76.21.21";

// UI styling
export const COPPER_RGB = "184, 115, 51";

// Animation timing
export const BREATHING_CYCLE_MS = 4000;

// Command log panel
export const UI_COMMAND_DELAY_MS = 50;
export const MAX_LOG_ENTRIES = 100;
export const INITIAL_LOG_FETCH = 50;
/** Auto-cancel pending purchase/removal confirmations after this duration */
export const CONFIRMATION_TIMEOUT_MS = 60000; // 60 seconds

// Waveform animation - smoothing and amplitude
/** Lerp factor for smooth intensity transitions (~500ms settle time) */
export const WAVEFORM_LERP_FACTOR = 0.08;
/** Minimum wave amplitude in pixels */
export const WAVEFORM_MIN_AMPLITUDE = 5;
/** Multiplier for intensity-based amplitude boost (increased for visible music response - Issue #95) */
export const WAVEFORM_AMPLITUDE_MULTIPLIER = 35;
/** Base phase speed for wave rolling */
export const WAVEFORM_BASE_PHASE_SPEED = 0.03;
/** Additional phase speed per intensity unit */
export const WAVEFORM_PHASE_INTENSITY_FACTOR = 0.05;
/** Idle breathing amplitude range (nearly flat - Issue #95) */
export const WAVEFORM_BREATH_MIN = 0.02;
export const WAVEFORM_BREATH_RANGE = 0.01;

// Waveform wave layers - each layer creates organic rolling effect
export const WAVEFORM_LAYERS = [
  { frequency: 0.04, phaseMultiplier: 1, amplitude: 1 },
  { frequency: 0.025, phaseMultiplier: 1.3, amplitude: 0.6 },
  { frequency: 0.015, phaseMultiplier: 0.8, amplitude: 0.3 },
] as const;

// Waveform glow effect
/** Minimum shadow blur in pixels */
export const WAVEFORM_GLOW_MIN = 4;
/** Additional blur per intensity unit */
export const WAVEFORM_GLOW_MULTIPLIER = 12;
/** Base stroke opacity (0-1) */
export const WAVEFORM_STROKE_OPACITY_BASE = 0.7;
/** Additional opacity per intensity unit */
export const WAVEFORM_STROKE_OPACITY_BOOST = 0.3;
