import React from "react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  primaryCta?: { label: string; onClick: () => void };
  secondaryCta?: { label: string; onClick: () => void };
  compact?: boolean;
  children?: React.ReactNode;
  // Legacy / fallback props
  ctaLabel?: string;
  onCta?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  primaryCta,
  secondaryCta,
  compact = false,
  children,
  ctaLabel,
  onCta,
}: EmptyStateProps) {
  const finalPrimaryCta = primaryCta || (ctaLabel && onCta ? { label: ctaLabel, onClick: onCta } : undefined);

  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "py-8" : "py-16"
      }`}
    >
      <div className="text-muted-foreground mb-4 opacity-80" style={{ width: 32, height: 32 }}>
        {icon}
      </div>
      <h3 className="text-base font-medium text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-[360px] mx-auto mb-6">
        {description}
      </p>

      {children ? (
        <div className="flex flex-col sm:flex-row gap-3">
          {children}
        </div>
      ) : (finalPrimaryCta || secondaryCta) && (
        <div className="flex flex-col sm:flex-row gap-3">
          {finalPrimaryCta && (
            <Button onClick={finalPrimaryCta.onClick}>
              {finalPrimaryCta.label}
            </Button>
          )}
          {secondaryCta && (
            <Button variant="outline" onClick={secondaryCta.onClick}>
              {secondaryCta.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
