import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Modal from './Modal.jsx';

function ControlledFormInModal({ onClose }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        title="Candidate form"
      >
        <label htmlFor="modal-name">Candidate name</label>
        <input
          id="modal-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Modal>
    </div>
  );
}

describe('Modal', () => {
  it('keeps focus inside an input across parent re-renders, closes on Escape, and restores focus', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<ControlledFormInModal onClose={onClose} />);

    const trigger = screen.getByRole('button', { name: 'Open modal' });
    await user.click(trigger);

    const input = screen.getByLabelText('Candidate name');
    await user.click(input);
    await user.type(input, 'Meera Nair');

    expect(input).toHaveValue('Meera Nair');
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});