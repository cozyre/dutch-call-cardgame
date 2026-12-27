import { audioManager } from "@/lib/audio/audioManager";
import { cn } from "@/lib/format";

interface StepperButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}

/** Shared circular −/+ stepper control used in lobby settings and practice. */
export function StepperButton({
  label,
  disabled,
  onClick,
  children,
}: StepperButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        audioManager.playSfx("buttonClick");
        onClick();
      }}
      className={cn(
        "flex h-12 w-12 items-center justify-center rounded-pill border-[1.5px] border-glaze/28 text-body text-tile",
        "transition-colors motion-reduce:transition-none hover:bg-tile/5",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
        "disabled:pointer-events-none disabled:opacity-30",
      )}
    >
      {children}
    </button>
  );
}
