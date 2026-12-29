import { describe, expect, it } from "vitest";
import { parseComponentFile } from "../src/core/component-reader.js";

describe("component-reader", () => {
  it("extracts TypeScript union variants, defaults, and states cleanly", () => {
    const code = `
      export type DsButtonVariant = "contained" | "outlined" | "ghost" | "danger";
      export type DsButtonSize = "sm" | "md" | "lg";

      export interface DsButtonProps {
        variant?: DsButtonVariant;
        size?: DsButtonSize;
        loading?: boolean;
        disabled?: boolean;
      }

      export function DsButton({ variant = "contained", size = "md", loading = false, disabled = false }: DsButtonProps) {
        return <button disabled={disabled || loading} aria-busy={loading} className="focus-visible:outline-2" />;
      }
    `;

    const contract = parseComponentFile(code, "packages/web/DsButton.tsx", "web", "@ds/web");
    expect(contract).not.toBeNull();
    expect(contract?.name).toBe("DsButton");
    expect(contract?.variants).toEqual(["contained", "outlined", "ghost", "danger"]);
    expect(contract?.sizes).toEqual(["sm", "md", "lg"]);
    expect(contract?.props.find((p) => p.name === "variant")?.defaultValue).toBe("contained");
    expect(contract?.states).toMatchObject({
      disabled: true,
      loading: true,
      focusVisible: true,
      ariaOrA11y: true,
    });
  });

  it("extracts shadcn/ui cva() variants and bottom named exports", () => {
    const code = `
      import { Button as ButtonPrimitive } from "@base-ui/react/button";
      import { cva, type VariantProps } from "class-variance-authority";

      const buttonVariants = cva("inline-flex", {
        variants: {
          variant: {
            default: "bg-primary",
            outline: "border",
            destructive: "bg-destructive",
          },
          size: {
            default: "h-8",
            sm: "h-7",
            lg: "h-9",
          },
        },
        defaultVariants: {
          variant: "default",
          size: "default",
        },
      });

      function Button({ variant = "default", size = "default", ...props }: VariantProps<typeof buttonVariants>) {
        return <ButtonPrimitive {...props} />;
      }

      export { Button, buttonVariants };
    `;

    const contract = parseComponentFile(code, "src/components/ui/button.tsx", "web");
    expect(contract).not.toBeNull();
    expect(contract?.name).toBe("Button");
    expect(contract?.variants).toEqual(["default", "outline", "destructive"]);
    expect(contract?.sizes).toEqual(["default", "sm", "lg"]);
    expect(contract?.states.ariaOrA11y).toBe(true);
  });

  it("ignores comments when evaluating accessibility and focus-visible states", () => {
    const code = `
      export interface ModalProps { open: boolean; onClose: () => void; }
      // TODO: add aria-modal and focus-visible support later
      export function Modal({ open, onClose }: ModalProps) {
        if (!open) return null;
        return <div><button onClick={onClose}>Close</button></div>;
      }
    `;

    const contract = parseComponentFile(code, "components/Modal.tsx", "web");
    expect(contract?.isInteractive).toBe(true);
    expect(contract?.states.ariaOrA11y).toBe(false);
    expect(contract?.states.focusVisible).toBe(false);
  });
});
