import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

export interface MobileCardProps extends React.HTMLAttributes<HTMLDivElement> {
  onClick?: () => void;
}

export function MobileCard({
  className,
  children,
  onClick,
  ...props
}: MobileCardProps) {
  const isClickable = !!onClick;
  
  return (
    <Card
      className={cn(
        "mb-4 overflow-hidden border-border/50",
        isClickable && "cursor-pointer transition-colors hover:bg-muted/50 active:bg-muted/80",
        className
      )}
      onClick={onClick}
      {...props}
    >
      <div className="p-4 space-y-3">{children}</div>
    </Card>
  );
}

