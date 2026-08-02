import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-[rgba(13,15,20,0.95)] group-[.toaster]:backdrop-blur-md group-[.toaster]:text-foreground group-[.toaster]:border group-[.toaster]:border-border group-[.toaster]:rounded-none group-[.toaster]:shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)] group-[.toaster]:font-sans",
          title:
            "group-[.toast]:font-mono group-[.toast]:text-[0.72rem] group-[.toast]:font-bold group-[.toast]:uppercase group-[.toast]:tracking-[0.14em]",
          description: "group-[.toast]:text-muted-foreground group-[.toast]:text-[0.78rem] group-[.toast]:leading-relaxed",
          actionButton:
            "group-[.toast]:rounded-none group-[.toast]:bg-primary group-[.toast]:text-primary-foreground group-[.toast]:font-mono group-[.toast]:text-[0.65rem] group-[.toast]:uppercase group-[.toast]:tracking-[0.12em]",
          cancelButton:
            "group-[.toast]:rounded-none group-[.toast]:bg-muted group-[.toast]:text-muted-foreground group-[.toast]:font-mono group-[.toast]:text-[0.65rem] group-[.toast]:uppercase",
          error:
            "group-[.toaster]:border-[color-mix(in_oklab,var(--destructive)_60%,transparent)] group-[.toaster]:shadow-[0_0_28px_-8px_color-mix(in_oklab,var(--destructive)_65%,transparent)] group-[.toast]:[&_[data-icon]]:text-[var(--destructive)]",
          warning:
            "group-[.toaster]:border-[color-mix(in_oklab,var(--warning)_60%,transparent)] group-[.toaster]:shadow-[0_0_28px_-10px_color-mix(in_oklab,var(--warning)_60%,transparent)] group-[.toast]:[&_[data-icon]]:text-[var(--warning)]",
          success:
            "group-[.toaster]:border-[color-mix(in_oklab,var(--success)_55%,transparent)] group-[.toast]:[&_[data-icon]]:text-[var(--success)]",
          info: "group-[.toaster]:border-[color-mix(in_oklab,var(--neon)_50%,transparent)] group-[.toast]:[&_[data-icon]]:text-[var(--neon)]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
