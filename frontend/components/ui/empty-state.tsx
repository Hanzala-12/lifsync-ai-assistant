import * as React from "react"
import { Button } from "@/components/ui/button"

interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode
  title: string
  description: string
  ctaLabel?: string
  onCta?: () => void
  children?: React.ReactNode
}

export function EmptyState({
  icon,
  title,
  description,
  ctaLabel,
  onCta,
  children,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center py-16 text-center animate-in fade-in zoom-in-95 duration-300 ${className || ""}`}
      {...props}
    >
      {icon && (
        <div className="mb-3 text-muted-foreground flex items-center justify-center [&>svg]:h-4 [&>svg]:w-4">
          {icon}
        </div>
      )}
      <h3 className="mb-2 text-base font-medium text-foreground">{title}</h3>
      <p className="mb-6 max-w-sm text-sm text-muted-foreground leading-relaxed">{description}</p>
      
      {ctaLabel && onCta && !children && (
        <Button onClick={onCta} variant="default">
          {ctaLabel}
        </Button>
      )}
      
      {children && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  )
}
