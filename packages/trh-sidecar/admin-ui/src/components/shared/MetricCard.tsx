interface MetricCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  color?: 'blue' | 'green' | 'red' | 'yellow' | 'gray';
}

const colorMap: Record<string, string> = {
  blue: 'bg-blue-50 border-blue-200',
  green: 'bg-green-50 border-green-200',
  red: 'bg-red-50 border-red-200',
  yellow: 'bg-yellow-50 border-yellow-200',
  gray: 'bg-gray-50 border-gray-200',
};

const labelColorMap: Record<string, string> = {
  blue: 'text-blue-700',
  green: 'text-green-700',
  red: 'text-red-700',
  yellow: 'text-yellow-700',
  gray: 'text-gray-700',
};

export function MetricCard({ label, value, subtitle, color = 'gray' }: MetricCardProps) {
  return (
    <div className={`rounded-lg border p-4 ${colorMap[color]}`}>
      <div className="text-sm font-medium text-gray-600">{label}</div>
      <div className="mt-2 text-3xl font-bold text-gray-900">{value}</div>
      {subtitle && <div className={`mt-1 text-xs ${labelColorMap[color]}`}>{subtitle}</div>}
    </div>
  );
}
