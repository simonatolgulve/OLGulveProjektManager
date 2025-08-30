/**
 * OL Gulve Design System - TypeScript Style Guide
 * 
 * Centralized design tokens for consistent implementation across the application.
 * These values mirror the CSS custom properties in globals.css.
 */

// =============================================================================
// COLOR SYSTEM
// =============================================================================

/**
 * Primary Brand Colors
 */
export const brandColors = {
  primary: '#635bff',
  primaryRgb: '99, 91, 255',
  primaryDark: '#4f46e5',
  primaryLight: '#8b85ff',
} as const;

/**
 * Semantic Colors
 */
export const semanticColors = {
  success: '#00d924',
  successRgb: '0, 217, 36',
  warning: '#ff9500',
  warningRgb: '255, 149, 0',
  danger: '#e25950',
  dangerRgb: '226, 89, 80',
  info: '#0ea5e9',
  infoRgb: '14, 165, 233',
} as const;

/**
 * Neutral Gray Scale (Stripe-inspired)
 */
export const neutralColors = {
  50: '#fafbfc',
  100: '#f6f9fc',
  200: '#e6ebf1',
  300: '#c7d2fe',
  400: '#9ca3af',
  500: '#6b7280',
  600: '#4b5563',
  700: '#374151',
  800: '#1f2937',
  900: '#0f172a',
} as const;

/**
 * Background Colors
 */
export const backgroundColors = {
  canvas: '#ffffff',
  surface: neutralColors[50],
  subtle: neutralColors[100],
  muted: neutralColors[200],
} as const;

/**
 * Border Colors
 */
export const borderColors = {
  default: neutralColors[200],
  muted: neutralColors[100],
  strong: neutralColors[300],
} as const;

/**
 * Text Colors
 */
export const textColors = {
  primary: neutralColors[900],
  secondary: neutralColors[600],
  muted: neutralColors[500],
  inverse: '#ffffff',
} as const;

/**
 * Interactive Colors
 */
export const interactiveColors = {
  primary: brandColors.primary,
  primaryHover: brandColors.primaryDark,
  secondary: neutralColors[100],
  secondaryHover: neutralColors[200],
} as const;

// =============================================================================
// SPACING SYSTEM
// =============================================================================

/**
 * Spacing Scale (4px base unit)
 */
export const spacing = {
  1: '0.25rem',  // 4px
  2: '0.5rem',   // 8px
  3: '0.75rem',  // 12px
  4: '1rem',     // 16px
  5: '1.25rem',  // 20px
  6: '1.5rem',   // 24px
  8: '2rem',     // 32px
  10: '2.5rem',  // 40px
  12: '3rem',    // 48px
  16: '4rem',    // 64px
} as const;

/**
 * Spacing Scale as Numbers (for calculations)
 */
export const spacingScale = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

// =============================================================================
// TYPOGRAPHY
// =============================================================================

/**
 * Font Stack
 */
export const fontFamily = {
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif",
} as const;

/**
 * Font Sizes
 */
export const fontSize = {
  tiny: '0.75rem',    // 12px
  small: '0.875rem',  // 14px
  base: '1rem',       // 16px
  lg: '1.125rem',     // 18px
  xl: '1.25rem',      // 20px
  '2xl': '1.5rem',    // 24px
  '3xl': '1.875rem',  // 30px
  '4xl': '2.25rem',   // 36px
} as const;

/**
 * Font Weights
 */
export const fontWeight = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/**
 * Line Heights
 */
export const lineHeight = {
  tight: 1.2,
  snug: 1.3,
  normal: 1.4,
  relaxed: 1.5,
  loose: 1.6,
} as const;

/**
 * Typography Scale for Components
 */
export const typography = {
  display: {
    fontSize: fontSize['3xl'],
    fontWeight: fontWeight.bold,
    lineHeight: lineHeight.tight,
  },
  h1: {
    fontSize: fontSize['2xl'],
    fontWeight: fontWeight.bold,
    lineHeight: lineHeight.tight,
  },
  h2: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.snug,
  },
  h3: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.normal,
  },
  body: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.normal,
    lineHeight: lineHeight.loose,
  },
  small: {
    fontSize: fontSize.small,
    fontWeight: fontWeight.normal,
    lineHeight: lineHeight.relaxed,
  },
  tiny: {
    fontSize: fontSize.tiny,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.normal,
  },
} as const;

// =============================================================================
// BORDER RADIUS
// =============================================================================

/**
 * Border Radius Scale
 */
