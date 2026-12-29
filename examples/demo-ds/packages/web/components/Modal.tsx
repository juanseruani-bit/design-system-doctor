export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: unknown;
}

// Intentional states/a11y gap for demo: interactive dialog missing aria-modal and focus-visible handling.
export function Modal({ open, title, onClose, children }: ModalProps) {
  if (!open) return null;

  return (
    <div style={{ padding: "var(--kora-spacing-lg)" }}>
      <div>
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <div>{children as string}</div>
    </div>
  );
}
