export interface ListItemProps {
  title: string;
  subtitle?: string;
  disabled?: boolean;
  onPress?: () => void;
}

export function ListItem({ title, subtitle, disabled = false, onPress }: ListItemProps) {
  return {
    type: "Pressable",
    accessibilityRole: "button",
    accessibilityState: { disabled },
    minHeight: 56,
    title,
    subtitle,
    onPress,
  };
}
