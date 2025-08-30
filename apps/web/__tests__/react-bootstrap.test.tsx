describe('React Bootstrap Integration', () => {
  it('should have react-bootstrap module available', () => {
    expect(() => require('react-bootstrap')).not.toThrow();
  });

  it('should export common components from react-bootstrap', () => {
    const reactBootstrap = require('react-bootstrap');
    
    expect(reactBootstrap.Button).toBeDefined();
    expect(reactBootstrap.Container).toBeDefined();
    expect(reactBootstrap.Row).toBeDefined();
    expect(reactBootstrap.Col).toBeDefined();
    expect(reactBootstrap.Card).toBeDefined();
    expect(reactBootstrap.Modal).toBeDefined();
  });

  it('should have component constructors that are functions or objects', () => {
    const { Button, Container, Row, Col } = require('react-bootstrap');
    
    expect(['function', 'object']).toContain(typeof Button);
    expect(['function', 'object']).toContain(typeof Container);
    expect(['function', 'object']).toContain(typeof Row);
    expect(['function', 'object']).toContain(typeof Col);
  });
});