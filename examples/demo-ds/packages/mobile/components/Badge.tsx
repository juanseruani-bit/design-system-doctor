export type BadgeVariant = "neutral" | "success" | "warning" | "danger";

export interface BadgeProps {
  variant?: BadgeVariant;
  label: string;
}

export function Badge({ variant = "neutral", label }: BadgeProps) {
  return {
    type: "View",
    accessibilityRole: "text",
    variant,
    label,
  };
}
