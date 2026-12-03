import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BulkResultsModal from './BulkResultsModal.jsx';

const MIXED_RESULT = {
  action: 'ADVANCE',
  requested: 4,
  duplicatesIgnored: 1,
  succeeded: 1,
  refused: 2,
  results: [
    {
      id: 'app-1',
      candidateName: 'Aarav Patel',
      status: 'SUCCEEDED',
      fromStage: 'APPLIED',
      toStage: 'SCREENING',
    },
    {
      id: 'app-2',
      candidateName: 'Diya Nair',
      status: 'REFUSED',
      stage: 'HIRED',
      code: 'INVALID_TRANSITION',
      reason: 'Cannot advance a hired application.',
    },
    {
      id: 'app-99',
      candidateName: null,
      status: 'REFUSED',
      stage: 'OFFER',
      code: 'CUSTOM_RULE_CODE',
      reason: 'Pending final sign-off.',
    },
  ],
};

describe('BulkResultsModal', () => {
  it('renders summary counts, duplicatesIgnored note, stage changes, refusal reasons, and unknown codes', () => {
    const onClose = vi.fn();
    render(<BulkResultsModal open result={MIXED_RESULT} onClose={onClose} />);

    expect(screen.getByText('Requested')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    expect(screen.getByText(/1 duplicate selection\(s\) ignored/i)).toBeInTheDocument();

    expect(screen.getByText('Aarav Patel')).toBeInTheDocument();
    expect(screen.getAllByText('Succeeded')).toHaveLength(2);
    expect(screen.getByText('Applied to Screening')).toBeInTheDocument();

    expect(screen.getByText('Diya Nair')).toBeInTheDocument();
    expect(screen.getAllByText('Refused')).toHaveLength(3);
    expect(screen.getByText('Not allowed')).toBeInTheDocument();
    expect(screen.getByText(/current stage: hired/i)).toBeInTheDocument();
    expect(screen.getByText('Cannot advance a hired application.')).toBeInTheDocument();

    expect(screen.getByText(/unknown candidate \(app-99\)/i)).toBeInTheDocument();
    expect(screen.getByText('CUSTOM_RULE_CODE')).toBeInTheDocument();
    expect(screen.getByText('Pending final sign-off.')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides duplicatesIgnored note when duplicatesIgnored is 0', () => {
    render(
      <BulkResultsModal
        open
        onClose={vi.fn()}
        result={{
          action: 'REJECT',
          requested: 1,
          duplicatesIgnored: 0,
          succeeded: 1,
          refused: 0,
          results: [
            {
              id: 'app-1',
              candidateName: 'Aarav Patel',
              status: 'SUCCEEDED',
              fromStage: 'SCREENING',
              toStage: 'REJECTED',
            },
          ],
        }}
      />,
    );

    expect(screen.queryByText(/duplicate selection/i)).not.toBeInTheDocument();
    expect(screen.getByText('Screening to Rejected')).toBeInTheDocument();
  });
});