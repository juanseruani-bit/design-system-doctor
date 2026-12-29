export type AlertVariant = "info" | "success" | "warning" | "danger";

export interface AlertProps {
  variant?: AlertVariant;
  title: string;
  description?: string;
  onDismiss?: () => void;
}

export function Alert({ variant = "info", title, description, onDismiss }: AlertProps) {
  return (
    <div role="status" data-variant={variant} style={{ padding: "var(--kora-spacing-md)" }}>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {onDismiss ? (
        <button type="button" aria-label="Dismiss alert" onClick={onDismiss}>
          Close
        </button>
      ) : null}
    </div>
  );
}
