export type BadgeVariant = "neutral" | "success" | "warning" | "danger";

export interface BadgeProps {
  variant?: BadgeVariant;
  label: string;
}

export function Badge({ variant = "neutral", label }: BadgeProps) {
  return (
    <span
      data-variant={variant}
      style={{
        borderRadius: "var(--kora-radius-full)",
        padding: "var(--kora-spacing-xs)",
      }}
    >
      {label}
    </span>
  );
}
