import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

// Smoke test for the component-test tooling: React renders in jsdom, Testing Library finds elements by
// role and label, user-event clicks and types, and the DOM is cleaned up between tests.

function Counter() {
  const [n, setN] = useState(0);
  const [name, setName] = useState('');
  return (
    <div>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" onClick={() => setN(n + 1)}>
        Add one
      </button>
      <p role="status">
        {name || 'nobody'} has {n}
      </p>
    </div>
  );
}

describe('component test tooling', () => {
  it('renders, finds by role and label, and handles clicks and typing', async () => {
    const user = userEvent.setup();
    render(<Counter />);
    expect(screen.getByRole('status').textContent).toBe('nobody has 0');
    await user.type(screen.getByLabelText('Name'), 'Chanda');
    await user.click(screen.getByRole('button', { name: 'Add one' }));
    await user.click(screen.getByRole('button', { name: 'Add one' }));
    expect(screen.getByRole('status').textContent).toBe('Chanda has 2');
  });

  it('cleans up between tests: nothing from the previous test is left in the page', () => {
    expect(document.body.textContent).toBe('');
    render(<p>one</p>);
    expect(screen.getAllByText('one')).toHaveLength(1);
  });

  it('runs in a browser-like environment', () => {
    expect(typeof window).toBe('object');
    expect(typeof document.createElement).toBe('function');
  });
});
