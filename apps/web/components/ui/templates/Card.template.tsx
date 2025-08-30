/**
 * Card Component Template
 * 
 * Copy this template to create new card variants that follow the OL Gulve design system.
 * Includes interactive cards, elevated cards, and loading states.
 */

'use client';

import { forwardRef, ReactNode, MouseEvent } from 'react';
import { Card as BootstrapCard, CardProps as BootstrapCardProps, Spinner } from 'react-bootstrap';

// Utility function for className merging
const cn = (...classes: (string | undefined | boolean)[]) => 
  classes.filter(Boolean).join(' ');

// Define card variants
interface CustomCardProps extends Omit<BootstrapCardProps, 'onClick'> {
  /** Card content */
  children: ReactNode;
  /** Visual variant following design system */
  variant?: 'default' | 'elevated' | 'interactive' | 'stat';
  /** Loading state */
  loading?: boolean;
  /** Click handler for interactive cards */
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  /** Hover effect intensity */
  hoverEffect?: 'none' | 'subtle' | 'lift' | 'shadow';
  /** Custom CSS classes */
  className?: string;
  /** Accessible label for interactive cards */
  ariaLabel?: string;
}

/**
 * Card component following OL Gulve design system
 * 
 * Features:
 * - Multiple visual variants
 * - Interactive states with hover effects
 * - Loading states with overlays
 * - Accessibility support for clickable cards
 * - Consistent with Stripe-inspired design
 * 
 * @example
 * ```tsx
 * // Default card
 * <Card>
 *   <Card.Body>
 *     <h5>Project Title</h5>
 *     <p>Project description...</p>
 *   </Card.Body>
 * </Card>
 * 
 * // Interactive card (clickable)
 * <Card variant="interactive" onClick={() => navigate('/project/123')}>
 *   <Card.Body>
 *     <h5>Clickable Project</h5>
 *   </Card.Body>
 * </Card>
 * 
 * // Elevated card with loading
 * <Card variant="elevated" loading>
 *   <Card.Body>
 *     Content being loaded...
 *   </Card.Body>
 * </Card>
 * 
 * // Stat card for dashboard
 * <Card variant="stat">
 *   <Card.Body>
 *     <div className="d-flex justify-content-between">
 *       <div>
 *         <div className="text-muted">Total Projects</div>
 *         <h3>47</h3>
 *       </div>
 *       <div>📊</div>
 *     </div>
 *   </Card.Body>
 * </Card>
 * ```
 */
export const Card = forwardRef<HTMLDivElement, CustomCardProps>(
  (
    {
      children,
      variant = 'default',
      loading = false,
      onClick,
      hoverEffect = 'subtle',
      className,
      ariaLabel,
      ...props
    },
    ref
  ) => {
    // Determine if card is interactive
    const isInteractive = Boolean(onClick);
    const isClickable = isInteractive && !loading;

    // Map variants to CSS classes
    const variantClass = {
      default: '',
      elevated: 'card-elevated',
      interactive: 'case-card', // Uses case-card class from globals.css
      stat: 'stat-card',
    }[variant];

    // Map hover effects to classes
    const hoverClass = hoverEffect !== 'none' ? `hover-${hoverEffect}` : '';

    // Combine classes
    const cardClassName = cn(
      variantClass,
      hoverClass,
      isClickable && 'cursor-pointer',
      loading && 'position-relative',
      className
    );

    // Handle click events
    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
      if (isClickable && onClick) {
        onClick(event);
      }
    };

    // Handle keyboard events for accessibility
    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onClick?.(event as any);
      }
    };

    return (
      <BootstrapCard
        ref={ref}
        className={cardClassName}
        onClick={handleClick}
        onKeyDown={isClickable ? handleKeyDown : undefined}
        tabIndex={isClickable ? 0 : undefined}
        role={isClickable ? 'button' : undefined}
        aria-label={isClickable ? ariaLabel : undefined}
        {...props}
      >
        {children}
        
        {/* Loading overlay */}
        {loading && (
          <div className="loading-overlay">
            <div className="d-flex flex-column align-items-center gap-2">
              <Spinner animation="border" variant="primary" />
              <span className="text-muted" style={{ fontSize: '0.875rem' }}>
                Indlæser...
              </span>
              <span className="visually-hidden" aria-live="polite">
                Indhold indlæses
              </span>
            </div>
          </div>
        )}
      </BootstrapCard>
    );
  }
);

