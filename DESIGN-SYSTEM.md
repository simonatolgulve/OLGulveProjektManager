# OL Gulve Design System

## Overview

The OL Gulve design system is a Stripe-inspired modern design framework built for rapid development and consistent user experiences. It emphasizes accessibility, performance, and Danish localization while maintaining enterprise-grade quality standards.

### Core Principles

1. **Accessibility First**: WCAG 2.1 AA compliance built into every component
2. **Performance Conscious**: Sub-3-second load times on 3G networks
3. **Danish-Centric**: Localized for Danish users with cultural considerations
4. **Stripe-Inspired Quality**: Premium feel with subtle interactions
5. **Developer Experience**: Clear patterns and predictable behaviors

## Design Tokens

### Color System

#### Primary Brand Colors
```css
--bs-primary: #635bff;        /* Main brand purple */
--bs-primary-rgb: 99, 91, 255;
--bs-primary-dark: #4f46e5;   /* Hover/active states */
--bs-primary-light: #8b85ff;  /* Light accents */
```

#### Semantic Colors
```css
--bs-success: #00d924;        /* Success actions, positive states */
--bs-warning: #ff9500;        /* Caution, pending states */
--bs-danger: #e25950;         /* Errors, destructive actions */
--bs-info: #0ea5e9;           /* Information, neutral highlights */
```

#### Neutral Grays (Stripe-inspired)
```css
--color-neutral-50: #fafbfc;   /* Lightest backgrounds */
--color-neutral-100: #f6f9fc;  /* Card backgrounds */
--color-neutral-200: #e6ebf1;  /* Borders, dividers */
--color-neutral-300: #c7d2fe;  /* Strong borders */
--color-neutral-400: #9ca3af;  /* Placeholder text */
--color-neutral-500: #6b7280;  /* Muted text */
--color-neutral-600: #4b5563;  /* Secondary text */
--color-neutral-700: #374151;  /* Dark backgrounds */
--color-neutral-800: #1f2937;  /* Darkest backgrounds */
--color-neutral-900: #0f172a;  /* Primary text */
```

#### Semantic Color Mappings
```css
/* Background Colors */
--bg-canvas: #ffffff;                    /* Main content areas */
--bg-surface: var(--color-neutral-50);   /* Page backgrounds */
--bg-subtle: var(--color-neutral-100);   /* Panel headers */
--bg-muted: var(--color-neutral-200);    /* Disabled states */

/* Border Colors */
--border-default: var(--color-neutral-200);  /* Standard borders */
--border-muted: var(--color-neutral-100);    /* Subtle dividers */
--border-strong: var(--color-neutral-300);   /* Emphasized borders */

/* Text Colors */
--text-primary: var(--color-neutral-900);    /* Headlines, important text */
--text-secondary: var(--color-neutral-600);  /* Body text, labels */
--text-muted: var(--color-neutral-500);      /* Helper text, captions */
--text-inverse: #ffffff;                     /* Text on dark backgrounds */

/* Interactive Colors */
--color-interactive-primary: var(--bs-primary);
--color-interactive-primary-hover: var(--bs-primary-dark);
--color-interactive-secondary: var(--color-neutral-100);
--color-interactive-secondary-hover: var(--color-neutral-200);
```

### Typography

#### Font Stack
```css
font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Ubuntu, sans-serif;
```
- System fonts for performance and familiarity
- Optimized for Danish characters (æ, ø, å)
- Excellent readability at all sizes

#### Type Scale
```css
/* Display */
font-size: 1.875rem (30px)
font-weight: 700
line-height: 1.2
/* Use: Page headlines, hero titles */

/* H1 - Page Titles */
font-size: 1.75rem (28px)
font-weight: 700
line-height: 1.2

/* H2 - Section Headers */
font-size: 1.25rem (20px)
font-weight: 600
line-height: 1.3

/* H3 - Subsection Headers */
font-size: 1.125rem (18px)
font-weight: 600
line-height: 1.4

/* Body - Default Text */
font-size: 1rem (16px)
font-weight: 400
line-height: 1.6

/* Small - Secondary Text */
font-size: 0.875rem (14px)
font-weight: 400
line-height: 1.5

/* Tiny - Captions, Labels */
font-size: 0.75rem (12px)
font-weight: 500
line-height: 1.4
```

### Spacing System

Based on 4px base unit for consistent rhythm:

