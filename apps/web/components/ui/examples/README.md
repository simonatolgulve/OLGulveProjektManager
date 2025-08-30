# Component Implementation Examples

This directory contains practical examples of how to implement components following the OL Gulve design system. These examples demonstrate best practices, common patterns, and proper integration with our Stripe-inspired design language.

## Example Components

### 1. Enhanced Button Implementation

```tsx
// components/ui/Button/Button.tsx
'use client';

import { forwardRef, ReactNode } from 'react';
import { Button as BootstrapButton, ButtonProps as BootstrapButtonProps, Spinner } from 'react-bootstrap';
import { brandColors, transitions, shadows } from '@/lib/style-guide';

interface ButtonProps extends Omit<BootstrapButtonProps, 'variant'> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, variant = 'primary', loading, icon, fullWidth, className, ...props }, ref) => {
    const buttonClass = [
      variant === 'ghost' && 'btn-ghost',
      fullWidth && 'w-100',
      className
    ].filter(Boolean).join(' ');

    return (
      <BootstrapButton
        ref={ref}
        variant={variant === 'ghost' ? undefined : variant}
        className={buttonClass}
        disabled={loading || props.disabled}
        {...props}
      >
        {loading && (
          <Spinner size="sm" className="me-2" animation="border" />
        )}
        {!loading && icon && <span className="me-2">{icon}</span>}
        {children}
      </BootstrapButton>
    );
  }
);

Button.displayName = 'Button';
```

### 2. Status Badge Implementation

```tsx
// components/ui/StatusBadge/StatusBadge.tsx
'use client';

import { Badge, BadgeProps } from 'react-bootstrap';
import { semanticColors } from '@/lib/style-guide';

type Status = 'new' | 'in_progress' | 'completed' | 'on_hold' | 'cancelled';

interface StatusBadgeProps extends Omit<BadgeProps, 'bg'> {
  status: Status;
  showIcon?: boolean;
}

const statusConfig: Record<Status, { 
  variant: string; 
  icon: string; 
  label: string; 
  ariaLabel: string;
}> = {
  new: { 
    variant: 'secondary', 
    icon: '🆕', 
    label: 'Ny', 
    ariaLabel: 'Ny status' 
  },
  in_progress: { 
    variant: 'warning', 
    icon: '🔄', 
    label: 'I gang', 
    ariaLabel: 'I gang status' 
  },
  completed: { 
    variant: 'success', 
    icon: '✅', 
    label: 'Afsluttet', 
    ariaLabel: 'Afsluttet status' 
  },
  on_hold: { 
    variant: 'info', 
    icon: '⏸️', 
    label: 'På hold', 
    ariaLabel: 'På hold status' 
  },
  cancelled: { 
    variant: 'danger', 
    icon: '❌', 
    label: 'Annulleret', 
    ariaLabel: 'Annulleret status' 
  },
};

export const StatusBadge = ({ status, showIcon = true, children, ...props }: StatusBadgeProps) => {
  const config = statusConfig[status];
  
  return (
    <Badge 
      bg={config.variant} 
      className="status-badge d-flex align-items-center gap-1"
      aria-label={config.ariaLabel}
      {...props}
    >
      {showIcon && (
        <span role="img" aria-hidden="true">
          {config.icon}
        </span>
      )}
      {children || config.label}
    </Badge>
  );
};
```

### 3. Project Card Implementation

```tsx
// components/dashboard/ProjectCard/ProjectCard.tsx
'use client';

import { Card, CardBody, Badge } from 'react-bootstrap';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatCurrency, formatDate } from '@/lib/utils';

interface Project {
  id: string;
  title: string;
  customer: string;
  status: 'new' | 'in_progress' | 'completed' | 'on_hold';
  value?: number;
  area?: number;
  lastUpdated: string;
  priority: 'low' | 'medium' | 'high';
}

interface ProjectCardProps {
  project: Project;
  onClick?: (project: Project) => void;
  className?: string;
}

export const ProjectCard = ({ project, onClick, className }: ProjectCardProps) => {
  const handleClick = () => {
    onClick?.(project);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if ((event.key === 'Enter' || event.key === ' ') && onClick) {
      event.preventDefault();
      onClick(project);
    }
  };

  const priorityColor = {
    low: 'var(--bs-success)',
    medium: 'var(--bs-warning)',
    high: 'var(--bs-danger)',
  }[project.priority];

  return (
    <Card 
      className={`case-card h-100 ${className || ''}`}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? 'button' : undefined}
      aria-label={onClick ? `Åbn projekt ${project.title}` : undefined}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      <CardBody className="p-4">
        {/* Header */}
        <div className="d-flex justify-content-between align-items-start mb-3">
          <div className="flex-grow-1">
            <h5 className="card-title mb-1 text-truncate">
              {project.title}
            </h5>
            <p className="text-muted mb-0" style={{ fontSize: '0.875rem' }}>
              {project.customer}
            </p>
          </div>
          <div 
            className="flex-shrink-0 ms-2"
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: priorityColor,
            }}
            title={`${project.priority} prioritet`}
            aria-label={`${project.priority} prioritet`}
          />
        </div>

        {/* Project Details */}
        <div className="row g-2 mb-3">
          {project.area && (
            <div className="col-6">
              <div 
                className="p-2 text-center rounded"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="fw-semibold">{project.area}m²</div>
                <div 
                  className="text-muted"
                  style={{ fontSize: '0.75rem' }}
                >
                  Areal
                </div>
              </div>
            </div>
          )}
          {project.value && (
            <div className="col-6">
              <div 
                className="p-2 text-center rounded"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="fw-semibold">
                  {formatCurrency(project.value)}
                </div>
                <div 
                  className="text-muted"
                  style={{ fontSize: '0.75rem' }}
                >
                  Værdi
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="d-flex justify-content-between align-items-center">
          <StatusBadge status={project.status} />
          <span 
            className="text-muted"
            style={{ fontSize: '0.75rem' }}
          >
            {formatDate(project.lastUpdated)}
          </span>
        </div>
      </CardBody>
    </Card>
  );
};
```