Card.displayName = 'Card';

// Re-export Bootstrap Card sub-components for convenience
export const CardBody = BootstrapCard.Body;
export const CardHeader = BootstrapCard.Header;
export const CardFooter = BootstrapCard.Footer;
export const CardTitle = BootstrapCard.Title;
export const CardSubtitle = BootstrapCard.Subtitle;
export const CardText = BootstrapCard.Text;
export const CardImg = BootstrapCard.Img;
export const CardImgOverlay = BootstrapCard.ImgOverlay;

// Export types
export type { CustomCardProps as CardProps };

/**
 * Usage Examples:
 * 
 * 1. Project Card (Interactive)
 * <Card 
 *   variant="interactive" 
 *   onClick={() => router.push('/project/123')}
 *   ariaLabel="View project details"
 * >
 *   <CardBody>
 *     <CardTitle>Office Renovation</CardTitle>
 *     <CardText>København • 150 m²</CardText>
 *     <div className="d-flex justify-content-between align-items-center">
 *       <Badge bg="warning">In Progress</Badge>
 *       <span className="text-muted">2 days ago</span>
 *     </div>
 *   </CardBody>
 * </Card>
 * 
 * 2. Statistics Card
 * <Card variant="stat" hoverEffect="lift">
 *   <CardBody className="p-4">
 *     <div className="d-flex justify-content-between align-items-start">
 *       <div>
 *         <div className="text-muted mb-1" style={{ fontSize: '0.875rem' }}>
 *           Aktive projekter
 *         </div>
 *         <h3 className="mb-0">23</h3>
 *         <div className="text-success" style={{ fontSize: '0.75rem' }}>
 *           📈 +12% vs. sidste måned
 *         </div>
 *       </div>
 *       <div style={{ fontSize: '2rem' }}>🏗️</div>
 *     </div>
 *   </CardBody>
 * </Card>
 * 
 * 3. Form Card
 * <Card variant="default">
 *   <CardHeader>
 *     <CardTitle>Opret ny sag</CardTitle>
 *   </CardHeader>
 *   <CardBody>
 *     <Form>
 *       {/* Form fields */}
 *     </Form>
 *   </CardBody>
 *   <CardFooter className="d-flex justify-content-end gap-2">
 *     <Button variant="outline-secondary">Annuller</Button>
 *     <Button variant="primary">Gem</Button>
 *   </CardFooter>
 * </Card>
 * 
 * 4. Loading Card
 * <Card loading>
 *   <CardBody>
 *     <div style={{ height: '200px' }}>
 *       Content that will be shown when loading completes
 *     </div>
 *   </CardBody>
 * </Card>
 * 
 * 5. Elevated Card (for important content)
 * <Card variant="elevated">
 *   <CardBody>
 *     <div className="d-flex align-items-center gap-3">
 *       <div style={{ fontSize: '2rem' }}>🚨</div>
 *       <div>
 *         <CardTitle className="mb-1">Vigtig meddelelse</CardTitle>
 *         <CardText>
 *           Der er opdateringer til dit projekt, der kræver din opmærksomhed.
 *         </CardText>
 *       </div>
 *     </div>
 *   </CardBody>
 * </Card>
 */

/**
 * Styling Notes:
 * 
 * The component relies on CSS classes defined in globals.css:
 * 
 * .card {
 *   border: 1px solid var(--border-default);
 *   border-radius: var(--radius-lg);
 *   box-shadow: var(--shadow-sm);
 *   background-color: var(--bg-canvas);
 * }
 * 
 * .card:hover {
 *   box-shadow: var(--shadow-base);
 *   transition: box-shadow var(--transition-base);
 * }
 * 
 * .card-elevated {
 *   box-shadow: var(--shadow-md);
 * }
 * 
 * .case-card:hover {
 *   transform: translateY(-2px);
 *   box-shadow: var(--shadow-lg);
 * }
 * 
 * .stat-card:hover {
 *   transform: translateY(-1px);
 *   box-shadow: var(--shadow-md);
 * }
 */

/**
 * Accessibility Notes:
 * 
 * - Interactive cards have proper ARIA roles and labels
 * - Keyboard navigation is supported with Enter and Space keys
 * - Loading states announce changes to screen readers
 * - Focus styles are automatically applied via CSS
 * - All hover effects respect prefers-reduced-motion
 */