export const borderRadius = {
  none: '0',
  sm: '0.25rem',    // 4px
  base: '0.375rem', // 6px
  md: '0.5rem',     // 8px
  lg: '0.75rem',    // 12px
  xl: '1rem',       // 16px
  full: '9999px',   // Circle
} as const;

// =============================================================================
// SHADOWS
// =============================================================================

/**
 * Shadow Scale (Stripe-inspired)
 */
export const shadows = {
  none: 'none',
  sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  base: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
} as const;

/**
 * Focus Ring Shadow
 */
export const focusShadow = `0 0 0 3px rgba(${brandColors.primaryRgb}, 0.1)`;

// =============================================================================
// TRANSITIONS
// =============================================================================

/**
 * Transition Durations
 */
export const transitionDuration = {
  fast: '150ms',
  base: '200ms',
  slow: '300ms',
} as const;

/**
 * Transition Timing Functions
 */
export const transitionTiming = {
  ease: 'ease',
  easeIn: 'ease-in',
  easeOut: 'ease-out',
  easeInOut: 'ease-in-out',
} as const;

/**
 * Common Transitions
 */
export const transitions = {
  fast: `all ${transitionDuration.fast} ${transitionTiming.ease}`,
  base: `all ${transitionDuration.base} ${transitionTiming.ease}`,
  slow: `all ${transitionDuration.slow} ${transitionTiming.ease}`,
  colors: `background-color ${transitionDuration.fast} ${transitionTiming.ease}, color ${transitionDuration.fast} ${transitionTiming.ease}`,
  transform: `transform ${transitionDuration.base} ${transitionTiming.ease}`,
  shadow: `box-shadow ${transitionDuration.base} ${transitionTiming.ease}`,
} as const;

// =============================================================================
// BREAKPOINTS
// =============================================================================

/**
 * Responsive Breakpoints (Bootstrap 5 compatible)
 */
export const breakpoints = {
  xs: '0px',
  sm: '576px',
  md: '768px',
  lg: '992px',
  xl: '1200px',
  xxl: '1400px',
} as const;

/**
 * Media Query Helpers
 */
export const mediaQueries = {
  xs: `(max-width: ${breakpoints.sm})`,
  sm: `(min-width: ${breakpoints.sm})`,
  md: `(min-width: ${breakpoints.md})`,
  lg: `(min-width: ${breakpoints.lg})`,
  xl: `(min-width: ${breakpoints.xl})`,
  xxl: `(min-width: ${breakpoints.xxl})`,
  mobile: `(max-width: ${breakpoints.md})`,
  desktop: `(min-width: ${breakpoints.md})`,
  reducedMotion: '(prefers-reduced-motion: reduce)',
  darkMode: '(prefers-color-scheme: dark)',
} as const;

// =============================================================================
// Z-INDEX SCALE
// =============================================================================

/**
 * Z-Index Scale for Layer Management
 */
export const zIndex = {
  base: 0,
  docked: 10,
  dropdown: 1000,
  sticky: 1020,
  banner: 1030,
  overlay: 1040,
  modal: 1050,
  popover: 1060,
  tooltip: 1070,
  toast: 1080,
} as const;

// =============================================================================
// COMPONENT VARIANTS
// =============================================================================

/**
 * Button Variants
 */
export const buttonVariants = {
  primary: {
    backgroundColor: brandColors.primary,
    borderColor: brandColors.primary,
    color: textColors.inverse,
    '&:hover': {
      backgroundColor: brandColors.primaryDark,
      borderColor: brandColors.primaryDark,
      transform: 'translateY(-1px)',
      boxShadow: shadows.md,
    },
  },
  secondary: {
    backgroundColor: 'transparent',
    borderColor: borderColors.default,
    color: brandColors.primary,
    '&:hover': {
      backgroundColor: interactiveColors.secondaryHover,
      borderColor: brandColors.primary,
    },
  },
  ghost: {
    backgroundColor: 'transparent',
    border: 'none',
    color: textColors.secondary,
    '&:hover': {
      backgroundColor: interactiveColors.secondary,
      color: textColors.primary,
    },
  },
} as const;

/**
 * Card Variants
 */
export const cardVariants = {
  default: {
    backgroundColor: backgroundColors.canvas,
    border: `1px solid ${borderColors.default}`,
    borderRadius: borderRadius.lg,
    boxShadow: shadows.sm,
    '&:hover': {
      boxShadow: shadows.base,
    },
  },
  elevated: {
    backgroundColor: backgroundColors.canvas,
    border: `1px solid ${borderColors.default}`,
    borderRadius: borderRadius.lg,
    boxShadow: shadows.md,
  },
  interactive: {
    backgroundColor: backgroundColors.canvas,
    border: `1px solid ${borderColors.default}`,
    borderRadius: borderRadius.lg,
    boxShadow: shadows.sm,
    cursor: 'pointer',
    transition: transitions.base,
    '&:hover': {
      transform: 'translateY(-2px)',
      boxShadow: shadows.lg,
    },
  },
} as const;