### 4. Loading State Implementation

```tsx
// components/ui/LoadingState/LoadingState.tsx
'use client';

import { ReactNode } from 'react';
import { Spinner, Alert } from 'react-bootstrap';

interface LoadingStateProps {
  loading: boolean;
  error?: string;
  children: ReactNode;
  loadingMessage?: string;
  emptyMessage?: string;
  onRetry?: () => void;
}

export const LoadingState = ({
  loading,
  error,
  children,
  loadingMessage = 'Indlæser...',
  emptyMessage = 'Ingen data tilgængelig',
  onRetry,
}: LoadingStateProps) => {
  if (loading) {
    return (
      <div className="d-flex flex-column align-items-center justify-content-center p-5">
        <Spinner animation="border" variant="primary" className="mb-3" />
        <p className="text-muted mb-0">{loadingMessage}</p>
        <span className="visually-hidden" aria-live="polite">
          {loadingMessage}
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="danger" className="d-flex align-items-center justify-content-between">
        <div>
          <strong>Der opstod en fejl</strong>
          <div>{error}</div>
        </div>
        {onRetry && (
          <button 
            className="btn btn-outline-danger btn-sm"
            onClick={onRetry}
          >
            Prøv igen
          </button>
        )}
      </Alert>
    );
  }

  // Check if children is empty/null
  if (!children || (Array.isArray(children) && children.length === 0)) {
    return (
      <div className="text-center p-5 text-muted">
        <div style={{ fontSize: '3rem', marginBottom: 'var(--space-4)' }}>
          📭
        </div>
        <h4>Ingen data</h4>
        <p>{emptyMessage}</p>
      </div>
    );
  }

  return <>{children}</>;
};
```

### 5. Form Validation Hook

```tsx
// hooks/useFormValidation.ts
import { useState, useCallback } from 'react';

interface ValidationRule<T> {
  test: (value: T) => boolean;
  message: string;
}

interface FormField<T> {
  value: T;
  error?: string;
  touched: boolean;
  rules: ValidationRule<T>[];
}

type FormState<T> = {
  [K in keyof T]: FormField<T[K]>;
};

export function useFormValidation<T extends Record<string, any>>(
  initialValues: T,
  validationRules: { [K in keyof T]?: ValidationRule<T[K]>[] }
) {
  const createInitialState = (): FormState<T> => {
    const state = {} as FormState<T>;
    
    for (const key in initialValues) {
      state[key] = {
        value: initialValues[key],
        error: undefined,
        touched: false,
        rules: validationRules[key] || [],
      };
    }
    
    return state;
  };

  const [formState, setFormState] = useState<FormState<T>>(createInitialState);

  const validateField = useCallback((name: keyof T, value: T[keyof T]) => {
    const field = formState[name];
    const rules = field.rules;

    for (const rule of rules) {
      if (!rule.test(value)) {
        return rule.message;
      }
    }

    return undefined;
  }, [formState]);

  const setFieldValue = useCallback((name: keyof T, value: T[keyof T]) => {
    setFormState(prev => ({
      ...prev,
      [name]: {
        ...prev[name],
        value,
        error: validateField(name, value),
        touched: true,
      },
    }));
  }, [validateField]);

  const setFieldTouched = useCallback((name: keyof T) => {
    setFormState(prev => ({
      ...prev,
      [name]: {
        ...prev[name],
        touched: true,
        error: validateField(name, prev[name].value),
      },
    }));
  }, [validateField]);

  const validateForm = useCallback(() => {
    let isValid = true;
    const newState = { ...formState };

    for (const key in formState) {
      const field = formState[key];
      const error = validateField(key, field.value);
      
      newState[key] = {
        ...field,
        error,
        touched: true,
      };

      if (error) {
        isValid = false;
      }
    }

    setFormState(newState);
    return isValid;
  }, [formState, validateField]);

  const getFieldProps = useCallback((name: keyof T) => {
    const field = formState[name];
    
    return {
      value: field.value,
      error: field.touched ? field.error : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setFieldValue(name, e.target.value as T[keyof T]);
      },
      onBlur: () => setFieldTouched(name),
    };
  }, [formState, setFieldValue, setFieldTouched]);

  const reset = useCallback(() => {
    setFormState(createInitialState());
  }, []);

  const isValid = Object.values(formState).every(field => !field.error);
  const hasErrors = Object.values(formState).some(field => field.error);

  return {
    formState,
    setFieldValue,
    setFieldTouched,
    validateForm,
    getFieldProps,
    reset,
    isValid,
    hasErrors,
  };
}

// Usage example
export const ProjectForm = () => {
  const { getFieldProps, validateForm, isValid } = useFormValidation(
    {
      name: '',
      email: '',
      area: 0,
    },
    {
      name: [
        { test: (value) => value.length > 0, message: 'Navn er påkrævet' },
        { test: (value) => value.length >= 2, message: 'Navn skal være mindst 2 tegn' },
      ],
      email: [
        { test: (value) => value.length > 0, message: 'E-mail er påkrævet' },
        { test: (value) => /\S+@\S+\.\S+/.test(value), message: 'Ugyldig e-mail format' },
      ],
      area: [
        { test: (value) => value > 0, message: 'Areal skal være større end 0' },
      ],
    }
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      // Submit form
      console.log('Form is valid!');
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <FormField
        id="name"
        label="Projektnavn"
        {...getFieldProps('name')}
        required
      />
      
      <FormField
        id="email"
        type="email"
        label="E-mail"
        {...getFieldProps('email')}
        required
      />
      
      <FormField
        id="area"
        type="number"
        label="Areal (m²)"
        {...getFieldProps('area')}
        required
      />
      
      <Button type="submit" disabled={!isValid}>
        Gem projekt
      </Button>
    </form>
  );
};
```

