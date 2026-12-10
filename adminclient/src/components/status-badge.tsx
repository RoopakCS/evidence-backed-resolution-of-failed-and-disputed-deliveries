import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  PackageCheck,
  RotateCcw,
  ShieldAlert,
  Truck,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from 'cn'

function humanizeLabel(value: string) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2')
}

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'secondary' | 'neutral'

const toneClasses: Record<Tone, string> = {
  success: 'border-success/30 bg-status-success-subtle text-status-success-dark',
  warning: 'border-warning/30 bg-(--warning-subtle) text-warning-foreground',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
  info: 'border-info/30 bg-(--info-subtle) text-info-foreground',
  secondary: 'border-primary/20 bg-secondary text-secondary-foreground',
  neutral: 'border-border bg-muted text-muted-foreground',
}

function getStatusMeta(status: string): { tone: Tone; Icon: typeof Clock } {
  switch (status) {
    case 'Delivered':
    case 'Resolved':
    case 'Closed':
    case 'Verified':
    case 'Available':
    case 'Approved':
    case 'Completed':
    case 'Active':
      return { tone: 'success', Icon: CheckCircle2 }
    case 'OutForDelivery':
    case 'InTransit':
    case 'Assigned':
    case 'Reassigned':
      return { tone: 'info', Icon: Truck }
    case 'Created':
    case 'Pending':
    case 'UnderReview':
    case 'Open':
    case 'Reopened':
      return { tone: 'secondary', Icon: Clock }
    case 'AwaitingReturn':
    case 'ReturnedToHub':
    case 'AwaitingReassignment':
    case 'ReturnInitiated':
    case 'Returned':
    case 'ReturnedToSender':
    case 'Rescheduled':
    case 'AwaitingCustomer':
    case 'AwaitingDriver':
      return { tone: 'warning', Icon: RotateCcw }
    case 'DeliveryFailed':
    case 'Escalated':
    case 'Rejected':
      return { tone: 'danger', Icon: ShieldAlert }
    case 'Cancelled':
    case 'Unavailable':
    case 'Inactive':
      return { tone: 'neutral', Icon: Ban }
    default:
      return { tone: 'neutral', Icon: PackageCheck }
  }
}

export function StatusBadge({
  status,
  className,
}: {
  status: string
  className?: string
}) {
  const { tone, Icon } = getStatusMeta(status)
  return (
    <Badge
      variant="outline"
      className={cn('gap-1.5 font-medium', toneClasses[tone], className)}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      <span>{humanizeLabel(status)}</span>
    </Badge>
  )
}

export function SeverityBadge({
  severity,
  className,
}: {
  severity: string
  className?: string
}) {
  const isCritical = severity === 'Critical' || severity === 'High'
  const isMedium = severity === 'Medium'
  const tone: Tone = isCritical ? 'danger' : isMedium ? 'warning' : 'neutral'
  const Icon = isCritical ? AlertCircle : isMedium ? Clock : FileText

  return (
    <Badge
      variant="outline"
      className={cn('gap-1.5 font-medium', toneClasses[tone], className)}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      <span>{humanizeLabel(severity)}</span>
    </Badge>
  )
}
