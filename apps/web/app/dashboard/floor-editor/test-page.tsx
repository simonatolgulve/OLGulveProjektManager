'use client';

import React from 'react';

const TestPage: React.FC = () => {
  return (
    <div style={{ padding: '20px' }}>
      <h1>Floor Editor Test Page</h1>
      <p>This is a simple test page to verify the route works.</p>
      <div style={{ border: '1px solid #ccc', padding: '20px', margin: '20px 0' }}>
        <h2>Component Test Area</h2>
        <p>If you can see this, the route is working correctly.</p>
      </div>
    </div>
  );
};

export default TestPage;