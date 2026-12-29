export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  label: string;
  onPress?: () => void;
}

// Intentional cross-platform parity mismatch: mobile Button does not yet implement "outline".
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  label,
  onPress,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return {
    type: "Pressable",
    accessibilityRole: "button",
    accessibilityState: { disabled: isDisabled, busy: loading },
    variant,
    size,
    label,
    onPress,
  };
}
