# UI Component Guidelines

This document provides comprehensive guidelines for creating and using UI components in the OL Gulve project, ensuring consistency with our Stripe-inspired design system.

## Table of Contents

1. [Core Principles](#core-principles)
2. [Component Structure](#component-structure)
3. [Bootstrap Integration](#bootstrap-integration)
4. [Styling Guidelines](#styling-guidelines)
5. [Accessibility Standards](#accessibility-standards)
6. [Component Examples](#component-examples)
7. [Common Patterns](#common-patterns)
8. [Testing Guidelines](#testing-guidelines)

## Core Principles

### 1. Accessibility First
- Every component must meet WCAG 2.1 AA standards
- Use semantic HTML elements
- Provide appropriate ARIA labels and roles
- Ensure keyboard navigation works correctly
- Test with screen readers

### 2. Consistent Design Language
- Use design tokens from `style-guide.ts`
- Follow established visual patterns
- Maintain consistent spacing and typography
- Use the defined color palette

### 3. Performance Conscious
- Optimize for sub-3-second load times
- Use CSS custom properties for theming
- Minimize bundle impact
- Implement lazy loading where appropriate

### 4. Danish Localization
- Support Danish language content
- Handle longer text gracefully
- Consider cultural context
- Format dates and numbers for Danish locale

## Component Structure

### File Organization

```
components/
├── ui/                  # Reusable UI primitives
│   ├── Button/
│   │   ├── Button.tsx
│   │   ├── Button.module.css (if needed)
│   │   └── index.ts
│   └── Card/
│       ├── Card.tsx
│       └── index.ts
├── layout/              # Layout components
│   ├── AppLayout/
│   └── Navigation/
├── dashboard/           # Feature-specific components
└── workspace/           # Workspace-specific components
```

### Component Template

```tsx
'use client';

import { forwardRef, ReactNode } from 'react';
import { Button as BootstrapButton, ButtonProps as BootstrapButtonProps } from 'react-bootstrap';
import { cn } from '@/lib/utils'; // utility for className merging

// Define component-specific props
interface ComponentProps extends Omit<BootstrapButtonProps, 'variant'> {
  /** Component children */
  children: ReactNode;
  /** Visual variant */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Loading state */
  loading?: boolean;
  /** Custom CSS classes */
  className?: string;
}

/**
 * Button component following OL Gulve design system
 * 
 * @example
 * <Button variant="primary" size="md">
 *   Save Project
 * </Button>
 */
export const Button = forwardRef<HTMLButtonElement, ComponentProps>(
  ({ children, variant = 'primary', size = 'md', loading, className, disabled, ...props }, ref) => {
    const buttonVariant = variant === 'ghost' ? undefined : variant;
    const buttonClassName = cn(
      // Base styles applied via CSS
      variant === 'ghost' && 'btn-ghost',
      loading && 'position-relative',
      className
    );

    return (
      <BootstrapButton
        ref={ref}
        variant={buttonVariant}
        size={size}
        className={buttonClassName}
        disabled={disabled || loading}
        aria-disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span className="visually-hidden">Loading...</span>
        )}
        {children}
      </BootstrapButton>
    );
  }
);

Button.displayName = 'Button';
```

### Index File

```tsx
// components/ui/Button/index.ts
export { Button } from './Button';
export type { ComponentProps as ButtonProps } from './Button';
```

## Bootstrap Integration

### Extending Bootstrap Components

We extend Bootstrap 5 components while maintaining our design system:

```tsx
import { Card as BootstrapCard } from 'react-bootstrap';

interface CardProps {
  variant?: 'default' | 'elevated' | 'interactive';
  children: ReactNode;
  className?: string;
}

export const Card = ({ variant = 'default', children, className, ...props }: CardProps) => {
  const cardClassName = cn(
    // Bootstrap base class is automatically applied
    variant === 'elevated' && 'card-elevated',
    variant === 'interactive' && 'case-card', // Interactive hover effects
    className
  );

  return (
    <BootstrapCard className={cardClassName} {...props}>
      {children}
    </BootstrapCard>
  );
};
```

### Using Design Tokens

```tsx
import { brandColors, spacing, borderRadius } from '@/lib/style-guide';

const CustomComponent = () => (
  <div
    style={{
      backgroundColor: 'var(--bg-canvas)',
      padding: 'var(--space-4)',
      borderRadius: 'var(--radius-lg)',
      border: '1px solid var(--border-default)',
    }}
  >
    Content
  </div>
);
```

## Styling Guidelines

### 1. CSS Custom Properties First

Use CSS custom properties for all styling:

```css
.my-component {
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-base);
  padding: var(--space-3) var(--space-4);
  transition: all var(--transition-fast);
}

.my-component:hover {
  background-color: var(--color-interactive-secondary);
  border-color: var(--color-interactive-primary);
}
```

### 2. Consistent Class Naming

Follow BEM-inspired naming for custom classes:

```css
/* Component */
.component-name {}

/* Variants */
.component-name--variant {}

/* States */
.component-name.is-active {}
.component-name.is-disabled {}

/* Modifiers */
.component-name.has-icon {}
```

### 3. Responsive Design

Use Bootstrap's responsive utilities and custom media queries:

```tsx
<div className="d-flex flex-column flex-md-row gap-3">
  <div className="hide-mobile">Desktop only content</div>
  <div className="hide-desktop">Mobile only content</div>
</div>
```

### 4. Micro-interactions

Add subtle animations to interactive elements:

```css
.interactive-element {
  transition: all var(--transition-fast);
}

.interactive-element:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}
```

## Accessibility Standards

### 1. Semantic HTML

```tsx
// Good
<main>
  <article>
    <header>
      <h1>Project Title</h1>
    </header>
    <section>
      <h2>Details</h2>
      <p>Content...</p>
    </section>
  </article>
</main>

// Avoid
<div>
  <div>
    <div>Project Title</div>
  </div>
  <div>
    <div>Details</div>
    <div>Content...</div>
  </div>
</div>
```

### 2. ARIA Labels and Roles

```tsx
<button
  aria-label="Close dialog"
  aria-describedby="dialog-description"
  onClick={onClose}
>
  ✕
</button>

<div
  role="status"
  aria-live="polite"
  id="dialog-description"
>
  This will close the dialog
</div>
```

### 3. Focus Management

```tsx
const [isOpen, setIsOpen] = useState(false);
const triggerRef = useRef<HTMLButtonElement>(null);

const handleClose = () => {
  setIsOpen(false);
  // Return focus to trigger
  triggerRef.current?.focus();
};
```

### 4. Color and Contrast

Never rely on color alone to convey information:

```tsx
// Good - uses icon + color + text
<Badge bg="danger" className="d-flex align-items-center gap-1">
  <span role="img" aria-label="Error">❌</span>
  Error
</Badge>

// Avoid - color only
<Badge bg="danger">Error</Badge>
```

## Component Examples

### 1. Status Badge Component

```tsx
interface StatusBadgeProps {
  status: 'new' | 'in_progress' | 'completed' | 'error';
  children: ReactNode;
}

const statusConfig = {
  new: { variant: 'secondary', icon: '🆕', ariaLabel: 'New status' },
  in_progress: { variant: 'warning', icon: '🔄', ariaLabel: 'In progress' },
  completed: { variant: 'success', icon: '✅', ariaLabel: 'Completed' },
  error: { variant: 'danger', icon: '❌', ariaLabel: 'Error status' },
} as const;

export const StatusBadge = ({ status, children }: StatusBadgeProps) => {
  const config = statusConfig[status];
  
  return (
    <Badge 
      bg={config.variant} 
      className="status-badge d-flex align-items-center gap-1"
      aria-label={config.ariaLabel}
    >
      <span role="img" aria-hidden="true">{config.icon}</span>
      {children}
    </Badge>
  );
};
```

### 2. Loading Overlay Component

```tsx
interface LoadingOverlayProps {
  isLoading: boolean;
  children: ReactNode;
  message?: string;
}

export const LoadingOverlay = ({ isLoading, children, message = "Loading..." }: LoadingOverlayProps) => (
  <div className="position-relative">
    {children}
    {isLoading && (
      <div className="loading-overlay">
        <div className="d-flex flex-column align-items-center gap-2">
          <Spinner animation="border" variant="primary" />
          <span className="text-muted">{message}</span>
          <span className="visually-hidden" aria-live="polite">
            {message}
          </span>
        </div>
      </div>
    )}
  </div>
);
```

### 3. Responsive Grid Component

```tsx
interface ResponsiveGridProps {
  children: ReactNode;
  minItemWidth?: number;
  gap?: keyof typeof spacing;
  className?: string;
}

export const ResponsiveGrid = ({ 
  children, 
  minItemWidth = 300, 
  gap = 4, 
  className 
}: ResponsiveGridProps) => {
  const gridStyle = {
    '--min-item-width': `${minItemWidth}px`,
    '--grid-gap': `var(--space-${gap})`,
  } as React.CSSProperties;

  return (
    <div 
      className={cn('responsive-grid', className)}
      style={gridStyle}
    >
      {children}
    </div>
  );
};
```

## Common Patterns

### 1. Form Validation

```tsx
interface FormFieldProps {
  label: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

export const FormField = ({ label, error, required, children }: FormFieldProps) => (
  <Form.Group className="mb-3">
    <Form.Label>
      {label}
      {required && <span className="text-danger ms-1" aria-label="required">*</span>}
    </Form.Label>
    {children}
    {error && (
      <Form.Text className="text-danger" role="alert">
        {error}
      </Form.Text>
    )}
  </Form.Group>
);
```

### 2. Data Loading States

```tsx
interface DataState<T> {
  data?: T;
  loading: boolean;
  error?: string;
}

export const DataRenderer = <T,>({ 
  state, 
  children,
  loadingComponent,
  errorComponent 
}: {
  state: DataState<T>;
  children: (data: T) => ReactNode;
  loadingComponent?: ReactNode;
  errorComponent?: (error: string) => ReactNode;
}) => {
  if (state.loading) {
    return loadingComponent || <LoadingSpinner />;
  }

  if (state.error) {
    return errorComponent?.(state.error) || (
      <Alert variant="danger" role="alert">
        {state.error}
      </Alert>
    );
  }

  if (!state.data) {
    return (
      <div className="text-center p-4 text-muted">
        Ingen data tilgængelig
      </div>
    );
  }

  return <>{children(state.data)}</>;
};
```

### 3. Confirmation Dialogs

```tsx
interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog = ({
  isOpen,
  title,
  message,
  confirmText = 'Bekræft',
  cancelText = 'Annuller',
  variant = 'primary',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) => (
  <Modal show={isOpen} onHide={onCancel} centered>
    <Modal.Header closeButton>
      <Modal.Title>{title}</Modal.Title>
    </Modal.Header>
    <Modal.Body>
      <p>{message}</p>
    </Modal.Body>
    <Modal.Footer>
      <Button variant="outline-secondary" onClick={onCancel}>
        {cancelText}
      </Button>
      <Button variant={variant} onClick={onConfirm}>
        {confirmText}
      </Button>
    </Modal.Footer>
  </Modal>
);
```

## Testing Guidelines

### 1. Accessibility Testing

```tsx
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

test('Button should be accessible', async () => {
  const { container } = render(
    <Button onClick={() => {}}>Save Project</Button>
  );

  // Test accessibility
  const results = await axe(container);
  expect(results).toHaveNoViolations();

  // Test keyboard navigation
  const button = screen.getByRole('button', { name: /save project/i });
  expect(button).toBeInTheDocument();
  expect(button).not.toHaveAttribute('aria-disabled');
});
```

### 2. Visual Regression Testing

```tsx
import { render } from '@testing-library/react';
import { Card } from './Card';

test('Card variants render correctly', () => {
  const { rerender, container } = render(
    <Card variant="default">Default card</Card>
  );
  expect(container.firstChild).toMatchSnapshot('default-card');

  rerender(<Card variant="elevated">Elevated card</Card>);
  expect(container.firstChild).toMatchSnapshot('elevated-card');

  rerender(<Card variant="interactive">Interactive card</Card>);
  expect(container.firstChild).toMatchSnapshot('interactive-card');
});
```

### 3. Interaction Testing

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

test('Button handles interactions correctly', async () => {
  const user = userEvent.setup();
  const mockFn = jest.fn();

  render(<Button onClick={mockFn}>Click me</Button>);

  const button = screen.getByRole('button');

  // Test click
  await user.click(button);
  expect(mockFn).toHaveBeenCalledTimes(1);

  // Test keyboard activation
  button.focus();
  await user.keyboard('{Enter}');
  expect(mockFn).toHaveBeenCalledTimes(2);

  await user.keyboard(' '); // Space key
  expect(mockFn).toHaveBeenCalledTimes(3);
});
```

## Best Practices Summary

### Do's ✅
- Use design tokens from `style-guide.ts`
- Extend Bootstrap components rather than replacing them
- Include proper TypeScript types
- Add comprehensive accessibility attributes
- Test with screen readers
- Support keyboard navigation
- Handle loading and error states
- Use semantic HTML elements
- Include Danish language support
- Write comprehensive tests

### Don'ts ❌
- Don't use inline styles except for dynamic values
- Don't override Bootstrap CSS directly
- Don't ignore accessibility requirements
- Don't use color alone to convey information
- Don't forget focus management
- Don't skip error boundaries
- Don't hardcode spacing or colors
- Don't create components without TypeScript types
- Don't skip responsive design considerations
- Don't forget to test edge cases

### Performance Tips ⚡
- Use `React.memo()` for expensive components
- Implement lazy loading for heavy components
- Use CSS custom properties for dynamic theming
- Minimize bundle size with tree-shaking
- Optimize images and assets
- Use proper loading states
- Implement error boundaries
- Consider virtualization for large lists

This guide ensures all components follow the OL Gulve design system and maintain high quality, accessibility, and performance standards.