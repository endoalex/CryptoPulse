import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';
import * as React from 'react';

const buttonStyles = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-mint-500 text-ink-950 hover:bg-mint-400 shadow-[0_10px_30px_-16px_rgba(34,211,165,0.8)]',
        secondary: 'bg-white/[0.06] text-content hover:bg-white/[0.1] border border-edge',
        ghost: 'text-muted hover:text-content hover:bg-white/[0.05]',
        danger: 'bg-danger/15 text-danger hover:bg-danger/25 border border-danger/30',
        outline: 'border border-edge text-content hover:bg-white/[0.04]',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-10 px-4',
        lg: 'h-12 px-6 text-base',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonStyles({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = 'Button';

export { buttonStyles };
