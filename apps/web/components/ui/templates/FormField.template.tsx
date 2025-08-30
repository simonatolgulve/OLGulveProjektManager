/**
 * FormField Component Template
 * 
 * Copy this template to create consistent form fields that follow the OL Gulve design system.
 * Includes validation states, help text, and accessibility features.
 */

'use client';

import { ReactNode, forwardRef } from 'react';
import { Form, FormControlProps } from 'react-bootstrap';

// Utility function for className merging
const cn = (...classes: (string | undefined | boolean)[]) => 
  classes.filter(Boolean).join(' ');

// Define form field props
interface FormFieldProps {
  /** Field label */
  label: string;
  /** Field identifier */
  id: string;
  /** Field type */
  type?: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url' | 'search';
  /** Field value */
  value?: string | number;
  /** Change handler */
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  /** Blur handler */
  onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void;
  /** Placeholder text */
  placeholder?: string;
  /** Help text */
  helpText?: string;
  /** Error message */
  error?: string;
  /** Success message */
  success?: string;
  /** Required field indicator */
  required?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Field size */
  size?: 'sm' | 'lg';
  /** Custom CSS classes */
  className?: string;
  /** Auto-complete attribute */
  autoComplete?: string;
  /** Icon to display in field */
  icon?: ReactNode;
  /** Icon position */
  iconPosition?: 'start' | 'end';
}

/**
 * FormField component following OL Gulve design system
 * 
 * Features:
 * - Consistent label and error styling
 * - Accessibility compliance (WCAG 2.1 AA)
 * - Danish localization ready
 * - Icon support
 * - Validation states with visual feedback
 * - Help text and error messages
 * 
 * @example
 * ```tsx
 * // Basic text field
 * <FormField
 *   id="company-name"
 *   label="Firmanavn"
 *   value={companyName}
 *   onChange={(e) => setCompanyName(e.target.value)}
 *   required
 * />
 * 
 * // Email field with validation
 * <FormField
 *   id="email"
 *   type="email"
 *   label="E-mail adresse"
 *   value={email}
 *   onChange={(e) => setEmail(e.target.value)}
 *   error={emailError}
 *   helpText="Vi sender kun vigtige opdateringer"
 *   required
 * />
 * 
 * // Field with icon
 * <FormField
 *   id="search"
 *   type="search"
 *   label="Søg projekter"
 *   placeholder="Indtast projektnavn..."
 *   icon="🔍"
 *   iconPosition="start"
 * />
 * ```
 */
export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(
  (
    {
      label,
      id,
      type = 'text',
      value,
      onChange,
      onBlur,
      placeholder,
      helpText,
      error,
      success,
      required = false,
      disabled = false,
      size,
      className,
      autoComplete,
      icon,
      iconPosition = 'start',
    },
    ref
  ) => {
    // Generate IDs for accessibility
    const helpTextId = helpText ? `${id}-help` : undefined;
    const errorId = error ? `${id}-error` : undefined;
    const successId = success ? `${id}-success` : undefined;

    // Determine validation state
    const isValid = success && !error;
    const isInvalid = Boolean(error);

    // Combine ARIA describedby attributes
    const ariaDescribedBy = [helpTextId, errorId, successId]
      .filter(Boolean)
      .join(' ') || undefined;

    return (
      <Form.Group className={cn('mb-3', className)}>
        {/* Label */}
        <Form.Label htmlFor={id} className="fw-medium">
          {label}
          {required && (
            <span 
              className="text-danger ms-1" 
              aria-label="påkrævet felt"
              title="Dette felt er påkrævet"
            >
              *
            </span>
          )}
        </Form.Label>

        {/* Input wrapper for icon support */}
        <div className="position-relative">
          {/* Leading icon */}
          {icon && iconPosition === 'start' && (
            <div 
              className="position-absolute top-50 translate-middle-y"
              style={{ 
                left: 'var(--space-3)', 
                zIndex: 5,
                pointerEvents: 'none'
              }}
              aria-hidden="true"
            >
              {icon}
            </div>
          )}

          {/* Input field */}
          <Form.Control
            ref={ref}
            id={id}
            type={type}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
            disabled={disabled}
            required={required}
            size={size}
            isValid={isValid}
            isInvalid={isInvalid}
            autoComplete={autoComplete}
            aria-describedby={ariaDescribedBy}
            className={cn(
              icon && iconPosition === 'start' && 'ps-5',
              icon && iconPosition === 'end' && 'pe-5'
            )}
          />

          {/* Trailing icon */}
          {icon && iconPosition === 'end' && (
            <div 
              className="position-absolute top-50 translate-middle-y"
              style={{ 
                right: 'var(--space-3)', 
                zIndex: 5,
                pointerEvents: 'none'
              }}
              aria-hidden="true"
            >
              {icon}
            </div>
          )}
        </div>

        {/* Help text */}
        {helpText && !error && !success && (
          <Form.Text id={helpTextId} className="text-muted">
            {helpText}
          </Form.Text>
        )}

        {/* Success message */}
        {success && !error && (
          <Form.Text id={successId} className="text-success">
            <span className="me-1" aria-hidden="true">✓</span>
            {success}
          </Form.Text>
        )}

        {/* Error message */}
        {error && (
          <Form.Text id={errorId} className="text-danger" role="alert">
            <span className="me-1" aria-hidden="true">⚠️</span>
            {error}
          </Form.Text>
        )}
      </Form.Group>
    );
  }
);

FormField.displayName = 'FormField';

