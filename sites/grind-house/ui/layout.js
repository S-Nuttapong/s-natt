export const layout = {
  "shell": "mx-auto w-full max-w-[2400px] flex-1 px-4 py-6 lg:px-6",
  "header": "sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70",
  "board": "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,1.15fr)]",
  "detail": "sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border bg-card p-6 shadow-sm",
  "card": "group relative rounded-xl border bg-card p-4 shadow-xs transition-all hover:border-primary/40 hover:shadow-md",
  "current": "border-primary/60 ring-2 ring-primary/20",
  "title": "outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring",
  "company": "mt-0.5 flex items-center gap-2 text-sm text-muted-foreground",
  "facts": "flex gap-3 rounded-lg border bg-background/60 p-3",
  "match": "rounded-xl border border-dashed bg-accent/40 p-4"
};
