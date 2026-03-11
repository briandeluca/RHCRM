import { Circle } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const statusColorMap: Record<string, { bg: string; text: string; dot: string }> = {
  healthy: { bg: 'bg-green-100', text: 'text-green-800', dot: 'text-green-600' },
  active: { bg: 'bg-green-100', text: 'text-green-800', dot: 'text-green-600' },
  completed: { bg: 'bg-green-100', text: 'text-green-800', dot: 'text-green-600' },
  success: { bg: 'bg-green-100', text: 'text-green-800', dot: 'text-green-600' },
  error: { bg: 'bg-red-100', text: 'text-red-800', dot: 'text-red-600' },
  failed: { bg: 'bg-red-100', text: 'text-red-800', dot: 'text-red-600' },
  unhealthy: { bg: 'bg-red-100', text: 'text-red-800', dot: 'text-red-600' },
  warning: { bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'text-yellow-600' },
  degraded: { bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'text-yellow-600' },
  delayed: { bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'text-yellow-600' },
  waiting: { bg: 'bg-blue-100', text: 'text-blue-800', dot: 'text-blue-600' },
  pending: { bg: 'bg-blue-100', text: 'text-blue-800', dot: 'text-blue-600' },
  unknown: { bg: 'bg-gray-100', text: 'text-gray-800', dot: 'text-gray-600' },
  inactive: { bg: 'bg-gray-100', text: 'text-gray-800', dot: 'text-gray-600' },
};

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const safeStatus = status ?? 'unknown';
  const colors = statusColorMap[safeStatus.toLowerCase()] || statusColorMap.unknown;
  const sizeClasses = size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm';

  return (
    <div className={`inline-flex items-center gap-2 rounded-full ${colors.bg} ${sizeClasses}`}>
      <Circle className={`h-1.5 w-1.5 fill-current ${colors.dot}`} />
      <span className={`font-medium ${colors.text}`}>{safeStatus}</span>
    </div>
  );
}