// Export type for external use
export type { FormFieldProps };

/**
 * Textarea Component (extends FormField pattern)
 */
interface TextareaFieldProps extends Omit<FormFieldProps, 'type' | 'icon' | 'iconPosition'> {
  /** Number of rows */
  rows?: number;
  /** Maximum character length */
  maxLength?: number;
  /** Show character counter */
  showCounter?: boolean;
}

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(
  (
    {
      label,
      id,
      value,
      onChange,
      onBlur,
      placeholder,
      helpText,
      error,
      success,
      required = false,
      disabled = false,
      size,
      className,
      rows = 3,
      maxLength,
      showCounter = false,
    },
    ref
  ) => {
    // Generate IDs for accessibility
    const helpTextId = helpText ? `${id}-help` : undefined;
    const errorId = error ? `${id}-error` : undefined;
    const successId = success ? `${id}-success` : undefined;
    const counterId = showCounter ? `${id}-counter` : undefined;

    // Calculate character count
    const currentLength = typeof value === 'string' ? value.length : 0;
    const isOverLimit = maxLength ? currentLength > maxLength : false;

    // Determine validation state
    const isValid = success && !error && !isOverLimit;
    const isInvalid = Boolean(error) || isOverLimit;

    // Combine ARIA describedby attributes
    const ariaDescribedBy = [helpTextId, errorId, successId, counterId]
      .filter(Boolean)
      .join(' ') || undefined;

    return (
      <Form.Group className={cn('mb-3', className)}>
        {/* Label */}
        <Form.Label htmlFor={id} className="fw-medium">
          {label}
          {required && (
            <span 
              className="text-danger ms-1" 
              aria-label="påkrævet felt"
              title="Dette felt er påkrævet"
            >
              *
            </span>
          )}
        </Form.Label>

        {/* Textarea */}
        <Form.Control
          ref={ref}
          as="textarea"
          id={id}
          value={value}
          onChange={onChange as any}
          onBlur={onBlur as any}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          size={size}
          rows={rows}
          maxLength={maxLength}
          isValid={isValid}
          isInvalid={isInvalid}
          aria-describedby={ariaDescribedBy}
        />

        {/* Character counter */}
        {showCounter && (
          <Form.Text 
            id={counterId} 
            className={cn(
              'd-flex justify-content-end',
              isOverLimit ? 'text-danger' : 'text-muted'
            )}
          >
            {currentLength}{maxLength && `/${maxLength}`} tegn
          </Form.Text>
        )}

        {/* Help text */}
        {helpText && !error && !success && (
          <Form.Text id={helpTextId} className="text-muted">
            {helpText}
          </Form.Text>
        )}

        {/* Success message */}
        {success && !error && !isOverLimit && (
          <Form.Text id={successId} className="text-success">
            <span className="me-1" aria-hidden="true">✓</span>
            {success}
          </Form.Text>
        )}

        {/* Error message */}
        {(error || isOverLimit) && (
          <Form.Text id={errorId} className="text-danger" role="alert">
            <span className="me-1" aria-hidden="true">⚠️</span>
            {error || 'Teksten er for lang'}
          </Form.Text>
        )}
      </Form.Group>
    );
  }
);

TextareaField.displayName = 'TextareaField';

// Export textarea type
export type { TextareaFieldProps };

/**
 * Usage Examples:
 * 
 * 1. Standard Form Fields
 * <form>
 *   <FormField
 *     id="project-name"
 *     label="Projektnavn"
 *     value={projectName}
 *     onChange={(e) => setProjectName(e.target.value)}
 *     placeholder="Indtast projektnavn"
 *     required
 *   />
 * 
 *   <FormField
 *     id="email"
 *     type="email"
 *     label="E-mail"
 *     value={email}
 *     onChange={(e) => setEmail(e.target.value)}
 *     error={emailError}
 *     helpText="Vi sender kun vigtige opdateringer"
 *     autoComplete="email"
 *     required
 *   />
 * 
 *   <TextareaField
 *     id="description"
 *     label="Beskrivelse"
 *     value={description}
 *     onChange={(e) => setDescription(e.target.value)}
 *     rows={4}
 *     maxLength={500}
 *     showCounter
 *     helpText="Beskriv projektet kort"
 *   />
 * </form>
 * 
 * 2. Search Field with Icon
 * <FormField
 *   id="search"
 *   type="search"
 *   label="Søg"
 *   placeholder="Søg efter projekter..."
 *   icon="🔍"
 *   iconPosition="start"
 * />
 * 
 * 3. Field with Validation States
 * <FormField
 *   id="validated-field"
 *   label="Valideret felt"
 *   value={value}
 *   onChange={handleChange}
 *   success={isValid ? "Ser godt ud!" : undefined}
 *   error={errors.field}
 * />
 */

/**
 * Styling Notes:
 * 
 * The component uses Bootstrap's form controls with our custom CSS:
 * 
 * .form-control {
 *   border: 1px solid var(--border-default);
 *   border-radius: var(--radius-base);
 *   transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
 * }
 * 
 * .form-control:focus {
 *   border-color: var(--color-interactive-primary);
 *   box-shadow: 0 0 0 3px rgba(99, 91, 255, 0.1);
 * }
 */

/**
 * Accessibility Features:
 * 
 * - Proper label association with htmlFor
 * - ARIA describedby for help text and errors
 * - Error messages with role="alert"
 * - Required field indicators with aria-label
 * - Keyboard navigation support
 * - Screen reader announcements for validation states
 */