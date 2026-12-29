export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  label: string;
  onClick?: () => void;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  label,
  onClick,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type="button"
      data-variant={variant}
      data-size={size}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={onClick}
      className="focus-visible:outline-2"
      style={{
        backgroundColor: "var(--kora-action-primary)",
        borderRadius: "var(--kora-radius-md)",
      }}
    >
      {loading ? "Loading..." : label}
    </button>
  );
}
