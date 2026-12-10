"use client";

import type { ReactNode } from "react";
import { RiFilter3Line } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { cx } from "@/utils/cx";

export function ListFilterButton({ isOpen, activeCount = 0, onPress, label = "Filters", className }: {
  isOpen: boolean;
  activeCount?: number;
  onPress: () => void;
  label?: string;
  className?: string;
}) {
  const countLabel = activeCount ? `${label}, ${activeCount} active` : label;
  return <Button
    size="small"
    variant={isOpen || activeCount > 0 ? "primary" : "secondary"}
    iconOnly
    leadingIcon={RiFilter3Line}
    aria-label={countLabel}
    title={countLabel}
    aria-expanded={isOpen}
    onClick={onPress}
    className={cx(className)}
  />;
}

export function ListFilterDrawer({ isOpen, onOpenChange, title = "Filters", description, onClear, onApply, children, resultCount, clearLabel = "Clear filters", applyLabel = "Show results", className, overlayClassName }: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description: string;
  onClear: () => void;
  onApply: () => void;
  children: ReactNode;
  resultCount?: string;
  clearLabel?: string;
  applyLabel?: string;
  className?: string;
  overlayClassName?: string;
}) {
  return <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="md" overlayClassName={cx("list-filter-drawer-overlay", overlayClassName)} className={cx("list-filter-drawer", className)} aria-label={title}>
    <ModalHeader title={title} description={description} className="border-b border-separator-border px-6 pb-4 pt-5" />
    <ModalBody className="px-6 py-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {children}
        {resultCount ? <p className="text-body-2-regular text-text-secondary sm:col-span-2" aria-live="polite">{resultCount}</p> : null}
      </div>
    </ModalBody>
    <ModalFooter className="border-t border-separator-border px-6 pb-5 pt-4">
      <Button variant="secondary" onClick={onClear}>{clearLabel}</Button>
      <Button onClick={onApply}>{applyLabel}</Button>
    </ModalFooter>
  </Modal>;
}
