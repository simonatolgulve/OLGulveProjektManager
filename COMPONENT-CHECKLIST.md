# Component Development Checklist

Use this checklist when creating or modifying components to ensure consistency with the OL Gulve design system and maintain high quality standards.

## Pre-Development

### 📋 Planning & Design
- [ ] **Design Review**: Component design follows Stripe-inspired aesthetics
- [ ] **Design System Alignment**: Uses established color palette, spacing, and typography
- [ ] **Responsive Considerations**: Works across all breakpoints (xs to xxl)
- [ ] **Danish Localization**: Supports Danish language content and formatting
- [ ] **Performance Impact**: Component won't negatively impact load times
- [ ] **Reusability**: Component is generic enough for multiple use cases

### 🎯 Requirements Analysis
- [ ] **Functional Requirements**: Clear understanding of component behavior
- [ ] **Accessibility Requirements**: WCAG 2.1 AA compliance needed
- [ ] **Browser Support**: Works in all target browsers
- [ ] **Device Support**: Functions on mobile, tablet, and desktop
- [ ] **Integration Points**: Understands how component fits into existing system

## Development Phase

### 🏗️ Component Structure
- [ ] **File Organization**: Follows established folder structure
- [ ] **TypeScript Types**: Comprehensive interface definitions
- [ ] **Props API**: Clean, intuitive, and well-documented props
- [ ] **Default Values**: Sensible defaults for optional props
- [ ] **Forward Refs**: Implements `forwardRef` when needed
- [ ] **Display Name**: Sets `displayName` for debugging

### 🎨 Styling Implementation
- [ ] **CSS Custom Properties**: Uses design tokens from `style-guide.ts`
- [ ] **Bootstrap Integration**: Properly extends Bootstrap components
- [ ] **No Inline Styles**: Uses CSS classes except for dynamic values
- [ ] **Responsive Design**: Implements mobile-first responsive patterns
- [ ] **Consistent Spacing**: Uses spacing scale (`--space-*`)
- [ ] **Color Usage**: Uses semantic color variables
- [ ] **Typography**: Follows established type scale
- [ ] **Border Radius**: Uses consistent radius scale
- [ ] **Shadows**: Uses design system shadow scale
- [ ] **Transitions**: Implements smooth micro-interactions

### ♿ Accessibility Implementation
- [ ] **Semantic HTML**: Uses appropriate HTML elements
- [ ] **ARIA Labels**: Provides necessary `aria-label` attributes
- [ ] **ARIA Roles**: Uses correct `role` attributes when needed
- [ ] **ARIA States**: Manages `aria-expanded`, `aria-selected`, etc.
- [ ] **Focus Management**: Proper focus states and keyboard navigation
- [ ] **Screen Reader Support**: Provides `visually-hidden` text when needed
- [ ] **Color Contrast**: Meets WCAG AA contrast requirements (4.5:1)
- [ ] **Text Alternatives**: Images have appropriate alt text
- [ ] **Error Announcements**: Validation errors use `role="alert"`
- [ ] **Loading States**: Announces loading to screen readers

### 🧪 Interactive Behavior
- [ ] **Event Handlers**: Proper event handling implementation
- [ ] **Keyboard Support**: Enter, Space, Escape, Arrow keys work correctly
- [ ] **Mouse Interactions**: Click, hover, focus states implemented
- [ ] **Touch Support**: Works correctly on touch devices
- [ ] **Loading States**: Handles async operations gracefully
- [ ] **Error States**: Graceful error handling and display
- [ ] **Disabled States**: Properly handles disabled interactions

### 🇩🇰 Localization Support
- [ ] **Danish Characters**: Supports æ, ø, å characters
- [ ] **Date Formatting**: Uses Danish locale (`da-DK`)
- [ ] **Number Formatting**: Uses Danish formatting for currency/numbers
- [ ] **Text Length**: Handles longer Danish text gracefully
- [ ] **Cultural Context**: Considers Danish cultural norms
- [ ] **RTL Considerations**: Works with future RTL support if needed

## Quality Assurance

### 🧪 Testing Requirements
- [ ] **Unit Tests**: Component logic is thoroughly tested
- [ ] **Accessibility Tests**: Uses `jest-axe` for automated a11y testing
- [ ] **Visual Tests**: Snapshot tests for visual regression
- [ ] **Interaction Tests**: User interactions are tested
- [ ] **Error Scenarios**: Edge cases and error states tested
- [ ] **Performance Tests**: No performance regressions
- [ ] **Mobile Tests**: Tested on actual mobile devices

### 📱 Device & Browser Testing
- [ ] **Chrome**: Latest version tested
- [ ] **Firefox**: Latest version tested
- [ ] **Safari**: Latest version tested (if applicable)
- [ ] **Edge**: Latest version tested
- [ ] **Mobile Safari**: iPhone testing
- [ ] **Mobile Chrome**: Android testing
- [ ] **Tablet**: iPad and Android tablet testing

### 🎯 Accessibility Testing
- [ ] **Axe DevTools**: No accessibility violations
- [ ] **Screen Reader**: Tested with NVDA/JAWS/VoiceOver
- [ ] **Keyboard Only**: Full functionality without mouse
- [ ] **High Contrast**: Works with high contrast mode
- [ ] **Reduced Motion**: Respects `prefers-reduced-motion`
- [ ] **Color Blindness**: Works for color-blind users
- [ ] **Zoom Testing**: Works at 200% zoom level