```css
--space-1: 0.25rem;  /* 4px - Tight spacing */
--space-2: 0.5rem;   /* 8px - Component padding */
--space-3: 0.75rem;  /* 12px - Small gaps */
--space-4: 1rem;     /* 16px - Standard spacing */
--space-5: 1.25rem;  /* 20px - Medium spacing */
--space-6: 1.5rem;   /* 24px - Large spacing */
--space-8: 2rem;     /* 32px - Section spacing */
--space-10: 2.5rem;  /* 40px - Layout spacing */
--space-12: 3rem;    /* 48px - Hero spacing */
--space-16: 4rem;    /* 64px - Page spacing */
```

### Border Radius

Consistent rounding for modern feel:

```css
--radius-sm: 0.25rem;   /* 4px - Badges, tags */
--radius-base: 0.375rem; /* 6px - Buttons, inputs */
--radius-md: 0.5rem;    /* 8px - Cards, panels */
--radius-lg: 0.75rem;   /* 12px - Large cards */
--radius-xl: 1rem;      /* 16px - Hero elements */
```

### Shadows

Subtle depth system inspired by Stripe:

```css
--shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.05);           /* Subtle lift */
--shadow-base: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 
               0 1px 2px 0 rgba(0, 0, 0, 0.06);         /* Default cards */
--shadow-md: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 
             0 2px 4px -1px rgba(0, 0, 0, 0.06);        /* Elevated cards */
--shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 
             0 4px 6px -2px rgba(0, 0, 0, 0.05);        /* Floating elements */
--shadow-xl: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 
             0 10px 10px -5px rgba(0, 0, 0, 0.04);      /* Modals, overlays */
```

### Transitions

Consistent timing for premium feel:

```css
--transition-fast: 150ms ease;   /* Micro-interactions */
--transition-base: 200ms ease;   /* Standard interactions */
--transition-slow: 300ms ease;   /* Complex animations */
```

## Component Patterns

### Cards

**Base Card**
```css
border: 1px solid var(--border-default);
border-radius: var(--radius-lg);
box-shadow: var(--shadow-sm);
background-color: var(--bg-canvas);
```

**Hover State**
```css
box-shadow: var(--shadow-base);
transition: box-shadow var(--transition-base);
```

**Elevated Variant**
```css
box-shadow: var(--shadow-md);
```

**Interactive Cards (clickable)**
```css
transform: translateY(-2px);
box-shadow: var(--shadow-lg);
cursor: pointer;
```

### Buttons

**Primary Button**
```css
background-color: var(--color-interactive-primary);
border-color: var(--color-interactive-primary);
color: var(--text-inverse);
border-radius: var(--radius-base);
font-weight: 500;
transition: all var(--transition-fast);
```

**Primary Hover**
```css
background-color: var(--color-interactive-primary-hover);
border-color: var(--color-interactive-primary-hover);
transform: translateY(-1px);
box-shadow: var(--shadow-md);
```

**Outline Button**
```css
color: var(--color-interactive-primary);
border-color: var(--border-default);
background-color: transparent;
```

**Ghost Button**
```css
background-color: transparent;
border: none;
color: var(--text-secondary);
padding: var(--space-2) var(--space-3);
border-radius: var(--radius-base);
```

### Form Controls

**Input Fields**
```css
border: 1px solid var(--border-default);
border-radius: var(--radius-base);
transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
```

**Focus State**
```css
border-color: var(--color-interactive-primary);
box-shadow: 0 0 0 3px rgba(99, 91, 255, 0.1);
outline: none;
```

### Tables

**Header Styling**
```css
background-color: var(--bg-subtle);
color: var(--text-secondary);
font-weight: 600;
font-size: 0.875rem;
text-transform: uppercase;
letter-spacing: 0.025em;
```

**Row Hover**
```css
background-color: var(--bg-subtle);
```

### Navigation

**Navigation Links**
```css
color: var(--text-secondary);
font-weight: 500;
transition: color var(--transition-fast);
padding: var(--space-2) var(--space-4);
border-radius: var(--radius-base);
```

**Active/Hover State**
```css
color: var(--color-interactive-primary);
background-color: var(--color-interactive-secondary);
```

## Layout Systems

### Three-Panel Workspace

The signature layout pattern for the floor plan editor:

```css
.workspace {
  height: 100vh;
  display: flex;
  overflow: hidden;
}

.workspace-panel {
  border-right: 1px solid var(--border-default);
  background-color: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  transition: width var(--transition-base);
}

.workspace-panel.collapsed {
  width: 0 !important;
  min-width: 0 !important;
  border-right: none;
  overflow: hidden;
}
```

