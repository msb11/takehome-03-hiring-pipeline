import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import Timeline from './Timeline.jsx';

const SAMPLE_EVENTS = [
  {
    id: 'ev-1',
    type: 'CREATED',
    createdAt: '2026-12-01T09:00:00.000Z',
    actor: { id: 'u1', name: 'Priya Sharma', role: 'RECRUITER' },
    subject: null,
    fromStage: null,
    toStage: 'APPLIED',
    body: null,
    summary: 'Priya Sharma created application',
  },
  {
    id: 'ev-2',
    type: 'FEEDBACK',
    createdAt: '2026-12-02T11:30:00.000Z',
    actor: { id: 'u2', name: 'Arjun Verma', role: 'INTERVIEWER' },
    subject: null,
    fromStage: null,
    toStage: null,
    body: 'Strong system design fundamentals and clear communication.',
    summary: 'Arjun Verma left feedback',
  },
  {
    id: 'ev-3',
    type: 'REJECTED',
    createdAt: '2026-12-03T14:00:00.000Z',
    actor: { id: 'u1', name: 'Priya Sharma', role: 'RECRUITER' },
    subject: null,
    fromStage: 'INTERVIEW',
    toStage: 'REJECTED',
    body: 'Role filled internally.',
    summary: 'Priya Sharma rejected application',
  },
];

describe('Timeline', () => {
  it('renders events oldest first, reverses on toggle, displays summaries and bodies, and exposes no edit/delete controls', async () => {
    const user = userEvent.setup();
    render(<Timeline events={SAMPLE_EVENTS} />);

    const list = screen.getByRole('list');
    let items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Priya Sharma created application');
    expect(items[1]).toHaveTextContent('Arjun Verma left feedback');
    expect(items[2]).toHaveTextContent('Priya Sharma rejected application');

    expect(
      screen.getByText('Strong system design fundamentals and clear communication.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Role filled internally.')).toBeInTheDocument();

    const controls = [
      ...screen.queryAllByRole('button'),
      ...screen.queryAllByRole('link'),
    ];
    for (const control of controls) {
      expect(control).not.toHaveAccessibleName(/edit|delete|remove|undo/i);
    }

    const toggle = screen.getByRole('button', { name: /newest first/i });
    await user.click(toggle);

    items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Priya Sharma rejected application');
    expect(items[2]).toHaveTextContent('Priya Sharma created application');
  });
});