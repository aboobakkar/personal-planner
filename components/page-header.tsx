export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="mb-6 pr-36">
      <h1 className="font-serif text-2xl leading-9 sm:text-3xl font-semibold tracking-tight wrap-anywhere">{title}</h1>
      <p className="muted">{subtitle}</p>
    </header>
  );
}
