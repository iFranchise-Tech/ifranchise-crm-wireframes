"use client";

import { useState } from "react";
import { RiArrowDownSLine, RiArrowLeftLine, RiArrowRightLine, RiArrowUpSLine, RiEyeOffLine, RiPushpinLine, RiSubtractLine, RiUnpinLine } from "@remixicon/react";
import { Dropdown, DropdownDivider, DropdownItem, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";

export type ColumnSortDirection = "asc" | "desc" | null;

export function ColumnOptions({ label, sort = null, frozen = false, canHide = true, canMoveLeft = true, canMoveRight = true, canMoveToStart, canMoveToEnd, onSort, onToggleFreeze, onMoveLeft, onMoveRight, onMoveToStart, onMoveToEnd, onHide }: {
  label: string; sort?: ColumnSortDirection; frozen?: boolean; canHide?: boolean; canMoveLeft?: boolean; canMoveRight?: boolean;
  onSort: (direction: ColumnSortDirection) => void; onToggleFreeze: () => void; onMoveLeft: () => void; onMoveRight: () => void; onHide: () => void;
  onMoveToStart?: () => void; onMoveToEnd?: () => void; canMoveToStart?: boolean; canMoveToEnd?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <Dropdown isOpen={open} onOpenChange={setOpen}>
    <DropdownTrigger className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md text-start text-body-2-medium text-text-secondary hover:bg-background-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-label={`${label} column options`} aria-expanded={open}>
      <span className="min-w-0 truncate">{label}</span>{sort === "asc" ? <RiArrowUpSLine aria-label="Sorted ascending" /> : sort === "desc" ? <RiArrowDownSLine aria-label="Sorted descending" /> : null}
    </DropdownTrigger>
    <DropdownPopover aria-label={`${label} column options`} placement="bottom start" className="w-56">
      <DropdownItem selected={sort === "asc"} onSelect={() => { onSort("asc"); setOpen(false); }}><RiArrowUpSLine aria-hidden="true" /><span>Ascending</span></DropdownItem>
      <DropdownItem selected={sort === "desc"} onSelect={() => { onSort("desc"); setOpen(false); }}><RiArrowDownSLine aria-hidden="true" /><span>Descending</span></DropdownItem>
      <DropdownItem selected={sort === null} onSelect={() => { onSort(null); setOpen(false); }}><RiSubtractLine aria-hidden="true" /><span>No sorting</span></DropdownItem>
      <DropdownDivider />
      <DropdownItem selected={frozen} onSelect={() => { onToggleFreeze(); setOpen(false); }}>{frozen ? <RiUnpinLine aria-hidden="true" /> : <RiPushpinLine aria-hidden="true" />}<span>{frozen ? "Unfreeze column" : "Freeze column"}</span></DropdownItem>
      <DropdownDivider />
      <DropdownItem className={!canMoveRight ? "cursor-not-allowed opacity-40" : undefined} onSelect={() => { if (canMoveRight) onMoveRight(); setOpen(false); }}><RiArrowRightLine aria-hidden="true" /><span>Move right</span></DropdownItem>
      <DropdownItem className={!canMoveLeft ? "cursor-not-allowed opacity-40" : undefined} onSelect={() => { if (canMoveLeft) onMoveLeft(); setOpen(false); }}><RiArrowLeftLine aria-hidden="true" /><span>Move left</span></DropdownItem>
      <DropdownItem className={!(canMoveToEnd ?? canMoveRight) ? "cursor-not-allowed opacity-40" : undefined} onSelect={() => { if (canMoveToEnd ?? canMoveRight) (onMoveToEnd ?? onMoveRight)(); setOpen(false); }}><RiArrowRightLine aria-hidden="true" /><span>Move to right end</span></DropdownItem>
      <DropdownItem className={!(canMoveToStart ?? canMoveLeft) ? "cursor-not-allowed opacity-40" : undefined} onSelect={() => { if (canMoveToStart ?? canMoveLeft) (onMoveToStart ?? onMoveLeft)(); setOpen(false); }}><RiArrowLeftLine aria-hidden="true" /><span>Move to left end</span></DropdownItem>
      <DropdownDivider />
      <DropdownItem className={!canHide ? "cursor-not-allowed opacity-40" : undefined} onSelect={() => { if (canHide) onHide(); setOpen(false); }}><RiEyeOffLine aria-hidden="true" /><span>Hide column</span></DropdownItem>
    </DropdownPopover>
  </Dropdown>;
}
