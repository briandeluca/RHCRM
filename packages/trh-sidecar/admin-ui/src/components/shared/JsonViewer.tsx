import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface JsonViewerProps {
  data: unknown;
  collapsed?: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function JsonValue({
  value,
  level = 0,
}: {
  value: unknown;
  level?: number;
}) {
  if (value === null) {
    return <span className="text-red-600">null</span>;
  }

  if (typeof value === 'boolean') {
    return <span className="text-blue-600">{String(value)}</span>;
  }

  if (typeof value === 'number') {
    return <span className="text-yellow-600">{value}</span>;
  }

  if (typeof value === 'string') {
    return <span className="text-green-600">"{value}"</span>;
  }

  if (isArray(value) || isObject(value)) {
    return <CollapsibleValue value={value} level={level} />;
  }

  return <span className="text-gray-600">{String(value)}</span>;
}

function CollapsibleValue({
  value,
  level = 0,
}: {
  value: unknown[] | Record<string, unknown>;
  level?: number;
}) {
  const [isExpanded, setIsExpanded] = useState(level === 0);
  const entries = isArray(value)
    ? value.map((item, index) => [index, item] as const)
    : Object.entries(value);
  const isEmpty = entries.length === 0;

  if (isEmpty) {
    const bracket = isArray(value) ? '[]' : '{}';
    return <span className="text-gray-600">{bracket}</span>;
  }

  return (
    <div>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-900"
      >
        {isExpanded ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
        <span className="text-gray-600">
          {isArray(value) ? '[' : '{'}
          {!isExpanded && `... ${entries.length} ${isArray(value) ? 'items' : 'keys'}`}
          {isArray(value) ? ']' : '}'}
        </span>
      </button>

      {isExpanded && (
        <div className="ml-4 border-l border-gray-300 pl-2">
          {entries.map(([key, item], index) => (
            <div key={index} className="font-mono text-sm py-1">
              <span className="text-blue-600">{String(key)}:</span>
              <span className="ml-2">
                <JsonValue value={item} level={level + 1} />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function JsonViewer({ data, collapsed = false }: JsonViewerProps) {
  return (
    <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-auto max-h-96 font-mono text-sm">
      <code>
        {isArray(data) || isObject(data) ? (
          <CollapsibleValue value={data} level={collapsed ? -1 : 0} />
        ) : (
          <JsonValue value={data} />
        )}
      </code>
    </pre>
  );
}
