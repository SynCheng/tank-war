import React from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Drawer } from '@base-ui/react/drawer';
import { Popover } from '@base-ui/react/popover';
import { Tooltip } from '@base-ui/react/tooltip';
import clsx from 'clsx';

interface BlueprintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ariaLabel: string;
  className?: string;
  disablePointerDismissal?: boolean;
  children: React.ReactNode;
}

/**
 * Unified Blueprint modal built on @base-ui/react/dialog:
 * - True focus trap + background inert + Escape / backdrop dismissal + scroll lock
 * - Centered scale(0.96) + opacity entrance, snappier exit (140ms)
 */
export const BlueprintDialog: React.FC<BlueprintDialogProps> = ({
  open,
  onOpenChange,
  ariaLabel,
  className,
  disablePointerDismissal = false,
  children,
}) => (
  <Dialog.Root
    open={open}
    onOpenChange={(next) => onOpenChange(next)}
    disablePointerDismissal={disablePointerDismissal}
  >
    <Dialog.Portal>
      <Dialog.Backdrop className="bp-dialog-backdrop" />
      <Dialog.Viewport className="bp-dialog-viewport">
        <Dialog.Popup
          className={clsx('bp-dialog-popup', className)}
          aria-label={ariaLabel}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  </Dialog.Root>
);

interface BlueprintDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ariaLabel: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Touch-native mobile bottom sheet built on @base-ui/react/drawer:
 * - 1:1 pointer tracking, velocity-based flick dismissal, rubber-band boundary resistance
 * - Non-inheriting --drawer-swipe-movement-y CSS var for zero subtree style recalc
 */
export const BlueprintDrawer: React.FC<BlueprintDrawerProps> = ({
  open,
  onOpenChange,
  ariaLabel,
  className,
  children,
}) => (
  <Drawer.Root
    open={open}
    onOpenChange={(next) => onOpenChange(next)}
    swipeDirection="down"
  >
    <Drawer.Portal>
      <Drawer.Backdrop className="bp-drawer-backdrop" />
      <Drawer.Viewport className="bp-drawer-viewport">
        <Drawer.Popup
          className={clsx('bp-drawer-popup', className)}
          aria-label={ariaLabel}
        >
          <div className="bp-drawer-handle" aria-hidden="true" />
          <Drawer.Content>{children}</Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  </Drawer.Root>
);

interface BlueprintPopoverProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: React.ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  popupClassName?: string;
  children: React.ReactNode;
}

/**
 * Trigger-anchored popover built on @base-ui/react/popover:
 * - Scales from var(--transform-origin), auto-flips on viewport collision
 */
export const BlueprintPopover: React.FC<BlueprintPopoverProps> = ({
  open,
  onOpenChange,
  trigger,
  side = 'bottom',
  align = 'end',
  sideOffset = 8,
  popupClassName,
  children,
}) => (
  <Popover.Root
    open={open}
    onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
  >
    <Popover.Trigger render={trigger} />
    <Popover.Portal>
      <Popover.Positioner
        className="bp-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
      >
        <Popover.Popup className={clsx('bp-popover-popup', popupClassName)}>
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
);

interface BlueprintTooltipProviderProps {
  delay?: number;
  timeout?: number;
  children: React.ReactNode;
}

/**
 * Shared Tooltip.Provider: initial hover waits `delay` ms to prevent sweep flicker,
 * then adjacent tooltips open instantly (`data-instant`, 0ms duration) within `timeout` ms.
 */
export const BlueprintTooltipProvider: React.FC<BlueprintTooltipProviderProps> = ({
  delay = 200,
  timeout = 420,
  children,
}) => (
  <Tooltip.Provider delay={delay} timeout={timeout}>
    {children}
  </Tooltip.Provider>
);

interface BlueprintTooltipProps {
  trigger: React.ReactElement;
  content: React.ReactNode;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  popupClassName?: string;
}

export const BlueprintTooltip: React.FC<BlueprintTooltipProps> = ({
  trigger,
  content,
  disabled = false,
  open,
  onOpenChange,
  side = 'top',
  align = 'center',
  sideOffset = 10,
  popupClassName,
}) => {
  if (disabled) return trigger;
  return (
    <Tooltip.Root
      open={open}
      onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}
      disableHoverablePopup
    >
      <Tooltip.Trigger render={trigger} />
      <Tooltip.Portal>
        <Tooltip.Positioner
          className="bp-positioner"
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={12}
        >
          <Tooltip.Popup className={clsx('bp-tooltip-popup', popupClassName)}>
            {content}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
};
