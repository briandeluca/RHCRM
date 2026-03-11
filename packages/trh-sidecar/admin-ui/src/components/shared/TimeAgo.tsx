interface TimeAgoProps {
  date: string | Date | null | undefined;
}

export function TimeAgo({ date }: TimeAgoProps) {
  if (!date) {
    return <span className="text-gray-400">Never</span>;
  }

  const dateObj = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const seconds = Math.floor((now.getTime() - dateObj.getTime()) / 1000);

  if (seconds < 60) {
    return <span>just now</span>;
  }

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return <span>{minutes}m ago</span>;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return <span>{hours}h ago</span>;
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return <span>{days}d ago</span>;
  }

  const months = Math.floor(days / 30);
  if (months < 12) {
    return <span>{months}mo ago</span>;
  }

  const years = Math.floor(months / 12);
  return <span>{years}y ago</span>;
}
