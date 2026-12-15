"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import {
  RiAddLine, RiArrowLeftSLine, RiArrowRightLine, RiArrowRightSLine, RiCalendarLine,
  RiCheckLine, RiCloseLine, RiCoinsLine, RiDeleteBinLine,
  RiFileList3Line, RiFilter3Line, RiLayoutColumnLine,
  RiPhoneLine, RiSearchLine, RiStackLine, RiArrowGoBackLine, RiStarFill, RiStarLine,
} from "@remixicon/react";
import { IconButton } from "@/components/base/buttons/icon-button";
import { Button } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { Textarea } from "@/components/base/textarea/textarea";
import { Icon } from "@/modules/auth/components/icon";
import { Avatar } from "@/components/base/avatar/avatar";
import { useLeadFavourites } from "@/modules/leads/lib/use-lead-favourites";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { brands, initialOpportunities, initialPipelines, initialStages, lostReasons, owners } from "../data";
import type { Opportunity, PipelineConfig, PipelineStage } from "../types";
import { ColumnManagerModal } from "@/modules/screen-library/components/column-manager-modal";
import { ColumnOptions, type ColumnSortDirection } from "@/components/base/table/column-options";
import { readActiveCrmRole, readTableColumns, savePersonalTableColumns } from "@/modules/screen-library/lib/table-columns";
import { AdvancedLeadFilters, type LeadAdvancedFilters, type LeadFilterField } from "@/modules/leads/components/advanced-lead-filters";
import { PipelineManagement } from "./pipeline-management";
import { PipelineLeadDetail } from "./pipeline-lead-detail";
import { OpportunityActions, type OpportunityAction } from "./opportunity-actions";
import { matchesOpportunityFilters, prepareOpportunityMove, pipelineStageTransitions, pipelineAdjacentStages, validateOpportunity, type OpportunityDraft } from "../records";
import { readFinanceState, applyFinancePaymentSnapshot } from "@/modules/finance/store";
import { originalSources } from "@/modules/leads/types";
import { DateRangeFilter, isWithinDateRange } from "@/modules/shared/components/date-range-filter";
import { cx } from "@/utils/cx";
import "@/modules/leads/components/leads.css";
import "./sales-pipeline.css";

type ModalKind = "create" | "edit" | "stage" | "activity" | "payment" | "lost" | "reopen" | "delete" | null;
type ViewMode = "kanban" | "list";
const opportunityColumns = [
  { id: "person", name: "Opportunity" }, { id: "brand", name: "Brand" },
  { id: "stage", name: "Stage" }, { id: "owner", name: "Owner" },
  { id: "value", name: "Deal value" }, { id: "lastActivity", name: "Last activity" },
  { id: "email", name: "Email" }, { id: "phone", name: "Contact number" },
  { id: "source", name: "Lead source" }, { id: "created", name: "Enquiry date" },
  { id: "nextAction", name: "Next action" },
];
const defaultColumns = opportunityColumns.slice(0, 6).map(column => column.id);
const formFieldClass = "h-10 border border-border-button-default bg-background-primary-default text-text-primary";
const STORAGE_KEY = "ifranchise-sales-pipeline-v1";
const money = (value: number) => `₹${(value / 10000000).toFixed(value >= 10000000 ? 2 : 2)} Cr`;
function shiftColumn(ids: string[], id: string, direction: -1 | 1) { const from = ids.indexOf(id), to = from + direction; if (from < 0 || to < 0 || to >= ids.length) return ids; const next = [...ids]; [next[from], next[to]] = [next[to], next[from]]; return next; }
function moveColumnToEdge(ids: string[], id: string, edge: "start" | "end") { const next = ids.filter(column => column !== id); next.splice(edge === "start" ? 0 : next.length, 0, id); return next; }
const stageName = (stages: PipelineStage[], id: string) => stages.find(stage => stage.id === id)?.name ?? id;
const stamp = () => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date());
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const stageActionLabels: Record<string, string> = {
  new: "Log initial contact", rnr: "Log RNR attempt", cold: "Log brand deck follow-up",
  "manager-meeting": "Log manager meeting", warm: "Log brand meeting follow-up",
  "brand-meeting": "Log brand meeting", hot: "Log token follow-up", token: "Review payment",
  won: "Log onboarding handoff", lost: "View lost details",
};

