type EmptyStateProps = {
  title: string;
  description: string;
};

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <p className="empty" role="status">
      <b>{title}</b>
      <span>{description}</span>
    </p>
  );
}