### 6. Data Fetching Pattern

```tsx
// hooks/useApiData.ts
import { useState, useEffect, useCallback } from 'react';

interface ApiState<T> {
  data?: T;
  loading: boolean;
  error?: string;
}

export function useApiData<T>(
  fetchFn: () => Promise<T>,
  dependencies: any[] = []
) {
  const [state, setState] = useState<ApiState<T>>({
    loading: true,
    error: undefined,
    data: undefined,
  });

  const fetchData = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: undefined }));
    
    try {
      const data = await fetchFn();
      setState({ data, loading: false, error: undefined });
    } catch (error) {
      setState({ 
        data: undefined, 
        loading: false, 
        error: error instanceof Error ? error.message : 'Der opstod en fejl' 
      });
    }
  }, dependencies);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refetch = useCallback(() => {
    fetchData();
  }, [fetchData]);

  return {
    ...state,
    refetch,
  };
}

// Usage example
export const ProjectList = () => {
  const { data: projects, loading, error, refetch } = useApiData(
    () => fetch('/api/projects').then(res => res.json())
  );

  return (
    <LoadingState 
      loading={loading} 
      error={error} 
      onRetry={refetch}
    >
      <div className="responsive-grid">
        {projects?.map(project => (
          <ProjectCard 
            key={project.id} 
            project={project}
            onClick={(project) => router.push(`/projects/${project.id}`)}
          />
        ))}
      </div>
    </LoadingState>
  );
};
```

### 7. Responsive Layout Hook

```tsx
// hooks/useResponsive.ts
import { useState, useEffect } from 'react';
import { breakpoints } from '@/lib/style-guide';

export function useResponsive() {
  const [windowSize, setWindowSize] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  });

  useEffect(() => {
    const handleResize = () => {
      setWindowSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowSize.width < parseInt(breakpoints.md);
  const isTablet = windowSize.width >= parseInt(breakpoints.md) && windowSize.width < parseInt(breakpoints.lg);
  const isDesktop = windowSize.width >= parseInt(breakpoints.lg);

  return {
    windowSize,
    isMobile,
    isTablet,
    isDesktop,
    breakpoint: isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop',
  };
}

// Usage example
export const ResponsiveComponent = () => {
  const { isMobile, isDesktop } = useResponsive();

  return (
    <div className={`workspace ${isMobile ? 'flex-column' : ''}`}>
      {isDesktop && <ToolsPanel />}
      <MainContent />
      {isDesktop && <DetailsPanel />}
    </div>
  );
};
```

## Best Practices Demonstrated

### 1. Accessibility
- Proper ARIA labels and roles
- Keyboard navigation support
- Screen reader announcements
- Focus management

### 2. Performance
- Memoized callbacks with `useCallback`
- Efficient state updates
- Lazy loading patterns
- Bundle size optimization

### 3. User Experience
- Loading states
- Error handling
- Responsive design
- Smooth animations

### 4. Code Quality
- TypeScript everywhere
- Comprehensive prop interfaces
- Error boundaries
- Consistent patterns

### 5. Design System Integration
- Using design tokens
- Consistent spacing and colors
- Bootstrap integration
- Danish localization

These examples provide a solid foundation for building components that are accessible, performant, and consistent with the OL Gulve design system.