export function SalesPipelineWorkspace({ opportunityId }: { opportunityId?: string } = {}) {
  const workspaceFade = useScrollFade();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const previousScroll = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragPoint = useRef<{ x: number; y: number } | null>(null);
  const dragEndedAt = useRef(0);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<string | null>(null);
  const [undoMove, setUndoMove] = useState<{ before: Opportunity; after: Opportunity } | null>(null);
  const [managingPipeline, setManagingPipeline] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const openedQueryOpportunity = useRef<string | null>(null);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<LeadAdvancedFilters | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columnIds, setColumnIds] = useState(defaultColumns);
  const [columnSort, setColumnSort] = useState<{ id: string; direction: Exclude<ColumnSortDirection, null> } | null>(null);
  const [frozenColumn, setFrozenColumn] = useState<string | null>(null);
  const [profile, setProfile] = useState({ id: "assignment-coordinator", name: "Anitha K" });
  const { favouriteIds, toggleFavourite } = useLeadFavourites(profile.id);
  useEffect(() => {
    const syncProfile = () => setProfile(readActiveCrmRole());
    syncProfile();
    window.addEventListener("crm-profile-change", syncProfile);
    window.addEventListener("storage", syncProfile);
    return () => {
      window.removeEventListener("crm-profile-change", syncProfile);
      window.removeEventListener("storage", syncProfile);
    };
  }, []);
  useEffect(() => {
    workspaceRef.current?.scrollTo({ top: detailId || managingPipeline ? 0 : previousScroll.current });
    workspaceFade.reset();
  }, [detailId, managingPipeline]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>(initialOpportunities);
  const [stages, setStages] = useState<PipelineStage[]>(initialStages);
  const [pipelineConfigs, setPipelineConfigs] = useState<PipelineConfig[]>(initialPipelines);
  const [activePipelineId, setActivePipelineId] = useState("franchise");
  const [isHydrated, setIsHydrated] = useState(false);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewMode>("list");
  const [brandFilter, setBrandFilter] = useState("All brands");
  const [ownerFilter, setOwnerFilter] = useState("All owners");
  const [dealValueFilter, setDealValueFilter] = useState("All values");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [targetStage, setTargetStage] = useState("");
  const [pipelineName, setPipelineName] = useState("Franchise Sales Pipeline");
  const [pipelineDescription, setPipelineDescription] = useState("Primary pipeline for franchise sales opportunities, from enquiry to deal closure.");
  const [form, setForm] = useState<OpportunityDraft>({ pipelineId: "franchise", name: "", email: "", phone: "", brand: brands[0] ?? "", owner: owners[0] ?? "", source: "Website", value: "7500000", stageId: "new", nextAction: "Log initial contact" });
  const [activity, setActivity] = useState({ outcome: "Completed", note: "", minutes: "", rnrStep: "1" });
  const [payment, setPayment] = useState({ amount: "", reference: "", date: "", verified: false });
  const [lostReason, setLostReason] = useState(lostReasons[0]);
  const [otherReason, setOtherReason] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!undoMove) return;
    const timeout = window.setTimeout(() => {
      setNotice("");
      setUndoMove(null);
    }, 3000);
    return () => window.clearTimeout(timeout);
  }, [undoMove]);

  // Keep distant columns and long lanes reachable while holding a card at an edge.
  useEffect(() => {
    if (!draggedId) return;
    let frame = 0;
    const scrollAtEdge = () => {
      const board = boardRef.current;
      const point = dragPoint.current;
      if (board && point) {
        const bounds = board.getBoundingClientRect();
        if (point.y >= bounds.top && point.y <= bounds.bottom) {
          const dx = point.x < bounds.left + 56 ? -10 : point.x > bounds.right - 56 ? 10 : 0;
          board.scrollBy({ left: dx });
          const lane = document.elementFromPoint(point.x, point.y)?.closest(".sp-lane")?.querySelector(".sp-lane-cards");
          if (lane) {
            const area = lane.getBoundingClientRect();
            lane.scrollBy({ top: point.y < area.top + 40 ? -8 : point.y > area.bottom - 40 ? 8 : 0 });
          }
        }
      }
      frame = requestAnimationFrame(scrollAtEdge);
    };
    frame = requestAnimationFrame(scrollAtEdge);
    return () => cancelAnimationFrame(frame);
  }, [draggedId]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const financePayments = readFinanceState().payments;
      if (saved) {
        const state = JSON.parse(saved) as { opportunities?: Opportunity[]; stages?: PipelineStage[]; pipelineName?: string; pipelineDescription?: string; pipelines?: PipelineConfig[]; activePipelineId?: string };
        if (state.opportunities) setOpportunities(applyFinancePaymentSnapshot(state.opportunities.map(item => ({ ...item, pipelineId: item.pipelineId ?? "franchise" })), financePayments));
        if (state.pipelines?.length) {
          setPipelineConfigs(state.pipelines);
          const active = state.pipelines.find(item => item.id === state.activePipelineId) ?? state.pipelines.find(item => item.isDefault) ?? state.pipelines[0];
          setActivePipelineId(active.id);
          setStages(active.stages);
          setPipelineName(active.name);
          setPipelineDescription(active.description);
        } else {
          if (state.stages) setStages(state.stages);
          if (state.pipelineName) setPipelineName(state.pipelineName);
          if (state.pipelineDescription) setPipelineDescription(state.pipelineDescription);
        }
      } else {
        setOpportunities(current => applyFinancePaymentSnapshot(current, financePayments));
      }
    } catch { window.localStorage.removeItem(STORAGE_KEY); }
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!opportunityId || !isHydrated || openedQueryOpportunity.current === opportunityId) return;
    if (!opportunities.some(item => item.id === opportunityId)) return;
    openedQueryOpportunity.current = opportunityId;
    setManagingPipeline(false);
    openDetails(opportunityId);
  }, [opportunityId, isHydrated, opportunities]);

  useEffect(() => {
    if (isHydrated) window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ opportunities, stages, pipelineName, pipelineDescription, pipelines: pipelineConfigs, activePipelineId }));
  }, [isHydrated, opportunities, stages, pipelineName, pipelineDescription, pipelineConfigs, activePipelineId]);

  function savePipeline(pipeline: PipelineConfig) {
    setUndoMove(null);
    setPipelineConfigs(configs => configs.some(item => item.id === pipeline.id)
      ? configs.map(item => item.id === pipeline.id ? pipeline : item)
      : [...configs, pipeline]);
    if (pipeline.id === activePipelineId) {
      setStages(pipeline.stages);
      setPipelineName(pipeline.name);
      setPipelineDescription(pipeline.description);
      setAdvancedFilters(null);
    }
    setNotice(`${pipeline.name} saved.`);
  }
  function selectPipeline(id: string) {
    const pipeline = pipelineConfigs.find(item => item.id === id);
    if (!pipeline) return;
    setActivePipelineId(id);
    setStages(pipeline.stages);
    setPipelineName(pipeline.name);
    setPipelineDescription(pipeline.description);
    setQuery("");
    setAdvancedFilters(null);
  }

  const columnScope = `pipeline:${activePipelineId}`;
  useEffect(() => {
    setColumnIds(readTableColumns(columnScope, profile.id, opportunityColumns, ["person"], defaultColumns));
  }, [columnScope, profile.id]);
  const detailOpportunity = opportunities.find(item => item.id === detailId) ?? null;
  const filterFields: LeadFilterField[] = [
    { id: "person", name: "Opportunity name", type: "text" },
    { id: "brand", name: "Brand", type: "select", options: brands },
    { id: "owner", name: "Owner", type: "select", options: owners },
    { id: "stage", name: "Stage", type: "select", options: stages.map(stage => stage.name) },
    { id: "source", name: "Lead source", type: "select", options: [...originalSources] },
    { id: "email", name: "Email", type: "text" }, { id: "phone", name: "Contact number", type: "text" },
    { id: "created", name: "Enquiry date", type: "date" }, { id: "value", name: "Deal value", type: "text" },
  ];
  const selected = opportunities.find(item => item.id === selectedId) ?? null;
  const activeOpportunities = opportunities.filter(item => item.pipelineId === activePipelineId);
  const quickFiltered = activeOpportunities.filter(item => {
    const searchMatches = `${item.name} ${item.brand} ${item.owner}`.toLowerCase().includes(query.trim().toLowerCase());
    const valueMatches = dealValueFilter === "All values"
      || (dealValueFilter === "Under ₹25L" && item.value < 2_500_000)
      || (dealValueFilter === "₹25L–₹50L" && item.value >= 2_500_000 && item.value < 5_000_000)
      || (dealValueFilter === "₹50L–₹1Cr" && item.value >= 5_000_000 && item.value < 10_000_000)
      || (dealValueFilter === "₹1Cr–₹2Cr" && item.value >= 10_000_000 && item.value < 20_000_000)
      || (dealValueFilter === "₹2Cr+" && item.value >= 20_000_000);
    return searchMatches
      && (brandFilter === "All brands" || item.brand === brandFilter)
      && (ownerFilter === "All owners" || item.owner === ownerFilter)
      && valueMatches
      && (!favouritesOnly || favouriteIds.has(item.enquiryId))
      && isWithinDateRange(item.createdAt, dateFrom, dateTo);
  });
  const filtered = quickFiltered.filter(item => matchesOpportunityFilters(item, advancedFilters, stages)).sort((a, b) => {
    if (!columnSort) return 0;
    const read = (item: Opportunity) => columnSort.id === "person" ? item.name : columnSort.id === "stage" ? stageName(stages, item.stageId) : String(item[columnSort.id as keyof Opportunity] ?? "");
    return read(a).localeCompare(read(b), undefined, { numeric: true, sensitivity: "base" }) * (columnSort.direction === "asc" ? 1 : -1);
  });
  const activeFilterCount = (advancedFilters?.rules.length ?? 0) + (query.trim() ? 1 : 0)
    + (brandFilter !== "All brands" ? 1 : 0) + (ownerFilter !== "All owners" ? 1 : 0)
    + (dealValueFilter !== "All values" ? 1 : 0) + (dateFrom || dateTo ? 1 : 0)
    + (favouritesOnly ? 1 : 0);
  const favouriteCount = activeOpportunities.filter(item => favouriteIds.has(item.enquiryId)).length;
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function openDetails(id: string) {
    previousScroll.current = workspaceRef.current?.scrollTop ?? 0;
    closeModal();
    setDetailId(id);
  }
  function handleAction(action: OpportunityAction, item: Opportunity) {
    if (action === "details") { openDetails(item.id); return; }
    if (action === "clone") { cloneOpportunity(item.id); return; }
    begin(action === "stage" && item.stageId === "lost" ? "reopen" : action, item.id);
  }
  function requestDetailStage(name?: string) {
    if (!detailOpportunity) return;
    begin(detailOpportunity.stageId === "lost" ? "reopen" : "stage", detailOpportunity.id);
    if (!name || detailOpportunity.stageId === "lost") return;
    const target = stages.find(stage => stage.name === name);
    if (target && pipelineStageTransitions(detailOpportunity.stageId, stages).includes(target.id)) setTargetStage(target.id);
    else setNotice("This stage is not available directly. Choose an available next stage below.");
  }

  const dragged = opportunities.find(item => item.id === draggedId);
  const availableDropStages = dragged ? pipelineAdjacentStages(dragged.stageId, stages) : [];

  function closeModal() { setModal(null); setTargetStage(""); setNotice(""); }
  function patchOpportunity(id: string, patch: Partial<Opportunity>) { setUndoMove(null); setOpportunities(current => current.map(item => item.id === id ? { ...item, ...patch } : item)); }
  function begin(kind: ModalKind, id?: string) {
    setUndoMove(null);
    setSelectedId(id ?? null);
    setNotice("");
    if (kind === "create") setForm({ pipelineId: activePipelineId, name: "", email: "", phone: "", brand: brands[0] ?? "", owner: owners[0] ?? "", source: "Website", value: "7500000", stageId: pipelineConfigs.find(item => item.id === activePipelineId)?.stages[0]?.id ?? "new", nextAction: "Log initial contact" });
    if (kind === "edit" && id) { const opportunity = opportunities.find(item => item.id === id); if (opportunity) setForm({ pipelineId: opportunity.pipelineId, name: opportunity.name, email: opportunity.email, phone: opportunity.phone, brand: opportunity.brand, owner: opportunity.owner, source: opportunity.source, value: String(opportunity.value), stageId: opportunity.stageId, nextAction: opportunity.nextAction }); }
    if (kind === "stage" && id) { const opportunity = opportunities.find(item => item.id === id); if (opportunity) setTargetStage(pipelineStageTransitions(opportunity.stageId, stages)[0] ?? ""); }
    if (kind === "lost") { setLostReason(lostReasons[0]); setOtherReason(""); }
    if (kind === "reopen") setReopenReason("");
    if (kind === "activity") {
      const opportunity = id ? opportunities.find(item => item.id === id) : undefined;
      setActivity({ outcome: activityOutcomeOptions(opportunity?.stageId ?? "")[0], note: "", minutes: "", rnrStep: String(opportunity?.rnrStep ?? 1) });
    }
    if (kind === "payment") setPayment({ amount: "", reference: "", date: new Date().toISOString().slice(0, 10), verified: false });
    setModal(kind);
  }

  function saveOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateOpportunity(form, pipelineConfigs, modal === "edit");
    if (validationError) { setNotice(validationError); return; }
    const value = Number(form.value);
    const normalizedForm = { ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), nextAction: form.nextAction.trim() };
    if (modal === "edit" && selected) {
      patchOpportunity(selected.id, { ...normalizedForm, value, history: selected.history });
    } else {
      const id = `OPP-${Math.max(1000, ...opportunities.map(item => (Number(item.id.slice(4)) || 0) + 1))}`;
      const enquiryId = `ENQ-${Math.max(2400, ...opportunities.map(item => Number(item.enquiryId.replace(/\D/g, "")) || 0)) + 1}`;
      const name = form.name.trim();
      const stage = stageName(pipelineConfigs.find(item => item.id === form.pipelineId)?.stages ?? stages, form.stageId);
      setOpportunities(current => [{ ...normalizedForm, id, enquiryId, name, value, createdAt: new Date().toISOString(), lastActivity: "Just now", history: [{ stage, at: stamp() }], payments: [], verifiedAmount: 0 }, ...current]);
    }
    if (form.pipelineId !== activePipelineId) selectPipeline(form.pipelineId);
    closeModal();
  }

  function moveOpportunity(item = selected, destination = targetStage) {
    if (!item || !destination) return;
    const result = prepareOpportunityMove(item, destination, stages, new Date().toISOString(), todayKey());
    if ("error" in result) {
      begin("stage", item.id);
      setTargetStage(destination);
      setNotice(result.error);
      return;
    }
    if ("requiresLostReason" in result) { begin("lost", item.id); return; }
    closeModal();
    setOpportunities(current => current.map(record => record.id === item.id ? result.opportunity : record));
    setUndoMove({ before: item, after: result.opportunity });
    setNotice(`${item.name} moved to ${stageName(stages, destination)}.`);
  }

  function finishDrag() {
    setDraggedId(null);
    setDropStage(null);
    dragPoint.current = null;
    dragEndedAt.current = Date.now();
  }

  function startDrag(event: DragEvent<HTMLElement>, item: Opportunity) {
    const control = (event.target as HTMLElement).closest("button");
    if (!pipelineAdjacentStages(item.stageId, stages).length || control && !control.matches(".sp-card-title")) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.id);
    event.dataTransfer.setDragImage(event.currentTarget, 32, 24);
    setDraggedId(item.id);
    setUndoMove(null);
    setNotice("");
  }

  function dropOpportunity(event: DragEvent<HTMLElement>, destination: string) {
    event.preventDefault();
    if (dragged && event.dataTransfer.getData("text/plain") === dragged.id && availableDropStages.includes(destination)) {
      moveOpportunity(dragged, destination);
    }
    finishDrag();
  }

  function confirmLost() {
    if (!selected || (lostReason === "Other" && !otherReason.trim())) { setNotice("Add a reason when selecting Other."); return; }
    if (selected.stageId === "won") { setNotice("Won opportunities cannot be marked Lost. Reopen with an authorized correction if the deal status is wrong."); return; }
    const reason = lostReason === "Other" ? otherReason.trim() : lostReason;
    patchOpportunity(selected.id, { stageId: "lost", lostReason: reason, lastActivity: "Just now", history: [{ stage: "Lost", at: stamp(), note: reason }, ...selected.history] });
    closeModal();
  }

  function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const meetingReady = ["manager-meeting", "brand-meeting"].includes(selected.stageId) && activity.outcome === "Meeting conducted";
    const note = activity.note.trim();
    if (meetingReady && !note) { setNotice("Add the meeting minutes before saving a conducted meeting."); return; }
    const rnrStep = Number(activity.rnrStep);
    if (selected.stageId === "rnr") {
      const day = todayKey();
      const todaysUpdates = selected.history.filter(entry => entry.note?.includes(`RNR update ${day}`)).length;
      if (todaysUpdates >= 2) { setNotice("This opportunity has reached the two RNR updates allowed for today."); return; }
      if (!Number.isInteger(rnrStep) || rnrStep < 1 || rnrStep > 8) { setNotice("Choose an RNR attempt from 1 to 8."); return; }
    }
    const title = selected.stageId === "rnr" ? `RNR ${rnrStep} · ${activity.outcome}` : meetingReady ? "Meeting conducted" : activity.outcome;
    const activityNote = selected.stageId === "rnr" ? [`RNR ${rnrStep}`, note].filter(Boolean).join(" · ") : note || "No additional notes.";
    const history = selected.stageId === "rnr" ? [{ stage: "RNR", at: stamp(), note: `RNR update ${todayKey()} · RNR ${rnrStep} · ${activity.outcome}` }, ...selected.history] : selected.history;
    patchOpportunity(selected.id, { lastActivity: "Just now", nextAction: selected.stageId === "rnr" ? "Log RNR attempt" : activity.outcome === "Meeting scheduled" ? "Attend scheduled meeting" : "Follow up", activities: [{ id: `ACT-${Date.now()}`, title, at: stamp(), note: activityNote }, ...(selected.activities ?? [])], ...(selected.stageId === "rnr" ? { rnrStep, history } : {}), ...(meetingReady ? { meetingComplete: true, meetingMinutes: note } : {}) });
    setNotice(`${activity.outcome} logged for ${selected.name}.`);
    window.setTimeout(closeModal, 650);
  }

  function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const amount = Number(payment.amount);
    if (!amount || amount <= 0 || !payment.reference.trim()) { setNotice("Enter a payment amount and transaction reference."); return; }
    if (amount > Math.max(0, selected.value - (selected.verifiedAmount ?? 0))) { setNotice("The payment amount is greater than the remaining deal balance."); return; }
    const payments = [...(selected.payments ?? []), { id: `PAY-${Date.now()}`, amount, date: payment.date, reference: payment.reference.trim(), verified: payment.verified }];
    const verifiedAmount = payments.reduce((sum, item) => sum + (item.verified ? item.amount : 0), 0);
    patchOpportunity(selected.id, { payments, verifiedAmount, lastActivity: "Just now", nextAction: verifiedAmount >= selected.value ? "Close as Won" : "Collect balance", history: [{ stage: payment.verified ? "Payment verified" : "Payment submitted", at: stamp(), note: `${money(amount)} · ${payment.reference.trim()}` }, ...selected.history] });
    closeModal();
  }

  function saveReopen() {
    if (!selected || !reopenReason.trim()) { setNotice("Add a reason to reopen this opportunity."); return; }
    patchOpportunity(selected.id, { stageId: "new", lostReason: undefined, lastActivity: "Just now", history: [{ stage: "Reopened · New Opportunity", at: stamp(), note: reopenReason.trim() }, ...selected.history] });
    closeModal();
  }

  function deleteOpportunity() {
    if (!selected) return;
    setOpportunities(current => current.filter(item => item.id !== selected.id));
    if (detailId === selected.id) setDetailId(null);
    closeModal();
  }

  function cloneOpportunity(id: string) {
    const source = opportunities.find(item => item.id === id);
    if (!source) return;
    const nextNumber = Math.max(1000, ...opportunities.map(item => (Number(item.id.slice(4)) || 0) + 1));
    const nextEnquiry = Math.max(2400, ...opportunities.map(item => Number(item.enquiryId.replace(/\D/g, "")) || 0)) + 1;
    const clone: Opportunity = { ...source, id: `OPP-${nextNumber}`, enquiryId: `ENQ-${nextEnquiry}`, name: `${source.name} (copy)`, stageId: "new", rnrStep: undefined, createdAt: new Date().toISOString(), leadActivities: [], hiddenActivityIds: [], lastActivity: "Just now", meetingComplete: false, meetingMinutes: undefined, verifiedAmount: 0, activities: [], lostReason: undefined, nextAction: "Log initial contact", history: [{ stage: "New Opportunity", at: stamp(), note: "Cloned opportunity" }], payments: [] };
    setOpportunities(current => [clone, ...current]);
    setNotice(`${source.name} was cloned.`);
  }

  const title = modal === "create" ? "Add opportunity" : modal === "edit" ? "Edit opportunity" : modal === "stage" ? `Move ${selected?.name ?? "opportunity"}` : modal === "activity" ? selected?.stageId === "rnr" ? "Log RNR call" : selected?.stageId === "new" ? "Log initial contact" : selected?.stageId === "cold" ? "Log brand deck follow-up" : ["manager-meeting", "brand-meeting"].includes(selected?.stageId ?? "") ? "Log meeting activity" : "Log activity" : modal === "payment" ? "Record payment" : modal === "lost" ? "Mark opportunity as Lost" : modal === "reopen" ? "Reopen opportunity" : modal === "delete" ? "Delete opportunity?" : "Opportunity";

  return <DirectionProvider locale="en-US"><ReviewShell className="sp-shell" moduleName="Sales Pipeline" icon="layers" subtitle="Opportunities, stages & closure" overviewHref="/library/modules/pipeline" title={detailOpportunity ? detailOpportunity.name : managingPipeline ? "Pipeline management" : "Sales Pipeline"} navigation={null} hideSidebarSubtitle>
    <div className="relative min-h-0"><div ref={workspaceRef} className={cx("review-information sp-workspace", detailOpportunity && "sp-detail-workspace")} onScroll={workspaceFade.onScroll}>
    {modal === null && notice ? <div className="sp-toast text-body-2-regular" role="status"><RiCheckLine /><span className="min-w-0 flex-1">{notice}</span>{undoMove && <Button size="small" variant="ghost" leadingIcon={RiArrowGoBackLine} onClick={() => {
      setOpportunities(current => current.map(item => item === undoMove.after ? undoMove.before : item));
      setNotice("");
      setUndoMove(null);
    }}>Undo move</Button>}<IconButton icon={RiCloseLine} aria-label="Dismiss notification" onClick={() => { setNotice(""); setUndoMove(null); }} /></div> : null}
    {managingPipeline ? <PipelineManagement pipelines={pipelineConfigs} opportunities={opportunities} onSave={savePipeline} onStartEditing={() => { setNotice(""); workspaceRef.current?.scrollTo({ top: 0 }); workspaceFade.reset(); }} onOpenBoard={id => { selectPipeline(id); setView("list"); setManagingPipeline(false); setNotice(""); }} /> : detailOpportunity ? <PipelineLeadDetail
      key={detailOpportunity.id} opportunity={detailOpportunity} stages={stages} owners={owners}
      contacts={opportunities.map(item => ({ name: item.name, email: item.email }))}
      actor={profile.name} onBack={() => setDetailId(null)}
      onPatch={patch => patchOpportunity(detailOpportunity.id, patch)}
      onStageChange={requestDetailStage} onDelete={() => begin("delete", detailOpportunity.id)}
    /> : <>
    <section className="sp-board-panel">
      <div className="sp-toolbar">
        <div className="sp-toolbar-title">
          <h2>Sales Pipeline</h2>
        </div>
        <SearchField
          aria-label="Search opportunities"
          placeholder="Search opportunities and favourites"
          value={query}
          onChange={value => { setQuery(value); setPage(1); }}
          className="sp-global-search"
        />
        <div className="sp-toolbar-groups">
        <div className="sp-toolbar-actions">
          <Button className="sp-favourites-button h-10" leadingIcon={favouritesOnly ? RiStarFill : RiStarLine} variant={favouritesOnly ? "primary" : "secondary"} aria-pressed={favouritesOnly} onClick={() => { setFavouritesOnly(value => !value); setPage(1); }}>Favourites ({favouriteCount})</Button>
          <Button iconOnly className="size-10" leadingIcon={RiFilter3Line} variant={advancedFiltersOpen || activeFilterCount ? "primary" : "secondary"} aria-label="Advanced filters" title={activeFilterCount ? `Advanced filters · ${activeFilterCount} active` : "Advanced filters"} aria-expanded={advancedFiltersOpen} aria-controls="pipeline-advanced-filters" onClick={() => setAdvancedFiltersOpen(open => !open)} />
          <Button iconOnly className="size-10" leadingIcon={RiLayoutColumnLine} variant="secondary" aria-label="Customize columns" title="Customize columns" onClick={() => { setView("list"); setColumnsOpen(true); }} />
          <Button className="h-10" leadingIcon={RiAddLine} onClick={() => begin("create")}>Add opportunity</Button>
        </div>
        </div>
      </div>
      <div className={cx("sp-record-layout", advancedFiltersOpen && "has-advanced-filters")}>
      <div className="sp-record-main">
      {view === "kanban" ? <>
        <div className="sp-board-hint text-caption-1-regular text-text-secondary" aria-live="polite">{dragged ? `Moving ${dragged.name} · drop into a highlighted stage` : "Drag a card to its previous or next stage."}</div>
        <div ref={boardRef} className="sp-board-scroller" onDragOver={event => { if (dragged) dragPoint.current = { x: event.clientX, y: event.clientY }; }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { dragPoint.current = null; setDropStage(null); } }}><div className="sp-board" aria-label="Sales pipeline stages">
        {stages.map(stage => {
          const items = filtered.filter(opportunity => opportunity.stageId === stage.id);
          const amount = items.reduce((sum, item) => sum + item.value, 0);
          const acceptsDrop = availableDropStages.includes(stage.id);
          return <section className={cx("sp-lane", acceptsDrop && "sp-lane-available", acceptsDrop && dropStage === stage.id && "sp-lane-drop-target")} data-tone={stage.color} key={stage.id} aria-label={`${stage.name} stage`}
            onDragOver={event => { if (!dragged) return; event.dataTransfer.dropEffect = acceptsDrop ? "move" : "none"; if (acceptsDrop) event.preventDefault(); setDropStage(stage.id); }}
            onDrop={event => dropOpportunity(event, stage.id)}>
            <header className="sp-lane-header"><div><span>{stage.name}</span><small>{money(amount)}</small></div><Chip variant="caption" color={stage.color === "purple" || stage.color === "violet" ? "purple" : stage.color === "green" ? "lime" : stage.color === "rose" || stage.color === "red" ? "rose" : stage.color === "amber" || stage.color === "orange" ? "yellow" : "blue"}>{items.length}</Chip></header>
            <LaneCards>{items.map(opportunity => <OpportunityCard key={opportunity.id} opportunity={opportunity} stageLabel={stage.name} isDragging={draggedId === opportunity.id}
            stages={stages} onDragStart={event => startDrag(event, opportunity)} onDragEnd={finishDrag}
              onDetails={() => { if (Date.now() - dragEndedAt.current > 250) openDetails(opportunity.id); }}
              onAction={action => { if (Date.now() - dragEndedAt.current > 250) handleAction(action, opportunity); }} />)}</LaneCards>
            {items.length === 0 ? <div className="sp-empty-lane">No opportunities</div> : null}
            {acceptsDrop && dropStage === stage.id && <div className="sp-drop-hint text-caption-1-semibold" aria-hidden="true">{stage.id === "lost" ? "Drop to add a loss reason" : `Move to ${stage.name}`}</div>}
          </section>;
        })}
      </div></div></> : <OpportunityList empty={filtered.length === 0} emptyTitle={favouritesOnly ? "No favourite opportunities found" : "No opportunities found"} emptyDetail={favouritesOnly ? "Star an opportunity to save it here." : "Try adjusting your search or filters."}><table className="sp-table" aria-label="Opportunities"><thead><tr><th className="sp-favourite-column" aria-label="Favourite"><RiStarLine aria-hidden="true" /></th>{columnIds.map((id, index) => <th key={id} className={cx(id === "person" && "sp-person-column", frozenColumn === id && "sp-frozen-column")}><ColumnOptions label={opportunityColumns.find(column => column.id === id)?.name ?? id} sort={columnSort?.id === id ? columnSort.direction : null} frozen={frozenColumn === id} canHide={id !== "person"} canMoveLeft={index > 0} canMoveRight={index < columnIds.length - 1} onSort={direction => setColumnSort(direction ? { id, direction } : null)} onToggleFreeze={() => { if (frozenColumn === id) setFrozenColumn(null); else { setFrozenColumn(id); setColumnIds(current => moveColumnToEdge(current, id, "start")); } }} onMoveLeft={() => setColumnIds(current => shiftColumn(current, id, -1))} onMoveRight={() => setColumnIds(current => shiftColumn(current, id, 1))} canMoveToStart={index > 0} canMoveToEnd={index < columnIds.length - 1} onMoveToStart={() => setColumnIds(current => moveColumnToEdge(current, id, "start"))} onMoveToEnd={() => setColumnIds(current => moveColumnToEdge(current, id, "end"))} onHide={() => setColumnIds(current => current.length > 1 && id !== "person" ? current.filter(column => column !== id) : current)} /></th>)}<th aria-label="Actions" /></tr></thead><tbody>{pageRows.map(item => <tr key={item.id} className="cursor-pointer hover:bg-background-secondary-hover" onClick={event => { if (!(event.target as HTMLElement).closest("button, a, [role=dialog]")) openDetails(item.id); }}>
        <td className="sp-favourite-column"><IconButton size="small" icon={favouriteIds.has(item.enquiryId) ? RiStarFill : RiStarLine} aria-label={`${favouriteIds.has(item.enquiryId) ? "Remove" : "Add"} ${item.name} ${favouriteIds.has(item.enquiryId) ? "from" : "to"} favourites`} aria-pressed={favouriteIds.has(item.enquiryId)} title={favouriteIds.has(item.enquiryId) ? "Remove from favourites" : "Add to favourites"} className="sp-favourite-button border-0 bg-transparent text-foreground-icon-secondary shadow-none" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); toggleFavourite(item.enquiryId); }} /></td>
        {columnIds.map(id => <td key={id} className={frozenColumn === id ? "sp-frozen-column" : undefined}>
          {id === "person" ? <button className="sp-table-link outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" onClick={() => openDetails(item.id)}><Avatar size="sm" personName={item.name} alt="" /><strong>{item.name}</strong></button>
            : id === "stage" ? <span className="sp-stage-label">{stageName(stages, item.stageId)}{item.stageId === "rnr" ? ` · ${item.rnrStep}/8` : ""}</span>
            : id === "value" ? money(item.value)
            : id === "created" ? new Date(item.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })
            : id === "owner" ? <span className="sp-owner-cell"><Avatar size="sm" personName={item.owner} alt="" />{item.owner}</span>
            : item[id as keyof Opportunity] as string}
        </td>)}
        <td className="sp-row-actions"><OpportunityActions name={item.name} isLost={item.stageId === "lost"} onAction={action => handleAction(action, item)} /></td>
      </tr>)}</tbody></table></OpportunityList>}
      </div>
      {advancedFiltersOpen && <AdvancedLeadFilters id="pipeline-advanced-filters" fields={filterFields} scope={columnScope} userId={profile.id} title="Filters" description="Narrow opportunities by pipeline, brand, owner, value or date." recordLabel="opportunities" className="sp-advanced-panel" drawerClassName="sp-filter-drawer" drawerOverlayClassName="sp-filter-overlay" showFieldSearch={false} showFieldSectionTitle={false} showMatchRow={false} simpleFiltersOnly
        contextFilters={<div className="ld-filter-context-grid border-b border-separator-border pb-3">
          <Select label="Pipeline" selectedKey={activePipelineId} onSelectionChange={key => { selectPipeline(String(key)); setPage(1); }} triggerClassName="h-10">{pipelineConfigs.map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select>
          <Select label="Brand" selectedKey={brandFilter} onSelectionChange={key => { setBrandFilter(String(key)); setPage(1); }} triggerClassName="h-10"><SelectItem id="All brands">All brands</SelectItem>{brands.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <Select label="Owner" selectedKey={ownerFilter} onSelectionChange={key => { setOwnerFilter(String(key)); setPage(1); }} triggerClassName="h-10"><SelectItem id="All owners">All owners</SelectItem>{owners.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <Select label="Deal value" selectedKey={dealValueFilter} onSelectionChange={key => { setDealValueFilter(String(key)); setPage(1); }} triggerClassName="h-10">{["All values", "Under ₹25L", "₹25L–₹50L", "₹50L–₹1Cr", "₹1Cr–₹2Cr", "₹2Cr+"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <DateRangeFilter className="ld-filter-context-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }} />
        </div>}
        initialFilters={advancedFilters} resultCount={filtered.length} activeFilterCount={activeFilterCount}
        countFor={filters => quickFiltered.filter(item => matchesOpportunityFilters(item, filters, stages)).length}
        onApply={filters => { setAdvancedFilters(filters); setPage(1); }} onClear={() => { setAdvancedFilters(null); setQuery(""); setBrandFilter("All brands"); setOwnerFilter("All owners"); setDealValueFilter("All values"); setDateFrom(""); setDateTo(""); setFavouritesOnly(false); setPage(1); }} onClose={() => setAdvancedFiltersOpen(false)} />}
      </div>
      <div className="sp-pager"><span>Showing {filtered.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} opportunities</span><div><IconButton className="sp-pager-button" icon={RiArrowLeftSLine} aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} /><span>Page {currentPage} of {pageCount}</span><IconButton className="sp-pager-button" icon={RiArrowRightSLine} aria-label="Next page" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} /></div></div>
    </section>
    </>}

    <ColumnManagerModal isOpen={columnsOpen} onOpenChange={setColumnsOpen} availableColumns={opportunityColumns} selectedIds={columnIds} requiredIds={["person"]} scopeLabel="sales pipeline opportunities"
      onSave={ids => { setColumnIds(ids); savePersonalTableColumns(columnScope, profile.id, ids); setColumnsOpen(false); }} />

    <Modal isOpen={modal !== null} onOpenChange={open => { if (!open) closeModal(); }} size="lg">
      <ModalHeader title={title} description={modal === "stage" ? "Choose a valid next step. Required meeting notes and verified payments are checked before a move is saved." : modal === "create" ? "Create an opportunity and place it in the correct pipeline stage." : undefined} />
      {modal === "create" || modal === "edit" ? <form className="flex min-h-0 flex-col gap-4" onSubmit={saveOpportunity}>
        <ModalBody className="sp-modal-form">{modal === "edit" && selected ? <OpportunityModalPerson opportunity={selected} /> : null}<div className="sp-form-grid">
          <Input label="Customer / enquiry name" isRequired fieldClassName={formFieldClass} value={form.name} onChange={name => setForm(current => ({ ...current, name }))} placeholder="Customer or business name" />
          <Input label="Email (optional)" type="email" fieldClassName={formFieldClass} value={form.email} onChange={email => setForm(current => ({ ...current, email }))} placeholder="name@example.com" />
          <Input label="Contact number" type="tel" isRequired fieldClassName={formFieldClass} value={form.phone} onChange={phone => setForm(current => ({ ...current, phone }))} placeholder="+91 00000 00000" />
          <Select label="Brand" isRequired triggerClassName="h-10" selectedKey={form.brand} onSelectionChange={key => setForm(current => ({ ...current, brand: String(key) }))}>{brands.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <Select label="Assigned to" isRequired triggerClassName="h-10" selectedKey={form.owner} onSelectionChange={key => setForm(current => ({ ...current, owner: String(key) }))}>{owners.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <Input label="Expected deal value (₹)" type="number" isRequired fieldClassName={formFieldClass} value={form.value} onChange={value => setForm(current => ({ ...current, value }))} />
          {modal === "create" ? <Select label="Pipeline" isRequired triggerClassName="h-10" selectedKey={form.pipelineId} onSelectionChange={key => {
            const pipelineId = String(key);
            const firstStage = pipelineConfigs.find(item => item.id === pipelineId)?.stages[0]?.id ?? "new";
            setForm(current => ({ ...current, pipelineId, stageId: firstStage }));
          }}>{pipelineConfigs.map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select> : <Input label="Pipeline" isReadOnly fieldClassName={formFieldClass} value={pipelineConfigs.find(item => item.id === form.pipelineId)?.name ?? pipelineName} />}
          {modal === "create" ? <Select label="Initial stage" isRequired triggerClassName="h-10" selectedKey={form.stageId} onSelectionChange={key => setForm(current => ({ ...current, stageId: String(key) }))}>{(pipelineConfigs.find(item => item.id === form.pipelineId)?.stages ?? stages).map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select> : <Input label="Pipeline stage" isReadOnly isRequired fieldClassName={formFieldClass} value={stageName(pipelineConfigs.find(item => item.id === form.pipelineId)?.stages ?? stages, form.stageId)} hint="Use Update stage to change the stage." />}
          <Select label="Lead source" isRequired triggerClassName="h-10" selectedKey={form.source} onSelectionChange={key => setForm(current => ({ ...current, source: String(key) }))}>{[...new Set([...originalSources, form.source].filter(Boolean))].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
          <Input label="Next action (optional)" fieldClassName={formFieldClass} value={form.nextAction} onChange={nextAction => setForm(current => ({ ...current, nextAction }))} />
        </div>{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}</ModalBody>
        <ModalFooter><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button type="submit" leadingIcon={RiCheckLine}>{modal === "edit" ? "Save opportunity" : "Create opportunity"}</Button></ModalFooter>
      </form> : null}

      {modal === "stage" && selected ? <ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><div className="sp-stage-flow"><div><span>Current stage</span><strong>{stageName(stages, selected.stageId)}{selected.stageId === "rnr" ? ` · RNR ${selected.rnrStep ?? 1}` : ""}</strong></div><RiArrowRightLine /><div><span>New stage</span><Select aria-label="New stage" selectedKey={targetStage || undefined} onSelectionChange={key => setTargetStage(String(key))} triggerClassName="sp-modal-select"><SelectItem id="">Choose a stage</SelectItem>{pipelineStageTransitions(selected.stageId, stages).map(id => <SelectItem key={id} id={id}>{stageName(stages, id)}</SelectItem>)}</Select></div></div>{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}<ModalFooter className="sp-inline-footer"><Button variant="secondary" onClick={closeModal}>Keep current stage</Button><Button onClick={() => moveOpportunity()} disabled={!targetStage}>{`Move to ${targetStage ? stageName(stages, targetStage) : "stage"}`}</Button></ModalFooter></ModalBody> : null}

      {modal === "lost" && selected ? <ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><Select label="Reason for loss" selectedKey={lostReason} onSelectionChange={key => setLostReason(String(key))}>{lostReasons.map(reason => <SelectItem key={reason} id={reason}>{reason}</SelectItem>)}</Select>{lostReason === "Other" ? <Textarea label="Reason details" isRequired value={otherReason} onChange={setOtherReason} rows={3} placeholder="Explain why this opportunity was lost" /> : null}{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}<ModalFooter className="sp-inline-footer"><Button variant="secondary" onClick={() => setModal("stage")}>Cancel</Button><Button variant="danger" onClick={confirmLost}>Mark as Lost</Button></ModalFooter></ModalBody> : null}

      {modal === "activity" && selected ? <form className="flex min-h-0 flex-col gap-4" onSubmit={saveActivity}><ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><div className={cx("sp-activity-fields", selected.stageId === "rnr" && "sp-rnr-call-fields")}>
        {selected.stageId === "rnr" ? <Select label="RNR attempt" selectedKey={activity.rnrStep} onSelectionChange={key => setActivity(current => ({ ...current, rnrStep: String(key) }))}>{(stages.find(item => item.id === "rnr")?.children ?? Array.from({ length: 8 }, (_, index) => `RNR ${index + 1}`)).map((step, index) => <SelectItem key={String(index + 1)} id={String(index + 1)}>{step}</SelectItem>)}</Select> : null}
        <Select label={activityOutcomeLabel(selected.stageId)} selectedKey={activity.outcome} onSelectionChange={key => setActivity(current => ({ ...current, outcome: String(key) }))}>{activityOutcomeOptions(selected.stageId).map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      </div>{["manager-meeting", "brand-meeting"].includes(selected.stageId) && activity.outcome === "Meeting conducted" ? <Textarea label="Minutes of meeting" isRequired value={activity.note} onChange={note => setActivity(current => ({ ...current, note }))} rows={4} placeholder="Summary, requirements, concerns, interest and next steps" /> : <Textarea label={selected.stageId === "rnr" ? "Call notes" : selected.stageId === "cold" ? "Deck follow-up notes" : "Activity notes"} value={activity.note} onChange={note => setActivity(current => ({ ...current, note }))} rows={3} placeholder={selected.stageId === "rnr" ? "Record the call outcome and agreed next step" : "What happened? Add the next steps."} />}{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}</ModalBody><ModalFooter><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button type="submit" leadingIcon={RiCheckLine}>{selected.stageId === "rnr" ? "Save call outcome" : selected.stageId === "cold" ? "Save deck follow-up" : ["manager-meeting", "brand-meeting"].includes(selected.stageId) ? "Save meeting outcome" : "Save activity"}</Button></ModalFooter></form> : null}

      {modal === "payment" && selected ? <form className="flex min-h-0 flex-col gap-4" onSubmit={savePayment}><ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><div className="sp-payment-summary"><span>Deal value</span><strong>{money(selected.value)}</strong><span>Verified</span><strong>{money(selected.verifiedAmount ?? 0)}</strong><span>Remaining</span><strong>{money(Math.max(0, selected.value - (selected.verifiedAmount ?? 0)))}</strong></div><Input label="Payment amount (₹)" type="number" isRequired value={payment.amount} onChange={amount => setPayment(current => ({ ...current, amount }))} /><Input label="Transaction reference" isRequired value={payment.reference} onChange={reference => setPayment(current => ({ ...current, reference }))} placeholder="UTR / transaction ID" /><Input label="Payment date" type="date" value={payment.date} onChange={date => setPayment(current => ({ ...current, date }))} /><Checkbox isSelected={payment.verified} onChange={verified => setPayment(current => ({ ...current, verified }))} className="sp-verify-check"><span><strong>Mark as verified</strong><small>Finance review control. Only verified funds count toward Won.</small></span></Checkbox>{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}</ModalBody><ModalFooter><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button type="submit" leadingIcon={RiCoinsLine}>Save payment</Button></ModalFooter></form> : null}

      {modal === "reopen" && selected ? <ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><Textarea label="Reopening reason" isRequired value={reopenReason} onChange={setReopenReason} rows={3} placeholder="Why is this opportunity being reopened?" />{notice ? <p className="sp-notice" role="alert">{notice}</p> : null}<ModalFooter className="sp-inline-footer"><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button onClick={saveReopen}>Reopen opportunity</Button></ModalFooter></ModalBody> : null}



      {modal === "delete" && selected ? <><ModalBody className="sp-modal-form"><OpportunityModalPerson opportunity={selected} /><p className="sp-delete-copy">This will remove this opportunity and its local history from this browser. This cannot be undone.</p></ModalBody><ModalFooter><Button variant="secondary" onClick={closeModal}>Cancel</Button><Button variant="danger" leadingIcon={RiDeleteBinLine} onClick={deleteOpportunity}>Delete opportunity</Button></ModalFooter></> : null}



    </Modal>
    </div><ScrollFade progress={workspaceFade.progress} surfaceClassName="from-background-full" /></div>
  </ReviewShell></DirectionProvider>;
}

function OpportunityList({ children, empty = false, emptyTitle = "No opportunities found", emptyDetail = "Try adjusting your search or filters." }: { children: ReactNode; empty?: boolean; emptyTitle?: string; emptyDetail?: string }) {
  const fade = useScrollFade();
  return <div className="relative flex min-h-0 flex-1 flex-col"><div className={cx("sp-list-wrap", empty && "sp-list-wrap-empty")} onScroll={fade.onScroll}>{children}{empty ? <div className="ld-empty-state sp-empty-state flex flex-1 flex-col items-center justify-center gap-1 px-6 py-12 text-center" role="status"><div className="ld-empty-illustration-art" aria-hidden="true"><span className="ld-empty-illustration-ring" /><RiSearchLine /><i /><b /></div><h3 className="text-headline-medium text-text-primary">{emptyTitle}</h3><p className="text-body-regular text-text-secondary">{emptyDetail}</p></div> : null}</div><ScrollFade progress={fade.progress} className="top-10" surfaceClassName="from-background-primary-default" /></div>;
}

function OpportunityModalPerson({ opportunity }: { opportunity: Opportunity }) {
  return <div className="sp-modal-person">
    <Avatar size="md" personName={opportunity.name} alt="" />
    <div><strong>{opportunity.name}</strong></div>
  </div>;
}

function activityOutcomeLabel(stageId: string) {
  if (stageId === "rnr") return "Call outcome";
  if (stageId === "new") return "Contact outcome";
  if (stageId === "cold") return "Deck follow-up outcome";
  if (stageId === "manager-meeting" || stageId === "brand-meeting") return "Meeting outcome";
  if (stageId === "warm") return "Brand meeting follow-up";
  if (stageId === "hot") return "Token follow-up outcome";
  if (stageId === "won") return "Onboarding handoff outcome";
  return "Activity outcome";
}

function activityOutcomeOptions(stageId: string) {
  if (stageId === "rnr") return ["Call completed", "No answer", "Wrong number", "Call back requested", "Follow-up required"];
  if (stageId === "new") return ["Contact made", "No answer", "Wrong number", "Follow-up required"];
  if (stageId === "cold") return ["Deck shared", "Deck reviewed", "Needs resend", "Follow-up required"];
  if (stageId === "manager-meeting" || stageId === "brand-meeting") return ["Meeting conducted", "Rescheduled", "Postponed", "No-show", "Cancelled", "Follow-up required"];
  if (stageId === "warm") return ["Meeting requested", "Meeting scheduled", "Follow-up sent", "Follow-up required"];
  if (stageId === "hot") return ["Payment requested", "Payment promised", "Payment received", "Follow-up required"];
  if (stageId === "won") return ["Handoff started", "Documents requested", "Onboarding scheduled", "Completed"];
  return ["Completed", "Follow-up required"];
}

function LaneCards({ children }: { children: ReactNode }) {
  const fade = useScrollFade();
  return <div className="sp-lane-scroll"><div className="sp-lane-cards" onScroll={fade.onScroll}>{children}</div><ScrollFade progress={fade.progress} surfaceClassName="from-background-secondary-default" /></div>;
}

function OpportunityCard({ opportunity, stages, stageLabel, isDragging, onDragStart, onDragEnd, onDetails, onAction }: {
  opportunity: Opportunity; stages: PipelineStage[]; stageLabel: string; isDragging: boolean; onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void; onDetails: () => void; onAction: (action: OpportunityAction) => void;
}) {
  const canMove = pipelineAdjacentStages(opportunity.stageId, stages).length > 0;
  const enteredAt = new Date(opportunity.history.find(entry => entry.stage === stageLabel)?.at ?? opportunity.createdAt);
  const daysInStage = Math.max(0, Math.floor((Date.now() - enteredAt.getTime()) / 86400000));
  return <article className={cx("sp-opportunity-card", isDragging && "sp-card-dragging")} aria-label={`${opportunity.name} opportunity`} draggable={canMove} onDragStart={onDragStart} onDragEnd={onDragEnd}>
    <div className="sp-card-top">
      <button className="sp-card-title" onClick={onDetails} aria-label={`Open lead details for ${opportunity.name}`}><Avatar size="sm" personName={opportunity.name} alt="" className="sp-card-avatar" /><span className="sp-card-title-copy"><strong>{opportunity.name}</strong></span></button>
    </div>
    <div className="sp-card-brand"><Icon name="building" />{opportunity.brand}<span>{money(opportunity.value)}</span></div>
    <div className="sp-card-owner"><Avatar size="xs" personName={opportunity.owner} alt="" />{opportunity.owner.split(" ")[0]} {opportunity.owner.split(" ").at(-1)}</div>
    <div className="sp-card-meta"><div><span>Last activity</span><strong>{opportunity.lastActivity}</strong></div><div><span>Time in stage</span><strong>{Number.isNaN(daysInStage) ? "—" : daysInStage === 0 ? "Today" : `${daysInStage} ${daysInStage === 1 ? "day" : "days"}`}</strong></div></div>
    {opportunity.stageId === "rnr" ? <div className="sp-rnr-badge">RNR {opportunity.rnrStep ?? 1}/8</div> : null}
    {opportunity.stageId === "token" ? <div className="sp-card-payment">Verified {money(opportunity.verifiedAmount ?? 0)} of {money(opportunity.value)}</div> : null}
    <Button size="small" variant="secondary" className="sp-next-action" leadingIcon={opportunity.stageId === "manager-meeting" || opportunity.stageId === "brand-meeting" ? RiCalendarLine : opportunity.stageId === "token" ? RiCoinsLine : opportunity.stageId === "cold" ? RiFileList3Line : RiPhoneLine} onClick={() => onAction(opportunity.stageId === "token" ? "payment" : opportunity.stageId === "lost" ? "details" : "activity")}><span className="text-caption-1-medium">{opportunity.stageId === "rnr" ? `${stageActionLabels.rnr} · ${opportunity.rnrStep ?? 1}/8` : stageActionLabels[opportunity.stageId] ?? opportunity.nextAction}</span></Button>
  </article>;
}