// =============================================================================
// LAYOUT CONSTANTS
// =============================================================================

/**
 * Workspace Panel Dimensions
 */
export const workspacePanels = {
  leftWidth: '80px',
  rightWidth: '320px',
  headerHeight: '60px',
} as const;

/**
 * Common Layout Values
 */
export const layout = {
  containerMaxWidth: '1200px',
  sidebarWidth: '240px',
  headerHeight: '64px',
  footerHeight: '60px',
} as const;

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * Get CSS variable reference
 */
export const cssVar = (token: string): string => `var(--${token})`;

/**
 * Create responsive value object
 */
export const responsive = <T>(values: Partial<Record<keyof typeof breakpoints, T>>) => values;

/**
 * Create hover state object
 */
export const hover = <T extends Record<string, any>>(styles: T) => ({ '&:hover': styles });

/**
 * Create focus state object
 */
export const focus = <T extends Record<string, any>>(styles: T) => ({ '&:focus': styles });

/**
 * Create active state object
 */
export const active = <T extends Record<string, any>>(styles: T) => ({ '&:active': styles });

/**
 * Combine multiple state objects
 */
export const states = <T extends Record<string, any>>(
  base: T,
  ...stateStyles: Array<Record<string, any>>
) => ({ ...base, ...Object.assign({}, ...stateStyles) });

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

/**
 * Design Token Types
 */
export type BrandColor = keyof typeof brandColors;
export type SemanticColor = keyof typeof semanticColors;
export type NeutralColor = keyof typeof neutralColors;
export type BackgroundColor = keyof typeof backgroundColors;
export type BorderColor = keyof typeof borderColors;
export type TextColor = keyof typeof textColors;
export type InteractiveColor = keyof typeof interactiveColors;

export type Spacing = keyof typeof spacing;
export type FontSize = keyof typeof fontSize;
export type FontWeight = keyof typeof fontWeight;
export type LineHeight = keyof typeof lineHeight;
export type BorderRadius = keyof typeof borderRadius;
export type Shadow = keyof typeof shadows;
export type TransitionDuration = keyof typeof transitionDuration;
export type Breakpoint = keyof typeof breakpoints;
export type ZIndex = keyof typeof zIndex;

/**
 * Component Variant Types
 */
export type ButtonVariant = keyof typeof buttonVariants;
export type CardVariant = keyof typeof cardVariants;

/**
 * Style Object Type
 */
export interface StyleObject {
  [key: string]: string | number | StyleObject;
}

// =============================================================================
// PRESET COMBINATIONS
// =============================================================================

/**
 * Common Style Presets
 */
export const presets = {
  // Typography presets
  headingLarge: {
    ...typography.h1,
    color: textColors.primary,
  },
  headingMedium: {
    ...typography.h2,
    color: textColors.primary,
  },
  headingSmall: {
    ...typography.h3,
    color: textColors.primary,
  },
  bodyText: {
    ...typography.body,
    color: textColors.secondary,
  },
  captionText: {
    ...typography.small,
    color: textColors.muted,
  },
  
  // Layout presets
  flexCenter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexBetween: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  absoluteFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  
  // Interactive presets
  buttonBase: {
    borderRadius: borderRadius.base,
    fontWeight: fontWeight.medium,
    transition: transitions.fast,
    cursor: 'pointer',
    border: 'none',
    outline: 'none',
  },
  inputBase: {
    border: `1px solid ${borderColors.default}`,
    borderRadius: borderRadius.base,
    transition: `border-color ${transitionDuration.fast}, box-shadow ${transitionDuration.fast}`,
    '&:focus': {
      borderColor: brandColors.primary,
      boxShadow: focusShadow,
      outline: 'none',
    },
  },
} as const;

/**
 * Default export with all tokens
 */
export default {
  brandColors,
  semanticColors,
  neutralColors,
  backgroundColors,
  borderColors,
  textColors,
  interactiveColors,
  spacing,
  spacingScale,
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  typography,
  borderRadius,
  shadows,
  focusShadow,
  transitionDuration,
  transitionTiming,
  transitions,
  breakpoints,
  mediaQueries,
  zIndex,
  buttonVariants,
  cardVariants,
  workspacePanels,
  layout,
  presets,
  // Utility functions
  cssVar,
  responsive,
  hover,
  focus,
  active,
  states,
} as const;