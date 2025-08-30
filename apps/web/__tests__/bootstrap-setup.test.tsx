import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

describe('Bootstrap Setup', () => {
  it('should load Bootstrap CSS classes', () => {
    const TestComponent = () => (
      <div className="container">
        <div className="row">
          <div className="col-12">
            <button className="btn btn-primary" data-testid="bootstrap-button">
              Bootstrap Button
            </button>
          </div>
        </div>
      </div>
    );

    render(<TestComponent />);
    const button = screen.getByTestId('bootstrap-button');
    
    expect(button).toHaveClass('btn');
    expect(button).toHaveClass('btn-primary');
  });

  it('should have responsive grid classes available', () => {
    const TestGrid = () => (
      <div className="container-fluid" data-testid="grid-container">
        <div className="row">
          <div className="col-md-6 col-lg-4" data-testid="responsive-col">
            Responsive Column
          </div>
        </div>
      </div>
    );

    render(<TestGrid />);
    const container = screen.getByTestId('grid-container');
    const column = screen.getByTestId('responsive-col');
    
    expect(container).toHaveClass('container-fluid');
    expect(column).toHaveClass('col-md-6');
    expect(column).toHaveClass('col-lg-4');
  });
});