### ⚡ Performance Validation
- [ ] **Bundle Size**: Minimal impact on bundle size
- [ ] **Render Performance**: No unnecessary re-renders
- [ ] **Memory Usage**: No memory leaks
- [ ] **Large Lists**: Efficient with large datasets (if applicable)
- [ ] **Image Optimization**: Images are optimized
- [ ] **Lazy Loading**: Implements lazy loading where appropriate

## Documentation & Communication

### 📝 Documentation
- [ ] **JSDoc Comments**: Comprehensive component documentation
- [ ] **Usage Examples**: Multiple realistic usage examples
- [ ] **Props Documentation**: All props clearly documented
- [ ] **Storybook Stories**: Interactive documentation (if using Storybook)
- [ ] **README Updates**: Updates component README if needed
- [ ] **Design System Docs**: Updates design system documentation

### 🎨 Visual Documentation
- [ ] **Component Variants**: All variants documented
- [ ] **State Examples**: All states shown (default, hover, active, disabled)
- [ ] **Responsive Examples**: Shows behavior across breakpoints
- [ ] **Accessibility Examples**: Shows accessible usage patterns
- [ ] **Error Examples**: Shows error states and handling

### 🔄 Integration
- [ ] **Import/Export**: Proper module exports
- [ ] **Type Exports**: TypeScript types exported
- [ ] **Index Files**: Added to appropriate index files
- [ ] **Global Styles**: Updates to globals.css if needed
- [ ] **Style Guide**: Updates to style-guide.ts if needed

## Pre-Deployment

### 🔍 Code Review Checklist
- [ ] **Code Quality**: Clean, readable, maintainable code
- [ ] **Performance**: No performance anti-patterns
- [ ] **Security**: No security vulnerabilities
- [ ] **Accessibility**: Full accessibility compliance
- [ ] **Best Practices**: Follows React and TypeScript best practices
- [ ] **Consistency**: Matches existing codebase patterns

### 🚀 Pre-Deployment Validation
- [ ] **Build Success**: Component builds without errors
- [ ] **Type Checking**: TypeScript compilation succeeds
- [ ] **Linting**: Passes all linting rules
- [ ] **Tests Pass**: All tests pass
- [ ] **Bundle Analysis**: Bundle size impact is acceptable
- [ ] **Performance**: No performance regressions in development

### 📋 Final Checks
- [ ] **Browser Compatibility**: Works in all target browsers
- [ ] **Mobile Compatibility**: Works on mobile devices
- [ ] **Accessibility Compliance**: Meets WCAG 2.1 AA standards
- [ ] **Design System Compliance**: Follows all design system rules
- [ ] **Documentation Complete**: All documentation is updated
- [ ] **Examples Working**: All usage examples work correctly

## Post-Deployment

### 📊 Monitoring
- [ ] **Error Monitoring**: No new errors in production
- [ ] **Performance Monitoring**: No performance degradation
- [ ] **Usage Analytics**: Component is being used as expected
- [ ] **User Feedback**: No negative user feedback

### 🔄 Iteration
- [ ] **Feedback Collection**: Gather feedback from team and users
- [ ] **Performance Analysis**: Monitor real-world performance
- [ ] **Accessibility Validation**: Ongoing accessibility monitoring
- [ ] **Usage Patterns**: Analyze how component is being used

## Quick Reference Commands

### Testing Commands
```bash
# Run component tests
npm test ComponentName

# Run accessibility tests
npm run test:a11y

# Run visual regression tests
npm run test:visual

# Run performance tests
npm run test:performance
```

### Development Commands
```bash
# Start development server
npm run dev

# Build for production
npm run build

# Type checking
npm run type-check

# Linting
npm run lint

# Storybook (if available)
npm run storybook
```

### Accessibility Tools
- **axe DevTools**: Browser extension for accessibility testing
- **WAVE**: Web accessibility evaluation tool
- **Color Contrast Analyzer**: Check color contrast ratios
- **Screen Reader**: Test with actual screen reader software

## Common Pitfalls to Avoid

### ❌ Don't Do
- Use inline styles (except for dynamic values)
- Override Bootstrap CSS directly
- Ignore keyboard navigation
- Use color alone to convey information
- Skip accessibility testing
- Hardcode spacing or colors
- Create components without TypeScript types
- Forget to test edge cases
- Skip mobile testing
- Ignore performance implications

### ✅ Do
- Use CSS custom properties from design system
- Extend Bootstrap components properly
- Include comprehensive accessibility attributes
- Test with screen readers
- Support keyboard navigation
- Handle loading and error states
- Write comprehensive tests
- Document usage examples
- Consider performance impact
- Follow established patterns

## Resources

### Design System Files
- [`DESIGN-SYSTEM.md`](./DESIGN-SYSTEM.md) - Complete design system documentation
- [`apps/web/lib/style-guide.ts`](./apps/web/lib/style-guide.ts) - TypeScript design tokens
- [`apps/web/app/globals.css`](./apps/web/app/globals.css) - CSS custom properties
- [`apps/web/components/ui/README.md`](./apps/web/components/ui/README.md) - Component guidelines

### Templates
- [`Button.template.tsx`](./apps/web/components/ui/templates/Button.template.tsx) - Button component template
- [`Card.template.tsx`](./apps/web/components/ui/templates/Card.template.tsx) - Card component template
- [`FormField.template.tsx`](./apps/web/components/ui/templates/FormField.template.tsx) - Form field template

### External Resources
- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [Bootstrap 5 Documentation](https://getbootstrap.com/docs/5.3/)
- [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/)
- [Jest Axe](https://github.com/nickcolley/jest-axe)

---

**Remember**: Quality components take time. Don't rush through this checklist. Each item exists to ensure we maintain the high standards expected in the OL Gulve project.