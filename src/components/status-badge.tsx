import { Badge } from "@/components/ui/badge";
import {
  APPROVAL_STATUS, DISCREPANCY_STATUS, LINE_STATUS, PAYMENT_STATUS, SESSION_STATUS,
} from "@/lib/labels";
import type {
  ApprovalStatus, DiscrepancyStatus, LineStatus, PaymentStatus, SessionStatus,
} from "@/lib/types";

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const v = status === "closed" ? "success" : status === "submitted" ? "warning" : "default";
  return <Badge variant={v}>{SESSION_STATUS[status]}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const v =
    status === "confirmed" || status === "closed"
      ? "success"
      : status === "discrepancy"
        ? "danger"
        : status === "partially_paid" || status === "submitted"
          ? "warning"
          : "neutral";
  return <Badge variant={v}>{PAYMENT_STATUS[status]}</Badge>;
}

export function LineStatusBadge({ status }: { status: LineStatus }) {
  const v = status === "confirmed" ? "success" : status === "disputed" ? "danger" : "warning";
  return <Badge variant={v}>{LINE_STATUS[status]}</Badge>;
}

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const v = status === "approved" ? "success" : status === "rejected" ? "danger" : "warning";
  return <Badge variant={v}>{APPROVAL_STATUS[status]}</Badge>;
}

export function DiscrepancyBadge({ status }: { status: DiscrepancyStatus }) {
  const v = status === "open" ? "danger" : status === "corrected" ? "neutral" : status === "charged_as_sale" ? "warning" : "danger";
  return <Badge variant={v}>{DISCREPANCY_STATUS[status]}</Badge>;
}

export function DeptBadge({ departmentId }: { departmentId: number | null }) {
  if (departmentId === 1) return <Badge variant="bar">Bar</Badge>;
  if (departmentId === 2) return <Badge variant="butchery">Butchery</Badge>;
  return <Badge variant="neutral">Shared</Badge>;
}