**Panel Widths**
- Left Panel (Tools): 80px
- Center Panel (Canvas): flex-grow-1
- Right Panel (Details): 320px

### Responsive Grid

```css
.responsive-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
}

@media (max-width: 576px) {
  .responsive-grid {
    grid-template-columns: 1fr;
  }
}
```

### Canvas Area

Special background pattern for design tools:

```css
.canvas-container {
  position: relative;
  height: 100%;
  background-color: var(--color-neutral-50);
  background-image: 
    radial-gradient(circle at 1px 1px, var(--color-neutral-200) 1px, transparent 0);
  background-size: 20px 20px;
}
```

## Animation Guidelines

### Micro-interactions

All interactive elements should have subtle animations:

```css
.btn, .card, .form-control, .nav-link {
  transition: all var(--transition-fast);
}
```

### Page Transitions

```css
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.fade-in {
  animation: fadeIn var(--transition-base) ease-out;
}
```

### Performance Optimization

```css
.panel-collapse {
  transform-origin: left center;
  will-change: transform;
}
```

## Accessibility Standards

### Focus Management

```css
*:focus {
  outline: 2px solid var(--color-interactive-primary);
  outline-offset: 2px;
}

.btn:focus, .form-control:focus {
  outline: none; /* Custom focus styles override */
}
```

### Screen Reader Support

```css
.visually-hidden {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}
```

### Motion Reduction

```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

## Dark Mode Support

Automatic dark mode based on system preference:

```css
@media (prefers-color-scheme: dark) {
  :root {
    --bg-canvas: #1f2937;
    --bg-surface: #111827;
    --bg-subtle: #374151;
    --bg-muted: #4b5563;
    
    --border-default: #374151;
    --border-muted: #4b5563;
    --border-strong: #6b7280;
    
    --text-primary: #f9fafb;
    --text-secondary: #d1d5db;
    --text-muted: #9ca3af;
    --text-inverse: #111827;
    
    /* Enhanced shadows for dark mode */
    --shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.25);
    --shadow-base: 0 1px 3px 0 rgba(0, 0, 0, 0.3), 0 1px 2px 0 rgba(0, 0, 0, 0.2);
  }
}
```

## Responsive Breakpoints

### Bootstrap Integration

Using Bootstrap 5 breakpoints with custom utilities:

```css
/* xs: <576px */
/* sm: ≥576px */
/* md: ≥768px */
/* lg: ≥992px */
/* xl: ≥1200px */
/* xxl: ≥1400px */
```

### Custom Responsive Utilities

```css
@media (max-width: 768px) {
  .hide-mobile { display: none !important; }
  
  .workspace {
    flex-direction: column;
    height: auto;
    min-height: 100vh;
  }
  
  .workspace-panel {
    border-right: none;
    border-bottom: 1px solid var(--border-default);
    height: auto;
    max-height: 50vh;
  }
}

@media (min-width: 768px) {
  .hide-desktop { display: none !important; }
}
```

## Performance Guidelines

### High DPI Support

```css
@media (-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi) {
  .toolbar-button, .btn {
    border-width: 0.5px;
  }
}
```

### Loading States

```css
.loading-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(255, 255, 255, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
```

## Print Styles

```css
@media print {
  .hide-print { display: none !important; }
  
  .workspace { height: auto; }
  .workspace-panel { break-inside: avoid; }
  
  * {
    box-shadow: none !important;
    text-shadow: none !important;
  }
  
  body {
    background: white !important;
    color: black !important;
  }
}
```

## Usage Guidelines

### Do's
- Use CSS custom properties for all colors and spacing
- Apply transitions to all interactive elements
- Maintain consistent border radius across components
- Use semantic HTML elements for accessibility
- Test with Danish language content
- Verify WCAG 2.1 AA compliance

### Don'ts
- Don't use inline styles except for dynamic values
- Don't override Bootstrap variables directly
- Don't use animations longer than 300ms
- Don't ignore focus states
- Don't use color alone to convey information
- Don't hardcode spacing values

### Implementation Notes

1. **CSS Custom Properties**: All design tokens are CSS custom properties for easy theming
2. **Bootstrap Integration**: Extends Bootstrap 5 with custom variables
3. **Performance**: Uses `will-change` and `transform` for smooth animations
4. **Accessibility**: Built-in focus management and screen reader support
5. **Responsive**: Mobile-first approach with progressive enhancement

This design system provides the foundation for consistent, accessible, and performant user interfaces across the OL Gulve platform.