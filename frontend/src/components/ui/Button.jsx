import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { ICON } from './icon';

/**
 * Button: 36px high, 8px radius.
 *
 *   variant  'primary'   solid accent, white text. Use ONE per view.
 *            'secondary' transparent with a border (default).
 *            'ghost'     no border; for low-emphasis and icon-only actions.
 *   as       render a Link/anchor instead of <button> (pass `to`/`href`).
 *   icon     lucide icon component shown before the label.
 *   loading  shows a spinner and blocks clicks.
 *   size     'md' (default) or 'sm' for compact actions such as card headers.
 */
const Button = forwardRef(function Button(
  {
    as: Component = 'button',
    variant = 'secondary',
    size = 'md',
    icon: Icon,
    iconRight: IconRight,
    loading = false,
    block = false,
    className = '',
    disabled,
    type,
    children,
    ...rest
  },
  ref,
) {
  const isNativeButton = Component === 'button';
  const iconOnly = !children && (Icon || loading);
  const classes = [
    'm-btn',
    `m-btn--${variant}`,
    iconOnly && 'm-btn--icon',
    size === 'sm' && 'm-btn--sm',
    block && 'm-btn--block',
    className,
  ].filter(Boolean).join(' ');

  return (
    <Component
      ref={ref}
      className={classes}
      type={isNativeButton ? type || 'button' : undefined}
      disabled={isNativeButton ? disabled || loading : undefined}
      aria-disabled={!isNativeButton && disabled ? true : undefined}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 {...ICON} className="m-spin" aria-hidden="true" /> : Icon && <Icon {...ICON} aria-hidden="true" />}
      {children}
      {IconRight && <IconRight {...ICON} aria-hidden="true" />}
    </Component>
  );
});

export default Button;

/** Square icon-only button. `label` is required: it becomes the accessible name. */
export const IconButton = forwardRef(function IconButton({ icon, label, variant = 'ghost', ...rest }, ref) {
  return <Button ref={ref} icon={icon} variant={variant} aria-label={label} title={label} {...rest} />;
});
