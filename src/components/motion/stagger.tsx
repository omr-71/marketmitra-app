import type { ReactNode } from "react";

interface StaggerProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  staggerDelay?: number;
}

/**
 * Instant container wrapper — renders all list items and cards immediately at
 * opacity: 1 with zero scroll-reveal or whileInView delay on Android WebView.
 */
export function StaggerContainer({
  children,
  className = "",
}: StaggerProps) {
  return <div className={className}>{children}</div>;
}

/**
 * Instant list item wrapper — avoids opacity: 0, blur, and backface-visibility
 * layers that cause blank rows during fast scrolling on Android WebView.
 */
export function StaggerItem({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
