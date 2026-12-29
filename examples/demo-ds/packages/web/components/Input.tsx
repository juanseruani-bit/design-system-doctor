export interface InputProps {
  label: string;
  value: string;
  placeholder?: string;
  helperText?: string;
  error?: string;
  disabled?: boolean;
  onChange?: (next: string) => void;
}

declare function darken(color: string, amount: number): string;

export function Input({
  label,
  value,
  placeholder,
  helperText,
  error,
  disabled = false,
  onChange,
}: InputProps) {
  // Intentional drift for demo: hardcoded hex color & color helper instead of semantic tokens.
  const borderColor = error ? "#DC2626" : darken("var(--kora-border-default)", 10);

  return (
    <label>
      <span>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        className="focus-visible:outline-2"
        style={{ borderColor }}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {error ? <span role="alert">{error}</span> : helperText ? <span>{helperText}</span> : null}
    </label>
  );
}
