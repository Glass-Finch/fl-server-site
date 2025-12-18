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

// Waveform breathing animation (idle state)
export const WAVEFORM_BREATH_MIN = 0.15;
export const WAVEFORM_BREATH_RANGE = 0.1;

// Waveform active playback
export const WAVEFORM_ACTIVE_MULTIPLIER = 4; // Multiplier for frequency data to amplitude
