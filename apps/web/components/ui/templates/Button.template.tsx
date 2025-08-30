/**
 * Button Component Template
 * 
 * Copy this template to create new button variants or custom button components
 * that follow the OL Gulve design system.
 */

'use client';

import { forwardRef, ReactNode } from 'react';
import { Button as BootstrapButton, ButtonProps as BootstrapButtonProps, Spinner } from 'react-bootstrap';

// Utility function for className merging (implement or import from utils)
const cn = (...classes: (string | undefined | boolean)[]) => 
  classes.filter(Boolean).join(' ');

// Define component-specific props
interface CustomButtonProps extends Omit<BootstrapButtonProps, 'variant' | 'size'> {
  /** Button content */
  children: ReactNode;
  /** Visual variant following design system */
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline-primary' | 'outline-secondary';
  /** Size variant */
  size?: 'sm' | 'lg';
  /** Loading state with spinner */
  loading?: boolean;
  /** Icon to display before text */
  icon?: ReactNode;
  /** Icon to display after text */
  iconAfter?: ReactNode;
  /** Full width button */
  fullWidth?: boolean;
  /** Custom CSS classes */
  className?: string;
}

/**
 * Button component following OL Gulve design system
 * 
 * Features:
 * - Stripe-inspired hover effects
 * - Loading states with accessibility
 * - Icon support
 * - Full WCAG 2.1 AA compliance
 * - Danish localization ready
 * 
 * @example
 * ```tsx
 * // Primary button
 * <Button variant="primary" size="lg">
 *   Gem projekt
 * </Button>
 * 
 * // Loading button
 * <Button variant="primary" loading>
 *   Uploader...
 * </Button>
 * 
 * // Button with icon
 * <Button variant="outline-primary" icon="📋">
 *   Opret ny sag
 * </Button>
 * 
 * // Ghost button
 * <Button variant="ghost" size="sm">
 *   Annuller
 * </Button>
 * ```
 */
export const Button = forwardRef<HTMLButtonElement, CustomButtonProps>(
  (
    { 
      children, 
      variant = 'primary', 
      size, 
      loading = false, 
      icon,
      iconAfter,
      fullWidth = false,
      className,
      disabled,
      ...props 
    }, 
    ref
  ) => {
    // Map custom variants to Bootstrap variants
    const bootstrapVariant = variant === 'ghost' ? undefined : variant;
    
    // Combine classes
    const buttonClassName = cn(
      // Custom ghost styling
      variant === 'ghost' && 'btn-ghost',
      // Full width utility
      fullWidth && 'w-100',
      // Loading state
      loading && 'position-relative',
      // Custom classes
      className
    );

    // Determine if button should be disabled
    const isDisabled = disabled || loading;

    return (
      <BootstrapButton
        ref={ref}
        variant={bootstrapVariant}
        size={size}
        className={buttonClassName}
        disabled={isDisabled}
        aria-disabled={isDisabled}
        {...props}
      >
        {/* Loading spinner */}
        {loading && (
          <>
            <Spinner
              as="span"
              animation="border"
              size="sm"
              role="status"
              aria-hidden="true"
              className="me-2"
            />
            <span className="visually-hidden">Indlæser...</span>
          </>
        )}
        
        {/* Leading icon */}
        {!loading && icon && (
          <span className="me-2" aria-hidden="true">
            {icon}
          </span>
        )}
        
        {/* Button text */}
        <span>{children}</span>
        
        {/* Trailing icon */}
        {!loading && iconAfter && (
          <span className="ms-2" aria-hidden="true">
            {iconAfter}
          </span>
        )}
      </BootstrapButton>
    );
  }
);

Button.displayName = 'Button';

// Export types for external use
export type { CustomButtonProps as ButtonProps };

/**
 * Usage Examples:
 * 
 * 1. Primary Action Button
 * <Button variant="primary" size="lg" icon="💾">
 *   Gem projekt
 * </Button>
 * 
 * 2. Secondary Action Button
 * <Button variant="outline-secondary">
 *   Fortryd
 * </Button>
 * 
 * 3. Loading Button
 * <Button variant="primary" loading disabled>
 *   Gemmer...
 * </Button>
 * 
 * 4. Ghost Button (minimal style)
 * <Button variant="ghost" size="sm">
 *   Se detaljer
 * </Button>
 * 
 * 5. Full Width Button
 * <Button variant="primary" fullWidth>
 *   Fortsæt
 * </Button>
 * 
 * 6. Icon Button
 * <Button variant="outline-primary" icon="➕">
 *   Tilføj element
 * </Button>
 */

/**
 * Styling Notes:
 * 
 * The component relies on CSS custom properties defined in globals.css:
 * - var(--color-interactive-primary)
 * - var(--color-interactive-primary-hover)
 * - var(--transition-fast)
 * - var(--shadow-md)
 * - var(--radius-base)
 * 
 * Custom variants like 'ghost' are styled in globals.css:
 * .btn-ghost {
 *   background-color: transparent;
 *   border: none;
 *   color: var(--text-secondary);
 *   padding: var(--space-2) var(--space-3);
 *   border-radius: var(--radius-base);
 * }
 */