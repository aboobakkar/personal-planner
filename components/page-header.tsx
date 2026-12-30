export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="mb-4 pr-24">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="muted">{subtitle}</p>
    </header>
  );
}
